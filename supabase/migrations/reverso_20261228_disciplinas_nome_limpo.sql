-- Reverso de 20261228_disciplinas_nome_limpo (guardado, NÃO executado).
-- Restaura disciplinas removidas, referências e turma_disciplinas fundidas
-- a partir do backup em migracao_registros.
begin;
drop trigger if exists disciplinas_nome_unico_trg on disciplinas;
-- Recria disciplinas removidas na fusão.
insert into disciplinas (id,nome,nivel,ordem)
select (dados_anteriores->>'id')::uuid, dados_anteriores->>'nome',
       dados_anteriores->>'nivel', (dados_anteriores->>'ordem')::int
from migracao_registros
where migracao='20261228_disciplinas_nome_limpo' and tipo='disciplinas'
on conflict (id) do update set nome=excluded.nome, nivel=excluded.nivel, ordem=excluded.ordem;
-- Recria turma_disciplinas fundidas.
insert into turma_disciplinas
select * from jsonb_populate_recordset(null::turma_disciplinas,
  (select coalesce(jsonb_agg(dados_anteriores),'[]'::jsonb) from migracao_registros
   where migracao='20261228_disciplinas_nome_limpo' and tipo='turma_disciplinas_removida'))
on conflict (id) do nothing;
-- Restaura referências de turma_disciplina_id.
do $$
declare t text;
begin
  foreach t in array array['aulas','avaliacoes','faltas_pendentes','habilidades_planejamento','horarios','metas_aulas','notas','notas_confirmadas','ocorrencias','reclassificacoes_frequencia','recuperacoes','resultados_disciplina','totais_disciplina_trimestre','trimestres_fechados']
  loop
    execute format('update %I x set turma_disciplina_id=(r.dados_anteriores->>''turma_disciplina_id'')::uuid from migracao_registros r where r.migracao=''20261228_disciplinas_nome_limpo'' and r.tipo=''ref_td:%s'' and r.origem_id=x.id::text',t,t);
  end loop;
end $$;
update vinculos_professor_turma x set turma_disciplina_id=r.dados_anteriores->>'turma_disciplina_id'
from migracao_registros r where r.migracao='20261228_disciplinas_nome_limpo'
  and r.tipo='ref_td:vinculos_professor_turma' and r.origem_id=x.id::text;
-- Restaura referências de disciplina_id.
update componentes_curriculares x set disciplina_id=(r.dados_anteriores->>'disciplina_id')::uuid,
  disciplina_nome=coalesce(r.dados_anteriores->>'disciplina_nome',x.disciplina_nome)
from migracao_registros r where r.migracao='20261228_disciplinas_nome_limpo'
  and r.tipo='ref:componentes_curriculares' and r.origem_id=x.id;
do $$
declare t text;
begin
  foreach t in array array['turma_disciplinas','totais_disciplina_trimestre','plano_docs','reclassificacoes_frequencia','recuperacoes','resultados_disciplina']
  loop
    execute format('update %I x set disciplina_id=(r.dados_anteriores->>''disciplina_id'')::uuid from migracao_registros r where r.migracao=''20261228_disciplinas_nome_limpo'' and r.tipo=''ref:%s'' and r.origem_id=x.id::text',t,t);
  end loop;
end $$;
update vinculos_professor_turma x set disciplina_id=r.dados_anteriores->>'disciplina_id'
from migracao_registros r where r.migracao='20261228_disciplinas_nome_limpo'
  and r.tipo='ref:vinculos_professor_turma' and r.origem_id=x.id::text;
-- Volta a trava antiga (só nome único, sem limpar nível).
create or replace function disciplinas_nome_unico() returns trigger language plpgsql as $$
begin
  if exists (select 1 from disciplinas d where d.id<>new.id
    and chave_nome_disciplina(d.nome)=chave_nome_disciplina(new.nome))
  then raise exception 'Já existe disciplina com este nome: %', new.nome; end if;
  return new;
end $$;
create trigger disciplinas_nome_unico_trg before insert or update of nome on disciplinas
  for each row execute function disciplinas_nome_unico();
commit;
