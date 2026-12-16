// lib/permissions.ts
import { ADMIN_EMAILS } from './admin-config';
import { Constants, type Database } from './database.types';
import type { Locale } from '@/i18n/config';
import { porIdioma } from '@/i18n/por-idioma';

export type CargoTipo = Database['public']['Enums']['cargo_tipo'];

export function isCargoTipo(value: unknown): value is CargoTipo {
  return typeof value === 'string' && (Constants.public.Enums.cargo_tipo as readonly string[]).includes(value);
}

export interface TagPermissao {
  id: string;
  nome: string;
  categoria: string;
  cor?: string | null;
  icone?: string | null;
}

export interface UsuarioPermitido {
  id: string;
  email: string;
  nome: string | null;
  cargo: CargoTipo;
  ativo: boolean;
  telefone?: string | null;
  foto_url?: string | null;
  observacoes?: string | null;
  tags?: TagPermissao[];
}

// Cargos que podem acessar o painel administrativo
// ⚠️ NOTA: 'membro' NÃO está nesta lista - membros são apenas cadastros sem acesso ao sistema
export const CARGOS_ACESSO_ADMIN: CargoTipo[] = [
  'diacono',
  'presbitero',
  'pastor',
  'musico',
  'seminarista',
  'staff',
  'admin',
  'superadmin'
];

// Cargos que podem gerenciar usuários (cadastrar/editar/excluir)
export const CARGOS_GERENCIAR_USUARIOS: CargoTipo[] = [
  'admin',
  'superadmin'
];

// Cargos que podem criar/editar escalas
export const CARGOS_GERENCIAR_ESCALAS: CargoTipo[] = [
  'presbitero',
  'pastor',
  'staff',
  'admin',
  'superadmin'
];

// Cargos que podem gerenciar o calendário de eventos (mesmo grupo de escalas:
// é gestão operacional, não conteúdo musical/ministerial)
export const CARGOS_GERENCIAR_EVENTOS: CargoTipo[] = [
  'presbitero',
  'pastor',
  'staff',
  'admin',
  'superadmin'
];

// Cargos que podem gerenciar músicas/cultos
export const CARGOS_GERENCIAR_CONTEUDO: CargoTipo[] = [
  'diacono',
  'presbitero',
  'pastor',
  'musico',
  'seminarista',
  'staff',
  'admin',
  'superadmin'
];

export const CARGOS_PASTOREAR_MEMBROS: CargoTipo[] = [
  'presbitero',
  'pastor',
  'seminarista',
  'admin',
  'superadmin'
];

const CATEGORIAS_TAGS_LOUVOR = new Set([
  'louvor_lideranca',
  'louvor_ministracao',
  'louvor_instrumento',
  'louvor_vocal',
  'instrumento',
]);

const CATEGORIAS_TAGS_TECNICA = new Set([
  'tecnica',
  'tecnico_audio',
  'tecnico_video',
]);

const CATEGORIAS_TAGS_GESTAO = new Set([
  'secretaria',
]);

const CARGOS_EDITAR_LITURGIA_COMPLETA: CargoTipo[] = [
  'seminarista',
  'presbitero',
  'pastor',
  'admin',
  'superadmin'
];

const CARGOS_EDITAR_RECURSOS_MULTIMIDIA: CargoTipo[] = [
  'seminarista',
  'presbitero',
  'pastor',
  'superadmin'
];

function normalizeCategoria(categoria?: string | null) {
  return (categoria || '').trim().toLowerCase();
}

export function temTagLouvor(tags: TagPermissao[] = []): boolean {
  return tags.some((tag) => CATEGORIAS_TAGS_LOUVOR.has(normalizeCategoria(tag.categoria)));
}

export function temTagTecnica(tags: TagPermissao[] = []): boolean {
  return tags.some((tag) => CATEGORIAS_TAGS_TECNICA.has(normalizeCategoria(tag.categoria)));
}

export function temTagGestao(tags: TagPermissao[] = []): boolean {
  return tags.some((tag) => CATEGORIAS_TAGS_GESTAO.has(normalizeCategoria(tag.categoria)));
}

export function temTagLiderMinisterio(tags: TagPermissao[] = []): boolean {
  return tags.some((tag) => {
    const nome = tag.nome.trim().toLowerCase();
    const categoria = normalizeCategoria(tag.categoria);

    return (
      nome.includes('lider') ||
      nome.includes('líder') ||
      categoria.includes('lider') ||
      categoria.includes('lideranca') ||
      categoria.includes('liderança')
    );
  });
}

/**
 * 🔐 Verifica se o email está na lista hardcoded de super-admins,
 * ou se o cargo é 'superadmin' no banco de dados.
 */
