import { garantirSessaoAuth, getSupabaseClient, isSupabaseReady } from './supabase';

export interface PendenciaAnoLetivo {
  id: string;
  tipo: string;
  componente_curricular: string;
  pendencia: string;
  titulo: string;
  detalhe: string;
  quantidade: number;
  acao_view: string;
  acao_label: string;
  acao_rotulo: string;
  turma_id: string | null;
  turma_nome: string | null;
  aluno_id: string | null;
  aluno_nome: string | null;
  disciplina_id: string | null;
  disciplina_nome: string | null;
  turma_disciplina_id: string | null;
  divisao_id: string | null;
  divisao_nome: string | null;
}

export interface PeriodoAnoLetivo {
  id: string;
  nome: string;
  /** Ano letivo único (coluna antiga ano_administrativo no banco). */
  ano_letivo: number;
  ano_administrativo?: number;
  data_inicial: string | null;
  data_final: string | null;
  situacao: string | null;
}

export interface StatusAnoLetivo {
  periodos: PeriodoAnoLetivo[];
  encerrados: { periodo_letivo_id: string; ano_letivo: number; encerrado_em: string; temporariamente_aberto?: boolean }[];
  ano_bloqueado: number | null;
  periodo: {
    id: string; nome: string; ano: number; ano_letivo?: number;
    data_inicial: string | null; data_final: string | null; situacao: string | null;
  } | null;
  encerrado: boolean;
  encerrado_em: string | null;
  temporariamente_aberto?: boolean;
  reabertura_atual?: ReaberturaAnoLetivo | null;
  historico_reaberturas?: ReaberturaAnoLetivo[];
  pode_fechar_novamente?: boolean;
  pode_encerrar: boolean;
  pendencias: PendenciaAnoLetivo[];
  resumo: {
    turmas: number;
    turmas_fechadas: number;
    alunos: number;
    alunos_encerrados: number;
    divisoes: number;
    fechamentos_total: number;
    fechamentos_fechados: number;
    fechamentos_abertos: number;
    pendencias_total: number;
  };
  divisoes_fechadas_agora?: number;
  ja_encerrado?: boolean;
}

export interface ReaberturaAnoLetivo {
  id: string;
  justificativa: string;
  aberto_por_nome: string | null;
  aberto_por_papel: string | null;
  aberto_em: string;
  fechado_por_nome: string | null;
  fechado_por_papel: string | null;
  fechado_em: string | null;
}

async function chamar(body: Record<string, unknown>): Promise<{ data: StatusAnoLetivo | null; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { data: null, error: 'Sistema indisponível no momento. Tente novamente.' };
  }
  const sessao = await garantirSessaoAuth();
  if (!sessao) {
    return { data: null, error: 'Sessão não estabelecida. Entre de novo pelo SIGEIA-AUTH e tente outra vez.' };
  }
  const { data, error } = await client.functions.invoke('encerrar-ano-letivo', { body });
  if (error || !data?.ok) {
    // Corpo do erro pode trazer período real e motivo exato: aproveita os
    // dois, em vez de a tela cair em "Nenhum período cadastrado".
    let corpo: any = data ?? null;
    if (!corpo?.erro && error) {
      try { corpo = await (error as any).context?.json?.(); } catch {}
    }
    return {
      data: corpo?.periodos ? (corpo as StatusAnoLetivo) : null,
      error: corpo?.erro || corpo?.message || 'Não foi possível conferir o ano letivo agora.',
    };
  }
  return { data: data as StatusAnoLetivo, error: null };
}

// Cache curto por escola/período e uma conferência por vez: voltar à tela
// ou trocar de aba não reconsulta tudo; "Atualizar conferência" força.
const CACHE_MS = 30_000;
const cacheStatus = new Map<string, { em: number; res: { data: StatusAnoLetivo | null; error: string | null } }>();
const cacheAnos = new Map<string, { em: number; res: Awaited<ReturnType<typeof buscarAnosLetivos>> }>();
const anosEmAndamento = new Map<string, Promise<Awaited<ReturnType<typeof buscarAnosLetivos>>>>();

const emAndamento = new Map<string, Promise<{ data: StatusAnoLetivo | null; error: string | null }>>();

