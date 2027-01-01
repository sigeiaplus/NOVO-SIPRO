import { ordenarAlunos, ordenarTurmas } from './ordenacao';
// encerramentoAnoLetivoApi.ts
//
// Módulo Encerramento do Ano Letivo (resultado acadêmico final: Aprovado/Reprovado).
//
// Regras acadêmicas usadas (todas derivadas do que já existe no SIDEGE e no banco):
//   - Aulas: mesmos indicadores de Avaliações/Frequência (aulas cadastradas na
//     período x aulas lecionadas, via `contarAulasNaDivisao`). Metas
//     administrativas não são referência acadêmica e não são consultadas.
//   - Notas: fonte oficial exclusiva `notas_confirmadas.nota_final` (calculada pelo
//     SIDEGE). Os pontos obrigatórios das avaliações normais seguem a mesma lógica
//     de fechamento do SIDEGE (`fetchIndicadoresDivisao`). Nota ausente/em branco
//     NUNCA vira zero: bloqueia o encerramento.
//   - Professores: componente da turma sem `professor_id` bloqueia o encerramento.
//   - Fechamento: usa `trimestres_fechados` ativo (`aberto_em IS NULL`) por
//     turma_disciplina + período. Nunca usa `divisoes.situacao` como substituto.
//   - Recuperação final (EII): não é somada às períodos normais. Quando há nota
//     oficial na recuperação, aplica-se a regra do SIDEGE (`divisaoConsideraMaiorNota`):
//     maior valor entre a soma dos períodos normais e a nota da recuperação.
//     A EII pode permanecer aberta.
//   - Classificação: `parametros.media_minima_anual` (média/nota mínima anual
//     configurada). Sem esse parâmetro, a classificação é bloqueada (não se
//     inventa limite).
//
// Este módulo NÃO grava em notas, notas_confirmadas, trimestres_fechados,
// turmas, alunos ou qualquer tabela acadêmica existente. A única escrita é o
// INSERT em `public.encerramentos_ano_letivo` (tabela proposta em
// sql/migracao_encerramento_ano_letivo_20261219.sql).

import { garantirSessaoAuth, getSupabaseClient, isSupabaseReady } from './supabase';
import { periodoAnoLetivoSelecionado } from './anoLetivoFiltro';
import { validarAcessoSecretaria } from './autorizacaoSecretaria';
import { fetchParametroAcademico, ParametroAcademico, DivisaoAcademica } from './siproGridApi';
import {
  fetchFechamentosAtivosDetalhados,
  fetchIndicadoresDivisao,
  TurmaDisciplinaEscola,
  FechamentoAtivoDetalhado,
  IndicadorFechamento,
} from './fechamentoDivisaoApi';
import { Divisao } from '../types/matrizCurricular';
import { fetchConfiguracaoParaEscola } from './configuracoesApi';
import { fetchFrequenciaTurma } from './frequenciaApi';

/** Frequência mínima padrão da LDB (75%) quando a rede+ano ainda não
 *  configurou outro valor em configuracoes_rede.frequencia_minima. */
export const FREQUENCIA_MINIMA_PADRAO = 75;

const PAGINA = 1000;
const LOTE_IDS = 60;

export const SQL_ENCERRAMENTO_ARQUIVO = 'sql/migracao_encerramento_ano_letivo_20261219.sql';

function chunks<T>(lista: T[], tamanho: number): T[][] {
  const saida: T[][] = [];
  for (let i = 0; i < lista.length; i += tamanho) saida.push(lista.slice(i, i + tamanho));
  return saida;
}

