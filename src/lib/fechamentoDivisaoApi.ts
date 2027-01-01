import { compararTextoAlfabetico } from './ordenacao';
import { limparMensagemTecnica } from './mensagemLimpa';
import { periodoAnoLetivoSelecionado } from './anoLetivoFiltro';
// fechamentoDivisaoApi.ts
//
// Fechamento e reabertura de período com as MESMAS regras do SIDED+
// (`fechamento.js`):
//
//   - O fechamento oficial fica em `trimestres_fechados`, por
//     turma_disciplina + período (trimestre = divisoes.ordem).
//   - Fechar: INSERT com `fechado_em` na data oficial do fechamento (por
//     padrão, o último dia do período) e `aberto_em = NULL`.
//   - Reabrir: UPDATE `aberto_em` (o histórico de fechamento é preservado;
//     nada é apagado). Um novo fechamento cria uma nova linha.
//   - `divisao_id` só é gravado quando a coluna existe (mesmo comportamento de
//     `divisoesComDivisaoId` no SIDED+).
//   - Os indicadores de aulas e notas continuam sendo calculados e exibidos
//     (aulas nos mesmos critérios de Avaliações/Frequência e notas lançadas até
//     `parametro_divisoes.valor_divisao`, quando o tipo de lançamento exige
//     nota), mas pendências de aulas ou notas NÃO impedem o fechamento.
//   - Reabrir é permitido a qualquer usuário autenticado do SIREDE; o
//     responsável é gravado em `aberto_por_usuario_id` (public.users.id).
//
// Nenhuma tabela de fechamento paralela é criada.

import { getSupabaseClient, isSupabaseReady } from './supabase';
import { validarAcessoSecretaria } from './autorizacaoSecretaria';
import { Divisao } from '../types/matrizCurricular';
import {
  contarAulasNaDivisao,
  AulaLinha,
  DivisaoAcademica,
} from './siproGridApi';

const LOTE_IDS = 60;
const PAGINA = 1000;

export interface TurmaDisciplinaEscola {
  id: string;
  turmaId: string;
  turmaNome: string;
  turmaNomeSimples?: string | null;
  turmaCodigo?: string | null;
  disciplinaId: string | null;
  disciplinaNome: string | null;
  turmaEtapa?: string | null;
  turmaNivel?: string | null;
  turmaTurno?: string | null;
  professorNome?: string | null;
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
  aulasPendentes: number;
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

/**
 * `fechado_em` guarda a data oficial do fechamento (por padrão, o último dia
 * do período), não o momento da operação. Meio-dia em Brasília evita que a
 * conversão de fuso jogue a exibição para o dia anterior ou seguinte.
 */
function fechadoEmDaDataOficial(dataOficial: string): string {
  return `${dataOficial}T12:00:00-03:00`;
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
    if (error) return { data: todos, error: limparMensagemTecnica(error.message) };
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
    return { data: [], error: 'Não foi possível carregar as turmas. Tente novamente.' };
  }

  let consulta = client.from('turmas').select('id,nome,nome_simples:sigla,codigo,ano,nivel,etapa_ensino,ano_serie,turno,status,escola_id,periodo_letivo_id').order('nome');
  if (escolaId) consulta = consulta.eq('escola_id', escolaId);
  const periodoAnoLetivo = periodoAnoLetivoSelecionado(escolaId);
  if (periodoAnoLetivo) consulta = consulta.eq('periodo_letivo_id', periodoAnoLetivo);

  const { data: turmas, error } = await consulta;
  if (error) return { data: [], error: 'Erro ao consultar turmas. Tente novamente.' };

  // Somente turmas ativas da escola.
  const listaTurmas = ((turmas ?? []) as any[]).filter((t: any) => {
    const status = normalizar(t.status);
    return !status || status === 'ATIVO' || status === 'ATIVA';
  });
  if (listaTurmas.length === 0) return { data: [], error: null };

  const porId = new Map<string, any>(listaTurmas.map((t: any) => [String(t.id), t]));
  const turmaIds = listaTurmas.map((t: any) => String(t.id));

