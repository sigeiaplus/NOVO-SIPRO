-- Reverso de 20261229_historico_periodos_criados.sql (não executado):
-- remove só a coluna nova; nenhum dado antigo é apagado.
alter table public.historico_escolar_anos drop column if exists periodos;
