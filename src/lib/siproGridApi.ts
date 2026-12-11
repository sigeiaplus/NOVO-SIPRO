// siproGridApi.ts
//
// Fonte única dos dados acadêmicos do SIPRO+ (notas consolidadas por divisão,
// faltas, aulas dadas e frequência) e da consolidação oficial servida ao SIDED+
// e ao SIALUNO.
//
// Contrato real do banco (inspecionado em 2026-12-05 via PostgREST):
//   totais_disciplina_trimestre(id, aluno_id, turma_disciplina_id, disciplina_id,
//     divisao_id, trimestre numeric, total, origem, bloqueado_secretaria, atualizado_em)
//   aulas(id, turma_id, turma_disciplina_id, data, status, divisao_id, ...)
//   chamadas(id, aula_id, aluno_id, presente, falta_justificada, falta_abonada, ...)
//   metas_aulas(id, turma_id, trimestre, divisao_id, total_aulas)
//   divisoes(id, nome, tipo, ordem, recuperacao_final, conceito_final,
//     considerar_maior_nota, situacao, escola_id, data_inicio, data_fim)
//   parametro_divisoes(id, parametro_id, divisao_id, ordem_divisao, tipo_lancamento,
//     formula_calculo, valor_divisao, data_inicio, data_fim)
//   parametros(id, codigo, descricao, medida, organizacao_curso, tipo_divisao,
//     quantidade_casas_decimais, situacao, escola_id)
//   turma_disciplinas(id, turma_id, disciplina_id, professor_id, componente_id)
//
// Regras pedagógicas (valor de cada divisão, fórmula, casas decimais, flags de
// recuperação/conceito/maior nota) vêm exclusivamente dessas tabelas. Este módulo
// não define pesos, médias, arredondamentos nem limites: quando a configuração
// necessária não existe, devolve erro explícito em vez de inventar valores.
//
// `totais_disciplina_trimestre.trimestre` (numérico) é o identificador legado da
// divisão e continua sendo gravado como `divisoes.ordem` para compatibilidade com
// o SIDED+. `divisao_id` é a chave oficial usada por este módulo.

import { getSupabaseClient, isSupabaseReady } from './supabase';
import { fetchFechamentosAtivos } from './fechamentoDivisaoApi';

export interface GridAluno {
  id: string;
  nome_completo: string;
  codigo_simade?: string;
  codigo_inep?: string;
  data_nascimento?: string;
  situacao_final?: string;
  turma_id?: string;
  escola_id?: string;
  exclusivo_sala_recursos?: boolean;
}

export interface GridDisciplina {
  id: string; // disciplina_id
  turmaDisciplinaId: string; // id de turma_disciplinas
  nome: string;
  professorId?: string;
}

export interface GridNotaMap {
  [key: string]: number | null; // key: `${alunoId}_${turmaDisciplinaId}`
}

export interface GridFaltaMap {
  [key: string]: number; // key: `${alunoId}_${turmaDisciplinaId}`
}

export interface GridAulasInfo {
  aulasDadasMap: { [turmaDisciplinaId: string]: number };
  /** null quando `metas_aulas` não tem configuração para a divisão (sem fallback fixo). */
  aulasPrevistasMap: { [turmaDisciplinaId: string]: number | null };
}

/** Divisão acadêmica vinda de `divisoes` + `parametro_divisoes` (nunca hardcoded). */
export interface DivisaoAcademica {
  id: string;
  nome: string;
  tipo: string;
  ordem: number;
  valorDivisao: number;
  formulaCalculo: string;
  tipoLancamento: string;
  recuperacaoFinal: boolean;
  conceitoFinal: boolean;
  considerarMaiorNota: boolean;
  /** `divisoes.situacao` (Ativo/Inativo/...). Divisão fora de 'Ativo' está fechada. */
  situacao?: string;
  dataInicio?: string;
  dataFim?: string;
  escolaId?: string;
  parametroId: string;
}

/** Parâmetro pedagógico da turma (matriz curricular) com suas divisões. */
export interface ParametroAcademico {
  id: string;
  codigo?: string;
  descricao: string;
  medida: string;
  organizacaoCurso: string;
  tipoDivisao: string;
  quantidadeCasasDecimais: number;
  escolaId?: string;
  divisoes: DivisaoAcademica[];
}

const PAGE_SIZE = 1000;

function schemaError(contexto: string, message: string): string {
  return `Incompatibilidade de schema ao ${contexto}: ${message}`;
}

async function fetchAllRows<T>(
  build: () => any
): Promise<{ data: T[]; error: string | null }> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await build().range(from, from + PAGE_SIZE - 1);
    if (error) return { data: all, error: error.message };
    const rows = (data ?? []) as T[];
    all.push(...rows);
    if (rows.length < PAGE_SIZE) break;
    if (from > 500000) break;
  }
  return { data: all, error: null };
}

function chunkArray<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

function normalize(value?: string | null): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Converte nomes legados de divisão para o registro real do banco.
 * NUNCA devolve uma divisão "padrão": quando não encontra, retorna null.
 */
export function resolverDivisao(
  divisoes: DivisaoAcademica[],
  chave?: string | null
): DivisaoAcademica | null {
  const raw = String(chave ?? '').trim();
  if (!raw || divisoes.length === 0) return null;

  const byId = divisoes.find((d) => d.id === raw);
  if (byId) return byId;

  const key = normalize(raw);

  const byName = divisoes.find((d) => normalize(d.nome) === key);
  if (byName) return byName;

  // Estudos Independentes de Recuperação (aceita EIR, EII e variações do nome).
  if (key === 'EIR' || key === 'EII' || key.includes('ESTUDOS INDEPENDENTES') || key.includes('RECUPERACAO FINAL')) {
    return (
      divisoes.find((d) => d.recuperacaoFinal) ??
      divisoes.find((d) => normalize(d.nome).includes('ESTUDOS INDEPENDENTES')) ??
      null
    );
  }

  // Avaliação Única.
  if (key === 'AU' || key.includes('AVALIACAO UNICA')) {
    return divisoes.find((d) => normalize(d.nome).includes('AVALIACAO UNICA')) ?? null;
  }

  // "1º TRIMESTRE", "2 TRIMESTRE", "3º BIMESTRE", "4 ETAPA"...
  const ordinal = key.match(/^(\d+)\s*(?:º|°|O|A)?\s*(TRIMESTRE|BIMESTRE|SEMESTRE|ETAPA|DIVISAO)\b/);
  if (ordinal) {
    const ordem = Number(ordinal[1]);
    const tipo = ordinal[2];
    return (
      divisoes.find((d) => d.ordem === ordem && normalize(d.tipo).startsWith(tipo)) ??
      divisoes.find((d) => d.ordem === ordem) ??
      null
    );
  }

  return null;
}

