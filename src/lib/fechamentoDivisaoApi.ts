// fechamentoDivisaoApi.ts
//
// Fechamento e reabertura de divisão com as MESMAS regras do SIDED+
// (`fechamento.js`):
//
//   - O fechamento oficial fica em `trimestres_fechados`, por
//     turma_disciplina + divisão (trimestre = divisoes.ordem).
//   - Fechar: INSERT com `fechado_em` e `aberto_em = NULL`.
//   - Reabrir: UPDATE `aberto_em` (o histórico de fechamento é preservado;
//     nada é apagado). Um novo fechamento cria uma nova linha.
//   - `divisao_id` só é gravado quando a coluna existe (mesmo comportamento de
//     `divisoesComDivisaoId` no SIDED+).
//   - Uma divisão só fecha sem pendências:
//       * meta de aulas cadastrada em `metas_aulas`;
//       * todas as aulas criadas da divisão com chamada registrada;
//       * notas lançadas até `parametro_divisoes.valor_divisao` (quando o tipo
//         de lançamento exige nota).
//   - Reabrir é permitido a qualquer usuário autenticado do SIPRO; o
//     responsável é gravado em `aberto_por_usuario_id` (public.users.id).
//
// Nenhuma tabela de fechamento paralela é criada.

import { getSupabaseClient, isSupabaseReady } from './supabase';
import { Divisao } from '../types/matrizCurricular';

const LOTE_IDS = 60;
const PAGINA = 1000;

export interface TurmaDisciplinaEscola {
  id: string;
  turmaId: string;
  turmaNome: string;
  turmaCodigo?: string | null;
  disciplinaId: string | null;
  disciplinaNome: string | null;
}

export interface FechamentoAtivoDetalhado {
  id: string;
  turmaDisciplinaId: string;
  turmaId: string;
  trimestre: number;
  divisaoId: string | null;
  fechadoEm: string | null;
  dataFechamento: string | null;
  abertoPorUsuarioId: string | null;
}

export interface IndicadorFechamento {
  turmaDisciplinaId: string;
  aulasLecionadas: number;
  aulasPrevistas: number;
  notasRegistradas: number;
  notasEsperadas: number;
  exigeNota: boolean;
  fechada: boolean;
  motivos: string[];
}

export interface ResumoFechamentoDivisao {
  fechada: boolean;
  fechadoEm: string | null;
  turmasFechadas: number;
  totalTurmas: number;
}

export interface PendenciaFechamento {
  turmaDisciplinaId: string;
  turma: string;
  motivos: string[];
}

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
    .trim();
}

/** Aula cancelada não precisa de chamada nem entra no fechamento. */
function statusCancelado(status?: string | null): boolean {
  return normalizar(status).includes('CANCELAD');
}

/** Coluna `trimestres_fechados.divisao_id` ainda não existe no banco. */
function colunaDivisaoIdAusente(mensagem?: string | null): boolean {
  const msg = String(mensagem || '');
  return (
    /divisao_id/i.test(msg) ||
    /PGRST204/i.test(msg) ||
    /42703/i.test(msg) ||
    /column .* does not exist/i.test(msg)
  );
}

/** Tabela `trimestres_fechados` ainda não existe (patch não aplicado). */
function tabelaFechamentoAusente(mensagem?: string | null): boolean {
  const msg = String(mensagem || '');
  return /trimestres_fechados/i.test(msg) && /(does not exist|not found|PGRST205|42P01)/i.test(msg);
}

async function buscarTodasAsPaginas<T>(montar: () => any): Promise<{ data: T[]; error: string | null }> {
  const todos: T[] = [];
  for (let inicio = 0; ; inicio += PAGINA) {
    const { data, error } = await montar().range(inicio, inicio + PAGINA - 1);
    if (error) return { data: todos, error: error.message };
    const linhas = (data ?? []) as T[];
    todos.push(...linhas);
    if (linhas.length < PAGINA) break;
    if (inicio > 200000) break;
  }
  return { data: todos, error: null };
}

/**
 * Turmas e turma_disciplinas do contexto (escola ativa). O fechamento do
 * SIDED+ é por turma_disciplina, então este é o universo fechado de uma vez.
 */
