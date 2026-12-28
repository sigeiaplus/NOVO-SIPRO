-- Reverso (NÃO executado): restaura conjunto modelo do backup e tira travas novas.
begin;
drop trigger if exists componentes_mesma_escola_trg on componentes_curriculares;
drop trigger if exists parametros_mesma_escola_trg on parametros;
drop trigger if exists divisoes_mesma_escola_trg on divisoes;
drop trigger if exists matrizes_mesma_escola_trg on matrizes_curriculares;
drop trigger if exists disciplinas_nome_unico_trg on disciplinas;
drop index if exists componentes_programa_nome_unico;
drop index if exists periodos_letivos_escola_ano_unico;
alter table parametros alter column escola_id drop not null;
-- Restaurar linhas: usar dados_anteriores de migracao_registros
-- (migracao='20261227_inconsistencia_escolas') na ordem periodos_letivos,
-- divisoes, parametros, parametro_divisoes, matrizes_curriculares,
-- componentes_curriculares, via jsonb_populate_record.
commit;
