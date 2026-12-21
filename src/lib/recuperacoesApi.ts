// recuperacoesApi.ts — Etapa 4 (SIREDE): consulta/histórico de recuperações.
// Secretaria acompanha e valida; lançamento é do SIDEGE. Não recalcula nota
// oficial nem usa recuperacao_paralela. Recuperação final só pela flag
// recuperacao_final=true da divisão, nunca pelo nome.
// A tabela recuperacoes é fechada (RLS sem policy): a consulta passa pela
// Edge Function registrar-recuperacao-final (ação "consultar"), que valida
// sessão, papel e escola no servidor. Erro de consulta continua erro —
// nunca é tratado como "nenhuma pendente".
import { getSupabaseClient, isSupabaseReady } from './supabase';

export interface Recuperacao {
  id: string; alunoId: string; turmaDisciplinaId: string; divisaoId: string | null;
  tipo: 'divisao' | 'anual'; notaOriginal: number | null; notaRecuperacao: number | null;
  notaConsiderada: number | null; origem: string; justificativa: string | null;
  situacao: string; criadoEm: string | null;
}

function mapear(r: any): Recuperacao {
  return {
    id: String(r.id), alunoId: String(r.aluno_id), turmaDisciplinaId: String(r.turma_disciplina_id ?? ''),
    divisaoId: r.divisao_id ?? null, tipo: r.tipo,
    notaOriginal: r.nota_original ?? null, notaRecuperacao: r.nota_recuperacao ?? null,
    notaConsiderada: r.nota_considerada ?? null, origem: r.origem,
    justificativa: r.justificativa ?? null, situacao: r.situacao, criadoEm: r.criado_em ?? null,
  };
}

async function consultar(body: Record<string, unknown>): Promise<{ data: Recuperacao[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: [], error: 'Sistema indisponível no momento. Tente novamente.' };
  const { data: sessao } = await client.auth.getSession();
  if (!sessao?.session) {
    return { data: [], error: 'Sessão não estabelecida. Entre de novo pelo SIGEIA-AUTH e tente outra vez.' };
  }
  const { data, error } = await client.functions.invoke('registrar-recuperacao-final', {
    body: { acao: 'consultar', ...body },
  });
  if (error || !data?.ok) {
    return { data: [], error: data?.erro || 'Erro ao consultar recuperações. Tente novamente.' };
  }
  return { data: (data.recuperacoes ?? []).map(mapear), error: null };
}

export async function fetchRecuperacoes(params: {
  turmaDisciplinaIds: string[]; divisaoId?: string; tipo?: 'divisao' | 'anual';
}): Promise<{ data: Recuperacao[]; error: string | null }> {
  if (!params.turmaDisciplinaIds.length) return { data: [], error: null };
  return consultar({
    turma_disciplina_ids: params.turmaDisciplinaIds,
    divisao_id: params.divisaoId ?? null,
    tipo: params.tipo ?? null,
  });
}

/** Pendentes para encerramento: recuperação não concluída bloqueia. */
export function recuperacoesPendentes(lista: Recuperacao[]): Recuperacao[] {
  return lista.filter((r) => r.situacao !== 'concluida' && r.situacao !== 'cancelada');
}

export async function fetchRecuperacoesRecentes(limite = 200): Promise<{ data: Recuperacao[]; error: string | null }> {
  return consultar({ limite });
}
