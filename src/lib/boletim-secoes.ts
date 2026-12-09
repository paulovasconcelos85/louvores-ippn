// Tipos que a igreja cadastra à mão em "+ Nova seção". Os demais (liturgia,
// palavra pastoral, eventos...) são montados pelo sistema e não se repetem.
const TIPOS_JUNTAVEIS = new Set(['avisos', 'oracao', 'agenda', 'informativo', 'outro']);

const chaveTitulo = (titulo: string) => titulo.trim().toLowerCase();

// Duas seções do mesmo tipo e com o mesmo título (ex.: dois "Informativo",
// cada um com uma notícia) viram uma só, na posição da primeira.
// Títulos diferentes continuam separados: aí foi escolha da igreja.
export function juntarSecoesRepetidas<
  Item,
  Secao extends { tipo: string; titulo: string; itens: Item[] },
>(secoes: Secao[]): Secao[] {
  const resultado: Secao[] = [];
  const posicoes = new Map<string, number>();

  for (const secao of secoes) {
    const chave = `${secao.tipo}:${chaveTitulo(secao.titulo)}`;
    const posicao = posicoes.get(chave);

    if (posicao !== undefined) {
      const anterior = resultado[posicao];
      resultado[posicao] = { ...anterior, itens: [...anterior.itens, ...secao.itens] };
      continue;
    }

    if (TIPOS_JUNTAVEIS.has(secao.tipo)) posicoes.set(chave, resultado.length);
    resultado.push(secao);
  }

  return resultado;
}

// "+ Nova seção" de um tipo que já existe com o título padrão abre a seção que
// já está lá, em vez de criar outra igual. "Outros" é genérico: sempre cria.
export function indiceSecaoExistente(
  secoes: Array<{ tipo: string; titulo: string }>,
  tipo: string,
  titulosPadrao: string[],
): number {
  if (tipo === 'outro') return -1;
  const padrao = new Set(titulosPadrao.map(chaveTitulo));
  return secoes.findIndex((secao) => secao.tipo === tipo && padrao.has(chaveTitulo(secao.titulo)));
}
