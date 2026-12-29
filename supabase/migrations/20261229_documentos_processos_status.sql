-- Documentos: processo com status, igual à tela aprovada.
-- Status automáticos: pendente_inicio, em_andamento, concluido e
-- aprovado (pedido futuro do SIALUNO aprovado pela secretaria).
-- Cancelado e negado são manuais; negado exige justificativa.
-- Tabela fechada: RLS ligado, 0 policies, sem grant para
-- anon/authenticated; acesso só pela Edge Function admin-documentos,
-- que confere sessão, papel e escola. Nada é apagado das emissões.
create table if not exists public.documentos_processos (
  id uuid primary key default gen_random_uuid(),
  escola_id uuid not null references public.escolas(id),
  aluno_id uuid not null references public.alunos(id),
  turma_id uuid references public.turmas(id),
  ano_letivo integer not null check (ano_letivo between 2000 and 2100),
  documento text not null check (documento in (
    'Declaração de Matrícula e Escolaridade',
    'Boletim Escolar',
    'Ficha Anual do Aluno',
    'Histórico Escolar',
    'Declaração de Transferência',
    'Dados Gerais',
    'Certificado de Conclusão / Diploma',
    'Declaração de Frequência'
  )),
  status text not null default 'pendente_inicio' check (status in (
    'pendente_inicio','em_andamento','concluido','cancelado','aprovado','negado'
  )),
  origem text not null default 'secretaria'
    check (origem in ('secretaria','sialuno','outros')),
  justificativa text,
  emissao_id uuid unique references public.documentos_emissoes(id),
  historico_processo_id uuid unique references public.historico_escolar_processos(id),
  criado_por_auth_uid uuid,
  atualizado_por_auth_uid uuid,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  concluido_em timestamptz,
  check (status <> 'negado' or length(btrim(coalesce(justificativa, ''))) >= 3)
);

create index if not exists documentos_processos_escola_ano_status_idx
  on public.documentos_processos (escola_id, ano_letivo, status, atualizado_em desc);
create index if not exists documentos_processos_aluno_idx
  on public.documentos_processos (aluno_id, ano_letivo, documento);
-- Um processo ativo por estudante/documento/ano: retomar não duplica.
create unique index if not exists documentos_processos_ativo_unico
  on public.documentos_processos (escola_id, aluno_id, ano_letivo, documento)
  where status in ('pendente_inicio','em_andamento','aprovado');

create or replace function public.documentos_processos_mesma_escola()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.alunos a
    where a.id = new.aluno_id and a.escola_id = new.escola_id
  ) then
    raise exception 'estudante de outra escola';
  end if;
  if new.turma_id is not null and not exists (
    select 1 from public.turmas t
    where t.id = new.turma_id and t.escola_id = new.escola_id
  ) then
    raise exception 'turma de outra escola';
  end if;
  new.atualizado_em := now();
  return new;
end;
$$;

drop trigger if exists documentos_processos_mesma_escola
  on public.documentos_processos;
create trigger documentos_processos_mesma_escola
before insert or update on public.documentos_processos
for each row execute function public.documentos_processos_mesma_escola();

alter table public.documentos_processos enable row level security;
revoke all on public.documentos_processos from anon, authenticated;

-- Emissões já registradas viram processos concluídos, sem apagar nem
-- alterar documentos_emissoes. Emissão antiga sem estudante não tem
-- card possível e continua só no banco/autenticidade.
insert into public.documentos_processos (
  escola_id, aluno_id, turma_id, ano_letivo, documento, status, origem,
  emissao_id, criado_em, atualizado_em, concluido_em
)
select
  e.escola_id,
  e.aluno_id,
  coalesce(
    (select m.turma_id from public.matriculas m
      where m.escola_id = e.escola_id and m.aluno_id = e.aluno_id
        and m.ano_letivo = coalesce(e.ano_letivo, extract(year from e.emitido_em)::integer)
      order by m.atualizado_em desc limit 1),
    a.turma_id
  ),
  coalesce(e.ano_letivo, extract(year from e.emitido_em)::integer),
  e.documento,
  'concluido',
  'secretaria',
  e.id,
  e.emitido_em,
  e.emitido_em,
  e.emitido_em
from public.documentos_emissoes e
join public.alunos a on a.id = e.aluno_id and a.escola_id = e.escola_id
where e.aluno_id is not null
  and e.documento in (
    'Declaração de Matrícula e Escolaridade','Boletim Escolar',
    'Ficha Anual do Aluno','Histórico Escolar','Declaração de Transferência',
    'Dados Gerais','Certificado de Conclusão / Diploma','Declaração de Frequência'
  )
on conflict (emissao_id) do nothing;

-- Processo do Histórico Escolar entra no mesmo painel:
-- Pendente = em andamento; Concluído/Cancelado mantêm o sentido.
-- Se a emissão concluída já virou card, não duplica.
insert into public.documentos_processos (
  escola_id, aluno_id, turma_id, ano_letivo, documento, status, origem,
  historico_processo_id, criado_por_auth_uid, criado_em, atualizado_em, concluido_em
)
select
  h.escola_id, h.aluno_id,
  coalesce(
    (select m.turma_id from public.matriculas m
      where m.escola_id = h.escola_id and m.aluno_id = h.aluno_id
        and m.ano_letivo = h.ano_letivo
      order by m.atualizado_em desc limit 1),
    a.turma_id
  ),
  h.ano_letivo,
  'Histórico Escolar',
  case h.situacao
    when 'Pendente' then 'em_andamento'
    when 'Concluído' then 'concluido'
    else 'cancelado'
  end,
  'secretaria',
  h.id,
  h.iniciado_por_auth_uid,
  h.iniciado_em,
  h.atualizado_em,
  h.concluido_em
from public.historico_escolar_processos h
join public.alunos a on a.id = h.aluno_id and a.escola_id = h.escola_id
where not (
  h.situacao = 'Concluído' and exists (
    select 1 from public.documentos_processos p
    where p.escola_id = h.escola_id and p.aluno_id = h.aluno_id
      and p.ano_letivo = h.ano_letivo and p.documento = 'Histórico Escolar'
      and p.status = 'concluido'
  )
)
on conflict (historico_processo_id) do nothing;
