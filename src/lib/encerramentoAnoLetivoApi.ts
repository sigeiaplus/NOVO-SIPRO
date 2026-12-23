// encerramentoAnoLetivoApi.ts
//
// Módulo Encerramento do Ano Letivo (resultado acadêmico final: Aprovado/Reprovado).
//
// Regras acadêmicas usadas (todas derivadas do que já existe no SIDEGE e no banco):
//   - Aulas: mesmos indicadores de Avaliações/Frequência (aulas cadastradas na
//     divisão x aulas lecionadas, via `contarAulasNaDivisao`). Metas
//     administrativas não são referência acadêmica e não são consultadas.
//   - Notas: fonte oficial exclusiva `notas_confirmadas.nota_final` (calculada pelo
//     SIDEGE). Os pontos obrigatórios das avaliações normais seguem a mesma lógica
//     de fechamento do SIDEGE (`fetchIndicadoresDivisao`). Nota ausente/em branco
//     NUNCA vira zero: bloqueia o encerramento.
//   - Professores: componente da turma sem `professor_id` bloqueia o encerramento.
//   - Fechamento: usa `trimestres_fechados` ativo (`aberto_em IS NULL`) por
//     turma_disciplina + divisão. Nunca usa `divisoes.situacao` como substituto.
//   - Recuperação final (EII): não é somada às divisões normais. Quando há nota
//     oficial na recuperação, aplica-se a regra do SIDEGE (`divisaoConsideraMaiorNota`):
//     maior valor entre a soma das divisões normais e a nota da recuperação.
//     A EII pode permanecer aberta.
//   - Classificação: `parametros.media_minima_anual` (média/nota mínima anual
//     configurada). Sem esse parâmetro, a classificação é bloqueada (não se
//     inventa limite).
//
// Este módulo NÃO grava em notas, notas_confirmadas, trimestres_fechados,
// turmas, alunos ou qualquer tabela acadêmica existente. A única escrita é o
// INSERT em `public.encerramentos_ano_letivo` (tabela proposta em
// sql/migracao_encerramento_ano_letivo_20261219.sql).

