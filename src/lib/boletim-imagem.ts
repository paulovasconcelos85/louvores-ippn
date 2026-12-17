'use client';

// Imagem do boletim para mandar no WhatsApp: um resumo de uma olhada
// (igreja, data, trecho da pastoral, louvores e o link). Desenhada no próprio
// aparelho, com as fontes e cores do boletim, sem servidor nem biblioteca.

export interface DadosImagemBoletim {
  igreja: string;
  /** Ex.: "Domingo, 20 de dezembro de 2026". */
  data: string;
  pastoral: { titulo: string; texto: string; autor: string } | null;
  louvores: { titulo: string; itens: string[] } | null;
  /** Calendário da IPB na semana, já formatado: "Sexta, 25 · Natal". */
  datas: string[];
  /** Ex.: "oikoshub.org/ippn-manaus". */
  link: string;
  chamada: string;
  logoUrl: string | null;
  /** Famílias de fonte do CSS (next/font). */
  fonteTitulo: string;
  fonteTexto: string;
}

const LARGURA = 1080;
const ALTURA = 1350;
const MARGEM = 96;
const PAPEL = '#fffcf4';
const TINTA = '#1e1208';
const TEXTO = '#2a1a0e';
const VERMELHO = '#8b2a1d';
const SEPIA = '#7a5c40';

