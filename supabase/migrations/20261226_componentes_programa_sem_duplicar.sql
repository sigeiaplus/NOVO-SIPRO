-- Componente uma vez por Programa Curricular (Henrique, 2026-12-26).
-- O resumo da turma somava 39/semana porque o programa tinha 14 linhas
-- para 9 componentes: História, Matemática, Geografia, Educação Física e
-- Ensino Religioso estavam cadastrados duas vezes, com a mesma carga.
-- Duplicidade de cadastro não é grade: linha repetida idêntica sai,
-- bloco separado com carga diferente soma no componente mantido e
-- aparece uma vez só. Antes de mexer, registra tudo em
-- migracao_registros. Idempotente.
-- Reverso: supabase/migrations/reverso_20261226_componentes_programa_sem_duplicar.sql
-- (guardado, NÃO executado aqui).

begin;

create table if not exists public.migracao_registros (
  id uuid primary key default gen_random_uuid(),
  migracao text not null,
  tipo text not null,
  origem_id text not null,
  destino_id text,
  escola_id uuid references public.escolas(id) on delete restrict,
  dados_anteriores jsonb not null default '{}'::jsonb,
  criado_em timestamptz not null default now(),
  constraint migracao_registros_unico unique (migracao, tipo, origem_id)
);
alter table public.migracao_registros enable row level security;
revoke all on public.migracao_registros from anon, authenticated;

-- Agrupa por programa + disciplina (vínculo real; sem vínculo, nome).
create temporary table tmp_componentes_grupos on commit drop as
select
  c.*,
  coalesce(c.disciplina_id::text, 'nome:' || upper(trim(c.disciplina_nome))) as chave,
  row_number() over (
    partition by c.matriz_id,
      coalesce(c.disciplina_id::text, 'nome:' || upper(trim(c.disciplina_nome)))
    order by c.criado_em asc nulls last, c.id asc
  ) as posicao,
  first_value(c.id) over (
    partition by c.matriz_id,
      coalesce(c.disciplina_id::text, 'nome:' || upper(trim(c.disciplina_nome)))
    order by c.criado_em asc nulls last, c.id asc
  ) as mantido_id
from public.componentes_curriculares c;

-- Mapa das linhas repetidas que vão sair (linha inteira, pro reverso).
insert into public.migracao_registros (migracao, tipo, origem_id, destino_id, escola_id, dados_anteriores)
select '20261226_componentes_programa_sem_duplicar', 'componente_duplicado',
       g.id, g.mantido_id, g.escola_id, to_jsonb(g) - 'chave' - 'posicao' - 'mantido_id'
from tmp_componentes_grupos g
where g.posicao > 1
on conflict (migracao, tipo, origem_id) do nothing;

-- Mapa do componente mantido antes de consolidar carga de bloco separado.
insert into public.migracao_registros (migracao, tipo, origem_id, destino_id, escola_id, dados_anteriores)
select '20261226_componentes_programa_sem_duplicar', 'componente_mantido',
       g.id, g.id, g.escola_id,
       jsonb_build_object('carga_horaria_semanal', g.carga_horaria_semanal,
                          'aulas_anuais', g.aulas_anuais)
from tmp_componentes_grupos g
where g.posicao = 1
  and exists (select 1 from tmp_componentes_grupos d
              where d.matriz_id = g.matriz_id and d.chave = g.chave and d.posicao > 1)
on conflict (migracao, tipo, origem_id) do nothing;

-- Consolida no mantido só bloco com carga diferente da dele;
-- repetida idêntica não soma de novo.
update public.componentes_curriculares m
set carga_horaria_semanal = m.carga_horaria_semanal + coalesce(extra.semanal, 0),
    aulas_anuais = coalesce(m.aulas_anuais, 0) + coalesce(extra.anuais, 0),
    atualizado_em = now()
from (
  select d.mantido_id,
         sum(d.carga_horaria_semanal) as semanal,
         sum(coalesce(d.aulas_anuais, 0)) as anuais
  from tmp_componentes_grupos d
  join tmp_componentes_grupos k on k.id = d.mantido_id
  where d.posicao > 1
    and (coalesce(d.carga_horaria_semanal, 0) <> coalesce(k.carga_horaria_semanal, 0)
         or coalesce(d.aulas_anuais, 0) <> coalesce(k.aulas_anuais, 0))
  group by d.mantido_id
) extra
where m.id = extra.mantido_id;

-- Referências apontando pra repetida passam pro mantido, sem perder vínculo.
update public.turma_disciplinas td
set componente_id = g.mantido_id
from tmp_componentes_grupos g
where g.posicao > 1 and td.componente_id = g.id;

update public.vinculos_professor_turma v
set componente_id = g.mantido_id
from tmp_componentes_grupos g
where g.posicao > 1 and v.componente_id = g.id;

update public.metas_aulas ma
set componente_curricular_id = g.mantido_id
from tmp_componentes_grupos g
where g.posicao > 1 and ma.componente_curricular_id = g.id;

delete from public.componentes_curriculares c
using tmp_componentes_grupos g
where g.posicao > 1 and c.id = g.id;

-- Trava no banco: um componente por disciplina em cada programa.
create unique index if not exists componentes_curriculares_programa_disciplina_unico
  on public.componentes_curriculares (matriz_id, disciplina_id)
  where disciplina_id is not null;

commit;
