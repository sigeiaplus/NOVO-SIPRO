-- Confirmação de identidade no link de redefinição de senha.
-- Aprovada por Henrique em 2026-12-26.
-- A secretaria gera o link em Usuários; quem abre confirma CPF, nome,
-- nascimento e perguntas censuradas antes de criar a nova senha.
-- Só o hash do token fica no banco. Tabela fechada: leitura/escrita
-- apenas pelas Edge Functions com service role.

begin;

create table if not exists public.redefinicoes_senha_identidade (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  usuario_acesso_id uuid not null references public.usuarios_acesso(id) on delete restrict,
  escola_id uuid not null references public.escolas(id) on delete restrict,
  user_id uuid references public.users(id) on delete set null,
  servidor_id uuid references public.servidores(id) on delete set null,
  -- Perguntas com opções parcialmente censuradas e a opção certa.
  -- Fica só no servidor: a tela recebe as opções sem a resposta.
  perguntas jsonb not null default '[]'::jsonb,
  tentativas integer not null default 0 check (tentativas >= 0),
  max_tentativas integer not null default 3 check (max_tentativas between 1 and 10),
  expira_em timestamptz not null,
  identidade_confirmada_em timestamptz,
  verificacao_hash text,
  verificacao_expira_em timestamptz,
  usado_em timestamptz,
  bloqueado_em timestamptz,
  criado_por uuid,
  criado_em timestamptz not null default now()
);

create index if not exists redefinicoes_senha_usuario_idx
  on public.redefinicoes_senha_identidade (usuario_acesso_id, criado_em desc);
create index if not exists redefinicoes_senha_expira_idx
  on public.redefinicoes_senha_identidade (expira_em)
  where usado_em is null and bloqueado_em is null;

alter table public.redefinicoes_senha_identidade enable row level security;
revoke all on public.redefinicoes_senha_identidade from anon, authenticated;

commit;
