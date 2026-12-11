-- Corrige o 409 ao cadastrar mãe, filha etc. em Relacionamentos.
--
-- O trigger cria o vínculo inverso, que dispara o trigger de novo e tenta
-- recriar o original. Como get_tipo_inverso devolve sempre a forma masculina
-- (mae -> filho -> pai), o tipo volta diferente: o "on conflict" por
-- (par + tipo) não o reconhecia e a restrição relacionamentos_par_unico
-- derrubava a gravação inteira. Agora qualquer vínculo já existente entre o
-- par, nesse sentido, é mantido.
create or replace function public.fn_relacionamento_inverso()
returns trigger
language plpgsql
set search_path to 'public', 'extensions'
as $$
declare
  tipo_inv public.tipo_relacionamento;
begin
  tipo_inv := public.get_tipo_inverso(NEW.tipo);

  insert into public.relacionamentos (pessoa_id, pessoa_relacionada_id, tipo, criado_por)
  values (NEW.pessoa_relacionada_id, NEW.pessoa_id, tipo_inv, NEW.criado_por)
  on conflict do nothing;

  return NEW;
end;
$$;
