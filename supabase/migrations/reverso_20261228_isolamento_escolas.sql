-- Reverso 20261228_isolamento_escolas: apaga só Servidores/Usuários
-- criados pela migration (marcados em migracao_registros) e as travas.
begin;
delete from usuarios_acesso where id in (
  select destino_id::uuid from migracao_registros
  where migracao='20261228_isolamento_escolas' and tipo='usuario_criado');
delete from servidores where id in (
  select destino_id::uuid from migracao_registros
  where migracao='20261228_isolamento_escolas' and tipo='servidor_criado');
drop trigger if exists usuarios_acesso_mesma_escola_trg on usuarios_acesso;
drop trigger if exists servidores_mesma_escola_trg on servidores;
drop trigger if exists perfil_usuario_mesma_escola_trg on perfil_usuario;
drop trigger if exists turmas_mesma_escola_trg on turmas;
drop trigger if exists matriculas_mesma_escola_trg on matriculas;
drop trigger if exists turma_disciplinas_mesma_escola_trg on turma_disciplinas;
drop index if exists usuarios_acesso_escola_user_unico_idx;
commit;
