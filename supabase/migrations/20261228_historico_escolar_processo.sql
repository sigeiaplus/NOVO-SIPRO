-- Processo de emissão do Histórico Escolar: ao iniciar, o aluno
-- fica com o histórico pendente até emitir ou cancelar. Um
-- processo pendente por escola/aluno/ano. Tabela fechada: RLS
-- ligado, sem policy, só pela Edge Function admin-documentos.
create table if not exists public.historico_escolar_processos (
  id uuid primary key default gen_random_uuid(),
  escola_id uuid not null references public.escolas(id),
  aluno_id uuid not null references public.alunos(id),
  ano_letivo integer not null check (ano_letivo between 2000 and 2100),
  situacao text not null default 'Pendente'
    check (situacao in ('Pendente','Concluído','Cancelado')),
  iniciado_por_auth_uid uuid,
  iniciado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  concluido_em timestamptz
);
create unique index if not exists historico_escolar_processos_pendente_unico
  on public.historico_escolar_processos (escola_id, aluno_id, ano_letivo)
  where situacao = 'Pendente';
alter table public.historico_escolar_processos enable row level security;
