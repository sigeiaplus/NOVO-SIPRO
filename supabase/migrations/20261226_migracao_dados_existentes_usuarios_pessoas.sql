-- Migração dos dados existentes da escola principal + usuários
-- vinculados a pessoas (Servidores) e ao SIGEIA-AUTH.
-- Aprovada por Henrique em 2026-12-26.
--
-- Reverso seguro: antes de alterar, esta migration registra em
-- `migracao_registros` o mapa origem -> destino e os valores
-- anteriores das 5 turmas e dos espelhos turma_disciplinas.
-- É idempotente (rodar de novo não duplica). O script de reverso
-- fica em supabase/migrations/reverso_20261226_migracao_dados_existentes.sql
-- e NÃO é executado aqui: ele apaga só registros marcados com
-- origem_migracao desta migration e restaura programa/nome simples
-- anteriores, sem tocar dado criado depois pela tela.
-- Nada é apagado nesta migration; CPF/e-mail/data não são inventados.

begin;

-- ---------------------------------------------------------------------
-- Mapa da migração (origem -> destino + valores anteriores), fechado.
-- ---------------------------------------------------------------------
create table if not exists public.migracao_registros (
  id uuid primary key default gen_random_uuid(),
  migracao text not null,
  tipo text not null,
  origem_id text not null,
  destino_id text,
  escola_id uuid references public.escolas(id) on delete restrict,
  dados_anteriores jsonb not null default '{}'::jsonb,
  criado_em timestamptz not null default now(),
  constraint migracao_registros_unico unique (migracao, tipo, origem_id)
);
alter table public.migracao_registros enable row level security;
revoke all on public.migracao_registros from anon, authenticated;

-- ---------------------------------------------------------------------
-- Pessoa sem CPF fica pendente: documento passa a poder ficar vazio
-- em Servidores e Usuários. Com documento, continua único por escola.
-- ---------------------------------------------------------------------
alter table public.servidores
  add column if not exists origem_migracao text,
  add column if not exists professor_legado_id uuid
    references public.professores(id) on delete set null;
alter table public.servidores alter column documento drop not null;
alter table public.servidores drop constraint if exists servidores_documento_check;
alter table public.servidores add constraint servidores_documento_check
  check (documento is null or documento ~ '^[0-9]{11}$' or documento ~ '^[0-9]{14}$');
alter table public.servidores drop constraint if exists servidores_documento_unico_escola;
create unique index if not exists servidores_documento_unico_escola_idx
  on public.servidores (escola_id, documento) where documento is not null;
create unique index if not exists servidores_professor_legado_idx
  on public.servidores (professor_legado_id) where professor_legado_id is not null;

alter table public.usuarios_acesso
  add column if not exists origem_migracao text;
alter table public.usuarios_acesso alter column documento drop not null;
alter table public.usuarios_acesso drop constraint if exists usuarios_acesso_documento_check;
alter table public.usuarios_acesso add constraint usuarios_acesso_documento_check
  check (documento is null or documento ~ '^[0-9]{11}$' or documento ~ '^[0-9]{14}$');
alter table public.usuarios_acesso drop constraint if exists usuarios_acesso_documento_unico_escola;
create unique index if not exists usuarios_acesso_documento_unico_escola_idx
  on public.usuarios_acesso (escola_id, documento) where documento is not null;
create unique index if not exists usuarios_acesso_servidor_unico_idx
  on public.usuarios_acesso (escola_id, servidor_id) where servidor_id is not null;

alter table public.vinculos_professor_turma
  add column if not exists origem_migracao text;
create unique index if not exists vinculos_migracao_turma_disciplina_idx
  on public.vinculos_professor_turma (turma_disciplina_id)
  where origem_migracao is not null and turma_disciplina_id is not null;

-- ---------------------------------------------------------------------
-- Dados existentes da escola principal (INEP 31330647), ano 2026.
-- ---------------------------------------------------------------------
do $$
declare
  v_escola uuid;
  v_periodo text;
  v_programa text;
  v_inicio date;
  v_fim date;
