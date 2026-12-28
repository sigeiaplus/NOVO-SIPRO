-- Reverso de 20261227_recuperacao_endereco_campos.sql
-- Não executar sem ordem de Henrique. Só volta se não houver
-- questionário configurado no formato em campos, porque apagar os
-- hashes novos perderia a recuperação já configurada.

begin;

do $$
begin
  if exists (
    select 1 from public.recuperacao_senha_questionario
    where logradouro_hash is not null
  ) then
    raise exception 'Há recuperação configurada em campos; reverso não aplicado.';
  end if;
end $$;

alter table public.recuperacao_senha_questionario
  drop column if exists logradouro_hash,
  drop column if exists numero_hash,
  drop column if exists bairro_hash,
  drop column if exists cidade_hash,
  drop column if exists uf_hash;

commit;
