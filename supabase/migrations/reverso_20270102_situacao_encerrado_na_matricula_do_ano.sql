-- Reverso de 20270102_situacao_encerrado_na_matricula_do_ano.sql
-- Remove gatilho e funcoes de leitura. Nenhum dado e apagado nem
-- alterado: matriculas.situacao fica como esta.
drop trigger if exists consolidar_encerramento_na_matricula on public.encerramentos_ano_letivo;
drop function if exists public.consolidar_encerramento_na_matricula();
drop function if exists public.alunos_encerrados_turma(uuid);
drop function if exists public.alunos_encerrados_ano(uuid, integer);
