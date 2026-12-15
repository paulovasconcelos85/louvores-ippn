import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdmin } from '@/lib/igreja-onboarding';
import { findUsuarioAcessoByAuthOrEmail, getAuthenticatedUserFromServerCookies } from '@/lib/server-church';
import { lerCorpo } from '@/lib/validacao';
import {
  enviarParaDestinos,
  iconeDaIgreja,
  liberarAvisoUnico,
  pushConfigurado,
  reservarAvisoUnico,
} from '@/lib/web-push-server';
import { porIdiomaServidor, quandoCulto } from '@/lib/push-textos';

export const runtime = 'nodejs';

// Alguém respondeu "Não posso": avisa, na hora, quem criou a escala e a
// liderança de louvor da igreja. Um aviso por pessoa e escala.

const schema = z.object({ funcao_ids: z.array(z.string().uuid()).min(1).max(20) });

export async function POST(request: NextRequest) {
  try {
    const corpo = await lerCorpo(request, schema);
    if (corpo.error) return corpo.error;
    if (!pushConfigurado()) return NextResponse.json({ success: true, avisados: 0 });

    const user = await getAuthenticatedUserFromServerCookies(request);
    if (!user) return NextResponse.json({ error: 'Usuário não autenticado.' }, { status: 401 });
    const admin = getSupabaseAdmin();
    const acesso = await findUsuarioAcessoByAuthOrEmail(admin, user.id, user.email);
    if (!acesso?.pessoa_id) return NextResponse.json({ error: 'Pessoa não encontrada.' }, { status: 403 });

    // Só vale para funções da própria pessoa que estão mesmo como recusadas.
    const { data: funcoes, error } = await admin
      .from('escalas_funcoes')
      .select('escala_id, observacoes, tags_funcoes ( nome )')
      .in('id', corpo.data.funcao_ids)
      .eq('pessoa_id', acesso.pessoa_id)
      .eq('status', 'recusado');
    if (error) throw error;
    if (!funcoes || funcoes.length === 0) return NextResponse.json({ success: true, avisados: 0 });

    const escalaId = funcoes[0].escala_id;
    const chave = `recusa:${escalaId}:pessoa:${acesso.pessoa_id}`;
    if (!(await reservarAvisoUnico(chave))) return NextResponse.json({ success: true, avisados: 0 });

    try {
      const [{ data: escala }, { data: pessoa }] = await Promise.all([
        admin.from('escalas').select('id, igreja_id, data, hora_inicio, criado_por').eq('id', escalaId).maybeSingle(),
        admin.from('pessoas').select('nome, apelido').eq('id', acesso.pessoa_id).maybeSingle(),
      ]);
      if (!escala?.igreja_id) return NextResponse.json({ success: true, avisados: 0 });

      const { data: lideres } = await admin
        .from('usuarios_tags')
        .select('pessoa_id, tags_funcoes!inner ( categoria )')
        .eq('igreja_id', escala.igreja_id)
        .eq('tags_funcoes.categoria', 'louvor_lideranca');
      const pessoasLideres = (lideres || [])
        .map((l) => l.pessoa_id)
        .filter((id): id is string => Boolean(id) && id !== acesso.pessoa_id);

      const nome = pessoa?.apelido?.trim() || pessoa?.nome?.split(' ')[0] || '';
      const papeis = funcoes.map((f) => f.tags_funcoes?.nome).filter(Boolean).join(', ');
      const motivo = funcoes.find((f) => f.observacoes)?.observacoes?.trim();
      const icone = await iconeDaIgreja(escala.igreja_id);
      const aviso = (idioma: 'pt' | 'es' | 'en') => ({
        titulo: porIdiomaServidor(idioma, `${nome} não pode`, `${nome} no puede`, `${nome} can't make it`),
        corpo: [quandoCulto(escala.data, escala.hora_inicio, idioma), papeis, motivo].filter(Boolean).join(' · '),
        url: `/admin/escalas/${escala.id}`,
        tag: `recusa-${escala.id}`,
        icone,
      });

      const criador = escala.criado_por && escala.criado_por !== user.id ? [escala.criado_por] : [];
      const avisados = await enviarParaDestinos({ authUserIds: criador, pessoaIds: pessoasLideres }, aviso);
      return NextResponse.json({ success: true, avisados });
    } catch (erro) {
      await liberarAvisoUnico(chave);
      throw erro;
    }
  } catch (error) {
    console.error('Erro ao avisar recusa de escala:', error);
    return NextResponse.json({ error: 'Não foi possível avisar a liderança.' }, { status: 500 });
  }
}
