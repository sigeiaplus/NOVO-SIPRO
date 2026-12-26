-- Reverso de 20261226_documentos_autenticidade_ano_brasoes.sql.
-- Restaura somente os brasões guardados no mapa da migration e só
-- onde o campo continua vazio, sem sobrescrever brasão cadastrado
-- depois. O ano letivo das emissões fica, porque é dado do documento
-- emitido e removê-lo quebraria a autenticidade já impressa.
-- Não executado automaticamente.
begin;

update public.escolas e
set brasao_a = nullif(m.dados_anteriores ->> 'brasao_a', ''),
    brasao_b = nullif(m.dados_anteriores ->> 'brasao_b', '')
from public.migracao_registros m
where m.migracao = '20261226_documentos_autenticidade_ano_brasoes'
  and m.tipo = 'escola_brasoes_removidos'
  and m.escola_id = e.id
  and nullif(btrim(e.brasao_a), '') is null
  and nullif(btrim(e.brasao_b), '') is null;

commit;