/** Tira a marcação do editor (negrito, itálico, títulos) e junta as linhas. */
export function textoCorrido(texto: string) {
  return texto
    .replace(/\*\*(.+?)\*\*|__(.+?)__|\*(.+?)\*|_(.+?)_/g, (_m, a, b, c, d) => a ?? b ?? c ?? d ?? '')
    .split('\n')
    .map((linha) => linha.replace(/^\s*(#+|>|[-•*])\s*/, '').trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Quebra o texto em linhas que cabem na largura; corta com reticências. */
function quebrar(ctx: CanvasRenderingContext2D, texto: string, largura: number, maxLinhas: number) {
  const palavras = texto.split(' ');
  const linhas: string[] = [];
  let atual = '';

  for (const palavra of palavras) {
    const tentativa = atual ? `${atual} ${palavra}` : palavra;
    if (ctx.measureText(tentativa).width <= largura || !atual) {
      atual = tentativa;
      continue;
    }
    linhas.push(atual);
    atual = palavra;
    if (linhas.length === maxLinhas) break;
  }
  if (linhas.length < maxLinhas && atual) linhas.push(atual);

  const cortou = linhas.join(' ').length < texto.length;
  if (cortou && linhas.length > 0) {
    let ultima = linhas[linhas.length - 1];
    while (ultima && ctx.measureText(`${ultima}…`).width > largura) {
      ultima = ultima.replace(/\s*\S+$/, '');
    }
    linhas[linhas.length - 1] = `${ultima.replace(/[,;:.]$/, '')}…`;
  }
  return linhas;
}

function carregarImagem(url: string) {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    // Sem CORS a imagem falha em vez de "sujar" o canvas: segue sem o logo.
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function ornamento(ctx: CanvasRenderingContext2D, y: number) {
  const centro = LARGURA / 2;
  ctx.strokeStyle = `${TINTA}33`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(centro - 150, y);
  ctx.lineTo(centro - 24, y);
  ctx.moveTo(centro + 24, y);
  ctx.lineTo(centro + 150, y);
  ctx.stroke();
  ctx.fillStyle = VERMELHO;
  ctx.beginPath();
  ctx.moveTo(centro, y - 10);
  ctx.lineTo(centro + 10, y);
  ctx.lineTo(centro, y + 10);
  ctx.lineTo(centro - 10, y);
  ctx.closePath();
  ctx.fill();
}

export async function gerarImagemBoletim(dados: DadosImagemBoletim): Promise<Blob> {
  const { fonteTitulo: fTitulo, fonteTexto: fTexto } = dados;
  await Promise.all([
    document.fonts.load(`64px ${fTitulo}`),
    document.fonts.load(`36px ${fTexto}`),
    document.fonts.load(`italic 36px ${fTexto}`),
  ]).catch(() => undefined);
  const logo = dados.logoUrl ? await carregarImagem(dados.logoUrl) : null;

  const canvas = document.createElement('canvas');
  canvas.width = LARGURA;
  canvas.height = ALTURA;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas indisponível');

  // Papel e moldura fina, como a folha do boletim.
  ctx.fillStyle = PAPEL;
  ctx.fillRect(0, 0, LARGURA, ALTURA);
  ctx.strokeStyle = `${TINTA}26`;
  ctx.lineWidth = 2;
  ctx.strokeRect(36, 36, LARGURA - 72, ALTURA - 72);

  const largura = LARGURA - MARGEM * 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  let y = 120;

  ctx.fillStyle = VERMELHO;
  ctx.font = `26px ${fTitulo}`;
  ctx.fillText('P O S T   T E N E B R A S   L U X', LARGURA / 2, y);
  y += 40;

  if (logo) {
    const tamanho = 120;
    ctx.save();
    ctx.beginPath();
    ctx.arc(LARGURA / 2, y + tamanho / 2, tamanho / 2, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.clip();
    ctx.drawImage(logo, LARGURA / 2 - tamanho / 2, y, tamanho, tamanho);
    ctx.restore();
    y += tamanho + 30;
  } else {
    y += 20;
  }

  ctx.fillStyle = TINTA;
  ctx.font = `62px ${fTitulo}`;
  for (const linha of quebrar(ctx, dados.igreja, largura, 2)) {
    y += 66;
    ctx.fillText(linha, LARGURA / 2, y);
  }
  y += 40;
  ornamento(ctx, y);
  y += 58;
  ctx.fillStyle = SEPIA;
  ctx.font = `italic 36px ${fTexto}`;
  ctx.fillText(dados.data, LARGURA / 2, y);
  y += 40;

  // Rodapé fixo; o meio (pastoral, louvores, datas) se ajusta ao espaço.
  const rodapeTopo = ALTURA - 190;
  const blocoTitulo = (titulo: string) => {
    y += 70;
    ctx.fillStyle = VERMELHO;
    ctx.font = `40px ${fTitulo}`;
    ctx.fillText(titulo, LARGURA / 2, y);
    y += 16;
  };

  const linhasLouvores = (dados.louvores?.itens ?? []).slice(0, 6);
  const alturaLouvores = linhasLouvores.length > 0 ? 86 + linhasLouvores.length * 50 : 0;
  const alturaDatas = dados.datas.length > 0 ? 86 + Math.min(dados.datas.length, 3) * 46 : 0;

  if (dados.pastoral?.texto) {
    const linhaAltura = 52;
    const espaco = rodapeTopo - y - 86 - alturaLouvores - alturaDatas - (dados.pastoral.autor ? 56 : 0) - 20;
    const maxLinhas = Math.max(2, Math.min(9, Math.floor(espaco / linhaAltura)));
    blocoTitulo(dados.pastoral.titulo);
    ctx.fillStyle = TEXTO;
    ctx.font = `36px ${fTexto}`;
    for (const linha of quebrar(ctx, dados.pastoral.texto, largura, maxLinhas)) {
      y += linhaAltura;
      ctx.fillText(linha, LARGURA / 2, y);
    }
    if (dados.pastoral.autor) {
      y += 54;
      ctx.fillStyle = SEPIA;
      ctx.font = `italic 32px ${fTexto}`;
      ctx.fillText(`— ${dados.pastoral.autor}`, LARGURA / 2, y);
    }
  }

  if (dados.louvores && linhasLouvores.length > 0) {
    blocoTitulo(dados.louvores.titulo);
    ctx.fillStyle = TEXTO;
    ctx.font = `italic 36px ${fTexto}`;
    for (const item of linhasLouvores) {
      y += 50;
      ctx.fillText(quebrar(ctx, item, largura, 1)[0] ?? item, LARGURA / 2, y);
    }
  }

  if (dados.datas.length > 0) {
    blocoTitulo('Calendário da IPB');
    ctx.fillStyle = TEXTO;
    ctx.font = `32px ${fTexto}`;
    for (const item of dados.datas.slice(0, 3)) {
      y += 46;
      ctx.fillText(quebrar(ctx, item, largura, 1)[0] ?? item, LARGURA / 2, y);
    }
  }

  // Rodapé: convite e link.
  ctx.strokeStyle = `${TINTA}26`;
  ctx.setLineDash([3, 8]);
  ctx.beginPath();
  ctx.moveTo(MARGEM, rodapeTopo);
  ctx.lineTo(LARGURA - MARGEM, rodapeTopo);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = SEPIA;
  ctx.font = `italic 32px ${fTexto}`;
  ctx.fillText(dados.chamada, LARGURA / 2, rodapeTopo + 62);
  ctx.fillStyle = VERMELHO;
  ctx.font = `40px ${fTitulo}`;
  ctx.fillText(dados.link, LARGURA / 2, rodapeTopo + 118);

  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Falha ao gerar a imagem'))), 'image/png')
  );
}

/**
 * Abre o "Compartilhar" do celular com a imagem (o WhatsApp aparece na lista).
 * Sem suporte (computador), baixa a imagem. Devolve como terminou.
 */
export async function compartilharImagem(blob: Blob, nomeArquivo: string, texto: string) {
  const arquivo = new File([blob], nomeArquivo, { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (dados: ShareData) => boolean };

  if (nav.share && nav.canShare?.({ files: [arquivo] })) {
    try {
      await nav.share({ files: [arquivo], text: texto });
      return 'compartilhado' as const;
    } catch (erro) {
      if ((erro as Error).name === 'AbortError') return 'cancelado' as const;
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = nomeArquivo;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'baixado' as const;
}
