-- Reverso de 20261229_calendario_escolar.sql (NÃO executado).
-- Volta calendario_escolar ao formato anterior sem apagar os
-- registros que já existiam. Atenção: eventos novos com tipos que
-- não existiam (feriado_nacional, reunião de pais etc.) ou dois
-- eventos no mesmo dia/tipo impedem a volta das travas antigas;
-- nesse caso apague/ajuste esses registros antes de rodar.
begin;

drop trigger if exists calendario_escolar_turmas_confere
  on public.calendario_escolar_turmas;
drop function if exists public.calendario_escolar_turmas_confere();
drop table if exists public.calendario_escolar_turmas;

alter table public.calendario_escolar disable row level security;
grant select, insert, update, delete
  on public.calendario_escolar to anon, authenticated;

alter table public.calendario_escolar
  drop constraint if exists calendario_escolar_tipo_check,
  drop constraint if exists calendario_escolar_datas_check,
  drop constraint if exists calendario_escolar_horas_check;
alter table public.calendario_escolar
  add constraint calendario_escolar_tipo_check check (tipo in (
    'feriado_municipal', 'feriado_estadual', 'sabado_letivo',
    'recesso', 'reposicao', 'evento'));
alter table public.calendario_escolar
  add constraint calendario_escolar_escola_id_data_tipo_key
  unique (escola_id, data, tipo);

drop index if exists calendario_escolar_escola_ano_data_idx;
drop index if exists calendario_escolar_programa_idx;

alter table public.calendario_escolar
  drop column if exists periodo_letivo_id,
  drop column if exists programa_curricular_id,
  drop column if exists titulo,
  drop column if exists hora_inicio,
  drop column if exists hora_fim,
  drop column if exists dia_letivo,
  drop column if exists aplica_todas_turmas,
  drop column if exists observacao,
  drop column if exists criado_por_auth_uid,
  drop column if exists atualizado_em;

commit;
