import webpush from 'web-push';
import { getSupabaseAdmin } from '@/lib/igreja-onboarding';
import type { Database } from '@/lib/database.types';

type Cargo = Database['public']['Enums']['cargo_tipo'];

// Envio de notificações do PWA (Web Push), na hora em que algo acontece.
// Sem as chaves VAPID configuradas, nada é enviado e nada quebra: as ações
// (publicar escala, enviar pedido...) seguem normalmente.

export interface AvisoPush {
  titulo: string;
  corpo: string;
  /** Página aberta ao tocar na notificação. */
  url: string;
  /** Notificações com a mesma tag se substituem no aparelho. */
  tag?: string;
  /** Ícone da igreja (o mesmo do app instalado). */
  icone?: string;
}

type Inscricao = { id: string; endpoint: string; p256dh: string; auth: string; locale: string };
export type Idioma = 'pt' | 'es' | 'en';
/** O aviso pronto, ou montado no idioma de cada aparelho. */
export type Aviso = AvisoPush | ((idioma: Idioma) => AvisoPush);

const CAMPOS = 'id, endpoint, p256dh, auth, locale';

let configurado: boolean | null = null;

function configurar(): boolean {
  if (configurado !== null) return configurado;
  const publica = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privada = process.env.VAPID_PRIVATE_KEY;
  if (!publica || !privada) {
    console.warn('Web Push desligado: faltam NEXT_PUBLIC_VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY.');
    configurado = false;
    return false;
  }
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'https://oikoshub.org', publica, privada);
  configurado = true;
  return true;
}

export function pushConfigurado() {
  return configurar();
}

/**
 * Marca um aviso como enviado. Devolve false se ele já tinha saído antes
 * (mesma chave), para não repetir a notificação.
 */
export async function reservarAvisoUnico(chave: string): Promise<boolean> {
  const { error } = await getSupabaseAdmin().from('web_push_avisos_enviados').insert({ chave });
  if (!error) return true;
  if (error.code === '23505') return false;
  throw error;
}

/** Desfaz a reserva quando o envio nem chegou a acontecer. */
export async function liberarAvisoUnico(chave: string) {
  await getSupabaseAdmin().from('web_push_avisos_enviados').delete().eq('chave', chave);
}

async function enviar(inscricoes: Inscricao[], aviso: Aviso): Promise<number> {
  if (!configurar() || inscricoes.length === 0) return 0;
  const unicas = [...new Map(inscricoes.map((i) => [i.endpoint, i])).values()];
  const textoPara = (locale: string) => {
    const idioma: Idioma = locale === 'es' || locale === 'en' ? locale : 'pt';
    return JSON.stringify(typeof aviso === 'function' ? aviso(idioma) : aviso);
  };
  const expiradas: string[] = [];
  let enviadas = 0;

  await Promise.all(
    unicas.map(async (i) => {
      try {
        await webpush.sendNotification({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } }, textoPara(i.locale), {
          TTL: 60 * 60 * 24,
          urgency: 'normal',
        });
        enviadas++;
      } catch (erro) {
        const status = (erro as { statusCode?: number }).statusCode;
        // O aparelho cancelou a inscrição ou ela venceu: não adianta tentar de novo.
        if (status === 404 || status === 410) expiradas.push(i.id);
        else console.error('Falha ao enviar push:', status, (erro as Error).message);
      }
    })
  );

  if (expiradas.length > 0) {
    await getSupabaseAdmin().from('web_push_inscricoes').delete().in('id', expiradas);
  }
  return enviadas;
}

export async function enviarParaPessoas(pessoaIds: string[], aviso: Aviso) {
  const ids = [...new Set(pessoaIds.filter(Boolean))];
  if (ids.length === 0 || !configurar()) return 0;
  const { data, error } = await getSupabaseAdmin().from('web_push_inscricoes').select(CAMPOS).in('pessoa_id', ids);
  if (error) throw error;
  return enviar(data || [], aviso);
}

