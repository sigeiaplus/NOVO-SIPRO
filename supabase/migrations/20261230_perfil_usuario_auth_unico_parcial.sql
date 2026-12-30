-- 2026-12-30: Pessoas e Acessos - gerar senha temporaria e gerar link
-- falhavam para a segunda pessoa pendente de login do mesmo perfil/escola.
-- A trava UNIQUE NULLS NOT DISTINCT (auth_uid, perfil_id, escola_id)
-- tratava auth_uid vazio como valor igual para todos.
-- Troca por indice unico parcial: unicidade so para quem ja tem conta.
-- Varias pessoas pendentes por perfil/escola passam a coexistir.
-- Nenhum dado e apagado. Reverso em
-- reverso_20261230_perfil_usuario_auth_unico_parcial.sql (nao executar).
begin;
alter table public.perfil_usuario
  drop constraint if exists perfil_usuario_auth_unico;
create unique index if not exists perfil_usuario_auth_unico
  on public.perfil_usuario (auth_uid, perfil_id, escola_id)
  nulls not distinct
  where auth_uid is not null;
commit;
