-- Reverso de 20261226_matriculas_pre_enturmacao.sql (não executado).
-- Só rodar com ordem explícita: apaga as colunas novas e volta a
-- aceitar Remanejada na trava de situação.
drop index if exists public.matriculas_uma_vigente_aluno_ano_idx;
alter table public.matriculas drop constraint if exists matriculas_situacao_check;
alter table public.matriculas add constraint matriculas_situacao_check
  check (situacao in ('Ativa','Pendente','Transferida','Cancelada','Concluída','Abandono','Remanejada','Falecido'));
alter table public.matriculas
  drop column if exists tipo_ensino,
  drop column if exists etapa_agregada,
  drop column if exists etapa_ensino,
  drop column if exists turno,
  drop column if exists motivo_encerramento;
