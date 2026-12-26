-- Editar turma (Henrique, 2026-12-26): salvar a 802 com
-- coordenador(a) selecionado falhava com erro genérico na tela.
-- Causa no log do servidor: a trava validar_coordenador_turma lia
-- public.servidores com a permissão da conta autenticada, mas a
-- tabela é fechada (RLS, 0 policies, revoke) e só a Edge Function
-- acessa. Resultado: "permission denied for table servidores".
--
-- Correção sem abrir a tabela: a função da trava passa a rodar
-- como dona (security definer), só para conferir existência,
-- escola e cargo. Nenhum dado de Servidores é exposto.
--
-- Junto: a trava antiga de turno só aceitava Manhã/Tarde/Noite,
-- mas a tela oferece também Integral e Outros (turno único).
-- A trava passa a aceitar os cinco nomes da tela.
--
-- Reverso: reverso_20261226_editar_turma_coordenador_turno.sql
-- (guardado, NÃO executado aqui).

begin;

create or replace function public.validar_coordenador_turma()
returns trigger
language plpgsql
security definer
set search_path to 'public'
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
  check (turno is null or turno in ('Manhã', 'Tarde', 'Noite', 'Integral', 'Outros'));

commit;
