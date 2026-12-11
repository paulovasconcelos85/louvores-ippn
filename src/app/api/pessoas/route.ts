import type { Database } from '@/lib/database.types';
import { NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getUserPermissionContext } from '@/lib/server-church';
import { apiError, apiSuccess } from '@/lib/api-response';
import { isCargoTipo } from '@/lib/permissions';

// Cliente Supabase Admin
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

const peopleCollator = new Intl.Collator(undefined, { sensitivity: 'base' });

type AcessoPessoa = {
  id: string;
  pessoa_id: string | null;
  cargo?: string | null;
  ativo?: boolean | null;
};

const PESSOA_SELECT = `
  id, nome, apelido, cargo, email, telefone, ativo, usuario_id, foto_url, observacoes,
  criado_em, atualizado_em, data_nascimento, data_casamento, data_batismo, situacao_saude,
  endereco_completo, status_membro, sexo, estado_civil, conjuge_nome, conjuge_religiao,
  nome_pai, nome_mae, naturalidade_cidade, naturalidade_uf, nacionalidade, escolaridade,
  profissao, logradouro, bairro, cep, cidade, uf, latitude, longitude, google_place_id,
  batizado, data_profissao_fe, transferido_ipb, transferido_outra_denominacao,
  cursos_discipulado, grupo_familiar_nome, grupo_familiar_lider, cadastro_token, is_teste,
  classificacao_membro, nome_familia_customizado,
  usuarios_tags(
    tag_id,
    nivel_habilidade,
    tags_funcoes(id, nome, categoria, cor, icone)
  )
`;

const PESSOA_COM_VINCULO_SELECT = `
  id, nome, apelido, cargo, email, telefone, ativo, usuario_id, foto_url, observacoes,
  criado_em, atualizado_em, data_nascimento, data_casamento, data_batismo, situacao_saude,
  endereco_completo, status_membro, sexo, estado_civil, conjuge_nome, conjuge_religiao,
  nome_pai, nome_mae, naturalidade_cidade, naturalidade_uf, nacionalidade, escolaridade,
  profissao, logradouro, bairro, cep, cidade, uf, latitude, longitude, google_place_id,
  batizado, data_profissao_fe, transferido_ipb, transferido_outra_denominacao,
  cursos_discipulado, grupo_familiar_nome, grupo_familiar_lider, cadastro_token, is_teste,
  classificacao_membro, nome_familia_customizado,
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
`;

function mapTags(pessoa: any) {
  return pessoa.usuarios_tags
    ?.map((ut: any) => ut.tags_funcoes)
    .filter(Boolean) || [];
}

function matchesPessoaFilters(
  pessoa: { ativo?: boolean | null; cargo?: string | null; nome?: string | null; email?: string | null },
  filters: { ativo: string | null; cargo: string | null; busca: string | null }
) {
  const matchesAtivo =
    filters.ativo === null ? true : Boolean(pessoa.ativo) === (filters.ativo === 'true');
  const matchesCargo = !filters.cargo || pessoa.cargo === filters.cargo;

  if (!filters.busca) {
    return matchesAtivo && matchesCargo;
  }

  const buscaNormalizada = filters.busca.trim().toLowerCase();
  const matchesBusca = [pessoa.nome, pessoa.email]
    .filter(Boolean)
    .some((value) => value!.toLowerCase().includes(buscaNormalizada));

  return matchesAtivo && matchesCargo && matchesBusca;
}