function normalizar(valor?: string | null): string {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function roundTo(value: number, casas: number): number {
  const factor = Math.pow(10, casas);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function tabelaEncerramentoAusente(mensagem?: string | null): boolean {
  const msg = String(mensagem || '');
  return (
    /encerramentos_ano_letivo/i.test(msg) &&
    /(does not exist|not found|could not find the table|schema cache|PGRST205|42P01|relation .* does not exist)/i.test(msg)
  );
}

function numeroValido(valor: any): number | null {
  if (valor === null || valor === undefined || valor === '') return null;
  const n = Number(valor);
  return Number.isFinite(n) ? n : null;
}

async function buscarTodasAsPaginas<T>(montar: () => any): Promise<{ data: T[]; error: string | null }> {
  const todos: T[] = [];
  for (let inicio = 0; ; inicio += PAGINA) {
    const { data, error } = await montar().range(inicio, inicio + PAGINA - 1);
    if (error) return { data: todos, error: error.message };
    const linhas = (data ?? []) as T[];
    todos.push(...linhas);
    if (linhas.length < PAGINA) break;
    if (inicio > 500000) break;
  }
  return { data: todos, error: null };
}

// ─────────────────────────────────────────────
// Tipos públicos
// ─────────────────────────────────────────────

export interface TurmaAtivaEncerramento {
  id: string;
  nome: string;
  nomeSimples?: string | null;
  codigo: string | null;
  ano: string | null;
  turno: string | null;
  nivel?: string | null;
  etapa?: string | null;
  escolaId: string;
  periodoLetivoId: string | null;
  periodoNome: string | null;
  anoLetivo: number | null;
  totalAlunos: number;
}

export interface DivisaoEncerramento {
  id: string;
  nome: string;
  ordem: number;
  valorDivisao: number;
  recuperacaoFinal: boolean;
  conceitoFinal: boolean;
  considerarMaiorNota: boolean;
  dataInicio: string | null;
  dataFim: string | null;
}

export interface DisciplinaTurmaEncerramento {
  turmaDisciplinaId: string;
  disciplinaId: string;
  disciplinaNome: string;
  professorId: string | null;
  professorNome: string | null;
  componenteId: string | null;
}

export interface NotaDivisaoResultado {
  divisaoId: string;
  divisaoNome: string;
  ordem: number;
  notaFinal: number;
}

export interface RecuperacaoResultado {
  divisaoId: string;
  divisaoNome: string;
  notaFinal: number | null;
  aplicada: boolean;
  observacao: string | null;
}

export interface ResultadoDisciplinaAluno {
  /** Faltas/presenças apuradas nas aulas lecionadas dos períodos normais. */
  faltas: number;
  presencas: number;
  frequenciaPercentual: number | null;
  turmaDisciplinaId: string;
  disciplinaId: string;
  disciplinaNome: string;
  divisoesNormais: NotaDivisaoResultado[];
  somaDivisoesNormais: number | null;
  recuperacoes: RecuperacaoResultado[];
  resultadoFinal: number | null;
  mediaMinimaAnual: number | null;
  aprovado: boolean | null;
}

export interface AnaliseAluno {
  alunoId: string;
  nome: string;
  codigoSimade: string | null;
  situacaoCadastro: string | null;
  apto: boolean;
  pendencias: string[];
  resultado: 'Aprovado' | 'Reprovado' | 'Reclassificação' | null;
  /** Frequência anual (presenças/(presenças+faltas) nos períodos normais). */
  frequenciaPercentual: number | null;
  frequenciaMinima: number;
  /** Abaixo da frequência mínima: reclassificação (LDB), não aprovação comum. */
  reclassificacao: boolean;
  totalFaltas: number;
  totalPresencas: number;
  /** Necessidade especial/flexibilização: lido dos campos EXISTENTES de
   *  `alunos` (necessidades_especiais, necessidade_especial_opcao,
   *  observacoes_necessidades). Não há campo próprio de "flexibilização"
   *  no cadastro; `verificado=false` quando a consulta desses campos falha. */
  necessidadeEspecial: { verificado: boolean; possui: boolean; descricao: string | null };
  disciplinas: ResultadoDisciplinaAluno[];
}

/** Pendência estruturada para a tabela Componente Curricular | Pendência | Ação.
 *  `view` é a tela do SIREDE onde a pendência se resolve. */
export interface PendenciaEstruturadaEncerramento {
  id: string;
  tipo: string;
  componenteCurricular: string;
  pendencia: string;
  acaoLabel: string;
  view: string;
  alunoId?: string | null;
  alunoNome?: string | null;
  /** Alunos agrupados (ex.: nota pendente de vários alunos no mesmo componente). */
  alunos?: { id: string; nome: string }[];
  disciplinaId?: string | null;
  turmaDisciplinaId?: string | null;
  divisaoId?: string | null;
  divisaoNome?: string | null;
}

/** Únicas opções para ALTERAR o resultado final (decisão de Henrique,
 *  2026-12-23). "Aprovado"/"Reprovado" puros não são opção de alteração:
 *  sem alteração, vale o resultado calculado. */
export type OpcaoResultadoFinalAlterado =
  | 'aprovado-conselho'
  | 'aprovado-recuperacao-final'
  | 'reprovado-faltas'
  | 'reprovado-mandato-judicial'
  | 'reprovado-conselho';

export interface ResultadoFinalAlterado {
  opcao: OpcaoResultadoFinalAlterado;
  rotulo: string;
  divisaoRecuperacaoFinalId: string | null;
  divisaoRecuperacaoFinalNome: string | null;
  resultadoCalculado: 'Aprovado' | 'Reprovado' | 'Reclassificação' | null;
}

export function rotuloResultadoFinalAlterado(
  opcao: OpcaoResultadoFinalAlterado,
  divisaoRecuperacaoFinalNome?: string | null
): string {
  switch (opcao) {
    case 'aprovado-conselho': return 'Aprovado por conselho de classe';
    case 'aprovado-recuperacao-final':
      return divisaoRecuperacaoFinalNome
        ? `Aprovado através da recuperação final — ${divisaoRecuperacaoFinalNome}`
        : 'Aprovado através da recuperação final';
    case 'reprovado-faltas': return 'Reprovado por faltas';
    case 'reprovado-mandato-judicial': return 'Reprovado por mandato judicial';
    case 'reprovado-conselho': return 'Reprovado por conselho de classe';
  }
}

export function situacaoBaseResultadoAlterado(
  opcao: OpcaoResultadoFinalAlterado
): 'Aprovado' | 'Reprovado' {
  return opcao.startsWith('aprovado') ? 'Aprovado' : 'Reprovado';
}

export interface ParametroEncerramento {
  id: string;
  codigo: string | null;
  descricao: string;
  medida: string;
  organizacaoCurso: string;
  tipoDivisao: string;
  quantidadeCasasDecimais: number;
  mediaMinimaAnual: number | null;
  divisoes: DivisaoEncerramento[];
}

export interface AnaliseTurmaEncerramento {
  turma: TurmaAtivaEncerramento;
  parametro: ParametroEncerramento;
  disciplinas: DisciplinaTurmaEncerramento[];
  alunos: AnaliseAluno[];
  pendenciasTurma: string[];
  pendenciasEstruturadas: PendenciaEstruturadaEncerramento[];
  avisos: string[];
  geradoEm: string;
}

export interface EncerramentoRegistro {
  id: string;
  escolaId: string;
  escolaNome: string | null;
  periodoLetivoId: string;
  periodoLetivoNome: string | null;
  anoLetivo: number;
  turmaId: string;
  turmaNome: string | null;
  alunoId: string;
  alunoNome: string | null;
  situacaoFinal: 'Aprovado' | 'Reprovado' | 'Reclassificação';
  /** Alteração manual do resultado final, quando houve. Gravada na estrutura
   *  existente `resultado_utilizado` (JSON) + justificativa, porque não há
   *  coluna própria confirmada para o rótulo completo; `situacao_final`
   *  guarda a base Aprovado/Reprovado. */
  resultadoFinalAlterado: ResultadoFinalAlterado | null;
  justificativa: string;
  resultadoUtilizado: any;
  mediaMinimaAnual: number | null;
  usuarioResponsavelId: string;
  usuarioResponsavelNome: string | null;
  usuarioResponsavelLogin: string | null;
  usuarioResponsavelRole: string | null;
  usuarioResponsavelOrigem: string | null;
  encerradoEm: string;
}

export interface UsuarioResponsavelEncerramento {
  id: string;
  nome?: string | null;
  login?: string | null;
  role?: string | null;
}

// ─────────────────────────────────────────────
// 1. Turmas ativas da escola
// ─────────────────────────────────────────────

export async function fetchTurmasAtivasEncerramento(
  escolaId: string
): Promise<{ data: TurmaAtivaEncerramento[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { data: [], error: 'Supabase não conectado: não é possível ler as turmas.' };
  }
  if (!escolaId) return { data: [], error: 'Escola ativa não informada.' };

  let consulta = client
    .from('turmas')
    .select('id,nome,nome_simples:sigla,codigo,ano,turno,nivel,etapa_ensino,ano_serie,status,periodo_letivo_id,escola_id')
    .eq('escola_id', escolaId);
  const periodoAnoLetivo = periodoAnoLetivoSelecionado(escolaId);
  if (periodoAnoLetivo) consulta = consulta.eq('periodo_letivo_id', periodoAnoLetivo);
  const { data, error } = await consulta.order('nome', { ascending: true });

  if (error) return { data: [], error: `Erro ao consultar turmas: ${error.message}` };

  const ativas = ((data ?? []) as any[]).filter((t) => {
    const status = normalizar(t.status);
    return !status || status === 'ATIVO' || status === 'ATIVA';
  });
  if (ativas.length === 0) return { data: [], error: null };

  const periodoIds = [...new Set(ativas.map((t) => t.periodo_letivo_id).filter(Boolean).map(String))];
  const periodosPorId = new Map<string, any>();
  for (const lote of chunks(periodoIds, LOTE_IDS)) {
    const { data: periodos } = await client
      .from('periodos_letivos')
      .select('id,nome,ano_administrativo')
      .in('id', lote);
    (periodos ?? []).forEach((p: any) => periodosPorId.set(String(p.id), p));
  }

  const { data: alunosTurmas } = await client
    .from('alunos')
    .select('id,turma_id')
    .eq('escola_id', escolaId)
    .in('turma_id', ativas.map((t) => t.id));
  const totalPorTurma = new Map<string, number>();
  (alunosTurmas ?? []).forEach((a: any) =>
    totalPorTurma.set(String(a.turma_id), (totalPorTurma.get(String(a.turma_id)) ?? 0) + 1)
  );

  const turmas: TurmaAtivaEncerramento[] = ativas.map((t) => {
    const periodo = t.periodo_letivo_id ? periodosPorId.get(String(t.periodo_letivo_id)) : null;
    return {
      id: String(t.id),
      nome: String(t.nome ?? t.id),
      nomeSimples: t.nome_simples ?? null,
      codigo: t.codigo ?? null,
      ano: t.ano ?? null,
      turno: t.turno ?? null,
      nivel: t.nivel ?? null,
      etapa: t.ano_serie ?? t.etapa_ensino ?? t.ano ?? null,
      escolaId: String(t.escola_id),
      periodoLetivoId: t.periodo_letivo_id ? String(t.periodo_letivo_id) : null,
      periodoNome: periodo?.nome ?? null,
      anoLetivo:
        periodo?.ano_administrativo === null || periodo?.ano_administrativo === undefined
          ? null
          : Number(periodo.ano_administrativo),
      totalAlunos: totalPorTurma.get(String(t.id)) ?? 0,
    };
  });

  return { data: ordenarTurmas(turmas), error: null };
}

// ─────────────────────────────────────────────
// 2. Encerramentos já registrados
// ─────────────────────────────────────────────

function mapEncerramentoRow(row: any): EncerramentoRegistro {
  return {
    id: String(row.id),
    escolaId: String(row.escola_id),
    escolaNome: row.escola_nome ?? null,
    periodoLetivoId: String(row.periodo_letivo_id),
    periodoLetivoNome: row.periodo_letivo_nome ?? null,
    anoLetivo: Number(row.ano_letivo),
    turmaId: String(row.turma_id),
    turmaNome: row.turma_nome ?? null,
    alunoId: String(row.aluno_id),
    alunoNome: row.aluno_nome ?? null,
    situacaoFinal: row.situacao_final === 'Reprovado' ? 'Reprovado' : row.situacao_final === 'Reclassificação' ? 'Reclassificação' : 'Aprovado',
    resultadoFinalAlterado: row.resultado_utilizado?.resultadoFinalAlterado ?? (row.resultado_final_alterado ? { rotulo: row.resultado_final_alterado } : null),
    justificativa: String(row.justificativa ?? ''),
    resultadoUtilizado: row.resultado_utilizado ?? null,
    mediaMinimaAnual: numeroValido(row.media_minima_anual),
    usuarioResponsavelId: String(row.usuario_responsavel_id),
    usuarioResponsavelNome: row.usuario_responsavel_nome ?? null,
    usuarioResponsavelLogin: row.usuario_responsavel_login ?? null,
    usuarioResponsavelRole: row.usuario_responsavel_role ?? null,
    usuarioResponsavelOrigem: row.usuario_responsavel_origem ?? null,
    encerradoEm: String(row.encerrado_em ?? ''),
  };
}

export async function fetchEncerramentosEscola(
  escolaId: string
): Promise<{ data: EncerramentoRegistro[]; tableExists: boolean; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { data: [], tableExists: false, error: 'Supabase não conectado.' };
  }
  if (!escolaId) return { data: [], tableExists: true, error: null };

  const res = await buscarTodasAsPaginas<any>(() =>
    client
      .from('encerramentos_ano_letivo')
      .select('*')
      .eq('escola_id', escolaId)
      .order('encerrado_em', { ascending: false })
      .order('id', { ascending: true })
  );

  if (res.error) {
    if (tabelaEncerramentoAusente(res.error)) {
      return { data: [], tableExists: false, error: null };
    }
    return { data: [], tableExists: true, error: `Erro ao consultar encerramentos: ${res.error}` };
  }

  return { data: res.data.map(mapEncerramentoRow), tableExists: true, error: null };
}

// ─────────────────────────────────────────────
// 3. Análise acadêmica da turma (somente leitura)
// ─────────────────────────────────────────────

function divisaoParaFechamento(d: DivisaoAcademica): Divisao {
  return {
    id: d.id,
    escolaId: d.escolaId,
    nome: d.nome,
    tipo: (d.tipo || 'Personalizado') as Divisao['tipo'],
    ordem: d.ordem,
    recuperacaoFinal: d.recuperacaoFinal,
    conceitoFinal: d.conceitoFinal,
    considerarMaiorNota: d.considerarMaiorNota,
    dataInicio: d.dataInicio,
    dataFim: d.dataFim,
    situacao: normalizar(d.situacao) === 'INATIVO' ? 'Inativo' : 'Ativo',
  };
}

function fechamentoDaDivisao(
  fechamentos: FechamentoAtivoDetalhado[],
  tdId: string,
  divisao: DivisaoEncerramento
): FechamentoAtivoDetalhado | undefined {
  return fechamentos.find(
    (f) =>
      f.turmaDisciplinaId === tdId &&
      (f.divisaoId ? f.divisaoId === divisao.id : Number(f.trimestre) === Number(divisao.ordem))
  );
}

export async function analisarTurmaEncerramento(
  turmaId: string,
  escolaId: string
): Promise<{ data: AnaliseTurmaEncerramento | null; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { data: null, error: 'Supabase não conectado: não é possível analisar a turma.' };
  }
  if (!turmaId || !escolaId) return { data: null, error: 'Turma ou escola não informada.' };

  // Turma e ano letivo
  const { data: turmaRow, error: turmaError } = await client
    .from('turmas')
    .select('id,nome,nome_simples:sigla,codigo,ano,turno,nivel,etapa_ensino,ano_serie,status,periodo_letivo_id,escola_id')
    .eq('id', turmaId)
    .maybeSingle();
  if (turmaError) return { data: null, error: `Erro ao consultar turma: ${turmaError.message}` };
  if (!turmaRow) return { data: null, error: 'Turma não encontrada.' };
  if (String(turmaRow.escola_id) !== String(escolaId)) {
    return { data: null, error: 'A turma não pertence à escola ativa.' };
  }

  let periodo: any = null;
  if (turmaRow.periodo_letivo_id) {
    const { data: periodoRow, error: periodoError } = await client
      .from('periodos_letivos')
      .select('id,nome,ano_administrativo,situacao')
      .eq('id', turmaRow.periodo_letivo_id)
      .maybeSingle();
    if (periodoError) return { data: null, error: `Erro ao consultar ano letivo: ${periodoError.message}` };
    periodo = periodoRow;
  }

  const turma: TurmaAtivaEncerramento = {
    id: String(turmaRow.id),
    nome: String(turmaRow.nome ?? turmaRow.id),
    codigo: turmaRow.codigo ?? null,
    ano: turmaRow.ano ?? null,
    turno: turmaRow.turno ?? null,
    nivel: turmaRow.nivel ?? null,
    etapa: turmaRow.ano_serie ?? turmaRow.etapa_ensino ?? turmaRow.ano ?? null,
    escolaId: String(turmaRow.escola_id),
    periodoLetivoId: turmaRow.periodo_letivo_id ? String(turmaRow.periodo_letivo_id) : null,
    periodoNome: periodo?.nome ?? null,
    anoLetivo:
      periodo?.ano_administrativo === null || periodo?.ano_administrativo === undefined
        ? null
        : Number(periodo.ano_administrativo),
    totalAlunos: 0,
  };

  // Parâmetro pedagógico da turma (programa curricular)
  const paramRes = await fetchParametroAcademico(escolaId, turmaId);
  if (paramRes.error || !paramRes.parametro) {
    return { data: null, error: paramRes.error || 'Parâmetro pedagógico não encontrado para a turma.' };
  }
  const parametroAcademico: ParametroAcademico = paramRes.parametro;

  const { data: parametroRow, error: parametroError } = await client
    .from('parametros')
    .select('id,media_minima_anual')
    .eq('id', parametroAcademico.id)
    .maybeSingle();
  if (parametroError) {
    return { data: null, error: `Erro ao consultar parâmetro pedagógico: ${parametroError.message}` };
  }
  const mediaMinimaAnual = numeroValido(parametroRow?.media_minima_anual);

  const divisoes: DivisaoEncerramento[] = parametroAcademico.divisoes.map((d) => ({
    id: d.id,
    nome: d.nome,
    ordem: d.ordem,
    valorDivisao: d.valorDivisao,
    recuperacaoFinal: d.recuperacaoFinal,
    conceitoFinal: d.conceitoFinal,
    considerarMaiorNota: d.considerarMaiorNota,
    dataInicio: d.dataInicio ?? null,
    dataFim: d.dataFim ?? null,
  }));

  const parametro: ParametroEncerramento = {
    id: parametroAcademico.id,
    codigo: parametroAcademico.codigo ?? null,
    descricao: parametroAcademico.descricao,
    medida: parametroAcademico.medida,
    organizacaoCurso: parametroAcademico.organizacaoCurso,
    tipoDivisao: parametroAcademico.tipoDivisao,
    quantidadeCasasDecimais: parametroAcademico.quantidadeCasasDecimais,
    mediaMinimaAnual,
    divisoes,
  };

  const divisoesNormais = divisoes.filter((d) => !d.recuperacaoFinal);
  const divisoesRecuperacao = divisoes.filter((d) => d.recuperacaoFinal);

  const pendenciasTurmaSet = new Set<string>();
  const avisos: string[] = [];
  // Pendências estruturadas (tabela Componente | Pendência | Ação). As
  // strings de pendenciasTurma/aluno.pendencias seguem existindo para
  // compatibilidade; a tabela usa esta lista.
  const pendenciasEstruturadas: PendenciaEstruturadaEncerramento[] = [];
  const registrarPendencia = (pend: PendenciaEstruturadaEncerramento) => {
    if (!pendenciasEstruturadas.some((x) => x.id === pend.id)) pendenciasEstruturadas.push(pend);
  };

  if (!turma.periodoLetivoId || !turma.anoLetivo) {
    pendenciasTurmaSet.add(
      'A turma não tem ano letivo/ano letivo vinculado. Vincule o ano letivo na turma antes de encerrar.'
    );
    registrarPendencia({ id: 'periodo-letivo', tipo: 'periodo-letivo', componenteCurricular: '— (turma)',
      pendencia: 'Turma sem ano letivo/ano letivo vinculado.',
      acaoLabel: 'Vincular ano letivo', view: 'matriz-periodo' });
  }
  if (divisoesNormais.length === 0) {
    pendenciasTurmaSet.add('Nenhum período normal está configurada no parâmetro pedagógico da turma.');
    registrarPendencia({ id: 'sem-divisao-normal', tipo: 'divisao', componenteCurricular: '— (parâmetro)',
      pendencia: 'Nenhum período normal configurada no parâmetro pedagógico da turma.',
      acaoLabel: 'Configurar períodos', view: 'matriz-divisao' });
  }
  if (mediaMinimaAnual === null) {
    pendenciasTurmaSet.add(
      'Média mínima anual não configurada em parametros.media_minima_anual; a situação final não pode ser calculada.'
    );
    registrarPendencia({ id: 'media-minima', tipo: 'parametro', componenteCurricular: '— (parâmetro)',
      pendencia: 'Média mínima anual não configurada; a situação final não pode ser calculada.',
      acaoLabel: 'Configurar parâmetro', view: 'matriz-parametro' });
  }
  if (divisoesRecuperacao.length > 0) {
    avisos.push(
      'A recuperação final (EII) pode permanecer aberta. Quando houver nota oficial registrada, aplica-se a regra de maior nota do SIDEGE (maior valor entre a soma dos períodos normais e a nota da recuperação), sem somar a EII às períodos normais.'
    );
  }

  // Disciplinas da turma (turma_disciplinas + professores)
  const { data: tdRows, error: tdError } = await client
    .from('turma_disciplinas')
    .select('id,turma_id,disciplina_id,professor_id,componente_id')
    .eq('turma_id', turmaId);
  if (tdError) return { data: null, error: `Erro ao consultar disciplinas da turma: ${tdError.message}` };

  const tdList = (tdRows ?? []) as any[];
  if (tdList.length === 0) {
    pendenciasTurmaSet.add('A turma não possui disciplinas vinculadas em turma_disciplinas.');
    registrarPendencia({ id: 'sem-componentes', tipo: 'componentes', componenteCurricular: '— (turma)',
      pendencia: 'Turma sem componentes curriculares vinculados.',
      acaoLabel: 'Vincular componentes', view: 'matriz-componentes' });
  }

  const disciplinaIds = [...new Set(tdList.map((td) => td.disciplina_id).filter(Boolean).map(String))];
  const disciplinaNomePorId = new Map<string, string>();
  for (const lote of chunks(disciplinaIds, LOTE_IDS)) {
    const { data: discRows, error: discError } = await client
      .from('disciplinas')
      .select('id,nome')
      .in('id', lote);
    if (discError) return { data: null, error: `Erro ao consultar disciplinas: ${discError.message}` };
    (discRows ?? []).forEach((d: any) => disciplinaNomePorId.set(String(d.id), String(d.nome ?? d.id)));
  }

  const professorIds = [...new Set(tdList.map((td) => td.professor_id).filter(Boolean).map(String))];
  const professorNomePorId = new Map<string, string>();
  for (const lote of chunks(professorIds, LOTE_IDS)) {
    const { data: profRows, error: profError } = await client
      .from('professores')
      .select('id,nome')
      .in('id', lote);
    if (profError) return { data: null, error: `Erro ao consultar professores: ${profError.message}` };
    (profRows ?? []).forEach((p: any) => professorNomePorId.set(String(p.id), String(p.nome || p.id)));
  }

  const disciplinas: DisciplinaTurmaEncerramento[] = tdList.map((td) => {
    const discId = String(td.disciplina_id);
    const professorId = td.professor_id ? String(td.professor_id) : null;
    return {
      turmaDisciplinaId: String(td.id),
      disciplinaId: discId,
      disciplinaNome: disciplinaNomePorId.get(discId) ?? `Disciplina ${discId}`,
      professorId,
      professorNome: professorId ? professorNomePorId.get(professorId) ?? null : null,
      componenteId: td.componente_id ? String(td.componente_id) : null,
    };
  });

  for (const disc of disciplinas) {
    if (!disc.professorId) {
      pendenciasTurmaSet.add(
        `Componente curricular ${disc.disciplinaNome} sem professor associado à turma.`
      );
      registrarPendencia({ id: `professor|${disc.turmaDisciplinaId}`, tipo: 'professor',
        componenteCurricular: disc.disciplinaNome,
        pendencia: 'Componente curricular sem professor associado à turma.',
        acaoLabel: 'Associar professor', view: 'matriz-componentes',
        disciplinaId: disc.disciplinaId, turmaDisciplinaId: disc.turmaDisciplinaId });
    }
  }

  // Alunos matriculados na turma (vínculo atual: alunos.turma_id + escola_id)
  const { data: alunosRows, error: alunosError } = await client
    .from('alunos')
    .select('id,nome_completo,codigo_simade,situacao_final,turma_id,escola_id')
    .eq('turma_id', turmaId)
    .eq('escola_id', escolaId)
    .order('nome_completo', { ascending: true });
  if (alunosError) return { data: null, error: `Erro ao consultar alunos da turma: ${alunosError.message}` };
  const alunosLista = (alunosRows ?? []) as any[];

  // Necessidade especial/flexibilização: campos existentes em `alunos`,
  // em consulta separada para não derrubar a análise se algum não existir.
  const necessidadePorAluno = new Map<string, AnaliseAluno['necessidadeEspecial']>();
  {
    const { data: neRows, error: neError } = await client
      .from('alunos')
      .select('id,necessidades_especiais,necessidade_especial_opcao,observacoes_necessidades')
      .eq('turma_id', turmaId)
      .eq('escola_id', escolaId);
    if (neError) {
      avisos.push('Necessidade especial/flexibilização dos alunos não pôde ser consultada nesta análise (campos de alunos indisponíveis).');
    } else {
      for (const row of (neRows ?? []) as any[]) {
        let ne: any = {};
        try {
          ne = typeof row.necessidades_especiais === 'string'
            ? JSON.parse(row.necessidades_especiais || '{}')
            : row.necessidades_especiais ?? {};
        } catch { ne = {}; }
        const partes = [
          row.necessidade_especial_opcao && row.necessidade_especial_opcao !== 'Não possui'
            ? String(row.necessidade_especial_opcao) : null,
          Array.isArray(ne.deficiencias) && ne.deficiencias.length ? ne.deficiencias.join(', ') : null,
          ne.observacoesAee ? String(ne.observacoesAee) : null,
          row.observacoes_necessidades ? String(row.observacoes_necessidades) : null,
        ].filter(Boolean) as string[];
        const possui = Boolean(
          ne.possuiNecessidades || partes.length > 0 || ne.exclusivoSalaRecursos || ne.exclusivoCertificacao
        );
        necessidadePorAluno.set(String(row.id), {
          verificado: true,
          possui,
          descricao: partes.length ? partes.join(' · ') : possui ? 'Registrada no cadastro do aluno.' : null,
        });
      }
    }
  }

  // Fechamentos oficiais
  const tdIds = disciplinas.map((d) => d.turmaDisciplinaId);
  const fechRes = await fetchFechamentosAtivosDetalhados(tdIds);
  if (fechRes.error) {
    return { data: null, error: `Erro ao consultar fechamentos de período: ${fechRes.error}` };
  }
  const fechamentos = fechRes.data;

  // Notas oficiais: notas_confirmadas.nota_final (calculada pelo SIDEGE)
  const confirmadasRes = await buscarTodasAsPaginas<any>(() =>
    client
      .from('notas_confirmadas')
      .select('id,aluno_id,turma_disciplina_id,divisao_id,trimestre,nota_final,updated_at')
      .in('turma_disciplina_id', tdIds.length > 0 ? tdIds : ['__sem_td__'])
      .order('id', { ascending: true })
  );
  if (confirmadasRes.error) {
    return { data: null, error: `Erro ao consultar notas_confirmadas: ${confirmadasRes.error}` };
  }

  const confirmadasPorChave = new Map<string, any>();
  for (const row of confirmadasRes.data) {
    const divisao = row.divisao_id
      ? divisoes.find((d) => d.id === String(row.divisao_id))
      : divisoes.find((d) => Number(d.ordem) === Number(row.trimestre));
    if (!divisao) continue;
    const key = `${row.aluno_id}|${row.turma_disciplina_id}|${divisao.id}`;
    const atual = confirmadasPorChave.get(key);
    if (atual && String(atual.updated_at || '') > String(row.updated_at || '')) continue;
    confirmadasPorChave.set(key, row);
  }

  // Indicadores do SIDEGE (aulas/notas) por período normal
  const tdsEscola: TurmaDisciplinaEscola[] = disciplinas.map((d) => ({
    id: d.turmaDisciplinaId,
    turmaId,
    turmaNome: turma.nome,
    turmaCodigo: turma.codigo,
    disciplinaId: d.disciplinaId,
    disciplinaNome: d.disciplinaNome,
  }));

  const indicadoresPorDivTd = new Map<string, IndicadorFechamento>();
  const indResultados = await Promise.all(divisoesNormais.map(async (div) => ({
    div,
    indRes: await fetchIndicadoresDivisao(divisaoParaFechamento(parametroAcademico.divisoes.find((d) => d.id === div.id) as DivisaoAcademica), tdsEscola),
  })));
  for (const { div, indRes } of indResultados) {
    if (indRes.error) {
      return { data: null, error: `Erro ao calcular indicadores de ${div.nome}: ${indRes.error}` };
    }
    indRes.data.forEach((ind) => indicadoresPorDivTd.set(`${div.id}|${ind.turmaDisciplinaId}`, ind));
  }

  // Pendências da turma (aulas, valor do período, fechamento e professores)
  for (const disc of disciplinas) {
    for (const div of divisoesNormais) {
      const ind = indicadoresPorDivTd.get(`${div.id}|${disc.turmaDisciplinaId}`);

      if (ind && ind.aulasLecionadas < ind.aulasPrevistas) {
        pendenciasTurmaSet.add(
          `Aulas lecionadas em ${div.nome} (${disc.disciplinaNome}): ${ind.aulasLecionadas} de ${ind.aulasPrevistas} cadastradas.`
        );
        registrarPendencia({ id: `aulas|${disc.turmaDisciplinaId}|${div.id}`, tipo: 'aulas',
          componenteCurricular: disc.disciplinaNome,
          pendencia: `Aulas lecionadas em ${div.nome}: ${ind.aulasLecionadas} de ${ind.aulasPrevistas} cadastradas.`,
          acaoLabel: 'Marcar aulas dadas', view: 'aulas-dadas',
          disciplinaId: disc.disciplinaId, turmaDisciplinaId: disc.turmaDisciplinaId,
          divisaoId: div.id, divisaoNome: div.nome });
      }

      if (ind && ind.exigeNota && ind.notasEsperadas <= 0) {
        pendenciasTurmaSet.add(
          `Valor do período não configurado em parametro_divisoes.valor_divisao (${div.nome}, ${disc.disciplinaNome}).`
        );
        registrarPendencia({ id: `valor-divisao|${disc.turmaDisciplinaId}|${div.id}`, tipo: 'valor-divisao',
          componenteCurricular: disc.disciplinaNome,
          pendencia: `Valor do período ${div.nome} não configurado no parâmetro.`,
          acaoLabel: 'Configurar período', view: 'matriz-divisao',
          disciplinaId: disc.disciplinaId, turmaDisciplinaId: disc.turmaDisciplinaId,
          divisaoId: div.id, divisaoNome: div.nome });
      }

      // Os pontos lançados em avaliacoes/notas (visão do Fechamento de Período)
      // são apenas informativos: a nota obrigatória é conferida por aluno na
      // fonte oficial notas_confirmadas.nota_final, no cálculo de cada aluno.

      if (!fechamentoDaDivisao(fechamentos, disc.turmaDisciplinaId, div)) {
        pendenciasTurmaSet.add(
          `Período ${div.nome} não está fechada para ${disc.disciplinaNome} (trimestres_fechados).`
        );
        registrarPendencia({ id: `fechamento|${disc.turmaDisciplinaId}|${div.id}`, tipo: 'fechamento',
          componenteCurricular: disc.disciplinaNome,
          pendencia: `Período ${div.nome} ainda não foi fechada.`,
          acaoLabel: 'Fechar período', view: 'fechamento-trimestres',
          disciplinaId: disc.disciplinaId, turmaDisciplinaId: disc.turmaDisciplinaId,
          divisaoId: div.id, divisaoNome: div.nome });
      }
    }
  }

  const pendenciasTurma = [...pendenciasTurmaSet];
  const casas = parametro.quantidadeCasasDecimais;

  // Frequência como referência do encerramento (LDB): mínimo configurável
  // por rede+ano; sem configuração, padrão declarado de 75%.
  let frequenciaMinima = FREQUENCIA_MINIMA_PADRAO;
  if (turma.anoLetivo) {
    const cfg = await fetchConfiguracaoParaEscola(escolaId, turma.anoLetivo);
    const cfgMin = cfg.data?.frequenciaMinima;
    if (cfgMin !== null && cfgMin !== undefined && Number.isFinite(cfgMin)) {
      frequenciaMinima = cfgMin;
    } else {
      avisos.push(
        `Frequência mínima da rede+ano não configurada; usado o padrão da LDB de ${FREQUENCIA_MINIMA_PADRAO}%. Abaixo dele, o aluno entra como reclassificação.`
      );
    }
  }
  const freqPorAluno = new Map<string, { presencas: number; faltas: number }>();
  const freqPorAlunoTd = new Map<string, { presencas: number; faltas: number }>();
  const freqResultados = await Promise.all(divisoesNormais.map(async (div) => ({
    div,
    freqRes: await fetchFrequenciaTurma({
      turmaId, turmaDisciplinaIds: tdIds, divisaoId: div.id, minimo: frequenciaMinima,
    }),
  })));
  for (const { div, freqRes } of freqResultados) {
    if (freqRes.error) {
      avisos.push(`Frequência de ${div.nome} não pôde ser consultada (${freqRes.error}); reclassificação por frequência pode ficar incompleta nesta análise.`);
      continue;
    }
    for (const [chave, freq] of Object.entries(freqRes.data)) {
      const alunoIdFreq = chave.split('_')[0];
      const atual = freqPorAluno.get(alunoIdFreq) ?? { presencas: 0, faltas: 0 };
      atual.presencas += freq.presencas;
      atual.faltas += freq.faltas;
      freqPorAluno.set(alunoIdFreq, atual);
      const tdFreq = chave.split('_').slice(1).join('_');
      const atualTd = freqPorAlunoTd.get(`${alunoIdFreq}|${tdFreq}`) ?? { presencas: 0, faltas: 0 };
      atualTd.presencas += freq.presencas;
      atualTd.faltas += freq.faltas;
      freqPorAlunoTd.set(`${alunoIdFreq}|${tdFreq}`, atualTd);
    }
  }

  // Análise por aluno
  const alunos: AnaliseAluno[] = alunosLista.map((alunoRow) => {
    const alunoId = String(alunoRow.id);
    const nome = String(alunoRow.nome_completo ?? alunoId);
    const situacaoCadastro = alunoRow.situacao_final ? String(alunoRow.situacao_final) : null;
    const pendenciasSet = new Set<string>(pendenciasTurma);

    const situacaoNorm = normalizar(situacaoCadastro);
    if (situacaoNorm && situacaoNorm !== 'ATIVA' && situacaoNorm !== 'ATIVO') {
      pendenciasSet.add(
        `Situação atual do aluno é "${situacaoCadastro}". Movimentações de matrícula devem ser tratadas em Matrículas.`
      );
      registrarPendencia({ id: `situacao-cadastro|${alunoId}`, tipo: 'situacao-cadastro',
        componenteCurricular: '— (matrícula)',
        pendencia: `Situação atual de ${nome} é "${situacaoCadastro}"; movimentação de matrícula pendente.`,
        acaoLabel: 'Abrir Matrículas', view: 'matriculas', alunoId, alunoNome: nome });
    }

    const disciplinasResultado: ResultadoDisciplinaAluno[] = [];

    for (const disc of disciplinas) {
      const notasNormais: NotaDivisaoResultado[] = [];
      let todasNormaisValidas = true;

      if (divisoesNormais.length === 0) todasNormaisValidas = false;

      for (const div of divisoesNormais) {
        const row = confirmadasPorChave.get(`${alunoId}|${disc.turmaDisciplinaId}|${div.id}`);
        const nota = row ? numeroValido(row.nota_final) : null;
        if (nota === null) {
          todasNormaisValidas = false;
          pendenciasSet.add(
            row
              ? `Nota oficial em branco/inválida em ${div.nome} (${disc.disciplinaNome}).`
              : `Nota oficial pendente em ${div.nome} (${disc.disciplinaNome}).`
          );
          registrarPendencia({ id: `nota|${disc.turmaDisciplinaId}|${div.id}|${alunoId}`, tipo: 'nota-oficial',
            componenteCurricular: disc.disciplinaNome,
            pendencia: row
              ? `Nota oficial em branco/inválida em ${div.nome}.`
              : `Nota oficial pendente em ${div.nome}.`,
            acaoLabel: 'Lançar notas', view: 'avaliacao-frequencia',
            alunoId, alunoNome: nome, alunos: [{ id: alunoId, nome }],
            disciplinaId: disc.disciplinaId, turmaDisciplinaId: disc.turmaDisciplinaId,
            divisaoId: div.id, divisaoNome: div.nome });
        } else {
          notasNormais.push({
            divisaoId: div.id,
            divisaoNome: div.nome,
            ordem: div.ordem,
            notaFinal: nota,
          });
        }
      }

      let somaNormais: number | null = null;
      if (todasNormaisValidas) {
        somaNormais = roundTo(
          notasNormais.reduce((acc, n) => acc + n.notaFinal, 0),
          casas
        );
      }

      const recuperacoesResultado: RecuperacaoResultado[] = [];
      let resultadoFinal: number | null = null;

      if (somaNormais !== null) {
        let final = somaNormais;

        for (const divRec of divisoesRecuperacao) {
          const row = confirmadasPorChave.get(`${alunoId}|${disc.turmaDisciplinaId}|${divRec.id}`);
          const notaRec = row ? numeroValido(row.nota_final) : null;

          if (notaRec === null) {
            recuperacoesResultado.push({
              divisaoId: divRec.id,
              divisaoNome: divRec.nome,
              notaFinal: null,
              aplicada: false,
              observacao: row
                ? 'Nota de recuperação em branco/inválida; não substitui o resultado anterior.'
                : 'Sem nota de recuperação registrada; a período pode permanecer aberta.',
            });
            continue;
          }

          if (divRec.conceitoFinal) {
            pendenciasSet.add(
              `Período de recuperação "${divRec.nome}" está marcada como conceito final e não possui regra numérica configurada (${disc.disciplinaNome}).`
            );
            registrarPendencia({ id: `recuperacao-conceito|${disc.turmaDisciplinaId}|${divRec.id}`, tipo: 'recuperacao-conceito',
              componenteCurricular: disc.disciplinaNome,
              pendencia: `Período de recuperação "${divRec.nome}" é conceito final sem regra numérica configurada.`,
              acaoLabel: 'Configurar período', view: 'matriz-divisao',
              disciplinaId: disc.disciplinaId, turmaDisciplinaId: disc.turmaDisciplinaId,
              divisaoId: divRec.id, divisaoNome: divRec.nome });
            recuperacoesResultado.push({
              divisaoId: divRec.id,
              divisaoNome: divRec.nome,
              notaFinal: notaRec,
              aplicada: false,
              observacao: 'Período por conceito final: regra numérica não configurada.',
            });
            continue;
          }

          // Regra do SIDEGE (divisaoConsideraMaiorNota): maior nota, sem somar.
          const aplicada = notaRec > final;
          final = Math.max(final, notaRec);
          recuperacoesResultado.push({
            divisaoId: divRec.id,
            divisaoNome: divRec.nome,
            notaFinal: notaRec,
            aplicada,
            observacao: aplicada
              ? 'Nota da recuperação substituiu a soma dos períodos normais por ser maior.'
              : 'Soma dos períodos normais permaneceu maior que a nota da recuperação.',
          });
        }

        resultadoFinal = roundTo(final, casas);
      }

      const aprovado =
        resultadoFinal !== null && mediaMinimaAnual !== null
          ? resultadoFinal >= mediaMinimaAnual
          : null;

      const freqDisc = freqPorAlunoTd.get(`${alunoId}|${disc.turmaDisciplinaId}`);
      const totalFreqDisc = freqDisc ? freqDisc.presencas + freqDisc.faltas : 0;
      disciplinasResultado.push({
        faltas: freqDisc?.faltas ?? 0,
        presencas: freqDisc?.presencas ?? 0,
        frequenciaPercentual: totalFreqDisc > 0
          ? roundTo(((freqDisc?.presencas ?? 0) / totalFreqDisc) * 100, 2)
          : null,
        turmaDisciplinaId: disc.turmaDisciplinaId,
        disciplinaId: disc.disciplinaId,
        disciplinaNome: disc.disciplinaNome,
        divisoesNormais: notasNormais,
        somaDivisoesNormais: somaNormais,
        recuperacoes: recuperacoesResultado,
        resultadoFinal,
        mediaMinimaAnual,
        aprovado,
      });
    }

    const pendencias = [...pendenciasSet];
    const apto = pendencias.length === 0 && disciplinasResultado.length > 0 && disciplinasResultado.every((d) => d.aprovado !== null);
    const freqAluno = freqPorAluno.get(alunoId);
    const totalFreq = freqAluno ? freqAluno.presencas + freqAluno.faltas : 0;
    const frequenciaPercentual = totalFreq > 0
      ? roundTo((freqAluno!.presencas / totalFreq) * 100, 2)
      : null;
    const reclassificacao = frequenciaPercentual !== null && frequenciaPercentual < frequenciaMinima;
    const todasAprovadas = disciplinasResultado.every((d) => d.aprovado === true);
    // Nota abaixo da média e frequência abaixo do mínimo são pendências
    // separadas: primeiro a recuperação pela nota. Reclassificação só é
    // o resultado quando a nota já fechou e sobra decidir a frequência.
    const resultado: AnaliseAluno['resultado'] = apto
      ? reclassificacao && todasAprovadas
        ? 'Reclassificação'
        : todasAprovadas
          ? 'Aprovado'
          : 'Reprovado'
      : null;

    return {
      alunoId,
      nome,
      codigoSimade: alunoRow.codigo_simade ?? null,
      situacaoCadastro,
      apto,
      pendencias,
      resultado,
      frequenciaPercentual,
      frequenciaMinima,
      reclassificacao,
      totalFaltas: freqAluno?.faltas ?? 0,
      totalPresencas: freqAluno?.presencas ?? 0,
      necessidadeEspecial: necessidadePorAluno.get(alunoId) ?? { verificado: false, possui: false, descricao: null },
      disciplinas: disciplinasResultado,
    };
  });

  // Agrupa nota oficial pendente do mesmo componente+período numa linha só
  // da tabela (com a lista de alunos), para a tabela não virar centenas de linhas.
  const pendenciasAgrupadas: PendenciaEstruturadaEncerramento[] = [];
  const grupoNotaPorChave = new Map<string, PendenciaEstruturadaEncerramento>();
  for (const pend of pendenciasEstruturadas) {
    if (pend.tipo !== 'nota-oficial') { pendenciasAgrupadas.push(pend); continue; }
    const chave = `${pend.turmaDisciplinaId}|${pend.divisaoId}|${pend.pendencia}`;
    const grupo = grupoNotaPorChave.get(chave);
    if (grupo) {
      grupo.alunos = ordenarAlunos([...(grupo.alunos ?? []), ...(pend.alunos ?? [])]);
    } else {
      const novo = { ...pend, id: `nota|${pend.turmaDisciplinaId}|${pend.divisaoId}` };
      grupoNotaPorChave.set(chave, novo);
      pendenciasAgrupadas.push(novo);
    }
  }
  for (const grupo of grupoNotaPorChave.values()) {
    const nomes = (grupo.alunos ?? []).map((a) => a.nome);
    grupo.pendencia = `${grupo.pendencia} ${nomes.length} aluno(s): ${nomes.join(', ')}.`;
    if (nomes.length !== 1) { grupo.alunoId = null; grupo.alunoNome = null; }
  }

  return {
    data: {
      turma,
      parametro,
      disciplinas,
      alunos: ordenarAlunos(alunos),
      pendenciasTurma,
      pendenciasEstruturadas: pendenciasAgrupadas,
      avisos,
      geradoEm: new Date().toISOString(),
    },
    error: null,
  };
}

