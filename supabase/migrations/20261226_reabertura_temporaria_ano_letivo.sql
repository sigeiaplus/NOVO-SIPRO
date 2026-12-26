-- Reabertura temporária do ano letivo encerrado (Henrique, 2026-12-26).
-- Remover o encerramento só temporariamente para corrigir: o
-- encerramento original e os dados ficam intactos, cada abertura e
-- fechamento entra no histórico com quem, quando e justificativa
-- obrigatória ao abrir. Tabela fechada: só a Edge Function
-- encerrar-ano-letivo lê/grava, conferindo secretaria/admin/diretor
-- da escola no servidor.

begin;

create table if not exists public.reaberturas_ano_letivo (
  id uuid primary key default gen_random_uuid(),
  escola_id uuid not null references public.escolas(id) on delete restrict,
  periodo_letivo_id text not null references public.periodos_letivos(id) on delete restrict,
  ano_letivo integer not null,
  encerramento_id uuid references public.anos_letivos_encerrados(id) on delete restrict,
  justificativa text not null check (length(trim(justificativa)) >= 3),
  aberto_por_auth_uid uuid not null,
  aberto_por_nome text,
  aberto_por_papel text,
  aberto_em timestamptz not null default now(),
  fechado_por_auth_uid uuid,
  fechado_por_nome text,
  fechado_por_papel text,
  fechado_em timestamptz,
  constraint reaberturas_ano_letivo_fechamento_check
    check ((fechado_em is null and fechado_por_auth_uid is null)
        or (fechado_em is not null and fechado_por_auth_uid is not null))
);

create unique index if not exists reaberturas_ano_letivo_aberta_idx
  on public.reaberturas_ano_letivo (escola_id, periodo_letivo_id)
  where fechado_em is null;
create index if not exists reaberturas_ano_letivo_historico_idx
  on public.reaberturas_ano_letivo (escola_id, periodo_letivo_id, aberto_em desc);

alter table public.reaberturas_ano_letivo enable row level security;
revoke all on public.reaberturas_ano_letivo from anon, authenticated;

-- Ano encerrado com reabertura temporária aberta não trava edição.
create or replace function public.ano_letivo_encerrado_escola(
  p_escola_id uuid, p_ano integer
) returns boolean
language sql stable security definer set search_path = public as $$
  select p_escola_id is not null and p_ano is not null and exists (
    select 1 from public.anos_letivos_encerrados a
    where a.escola_id = p_escola_id and a.ano_letivo = p_ano
      and not exists (
        select 1 from public.reaberturas_ano_letivo r
        where r.escola_id = a.escola_id
          and r.periodo_letivo_id = a.periodo_letivo_id
          and r.fechado_em is null)
  );
$$;

create or replace function public.periodo_letivo_encerrado_escola(
  p_escola_id uuid, p_periodo_id text
) returns boolean
language sql stable security definer set search_path = public as $$
  select p_escola_id is not null and p_periodo_id is not null and exists (
    select 1 from public.anos_letivos_encerrados a
    where a.escola_id = p_escola_id and a.periodo_letivo_id = p_periodo_id
      and not exists (
        select 1 from public.reaberturas_ano_letivo r
        where r.escola_id = a.escola_id
          and r.periodo_letivo_id = a.periodo_letivo_id
          and r.fechado_em is null)
  );
$$;

create or replace function public.ano_bloqueado_escola(p_escola_id uuid)
returns integer
language sql stable security definer set search_path = public as $$
  select max(a.ano_letivo)
  from public.anos_letivos_encerrados a
  where a.escola_id = p_escola_id
    and not exists (
      select 1 from public.reaberturas_ano_letivo r
      where r.escola_id = a.escola_id
        and r.periodo_letivo_id = a.periodo_letivo_id
        and r.fechado_em is null)
    and not exists (
      select 1 from public.periodos_letivos p
      where p.escola_id = p_escola_id
        and p.ano_administrativo > a.ano_letivo
        and coalesce(lower(p.situacao), 'ativo') in ('ativo', 'ativa')
    );
$$;