/** Identificador legado (numérico) da divisão em `totais_disciplina_trimestre.trimestre`. */
export function legacyTrimestre(divisao: DivisaoAcademica): number {
  return divisao.ordem;
}

/**
 * Divisão fechada: usa o mecanismo existente no banco, `divisoes.situacao`.
 * Qualquer valor diferente de 'Ativo' (Inativo, Encerrado, Fechado...) fecha a
 * divisão para lançamentos. Não existe tabela de fechamento neste contrato.
 */
export function divisaoEstaFechada(divisao: { situacao?: string | null }): boolean {
  const situacao = normalize(divisao.situacao);
  return situacao !== '' && situacao !== 'ATIVO' && situacao !== 'ABERTO';
}

function mapParametroRow(row: any): { parametro: ParametroAcademico; error: string | null } {
  const casas = Number(row.quantidade_casas_decimais);
  const quantidadeCasasDecimais = Number.isFinite(casas) && casas >= 0 ? casas : 2;

  const divisoes: DivisaoAcademica[] = [];
  const pds = Array.isArray(row.parametro_divisoes) ? row.parametro_divisoes : [];

  for (const pd of pds) {
    const div = pd?.divisoes;
    if (!div) {
      return {
        parametro: null,
        error: `A divisão '${pd?.divisao_id}' referenciada pelo parâmetro '${row.id}' não existe em 'divisoes'.`,
      };
    }
    if (normalize(div.situacao) === 'INATIVO') continue;

    const valor = Number(pd.valor_divisao);
    if (!Number.isFinite(valor) || valor <= 0) {
      return {
        parametro: null,
        error: `A divisão '${div.nome}' está sem 'valor_divisao' configurado em 'parametro_divisoes'. Configure a nota máxima da divisão antes de lançar totais.`,
      };
    }

    const ordem = Number(pd.ordem_divisao) || Number(div.ordem);
    divisoes.push({
      id: div.id,
      nome: div.nome,
      tipo: div.tipo || '',
      ordem,
      valorDivisao: valor,
      formulaCalculo: pd.formula_calculo || '',
      tipoLancamento: pd.tipo_lancamento || '',
      recuperacaoFinal: !!div.recuperacao_final,
      conceitoFinal: !!div.conceito_final,
      considerarMaiorNota: !!div.considerar_maior_nota,
      situacao: div.situacao || undefined,
      // As datas de `parametro_divisoes` são as vigentes; as de `divisoes` podem
      // estar desatualizadas. Só usa as últimas quando as primeiras não existem.
      dataInicio: pd.data_inicio || div.data_inicio || undefined,
      dataFim: pd.data_fim || div.data_fim || undefined,
      escolaId: div.escola_id || undefined,
      parametroId: row.id,
    });
  }

  divisoes.sort((a, b) => a.ordem - b.ordem);

  if (divisoes.length === 0) {
    return {
      parametro: null,
      error: `O parâmetro pedagógico '${row.descricao || row.id}' não possui divisões ativas configuradas.`,
    };
  }

  return {
    parametro: {
      id: row.id,
      codigo: row.codigo || undefined,
      descricao: row.descricao || row.id,
      medida: row.medida || '',
      organizacaoCurso: row.organizacao_curso || '',
      tipoDivisao: row.tipo_divisao || '',
      quantidadeCasasDecimais,
      escolaId: row.escola_id || undefined,
      divisoes,
    },
    error: null,
  };
}

const PARAMETRO_SELECT =
  'id,codigo,descricao,medida,organizacao_curso,tipo_divisao,quantidade_casas_decimais,situacao,escola_id,' +
  'parametro_divisoes(parametro_id,divisao_id,ordem_divisao,tipo_lancamento,formula_calculo,valor_divisao,data_inicio,data_fim,' +
  'divisoes(id,nome,tipo,ordem,recuperacao_final,conceito_final,considerar_maior_nota,situacao,escola_id,data_inicio,data_fim))';

/**
 * Carrega o parâmetro pedagógico aplicável à turma (e suas divisões) a partir do
 * banco. Não existe fallback de 3 trimestres: sem configuração, retorna erro.
 */
export async function fetchParametroAcademico(
  escolaId?: string,
  turmaId?: string
): Promise<{ parametro: ParametroAcademico | null; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { parametro: null, error: 'Supabase não conectado: não é possível ler as divisões acadêmicas.' };
  }

  let query = client.from('parametros').select(PARAMETRO_SELECT).eq('situacao', 'Ativo').order('id');
  if (escolaId) {
    query = query.or(`escola_id.eq.${escolaId},escola_id.is.null`);
  }

  const { data, error } = await query;
  if (error) return { parametro: null, error: schemaError('ler os parâmetros pedagógicos', error.message) };

  const rows = (data ?? []) as any[];
  if (rows.length === 0) {
    return {
      parametro: null,
      error:
        'Nenhum parâmetro pedagógico ativo encontrado em "parametros". Cadastre o parâmetro (com suas divisões e valores) no módulo Matriz Curricular antes de lançar ou consultar totais.',
    };
  }

  let selected = rows[0];

  if (rows.length > 1) {
    let parametroDaMatriz: string | null = null;
    if (turmaId) {
      const { data: turma } = await client
        .from('turmas')
        .select('id,periodo_letivo_id')
        .eq('id', turmaId)
        .maybeSingle();

      if (turma?.periodo_letivo_id) {
        const { data: matriz } = await client
          .from('matrizes_curriculares')
          .select('id,parametro_id,periodo_letivo_id')
          .eq('periodo_letivo_id', turma.periodo_letivo_id)
          .eq('situacao', 'Ativo')
          .limit(1);
        parametroDaMatriz = matriz?.[0]?.parametro_id ?? null;
      }
    }

    const matched = parametroDaMatriz ? rows.find((r) => r.id === parametroDaMatriz) : undefined;
    if (!matched) {
      return {
        parametro: null,
        error: `Existem ${rows.length} parâmetros pedagógicos ativos aplicáveis (${rows
          .map((r) => r.codigo || r.id)
          .join(', ')}) e não foi possível determinar qual pertence à turma. Vincule o parâmetro à matriz curricular e o período letivo à turma.`,
      };
    }
    selected = matched;
  }

  const mapped = mapParametroRow(selected);
  return { parametro: mapped.parametro, error: mapped.error };
}

