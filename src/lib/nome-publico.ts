// LGPD: onde o nome de um irmão é mostrado a outras pessoas (boletim, listas
// para membros), exibimos só o primeiro nome. O apelido, quando cadastrado, é
// a forma escolhida para exibição e vale como está.

export function primeiroNome(nome: string | null | undefined): string {
  return nome?.trim().split(/\s+/)[0] ?? '';
}

export function nomePublico(p: { apelido?: string | null; nome?: string | null }): string {
  return p.apelido?.trim() || primeiroNome(p.nome);
}
