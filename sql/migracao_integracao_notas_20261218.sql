-- ============================================================================
-- Migração SIDED+ x SIPRO — integração definitiva de notas (2026-12-18)
--
-- Arquitetura:
--   notas_confirmadas.nota_final = ÚNICA fonte oficial de integração.
--   Chave lógica: (aluno_id, turma_disciplina_id, divisao_id).
--   SIDED+ calcula e atualiza; SIPRO apenas consulta.
--
-- Este script é transacional e idempotente. Ele:
--   1. cria backup lógico em backup_integracao.*;
--   2. associa 69 registros antigos sem divisao_id usando a matriz curricular
--      real da turma (somente quando existe UMA única divisão candidata);
--   3. mantém sem divisão os registros ambíguos/sem matriz (pendências);
--   4. troca o índice único para (aluno_id, turma_disciplina_id, divisao_id);
--   5. mantém índice único parcial para o legado sem divisão;
--   6. limpa bloqueado_secretaria (trava indevida do SIPRO);
--   7. restringe RLS: sem DELETE para anon/authenticated.
--
-- Observação de segurança: SIDED e SIPRO usam a chave anon no frontend.
-- Enquanto não houver autenticação/back-end, o banco não consegue distinguir
-- quem é SIDED e quem é SIPRO. Por isso INSERT/UPDATE continuam permitidos a
-- anon para o SIDED funcionar; o SIPRO não grava (código read-only). A remoção
-- total da escrita anon exige autenticação, que está fora do escopo autorizado.
-- ============================================================================

BEGIN;

-- 1. BACKUP LÓGICO ----------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS backup_integracao;
CREATE TABLE IF NOT EXISTS backup_integracao.notas_confirmadas_20261218
  AS TABLE public.notas_confirmadas;
CREATE TABLE IF NOT EXISTS backup_integracao.totais_disciplina_trimestre_20261218
  AS TABLE public.totais_disciplina_trimestre;
CREATE TABLE IF NOT EXISTS backup_integracao.trimestres_fechados_20261218
  AS TABLE public.trimestres_fechados;

-- 2. BACKFILL SEGURO DO LEGADO ---------------------------------------------
-- Usa somente turma -> matriz curricular -> parametro_divisoes -> divisoes da
-- mesma escola. Só atualiza quando há exatamente uma divisão candidata.
WITH candidatos AS (
  SELECT nc.id, min(d.id) AS divisao_id
  FROM public.notas_confirmadas nc
  JOIN public.turmas tu
    ON tu.id = nc.turma_id
  JOIN public.matrizes_curriculares m
    ON m.periodo_letivo_id = tu.periodo_letivo_id
   AND m.escola_id = tu.escola_id
  JOIN public.parametro_divisoes pd
    ON pd.parametro_id = m.parametro_id
  JOIN public.divisoes d
    ON d.id = pd.divisao_id
   AND d.escola_id = tu.escola_id
  WHERE nc.divisao_id IS NULL
    AND (d.ordem = nc.trimestre OR pd.ordem_divisao = nc.trimestre)
  GROUP BY nc.id
  HAVING count(DISTINCT d.id) = 1
)
UPDATE public.notas_confirmadas nc
SET divisao_id = c.divisao_id
FROM candidatos c
WHERE nc.id = c.id
  AND nc.divisao_id IS NULL;

-- 3. IDENTIDADE OFICIAL -----------------------------------------------------
ALTER TABLE public.notas_confirmadas
  DROP CONSTRAINT IF EXISTS notas_confirmadas_aluno_trimestre_disc_key;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'notas_confirmadas_aluno_td_divisao_key'
      AND conrelid = 'public.notas_confirmadas'::regclass
  ) THEN
    ALTER TABLE public.notas_confirmadas
      ADD CONSTRAINT notas_confirmadas_aluno_td_divisao_key
      UNIQUE (aluno_id, turma_disciplina_id, divisao_id);
  END IF;
END $$;

-- Mantém unicidade dos registros legados que ainda não têm divisão.
CREATE UNIQUE INDEX IF NOT EXISTS notas_confirmadas_legado_sem_divisao_key
  ON public.notas_confirmadas (aluno_id, turma_disciplina_id, trimestre)
  WHERE divisao_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_notas_confirmadas_divisao_id
  ON public.notas_confirmadas (divisao_id);

-- 4. REMOÇÃO DA TRAVA INDEVIDA ---------------------------------------------
UPDATE public.totais_disciplina_trimestre
SET bloqueado_secretaria = false
WHERE bloqueado_secretaria = true;

-- 5. RLS DE notas_confirmadas ----------------------------------------------
-- Remove as políticas amplas antigas (ALL, inclusive DELETE).
DROP POLICY IF EXISTS anon_all ON public.notas_confirmadas;
DROP POLICY IF EXISTS auth_all ON public.notas_confirmadas;

DROP POLICY IF EXISTS notas_confirmadas_select ON public.notas_confirmadas;
DROP POLICY IF EXISTS notas_confirmadas_insert ON public.notas_confirmadas;
DROP POLICY IF EXISTS notas_confirmadas_update ON public.notas_confirmadas;

CREATE POLICY notas_confirmadas_select
  ON public.notas_confirmadas FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY notas_confirmadas_insert
  ON public.notas_confirmadas FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

CREATE POLICY notas_confirmadas_update
  ON public.notas_confirmadas FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

REVOKE DELETE ON public.notas_confirmadas FROM anon, authenticated, PUBLIC;

COMMIT;

-- ============================================================================
-- CONFERÊNCIA (somente leitura) — rode após a migração
-- ============================================================================
-- select count(*) as total,
--        count(*) filter (where divisao_id is null) as pendencias_sem_divisao
-- from public.notas_confirmadas;
--
-- select count(*) as bloqueados
-- from public.totais_disciplina_trimestre
-- where bloqueado_secretaria = true;
--
-- select i.relname, pg_get_indexdef(ix.indexrelid)
-- from pg_class c
-- join pg_index ix on ix.indrelid = c.oid
-- join pg_class i on i.oid = ix.indexrelid
-- where c.relname = 'notas_confirmadas'
-- order by i.relname;
