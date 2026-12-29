-- Calendário Escolar como calendário em si (Henrique, 2026-12-29):
-- cria-se o calendário (nome, ano letivo, programa, parâmetros,
-- meta de 200 dias), vincula-se o calendário às turmas e as datas
-- (feriado, recesso, reposição, sábado letivo, eventos...) moram
-- dentro do calendário. Não é só uma lista de feriados solta.
--
-- As datas já cadastradas são preservadas: ganham um calendário
-- criado para a escola/ano delas, vinculado às turmas daquele ano.
-- Tabelas fechadas (RLS sem policy); só a Edge admin-calendario
-- lê/grava. Reverso: reverso_20261229_calendarios_escolares.sql.

begin;

create table if not exists public.calendarios_escolares (
  id uuid primary key default gen_random_uuid(),
  escola_id uuid not null references public.escolas(id) on delete restrict,
  periodo_letivo_id text not null
    references public.periodos_letivos(id) on delete restrict,
  nome text not null,
  descricao text,
  programa_curricular_id text
    references public.matrizes_curriculares(id) on delete restrict,
  parametro_id text
    references public.parametros(id) on delete restrict,
  meta_dias_letivos integer not null default 200
    check (meta_dias_letivos between 1 and 366),
  data_inicio date,
  data_fim date,
  situacao text not null default 'Ativo'
    check (situacao in ('Ativo', 'Inativo')),
  criado_por_auth_uid uuid,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check (data_fim is null or data_inicio is null or data_fim >= data_inicio)
);
create unique index if not exists calendarios_escolares_nome_unico
  on public.calendarios_escolares (escola_id, periodo_letivo_id, upper(nome));
create index if not exists calendarios_escolares_escola_ano_idx
  on public.calendarios_escolares (escola_id, periodo_letivo_id);

-- Vínculo do calendário com as turmas: uma turma segue um
-- calendário (o dela); um calendário pode atender várias turmas.
create table if not exists public.calendario_turmas (
  calendario_id uuid not null
    references public.calendarios_escolares(id) on delete cascade,
  turma_id uuid not null unique
    references public.turmas(id) on delete cascade,
  escola_id uuid not null references public.escolas(id) on delete restrict,
  criado_em timestamptz not null default now(),
  primary key (calendario_id, turma_id)
);
create index if not exists calendario_turmas_calendario_idx
  on public.calendario_turmas (calendario_id);

-- As datas passam a morar dentro de um calendário.
alter table public.calendario_escolar
  add column if not exists calendario_id uuid
    references public.calendarios_escolares(id) on delete restrict;
create index if not exists calendario_escolar_calendario_idx
  on public.calendario_escolar (calendario_id, data);

-- Calendário inicial para as datas já cadastradas, por escola/ano,
-- com programa/parâmetro do ano e meta de 200 dias.
insert into public.calendarios_escolares
  (escola_id, periodo_letivo_id, nome, descricao,
   programa_curricular_id, parametro_id, meta_dias_letivos,
   data_inicio, data_fim)
select distinct
  c.escola_id,
  c.periodo_letivo_id,
  'CALENDÁRIO ESCOLAR ' || p.ano_administrativo,
  'CALENDÁRIO CRIADO A PARTIR DAS DATAS JÁ CADASTRADAS',
  (select m.id from public.matrizes_curriculares m
    where m.escola_id = c.escola_id
      and m.periodo_letivo_id = c.periodo_letivo_id
    order by m.nome limit 1),
  (select pa.id from public.parametros pa
    where pa.escola_id = c.escola_id
      and pa.periodo_letivo_id = c.periodo_letivo_id
    order by pa.descricao limit 1),
  200, p.data_inicial, p.data_final
from public.calendario_escolar c
join public.periodos_letivos p on p.id = c.periodo_letivo_id
where c.calendario_id is null and c.periodo_letivo_id is not null
on conflict do nothing;

update public.calendario_escolar c
set calendario_id = cal.id
from public.calendarios_escolares cal
where c.calendario_id is null
  and cal.escola_id = c.escola_id
  and cal.periodo_letivo_id = c.periodo_letivo_id;

