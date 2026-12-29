-- Isolamento entre escolas (Henrique, 2026-12-28): vínculo ativo sem
-- pessoa em Servidores/Usuários da própria escola é materializado sem
-- tirar acesso (Tancredo: 3 vínculos, 1 pessoa). Nada apagado; registros
-- criados ficam em migracao_registros e o reverso apaga só esses.
begin;
with orfaos as (
  select distinct p.user_id, p.escola_id
  from perfil_usuario p
  where p.ativo and p.user_id is not null
    and not exists (select 1 from usuarios_acesso u
      where u.user_id=p.user_id and u.escola_id=p.escola_id)
), dados as (
  select o.user_id,o.escola_id,u.nome,
    nullif(regexp_replace(coalesce(u.cpf,''),'\D','','g'),'') as documento,
    (select array_agg(distinct case when pf.nivel_acesso='professor' then 'Professor(a)'
      when pf.nivel_acesso='diretor' then 'Gestor(a)/Secretário(a)'
      else 'Gestor(a)/Secretário(a)' end)
     from perfil_usuario p join perfil pf on pf.id=p.perfil_id
     where p.user_id=o.user_id and p.escola_id=o.escola_id and p.ativo) as cargos,
    (select array_agg(distinct case when pf.portal='sirede' then 'SIREDE' else 'SIDEGE' end)
     from perfil_usuario p join perfil pf on pf.id=p.perfil_id
     where p.user_id=o.user_id and p.escola_id=o.escola_id and p.ativo
       and pf.portal in ('sirede','sided','avaliacoes')) as sistemas
  from orfaos o join users u on u.id=o.user_id
), existentes as (
  select d.*, s.id as servidor_existente
  from dados d left join servidores s
    on s.escola_id=d.escola_id and d.documento is not null and s.documento=d.documento
), criados as (
  insert into servidores (escola_id,tipo_documento,documento,nome,cargos,situacao,origem_migracao)
  select escola_id,'CPF',case when length(documento)=11 then documento end,
    upper(nome),coalesce(cargos,array['Gestor(a)/Secretário(a)']),'Ativo',
    '20261228_isolamento_escolas'
  from existentes where servidor_existente is null
  returning id,escola_id,documento,nome
), registro_servidores as (
  insert into migracao_registros (migracao,tipo,origem_id,destino_id,escola_id,dados_anteriores)
  select '20261228_isolamento_escolas','servidor_criado',id::text,id::text,escola_id,
    jsonb_build_object('motivo','perfil_usuario ativo sem Servidores/Usuários na escola')
  from criados returning id
), todos as (
  select e.*, coalesce(e.servidor_existente,c.id) as servidor_id
  from existentes e left join criados c
    on c.escola_id=e.escola_id and upper(c.nome)=upper(e.nome)
), usuarios_criados as (
  insert into usuarios_acesso
    (escola_id,servidor_id,user_id,nome,documento,sistemas,situacao,origem_migracao)
  select escola_id,servidor_id,user_id,upper(nome),
    case when length(documento)=11 then documento end,
    coalesce(sistemas,array['SIREDE']),'Ativo','20261228_isolamento_escolas'
  from todos where servidor_id is not null
  returning id,escola_id
)
insert into migracao_registros (migracao,tipo,origem_id,destino_id,escola_id,dados_anteriores)
select '20261228_isolamento_escolas','usuario_criado',id::text,id::text,escola_id,
  jsonb_build_object('motivo','perfil_usuario ativo sem Usuários na escola')
from usuarios_criados;

create unique index if not exists usuarios_acesso_escola_user_unico_idx
  on usuarios_acesso(escola_id,user_id) where user_id is not null;

create or replace function mesma_escola_usuario_acesso() returns trigger
language plpgsql as $$
declare e uuid;
begin
  if new.servidor_id is not null then
    select escola_id into e from servidores where id=new.servidor_id;
    if e is distinct from new.escola_id then
      raise exception 'Servidor de outra escola.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists usuarios_acesso_mesma_escola_trg on usuarios_acesso;
