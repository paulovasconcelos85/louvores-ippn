import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdmin } from '@/lib/igreja-onboarding';
import { getUserPermissionContext } from '@/lib/server-church';
import { podeMontarEscala } from '@/lib/escalas-server';
import { lerCorpo } from '@/lib/validacao';
import { enviarParaPessoas, iconeDaIgreja, liberarAvisoUnico, pushConfigurado, reservarAvisoUnico } from '@/lib/web-push-server';
import { porIdiomaServidor, quandoCulto } from '@/lib/push-textos';

export const runtime = 'nodejs';

// Escala publicada: avisa, na hora, cada pessoa escalada. Quem já foi avisado
// desta escala não recebe de novo; quem entrou depois recebe ao salvar.

const schema = z.object({ escala_id: z.string().uuid() });

function hojeISO() {
  // O dia já começou em todo o Brasil às 03:00 UTC; serve para não avisar escala passada.
  return new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export async function POST(request: NextRequest) {
  try {
    const corpo = await lerCorpo(request, schema);
    if (corpo.error) return corpo.error;
    const admin = getSupabaseAdmin();

    const { data: escala, error } = await admin
      .from('escalas')
      .select('id, igreja_id, status, data, hora_inicio, titulo')
      .eq('id', corpo.data.escala_id)
      .maybeSingle();
    if (error) throw error;
    if (!escala?.igreja_id) return NextResponse.json({ error: 'Escala não encontrada.' }, { status: 404 });

    const ctx = await getUserPermissionContext(escala.igreja_id, request);
    if (!ctx?.user) return NextResponse.json({ error: 'Usuário não autenticado.' }, { status: 401 });
    if (ctx.igrejaId !== escala.igreja_id || !podeMontarEscala(ctx)) {
      return NextResponse.json({ error: 'Sem permissão.' }, { status: 403 });
    }

    if (escala.status !== 'publicada' || escala.data < hojeISO() || !pushConfigurado()) {
      return NextResponse.json({ success: true, avisados: 0 });
    }

    const { data: funcoes, error: funcoesError } = await admin
      .from('escalas_funcoes')
      .select('pessoa_id, tags_funcoes ( nome )')
      .eq('escala_id', escala.id);
    if (funcoesError) throw funcoesError;

    const funcoesPorPessoa = new Map<string, string[]>();
    for (const f of funcoes || []) {
      if (!f.pessoa_id) continue;
      funcoesPorPessoa.set(f.pessoa_id, [...(funcoesPorPessoa.get(f.pessoa_id) || []), f.tags_funcoes?.nome || '']);
    }

    const icone = await iconeDaIgreja(escala.igreja_id);
    let avisados = 0;
    for (const [pessoaId, nomes] of funcoesPorPessoa) {
      const chave = `escala:${escala.id}:pessoa:${pessoaId}`;
      if (!(await reservarAvisoUnico(chave))) continue;
      try {
        const papeis = nomes.filter(Boolean).join(', ');
        await enviarParaPessoas([pessoaId], (idioma) => ({
          titulo: porIdiomaServidor(idioma, 'Você foi escalado', 'Fuiste asignado', "You're on the schedule"),
          corpo: [quandoCulto(escala.data, escala.hora_inicio, idioma), papeis].filter(Boolean).join(' · '),
          url: '/escalas',
          tag: `escala-${escala.id}`,
          icone,
        }));
        avisados++;
      } catch (erro) {
        await liberarAvisoUnico(chave);
        throw erro;
      }
    }

    return NextResponse.json({ success: true, avisados });
  } catch (error) {
    console.error('Erro ao avisar escala publicada:', error);
    return NextResponse.json({ error: 'Não foi possível avisar a equipe.' }, { status: 500 });
  }
}
