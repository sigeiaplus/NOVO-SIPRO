// frequenciaApi.ts — Etapa 6 (SIREDE+): mesma fórmula do SIDED.
// Só aulas lecionadas com chamada válida; ausência não é falta; mínimo
// configurável por rede/ano, sem valor padrão. Reclassificação é decisão
// administrativa separada, sem alterar chamadas/faltas originais.
import { getSupabaseClient, isSupabaseReady } from './supabase';
export interface Frequencia { total:number; presencas:number; faltas:number;
  percentual:number|null; minimo:number|null; situacao:'regular'|'abaixo_do_minimo'|'sem_dados'|'sem_configuracao';
  pendencias:{duplicadas:number; invalidas:number; aulasSemChamada:number}; }
export function calcularFrequencia(params:{chamadas:{aulaId:string;alunoId:string;presente:boolean|null}[];
  aulasLecionadas:string[]; minimo:number|null}):Frequencia{
  const minimo=params.minimo;
  const lecionadas=new Set(params.aulasLecionadas.map(String));
  const vistos=new Set<string>(); let presencas=0,faltas=0,duplicadas=0,invalidas=0;
  for(const c of params.chamadas){
    if(!lecionadas.has(String(c.aulaId))){invalidas++;continue;}
    const k=c.aulaId+'|'+c.alunoId;
    if(vistos.has(k)){duplicadas++;continue;}
    vistos.add(k);
    if(c.presente===true)presencas++; else if(c.presente===false)faltas++; else invalidas++;
  }
  const total=presencas+faltas;
  const percentual=total?Number((presencas/total*100).toFixed(2)):null;
  return {total,presencas,faltas,percentual,minimo,
    situacao:minimo===null||!Number.isFinite(minimo)?'sem_configuracao':percentual===null?'sem_dados':(percentual>=minimo?'regular':'abaixo_do_minimo'),
    pendencias:{duplicadas,invalidas,
      aulasSemChamada:[...lecionadas].filter(a=>![...vistos].some(k=>k.startsWith(a+'|'))).length}};
}

/** Frequência real da turma/período: aulas `lecionada` + chamadas.
 *  Chave do mapa: `${alunoId}_${turmaDisciplinaId}`. Sem mínimo configurado
 *  o percentual é exibido, mas a situação fica `sem_configuracao`. */
export async function fetchFrequenciaTurma(params:{
  turmaId:string; turmaDisciplinaIds:string[]; divisaoId:string; minimo:number|null;
}):Promise<{data:Record<string,Frequencia>;error:string|null}>{
  const client=getSupabaseClient();
  if(!client||!isSupabaseReady())return{data:{},error:'Sistema indisponível no momento. Tente novamente.'};
  if(!params.turmaDisciplinaIds.length)return{data:{},error:null};
  const {data:aulas,error:erroAulas}=await client.from('aulas')
    .select('id,turma_disciplina_id,status,divisao_id')
    .eq('turma_id',params.turmaId).eq('status','lecionada')
    .eq('divisao_id',params.divisaoId)
    .in('turma_disciplina_id',params.turmaDisciplinaIds);
  if(erroAulas)return{data:{},error:'Erro ao consultar aulas para frequência.'};
  const aulaIds=(aulas??[]).map((a:any)=>String(a.id));
  if(!aulaIds.length)return{data:{},error:null};
  const lotes:number[]=[];for(let i=0;i<aulaIds.length;i+=200)lotes.push(i);
  const partes=await Promise.all(lotes.map(async(i)=>{
    const {data,error}=await client.from('chamadas')
      .select('aula_id,aluno_id,presente').in('aula_id',aulaIds.slice(i,i+200)).range(0,9999);
    if(error)throw new Error('chamadas');
    return data??[];
  })).catch(()=>null);
  if(!partes)return{data:{},error:'Erro ao consultar chamadas para frequência.'};
  const chamadas:any[]=partes.flat();
  const tdPorAula=new Map((aulas??[]).map((a:any)=>[String(a.id),String(a.turma_disciplina_id)]));
  const aulasPorTd=new Map<string,string[]>();
  for(const a of aulas??[]){
    const td=String((a as any).turma_disciplina_id);
    aulasPorTd.set(td,[...(aulasPorTd.get(td)??[]),String((a as any).id)]);
  }
  const porChave=new Map<string,{aulaId:string;alunoId:string;presente:boolean|null}[]>();
  for(const c of chamadas){
    const td=tdPorAula.get(String(c.aula_id)); if(!td)continue;
    const k=`${c.aluno_id}_${td}`;
    porChave.set(k,[...(porChave.get(k)??[]),
      {aulaId:String(c.aula_id),alunoId:String(c.aluno_id),presente:c.presente??null}]);
  }
  const data:Record<string,Frequencia>={};
  for(const [k,lista] of porChave){
    const td=k.split('_').slice(1).join('_');
    data[k]=calcularFrequencia({chamadas:lista,
      aulasLecionadas:aulasPorTd.get(td)??[],minimo:params.minimo});
  }
  return{data,error:null};
}
