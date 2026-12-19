// notaFinalApi.ts
//
// Integração oficial SIDED+ -> SIPRO:
//   notas_confirmadas.nota_final é a ÚNICA fonte oficial da nota final.
//   O SIDED+ calcula e atualiza. O SIPRO apenas consulta e apresenta.
//
// Este módulo não grava em avaliacoes, notas, notas_confirmadas nem
// totais_disciplina_trimestre. Não existe segundo cálculo de nota final aqui.

import { getSupabaseClient, isSupabaseReady } from './supabase';

export const NOTA_FINAL_PREFIX = '__NOTA_FINAL__';
export const NOTA_FINAL_NOME = `${NOTA_FINAL_PREFIX}Nota Final`;

export interface NotaFinalConfirmada {
  id: string;
  alunoId: string;
  turmaDisciplinaId: string;
  divisaoId: string | null;
  trimestre: number | null;
  notaFinal: number;
  somaOriginal: number | null;
  justificativa: string | null;
  atualizadoEm: string | null;
}

/** Consulta a nota final oficial de uma turma/disciplina/divisão. */
export async function fetchNotasFinaisConfirmadas(params: {
  turmaDisciplinaIds: string[];
  divisaoId: string;
  divisaoOrdem: number;
}): Promise<{ data: NotaFinalConfirmada[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: [], error: 'Sistema indisponível no momento. Tente novamente.' };
  if (params.turmaDisciplinaIds.length === 0) return { data: [], error: null };

  const { data, error } = await client
    .from('notas_confirmadas')
    .select('id,aluno_id,turma_disciplina_id,divisao_id,trimestre,nota_final,soma_original,justificativa,updated_at')
    .in('turma_disciplina_id', params.turmaDisciplinaIds)
    .or(`divisao_id.eq.${params.divisaoId},and(divisao_id.is.null,trimestre.eq.${params.divisaoOrdem})`)
    .order('id', { ascending: true });

  if (error) return { data: [], error: 'Erro ao consultar as notas finais. Tente novamente.' };

  return {
    data: (data ?? []).map((row: any) => ({
      id: String(row.id),
      alunoId: String(row.aluno_id),
      turmaDisciplinaId: String(row.turma_disciplina_id),
      divisaoId: row.divisao_id ?? null,
      trimestre: row.trimestre === null || row.trimestre === undefined ? null : Number(row.trimestre),
      notaFinal: Number(row.nota_final),
      somaOriginal: row.soma_original === null || row.soma_original === undefined ? null : Number(row.soma_original),
      justificativa: row.justificativa ?? null,
      atualizadoEm: row.updated_at ?? null,
    })),
    error: null,
  };
}
