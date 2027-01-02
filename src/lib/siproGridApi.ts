import { ordenarAlunos } from './ordenacao';
import { limparMensagemTecnica } from './mensagemLimpa';
// siproGridApi.ts
//
// Fonte única dos dados acadêmicos do SIPRO+ (notas consolidadas por período,
// faltas, aulas dadas e frequência) e da consolidação oficial servida ao SIDED+
// e ao SIALUNO.
//
// Contrato real do banco (inspecionado em 2026-12-05 via PostgREST):
//   totais_disciplina_trimestre(id, aluno_id, turma_disciplina_id, disciplina_id,
//     divisao_id, trimestre numeric, total, origem, bloqueado_secretaria, atualizado_em)
//   aulas(id, turma_id, turma_disciplina_id, data, status, divisao_id, ...)
//   chamadas(id, aula_id, aluno_id, presente, falta_justificada, falta_abonada, ...)
//   divisoes(id, nome, tipo, ordem, recuperacao_final, conceito_final,
//     considerar_maior_nota, situacao, escola_id, data_inicio, data_fim)
//   parametro_divisoes(id, parametro_id, divisao_id, ordem_divisao, tipo_lancamento,
//     formula_calculo, valor_divisao, data_inicio, data_fim)
//   parametros(id, codigo, descricao, medida, organizacao_curso, tipo_divisao,
//     quantidade_casas_decimais, situacao, escola_id)
//   turma_disciplinas(id, turma_id, disciplina_id, professor_id, componente_id)
//
// Regras pedagógicas (valor de cado período, fórmula, casas decimais, flags de
// recuperação/conceito/maior nota) vêm exclusivamente dessas tabelas. Este módulo
// não define pesos, médias, arredondamentos nem limites: quando a configuração
// necessária não existe, devolve erro explícito em vez de inventar valores.
//
// `totais_disciplina_trimestre.trimestre` (numérico) é o identificador legado da
// período e continua sendo gravado como `divisoes.ordem` para compatibilidade com
// o SIDED+. `divisao_id` é a chave oficial usada por este módulo.

import { getSupabaseClient, isSupabaseReady } from './supabase';

export interface GridAluno {
  id: string;
  nome_completo: string;
  codigo_simade?: string;
  codigo_inep?: string;
  data_nascimento?: string;
  situacao_final?: string;
  /** Matrícula encerrada (encerramentos_ano_letivo): não edita nota/falta. */
  encerrado?: boolean;
  turma_id?: string;
  escola_id?: string;
  exclusivo_sala_recursos?: boolean;
}

export interface GridDisciplina {
  id: string; // disciplina_id
  turmaDisciplinaId: string; // id de turma_disciplinas
  nome: string;
  professorId?: string;
  professorNome?: string | null;
}

export interface GridNotaMap {
  [key: string]: number | null; // key: `${alunoId}_${turmaDisciplinaId}`
}

export interface GridFaltaMap {
  [key: string]: number; // key: `${alunoId}_${turmaDisciplinaId}`
}

export interface GridAulasInfo {
  aulasDadasMap: { [turmaDisciplinaId: string]: number };
  /** Aulas criadas/cadastradas para a turma, disciplina e período (sem canceladas). */
  aulasPrevistasMap: { [turmaDisciplinaId: string]: number };
  /** Aulas previstas menos aulas dadas. */
  aulasPendentesMap: { [turmaDisciplinaId: string]: number };
}

/** Período acadêmica vinda de `divisoes` + `parametro_divisoes` (nunca hardcoded). */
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
  /** `divisoes.situacao` (Ativo/Inativo/...). Período fora de 'Ativo' está fechada. */
  situacao?: string;
  dataInicio?: string;
  dataFim?: string;
  escolaId?: string;
  parametroId: string;
}

/** Parâmetro pedagógico da turma (programa curricular) com suos períodos. */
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

function schemaError(contexto: string, _message: string): string {
  return `Não foi possível ${contexto}. Tente novamente.`;
}

