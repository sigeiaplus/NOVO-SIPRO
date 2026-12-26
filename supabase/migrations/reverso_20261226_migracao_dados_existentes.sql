-- REVERSO da migration 20261226_migracao_dados_existentes_usuarios_pessoas.
-- NÃO executar sem decisão expressa de Henrique.
--
-- Como volta, em português simples:
-- 1. Apaga só os vínculos marcados origem_migracao='20261226_vinculos'
--    e restaura o espelho turma_disciplinas pelos valores anteriores
--    guardados em migracao_registros.
-- 2. Apaga só os usuários marcados origem_migracao='20261226_professores'
--    que ainda não foram ativados (sem conta Auth ligada). Usuário que
--    já ativou acesso depois da migração NÃO é apagado.
-- 3. Apaga só os servidores marcados origem_migracao='20261226_professores'
--    que não ganharam nenhum vínculo/usuário/coordenação criado depois
--    pela tela. Quem foi usado depois fica.
-- 4. Restaura programa_curricular_id e sigla (nome simples) das turmas
--    pelos valores anteriores do mapa, só onde o valor atual ainda é o
--    que a migration colocou. Turma editada depois pela tela não volta.
-- 5. Mantém migracao_registros como histórico do que foi feito.
-- Front: voltar pelo commit anterior (9df2297) se precisar; o banco
-- revertido continua compatível com ele (colunas novas ficam, vazias).

begin;

do $$
declare
  v_escola uuid;
begin
  select id into v_escola from public.escolas where codigo_inep = '31330647';
  if v_escola is null then
    raise exception 'Escola principal (INEP 31330647) não encontrada.';
  end if;

  -- 1) Espelho turma_disciplinas volta ao valor anterior do mapa.
  update public.turma_disciplinas td
     set professor_id = nullif(m.dados_anteriores->>'professor_id', '')::uuid,
         servidor_id = nullif(m.dados_anteriores->>'servidor_id', '')::uuid,
         professor_vinculo_inicio =
           nullif(m.dados_anteriores->>'professor_vinculo_inicio', '')::date,
         professor_vinculo_fim =
           nullif(m.dados_anteriores->>'professor_vinculo_fim', '')::date
    from public.migracao_registros m
   where m.migracao = '20261226_dados_existentes'
     and m.tipo = 'turma_disciplina'
     and m.origem_id = td.id::text
     and exists (
       select 1 from public.vinculos_professor_turma v
        where v.turma_disciplina_id = td.id::text
          and v.origem_migracao = '20261226_vinculos');

  delete from public.vinculos_professor_turma
   where escola_id = v_escola and origem_migracao = '20261226_vinculos';

  -- 2) Usuários da migração ainda sem ativação Auth.
  delete from public.usuarios_acesso ua
   where ua.escola_id = v_escola
     and ua.origem_migracao = '20261226_professores'
     and not exists (
       select 1 from public.perfil_usuario pu
        where pu.user_id = ua.user_id and pu.auth_uid is not null);

  -- 3) Servidores da migração sem uso posterior pela tela.
  delete from public.servidores s
   where s.escola_id = v_escola
     and s.origem_migracao = '20261226_professores'
     and not exists (select 1 from public.usuarios_acesso ua
                      where ua.servidor_id = s.id)
     and not exists (select 1 from public.vinculos_professor_turma v
                      where v.servidor_id = s.id)
     and not exists (select 1 from public.turmas t
                      where t.coordenador_servidor_id = s.id)
     and not exists (select 1 from public.turma_disciplinas td
                      where td.servidor_id = s.id);

  -- 4) Turmas: restaura programa e nome simples anteriores, só onde
  --    o valor atual ainda é o colocado pela migration.
  update public.turmas t
     set programa_curricular_id =
           nullif(m.dados_anteriores->>'programa_curricular_id', ''),
         sigla = nullif(m.dados_anteriores->>'sigla', '')
    from public.migracao_registros m
   where m.migracao = '20261226_dados_existentes'
     and m.tipo = 'turma'
     and m.origem_id = t.id::text
     and t.escola_id = v_escola
     and (t.sigla in ('801', '802', '803', '804', '805')
          or t.sigla is not distinct from nullif(m.dados_anteriores->>'sigla', ''));
end $$;

commit;
