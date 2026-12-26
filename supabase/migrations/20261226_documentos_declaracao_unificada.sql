-- Documentos (Pedagógico): Declaração de Matrícula e Escolaridade
-- unificada, com código de autenticidade conferível na página
-- pública de validação. O histórico continua mostrando somente
-- documento, data e horário; código, situação e aluno ficam
-- internos, para a validação pública responder só documento,
-- situação e data, sem expor dado do estudante.
-- Também entra o registro do diretor em Servidores, para a
-- assinatura sair com nome e registro reais, sem inventar.
-- Idempotente; reverso em
-- reverso_20261226_documentos_declaracao_unificada.sql (não executado).
begin;

alter table public.documentos_emissoes
  add column if not exists codigo_verificacao text,
  add column if not exists situacao text,
  add column if not exists aluno_id uuid references public.alunos(id) on delete restrict;

create unique index if not exists documentos_emissoes_codigo_idx
  on public.documentos_emissoes (codigo_verificacao)
  where codigo_verificacao is not null;

alter table public.servidores
  add column if not exists registro text;

commit;
