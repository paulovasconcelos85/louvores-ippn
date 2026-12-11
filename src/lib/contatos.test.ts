import { describe, expect, it } from 'vitest';
import { contatosSchema, enderecosSchema, semRepetidos } from '@/lib/contatos';
import { formatPhoneNumber, unformatPhoneNumber } from '@/lib/phone-mask';

describe('contatos adicionais', () => {
  it('normaliza telefone nacional e internacional e e-mail', () => {
    const r = contatosSchema.parse([
      { tipo: 'telefone', rotulo: 'trabalho', valor: '(92) 99999-8888' },
      { tipo: 'telefone', rotulo: 'xyz', valor: '+351 912 345 678' },
      { tipo: 'email', rotulo: 'pessoal', valor: ' Ana@Exemplo.com ' },
    ]);
    expect(r.map((c) => c.valor)).toEqual(['92999998888', '+351912345678', 'ana@exemplo.com']);
    expect(r[1].rotulo).toBe('outro');
    expect(r[0].id).toBeNull();
  });

  it('recusa telefone, e-mail e endereço inválidos', () => {
    expect(contatosSchema.safeParse([{ tipo: 'telefone', rotulo: 'celular', valor: '123' }]).success).toBe(false);
    expect(contatosSchema.safeParse([{ tipo: 'email', rotulo: 'outro', valor: 'ana' }]).success).toBe(false);
    expect(enderecosSchema.safeParse([{ rotulo: 'outro', pais: 'BR' }]).success).toBe(false);
  });

  it('aceita endereço de outro país', () => {
    const [e] = enderecosSchema.parse([{ rotulo: 'trabalho', cidade: 'Lisboa', estado: 'Lisboa', pais: 'pt' }]);
    expect(e).toMatchObject({ cidade: 'Lisboa', estado: 'Lisboa', pais: 'PT', latitude: null });
  });

  it('descarta repetidos e iguais ao principal', () => {
    const r = contatosSchema.parse([
      { tipo: 'telefone', rotulo: 'celular', valor: '92999998888' },
      { tipo: 'telefone', rotulo: 'trabalho', valor: '9233334444' },
      { tipo: 'telefone', rotulo: 'outro', valor: '(92) 3333-4444' },
      { tipo: 'email', rotulo: 'outro', valor: 'ANA@x.com' },
    ]);
    const final = semRepetidos(r, { telefone: '92999998888', email: 'ana@x.com' });
    expect(final.map((c) => c.valor)).toEqual(['9233334444']);
  });

  it('a máscara preserva números com +', () => {
    expect(formatPhoneNumber('+351 912-345-678')).toBe('+351912345678');
    expect(unformatPhoneNumber('+351 912 345 678')).toBe('+351912345678');
    expect(formatPhoneNumber('92999998888')).toBe('(92) 99999-8888');
    expect(unformatPhoneNumber('(92) 99999-8888')).toBe('92999998888');
  });
});
