import { describe, expect, it } from 'vitest';
import { datasDaSemana, datasDoAno, domingoDaSemana, pascoa } from './calendario-ipb';

describe('pascoa', () => {
  it('calcula o domingo de Páscoa', () => {
    expect(pascoa(2024).toISOString().slice(0, 10)).toBe('2024-03-31');
    expect(pascoa(2026).toISOString().slice(0, 10)).toBe('2026-04-05');
    expect(pascoa(2027).toISOString().slice(0, 10)).toBe('2027-03-28');
    expect(pascoa(2028).toISOString().slice(0, 10)).toBe('2028-04-16');
  });
});

describe('datasDoAno', () => {
  // Datas marcadas no Calendário Oficial IPB 2027.
  it('bate com o calendário oficial de 2027', () => {
    const porTitulo = Object.fromEntries(datasDoAno(2027).map((d) => [d.titulo, d.inicio]));
    expect(datasDoAno(2027)).toHaveLength(37);
    expect(porTitulo['Semana Mundial de Oração']).toBe('2027-01-03');
    expect(porTitulo['Dia do Homem Presbiteriano']).toBe('2027-02-07');
    expect(porTitulo['Dia da Paixão de Cristo']).toBe('2027-03-26');
    expect(porTitulo['Páscoa']).toBe('2027-03-28');
    expect(porTitulo['Dia do Músico Presbiteriano']).toBe('2027-05-02');
    expect(porTitulo['Dia das Mães']).toBe('2027-05-09');
    expect(porTitulo['Dia do Adolescente Presbiteriano']).toBe('2027-07-25');
    expect(porTitulo['Dia dos Pais']).toBe('2027-08-08');
    expect(porTitulo['Dia da Escola Dominical']).toBe('2027-09-19');
    expect(porTitulo['Dia do Professor da Escola Bíblica Dominical']).toBe('2027-10-17');
    expect(porTitulo['Dia Nacional de Ação de Graças']).toBe('2027-11-25');
    expect(porTitulo['Dia da Bíblia e Dia da Esposa do Pastor Presbiteriano']).toBe('2027-12-12');
  });

  it('marca o fim da semana e do mês', () => {
    const datas = datasDoAno(2027);
    expect(datas.find((d) => d.titulo === 'Semana Mundial de Oração')?.fim).toBe('2027-01-09');
    const jubilados = datas.find((d) => d.titulo.startsWith('Mês dos Pastores'));
    expect(jubilados).toMatchObject({ inicio: '2027-07-01', fim: '2027-07-31', mes: true });
  });
});

describe('datasDaSemana', () => {
  it('usa a semana de domingo a sábado do culto', () => {
    expect(domingoDaSemana('2027-05-02')).toBe('2027-05-02');
    expect(domingoDaSemana('2027-05-05')).toBe('2027-05-02');
    expect(datasDaSemana('2027-05-02').map((d) => d.titulo)).toEqual(['Dia do Músico Presbiteriano']);
  });

  it('pega datas no meio da semana e o início de um mês comemorativo', () => {
    expect(datasDaSemana('2027-11-07').map((d) => d.inicio)).toEqual(['2027-11-11']);
    expect(datasDaSemana('2027-06-27').map((d) => d.titulo)).toEqual([
      'Mês dos Pastores Jubilados e Viúvas de Pastores',
    ]);
    expect(datasDaSemana('2027-07-04').map((d) => d.titulo)).toEqual(['Dia do Diácono Presbiteriano']);
    expect(datasDaSemana('2027-07-11')).toEqual([]);
  });

  it('atravessa a virada do ano', () => {
    expect(datasDaSemana('2027-12-26').map((d) => d.titulo)).toEqual(['Ano Novo']);
    expect(datasDaSemana('2028-01-02').map((d) => d.titulo)).toEqual(['Semana Mundial de Oração']);
  });
});
