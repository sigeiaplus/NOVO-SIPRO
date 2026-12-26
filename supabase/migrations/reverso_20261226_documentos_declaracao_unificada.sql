-- Reverso de 20261226_documentos_declaracao_unificada.sql.
-- NÃO executado. Apaga só as colunas que aquela migration criou;
-- o histórico de emissões e os servidores continuam existindo.
-- Atenção: códigos de autenticidade já impressos param de validar.
begin;

drop index if exists public.documentos_emissoes_codigo_idx;

alter table public.documentos_emissoes
  drop column if exists codigo_verificacao,
  drop column if exists situacao,
  drop column if exists aluno_id;

alter table public.servidores
  drop column if exists registro;

commit;
