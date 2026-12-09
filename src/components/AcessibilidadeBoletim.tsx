'use client';

import { useEffect, useRef, useState } from 'react';
import { Pause, Play, SkipBack, SkipForward, Square, X } from 'lucide-react';
import {
  PREFERENCIAS_PADRAO,
  TAMANHOS_LETRA,
  type PreferenciasLeitura,
} from '@/hooks/usePreferenciasLeitura';
import type { LeitorVoz } from '@/hooks/useLeitorVoz';
import type { Locale } from '@/i18n/config';
import { porIdioma } from '@/i18n/por-idioma';

const botaoGrande =
  'inline-flex min-h-[52px] items-center justify-center gap-2 rounded-md border-2 border-[#1e1208]/30 bg-white px-3 text-[19px] leading-tight text-[#1e1208] transition-colors hover:border-[#1e1208] disabled:opacity-40';
const botaoCheio =
  'inline-flex min-h-[52px] items-center justify-center gap-2 rounded-md bg-[#8b2a1d] px-4 text-[20px] leading-tight text-[#fffcf4] transition-colors hover:bg-[#6f2015]';

// Faixa clara que acompanha o dedo ou o mouse; o resto da tela escurece.
function ReguaLeitura() {
  const [y, setY] = useState<number | null>(null);

  useEffect(() => {
    const mover = (event: PointerEvent) => setY(event.clientY);
    const tocar = (event: TouchEvent) => setY(event.touches[0]?.clientY ?? null);
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerdown', mover);
    window.addEventListener('touchmove', tocar, { passive: true });
    return () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerdown', mover);
      window.removeEventListener('touchmove', tocar);
    };
  }, []);

  const centro = y === null ? '40vh' : `${y}px`;
  const sombra = 'pointer-events-none fixed inset-x-0 z-40 bg-black/45';
  return (
    <div aria-hidden="true" data-nao-ler>
      <div className={`${sombra} top-0 border-b-2 border-[#8b2a1d]`} style={{ height: `max(0px, calc(${centro} - 3.5rem))` }} />
      <div className={`${sombra} bottom-0 border-t-2 border-[#8b2a1d]`} style={{ top: `calc(${centro} + 3.5rem)` }} />
    </div>
  );
}