-- Turmas do ano vinculadas ao calendário inicial (sem tirar
-- vínculo que já exista).
insert into public.calendario_turmas (calendario_id, turma_id, escola_id)
select cal.id, t.id, t.escola_id
from public.calendarios_escolares cal
join public.turmas t
  on t.escola_id = cal.escola_id
 and t.periodo_letivo_id = cal.periodo_letivo_id
on conflict (turma_id) do nothing;

-- Travas mesma escola/ano: calendário x programa/parâmetro,
-- calendário x turma e data x calendário.
create or replace function public.calendarios_escolares_confere()
returns trigger language plpgsql security definer
set search_path = public as $$
declare v_escola uuid; v_periodo text;
begin
  select escola_id, periodo_letivo_id into v_escola, v_periodo
    from public.periodos_letivos where id = new.periodo_letivo_id;
  if v_escola is null or v_escola <> new.escola_id then
    raise exception 'calendarios_escolares: ano letivo de outra escola';
  end if;
  if new.programa_curricular_id is not null then
    select escola_id, periodo_letivo_id into v_escola, v_periodo
      from public.matrizes_curriculares where id = new.programa_curricular_id;
    if v_escola is null or v_escola <> new.escola_id
       or (v_periodo is not null and v_periodo <> new.periodo_letivo_id) then
      raise exception 'calendarios_escolares: programa de outra escola ou ano';
    end if;
  end if;
  if new.parametro_id is not null then
    select escola_id, periodo_letivo_id into v_escola, v_periodo
      from public.parametros where id = new.parametro_id;
    if v_escola is null or v_escola <> new.escola_id
       or (v_periodo is not null and v_periodo <> new.periodo_letivo_id) then
      raise exception 'calendarios_escolares: parâmetro de outra escola ou ano';
    end if;
  end if;
  return new;
end; $$;
drop trigger if exists calendarios_escolares_confere
  on public.calendarios_escolares;
create trigger calendarios_escolares_confere
  before insert or update on public.calendarios_escolares
  for each row execute function public.calendarios_escolares_confere();

create or replace function public.calendario_turmas_confere()
returns trigger language plpgsql security definer
set search_path = public as $$
declare
  v_escola uuid; v_periodo text; v_turma_escola uuid; v_turma_periodo text;
begin
  select escola_id, periodo_letivo_id into v_escola, v_periodo
    from public.calendarios_escolares where id = new.calendario_id;
  select escola_id, periodo_letivo_id into v_turma_escola, v_turma_periodo
    from public.turmas where id = new.turma_id;
  if v_escola is null or v_turma_escola is null
     or v_escola <> new.escola_id or v_turma_escola <> new.escola_id then
    raise exception 'calendario_turmas: escola divergente';
  end if;
  if v_turma_periodo is not null and v_periodo <> v_turma_periodo then
    raise exception 'calendario_turmas: ano letivo divergente';
  end if;
  return new;
end; $$;
drop trigger if exists calendario_turmas_confere
  on public.calendario_turmas;
create trigger calendario_turmas_confere
  before insert or update on public.calendario_turmas
  for each row execute function public.calendario_turmas_confere();

create or replace function public.calendario_escolar_calendario_confere()
returns trigger language plpgsql security definer
set search_path = public as $$
declare v_escola uuid; v_periodo text;
begin
  if new.calendario_id is null then return new; end if;
  select escola_id, periodo_letivo_id into v_escola, v_periodo
    from public.calendarios_escolares where id = new.calendario_id;
  if v_escola is null or v_escola <> new.escola_id
     or (new.periodo_letivo_id is not null
         and v_periodo <> new.periodo_letivo_id) then
    raise exception 'calendario_escolar: data fora do calendário da escola/ano';
  end if;
  new.periodo_letivo_id := v_periodo;
  return new;
end; $$;
drop trigger if exists calendario_escolar_calendario_confere
  on public.calendario_escolar;
create trigger calendario_escolar_calendario_confere
  before insert or update on public.calendario_escolar
  for each row execute function public.calendario_escolar_calendario_confere();

alter table public.calendarios_escolares enable row level security;
revoke all on public.calendarios_escolares from anon, authenticated;
alter table public.calendario_turmas enable row level security;
revoke all on public.calendario_turmas from anon, authenticated;

commit;
