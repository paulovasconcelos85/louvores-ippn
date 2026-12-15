// Regras e rótulos das escalas, usados por todas as telas: a central de
// escalas, o painel do músico, o editor da liderança e a página da escala.

import { nomePublico } from '@/lib/nome-publico';

export type RespostaEscala = 'confirmado' | 'recusado' | 'pendente';

type Traduzir = (pt: string, es: string, en: string) => string;

/**
 * A resposta da pessoa a uma função na escala. `status` é a fonte mais nova
 * (aceita 'recusado'); `confirmado` é o campo antigo, mantido em sincronia.
 */
export function respostaDe(funcao: { status?: string | null; confirmado?: boolean | null }): RespostaEscala {
  if (funcao.status === 'recusado') return 'recusado';
  if (funcao.status === 'confirmado' || funcao.confirmado) return 'confirmado';
  return 'pendente';
}

/** Campos a gravar em escalas_funcoes para uma resposta. */
export function camposDaResposta(resposta: RespostaEscala) {
  return { status: resposta, confirmado: resposta === 'confirmado' };
}

/** Data de hoje (ou de `d`) no fuso do aparelho, como AAAA-MM-DD. */
export function dataLocalISO(d: Date = new Date()): string {
  const ano = d.getFullYear();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

/** Primeiro e último dia do mês de `referencia` (AAAA-MM-DD). */
export function limitesDoMes(referencia: Date): { inicio: string; fim: string } {
  const inicio = new Date(referencia.getFullYear(), referencia.getMonth(), 1);
  const fim = new Date(referencia.getFullYear(), referencia.getMonth() + 1, 0);
  return { inicio: dataLocalISO(inicio), fim: dataLocalISO(fim) };
}

/** "09:30:00" → "09:30". */
export function horaCurta(hora: string | null | undefined): string {
  return (hora || '').slice(0, 5);
}

export function rotuloTipoCulto(tipo: string | null | undefined, tr: Traduzir): string {
  const rotulos: Record<string, string> = {
    dominical_manha: tr('Culto da manhã', 'Culto de la mañana', 'Morning service'),
    dominical_noite: tr('Culto da noite', 'Culto de la noche', 'Evening service'),
    quarta: tr('Culto de quarta', 'Culto del miércoles', 'Wednesday service'),
    especial: tr('Culto especial', 'Culto especial', 'Special service'),
  };
  return (tipo && rotulos[tipo]) || tipo || '';
}

// Ordem das áreas na escala: quem conduz, vozes, instrumentos, técnica.
const ORDEM_CATEGORIAS: Record<string, number> = {
  louvor_lideranca: 1,
  louvor_ministracao: 1,
  louvor_vocal: 2,
  louvor_instrumento: 3,
  instrumento: 3,
  tecnico_audio: 4,
  tecnica: 4,
  tecnico_video: 5,
};

export function ordemDaCategoria(categoria: string): number {
  return ORDEM_CATEGORIAS[categoria] ?? 50;
}

export function rotuloCategoria(categoria: string, tr: Traduzir): string {
  const rotulos: Record<string, string> = {
    louvor_lideranca: tr('Ministração', 'Ministración', 'Leading'),
    louvor_ministracao: tr('Ministração', 'Ministración', 'Leading'),
    louvor_vocal: tr('Vozes', 'Voces', 'Vocals'),
    louvor_instrumento: tr('Instrumentos', 'Instrumentos', 'Instruments'),
    instrumento: tr('Instrumentos', 'Instrumentos', 'Instruments'),
    tecnico_audio: tr('Som', 'Sonido', 'Sound'),
    tecnica: tr('Técnica', 'Técnica', 'Tech'),
    tecnico_video: tr('Mídia', 'Medios', 'Media'),
  };
  if (rotulos[categoria]) return rotulos[categoria];
  const texto = categoria.replace(/_/g, ' ').trim();
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** Agrupa funções por área, na ordem da escala. */
export function agruparPorArea<T extends { tags_funcoes: { categoria: string; ordem?: number | null } }>(
  funcoes: T[]
): Array<{ categoria: string; funcoes: T[] }> {
  const grupos = new Map<string, T[]>();
  for (const f of funcoes) {
    const lista = grupos.get(f.tags_funcoes.categoria) || [];
    lista.push(f);
    grupos.set(f.tags_funcoes.categoria, lista);
  }
  return [...grupos.entries()]
    .sort(([a], [b]) => ordemDaCategoria(a) - ordemDaCategoria(b) || a.localeCompare(b))
    .map(([categoria, lista]) => ({
      categoria,
      funcoes: lista.sort((x, y) => (x.tags_funcoes.ordem ?? 999) - (y.tags_funcoes.ordem ?? 999)),
    }));
}

/** Conta respostas de uma escala (para o resumo da liderança). */
export function resumoRespostas(funcoes: Array<{ status?: string | null; confirmado?: boolean | null }>) {
  const resumo = { confirmado: 0, pendente: 0, recusado: 0 };
  for (const f of funcoes) resumo[respostaDe(f)] += 1;
  return resumo;
}

/** Um período em que a pessoa avisou que não pode servir (datas inclusivas). */
export interface Indisponibilidade {
  id: string;
  pessoa_id: string;
  data_inicio: string;
  data_fim: string;
  motivo: string | null;
}

/** A pessoa avisou que está fora nesta data? Datas em AAAA-MM-DD comparam como texto. */
export function periodoCobre(periodo: Pick<Indisponibilidade, 'data_inicio' | 'data_fim'>, data: string): boolean {
  return periodo.data_inicio <= data && data <= periodo.data_fim;
}

/** Quem está fora em cada data: pessoa_id → o período que cobre a data. */
export function indisponiveisNaData<T extends Pick<Indisponibilidade, 'pessoa_id' | 'data_inicio' | 'data_fim'>>(
  periodos: T[],
  data: string
): Map<string, T> {
  const mapa = new Map<string, T>();
  for (const p of periodos) {
    if (periodoCobre(p, data) && !mapa.has(p.pessoa_id)) mapa.set(p.pessoa_id, p);
  }
  return mapa;
}

/** Os próximos domingos a partir de hoje (inclusive, se hoje for domingo). */
export function proximosDomingos(quantos: number, a_partir: Date = new Date()): string[] {
  const d = new Date(a_partir.getFullYear(), a_partir.getMonth(), a_partir.getDate());
  d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
  const lista: string[] = [];
  for (let i = 0; i < quantos; i++) {
    lista.push(dataLocalISO(d));
    d.setDate(d.getDate() + 7);
  }
  return lista;
}

/** Data AAAA-MM-DD como Date local (sem o desvio de fuso de new Date('AAAA-MM-DD')). */
export function dataDeISO(data: string): Date {
  const [a, m, d] = data.split('-').map(Number);
  return new Date(a, m - 1, d);
}

/**
 * A escala como mensagem de WhatsApp: curta, em negrito onde importa, e só
 * com quem não recusou. Uma pessoa com duas funções aparece numa linha só.
 */
/** "Domingo, 20 de dezembro" (com maiúscula inicial). */
export function diaPorExtenso(dataISO: string, intlLocale: string): string {
  const dia = dataDeISO(dataISO).toLocaleDateString(intlLocale, { weekday: 'long', day: 'numeric', month: 'long' });
  return dia.charAt(0).toUpperCase() + dia.slice(1);
}

/**
 * A equipe como vai para o grupo: por área, cada pessoa uma vez (com todos os
 * papéis), pelo apelido ou só o primeiro nome, sem quem avisou que não pode.
 */
export function equipeParaMostrar(
  funcoes: Array<{
    status?: string | null;
    confirmado?: boolean | null;
    pessoas: { id?: string; nome: string; apelido?: string | null };
    tags_funcoes: { nome: string; categoria: string; ordem?: number | null };
  }>
): Array<{ categoria: string; pessoas: Array<{ nome: string; papeis: string[] }> }> {
  return agruparPorArea(funcoes.filter((f) => respostaDe(f) !== 'recusado')).map(({ categoria, funcoes: daArea }) => {
    const porPessoa = new Map<string, { nome: string; papeis: string[] }>();
    for (const f of daArea) {
      const chave = f.pessoas.id || f.pessoas.nome;
      const item = porPessoa.get(chave) || { nome: nomePublico(f.pessoas), papeis: [] };
      if (!item.papeis.includes(f.tags_funcoes.nome)) item.papeis.push(f.tags_funcoes.nome);
      porPessoa.set(chave, item);
    }
    return { categoria, pessoas: [...porPessoa.values()] };
  });
}

export function textoEscalaWhatsApp(
  escala: { titulo: string; data: string; hora_inicio: string | null; observacoes?: string | null },
  funcoes: Array<{
    status?: string | null;
    confirmado?: boolean | null;
    pessoas: { id?: string; nome: string; apelido?: string | null };
    tags_funcoes: { nome: string; categoria: string; ordem?: number | null };
  }>,
  opcoes: { tr: Traduzir; intlLocale: string; nomeIgreja?: string | null; link?: string | null }
): string {
  const { tr, intlLocale } = opcoes;
  const linhas = [
    `*${escala.titulo}*`,
    `📅 ${diaPorExtenso(escala.data, intlLocale)}${escala.hora_inicio ? ` · ${horaCurta(escala.hora_inicio)}` : ''}`,
  ];

  // Linhas curtas, sem traços de separação: no celular nada quebra.
  for (const { categoria, pessoas } of equipeParaMostrar(funcoes)) {
    linhas.push('', `*${rotuloCategoria(categoria, tr)}*`);
    for (const { nome, papeis } of pessoas) linhas.push(`• ${nome} · ${papeis.join(', ')}`);
  }

  if (escala.observacoes?.trim()) linhas.push('', `📝 ${escala.observacoes.trim()}`);
  if (opcoes.link) linhas.push('', `${tr('Confirme aqui', 'Confirma aquí', 'Confirm here')}: ${opcoes.link}`);
  if (opcoes.nomeIgreja) linhas.push('', `_${opcoes.nomeIgreja}_`);
  return linhas.join('\n');
}
