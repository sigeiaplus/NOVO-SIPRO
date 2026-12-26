-- Turno único (Henrique, 2026-12-26): manhã = matutino,
-- tarde = vespertino, noite = noturno. Normaliza valores antigos
-- equivalentes sem duplicar nem apagar. Idempotente; antes de
-- alterar, registra o valor anterior em migracao_registros.
-- Reverso: supabase/migrations/reverso_20261226_turno_unico.sql
-- (guardado, NÃO executado aqui).

begin;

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

-- Turmas: nome único na tela (Manhã/Tarde/Noite/Integral/Outros).
insert into public.migracao_registros (migracao, tipo, origem_id, destino_id, escola_id, dados_anteriores)
select '20261226_turno_unico', 'turma_turno', t.id::text, t.id::text, t.escola_id,
       jsonb_build_object('turno', t.turno)
from public.turmas t
where upper(coalesce(t.turno, '')) in ('MATUTINO', 'VESPERTINO', 'NOTURNO')
on conflict (migracao, tipo, origem_id) do nothing;

update public.turmas set turno = case upper(turno)
  when 'MATUTINO' then 'Manhã'
  when 'VESPERTINO' then 'Tarde'
  when 'NOTURNO' then 'Noite'
end
where upper(coalesce(turno, '')) in ('MATUTINO', 'VESPERTINO', 'NOTURNO');

-- Programas Curriculares: maiúsculas do banco, um turno só.
insert into public.migracao_registros (migracao, tipo, origem_id, destino_id, dados_anteriores)
select '20261226_turno_unico', 'matriz_turno', m.id::text, m.id::text,
       jsonb_build_object('turno', m.turno)
from public.matrizes_curriculares m
where upper(coalesce(m.turno, '')) in ('MATUTINO', 'VESPERTINO', 'NOTURNO')
on conflict (migracao, tipo, origem_id) do nothing;

update public.matrizes_curriculares set turno = case upper(turno)
  when 'MATUTINO' then 'MANHÃ'
  when 'VESPERTINO' then 'TARDE'
  when 'NOTURNO' then 'NOITE'
end
where upper(coalesce(turno, '')) in ('MATUTINO', 'VESPERTINO', 'NOTURNO');

-- Alunos: maiúsculas do banco, um turno só.
insert into public.migracao_registros (migracao, tipo, origem_id, destino_id, dados_anteriores)
select '20261226_turno_unico', 'aluno_turno', a.id::text, a.id::text,
       jsonb_build_object('turno', a.turno)
from public.alunos a
where upper(coalesce(a.turno, '')) in ('MATUTINO', 'VESPERTINO', 'NOTURNO')
on conflict (migracao, tipo, origem_id) do nothing;

update public.alunos set turno = case upper(turno)
  when 'MATUTINO' then 'MANHÃ'
  when 'VESPERTINO' then 'TARDE'
  when 'NOTURNO' then 'NOITE'
end
where upper(coalesce(turno, '')) in ('MATUTINO', 'VESPERTINO', 'NOTURNO');

commit;
