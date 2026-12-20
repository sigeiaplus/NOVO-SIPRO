// configuracoesApi.ts — Etapa 9 (SIREDE+): serviço único de configuração
// por rede+ano (média, frequência, recuperação, progressão). Sem configuração
// válida não inventa valor; duplicar ano não altera o anterior nem histórico.
import { getSupabaseClient, isSupabaseReady } from './supabase';
export interface ConfiguracaoRede { id:string; redeId:string; anoLetivo:number;
  mediaMinima:number|null; frequenciaMinima:number|null;
  criteriosRecuperacao:unknown; criteriosAprovacao:unknown;
  progressaoDependencia:boolean; maxDisciplinasDependencia:number|null; versao:number;
  recuperacaoAnual:boolean; reclassificacaoFrequencia:boolean; }
export async function fetchConfiguracao(redeId:string,anoLetivo:number)
  :Promise<{data:ConfiguracaoRede|null;error:string|null}>{
  const client=getSupabaseClient();
  if(!client||!isSupabaseReady())return{data:null,error:'Sistema indisponível no momento. Tente novamente.'};
  const {data,error}=await client.from('configuracoes_rede').select('*')
    .eq('rede_id',redeId).eq('ano_letivo',anoLetivo).maybeSingle();
  if(error)return{data:null,error:'Erro ao consultar configuração. Tente novamente.'};
  if(!data)return{data:null,error:'Configuração ausente para a rede e o ano letivo.'};
  const r:any=data;
  return{data:{id:String(r.id),redeId:String(r.rede_id),anoLetivo:Number(r.ano_letivo),
    mediaMinima:r.media_minima??null,frequenciaMinima:r.frequencia_minima??null,
    criteriosRecuperacao:r.criterios_recuperacao??null,criteriosAprovacao:r.criterios_aprovacao??null,
    progressaoDependencia:r.progressao_dependencia===true,
    maxDisciplinasDependencia:r.max_disciplinas_dependencia??null,versao:Number(r.versao??1),
    recuperacaoAnual:r.recuperacao_anual===true,reclassificacaoFrequencia:r.reclassificacao_frequencia===true},error:null};
}

export function configuracaoValida(c:ConfiguracaoRede|null):boolean{
  return !!c&&c.mediaMinima!==null&&Number.isFinite(c.mediaMinima)&&c.frequenciaMinima!==null&&Number.isFinite(c.frequenciaMinima);
}
export async function salvarConfiguracao(p:{redeId:string;anoLetivo:number;mediaMinima:number;frequenciaMinima:number;recuperacaoAnual:boolean;reclassificacaoFrequencia:boolean;progressaoDependencia:boolean;maxDisciplinasDependencia:number|null}):Promise<{error:string|null}>{
  const client=getSupabaseClient();
  if(!client||!isSupabaseReady())return{error:'Sistema indisponível no momento.'};
  if(!p.redeId||!Number.isInteger(p.anoLetivo))return{error:'Selecione rede e ano letivo.'};
  if(!Number.isFinite(p.mediaMinima)||p.mediaMinima<0||p.mediaMinima>100)return{error:'Informe a média mínima entre 0 e 100.'};
  if(!Number.isFinite(p.frequenciaMinima)||p.frequenciaMinima<0||p.frequenciaMinima>100)return{error:'Informe a frequência mínima entre 0 e 100.'};
  const atual=await fetchConfiguracao(p.redeId,p.anoLetivo);
  const row={rede_id:p.redeId,ano_letivo:p.anoLetivo,media_minima:p.mediaMinima,frequencia_minima:p.frequenciaMinima,recuperacao_anual:p.recuperacaoAnual,reclassificacao_frequencia:p.reclassificacaoFrequencia,progressao_dependencia:p.progressaoDependencia,max_disciplinas_dependencia:p.maxDisciplinasDependencia};
  const {error}=atual.data?await client.from('configuracoes_rede').update({...row,versao:atual.data.versao+1}).eq('id',atual.data.id):await client.from('configuracoes_rede').insert(row);
  return{error:error?'Não foi possível salvar a configuração. Verifique permissão e tente novamente.':null};
}
export async function duplicarConfiguracao(redeId:string,anoOrigem:number,anoDestino:number):Promise<{error:string|null}>{
  const origem=await fetchConfiguracao(redeId,anoOrigem);
  if(!origem.data||!configuracaoValida(origem.data))return{error:'Configuração de origem ausente ou incompleta.'};
  const destino=await fetchConfiguracao(redeId,anoDestino);
  if(destino.data)return{error:'Já existe configuração para o ano de destino; nada foi sobrescrito.'};
  return salvarConfiguracao({redeId,anoLetivo:anoDestino,mediaMinima:origem.data.mediaMinima!,frequenciaMinima:origem.data.frequenciaMinima!,recuperacaoAnual:origem.data.recuperacaoAnual,reclassificacaoFrequencia:origem.data.reclassificacaoFrequencia,progressaoDependencia:origem.data.progressaoDependencia,maxDisciplinasDependencia:origem.data.maxDisciplinasDependencia});
}

/** Configuração da escola via vínculo manual escola→rede. Escola sem rede
 *  ou sem configuração do ano = pendência explícita, sem valor inventado. */
export async function fetchConfiguracaoParaEscola(escolaId:string,anoLetivo:number)
  :Promise<{data:ConfiguracaoRede|null;redeId:string|null;error:string|null}>{
  const client=getSupabaseClient();
  if(!client||!isSupabaseReady())return{data:null,redeId:null,error:'Sistema indisponível no momento. Tente novamente.'};
  const {data:escola,error}=await client.from('escolas').select('rede_id').eq('id',escolaId).maybeSingle();
  if(error)return{data:null,redeId:null,error:'Erro ao consultar o vínculo da escola com a rede.'};
  const redeId=(escola as any)?.rede_id??null;
  if(!redeId)return{data:null,redeId:null,error:'Escola sem rede vinculada: média e frequência pendentes de configuração.'};
  const cfg=await fetchConfiguracao(String(redeId),anoLetivo);
  return{data:cfg.data,redeId:String(redeId),error:cfg.error};
}
