-- Reverso de 20270102_cadastro_escolar_prazo.sql (NÃO executado).
-- Apaga só a tabela do prazo do Cadastro Escolar; links e
-- solicitações ficam intactos. Sem a tabela, a Edge Function
-- admin-cadastro-escolar precisa voltar à versão anterior, senão
-- o prazo é lido como não configurado e o link não aceita envio.

begin;

drop table if exists public.cadastro_escolar_config;

commit;