export function isSuperAdmin(email: string | null | undefined, cargo?: CargoTipo | null): boolean {
  if (cargo === 'superadmin') return true;
  if (!email) return false;
  return ADMIN_EMAILS.includes(email.toLowerCase());
}

/**
 * Verifica se o cargo tem permissão para acessar o admin
 */
export function podeAcessarAdmin(cargo: CargoTipo | null, tags: TagPermissao[] = []): boolean {
  if (cargo && CARGOS_ACESSO_ADMIN.includes(cargo)) return true;
  return temTagLouvor(tags) || temTagTecnica(tags) || temTagGestao(tags);
}

/**
 * Membro comum: cargo 'membro' sem nenhuma tag que dê acesso ao painel admin.
 * Usado pra mandar esse usuário pra área simplificada (/membro) em vez do painel completo.
 */
export function ehMembroComum(cargo: CargoTipo | null, tags: TagPermissao[] = []): boolean {
  return cargo === 'membro' && !podeAcessarAdmin(cargo, tags);
}

/**
 * 👥 Verifica se pode gerenciar usuários
 * ORDEM DE VERIFICAÇÃO:
 * 1. Se está em ADMIN_EMAILS (super-admin) → SEMPRE PODE
 * 2. Se cargo é 'admin' no banco → PODE
 * 3. Caso contrário → NÃO PODE
 * 
 * @param cargo - Cargo do usuário no banco de dados
 * @param email - Email do usuário (opcional, usado para verificar super-admin)
 */
export function podeGerenciarUsuarios(cargo: CargoTipo | null, email?: string | null): boolean {
  // PRIORIDADE 1: Super-admins da lista hardcoded sempre podem
  if (email && isSuperAdmin(email)) {
    return true;
  }
  
  // PRIORIDADE 2: Cargo admin no banco de dados
  if (!cargo) return false;
  return CARGOS_GERENCIAR_USUARIOS.includes(cargo);
}

export function podeGerenciarUsuariosComTags(
  cargo: CargoTipo | null,
  tags: TagPermissao[] = [],
  email?: string | null
): boolean {
  if (podeGerenciarUsuarios(cargo, email)) return true;
  if (!cargo) return temTagGestao(tags);
  return ['pastor', 'presbitero'].includes(cargo) || temTagGestao(tags);
}

/**
 * Verifica se o cargo pode gerenciar escalas
 */
export function podeGerenciarEscalas(cargo: CargoTipo | null): boolean {
  if (cargo && CARGOS_GERENCIAR_ESCALAS.includes(cargo)) return true;
  return false;
}

/**
 * Montar escalas: cargo de gestão ou liderança do louvor. Ter só uma função de
 * músico (vocal, violão...) não basta — é a mesma regra do banco
 * (tem_acesso_louvor_igreja), que é quem aceita ou recusa a gravação.
 */
export function podeGerenciarEscalasComTags(cargo: CargoTipo | null, tags: TagPermissao[] = []): boolean {
  if (podeGerenciarEscalas(cargo) || cargo === 'seminarista') return true;
  return tags.some((tag) => normalizeCategoria(tag.categoria) === 'louvor_lideranca');
}

const CARGOS_VER_ESCALAS: CargoTipo[] = ['pastor', 'presbitero', 'seminarista', 'diacono', 'staff', 'admin', 'superadmin'];

/**
 * Ver as escalas da igreja (mês, horários, equipes): quem serve (função de
 * música ou técnica), quem monta e a liderança.
 */
export function podeVerEscalas(cargo: CargoTipo | null, tags: TagPermissao[] = []): boolean {
  if (cargo && CARGOS_VER_ESCALAS.includes(cargo)) return true;
  return podeGerenciarEscalasComTags(cargo, tags) || temTagLouvor(tags) || temTagTecnica(tags);
}

/**
 * Verifica se o cargo pode gerenciar o calendário de eventos
 */
export function podeGerenciarEventos(cargo: CargoTipo | null, tags: TagPermissao[] = []): boolean {
  if (cargo && CARGOS_GERENCIAR_EVENTOS.includes(cargo)) return true;
  return temTagGestao(tags);
}

/**
 * Verifica se o cargo pode gerenciar conteúdo (músicas/cultos)
 */
export function podeGerenciarConteudo(cargo: CargoTipo | null, tags: TagPermissao[] = []): boolean {
  return podeGerenciarCultos(cargo, tags) || podeGerenciarCanticos(cargo, tags);
}

export function podeGerenciarCultos(cargo: CargoTipo | null, tags: TagPermissao[] = []): boolean {
  if (cargo && CARGOS_GERENCIAR_CONTEUDO.includes(cargo)) return true;
  return temTagLouvor(tags) || temTagTecnica(tags);
}

