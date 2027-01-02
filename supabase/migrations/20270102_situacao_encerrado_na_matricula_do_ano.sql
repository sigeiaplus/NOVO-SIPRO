-- Situacao de encerrado mora num lugar so: a matricula do ano letivo
-- (public.matriculas.situacao). Nenhuma tela le mais encerramento de
-- outro ano nem marca global do estudante para pintar selo ENCERRADO,
-- bloquear nota/falta ou contar pendencia.
--
-- encerramentos_ano_letivo continua existindo como registro historico
-- do encerramento (resultado final, justificativa, quem encerrou),
-- mas nao e fonte de situacao para tela nenhuma.
--
-- Consolidacao: ao registrar um encerramento, a matricula daquele ano
-- vira Concluida; ao remover o encerramento, volta a Ativa. Assim a
-- matricula do ano e sempre a fonte unica, sem duplicar fluxo.
-- Backfill conferido em 2027-01-02: 166 encerramentos de 2026, todos
-- ja com matricula 2026 Concluida; 166 matriculas 2027 Ativa, nenhuma
-- encerrada no proprio ano.

create or replace function public.alunos_encerrados_ano(
  p_escola_id uuid,
  p_ano_letivo integer
)
returns table (aluno_id uuid, turma_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  select m.aluno_id, m.turma_id
  from public.matriculas m
  where m.escola_id = p_escola_id
    and m.ano_letivo = p_ano_letivo
    and m.situacao not in ('Ativa', 'Pendente')
$$;

create or replace function public.alunos_encerrados_turma(
  p_turma_id uuid
)
returns table (aluno_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  select m.aluno_id
  from public.matriculas m
  where m.turma_id = p_turma_id
    and m.situacao not in ('Ativa', 'Pendente')
$$;

revoke all on function public.alunos_encerrados_ano(uuid, integer) from public;
revoke all on function public.alunos_encerrados_turma(uuid) from public;
grant execute on function public.alunos_encerrados_ano(uuid, integer) to anon, authenticated;
grant execute on function public.alunos_encerrados_turma(uuid) to anon, authenticated;

create or replace function public.consolidar_encerramento_na_matricula()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    update public.matriculas
       set situacao = 'Concluída',
           data_encerramento = coalesce(data_encerramento, (new.encerrado_em at time zone 'America/Sao_Paulo')::date),
           atualizado_em = now()
     where aluno_id = new.aluno_id
       and escola_id = new.escola_id
       and ano_letivo = new.ano_letivo
       and situacao in ('Ativa', 'Pendente');
    return new;
  end if;
  if tg_op = 'DELETE' then
    update public.matriculas
       set situacao = 'Ativa',
           data_encerramento = null,
           atualizado_em = now()
     where aluno_id = old.aluno_id
       and escola_id = old.escola_id
       and ano_letivo = old.ano_letivo
       and situacao = 'Concluída';
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists consolidar_encerramento_na_matricula on public.encerramentos_ano_letivo;
create trigger consolidar_encerramento_na_matricula
after insert or delete on public.encerramentos_ano_letivo
for each row execute function public.consolidar_encerramento_na_matricula();
