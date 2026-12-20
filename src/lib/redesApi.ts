// redesApi.ts — Etapa 8 (SIREDE+): redes de ensino e vínculo manual de
// escolas. Nenhuma escola é associada automaticamente; escola sem rede é
// pendência de associação. Rede com escolas não é excluída sem transferência.
import { getSupabaseClient, isSupabaseReady } from './supabase';
export interface RedeEnsino { id:string; nome:string; descricao:string|null;
  ativa:boolean; criadoEm:string|null; }
export async function fetchRedes():Promise<{data:RedeEnsino[];error:string|null}>{
  const client=getSupabaseClient();
  if(!client||!isSupabaseReady())return{data:[],error:'Sistema indisponível no momento. Tente novamente.'};
  const {data,error}=await client.from('redes_ensino').select('*').order('nome');
  if(error)return{data:[],error:'Erro ao consultar redes. Tente novamente.'};
  return{data:(data??[]).map((r:any)=>({id:String(r.id),nome:r.nome,
    descricao:r.descricao??null,ativa:r.ativa!==false,criadoEm:r.criado_em??null})),error:null};
}
export function escolasSemRede<T extends {redeId?:string|null}>(escolas:T[]):T[]{
  return escolas.filter(e=>!e.redeId);
}
export function podeExcluirRede(escolasVinculadas:number):boolean{
  return escolasVinculadas===0;
}