export async function enviarParaUsuariosAcesso(usuarioAcessoIds: string[], aviso: Aviso) {
  const ids = [...new Set(usuarioAcessoIds.filter(Boolean))];
  if (ids.length === 0 || !configurar()) return 0;
  const { data, error } = await getSupabaseAdmin().from('web_push_inscricoes').select(CAMPOS).in('usuario_acesso_id', ids);
  if (error) throw error;
  return enviar(data || [], aviso);
}

export async function enviarParaAuthUsers(authUserIds: string[], aviso: Aviso) {
  const ids = [...new Set(authUserIds.filter(Boolean))];
  if (ids.length === 0 || !configurar()) return 0;
  const { data, error } = await getSupabaseAdmin().from('web_push_inscricoes').select(CAMPOS).in('auth_user_id', ids);
  if (error) throw error;
  return enviar(data || [], aviso);
}

/** Todos os aparelhos que pediram o aviso do boletim desta igreja. */
export async function enviarParaIgreja(igrejaId: string, aviso: Aviso) {
  if (!configurar()) return 0;
  const { data, error } = await getSupabaseAdmin()
    .from('web_push_inscricoes')
    .select(CAMPOS)
    .eq('igreja_id', igrejaId)
    .eq('receber_boletim', true);
  if (error) throw error;
  return enviar(data || [], aviso);
}

export async function enviarParaSuperadmins(aviso: Aviso) {
  if (!configurar()) return 0;
  const { data, error } = await getSupabaseAdmin().from('web_push_inscricoes').select(CAMPOS).eq('eh_superadmin', true);
  if (error) throw error;
  return enviar(data || [], aviso);
}

/** Quem tem um destes cargos na igreja (pelo vínculo de acesso). */
export async function usuariosAcessoComCargo(igrejaId: string, cargos: Cargo[]): Promise<string[]> {
  const { data, error } = await getSupabaseAdmin()
    .from('usuarios_igrejas')
    .select('usuario_id')
    .eq('igreja_id', igrejaId)
    .eq('ativo', true)
    .in('cargo', cargos);
  if (error) throw error;
  return (data || []).map((v) => v.usuario_id);
}

/** Não deixa uma falha de notificação derrubar a ação principal. */
export async function semFalhar(rotulo: string, tarefa: () => Promise<unknown>) {
  try {
    await tarefa();
  } catch (erro) {
    console.error(`Aviso push (${rotulo}) falhou:`, erro);
  }
}

/** Junta destinatários de vários tipos e manda uma vez só por aparelho. */
export async function enviarParaDestinos(
  destinos: { pessoaIds?: string[]; authUserIds?: string[]; usuarioAcessoIds?: string[] },
  aviso: Aviso
) {
  if (!configurar()) return 0;
  const admin = getSupabaseAdmin();
  const consultas: Array<[string, string[]]> = [
    ['pessoa_id', destinos.pessoaIds || []],
    ['auth_user_id', destinos.authUserIds || []],
    ['usuario_acesso_id', destinos.usuarioAcessoIds || []],
  ];
  const listas = await Promise.all(
    consultas
      .map(([coluna, ids]) => [coluna, [...new Set(ids.filter(Boolean))]] as const)
      .filter(([, ids]) => ids.length > 0)
      .map(async ([coluna, ids]) => {
        const { data, error } = await admin
          .from('web_push_inscricoes')
          .select(CAMPOS)
          .in(coluna as 'pessoa_id', ids);
        if (error) throw error;
        return data || [];
      })
  );
  return enviar(listas.flat(), aviso);
}

/** Caminho do ícone da igreja, o mesmo que o app instalado usa. */
export async function iconeDaIgreja(igrejaId: string): Promise<string | undefined> {
  const { data } = await getSupabaseAdmin().from('igrejas').select('slug').eq('id', igrejaId).maybeSingle();
  return data?.slug ? `/${encodeURIComponent(data.slug)}/icone/192` : undefined;
}
