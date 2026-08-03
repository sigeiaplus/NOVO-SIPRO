import { PeriodoLetivo, Divisao, Parametro, MatrizCurricular } from '../types/matrizCurricular';

export const INITIAL_PERIODOS_LETIVOS: PeriodoLetivo[] = [
  {
    id: 'per-2027',
    nome: 'ANO LETIVO 2027',
    anoAdministrativo: 2027,
    dataInicial: '2027-02-01',
    dataFinal: '2027-12-18',
    situacao: 'Ativo',
  },
  {
    id: 'per-2026',
    nome: 'ANO LETIVO 2026',
    anoAdministrativo: 2026,
    dataInicial: '2026-02-01',
    dataFinal: '2026-12-18',
    situacao: 'Ativo',
  },
];

export const INITIAL_DIVISOES: Divisao[] = [
  {
    id: 'div-1t',
    nome: '1º Trimestre',
    tipo: 'Trimestral',
    ordem: 1,
    recuperacaoFinal: false,
    conceitoFinal: false,
    considerarMaiorNota: false,
    dataInicio: '2026-02-01',
    dataFim: '2026-05-31',
    situacao: 'Ativo',
  },
  {
    id: 'div-2t',
    nome: '2º Trimestre',
    tipo: 'Trimestral',
    ordem: 2,
    recuperacaoFinal: false,
    conceitoFinal: false,
    considerarMaiorNota: false,
    dataInicio: '2026-06-01',
    dataFim: '2026-08-31',
    situacao: 'Ativo',
  },
  {
    id: 'div-3t',
    nome: '3º Trimestre',
    tipo: 'Trimestral',
    ordem: 3,
    recuperacaoFinal: true,
    conceitoFinal: false,
    considerarMaiorNota: false,
    dataInicio: '2026-09-01',
    dataFim: '2026-12-20',
    situacao: 'Ativo',
  },
];

export const INITIAL_PARAMETROS: Parametro[] = [
  {
    id: 'par-01',
    codigo: 'PAR01',
    descricao: 'SISTEMA TRIMESTRAL DE 100 PONTOS (30/30/40)',
    medida: 'Nota',
    organizacaoCurso: 'Anual',
    tipoDivisao: 'Trimestral',
    quantidadeCasasDecimais: 2,
    situacao: 'Ativo',
    divisoes: [
      {
        divisaoId: 'div-1t',
        divisaoNome: '1º Trimestre',
        ordemDivisao: 1,
        tipoLancamento: 'Avaliação/Frequência',
        formulaCalculo: 'Soma',
        valorDivisao: 30,
        dataInicio: '2026-02-01',
        dataFim: '2026-05-31',
      },
      {
        divisaoId: 'div-2t',
        divisaoNome: '2º Trimestre',
        ordemDivisao: 2,
        tipoLancamento: 'Avaliação/Frequência',
        formulaCalculo: 'Soma',
        valorDivisao: 30,
        dataInicio: '2026-06-01',
        dataFim: '2026-08-31',
      },
      {
        divisaoId: 'div-3t',
        divisaoNome: '3º Trimestre',
        ordemDivisao: 3,
        tipoLancamento: 'Avaliação/Frequência',
        formulaCalculo: 'Soma',
        valorDivisao: 40,
        dataInicio: '2026-09-01',
        dataFim: '2026-12-20',
      },
    ],
  },
];

export const INITIAL_MATRIZES: MatrizCurricular[] = [
  {
    id: 'matriz-fundamental',
    codigo: 'MAT-EF9A',
    nome: 'MATRIZ ENSINO FUNDAMENTAL I E II (9 ANOS)',
    tipoEnsino: 'EDUCAÇÃO REGULAR',
    nivel: 'ENSINO FUNDAMENTAL',
    etapa: '1º AO 9º ANO',
    curso: 'ENSINO FUNDAMENTAL - 9 ANOS',
    turno: 'MANHÃ / TARDE',
    especificidade: 'NÃO SE APLICA',
    anoAdministrativo: 2026,
    periodoLetivoId: 'per-2026',
    periodoLetivoNome: 'ANO LETIVO 2026',
    parametroId: 'par-01',
    parametroDescricao: 'SISTEMA TRIMESTRAL DE 100 PONTOS (30/30/40)',
    situacao: 'Ativo',
  },
];
