-- Turmas (INEP/Educacenso 2026), Servidores e Usuários do SIREDE.
-- Aprovada por Henrique em 2026-12-26 para aplicar junto do pacote.
-- Nada é apagado. Tabelas novas ficam fechadas (RLS, 0 policies);
-- leitura/escrita só pela Edge Function admin-servidores-usuarios,
-- que confere sessão, papel e escola no servidor.

begin;

-- ---------------------------------------------------------------------
-- Turmas: campos do Questionário de Turma 2026 + campos do SIREDE.
-- Nome formado na tela após etapa, tipo de ensino, série e turno;
-- ordem é texto curto final (1, 2, A, B...), ex.: "8º EF AF REGN A".
-- ---------------------------------------------------------------------
alter table public.turmas
  add column if not exists descricao text,
  add column if not exists programa_curricular_id text
    references public.matrizes_curriculares(id),
  add column if not exists calendario_letivo_id text,
  add column if not exists numero_maximo_alunos integer
    check (numero_maximo_alunos is null or numero_maximo_alunos > 0),
  add column if not exists mediacao_didatico_pedagogica text
    check (mediacao_didatico_pedagogica is null or mediacao_didatico_pedagogica in
      ('Presencial', 'Semipresencial', 'Educação a distância – EaD')),
  add column if not exists educacao_especial boolean not null default false,
  add column if not exists educacao_bilingue_surdos boolean not null default false,
  add column if not exists formacao_alternancia boolean not null default false,
  add column if not exists endereco_tipo text not null default 'escola'
    check (endereco_tipo in ('escola', 'outro')),
  add column if not exists endereco jsonb not null default '{}'::jsonb,
  add column if not exists local_funcionamento_diferenciado text,
  add column if not exists mesmo_horario_todos_dias boolean not null default true,
  add column if not exists dias_semana integer[] not null default '{}',
  add column if not exists horarios_funcionamento jsonb not null default '[]'::jsonb,
  add column if not exists carga_horaria_semanal_minutos integer not null default 0
    check (carga_horaria_semanal_minutos >= 0),
  add column if not exists tipo_turma_inep text,
  add column if not exists etapa_agregada text,
  add column if not exists etapa_ensino_inep text,
  add column if not exists forma_organizacao text,
  add column if not exists organizacao_curricular text[] not null default '{}',
  add column if not exists itinerario_areas text[] not null default '{}',
  add column if not exists itinerario_tipo_curso text,
  add column if not exists eixo_tecnologico_codigo text,
  add column if not exists eixo_tecnologico_nome text,
  add column if not exists curso_tecnico_codigo text,
  add column if not exists curso_tecnico_nome text,
  add column if not exists carga_horaria_total_curso integer
    check (carga_horaria_total_curso is null or carga_horaria_total_curso >= 0),
  add column if not exists componentes_bncc integer[] not null default '{}',
  add column if not exists atividades_complementares jsonb not null default '[]'::jsonb,
  add column if not exists serie_sigla text,
  add column if not exists etapa_sigla text,
  add column if not exists tipo_ensino_sigla text,
  add column if not exists ordem_turma text
    check (ordem_turma is null or char_length(btrim(ordem_turma)) between 1 and 20),
  add column if not exists status text not null default 'Ativo';

comment on column public.turmas.programa_curricular_id is
  'Programa Curricular da turma; parâmetros, períodos, componentes e carga vêm dele.';
comment on column public.turmas.calendario_letivo_id is
  'Calendário letivo da turma; tela de calendários é etapa futura.';
comment on column public.turmas.componentes_bncc is
  'Códigos dos componentes curriculares BNCC do Censo Escolar 2026.';

create index if not exists turmas_escola_ano_nome_idx
  on public.turmas (escola_id, periodo_letivo_id, nome);

-- Nome único por escola + ano letivo. Se já houver duplicidade antiga,
-- a migration para aqui sem apagar/renomear nada: conferir antes com
--   select escola_id, periodo_letivo_id, upper(nome), count(*)
--     from public.turmas group by 1,2,3 having count(*) > 1;
create unique index if not exists turmas_nome_unico_escola_ano_idx
  on public.turmas (escola_id, periodo_letivo_id, upper(nome))
  where periodo_letivo_id is not null;

