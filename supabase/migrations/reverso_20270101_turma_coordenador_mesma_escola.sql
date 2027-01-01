-- Reverso de 20270101_turma_coordenador_mesma_escola.sql
-- Guardado, NAO executado. Volta a trava sem security definer
-- (salvar turma com coordenador volta a falhar).

begin;

create or replace function public.mesma_escola_turma()
returns trigger
language plpgsql
as $$
declare e uuid;
begin
  if new.programa_curricular_id is not null then
    select escola_id into e from matrizes_curriculares where id = new.programa_curricular_id;
    if e is distinct from new.escola_id then raise exception 'Programa Curricular de outra escola.'; end if;
  end if;
  if new.periodo_letivo_id is not null then
    select escola_id into e from periodos_letivos where id = new.periodo_letivo_id;
    if e is distinct from new.escola_id then raise exception 'Ano letivo de outra escola.'; end if;
  end if;
  if new.coordenador_servidor_id is not null then
    select escola_id into e from servidores where id = new.coordenador_servidor_id;
    if e is distinct from new.escola_id then raise exception 'Coordenador(a) de outra escola.'; end if;
  end if;
  return new;
end $$;

commit;