export function podeGerenciarCanticos(cargo: CargoTipo | null, tags: TagPermissao[] = []): boolean {
  if (cargo && CARGOS_GERENCIAR_CONTEUDO.includes(cargo)) return true;
  return temTagLouvor(tags);
}

export function podePastorearMembros(cargo: CargoTipo | null): boolean {
  if (!cargo) return false;
  return CARGOS_PASTOREAR_MEMBROS.includes(cargo);
}

export function podeEditarLiturgiaCompleta(cargo: CargoTipo | null): boolean {
  if (!cargo) return false;
  return CARGOS_EDITAR_LITURGIA_COMPLETA.includes(cargo);
}

export function podeEditarLouvor(cargo: CargoTipo | null, tags: TagPermissao[] = []): boolean {
  return podeEditarLiturgiaCompleta(cargo) || temTagLouvor(tags);
}

// Comentário interno da liturgia (ex.: orientação sobre o louvor) é da equipe:
// admin, pastor, presbítero, seminarista, músico e quem tem tag de louvor
// (líder, vocal, instrumento). A igreja vê só a letra.
const CARGOS_VER_NOTAS_INTERNAS: CargoTipo[] = [
  'pastor',
  'presbitero',
  'seminarista',
  'musico',
  'admin',
  'superadmin'
];

export function podeVerNotasInternasLiturgia(cargo: CargoTipo | null, tags: TagPermissao[] = []): boolean {
  if (cargo && CARGOS_VER_NOTAS_INTERNAS.includes(cargo)) return true;
  return temTagLouvor(tags);
}

export function podeEditarRecursosMultimidia(cargo: CargoTipo | null, tags: TagPermissao[] = []): boolean {
  if (cargo && CARGOS_EDITAR_RECURSOS_MULTIMIDIA.includes(cargo)) return true;
  return temTagLiderMinisterio(tags);
}

/**
 * Retorna label amigável para o cargo
 */
export function getCargoLabel(cargo: CargoTipo, locale: Locale = 'pt'): string {
  const tr = (pt: string, es: string, en: string) => porIdioma(locale, pt, es, en);
  const labels: Record<CargoTipo, string> = {
    membro: tr('Membro', 'Miembro', 'Member'),
    diacono: tr('Diácono', 'Diácono', 'Deacon'),
    presbitero: tr('Presbítero', 'Presbítero', 'Elder'),
    pastor: tr('Pastor', 'Pastor', 'Pastor'),
    seminarista: tr('Seminarista', 'Seminarista', 'Seminarian'),
    staff: tr('Staff', 'Staff', 'Staff'),
    musico: tr('Músico', 'Músico', 'Musician'),
    admin: tr('Administrador', 'Administrador', 'Administrator'),
    secretario: tr('Secretário', 'Secretario', 'Secretary'),
    tesoureiro: tr('Tesoureiro', 'Tesorero', 'Treasurer'),
    congregado: tr('Congregado', 'Congregante', 'Regular attender'),
    visitante: tr('Visitante', 'Visitante', 'Visitor'),
    superadmin: 'Super Admin'
  };
  return labels[cargo];
}

/**
 * Retorna cor para o cargo (classes Tailwind)
 */
export function getCargoCor(cargo: CargoTipo): string {
  const cores: Record<CargoTipo, string> = {
    membro: 'bg-slate-100 text-slate-700',
    diacono: 'bg-teal-100 text-teal-800',
    presbitero: 'bg-indigo-100 text-indigo-800',
    pastor: 'bg-purple-100 text-purple-800',
    seminarista: 'bg-blue-100 text-blue-800',
    staff: 'bg-cyan-100 text-cyan-800',
    musico: 'bg-emerald-100 text-emerald-800',
    admin: 'bg-red-100 text-red-800',
    secretario: 'bg-sky-100 text-sky-800',
    tesoureiro: 'bg-amber-100 text-amber-800',
    congregado: 'bg-stone-100 text-stone-700',
    visitante: 'bg-gray-100 text-gray-600',
    superadmin: 'bg-orange-100 text-orange-800'
  };
  return cores[cargo];
}

/**
 * Retorna ícone emoji para o cargo
 */
export function getCargoIcone(cargo: CargoTipo): string {
  const icones: Record<CargoTipo, string> = {
    membro: '👤',
    diacono: '🤝',
    presbitero: '👔',
    pastor: '📖',
    seminarista: '📚',
    staff: '🛠️',
    musico: '🎵',
    admin: '🔐',
    secretario: '📝',
    tesoureiro: '💰',
    congregado: '🙋',
    visitante: '👋',
    superadmin: '⭐'
  };
  return icones[cargo];
}
