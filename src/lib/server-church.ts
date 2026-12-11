import type { Database } from '@/lib/database.types';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { isSuperAdmin, podeGerenciarUsuariosComTags, podePastorearMembros } from '@/lib/permissions';

function getSupabaseAdmin() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );
}

function getSupabaseAnonClient() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );
}

function getBearerToken(request?: Request | null) {
  const authHeader = request?.headers.get('Authorization');
  return authHeader?.replace(/^Bearer\s+/i, '').trim() || null;
}

function normalizeEmail(email?: string | null) {
  return email?.trim().toLowerCase() || null;
}

type UsuarioAcessoBasico = {
  id: string;
  pessoa_id: string | null;
  igreja_id: string | null;
};

async function getAuthenticatedUserFromCookies() {
  const cookieStore = await cookies();
  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          cookieStore.set({ name, value, ...options });
        },
        remove(name: string, options: CookieOptions) {
          cookieStore.set({ name, value: '', ...options });
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  return user;
}

// Cada auth.getUser() é uma ida ao servidor de autenticação. Rotas que chamam
// vários helpers (usuário, igreja, permissões) reaproveitam o mesmo resultado.
const usuarioPorRequisicao = new WeakMap<Request, ReturnType<typeof buscarUsuarioAutenticado>>();

function getAuthenticatedUser(request?: Request | null) {
  if (!request) return buscarUsuarioAutenticado(null);

  const emAndamento = usuarioPorRequisicao.get(request);
  if (emAndamento) return emAndamento;

  const busca = buscarUsuarioAutenticado(request);
  usuarioPorRequisicao.set(request, busca);
  return busca;
}

async function buscarUsuarioAutenticado(request?: Request | null) {
  const bearerToken = getBearerToken(request);

  if (bearerToken) {
    const supabaseAnon = getSupabaseAnonClient();
    const userResponse = await supabaseAnon.auth.getUser(bearerToken);

    if (userResponse.data.user) {
      return userResponse.data.user;
    }
  }

  return getAuthenticatedUserFromCookies();
}

export async function getAuthenticatedUserFromServerCookies(request?: Request | null) {
  return getAuthenticatedUser(request);
}

async function getDefaultIgrejaId(
  supabaseAdmin: ReturnType<typeof getSupabaseAdmin>
) {
  const { data: igreja, error } = await supabaseAdmin
    .from('igrejas')
    .select('id')
    .eq('ativo', true)
    .order('nome', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) throw error;

  return igreja?.id || null;
}

export async function findUsuarioAcessoByAuthOrEmail(
  supabaseAdmin: ReturnType<typeof getSupabaseAdmin>,
  authUserId: string,
  email?: string | null
) {
  const byAuth = await supabaseAdmin
    .from('usuarios_acesso')
    .select('id, pessoa_id, igreja_id')
    .eq('auth_user_id', authUserId)
    .limit(1)
    .maybeSingle<UsuarioAcessoBasico>();

  if (byAuth.error) throw byAuth.error;
  if (byAuth.data) return byAuth.data;

  const normalizedEmail = normalizeEmail(email);

  if (!normalizedEmail) {
    return null;
  }

  const byEmail = await supabaseAdmin
    .from('usuarios_acesso')
    .select('id, pessoa_id, igreja_id')
    .eq('email', normalizedEmail)
    .limit(1)
    .maybeSingle<UsuarioAcessoBasico>();

  if (byEmail.error) throw byEmail.error;
  return byEmail.data || null;
}

async function getAuthorizedChurchIdsForAccess(
  supabaseAdmin: ReturnType<typeof getSupabaseAdmin>,
  acesso: UsuarioAcessoBasico | null
) {
  if (!acesso?.id) {
    return [];
  }

  const { data: vinculos, error } = await supabaseAdmin
    .from('usuarios_igrejas')
    .select('igreja_id')
    .eq('usuario_id', acesso.id)
    .eq('ativo', true);

  if (error) throw error;

  return Array.from(
    new Set([acesso.igreja_id, ...(vinculos || []).map((vinculo) => vinculo.igreja_id)].filter(Boolean))
  ) as string[];
}

async function getPrimaryChurchIdForAccess(
  supabaseAdmin: ReturnType<typeof getSupabaseAdmin>,
  acesso: UsuarioAcessoBasico | null
) {
  if (!acesso?.id) {
    return null;
  }

  const { data: vinculos, error } = await supabaseAdmin
    .from('usuarios_igrejas')
    .select('igreja_id, ativo')
    .eq('usuario_id', acesso.id)
    .eq('ativo', true)
    .order('igreja_id', { ascending: true });

  if (error) throw error;

  const idsOrdenados = [
    acesso.igreja_id,
    ...(vinculos || []).map((vinculo) => vinculo.igreja_id),
  ].filter(Boolean);

  const ids = Array.from(new Set(idsOrdenados));

  return ids[0] || null;
}