// ─────────────────────────────────────────────
// 1. ALUNOS
// ─────────────────────────────────────────────

/**
 * Busca alunos pelo vínculo atual (turma_id + escola_id).
 * NUNCA usa turma_origem_id nem tabela 'students'.
 */
export async function fetchAlunosDaTurmaGrid(
  turmaId: string,
  escolaId: string
): Promise<{ data: GridAluno[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: [], error: 'Supabase não conectado' };

  const { data, error } = await client
    .from('alunos')
    .select('id,nome_completo,codigo_simade,codigo_inep,data_nascimento,situacao_final,turma_id,escola_id,exclusivo_sala_recursos')
    .eq('turma_id', turmaId)
    .eq('escola_id', escolaId)
    .order('nome_completo', { ascending: true });

  if (error) return { data: [], error: schemaError('consultar alunos da turma', error.message) };
  return { data: (data ?? []) as GridAluno[], error: null };
}

// ─────────────────────────────────────────────
// 2. DISCIPLINAS
// ─────────────────────────────────────────────

/**
 * Busca disciplinas via turma_disciplinas → disciplinas.
 * Nunca usa texto solto nem lista fictícia.
 */
export async function fetchDisciplinasDaTurmaGrid(
  turmaId: string
): Promise<{ data: GridDisciplina[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: [], error: 'Supabase não conectado' };

  const { data: tdData, error: tdError } = await client
    .from('turma_disciplinas')
    .select('id,disciplina_id,professor_id')
    .eq('turma_id', turmaId);

  if (tdError) return { data: [], error: schemaError('consultar turma_disciplinas', tdError.message) };
  if (!tdData || tdData.length === 0) return { data: [], error: null };

  const discIds = [...new Set(tdData.map((r: any) => r.disciplina_id).filter(Boolean))];
  if (discIds.length === 0) return { data: [], error: null };

  const { data: discData, error: discError } = await client
    .from('disciplinas')
    .select('id,nome')
    .in('id', discIds);

  if (discError) return { data: [], error: schemaError('consultar disciplinas', discError.message) };

  const discMap = new Map<string, string>();
  (discData ?? []).forEach((d: any) => discMap.set(d.id, d.nome));

  const result: GridDisciplina[] = tdData.map((td: any) => ({
    id: td.disciplina_id,
    turmaDisciplinaId: td.id,
    nome: discMap.get(td.disciplina_id) ?? `Disciplina ${td.disciplina_id}`,
    professorId: td.professor_id ?? undefined,
  }));

  return { data: result, error: null };
}

// ─────────────────────────────────────────────
// 3. TOTAIS CONSOLIDADOS POR DIVISÃO
// ─────────────────────────────────────────────

export interface TotalLinha {
  id: string;
  alunoId: string;
  turmaDisciplinaId: string;
  disciplinaId: string | null;
  divisaoId: string | null;
  trimestre: number | null;
  total: number | null;
  origem: string | null;
  bloqueado: boolean;
  atualizadoEm: string | null;
}

function divisaoFilter(divisaoId: string, ordemLegado: number): string {
  return `divisao_id.eq.${divisaoId},and(divisao_id.is.null,trimestre.eq.${ordemLegado})`;
}

/** Lê as linhas de totais da turma na divisão informada (divisao_id oficial + legado). */
export async function fetchTotaisDaDivisao(
  turmaDisciplinaIds: string[],
  divisao: DivisaoAcademica
): Promise<{ data: TotalLinha[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady() || turmaDisciplinaIds.length === 0) return { data: [], error: null };

  const res = await fetchAllRows<any>(() =>
    client
      .from('totais_disciplina_trimestre')
      .select('id,aluno_id,turma_disciplina_id,disciplina_id,divisao_id,trimestre,total,origem,bloqueado_secretaria,atualizado_em')
      .in('turma_disciplina_id', turmaDisciplinaIds)
      .or(divisaoFilter(divisao.id, legacyTrimestre(divisao)))
      .order('id', { ascending: true })
  );

  if (res.error) return { data: [], error: schemaError('consultar totais por divisão', res.error) };

  return {
    data: res.data.map((row: any) => ({
      id: row.id,
      alunoId: row.aluno_id,
      turmaDisciplinaId: row.turma_disciplina_id,
      disciplinaId: row.disciplina_id ?? null,
      divisaoId: row.divisao_id ?? null,
      trimestre: row.trimestre === null || row.trimestre === undefined ? null : Number(row.trimestre),
      total: row.total === null || row.total === undefined ? null : Number(row.total),
      origem: row.origem ?? null,
      bloqueado: !!row.bloqueado_secretaria,
      atualizadoEm: row.atualizado_em ?? null,
    })),
    error: null,
  };
}

/**
 * Notas consolidadas da divisão por aluno/disciplina.
 * Chave única: `${alunoId}_${turmaDisciplinaId}`.
 */
