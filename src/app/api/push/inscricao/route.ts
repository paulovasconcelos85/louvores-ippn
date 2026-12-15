import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdmin } from '@/lib/igreja-onboarding';
import { findUsuarioAcessoByAuthOrEmail, getAuthenticatedUserFromServerCookies } from '@/lib/server-church';
import { isSuperAdmin } from '@/lib/permissions';
import { lerCorpo } from '@/lib/validacao';

export const runtime = 'nodejs';

// Inscreve um aparelho para receber notificações. Funciona sem login (só o
// aviso do boletim da igreja); com login, guarda também quem é a pessoa, para
// os avisos de escala, pedidos e leads chegarem a ela.

const inscricaoSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({
    p256dh: z.string().min(10).max(200),
    auth: z.string().min(8).max(100),
  }),
  igreja_id: z.string().uuid().nullable().optional(),
  locale: z.enum(['pt', 'es', 'en']).optional(),
});

const remocaoSchema = z.object({ endpoint: z.string().url().max(1000) });

export async function POST(request: NextRequest) {
  try {
    const corpo = await lerCorpo(request, inscricaoSchema);
    if (corpo.error) return corpo.error;
    const { endpoint, keys, igreja_id: igrejaId, locale } = corpo.data;
    const admin = getSupabaseAdmin();

    if (igrejaId) {
      const { data: igreja } = await admin.from('igrejas').select('id').eq('id', igrejaId).eq('ativo', true).maybeSingle();
      if (!igreja) return NextResponse.json({ error: 'Igreja inválida.' }, { status: 400 });
    }

    const user = await getAuthenticatedUserFromServerCookies(request);
    const acesso = user ? await findUsuarioAcessoByAuthOrEmail(admin, user.id, user.email) : null;

    const { data: existente } = await admin
      .from('web_push_inscricoes')
      .select('id, igreja_id, auth_user_id')
      .eq('endpoint', endpoint)
      .maybeSingle();

    const dados = {
      endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
      // Sem nova igreja, mantém a que o aparelho já seguia.
      igreja_id: igrejaId || existente?.igreja_id || acesso?.igreja_id || null,
      receber_boletim: true,
      locale: locale || 'pt',
      user_agent: request.headers.get('user-agent')?.slice(0, 300) || null,
      atualizado_em: new Date().toISOString(),
      // Uma inscrição feita sem login (no boletim) não apaga quem já se identificou.
      ...(user
        ? {
            auth_user_id: user.id,
            usuario_acesso_id: acesso?.id || null,
            pessoa_id: acesso?.pessoa_id || null,
            eh_superadmin: isSuperAdmin(user.email),
          }
        : {}),
    };

    const { error } = await admin.from('web_push_inscricoes').upsert(dados, { onConflict: 'endpoint' });
    if (error) throw error;

    return NextResponse.json({ success: true, identificado: Boolean(user || existente?.auth_user_id) });
  } catch (error) {
    console.error('Erro ao inscrever aparelho para notificações:', error);
    return NextResponse.json({ error: 'Não foi possível ativar as notificações.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const corpo = await lerCorpo(request, remocaoSchema);
    if (corpo.error) return corpo.error;
    const { error } = await getSupabaseAdmin().from('web_push_inscricoes').delete().eq('endpoint', corpo.data.endpoint);
    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Erro ao remover inscrição de notificações:', error);
    return NextResponse.json({ error: 'Não foi possível desativar as notificações.' }, { status: 500 });
  }
}
