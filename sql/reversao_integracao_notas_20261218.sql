-- ============================================================================
-- Reversão da migração SIDED+ x SIPRO — 2026-12-18
--
-- Use somente se precisar voltar ao estado anterior. O script:
--   1. devolve divisao_id dos registros que eram nulos no backup;
--   2. devolve o índice único antigo (aluno_id, trimestre, turma_disciplina_id);
--   3. restaura bloqueado_secretaria do backup;
--   4. restaura as políticas RLS antigas e o DELETE para anon/authenticated.
--
-- Observação: registros criados/alterados depois da migração não existem no
-- backup. Se o índice antigo falhar por duplicidade, pare e analise antes de
-- continuar; não apague dados.
-- ============================================================================

BEGIN;

-- 1. REVERTER divisao_id APENAS DO LEGADO QUE ERA NULO ----------------------
UPDATE public.notas_confirmadas nc
SET divisao_id = NULL
FROM backup_integracao.notas_confirmadas_20261218 b
WHERE nc.id = b.id
  AND b.divisao_id IS NULL;

-- 2. VOLTAR A CHAVE ÚNICA ANTIGA -------------------------------------------
DROP INDEX IF EXISTS public.notas_confirmadas_legado_sem_divisao_key;
ALTER TABLE public.notas_confirmadas
  DROP CONSTRAINT IF EXISTS notas_confirmadas_aluno_td_divisao_key;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'notas_confirmadas_aluno_trimestre_disc_key'
      AND conrelid = 'public.notas_confirmadas'::regclass
  ) THEN
    ALTER TABLE public.notas_confirmadas
      ADD CONSTRAINT notas_confirmadas_aluno_trimestre_disc_key
      UNIQUE (aluno_id, trimestre, turma_disciplina_id);
  END IF;
END $$;

-- 3. RESTAURAR bloqueado_secretaria ----------------------------------------
UPDATE public.totais_disciplina_trimestre t
SET bloqueado_secretaria = b.bloqueado_secretaria
FROM backup_integracao.totais_disciplina_trimestre_20261218 b
WHERE t.id = b.id;

-- 4. RESTAURAR POLÍTICAS RLS ANTIGAS ---------------------------------------
DROP POLICY IF EXISTS notas_confirmadas_select ON public.notas_confirmadas;
DROP POLICY IF EXISTS notas_confirmadas_insert ON public.notas_confirmadas;
DROP POLICY IF EXISTS notas_confirmadas_update ON public.notas_confirmadas;

CREATE POLICY anon_all
  ON public.notas_confirmadas FOR ALL
  TO anon
  USING (true)
  WITH CHECK (true);

CREATE POLICY auth_all
  ON public.notas_confirmadas FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

GRANT DELETE ON public.notas_confirmadas TO anon, authenticated;

COMMIT;