create trigger usuarios_acesso_mesma_escola_trg
before insert or update on usuarios_acesso
for each row execute function mesma_escola_usuario_acesso();

create or replace function mesma_escola_servidor() returns trigger
language plpgsql as $$
declare e uuid;
begin
  if new.professor_legado_id is not null then
    select escola_id into e from professores where id=new.professor_legado_id;
    if e is not null and e is distinct from new.escola_id then
      raise exception 'Professor de outra escola.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists servidores_mesma_escola_trg on servidores;
create trigger servidores_mesma_escola_trg
before insert or update on servidores
for each row execute function mesma_escola_servidor();

create or replace function mesma_escola_perfil_usuario() returns trigger
language plpgsql as $$
declare e uuid;
begin
  if new.professor_id is not null then
    select escola_id into e from professores where id=new.professor_id;
    if e is not null and e is distinct from new.escola_id then
      raise exception 'Professor de outra escola.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists perfil_usuario_mesma_escola_trg on perfil_usuario;
create trigger perfil_usuario_mesma_escola_trg
before insert or update on perfil_usuario
for each row execute function mesma_escola_perfil_usuario();

create or replace function mesma_escola_turma() returns trigger
language plpgsql as $$
declare e uuid;
begin
  if new.programa_curricular_id is not null then
    select escola_id into e from matrizes_curriculares where id=new.programa_curricular_id;
    if e is distinct from new.escola_id then raise exception 'Programa Curricular de outra escola.'; end if;
  end if;
  if new.periodo_letivo_id is not null then
    select escola_id into e from periodos_letivos where id=new.periodo_letivo_id;
    if e is distinct from new.escola_id then raise exception 'Ano letivo de outra escola.'; end if;
  end if;
  if new.coordenador_servidor_id is not null then
    select escola_id into e from servidores where id=new.coordenador_servidor_id;
    if e is distinct from new.escola_id then raise exception 'Coordenador(a) de outra escola.'; end if;
  end if;
  return new;
end $$;
drop trigger if exists turmas_mesma_escola_trg on turmas;
create trigger turmas_mesma_escola_trg
before insert or update on turmas
for each row execute function mesma_escola_turma();

create or replace function mesma_escola_matricula() returns trigger
language plpgsql as $$
declare e uuid;
begin
  if new.turma_id is not null then
    select escola_id into e from turmas where id=new.turma_id;
    if e is distinct from new.escola_id then raise exception 'Turma de outra escola.'; end if;
  end if;
  select escola_id into e from alunos where id=new.aluno_id;
  if e is not null and e is distinct from new.escola_id then
    raise exception 'Aluno de outra escola.';
  end if;
  return new;
end $$;
drop trigger if exists matriculas_mesma_escola_trg on matriculas;
create trigger matriculas_mesma_escola_trg
before insert or update on matriculas
for each row execute function mesma_escola_matricula();

create or replace function mesma_escola_turma_disciplina() returns trigger
language plpgsql as $$
declare escola_turma uuid; e uuid;
begin
  select escola_id into escola_turma from turmas where id=new.turma_id;
  if new.componente_id is not null then
    select escola_id into e from componentes_curriculares where id=new.componente_id;
    if e is distinct from escola_turma then raise exception 'Componente de outra escola.'; end if;
  end if;
  if new.servidor_id is not null then
    select escola_id into e from servidores where id=new.servidor_id;
    if e is distinct from escola_turma then raise exception 'Professor(a) de outra escola.'; end if;
  end if;
  if new.professor_id is not null then
    select escola_id into e from professores where id=new.professor_id;
    if e is not null and e is distinct from escola_turma then
      raise exception 'Professor de outra escola.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists turma_disciplinas_mesma_escola_trg on turma_disciplinas;
create trigger turma_disciplinas_mesma_escola_trg
before insert or update on turma_disciplinas
for each row execute function mesma_escola_turma_disciplina();
commit;