export async function getAuthenticatedUserIdFromCookies() {
  const user = await getAuthenticatedUser();
  return user?.id ?? null;
}

export async function resolveCurrentIgrejaId(preferredIgrejaId?: string | null, request?: Request | null) {
  if (preferredIgrejaId) return preferredIgrejaId;

  const user = await getAuthenticatedUser(request);
  if (!user?.id) return null;

  const supabaseAdmin = getSupabaseAdmin();

  const acesso = await findUsuarioAcessoByAuthOrEmail(supabaseAdmin, user.id, user.email);
  if (!acesso) {
    return isSuperAdmin(user.email) ? getDefaultIgrejaId(supabaseAdmin) : null;
  }

  return (
    await getPrimaryChurchIdForAccess(supabaseAdmin, acesso) ||
    (isSuperAdmin(user.email) ? await getDefaultIgrejaId(supabaseAdmin) : null)
  );
}

// Resolve a igreja autorizada a partir de user/acesso JÁ carregados, evitando
// revalidar o token e repetir o lookup de usuarios_acesso.
async function resolveIgrejaIdForUserAccess(
  supabaseAdmin: ReturnType<typeof getSupabaseAdmin>,
  user: { email?: string | null },
  acesso: UsuarioAcessoBasico | null,
  preferredIgrejaId?: string | null
) {
  const ehSuperAdmin = isSuperAdmin(user.email);

  if (!acesso) {
    if (ehSuperAdmin) {
      return preferredIgrejaId || (await getDefaultIgrejaId(supabaseAdmin));
    }
    return null;
  }

  const igrejaIds = new Set(await getAuthorizedChurchIdsForAccess(supabaseAdmin, acesso));

  if (preferredIgrejaId && igrejaIds.has(preferredIgrejaId)) {
    return preferredIgrejaId;
  }

  if (ehSuperAdmin) {
    return preferredIgrejaId || [...igrejaIds][0] || (await getDefaultIgrejaId(supabaseAdmin));
  }

  return [...igrejaIds][0] || null;
}

export async function resolveAuthorizedCurrentIgrejaId(
  preferredIgrejaId?: string | null,
  request?: Request | null
) {
  const user = await getAuthenticatedUser(request);
  if (!user?.id) return null;

  const supabaseAdmin = getSupabaseAdmin();
  const acesso = await findUsuarioAcessoByAuthOrEmail(supabaseAdmin, user.id, user.email);

  return resolveIgrejaIdForUserAccess(supabaseAdmin, user, acesso, preferredIgrejaId);
}

export async function getUserPermissionContext(
  preferredIgrejaId?: string | null,
  request?: Request | null
) {
  const user = await getAuthenticatedUser(request);
  if (!user?.id) return null;

  const supabaseAdmin = getSupabaseAdmin();
  // user + acesso resolvidos uma única vez e reaproveitados na resolução da igreja.
  const acesso = await findUsuarioAcessoByAuthOrEmail(supabaseAdmin, user.id, user.email);
  const igrejaId = await resolveIgrejaIdForUserAccess(supabaseAdmin, user, acesso, preferredIgrejaId);
  const ehSuperAdmin = isSuperAdmin(user.email);

  let cargo: string | null = ehSuperAdmin ? 'superadmin' : null;

  if (acesso?.id) {
    let query = supabaseAdmin
      .from('usuarios_igrejas')
      .select('cargo')
      .eq('usuario_id', acesso.id)
      .eq('ativo', true)
      .limit(1);

    if (igrejaId) {
      query = query.eq('igreja_id', igrejaId);
    }

    const { data: vinculo, error: vinculoError } = await query.maybeSingle();
    if (vinculoError) throw vinculoError;
    cargo = (vinculo?.cargo as string | null) || cargo;
  }

  let tags: Array<{ id: string; nome: string; categoria: string; cor?: string | null; icone?: string | null }> = [];

  if (acesso?.pessoa_id) {
    const { data: tagsData, error: tagsError } = await supabaseAdmin
      .from('usuarios_tags')
      .select(`
        tag_id,
        tags_funcoes (
          id,
          nome,
          categoria,
          cor,
          icone
        )
      `)
      .eq('pessoa_id', acesso.pessoa_id);

    if (tagsError) throw tagsError;

    tags = (tagsData || [])
      .map((item: any) => item.tags_funcoes)
      .filter(Boolean);
  }

  return {
    user,
    acesso,
    igrejaId,
    cargo,
    tags,
    isSuperAdmin: ehSuperAdmin,
    // Cadastros de teste (pessoas.is_teste) só existem para o superadmin.
    podeVerTestes: isSuperAdmin(user.email, cargo as any),
    canManageUsers: podeGerenciarUsuariosComTags((cargo as any) || null, tags, user.email),
    canPastorMembers: podePastorearMembros((cargo as any) || null),
  };
}
