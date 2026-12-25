export type SituacaoStatus = 'Ativo' | 'Inativo' | 'Encerrado';

export interface PeriodoLetivo {
  id: string;
  escolaId?: string;
  nome: string; // ex: "Ano Letivo 2027"
  anoLetivo: number; // ex: 2027
  dataInicial: string; // YYYY-MM-DD
  dataFinal: string; // YYYY-MM-DD
  situacao: SituacaoStatus;
  criadoEm?: string;
  atualizadoEm?: string;
}

export type TipoDivisao = 'Trimestral' | 'Bimestral' | 'Semestral' | 'Anual' | 'Personalizado';

export interface Divisao {
  id: string;
  escolaId?: string;
  /** Ano letivo (período) da divisão. Vazio só em registro antigo sem vínculo. */
  periodoLetivoId?: string;
  nome: string; // ex: "1º Trimestre", "2º Trimestre"
  tipo: TipoDivisao;
  ordem: number;
  recuperacaoFinal: boolean;
  conceitoFinal: boolean;
  considerarMaiorNota: boolean;
  dataInicio?: string; // YYYY-MM-DD (Data de Início do Trimestre/Divisão)
  dataFim?: string; // YYYY-MM-DD (Data de Fim do Trimestre/Divisão)
  situacao: SituacaoStatus;
  criadoEm?: string;
  atualizadoEm?: string;
}

export interface ParametroDivisaoConfig {
  divisaoId: string;
  divisaoNome?: string;
  ordemDivisao: number;
  tipoLancamento: 'Avaliação/Frequência' | 'Avaliação' | 'Frequência';
  formulaCalculo: 'Soma' | 'Média' | 'Maior Nota';
  valorDivisao: number; // ex: 25, 30, 35, 100
  /** Média mínima da divisão. null/undefined = não aplicável (ex.: modalidade por conceito). */
  mediaMinima?: number | null;
  recuperacaoFinal?: boolean;
  conceitoFinal?: boolean;
  considerarMaiorNota?: boolean;
  dataInicio?: string; // YYYY-MM-DD (Data de Início)
  dataFim?: string; // YYYY-MM-DD (Data de Fim)
}

export interface Parametro {
  id: string;
  escolaId?: string;
  /** Ano letivo (período) do parâmetro. Vazio só em registro antigo sem vínculo. */
  periodoLetivoId?: string;
  codigo?: string;
  descricao: string; // ex: "Ensino Fundamental Regular - Trimestral"
  medida: 'Nota' | 'Conceito';
  organizacaoCurso: 'Anual' | 'Semestral' | 'Trimestral' | 'Bimestral';
  tipoDivisao: TipoDivisao;
  quantidadeCasasDecimais: number; // ex: 2
  /** Média mínima anual. null/undefined = não aplicável (ex.: Educação Infantil). */
  mediaMinimaAnual?: number | null;
  situacao: SituacaoStatus;
  divisoes: ParametroDivisaoConfig[];
  criadoEm?: string;
  atualizadoEm?: string;
}

export interface MatrizCurricular {
  id: string;
  escolaId?: string;
  codigo?: string;
  nome: string; // ex: "PMM - ENSINO REGULAR - FUNDAMENTAL II"
  tipoEnsino: string; // ex: "ENSINO REGULAR", "EJA"
  nivel: string; // ex: "ENSINO FUNDAMENTAL", "ENSINO MÉDIO"
  etapa: string; // ex: "6º AO 9º ANO", "1º AO 5º ANO"
  curso: string; // ex: "ENSINO FUNDAMENTAL - 9 ANOS"
  turno: string; // ex: "MANHÃ / TARDE", "INTEGRAL"
  especificidade: string; // ex: "NÃO SE APLICA", "EDUCAÇÃO ESPECIAL"
  anoLetivo: number;
  periodoLetivoId: string;
  periodoLetivoNome?: string;
  parametroId: string;
  parametroDescricao?: string;
  situacao: SituacaoStatus;
  criadoEm?: string;
  atualizadoEm?: string;
}

export type AreaConhecimento =
  | 'Linguagens'
  | 'Matemática'
  | 'Ciências da Natureza'
  | 'Ciências Humanas'
  | 'Ensino Religioso'
  | 'Parte Diversificada'
  | 'Eletivas / Itinerários';

export type TipoComponente = 'BNCC' | 'Parte Diversificada' | 'Atividade Complementar' | 'Eletiva';

export interface ComponenteCurricular {
  id: string;
  escolaId?: string;
  matrizId: string;
  /** Vínculo real com `disciplinas.id`. Nulo quando não há correspondência segura. */
  disciplinaId?: string;
  disciplinaNome: string; // ex: "LÍNGUA PORTUGUESA"
  codigoDisciplina?: string;
  areaConhecimento: AreaConhecimento;
  tipoComponente: TipoComponente;
  cargaHorariaSemanal: number; // Aulas semanais (ex: 5)
  aulasAnuais: number; // Total de aulas por ano (ex: 200)
  cargaHorariaAnual: string; // Carga horária anual em HH:MM:SS (ex: "166:40:00" ou "200:00:00")
  obrigatoria: boolean;
  ordemExibicao: number;
  situacao: SituacaoStatus;
  criadoEm?: string;
  atualizadoEm?: string;
}

