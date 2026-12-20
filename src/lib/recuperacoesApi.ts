// recuperacoesApi.ts — Etapa 4 (SIREDE+): consulta/histórico de recuperações.
// Secretaria acompanha e valida; lançamento é do SIDED. Não recalcula nota
// oficial nem usa recuperacao_paralela. Recuperação final só pela flag
// recuperacao_final=true da divisão, nunca pelo nome.
import { getSupabaseClient, isSupabaseReady } from './supabase';

export interface Recuperacao {
  id: string; alunoId: string; turmaDisciplinaId: string; divisaoId: string | null;
  tipo: 'divisao' | 'anual'; notaOriginal: number | null; notaRecuperacao: number | null;
  notaConsiderada: number | null; origem: string; justificativa: string | null;
  situacao: string; criadoEm: string | null;
}

export async function fetchRecuperacoes(params: {
  turmaDisciplinaIds: string[]; divisaoId?: string; tipo?: 'divisao' | 'anual';
}): Promise<{ data: Recuperacao[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: [], error: 'Sistema indisponível no momento. Tente novamente.' };
  if (!params.turmaDisciplinaIds.length) return { data: [], error: null };
  let q = client.from('recuperacoes').select('*').in('turma_disciplina_id', params.turmaDisciplinaIds);
  if (params.divisaoId) q = q.eq('divisao_id', params.divisaoId);
  if (params.tipo) q = q.eq('tipo', params.tipo);
  const { data, error } = await q.order('criado_em', { ascending: true });
  if (error) return { data: [], error: 'Erro ao consultar recuperações. Tente novamente.' };
  return {
    data: (data ?? []).map((r: any) => ({
      id: String(r.id), alunoId: String(r.aluno_id), turmaDisciplinaId: String(r.turma_disciplina_id),
      divisaoId: r.divisao_id ?? null, tipo: r.tipo,
      notaOriginal: r.nota_original ?? null, notaRecuperacao: r.nota_recuperacao ?? null,
      notaConsiderada: r.nota_considerada ?? null, origem: r.origem,
      justificativa: r.justificativa ?? null, situacao: r.situacao, criadoEm: r.criado_em ?? null,
    })),
    error: null,
  };
}

/** Pendentes para encerramento: recuperação não concluída bloqueia. */
export function recuperacoesPendentes(lista: Recuperacao[]): Recuperacao[] {
  return lista.filter((r) => r.situacao !== 'concluida' && r.situacao !== 'cancelada');
}

export async function fetchRecuperacoesRecentes(limite=200):Promise<{data:Recuperacao[];error:string|null}>{
  const client=getSupabaseClient();
  if(!client||!isSupabaseReady())return{data:[],error:'Sistema indisponível no momento.'};
  const {data,error}=await client.from('recuperacoes').select('*').order('criado_em',{ascending:false}).limit(limite);
  if(error)return{data:[],error:'Erro ao consultar recuperações.'};
  return{data:(data??[]).map((r:any)=>({id:String(r.id),alunoId:String(r.aluno_id),turmaDisciplinaId:String(r.turma_disciplina_id??''),divisaoId:r.divisao_id??null,tipo:r.tipo,notaOriginal:r.nota_original??null,notaRecuperacao:r.nota_recuperacao??null,notaConsiderada:r.nota_considerada??null,origem:r.origem,justificativa:r.justificativa??null,situacao:r.situacao,criadoEm:r.criado_em??null})),error:null};
}