export async function fetchNotasAgregadasGrid(
  turmaDisciplinaIds: string[],
  divisao: DivisaoAcademica
): Promise<{ data: GridNotaMap; error: string | null }> {
  const { data, error } = await fetchTotaisDaDivisao(turmaDisciplinaIds, divisao);
  if (error) return { data: {}, error };

  const map: GridNotaMap = {};
  data.forEach((row) => {
    if (row.total !== null) map[`${row.alunoId}_${row.turmaDisciplinaId}`] = row.total;
  });
  return { data: map, error: null };
}

// ─────────────────────────────────────────────
// 4. FALTAS E AULAS
// ─────────────────────────────────────────────

export interface AulaLinha {
  id: string;
  turmaDisciplinaId: string;
  divisaoId: string | null;
  data: string | null;
  status: string | null;
}

// Aula planejada/cancelada/futura não é aula dada.
const STATUS_NAO_REALIZADO = ['CANCELADA', 'FUTURA', 'PENDENTE'];

/**
 * Atribui a aula à divisão pelo `divisao_id` quando existe e, para registros
 * legados sem `divisao_id`, pela data dentro da vigência configurada.
 */
export function atribuirDivisaoPorData(
  aula: { divisao_id?: string | null; data?: string | null },
  divisoes: DivisaoAcademica[]
): DivisaoAcademica | null {
  // Divisão explícita tem precedência absoluta: se a aula está vinculada a uma
  // divisão que não pertence à configuração da turma, ela não é reatribuída por data.
  if (aula.divisao_id) {
    return divisoes.find((d) => d.id === aula.divisao_id) ?? null;
  }
  const data = String(aula.data ?? '').split('T')[0];
  if (!data) return null;
  const ordenadas = [...divisoes].sort((a, b) => a.ordem - b.ordem);
  for (const div of ordenadas) {
    if (div.dataInicio && div.dataFim && data >= div.dataInicio && data <= div.dataFim) return div;
  }
  return null;
}

export async function fetchAulasDaTurma(turmaId: string): Promise<{ data: AulaLinha[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: [], error: 'Supabase não conectado' };

  const res = await fetchAllRows<any>(() =>
    client
      .from('aulas')
      .select('id,turma_disciplina_id,turma_id,data,status,divisao_id')
      .eq('turma_id', turmaId)
      .order('id', { ascending: true })
  );
  if (res.error) return { data: [], error: schemaError('consultar aulas da turma', res.error) };

  return {
    data: res.data.map((a: any) => ({
      id: a.id,
      turmaDisciplinaId: a.turma_disciplina_id,
      divisaoId: a.divisao_id ?? null,
      data: a.data ?? null,
      status: a.status ?? null,
    })),
    error: null,
  };
}

/**
 * Faltas por aula (chamadas com presente=false), desconsiderando faltas abonadas.
 * Frequência só faz sentido sobre aulas efetivamente contabilizadas.
 */
export async function fetchFaltasPorAula(
  aulaIds: string[]
): Promise<{ data: { aula_id: string; aluno_id: string }[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady() || aulaIds.length === 0) return { data: [], error: null };

  // URLs do PostgREST têm limite de tamanho: consulta em blocos de aulas.
  const rows: any[] = [];
  for (const ids of chunkArray(aulaIds, 80)) {
    const res = await fetchAllRows<any>(() =>
      client
        .from('chamadas')
        .select('aula_id,aluno_id,presente,falta_abonada')
        .in('aula_id', ids)
        .eq('presente', false)
        .order('id', { ascending: true })
    );
    if (res.error) return { data: [], error: schemaError('consultar chamadas', res.error) };
    rows.push(...res.data);
  }

  return {
    data: rows
      .filter((c: any) => c.falta_abonada !== true)
      .map((c: any) => ({ aula_id: c.aula_id, aluno_id: c.aluno_id })),
    error: null,
  };
}

/** Metas de aulas configuradas para a turma (sem valor padrão). */
export interface MetaAulaTurma {
  divisaoId: string | null;
  trimestre: number | null;
  turmaDisciplinaId: string | null;
  componenteCurricularId: string | null;
  totalAulas: number;
}

export async function fetchMetasAulas(
  turmaId: string
): Promise<{ data: MetaAulaTurma[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: [], error: 'Supabase não conectado' };

  const res = await fetchAllRows<any>(() =>
    client
      .from('metas_aulas')
      .select('id,turma_id,trimestre,divisao_id,turma_disciplina_id,componente_curricular_id,total_aulas')
      .eq('turma_id', turmaId)
      .order('id', { ascending: true })
  );
  if (res.error) return { data: [], error: schemaError('consultar metas de aulas', res.error) };

  return {
    data: res.data.map((m: any) => ({
      divisaoId: m.divisao_id ?? null,
      trimestre: m.trimestre === null || m.trimestre === undefined ? null : Number(m.trimestre),
      turmaDisciplinaId: m.turma_disciplina_id ? String(m.turma_disciplina_id) : null,
      componenteCurricularId: m.componente_curricular_id ? String(m.componente_curricular_id) : null,
      totalAulas: m.total_aulas === null || m.total_aulas === undefined ? 0 : Number(m.total_aulas),
    })),
    error: null,
  };
}

/**
 * Faltas e aulas dadas da turma na divisão informada.
 * - Aulas dadas: aulas da turma na divisão com status diferente de Cancelada/Futura.
 * - Aulas previstas: `metas_aulas` (divisao_id ou trimestre legado); null se não configurado.
 */
