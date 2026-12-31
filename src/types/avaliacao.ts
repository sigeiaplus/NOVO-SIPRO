export interface Disciplina {
  id: string;
  nome: string;
  /** Aulas previstas: aulas criadas/cadastradas da disciplina no período. */
  aulasPrevistas?: number;
  /** Aulas dadas: aulas com status `lecionada`. */
  aulasDadas?: number;
  professorNome?: string | null;
}

export interface Turma {
  id: string;
  codigo: string;
  nome: string;
  nomeSimples?: string;
  anoLetivo: string;
  periodoLetivo: string;
  periodoLetivoId?: string;
  tipoEnsino: string;
  nivel: string;
  etapa: string;
  turno: string;
  tipoTurma: string;
  situacao: 'Ativo' | 'Inativo' | 'Encerrado';
  escolaId: string;
  enderecoEscola: string;
  matrizCurricular: string;
  disciplinas: Disciplina[];
  alunosIds: string[];
  /** Etapa agregada e de ensino separadas, como no cadastro da turma. */
  etapaAgregada?: string;
  etapaEnsino?: string;
  /** Limite cadastrado da turma; sem limite, vagas não são prometidas. */
  capacidade?: number | null;
  numeroMaximoAlunos?: number | null;
  limiteVagas?: number | null;
}

/**
 * Registro de nota/falta por período.
 *
 * `divisaoId` é o identificador oficial do período em `divisoes` e é a chave
 * usada para gravar/ler os totais. `divisao` mantém o nome exibido.
 */
export interface AvaliacaoFrequenciaItem {
  id: string;
  alunoId: string;
  turmaId: string;
  divisaoId?: string;
  divisao: string;
  disciplinaId: string;
  nota: number | null;
  falta: number | null;
  dispensa?: boolean;
}

export interface OptativaData {
  nome: string;
  notaPorcentagem: number;
  frequenciaPorcentagem: number;
}