import { getSupabaseClient, isSupabaseReady } from './supabase';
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
  codigo: string | null;
  ano: string | null;
  turno: string | null;
  escolaId: string;
  periodoLetivoId: string | null;
  periodoNome: string | null;
  anoLetivo: number | null;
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
  /** Frequência anual (presenças/(presenças+faltas) nas divisões normais). */
  frequenciaPercentual: number | null;
  frequenciaMinima: number;
  /** Abaixo da frequência mínima: reclassificação (LDB), não aprovação comum. */
  reclassificacao: boolean;
  disciplinas: ResultadoDisciplinaAluno[];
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

  const { data, error } = await client
    .from('turmas')
    .select('id,nome,codigo,ano,turno,status,periodo_letivo_id,escola_id')
    .eq('escola_id', escolaId)
    .order('nome', { ascending: true });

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

  const turmas: TurmaAtivaEncerramento[] = ativas.map((t) => {
    const periodo = t.periodo_letivo_id ? periodosPorId.get(String(t.periodo_letivo_id)) : null;
    return {
      id: String(t.id),
      nome: String(t.nome ?? t.id),
      codigo: t.codigo ?? null,
      ano: t.ano ?? null,
      turno: t.turno ?? null,
      escolaId: String(t.escola_id),
      periodoLetivoId: t.periodo_letivo_id ? String(t.periodo_letivo_id) : null,
      periodoNome: periodo?.nome ?? null,
      anoLetivo:
        periodo?.ano_administrativo === null || periodo?.ano_administrativo === undefined
          ? null
          : Number(periodo.ano_administrativo),
    };
  });

  return { data: turmas, error: null };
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

  // Turma e período letivo
  const { data: turmaRow, error: turmaError } = await client
    .from('turmas')
    .select('id,nome,codigo,ano,turno,status,periodo_letivo_id,escola_id')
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
    if (periodoError) return { data: null, error: `Erro ao consultar período letivo: ${periodoError.message}` };
    periodo = periodoRow;
  }

  const turma: TurmaAtivaEncerramento = {
    id: String(turmaRow.id),
    nome: String(turmaRow.nome ?? turmaRow.id),
    codigo: turmaRow.codigo ?? null,
    ano: turmaRow.ano ?? null,
    turno: turmaRow.turno ?? null,
    escolaId: String(turmaRow.escola_id),
    periodoLetivoId: turmaRow.periodo_letivo_id ? String(turmaRow.periodo_letivo_id) : null,
    periodoNome: periodo?.nome ?? null,
    anoLetivo:
      periodo?.ano_administrativo === null || periodo?.ano_administrativo === undefined
        ? null
        : Number(periodo.ano_administrativo),
  };

  // Parâmetro pedagógico da turma (matriz curricular)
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

  if (!turma.periodoLetivoId || !turma.anoLetivo) {
    pendenciasTurmaSet.add(
      'A turma não tem período letivo/ano letivo vinculado. Vincule o período letivo na turma antes de encerrar.'
    );
  }
  if (divisoesNormais.length === 0) {
    pendenciasTurmaSet.add('Nenhuma divisão normal está configurada no parâmetro pedagógico da turma.');
  }
  if (mediaMinimaAnual === null) {
    pendenciasTurmaSet.add(
      'Média mínima anual não configurada em parametros.media_minima_anual; a situação final não pode ser calculada.'
    );
  }
  if (divisoesRecuperacao.length > 0) {
    avisos.push(
      'A recuperação final (EII) pode permanecer aberta. Quando houver nota oficial registrada, aplica-se a regra de maior nota do SIDEGE (maior valor entre a soma das divisões normais e a nota da recuperação), sem somar a EII às divisões normais.'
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
      .from('users')
      .select('id,nome,login')
      .in('id', lote);
    if (profError) return { data: null, error: `Erro ao consultar professores: ${profError.message}` };
    (profRows ?? []).forEach((p: any) => professorNomePorId.set(String(p.id), String(p.nome || p.login || p.id)));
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

  // Fechamentos oficiais
  const tdIds = disciplinas.map((d) => d.turmaDisciplinaId);
  const fechRes = await fetchFechamentosAtivosDetalhados(tdIds);
  if (fechRes.error) {
    return { data: null, error: `Erro ao consultar fechamentos de divisão: ${fechRes.error}` };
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

  // Indicadores do SIDEGE (aulas/notas) por divisão normal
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

  // Pendências da turma (aulas, valor da divisão, fechamento e professores)
  for (const disc of disciplinas) {
    for (const div of divisoesNormais) {
      const ind = indicadoresPorDivTd.get(`${div.id}|${disc.turmaDisciplinaId}`);

      if (ind && ind.aulasLecionadas < ind.aulasPrevistas) {
        pendenciasTurmaSet.add(
          `Aulas lecionadas em ${div.nome} (${disc.disciplinaNome}): ${ind.aulasLecionadas} de ${ind.aulasPrevistas} cadastradas.`
        );
      }

      if (ind && ind.exigeNota && ind.notasEsperadas <= 0) {
        pendenciasTurmaSet.add(
          `Valor da divisão não configurado em parametro_divisoes.valor_divisao (${div.nome}, ${disc.disciplinaNome}).`
        );
      }

      // Os pontos lançados em avaliacoes/notas (visão do Fechamento de Divisão)
      // são apenas informativos: a nota obrigatória é conferida por aluno na
      // fonte oficial notas_confirmadas.nota_final, no cálculo de cada aluno.

      if (!fechamentoDaDivisao(fechamentos, disc.turmaDisciplinaId, div)) {
        pendenciasTurmaSet.add(
          `Divisão ${div.nome} não está fechada para ${disc.disciplinaNome} (trimestres_fechados).`
        );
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
                : 'Sem nota de recuperação registrada; a divisão pode permanecer aberta.',
            });
            continue;
          }

          if (divRec.conceitoFinal) {
            pendenciasSet.add(
              `Divisão de recuperação "${divRec.nome}" está marcada como conceito final e não possui regra numérica configurada (${disc.disciplinaNome}).`
            );
            recuperacoesResultado.push({
              divisaoId: divRec.id,
              divisaoNome: divRec.nome,
              notaFinal: notaRec,
              aplicada: false,
              observacao: 'Divisão por conceito final: regra numérica não configurada.',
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
              ? 'Nota da recuperação substituiu a soma das divisões normais por ser maior.'
              : 'Soma das divisões normais permaneceu maior que a nota da recuperação.',
          });
        }

        resultadoFinal = roundTo(final, casas);
      }

      const aprovado =
        resultadoFinal !== null && mediaMinimaAnual !== null
          ? resultadoFinal >= mediaMinimaAnual
          : null;

      disciplinasResultado.push({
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
    const resultado: AnaliseAluno['resultado'] = apto
      ? reclassificacao
        ? 'Reclassificação'
        : disciplinasResultado.every((d) => d.aprovado === true)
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
      disciplinas: disciplinasResultado,
    };
  });

  return {
    data: {
      turma,
      parametro,
      disciplinas,
      alunos,
      pendenciasTurma,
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
      error: 'A turma não tem período letivo/ano letivo vinculado. Vincule o período letivo antes de encerrar.',
      data: [],
    };
  }

  // Já encerrados no mesmo aluno + turma + período letivo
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
      error: `Já existe encerramento registrado neste período letivo para: ${nomes}.`,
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
  const agora = new Date().toISOString();

  const rows = analisesSelecionadas.map((item) => {
    const aluno = item.aluno!;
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
      situacao_final: aluno.resultado,
      justificativa,
      media_minima_anual: analise.parametro.mediaMinimaAnual,
      resultado_utilizado: {
        regraClassificacao: 'nota final por disciplina >= parametros.media_minima_anual',
        regraRecuperacao:
          recuperacoes.length > 0
            ? 'maior nota entre a soma das divisões normais e a nota da EII (regra do SIDEGE); EII não é somada'
            : null,
        fonteNotas: 'notas_confirmadas.nota_final (SIDEGE)',
        parametroId: analise.parametro.id,
        parametroDescricao: analise.parametro.descricao,
        mediaMinimaAnual: analise.parametro.mediaMinimaAnual,
        quantidadeCasasDecimais: analise.parametro.quantidadeCasasDecimais,
        frequenciaPercentual: aluno.frequenciaPercentual,
        frequenciaMinima: aluno.frequenciaMinima,
        reclassificacaoFrequencia: aluno.reclassificacao,
        regraFrequencia: `frequência abaixo de ${aluno.frequenciaMinima}% = reclassificação (LDB)`,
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
        error: 'Já existe encerramento registrado para um dos alunos selecionados neste período letivo.',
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
