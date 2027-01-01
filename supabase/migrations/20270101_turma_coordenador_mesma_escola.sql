-- Salvar turma com coordenador(a) (Henrique, 2027-01-01): a tela
-- mostrava "campos novos dependem da migration aprovada", mas as
-- colunas coordenador_servidor_id/coordenador_nome ja existiam.
-- Causa: a trava mesma_escola_turma lia public.servidores (RLS,
-- 0 policies) com a permissao da conta autenticada e caia em
-- "permission denied for table servidores".
--
-- Correcao no mesmo padrao aprovado em 2026-12-26 para
-- validar_coordenador_turma: a trava roda como dona
-- (security definer), so para conferir a escola do programa, do
-- ano letivo e do coordenador(a). Servidores continua fechada.
--
-- Reverso: reverso_20270101_turma_coordenador_mesma_escola.sql
-- (guardado, NAO executado).

begin;

create or replace function public.mesma_escola_turma()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare e uuid;
begin
  if new.programa_curricular_id is not null then
    select escola_id into e from public.matrizes_curriculares where id = new.programa_curricular_id;
    if e is distinct from new.escola_id then raise exception 'Programa Curricular de outra escola.'; end if;
  end if;
  if new.periodo_letivo_id is not null then
    select escola_id into e from public.periodos_letivos where id = new.periodo_letivo_id;
    if e is distinct from new.escola_id then raise exception 'Ano letivo de outra escola.'; end if;
  end if;
  if new.coordenador_servidor_id is not null then
    select escola_id into e from public.servidores where id = new.coordenador_servidor_id;
    if e is distinct from new.escola_id then raise exception 'Coordenador(a) de outra escola.'; end if;
  end if;
  return new;
end $$;

commit;
