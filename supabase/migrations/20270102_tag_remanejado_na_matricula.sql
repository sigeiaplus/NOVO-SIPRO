-- Tag Remanejado mora na matrícula do ano (Henrique, 2027-01-02).
-- Antes era marca global em alunos.remanejado, herdada ao renovar.
-- Remanejamentos antigos com data conhecida entram no histórico da
-- matrícula daquele ano, para a tag continuar aparecendo em 2026 e
-- não vazar para 2027. A marca antiga em alunos fica como está,
-- sem apagar nada; quem manda na tela é o histórico da matrícula.
update public.matriculas m
set historico = coalesce(m.historico, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
      'acao', 'remanejamento',
      'situacao', m.situacao,
      'justificativa', 'Remanejamento registrado antes da tag morar na matrícula; migrado da marca antiga do estudante.',
      'autor', null,
      'em', to_char(a.remanejado_em at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'migrado_da_marca_antiga', true
    ))
from public.alunos a
where a.id = m.aluno_id
  and a.remanejado is true
  and a.remanejado_em is not null
  and m.ano_letivo = extract(year from a.remanejado_em)::int
  and not exists (
    select 1 from jsonb_array_elements(coalesce(m.historico, '[]'::jsonb)) h
    where h->>'acao' = 'remanejamento'
  );