export async function fetchTurmasDisciplinas(
  escolaId?: string
): Promise<{ data: TurmaDisciplinaEscola[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { data: [], error: 'Supabase não conectado: não é possível ler as turmas.' };
  }

  let consulta = client.from('turmas').select('id,nome,codigo,status,escola_id').order('nome');
  if (escolaId) consulta = consulta.eq('escola_id', escolaId);

  const { data: turmas, error } = await consulta;
  if (error) return { data: [], error: `Erro ao consultar turmas: ${error.message}` };

  // Somente turmas ativas da escola.
  const listaTurmas = ((turmas ?? []) as any[]).filter((t: any) => {
    const status = normalizar(t.status);
    return !status || status === 'ATIVO' || status === 'ATIVA';
  });
  if (listaTurmas.length === 0) return { data: [], error: null };

  const porId = new Map<string, any>(listaTurmas.map((t: any) => [String(t.id), t]));
  const turmaIds = listaTurmas.map((t: any) => String(t.id));

  const tds: any[] = [];
  for (const lote of chunks(turmaIds, LOTE_IDS)) {
    const { data, error: tdError } = await client
      .from('turma_disciplinas')
      .select('id,turma_id,disciplina_id')
      .in('turma_id', lote);
    if (tdError) return { data: [], error: `Erro ao consultar turma_disciplinas: ${tdError.message}` };
    tds.push(...((data ?? []) as any[]));
  }

  // Nomes das disciplinas para a tela de fechamento (fonte: tabela disciplinas).
  const discIds = [...new Set(tds.map((td: any) => td.disciplina_id).filter(Boolean).map(String))];
  const discPorId = new Map<string, string>();
  for (const lote of chunks(discIds, LOTE_IDS)) {
    const { data, error: discError } = await client.from('disciplinas').select('id,nome').in('id', lote);
    if (!discError) {
      (data ?? []).forEach((d: any) => discPorId.set(String(d.id), String(d.nome ?? d.id)));
    }
  }

  const data: TurmaDisciplinaEscola[] = tds.map((td: any) => {
    const turma = porId.get(String(td.turma_id));
    const discId = td.disciplina_id ? String(td.disciplina_id) : null;
    return {
      id: String(td.id),
      turmaId: String(td.turma_id),
      turmaNome: turma?.nome ?? String(td.turma_id),
      turmaCodigo: turma?.codigo ?? null,
      disciplinaId: discId,
      disciplinaNome: discId ? discPorId.get(discId) ?? `Disciplina ${discId}` : null,
    };
  });

  return { data, error: null };
}

/** Linhas de fechamento ainda abertas (aberto_em NULL) para as turmas/disc. */
async function fetchFechamentosAtivosPorTurmas(
  turmaDisciplinaIds: string[],
  trimestres?: number[]
): Promise<{ data: any[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady() || turmaDisciplinaIds.length === 0) {
    return { data: [], error: null };
  }

  const linhas: any[] = [];
  for (const lote of chunks(turmaDisciplinaIds, LOTE_IDS)) {
    const res = await buscarTodasAsPaginas<any>(() => {
      let q = client
        .from('trimestres_fechados')
        .select('id,turma_disciplina_id,turma_id,trimestre,divisao_id,fechado_em,data_fechamento,aberto_em,aberto_por_usuario_id')
        .in('turma_disciplina_id', lote)
        .is('aberto_em', null)
        .order('fechado_em', { ascending: true });
      if (trimestres && trimestres.length > 0) q = q.in('trimestre', trimestres);
      return q;
    });
    if (res.error) return { data: linhas, error: res.error };
    linhas.push(...res.data);
  }

  return { data: linhas, error: null };
}

/** Lista detalhada dos fechamentos ativos (aberto_em NULL) para as disciplinas. */
export async function fetchFechamentosAtivosDetalhados(
  turmaDisciplinaIds: string[],
  trimestres?: number[]
): Promise<{ data: FechamentoAtivoDetalhado[]; error: string | null }> {
  const res = await fetchFechamentosAtivosPorTurmas(turmaDisciplinaIds, trimestres);
  if (res.error) {
    if (tabelaFechamentoAusente(res.error)) return { data: [], error: null };
    return { data: [], error: res.error };
  }
  return {
    data: res.data.map((linha: any) => ({
      id: String(linha.id),
      turmaDisciplinaId: String(linha.turma_disciplina_id),
      turmaId: String(linha.turma_id ?? ''),
      trimestre: Number(linha.trimestre),
      divisaoId: linha.divisao_id ? String(linha.divisao_id) : null,
      fechadoEm: linha.fechado_em ?? null,
      dataFechamento: linha.data_fechamento ?? null,
      abertoPorUsuarioId: linha.aberto_por_usuario_id ? String(linha.aberto_por_usuario_id) : null,
    })),
    error: null,
  };
}

