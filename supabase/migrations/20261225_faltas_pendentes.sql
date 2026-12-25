-- Faltas pendentes da divisão atual guardadas no servidor.
-- Tabela fechada: RLS ligado, sem policy; acesso só pela Edge Function
-- faltas-pendentes, que confere sessão, papel e escola.
create table if not exists public.faltas_pendentes (
  id uuid primary key default gen_random_uuid(),
  escola_id uuid not null references public.escolas(id),
  turma_id uuid not null references public.turmas(id),
  turma_disciplina_id uuid not null references public.turma_disciplinas(id),
  aluno_id uuid not null references public.alunos(id),
  divisao_id text not null,
  divisao_ordem integer not null default 0,
  datas date[] not null default '{}',
  datas_remover date[] not null default '{}',
  digitadas integer not null default 0 check (digitadas >= 0),
  replica boolean not null default false,
  criado_por uuid,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  aplicado_em timestamptz
);
create unique index if not exists faltas_pendentes_ativas_unica
  on public.faltas_pendentes (aluno_id, turma_disciplina_id, divisao_id)
  where aplicado_em is null;
create index if not exists faltas_pendentes_turma_divisao_idx
  on public.faltas_pendentes (escola_id, turma_id, divisao_id)
  where aplicado_em is null;
alter table public.faltas_pendentes enable row level security;
revoke all on table public.faltas_pendentes from anon, authenticated;
