-- Reverso de 20261227_recuperacao_senha_questionario.sql
-- NÃO EXECUTADO. Apaga só a tabela do questionário de recuperação;
-- senhas, vínculos e o link da secretaria não são tocados.
-- Quem já tinha configurado volta a depender do link da secretaria.

begin;

drop table if exists public.recuperacao_senha_questionario;

commit;
