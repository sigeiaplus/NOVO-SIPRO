-- Vínculos de professores às turmas, com início e fim.
-- Aprovada por Henrique em 2026-12-26. Nada é apagado: encerrar ou
-- passar da data de fim preserva o histórico nesta tabela e só
-- retira o professor atual de turma_disciplinas, para a turma
-- deixar de aparecer/operar para ele após o fim (e antes do início).
-- Leitura/escrita só pela Edge Function admin-servidores-usuarios,
-- que confere sessão, papel, escola e ano letivo no servidor.

begin;

create table if not exists public.vinculos_professor_turma (
  id uuid primary key default gen_random_uuid(),
  escola_id uuid not null references public.escolas(id) on delete restrict,
  periodo_letivo_id text,
  turma_id text not null,
  turma_disciplina_id text,
  componente_id text,
  disciplina_id text not null,
  servidor_id uuid not null references public.servidores(id) on delete restrict,
  professor_id text,
  data_inicio date not null,
  data_fim date,
  encerrado_em timestamptz,
  justificativa_encerramento text,
  encerrado_por_auth_uid uuid,
  encerrado_por_nome text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint vinculos_professor_turma_datas_check
    check (data_fim is null or data_fim >= data_inicio)
);

comment on table public.vinculos_professor_turma is
  'Histórico de vínculo professor (Servidores, cargo Professor(a)) x turma x componente, com início/fim. Fora do período, a turma não aparece/opera para o professor; o registro não é apagado.';

alter table public.vinculos_professor_turma
  add column if not exists justificativa_encerramento text,
  add column if not exists encerrado_por_auth_uid uuid,
  add column if not exists encerrado_por_nome text;

create index if not exists vinculos_professor_turma_escola_ano_idx
  on public.vinculos_professor_turma (escola_id, periodo_letivo_id, data_inicio);
create index if not exists vinculos_professor_turma_turma_idx
  on public.vinculos_professor_turma (turma_id, disciplina_id, data_inicio);
create index if not exists vinculos_professor_turma_servidor_idx
  on public.vinculos_professor_turma (servidor_id, data_inicio);

-- Espelho do vínculo vigente no vínculo real já usado pelo sistema.
-- servidor_id liga à pessoa de Servidores; professor_id continua
-- sendo o professor legado lido por SIDEGE/grades/horários.
alter table public.turma_disciplinas
  add column if not exists servidor_id uuid
    references public.servidores(id) on delete set null,
  add column if not exists professor_vinculo_inicio date,
  add column if not exists professor_vinculo_fim date;

create or replace function public.tocar_atualizado_em()
returns trigger
language plpgsql
as $$
begin
  new.atualizado_em = now();
  return new;
end;
$$;

drop trigger if exists vinculos_professor_turma_atualizado_em
  on public.vinculos_professor_turma;
create trigger vinculos_professor_turma_atualizado_em
  before update on public.vinculos_professor_turma
  for each row execute function public.tocar_atualizado_em();

alter table public.vinculos_professor_turma enable row level security;
revoke all on public.vinculos_professor_turma from anon, authenticated;

-- Conferência automática no servidor: todos os dias, logo depois da
-- meia-noite de São Paulo, o espelho vigente é refeito sem depender
-- de alguém abrir o SIREDE. Assim, passado o data_fim (ou antes do
-- data_inicio, ou após encerramento), a turma some para o professor
-- no SIDEGE e nas grades que leem turma_disciplinas.professor_id.
-- O histórico em vinculos_professor_turma nunca é apagado aqui.
create or replace function public.sincronizar_vinculos_professores()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  dia date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  -- Vínculo vigente hoje: professor volta/permanece no espelho.
  update public.turma_disciplinas td
     set professor_id = v.professor_id::uuid,
         servidor_id = v.servidor_id,
         professor_vinculo_inicio = v.data_inicio,
         professor_vinculo_fim = v.data_fim,
         componente_id = coalesce(v.componente_id, td.componente_id)
    from public.vinculos_professor_turma v
   where v.turma_disciplina_id = td.id::text
     and v.encerrado_em is null
     and v.data_inicio <= dia
     and (v.data_fim is null or v.data_fim >= dia);

  -- Sem vínculo vigente para aquele espelho, e o professor atual é
  -- de um vínculo já terminado/futuro/encerrado: retira do espelho.
  update public.turma_disciplinas td
     set professor_id = null,
         servidor_id = null,
         professor_vinculo_inicio = null,
         professor_vinculo_fim = null
   where td.servidor_id is not null
     and exists (
       select 1
         from public.vinculos_professor_turma v
        where v.turma_disciplina_id = td.id::text
          and v.servidor_id = td.servidor_id
     )
     and not exists (
       select 1
         from public.vinculos_professor_turma v
        where v.turma_disciplina_id = td.id::text
          and v.encerrado_em is null
          and v.data_inicio <= dia
          and (v.data_fim is null or v.data_fim >= dia)
     );
end;
$$;

revoke all on function public.sincronizar_vinculos_professores()
  from public, anon, authenticated;

create extension if not exists pg_cron;

select cron.unschedule(jobid)
  from cron.job
 where jobname = 'sincronizar-vinculos-professores';

select cron.schedule(
  'sincronizar-vinculos-professores',
  '10 3 * * *',
  $$select public.sincronizar_vinculos_professores();$$
);

select public.sincronizar_vinculos_professores();

commit;
