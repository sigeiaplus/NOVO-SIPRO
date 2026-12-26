-- Matrícula = pré-enturmação (Henrique, 2026-12-26).
-- Tipo de ensino / etapa agregada / etapa de ensino / turno definem
-- em quais turmas o aluno pode ser enturmado depois. Sem turma de
-- destino na criação. Remanejada deixa de ser situação: remanejamento
-- é movimentação no histórico. Não altera os 166 registros existentes
-- (colunas novas nascem vazias neles).
alter table public.matriculas
  add column if not exists tipo_ensino text,
  add column if not exists etapa_agregada text,
  add column if not exists etapa_ensino text,
  add column if not exists turno text,
  add column if not exists motivo_encerramento text;

alter table public.matriculas drop constraint if exists matriculas_situacao_check;
alter table public.matriculas add constraint matriculas_situacao_check
  check (situacao in ('Ativa','Pendente','Transferida','Cancelada','Concluída','Abandono','Falecido'));

-- Uma pré-enturmação vigente por aluno/ano (ativa ou pendente).
create unique index if not exists matriculas_uma_vigente_aluno_ano_idx
  on public.matriculas (aluno_id, ano_letivo)
  where situacao in ('Ativa','Pendente');
