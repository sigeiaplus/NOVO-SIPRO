// Conta única de matrículas do ano letivo escolhido, usada no Início
// e em Matrículas: aluno enturmado numa turma do ano e NÃO encerrado
// conta como matrícula ativa; aluno encerrado não conta, mesmo que o
// campo antigo de situação ainda diga "Ativa" (ou esteja vazio).
export interface ResumoMatriculasAno {
  totalAlunos: number;
  matriculasAtivas: number;
}

export function resumoMatriculasAno(
  alunosEnturmadosIds: Iterable<string>,
  alunosEncerrados: Set<string>,
): ResumoMatriculasAno {
  const ids = new Set([...alunosEnturmadosIds].map(String).filter(Boolean));
  let ativas = 0;
  ids.forEach((id) => {
    if (!alunosEncerrados.has(id)) ativas += 1;
  });
  return { totalAlunos: ids.size, matriculasAtivas: ativas };
}

/** Situação que vale na tela/filtro: encerrado nunca é "Ativa". */
export function situacaoMatriculaEfetiva<T extends string>(
  situacaoGravada: T,
  encerrado: boolean,
): T | 'Concluída' {
  return encerrado ? 'Concluída' : situacaoGravada;
}
