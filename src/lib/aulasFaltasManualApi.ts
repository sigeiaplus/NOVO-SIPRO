// Aulas manuais (Avaliação/Frequência) e faltas pendentes até o fechamento.
// Pendência fica no servidor (tabela faltas_pendentes fechada, via Edge
// Function faltas-pendentes) e aparece em qualquer aparelho; só vira chamada
// quando a período fecha (aqui ou, se o professor fechou no SIDEGE, na
// próxima abertura do SIREDE vendo o fechamento). Pendência antiga deste
// aparelho é migrada para o servidor ao abrir a turma/período. Cruzamento:
// falta já gravada pelo SIDEGE é preservada e soma; nada é duplicado.
import { garantirSessaoAuth, getSupabaseClient, isSupabaseReady } from './supabase';
import { atribuirDivisaoPorData, DivisaoAcademica } from './siproGridApi';
import { fetchAulasDaTurmaDisciplina, atualizarAula } from './horariosAulasApi';
import { fetchDistribuicaoDaDisciplina, gerarAulasPelaDistribuicao, listarDatasSugeridas } from './geracaoAulasSemanalApi';
import { aulaEstaDada, dataLocalISO, fetchSituacaoAulasDivisao, marcarAulasDadas, somarDias } from './registroAulasApi';
import { fetchAlunosEncerradosDasTurmaDisciplinas } from './encerradosApi';

export interface AulaDetalhe { id:string; data:string|null; nome:string|null; descricao:string|null; status:string|null; dada:boolean }
export async function fetchAulasDetalheDivisao(tdId:string, divisao:DivisaoAcademica){
  const res=await fetchAulasDaTurmaDisciplina(tdId);
  if(res.error) return {data:[] as AulaDetalhe[],error:res.error};
  const data=res.data.filter(a=>{const d=atribuirDivisaoPorData({divisao_id:a.divisaoId,data:a.data},[divisao]);return d?.id===divisao.id;})
    .map(a=>({id:a.id,data:a.data,nome:a.nome,descricao:a.descricao,status:a.status,dada:aulaEstaDada(a.status)}))
    .sort((a,b)=>String(a.data||'').localeCompare(String(b.data||'')));
  return {data,error:null};
}

