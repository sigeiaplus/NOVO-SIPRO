export interface Disciplina {
  id: string;
  nome: string;
  /** Aulas previstas vêm de `metas_aulas`; ausente quando não configurado. */
  aulasPrevistas?: number;
  /** Aulas dadas vêm de `aulas`; ausente quando não configurado. */
  aulasDadas?: number;
}

export interface Turma {
  id: string;
  codigo: string;
  nome: string;
  anoAdministrativo: string;
  periodoLetivo: string;
  periodoLetivoId?: string;
  tipoEnsino: string;
  nivel: string;
  etapa: string;
  turno: string;
  tipoTurma: string;
  situacao: 'Ativo' | 'Inativo';
  escolaId: string;
  enderecoEscola: string;
  matrizCurricular: string;
  disciplinas: Disciplina[];
  alunosIds: string[];
}

/**
 * Registro de nota/falta por divisão.
 *
 * `divisaoId` é o identificador oficial da divisão em `divisoes` e é a chave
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
