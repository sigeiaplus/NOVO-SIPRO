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
  ano_administrativo: number;
  data_inicial: string | null;
  data_final: string | null;
  situacao: string | null;
}

export interface StatusAnoLetivo {
  periodos: PeriodoAnoLetivo[];
  encerrados: { periodo_letivo_id: string; ano_letivo: number; encerrado_em: string }[];
  ano_bloqueado: number | null;
  periodo: {
    id: string; nome: string; ano: number;
    data_inicial: string | null; data_final: string | null; situacao: string | null;
  } | null;
  encerrado: boolean;
  encerrado_em: string | null;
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
    let erroCorpo: string | null = data?.erro ?? null;
    if (!erroCorpo && error) {
      try {
        const corpo = await (error as any).context?.json?.();
        erroCorpo = corpo?.erro || corpo?.message || null;
      } catch {}
    }
    return { data: null, error: erroCorpo || 'Não foi possível conferir o ano letivo agora.' };
  }
  return { data: data as StatusAnoLetivo, error: null };
}

export function fetchStatusAnoLetivo(escolaId: string, periodoId?: string) {
  return chamar({ acao: 'status', escola_id: escolaId, periodo_letivo_id: periodoId ?? '' });
}

export function encerrarAnoLetivo(escolaId: string, periodoId: string) {
  return chamar({ acao: 'encerrar', escola_id: escolaId, periodo_letivo_id: periodoId });
}

/** Situação para a trava de somente consulta do App. Erro não trava a tela. */
export async function fetchAnoBloqueado(escolaId: string): Promise<number | null> {
  const res = await chamar({ acao: 'situacao', escola_id: escolaId });
  return res.data?.ano_bloqueado ?? null;
}
