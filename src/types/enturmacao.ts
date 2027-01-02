export type TipoMovimentacaoEnturmacao = 'ENTURMACAO' | 'REMANEJAMENTO' | 'CANCELAMENTO';

export type SituacaoEnturmacao = 'Ativa' | 'Remanejado' | 'Cancelada' | 'Encerrada';

export interface EnturmacaoRecord {
  id: string;
  alunoId: string;
  alunoNome?: string;
  alunoSimade?: string;
  alunoCpf?: string;
  matriculaId?: string;
  escolaId: string;
  escolaNome?: string;
  periodoLetivoId: string;
  periodoLetivoNome?: string;
  turmaId: string;
  turmaNome?: string;
  turmaOrigemId?: string;
  turmaOrigemNome?: string;
  turmaDestinoId?: string;
  turmaDestinoNome?: string;
  tipoMovimentacao: TipoMovimentacaoEnturmacao;
  situacao: SituacaoEnturmacao;
  // Situação da matrícula do ano (Ativa/Pendente/Concluída...).
  situacaoMatricula?: string;
  // Tag do ano: remanejamento registrado no histórico desta matrícula.
  remanejado?: boolean;
  dataEnturmacao: string;
  dataEncerramento?: string;
  motivo?: string;
  observacoes?: string;
  usuarioResponsavel: string;
  criadoEm?: string;
  atualizadoEm?: string;
}

export interface EnturmacaoAuditLog {
  id: string;
  enturmacaoId: string;
  alunoId: string;
  alunoNome: string;
  matriculaId?: string;
  escolaId: string;
  periodoLetivoId: string;
  periodoLetivoNome?: string;
  turmaOrigemId?: string;
  turmaOrigemNome?: string;
  turmaDestinoId?: string;
  turmaDestinoNome?: string;
  tipoMovimentacao: TipoMovimentacaoEnturmacao;
  motivo?: string;
  observacoes?: string;
  usuarioResponsavel: string;
  dataMovimentacao: string;
  criadoEm: string;
}

export interface EnturmacaoFilterState {
  escolaId: string;
  periodoLetivoId: string;
  turmaId: string;
  nomeOuSimade: string;
  situacaoEnturmacao: string; // 'TODOS' | 'ENTURMADO' | 'NAO_ENTURMADO' | 'REMANEJADO' | 'CANCELADO'
}

export interface StudentEnturmacaoView {
  alunoId: string;
  alunoNome: string;
  simade: string;
  cpf?: string;
  dataNascimento?: string;
  matriculaId?: string;
  situacaoMatricula: string;
  turmaAtualId?: string;
  turmaAtualNome?: string;
  anoSerie: string;
  turno: string;
  escolaId: string;
  escolaNome?: string;
  periodoLetivoId?: string;
  periodoLetivoNome?: string;
  ultimaEnturmacao?: EnturmacaoRecord;
  historicoCount: number;
}
