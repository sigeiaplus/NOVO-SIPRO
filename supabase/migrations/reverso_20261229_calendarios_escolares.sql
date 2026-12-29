-- Reverso de 20261229_calendarios_escolares.sql (NÃO executado):
-- remove calendário/vínculos e a coluna da data; as datas em si
-- (calendario_escolar) ficam intactas, como antes da migration.
begin;
drop trigger if exists calendario_escolar_calendario_confere on public.calendario_escolar;
drop function if exists public.calendario_escolar_calendario_confere();
alter table public.calendario_escolar drop column if exists calendario_id;
drop table if exists public.calendario_turmas;
drop function if exists public.calendario_turmas_confere();
drop table if exists public.calendarios_escolares;
drop function if exists public.calendarios_escolares_confere();
commit;
