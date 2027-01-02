-- Etapa 1 da matrícula central (2027-01-02, desenho aprovado por Henrique).
-- matriculas é o vínculo oficial estudante-escola-ano letivo; turma entra
-- ao enturmar. Nada apagado; vínculo atual (alunos.turma_id) NÃO aposentado.

-- Leitura para o SIDEGE: estudantes da turma pela matrícula do ano
-- (Ativa/Pendente no ano vigente, Concluída no histórico), sem depender
-- do vínculo atual, que a renovação limpa. Só ids e situação.
create or replace function public.estudantes_da_turma_matricula(
  p_turma_id uuid, p_ano integer default null)
returns table (aluno_id uuid, situacao text, ano_letivo integer)
language sql stable security definer set search_path = public
as $$
  select m.aluno_id, m.situacao, m.ano_letivo
  from public.matriculas m
  join public.turmas t on t.id = m.turma_id
  left join public.periodos_letivos p on p.id = t.periodo_letivo_id
  where m.turma_id = p_turma_id
    and m.situacao in ('Ativa', 'Pendente', 'Concluída')
    and m.ano_letivo = coalesce(p_ano, p.ano_administrativo, m.ano_letivo)
$$;
revoke all on function public.estudantes_da_turma_matricula(uuid, integer) from public;
grant execute on function public.estudantes_da_turma_matricula(uuid, integer)
  to anon, authenticated;

-- Ficha do estudante: notas oficiais e faltas do ano pela matrícula,
-- independente de turma (remanejar não esconde nota/falta). Leitura só;
-- gravação continua como está nesta etapa.
create or replace function public.ficha_notas_frequencia_matricula(
  p_aluno_id uuid, p_ano integer)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'ano_letivo', p_ano,
    'matriculas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'situacao', m.situacao, 'turma', t.nome, 'turno', m.turno,
        'etapa_ensino', m.etapa_ensino) order by m.criado_em)
      from public.matriculas m
      left join public.turmas t on t.id = m.turma_id
      where m.aluno_id = p_aluno_id and m.ano_letivo = p_ano
    ), '[]'::jsonb),
    'notas', coalesce((
      select jsonb_agg(x order by x->>'disciplina', (x->>'trimestre')::int)
      from (
        select jsonb_build_object(
          'disciplina', coalesce(d.nome, 'Disciplina'),
          'trimestre', nc.trimestre,
          'nota_final', nc.nota_final,
          'turma', t.nome) as x
        from public.notas_confirmadas nc
        join public.turma_disciplinas td on td.id = nc.turma_disciplina_id
        left join public.disciplinas d on d.id = td.disciplina_id
        left join public.turmas t on t.id = td.turma_id
        left join public.periodos_letivos p on p.id = t.periodo_letivo_id
        where nc.aluno_id = p_aluno_id
          and coalesce(p.ano_administrativo, p_ano) = p_ano
      ) s
    ), '[]'::jsonb),
    'faltas', coalesce((
      select jsonb_agg(x order by x->>'disciplina')
      from (
        select jsonb_build_object(
          'disciplina', coalesce(d.nome, 'Disciplina'),
          'faltas', count(*) filter (where not c.presente),
          'aulas', count(*)) as x
        from public.chamadas c
        join public.aulas a on a.id = c.aula_id
        join public.turma_disciplinas td on td.id = a.turma_disciplina_id
        left join public.disciplinas d on d.id = td.disciplina_id
        left join public.turmas t on t.id = td.turma_id
        left join public.periodos_letivos p on p.id = t.periodo_letivo_id
        where c.aluno_id = p_aluno_id
          and coalesce(p.ano_administrativo, p_ano) = p_ano
        group by d.nome
      ) s
    ), '[]'::jsonb)
  )
$$;
revoke all on function public.ficha_notas_frequencia_matricula(uuid, integer) from public;
grant execute on function public.ficha_notas_frequencia_matricula(uuid, integer)
  to anon, authenticated;

-- Ativar já as matrículas de 2027 elegíveis: Renovação Pendente com o
-- ano anterior concluído. Cadastro Escolar sem anterior concluído fica
-- Pendente, na regra dela. Rotina de início de ano segue valendo para
-- quem ainda estiver Pendente elegível.
update public.matriculas m
set situacao = 'Ativa',
    ativar_em = null,
    atualizado_em = now(),
    historico = coalesce(m.historico, '[]'::jsonb) || jsonb_build_array(
      jsonb_build_object(
        'acao', 'ativacao_etapa1_matricula_central',
        'situacao', 'Ativa',
        'justificativa', 'Etapa 1 da matrícula central: ano anterior concluído, matrícula do ano seguinte já Ativa sem esperar o início do ano.',
        'em', now()))
where m.ano_letivo = 2027
  and m.situacao = 'Pendente'
  and m.tipo_matricula = 'Renovação'
  and exists (
    select 1 from public.matriculas a
    where a.aluno_id = m.aluno_id and a.escola_id = m.escola_id
      and a.ano_letivo = 2026 and a.situacao = 'Concluída');
