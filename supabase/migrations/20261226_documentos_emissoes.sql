-- Documentos (Pedagógico): histórico de emissões.
-- Guarda somente documento, data e horário, escopado pela escola.
-- Tabela fechada: RLS ligado, 0 policies; acesso só pela Edge
-- Function admin-documentos. Idempotente.
create table if not exists public.documentos_emissoes (
  id uuid primary key default gen_random_uuid(),
  escola_id uuid not null,
  documento text not null,
  emitido_em timestamptz not null default now()
);

create index if not exists documentos_emissoes_escola_data_idx
  on public.documentos_emissoes (escola_id, emitido_em desc);

alter table public.documentos_emissoes enable row level security;