export function fetchStatusAnoLetivo(escolaId: string, periodoId?: string, forcar = false) {
  const chave = `${escolaId}|${periodoId ?? ''}`;
  const guardado = cacheStatus.get(chave);
  if (!forcar && guardado && Date.now() - guardado.em < CACHE_MS) {
    return Promise.resolve(guardado.res);
  }
  const andando = emAndamento.get(chave);
  if (!forcar && andando) return andando;
  const promessa = chamar({ acao: 'status', escola_id: escolaId, periodo_letivo_id: periodoId ?? '' })
    .then((res) => {
      if (!res.error && res.data) cacheStatus.set(chave, { em: Date.now(), res });
      return res;
    })
    .finally(() => { emAndamento.delete(chave); });
  emAndamento.set(chave, promessa);
  return promessa;
}

export async function encerrarAnoLetivo(escolaId: string, periodoId: string) {
  const res = await chamar({ acao: 'encerrar', escola_id: escolaId, periodo_letivo_id: periodoId });
  cacheStatus.clear();
  cacheSituacao.clear();
  cacheAnos.clear();
  return res;
}

export async function reabrirAnoLetivoTemporariamente(
  escolaId: string, periodoId: string, justificativa: string,
) {
  const res = await chamar({
    acao: 'reabrir_temporariamente', escola_id: escolaId,
    periodo_letivo_id: periodoId, justificativa,
  });
  cacheStatus.clear(); cacheSituacao.clear();
  cacheAnos.clear();
  return res;
}

export async function fecharAnoLetivoNovamente(escolaId: string, periodoId: string) {
  const res = await chamar({
    acao: 'fechar_novamente', escola_id: escolaId, periodo_letivo_id: periodoId,
  });
  cacheStatus.clear(); cacheSituacao.clear();
  cacheAnos.clear();
  return res;
}

/** Situação para a trava de somente consulta do App. Erro não trava a tela. */
const cacheSituacao = new Map<string, { em: number; ano: number | null }>();
export async function fetchAnoBloqueado(escolaId: string): Promise<number | null> {
  const guardado = cacheSituacao.get(escolaId);
  if (guardado && Date.now() - guardado.em < 60_000) return guardado.ano;
  const res = await chamar({ acao: 'situacao', escola_id: escolaId });
  const ano = res.data?.ano_bloqueado ?? null;
  if (!res.error) cacheSituacao.set(escolaId, { em: Date.now(), ano });
  return ano;
}


/** Períodos + encerrados da escola, para o filtro global de Ano letivo. */
/** Anos da escola com cache curto e uma consulta por vez: trocar de
 *  tela/aba não reconsulta; encerrar/reabrir limpa o cache. */
export function fetchAnosLetivos(escolaId: string) {
  const guardado = cacheAnos.get(escolaId);
  if (guardado && Date.now() - guardado.em < 60_000) return Promise.resolve(guardado.res);
  const andando = anosEmAndamento.get(escolaId);
  if (andando) return andando;
  const promessa = buscarAnosLetivos(escolaId)
    .then((res) => {
      if (!res.error) cacheAnos.set(escolaId, { em: Date.now(), res });
      return res;
    })
    .finally(() => { anosEmAndamento.delete(escolaId); });
  anosEmAndamento.set(escolaId, promessa);
  return promessa;
}

async function buscarAnosLetivos(escolaId: string): Promise<{
  periodos: PeriodoAnoLetivo[];
  encerrados: StatusAnoLetivo['encerrados'];
  anoBloqueado: number | null;
  error: string | null;
}> {
  const res = await chamar({ acao: 'situacao', escola_id: escolaId });
  const encerrados = res.data?.encerrados ?? [];
  const encerradosIds = new Set(encerrados
    .filter((e) => !e.temporariamente_aberto)
    .map((e) => String(e.periodo_letivo_id)));
  const abertosIds = new Set(encerrados
    .filter((e) => e.temporariamente_aberto)
    .map((e) => String(e.periodo_letivo_id)));
  const periodos = (res.data?.periodos ?? []).map((p) => ({
    ...p,
    ano_letivo: Number(p.ano_letivo ?? p.ano_administrativo),
    // Encerrado é a situação do ano depois do encerramento geral,
    // mesmo se a coluna antiga ainda disser Ativo.
    situacao: abertosIds.has(String(p.id)) ? 'Temporariamente aberto' : encerradosIds.has(String(p.id)) ? 'Encerrado' : p.situacao,
  }));
  return {
    periodos,
    encerrados,
    anoBloqueado: res.data?.ano_bloqueado ?? null,
    error: res.error,
  };
}