// ============================================
// GET - Listar pessoas
// ============================================
export async function GET(request: NextRequest) {
  try {
    const permissionContext = await getUserPermissionContext(
      new URL(request.url).searchParams.get('igreja_id'),
      request
    );

    if (!permissionContext?.user) {
      return apiError('UNAUTHENTICATED', 401, 'Usuário não autenticado.');
    }

    if (!permissionContext.canManageUsers && !permissionContext.canPastorMembers) {
      return apiError('FORBIDDEN', 403, 'Sem permissão para listar pessoas.');
    }

    const { searchParams } = new URL(request.url);
    
    // Filtros opcionais
    const ativo = searchParams.get('ativo'); // true/false
    const tem_acesso = searchParams.get('tem_acesso'); // true/false
    const cargo = searchParams.get('cargo'); // musico, pastor, etc
    const busca = searchParams.get('busca'); // busca por nome/email
    const igrejaId = permissionContext.igrejaId;

    if (!igrejaId) {
      return apiSuccess({
        pessoas: [],
        data: [],
        count: 0,
        warning: 'Nenhuma igreja selecionada.',
        warningCode: 'CHURCH_REQUIRED',
      });
    }

    const { data: igrejaAtual, error: igrejaAtualError } = await supabaseAdmin
      .from('igrejas')
      .select('id, timezone_boletim, cidade, uf, pais, slug')
      .eq('id', igrejaId)
      .maybeSingle();

    if (igrejaAtualError) throw igrejaAtualError;

    let query = supabaseAdmin
      .from('pessoas')
      .select(PESSOA_COM_VINCULO_SELECT)
      .eq('pessoas_igrejas.igreja_id', igrejaId)
      .order('nome');

    // Aplicar filtros
    if (ativo !== null) {
      query = query.eq('pessoas_igrejas.ativo', ativo === 'true');
    }
    
    if (isCargoTipo(cargo)) {
      query = query.eq('pessoas_igrejas.cargo', cargo);
    }
    
    if (busca) {
      query = query.or(`nome.ilike.%${busca}%,email.ilike.%${busca}%`);
    }

    if (!permissionContext.podeVerTestes) {
      query = query.eq('is_teste', false);
    }

    const { data, error } = await query;

    if (error) throw error;

    const { data: acessosDiretos, error: acessosDiretosError } = await supabaseAdmin
      .from('usuarios_acesso')
      .select('id, pessoa_id, igreja_id, cargo, ativo')
      .eq('igreja_id', igrejaId)
      .not('pessoa_id', 'is', null);

    if (acessosDiretosError) throw acessosDiretosError;

    const { data: vinculosUsuarios, error: vinculosUsuariosError } = await supabaseAdmin
      .from('usuarios_igrejas')
      .select('usuario_id, cargo, ativo')
      .eq('igreja_id', igrejaId);

    if (vinculosUsuariosError) throw vinculosUsuariosError;

    const usuarioIdsPorVinculo = (vinculosUsuarios || []).map((vinculo) => vinculo.usuario_id).filter(Boolean);

    let acessosPorVinculo: AcessoPessoa[] = [];

    if (usuarioIdsPorVinculo.length > 0) {
      const { data: acessosData, error: acessosDataError } = await supabaseAdmin
        .from('usuarios_acesso')
        .select('id, pessoa_id, cargo, ativo')
        .in('id', usuarioIdsPorVinculo)
        .not('pessoa_id', 'is', null);

      if (acessosDataError) throw acessosDataError;
      acessosPorVinculo = acessosData || [];
    }

    const acessosPessoa = [...((acessosDiretos || []) as AcessoPessoa[]), ...acessosPorVinculo];
    const pessoaIdsComAcesso = new Set(
      acessosPessoa
        .map((acesso) => acesso.pessoa_id)
        .filter(Boolean) as string[]
    );

    // Formatar resposta com tags
    const pessoasComVinculo = data?.map(pessoa => ({
      ...pessoa,
      tem_acesso: pessoa.usuario_id ? true : pessoaIdsComAcesso.has(pessoa.id),
      igreja_id: pessoa.pessoas_igrejas?.[0]?.igreja_id || igrejaId,
      cargo: pessoa.pessoas_igrejas?.[0]?.cargo || pessoa.cargo,
      status_membro: pessoa.pessoas_igrejas?.[0]?.status_membro || pessoa.status_membro,
      ativo: pessoa.pessoas_igrejas?.[0]?.ativo ?? pessoa.ativo,
      tags: mapTags(pessoa)
    })) || [];

    const idsComVinculo = new Set(pessoasComVinculo.map((pessoa) => pessoa.id));

    const idsConhecidos = new Set([
      ...idsComVinculo,
    ]);

    const pessoaIdsVindosDeAcesso = Array.from(
      new Set(
        acessosPessoa
          .map((acesso) => acesso.pessoa_id)
          .filter(Boolean)
      )
    ) as string[];

    let pessoasPorAcesso: any[] = [];

    if (pessoaIdsVindosDeAcesso.length > 0) {
      const idsFaltantes = pessoaIdsVindosDeAcesso.filter((id) => !idsConhecidos.has(id));

      if (idsFaltantes.length > 0) {
        let pessoasAcessoQuery = supabaseAdmin
          .from('pessoas')
          .select(PESSOA_SELECT)
          .in('id', idsFaltantes);

        if (!permissionContext.podeVerTestes) {
          pessoasAcessoQuery = pessoasAcessoQuery.eq('is_teste', false);
        }

        const { data: pessoasAcessoData, error: pessoasAcessoError } = await pessoasAcessoQuery;

        if (pessoasAcessoError) throw pessoasAcessoError;

        pessoasPorAcesso = (pessoasAcessoData || []).map((pessoa: any) => ({
          ...pessoa,
          tem_acesso: true,
          igreja_id: igrejaId,
          tags: mapTags(pessoa)
        }));
      }
    }

    const todasPessoasFormatadas = [...pessoasComVinculo, ...pessoasPorAcesso];
    const pessoasFormatadas = todasPessoasFormatadas
      .filter((pessoa) => matchesPessoaFilters(pessoa, { ativo, cargo, busca }))
      .filter((pessoa) => tem_acesso === null || pessoa.tem_acesso === (tem_acesso === 'true'))
      .sort((a, b) => peopleCollator.compare(a.nome, b.nome));

    return apiSuccess({
      data: pessoasFormatadas,
      count: pessoasFormatadas?.length || 0,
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
    console.error('Erro ao listar pessoas:', error);
    return apiError(
      'LOAD_PEOPLE_FAILED',
      500,
      error.message || 'Erro ao listar pessoas'
    );
  }
}

// ============================================
// POST - Criar pessoa
// ============================================
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const permissionContext = await getUserPermissionContext(body.igreja_id || null, request);

    if (!permissionContext?.user) {
      return apiError('UNAUTHENTICATED', 401, 'Usuário não autenticado.');
    }

    if (!permissionContext.canManageUsers) {
      return apiError('FORBIDDEN', 403, 'Sem permissão para criar pessoas.');
    }

    const {
      nome,
      cargo,
      email,
      telefone,
      ativo = true,
      observacoes,
      status_membro = 'ativo',
      ...restoDados
    } = body;
    delete restoDados.tem_acesso;
    delete restoDados.igreja_id;
    if (!permissionContext.podeVerTestes) delete restoDados.is_teste;
    const igrejaId = permissionContext.igrejaId;

    // Validações
    if (!nome || !cargo) {
      return apiError('PERSON_NAME_AND_ROLE_REQUIRED', 400, 'Nome e cargo são obrigatórios');
    }

    if (!igrejaId) {
      return apiError('CHURCH_REQUIRED', 400, 'Nenhuma igreja selecionada.');
    }

    // Se tiver email, verificar se a pessoa ja existe para aproveitar o cadastro no modelo multi-igreja
    if (email) {
      const emailNormalizado = email.toLowerCase().trim();

      const { data: pessoaExistente, error: pessoaExistenteError } = await supabaseAdmin
        .from('pessoas')
        .select('id, nome, cargo, ativo, status_membro, usuario_id')
        .eq('email', emailNormalizado)
        .maybeSingle();

      if (pessoaExistenteError) throw pessoaExistenteError;

      if (pessoaExistente) {
        const { data: vinculoExistente, error: vinculoExistenteError } = await supabaseAdmin
          .from('pessoas_igrejas')
          .select('id')
          .eq('pessoa_id', pessoaExistente.id)
          .eq('igreja_id', igrejaId)
          .maybeSingle();

        if (vinculoExistenteError) throw vinculoExistenteError;

        if (vinculoExistente) {
          return apiError(
            'PERSON_DUPLICATE_EMAIL_IN_CHURCH',
            409,
            `Já existe uma pessoa com este email nesta igreja: ${pessoaExistente.nome}`,
            { nome: pessoaExistente.nome }
          );
        }

        const { error: novoVinculoError } = await supabaseAdmin
          .from('pessoas_igrejas')
          .insert({
            pessoa_id: pessoaExistente.id,
            igreja_id: igrejaId,
            status_membro,
            cargo,
            ativo,
            observacoes: observacoes || null,
          });

        if (novoVinculoError) throw novoVinculoError;

        if (pessoaExistente.usuario_id) {
          const { data: acessoExistente, error: acessoExistenteError } = await supabaseAdmin
            .from('usuarios_acesso')
            .select('id')
            .eq('auth_user_id', pessoaExistente.usuario_id)
            .maybeSingle();

          if (acessoExistenteError) throw acessoExistenteError;

          if (acessoExistente?.id) {
            const { error: usuarioIgrejaError } = await supabaseAdmin
              .from('usuarios_igrejas')
              .upsert(
                {
                  usuario_id: acessoExistente.id,
                  igreja_id: igrejaId,
                  cargo,
                  ativo,
                },
                { onConflict: 'usuario_id,igreja_id' }
              );

            if (usuarioIgrejaError) throw usuarioIgrejaError;
          }
        }

        return apiSuccess(
          {
            data: {
              ...pessoaExistente,
              igreja_id: igrejaId,
              cargo,
              status_membro,
              ativo,
            },
          },
          {
            status: 201,
            message: `${pessoaExistente.nome} já existia e foi vinculada a esta igreja.`,
            messageCode: 'PERSON_LINKED_TO_CHURCH',
            messageParams: { nome: pessoaExistente.nome },
          }
        );
      }

    }

    // Criar pessoa
    const { data: pessoa, error } = await supabaseAdmin
      .from('pessoas')
      .insert({
        nome: nome.trim(),
        cargo,
        email: email ? email.toLowerCase().trim() : null,
        telefone: telefone || null,
        ativo,
        observacoes: observacoes || null,
        status_membro,
        usuario_id: null,
        ...restoDados,
      })
      .select()
      .single();

    if (error) throw error;

    const { error: vinculoError } = await supabaseAdmin
      .from('pessoas_igrejas')
      .insert({
        pessoa_id: pessoa.id,
        igreja_id: igrejaId,
        status_membro,
        cargo,
        ativo,
        observacoes: observacoes || null,
      });

    if (vinculoError) {
      await supabaseAdmin.from('pessoas').delete().eq('id', pessoa.id);
      throw vinculoError;
    }

    return apiSuccess(
      {
        data: {
          ...pessoa,
          tem_acesso: false,
          igreja_id: igrejaId,
          cargo,
          status_membro,
          ativo,
        },
      },
      {
        status: 201,
        message: `${nome} cadastrado${email ? '' : ' (sem acesso - fantasma)'}`,
        messageCode: 'PERSON_CREATED',
        messageParams: { nome },
      }
    );

  } catch (error: any) {
    console.error('Erro ao criar pessoa:', error);
    
    if (error.code === '23505') {
      return apiError('PERSON_DUPLICATE_EMAIL', 409, 'Já existe uma pessoa com este email');
    }

    return apiError(
      'SAVE_PERSON_FAILED',
      500,
      error.message || 'Erro ao criar pessoa'
    );
  }
}