  const lotesTds = await Promise.all(chunks(turmaIds, LOTE_IDS).map(async (lote) => {
    const { data, error: tdError } = await client
      .from('turma_disciplinas')
      .select('id,turma_id,disciplina_id,professor_id')
      .in('turma_id', lote);
    return { data: (data ?? []) as any[], error: tdError };
  }));
  if (lotesTds.some((lote) => lote.error)) {
    return { data: [], error: 'Erro ao consultar as disciplinas da turma. Tente novamente.' };
  }
  const tds: any[] = lotesTds.flatMap((lote) => lote.data);

  // Nomes das disciplinas para a tela de fechamento (fonte: tabela disciplinas).
  const discIds = [...new Set(tds.map((td: any) => td.disciplina_id).filter(Boolean).map(String))];
  const discPorId = new Map<string, string>();
  const profIds = [...new Set(tds.map((td: any) => td.professor_id).filter(Boolean).map(String))];
  const profPorId = new Map<string, string>();
  // Nomes de disciplina e professor(a) em paralelo: a tela abre mais rápido.
  await Promise.all([
    ...chunks(discIds, LOTE_IDS).map(async (lote) => {
      const { data, error: discError } = await client.from('disciplinas').select('id,nome').in('id', lote);
      if (!discError) {
        (data ?? []).forEach((d: any) => discPorId.set(String(d.id), String(d.nome ?? d.id)));
      }
    }),
    ...chunks(profIds, LOTE_IDS).map(async (lote) => {
      const { data: profs } = await client.from('professores').select('id,nome').in('id', lote);
      (profs ?? []).forEach((u: any) => profPorId.set(String(u.id), String(u.nome || u.id)));
    }),
  ]);

  const data: TurmaDisciplinaEscola[] = tds.map((td: any) => {
    const turma = porId.get(String(td.turma_id));
    const discId = td.disciplina_id ? String(td.disciplina_id) : null;
    return {
      id: String(td.id),
      turmaId: String(td.turma_id),
      turmaNome: turma?.nome ?? String(td.turma_id),
      turmaNomeSimples: turma?.nome_simples ?? null,
      turmaCodigo: turma?.codigo ?? null,
      disciplinaId: discId,
      disciplinaNome: discId ? discPorId.get(discId) ?? `Disciplina ${discId}` : null,
      turmaEtapa: turma?.ano_serie ?? turma?.etapa_ensino ?? turma?.ano ?? null,
      turmaNivel: turma?.nivel ?? null,
      turmaTurno: turma?.turno ?? null,
      professorNome: td.professor_id ? profPorId.get(String(td.professor_id)) ?? null : null,
    };
  });

  return { data: data.slice().sort((a, b) =>
    compararTextoAlfabetico(a.turmaNomeSimples || a.turmaNome, b.turmaNomeSimples || b.turmaNome) ||
    compararTextoAlfabetico(a.turmaNome, b.turmaNome) ||
    compararTextoAlfabetico(a.disciplinaNome, b.disciplinaNome)), error: null };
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

/** Fechamento ativo de UMA turma/disciplina no período (ordem informada). */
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

/** Situação de fechamento dos pares turma_disciplina + período informados. */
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

/** Resumo por período (situação, data do fechamento e turmas fechadas). */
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
        error: 'O fechamento de período ainda não está disponível. Procure a administração do sistema.',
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
    return `Período "${divisao.nome}": a fórmula de cálculo não está configurada; o fechamento é bloqueado até a configuração.`;
  }
  if (!['soma', 'somatorio', 'somatório'].includes(formula)) {
    return `Período "${divisao.nome}": a fórmula de cálculo configurada não é suportada; o fechamento é bloqueado.`;
  }
  return null;
}

/**
 * Calcula os indicadores de AULAS e NOTAS do Encerramento/Fechamento:
 *   - Aulas: mesmos dados e critérios de Avaliações/Frequência
 *     (`siproGridApi`): previstas são as aulas criadas/cadastradas da
 *     turma, disciplina e período (sem canceladas, sem duplicar), dadas
 *     são as aulas com status `lecionada` e pendentes são a diferença.
 *     A atribuição à período segue a mesma regra do grid: `divisao_id`
 *     explícito tem precedência e registros legados sem `divisao_id`
 *     entram pela data dentro da vigência do período. `metas_aulas` não
 *     é consultada aqui.
 *   - Notas: soma dos pontos das avaliações normais com notas de todos os alunos,
 *     comparada a `parametro_divisoes.valor_divisao`.
 */
