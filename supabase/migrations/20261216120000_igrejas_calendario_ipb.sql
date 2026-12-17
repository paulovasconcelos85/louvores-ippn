-- Interruptor por igreja: mostrar no boletim as datas comemorativas do
-- calendário oficial da IPB (Dia do Músico, Dia das Mães, Reforma...).
-- As datas ficam no código (src/lib/calendario-ipb.ts), como regras.
-- Começa desligado; a IPPN já liga.

alter table public.igrejas
  add column if not exists mostrar_calendario_ipb boolean not null default false;

update public.igrejas
set mostrar_calendario_ipb = true
where slug in ('ippn-manaus', 'ippn');
