import { jsPDF } from 'jspdf';

export interface ListaComungantesOpts {
  igrejaNome: string;
  /** Endereço ou cidade, abaixo do nome da igreja. */
  igrejaLocal: string;
  /** Cidade para o local e data das assinaturas. */
  cidade: string;
  logo: { dataUrl: string; proporcao: number } | null;
  intlLocale: string;
  tr: (pt: string, es: string, en: string) => string;
}

/** Baixa o logo da igreja como PNG; sem logo (ou em caso de erro), devolve null. */
export async function carregarLogoIgreja(url: string | null | undefined): Promise<ListaComungantesOpts['logo']> {
  if (!url) return null;
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const imagem = await createImageBitmap(await response.blob());
    const escala = Math.min(1, 400 / Math.max(imagem.width, imagem.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(imagem.width * escala);
    canvas.height = Math.round(imagem.height * escala);
    canvas.getContext('2d')?.drawImage(imagem, 0, 0, canvas.width, canvas.height);
    return { dataUrl: canvas.toDataURL('image/png'), proporcao: imagem.width / imagem.height };
  } catch {
    return null;
  }
}

/**
 * Rol de comungantes para assembleia, com espaço de assinatura. O timbre da
 * igreja sai só na primeira página; nas demais repete-se a linha de títulos.
 */
export function criarListaComungantesPdf(
  membros: Array<{ nome: string; telefone: string }>,
  { igrejaNome, igrejaLocal, cidade, logo, intlLocale, tr }: ListaComungantesOpts
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  const centro = pw / 2;
  const margem = 18;
  const largura = pw - margem * 2;
  const limite = ph - 20;
  const alturaLinha = 9;
  const tinta: [number, number, number] = [40, 30, 22];
  const suave: [number, number, number] = [110, 98, 86];
  const fio: [number, number, number] = [190, 178, 160];

  const titulo = tr('Rol de Membros Comungantes', 'Rol de Miembros Comulgantes', 'Roll of Communicant Members');
  const colunas = [
    { rotulo: tr('Nº', 'Nº', 'No.'), w: 12 },
    { rotulo: tr('Nome', 'Nombre', 'Name'), w: 70 },
    { rotulo: tr('Telefone', 'Teléfono', 'Phone'), w: 34 },
    { rotulo: tr('Assinatura', 'Firma', 'Signature'), w: largura - 116 },
  ];
  const xs = colunas.reduce<number[]>((acc, col, i) => [...acc, i === 0 ? margem : acc[i - 1] + colunas[i - 1].w], []);

  const escrever = (texto: string, x: number, y: number, tamanho: number, estilo = 'normal', cor = tinta, align: 'left' | 'center' | 'right' = 'left') => {
    doc.setFont('times', estilo);
    doc.setFontSize(tamanho);
    doc.setTextColor(...cor);
    doc.text(texto, x, y, { align });
  };

  // ── Timbre ──
  let y = 16;
  if (logo) {
    const altura = Math.min(22, 60 / logo.proporcao);
    doc.addImage(logo.dataUrl, 'PNG', centro - (altura * logo.proporcao) / 2, y, altura * logo.proporcao, altura);
    y += altura + 8;
  } else {
    y += 4;
  }
  doc.setFont('times', 'bold');
  doc.setFontSize(18);
  for (const linha of doc.splitTextToSize(igrejaNome, largura) as string[]) {
    escrever(linha, centro, y, 18, 'bold', tinta, 'center');
    y += 7;
  }
  if (igrejaLocal) {
    doc.setFont('times', 'italic');
    doc.setFontSize(10.5);
    for (const linha of doc.splitTextToSize(igrejaLocal, largura) as string[]) {
      escrever(linha, centro, y - 1, 10.5, 'italic', suave, 'center');
      y += 5;
    }
  }
  y += 1;
  doc.setDrawColor(...fio);
  doc.setLineWidth(0.5);
  doc.line(margem, y, pw - margem, y);
  doc.setLineWidth(0.2);
  doc.line(margem, y + 1, pw - margem, y + 1);
  y += 10;
  escrever(titulo, centro, y, 15, 'bold', tinta, 'center');
  y += 5.5;
  escrever(
    tr(
      'Membros em plena comunhão, aptos a votar (Art. 12–13, CI/IPB)',
      'Miembros en plena comunión, habilitados para votar (Art. 12–13, CI/IPB)',
      'Members in full communion, eligible to vote (Art. 12–13, CI/IPB)'
    ),
    centro, y, 10.5, 'italic', suave, 'center'
  );
  y += 7;

  // ── Tabela ──
  const titulosDaTabela = () => {
    doc.setFillColor(240, 234, 222);
    doc.setDrawColor(...fio);
    doc.setLineWidth(0.2);
    doc.rect(margem, y, largura, 8, 'FD');
    colunas.forEach((col, i) =>
      i === 0
        ? escrever(col.rotulo, xs[i] + col.w / 2, y + 5.4, 10.5, 'bold', tinta, 'center')
        : escrever(col.rotulo, xs[i] + 2, y + 5.4, 10.5, 'bold')
    );
    xs.slice(1).forEach((x) => doc.line(x, y, x, y + 8));
    y += 8;
  };
  const novaPagina = () => {
    doc.addPage();
    y = 18;
  };

  titulosDaTabela();
  membros.forEach((membro, indice) => {
    doc.setFont('times', 'normal');
    doc.setFontSize(11);
    const nome = doc.splitTextToSize(membro.nome, colunas[1].w - 4) as string[];
    const altura = Math.max(alturaLinha, nome.length * 4.5 + 4);
    if (y + altura > limite) {
      novaPagina();
      titulosDaTabela();
    }
    doc.setDrawColor(...fio);
    doc.rect(margem, y, largura, altura);
    xs.slice(1).forEach((x) => doc.line(x, y, x, y + altura));
    const base = y + altura / 2 + 1.4;
    escrever(String(indice + 1), xs[0] + colunas[0].w / 2, base, 10.5, 'normal', suave, 'center');
    nome.forEach((linha, i) => escrever(linha, xs[1] + 2, base + (i - (nome.length - 1) / 2) * 4.5, 11));
    escrever(membro.telefone, xs[2] + 2, base, 10.5);
    y += altura;
  });

  // ── Fecho: total, data e assinaturas, sempre juntos ──
  if (y + 52 > limite) novaPagina();
  y += 8;
  escrever(
    `${tr('Total de membros comungantes', 'Total de miembros comulgantes', 'Total communicant members')}: ${membros.length}`,
    margem, y, 11, 'bold'
  );
  y += 14;
  const hoje = new Date().toLocaleDateString(intlLocale, { day: 'numeric', month: 'long', year: 'numeric' });
  escrever([cidade, hoje].filter(Boolean).join(', '), centro, y, 11, 'normal', tinta, 'center');
  y += 22;
  doc.setDrawColor(...tinta);
  [
    tr('Pastor', 'Pastor', 'Pastor'),
    tr('Secretário do Conselho', 'Secretario del Consejo', 'Clerk of Session'),
  ].forEach((papel, i) => {
    const x = margem + (i === 0 ? 0 : largura - 78);
    doc.line(x, y, x + 78, y);
    escrever(papel, x + 39, y + 5, 10.5, 'normal', suave, 'center');
  });

  // ── Rodapé ──
  const paginas = doc.getNumberOfPages();
  for (let p = 1; p <= paginas; p++) {
    doc.setPage(p);
    escrever(igrejaNome, margem, ph - 10, 9, 'italic', suave);
    escrever(`${p}/${paginas}`, pw - margem, ph - 10, 9, 'normal', suave, 'right');
  }
  return doc;
}
