-- Campos antigos de turma aprovados por Henrique em 2026-12-26,
-- campo a campo: nome simples, coordenador(a)/supervisor(a) de
-- Servidores e contagens calculadas. Sala, especialista, vagas
-- reservadas, matrícula/transferência online, cor e ativa/inativa
-- nova NÃO entram. Nada é apagado.
--
-- Nome simples reaproveita a coluna antiga `sigla` (ex.: 801), ao
-- lado do nome oficial gerado (ex.: 8º EF AF REGN 1).
-- Contagens não são gravadas: são calculadas dos alunos enturmados
-- no servidor (Edge Function), só agregado, sem expor aluno.
-- AEE vem das necessidades especiais da ficha; beneficiário vem
-- do campo novo da ficha do aluno.

begin;

alter table public.turmas
  add column if not exists coordenador_servidor_id uuid
    references public.servidores(id) on delete set null;

comment on column public.turmas.sigla is
  'Nome simples da turma (ex.: 801), ao lado do nome oficial gerado.';
comment on column public.turmas.coordenador_servidor_id is
  'Coordenador(a)/Supervisor(a) da turma, pessoa de Servidores com esse cargo.';
comment on column public.turmas.coordenador_nome is
  'Nome do coordenador(a)/supervisor(a) gravado junto do vínculo com Servidores.';

create index if not exists turmas_coordenador_servidor_idx
  on public.turmas (coordenador_servidor_id);

-- Nome simples único por escola + ano letivo, só quando preenchido.
create unique index if not exists turmas_nome_simples_unico_escola_ano_idx
  on public.turmas (escola_id, periodo_letivo_id, upper(btrim(sigla)))
  where periodo_letivo_id is not null
    and sigla is not null
    and btrim(sigla) <> '';

-- Coordenador(a) precisa ser servidor da mesma escola com cargo
-- Supervisor(a)/Coordenador(a); nome solto não entra.
create or replace function public.validar_coordenador_turma()
returns trigger
language plpgsql
as $$
begin
  if new.coordenador_servidor_id is not null and not exists (
    select 1
      from public.servidores s
     where s.id = new.coordenador_servidor_id
       and s.escola_id = new.escola_id
       and 'Supervisor(a)/Coordenador(a)' = any (s.cargos)
  ) then
    raise exception 'Coordenador(a)/Supervisor(a) precisa ser de Servidores, da mesma escola e com esse cargo.';
  end if;
  return new;
end;
$$;

drop trigger if exists turmas_validar_coordenador on public.turmas;
create trigger turmas_validar_coordenador
  before insert or update of coordenador_servidor_id, escola_id
  on public.turmas
  for each row execute function public.validar_coordenador_turma();

-- Ficha do aluno: "Recebe benefícios de programas sociais? SIM/NÃO".
alter table public.alunos
  add column if not exists recebe_beneficios_programas_sociais boolean
    not null default false;

comment on column public.alunos.recebe_beneficios_programas_sociais is
  'Recebe benefícios de programas sociais? Marcado na ficha do aluno; contagem da turma é calculada.';

commit;
