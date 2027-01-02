export interface School {
  id: string;
  name: string;
  codeInep: string;
  city: string;
  uf: string;
  network: 'Municipal' | 'Estadual' | 'Federal' | 'Privada';
}

export interface FamilyMember {
  nome: string;
  tipo: 'Mãe' | 'Pai' | 'Responsável Legal' | 'Outro';
  cpf?: string;
  telefone?: string;
  profissao?: string;
  escolaridade?: string;
  resideComAluno: boolean;
}

export interface DocumentosAluno {
  certidaoTipo?: 'Nova' | 'Antiga';
  certidaoMatricula?: string; // 32 dígitos para nova
  certidaoTermo?: string;
  certidaoFolha?: string;
  certidaoLivro?: string;
  cartorioEmissor?: string;
  dataEmissaoCertidao?: string;
  cpf?: string;
  rgNumero?: string;
  rgOrgaoEmissor?: string;
  rgUfEmissao?: string;
  rgDataEmissao?: string;
  cartaoSus?: string;
  tituloEleitor?: string;
}

export interface EnderecoAluno {
  cep?: string;
  logradouro?: string;
  numero?: string;
  complemento?: string;
  bairro?: string;
  municipio?: string;
  uf?: string;
  zona?: 'Urbana' | 'Rural';
  atendimentoHospitalarDomiciliar?: 'Não recebe' | 'Em domicílio' | 'Em hospital' | string;
  transporteEscolar?: 'Utiliza' | 'Não utiliza' | string;
  poderPublicoTransporte?: 'Municipal' | 'Estadual' | 'Ambos' | string;
  veiculosTransporteRodoviario?: string[];
  veiculosTransporteAquaviario?: string[];
  opcaoTransporte?: 'Micro-ônibus' | 'Ônibus' | 'Vans/Kombi' | 'Não informado' | string;
  pontoParada?: string;
}

export interface NecessidadesEspeciais {
  possuiNecessidades: boolean;
  necessidadeEspecialOpcao?: string;
  transtornoEspectroAutista?: string;
  altasHabilidadesSuperdotacao?: string;
  outrosNecessidades?: string;
  observacoes?: string;
  deficiencias: string[];
  recursosAcessibilidade: string[];
  possuiLaudoMedico: boolean;
  cidMedico?: string;
  nomeMedicoCrm?: string;
  observacoesAee?: string;
  exclusivoSalaRecursos: boolean;
  exclusivoCertificacao: boolean;
}

export interface MatriculaInfo {
  anoLetivo: string;
  etapaModalidade: string;
  anoSeriePretendida: string;
  turnoPreferencial: 'Matutino' | 'Vespertino' | 'Noturno' | 'Integral';
  situacaoMatricula: 'Pendente' | 'Ativa' | 'Concluída' | 'Cancelada';
  turmaId?: string;
  turma?: string;
  escolaOrigem?: string;
  dependenciaOrigem?: string;
  observacoesVidaEscolar?: string;
}

export interface SchoolHistoryRecord {
  id: string;
  escolaId: string;
  nomeEscola: string;
  inepEscola?: string;
  anoLetivo: string;
  etapaTurma: string;
  turno: string;
  periodoLetivo: string; // Ex: "2026 - 1º Semestre" / "2025 - Anual"
  situacao: 'Ativo' | 'Concluído' | 'Transferido' | 'Afastado';
  dataInicio: string;
  dataFim?: string;
}

export interface SiblingLink {
  id: string;
  nome: string;
  codigoSimade: string;
  codigoInep: string;
  cpf?: string;
  escolaNome?: string;
  inepEscola?: string;
}

export interface Student {
  id: string;
  codigoSimade: string;
  codigoInep: string;
  nomeCompleto: string;
  nomeSocial?: string;
  dataNascimento: string;
  sexo: 'Masculino' | 'Feminino' | 'Outro';
  corRaca: 'Branca' | 'Preta' | 'Parda' | 'Amarela' | 'Indígena' | 'Não declarada';
  nacionalidade: 'Brasileira' | 'Naturalizado' | 'Estrangeiro';
  ufNascimento: string;
  municipioNascimento: string;
  paisOrigem?: string;
  dataEntradaPais?: string;
  situacaoCadastral: 'Ativo' | 'Transferido' | 'Inativo' | 'Pendente';
  recebeBeneficiosProgramasSociais?: boolean;
  
  // Vínculos com escolas
  escolaAtualId: string; // ID da escola onde está vinculado/associado atualmente
  escolasAnterioresIds?: string[];
  historicoVinculos?: SchoolHistoryRecord[];
  // Tag Remanejado não é do estudante: mora no histórico da
  // matrícula do ano (renovação nasce zerada).
  arquivoPermanente: boolean; // Toggle Arquivo Permanente
  averbadoNome: boolean; // Averbar Nome / Vincular Vida Escolar status
  irmaos?: SiblingLink[]; // Vínculos de irmãos na rede

  filiacao?: FamilyMember[];
  documentos?: DocumentosAluno;
  endereco?: EnderecoAluno;
  necessidadesEspeciais?: NecessidadesEspeciais;
  matricula?: MatriculaInfo;

  dataCriacao?: string;
  ultimaAtualizacao?: string;
}

export interface SearchFilters {
  codigoSimade: string;
  codigoInep: string;
  nomeAluno: string;
  dataNascimento: string;
  nomeFiliacao: string;
}

export type FormMode = 'INCLUIR' | 'ASSOCIAR' | 'EDITAR' | 'VISUALIZAR';

export interface SiproUser {
  id: string;
  login: string;
  nome: string;
  role: string; // 'admin' | 'administrador' | 'secretaria' | 'diretor' | 'professor'
  escolaId?: string;
  escolasIds?: string[];
  tipoSecretaria?: string;
  email?: string;
}

