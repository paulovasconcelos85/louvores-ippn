import { describe, expect, it } from 'vitest';
import { indiceSecaoExistente, juntarSecoesRepetidas } from './boletim-secoes';

const secao = (id: string, tipo: string, titulo: string, itens: string[]) => ({ id, tipo, titulo, itens });

describe('juntarSecoesRepetidas', () => {
  it('junta seções do mesmo tipo e título, na posição da primeira', () => {
    const r = juntarSecoesRepetidas([
      secao('a', 'informativo', 'Informativo', ['jantar']),
      secao('b', 'avisos', 'Avisos', ['x']),
      secao('c', 'informativo', ' informativo ', ['festa']),
    ]);
    expect(r.map((s) => [s.id, s.itens])).toEqual([
      ['a', ['jantar', 'festa']],
      ['b', ['x']],
    ]);
  });

  it('mantém separadas as de título diferente e as montadas pelo sistema', () => {
    const secoes = [
      secao('a', 'informativo', 'Informativo', ['1']),
      secao('b', 'informativo', 'Missões', ['2']),
      secao('c', 'liturgia', 'Liturgia', ['3']),
      secao('d', 'liturgia', 'Liturgia', ['4']),
    ];
    expect(juntarSecoesRepetidas(secoes)).toEqual(secoes);
  });

  it('não altera as seções recebidas', () => {
    const secoes = [secao('a', 'avisos', 'Avisos', ['1']), secao('b', 'avisos', 'Avisos', ['2'])];
    juntarSecoesRepetidas(secoes);
    expect(secoes[0].itens).toEqual(['1']);
  });
});

describe('indiceSecaoExistente', () => {
  const secoes = [secao('a', 'informativo', 'Missões', []), secao('b', 'informativo', 'Informativo', [])];

  it('acha a seção com o título padrão', () => {
    expect(indiceSecaoExistente(secoes, 'informativo', ['Informativo', 'Newsletter'])).toBe(1);
  });

  it('não acha quando o tipo é outro, ou só há título personalizado', () => {
    expect(indiceSecaoExistente(secoes, 'avisos', ['Avisos'])).toBe(-1);
    expect(indiceSecaoExistente(secoes.slice(0, 1), 'informativo', ['Informativo'])).toBe(-1);
    expect(indiceSecaoExistente([secao('a', 'outro', 'Outros', [])], 'outro', ['Outros'])).toBe(-1);
  });
});