/** Fechamento ativo de UMA turma/disciplina na divisão (ordem informada). */
export async function fetchFechamentoAtivo(
  turmaDisciplinaId: string,
  divisaoOrdem: number
): Promise<{ fechada: boolean; fechadoEm: string | null; error: string | null }> {
  if (!turmaDisciplinaId || divisaoOrdem == null) {
    return { fechada: false, fechadoEm: null, error: null };
  }
  const res = await fetchFechamentosAtivosPorTurmas([turmaDisciplinaId], [Number(divisaoOrdem)]);
  if (res.error) {
    // Banco sem a tabela: não bloqueia (fluxo antigo continua).
    if (tabelaFechamentoAusente(res.error)) return { fechada: false, fechadoEm: null, error: null };
    return { fechada: false, fechadoEm: null, error: res.error };
  }
  const linha = res.data[res.data.length - 1];
  return { fechada: !!linha, fechadoEm: linha?.fechado_em ?? null, error: null };
}

/** Situação de fechamento dos pares turma_disciplina + divisão informados. */
export async function fetchFechamentosAtivos(
  turmaDisciplinaIds: string[],
  trimestres: number[]
): Promise<{ data: { turma_disciplina_id: string; trimestre: number; fechado_em: string }[]; error: string | null }> {
  const res = await fetchFechamentosAtivosPorTurmas(turmaDisciplinaIds, trimestres);
  if (res.error) {
    if (tabelaFechamentoAusente(res.error)) return { data: [], error: null };
    return { data: [], error: res.error };
  }
  return {
    data: res.data.map((linha: any) => ({
      turma_disciplina_id: String(linha.turma_disciplina_id),
      trimestre: Number(linha.trimestre),
      fechado_em: linha.fechado_em,
    })),
    error: null,
  };
}

/** Resumo por divisão (situação, data do fechamento e turmas fechadas). */
export async function fetchResumosFechamento(
  divisoes: { id: string; ordem: number }[],
  escolaId?: string
): Promise<{ data: Record<string, ResumoFechamentoDivisao>; error: string | null }> {
  const vazio: Record<string, ResumoFechamentoDivisao> = {};
  if (divisoes.length === 0) return { data: vazio, error: null };

  const tdsRes = await fetchTurmasDisciplinas(escolaId);
  if (tdsRes.error) return { data: vazio, error: tdsRes.error };

  const res = await fetchFechamentosAtivosPorTurmas(tdsRes.data.map((t) => t.id));
  if (res.error) {
    if (tabelaFechamentoAusente(res.error)) {
      return {
        data: vazio,
        error: 'Tabela "trimestres_fechados" não encontrada. Aplique sql/patch_trimestres_fechados.sql no banco.',
      };
    }
    return { data: vazio, error: res.error };
  }

  const resumo: Record<string, ResumoFechamentoDivisao> = {};
  divisoes.forEach((d) => {
    resumo[d.id] = { fechada: false, fechadoEm: null, turmasFechadas: 0, totalTurmas: tdsRes.data.length };
  });

  for (const linha of res.data) {
    const divisao =
      divisoes.find((d) => String(d.id) === String(linha.divisao_id)) ??
      divisoes.find((d) => Number(d.ordem) === Number(linha.trimestre));
    if (!divisao) continue;
    const item = resumo[divisao.id];
    item.fechada = true;
    item.turmasFechadas += 1;
    if (!item.fechadoEm || String(linha.fechado_em) > item.fechadoEm) {
      item.fechadoEm = linha.fechado_em ?? null;
    }
  }

  return { data: resumo, error: null };
}

interface ConfigFechamento {
  valorDivisao: number | null;
  exigeNota: boolean;
  formula: string | null;
  dataInicio: string | null;
  dataFim: string | null;
}

async function fetchConfigFechamento(divisaoId: string): Promise<ConfigFechamento> {
  const client = getSupabaseClient();
  if (!client) {
    return { valorDivisao: null, exigeNota: true, formula: null, dataInicio: null, dataFim: null };
  }

  const { data } = await client
    .from('parametro_divisoes')
    .select('valor_divisao,tipo_lancamento,formula_calculo,data_inicio,data_fim')
    .eq('divisao_id', divisaoId)
    .limit(1);

  const linha = (data ?? [])[0] as any;
  const valorRaw = linha?.valor_divisao;
  const valor =
    valorRaw === null || valorRaw === undefined || Number.isNaN(Number(valorRaw))
      ? null
      : Number(valorRaw);
  const tipo = linha?.tipo_lancamento;
  const exigeNota = !tipo || /avalia|soma|nota|conceito/i.test(String(tipo));
  const formula = linha?.formula_calculo == null ? null : String(linha.formula_calculo);
  const dataInicio = linha?.data_inicio ? String(linha.data_inicio) : null;
  const dataFim = linha?.data_fim ? String(linha.data_fim) : null;
  return { valorDivisao: valor, exigeNota, formula, dataInicio, dataFim };
}

