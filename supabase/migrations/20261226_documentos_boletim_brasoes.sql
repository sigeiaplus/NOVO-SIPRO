-- Documentos (Pedagógico): Boletim Escolar com identificação da
-- escola no mesmo estilo da declaração, brasão A e brasão B nos
-- lados do cabeçalho. As imagens são reais, cadastradas pela
-- secretaria na tela de Documentos (data URL JPEG reduzida);
-- sem brasão cadastrado, a emissão mostra pendência, sem inventar
-- imagem. Idempotente; reverso em
-- reverso_20261226_documentos_boletim_brasoes.sql (não executado).
begin;

alter table public.escolas
  add column if not exists brasao_a text,
  add column if not exists brasao_b text;

commit;
