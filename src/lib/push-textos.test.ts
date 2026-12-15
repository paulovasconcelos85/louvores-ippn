import { describe, expect, it } from 'vitest';
import { porIdiomaServidor, quandoCulto } from '@/lib/push-textos';

describe('quandoCulto', () => {
  it('mostra o dia certo, sem desvio de fuso', () => {
    // 20/12/2026 é domingo.
    expect(quandoCulto('2026-12-20', '09:00:00', 'pt')).toBe('domingo, 20/12 às 09:00');
    expect(quandoCulto('2026-12-20', '09:00:00', 'es')).toMatch(/^domingo, 20\/12 a las 09:00$/);
    expect(quandoCulto('2026-12-20', '19:30:00', 'en')).toMatch(/^Sunday, 12\/20 at 19:30$/);
  });

  it('sem hora, só o dia', () => {
    expect(quandoCulto('2026-12-20', null, 'pt')).toBe('domingo, 20/12');
  });
});

describe('porIdiomaServidor', () => {
  it('escolhe o texto do idioma', () => {
    expect(porIdiomaServidor('es', 'a', 'b', 'c')).toBe('b');
    expect(porIdiomaServidor('pt', 'a', 'b', 'c')).toBe('a');
  });
});
