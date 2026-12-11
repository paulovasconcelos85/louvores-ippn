import type { Database } from '@/lib/database.types';
import { NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getUserPermissionContext } from '@/lib/server-church';
import { apiError, apiSuccess } from '@/lib/api-response';
import { isSuperAdmin } from '@/lib/permissions';
import {
  carregarContatos,
  contatosSchema,
  enderecosSchema,
  salvarContatos,
  semRepetidos,
} from '@/lib/contatos';

const supabaseAdmin = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  }
);

function escolherVinculoPrincipal<T extends { igreja_id: string; ativo?: boolean | null }>(
  vinculos: T[],
  igrejaEspelhoAtual?: string | null
) {
  return (
    vinculos.find((vinculo) => vinculo.igreja_id === igrejaEspelhoAtual) ||
    vinculos.find((vinculo) => vinculo.ativo !== false) ||
    vinculos[0] ||
    null
  );
}

type UsuarioAcessoRelacionado = {
  id: string;
  igreja_id: string | null;
};

async function buscarUsuarioAcessoRelacionado(
  pessoaId: string,
  authUserId?: string | null
) {
  if (authUserId) {
    const porAuth = await supabaseAdmin
      .from('usuarios_acesso')
      .select('id, igreja_id')
      .eq('auth_user_id', authUserId)
      .order('atualizado_em', { ascending: false })
      .limit(1)
      .maybeSingle<UsuarioAcessoRelacionado>();

    if (porAuth.error) throw porAuth.error;
    if (porAuth.data?.id) return porAuth.data;
  }

  const porPessoa = await supabaseAdmin
    .from('usuarios_acesso')
    .select('id, igreja_id')
    .eq('pessoa_id', pessoaId)
    .order('atualizado_em', { ascending: false })
    .limit(1)
    .maybeSingle<UsuarioAcessoRelacionado>();

  if (porPessoa.error) throw porPessoa.error;
  return porPessoa.data || null;
}

async function pessoaTemAcesso(pessoaId: string, usuarioId?: string | null) {
  const porPessoa = await supabaseAdmin
    .from('usuarios_acesso')
    .select('id')
    .eq('pessoa_id', pessoaId)
    .limit(1)
    .maybeSingle();

  if (porPessoa.error) throw porPessoa.error;
  if (porPessoa.data?.id) return true;

  if (!usuarioId) return false;

  const porAuth = await supabaseAdmin
    .from('usuarios_acesso')
    .select('id')
    .eq('auth_user_id', usuarioId)
    .limit(1)
    .maybeSingle();

  if (porAuth.error) throw porAuth.error;
  return Boolean(porAuth.data?.id);
}

