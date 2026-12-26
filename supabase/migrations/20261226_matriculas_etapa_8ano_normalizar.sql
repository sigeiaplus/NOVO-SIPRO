-- Matrículas da EE Professor Raymundo Candido (INEP 31330647), 2026:
-- as 166 matrículas são do 8º ano, mas 97 estavam sem etapa nas
-- colunas novas e 69 com a série antiga "8º". As turmas 801-805
-- também misturavam "8º", "8º ANO" e campos vazios, gerando quatro
-- cards de etapa na tela. Normaliza pelo vínculo real com a turma:
-- Regular / Ensino Fundamental / 8º ano / turno da turma.
-- Mapa em migracao_registros guarda os valores anteriores das 166
-- matrículas e das 5 turmas para o reverso. Idempotente.
begin;

insert into public.migracao_registros (
  migracao, tipo, origem_id, destino_id, escola_id, dados_anteriores
)
select
  '20261226_matriculas_etapa_8ano_normalizar',
  'matricula_etapa_anterior',
  m.id::text,
  m.id::text,
  m.escola_id,
  jsonb_build_object(
    'tipo_ensino', m.tipo_ensino,
    'etapa_agregada', m.etapa_agregada,
    'etapa_ensino', m.etapa_ensino,
    'serie', m.serie,
    'turno', m.turno
  )
from public.matriculas m
join public.escolas e on e.id = m.escola_id
where e.codigo_inep = '31330647'
  and m.ano_letivo = 2026
on conflict (migracao, tipo, origem_id) do nothing;

insert into public.migracao_registros (
  migracao, tipo, origem_id, destino_id, escola_id, dados_anteriores
)
select distinct
  '20261226_matriculas_etapa_8ano_normalizar',
  'turma_etapa_anterior',
  t.id::text,
  t.id::text,
  t.escola_id,
  jsonb_build_object(
    'ano', t.ano,
    'ano_serie', t.ano_serie,
    'etapa_ensino', t.etapa_ensino,
    'etapa_ensino_inep', t.etapa_ensino_inep,
    'etapa_agregada', t.etapa_agregada,
    'nivel', t.nivel,
    'tipo_ensino_sigla', t.tipo_ensino_sigla,
    'turno', t.turno
  )
from public.turmas t
join public.matriculas m on m.turma_id = t.id and m.ano_letivo = 2026
join public.escolas e on e.id = t.escola_id
where e.codigo_inep = '31330647'
on conflict (migracao, tipo, origem_id) do nothing;

update public.turmas t
set ano = '8º ano',
    ano_serie = '8º ano',
    etapa_ensino = '8º ano',
    etapa_ensino_inep = '8º ano',
    etapa_agregada = 'Ensino Fundamental',
    nivel = 'Ensino Fundamental',
    tipo_ensino_sigla = 'REG'
from public.matriculas m
join public.escolas e on e.id = m.escola_id
where m.turma_id = t.id
  and m.ano_letivo = 2026
  and e.codigo_inep = '31330647'
  and t.escola_id = e.id;

update public.matriculas m
set tipo_ensino = 'Regular',
    etapa_agregada = 'Ensino Fundamental',
    etapa_ensino = '8º ano',
    serie = '8º ano',
    turno = coalesce(
      (select nullif(btrim(t.turno), '') from public.turmas t where t.id = m.turma_id),
      m.turno
    )
where m.ano_letivo = 2026
  and exists (
    select 1 from public.escolas e
    where e.id = m.escola_id and e.codigo_inep = '31330647'
  );

commit;
