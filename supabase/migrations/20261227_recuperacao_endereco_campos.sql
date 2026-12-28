-- Recuperação de senha: endereço em campos e pergunta escolhida.
-- Pedido de Henrique em 2026-12-27: logradouro, número, bairro,
-- cidade e UF comparados campo a campo; nome do cônjuge era apenas
-- exemplo de pergunta, não campo obrigatório fixo. Configuração só
-- no primeiro acesso. Respostas seguem só como hash com salt.

begin;

alter table public.recuperacao_senha_questionario
  add column if not exists logradouro_hash text,
  add column if not exists numero_hash text,
  add column if not exists bairro_hash text,
  add column if not exists cidade_hash text,
  add column if not exists uf_hash text;

alter table public.recuperacao_senha_questionario
  alter column endereco_hash drop not null,
  alter column conjuge_hash drop not null;

commit;
