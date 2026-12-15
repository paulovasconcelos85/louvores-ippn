-- Notificações no PWA (Web Push), enviadas na hora em que algo acontece:
-- escala publicada, alguém não pode na escala, boletim pronto, pedido
-- pastoral novo e lead novo. Sem agendador.
--
-- Uma linha por aparelho/navegador (endpoint). O aparelho pode ser de um
-- visitante sem login, que só quer o aviso do boletim (só a igreja fica
-- guardada), ou de alguém logado (guardamos quem é para mirar os avisos).
--
-- O navegador não acessa estas tabelas: quem lê e grava é a API, com a chave
-- de serviço.

create table if not exists public.web_push_inscricoes (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  igreja_id uuid references public.igrejas (id) on delete cascade,
  receber_boletim boolean not null default true,
  auth_user_id uuid,
  usuario_acesso_id uuid,
  pessoa_id uuid references public.pessoas (id) on delete set null,
  eh_superadmin boolean not null default false,
  locale text not null default 'pt' check (locale in ('pt', 'es', 'en')),
  user_agent text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index if not exists idx_web_push_igreja on public.web_push_inscricoes (igreja_id) where receber_boletim;
create index if not exists idx_web_push_pessoa on public.web_push_inscricoes (pessoa_id);
create index if not exists idx_web_push_usuario_acesso on public.web_push_inscricoes (usuario_acesso_id);
create index if not exists idx_web_push_auth_user on public.web_push_inscricoes (auth_user_id);

-- Cada aviso único (ex.: boletim:123, escala:<id>:pessoa:<id>) sai uma vez só.
create table if not exists public.web_push_avisos_enviados (
  chave text primary key,
  criado_em timestamptz not null default now()
);

alter table public.web_push_inscricoes enable row level security;
alter table public.web_push_avisos_enviados enable row level security;

revoke all on table public.web_push_inscricoes, public.web_push_avisos_enviados from public, anon, authenticated;
grant all on table public.web_push_inscricoes, public.web_push_avisos_enviados to service_role;

notify pgrst, 'reload schema';
