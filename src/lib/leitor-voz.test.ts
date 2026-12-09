import { describe, expect, it } from 'vitest';
import { dividirEmFalas, limparTextoParaVoz } from './leitor-voz';

describe('dividirEmFalas', () => {
  it('não devolve nada para texto vazio', () => {
    expect(dividirEmFalas('  \n ')).toEqual([]);
  });

  it('junta frases curtas e respeita o tamanho máximo', () => {
    expect(dividirEmFalas('Um. Dois. Três.', 100)).toEqual(['Um. Dois. Três.']);
    expect(dividirEmFalas('Primeira frase. Segunda frase.', 18)).toEqual(['Primeira frase.', 'Segunda frase.']);
  });

  it('quebra frase longa sem perder palavras', () => {
    const texto = Array.from({ length: 120 }, (_, i) => `palavra${i}`).join(' ');
    const falas = dividirEmFalas(texto, 80);
    expect(falas.every((fala) => fala.length <= 80)).toBe(true);
    expect(falas.join(' ')).toBe(texto);
  });

  it('corta texto sem espaços em vez de travar', () => {
    expect(dividirEmFalas('a'.repeat(25), 10)).toEqual(['a'.repeat(10), 'a'.repeat(10), 'a'.repeat(5)]);
  });
});

describe('limparTextoParaVoz', () => {
  it('tira ornamentos e links e lê o versículo separado do capítulo', () => {
    expect(limparTextoParaVoz('❧ Veja Romanos 8.1 https://a.com/x')).toBe('Veja Romanos 8, 1');
  });
});