/** Mesma regra de `divisaoFormulaStatus` do SIDED+: Soma/Somatório; recuperação não exige fórmula. */
async function validarFormulaDivisao(divisao: Divisao): Promise<string | null> {
  if (divisao.recuperacaoFinal) return null;
  const config = await fetchConfigFechamento(divisao.id);
  const formula = String(config.formula ?? '').trim().toLowerCase();
  if (!formula) {
    return `Divisão "${divisao.nome}": formula_calculo ausente em parametro_divisoes; o fechamento é bloqueado até a configuração.`;
  }
  if (!['soma', 'somatorio', 'somatório'].includes(formula)) {
    return `Divisão "${divisao.nome}": formula_calculo "${config.formula}" não é suportada pelo SIDED+; o fechamento é bloqueado.`;
  }
  return null;
}

/**
 * Calcula os indicadores de AULAS e NOTAS com a mesma lógica do `fechamento.js`
 * do SIDED+:
 *   - Aulas: aulas da divisão (janela de datas) e aulas com chamada registrada.
 *   - Notas: soma dos pontos das avaliações normais com notas de todos os alunos,
 *     comparada a `parametro_divisoes.valor_divisao`.
 */
async function calcularIndicadores(
  divisao: Divisao,
  tds: TurmaDisciplinaEscola[]
): Promise<{ data: IndicadorFechamento[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: [], error: 'Supabase não conectado.' };
  if (tds.length === 0) return { data: [], error: null };

  const ordens = Number(divisao.ordem);
  const turmaIds = [...new Set(tds.map((t) => t.turmaId))];
  const tdIds = tds.map((t) => t.id);

  const ativos = await fetchFechamentosAtivosPorTurmas(tdIds, [ordens]);
  if (ativos.error && !tabelaFechamentoAusente(ativos.error)) {
    return { data: [], error: ativos.error };
  }
  const fechadas = new Set(ativos.data.map((l: any) => String(l.turma_disciplina_id)));

  const config = await fetchConfigFechamento(divisao.id);
  const dataInicio = config.dataInicio || divisao.dataInicio || null;
  const dataFim = config.dataFim || divisao.dataFim || null;
  const temJanela = !!(dataInicio && dataFim);

  // ── aulas da divisão (mesma consulta do SIDED+) ───────────────────────────
  const aulas: any[] = [];
  for (const lote of chunks(tdIds, LOTE_IDS)) {
    const res = await buscarTodasAsPaginas<any>(() => {
      let q = client
        .from('aulas')
        .select('id,turma_disciplina_id,divisao_id,data')
        .in('turma_disciplina_id', lote)
        .order('id', { ascending: true });
      q = temJanela
        ? q.gte('data', dataInicio).lte('data', dataFim)
        : q.eq('divisao_id', divisao.id);
      return q;
    });
    if (res.error) return { data: [], error: `Erro ao consultar aulas: ${res.error}` };
    aulas.push(...res.data);
  }

  // ── chamadas existentes ───────────────────────────────────────────────────
  const aulaIds = aulas.map((a: any) => String(a.id));
  const aulasComChamada = new Set<string>();
  for (const lote of chunks(aulaIds, 80)) {
    const res = await buscarTodasAsPaginas<any>(() =>
      client.from('chamadas').select('aula_id').in('aula_id', lote).order('id', { ascending: true })
    );
    if (res.error) return { data: [], error: `Erro ao consultar chamadas: ${res.error}` };
    res.data.forEach((c: any) => aulasComChamada.add(String(c.aula_id)));
  }

  // ── alunos e avaliações/notas ─────────────────────────────────────────────
  const alunos: any[] = [];
  for (const lote of chunks(turmaIds, LOTE_IDS)) {
    const { data, error } = await client.from('alunos').select('id,turma_id').in('turma_id', lote);
    if (error) return { data: [], error: `Erro ao consultar alunos: ${error.message}` };
    alunos.push(...((data ?? []) as any[]));
  }
  const alunosPorTurma = new Map<string, number>();
  alunos.forEach((a: any) => {
    const chave = String(a.turma_id);
    alunosPorTurma.set(chave, (alunosPorTurma.get(chave) ?? 0) + 1);
  });

  const avaliacoes: any[] = [];
  if (config.exigeNota) {
    for (const lote of chunks(tdIds, LOTE_IDS)) {
      const { data, error } = await client
        .from('avaliacoes')
        .select('id,turma_disciplina_id,nome,pontos,tipo')
        .in('turma_disciplina_id', lote)
        .eq('trimestre', ordens)
        .eq('tipo', 'normal');
      if (error) return { data: [], error: `Erro ao consultar avaliações: ${error.message}` };
      avaliacoes.push(...((data ?? []) as any[]).filter((a) => !String(a.nome ?? '').startsWith('__NOTA_FINAL__')));
    }
  }

  const notas: any[] = [];
  const avaliacaoIds = avaliacoes.map((a: any) => String(a.id));
  for (const lote of chunks(avaliacaoIds, 80)) {
    const res = await buscarTodasAsPaginas<any>(() =>
      client
        .from('notas')
        .select('avaliacao_id,aluno_id,nota,nao_realizado')
        .in('avaliacao_id', lote)
        .order('id', { ascending: true })
    );
    if (res.error) return { data: [], error: `Erro ao consultar notas: ${res.error}` };
    notas.push(...res.data);
  }

  const lancadosPorAvaliacao = new Map<string, number>();
  notas.forEach((n: any) => {
    if (n.nota === null && !n.nao_realizado) return;
    const chave = String(n.avaliacao_id);
    lancadosPorAvaliacao.set(chave, (lancadosPorAvaliacao.get(chave) ?? 0) + 1);
  });

  const indicadores: IndicadorFechamento[] = [];
  for (const td of tds) {
    const motivos: string[] = [];

    const aulasTd = aulas.filter((a: any) => String(a.turma_disciplina_id) === td.id);
    const aulasLecionadas = aulasTd.filter((a: any) => aulasComChamada.has(String(a.id))).length;
    const aulasPrevistas = aulasTd.length;
    if (aulasLecionadas < aulasPrevistas) {
      motivos.push(`Aulas lecionadas: ${aulasLecionadas} de ${aulasPrevistas}`);
    }

    let notasRegistradas = 0;
    let notasEsperadas = 0;
    if (config.exigeNota) {
      notasEsperadas = config.valorDivisao ?? 0;
      if (config.valorDivisao == null || config.valorDivisao <= 0) {
        motivos.push('Valor da divisão não configurado em parametro_divisoes.valor_divisao');
      } else {
        const totalAlunos = alunosPorTurma.get(td.turmaId) ?? 0;
        const avaisTd = avaliacoes.filter((a: any) => String(a.turma_disciplina_id) === td.id);
        let pontos = 0;
        avaisTd.forEach((av: any) => {
          const lancados = lancadosPorAvaliacao.get(String(av.id)) ?? 0;
          if (totalAlunos > 0 && lancados >= totalAlunos) pontos += Number(av.pontos ?? 0);
        });
        notasRegistradas = pontos;
        if (pontos < config.valorDivisao) {
          motivos.push(`Notas registradas: ${pontos} de ${config.valorDivisao}`);
        }
      }
    }

    indicadores.push({
      turmaDisciplinaId: td.id,
      aulasLecionadas,
      aulasPrevistas,
      notasRegistradas,
      notasEsperadas,
      exigeNota: config.exigeNota,
      fechada: fechadas.has(td.id),
      motivos,
    });
  }

  return { data: indicadores, error: null };
}

