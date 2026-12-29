-- Calendário Escolar (Henrique, 2026-12-29): Programa Curricular >
-- Calendário Escolar, base de 200 dias letivos, organizado a partir
-- do ano letivo, dos períodos, dos parâmetros e do programa.
--
-- A tabela calendario_escolar já existia com 22 registros reais
-- (recesso, feriados, reposição, sábado letivo e eventos de 2026).
-- Nada é apagado: ela ganha ano letivo, programa, título, horário
-- opcional, dia letivo sim/não e aplicação por turmas escolhidas.
-- Feriado nacional entra nos tipos (antes só estadual/municipal).
--
-- Fechada: RLS ligado, sem policy, sem acesso direto do navegador.
-- Só a Edge Function admin-calendario lê/grava, conferindo sessão,
-- papel, escola e ano encerrado no servidor. Os leitores antigos
-- (geração de aulas e distribuição) passam a ler pela mesma Edge.
-- Reverso guardado em reverso_20261229_calendario_escolar.sql.

begin;

alter table public.calendario_escolar
  add column if not exists periodo_letivo_id text
    references public.periodos_letivos(id) on delete restrict,
  add column if not exists programa_curricular_id text
    references public.matrizes_curriculares(id) on delete restrict,
  add column if not exists titulo text,
  add column if not exists hora_inicio time,
  add column if not exists hora_fim time,
  add column if not exists dia_letivo boolean,
  add column if not exists aplica_todas_turmas boolean not null default true,
  add column if not exists observacao text,
  add column if not exists criado_por_auth_uid uuid,
  add column if not exists atualizado_em timestamptz not null default now();

-- Título dos registros existentes vem da descrição já cadastrada.
update public.calendario_escolar
set titulo = descricao
where titulo is null or btrim(titulo) = '';

-- Dia letivo dos existentes pela natureza do tipo já cadastrado:
-- feriado/recesso/férias não contam; reposição, sábado letivo e
-- evento contam. Daqui em diante quem cadastra escolhe na tela.
update public.calendario_escolar
set dia_letivo = case
  when tipo like 'feriado%' or tipo in ('recesso', 'ferias', 'suspensao', 'ponto_facultativo')
    then false
  else true
end
where dia_letivo is null;

alter table public.calendario_escolar
  alter column dia_letivo set default false,
  alter column dia_letivo set not null;

-- Ano letivo dos existentes: o ano da mesma escola cuja janela
-- (início/fim) cobre a data; sem janela, o ano do mesmo ano civil.
update public.calendario_escolar c
set periodo_letivo_id = p.id
from public.periodos_letivos p
where c.periodo_letivo_id is null
  and p.escola_id = c.escola_id
  and (
    (p.data_inicial is not null and p.data_final is not null
      and c.data between p.data_inicial and p.data_final)
    or extract(year from c.data)::int = p.ano_administrativo
  );

-- Tipos novos: feriado nacional, férias, reunião de pais, conselho
-- de classe, jogos escolares, programação, suspensão e outro.
alter table public.calendario_escolar
  drop constraint if exists calendario_escolar_tipo_check;
alter table public.calendario_escolar
  add constraint calendario_escolar_tipo_check check (tipo in (
    'feriado_nacional', 'feriado_estadual', 'feriado_municipal',
    'recesso', 'ferias', 'reposicao', 'sabado_letivo', 'evento',
    'reuniao_pais', 'conselho_classe', 'jogos_escolares',
    'programacao', 'suspensao', 'ponto_facultativo', 'outro'));

-- A trava antiga (escola + data + tipo único) impedia dois eventos
-- no mesmo dia; sai e vira só índice de busca.
alter table public.calendario_escolar
  drop constraint if exists calendario_escolar_escola_id_data_tipo_key;

alter table public.calendario_escolar
  drop constraint if exists calendario_escolar_datas_check;
alter table public.calendario_escolar
  add constraint calendario_escolar_datas_check
  check (data_fim is null or data_fim >= data);
alter table public.calendario_escolar
  drop constraint if exists calendario_escolar_horas_check;
alter table public.calendario_escolar
  add constraint calendario_escolar_horas_check
  check (hora_fim is null or hora_inicio is null or hora_fim >= hora_inicio);

create index if not exists calendario_escolar_escola_ano_data_idx
  on public.calendario_escolar (escola_id, periodo_letivo_id, data);
create index if not exists calendario_escolar_programa_idx
  on public.calendario_escolar (programa_curricular_id)
  where programa_curricular_id is not null;

-- Aplicação por turmas escolhidas: sem linha aqui e com
-- aplica_todas_turmas = true vale para todas as turmas do ano;
-- com aplica_todas_turmas = false vale só para as turmas ligadas.
create table if not exists public.calendario_escolar_turmas (
  calendario_id uuid not null
    references public.calendario_escolar(id) on delete cascade,
  turma_id uuid not null
    references public.turmas(id) on delete restrict,
  escola_id uuid not null references public.escolas(id) on delete restrict,
  criado_em timestamptz not null default now(),
  primary key (calendario_id, turma_id)
);
create index if not exists calendario_escolar_turmas_turma_idx
  on public.calendario_escolar_turmas (turma_id);

-- Trava mesma escola/ano: evento, turma e ano têm que casar.
create or replace function public.calendario_escolar_turmas_confere()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_escola uuid;
  v_periodo text;
  v_turma_escola uuid;
  v_turma_periodo text;
begin
  select escola_id, periodo_letivo_id into v_escola, v_periodo
    from public.calendario_escolar where id = new.calendario_id;
  select escola_id, periodo_letivo_id into v_turma_escola, v_turma_periodo
    from public.turmas where id = new.turma_id;
  if v_escola is null or v_turma_escola is null
     or v_escola <> new.escola_id or v_turma_escola <> new.escola_id then
    raise exception 'calendario_escolar_turmas: escola divergente';
  end if;
  if v_periodo is not null and v_turma_periodo is not null
     and v_periodo <> v_turma_periodo then
    raise exception 'calendario_escolar_turmas: ano letivo divergente';
  end if;
  return new;
end;
$$;
drop trigger if exists calendario_escolar_turmas_confere
  on public.calendario_escolar_turmas;
create trigger calendario_escolar_turmas_confere
  before insert or update on public.calendario_escolar_turmas
  for each row execute function public.calendario_escolar_turmas_confere();

-- Fechada de verdade: RLS sem policy e sem grant para o navegador.
alter table public.calendario_escolar enable row level security;
revoke all on public.calendario_escolar from anon, authenticated;
alter table public.calendario_escolar_turmas enable row level security;
revoke all on public.calendario_escolar_turmas from anon, authenticated;

commit;
