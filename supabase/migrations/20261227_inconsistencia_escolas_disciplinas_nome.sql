-- Correção inconsistência entre escolas (aprovada por Henrique 2026-12-27):
-- Tancredo não criou 2026; conjunto modelo (per-2026, div-1t/2t/3t, par-01,
-- matriz-fundamental, comp-matriz-fundamental-*) não pertence a escola nenhuma,
-- sem uso real (0 turmas/aulas/notas). Backup completo em migracao_registros
-- antes de remover; reverso em reverso_20261227_inconsistencia_escolas.sql.
begin;
insert into migracao_registros (migracao,tipo,origem_id,escola_id,dados_anteriores)
select '20261227_inconsistencia_escolas','periodos_letivos',id,escola_id,to_jsonb(p) from periodos_letivos p where id='per-2026';
insert into migracao_registros (migracao,tipo,origem_id,escola_id,dados_anteriores)
select '20261227_inconsistencia_escolas','divisoes',id,escola_id,to_jsonb(d) from divisoes d where id in ('div-1t','div-2t','div-3t');
insert into migracao_registros (migracao,tipo,origem_id,escola_id,dados_anteriores)
select '20261227_inconsistencia_escolas','parametros',id,escola_id,to_jsonb(p) from parametros p where id='par-01';
insert into migracao_registros (migracao,tipo,origem_id,escola_id,dados_anteriores)
select '20261227_inconsistencia_escolas','parametro_divisoes',id,null,to_jsonb(pd) from parametro_divisoes pd where parametro_id='par-01';
insert into migracao_registros (migracao,tipo,origem_id,escola_id,dados_anteriores)
select '20261227_inconsistencia_escolas','matrizes_curriculares',id,escola_id,to_jsonb(m) from matrizes_curriculares m where id='matriz-fundamental';
insert into migracao_registros (migracao,tipo,origem_id,escola_id,dados_anteriores)
select '20261227_inconsistencia_escolas','componentes_curriculares',id,escola_id,to_jsonb(c) from componentes_curriculares c where matriz_id='matriz-fundamental';
delete from componentes_curriculares where matriz_id='matriz-fundamental';
delete from matrizes_curriculares where id='matriz-fundamental';
delete from parametro_divisoes where parametro_id='par-01';
delete from parametros where id='par-01';
delete from divisoes where id in ('div-1t','div-2t','div-3t');
delete from periodos_letivos where id='per-2026';
-- Componente herda a escola do programa.
update componentes_curriculares c set escola_id=m.escola_id
from matrizes_curriculares m where m.id=c.matriz_id and c.escola_id is distinct from m.escola_id;
alter table parametros alter column escola_id set not null;
create unique index if not exists periodos_letivos_escola_ano_unico
  on periodos_letivos(escola_id,ano_administrativo) where escola_id is not null;
create unique index if not exists componentes_programa_nome_unico
  on componentes_curriculares(matriz_id, lower(btrim(disciplina_nome)));
-- Disciplina pelo NOME: nome novo não duplica (normalizado); antigos I/II ficam.
create or replace function disciplinas_nome_unico() returns trigger language plpgsql as $$
begin
  if exists (select 1 from disciplinas d where d.id<>new.id
    and lower(regexp_replace(translate(d.nome,'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ','AAAAAEEEEIIIIOOOOOUUUUCN'),'[^a-zA-Z0-9]','','g'))
      = lower(regexp_replace(translate(new.nome,'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ','AAAAAEEEEIIIIOOOOOUUUUCN'),'[^a-zA-Z0-9]','','g')))
  then raise exception 'Já existe disciplina com este nome: %', new.nome; end if;
  return new;
end $$;
drop trigger if exists disciplinas_nome_unico_trg on disciplinas;
create trigger disciplinas_nome_unico_trg before insert or update of nome on disciplinas
  for each row execute function disciplinas_nome_unico();
-- Mesma escola entre vínculos.
create or replace function mesma_escola_programa() returns trigger language plpgsql as $$
declare e uuid;
begin
  if new.periodo_letivo_id is not null then
    select escola_id into e from periodos_letivos where id=new.periodo_letivo_id;
    if e is distinct from new.escola_id then raise exception 'Ano letivo de outra escola.'; end if;
  end if;
  if new.parametro_id is not null then
    select escola_id into e from parametros where id=new.parametro_id;
    if e is distinct from new.escola_id then raise exception 'Parâmetro de outra escola.'; end if;
  end if;
  return new;
end $$;
drop trigger if exists matrizes_mesma_escola_trg on matrizes_curriculares;
create trigger matrizes_mesma_escola_trg before insert or update on matrizes_curriculares
  for each row execute function mesma_escola_programa();
create or replace function mesma_escola_periodo() returns trigger language plpgsql as $$
declare e uuid;
begin
  if new.periodo_letivo_id is not null and new.escola_id is not null then
    select escola_id into e from periodos_letivos where id=new.periodo_letivo_id;
    if e is distinct from new.escola_id then raise exception 'Ano letivo de outra escola.'; end if;
  end if;
  return new;
end $$;
drop trigger if exists divisoes_mesma_escola_trg on divisoes;
create trigger divisoes_mesma_escola_trg before insert or update on divisoes
  for each row execute function mesma_escola_periodo();
drop trigger if exists parametros_mesma_escola_trg on parametros;
create trigger parametros_mesma_escola_trg before insert or update on parametros
  for each row execute function mesma_escola_periodo();
create or replace function mesma_escola_componente() returns trigger language plpgsql as $$
declare e uuid;
begin
  select escola_id into e from matrizes_curriculares where id=new.matriz_id;
  if e is null then raise exception 'Programa Curricular não encontrado.'; end if;
  new.escola_id := e;
  return new;
end $$;
drop trigger if exists componentes_mesma_escola_trg on componentes_curriculares;
create trigger componentes_mesma_escola_trg before insert or update on componentes_curriculares
  for each row execute function mesma_escola_componente();
commit;
