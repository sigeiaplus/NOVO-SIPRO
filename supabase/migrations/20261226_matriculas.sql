-- Matrículas de verdade (Henrique, 2026-12-26).
-- Antes não existia tabela: a tela montava a lista dos alunos
-- enturmados e salvar matrícula nova falhava. Tabela fechada (RLS
-- sem policy, sem acesso direto do navegador); só a Edge Function
-- admin-matriculas lê/grava, conferindo sessão, papel, escola e ano
-- encerrado no servidor. Nada é apagado.
--
-- Migração: os 166 alunos enturmados de 2026 da escola principal,
-- todos com encerramento registrado, ganham a matrícula de 2026 já
-- como Concluída. Sem duplicar, sem inventar data de matrícula
-- (fica vazia, marcada como migração no histórico).

begin;

create table if not exists public.matriculas (
  id uuid primary key default gen_random_uuid(),
  aluno_id uuid not null references public.alunos(id) on delete restrict,
  escola_id uuid not null references public.escolas(id) on delete restrict,
  ano_letivo integer not null check (ano_letivo between 2000 and 2100),
  turma_id uuid references public.turmas(id) on delete restrict,
  serie text,
  situacao text not null default 'Ativa' check (situacao in (
    'Ativa', 'Pendente', 'Transferida', 'Cancelada', 'Concluída',
    'Abandono', 'Remanejada', 'Falecido')),
  tipo_matricula text not null default 'Regular',
  data_matricula date,
  data_encerramento date,
  escola_origem text,
  observacoes text,
  justificativa_movimentacao text,
  historico jsonb not null default '[]'::jsonb,
  criado_por_auth_uid uuid,
  criado_por_nome text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint matriculas_datas_check
    check (data_encerramento is null or data_matricula is null
           or data_encerramento >= data_matricula)
);

-- Uma matrícula ativa por aluno no mesmo ano, trava no banco.
create unique index if not exists matriculas_uma_ativa_aluno_ano_idx
  on public.matriculas (aluno_id, ano_letivo)
  where situacao = 'Ativa';

create index if not exists matriculas_escola_ano_idx
  on public.matriculas (escola_id, ano_letivo, situacao);
create index if not exists matriculas_turma_idx
  on public.matriculas (turma_id) where turma_id is not null;
create index if not exists matriculas_aluno_idx
  on public.matriculas (aluno_id, ano_letivo desc);

alter table public.matriculas enable row level security;
revoke all on public.matriculas from anon, authenticated;

-- Migração dos 166: aluno enturmado com encerramento no ano ganha a
-- matrícula Concluída daquele ano/turma/escola. Idempotente: rodar de
-- novo não duplica (confere aluno+ano+escola já migrado).
insert into public.matriculas (
  aluno_id, escola_id, ano_letivo, turma_id, serie, situacao,
  tipo_matricula, data_matricula, data_encerramento, observacoes,
  justificativa_movimentacao, historico)
select
  e.aluno_id, e.escola_id, e.ano_letivo, e.turma_id,
  nullif(trim(coalesce(t.ano_serie, t.etapa_ensino, '')), ''),
  'Concluída', 'Regular', null, e.encerrado_em::date,
  'Matrícula criada na migração de 2026-12-26 a partir do aluno enturmado e encerrado; data original da matrícula não existia no banco.',
  'Migração: aluno já encerrado no ano.',
  jsonb_build_array(jsonb_build_object(
    'acao', 'migracao',
    'situacao', 'Concluída',
    'turma_id', e.turma_id,
    'justificativa', 'Aluno enturmado e encerrado antes da tabela de matrículas existir.',
    'em', now()))
from public.encerramentos_ano_letivo e
join public.turmas t on t.id = e.turma_id and t.escola_id = e.escola_id
join public.alunos a on a.id = e.aluno_id and a.escola_id = e.escola_id
where not exists (
  select 1 from public.matriculas m
  where m.aluno_id = e.aluno_id and m.ano_letivo = e.ano_letivo
    and m.escola_id = e.escola_id);

commit;
