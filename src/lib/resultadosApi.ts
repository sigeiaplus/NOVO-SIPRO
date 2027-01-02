// resultadosApi.ts — Etapa 5 (SIREDE+): D (APV/REC/REP) e SL (ATIVA/ENCERRADA).
// Mesma regra do SIDED; média vem obrigatoriamente da configuração da rede. Sem nota oficial
// não há resultado; abaixo da média sem recuperação prevista = pendente de
// decisão pedagógica, nunca REP automático. SL é do vínculo anual
// (matriculas.ano_letivo/situacao), nunca derivado de APV/REP.
export type ResultadoD = 'APV' | 'REC' | 'REP';
export type SituacaoSL = 'ATIVA' | 'ENCERRADA';

export function classificarD(params: {
  notaOficial: number | null; mediaMinima: number | null;
  recuperacao?: { situacao: string; notaRecuperacao?: number | null } | null;
}): { d: ResultadoD | null; notaConsiderada: number | null; motivo?: string } {
  if (params.mediaMinima === null || !Number.isFinite(params.mediaMinima)) {
    return { d: null, notaConsiderada: params.notaOficial, motivo: 'configuração da rede ausente: média mínima não definida' };
  }
  const media = params.mediaMinima;
  if (params.notaOficial === null || !Number.isFinite(params.notaOficial)) {
    return { d: null, notaConsiderada: null, motivo: 'sem nota oficial consolidada' };
  }
  const nota = params.notaOficial;
  if (nota >= media) return { d: 'APV', notaConsiderada: nota };
  const rec = params.recuperacao;
  if (!rec) return { d: 'REC', notaConsiderada: nota, motivo: 'abaixo da média: em recuperação' };
  if (rec.situacao === 'pendente' || rec.situacao === 'em_andamento') return { d: 'REC', notaConsiderada: nota };
  if (rec.situacao === 'cancelada') return { d: 'REC', notaConsiderada: nota, motivo: 'abaixo da média: em recuperação' };
  if (rec.situacao === 'concluida') {
    if (rec.notaRecuperacao === null || rec.notaRecuperacao === undefined) {
      return { d: null, notaConsiderada: nota, motivo: 'recuperação concluída sem nota válida' };
    }
    const considerada = Math.max(nota, rec.notaRecuperacao);
    return { d: considerada >= media ? 'APV' : 'REP', notaConsiderada: considerada };
  }
  return { d: null, notaConsiderada: nota, motivo: 'situação de recuperação desconhecida' };
}

export function situacaoSL(matricula: { situacao?: string | null }): SituacaoSL {
  const s = String(matricula.situacao || '').toLowerCase();
  return /(encerr|conclu|transfer|aprovado|reprovado|reclassifica)/.test(s) ? 'ENCERRADA' : 'ATIVA';
}

/** SL ENCERRADA: matrícula encerrada por transferência ou encerramento do
 *  ano letivo. Não edita nada do aluno. */
export function alunoMatriculaEncerrada(aluno: { situacao_final?: string | null; encerrado?: boolean }): boolean {
  // Fonte única: matrícula do ano/turma (flag `encerrado` vinda da
  // grade, lida no banco). Marca global do estudante não decide mais:
  // renovou, a matrícula nova nasce Ativa e nada fica ENCERRADO herdado.
  return aluno.encerrado === true;
}

/** Rótulo curto do D na planilha (pedido do Henrique): AP verde, RC amarelo,
 *  RF laranja (reprovado por faltas: frequência abaixo de 75%), RP vermelho
 *  (reprovado: recuperação final abaixo da média). Sem nota: '-'. */
export type RotuloD = 'AP' | 'RC' | 'RF' | 'RP' | '-';
export function rotuloD(params: {
  nota: number | null | undefined; media: number | null | undefined;
  faltas?: number | null; aulasDadas?: number | null; recuperacaoFinal?: boolean;
}): RotuloD {
  const { nota, media, faltas, aulasDadas, recuperacaoFinal } = params;
  if (nota === null || nota === undefined || !Number.isFinite(nota) || !media) return '-';
  if (faltas != null && aulasDadas != null && aulasDadas > 0 && faltas > aulasDadas * 0.25) return 'RF';
  if (nota >= media) return 'AP';
  return recuperacaoFinal ? 'RP' : 'RC';
}
/** D do ano todo na recuperação final, por matéria: soma dos períodos
 *  normais contra a média anual, maior nota com a recuperação e
 *  frequência do ano. Quadrado amarelo RC = pendência de recuperação;
 *  RF = pendência de reclassificação (frequência); RP vermelho =
 *  recuperação feita e abaixo da média; AP verde = aprovado no ano. */
export function rotuloDAnoTodo(params: {
  somaOriginal: number | null | undefined;
  notaRecuperacao: number | null | undefined;
  mediaAnual: number | null | undefined;
  faltasAno?: number | null;
  aulasDadasAno?: number | null;
}): RotuloD {
  const { somaOriginal, notaRecuperacao, mediaAnual, faltasAno, aulasDadasAno } = params;
  if (somaOriginal === null || somaOriginal === undefined || !Number.isFinite(somaOriginal) || !mediaAnual) return '-';
  // Nota e frequência pendentes: primeiro a recuperação (RC/RP). RF só
  // aparece quando a nota já fechou e sobra a reclassificação, que é
  // decidida no Encerramento, sem campo de nota e sem abonar falta.
  if (somaOriginal < mediaAnual) {
    if (notaRecuperacao === null || notaRecuperacao === undefined || !Number.isFinite(notaRecuperacao)) return 'RC';
    if (Math.max(somaOriginal, notaRecuperacao) < mediaAnual) return 'RP';
  }
  if (faltaAcimaLimite(faltasAno, aulasDadasAno)) return 'RF';
  return 'AP';
}
export const tituloRotuloD: Record<RotuloD, string> = {
  AP: 'Aprovado no ano',
  RC: 'Pendência de recuperação nesta matéria',
  RF: 'Pendência de reclassificação nesta matéria (frequência do ano)',
  RP: 'Reprovado: recuperação abaixo da média anual',
  '-': 'Sem nota do ano',
};
export const classeRotuloD: Record<RotuloD, string> = {
  AP: 'sirede-d sirede-d-ap', RC: 'sirede-d sirede-d-rc',
  RF: 'sirede-d sirede-d-rf', RP: 'sirede-d sirede-d-rp', '-': 'sirede-d sirede-d-nd',
};
/** Nota abaixo da média e falta acima do limite (25% das aulas dadas) em vermelho. */
export function notaAbaixoMedia(nota: number | null | undefined, media: number | null | undefined): boolean {
  return nota != null && Number.isFinite(nota) && !!media && nota < media;
}
export function faltaAcimaLimite(faltas: number | null | undefined, aulasDadas: number | null | undefined): boolean {
  return faltas != null && aulasDadas != null && aulasDadas > 0 && faltas > aulasDadas * 0.25;
}
