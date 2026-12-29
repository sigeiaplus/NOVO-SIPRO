-- Reverso de 20261229_documentos_processos_status.sql (não executado).
-- Remove só a tabela de processos/status criada na migration.
-- Não apaga documentos_emissoes nem historico_escolar_processos.
drop trigger if exists documentos_processos_mesma_escola
  on public.documentos_processos;
drop table if exists public.documentos_processos;
drop function if exists public.documentos_processos_mesma_escola();
