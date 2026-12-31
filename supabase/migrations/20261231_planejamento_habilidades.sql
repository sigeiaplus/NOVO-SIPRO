-- Planejamento: habilidade criada pela escola mora na mesma tabela
-- do catalogo geral, marcada com escola_id. Catalogo geral fica com
-- escola_id nulo e vale para todas; habilidade com escola_id so
-- aparece para aquela escola (filtro no servidor, Edge
-- admin-planejamento). Tabela segue fechada: RLS sem policy.

alter table public.habilidade_catalogo
  add column if not exists escola_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'habilidade_catalogo_escola_id_fkey'
      and conrelid = 'public.habilidade_catalogo'::regclass
  ) then
    alter table public.habilidade_catalogo
      add constraint habilidade_catalogo_escola_id_fkey
      foreign key (escola_id) references public.escolas (id)
      on delete restrict;
  end if;
end $$;

comment on column public.habilidade_catalogo.escola_id is
  'Escola dona da habilidade criada por ela; nulo = catalogo geral, visivel para todas as escolas.';

create index if not exists habilidade_catalogo_escola_idx
  on public.habilidade_catalogo (escola_id, etapa, componente)
  where escola_id is not null;

create unique index if not exists habilidade_catalogo_escola_codigo_unico
  on public.habilidade_catalogo (escola_id, codigo)
  where escola_id is not null;

alter table public.habilidade_catalogo enable row level security;
revoke all on table public.habilidade_catalogo from anon, authenticated;

-- Codigo livre por escola: o unico antigo (fonte, codigo) valia para
-- todas as escolas; agora ele vale so para o catalogo geral.
alter table public.habilidade_catalogo
  drop constraint if exists habilidade_catalogo_fonte_codigo_key;
create unique index if not exists habilidade_catalogo_geral_codigo_unico
  on public.habilidade_catalogo (fonte, codigo)
  where escola_id is null;