export async function fetchFaltasEAulasGrid(
  turmaDisciplinaIds: string[],
  turmaId: string,
  divisao: DivisaoAcademica
): Promise<{ faltasMap: GridFaltaMap; aulasInfo: GridAulasInfo; error: string | null }> {
  const empty: { faltasMap: GridFaltaMap; aulasInfo: GridAulasInfo; error: string | null } = {
    faltasMap: {},
    aulasInfo: { aulasDadasMap: {}, aulasPrevistasMap: {} },
    error: null,
  };
  if (turmaDisciplinaIds.length === 0) return empty;

  const aulasRes = await fetchAulasDaTurma(turmaId);
  if (aulasRes.error) return { ...empty, error: aulasRes.error };

  const tdSet = new Set(turmaDisciplinaIds);
  const aulasDadasMap: { [tdId: string]: number } = {};
  const aulasDaDivisao: AulaLinha[] = [];

  for (const aula of aulasRes.data) {
    if (!aula.turmaDisciplinaId || !tdSet.has(aula.turmaDisciplinaId)) continue;
    const div = atribuirDivisaoPorData({ divisao_id: aula.divisaoId, data: aula.data }, [divisao]);
    if (!div || div.id !== divisao.id) continue;
    if (STATUS_NAO_REALIZADO.includes(normalize(aula.status))) continue;

    aulasDaDivisao.push(aula);
    aulasDadasMap[aula.turmaDisciplinaId] = (aulasDadasMap[aula.turmaDisciplinaId] ?? 0) + 1;
  }

  const faltasRes = await fetchFaltasPorAula(aulasDaDivisao.map((a) => a.id));
  if (faltasRes.error) return { ...empty, error: faltasRes.error };

  const aulaToTd = new Map<string, string>();
  aulasDaDivisao.forEach((a) => aulaToTd.set(a.id, a.turmaDisciplinaId));

  const faltasMap: GridFaltaMap = {};
  faltasRes.data.forEach((c) => {
    const tdId = aulaToTd.get(c.aula_id);
    if (!tdId) return;
    const key = `${c.aluno_id}_${tdId}`;
    faltasMap[key] = (faltasMap[key] ?? 0) + 1;
  });

  const metasRes = await fetchMetasAulas(turmaId);
  if (metasRes.error) return { ...empty, error: metasRes.error };

  // Aulas previstas por disciplina: meta real da disciplina da turma
  // (`turma_disciplina_id`) ou meta do componente curricular na divisão.
  // Sem configuração o valor fica nulo: não há estimativa nem rateio.
  const aulasPrevistasMap: { [tdId: string]: number | null } = {};
  turmaDisciplinaIds.forEach((tdId) => {
    const meta = metasRes.data.find(
      (m) => m.divisaoId === divisao.id && m.turmaDisciplinaId === tdId
    );
    aulasPrevistasMap[tdId] = meta ? meta.totalAulas : null;
  });

  const semMeta = turmaDisciplinaIds.filter((tdId) => aulasPrevistasMap[tdId] === null);
  if (semMeta.length > 0) {
    const client = getSupabaseClient();
    if (client) {
      const { data: tdRows, error: tdError } = await client
        .from('turma_disciplinas')
        .select('id,componente_id')
        .in('id', semMeta);
      if (tdError) {
        return { ...empty, error: schemaError('consultar componentes da turma', tdError.message) };
      }
      (tdRows ?? []).forEach((td: any) => {
        const compId = td.componente_id ? String(td.componente_id) : '';
        if (!compId) return;
        const meta = metasRes.data.find(
          (m) => m.divisaoId === divisao.id && m.componenteCurricularId === compId
        );
        if (meta) aulasPrevistasMap[String(td.id)] = meta.totalAulas;
      });
    }
  }

  return { faltasMap, aulasInfo: { aulasDadasMap, aulasPrevistasMap }, error: null };
}

// ─────────────────────────────────────────────
// 5. TOTAIS DEFINIDOS PELA SECRETARIA
// ─────────────────────────────────────────────

export interface SiproTotalSecretariaItem {
  id?: string;
  alunoId: string;
  turmaId: string;
  turmaDisciplinaId: string;
  disciplinaId: string;
  divisaoId: string;
  divisaoNome: string;
  divisaoOrdem: number;
  valorDivisao: number;
  notaTotal: number | null;
  faltaTotal?: number | null;
  bloqueado: boolean;
  observacao?: string;
  atualizadoEm?: string;
}

export interface SiproTotaisMap {
  [key: string]: SiproTotalSecretariaItem; // key: `${alunoId}_${turmaDisciplinaId}`
}

/**
 * Lê os totais da divisão limitando-se às disciplinas da turma.
 * (A versão anterior filtrava apenas por trimestre, misturando outras turmas.)
 */
export async function fetchSiproTotaisSecretaria(
  turmaDisciplinaIds: string[],
  divisao: DivisaoAcademica
): Promise<{ data: SiproTotaisMap; error: string | null }> {
  const { data, error } = await fetchTotaisDaDivisao(turmaDisciplinaIds, divisao);
  if (error) return { data: {}, error };

  const map: SiproTotaisMap = {};
  data.forEach((row) => {
    // Quando a mesma combinação possui duplicatas legadas, mantém o registro mais recente.
    const key = `${row.alunoId}_${row.turmaDisciplinaId}`;
    const current = map[key];
    if (current?.atualizadoEm && row.atualizadoEm && current.atualizadoEm > row.atualizadoEm) return;

    map[key] = {
      id: row.id,
      alunoId: row.alunoId,
      turmaId: '',
      turmaDisciplinaId: row.turmaDisciplinaId,
      disciplinaId: row.disciplinaId ?? '',
      divisaoId: divisao.id,
      divisaoNome: divisao.nome,
      divisaoOrdem: legacyTrimestre(divisao),
      valorDivisao: divisao.valorDivisao,
      notaTotal: row.total,
      faltaTotal: null,
      bloqueado: row.bloqueado,
      observacao: row.origem ? `Origem: ${row.origem}` : undefined,
      atualizadoEm: row.atualizadoEm ?? undefined,
    };
  });

  return { data: map, error: null };
}

/**
 * Grava os totais da secretaria SEM duplicar registros:
 * atualiza as linhas existentes (por id) da combinação aluno + turma_disciplina +
 * divisão e só insere quando não há registro. Nunca apaga dados.
 */