async function fetchAllRows<T>(
  build: () => any
): Promise<{ data: T[]; error: string | null }> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await build().range(from, from + PAGE_SIZE - 1);
    if (error) return { data: all, error: limparMensagemTecnica(error.message) };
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
 * Converte nomes legados de período para o registro real do banco.
 * NUNCA devolve um período "padrão": quando não encontra, retorna null.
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

/** Identificador legado (numérico) do período em `totais_disciplina_trimestre.trimestre`. */
export function legacyTrimestre(divisao: DivisaoAcademica): number {
  return divisao.ordem;
}

/**
 * Período fechada: usa o mecanismo existente no banco, `divisoes.situacao`.
 * Qualquer valor diferente de 'Ativo' (Inativo, Encerrado, Fechado...) fecha a
 * período para lançamentos. Não existe tabela de fechamento neste contrato.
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
        error: `A período '${pd?.divisao_id}' referenciada pelo parâmetro '${row.id}' não existe em 'divisoes'.`,
      };
    }
    if (normalize(div.situacao) === 'INATIVO') continue;

    const valor = Number(pd.valor_divisao);
    if (!Number.isFinite(valor) || valor <= 0) {
      return {
        parametro: null,
        error: `A período '${div.nome}' está sem 'valor_divisao' configurado em 'parametro_divisoes'. Configure a nota máxima do período antes de lançar totais.`,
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
      error: `O parâmetro pedagógico '${row.descricao || row.id}' não possui períodos ativas configuradas.`,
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
 * Carrega o parâmetro pedagógico aplicável à turma (e suos períodos) a partir do
 * banco. Não existe fallback de 3 trimestres: sem configuração, retorna erro.
 */