export async function criarAjustarAulasManual(p:{
  turmaId:string; turmaDisciplinaId:string; escolaId?:string|null; divisao:DivisaoAcademica; divisoes:DivisaoAcademica[];
  total:number; dadas:number; tituloGeral?:string; conteudoGeral?:string;
  personalizacoes?:Record<string,{titulo:string;conteudo:string}>; datasExtras?:string[]; alunosIds:string[];
}){
  const total=Math.max(0,Math.floor(p.total)); const dadasAlvo=Math.min(total,Math.max(0,Math.floor(p.dadas)));
  const atual=await fetchAulasDetalheDivisao(p.turmaDisciplinaId,p.divisao);
  if(atual.error) return {success:false,error:atual.error,criadas:0,avisos:[] as string[]};
  if(total<atual.data.length) return {success:false,error:`Já existem ${atual.data.length} aulas neste período. Reduzir o total não apaga aula; exclua manualmente se for o caso.`,criadas:0,avisos:[]};
  const avisos:string[]=[]; let criadas=0;
  const faltam=total-atual.data.length;
  if(faltam>0){
    const inicio=p.divisao.dataInicio||dataLocalISO(); const fim=p.divisao.dataFim||somarDias(inicio,180);
    const dist=await fetchDistribuicaoDaDisciplina(p.turmaId,p.turmaDisciplinaId);
    let dias=dist.data?.dias;
    if(!dias||Object.values(dias).every(v=>!v)){dias={1:1,2:1,3:1,4:1,5:1,6:0,7:0};avisos.push('Sem distribuição semanal cadastrada para a disciplina: usadas segundas a sextas, 1 aula por dia. Cadastre no Pedagógico.');}
    const existentesPorData:Record<string,number>={}; atual.data.forEach(a=>{if(a.data)existentesPorData[a.data]=(existentesPorData[a.data]||0)+1;});
    const itens:{data:string;quantidade:number;titulo?:string;descricao?:string}[]=[]; let restantes=faltam;
    const conteudoPadrao=`Durante ${p.divisao.nome}, foram trabalhados os temas da disciplina.`;
    const push=(data:string,capacidade:number)=>{
      if(restantes<=0||capacidade<=0)return;
      const ja=existentesPorData[data]||0; const criar=Math.min(restantes,capacidade);
      const pers=p.personalizacoes?.[data];
      itens.push({data,quantidade:ja+criar,titulo:pers?.titulo||p.tituloGeral||'',descricao:pers?.conteudo||p.conteudoGeral||conteudoPadrao});
      restantes-=criar;
    };
    [...new Set(p.datasExtras||[])].sort().forEach(d=>push(d,1));
    for(const s of listarDatasSugeridas({inicio,fim,dias})){
      if(restantes<=0)break;
      push(s.data,Math.max(0,s.aulasPrevistas-(existentesPorData[s.data]||0)));
    }
    if(restantes>0) return {success:false,error:`Faltam datas no período/distribuição para ${restantes} aula(s). Inclua outras datas ou ajuste a distribuição no Pedagógico.`,criadas:0,avisos};
    const res=await gerarAulasPelaDistribuicao({turmaId:p.turmaId,turmaDisciplinaId:p.turmaDisciplinaId,itens,divisoes:p.divisoes,escolaId:p.escolaId});
    avisos.push(...res.avisos);
    if(!res.success) return {success:false,error:res.error,criadas:res.criadas,avisos};
    criadas=res.criadas;
    if(res.bloqueadas.length) avisos.push(`${res.bloqueadas.length} data(s) não letiva(s) ignorada(s).`);
  }
  const depois=await fetchAulasDetalheDivisao(p.turmaDisciplinaId,p.divisao);
  if(depois.error) return {success:false,error:depois.error,criadas,avisos};
  const paraDada=depois.data.slice(0,dadasAlvo).filter(a=>!a.dada).map(a=>a.id);
  const paraNaoDada=depois.data.slice(dadasAlvo).filter(a=>a.dada).map(a=>a.id);
  if(paraDada.length){const r=await marcarAulasDadas(paraDada,true,p.alunosIds);if(!r.success)return{success:false,error:r.error,criadas,avisos};}
  if(paraNaoDada.length){const r=await marcarAulasDadas(paraNaoDada,false);if(!r.success)return{success:false,error:r.error,criadas,avisos};}
  return {success:true,error:null,criadas,avisos,total:depois.data.length,dadas:dadasAlvo};
}

export async function editarAulasSelecionadas(ids:string[],titulo:string,conteudo:string,data?:string){
  const client=getSupabaseClient(); if(!client||!isSupabaseReady())return{success:false,error:'Sistema indisponível.'};
  for(const [i,id] of ids.entries()){
    const nome=titulo.trim()? (ids.length>1?`${titulo.trim()} ${i+1}`:titulo.trim()) : `Aula ${String(i+1).padStart(2,'0')}`;
    const r=await atualizarAula(id,nome,conteudo); if(!r.success)return r;
    if(data){const {error}=await client.from('aulas').update({data}).eq('id',id);if(error)return{success:false,error:'Erro ao mudar a data da aula.'};}
  }
  return {success:true,error:null};
}

