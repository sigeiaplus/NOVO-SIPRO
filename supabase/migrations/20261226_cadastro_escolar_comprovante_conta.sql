-- Cadastro Escolar: conta do responsável + comprovante com protocolo
-- (Henrique, 2026-12-26). Complementa 20261226_cadastro_escolar_renovacao.
--
-- - responsaveis_sialuno ganha e-mail (único, sem diferenciar caixa) e
--   auth_uid opcional: a conta criada no Cadastro Escolar é a mesma do
--   SIALUNO, reaproveitada por CPF/e-mail sem duplicar. Senha continua
--   em senha_hash (PBKDF2, mesmo formato do SIALUNO).
-- - cadastro_escolar_solicitacoes guarda responsavel_id, e-mail,
--   protocolo único e comprovante_token_hash (só o hash do código
--   secreto do QR; sem o código o comprovante online não expõe nada).
-- - Situações novas: Em análise e Comparecer presencialmente.
-- Tabelas seguem fechadas (RLS sem policy); só a Edge Function
-- admin-cadastro-escolar lê/grava. Nada existente é apagado: a
-- solicitação antiga ganha protocolo a partir do id, sem código de
-- comprovante (comprovante_token_hash vazio = não abre online).

begin;

alter table public.responsaveis_sialuno
  add column if not exists email text,
  add column if not exists auth_uid uuid references auth.users(id) on delete set null;

create unique index if not exists responsaveis_sialuno_email_unico_idx
  on public.responsaveis_sialuno (lower(email))
  where email is not null and email <> '';

alter table public.cadastro_escolar_solicitacoes
  add column if not exists responsavel_id uuid
    references public.responsaveis_sialuno(id) on delete restrict,
  add column if not exists responsavel_email text,
  add column if not exists protocolo text,
  add column if not exists comprovante_token_hash text;

-- Protocolo para o que já existe (sem inventar código de comprovante).
update public.cadastro_escolar_solicitacoes
set protocolo = 'CE-' || ano_letivo || '-' ||
  upper(substr(replace(id::text, '-', ''), 1, 8))
where protocolo is null;

create unique index if not exists cadastro_escolar_solicitacoes_protocolo_unico_idx
  on public.cadastro_escolar_solicitacoes (protocolo)
  where protocolo is not null;

create unique index if not exists cadastro_escolar_solicitacoes_comprovante_unico_idx
  on public.cadastro_escolar_solicitacoes (comprovante_token_hash)
  where comprovante_token_hash is not null;

create index if not exists cadastro_escolar_solicitacoes_responsavel_idx
  on public.cadastro_escolar_solicitacoes (responsavel_id)
  where responsavel_id is not null;

alter table public.cadastro_escolar_solicitacoes
  drop constraint if exists cadastro_escolar_solicitacoes_situacao_check;
alter table public.cadastro_escolar_solicitacoes
  add constraint cadastro_escolar_solicitacoes_situacao_check
  check (situacao in (
    'Pendente', 'Em análise', 'Aprovada', 'Rejeitada',
    'Correção solicitada', 'Comparecer presencialmente'));

commit;
