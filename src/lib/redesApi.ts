// redesApi.ts — Etapa 8 (SIREDE+): redes de ensino e vínculo manual de
// escolas. Nenhuma escola é associada automaticamente; escola sem rede é
// pendência de associação. Rede com escolas não é excluída sem transferência.
import { getSupabaseClient, isSupabaseReady } from './supabase';
export interface RedeEnsino { id:string; nome:string; descricao:string|null; sigla:string|null;
  ativa:boolean; criadoEm:string|null; }
export async function fetchRedes():Promise<{data:RedeEnsino[];error:string|null}>{
  const client=getSupabaseClient();
  if(!client||!isSupabaseReady())return{data:[],error:'Sistema indisponível no momento. Tente novamente.'};
  const {data,error}=await client.from('redes_ensino').select('*').order('nome');
  if(error)return{data:[],error:'Erro ao consultar redes. Tente novamente.'};
  return{data:(data??[]).map((r:any)=>({id:String(r.id),nome:r.nome,
    descricao:null, // coluna descricao não existe em redes_ensinosigla:r.sigla??null,ativa:r.ativa!==false,criadoEm:r.criado_em??null})),error:null};
}
export function escolasSemRede<T extends {redeId?:string|null}>(escolas:T[]):T[]{
  return escolas.filter(e=>!e.redeId);
}
export function podeExcluirRede(escolasVinculadas:number):boolean{
  return escolasVinculadas===0;
}

export interface EscolaVinculo { id:string; nome:string; redeId:string|null; }
export async function criarRede(nome:string,sigla:string):Promise<{error:string|null}>{
  const client=getSupabaseClient();
  if(!client||!isSupabaseReady())return{error:'Sistema indisponível no momento.'};
  if(!nome.trim())return{error:'Informe o nome da rede.'};
  const {error}=await client.from('redes_ensino').insert({nome:nome.trim(),sigla:sigla.trim()||null,ativa:true});
  return{error:error?'Não foi possível cadastrar a rede. Verifique permissão e tente novamente.':null};
}
export async function fetchEscolasVinculo():Promise<{data:EscolaVinculo[];error:string|null}>{
  const client=getSupabaseClient();
  if(!client||!isSupabaseReady())return{data:[],error:'Sistema indisponível no momento.'};
  const {data,error}=await client.from('escolas').select('id,nome,rede_id').order('nome');
  if(error)return{data:[],error:'Erro ao consultar escolas.'};
  return{data:(data??[]).map((r:any)=>({id:String(r.id),nome:r.nome,redeId:r.rede_id??null})),error:null};
}
export async function vincularEscolaRede(escolaId:string,redeId:string|null):Promise<{error:string|null}>{
  const client=getSupabaseClient();
  if(!client||!isSupabaseReady())return{error:'Sistema indisponível no momento.'};
  const {error}=await client.from('escolas').update({rede_id:redeId}).eq('id',escolaId);
  return{error:error?'Não foi possível vincular a escola. Verifique permissão e tente novamente.':null};
}
