-- Reverso de 20261226_editar_turma_coordenador_turno.sql
-- Guardado, NÃO executado. Só rodar com ordem explícita.
-- Volta a função da trava sem security definer (salvar turma com
-- coordenador volta a falhar) e a trava de turno antiga.

begin;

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

alter table public.turmas
  drop constraint if exists turmas_turno_check;

alter table public.turmas
  add constraint turmas_turno_check
  check (turno in ('Manhã', 'Tarde', 'Noite'));

commit;
