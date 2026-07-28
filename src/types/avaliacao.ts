export interface Disciplina {
  id: string;
  nome: string;
  aulasPrevistas: number;
  aulasDadas: number;
}

export interface Turma {
  id: string;
  codigo: string;
  nome: string;
  anoAdministrativo: string;
  periodoLetivo: string;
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

export type DivisaoTrimestral =
  | '1º Trimestre'
  | '2º Trimestre'
  | '3º Trimestre'
  | 'Avaliação Única'
  | 'Estudos Independentes de Recuperação';

export interface AvaliacaoFrequenciaItem {
  id: string;
  alunoId: string;
  turmaId: string;
  divisao: DivisaoTrimestral;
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

export interface DivisaoInfo {
  divisao: DivisaoTrimestral;
  notaMaxima: number;
  descricao: string;
}

export const DIVISOES_TRIMESTRAIS: DivisaoInfo[] = [
  {
    divisao: '1º Trimestre',
    notaMaxima: 30.0,
    descricao: '1º Trimestre - Avaliação e Frequência - Nota Máxima 30,00',
  },
  {
    divisao: '2º Trimestre',
    notaMaxima: 30.0,
    descricao: '2º Trimestre - Avaliação e Frequência - Nota Máxima 30,00',
  },
  {
    divisao: '3º Trimestre',
    notaMaxima: 40.0,
    descricao: '3º Trimestre - Avaliação e Frequência - Nota Máxima 40,00',
  },
  {
    divisao: 'Avaliação Única',
    notaMaxima: 100.0,
    descricao: 'Avaliação Única - Prova Global Anual - Nota Máxima 100,00',
  },
  {
    divisao: 'Estudos Independentes de Recuperação',
    notaMaxima: 100.0,
    descricao: 'Estudos Independentes de Recuperação - Exame Especial de Reavaliação - Nota Máxima 100,00',
  },
];
