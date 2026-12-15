-- LGPD, segunda parte: fecha a leitura do cadastro inteiro por estar em escala.
--
-- Aplicar DEPOIS do deploy do código que lê nomes por pessoas_em_escalas
-- (20261215130000). Antes disso, a liderança de louvor sem cargo de gestão
-- deixaria de ver os nomes da equipe nas telas antigas.

-- A linha inteira de pessoas volta a ser só da própria pessoa e da gestão.
drop policy if exists pessoas_select_self_or_admin on public.pessoas;
create policy pessoas_select_self_or_admin on public.pessoas
  for select to authenticated
  using (
    usuario_id = auth.uid()
    or id = public.current_person_id()
    or public.pode_gerenciar_pessoa(id)
  );

notify pgrst, 'reload schema';
