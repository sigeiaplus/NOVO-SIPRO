-- Reverso de 20261226_documentos_boletim_brasoes.sql (não executado).
-- Apaga somente as colunas de brasão criadas pela migration; as
-- imagens cadastradas nelas são perdidas ao reverter.
begin;

alter table public.escolas
  drop column if exists brasao_a,
  drop column if exists brasao_b;

commit;