export default function AcessibilidadeBoletim({
  locale,
  preferencias,
  onAlterar,
  leitor,
}: {
  locale: Locale;
  preferencias: PreferenciasLeitura;
  onAlterar: (mudanca: Partial<PreferenciasLeitura>) => void;
  leitor: LeitorVoz;
}) {
  const tr = (pt: string, es: string, en: string) => porIdioma(locale, pt, es, en);
  const [aberto, setAberto] = useState(false);
  const painelRef = useRef<HTMLDivElement>(null);
  const abrirRef = useRef<HTMLButtonElement>(null);
  const lendo = leitor.estado !== 'parado';

  useEffect(() => {
    if (aberto) painelRef.current?.focus();
  }, [aberto]);

  const fechar = () => {
    setAberto(false);
    requestAnimationFrame(() => abrirRef.current?.focus());
  };

  const opcoes: Array<{ chave: 'letraSimples' | 'espacoAmplo' | 'altoContraste' | 'regua'; rotulo: string; ajuda: string }> = [
    {
      chave: 'letraSimples',
      rotulo: tr('Letra mais simples', 'Letra más simple', 'Simpler typeface'),
      ajuda: tr('Sem enfeites, fácil de distinguir', 'Sin adornos, fácil de distinguir', 'Plain and easy to tell apart'),
    },
    {
      chave: 'espacoAmplo',
      rotulo: tr('Mais espaço entre as linhas', 'Más espacio entre líneas', 'More line spacing'),
      ajuda: tr('Ajuda quem se perde na leitura', 'Ayuda a no perderse al leer', 'Helps you keep your place'),
    },
    {
      chave: 'altoContraste',
      rotulo: tr('Preto no branco', 'Negro sobre blanco', 'Black on white'),
      ajuda: tr('Contraste forte para enxergar melhor', 'Contraste fuerte para ver mejor', 'Strong contrast'),
    },
    {
      chave: 'regua',
      rotulo: tr('Régua de leitura', 'Regla de lectura', 'Reading ruler'),
      ajuda: tr('Faixa que acompanha o dedo ou o mouse', 'Franja que sigue el dedo o el ratón', 'A band that follows your finger or mouse'),
    },
  ];

  const textoTamanho = `${Math.round(TAMANHOS_LETRA[preferencias.tamanho] * 100)}%`;

  return (
    <div data-nao-ler className="font-garamond print:hidden">
      {preferencias.regua ? <ReguaLeitura /> : null}

      {lendo ? (
        <div
          role="group"
          aria-label={tr('Leitor em voz alta', 'Lector en voz alta', 'Read aloud player')}
          className="fixed inset-x-3 bottom-[4.5rem] z-[60] mx-auto flex max-w-md items-stretch gap-2 rounded-lg border border-[#1e1208]/30 bg-[#fffcf4] p-2 shadow-xl"
        >
          <button type="button" className={botaoGrande} onClick={() => leitor.pular(-1)} aria-label={tr('Voltar um trecho', 'Retroceder', 'Back')}>
            <SkipBack className="h-6 w-6" aria-hidden />
          </button>
          <button
            type="button"
            className={`${botaoCheio} flex-1`}
            onClick={leitor.estado === 'lendo' ? leitor.pausar : leitor.continuar}
          >
            {leitor.estado === 'lendo' ? <Pause className="h-6 w-6" aria-hidden /> : <Play className="h-6 w-6" aria-hidden />}
            {leitor.estado === 'lendo' ? tr('Pausar', 'Pausar', 'Pause') : tr('Continuar', 'Continuar', 'Resume')}
          </button>
          <button type="button" className={botaoGrande} onClick={() => leitor.pular(1)} aria-label={tr('Pular um trecho', 'Saltar', 'Skip')}>
            <SkipForward className="h-6 w-6" aria-hidden />
          </button>
          <button type="button" className={botaoGrande} onClick={leitor.parar} aria-label={tr('Parar a leitura', 'Detener la lectura', 'Stop reading')}>
            <Square className="h-5 w-5" aria-hidden />
          </button>
        </div>
      ) : null}

      <button
        ref={abrirRef}
        type="button"
        aria-expanded={aberto}
        aria-haspopup="dialog"
        onClick={() => setAberto((valor) => !valor)}
        className="fixed bottom-3 right-3 z-[65] inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[#8b2a1d] px-4 text-[18px] leading-none text-[#fffcf4] shadow-lg transition-colors hover:bg-[#6f2015] sm:text-[20px]"
      >
        <span aria-hidden="true" className="text-[22px]">Aa</span>
        {tr('Letra e voz', 'Letra y voz', 'Text & voice')}
      </button>

      {aberto ? (
        <div
          ref={painelRef}
          role="dialog"
          aria-label={tr('Ajustes de leitura', 'Ajustes de lectura', 'Reading settings')}
          tabIndex={-1}
          onKeyDown={(event) => {
            if (event.key === 'Escape') fechar();
          }}
          className="fixed bottom-3 left-3 right-3 z-[75] max-h-[85dvh] overflow-y-auto rounded-lg border border-[#1e1208]/30 bg-[#fffcf4] p-4 text-[#1e1208] shadow-2xl outline-none sm:left-auto sm:w-[420px] sm:p-5"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[26px] leading-tight">{tr('Ajustes de leitura', 'Ajustes de lectura', 'Reading settings')}</h2>
            <button type="button" onClick={fechar} className="inline-flex h-12 w-12 items-center justify-center rounded-full hover:bg-[#1e1208]/5" aria-label={tr('Fechar ajustes', 'Cerrar ajustes', 'Close settings')}>
              <X className="h-6 w-6" aria-hidden />
            </button>
          </div>

          {leitor.suportado ? (
            <div className="mt-3 space-y-2">
              <button
                type="button"
                className={`${botaoCheio} w-full`}
                onClick={() => {
                  setAberto(false);
                  leitor.ouvir();
                }}
              >
                <Play className="h-6 w-6" aria-hidden />
                {tr('Ouvir o boletim', 'Escuchar el boletín', 'Listen to the bulletin')}
              </button>
              <div className="grid grid-cols-3 gap-2" role="group" aria-label={tr('Velocidade da voz', 'Velocidad de la voz', 'Voice speed')}>
                {([
                  [0.75, tr('Devagar', 'Lento', 'Slow')],
                  [1, 'Normal'],
                  [1.25, tr('Rápido', 'Rápido', 'Fast')],
                ] as Array<[number, string]>).map(([valor, rotulo]) => (
                  <button
                    key={valor}
                    type="button"
                    aria-pressed={preferencias.velocidade === valor}
                    onClick={() => onAlterar({ velocidade: valor })}
                    className={`${botaoGrande} ${preferencias.velocidade === valor ? '!border-[#8b2a1d] !bg-[#8b2a1d]/10' : ''}`}
                  >
                    {rotulo}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <p className="mt-5 text-[19px]">{tr('Tamanho da letra', 'Tamaño de la letra', 'Text size')}</p>
          <div className="mt-1 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <button
              type="button"
              className={botaoGrande}
              disabled={preferencias.tamanho === 0}
              onClick={() => onAlterar({ tamanho: preferencias.tamanho - 1 })}
              aria-label={tr('Diminuir a letra', 'Reducir la letra', 'Smaller text')}
            >
              <span aria-hidden="true">A−</span>
            </button>
            <span className="min-w-[4.5rem] text-center text-[20px]" aria-live="polite">{textoTamanho}</span>
            <button
              type="button"
              className={`${botaoGrande} text-[26px]`}
              disabled={preferencias.tamanho === TAMANHOS_LETRA.length - 1}
              onClick={() => onAlterar({ tamanho: preferencias.tamanho + 1 })}
              aria-label={tr('Aumentar a letra', 'Aumentar la letra', 'Larger text')}
            >
              <span aria-hidden="true">A+</span>
            </button>
          </div>

          <div className="mt-4 divide-y divide-dotted divide-[#1e1208]/25 border-t border-dotted border-[#1e1208]/25">
            {opcoes.map(({ chave, rotulo, ajuda }) => (
              <label key={chave} className="flex min-h-[60px] cursor-pointer items-center justify-between gap-4 py-2">
                <span>
                  <span className="block text-[20px] leading-tight">{rotulo}</span>
                  <span className="block text-[17px] leading-snug text-[#5a4030]">{ajuda}</span>
                </span>
                <input
                  type="checkbox"
                  checked={preferencias[chave]}
                  onChange={(event) => onAlterar({ [chave]: event.target.checked })}
                  className="h-7 w-7 flex-shrink-0 accent-[#8b2a1d]"
                />
              </label>
            ))}
          </div>

          <button type="button" className={`${botaoGrande} mt-3 w-full`} onClick={() => onAlterar(PREFERENCIAS_PADRAO)}>
            {tr('Voltar ao normal', 'Volver a lo normal', 'Reset')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