// ============================================
// GET - Buscar pessoa por ID
// ============================================
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> } // Corrigido: Agora é Promise
) {
  try {
    const { id } = await params; // Corrigido: Adicionado await
    const permissionContext = await getUserPermissionContext(
      request.nextUrl.searchParams.get('igreja_id'),
      request
    );

    if (!permissionContext?.user) {
      return apiError('UNAUTHENTICATED', 401, 'Usuário não autenticado.');
    }

    if (!permissionContext.canManageUsers && !permissionContext.canPastorMembers) {
      return apiError('FORBIDDEN', 403, 'Sem permissão para consultar pessoas.');
    }

    // Reaproveita a igreja já resolvida pelo permissionContext (evita revalidar
    // o token e refazer os lookups de acesso/igreja em outra chamada).
    const igrejaId = permissionContext.igrejaId;

    if (!igrejaId) {
      return apiError('CHURCH_REQUIRED', 400, 'Nenhuma igreja selecionada.');
    }

    const { data: pessoaComVinculo, error } = await supabaseAdmin
      .from('pessoas')
      .select(`
        *,
        pessoas_igrejas!inner(
          igreja_id,
          cargo,
          status_membro,
          ativo
        ),
        usuarios_tags(
          tag_id,
          nivel_habilidade,
          tags_funcoes(id, nome, categoria, cor, icone)
        )
      `)
      .eq('id', id)
      .eq('pessoas_igrejas.igreja_id', igrejaId)
      .single();

    const pessoa = pessoaComVinculo;

    if (error && error.code !== 'PGRST116') throw error;

    if (!pessoa || (pessoa.is_teste && !permissionContext.podeVerTestes)) {
      return apiError('PERSON_NOT_FOUND', 404, 'Pessoa não encontrada');
    }

    const [temAcesso, adicionais] = await Promise.all([
      pessoaTemAcesso(pessoa.id, pessoa.usuario_id),
      carregarContatos(supabaseAdmin, pessoa.id),
    ]);

    let outrasPessoasMesmoTelefone: string[] = [];
    if (pessoa.telefone) {
      let mesmoTelefoneQuery = supabaseAdmin
        .from('pessoas')
        .select('nome')
        .eq('telefone', pessoa.telefone)
        .neq('id', pessoa.id);

      if (!permissionContext.podeVerTestes) {
        mesmoTelefoneQuery = mesmoTelefoneQuery.eq('is_teste', false);
      }

      const { data: outrasComMesmoTelefone, error: telefoneDuplicadoError } = await mesmoTelefoneQuery;

      if (telefoneDuplicadoError) throw telefoneDuplicadoError;
      outrasPessoasMesmoTelefone = (outrasComMesmoTelefone || []).map((p) => p.nome);
    }

    const { data: igrejaAtual, error: igrejaAtualError } = await supabaseAdmin
      .from('igrejas')
      .select('id, timezone_boletim, cidade, uf, pais, slug')
      .eq('id', igrejaId)
      .maybeSingle();

    if (igrejaAtualError) throw igrejaAtualError;

    // Formatar tags
    const pessoaFormatada = {
      ...pessoa,
      tem_acesso: temAcesso || Boolean(pessoa.usuario_id),
      outras_pessoas_mesmo_telefone: outrasPessoasMesmoTelefone,
      contatos_disponiveis: adicionais !== null,
      contatos: adicionais?.contatos || [],
      enderecos: adicionais?.enderecos || [],
      igreja_id: pessoa.pessoas_igrejas?.[0]?.igreja_id || igrejaId,
      cargo: pessoa.pessoas_igrejas?.[0]?.cargo || pessoa.cargo,
      status_membro: pessoa.pessoas_igrejas?.[0]?.status_membro || pessoa.status_membro,
      ativo: pessoa.pessoas_igrejas?.[0]?.ativo ?? pessoa.ativo,
      tags: pessoa.usuarios_tags
        ?.map((ut: any) => ut.tags_funcoes)
        .filter(Boolean) || []
    };

    return apiSuccess({
      data: pessoaFormatada,
      igreja: {
        id: igrejaId,
        timezone:
          typeof igrejaAtual?.timezone_boletim === 'string' && igrejaAtual.timezone_boletim.trim()
            ? igrejaAtual.timezone_boletim.trim()
            : null,
        cidade: igrejaAtual?.cidade || null,
        uf: igrejaAtual?.uf || null,
        pais: igrejaAtual?.pais || null,
        slug: igrejaAtual?.slug || null,
      },
    });

  } catch (error: any) {
    console.error('Erro ao buscar pessoa:', error);
    return apiError(
      'LOAD_PEOPLE_FAILED',
      500,
      error.message || 'Erro ao buscar pessoa'
    );
  }
}

