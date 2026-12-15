'use client';

import { supabase } from '@/lib/supabase';
import { buildAuthenticatedHeaders } from '@/lib/auth-headers';
import { dispararAviso } from '@/lib/web-push-client';
import { camposDaResposta, type Indisponibilidade, type RespostaEscala } from '@/lib/escalas';

/**
 * Grava a resposta da pessoa às suas funções numa escala. O banco só deixa
 * cada um responder pelas próprias funções; se nada for gravado, é erro.
 */
export async function responderEscala(funcaoIds: string[], resposta: RespostaEscala, motivo?: string) {
  if (funcaoIds.length === 0) return;
  const campos = {
    ...camposDaResposta(resposta),
    ...(resposta === 'recusado' ? { observacoes: motivo?.trim() || null } : {}),
  };

  const { data, error } = await supabase
    .from('escalas_funcoes')
    .update(campos)
    .in('id', funcaoIds)
    .select('id');

  if (error) throw error;
  if (!data || data.length === 0) throw new Error('RESPOSTA_NAO_GRAVADA');
  // "Não posso": a liderança fica sabendo na hora.
  if (resposta === 'recusado') dispararAviso('/api/push/escala/recusa', { funcao_ids: funcaoIds });
}

const CAMPOS_INDISPONIBILIDADE = 'id, pessoa_id, data_inicio, data_fim, motivo';

/**
 * Períodos em que alguém avisou que não pode, que tocam [inicio, fim].
 * O banco só devolve os da própria pessoa, ou os de todos para a liderança.
 */
export async function carregarIndisponibilidades(
  igrejaId: string,
  inicio: string,
  fim: string,
  pessoaId?: string
): Promise<Indisponibilidade[]> {
  let query = supabase
    .from('escalas_indisponibilidades')
    .select(CAMPOS_INDISPONIBILIDADE)
    .eq('igreja_id', igrejaId)
    .gte('data_fim', inicio)
    .lte('data_inicio', fim)
    .order('data_inicio', { ascending: true });
  if (pessoaId) query = query.eq('pessoa_id', pessoaId);
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function marcarIndisponivel(dados: {
  igrejaId: string;
  pessoaId: string;
  inicio: string;
  fim: string;
  motivo?: string | null;
}): Promise<Indisponibilidade> {
  const { data, error } = await supabase
    .from('escalas_indisponibilidades')
    .insert({
      igreja_id: dados.igrejaId,
      pessoa_id: dados.pessoaId,
      data_inicio: dados.inicio,
      data_fim: dados.fim < dados.inicio ? dados.inicio : dados.fim,
      motivo: dados.motivo?.trim() || null,
    })
    .select(CAMPOS_INDISPONIBILIDADE)
    .single();
  if (error) throw error;
  return data;
}

export async function removerIndisponibilidade(id: string) {
  const { data, error } = await supabase.from('escalas_indisponibilidades').delete().eq('id', id).select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw new Error('NADA_REMOVIDO');
}

/** Nomes das pessoas da igreja, pela rota de quem monta escala. Só a liderança consegue. */
export async function carregarNomesDaIgreja(igrejaId: string): Promise<Map<string, string>> {
  const resposta = await fetch(`/api/escalas/pessoas?igreja_id=${encodeURIComponent(igrejaId)}`, {
    headers: await buildAuthenticatedHeaders(),
  });
  const corpo = await resposta.json().catch(() => ({}));
  if (!resposta.ok) throw new Error(corpo.error || 'ERRO_PESSOAS');
  const lista = (corpo.data || []) as Array<{ id: string; nome: string; apelido: string | null }>;
  return new Map(lista.map((p) => [p.id, p.apelido?.trim() || p.nome]));
}

/** O que uma tela de escala pode saber de quem está nela (LGPD: só o necessário). */
export interface PessoaNaEscala {
  id: string;
  nome: string;
  apelido: string | null;
  foto_url: string | null;
  /** Só vem para quem monta escala na igreja da pessoa. */
  telefone: string | null;
}

/**
 * Nomes e fotos de quem está nas escalas, pela função do banco que devolve
 * só esses campos. A tabela pessoas inteira fica para a própria pessoa e a gestão.
 */
export async function carregarPessoasDasEscalas(ids: Array<string | null | undefined>): Promise<Map<string, PessoaNaEscala>> {
  const unicos = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (unicos.length === 0) return new Map();
  const { data, error } = await supabase.rpc('pessoas_em_escalas', { p_ids: unicos });
  if (error) throw error;
  return new Map((data || []).map((p) => [p.id, p]));
}

/**
 * Põe em cada função da escala a pessoa (campo pessoas), como o join antigo
 * fazia; funções de quem não se pode ver ficam de fora.
 */
export async function anexarPessoas<F extends { pessoa_id: string | null }>(
  funcoes: F[]
): Promise<Array<F & { pessoas: PessoaNaEscala }>> {
  const pessoas = await carregarPessoasDasEscalas(funcoes.map((f) => f.pessoa_id));
  return funcoes.flatMap((f) => {
    const pessoa = f.pessoa_id ? pessoas.get(f.pessoa_id) : undefined;
    return pessoa ? [{ ...f, pessoas: pessoa }] : [];
  });
}

/** Abre o WhatsApp com o texto pronto (no celular, o próprio app). */
export function abrirWhatsApp(texto: string) {
  window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank', 'noopener');
}
