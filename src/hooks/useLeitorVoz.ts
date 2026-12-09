'use client';

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { getHtmlLang, type Locale } from '@/i18n/config';
import { dividirEmFalas, limparTextoParaVoz } from '@/lib/leitor-voz';

export type EstadoLeitor = 'parado' | 'lendo' | 'pausado';

interface Bloco {
  elemento: HTMLElement;
  falas: string[];
}

const SELETOR = 'h1, h2, h3, h4, p, li, blockquote, summary, [data-ler]';
const IGNORAR = '[aria-hidden="true"], [data-nao-ler], sup, svg';

// Percorre o boletim na ordem da página. Um bloco dentro de outro (parágrafo
// numa citação) é lido uma vez só, pelo de fora. Textos recolhidos também entram.
function coletarBlocos(raiz: HTMLElement): Bloco[] {
  const blocos: Bloco[] = [];

  raiz.querySelectorAll<HTMLElement>(SELETOR).forEach((elemento) => {
    if (elemento.closest(IGNORAR) || elemento.parentElement?.closest(SELETOR)) return;

    const copia = elemento.cloneNode(true) as HTMLElement;
    copia.querySelectorAll(IGNORAR).forEach((no) => no.remove());
    // Sem isto, textos vizinhos ("Hino" + nome) sairiam grudados.
    copia.querySelectorAll('span, button, p, div, br').forEach((no) => no.after(' '));

    const falas = dividirEmFalas(limparTextoParaVoz(copia.textContent || ''));
    if (falas.length > 0) blocos.push({ elemento, falas });
  });

  return blocos;
}

// Leitor em voz alta com a voz do próprio aparelho: sem custo e sem enviar o
// texto a outro serviço. "Pausar" cancela e guarda a posição, porque o
// pause() nativo não funciona em boa parte dos celulares Android.
export function useLeitorVoz(raizRef: RefObject<HTMLElement | null>, locale: Locale, velocidade: number) {
  const [suportado, setSuportado] = useState(false);
  const [estado, setEstado] = useState<EstadoLeitor>('parado');
  const blocosRef = useRef<Bloco[]>([]);
  const posicaoRef = useRef({ bloco: 0, fala: 0 });
  // Cada cancelamento invalida os eventos das falas anteriores.
  const sessaoRef = useRef(0);
  const marcadoRef = useRef<HTMLElement | null>(null);
  const velocidadeRef = useRef(velocidade);
  // Guarda a fala atual: o Chrome pode descartá-la e nunca avisar que terminou.
  const falaRef = useRef<SpeechSynthesisUtterance | null>(null);

  const marcar = useCallback((elemento: HTMLElement | null) => {
    if (marcadoRef.current === elemento) return;
    marcadoRef.current?.removeAttribute('data-lendo');
    marcadoRef.current = elemento;
    if (!elemento) return;

    elemento.setAttribute('data-lendo', '');
    const recolhido = elemento.closest('details');
    if (recolhido && elemento.tagName !== 'SUMMARY') recolhido.open = true;
    const semMovimento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    elemento.scrollIntoView({ block: 'center', behavior: semMovimento ? 'auto' : 'smooth' });
  }, []);

  const calar = useCallback(() => {
    sessaoRef.current += 1;
    window.speechSynthesis?.cancel();
  }, []);

  const parar = useCallback(() => {
    calar();
    marcar(null);
    blocosRef.current = [];
    setEstado('parado');
  }, [calar, marcar]);

  const falar = useCallback(() => {
    calar();
    const sessao = sessaoRef.current;

    const proxima = () => {
      if (sessao !== sessaoRef.current) return;
      const { bloco, fala } = posicaoRef.current;
      const atual = blocosRef.current[bloco];

      if (!atual) {
        parar();
        return;
      }
      if (fala >= atual.falas.length) {
        posicaoRef.current = { bloco: bloco + 1, fala: 0 };
        proxima();
        return;
      }

      marcar(atual.elemento);
      const idioma = getHtmlLang(locale);
      const utterance = new SpeechSynthesisUtterance(atual.falas[fala]);
      const vozes = window.speechSynthesis.getVoices();
      const normalizar = (lang: string) => lang.replace('_', '-').toLowerCase();
      const voz =
        vozes.find((v) => normalizar(v.lang) === idioma.toLowerCase()) ||
        vozes.find((v) => normalizar(v.lang).startsWith(idioma.slice(0, 2)));
      utterance.lang = voz?.lang || idioma;
      if (voz) utterance.voice = voz;
      utterance.rate = velocidadeRef.current;
      utterance.onend = () => {
        if (sessao !== sessaoRef.current) return;
        posicaoRef.current = { bloco, fala: fala + 1 };
        proxima();
      };
      utterance.onerror = () => {
        if (sessao === sessaoRef.current) parar();
      };
      falaRef.current = utterance;
      window.speechSynthesis.speak(utterance);
    };

    setEstado('lendo');
    proxima();
  }, [calar, locale, marcar, parar]);

  // Sem argumento lê o boletim todo; com um elemento, só aquela parte.
  const ouvir = useCallback(
    (alvo?: HTMLElement | null) => {
      const raiz = alvo ?? raizRef.current;
      if (!raiz) return;
      blocosRef.current = coletarBlocos(raiz);
      posicaoRef.current = { bloco: 0, fala: 0 };
      if (blocosRef.current.length > 0) falar();
    },
    [falar, raizRef]
  );

  const pausar = useCallback(() => {
    calar();
    setEstado('pausado');
  }, [calar]);

  const pular = useCallback(
    (passo: 1 | -1) => {
      const destino = Math.max(0, posicaoRef.current.bloco + passo);
      if (destino >= blocosRef.current.length) {
        parar();
        return;
      }
      posicaoRef.current = { bloco: destino, fala: 0 };
      falar();
    },
    [falar, parar]
  );

  useEffect(() => {
    const disponivel = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
    setSuportado(disponivel);
    if (!disponivel) return;
    window.speechSynthesis.getVoices(); // adianta o carregamento da lista de vozes

    window.addEventListener('pagehide', parar);
    return () => {
      window.removeEventListener('pagehide', parar);
      parar();
    };
  }, [parar]);

  // Mudou a velocidade no meio da leitura: recomeça a frase atual já no novo ritmo.
  useEffect(() => {
    if (velocidadeRef.current === velocidade) return;
    velocidadeRef.current = velocidade;
    if (estado === 'lendo') falar();
  }, [velocidade, estado, falar]);

  return { suportado, estado, ouvir, pausar, continuar: falar, parar, pular };
}

export type LeitorVoz = ReturnType<typeof useLeitorVoz>;
