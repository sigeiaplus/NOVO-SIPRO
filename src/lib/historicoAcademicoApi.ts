// historicoAcademicoApi.ts — Etapa 10 (SIREDE+): histórico por ano letivo a
// partir das fontes oficiais, sem recalcular nem alterar registros antigos.
// Ausência de dado não vira zero; sem divisao_id não é preenchido.
import { getSupabaseClient, isSupabaseReady } from './supabase';
export interface AnoHistorico { anoLetivo:number; escolaId:string|null;
  turmaId:string|null; situacaoSL:'ATIVA'|'ENCERRADA'; }
export async function fetchAnosHistorico(alunoId:string)
  :Promise<{data:AnoHistorico[];error:string|null}>{
  const client=getSupabaseClient();
  if(!client||!isSupabaseReady())return{data:[],error:'Sistema indisponível no momento. Tente novamente.'};
  const {data,error}=await client.from('matriculas')
    .select('ano_letivo,escola_id,turma_id,situacao').eq('aluno_id',alunoId)
    .order('ano_letivo',{ascending:true});
  if(error)return{data:[],error:'Erro ao consultar histórico. Tente novamente.'};
  return{data:(data??[]).map((r:any)=>({anoLetivo:Number(r.ano_letivo),
    escolaId:r.escola_id??null,turmaId:r.turma_id??null,
    situacaoSL:/encerr|conclu|transfer/i.test(String(r.situacao||''))?'ENCERRADA':'ATIVA'})),error:null};
}
