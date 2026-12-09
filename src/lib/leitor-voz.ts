// Funções puras do leitor em voz alta do boletim (ver hooks/useLeitorVoz.ts).

const TAMANHO_MAXIMO = 180;

// O Chrome interrompe falas longas (cerca de 15 s): o texto vai em pedaços
// curtos, quebrados no fim da frase e, se preciso, na vírgula ou no espaço.
export function dividirEmFalas(texto: string, maximo = TAMANHO_MAXIMO): string[] {
  const limpo = texto.replace(/\s+/g, ' ').trim();
  if (!limpo) return [];

  const frases = limpo.match(/.+?(?:[.!?…]+["”’)]*(?=\s|$)|$)/g) ?? [limpo];
  const falas: string[] = [];
  let atual = '';

  const guardar = () => {
    if (atual) falas.push(atual);
    atual = '';
  };

  for (const fraseBruta of frases) {
    let frase = fraseBruta.trim();

    while (frase.length > maximo) {
      guardar();
      const trecho = frase.slice(0, maximo);
      const virgula = Math.max(trecho.lastIndexOf(', '), trecho.lastIndexOf('; '));
      const corte = virgula > maximo / 3 ? virgula + 1 : trecho.lastIndexOf(' ');
      const fim = corte > 0 ? corte : maximo;
      falas.push(frase.slice(0, fim).trim());
      frase = frase.slice(fim).trim();
    }

    if (!frase) continue;
    if (atual && atual.length + 1 + frase.length > maximo) guardar();
    atual = atual ? `${atual} ${frase}` : frase;
  }

  guardar();
  return falas;
}

// Sinais que a voz leria de forma estranha ("asterisco", "florão").
export function limparTextoParaVoz(texto: string): string {
  return texto
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[❦❧✥✠¶♥♪*_#>•·→]+/g, ' ')
    .replace(/(\d)\.(\d)/g, '$1, $2')
    .replace(/\s+/g, ' ')
    .trim();
}
