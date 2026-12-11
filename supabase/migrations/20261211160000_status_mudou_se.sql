-- Situação "mudou_se": quem foi morar em outra cidade ou estado, sem ter se
-- afastado da fé ou da igreja. Não é o mesmo que "afastado".

alter table public.pessoas drop constraint if exists pessoas_status_membro_check;
alter table public.pessoas add constraint pessoas_status_membro_check
  check (status_membro in ('ativo', 'afastado', 'mudou_se', 'falecido', 'visitante', 'congregado'));

alter table public.pessoas_igrejas drop constraint if exists pessoas_igrejas_status_check;
alter table public.pessoas_igrejas add constraint pessoas_igrejas_status_check
  check (status_membro in ('ativo', 'afastado', 'mudou_se', 'falecido', 'visitante', 'congregado'));