// ============================================
// PATCH - Atualizar pessoa
// ============================================
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> } // Corrigido: Agora é Promise
) {
  try {
    const { id } = await params; // Corrigido: Adicionado await
    const body = await request.json();
    const permissionContext = await getUserPermissionContext(
      body.igreja_id || request.nextUrl.searchParams.get('igreja_id'),
      request
    );

    if (!permissionContext?.user) {
      return apiError('UNAUTHENTICATED', 401, 'Usuário não autenticado.');
    }

    if (!permissionContext.canManageUsers && !permissionContext.canPastorMembers) {
      return apiError('FORBIDDEN', 403, 'Sem permissão para atualizar pessoas.');
    }

    const igrejaId = permissionContext.igrejaId;

    const {
      nome,
      cargo,
      email,
      telefone,
      ativo,
      observacoes,
      status_membro,
      contatos: contatosBrutos,
      enderecos: enderecosBrutos,
      ...restoDados
    } = body;
    delete restoDados.tem_acesso;
    delete restoDados.igreja_id;
    delete restoDados.tags;
    delete restoDados.usuario_id;
    if (!permissionContext.podeVerTestes) delete restoDados.is_teste;

    const alterandoCamposSensíveis =
      cargo !== undefined || email !== undefined || body.tem_acesso !== undefined;

    if (alterandoCamposSensíveis && !permissionContext.canManageUsers) {
      return apiError(
        'PERSON_SENSITIVE_FIELDS_FORBIDDEN',
        403,
        'Sem permissão para alterar cargo, e-mail ou acesso ao sistema.'
      );
    }

    if (!igrejaId) {
      return apiError('CHURCH_REQUIRED', 400, 'Nenhuma igreja selecionada.');
    }

    const contatosValidos = contatosSchema.optional().safeParse(contatosBrutos);
    const enderecosValidos = enderecosSchema.optional().safeParse(enderecosBrutos);
    const erroContatos = contatosValidos.error || enderecosValidos.error;
    if (erroContatos) {
      return apiError('PERSON_CONTACTS_INVALID', 400, erroContatos.issues[0]?.message || 'Contato adicional inválido.');
    }

    // Verificar se pessoa existe
    const { data: pessoaExistente } = await supabaseAdmin
    .from('pessoas')
    .select('id, nome, email, usuario_id, cargo, status_membro, ativo, is_teste')
    .eq('id', id)
    .single();

    if (!pessoaExistente || (pessoaExistente.is_teste && !permissionContext.podeVerTestes)) {
      return apiError('PERSON_NOT_FOUND', 404, 'Pessoa não encontrada');
    }

    const { data: vinculoExistente, error: vinculoLookupError } = await supabaseAdmin
      .from('pessoas_igrejas')
      .select('id, igreja_id, cargo, status_membro, ativo')
      .eq('pessoa_id', id)
      .eq('igreja_id', igrejaId)
      .maybeSingle();

    if (vinculoLookupError) throw vinculoLookupError;

    // Só edita quem é da igreja atual: o id na URL pode ser de outra igreja.
    if (!vinculoExistente && !permissionContext.isSuperAdmin) {
      return apiError('PERSON_NOT_FOUND', 404, 'Pessoa não encontrada');
    }

    const { error: todosVinculosPessoaError } = await supabaseAdmin
      .from('pessoas_igrejas')
      .select('id, igreja_id, cargo, status_membro, ativo')
      .eq('pessoa_id', id);

    if (todosVinculosPessoaError) throw todosVinculosPessoaError;

    const temAcesso = await pessoaTemAcesso(id, pessoaExistente.usuario_id);

    // Não permitir editar email se já tem acesso
    if (temAcesso && email && email !== pessoaExistente.email) {
      return apiError(
        'PERSON_ACCESS_EMAIL_CHANGE_FORBIDDEN',
        400,
        'Não é possível alterar email de pessoa com acesso ao sistema'
      );
    }

    // Preparar dados para atualização
    const dadosAtualizacao: any = {
      atualizado_em: new Date().toISOString()
    };

    if (nome !== undefined) dadosAtualizacao.nome = nome.trim();
    if (email !== undefined) dadosAtualizacao.email = email ? email.toLowerCase().trim() : null;
    if (telefone !== undefined) dadosAtualizacao.telefone = telefone || null;
    if (observacoes !== undefined) dadosAtualizacao.observacoes = observacoes || null;
    Object.assign(dadosAtualizacao, restoDados);

    // Atualizar pessoas
    const { data: pessoa, error } = await supabaseAdmin
      .from('pessoas')
      .update(dadosAtualizacao)
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;

    await salvarContatos(supabaseAdmin, id, {
      contatos: contatosValidos.data && semRepetidos(contatosValidos.data, pessoa),
      enderecos: enderecosValidos.data,
    });

    const dadosVinculo: any = {
      pessoa_id: id,
      igreja_id: igrejaId,
      atualizado_em: new Date().toISOString()
    };

    if (cargo !== undefined) dadosVinculo.cargo = cargo;
    if (status_membro !== undefined) dadosVinculo.status_membro = status_membro;
    if (ativo !== undefined) dadosVinculo.ativo = ativo;
    if (observacoes !== undefined) dadosVinculo.observacoes = observacoes || null;

    if (vinculoExistente) {
      const atualizacaoVinculo: any = {};
      if (cargo !== undefined) atualizacaoVinculo.cargo = cargo;
      if (status_membro !== undefined) atualizacaoVinculo.status_membro = status_membro;
      if (ativo !== undefined) atualizacaoVinculo.ativo = ativo;
      if (observacoes !== undefined) atualizacaoVinculo.observacoes = observacoes || null;

      if (Object.keys(atualizacaoVinculo).length > 0) {
        const { error: updateVinculoError } = await supabaseAdmin
          .from('pessoas_igrejas')
          .update(atualizacaoVinculo)
          .eq('id', vinculoExistente.id);

        if (updateVinculoError) throw updateVinculoError;
      }
    } else if (cargo !== undefined || status_membro !== undefined || ativo !== undefined) {
      const { error: vinculoInsertError } = await supabaseAdmin
        .from('pessoas_igrejas')
        .insert({
          ...dadosVinculo,
          cargo: cargo || pessoa.cargo,
          status_membro: status_membro || pessoa.status_membro || 'ativo',
          ativo: ativo ?? pessoa.ativo ?? true,
        });

      if (vinculoInsertError) throw vinculoInsertError;
    }

    // Sincronizar cargo/ativo em usuarios_igrejas e usuarios_acesso (se o usuário tem acesso)
    if (pessoaExistente.usuario_id && (cargo !== undefined || ativo !== undefined || nome !== undefined || telefone !== undefined)) {
      const acessoExistente = await buscarUsuarioAcessoRelacionado(id, pessoaExistente.usuario_id);

      const atualizacoesVinculo: any = {};
      if (cargo !== undefined) atualizacoesVinculo.cargo = cargo;
      if (ativo !== undefined) atualizacoesVinculo.ativo = ativo;

      // Atualizar usuarios_igrejas (fonte de verdade para cargo)
      if (acessoExistente?.id && igrejaId && Object.keys(atualizacoesVinculo).length > 0) {
        const { error: upsertUsuarioIgrejaError } = await supabaseAdmin
          .from('usuarios_igrejas')
          .upsert(
            {
              usuario_id: acessoExistente.id,
              igreja_id: igrejaId,
              cargo: atualizacoesVinculo.cargo ?? vinculoExistente?.cargo ?? pessoa.cargo ?? 'membro',
              ativo: atualizacoesVinculo.ativo ?? vinculoExistente?.ativo ?? pessoa.ativo ?? true,
            },
            { onConflict: 'usuario_id,igreja_id' }
          );

        if (upsertUsuarioIgrejaError) throw upsertUsuarioIgrejaError;
      }

      // Manter usuarios_acesso em sincronia
      const atualizacoesAcesso: any = {};
      if (nome !== undefined) atualizacoesAcesso.nome = nome.trim();
      if (telefone !== undefined) atualizacoesAcesso.telefone = telefone || null;
      if (acessoExistente?.igreja_id === igrejaId) {
        if (cargo !== undefined) atualizacoesAcesso.cargo = cargo;
        if (ativo !== undefined) atualizacoesAcesso.ativo = ativo;
      }

      if (Object.keys(atualizacoesAcesso).length > 0) {
        atualizacoesAcesso.atualizado_em = new Date().toISOString();
        atualizacoesAcesso.auth_user_id = pessoaExistente.usuario_id;

        if (acessoExistente?.id) {
          const { error: updateAcessoError } = await supabaseAdmin
            .from('usuarios_acesso')
            .update(atualizacoesAcesso)
            .eq('id', acessoExistente.id);

          if (updateAcessoError) throw updateAcessoError;
        }
      }
    }

    return apiSuccess(
      {
        data: {
          ...pessoa,
          tem_acesso: temAcesso || Boolean(pessoa.usuario_id),
          igreja_id: vinculoExistente?.igreja_id || igrejaId,
          cargo: cargo ?? vinculoExistente?.cargo ?? pessoa.cargo,
          status_membro: status_membro ?? vinculoExistente?.status_membro ?? pessoa.status_membro,
          ativo: ativo ?? vinculoExistente?.ativo ?? pessoa.ativo,
        }
      },
      {
        message: 'Pessoa atualizada com sucesso',
        messageCode: 'PERSON_UPDATED',
      }
    );

  } catch (error: any) {
    console.error('Erro ao atualizar pessoa:', error);
    
    if (error.code === '23505') {
      return apiError('PERSON_DUPLICATE_EMAIL', 409, 'Já existe outra pessoa com este email');
    }

    return apiError(
      'SAVE_PERSON_FAILED',
      500,
      error.message || 'Erro ao atualizar pessoa'
    );
  }
}