// ─────────────────────────────────────────────
// 4. Registro do encerramento
// ─────────────────────────────────────────────

export async function encerrarAlunos(params: {
  escolaId: string;
  turmaId: string;
  alunoIds: string[];
  justificativa: string;
  /** Alteração manual do resultado final por aluno (só as 5 opções
   *  permitidas). Sem entrada para o aluno, vale o resultado calculado. */
  alteracoesResultadoFinal?: Record<string, {
    opcao: OpcaoResultadoFinalAlterado;
    divisaoRecuperacaoFinalId?: string | null;
  }>;
  /** Decisão de reclassificação por aluno com frequência abaixo do
   *  mínimo e nota fechada: apto a passar mesmo com as faltas, ou não.
   *  Não altera nota nem abona falta; fica registrada com a justificativa. */
  decisoesReclassificacao?: Record<string, 'apto' | 'nao-apto'>;
  usuario: UsuarioResponsavelEncerramento | null | undefined;
  escolaNome?: string | null;
}): Promise<{ success: boolean; error: string | null; data: EncerramentoRegistro[] }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { success: false, error: 'Supabase não conectado.', data: [] };
  }

  const justificativa = String(params.justificativa ?? '').trim();
  if (!justificativa) {
    return {
      success: false,
      error: 'Informe uma justificativa para o encerramento. O campo é obrigatório e não pode ficar vazio.',
      data: [],
    };
  }

  const alunoIds = [...new Set((params.alunoIds || []).map(String).filter(Boolean))];
  if (alunoIds.length === 0) {
    return { success: false, error: 'Selecione pelo menos um aluno para encerrar.', data: [] };
  }

  if (!params.usuario?.id) {
    return { success: false, error: 'Usuário não autenticado. Faça login para registrar o encerramento.', data: [] };
  }

  // Autorização pelo vínculo real (secretaria/admin/diretor da escola),
  // conferido no servidor a partir da sessão. O ID salvo no navegador pode
  // ser antigo (professor/Auth) e não existir em public.users; depender só
  // dele bloqueava quem tinha vínculo correto.
  // Conferências independentes em paralelo (antes eram em série).
  const [acesso, usuarioRes] = await Promise.all([
    validarAcessoSecretaria(params.escolaId),
    client.from('users').select('id,nome,login,role').eq('id', params.usuario.id).maybeSingle(),
  ]);

  let responsavel: {
    id: string; nome: string | null; login: string | null; role: string | null;
    origem: 'users' | 'admins' | null;
  } | null = null;
  if (usuarioRes.data) {
    responsavel = {
      id: String(usuarioRes.data.id),
      nome: usuarioRes.data.nome ?? params.usuario.nome ?? acesso.nome ?? null,
      login: usuarioRes.data.login ?? params.usuario.login ?? null,
      role: acesso.papel ?? usuarioRes.data.role ?? params.usuario.role ?? null,
      origem: 'users',
    };
  } else if (acesso.ok) {
    responsavel = {
      id: String(acesso.authUid ?? params.usuario.id),
      nome: acesso.nome ?? params.usuario.nome ?? null,
      login: params.usuario.login ?? null,
      role: acesso.papel ?? params.usuario.role ?? null,
      // Trava do banco aceita só 'users'/'admins'/null; conta Auth grava null,
      // com id/nome/papel do vínculo preservados nas outras colunas.
      origem: null,
    };
  } else {
    // Sem vínculo validado, mantém o caminho legado (users/admins).
    const adminRes = await client
      .from('admins')
      .select('id,login')
      .eq('id', params.usuario.id)
      .maybeSingle();
    if (adminRes.data) {
      responsavel = {
        id: String(adminRes.data.id),
        nome: params.usuario.nome ?? adminRes.data.login ?? null,
        login: adminRes.data.login ?? params.usuario.login ?? null,
        role: params.usuario.role ?? 'admin',
        origem: 'admins',
      };
    }
  }
  if (!responsavel) {
    return { success: false, error: acesso.erro || 'Usuário sem acesso autorizado ao SIREDE.', data: [] };
  }

  // Verifica se a tabela de encerramentos já existe.
  const probe = await client.from('encerramentos_ano_letivo').select('id').limit(1);
  if (probe.error) {
    if (tabelaEncerramentoAusente(probe.error.message)) {
      return {
        success: false,
        error: `Tabela "encerramentos_ano_letivo" não encontrada. Aplique ${SQL_ENCERRAMENTO_ARQUIVO} no banco para registrar encerramentos.`,
        data: [],
      };
    }
    return { success: false, error: `Erro ao acessar encerramentos: ${probe.error.message}`, data: [] };
  }

  const analiseRes = await analisarTurmaEncerramento(params.turmaId, params.escolaId);
  if (analiseRes.error || !analiseRes.data) {
    return { success: false, error: analiseRes.error || 'Não foi possível analisar a turma.', data: [] };
  }
  const analise = analiseRes.data;

  if (!analise.turma.periodoLetivoId || !analise.turma.anoLetivo) {
    return {
      success: false,
      error: 'A turma não tem ano letivo/ano letivo vinculado. Vincule o ano letivo antes de encerrar.',
      data: [],
    };
  }

  // Já encerrados no mesmo aluno + turma + ano letivo
  const existentesRes = await client
    .from('encerramentos_ano_letivo')
    .select('id,aluno_id,aluno_nome')
    .eq('turma_id', params.turmaId)
    .eq('periodo_letivo_id', analise.turma.periodoLetivoId)
    .in('aluno_id', alunoIds);
  if (existentesRes.error) {
    return {
      success: false,
      error: `Erro ao verificar encerramentos existentes: ${existentesRes.error.message}`,
      data: [],
    };
  }
  if ((existentesRes.data ?? []).length > 0) {
    const nomes = (existentesRes.data ?? [])
      .map((r: any) => r.aluno_nome || r.aluno_id)
      .join(', ');
    return {
      success: false,
      error: `Já existe encerramento registrado neste ano letivo para: ${nomes}.`,
      data: [],
    };
  }

  const analisesSelecionadas = alunoIds.map((id) => {
    const encontrada = analise.alunos.find((a) => a.alunoId === id);
    if (!encontrada) {
      return { alunoId: id, erro: 'Aluno não pertence à turma/escola analisada.' };
    }
    if (!encontrada.apto || !encontrada.resultado) {
      const motivo = encontrada.pendencias[0] || 'Pendências acadêmicas impedem o encerramento.';
      return { alunoId: id, erro: `${encontrada.nome}: ${motivo}` };
    }
    return { alunoId: id, erro: null as string | null, aluno: encontrada };
  });

  const bloqueados = analisesSelecionadas.filter((a) => a.erro);
  if (bloqueados.length > 0) {
    return {
      success: false,
      error: `Encerramento bloqueado por pendências: ${bloqueados.map((b) => b.erro).join(' | ')}`,
      data: [],
    };
  }

  const recuperacoes = analise.parametro.divisoes.filter((d) => d.recuperacaoFinal);

  // Valida as alterações de resultado final antes de gravar qualquer linha.
  const OPCOES_ALTERACAO: OpcaoResultadoFinalAlterado[] = [
    'aprovado-conselho', 'aprovado-recuperacao-final', 'reprovado-faltas',
    'reprovado-mandato-judicial', 'reprovado-conselho',
  ];
  const alteracaoPorAluno = new Map<string, ResultadoFinalAlterado>();
  for (const [alunoIdAlt, alt] of Object.entries(params.alteracoesResultadoFinal ?? {})) {
    if (!alunoIds.includes(alunoIdAlt) || !alt?.opcao) continue;
    if (!OPCOES_ALTERACAO.includes(alt.opcao)) {
      return { success: false, error: 'Opção de alteração do resultado final não permitida.', data: [] };
    }
    let divisaoRec: DivisaoEncerramento | null = null;
    if (alt.opcao === 'aprovado-recuperacao-final') {
      divisaoRec = recuperacoes.find((d) => d.id === alt.divisaoRecuperacaoFinalId)
        ?? (recuperacoes.length === 1 ? recuperacoes[0] : null);
      if (!divisaoRec) {
        return {
          success: false,
          error: 'Não há período de recuperação final cadastrada (ou ela não foi indicada) para aprovar através da recuperação final.',
          data: [],
        };
      }
    }
    const alunoAlt = analise.alunos.find((a) => a.alunoId === alunoIdAlt);
    alteracaoPorAluno.set(alunoIdAlt, {
      opcao: alt.opcao,
      rotulo: rotuloResultadoFinalAlterado(alt.opcao, divisaoRec?.nome),
      divisaoRecuperacaoFinalId: divisaoRec?.id ?? null,
      divisaoRecuperacaoFinalNome: divisaoRec?.nome ?? null,
      resultadoCalculado: alunoAlt?.resultado ?? null,
    });
  }

  // Reclassificação exige decisão expressa na tela de justificativas.
  for (const item of analisesSelecionadas) {
    const aluno = item.aluno!;
    if (aluno.resultado === 'Reclassificação' && !params.decisoesReclassificacao?.[aluno.alunoId]) {
      return {
        success: false,
        error: `${aluno.nome}: frequência abaixo de ${aluno.frequenciaMinima}% — decida na justificativa se está apto ou não apto à reclassificação antes de encerrar.`,
        data: [],
      };
    }
  }

  const agora = new Date().toISOString();

  const rows = analisesSelecionadas.map((item) => {
    const aluno = item.aluno!;
    const alteracao = alteracaoPorAluno.get(aluno.alunoId) ?? null;
    const decisaoReclassificacao = aluno.resultado === 'Reclassificação'
      ? params.decisoesReclassificacao?.[aluno.alunoId] ?? null
      : null;
    const situacaoReclassificacao = decisaoReclassificacao === 'apto'
      ? 'Aprovado'
      : decisaoReclassificacao === 'nao-apto'
        ? 'Reprovado'
        : aluno.resultado;
    const registroReclassificacao = decisaoReclassificacao
      ? `\n[Reclassificação de ${aluno.nome}: ${decisaoReclassificacao === 'apto' ? 'apto a passar de ano mesmo com frequência de' : 'não apto a passar de ano com frequência de'} ${aluno.frequenciaPercentual ?? '—'}% (mínimo ${aluno.frequenciaMinima}%). Nota e faltas mantidas como estão, sem abono.]`
      : '';
    return {
      escola_id: params.escolaId,
      escola_nome: params.escolaNome ?? null,
      periodo_letivo_id: analise.turma.periodoLetivoId,
      periodo_letivo_nome: analise.turma.periodoNome,
      ano_letivo: analise.turma.anoLetivo,
      turma_id: analise.turma.id,
      turma_nome: analise.turma.nome,
      aluno_id: aluno.alunoId,
      aluno_nome: aluno.nome,
      // situacao_final guarda a base (Aprovado/Reprovado/Reclassificação);
      // o rótulo completo vai na coluna própria e em resultado_utilizado.
      situacao_final: alteracao ? situacaoBaseResultadoAlterado(alteracao.opcao) : situacaoReclassificacao,
      justificativa: `${justificativa}${registroReclassificacao}${alteracao
        ? `\n[Resultado final alterado de ${aluno.nome}: ${alteracao.rotulo}. Resultado calculado: ${alteracao.resultadoCalculado ?? '—'}.]`
        : ''}`,
      resultado_final_alterado: alteracao?.rotulo ?? null,
      media_minima_anual: analise.parametro.mediaMinimaAnual,
      resultado_utilizado: {
        regraClassificacao: 'nota final por disciplina >= parametros.media_minima_anual',
        regraRecuperacao:
          recuperacoes.length > 0
            ? 'maior nota entre a soma dos períodos normais e a nota da EII (regra do SIDEGE); EII não é somada'
            : null,
        fonteNotas: 'notas_confirmadas.nota_final (SIDEGE)',
        parametroId: analise.parametro.id,
        parametroDescricao: analise.parametro.descricao,
        mediaMinimaAnual: analise.parametro.mediaMinimaAnual,
        quantidadeCasasDecimais: analise.parametro.quantidadeCasasDecimais,
        resultadoFinalAlterado: alteracao,
        necessidadeEspecial: aluno.necessidadeEspecial,
        totalFaltas: aluno.totalFaltas,
        frequenciaPercentual: aluno.frequenciaPercentual,
        frequenciaMinima: aluno.frequenciaMinima,
        reclassificacaoFrequencia: aluno.reclassificacao,
        decisaoReclassificacao,
        regraFrequencia: `frequência abaixo de ${aluno.frequenciaMinima}% = reclassificação decidida no Encerramento, sem alterar nota e sem abonar falta`,
        disciplinas: aluno.disciplinas,
        avisos: analise.avisos,
      },
      usuario_responsavel_id: responsavel.id,
      usuario_responsavel_nome: responsavel.nome,
      usuario_responsavel_login: responsavel.login,
      usuario_responsavel_role: responsavel.role,
      usuario_responsavel_origem: responsavel.origem,
      encerrado_em: agora,
    };
  });

  const { data, error } = await client
    .from('encerramentos_ano_letivo')
    .insert(rows)
    .select('*');

  if (error) {
    if (tabelaEncerramentoAusente(error.message)) {
      return {
        success: false,
        error: `Tabela "encerramentos_ano_letivo" não encontrada. Aplique ${SQL_ENCERRAMENTO_ARQUIVO} no banco para registrar encerramentos.`,
        data: [],
      };
    }
    if (/23505|duplicate key|unique constraint/i.test(error.message)) {
      return {
        success: false,
        error: 'Já existe encerramento registrado para um dos alunos selecionados neste ano letivo.',
        data: [],
      };
    }
    return { success: false, error: `Erro ao registrar encerramento: ${error.message}`, data: [] };
  }

  return {
    success: true,
    error: null,
    data: ((data ?? []) as any[]).map(mapEncerramentoRow),
  };
}

