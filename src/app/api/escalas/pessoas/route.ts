import { NextRequest } from 'next/server';
import { getUserPermissionContext } from '@/lib/server-church';
import { getSupabaseAdmin } from '@/lib/igreja-onboarding';
import { apiError, apiSuccess } from '@/lib/api-response';
import { podeGerenciarEscalasComTags, type CargoTipo } from '@/lib/permissions';

// Pessoas para montar escalas: só o necessário para escolher quem escalar
// (nome, foto, telefone e funções). Quem monta escala — inclusive um líder de
// louvor sem cargo de gestão — não precisa ver o cadastro completo da pessoa.

// Funções que só a gestão da igreja atribui (mesma regra de
// tag_autoatribuivel no banco e das TAGS_RESTRITAS em /admin/usuarios).
const CATEGORIAS_SO_GESTAO = new Set([
  'louvor_lideranca',
  'lideranca',
  'lideranca_pastor',
  'lideranca_presbitero',
  'lideranca_diacono',
]);
const NOMES_SO_GESTAO = new Set(['Pastor', 'Presbítero', 'Pregação', 'Diácono']);
const CARGOS_GESTAO = new Set(['superadmin', 'admin', 'pastor', 'presbitero', 'seminarista']);

type Contexto = NonNullable<Awaited<ReturnType<typeof getUserPermissionContext>>>;

// Mesma regra do app e do banco (tem_acesso_louvor_igreja), que é quem grava a
// escala: cargo de gestão ou liderança do louvor. Só ser músico não basta para
// mexer nas funções dos outros.
function podeMontarEscala(ctx: Contexto) {
  return (
    ctx.isSuperAdmin ||
    CARGOS_GESTAO.has(ctx.cargo || '') ||
    podeGerenciarEscalasComTags((ctx.cargo as CargoTipo | null) || null, ctx.tags)
  );
}

function ehGestao(ctx: Contexto) {
  return ctx.isSuperAdmin || CARGOS_GESTAO.has(ctx.cargo || '');
}

async function contexto(request: NextRequest, igrejaPreferida: string | null) {
  const ctx = await getUserPermissionContext(igrejaPreferida, request);
  if (!ctx?.user) return { erro: apiError('UNAUTHENTICATED', 401, 'Usuário não autenticado.') };
  if (!podeMontarEscala(ctx)) return { erro: apiError('FORBIDDEN', 403, 'Sem permissão para montar escalas.') };
  if (!ctx.igrejaId) return { erro: apiError('CHURCH_REQUIRED', 400, 'Nenhuma igreja selecionada.') };
  return { ctx, igrejaId: ctx.igrejaId };
}

export async function GET(request: NextRequest) {
  try {
    const r = await contexto(request, new URL(request.url).searchParams.get('igreja_id'));
    if ('erro' in r) return r.erro;
    const { ctx, igrejaId } = r;
    const admin = getSupabaseAdmin();

    let query = admin
      .from('pessoas')
      .select('id, nome, apelido, telefone, foto_url, pessoas_igrejas!inner(igreja_id, ativo), usuarios_tags(tag_id, igreja_id)')
      .eq('pessoas_igrejas.igreja_id', igrejaId)
      .eq('pessoas_igrejas.ativo', true)
      .order('nome');
    if (!ctx.podeVerTestes) query = query.eq('is_teste', false);

    const { data, error } = await query;
    if (error) throw error;

    const pessoas = (data || []).map((p) => ({
      id: p.id,
      nome: p.nome,
      apelido: p.apelido,
      telefone: p.telefone,
      foto_url: p.foto_url,
      // Só as funções desta igreja (quem serve em duas igrejas tem tags nas duas).
      tag_ids: (p.usuarios_tags || [])
        .filter((ut) => !ut.igreja_id || ut.igreja_id === igrejaId)
        .map((ut) => ut.tag_id),
    }));

    return apiSuccess({ data: pessoas, podeAtribuirLideranca: ehGestao(ctx) });
  } catch (error) {
    console.error('Erro ao listar pessoas para escala:', error);
    return apiError('INTERNAL_ERROR', 500, 'Erro ao carregar pessoas.');
  }
}

// Dá uma função (tag) a uma pessoa, para poder escalá-la. Funções de liderança
// e pregação continuam só com a gestão da igreja.
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const pessoaId = typeof body?.pessoa_id === 'string' ? body.pessoa_id : '';
    const tagId = typeof body?.tag_id === 'string' ? body.tag_id : '';
    if (!pessoaId || !tagId) return apiError('INVALID_INPUT', 400, 'Informe a pessoa e a função.');

    const r = await contexto(request, typeof body?.igreja_id === 'string' ? body.igreja_id : null);
    if ('erro' in r) return r.erro;
    const { ctx, igrejaId } = r;
    const admin = getSupabaseAdmin();

    const { data: tag, error: tagError } = await admin
      .from('tags_funcoes')
      .select('id, nome, categoria, igreja_id, ativo')
      .eq('id', tagId)
      .maybeSingle();
    if (tagError) throw tagError;
    if (!tag || tag.ativo === false || (tag.igreja_id && tag.igreja_id !== igrejaId)) {
      return apiError('TAG_NOT_FOUND', 404, 'Função não encontrada.');
    }
    if ((CATEGORIAS_SO_GESTAO.has(tag.categoria) || NOMES_SO_GESTAO.has(tag.nome)) && !ehGestao(ctx)) {
      return apiError('TAG_RESTRICTED', 403, 'Só a gestão da igreja (pastor ou presbítero) atribui esta função.');
    }

    const { data: vinculo, error: vinculoError } = await admin
      .from('pessoas_igrejas')
      .select('pessoa_id')
      .eq('pessoa_id', pessoaId)
      .eq('igreja_id', igrejaId)
      .eq('ativo', true)
      .maybeSingle();
    if (vinculoError) throw vinculoError;
    if (!vinculo) return apiError('PERSON_NOT_FOUND', 404, 'Pessoa não encontrada nesta igreja.');

    // pessoa_id + tag_id é único: se já tem, não há o que fazer.
    const { error: insertError } = await admin
      .from('usuarios_tags')
      .upsert(
        { pessoa_id: pessoaId, tag_id: tagId, igreja_id: igrejaId, nivel_habilidade: 1 },
        { onConflict: 'pessoa_id,tag_id', ignoreDuplicates: true }
      );
    if (insertError) throw insertError;

    return apiSuccess({ pessoa_id: pessoaId, tag_id: tagId });
  } catch (error) {
    console.error('Erro ao atribuir função:', error);
    return apiError('INTERNAL_ERROR', 500, 'Erro ao atribuir a função.');
  }
}
