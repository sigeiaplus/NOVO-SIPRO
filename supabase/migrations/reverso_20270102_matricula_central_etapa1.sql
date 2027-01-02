-- Reverso da etapa 1 da matrícula central. NÃO executado.
-- Volta as matrículas ativadas nesta etapa para Pendente com a data de
-- início de 2027 e remove as leituras por matrícula. Histórico fica.
update public.matriculas m
set situacao = 'Pendente',
    ativar_em = date '2027-02-03',
    atualizado_em = now()
where m.ano_letivo = 2027
  and m.situacao = 'Ativa'
  and m.historico @> '[{"acao":"ativacao_etapa1_matricula_central"}]'::jsonb;
drop function if exists public.ficha_notas_frequencia_matricula(uuid, integer);
drop function if exists public.estudantes_da_turma_matricula(uuid, integer);