// ─────────────────────────────────────────────
// 5. Remover encerramento (lixeira)
// ─────────────────────────────────────────────

/** Remove o encerramento do aluno e, com ele, a justificativa gravada
 *  (a justificativa mora na própria linha de encerramentos_ano_letivo).
 *  A tabela não aceita DELETE direto do cliente (403 do RLS), então a
 *  remoção vai pela Edge Function remover-encerramento, que confere
 *  sessão, papel (secretaria/admin/diretor) e escola no servidor. */
export async function removerEncerramentoAluno(params: {
  escolaId: string;
  encerramentoId: string;
}): Promise<{ success: boolean; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { success: false, error: 'Supabase não conectado.' };
  }
  if (!params.encerramentoId) return { success: false, error: 'Encerramento não informado.' };
  const sessao = await garantirSessaoAuth();
  if (!sessao) {
    return { success: false, error: 'Sessão não estabelecida. Entre de novo pelo SIGEIA-AUTH e tente outra vez.' };
  }
  const { data, error } = await client.functions.invoke('remover-encerramento', {
    body: { escola_id: params.escolaId, encerramento_id: params.encerramentoId },
  });
  if (error || !data?.ok) {
    let mensagem = data?.erro as string | undefined;
    if (!mensagem && error) {
      try {
        const corpo = await (error as any).context?.json?.();
        mensagem = corpo?.erro;
      } catch { /* mantém a mensagem padrão abaixo */ }
    }
    return { success: false, error: mensagem || 'Erro ao remover o encerramento. Tente novamente.' };
  }
  return { success: true, error: null };
}