-- A trava geral também libera a linha do ano temporariamente aberto,
-- inclusive nos casos que consultavam anos_letivos_encerrados direto,
-- e permite gravar só a situação Temporariamente aberto/Encerrado no
-- próprio período. Troca feita sobre a função atual, conferida.
do $$
declare
  v_def text := pg_get_functiondef(
    'public.bloquear_ano_letivo_encerrado()'::regprocedure);
  v_inicio text := 'begin' || chr(10) ||
    '  -- Única edição permitida no ano já encerrado';
  v_liberacao text;
begin
  if position('reaberturas_ano_letivo' in v_def) = 0 then
    if position(v_inicio in v_def) = 0 then
      raise exception 'Trava do ano encerrado mudou; reabertura não aplicada.';
    end if;
    v_liberacao :=
      'begin' || chr(10) ||
      '  -- Reabertura temporária aberta: só o ano reaberto edita.' || chr(10) ||
      '  if exists (' || chr(10) ||
      '    select 1 from public.reaberturas_ano_letivo r' || chr(10) ||
      '     where r.fechado_em is null' || chr(10) ||
      '       and (r.escola_id::text in (v_old ->> ''escola_id'', v_new ->> ''escola_id'')' || chr(10) ||
      '            or exists (select 1 from public.turmas t' || chr(10) ||
      '                        where t.id::text in (v_old ->> ''turma_id'', v_new ->> ''turma_id'')' || chr(10) ||
      '                          and t.escola_id = r.escola_id' || chr(10) ||
      '                          and t.periodo_letivo_id = r.periodo_letivo_id))' || chr(10) ||
      '       and (r.periodo_letivo_id in (v_old ->> ''periodo_letivo_id'', v_new ->> ''periodo_letivo_id'')' || chr(10) ||
      '            or (tg_table_name = ''periodos_letivos''' || chr(10) ||
      '                and r.periodo_letivo_id in (v_old ->> ''id'', v_new ->> ''id''))' || chr(10) ||
      '            or r.ano_letivo::text in (v_old ->> ''ano_administrativo'', v_new ->> ''ano_administrativo'',' || chr(10) ||
      '                                      v_old ->> ''ano_letivo'', v_new ->> ''ano_letivo'',' || chr(10) ||
      '                                      v_old ->> ''periodo_letivo'', v_new ->> ''periodo_letivo'')' || chr(10) ||
      '            or exists (select 1 from public.turmas t' || chr(10) ||
      '                        where t.id::text in (v_old ->> ''turma_id'', v_new ->> ''turma_id'')' || chr(10) ||
      '                          and t.periodo_letivo_id = r.periodo_letivo_id)' || chr(10) ||
      '            or exists (select 1 from public.divisoes d' || chr(10) ||
      '                        where d.id::text in (v_old ->> ''divisao_id'', v_new ->> ''divisao_id'')' || chr(10) ||
      '                          and d.periodo_letivo_id = r.periodo_letivo_id)' || chr(10) ||
      '            or exists (select 1 from public.parametros p' || chr(10) ||
      '                        where p.id::text in (v_old ->> ''parametro_id'', v_new ->> ''parametro_id'')' || chr(10) ||
      '                          and p.periodo_letivo_id = r.periodo_letivo_id)' || chr(10) ||
      '            or exists (select 1 from public.matrizes_curriculares m' || chr(10) ||
      '                        where m.id::text in (v_old ->> ''matriz_id'', v_new ->> ''matriz_id'')' || chr(10) ||
      '                          and m.periodo_letivo_id = r.periodo_letivo_id))) then' || chr(10) ||
      '    if tg_op = ''DELETE'' then return old; end if;' || chr(10) ||
      '    return new;' || chr(10) ||
      '  end if;' || chr(10) || chr(10) ||
      '  -- Única edição permitida no ano já encerrado';
    v_def := replace(v_def, v_inicio, v_liberacao);
    v_def := replace(
      v_def,
      'and v_new ->> ''situacao'' = ''Encerrado''',
      'and v_new ->> ''situacao'' in (''Encerrado'', ''Temporariamente aberto'')');
    execute v_def;
  end if;
end;
$$;

commit;
