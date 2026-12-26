-- Reverso de 20261226_cadastro_escolar_comprovante_conta.sql
-- (NÃO executado). Só com ordem explícita.
-- Atenção: se já houver solicitação em Em análise ou Comparecer
-- presencialmente, volte a situação delas para Pendente antes, senão
-- a trava antiga de situações barra o reverso. Contas de responsável
-- criadas e solicitações NÃO são apagadas: saem só as colunas novas
-- (e-mail/auth da conta e protocolo/código/responsável da solicitação).
begin;
alter table public.cadastro_escolar_solicitacoes
  drop constraint if exists cadastro_escolar_solicitacoes_situacao_check;
alter table public.cadastro_escolar_solicitacoes
  add constraint cadastro_escolar_solicitacoes_situacao_check
  check (situacao in (
    'Pendente', 'Aprovada', 'Rejeitada', 'Correção solicitada'));
drop index if exists public.cadastro_escolar_solicitacoes_responsavel_idx;
drop index if exists public.cadastro_escolar_solicitacoes_comprovante_unico_idx;
drop index if exists public.cadastro_escolar_solicitacoes_protocolo_unico_idx;
alter table public.cadastro_escolar_solicitacoes
  drop column if exists comprovante_token_hash,
  drop column if exists protocolo,
  drop column if exists responsavel_email,
  drop column if exists responsavel_id;
drop index if exists public.responsaveis_sialuno_email_unico_idx;
alter table public.responsaveis_sialuno
  drop column if exists auth_uid,
  drop column if exists email;
commit;
