-- Reverso de 20261230_perfil_usuario_auth_unico_parcial.sql
-- NAO EXECUTAR sem ordem explicita. So volta se nao houver mais de
-- uma pessoa pendente (auth_uid vazio) por perfil/escola.
begin;
drop index if exists public.perfil_usuario_auth_unico;
alter table public.perfil_usuario
  add constraint perfil_usuario_auth_unico
  unique nulls not distinct (auth_uid, perfil_id, escola_id);
commit;
