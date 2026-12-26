-- Documentos: autenticidade do boletim pela landing, só pelo código.
-- A emissão passa a guardar o ano letivo para a validação pública
-- mostrar documento, aluno, ano letivo e data/hora quando o código
-- for válido. Emissões antigas só recebem ano quando a matrícula do
-- aluno na escola aponta para um único ano, sem chute.
--
-- Brasão A/B sai do cadastro atual a pedido do Henrique: ele entra
-- futuramente na criação da escola. Antes de limpar, os valores são
-- guardados em migracao_registros para o reverso restaurar somente
-- o que esta migration removeu. Nenhuma escola é apagada.
-- Idempotente; reverso em
-- reverso_20261226_documentos_autenticidade_ano_brasoes.sql.
begin;

alter table public.documentos_emissoes
  add column if not exists ano_letivo integer;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.documentos_emissoes'::regclass
      and conname = 'documentos_emissoes_ano_letivo_check'
  ) then
    alter table public.documentos_emissoes
      add constraint documentos_emissoes_ano_letivo_check
      check (ano_letivo is null or ano_letivo between 2000 and 2100);
  end if;
end $$;

with anos_unicos as (
  select
    e.id,
    min(m.ano_letivo) as ano_letivo
  from public.documentos_emissoes e
  join public.matriculas m
    on m.aluno_id = e.aluno_id
   and m.escola_id = e.escola_id
  where e.ano_letivo is null
    and e.aluno_id is not null
  group by e.id
  having count(distinct m.ano_letivo) = 1
)
update public.documentos_emissoes e
set ano_letivo = a.ano_letivo
from anos_unicos a
where e.id = a.id
  and e.ano_letivo is null;

insert into public.migracao_registros (
  migracao,
  tipo,
  origem_id,
  destino_id,
  escola_id,
  dados_anteriores
)
select
  '20261226_documentos_autenticidade_ano_brasoes',
  'escola_brasoes_removidos',
  e.id::text,
  e.id::text,
  e.id,
  jsonb_build_object(
    'brasao_a', e.brasao_a,
    'brasao_b', e.brasao_b
  )
from public.escolas e
where nullif(btrim(e.brasao_a), '') is not null
   or nullif(btrim(e.brasao_b), '') is not null
on conflict (migracao, tipo, origem_id) do nothing;

update public.escolas
set brasao_a = null,
    brasao_b = null
where brasao_a is not null
   or brasao_b is not null;

commit;