// ── Faltas pendentes ─────────────────────────────────────────────
export interface FaltaPendente{
  alunoId:string; turmaId:string; turmaDisciplinaId:string; divisaoId:string; divisaoOrdem:number;
  datas:string[]; datasRemover:string[]; digitadas:number; replica:boolean; atualizadoEm:string;
}
const CHAVE='sirede-faltas-pendentes-v1';
export function lerFaltasPendentes():FaltaPendente[]{
  try{const raw=localStorage.getItem(CHAVE);const lista=raw?JSON.parse(raw):[];return Array.isArray(lista)?lista:[];}catch{return[];}
}
function gravar(lista:FaltaPendente[]){try{localStorage.setItem(CHAVE,JSON.stringify(lista));}catch{}}
export function salvarFaltaPendente(p:FaltaPendente){
  const lista=lerFaltasPendentes().filter(x=>!(x.alunoId===p.alunoId&&x.turmaDisciplinaId===p.turmaDisciplinaId&&x.divisaoId===p.divisaoId));
  if(p.datas.length||p.datasRemover.length||p.digitadas>0)lista.push({...p,atualizadoEm:new Date().toISOString()});
  gravar(lista);
}
export const pendentesTurmaDivisao=(turmaId:string,divisaoId:string)=>lerFaltasPendentes().filter(p=>p.turmaId===turmaId&&p.divisaoId===divisaoId);
export const contagemPendente=(p?:FaltaPendente|null)=>p?Math.max(0,p.datas.length+p.digitadas-p.datasRemover.length):0;

const chavePendente=(p:FaltaPendente)=>`${p.alunoId}|${p.turmaDisciplinaId}|${p.divisaoId}`;
async function invocarFaltasPendentes(body:Record<string,unknown>){
  const client=getSupabaseClient(); if(!client||!isSupabaseReady())return{data:null,error:'Sistema indisponível.'};
  const sessao=await garantirSessaoAuth(); if(!sessao)return{data:null,error:'Sessão não estabelecida. Entre novamente pelo SIGEIA-AUTH.'};
  const {data,error}=await client.functions.invoke('faltas-pendentes',{body});
  if(error)return{data:null,error:(data as any)?.erro||error.message||'Erro ao acessar faltas pendentes no servidor.'};
  if((data as any)?.erro)return{data:null,error:String((data as any).erro)};
  return{data,error:null};
}
function doServidor(r:any):FaltaPendente{
  return{alunoId:String(r.aluno_id),turmaId:String(r.turma_id),turmaDisciplinaId:String(r.turma_disciplina_id),
    divisaoId:String(r.divisao_id),divisaoOrdem:Number(r.divisao_ordem||0),
    datas:Array.isArray(r.datas)?r.datas.map(String):[],datasRemover:Array.isArray(r.datas_remover)?r.datas_remover.map(String):[],
    digitadas:Number(r.digitadas||0),replica:!!r.replica,atualizadoEm:String(r.atualizado_em||'')};
}
/** Salva (ou remove, se vazia) a pendência no servidor. Falhando, guarda
 *  neste aparelho para não perder e devolve o erro. */
export async function salvarFaltaPendenteServidor(escolaId:string,p:FaltaPendente){
  const res=await invocarFaltasPendentes({acao:'salvar',escola_id:escolaId,turma_id:p.turmaId,divisao_id:p.divisaoId,
    pendente:{aluno_id:p.alunoId,turma_disciplina_id:p.turmaDisciplinaId,divisao_ordem:p.divisaoOrdem,
      datas:p.datas,datas_remover:p.datasRemover,digitadas:p.digitadas,replica:p.replica}});
  if(res.error){salvarFaltaPendente(p);return{success:false,error:res.error};}
  gravar(lerFaltasPendentes().filter(x=>chavePendente(x)!==chavePendente(p)));
  return{success:true,error:null};
}
/** Pendências do servidor da turma/período, migrando as antigas deste
 *  aparelho (a mais recente vence) e limpando o local já migrado. */
