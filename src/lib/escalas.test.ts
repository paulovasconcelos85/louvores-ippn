import { describe, expect, it } from 'vitest';
import {
  agruparPorArea,
  camposDaResposta,
  dataLocalISO,
  horaCurta,
  indisponiveisNaData,
  periodoCobre,
  proximosDomingos,
  limitesDoMes,
  respostaDe,
  resumoRespostas,
  textoEscalaWhatsApp,
} from '@/lib/escalas';

describe('respostaDe', () => {
  it('recusa vence o campo antigo de confirmação', () => {
    expect(respostaDe({ status: 'recusado', confirmado: true })).toBe('recusado');
  });

  it('aceita o campo antigo quando ainda não há status', () => {
    expect(respostaDe({ status: null, confirmado: true })).toBe('confirmado');
    expect(respostaDe({ status: 'confirmado', confirmado: false })).toBe('confirmado');
  });

  it('sem resposta fica pendente', () => {
    expect(respostaDe({})).toBe('pendente');
    expect(respostaDe({ status: 'pendente', confirmado: false })).toBe('pendente');
  });
});

describe('camposDaResposta', () => {
  it('mantém status e o campo antigo em sincronia', () => {
    expect(camposDaResposta('confirmado')).toEqual({ status: 'confirmado', confirmado: true });
    expect(camposDaResposta('recusado')).toEqual({ status: 'recusado', confirmado: false });
    expect(camposDaResposta('pendente')).toEqual({ status: 'pendente', confirmado: false });
  });
});

describe('datas', () => {
  it('usa o dia local, não o de UTC', () => {
    // 21h de 14/12 no horário local continua sendo 14/12.
    expect(dataLocalISO(new Date(2026, 11, 14, 21, 30))).toBe('2026-12-14');
  });

  it('limites do mês, inclusive fevereiro', () => {
    expect(limitesDoMes(new Date(2026, 11, 20))).toEqual({ inicio: '2026-12-01', fim: '2026-12-31' });
    expect(limitesDoMes(new Date(2028, 1, 10))).toEqual({ inicio: '2028-02-01', fim: '2028-02-29' });
  });

  it('hora curta', () => {
    expect(horaCurta('09:30:00')).toBe('09:30');
    expect(horaCurta(null)).toBe('');
  });
});

describe('agruparPorArea', () => {
  it('ordena ministração, vozes, instrumentos e técnica', () => {
    const f = (categoria: string, ordem = 1) => ({ tags_funcoes: { categoria, ordem } });
    const grupos = agruparPorArea([f('tecnico_audio'), f('louvor_instrumento'), f('louvor_lideranca'), f('louvor_vocal')]);
    expect(grupos.map((g) => g.categoria)).toEqual(['louvor_lideranca', 'louvor_vocal', 'louvor_instrumento', 'tecnico_audio']);
  });
});

describe('resumoRespostas', () => {
  it('conta cada resposta', () => {
    expect(
      resumoRespostas([{ status: 'recusado' }, { confirmado: true }, {}, { status: 'pendente' }])
    ).toEqual({ confirmado: 1, pendente: 2, recusado: 1 });
  });
});

describe('indisponibilidade', () => {
  const periodos = [
    { id: '1', pessoa_id: 'ana', data_inicio: '2026-12-20', data_fim: '2026-12-20', motivo: null },
    { id: '2', pessoa_id: 'bia', data_inicio: '2026-12-24', data_fim: '2027-01-10', motivo: 'Férias' },
  ];

  it('cobre as datas das pontas', () => {
    expect(periodoCobre(periodos[1], '2026-12-24')).toBe(true);
    expect(periodoCobre(periodos[1], '2027-01-10')).toBe(true);
    expect(periodoCobre(periodos[1], '2027-01-11')).toBe(false);
  });

  it('lista quem está fora na data', () => {
    expect([...indisponiveisNaData(periodos, '2026-12-20').keys()]).toEqual(['ana']);
    expect([...indisponiveisNaData(periodos, '2026-12-27').keys()]).toEqual(['bia']);
    expect(indisponiveisNaData(periodos, '2026-12-21').size).toBe(0);
  });

  it('próximos domingos', () => {
    // 15/12/2026 é terça.
    expect(proximosDomingos(3, new Date(2026, 11, 15))).toEqual(['2026-12-20', '2026-12-27', '2027-01-03']);
    // Num domingo, conta o próprio dia.
    expect(proximosDomingos(1, new Date(2026, 11, 20, 18))).toEqual(['2026-12-20']);
  });
});

describe('textoEscalaWhatsApp', () => {
  const tr = (pt: string) => pt;
  const funcao = (id: string, nome: string, papel: string, categoria: string, status = 'pendente') => ({
    status,
    pessoas: { id, nome },
    tags_funcoes: { nome: papel, categoria, ordem: 0 },
  });

  it('junta os papéis de cada pessoa, tira quem recusou e fecha com link e igreja', () => {
    const texto = textoEscalaWhatsApp(
      { titulo: 'Culto da manhã', data: '2026-12-20', hora_inicio: '09:00:00', observacoes: ' Ensaio às 8h ' },
      [
        funcao('a', 'Ana Paula Souza', 'Back vocal', 'louvor_vocal'),
        funcao('a', 'Ana Paula Souza', 'Violão', 'louvor_vocal'),
        funcao('b', 'Bruno', 'Back vocal', 'louvor_vocal', 'recusado'),
      ],
      { tr, intlLocale: 'pt-BR', nomeIgreja: 'IPPN', link: 'https://exemplo.com/escalas' }
    );
    expect(texto.split('\n')[0]).toBe('*Culto da manhã*');
    expect(texto).toContain(' · 09:00');
    expect(texto).toContain('• Ana · Back vocal, Violão');
    expect(texto).not.toContain('Bruno');
    expect(texto).toContain('📝 Ensaio às 8h');
    expect(texto).toContain('Confirme aqui: https://exemplo.com/escalas');
    expect(texto.endsWith('_IPPN_')).toBe(true);
  });

  it('usa o apelido quando há, senão só o primeiro nome', () => {
    const texto = textoEscalaWhatsApp(
      { titulo: 'Culto', data: '2026-12-20', hora_inicio: null },
      [
        { ...funcao('a', 'Carlos Eduardo Lima', 'Bateria', 'louvor_instrumental'), pessoas: { id: 'a', nome: 'Carlos Eduardo Lima', apelido: 'Cadu' } },
        funcao('b', 'Mariana Costa', 'Teclado', 'louvor_instrumental'),
      ],
      { tr, intlLocale: 'pt-BR' }
    );
    expect(texto).toContain('• Cadu · Bateria');
    expect(texto).toContain('• Mariana · Teclado');
    expect(texto).not.toContain('Lima');
  });
});
