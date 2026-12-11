-- Mais de um telefone, e-mail e endereço por pessoa.
--
-- O principal continua em pessoas (telefone, email, logradouro...): é o que
-- WhatsApp, login, listas, PDFs e boletim já usam. Estas tabelas guardam só os
-- demais, com um rótulo (casa, trabalho...), no espírito do vCard (RFC 6350).
--
-- O navegador não acessa estas tabelas: RLS ligada e sem políticas. Quem lê e
-- grava é a API (/api/pessoas/[id]), que confere igreja e permissão.

create table if not exists public.pessoas_contatos (
  id uuid primary key default gen_random_uuid(),
  pessoa_id uuid not null references public.pessoas (id) on delete cascade,
  tipo text not null check (tipo in ('telefone', 'email')),
  rotulo text not null default 'outro',
  valor text not null,
  observacao text,
  ordem integer not null default 0,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table if not exists public.pessoas_enderecos (
  id uuid primary key default gen_random_uuid(),
  pessoa_id uuid not null references public.pessoas (id) on delete cascade,
  rotulo text not null default 'outro',
  logradouro text,
  complemento text,
  bairro text,
  cidade text,
  estado text,
  codigo_postal text,
  pais text, -- ISO 3166-1 alfa-2 (BR, PT, US...)
  latitude numeric(10,8),
  longitude numeric(11,8),
  google_place_id text,
  observacao text,
  ordem integer not null default 0,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index if not exists idx_pessoas_contatos_pessoa_id on public.pessoas_contatos (pessoa_id);
create index if not exists idx_pessoas_enderecos_pessoa_id on public.pessoas_enderecos (pessoa_id);

alter table public.pessoas_contatos enable row level security;
alter table public.pessoas_enderecos enable row level security;

revoke all on table public.pessoas_contatos, public.pessoas_enderecos from public, anon, authenticated;
grant all on table public.pessoas_contatos, public.pessoas_enderecos to service_role;

-- País do endereço principal.
alter table public.pessoas add column if not exists endereco_pais text;

notify pgrst, 'reload schema';
