-- LGPD: estar numa escala publicada não pode abrir o cadastro inteiro.
--
-- Antes, a política pessoas_select_self_or_admin incluía
-- pessoa_visivel_em_escala(id): qualquer membro da igreja lia a linha inteira
-- de pessoas (telefone, e-mail, endereço, nascimento...) de quem estivesse numa
-- escala publicada. As telas só usavam o nome, mas a API entregava tudo.
--
-- Agora as telas de escala leem pela função pessoas_em_escalas, que devolve só
-- o necessário: id, nome, apelido e foto. O telefone vai apenas para quem monta
-- escala na igreja da pessoa (para chamar o músico). A política de pessoas
-- deixa de liberar o cadastro inteiro na migração seguinte (20261215140000).

create or replace function public.pessoas_em_escalas(p_ids uuid[])
returns table (id uuid, nome text, apelido text, foto_url text, telefone text)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id,
    p.nome::text,
    p.apelido::text,
    p.foto_url::text,
    case
      when public.pode_gerenciar_pessoa(p.id)
        or exists (
          select 1
          from public.pessoas_igrejas pi
          where pi.pessoa_id = p.id
            and public.tem_acesso_louvor_igreja(pi.igreja_id)
        )
      then p.telefone::text
    end as telefone
  from public.pessoas p
  where p.id = any (p_ids)
    and (
      p.id = public.current_person_id()
      or public.pode_gerenciar_pessoa(p.id)
      or public.pessoa_visivel_em_escala(p.id)
    );
$$;

revoke all on function public.pessoas_em_escalas(uuid[]) from public, anon;
grant execute on function public.pessoas_em_escalas(uuid[]) to authenticated;

notify pgrst, 'reload schema';
