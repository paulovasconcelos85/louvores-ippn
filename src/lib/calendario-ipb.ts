// Calendário oficial de datas comemorativas da Igreja Presbiteriana do Brasil.
//
// Guardado como regras ("2º domingo de maio", "dia 31 de outubro"), não como
// datas de um ano: assim vale para 2027, 2028 e adiante sem cadastro novo.
// Páscoa e Paixão de Cristo são calculadas. Conferido com o calendário 2027.
//
// Só aparece no boletim das igrejas que ligam "Calendário da IPB".

type Regra =
  | { tipo: 'fixa'; mes: number; dia: number }
  // n-ésimo dia da semana do mês (diaSemana: 0 = domingo, 4 = quinta).
  | { tipo: 'nesimo'; mes: number; n: number; diaSemana: number }
  // Dias contados a partir da Páscoa (-2 = Sexta-feira da Paixão).
  | { tipo: 'pascoa'; deslocamento: number };

interface DataRegra {
  titulo: string;
  regra: Regra;
  /** Quantos dias dura (1 = só o dia). */
  duracao?: number | 'mes';
}

const domingo = (mes: number, n: number): Regra => ({ tipo: 'nesimo', mes, n, diaSemana: 0 });
const fixa = (mes: number, dia: number): Regra => ({ tipo: 'fixa', mes, dia });

const CALENDARIO_IPB: DataRegra[] = [
  // Janeiro
  { titulo: 'Semana Mundial de Oração', regra: domingo(1, 1), duracao: 7 },
  // Fevereiro
  { titulo: 'Dia do Homem Presbiteriano', regra: domingo(2, 1) },
  { titulo: 'Dia da Mulher Presbiteriana', regra: domingo(2, 2) },
  { titulo: 'Dia do Capelão Presbiteriano', regra: fixa(2, 14) },
  // Março
  { titulo: 'Primeiro Culto Protestante no Brasil', regra: fixa(3, 10) },
  { titulo: 'Dia da Educação Cristã', regra: fixa(3, 11) },
  { titulo: 'Dia da Casa Editora Presbiteriana', regra: fixa(3, 27) },
  // Páscoa móvel (em 2027: 26 e 28 de março)
  { titulo: 'Dia da Paixão de Cristo', regra: { tipo: 'pascoa', deslocamento: -2 } },
  { titulo: 'Páscoa', regra: { tipo: 'pascoa', deslocamento: 0 } },
  // Maio
  { titulo: 'Dia do Músico Presbiteriano', regra: domingo(5, 1) },
  { titulo: 'Dia das Mães', regra: domingo(5, 2) },
  { titulo: 'Dia do Jovem Presbiteriano', regra: domingo(5, 3) },
  // Junho
  { titulo: 'Instalação da Sociedade Bíblica do Brasil', regra: fixa(6, 10) },
  // Julho
  { titulo: 'Mês dos Pastores Jubilados e Viúvas de Pastores', regra: fixa(7, 1), duracao: 'mes' },
  { titulo: 'Dia do Diácono Presbiteriano', regra: fixa(7, 9) },
  { titulo: 'Dia do Adolescente Presbiteriano', regra: domingo(7, 4) },
  // Agosto
  { titulo: 'Dia do Presbítero Presbiteriano', regra: domingo(8, 1) },
  { titulo: 'Dia do Doador de Sangue Presbiteriano', regra: fixa(8, 2) },
  { titulo: 'Dia dos Pais', regra: domingo(8, 2) },
  { titulo: 'Dia do Presbiterianismo Nacional e Dia das Missões', regra: fixa(8, 12) },
  // Setembro
  { titulo: 'Mês de aniversário do jornal Brasil Presbiteriano', regra: fixa(9, 1), duracao: 'mes' },
  { titulo: 'Dia dos Seminários e Seminaristas', regra: fixa(9, 8) },
  { titulo: 'Dia da Escola Dominical', regra: domingo(9, 3) },
  // Outubro
  { titulo: 'Dia da SAF em Revista', regra: fixa(10, 11) },
  { titulo: 'Dia das Crianças e Dia Nacional das Crianças Presbiterianas', regra: fixa(10, 12) },
  { titulo: 'Dia do Professor da Escola Bíblica Dominical', regra: domingo(10, 3) },
  { titulo: 'Dia da Reforma Protestante', regra: fixa(10, 31) },
  // Novembro
  { titulo: 'Primeira circulação do jornal Imprensa Evangélica', regra: fixa(11, 5) },
  { titulo: 'Dia Nacional da SAF', regra: fixa(11, 11) },
  { titulo: 'Dia Nacional da UPH', regra: fixa(11, 25) },
  { titulo: 'Dia Nacional de Ação de Graças', regra: { tipo: 'nesimo', mes: 11, n: 4, diaSemana: 4 } },
  { titulo: 'Dia do Teólogo', regra: fixa(11, 30) },
  // Dezembro
  { titulo: 'Dia Nacional da Família', regra: fixa(12, 8) },
  { titulo: 'Dia da Bíblia e Dia da Esposa do Pastor Presbiteriano', regra: domingo(12, 2) },
  { titulo: 'Dia do Pastor Presbiteriano', regra: fixa(12, 17) },
  { titulo: 'Natal', regra: fixa(12, 25) },
  { titulo: 'Ano Novo', regra: fixa(12, 31) },
];

