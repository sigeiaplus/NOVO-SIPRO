-- Recuperação de senha por questionário (esqueci minha senha).
-- Pedido de Henrique em 2026-12-27: CPF, nascimento, nome completo e
-- mini questionário de escrita (endereço onde mora, nome do cônjuge e
-- pergunta de recuperação criada no primeiro acesso após a atualização).
-- Respostas ficam só como hash com salt no servidor; a pergunta é o
-- único texto guardado, para ser mostrada a quem já confirmou
-- CPF + nome + nascimento. Tabela fechada: leitura/escrita apenas
-- pela Edge Function recuperacao-senha com service role.
-- Errar 2 vezes bloqueia o login por 30 minutos (tentativas_login,
-- a mesma trava que o resolver-cpf já confere). O link da secretaria
-- continua valendo e destrava ao redefinir.

begin;

create table if not exists public.recuperacao_senha_questionario (
  user_id uuid primary key references public.users(id) on delete cascade,
  auth_uid uuid,
  cpf_hash text not null unique,
  pergunta text not null,
  salt text not null,
  endereco_hash text not null,
  conjuge_hash text not null,
  resposta_hash text not null,
  tentativas integer not null default 0 check (tentativas >= 0),
  bloqueado_ate timestamptz,
  desafio_hash text,
  desafio_expira_em timestamptz,
  verificacao_hash text,
  verificacao_expira_em timestamptz,
  configurado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

alter table public.recuperacao_senha_questionario enable row level security;
revoke all on public.recuperacao_senha_questionario from anon, authenticated;

commit;
