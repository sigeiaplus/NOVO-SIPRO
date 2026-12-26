-- Reverso de 20261226_matriculas_etapa_8ano_normalizar.sql.
-- Restaura somente os valores guardados no mapa da migration, nas
-- 166 matrículas e nas 5 turmas, e só onde o valor atual continua o
-- normalizado (não sobrescreve edição feita depois). Não executado
-- automaticamente; só com ordem explícita.
begin;

update public.matriculas m
set tipo_ensino = nullif(r.dados_anteriores ->> 'tipo_ensino', ''),
    etapa_agregada = nullif(r.dados_anteriores ->> 'etapa_agregada', ''),
    etapa_ensino = nullif(r.dados_anteriores ->> 'etapa_ensino', ''),
    serie = nullif(r.dados_anteriores ->> 'serie', ''),
    turno = nullif(r.dados_anteriores ->> 'turno', '')
from public.migracao_registros r
where r.migracao = '20261226_matriculas_etapa_8ano_normalizar'
  and r.tipo = 'matricula_etapa_anterior'
  and r.destino_id = m.id::text
  and m.tipo_ensino = 'Regular'
  and m.etapa_agregada = 'Ensino Fundamental'
  and m.etapa_ensino = '8º ano'
  and m.serie = '8º ano';

update public.turmas t
set ano = nullif(r.dados_anteriores ->> 'ano', ''),
    ano_serie = nullif(r.dados_anteriores ->> 'ano_serie', ''),
    etapa_ensino = nullif(r.dados_anteriores ->> 'etapa_ensino', ''),
    etapa_ensino_inep = nullif(r.dados_anteriores ->> 'etapa_ensino_inep', ''),
    etapa_agregada = nullif(r.dados_anteriores ->> 'etapa_agregada', ''),
    nivel = nullif(r.dados_anteriores ->> 'nivel', ''),
    tipo_ensino_sigla = nullif(r.dados_anteriores ->> 'tipo_ensino_sigla', ''),
    turno = nullif(r.dados_anteriores ->> 'turno', '')
from public.migracao_registros r
where r.migracao = '20261226_matriculas_etapa_8ano_normalizar'
  and r.tipo = 'turma_etapa_anterior'
  and r.destino_id = t.id::text
  and t.etapa_ensino = '8º ano'
  and t.etapa_agregada = 'Ensino Fundamental';

commit;
