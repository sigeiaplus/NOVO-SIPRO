-- Reverso de 20261226_cadastro_escolar_renovacao.sql (NÃO executado).
-- Só com ordem explícita: apaga a rotina e as tabelas novas do módulo 4
-- (links, solicitações e lotes de renovação) e a coluna ativar_em.
-- Matrículas e alunos criados a partir de aprovação/renovação NÃO são
-- apagados aqui: são registros escolares e saem pelo fluxo normal.
begin;
select cron.unschedule('ativar-matriculas-pendentes')
where exists (select 1 from cron.job where jobname = 'ativar-matriculas-pendentes');
drop function if exists public.ativar_matriculas_pendentes();
drop table if exists public.renovacao_lotes;
drop table if exists public.cadastro_escolar_solicitacoes;
drop table if exists public.cadastro_escolar_links;
alter table public.matriculas drop column if exists ativar_em;
commit;