/** Indicadores de AULAS e NOTAS para as combinações informadas. */
export async function fetchIndicadoresDivisao(
  divisao: Divisao,
  tds: TurmaDisciplinaEscola[]
): Promise<{ data: IndicadorFechamento[]; error: string | null }> {
  if (tds.length === 0) return { data: [], error: null };
  return calcularIndicadores(divisao, tds);
}

/**
 * Valida o fechamento com as regras do `fechamento.js`, por turma_disciplina.
 * Devolve a lista de pendências; lista vazia = pode fechar.
 */
async function calcularPendencias(
  divisao: Divisao,
  tds: TurmaDisciplinaEscola[]
): Promise<{ data: PendenciaFechamento[]; error: string | null }> {
  const indicadores = await calcularIndicadores(divisao, tds);
  if (indicadores.error) return { data: [], error: indicadores.error };
  const pendencias: PendenciaFechamento[] = indicadores.data
    .filter((i) => !i.fechada && i.motivos.length > 0)
    .map((i) => {
      const td = tds.find((t) => t.id === i.turmaDisciplinaId);
      return {
        turmaDisciplinaId: i.turmaDisciplinaId,
        turma: td?.turmaNome || i.turmaDisciplinaId,
        motivos: i.motivos,
      };
    });
  return { data: pendencias, error: null };
}

