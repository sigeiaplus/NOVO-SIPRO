// resultadosOficiaisApi.ts — Etapa 3 (SIREDE+)
// Fonte oficial única: notas_confirmadas.nota_final (consolidada pelo SIDED).
// Este módulo NÃO recalcula nota, NÃO lê totais_disciplina_trimestre como
// resultado e NÃO grava resultados. Divergência vira pendência visível.
import { fetchNotasFinaisConfirmadas, type NotaFinalConfirmada } from './notaFinalApi';

export type { NotaFinalConfirmada };

/** Configuração acadêmica por rede e ano letivo (estrutura preparada;
 *  tabelas redes_ensino/configuracoes_rede ainda não existem no banco —
 *  migration separada e documentada, sem associação automática de escolas). */
export interface ConfiguracaoRedeAno {
  redeId: string | null;
  anoLetivo: number;
  mediaMinima: number | null;
  frequenciaMinima: number | null; // obrigatório vir da configuração da rede/ano
}

export interface PendenciaResultado {
  tipo: 'nota_pendente' | 'divergencia_fontes' | 'sem_divisao_id' | 'recuperacao_pendente' | 'nao_consolidado';
  alunoId: string;
  turmaDisciplinaId: string;
  divisaoId: string | null;
  detalhe: string;
}

/** Divisão identificada por divisao_id; ordem só ordena/compatibiliza.
 *  Recuperação final é exclusivamente recuperacao_final=true, nunca o nome. */
export function ehRecuperacaoFinal(divisao: { recuperacaoFinal?: boolean | null }): boolean {
  return divisao.recuperacaoFinal === true;
}

/** Pendências a partir dos resultados oficiais já consultados.
 *  Registro sem divisao_id é pendência de classificação, nunca preenchido
 *  automaticamente. Ausência de nota oficial não vira zero. */
export function pendenciasDeResultados(
  oficiais: NotaFinalConfirmada[],
  esperados: { alunoId: string; turmaDisciplinaId: string; divisaoId: string }[],
): PendenciaResultado[] {
  const pendencias: PendenciaResultado[] = [];
  const porChave = new Map<string, NotaFinalConfirmada>();
  for (const o of oficiais) {
    porChave.set(`${o.alunoId}|${o.turmaDisciplinaId}|${o.divisaoId ?? ''}`, o);
    if (!o.divisaoId) {
      pendencias.push({
        tipo: 'sem_divisao_id', alunoId: o.alunoId, turmaDisciplinaId: o.turmaDisciplinaId,
        divisaoId: null, detalhe: 'Nota oficial histórica sem divisão identificada; classificar manualmente.',
      });
    }
  }
  for (const e of esperados) {
    if (!porChave.has(`${e.alunoId}|${e.turmaDisciplinaId}|${e.divisaoId}`)) {
      pendencias.push({
        tipo: 'nota_pendente', alunoId: e.alunoId, turmaDisciplinaId: e.turmaDisciplinaId,
        divisaoId: e.divisaoId, detalhe: 'Sem nota oficial consolidada para a divisão.',
      });
    }
  }
  return pendencias;
}

export async function consultarResultadosOficiais(params: {
  turmaDisciplinaIds: string[];
  divisaoId: string;
  divisaoOrdem: number;
}) {
  return fetchNotasFinaisConfirmadas(params);
}