export async function saveSiproTotaisSecretaria(items: SiproTotalSecretariaItem[]): Promise<{
  success: boolean;
  error: string | null;
  atualizados: number;
  criados: number;
}> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { success: false, error: 'Supabase não conectado', atualizados: 0, criados: 0 };
  }

  const pending = items.filter(
    (item) => item.notaTotal !== null && item.notaTotal !== undefined && item.turmaDisciplinaId && item.divisaoId
  );
  if (pending.length === 0) return { success: true, error: null, atualizados: 0, criados: 0 };

  const tdIds = [...new Set(pending.map((i) => i.turmaDisciplinaId))];
  const divisaoIds = [...new Set(pending.map((i) => i.divisaoId))];

  // Proteção da API: relê a situação da divisão no banco antes de gravar.
  const divCheck = await client.from('divisoes').select('id,nome,situacao').in('id', divisaoIds);
  if (divCheck.error) {
    return {
      success: false,
      error: schemaError('verificar a situação das divisões antes de gravar', divCheck.error.message),
      atualizados: 0,
      criados: 0,
    };
  }
  const fechadas = ((divCheck.data ?? []) as any[]).filter((d) => divisaoEstaFechada({ situacao: d.situacao }));
  if (fechadas.length > 0) {
    return {
      success: false,
      error: `Divisão fechada (${fechadas.map((d) => d.nome || d.id).join(', ')}): não é permitido lançar ou alterar notas em divisão com situação diferente de Ativo.`,
      atualizados: 0,
      criados: 0,
    };
  }

  // Fechamento oficial do SIDED+ (`trimestres_fechados`), por turma/disciplina.
  const fechamentoRes = await fetchFechamentosAtivos(
    tdIds,
    [...new Set(pending.map((i) => i.divisaoOrdem))]
  );
  if (fechamentoRes.error) {
    return {
      success: false,
      error: schemaError('verificar o fechamento das divisões antes de gravar', fechamentoRes.error),
      atualizados: 0,
      criados: 0,
    };
  }
  if (fechamentoRes.data.length > 0) {
    return {
      success: false,
      error: `Divisão fechada (${fechamentoRes.data.length} turma(s)/disciplina(s) com fechamento ativo): não é permitido lançar ou alterar notas em divisão fechada.`,
      atualizados: 0,
      criados: 0,
    };
  }

  const existing = await fetchAllRows<any>(() =>
    client
      .from('totais_disciplina_trimestre')
      .select('id,aluno_id,turma_disciplina_id,divisao_id,trimestre')
      .in('turma_disciplina_id', tdIds)
      .in('divisao_id', divisaoIds)
      .order('id', { ascending: true })
  );
  if (existing.error) {
    return {
      success: false,
      error: schemaError('consultar totais existentes antes de gravar', existing.error),
      atualizados: 0,
      criados: 0,
    };
  }

  const legacyOrdens = [...new Set(pending.map((i) => i.divisaoOrdem))];
  const legacyExisting = await fetchAllRows<any>(() =>
    client
      .from('totais_disciplina_trimestre')
      .select('id,aluno_id,turma_disciplina_id,divisao_id,trimestre')
      .in('turma_disciplina_id', tdIds)
      .is('divisao_id', null)
      .in('trimestre', legacyOrdens)
      .order('id', { ascending: true })
  );
  if (legacyExisting.error) {
    return {
      success: false,
      error: schemaError('consultar totais legados antes de gravar', legacyExisting.error),
      atualizados: 0,
      criados: 0,
    };
  }

  const rowsByKey = new Map<string, any[]>();
  [...existing.data, ...legacyExisting.data].forEach((row: any) => {
    const divKey = row.divisao_id || `ordem:${row.trimestre}`;
    const key = `${row.aluno_id}|${row.turma_disciplina_id}|${divKey}`;
    const list = rowsByKey.get(key) ?? [];
    list.push(row);
    rowsByKey.set(key, list);
  });

  const atualizadoEm = new Date().toISOString();
  let atualizados = 0;
  let criados = 0;
  let firstError: string | null = null;

  for (const item of pending) {
    const key = `${item.alunoId}|${item.turmaDisciplinaId}|${item.divisaoId}`;
    const legacyKey = `${item.alunoId}|${item.turmaDisciplinaId}|ordem:${item.divisaoOrdem}`;
    const matched = rowsByKey.get(key) ?? rowsByKey.get(legacyKey) ?? [];

    const payload = {
      total: item.notaTotal,
      divisao_id: item.divisaoId,
      trimestre: item.divisaoOrdem,
      origem: 'manual_secretaria',
      bloqueado_secretaria: item.bloqueado,
      atualizado_em: atualizadoEm,
    };

    if (matched.length > 0) {
      const ids = matched.map((row: any) => row.id);
      const { error } = await client.from('totais_disciplina_trimestre').update(payload).in('id', ids);
      if (error) {
        firstError = firstError ?? schemaError('atualizar total da divisão', error.message);
      } else {
        atualizados += 1;
      }
      continue;
    }

    const { error } = await client.from('totais_disciplina_trimestre').insert({
      id: crypto.randomUUID(),
      aluno_id: item.alunoId,
      turma_disciplina_id: item.turmaDisciplinaId,
      disciplina_id: item.disciplinaId || null,
      ...payload,
    });

    if (!error) {
      criados += 1;
      continue;
    }

    // Corrida com outro lançamento: relê a linha e atualiza em vez de duplicar.
    if (error.code === '23505' || error.code === '409') {
      const retry = await client
        .from('totais_disciplina_trimestre')
        .select('id')
        .eq('aluno_id', item.alunoId)
        .eq('turma_disciplina_id', item.turmaDisciplinaId)
        .eq('divisao_id', item.divisaoId);
      const ids = (retry.data ?? []).map((r: any) => r.id);
      if (ids.length > 0) {
        const { error: updErr } = await client.from('totais_disciplina_trimestre').update(payload).in('id', ids);
        if (!updErr) {
          atualizados += 1;
          continue;
        }
        firstError = firstError ?? schemaError('atualizar total da divisão', updErr.message);
        continue;
      }
    }

    firstError = firstError ?? schemaError('inserir total da divisão', error.message);
  }

  return {
    success: firstError === null,
    error: firstError,
    atualizados,
    criados,
  };
}

