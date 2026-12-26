// Ordem alfabética única do SIREDE: turmas e alunos sempre A-Z,
// ignorando acentos e maiúsculas/minúsculas na comparação e usando
// ordem natural nos números (801, 802, ..., 805, 1000).
export function compararTextoAlfabetico(a: unknown, b: unknown): number {
  return String(a ?? '').trim().localeCompare(String(b ?? '').trim(), 'pt-BR', {
    sensitivity: 'base',
    numeric: true,
  });
}

function nomeAluno(item: any): string {
  return String(item?.nomeCompleto ?? item?.nome_completo ?? item?.alunoNome ?? item?.aluno_nome ?? item?.nome ?? '');
}

export function ordenarAlunos<T>(lista: readonly T[] | null | undefined): T[] {
  return [...(lista ?? [])].sort((a: any, b: any) =>
    compararTextoAlfabetico(nomeAluno(a), nomeAluno(b)) ||
    compararTextoAlfabetico(a?.codigoSimade ?? a?.codigo_simade ?? a?.id, b?.codigoSimade ?? b?.codigo_simade ?? b?.id));
}

function nomeTurma(item: any): string {
  return String(item?.nomeSimples ?? item?.nome_simples ?? item?.turmaNomeSimples ?? item?.nomeCurto ?? item?.nome_curto ?? item?.nome ?? item?.turmaNome ?? '');
}

export function ordenarTurmas<T>(lista: readonly T[] | null | undefined): T[] {
  return [...(lista ?? [])].sort((a: any, b: any) =>
    compararTextoAlfabetico(nomeTurma(a), nomeTurma(b)) ||
    compararTextoAlfabetico(a?.nome ?? a?.turmaNome, b?.nome ?? b?.turmaNome) ||
    compararTextoAlfabetico(a?.codigo ?? a?.turmaCodigo ?? a?.id, b?.codigo ?? b?.turmaCodigo ?? b?.id));
}
