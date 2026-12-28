-- Anos anteriores do Histórico Escolar lançados na tela Emitir
-- (avaliações e frequência), com ano administrativo e organização
-- do ano. Tabela fechada: RLS ligado, sem policy, só pela Edge
-- Function admin-documentos.
create table if not exists public.historico_escolar_anos (
  id uuid primary key default gen_random_uuid(),
  escola_id uuid not null references public.escolas(id),
  aluno_id uuid not null references public.alunos(id),
  ano_administrativo integer not null check (ano_administrativo between 1950 and 2100),
  tipo_ensino text not null,
  etapa_agregada text not null,
  etapa_ensino text not null,
  turno text,
  escola_nome text not null,
  codigo_inep text check (codigo_inep is null or codigo_inep ~ '^[0-9]{8}$'),
  municipio text,
  uf text,
  organizacao text not null check (organizacao in ('Bimestral','Trimestral','Semestral','Anual')),
  quantidade_periodos integer not null check (quantidade_periodos between 1 and 12),
  valores_periodos jsonb not null default '[]'::jsonb,
  minimo_promocao numeric,
  frequencia_minima numeric not null default 75,
  total_aulas integer,
  aulas_por_dia numeric,
  dias_letivos integer,
  situacao_final text,
  observacao text,
  disciplinas jsonb not null default '[]'::jsonb,
  criado_por_auth_uid uuid,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (escola_id, aluno_id, etapa_agregada, etapa_ensino, ano_administrativo)
);
alter table public.historico_escolar_anos enable row level security;