async function calcularIndicadores(
  divisao: Divisao,
  tds: TurmaDisciplinaEscola[]
): Promise<{ data: IndicadorFechamento[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: [], error: 'Sistema indisponível no momento. Tente novamente.' };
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

  // ── aulas do período (mesmos critérios de Avaliações/Frequência) ─────────
  // Busca as aulas das disciplinas e atribui cada uma à período pela mesma
  // regra do grid, em vez de filtrar só pela janela de datas: aula vinculada
  // à período fora da janela conta, aula de outra período dentro da janela
  // não conta, cancelada não entra e nenhuma aula conta duas vezes.
  const divisaoGrid = {
    id: divisao.id,
    ordem: ordens,
    dataInicio: dataInicio ?? undefined,
    dataFim: dataFim ?? undefined,
  } as DivisaoAcademica;

  const aulasPorTd = new Map<string, AulaLinha[]>();
  for (const lote of chunks(tdIds, LOTE_IDS)) {
    const res = await buscarTodasAsPaginas<any>(() =>
      client
        .from('aulas')
        .select('id,turma_disciplina_id,divisao_id,data,status')
        .in('turma_disciplina_id', lote)
        .order('id', { ascending: true })
    );
    if (res.error) return { data: [], error: `Erro ao consultar aulas: ${res.error}` };
    for (const aula of res.data) {
      const tdId = String(aula.turma_disciplina_id);
      const lista = aulasPorTd.get(tdId) ?? [];
      lista.push({
        id: String(aula.id),
        turmaDisciplinaId: tdId,
        divisaoId: aula.divisao_id ? String(aula.divisao_id) : null,
        data: aula.data ?? null,
        status: aula.status ?? null,
      });
      aulasPorTd.set(tdId, lista);
    }
  }

  // ── alunos e avaliações/notas ─────────────────────────────────────────────
  const alunos: any[] = [];
  for (const lote of chunks(turmaIds, LOTE_IDS)) {
    const { data, error } = await client.from('alunos').select('id,turma_id').in('turma_id', lote);
    if (error) return { data: [], error: 'Erro ao consultar alunos. Tente novamente.' };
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
      if (error) return { data: [], error: 'Erro ao consultar avaliações. Tente novamente.' };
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

    const contagem = contarAulasNaDivisao(aulasPorTd.get(td.id) ?? [], divisaoGrid);
    const aulasLecionadas = contagem.dadas;
    const aulasPrevistas = contagem.previstas;
    const aulasPendentes = contagem.pendentes;
    if (aulasPendentes > 0) {
      motivos.push(`Aulas lecionadas: ${aulasLecionadas} de ${aulasPrevistas}`);
    }

    let notasRegistradas = 0;
    let notasEsperadas = 0;
    if (config.exigeNota) {
      notasEsperadas = config.valorDivisao ?? 0;
      if (config.valorDivisao == null || config.valorDivisao <= 0) {
        motivos.push('Valor do período não configurado');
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
      aulasPendentes,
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
 * Calcula as pendências de aulas e notas por turma_disciplina, apenas para
 * acompanhamento. A lista é informativa e NÃO impede o fechamento.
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

/** Pendências informativas do período (todas as turmas); não impedem o fechamento. */
export async function verificarPendenciasFechamento(
  divisao: Divisao,
  escolaId?: string
): Promise<{ data: PendenciaFechamento[]; error: string | null }> {
  const tds = await fetchTurmasDisciplinas(escolaId);
  if (tds.error) return { data: [], error: tds.error };
  if (tds.data.length === 0) {
    return { data: [], error: 'Nenhuma turma/disciplina encontrada nesta escola para fechar a período.' };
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
 * Fecha a período (todas as turmas/disciplinas da escola). Pendências de
 * aulas ou notas não impedem o fechamento. Grava uma linha em
 * `trimestres_fechados` por turma_disciplina, com `fechado_em` na data
 * oficial (último dia do período).
 */
export async function fecharDivisaoAcademica(
  divisao: Divisao,
  escolaId?: string
): Promise<ResultadoFechamentoDivisao> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return falhaFechamento('Sistema indisponível no momento. Tente novamente.');

  const erroFormula = await validarFormulaDivisao(divisao);
  if (erroFormula) return falhaFechamento(erroFormula);

  const tds = await fetchTurmasDisciplinas(escolaId);
  if (tds.error) return falhaFechamento(tds.error);
  if (tds.data.length === 0) {
    return falhaFechamento('Nenhuma turma/disciplina encontrada nesta escola para fechar a período.');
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

  const dataOficialFinal = String(divisao.dataFim || '').trim() ||
    new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataOficialFinal)) {
    return falhaFechamento('Data oficial inválida. Informe a data no formato AAAA-MM-DD.');
  }
  const base = paraFechar.map((td) => ({
    turma_disciplina_id: td.id,
    turma_id: td.turmaId,
    trimestre: Number(divisao.ordem),
    fechado_em: fechadoEmDaDataOficial(dataOficialFinal),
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
    if (erroLegado) return falhaFechamento('Erro ao fechar a período. Tente novamente.');
    return { success: true, error: null, turmas: paraFechar.length, pendencias: [], divisaoIdRegistrada: false };
  }

  const dica = tabelaFechamentoAusente(error.message)
    ? ''
    : '';
  return falhaFechamento('Erro ao fechar a período. Tente novamente.');
}

/**
 * Reabre a período: marca `aberto_em` nas linhas abertas. As linhas antigas
 * ficam no banco (histórico de fechamento preservado).
 */
export async function reabrirDivisaoAcademica(
  divisao: Divisao,
  escolaId?: string
): Promise<{ success: boolean; error: string | null; turmas: number }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { success: false, error: 'Sistema indisponível no momento. Tente novamente.', turmas: 0 };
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
        ? ''
        : '';
      return { success: false, error: 'Erro ao reabrir a período. Tente novamente.', turmas: 0 };
    }
    reabertas += (data ?? []).length;
  }

  return { success: true, error: null, turmas: reabertas };
}

function mensagemErroFechamento(error: any): string {
  const msg = String(error?.message || '');
  if (/ano letivo encerrado/i.test(msg)) {
    return 'Ano letivo encerrado: somente consulta. Não é possível fechar períodos deste ano.';
  }
  const limpa = limparMensagemTecnica(msg);
  return limpa === 'Algo deu errado. Tente novamente.'
    ? 'Não foi possível fechar esta disciplina. Tente novamente.'
    : limpa;
}

/** Grava UMA linha de fechamento, com os mesmos fallbacks do fluxo atual. */
async function inserirFechamento(
  td: TurmaDisciplinaEscola,
  divisao: Divisao,
  dataOficialFinal: string
): Promise<{ success: boolean; error: string | null; divisaoIdRegistrada: boolean }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { success: false, error: 'Sistema indisponível no momento. Tente novamente.', divisaoIdRegistrada: false };
  }
  const base = {
    turma_disciplina_id: td.id,
    turma_id: td.turmaId,
    trimestre: Number(divisao.ordem),
    fechado_em: fechadoEmDaDataOficial(dataOficialFinal),
    aberto_em: null,
  };

  let { error } = await client
    .from('trimestres_fechados')
    .insert({ ...base, divisao_id: divisao.id, data_fechamento: dataOficialFinal });
  if (!error) return { success: true, error: null, divisaoIdRegistrada: true };

  // Banco sem a coluna da data oficial: `fechado_em` já leva a data oficial.
  if (/data_fechamento/i.test(error.message)) {
    const semData = await client
      .from('trimestres_fechados')
      .insert({ ...base, divisao_id: divisao.id });
    error = semData.error;
    if (!error) return { success: true, error: null, divisaoIdRegistrada: true };
  }

  if (error && colunaDivisaoIdAusente(error.message)) {
    const { error: erroLegado } = await client.from('trimestres_fechados').insert(base);
    if (!erroLegado) return { success: true, error: null, divisaoIdRegistrada: false };
    return { success: false, error: mensagemErroFechamento(erroLegado), divisaoIdRegistrada: false };
  }

  return { success: false, error: mensagemErroFechamento(error), divisaoIdRegistrada: false };
}

export interface ResultadoFechamentoDisciplinaLote {
  turmaDisciplinaId: string;
  disciplinaNome: string;
  status: 'fechada' | 'ja_fechada' | 'erro';
  error: string | null;
}

export interface ResultadoFechamentoTodasDisciplinas {
  success: boolean;
  error: string | null;
  resultados: ResultadoFechamentoDisciplinaLote[];
  fechadas: number;
  jaFechadas: number;
  erros: number;
}

/**
 * Fecha TODAS as disciplinas de UMA turma em UMA período, de uma vez
 * (ex.: 1º trimestre de todas as disciplinas da turma X). Só fecha as
 * abertas, sem duplicar já fechadas; cada disciplina grava separada, então
 * falha numa não esconde nem desfaz as outras. Pendências de aulas ou
 * notas não impedem, igual ao fechamento individual.
 */
export async function fecharTodasDisciplinasTurmaDivisao(
  divisao: Divisao,
  turmaId: string,
  escolaId?: string,
  dataOficial?: string | null
): Promise<ResultadoFechamentoTodasDisciplinas> {
  const vazio = (error: string): ResultadoFechamentoTodasDisciplinas => ({
    success: false, error, resultados: [], fechadas: 0, jaFechadas: 0, erros: 0,
  });
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return vazio('Sistema indisponível no momento. Tente novamente.');
  if (!divisao?.id || !turmaId) return vazio('Selecione a turma e a período.');

  const dataOficialFinal = String(dataOficial || divisao.dataFim || '').trim() ||
    new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataOficialFinal)) {
    return vazio('Data oficial inválida. Informe a data no formato AAAA-MM-DD.');
  }

  // Escola conferida uma vez só: só entram disciplinas da turma na escola ativa.
  const tdsRes = await fetchTurmasDisciplinas(escolaId);
  if (tdsRes.error) return vazio(tdsRes.error);
  const disciplinas = tdsRes.data
    .filter((td) => td.turmaId === turmaId)
    .sort((a, b) => String(a.disciplinaNome || '').localeCompare(String(b.disciplinaNome || ''), 'pt-BR'));
  if (disciplinas.length === 0) {
    return vazio('A turma selecionada não possui disciplinas nesta escola.');
  }
  const nome = (td: TurmaDisciplinaEscola) => td.disciplinaNome || 'Disciplina sem nome';
  const montar = (
    resultados: ResultadoFechamentoDisciplinaLote[],
    error: string | null = null
  ): ResultadoFechamentoTodasDisciplinas => ({
    success: resultados.every((r) => r.status !== 'erro'),
    error,
    resultados,
    fechadas: resultados.filter((r) => r.status === 'fechada').length,
    jaFechadas: resultados.filter((r) => r.status === 'ja_fechada').length,
    erros: resultados.filter((r) => r.status === 'erro').length,
  });

  const ativos = await fetchFechamentosAtivosPorTurmas(
    disciplinas.map((td) => td.id),
    [Number(divisao.ordem)]
  );
  if (ativos.error && !tabelaFechamentoAusente(ativos.error)) {
    return montar(
      disciplinas.map((td) => ({
        turmaDisciplinaId: td.id, disciplinaNome: nome(td), status: 'erro' as const, error: ativos.error,
      })),
      ativos.error
    );
  }
  const jaFechadas = new Set(ativos.data.map((l: any) => String(l.turma_disciplina_id)));

  const erroFormula = await validarFormulaDivisao(divisao);
  if (erroFormula) {
    return montar(
      disciplinas.map((td) => jaFechadas.has(td.id)
        ? { turmaDisciplinaId: td.id, disciplinaNome: nome(td), status: 'ja_fechada' as const, error: null }
        : { turmaDisciplinaId: td.id, disciplinaNome: nome(td), status: 'erro' as const, error: erroFormula }),
      erroFormula
    );
  }

  const resultados: ResultadoFechamentoDisciplinaLote[] = disciplinas.map((td) => ({
    turmaDisciplinaId: td.id,
    disciplinaNome: nome(td),
    status: jaFechadas.has(td.id) ? 'ja_fechada' as const : 'erro' as const,
    error: jaFechadas.has(td.id) ? null : 'Não foi possível fechar esta disciplina. Tente novamente.',
  }));
  const abertas = disciplinas.filter((td) => !jaFechadas.has(td.id));

  // Em lotes curtos em paralelo: rápido sem disparar tudo de uma vez.
  for (const lote of chunks(abertas, 6)) {
    await Promise.all(lote.map(async (td) => {
      const indice = resultados.findIndex((r) => r.turmaDisciplinaId === td.id);
      const res = await inserirFechamento(td, divisao, dataOficialFinal);
      if (res.success) {
        resultados[indice] = { ...resultados[indice], status: 'fechada', error: null };
        return;
      }
      // Outra pessoa fechou no meio do caminho: já estava fechada, sem duplicar.
      const conferencia = await fetchFechamentosAtivosPorTurmas([td.id], [Number(divisao.ordem)]);
      if (!conferencia.error && conferencia.data.length > 0) {
        resultados[indice] = { ...resultados[indice], status: 'ja_fechada', error: null };
        return;
      }
      resultados[indice] = { ...resultados[indice], status: 'erro', error: res.error };
    }));
  }

  return montar(resultados);
}