export async function fetchParametroAcademico(
  escolaId?: string,
  turmaId?: string
): Promise<{ parametro: ParametroAcademico | null; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { parametro: null, error: 'Não foi possível carregar os períodos. Tente novamente.' };
  }

  let query = client.from('parametros').select(PARAMETRO_SELECT).eq('situacao', 'Ativo').order('id');
  if (escolaId) {
    query = query.eq('escola_id', escolaId);
  }

  const { data, error } = await query;
  if (error) return { parametro: null, error: schemaError('ler os parâmetros pedagógicos', error.message) };

  const rows = (data ?? []) as any[];
  if (rows.length === 0) {
    return {
      parametro: null,
      error:
        'Nenhum parâmetro pedagógico ativo encontrado em "parametros". Cadastre o parâmetro (com suos períodos e valores) no módulo Programa Curricular antes de lançar ou consultar totais.',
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
        const { data: programa } = await client
          .from('matrizes_curriculares')
          .select('id,parametro_id,periodo_letivo_id')
          .eq('periodo_letivo_id', turma.periodo_letivo_id)
          .eq('situacao', 'Ativo')
          .limit(1);
        parametroDaMatriz = programa?.[0]?.parametro_id ?? null;
      }
    }

    const matched = parametroDaMatriz ? rows.find((r) => r.id === parametroDaMatriz) : undefined;
    if (!matched) {
      return {
        parametro: null,
        error: `Existem ${rows.length} parâmetros pedagógicos ativos aplicáveis (${rows
          .map((r) => r.codigo || r.id)
          .join(', ')}) e não foi possível determinar qual pertence à turma. Vincule o parâmetro à programa curricular e o ano letivo à turma.`,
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
  if (!client || !isSupabaseReady()) return { data: [], error: 'Sistema indisponível no momento. Tente novamente.' };

  const { data, error } = await client
    .from('alunos')
    .select('id,nome_completo,codigo_simade,codigo_inep,data_nascimento,situacao_final,turma_id,escola_id,exclusivo_sala_recursos')
    .eq('turma_id', turmaId)
    .eq('escola_id', escolaId)
    .order('nome_completo', { ascending: true });

  if (error) return { data: [], error: schemaError('consultar alunos da turma', error.message) };
  // Encerrado vem de encerramentos_ano_letivo, não de situacao_final
  // (lá só há Ativo/Ativa). Sem isso o bloqueio de nota/falta não pegava.
  const { data: encs } = await client
    .from('encerramentos_ano_letivo')
    .select('aluno_id')
    .eq('turma_id', turmaId)
    .eq('escola_id', escolaId);
  const encerrados = new Set(((encs ?? []) as any[]).map((r) => String(r.aluno_id)));
  const alunos = ((data ?? []) as GridAluno[]).map((a) => ({
    ...a,
    encerrado: encerrados.has(String(a.id)),
  }));
  return { data: ordenarAlunos(alunos), error: null };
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
  if (!client || !isSupabaseReady()) return { data: [], error: 'Sistema indisponível no momento. Tente novamente.' };

  const { data: tdData, error: tdError } = await client
    .from('turma_disciplinas')
    .select('id,disciplina_id,professor_id')
    .eq('turma_id', turmaId);

  if (tdError) return { data: [], error: schemaError('consultar as disciplinas da turma', tdError.message) };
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
  const profIds = [...new Set(tdData.map((r: any) => r.professor_id).filter(Boolean))];
  const profMap = new Map<string, string>();
  if (profIds.length > 0) {
    const { data: profData } = await client.from('professores').select('id,nome').in('id', profIds);
    (profData ?? []).forEach((u: any) => profMap.set(u.id, u.nome || u.id));
  }

  const result: GridDisciplina[] = tdData.map((td: any) => ({
    id: td.disciplina_id,
    turmaDisciplinaId: td.id,
    nome: discMap.get(td.disciplina_id) ?? 'Disciplina sem nome',
    professorId: td.professor_id ?? undefined,
    professorNome: td.professor_id ? profMap.get(td.professor_id) ?? null : null,
  }));

  return { data: result, error: null };
}

// ─────────────────────────────────────────────
// 3. TOTAIS CONSOLIDADOS POR PERÍODO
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

/** Lê as linhas de totais da turma no período informada (divisao_id oficial + legado). */
export async function fetchTotaisDaDivisao(
  turmaDisciplinaIds: string[],
  divisao: DivisaoAcademica
): Promise<{ data: TotalLinha[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady() || turmaDisciplinaIds.length === 0) return { data: [], error: null };

  // Fonte oficial da nota final: notas_confirmadas.nota_final (calculada pelo
  // SIDED+). O SIPRO apenas consulta; não lê mais totais_disciplina_trimestre.
  const res = await fetchAllRows<any>(() =>
    client
      .from('notas_confirmadas')
      .select('id,aluno_id,turma_disciplina_id,divisao_id,trimestre,nota_final,soma_original,justificativa,updated_at')
      .in('turma_disciplina_id', turmaDisciplinaIds)
      .or(divisaoFilter(divisao.id, legacyTrimestre(divisao)))
      .order('id', { ascending: true })
  );

  if (res.error) return { data: [], error: schemaError('consultar notas finais confirmadas', res.error) };

  return {
    data: res.data.map((row: any) => ({
      id: String(row.id),
      alunoId: row.aluno_id,
      turmaDisciplinaId: row.turma_disciplina_id,
      disciplinaId: null,
      divisaoId: row.divisao_id ?? null,
      trimestre: row.trimestre === null || row.trimestre === undefined ? null : Number(row.trimestre),
      total: row.nota_final === null || row.nota_final === undefined ? null : Number(row.nota_final),
      origem: 'automatico',
      bloqueado: false,
      atualizadoEm: row.updated_at ?? null,
    })),
    error: null,
  };
}

/**
 * Notas consolidadas do período por aluno/disciplina.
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

/** Aula cancelada não entra em previstas, dadas nem pendentes. */
function statusCancelado(status?: string | null): boolean {
  return normalize(status).includes('CANCELAD');
}

/** Aula dada é somente a que está com status `lecionada`. */
function statusLecionado(status?: string | null): boolean {
  return normalize(status) === 'LECIONADA';
}

export interface ContagemAulas {
  previstas: number;
  dadas: number;
  pendentes: number;
}

/**
 * Contagem de aulas da turma/disciplina/período sem depender de metas:
 * previstas = aulas criadas/cadastradas; dadas = status `lecionada`;
 * pendentes = previstas - dadas. Canceladas ficam fora e cada aula
 * conta uma única vez, mesmo se vier repetida na consulta.
 */
export function contarAulas(aulas: AulaLinha[]): ContagemAulas {
  const vistas = new Set<string>();
  let previstas = 0;
  let dadas = 0;
  for (const aula of aulas) {
    if (!aula.id || vistas.has(aula.id)) continue;
    vistas.add(aula.id);
    if (statusCancelado(aula.status)) continue;
    previstas += 1;
    if (statusLecionado(aula.status)) dadas += 1;
  }
  return { previstas, dadas, pendentes: previstas - dadas };
}

/**
 * Atribui a aula à período pelo `divisao_id` quando existe e, para registros
 * legados sem `divisao_id`, pela data dentro da vigência configurada.
 */
export function atribuirDivisaoPorData(
  aula: { divisao_id?: string | null; data?: string | null },
  divisoes: DivisaoAcademica[]
): DivisaoAcademica | null {
  // Período explícita tem precedência absoluta: se a aula está vinculada a uma
  // período que não pertence à configuração da turma, ela não é reatribuída por data.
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

/**
 * Fonte única da contagem de aulas por período, usada por
 * Avaliações/Frequência (grid e consolidação) e pelo Encerramento/
 * Fechamento de Período: previstas são as aulas criadas/cadastradas da
 * disciplina no período, dadas são as `lecionada` e pendentes são a
 * diferença. Nenhuma tela deve recalcular isso por outra fonte.
 */
export function contarAulasNaDivisao(
  aulas: AulaLinha[],
  divisao: DivisaoAcademica
): ContagemAulas {
  const daDivisao = aulas.filter((aula) => {
    const div = atribuirDivisaoPorData(
      { divisao_id: aula.divisaoId, data: aula.data },
      [divisao]
    );
    return !!div && div.id === divisao.id;
  });
  return contarAulas(daDivisao);
}

export async function fetchAulasDaTurma(turmaId: string): Promise<{ data: AulaLinha[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: [], error: 'Sistema indisponível no momento. Tente novamente.' };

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

/**
 * Faltas e contagem de aulas da turma no período informada.
 * - Aulas previstas: aulas criadas/cadastradas para a turma, disciplina e período.
 * - Aulas dadas: aulas com status `lecionada`.
 * - Aulas pendentes: previstas menos dadas.
 * Canceladas ficam fora, cada aula conta uma vez e as faltas são lidas
 * somente das aulas dadas.
 */
export async function fetchFaltasEAulasGrid(
  turmaDisciplinaIds: string[],
  turmaId: string,
  divisao: DivisaoAcademica
): Promise<{ faltasMap: GridFaltaMap; aulasInfo: GridAulasInfo; error: string | null }> {
  const empty: { faltasMap: GridFaltaMap; aulasInfo: GridAulasInfo; error: string | null } = {
    faltasMap: {},
    aulasInfo: { aulasDadasMap: {}, aulasPrevistasMap: {}, aulasPendentesMap: {} },
    error: null,
  };
  if (turmaDisciplinaIds.length === 0) return empty;

  const aulasRes = await fetchAulasDaTurma(turmaId);
  if (aulasRes.error) return { ...empty, error: aulasRes.error };

  const aulasDadasMap: { [tdId: string]: number } = {};
  const aulasPrevistasMap: { [tdId: string]: number } = {};
  const aulasPendentesMap: { [tdId: string]: number } = {};
  const aulasDadas: AulaLinha[] = [];

  for (const tdId of turmaDisciplinaIds) {
    const aulas = aulasRes.data.filter((aula) => aula.turmaDisciplinaId === tdId);
    const contagem = contarAulasNaDivisao(aulas, divisao);
    aulasPrevistasMap[tdId] = contagem.previstas;
    aulasDadasMap[tdId] = contagem.dadas;
    aulasPendentesMap[tdId] = contagem.pendentes;

    const vistas = new Set<string>();
    for (const aula of aulas) {
      if (!aula.id || vistas.has(aula.id)) continue;
      vistas.add(aula.id);
      const div = atribuirDivisaoPorData({ divisao_id: aula.divisaoId, data: aula.data }, [divisao]);
      if (div && div.id === divisao.id && statusLecionado(aula.status)) aulasDadas.push(aula);
    }
  }

  const faltasRes = await fetchFaltasPorAula(aulasDadas.map((a) => a.id));
  if (faltasRes.error) return { ...empty, error: faltasRes.error };

  const aulaToTd = new Map<string, string>();
  aulasDadas.forEach((a) => aulaToTd.set(a.id, a.turmaDisciplinaId));

  const faltasMap: GridFaltaMap = {};
  faltasRes.data.forEach((c) => {
    const tdId = aulaToTd.get(c.aula_id);
    if (!tdId) return;
    const key = `${c.aluno_id}_${tdId}`;
    faltasMap[key] = (faltasMap[key] ?? 0) + 1;
  });

  return {
    faltasMap,
    aulasInfo: { aulasDadasMap, aulasPrevistasMap, aulasPendentesMap },
    error: null,
  };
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
 * Lê os totais do período limitando-se às disciplinas da turma.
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
 * O fechamento de período é um registro administrativo e não bloqueia a
 * edição de notas e faltas no SIPRO, com a período aberta ou fechada.
 * Mantido para compatibilidade com quem já chama esta função.
 */
export async function checkIsSiproLockedForStudentAndDiscipline(
  _alunoId: string,
  _turmaDisciplinaId: string,
  _divisao: DivisaoAcademica
): Promise<boolean> {
  return false;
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
  aulasPrevistas: number;
  aulasPendentes: number;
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
  /** Soma dos totais dos períodos regulares (não-recuperação). */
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
  escolaId: string,
  // Documentos: estudantes selecionados da emissão, mesmo sem o
  // vínculo atual com a turma (processo de ano anterior após a
  // renovação). Sem a lista, vale o vínculo atual de sempre.
  alunoIdsSelecionados?: string[]
): Promise<{ data: ConsolidacaoAcademica | null; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: null, error: 'Sistema indisponível no momento. Tente novamente.' };

  const parametroRes = await fetchParametroAcademico(escolaId, turmaId);
  if (parametroRes.error || !parametroRes.parametro) {
    return { data: null, error: parametroRes.error };
  }
  const parametro = parametroRes.parametro;

  const alunosSelecionados = alunoIdsSelecionados?.length
    ? await (async () => {
      const { data, error } = await client
        .from('alunos')
        .select('id,nome_completo,codigo_simade,codigo_inep,data_nascimento,situacao_final,turma_id,escola_id,exclusivo_sala_recursos')
        .eq('escola_id', escolaId)
        .in('id', alunoIdsSelecionados)
        .order('nome_completo', { ascending: true });
      if (error) return { data: [] as GridAluno[], error: schemaError('consultar alunos da emissão', error.message) };
      return { data: ordenarAlunos((data ?? []) as GridAluno[]), error: null };
    })()
    : null;
  const [alunosRes, discRes, turmaRes, aulasRes] = await Promise.all([
    alunosSelecionados ? Promise.resolve(alunosSelecionados) : fetchAlunosDaTurmaGrid(turmaId, escolaId),
    fetchDisciplinasDaTurmaGrid(turmaId),
    client.from('turmas').select('id,codigo,nome').eq('id', turmaId).maybeSingle(),
    fetchAulasDaTurma(turmaId),
  ]);

  if (alunosRes.error) return { data: null, error: alunosRes.error };
  if (discRes.error) return { data: null, error: discRes.error };
  if (aulasRes.error) return { data: null, error: aulasRes.error };

  const tdIds = discRes.data.map((d) => d.turmaDisciplinaId);
  if (tdIds.length === 0) {
    return {
      data: null,
      error: 'A turma não possui disciplinas vinculadas em "turma_disciplinas"; não há dados acadêmicos a consolidar.',
    };
  }

  // Nota final oficial: notas_confirmadas.nota_final (calculada pelo SIDED+).
  const confirmadasRes = await fetchAllRows<any>(() =>
    client
      .from('notas_confirmadas')
      .select('id,aluno_id,turma_disciplina_id,divisao_id,trimestre,nota_final,soma_original,justificativa,updated_at')
      .in('turma_disciplina_id', tdIds)
      .order('id', { ascending: true })
  );
  if (confirmadasRes.error) {
    return { data: null, error: schemaError('consultar notas finais confirmadas da turma', confirmadasRes.error) };
  }

  const confirmadasPorChave = new Map<string, any>();
  for (const row of confirmadasRes.data) {
    const div = row.divisao_id
      ? parametro.divisoes.find((d) => d.id === row.divisao_id)
      : parametro.divisoes.find((d) => d.ordem === Number(row.trimestre));
    if (!div) continue;
    const key = `${row.aluno_id}|${row.turma_disciplina_id}|${div.id}`;
    const current = confirmadasPorChave.get(key);
    if (current && String(current.updated_at || '') > String(row.updated_at || '')) continue;
    confirmadasPorChave.set(key, row);
  }

  // Aulas por disciplina + período (divisao_id ou vigência configurada).
  // Previstas = aulas criadas/cadastradas (sem canceladas, sem duplicar);
  // dadas = status `lecionada`; pendentes = previstas - dadas. As faltas
  // são lidas somente das aulas dadas.
  const aulasPorTdDiv = new Map<string, AulaLinha[]>();
  const aulaDivisao = new Map<string, { tdId: string; divId: string }>();
  const aulasVistas = new Set<string>();
  for (const aula of aulasRes.data) {
    if (!aula.turmaDisciplinaId || !aula.id || aulasVistas.has(aula.id)) continue;
    aulasVistas.add(aula.id);
    const div = atribuirDivisaoPorData({ divisao_id: aula.divisaoId, data: aula.data }, parametro.divisoes);
    if (!div) continue;
    const key = `${aula.turmaDisciplinaId}|${div.id}`;
    aulasPorTdDiv.set(key, [...(aulasPorTdDiv.get(key) ?? []), aula]);
    if (statusLecionado(aula.status)) {
      aulaDivisao.set(aula.id, { tdId: aula.turmaDisciplinaId, divId: div.id });
    }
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
        const totalRow = confirmadasPorChave.get(`${aluno.id}|${disc.turmaDisciplinaId}|${div.id}`);
        const contagem = contarAulasNaDivisao(aulasPorTdDiv.get(`${disc.turmaDisciplinaId}|${div.id}`) ?? [], div);
        const aulasDadas = contagem.dadas;
        const faltas = faltasPorAlunoTdDiv.get(`${aluno.id}|${disc.turmaDisciplinaId}|${div.id}`) ?? 0;

        const notaTotal = totalRow && totalRow.nota_final !== null && totalRow.nota_final !== undefined ? Number(totalRow.nota_final) : null;

        if (notaTotal === null && !div.recuperacaoFinal) {
          pendencias.add(`Sem total lançado em ${div.nome}`);
        }

        divisoesConsolidadas.push({
          divisaoId: div.id,
          divisaoNome: div.nome,
          divisaoOrdem: legacyTrimestre(div),
          valorDivisao: div.valorDivisao,
          notaTotal,
          origem: totalRow ? 'automatico' : null,
          bloqueado: false,
          atualizadoEm: totalRow?.updated_at ?? null,
          aulasDadas,
          aulasPrevistas: contagem.previstas,
          aulasPendentes: contagem.pendentes,
          faltas: aulasDadas > 0 ? faltas : null,
          frequenciaPercentual:
            aulasDadas > 0 ? roundTo(((aulasDadas - faltas) / aulasDadas) * 100, casas) : null,
        });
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
        pendencias.add('Nenhum período regular configurada para compor a média anual');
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
            `A período '${divRec.nome}' está marcada como conceito final e não possui regra numérica configurada`,
          );
        } else {
          notaFinal = null;
          pendencias.add(
            `A período '${divRec.nome}' possui nota de recuperação, mas a regra de composição da nota final não está configurada`,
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