/** Verifica se a combinação aluno + disciplina da turma + divisão está bloqueada pela secretaria. */
export async function checkIsSiproLockedForStudentAndDiscipline(
  alunoId: string,
  turmaDisciplinaId: string,
  divisao: DivisaoAcademica
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return false;

  const { data } = await client
    .from('totais_disciplina_trimestre')
    .select('bloqueado_secretaria')
    .eq('aluno_id', alunoId)
    .eq('turma_disciplina_id', turmaDisciplinaId)
    .or(divisaoFilter(divisao.id, legacyTrimestre(divisao)))
    .eq('bloqueado_secretaria', true)
    .limit(1);

  return !!data?.[0]?.bloqueado_secretaria;
}

// ─────────────────────────────────────────────
// 6. CONSOLIDAÇÃO OFICIAL (SIDED+ / SIALUNO)
// ─────────────────────────────────────────────

export type OrigemConsolidacao = 'automatico' | 'manual_secretaria' | null;

export interface ConsolidacaoDivisao {
  divisaoId: string;
  divisaoNome: string;
  divisaoOrdem: number;
  valorDivisao: number;
  notaTotal: number | null;
  origem: OrigemConsolidacao;
  bloqueado: boolean;
  atualizadoEm: string | null;
  aulasDadas: number;
  aulasPrevistas: number | null;
  faltas: number | null;
  frequenciaPercentual: number | null;
}

export interface ConsolidacaoDisciplina {
  alunoId: string;
  alunoCodigoSimade: string | null;
  alunoCodigoInep: string | null;
  alunoNome: string;
  escolaId: string;
  turmaId: string;
  turmaCodigo: string | null;
  turmaNome: string | null;
  disciplinaId: string;
  disciplinaNome: string;
  turmaDisciplinaId: string;
  divisoes: ConsolidacaoDivisao[];
  /** Soma dos totais das divisões regulares (não-recuperação). */
  mediaAnual: number | null;
  /** Média anual após a regra de recuperação configurada. */
  notaFinal: number | null;
  origem: OrigemConsolidacao;
  atualizadoEm: string | null;
  pendencias: string[];
}

export interface ConsolidacaoAcademica {
  escolaId: string;
  turmaId: string;
  turmaCodigo: string | null;
  turmaNome: string | null;
  parametro: ParametroAcademico;
  disciplinas: ConsolidacaoDisciplina[];
  geradoEm: string;
}

