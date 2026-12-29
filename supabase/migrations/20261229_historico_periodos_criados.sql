-- Períodos criados na tela do Histórico Escolar (nome, pontuação e
-- média) por ano lançado. Tabela continua fechada (RLS sem policy).
alter table public.historico_escolar_anos
  add column if not exists periodos jsonb not null default '[]'::jsonb;
