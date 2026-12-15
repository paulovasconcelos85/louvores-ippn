-- IPPN: "Voz 1", "Voz 2", "Voz 3" e "Voz 4" viram uma função só, "Back vocal".
--
-- Não há hierarquia entre as vozes de apoio; a numeração era só de estilo e
-- obrigava a escolher "qual voz" ao escalar. Uma função aceita quantas
-- pessoas a escala precisar.
--
-- Reaproveita a "Voz 1" (renomeada), então quem já a tinha não muda nada.
-- Roda numa transação: se qualquer passo falhar, nada é alterado.

begin;

-- 1. A função que fica.
update public.tags_funcoes
set nome = 'Back vocal'
where id = '78394adb-336c-4c02-9d83-05555452d90d';

-- 2. Cadastro: quem tinha Voz 2/3/4 passa a ter Back vocal (se ainda não tem).
insert into public.usuarios_tags (pessoa_id, usuario_id, igreja_id, tag_id, nivel_habilidade)
select distinct on (coalesce(ut.pessoa_id, ut.usuario_id))
  ut.pessoa_id,
  ut.usuario_id,
  ut.igreja_id,
  '78394adb-336c-4c02-9d83-05555452d90d'::uuid,
  ut.nivel_habilidade
from public.usuarios_tags ut
where ut.tag_id in (
  '6eaccea6-c312-40f4-a664-c97c7d3cea11',
  'f34d5db5-301e-4ea3-8efc-e5d82b0d21b3',
  'b626bdb1-4a6c-4e5d-8247-04a8b0504a1e'
)
order by coalesce(ut.pessoa_id, ut.usuario_id), ut.nivel_habilidade desc nulls last
on conflict do nothing;

delete from public.usuarios_tags
where tag_id in (
  '6eaccea6-c312-40f4-a664-c97c7d3cea11',
  'f34d5db5-301e-4ea3-8efc-e5d82b0d21b3',
  'b626bdb1-4a6c-4e5d-8247-04a8b0504a1e'
);

-- 3. Escalas: a mesma pessoa como duas vozes na mesma escala fica uma vez só,
--    guardando a resposta mais firme (confirmado > pendente > recusado).
with vozes as (
  select
    ef.id,
    row_number() over (
      partition by ef.escala_id, ef.pessoa_id
      order by
        case ef.status when 'confirmado' then 0 when 'pendente' then 1 else 2 end,
        ef.ordem nulls last,
        ef.id
    ) as repeticao
  from public.escalas_funcoes ef
  where ef.pessoa_id is not null
    and ef.tag_id in (
      '78394adb-336c-4c02-9d83-05555452d90d',
      '6eaccea6-c312-40f4-a664-c97c7d3cea11',
      'f34d5db5-301e-4ea3-8efc-e5d82b0d21b3',
      'b626bdb1-4a6c-4e5d-8247-04a8b0504a1e'
    )
)
delete from public.escalas_funcoes
where id in (select id from vozes where repeticao > 1);

-- Todas as vozes passam a Back vocal, na ordem em que estavam (Voz 1 antes da
-- Voz 2...). A posição provisória alta evita bater na regra única
-- (escala, função, ordem) durante a troca.
with nova_ordem as (
  select
    ef.id,
    row_number() over (
      partition by ef.escala_id
      order by
        case ef.tag_id
          when '78394adb-336c-4c02-9d83-05555452d90d' then 1
          when '6eaccea6-c312-40f4-a664-c97c7d3cea11' then 2
          when 'f34d5db5-301e-4ea3-8efc-e5d82b0d21b3' then 3
          else 4
        end,
        ef.ordem nulls last,
        ef.id
    ) as posicao
  from public.escalas_funcoes ef
  where ef.tag_id in (
    '78394adb-336c-4c02-9d83-05555452d90d',
    '6eaccea6-c312-40f4-a664-c97c7d3cea11',
    'f34d5db5-301e-4ea3-8efc-e5d82b0d21b3',
    'b626bdb1-4a6c-4e5d-8247-04a8b0504a1e'
  )
)
update public.escalas_funcoes ef
set tag_id = '78394adb-336c-4c02-9d83-05555452d90d',
    ordem = 100000 + nova_ordem.posicao
from nova_ordem
where ef.id = nova_ordem.id;

update public.escalas_funcoes
set ordem = ordem - 100000
where tag_id = '78394adb-336c-4c02-9d83-05555452d90d'
  and ordem > 100000;

-- 4. As vozes numeradas saem de uso (ficam guardadas, desativadas).
update public.tags_funcoes
set ativo = false
where id in (
  '6eaccea6-c312-40f4-a664-c97c7d3cea11',
  'f34d5db5-301e-4ea3-8efc-e5d82b0d21b3',
  'b626bdb1-4a6c-4e5d-8247-04a8b0504a1e'
);

commit;

-- Conferência (rodar depois): deve mostrar só "Back vocal" ativo, com todos.
-- select tf.nome, tf.ativo,
--        (select count(*) from usuarios_tags ut where ut.tag_id = tf.id) as pessoas,
--        (select count(*) from escalas_funcoes ef where ef.tag_id = tf.id) as em_escalas
-- from tags_funcoes tf
-- where tf.categoria = 'louvor_vocal' and tf.igreja_id = 'a318042a-6403-40d4-a9b2-943d4372849a';
