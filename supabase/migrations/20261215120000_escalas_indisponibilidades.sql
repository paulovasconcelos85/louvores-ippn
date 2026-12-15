-- Datas em que a pessoa não pode servir (viagem, plantão, férias...).
--
-- O músico marca de antemão; quem monta a escala vê, ao escolher a equipe,
-- quem está fora naquela data. Não tem relação com boletim nem com culto:
-- vale por data, para qualquer escala daquele dia.
--
-- Quem vê: a própria pessoa e a liderança que monta escalas
-- (tem_acesso_louvor_igreja). Os demais membros não veem as datas nem o motivo.
-- Quem grava: a própria pessoa, ou a liderança (quando o músico avisa de boca).

create table if not exists public.escalas_indisponibilidades (
  id uuid primary key default gen_random_uuid(),
  igreja_id uuid not null references public.igrejas (id) on delete cascade,
  pessoa_id uuid not null references public.pessoas (id) on delete cascade,
  data_inicio date not null,
  data_fim date not null,
  motivo text,
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  constraint escalas_indisp_periodo_valido check (data_fim >= data_inicio),
  constraint escalas_indisp_periodo_maximo check (data_fim - data_inicio <= 366),
  constraint escalas_indisp_motivo_curto check (motivo is null or char_length(motivo) <= 200)
);

create index if not exists idx_escalas_indisp_igreja_periodo
  on public.escalas_indisponibilidades (igreja_id, data_fim, data_inicio);
create index if not exists idx_escalas_indisp_pessoa
  on public.escalas_indisponibilidades (pessoa_id, data_fim);

alter table public.escalas_indisponibilidades enable row level security;

revoke all on table public.escalas_indisponibilidades from public, anon;
grant select, insert, update, delete on table public.escalas_indisponibilidades to authenticated;
grant all on table public.escalas_indisponibilidades to service_role;

drop policy if exists escalas_indisp_select on public.escalas_indisponibilidades;
create policy escalas_indisp_select on public.escalas_indisponibilidades
  for select to authenticated
  using (
    (pessoa_id = public.current_person_id() and public.eh_membro_igreja(igreja_id))
    or public.tem_acesso_louvor_igreja(igreja_id)
  );

drop policy if exists escalas_indisp_insert on public.escalas_indisponibilidades;
create policy escalas_indisp_insert on public.escalas_indisponibilidades
  for insert to authenticated
  with check (
    (pessoa_id = public.current_person_id() and public.eh_membro_igreja(igreja_id))
    or public.tem_acesso_louvor_igreja(igreja_id)
  );

drop policy if exists escalas_indisp_update on public.escalas_indisponibilidades;
create policy escalas_indisp_update on public.escalas_indisponibilidades
  for update to authenticated
  using (
    (pessoa_id = public.current_person_id() and public.eh_membro_igreja(igreja_id))
    or public.tem_acesso_louvor_igreja(igreja_id)
  )
  with check (
    (pessoa_id = public.current_person_id() and public.eh_membro_igreja(igreja_id))
    or public.tem_acesso_louvor_igreja(igreja_id)
  );

drop policy if exists escalas_indisp_delete on public.escalas_indisponibilidades;
create policy escalas_indisp_delete on public.escalas_indisponibilidades
  for delete to authenticated
  using (
    (pessoa_id = public.current_person_id() and public.eh_membro_igreja(igreja_id))
    or public.tem_acesso_louvor_igreja(igreja_id)
  );

notify pgrst, 'reload schema';
