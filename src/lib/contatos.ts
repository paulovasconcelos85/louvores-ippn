import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/database.types';
import { unformatPhoneNumber } from '@/lib/phone-mask';
import { numeroOpcional, textoOpcional } from '@/lib/validacao';

// Telefones, e-mails e endereços adicionais de uma pessoa. O principal fica em
// `pessoas`; aqui só os demais (pessoas_contatos e pessoas_enderecos).

export const ROTULOS_TELEFONE = ['celular', 'residencial', 'trabalho', 'recado', 'emergencia', 'outro'] as const;
export const ROTULOS_EMAIL = ['pessoal', 'trabalho', 'outro'] as const;
export const ROTULOS_ENDERECO = ['residencial', 'trabalho', 'correspondencia', 'temporario', 'outro'] as const;

const MAX_ITENS = 20;

const idOpcional = z.preprocess((v) => (typeof v === 'string' && v ? v : null), z.uuid().nullable()).catch(null);

const telefoneSchema = z.object({
  id: idOpcional,
  tipo: z.literal('telefone'),
  rotulo: z.enum(ROTULOS_TELEFONE).catch('outro'),
  valor: z
    .string()
    .transform(unformatPhoneNumber)
    // E.164: até 15 dígitos, com "+" quando o número é de outro país.
    .refine((v) => /^\+?\d{6,15}$/.test(v), 'Telefone adicional inválido.'),
  observacao: textoOpcional(120),
});

const emailSchema = z.object({
  id: idOpcional,
  tipo: z.literal('email'),
  rotulo: z.enum(ROTULOS_EMAIL).catch('outro'),
  valor: z
    .string()
    .transform((v) => v.trim().toLowerCase())
    .refine((v) => v.length <= 180 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'E-mail adicional inválido.'),
  observacao: textoOpcional(120),
});

const enderecoSchema = z
  .object({
    id: idOpcional,
    rotulo: z.enum(ROTULOS_ENDERECO).catch('outro'),
    logradouro: textoOpcional(200),
    complemento: textoOpcional(120),
    bairro: textoOpcional(120),
    cidade: textoOpcional(120),
    estado: textoOpcional(80),
    codigo_postal: textoOpcional(20),
    pais: z.preprocess(
      (v) => (typeof v === 'string' && /^[a-z]{2}$/i.test(v.trim()) ? v.trim().toUpperCase() : null),
      z.string().nullable()
    ),
    latitude: numeroOpcional(-90, 90),
    longitude: numeroOpcional(-180, 180),
    google_place_id: textoOpcional(300),
    observacao: textoOpcional(120),
  })
  .refine((e) => e.logradouro || e.cidade, 'Informe ao menos a rua ou a cidade do endereço adicional.');

export const contatosSchema = z
  .array(z.discriminatedUnion('tipo', [telefoneSchema, emailSchema]))
  .max(MAX_ITENS, 'Muitos contatos adicionais.');
export const enderecosSchema = z.array(enderecoSchema).max(MAX_ITENS, 'Muitos endereços adicionais.');

export type ContatoPessoa = z.infer<typeof contatosSchema>[number];
export type EnderecoPessoa = z.infer<typeof enderecosSchema>[number];

/** Remove repetidos e os que são iguais ao principal. */
export function semRepetidos(
  contatos: ContatoPessoa[],
  principal: { telefone?: string | null; email?: string | null }
) {
  const vistos = new Set<string>();
  if (principal.telefone) vistos.add(`telefone:${unformatPhoneNumber(principal.telefone)}`);
  if (principal.email) vistos.add(`email:${principal.email.trim().toLowerCase()}`);

  return contatos.filter((c) => {
    const chave = `${c.tipo}:${c.valor}`;
    if (vistos.has(chave)) return false;
    vistos.add(chave);
    return true;
  });
}

type Admin = SupabaseClient<Database>;

// Tabela ainda não criada (migração pendente): a ficha segue só com o principal.
const CODIGOS_SEM_TABELA = ['42P01', 'PGRST205'];

/** Contatos e endereços adicionais; null se as tabelas ainda não existem. */
export async function carregarContatos(supabase: Admin, pessoaId: string) {
  const [contatos, enderecos] = await Promise.all([
    supabase
      .from('pessoas_contatos')
      .select('id, tipo, rotulo, valor, observacao')
      .eq('pessoa_id', pessoaId)
      .order('ordem'),
    supabase
      .from('pessoas_enderecos')
      .select(
        'id, rotulo, logradouro, complemento, bairro, cidade, estado, codigo_postal, pais, latitude, longitude, google_place_id, observacao'
      )
      .eq('pessoa_id', pessoaId)
      .order('ordem'),
  ]);

  const erro = contatos.error || enderecos.error;
  if (erro) {
    if (CODIGOS_SEM_TABELA.includes(erro.code)) return null;
    throw erro;
  }

  return { contatos: contatos.data || [], enderecos: enderecos.data || [] };
}

// Grava primeiro e só depois apaga os que saíram da lista: uma falha no meio
// nunca perde contato. Só reaproveita o id que já é desta pessoa.
async function substituir(
  supabase: Admin,
  tabela: 'pessoas_contatos' | 'pessoas_enderecos',
  pessoaId: string,
  itens: Array<ContatoPessoa | EnderecoPessoa>
) {
  const { data: atuais, error } = await supabase.from(tabela).select('id').eq('pessoa_id', pessoaId);
  if (error) throw error;

  const idsAtuais = new Set((atuais || []).map((item) => item.id));
  const usados = new Set<string>();
  const agora = new Date().toISOString();

  const linhas = itens.map((item, ordem) => {
    const id = item.id && idsAtuais.has(item.id) && !usados.has(item.id) ? item.id : crypto.randomUUID();
    usados.add(id);
    return { ...item, id, pessoa_id: pessoaId, ordem, atualizado_em: agora };
  });

  if (linhas.length > 0) {
    const { error: upsertError } = await supabase.from(tabela).upsert(linhas as never);
    if (upsertError) throw upsertError;
  }

  const remover = [...idsAtuais].filter((id) => !usados.has(id));
  if (remover.length > 0) {
    const { error: deleteError } = await supabase.from(tabela).delete().eq('pessoa_id', pessoaId).in('id', remover);
    if (deleteError) throw deleteError;
  }
}

export async function salvarContatos(
  supabase: Admin,
  pessoaId: string,
  dados: { contatos?: ContatoPessoa[]; enderecos?: EnderecoPessoa[] }
) {
  if (dados.contatos) await substituir(supabase, 'pessoas_contatos', pessoaId, dados.contatos);
  if (dados.enderecos) await substituir(supabase, 'pessoas_enderecos', pessoaId, dados.enderecos);
}