/** Pendências que impedem o fechamento da divisão (todas as turmas da escola). */
export async function verificarPendenciasFechamento(
  divisao: Divisao,
  escolaId?: string
): Promise<{ data: PendenciaFechamento[]; error: string | null }> {
  const tds = await fetchTurmasDisciplinas(escolaId);
  if (tds.error) return { data: [], error: tds.error };
  if (tds.data.length === 0) {
    return { data: [], error: 'Nenhuma turma/disciplina encontrada nesta escola para fechar a divisão.' };
  }
  return calcularPendencias(divisao, tds.data);
}

export interface ResultadoFechamentoDivisao {
  success: boolean;
  error: string | null;
  /** Quantidade de turma_disciplinas fechadas nesta operação. */
  turmas: number;
  pendencias: PendenciaFechamento[];
  /** false quando o banco não tem a coluna `divisao_id` em trimestres_fechados. */
  divisaoIdRegistrada: boolean;
}

const falhaFechamento = (
  error: string,
  pendencias: PendenciaFechamento[] = []
): ResultadoFechamentoDivisao => ({
  success: false,
  error,
  turmas: 0,
  pendencias,
  divisaoIdRegistrada: false,
});

/**
 * Fecha a divisão (todas as turmas/disciplinas da escola) depois das mesmas
 * validações do SIDED+. Grava uma linha em `trimestres_fechados` por
 * turma_disciplina, com data/hora real do fechamento.
 */
export async function fecharDivisaoAcademica(
  divisao: Divisao,
  escolaId?: string
): Promise<ResultadoFechamentoDivisao> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return falhaFechamento('Supabase não conectado.');

  const erroFormula = await validarFormulaDivisao(divisao);
  if (erroFormula) return falhaFechamento(erroFormula);

  const tds = await fetchTurmasDisciplinas(escolaId);
  if (tds.error) return falhaFechamento(tds.error);
  if (tds.data.length === 0) {
    return falhaFechamento('Nenhuma turma/disciplina encontrada nesta escola para fechar a divisão.');
  }

  const pendencias = await calcularPendencias(divisao, tds.data);
  if (pendencias.error) return falhaFechamento(pendencias.error);

  if (pendencias.data.length > 0) {
    const resumo = pendencias.data
      .slice(0, 5)
      .map((p) => `${p.turma}: ${p.motivos.join('; ')}`)
      .join(' | ');
    const resto = pendencias.data.length > 5 ? ` (+${pendencias.data.length - 5} turma(s))` : '';
    return falhaFechamento(
      `Fechamento bloqueado por pendências em ${pendencias.data.length} turma(s): ${resumo}${resto}`,
      pendencias.data
    );
  }

  const ativos = await fetchFechamentosAtivosPorTurmas(
    tds.data.map((t) => t.id),
    [Number(divisao.ordem)]
  );
  if (ativos.error && !tabelaFechamentoAusente(ativos.error)) {
    return falhaFechamento(ativos.error);
  }
  const jaFechadas = new Set(ativos.data.map((l: any) => String(l.turma_disciplina_id)));
  const paraFechar = tds.data.filter((t) => !jaFechadas.has(t.id));
  if (paraFechar.length === 0) {
    return {
      success: true,
      error: null,
      turmas: 0,
      pendencias: [],
      divisaoIdRegistrada: true,
    };
  }

  const agora = new Date().toISOString();
  const base = paraFechar.map((td) => ({
    turma_disciplina_id: td.id,
    turma_id: td.turmaId,
    trimestre: Number(divisao.ordem),
    fechado_em: agora,
    aberto_em: null,
  }));

  const comDivisaoId = base.map((linha) => ({ ...linha, divisao_id: divisao.id }));

  const { error } = await client.from('trimestres_fechados').insert(comDivisaoId);
  if (!error) {
    return { success: true, error: null, turmas: paraFechar.length, pendencias: [], divisaoIdRegistrada: true };
  }

  // Banco sem a coluna `divisao_id`: grava o fechamento pela ordem (legado).
  if (colunaDivisaoIdAusente(error.message)) {
    const { error: erroLegado } = await client.from('trimestres_fechados').insert(base);
    if (erroLegado) return falhaFechamento(`Erro ao fechar a divisão: ${erroLegado.message}`);
    return { success: true, error: null, turmas: paraFechar.length, pendencias: [], divisaoIdRegistrada: false };
  }

  const dica = tabelaFechamentoAusente(error.message)
    ? ' A tabela "trimestres_fechados" não existe: aplique sql/patch_trimestres_fechados.sql.'
    : '';
  return falhaFechamento(`Erro ao fechar a divisão: ${error.message}.${dica}`);
}

