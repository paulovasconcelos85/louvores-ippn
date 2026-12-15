import { getUserPermissionContext } from '@/lib/server-church';
import { podeGerenciarEscalasComTags, type CargoTipo } from '@/lib/permissions';

export const CARGOS_GESTAO = new Set(['superadmin', 'admin', 'pastor', 'presbitero', 'seminarista']);

export type ContextoPermissao = NonNullable<Awaited<ReturnType<typeof getUserPermissionContext>>>;

// Mesma regra do app e do banco (tem_acesso_louvor_igreja), que é quem grava a
// escala: cargo de gestão ou liderança do louvor. Só ser músico não basta para
// mexer nas funções dos outros.
export function podeMontarEscala(ctx: ContextoPermissao) {
  return (
    ctx.isSuperAdmin ||
    CARGOS_GESTAO.has(ctx.cargo || '') ||
    podeGerenciarEscalasComTags((ctx.cargo as CargoTipo | null) || null, ctx.tags)
  );
}

export function ehGestao(ctx: ContextoPermissao) {
  return ctx.isSuperAdmin || CARGOS_GESTAO.has(ctx.cargo || '');
}
