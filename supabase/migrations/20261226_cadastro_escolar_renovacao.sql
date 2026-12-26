-- Módulo 4: Cadastro Escolar e Renovação (Henrique, 2026-12-26).
-- Cadastro Escolar é solicitação pública por link da escola/ano:
-- não cria matrícula sozinho. A secretaria analisa; aprovado cria ou
-- reaproveita o aluno e a matrícula nasce Pendente (pré-enturmada),
-- virando Ativa no início do ano letivo pela rotina diária.
-- Renovação cria matrícula Pendente no ano de destino, sem sobrescrever
-- o ano de origem. Tabelas fechadas (RLS sem policy, sem acesso direto
-- do navegador); só a Edge Function admin-cadastro-escolar lê/grava,
-- conferindo sessão, papel e escola nas ações da secretaria e o token
-- do link nas ações públicas. Nada existente é apagado ou alterado,
-- fora a coluna nova ativar_em em matriculas (nasce vazia).

begin;

create table if not exists public.cadastro_escolar_links (
  id uuid primary key default gen_random_uuid(),
  escola_id uuid not null references public.escolas(id) on delete restrict,
  ano_letivo integer not null check (ano_letivo between 2000 and 2100),
  token_hash text not null unique,
  ativo boolean not null default true,
  criado_por_auth_uid uuid,
  criado_por_nome text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists cadastro_escolar_links_escola_ano_idx
  on public.cadastro_escolar_links (escola_id, ano_letivo, ativo);
alter table public.cadastro_escolar_links enable row level security;
revoke all on public.cadastro_escolar_links from anon, authenticated;

create table if not exists public.cadastro_escolar_solicitacoes (
  id uuid primary key default gen_random_uuid(),
  escola_id uuid not null references public.escolas(id) on delete restrict,
  ano_letivo integer not null check (ano_letivo between 2000 and 2100),
  link_id uuid references public.cadastro_escolar_links(id) on delete restrict,
  dados jsonb not null default '{}'::jsonb,
  situacao text not null default 'Pendente' check (situacao in (
    'Pendente', 'Aprovada', 'Rejeitada', 'Correção solicitada')),
  motivo_analise text,
  aluno_id uuid references public.alunos(id) on delete restrict,
  matricula_id uuid references public.matriculas(id) on delete restrict,
  historico jsonb not null default '[]'::jsonb,
  analisado_por_auth_uid uuid,
  analisado_por_nome text,
  analisado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists cadastro_escolar_solicitacoes_escola_ano_idx
  on public.cadastro_escolar_solicitacoes (escola_id, ano_letivo, situacao, criado_em desc);
alter table public.cadastro_escolar_solicitacoes enable row level security;
revoke all on public.cadastro_escolar_solicitacoes from anon, authenticated;

create table if not exists public.renovacao_lotes (
  id uuid primary key default gen_random_uuid(),
  escola_id uuid not null references public.escolas(id) on delete restrict,
  ano_origem integer not null check (ano_origem between 2000 and 2100),
  ano_destino integer not null check (ano_destino between 2000 and 2100),
  resumo jsonb not null default '{}'::jsonb,
  criado_por_auth_uid uuid,
  criado_por_nome text,
  criado_em timestamptz not null default now()
);
create index if not exists renovacao_lotes_escola_idx
  on public.renovacao_lotes (escola_id, ano_origem, ano_destino, criado_em desc);
alter table public.renovacao_lotes enable row level security;
revoke all on public.renovacao_lotes from anon, authenticated;

-- Data em que a matrícula Pendente vira Ativa (início do ano letivo).
alter table public.matriculas
  add column if not exists ativar_em date;

-- Rotina: Pendente com ativar_em vencido vira Ativa, com histórico.
-- Aluno encerrado no ano não reativa; quem já tem outra Ativa no ano
-- fica Pendente para a secretaria conferir (trava de unicidade).
create or replace function public.ativar_matriculas_pendentes()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  total integer := 0;
  linha record;
begin
  for linha in
    select m.id, m.aluno_id, m.escola_id, m.ano_letivo, m.historico
    from public.matriculas m
    where m.situacao = 'Pendente'
      and m.ativar_em is not null
      and m.ativar_em <= hoje
      and not exists (
        select 1 from public.encerramentos_ano_letivo e
        where e.aluno_id = m.aluno_id and e.escola_id = m.escola_id
          and e.ano_letivo = m.ano_letivo)
      and not exists (
        select 1 from public.matriculas outra
        where outra.aluno_id = m.aluno_id and outra.ano_letivo = m.ano_letivo
          and outra.situacao = 'Ativa' and outra.id <> m.id)
  loop
    update public.matriculas
    set situacao = 'Ativa',
        atualizado_em = now(),
        historico = coalesce(linha.historico, '[]'::jsonb) || jsonb_build_array(
          jsonb_build_object(
            'acao', 'ativacao_inicio_ano_letivo',
            'situacao', 'Ativa',
            'justificativa', 'Início do ano letivo: matrícula Pendente virou Ativa.',
            'em', now()))
    where id = linha.id and situacao = 'Pendente';
    if found then
      total := total + 1;
      update public.alunos
      set escola_id = linha.escola_id, periodo_letivo = linha.ano_letivo
      where id = linha.aluno_id;
    end if;
  end loop;
  return total;
end;
$$;
revoke all on function public.ativar_matriculas_pendentes() from anon, authenticated;

-- Todo dia 00:10 de São Paulo (03:10 UTC), mesmo horário dos vínculos.
select cron.unschedule('ativar-matriculas-pendentes')
where exists (select 1 from cron.job where jobname = 'ativar-matriculas-pendentes');
select cron.schedule(
  'ativar-matriculas-pendentes', '10 3 * * *',
  'select public.ativar_matriculas_pendentes()');

commit;
