-- Reverso de 20261231_planejamento_habilidades.sql. NAO executado.
-- So com ordem explicita de Henrique.
-- ATENCAO: apagar a coluna escola_id apaga o vinculo das habilidades
-- criadas pelas escolas; sem a coluna elas virariam catalogo geral.
-- Antes de reverter, apague essas habilidades de proposito:
--   delete from public.habilidade_catalogo where escola_id is not null;
drop index if exists public.habilidade_catalogo_geral_codigo_unico;
alter table public.habilidade_catalogo
  add constraint habilidade_catalogo_fonte_codigo_key unique (fonte, codigo);
drop index if exists public.habilidade_catalogo_escola_codigo_unico;
drop index if exists public.habilidade_catalogo_escola_idx;
alter table public.habilidade_catalogo
  drop constraint if exists habilidade_catalogo_escola_id_fkey;
alter table public.habilidade_catalogo
  drop column if exists escola_id;
