import { buildAuthenticatedHeaders } from '@/lib/auth-headers';
import { resolveApiErrorMessage, resolveApiSuccessMessage } from '@/lib/api-feedback';
import { getStoredChurchId } from '@/lib/church-utils';
import type { Locale } from '@/i18n/config';

export type ResultadoExclusao =
  | { success: true; message: string; messageCode?: string }
  | { success: false; error: string; cancelado?: boolean };

/**
 * Exclui uma pessoa. Se ela tem histórico (escalas, lançamentos), a API recusa
 * e diz o que seria desvinculado; aqui se pede a confirmação e tenta de novo.
 */
export async function excluirPessoa(id: string, locale: Locale, forcar = false): Promise<ResultadoExclusao> {
  try {
    const params = new URLSearchParams();
    const igrejaId = getStoredChurchId();
    if (igrejaId) params.set('igreja_id', igrejaId);
    if (forcar) params.set('forcar', '1');

    const response = await fetch(`/api/pessoas/${id}?${params.toString()}`, {
      method: 'DELETE',
      headers: await buildAuthenticatedHeaders(),
    });
    const payload = await response.json();

    if (response.ok) {
      return {
        success: true,
        message: resolveApiSuccessMessage(locale, payload, payload.message),
        messageCode: payload.messageCode,
      };
    }

    const error = resolveApiErrorMessage(locale, payload, 'Erro ao excluir pessoa');
    if (payload.code === 'PERSON_HAS_HISTORY' && !forcar) {
      if (!window.confirm(error)) return { success: false, error: '', cancelado: true };
      return excluirPessoa(id, locale, true);
    }
    return { success: false, error };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Erro ao excluir pessoa' };
  }
}
