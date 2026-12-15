import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdmin } from '@/lib/igreja-onboarding';
import { getUserPermissionContext } from '@/lib/server-church';
import { podeEditarLiturgiaCompleta, type CargoTipo } from '@/lib/permissions';
import { lerCorpo } from '@/lib/validacao';
import { enviarParaIgreja, liberarAvisoUnico, pushConfigurado, reservarAvisoUnico } from '@/lib/web-push-server';
import { porIdiomaServidor, quandoCulto } from '@/lib/push-textos';

export const runtime = 'nodejs';

// "Avisar a igreja": quem cuida do boletim avisa, quando ele estiver pronto,
// todos os aparelhos que pediram o aviso do boletim desta igreja. Uma vez
// por dia de boletim: tocar de novo não repete a notificação.

const schema = z.object({
  igreja_id: z.string().uuid(),
  dia: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export async function POST(request: NextRequest) {
  try {
    const corpo = await lerCorpo(request, schema);
    if (corpo.error) return corpo.error;
    const { igreja_id: igrejaId, dia } = corpo.data;

    const ctx = await getUserPermissionContext(igrejaId, request);
    if (!ctx?.user) return NextResponse.json({ error: 'Usuário não autenticado.' }, { status: 401 });
    if (ctx.igrejaId !== igrejaId || !(ctx.isSuperAdmin || podeEditarLiturgiaCompleta((ctx.cargo as CargoTipo | null) || null))) {
      return NextResponse.json({ error: 'Sem permissão para avisar a igreja.' }, { status: 403 });
    }
    if (!pushConfigurado()) {
      return NextResponse.json({ error: 'Notificações ainda não configuradas no servidor.' }, { status: 503 });
    }

    const admin = getSupabaseAdmin();
    const [{ data: igreja }, { data: culto }] = await Promise.all([
      admin.from('igrejas').select('nome, slug').eq('id', igrejaId).maybeSingle(),
      admin.from('Louvores IPPN').select('"Culto nr."').eq('igreja_id', igrejaId).eq('Dia', dia).limit(1).maybeSingle(),
    ]);
    if (!igreja?.slug) return NextResponse.json({ error: 'A igreja não tem endereço público.' }, { status: 400 });
    if (!culto) return NextResponse.json({ error: 'Não há boletim neste dia.' }, { status: 404 });

    const chave = `boletim:${igrejaId}:${dia}`;
    if (!(await reservarAvisoUnico(chave))) {
      return NextResponse.json({ success: true, jaAvisado: true, avisados: 0 });
    }

    try {
      const avisados = await enviarParaIgreja(igrejaId, (idioma) => ({
        titulo: porIdiomaServidor(idioma, 'Boletim disponível', 'Boletín disponible', 'Bulletin available'),
        corpo: `${igreja.nome} · ${quandoCulto(dia, null, idioma)}`,
        url: `/${encodeURIComponent(igreja.slug)}`,
        tag: `boletim-${igrejaId}`,
        icone: `/${encodeURIComponent(igreja.slug)}/icone/192`,
      }));
      return NextResponse.json({ success: true, jaAvisado: false, avisados });
    } catch (erro) {
      await liberarAvisoUnico(chave);
      throw erro;
    }
  } catch (error) {
    console.error('Erro ao avisar boletim:', error);
    return NextResponse.json({ error: 'Não foi possível avisar a igreja.' }, { status: 500 });
  }
}
