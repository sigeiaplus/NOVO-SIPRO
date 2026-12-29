-- Disciplina nasce limpa (Henrique 2026-12-28): nome cadastrado, sem
-- Fundamental I/II. Vínculo só pelo nome limpo; duplicadas pelo mesmo nome
-- são fundidas na canônica, referências reapontadas, backup em
-- migracao_registros e reverso guardado (não executado).
begin;

create or replace function nome_limpo_disciplina(p text) returns text language sql immutable as $$
  select btrim(regexp_replace(
    regexp_replace(coalesce(p,''),
      '\s*\(\s*(ensino\s+)?fundamental\s*(i|ii|1|2)\s*\)\s*$', '', 'i'),
    '\s*[-–—/]\s*(ensino\s+)?fundamental\s*(i|ii|1|2)\s*$', '', 'i'))
$$;
create or replace function chave_nome_disciplina(p text) returns text language sql immutable as $$
  select lower(regexp_replace(translate(nome_limpo_disciplina(p),
    'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑáàâãäéèêëíìîïóòôõöúùûüçñ',
    'AAAAAEEEEIIIIOOOOOUUUUCNAAAAAEEEEIIIIOOOOOUUUUCN'),'[^a-zA-Z0-9]','','g'))
$$;

create temp table mapa_disciplinas on commit drop as
with refs as (
  select disciplina_id id, count(*) n from (
    select disciplina_id from componentes_curriculares
    union all select disciplina_id from turma_disciplinas
    union all select disciplina_id from totais_disciplina_trimestre
    union all select disciplina_id from plano_docs
    union all select disciplina_id from reclassificacoes_frequencia
    union all select disciplina_id from recuperacoes
    union all select disciplina_id from resultados_disciplina
  ) r where disciplina_id is not null group by 1
), ranked as (
  select d.id, chave_nome_disciplina(d.nome) chave,
    first_value(d.id) over (partition by chave_nome_disciplina(d.nome)
      order by coalesce(r.n,0) desc,
        case when d.nivel ilike '%fundamental ii%' then 0 else 1 end,
        d.ordem, d.id) canonica
  from disciplinas d left join refs r on r.id=d.id
)
select id, canonica from ranked;

-- Backup completo das disciplinas e de toda referência que vai mudar.
insert into migracao_registros (migracao,tipo,origem_id,destino_id,dados_anteriores)
select '20261228_disciplinas_nome_limpo','disciplinas',d.id::text,m.canonica::text,to_jsonb(d)
from disciplinas d join mapa_disciplinas m on m.id=d.id
where not exists (select 1 from migracao_registros x
  where x.migracao='20261228_disciplinas_nome_limpo' and x.tipo='disciplinas' and x.origem_id=d.id::text);

insert into migracao_registros (migracao,tipo,origem_id,destino_id,dados_anteriores)
select '20261228_disciplinas_nome_limpo','ref:componentes_curriculares',c.id,m.canonica::text,jsonb_build_object('disciplina_id',c.disciplina_id,'disciplina_nome',c.disciplina_nome)
from componentes_curriculares c join mapa_disciplinas m on m.id=c.disciplina_id where m.id<>m.canonica
   or c.disciplina_nome<>nome_limpo_disciplina(c.disciplina_nome);
insert into migracao_registros (migracao,tipo,origem_id,destino_id,dados_anteriores)
select '20261228_disciplinas_nome_limpo','ref:turma_disciplinas',t.id::text,m.canonica::text,jsonb_build_object('disciplina_id',t.disciplina_id)
from turma_disciplinas t join mapa_disciplinas m on m.id=t.disciplina_id where m.id<>m.canonica;
insert into migracao_registros (migracao,tipo,origem_id,destino_id,dados_anteriores)
select '20261228_disciplinas_nome_limpo','ref:totais_disciplina_trimestre',t.id::text,m.canonica::text,jsonb_build_object('disciplina_id',t.disciplina_id)
from totais_disciplina_trimestre t join mapa_disciplinas m on m.id=t.disciplina_id where m.id<>m.canonica;
insert into migracao_registros (migracao,tipo,origem_id,destino_id,dados_anteriores)
select '20261228_disciplinas_nome_limpo','ref:plano_docs',t.id::text,m.canonica::text,jsonb_build_object('disciplina_id',t.disciplina_id)
from plano_docs t join mapa_disciplinas m on m.id=t.disciplina_id where m.id<>m.canonica;
insert into migracao_registros (migracao,tipo,origem_id,destino_id,dados_anteriores)
select '20261228_disciplinas_nome_limpo','ref:reclassificacoes_frequencia',t.id::text,m.canonica::text,jsonb_build_object('disciplina_id',t.disciplina_id)
from reclassificacoes_frequencia t join mapa_disciplinas m on m.id=t.disciplina_id where m.id<>m.canonica;
insert into migracao_registros (migracao,tipo,origem_id,destino_id,dados_anteriores)
select '20261228_disciplinas_nome_limpo','ref:recuperacoes',t.id::text,m.canonica::text,jsonb_build_object('disciplina_id',t.disciplina_id)
from recuperacoes t join mapa_disciplinas m on m.id=t.disciplina_id where m.id<>m.canonica;
insert into migracao_registros (migracao,tipo,origem_id,destino_id,dados_anteriores)
select '20261228_disciplinas_nome_limpo','ref:resultados_disciplina',t.id::text,m.canonica::text,jsonb_build_object('disciplina_id',t.disciplina_id)
from resultados_disciplina t join mapa_disciplinas m on m.id=t.disciplina_id where m.id<>m.canonica;
insert into migracao_registros (migracao,tipo,origem_id,destino_id,dados_anteriores)
select '20261228_disciplinas_nome_limpo','ref:vinculos_professor_turma',t.id::text,m.canonica::text,jsonb_build_object('disciplina_id',t.disciplina_id)
from vinculos_professor_turma t join mapa_disciplinas m on m.id::text=t.disciplina_id where m.id<>m.canonica;

