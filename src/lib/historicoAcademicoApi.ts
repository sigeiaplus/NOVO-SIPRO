// historicoAcademicoApi.ts — Etapa 10 (SIREDE+): histórico por ano letivo a
// partir das fontes oficiais, sem recalcular nem alterar registros antigos.
// Schema real conferido em 2026-12-20: NÃO existe tabela `matriculas`;
// vínculo atual está em `alunos` (periodo_letivo/escola_id/turma_id/
// situacao_final), encerramentos em `encerramentos_ano_letivo` e auditoria
// em `historico_academico_auditoria`. Ausência de dado não vira zero.
import { getSupabaseClient, isSupabaseReady } from './supabase';
export interface AnoHistorico { anoLetivo:number|null; escolaId:string|null;
  turmaId:string|null; situacaoSL:'ATIVA'|'ENCERRADA'; situacaoFinal:string|null; }
export interface RegistroAuditoriaHistorico { id:string; anoLetivo:number|null;
  entidade:string|null; campo:string|null; criadoEm:string|null; }
const indisponivel='Sistema indisponível no momento. Tente novamente.';
export async function fetchAnosHistorico(alunoId:string)
  :Promise<{data:AnoHistorico[];error:string|null}>{
  const client=getSupabaseClient();
  if(!client||!isSupabaseReady())return{data:[],error:indisponivel};
  const [aluno,encerramentos]=await Promise.all([
    client.from('alunos').select('periodo_letivo,escola_id,turma_id,situacao_final')
      .eq('id',alunoId).maybeSingle(),
    client.from('encerramentos_ano_letivo')
      .select('ano_letivo,escola_id,turma_id,situacao_final')
      .eq('aluno_id',alunoId).order('ano_letivo',{ascending:true}),
  ]);
  if(aluno.error&&encerramentos.error)
    return{data:[],error:'Erro ao consultar histórico. Tente novamente.'};
  const anos:AnoHistorico[]=(encerramentos.data??[]).map((r:any)=>({
    anoLetivo:r.ano_letivo==null?null:Number(r.ano_letivo),
    escolaId:r.escola_id??null,turmaId:r.turma_id??null,
    situacaoSL:'ENCERRADA',situacaoFinal:r.situacao_final??null}));
  const atual:any=aluno.data;
  if(atual&&!anos.some(a=>a.anoLetivo===Number(atual.periodo_letivo))){
    anos.push({anoLetivo:atual.periodo_letivo==null?null:Number(atual.periodo_letivo),
      escolaId:atual.escola_id??null,turmaId:atual.turma_id??null,
      situacaoSL:/encerr|conclu|transfer/i.test(String(atual.situacao_final||''))
        ?'ENCERRADA':'ATIVA',
      situacaoFinal:atual.situacao_final??null});
  }
  anos.sort((a,b)=>(a.anoLetivo??0)-(b.anoLetivo??0));
  return{data:anos,error:aluno.error||encerramentos.error
    ?'Parte do histórico não pôde ser consultada.':null};
}
export async function fetchAuditoriaHistorico(alunoId:string)
  :Promise<{data:RegistroAuditoriaHistorico[];error:string|null}>{
  const client=getSupabaseClient();
  if(!client||!isSupabaseReady())return{data:[],error:indisponivel};
  const {data,error}=await client.from('historico_academico_auditoria')
    .select('id,ano_letivo,entidade,campo,criado_em').eq('aluno_id',alunoId)
    .order('criado_em',{ascending:false}).limit(100);
  if(error)return{data:[],error:'Histórico de auditoria indisponível (permissão de leitura pendente).'};
  return{data:(data??[]).map((r:any)=>({id:String(r.id),
    anoLetivo:r.ano_letivo==null?null:Number(r.ano_letivo),
    entidade:r.entidade??null,campo:r.campo??null,criadoEm:r.criado_em??null})),error:null};
}