-- ---------------------------------------------------------------------
-- Servidores: secretários, professores e demais cargos da escola.
-- Pessoa física (CPF) ou jurídica (CNPJ, com sócio/administrador).
-- ---------------------------------------------------------------------
create table if not exists public.servidores (
  id uuid primary key default gen_random_uuid(),
  escola_id uuid not null references public.escolas(id) on delete restrict,
  tipo_documento text not null check (tipo_documento in ('CPF', 'CNPJ')),
  documento text not null check (documento ~ '^[0-9]{11}$' or documento ~ '^[0-9]{14}$'),
  nome text not null,
  data_nascimento date,
  naturalidade text,
  estado_civil text,
  nome_fantasia text,
  data_abertura date,
  situacao_cnpj text,
  socio_administrador jsonb not null default '{}'::jsonb,
  endereco jsonb not null default '{}'::jsonb,
  cargos text[] not null default '{}',
  turnos text[] not null default '{}',
  email text,
  telefone1 text,
  telefone2 text,
  formacao text,
  formacao_tipo text,
  vinculo_tipo text check (vinculo_tipo is null or vinculo_tipo in
    ('Contratado', 'Substituto', 'Efetivo')),
  situacao text not null default 'Ativo' check (situacao in
    ('Ativo', 'Inativo temporariamente', 'Inativo')),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint servidores_documento_unico_escola unique (escola_id, documento)
);

create index if not exists servidores_escola_nome_idx
  on public.servidores (escola_id, nome);
create index if not exists servidores_escola_situacao_idx
  on public.servidores (escola_id, situacao);

-- ---------------------------------------------------------------------
-- Usuários: acesso ao SIGEIA (só SIREDE e/ou SIDEGE nesta tela).
-- O vínculo de acesso continua em perfil/perfil_usuario; esta tabela
-- guarda a pessoa, os sistemas designados e a situação. Sem senha.
-- ---------------------------------------------------------------------
create table if not exists public.usuarios_acesso (
  id uuid primary key default gen_random_uuid(),
  escola_id uuid not null references public.escolas(id) on delete restrict,
  servidor_id uuid references public.servidores(id) on delete set null,
  user_id uuid references public.users(id) on delete set null,
  nome text not null,
  documento text not null check (documento ~ '^[0-9]{11}$' or documento ~ '^[0-9]{14}$'),
  data_nascimento date,
  sistemas text[] not null default '{}'
    check (sistemas <@ array['SIREDE', 'SIDEGE']::text[]),
  situacao text not null default 'Ativo' check (situacao in
    ('Ativo', 'Inativo temporariamente', 'Inativo')),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint usuarios_acesso_documento_unico_escola unique (escola_id, documento)
);

create index if not exists usuarios_acesso_escola_nome_idx
  on public.usuarios_acesso (escola_id, nome);
create index if not exists usuarios_acesso_servidor_idx
  on public.usuarios_acesso (servidor_id);

-- atualizado_em automático (função já criada na etapa perfil/perfil_usuario;
-- recriada aqui de forma idempotente para a migration se bastar).
create or replace function public.tocar_atualizado_em()
returns trigger
language plpgsql
as $$
begin
  new.atualizado_em = now();
  return new;
end;
$$;

drop trigger if exists servidores_atualizado_em on public.servidores;
create trigger servidores_atualizado_em
  before update on public.servidores
  for each row execute function public.tocar_atualizado_em();

drop trigger if exists usuarios_acesso_atualizado_em on public.usuarios_acesso;
create trigger usuarios_acesso_atualizado_em
  before update on public.usuarios_acesso
  for each row execute function public.tocar_atualizado_em();

-- Tabelas fechadas: cliente não lê nem escreve direto.
alter table public.servidores enable row level security;
alter table public.usuarios_acesso enable row level security;
revoke all on public.servidores from anon, authenticated;
revoke all on public.usuarios_acesso from anon, authenticated;

commit;