-- Turma com a mesma disciplina em I e II: fica uma turma_disciplina só.
create temp table mapa_td on commit drop as
with ranked as (
  select td.id, td.turma_id, m.canonica,
    first_value(td.id) over (partition by td.turma_id, m.canonica
      order by (select count(*) from aulas a where a.turma_disciplina_id=td.id)
             + (select count(*) from notas_confirmadas n where n.turma_disciplina_id=td.id)
             + (select count(*) from horarios h where h.turma_disciplina_id=td.id) desc,
        td.id) keeper
  from turma_disciplinas td join mapa_disciplinas m on m.id=td.disciplina_id
)
select id, keeper from ranked where id<>keeper;

insert into migracao_registros (migracao,tipo,origem_id,destino_id,dados_anteriores)
select '20261228_disciplinas_nome_limpo','turma_disciplinas_removida',td.id::text,mp.keeper::text,to_jsonb(td)
from turma_disciplinas td join mapa_td mp on mp.id=td.id;

do $$
declare t text;
begin
  foreach t in array array['aulas','avaliacoes','faltas_pendentes','habilidades_planejamento','horarios','metas_aulas','notas','notas_confirmadas','ocorrencias','reclassificacoes_frequencia','recuperacoes','resultados_disciplina','totais_disciplina_trimestre','trimestres_fechados']
  loop
    execute format('insert into migracao_registros (migracao,tipo,origem_id,destino_id,dados_anteriores) select ''20261228_disciplinas_nome_limpo'',''ref_td:%s'',x.id::text,mp.keeper::text,jsonb_build_object(''turma_disciplina_id'',x.turma_disciplina_id) from %I x join mapa_td mp on mp.id=x.turma_disciplina_id',t,t);
    execute format('update %I x set turma_disciplina_id=mp.keeper from mapa_td mp where mp.id=x.turma_disciplina_id',t);
  end loop;
end $$;
insert into migracao_registros (migracao,tipo,origem_id,destino_id,dados_anteriores)
select '20261228_disciplinas_nome_limpo','ref_td:vinculos_professor_turma',x.id::text,mp.keeper::text,jsonb_build_object('turma_disciplina_id',x.turma_disciplina_id)
from vinculos_professor_turma x join mapa_td mp on mp.id::text=x.turma_disciplina_id;
update vinculos_professor_turma x set turma_disciplina_id=mp.keeper::text
from mapa_td mp where mp.id::text=x.turma_disciplina_id;
delete from turma_disciplinas td using mapa_td mp where mp.id=td.id;

-- Reaponta toda referência para a disciplina canônica do nome limpo.
update componentes_curriculares c set disciplina_id=m.canonica,
  disciplina_nome=nome_limpo_disciplina(c.disciplina_nome)
from mapa_disciplinas m where m.id=c.disciplina_id and m.id<>m.canonica;
update componentes_curriculares set disciplina_nome=nome_limpo_disciplina(disciplina_nome)
where disciplina_nome<>nome_limpo_disciplina(disciplina_nome);
update turma_disciplinas t set disciplina_id=m.canonica from mapa_disciplinas m where m.id=t.disciplina_id and m.id<>m.canonica;
update totais_disciplina_trimestre t set disciplina_id=m.canonica from mapa_disciplinas m where m.id=t.disciplina_id and m.id<>m.canonica;
update plano_docs t set disciplina_id=m.canonica from mapa_disciplinas m where m.id=t.disciplina_id and m.id<>m.canonica;
update reclassificacoes_frequencia t set disciplina_id=m.canonica from mapa_disciplinas m where m.id=t.disciplina_id and m.id<>m.canonica;
update recuperacoes t set disciplina_id=m.canonica from mapa_disciplinas m where m.id=t.disciplina_id and m.id<>m.canonica;
update resultados_disciplina t set disciplina_id=m.canonica from mapa_disciplinas m where m.id=t.disciplina_id and m.id<>m.canonica;
update vinculos_professor_turma t set disciplina_id=m.canonica::text from mapa_disciplinas m where m.id::text=t.disciplina_id and m.id<>m.canonica;

delete from disciplinas d using mapa_disciplinas m where m.id=d.id and m.id<>m.canonica;
update disciplinas set nome=nome_limpo_disciplina(nome), nivel='Geral';

-- Daqui pra frente disciplina nasce limpa: sem Fundamental I/II no nome nem no nível.
create or replace function disciplinas_nome_unico() returns trigger language plpgsql as $$
begin
  new.nome := nome_limpo_disciplina(new.nome);
  new.nivel := 'Geral';
  if exists (select 1 from disciplinas d where d.id<>new.id
    and chave_nome_disciplina(d.nome)=chave_nome_disciplina(new.nome))
  then raise exception 'Já existe disciplina com este nome: %', new.nome; end if;
  return new;
end $$;
drop trigger if exists disciplinas_nome_unico_trg on disciplinas;
create trigger disciplinas_nome_unico_trg before insert or update of nome, nivel on disciplinas
  for each row execute function disciplinas_nome_unico();

commit;