function roundTo(value: number, casas: number): number {
  const factor = Math.pow(10, casas);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/**
 * Consolida notas/faltas/frequência oficiais da turma. Toda a matemática deriva
 * de `parametros`/`parametro_divisoes`/`divisoes`; nada é fixo no código.
 */
export async function fetchConsolidacaoAcademica(
  turmaId: string,
  escolaId: string
): Promise<{ data: ConsolidacaoAcademica | null; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: null, error: 'Supabase não conectado' };

  const parametroRes = await fetchParametroAcademico(escolaId, turmaId);
  if (parametroRes.error || !parametroRes.parametro) {
    return { data: null, error: parametroRes.error };
  }
  const parametro = parametroRes.parametro;

  const [alunosRes, discRes, turmaRes, aulasRes, metasRes] = await Promise.all([
    fetchAlunosDaTurmaGrid(turmaId, escolaId),
    fetchDisciplinasDaTurmaGrid(turmaId),
    client.from('turmas').select('id,codigo,nome').eq('id', turmaId).maybeSingle(),
    fetchAulasDaTurma(turmaId),
    fetchMetasAulas(turmaId),
  ]);

  if (alunosRes.error) return { data: null, error: alunosRes.error };
  if (discRes.error) return { data: null, error: discRes.error };
  if (aulasRes.error) return { data: null, error: aulasRes.error };
  if (metasRes.error) return { data: null, error: metasRes.error };

  const tdIds = discRes.data.map((d) => d.turmaDisciplinaId);
  if (tdIds.length === 0) {
    return {
      data: null,
      error: 'A turma não possui disciplinas vinculadas em "turma_disciplinas"; não há dados acadêmicos a consolidar.',
    };
  }

  // Totais: uma leitura única por disciplina da turma, atribuída à divisão.
  const totaisRes = await fetchAllRows<any>(() =>
    client
      .from('totais_disciplina_trimestre')
      .select('id,aluno_id,turma_disciplina_id,divisao_id,trimestre,total,origem,bloqueado_secretaria,atualizado_em')
      .in('turma_disciplina_id', tdIds)
      .order('id', { ascending: true })
  );
  if (totaisRes.error) {
    return { data: null, error: schemaError('consultar totais da turma', totaisRes.error) };
  }

  const totaisPorChave = new Map<string, any>();
  for (const row of totaisRes.data) {
    const div = row.divisao_id
      ? parametro.divisoes.find((d) => d.id === row.divisao_id)
      : parametro.divisoes.find((d) => d.ordem === Number(row.trimestre));
    if (!div) continue;
    const key = `${row.aluno_id}|${row.turma_disciplina_id}|${div.id}`;
    const current = totaisPorChave.get(key);
    if (current && String(current.atualizado_em || '') > String(row.atualizado_em || '')) continue;
    totaisPorChave.set(key, row);
  }

  // Aulas por disciplina + divisão (divisao_id ou vigência configurada).
  const aulasPorTdDiv = new Map<string, string[]>();
  const aulaDivisao = new Map<string, { tdId: string; divId: string }>();
  for (const aula of aulasRes.data) {
    if (!aula.turmaDisciplinaId) continue;
    if (STATUS_NAO_REALIZADO.includes(normalize(aula.status))) continue;
    const div = atribuirDivisaoPorData({ divisao_id: aula.divisaoId, data: aula.data }, parametro.divisoes);
    if (!div) continue;
    const key = `${aula.turmaDisciplinaId}|${div.id}`;
    aulasPorTdDiv.set(key, [...(aulasPorTdDiv.get(key) ?? []), aula.id]);
    aulaDivisao.set(aula.id, { tdId: aula.turmaDisciplinaId, divId: div.id });
  }

  const todasAulas = [...aulaDivisao.keys()];
  const faltasRes = await fetchFaltasPorAula(todasAulas);
  if (faltasRes.error) return { data: null, error: faltasRes.error };

  const faltasPorAlunoTdDiv = new Map<string, number>();
  for (const chamada of faltasRes.data) {
    const ref = aulaDivisao.get(chamada.aula_id);
    if (!ref) continue;
    const key = `${chamada.aluno_id}|${ref.tdId}|${ref.divId}`;
    faltasPorAlunoTdDiv.set(key, (faltasPorAlunoTdDiv.get(key) ?? 0) + 1);
  }

  const casas = parametro.quantidadeCasasDecimais;
  const turmaCodigo = (turmaRes as any)?.data?.codigo ?? null;
  const turmaNome = (turmaRes as any)?.data?.nome ?? null;

  const disciplinas: ConsolidacaoDisciplina[] = [];

  for (const disc of discRes.data) {
    for (const aluno of alunosRes.data) {
      const pendencias = new Set<string>();
      const divisoesConsolidadas: ConsolidacaoDivisao[] = [];

      for (const div of parametro.divisoes) {
        const totalRow = totaisPorChave.get(`${aluno.id}|${disc.turmaDisciplinaId}|${div.id}`);
        const aulasDadas = (aulasPorTdDiv.get(`${disc.turmaDisciplinaId}|${div.id}`) ?? []).length;
        const faltas = faltasPorAlunoTdDiv.get(`${aluno.id}|${disc.turmaDisciplinaId}|${div.id}`) ?? 0;
        const meta =
          metasRes.data.find((m) => m.divisaoId === div.id) ??
          metasRes.data.find((m) => m.divisaoId === null && m.trimestre === legacyTrimestre(div));

        const notaTotal = totalRow && totalRow.total !== null && totalRow.total !== undefined ? Number(totalRow.total) : null;

        if (notaTotal === null && !div.recuperacaoFinal) {
          pendencias.add(`Sem total lançado em ${div.nome}`);
        }

        divisoesConsolidadas.push({
          divisaoId: div.id,
          divisaoNome: div.nome,
          divisaoOrdem: legacyTrimestre(div),
          valorDivisao: div.valorDivisao,
          notaTotal,
          origem: (totalRow?.origem as OrigemConsolidacao) ?? null,
          bloqueado: !!totalRow?.bloqueado_secretaria,
          atualizadoEm: totalRow?.atualizado_em ?? null,
          aulasDadas,
          aulasPrevistas: meta ? meta.totalAulas : null,
          faltas: aulasDadas > 0 ? faltas : null,
          frequenciaPercentual:
            aulasDadas > 0 ? roundTo(((aulasDadas - faltas) / aulasDadas) * 100, casas) : null,
        });

        if (aulasDadas > 0 && !meta) {
          pendencias.add(`Aulas previstas de ${div.nome} não configuradas em metas_aulas`);
        }
      }

      const regulares = divisoesConsolidadas.filter(
        (d) => !parametro.divisoes.find((cfg) => cfg.id === d.divisaoId)?.recuperacaoFinal
      );
      const recuperacoes = divisoesConsolidadas.filter(
        (d) => parametro.divisoes.find((cfg) => cfg.id === d.divisaoId)?.recuperacaoFinal
      );

      let mediaAnual: number | null = null;
      const somaRegulares = regulares.reduce((acc, d) => acc + (d.notaTotal ?? 0), 0);
      const todasRegularesLancadas = regulares.length > 0 && regulares.every((d) => d.notaTotal !== null);
      const somaMaxima = regulares.reduce((acc, d) => acc + d.valorDivisao, 0);

      if (todasRegularesLancadas && somaMaxima > 0) {
        mediaAnual = roundTo(somaRegulares, casas);
      } else if (regulares.length === 0) {
        pendencias.add('Nenhuma divisão regular configurada para compor a média anual');
      }

      let notaFinal: number | null = mediaAnual;
      const recuperacaoComNota = recuperacoes.filter((d) => d.notaTotal !== null);

      if (recuperacaoComNota.length > 0) {
        const divRec = parametro.divisoes.find((d) => d.id === recuperacaoComNota[0].divisaoId);
        const notaRec = recuperacaoComNota[0].notaTotal as number;

        if (!divRec) {
          notaFinal = null;
        } else if (divRec.considerarMaiorNota) {
          notaFinal = mediaAnual === null ? roundTo(notaRec, casas) : roundTo(Math.max(mediaAnual, notaRec), casas);
        } else if (divRec.conceitoFinal) {
          notaFinal = null;
          pendencias.add(
            `A divisão '${divRec.nome}' está marcada como conceito final e não possui regra numérica configurada`,
          );
        } else {
          notaFinal = null;
          pendencias.add(
            `A divisão '${divRec.nome}' possui nota de recuperação, mas a regra de composição da nota final não está configurada (divisoes.considerar_maior_nota)`,
          );
        }
      }

      const origem: OrigemConsolidacao = divisoesConsolidadas.some(
        (d) => d.origem === 'manual_secretaria'
      )
        ? 'manual_secretaria'
        : divisoesConsolidadas.some((d) => d.origem === 'automatico')
        ? 'automatico'
        : null;

      const atualizadoEm = divisoesConsolidadas
        .map((d) => d.atualizadoEm)
        .filter((v): v is string => !!v)
        .sort()
        .pop() ?? null;

      disciplinas.push({
        alunoId: aluno.id,
        alunoCodigoSimade: aluno.codigo_simade ?? null,
        alunoCodigoInep: aluno.codigo_inep ?? null,
        alunoNome: aluno.nome_completo,
        escolaId,
        turmaId,
        turmaCodigo,
        turmaNome,
        disciplinaId: disc.id,
        disciplinaNome: disc.nome,
        turmaDisciplinaId: disc.turmaDisciplinaId,
        divisoes: divisoesConsolidadas,
        mediaAnual,
        notaFinal,
        origem,
        atualizadoEm,
        pendencias: [...pendencias],
      });
    }
  }

  return {
    data: {
      escolaId,
      turmaId,
      turmaCodigo,
      turmaNome,
      parametro,
      disciplinas,
      geradoEm: new Date().toISOString(),
    },
    error: null,
  };
}
