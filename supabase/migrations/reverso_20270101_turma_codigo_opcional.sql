-- Reverso de 20270101_turma_codigo_opcional.sql. NÃO executado.
-- Só volta se nenhuma turma estiver com código vazio; se houver,
-- preencher o código real dessas turmas antes, sem inventar valor.
alter table public.turmas alter column codigo set default 'SEM-CODIGO';
alter table public.turmas alter column codigo set not null;