export interface DataComemorativa {
  titulo: string;
  /** YYYY-MM-DD */
  inicio: string;
  /** YYYY-MM-DD; igual a inicio quando é um dia só. */
  fim: string;
  /** Dura o mês inteiro. */
  mes: boolean;
}

function utc(ano: number, mes: number, dia: number) {
  return new Date(Date.UTC(ano, mes - 1, dia));
}

function chave(data: Date) {
  return data.toISOString().slice(0, 10);
}

function somarDias(data: Date, dias: number) {
  return new Date(data.getTime() + dias * 86_400_000);
}

/** Domingo de Páscoa (calendário gregoriano, algoritmo de Meeus/Jones/Butcher). */
export function pascoa(ano: number): Date {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return utc(ano, mes, dia);
}

function resolver(regra: Regra, ano: number): Date {
  if (regra.tipo === 'fixa') return utc(ano, regra.mes, regra.dia);
  if (regra.tipo === 'pascoa') return somarDias(pascoa(ano), regra.deslocamento);
  const primeiro = utc(ano, regra.mes, 1);
  const ate = (regra.diaSemana - primeiro.getUTCDay() + 7) % 7;
  return somarDias(primeiro, ate + (regra.n - 1) * 7);
}

/** Todas as datas comemorativas da IPB num ano, em ordem. */
export function datasDoAno(ano: number): DataComemorativa[] {
  return CALENDARIO_IPB.map(({ titulo, regra, duracao }) => {
    const inicio = resolver(regra, ano);
    const fim =
      duracao === 'mes'
        ? utc(ano, inicio.getUTCMonth() + 2, 0)
        : somarDias(inicio, (duracao ?? 1) - 1);
    return { titulo, inicio: chave(inicio), fim: chave(fim), mes: duracao === 'mes' };
  }).sort((x, y) => x.inicio.localeCompare(y.inicio));
}

/** Domingo da semana de uma data (a própria data, se for domingo). */
export function domingoDaSemana(dia: string): string {
  const data = new Date(`${dia}T00:00:00Z`);
  return chave(somarDias(data, -data.getUTCDay()));
}

/**
 * Datas que começam na semana do culto (domingo a sábado). Para o boletim:
 * o que começou antes da semana não se repete (o "mês de..." sai uma vez).
 */
export function datasDaSemana(diaDoCulto: string): DataComemorativa[] {
  const inicio = domingoDaSemana(diaDoCulto);
  const fim = chave(somarDias(new Date(`${inicio}T00:00:00Z`), 6));
  const anos = new Set([Number(inicio.slice(0, 4)), Number(fim.slice(0, 4))]);
  return [...anos]
    .flatMap(datasDoAno)
    .filter((data) => data.inicio >= inicio && data.inicio <= fim);
}