/**
 * Reabre a divisão: marca `aberto_em` nas linhas abertas. As linhas antigas
 * ficam no banco (histórico de fechamento preservado).
 */
export async function reabrirDivisaoAcademica(
  divisao: Divisao,
  escolaId?: string
): Promise<{ success: boolean; error: string | null; turmas: number }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { success: false, error: 'Supabase não conectado.', turmas: 0 };
  }

  const tds = await fetchTurmasDisciplinas(escolaId);
  if (tds.error) return { success: false, error: tds.error, turmas: 0 };
  if (tds.data.length === 0) {
    return { success: false, error: 'Nenhuma turma/disciplina encontrada nesta escola.', turmas: 0 };
  }

  const agora = new Date().toISOString();
  const tdIds = tds.data.map((t) => t.id);
  let reabertas = 0;

  for (const lote of chunks(tdIds, LOTE_IDS)) {
    const { data, error } = await client
      .from('trimestres_fechados')
      .update({ aberto_em: agora })
      .in('turma_disciplina_id', lote)
      .eq('trimestre', Number(divisao.ordem))
      .is('aberto_em', null)
      .select('id');
    if (error) {
      const dica = tabelaFechamentoAusente(error.message)
        ? ' A tabela "trimestres_fechados" não existe: aplique sql/patch_trimestres_fechados.sql.'
        : '';
      return { success: false, error: `Erro ao reabrir a divisão: ${error.message}.${dica}`, turmas: 0 };
    }
    reabertas += (data ?? []).length;
  }

  return { success: true, error: null, turmas: reabertas };
}

/**
 * Fecha UMA turma/disciplina em UMA divisão. As validações são as mesmas do
 * SIDED+ (aulas com chamada e notas lançadas). Não fecha outras turmas,
 * disciplinas ou divisões.
 */
export async function fecharDivisaoTurmaDisciplina(
  divisao: Divisao,
  turmaDisciplinaId: string,
  escolaId?: string,
  dataOficial?: string | null
): Promise<ResultadoFechamentoDivisao> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return falhaFechamento('Supabase não conectado.');
  if (!divisao?.id || !turmaDisciplinaId) {
    return falhaFechamento('Selecione a turma, a disciplina e a divisão.');
  }

  const dataOficialFinal = String(dataOficial || divisao.dataFim || '').trim() ||
    new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataOficialFinal)) {
    return falhaFechamento('Data oficial inválida. Informe a data no formato AAAA-MM-DD.');
  }

  const erroFormula = await validarFormulaDivisao(divisao);
  if (erroFormula) return falhaFechamento(erroFormula);

  const tds = await fetchTurmasDisciplinas(escolaId);
  if (tds.error) return falhaFechamento(tds.error);
  const td = tds.data.find((t) => t.id === turmaDisciplinaId);
  if (!td) {
    return falhaFechamento('A turma/disciplina selecionada não pertence à escola ativa.');
  }

  const ativos = await fetchFechamentosAtivosPorTurmas([td.id], [Number(divisao.ordem)]);
  if (ativos.error && !tabelaFechamentoAusente(ativos.error)) {
    return falhaFechamento(ativos.error);
  }
  if (ativos.data.length > 0) {
    // Já fechada para esta turma/disciplina: não cria outra linha.
    return { success: true, error: null, turmas: 0, pendencias: [], divisaoIdRegistrada: true };
  }

  const pendencias = await calcularPendencias(divisao, [td]);
  if (pendencias.error) return falhaFechamento(pendencias.error);
  if (pendencias.data.length > 0) {
    const resumo = pendencias.data[0].motivos.join('; ');
    return falhaFechamento(`Fechamento bloqueado por pendências: ${resumo}`, pendencias.data);
  }

  const agora = new Date().toISOString();
  const base = {
    turma_disciplina_id: td.id,
    turma_id: td.turmaId,
    trimestre: Number(divisao.ordem),
    fechado_em: agora,
    aberto_em: null,
  };

  let { error } = await client
    .from('trimestres_fechados')
    .insert({ ...base, divisao_id: divisao.id, data_fechamento: dataOficialFinal });
  if (!error) {
    return { success: true, error: null, turmas: 1, pendencias: [], divisaoIdRegistrada: true };
  }

  // Banco sem a coluna da data oficial: mantém o registro técnico.
  if (/data_fechamento/i.test(error.message)) {
    const semData = await client
      .from('trimestres_fechados')
      .insert({ ...base, divisao_id: divisao.id });
    error = semData.error;
    if (!error) {
      return { success: true, error: null, turmas: 1, pendencias: [], divisaoIdRegistrada: true };
    }
  }

  if (error && colunaDivisaoIdAusente(error.message)) {
    const { error: erroLegado } = await client.from('trimestres_fechados').insert(base);
    if (erroLegado) return falhaFechamento(`Erro ao fechar a divisão: ${erroLegado.message}`);
    return { success: true, error: null, turmas: 1, pendencias: [], divisaoIdRegistrada: false };
  }

  const dica = tabelaFechamentoAusente(error!.message)
    ? ' A tabela "trimestres_fechados" não existe: aplique sql/patch_trimestres_fechados.sql.'
    : '';
  return falhaFechamento(`Erro ao fechar a divisão: ${error!.message}.${dica}`);
}