export async function fetchFaltasPendentesServidor(escolaId:string,turmaId:string,divisaoId:string){
  const locais=pendentesTurmaDivisao(turmaId,divisaoId);
  const res=await invocarFaltasPendentes({acao:'listar',escola_id:escolaId,turma_id:turmaId,divisao_id:divisaoId});
  if(res.error)return{data:locais,error:res.error};
  const mapa=new Map<string,FaltaPendente>();
  ((res.data as any)?.pendentes||[]).forEach((r:any)=>{const p=doServidor(r);mapa.set(chavePendente(p),p);});
  let erroMigracao:string|null=null;
  for(const local of locais){
    const servidor=mapa.get(chavePendente(local));
    if(!servidor||String(local.atualizadoEm||'')>String(servidor.atualizadoEm||'')){
      const salvou=await salvarFaltaPendenteServidor(escolaId,local);
      if(salvou.success)mapa.set(chavePendente(local),local);else erroMigracao=salvou.error;
    }else{
      gravar(lerFaltasPendentes().filter(x=>chavePendente(x)!==chavePendente(local)));
    }
  }
  return{data:[...mapa.values()],error:erroMigracao};
}
async function marcarFaltasAplicadasServidor(escolaId:string,turmaId:string,divisaoId:string){
  const res=await invocarFaltasPendentes({acao:'aplicadas',escola_id:escolaId,turma_id:turmaId,divisao_id:divisaoId});
  return{success:!res.error,error:res.error};
}

