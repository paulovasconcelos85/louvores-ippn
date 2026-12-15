'use client';

import { useEffect } from 'react';
import { MessageCircle, X } from 'lucide-react';
import { diaPorExtenso, equipeParaMostrar, horaCurta, rotuloCategoria } from '@/lib/escalas';

type Traduzir = (pt: string, es: string, en: string) => string;

/**
 * A escala em tela cheia, limpa e com letra grande, para tirar print e mandar
 * no grupo. Embaixo, a opção de mandar como texto.
 */
export function FolhaDaEscala({
  escala,
  nomeIgreja,
  intlLocale,
  tr,
  onEnviarTexto,
  onFechar,
}: {
  escala: {
    titulo: string;
    data: string;
    hora_inicio: string | null;
    observacoes?: string | null;
    escalas_funcoes: Parameters<typeof equipeParaMostrar>[0];
  };
  nomeIgreja?: string | null;
  intlLocale: string;
  tr: Traduzir;
  onEnviarTexto: () => void;
  onFechar: () => void;
}) {
  const areas = equipeParaMostrar(escala.escalas_funcoes);

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => e.key === 'Escape' && onFechar();
    window.addEventListener('keydown', aoTeclar);
    const rolagem = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', aoTeclar);
      document.body.style.overflow = rolagem;
    };
  }, [onFechar]);

  return (
    <div role="dialog" aria-modal="true" aria-label={escala.titulo} className="fixed inset-0 z-[80] flex flex-col bg-white">
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-md px-6 pb-8 pt-10">
          <h2 className="text-3xl font-bold leading-tight text-slate-900">{escala.titulo}</h2>
          <p className="mt-2 text-xl text-slate-700">
            {diaPorExtenso(escala.data, intlLocale)}
            {escala.hora_inicio && <span className="font-bold text-slate-900"> · {horaCurta(escala.hora_inicio)}</span>}
          </p>

          {areas.length === 0 ? (
            <p className="mt-10 text-xl text-slate-500">{tr('Equipe ainda não montada.', 'Equipo aún no armado.', 'Team not set yet.')}</p>
          ) : (
            areas.map(({ categoria, pessoas }) => (
              <section key={categoria} className="mt-8">
                <h3 className="mb-2 text-sm font-bold uppercase tracking-wider text-emerald-700">{rotuloCategoria(categoria, tr)}</h3>
                <ul className="space-y-2">
                  {pessoas.map(({ nome, papeis }) => (
                    <li key={nome + papeis.join()} className="flex items-baseline justify-between gap-4">
                      <span className="text-2xl font-semibold text-slate-900">{nome}</span>
                      <span className="text-right text-lg text-slate-500">{papeis.join(', ')}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}

          {escala.observacoes?.trim() && <p className="mt-8 text-lg text-slate-700">{escala.observacoes.trim()}</p>}
          {nomeIgreja && <p className="mt-10 text-base text-slate-400">{nomeIgreja}</p>}
        </div>
      </div>

      <div className="border-t border-slate-100 bg-white px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        <p className="mb-2 text-center text-xs text-slate-500">
          {tr('Tire um print desta tela ou envie como texto.', 'Haz una captura de esta pantalla o envíala como texto.', 'Take a screenshot of this screen or send it as text.')}
        </p>
        <div className="mx-auto flex max-w-md gap-2">
          <button
            type="button"
            onClick={onFechar}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-slate-300 px-4 text-base font-semibold text-slate-700 hover:bg-slate-50"
          >
            <X className="h-5 w-5" />
            {tr('Fechar', 'Cerrar', 'Close')}
          </button>
          <button
            type="button"
            onClick={onEnviarTexto}
            className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 text-base font-semibold text-white hover:bg-emerald-800"
          >
            <MessageCircle className="h-5 w-5" />
            {tr('Enviar texto no WhatsApp', 'Enviar texto por WhatsApp', 'Send text on WhatsApp')}
          </button>
        </div>
      </div>
    </div>
  );
}
