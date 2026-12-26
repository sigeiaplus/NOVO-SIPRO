-- Reverso da migration 20261226_componentes_programa_sem_duplicar.
-- NÃO executado. Recoloca só as linhas repetidas registradas no mapa
-- e restaura a carga anterior do componente mantido, sem tocar em
-- componente criado/alterado depois pela tela fora do mapa.

begin;

drop index if exists public.componentes_curriculares_programa_disciplina_unico;

insert into public.componentes_curriculares (
  id, matriz_id, disciplina_nome, codigo_disciplina, area_conhecimento,
  tipo_componente, carga_horaria_semanal, carga_horaria_anual, obrigatoria,
  ordem_exibicao, situacao, criado_em, atualizado_em, escola_id,
  aulas_anuais, disciplina_id
)
select
  r.dados_anteriores->>'id',
  r.dados_anteriores->>'matriz_id',
  r.dados_anteriores->>'disciplina_nome',
  r.dados_anteriores->>'codigo_disciplina',
  r.dados_anteriores->>'area_conhecimento',
  r.dados_anteriores->>'tipo_componente',
  (r.dados_anteriores->>'carga_horaria_semanal')::integer,
  r.dados_anteriores->>'carga_horaria_anual',
  (r.dados_anteriores->>'obrigatoria')::boolean,
  (r.dados_anteriores->>'ordem_exibicao')::integer,
  r.dados_anteriores->>'situacao',
  (r.dados_anteriores->>'criado_em')::timestamptz,
  (r.dados_anteriores->>'atualizado_em')::timestamptz,
  (r.dados_anteriores->>'escola_id')::uuid,
  (r.dados_anteriores->>'aulas_anuais')::integer,
  (r.dados_anteriores->>'disciplina_id')::uuid
from public.migracao_registros r
where r.migracao = '20261226_componentes_programa_sem_duplicar'
  and r.tipo = 'componente_duplicado'
on conflict (id) do nothing;

update public.componentes_curriculares c
set carga_horaria_semanal = (r.dados_anteriores->>'carga_horaria_semanal')::integer,
    aulas_anuais = (r.dados_anteriores->>'aulas_anuais')::integer
from public.migracao_registros r
where r.migracao = '20261226_componentes_programa_sem_duplicar'
  and r.tipo = 'componente_mantido'
  and r.origem_id = c.id;

commit;