/**
 * Fecha UMA turma/disciplina em UMA período. Pendências de aulas ou notas
 * não impedem o fechamento. `fechado_em` recebe a data oficial informada
 * (por padrão, o último dia do período). Não fecha outras turmas,
 * disciplinas ou períodos.
 */
export async function fecharDivisaoTurmaDisciplina(
  divisao: Divisao,
  turmaDisciplinaId: string,
  escolaId?: string,
  dataOficial?: string | null
): Promise<ResultadoFechamentoDivisao> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return falhaFechamento('Sistema indisponível no momento. Tente novamente.');
  if (!divisao?.id || !turmaDisciplinaId) {
    return falhaFechamento('Selecione a turma, a disciplina e a período.');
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

  const res = await inserirFechamento(td, divisao, dataOficialFinal);
  if (!res.success) return falhaFechamento(res.error || 'Erro ao fechar a período. Tente novamente.');
  return {
    success: true,
    error: null,
    turmas: 1,
    pendencias: [],
    divisaoIdRegistrada: res.divisaoIdRegistrada,
  };
}

/**
 * Reabre UMA turma/disciplina em UMA período, marcando `aberto_em` apenas nas
 * linhas ativas daquela combinação. O histórico de fechamento é preservado.
 */
export async function reabrirDivisaoTurmaDisciplina(
  divisao: Divisao,
  turmaDisciplinaId: string,
  usuarioId?: string | null,
  escolaId?: string | null
): Promise<{ success: boolean; error: string | null; turmas: number }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { success: false, error: 'Sistema indisponível no momento. Tente novamente.', turmas: 0 };
  }
  if (!divisao?.id || !turmaDisciplinaId) {
    return { success: false, error: 'Selecione a turma, a disciplina e a período.', turmas: 0 };
  }
  if (!usuarioId) {
    return {
      success: false,
      error: 'Usuário não autenticado. Faça login para reabrir a período.',
      turmas: 0,
    };
  }

  // Mesmo caminho do Encerramento: vínculo real conferido no servidor
  // (secretaria/admin/diretor da escola), sem depender só do ID legado
  // salvo no navegador, que pode ser antigo e não existir em `users`.
  const acesso = await validarAcessoSecretaria(escolaId);
  const usuarioRes = await client.from('users').select('id').eq('id', usuarioId).maybeSingle();
  const usuarioValido = !!usuarioRes.data?.id;
  let adminValido = false;
  if (!usuarioValido && !acesso.ok) {
    const adminRes = await client.from('admins').select('id').eq('id', usuarioId).maybeSingle();
    adminValido = !!adminRes.data?.id;
  }
  if (!acesso.ok && !usuarioValido && !adminValido) {
    return { success: false, error: acesso.erro || 'Usuário sem acesso autorizado ao SIREDE.', turmas: 0 };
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
      ? ''
      : '';
    return { success: false, error: 'Erro ao reabrir a período. Tente novamente.', turmas: 0 };
  }

  return { success: true, error: null, turmas: (data ?? []).length };
}
