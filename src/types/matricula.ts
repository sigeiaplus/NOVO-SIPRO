export type SituacaoMatricula = 'Ativa' | 'Pendente' | 'Concluída' | 'Transferida' | 'Cancelada' | 'Abandono' | 'Falecido';
export type TipoMatricula = 'Regular' | 'Renovação' | 'Transferência' | 'Nova';

export interface Matricula {
  id: string;
  alunoId: string;
  anoLetivo: number;
  turmaId?: string;
  turmaNome?: string;
  serie: string;
  tipoEnsino?: string;
  etapaAgregada?: string;
  etapaEnsino?: string;
  turno?: string;
  motivoEncerramento?: string;
  situacao: SituacaoMatricula;
  dataMatricula: string;
  tipoMatricula: TipoMatricula;
  status: 'Ativo' | 'Inativo';
  escolaOrigem?: string;
  observacoes?: string;
  dataEncerramento?: string;
  justificativa?: string;
  historico?: { acao?: string; situacao?: string; justificativa?: string | null; autor?: string | null; em?: string }[];
  criadoEm?: string;
  atualizadoEm?: string;

  // Joined data from Alunos (matriculas -> alunos -> escola_id)
  alunoNome?: string;
  alunoSimade?: string;
  alunoCpf?: string;
  alunoInep?: string;
  alunoDataNascimento?: string;
  alunoEscolaId?: string;
  alunoFiliacao1?: string;
  alunoFiliacao2?: string;
  alunoFiliacaoMae?: string;
  alunoFiliacaoPai?: string;
  alunoEndereco?: string;
  alunoRgDocumento?: string;
  alunoTelefone?: string;
  alunoSexo?: string;
}

export interface MatriculaFilters {
  anoLetivo: string;
  turma: string;
  serie: string;
  tipoEnsino?: string;
  etapaAgregada?: string;
  etapaEnsino?: string;
  turno?: string;
  motivoEncerramento?: string;
  situacao: string;
  nomeAluno: string;
  simade: string;
  cpf: string;
  inep: string;
}

export interface ImportMatriculaRow {
  rowNumber: number;
  inep?: string;
  cpf?: string;
  nomeCompleto: string;
  dataNascimento: string;
  anoLetivo: number;
  serie: string;
  tipoEnsino?: string;
  etapaAgregada?: string;
  etapaEnsino?: string;
  turno?: string;
  motivoEncerramento?: string;
  turmaNome?: string;
  tipoMatricula?: TipoMatricula;
  escolaOrigem?: string;
  filiacao1?: string; nomeMae?: string;
  filiacao2?: string; nomePai?: string;
  observacoes?: string;
}

export interface ImportPreviewItem {
  row: ImportMatriculaRow;
  alunoEncontrado?: {
    id: string;
    nomeCompleto: string;
    criterioMatch: 'INEP' | 'CPF' | 'Nome + Data Nasc';
  };
  isNovoAluno: boolean;
  statusText: string;
  statusType: 'success' | 'warning' | 'error';
  errorMessage?: string;
}

export interface ImportPreviewSummary {
  totalRows: number;
  alunosEncontradosCount: number;
  novosAlunosCount: number;
  matriculasCriadasCount: number;
  errosCount: number;
  items: ImportPreviewItem[];
}