function novoId(){const c=(globalThis as any).crypto;return c?.randomUUID?c.randomUUID():'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,(ch:string)=>{const r=Math.random()*16|0;return(ch==='x'?r:(r&3|8)).toString(16);});}

/** Aplica pendências às chamadas. Só chamar com período fechada. */
export async function aplicarFaltasPendentes(p:{escolaId:string;turmaId:string;divisao:DivisaoAcademica;turmaDisciplinaIds:string[]}){
  const client=getSupabaseClient(); if(!client||!isSupabaseReady())return{success:false,error:'Sistema indisponível.',aplicadas:0};
  const busca=await fetchFaltasPendentesServidor(p.escolaId,p.turmaId,p.divisao.id);
  const pendentes=busca.data;
  if(!pendentes.length)return{success:true,error:null,aplicadas:0};
  const tdIds=[...new Set([...p.turmaDisciplinaIds,...pendentes.map(x=>x.turmaDisciplinaId)])];
  const encerrados=await fetchAlunosEncerradosDasTurmaDisciplinas(tdIds);
  const situacoes=new Map<string,any>();
  for(const td of tdIds){const r=await fetchSituacaoAulasDivisao(td,p.divisao);if(r.error||!r.data)return{success:false,error:r.error||'Erro ao ler aulas.',aplicadas:0};situacoes.set(td,r.data);}
  const aulaTd=new Map<string,string>(); const aulaData=new Map<string,string>();
  situacoes.forEach((s,td)=>s.aulas.filter((a:any)=>a.dada).forEach((a:any)=>{aulaTd.set(a.id,td);aulaData.set(a.id,String(a.data||''));}));
  const chamada=new Map<string,any>();
  situacoes.forEach(s=>s.chamadas.forEach((c:any)=>chamada.set(`${c.aulaId}|${c.alunoId}`,c)));
  const alvoFalta=new Set<string>(); const alvoPresenca=new Set<string>(); // aulaId|alunoId
  const porAluno=new Map<string,FaltaPendente[]>();
  pendentes.filter(x=>!encerrados.has(x.alunoId)).forEach(x=>porAluno.set(x.alunoId,[...(porAluno.get(x.alunoId)||[]),x]));
  for(const [alunoId,lista] of porAluno){
    for(const pend of lista){
      const sit=situacoes.get(pend.turmaDisciplinaId); if(!sit)continue;
      const dadas=sit.aulas.filter((a:any)=>a.dada);
      pend.datas.forEach(data=>{
        dadas.filter((a:any)=>a.data===data).forEach((a:any)=>alvoFalta.add(`${a.id}|${alunoId}`));
        if(pend.replica) situacoes.forEach(s2=>s2.aulas.filter((a:any)=>a.dada&&a.data===data).forEach((a:any)=>alvoFalta.add(`${a.id}|${alunoId}`)));
      });
      pend.datasRemover.forEach(data=>dadas.filter((a:any)=>a.data===data).forEach((a:any)=>alvoPresenca.add(`${a.id}|${alunoId}`)));
      if(pend.digitadas>0){
        // Digitadas somam ao que o SIDEGE já gravou, preferindo dias em que
        // o aluno já faltou em outra disciplina (situação real do dia).
        const jaFalta=new Set([...chamada.values()].filter(c=>c.alunoId===alunoId&&!c.presente&&!c.abonada).map(c=>c.aulaId));
        const datasOutra=new Set([...jaFalta].filter(id=>aulaTd.get(id)!==pend.turmaDisciplinaId).map(id=>aulaData.get(id)));
        const candidatas=dadas.filter((a:any)=>!jaFalta.has(a.id)&&!alvoFalta.has(`${a.id}|${alunoId}`))
          .sort((a:any,b:any)=>Number(datasOutra.has(b.data))-Number(datasOutra.has(a.data))||String(a.data).localeCompare(String(b.data)));
        candidatas.slice(0,pend.digitadas).forEach((a:any)=>alvoFalta.add(`${a.id}|${alunoId}`));
        if(candidatas.length<pend.digitadas) return {success:false,error:'Aulas dadas insuficientes para as faltas digitadas. Pendência mantida.',aplicadas:0};
      }
    }
    // Réplica pela regra das 2 disciplinas: faltou em 2+ no dia, todas do dia.
    const faltasPorData=new Map<string,Set<string>>();
    const registrar=(aulaId:string)=>{const data=aulaData.get(aulaId);const td=aulaTd.get(aulaId);if(!data||!td)return;if(!faltasPorData.has(data))faltasPorData.set(data,new Set());faltasPorData.get(data)!.add(td);};
    chamada.forEach(c=>{if(c.alunoId===alunoId&&!c.presente&&!c.abonada)registrar(c.aulaId);});
    alvoFalta.forEach(k=>{const [aulaId,al]=k.split('|');if(al===alunoId)registrar(aulaId);});
    faltasPorData.forEach((tds,data)=>{if(tds.size>=2)situacoes.forEach(s=>s.aulas.filter((a:any)=>a.dada&&a.data===data).forEach((a:any)=>alvoFalta.add(`${a.id}|${alunoId}`)));});
  }
  const agora=new Date().toISOString(); const inserir:any[]=[]; const updFalta:string[]=[]; const updPresenca:string[]=[];
  alvoFalta.forEach(k=>{const [aulaId,alunoId]=k.split('|');const c=chamada.get(k);
    if(!c)inserir.push({id:novoId(),aula_id:aulaId,aluno_id:alunoId,presente:false,salvo_em:agora,falta_justificada:false,falta_abonada:false});
    else if(c.presente&&!c.justificada)updFalta.push(c.id);});
  alvoPresenca.forEach(k=>{if(alvoFalta.has(k))return;const c=chamada.get(k);if(c&&!c.presente&&!c.justificada&&!c.abonada)updPresenca.push(c.id);});
  for(let i=0;i<inserir.length;i+=400){const {error}=await client.from('chamadas').insert(inserir.slice(i,i+400));if(error)return{success:false,error:'Erro ao gravar faltas no fechamento. Pendência mantida.',aplicadas:0};}
  for(const [ids,presente] of [[updFalta,false],[updPresenca,true]] as [string[],boolean][]){
    for(let i=0;i<ids.length;i+=100){const {error}=await client.from('chamadas').update({presente,salvo_em:agora}).in('id',ids.slice(i,i+100));if(error)return{success:false,error:'Erro ao gravar faltas no fechamento. Pendência mantida.',aplicadas:0};}
  }
  gravar(lerFaltasPendentes().filter(x=>!(x.turmaId===p.turmaId&&x.divisaoId===p.divisao.id)));
  const marcou=await marcarFaltasAplicadasServidor(p.escolaId,p.turmaId,p.divisao.id);
  if(!marcou.success)return{success:false,error:`Faltas aplicadas às chamadas, mas a pendência não saiu do servidor: ${marcou.error}`,aplicadas:pendentes.length};
  return {success:true,error:null,aplicadas:pendentes.length};
}