// ============================================
// DELETE - Deletar pessoa
// ============================================
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> } // Corrigido: Agora é Promise
) {
  try {
    const { id } = await params; // Corrigido: Adicionado await
    const permissionContext = await getUserPermissionContext(
      request.nextUrl.searchParams.get('igreja_id'),
      request
    );

    if (!permissionContext?.user) {
      return apiError('UNAUTHENTICATED', 401, 'Usuário não autenticado.');
    }

    if (!permissionContext.canManageUsers) {
      return apiError('FORBIDDEN', 403, 'Sem permissão para remover pessoas.');
    }

    const igrejaId = permissionContext.igrejaId;

    // Verificar se pessoa existe
    const { data: pessoa } = await supabaseAdmin
      .from('pessoas')
      .select('id, nome, email, usuario_id, is_teste')
      .eq('id', id)
      .single();

    if (!pessoa || (pessoa.is_teste && !permissionContext.podeVerTestes)) {
      return apiError('PERSON_NOT_FOUND', 404, 'Pessoa não encontrada');
    }

    const { data: vinculos, error: vinculosError } = await supabaseAdmin
      .from('pessoas_igrejas')
      .select('id, igreja_id, cargo, status_membro, ativo')
      .eq('pessoa_id', id);

    if (vinculosError) throw vinculosError;

    // Só remove quem é da igreja atual: o id na URL pode ser de outra igreja.
    if (!permissionContext.isSuperAdmin && !(vinculos || []).some((v) => v.igreja_id === igrejaId)) {
      return apiError('PERSON_NOT_FOUND', 404, 'Pessoa não encontrada');
    }

    if (permissionContext.acesso?.pessoa_id === id || pessoa.usuario_id === permissionContext.user.id) {
      return apiError('PERSON_DELETE_SELF_FORBIDDEN', 400, 'Você não pode excluir o seu próprio cadastro.');
    }

    if (isSuperAdmin(pessoa.email) || (vinculos || []).some((v) => v.cargo === 'superadmin')) {
      return apiError('PERSON_DELETE_SUPERADMIN_FORBIDDEN', 403, 'Não é possível excluir um superadmin.');
    }

    const ehSuperAdmin = isSuperAdmin(permissionContext.user.email, permissionContext.cargo as any);
    const temAcesso = await pessoaTemAcesso(id, pessoa.usuario_id);

    if (igrejaId && (vinculos?.length || 0) > 1) {
      const { error: deleteVinculoError } = await supabaseAdmin
        .from('pessoas_igrejas')
        .delete()
        .eq('pessoa_id', id)
        .eq('igreja_id', igrejaId);

      if (deleteVinculoError) throw deleteVinculoError;

      // Quem nunca entrou tem acesso só por pessoa_id, sem usuario_id.
      if (temAcesso) {
        const acessoExistente = await buscarUsuarioAcessoRelacionado(id, pessoa.usuario_id);

        if (acessoExistente?.id) {
          await supabaseAdmin
            .from('usuarios_igrejas')
            .delete()
            .eq('usuario_id', acessoExistente.id)
            .eq('igreja_id', igrejaId);

          const proximoVinculo = escolherVinculoPrincipal(
            (vinculos || []).filter((vinculo) => vinculo.igreja_id !== igrejaId),
            igrejaId
          );

          if (acessoExistente.igreja_id === igrejaId && proximoVinculo?.igreja_id) {
            await supabaseAdmin
              .from('usuarios_acesso')
              .update({
                igreja_id: proximoVinculo.igreja_id,
                atualizado_em: new Date().toISOString(),
              })
              .eq('id', acessoExistente.id);
          }
        }
      }

      return apiSuccess(
        {},
        {
          message: `${pessoa.nome} foi removido da igreja atual, mantendo os demais vínculos.`,
          messageCode: 'PERSON_REMOVED_FROM_CHURCH',
          messageParams: { nome: pessoa.nome },
        }
      );
    }

    // O acesso é criado sozinho para quem tem e-mail; só o superadmin o apaga.
    if (temAcesso && !ehSuperAdmin) {
      return apiError(
        'PERSON_DELETE_ACCESS_FORBIDDEN',
        403,
        'Só o superadmin pode excluir uma pessoa com acesso ao sistema.'
      );
    }

    const [escalas, lancamentos, notas] = await Promise.all([
      supabaseAdmin.from('escalas_funcoes').select('id', { count: 'exact', head: true }).eq('pessoa_id', id),
      supabaseAdmin.from('fin_lancamentos').select('id', { count: 'exact', head: true }).eq('pessoa_id', id),
      supabaseAdmin.from('notas_pastorais').select('id', { count: 'exact', head: true }).eq('autor_id', id),
    ]);

    const erroHistorico = escalas.error || lancamentos.error || notas.error;
    if (erroHistorico) throw erroHistorico;

    // Notas pastorais não podem ficar sem autor (o banco recusa).
    if (notas.count) {
      return apiError(
        'PERSON_WROTE_NOTES',
        409,
        `${pessoa.nome} escreveu ${notas.count} nota(s) pastoral(is) e não pode ser excluído(a). Desative o cadastro.`,
        { nome: pessoa.nome, notas: notas.count }
      );
    }

    if (escalas.count && !ehSuperAdmin) {
      return apiError(
        'PERSON_IN_ESCALAS',
        400,
        `${pessoa.nome} está em ${escalas.count} escala(s). Remova das escalas primeiro ou desative a pessoa.`,
        { nome: pessoa.nome, count_escalas: escalas.count }
      );
    }

    if ((escalas.count || lancamentos.count) && request.nextUrl.searchParams.get('forcar') !== '1') {
      return apiError(
        'PERSON_HAS_HISTORY',
        409,
        `${pessoa.nome} está em ${escalas.count || 0} escala(s) e ${lancamentos.count || 0} lançamento(s) da tesouraria. Eles continuam, mas sem o nome. Excluir mesmo assim?`,
        { nome: pessoa.nome, escalas: escalas.count || 0, lancamentos: lancamentos.count || 0 }
      );
    }

    // Deletar (o acesso ligado à pessoa sai junto, em cascata)
    const { error } = await supabaseAdmin
      .from('pessoas')
      .delete()
      .eq('id', id);

    if (error) throw error;

    // Acesso antigo, sem pessoa vinculada: se ficasse, recriaria o cadastro no
    // próximo login.
    if (temAcesso) {
      if (pessoa.usuario_id) {
        const { error: acessoError } = await supabaseAdmin
          .from('usuarios_acesso')
          .delete()
          .is('pessoa_id', null)
          .eq('auth_user_id', pessoa.usuario_id);
        if (acessoError) throw acessoError;
      }
      if (pessoa.email) {
        const { error: acessoError } = await supabaseAdmin
          .from('usuarios_acesso')
          .delete()
          .is('pessoa_id', null)
          .eq('email', pessoa.email.trim().toLowerCase());
        if (acessoError) throw acessoError;
      }
    }

    return apiSuccess(
      {},
      {
        message: `${pessoa.nome} removido com sucesso`,
        messageCode: 'PERSON_DELETED',
        messageParams: { nome: pessoa.nome },
      }
    );

  } catch (error: any) {
    console.error('Erro ao deletar pessoa:', error);
    return apiError(
      'SAVE_PERSON_FAILED',
      500,
      error.message || 'Erro ao deletar pessoa'
    );
  }
}
