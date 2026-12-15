'use client';

import { useState } from 'react';
import { BellRing, Loader2 } from 'lucide-react';
import { useLocale } from '@/i18n/provider';
import { porIdioma } from '@/i18n/por-idioma';
import { buildAuthenticatedHeaders } from '@/lib/auth-headers';

/**
 * "Avisar a igreja": manda a notificação de boletim pronto para todos os
 * aparelhos que pediram o aviso. Pede confirmação, e cada dia só avisa uma vez.
 */
export function AvisarIgreja({ igrejaId, dia }: { igrejaId: string; dia: string }) {
  const locale = useLocale();
  const tr = (pt: string, es: string, en: string) => porIdioma(locale, pt, es, en);
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  const avisar = async () => {
    setEnviando(true);
    setResultado(null);
    try {
      const resposta = await fetch('/api/push/boletim', {
        method: 'POST',
        headers: await buildAuthenticatedHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ igreja_id: igrejaId, dia }),
      });
      const corpo = await resposta.json().catch(() => ({}));
      if (!resposta.ok) throw new Error(corpo.error || 'ERRO');
      setResultado({
        tipo: 'ok',
        texto: corpo.jaAvisado
          ? tr('A igreja já foi avisada deste boletim.', 'La iglesia ya fue avisada de este boletín.', 'The church was already notified about this bulletin.')
          : corpo.avisados === 0
            ? tr('Ninguém pediu aviso do boletim ainda.', 'Nadie pidió aviso del boletín todavía.', 'Nobody has asked for bulletin alerts yet.')
            : tr(
                `Aviso enviado para ${corpo.avisados} ${corpo.avisados === 1 ? 'aparelho' : 'aparelhos'}.`,
                `Aviso enviado a ${corpo.avisados} ${corpo.avisados === 1 ? 'dispositivo' : 'dispositivos'}.`,
                `Alert sent to ${corpo.avisados} ${corpo.avisados === 1 ? 'device' : 'devices'}.`
              ),
      });
      setConfirmando(false);
    } catch (erro) {
      setResultado({
        tipo: 'erro',
        texto:
          erro instanceof Error && erro.message !== 'ERRO'
            ? erro.message
            : tr('Não foi possível avisar a igreja.', 'No se pudo avisar a la iglesia.', 'Could not notify the church.'),
      });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="flex flex-col items-start gap-2">
      {confirmando ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3">
          <p className="text-sm font-medium text-amber-900">
            {tr(
              'Avisar agora todos que pediram o aviso do boletim? Faça isso com o boletim pronto: o aviso sai uma vez só.',
              '¿Avisar ahora a todos los que pidieron el aviso del boletín? Hazlo con el boletín listo: el aviso sale una sola vez.',
              'Notify everyone who asked for bulletin alerts now? Do it once the bulletin is ready: the alert goes out only once.'
            )}
          </p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => void avisar()}
              disabled={enviando}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellRing className="h-4 w-4" />}
              {tr('Sim, avisar', 'Sí, avisar', 'Yes, notify')}
            </button>
            <button
              type="button"
              onClick={() => setConfirmando(false)}
              disabled={enviando}
              className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              {tr('Cancelar', 'Cancelar', 'Cancel')}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => { setResultado(null); setConfirmando(true); }}
          className="inline-flex items-center gap-2 rounded-2xl border border-emerald-200 bg-white px-4 py-2.5 text-sm font-bold text-emerald-700 transition-colors hover:bg-emerald-50"
        >
          <BellRing className="h-4 w-4" />
          {tr('Avisar a igreja', 'Avisar a la iglesia', 'Notify the church')}
        </button>
      )}
      {resultado && (
        <p role="status" className={`text-sm ${resultado.tipo === 'ok' ? 'text-emerald-800' : 'text-red-700'}`}>
          {resultado.texto}
        </p>
      )}
    </div>
  );
}
