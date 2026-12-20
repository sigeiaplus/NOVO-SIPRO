// configuracoesApi.ts — Etapa 9 (SIREDE+): serviço único de configuração
// por rede+ano (média, frequência, recuperação, progressão). Sem configuração
// válida não inventa valor; duplicar ano não altera o anterior nem histórico.
import { getSupabaseClient, isSupabaseReady } from './supabase';
export interface ConfiguracaoRede { id:string; redeId:string; anoLetivo:number;
  mediaMinima:number|null; frequenciaMinima:number|null;
  criteriosRecuperacao:unknown; criteriosAprovacao:unknown;
  progressaoDependencia:boolean; maxDisciplinasDependencia:number|null; versao:number; }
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
    maxDisciplinasDependencia:r.max_disciplinas_dependencia??null,versao:Number(r.versao??1)},error:null};
}