begin
  select id into v_escola from public.escolas where codigo_inep = '31330647';
  if v_escola is null then
    raise exception 'Escola principal (INEP 31330647) não encontrada.';
  end if;

  select id, data_inicial, data_final into v_periodo, v_inicio, v_fim
    from public.periodos_letivos
   where escola_id = v_escola and ano_administrativo = 2026
   order by criado_em limit 1;

  select id into v_programa
    from public.matrizes_curriculares
   where escola_id = v_escola and periodo_letivo_id = v_periodo
   order by criado_em limit 1;

  -- 1) Mapa com valores anteriores das turmas (primeira vez vence).
  insert into public.migracao_registros
    (migracao, tipo, origem_id, destino_id, escola_id, dados_anteriores)
  select '20261226_dados_existentes', 'turma', t.id::text, t.id::text, v_escola,
         jsonb_build_object(
           'programa_curricular_id', t.programa_curricular_id,
           'sigla', t.sigla,
           'nome', t.nome)
    from public.turmas t
   where t.escola_id = v_escola and t.periodo_letivo_id = v_periodo
  on conflict (migracao, tipo, origem_id) do nothing;

  -- 2) Turmas ligadas ao Programa Curricular + nome simples 801-805
  --    pela ordem que já existe no nome. Só preenche o que está vazio:
  --    dado alterado depois pela tela nunca é sobrescrito.
  update public.turmas t
     set programa_curricular_id = coalesce(t.programa_curricular_id, v_programa),
         sigla = coalesce(
           nullif(btrim(coalesce(t.sigla, '')), ''),
           case when t.nome ~ '[1-9]\s*$'
                then '80' || substring(t.nome from '([1-9])\s*$') end)
   where t.escola_id = v_escola and t.periodo_letivo_id = v_periodo;

  -- 3) Professores antigos viram pessoas em Servidores, cargo
  --    Professor(a). Só 1 tem CPF; os demais ficam CPF pendente.
  insert into public.servidores
    (escola_id, tipo_documento, documento, nome, cargos, vinculo_tipo,
     situacao, origem_migracao, professor_legado_id)
  select v_escola, 'CPF',
         case when length(regexp_replace(coalesce(p.cpf, ''), '\D', '', 'g')) = 11
              then regexp_replace(p.cpf, '\D', '', 'g') end,
         upper(btrim(p.nome)),
         array['Professor(a)'],
         case when p.vinculo in ('Contratado', 'Substituto', 'Efetivo')
              then p.vinculo end,
         'Ativo', '20261226_professores', p.id
    from public.professores p
   where p.escola_id = v_escola
  on conflict (professor_legado_id) where professor_legado_id is not null
  do nothing;

  insert into public.migracao_registros
    (migracao, tipo, origem_id, destino_id, escola_id, dados_anteriores)
  select '20261226_dados_existentes', 'professor_servidor',
         s.professor_legado_id::text, s.id::text, v_escola, '{}'::jsonb
    from public.servidores s
   where s.escola_id = v_escola
     and s.origem_migracao = '20261226_professores'
  on conflict (migracao, tipo, origem_id) do nothing;

  -- 4) Usuário de cada pessoa: sem CPF fica pendente (sem login, sem
  --    perfil_usuario, sem Auth). Com CPF casa o usuário antigo pelo
  --    CPF e preserva os sistemas dos perfis que já existem.
  insert into public.usuarios_acesso
    (escola_id, servidor_id, user_id, nome, documento, sistemas,
     situacao, origem_migracao)
  select v_escola, s.id, u.id, s.nome, s.documento,
         case when exists (
                select 1 from public.perfil_usuario pu
                  join public.perfil pf on pf.id = pu.perfil_id
                 where pu.user_id = u.id and pu.ativo and pf.portal = 'sirede')
              then array['SIREDE', 'SIDEGE'] else array['SIDEGE'] end,
         'Ativo', '20261226_professores'
    from public.servidores s
    left join public.users u
      on s.documento is not null
     and regexp_replace(coalesce(u.cpf, ''), '\D', '', 'g') = s.documento
   where s.escola_id = v_escola
     and s.origem_migracao = '20261226_professores'
  on conflict (escola_id, servidor_id) where servidor_id is not null
  do nothing;

  insert into public.migracao_registros
    (migracao, tipo, origem_id, destino_id, escola_id, dados_anteriores)
  select '20261226_dados_existentes', 'servidor_usuario',
         ua.servidor_id::text, ua.id::text, v_escola, '{}'::jsonb
    from public.usuarios_acesso ua
   where ua.escola_id = v_escola
     and ua.origem_migracao = '20261226_professores'
  on conflict (migracao, tipo, origem_id) do nothing;

  -- 5) Mapa dos espelhos turma_disciplinas antes de mexer neles.
  insert into public.migracao_registros
    (migracao, tipo, origem_id, destino_id, escola_id, dados_anteriores)
  select '20261226_dados_existentes', 'turma_disciplina', td.id::text,
         td.id::text, v_escola,
         jsonb_build_object(
           'professor_id', td.professor_id,
           'servidor_id', td.servidor_id,
           'professor_vinculo_inicio', td.professor_vinculo_inicio,
           'professor_vinculo_fim', td.professor_vinculo_fim)
    from public.turma_disciplinas td
    join public.turmas t on t.id::text = td.turma_id::text
   where t.escola_id = v_escola and t.periodo_letivo_id = v_periodo
  on conflict (migracao, tipo, origem_id) do nothing;

  -- 6) Vínculos antigos (45) para a tabela nova, início/fim do ano
  --    letivo 2026, já como histórico encerrado.
  insert into public.vinculos_professor_turma
    (escola_id, periodo_letivo_id, turma_id, turma_disciplina_id,
     componente_id, disciplina_id, servidor_id, professor_id,
     data_inicio, data_fim, encerrado_em, justificativa_encerramento,
     encerrado_por_nome, origem_migracao)
  select v_escola, v_periodo, td.turma_id::text, td.id::text,
         td.componente_id::text, td.disciplina_id::text, s.id,
         td.professor_id::text, v_inicio, v_fim,
         (v_fim::timestamp at time zone 'America/Sao_Paulo'),
         'Migração dos vínculos existentes do ano letivo de 2026.',
         'Migração 2026', '20261226_vinculos'
    from public.turma_disciplinas td
    join public.turmas t on t.id::text = td.turma_id::text
    join public.servidores s on s.professor_legado_id = td.professor_id
   where t.escola_id = v_escola and t.periodo_letivo_id = v_periodo
     and td.professor_id is not null
  on conflict (turma_disciplina_id)
    where origem_migracao is not null and turma_disciplina_id is not null
  do nothing;

  insert into public.migracao_registros
    (migracao, tipo, origem_id, destino_id, escola_id, dados_anteriores)
  select '20261226_dados_existentes', 'turma_disciplina_vinculo',
         v.turma_disciplina_id, v.id::text, v_escola, '{}'::jsonb
    from public.vinculos_professor_turma v
   where v.escola_id = v_escola and v.origem_migracao = '20261226_vinculos'
  on conflict (migracao, tipo, origem_id) do nothing;

  -- 7) Espelho vigente acompanha: período já terminou, então a turma
  --    some para o professor sem apagar o histórico. O valor anterior
  --    do espelho está no mapa (passo 5) para o reverso restaurar.
  update public.turma_disciplinas td
     set servidor_id = v.servidor_id,
         professor_vinculo_inicio = v.data_inicio,
         professor_vinculo_fim = v.data_fim
    from public.vinculos_professor_turma v
   where v.turma_disciplina_id = td.id::text
     and v.origem_migracao = '20261226_vinculos';

  perform public.sincronizar_vinculos_professores();
end $$;

commit;