/**
 * Reabre UMA turma/disciplina em UMA divisão, marcando `aberto_em` apenas nas
 * linhas ativas daquela combinação. O histórico de fechamento é preservado.
 */
export async function reabrirDivisaoTurmaDisciplina(
  divisao: Divisao,
  turmaDisciplinaId: string,
  usuarioId?: string | null
): Promise<{ success: boolean; error: string | null; turmas: number }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { success: false, error: 'Supabase não conectado.', turmas: 0 };
  }
  if (!divisao?.id || !turmaDisciplinaId) {
    return { success: false, error: 'Selecione a turma, a disciplina e a divisão.', turmas: 0 };
  }
  if (!usuarioId) {
    return {
      success: false,
      error: 'Usuário não autenticado. Faça login para reabrir a divisão.',
      turmas: 0,
    };
  }

  // Confirma que o responsável tem acesso legítimo ao SIPRO. Não exige perfil
  // de administrador; aceita usuários de `users` e o login legado de `admins`.
  const usuarioRes = await client.from('users').select('id').eq('id', usuarioId).maybeSingle();
  if (usuarioRes.error) {
    return { success: false, error: `Erro ao validar o usuário: ${usuarioRes.error.message}`, turmas: 0 };
  }
  const usuarioValido = !!usuarioRes.data?.id;
  let adminValido = false;
  if (!usuarioValido) {
    const adminRes = await client.from('admins').select('id').eq('id', usuarioId).maybeSingle();
    if (adminRes.error) {
      return { success: false, error: `Erro ao validar o usuário: ${adminRes.error.message}`, turmas: 0 };
    }
    adminValido = !!adminRes.data?.id;
  }
  if (!usuarioValido && !adminValido) {
    return { success: false, error: 'Usuário sem acesso autorizado ao SIPRO.', turmas: 0 };
  }

  const agora = new Date().toISOString();
  const registro: Record<string, any> = { aberto_em: agora };
  if (usuarioValido) registro.aberto_por_usuario_id = usuarioId;
  else registro.aberto_por_admin = usuarioId;

  let { data, error } = await client
    .from('trimestres_fechados')
    .update(registro)
    .eq('turma_disciplina_id', turmaDisciplinaId)
    .eq('trimestre', Number(divisao.ordem))
    .is('aberto_em', null)
    .select('id');

  // Compatibilidade com bancos que ainda não receberam a migração da coluna.
  if (error && usuarioValido && /aberto_por_usuario_id/i.test(error.message)) {
    const fallback = await client
      .from('trimestres_fechados')
      .update({ aberto_em: agora })
      .eq('turma_disciplina_id', turmaDisciplinaId)
      .eq('trimestre', Number(divisao.ordem))
      .is('aberto_em', null)
      .select('id');
    data = fallback.data;
    error = fallback.error;
  }

  if (error) {
    const dica = tabelaFechamentoAusente(error.message)
      ? ' A tabela "trimestres_fechados" não existe: aplique sql/patch_trimestres_fechados.sql.'
      : '';
    return { success: false, error: `Erro ao reabrir a divisão: ${error.message}.${dica}`, turmas: 0 };
  }

  return { success: true, error: null, turmas: (data ?? []).length };
}
