import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Check, ChevronLeft, ChevronRight, Plus, Save, X } from 'lucide-react';
import { DivisaoAcademica, GridAluno, GridDisciplina } from '../../lib/siproGridApi';
import { Turma } from '../../types/avaliacao';
import { AulaDetalhe, criarAjustarAulasManual, editarAulasSelecionadas, fetchAulasDetalheDivisao, FaltaPendente } from '../../lib/aulasFaltasManualApi';
import { fetchSituacaoAulasDivisao } from '../../lib/registroAulasApi';
import { confirmarAcao } from '../../lib/toastGlobal';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';

const br=(iso?:string|null)=>iso?iso.slice(0,10).split('-').reverse().join('/'):'—';
const shell="fixed inset-0 z-[9999] flex items-center justify-center p-3 bg-slate-900/60";
const card="bg-white rounded-3xl shadow-2xl border border-sky-200 w-full max-h-[calc(100dvh-1.5rem)] flex flex-col overflow-hidden";
const input="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-bold focus:ring-2 focus:ring-emerald-500";
const label="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1";

export const AulasDisciplinaModal:React.FC<{
  turma:Turma; disc:GridDisciplina; divisao:DivisaoAcademica; divisoes:DivisaoAcademica[];
  alunosIds:string[]; onClose:()=>void; onChanged:()=>void;
  onShowToast:(m:string,t?:'success'|'info'|'warning')=>void;
}>=({turma,disc,divisao,divisoes,alunosIds,onClose,onChanged,onShowToast})=>{
  const [aulas,setAulas]=useState<AulaDetalhe[]>([]);const [loading,setLoading]=useState(true);
  const [total,setTotal]=useState('');const [dadas,setDadas]=useState('');
  const [titulo,setTitulo]=useState('');const [conteudo,setConteudo]=useState('');
  const [sel,setSel]=useState<string[]>([]);const [extra,setExtra]=useState('');const [extras,setExtras]=useState<string[]>([]);
  const [persData,setPersData]=useState('');const [persTitulo,setPersTitulo]=useState('');const [persConteudo,setPersConteudo]=useState('');
  const [personalizacoes,setPersonalizacoes]=useState<Record<string,{titulo:string;conteudo:string}>>({});
  const [editData,setEditData]=useState('');const [saving,setSaving]=useState(false);
  const carregar=async()=>{setLoading(true);const r=await fetchAulasDetalheDivisao(disc.turmaDisciplinaId,divisao);setLoading(false);
    if(r.error){onShowToast(r.error,'warning');return;}setAulas(r.data);setTotal(String(r.data.length));setDadas(String(r.data.filter(a=>a.dada).length));};
  useEffect(()=>{void carregar();},[]);
  const salvar=async()=>{
    const t=Number(total),d=Number(dadas);
    if(!Number.isInteger(t)||t<0||!Number.isInteger(d)||d<0||d>t){onShowToast('Confira Total de aulas e Aulas dadas.','warning');return;}
    const ok=await confirmarAcao({mensagem:`Registrar ${t} aula(s) de ${disc.nome} em ${divisao.nome}, ${d} como dada(s)?`,detalhes:['Datas conforme a distribuição semanal do Pedagógico.','Sem título/conteúdo: Aula 01, Aula 02... e conteúdo padrão da divisão.'],rotuloConfirmar:'Confirmar e salvar'});
    if(!ok.confirmado)return;setSaving(true);
    const r=await criarAjustarAulasManual({turmaId:turma.id,turmaDisciplinaId:disc.turmaDisciplinaId,escolaId:turma.escolaId,divisao,divisoes,total:t,dadas:d,tituloGeral:titulo,conteudoGeral:conteudo,personalizacoes,datasExtras:extras,alunosIds});
    setSaving(false);
    if(!r.success){onShowToast(r.error||'Não foi possível registrar as aulas.','warning');return;}
    onShowToast(`Aulas registradas: total ${r.total}, dadas ${r.dadas}${r.criadas?`, ${r.criadas} criada(s)`:''}. ${r.avisos.join(' ')}`,'success');
    await carregar();onChanged();
  };
  const editarSelecionadas=async()=>{
    if(!sel.length){onShowToast('Selecione ao menos uma aula na lista.','warning');return;}
    const ok=await confirmarAcao({mensagem:`Editar ${sel.length} aula(s) selecionada(s)?`,rotuloConfirmar:'Confirmar edição'});if(!ok.confirmado)return;
    setSaving(true);const r=await editarAulasSelecionadas(sel,titulo,conteudo,editData||undefined);setSaving(false);
    if(!r.success){onShowToast(r.error||'Erro ao editar.','warning');return;}
    onShowToast('Aula(s) editada(s).','success');setSel([]);await carregar();onChanged();
  };
  return <div className={shell} onClick={onClose} role="dialog" aria-modal="true" aria-label={`Aulas de ${disc.nome}`}>
   <div className={`${card} max-w-3xl`} onClick={e=>e.stopPropagation()}>
    <div className="p-5 pb-3 flex justify-between gap-3 shrink-0"><div>
      <h3 className="text-sm font-black text-[#0c326f] uppercase">{disc.nome} · {divisao.nome}</h3>
      <p className="text-[11px] font-semibold text-slate-500">Professor(a): {disc.professorNome||'sem professor(a) vinculado(a)'} · Total de aulas e aulas dadas aqui, sem módulo de Aulas.</p></div>
      <button onClick={onClose} aria-label="Fechar" className="cursor-pointer text-slate-400"><X className="w-5 h-5"/></button></div>
    <div className="px-5 pb-5 space-y-4 overflow-y-auto">
     {loading?<CarregandoPadrao tela="aulas da disciplina"/>:<>
     <div><label className={label}>Registrar conforme</label>
       <select className={input} defaultValue="manual">
         <option value="manual">Adicionar manualmente (título e conteúdo)</option>
         <option value="plano" disabled>Plano pedagógico (em breve no Pedagógico)</option>
         <option value="relatorio" disabled>Relatório geral dos temas trabalhados (em breve no Pedagógico)</option>
       </select></div>
     <div className="grid grid-cols-2 gap-3">
       <div><label className={label}>Total de aulas</label><input type="number" min="0" className={input} value={total} onChange={e=>setTotal(e.target.value)}/></div>
       <div><label className={label}>Aulas dadas</label><input type="number" min="0" className={input} value={dadas} onChange={e=>setDadas(e.target.value)}/></div>
       <div><label className={label}>Título para todas</label><input className={input} value={titulo} onChange={e=>setTitulo(e.target.value)} placeholder="Vazio: Aula 01, Aula 02..."/></div>
       <div><label className={label}>Conteúdo para todas</label><input className={input} value={conteudo} onChange={e=>setConteudo(e.target.value)} placeholder={`Vazio: temas de ${divisao.nome}`}/></div>
     </div>
     <div className="grid sm:grid-cols-[1fr_auto] gap-2 items-end">
       <div><label className={label}>Incluir outra data</label><input type="date" className={input} value={extra} onChange={e=>setExtra(e.target.value)}/></div>
       <button className="px-4 py-2 rounded-full bg-[#0c326f] text-white text-xs font-extrabold cursor-pointer" onClick={()=>{if(extra&&!extras.includes(extra))setExtras([...extras,extra].sort());setExtra('');}}><Plus className="w-4 h-4 inline"/> Incluir data</button>
     </div>
     {extras.length>0&&<p className="text-[11px] font-bold text-slate-600">Datas incluídas: {extras.map(br).join(', ')}</p>}
     <div className="border border-slate-200 rounded-2xl p-3 space-y-2">
       <p className="text-[11px] font-extrabold uppercase text-slate-500">Título/conteúdo de certa data</p>
       <div className="grid sm:grid-cols-3 gap-2">
         <input type="date" className={input} value={persData} onChange={e=>setPersData(e.target.value)} aria-label="Data personalizada"/>
         <input className={input} value={persTitulo} onChange={e=>setPersTitulo(e.target.value)} placeholder="Título da data"/>
         <input className={input} value={persConteudo} onChange={e=>setPersConteudo(e.target.value)} placeholder="Conteúdo da data"/>
       </div>
       <button className="text-xs font-extrabold text-[#0c326f] cursor-pointer" onClick={()=>{if(persData)setPersonalizacoes({...personalizacoes,[persData]:{titulo:persTitulo,conteudo:persConteudo}});}}>Guardar para esta data</button>
       {Object.keys(personalizacoes).length>0&&<p className="text-[11px] font-bold text-slate-600">{Object.entries(personalizacoes).map(([d,p]:[string,{titulo:string;conteudo:string}])=>`${br(d)}: ${p.titulo||'sem título'}`).join(' · ')}</p>}
     </div>
     <div>
       <div className="flex flex-wrap justify-between gap-2 mb-1.5"><p className="text-[11px] font-extrabold uppercase text-slate-500">Aulas cadastradas ({aulas.length}) · dadas {aulas.filter(a=>a.dada).length}</p>
       <button className="text-[11px] font-extrabold text-[#0c326f] cursor-pointer" onClick={()=>setSel(sel.length===aulas.length?[]:aulas.map(a=>a.id))}>{sel.length===aulas.length?'Desmarcar todas':'Selecionar todas'}</button></div>
       <div className="border border-slate-200 rounded-2xl divide-y divide-slate-100 max-h-56 overflow-y-auto">
        {aulas.length===0?<p className="p-3 text-xs font-semibold text-slate-500">Nenhuma aula ainda. Digite o total e salve.</p>:
        aulas.map(a=><label key={a.id} className="flex gap-2 items-start p-2.5 text-xs cursor-pointer hover:bg-sky-50">
          <input type="checkbox" checked={sel.includes(a.id)} onChange={e=>setSel(e.target.checked?[...sel,a.id]:sel.filter(id=>id!==a.id))}/>
          <span className="font-bold text-slate-500 w-20 shrink-0">{br(a.data)}</span>
          <span className="min-w-0 flex-1"><b className="block truncate">{a.nome||'Aula'}</b><span className="block truncate text-slate-500">{a.descricao||'Sem conteúdo'}</span></span>
          <span className={`px-2 py-0.5 rounded text-[10px] font-black ${a.dada?'bg-emerald-100 text-emerald-800':'bg-amber-100 text-amber-800'}`}>{a.dada?'Dada':'Pendente'}</span>
        </label>)}
       </div>
       {sel.length>0&&<div className="flex flex-wrap gap-2 items-end mt-2">
         <div><label className={label}>Nova data (opcional)</label><input type="date" className={input} value={editData} onChange={e=>setEditData(e.target.value)}/></div>
         <button disabled={saving} onClick={editarSelecionadas} className="px-4 py-2 rounded-full border border-[#0c326f] text-[#0c326f] text-xs font-extrabold cursor-pointer disabled:opacity-50">Editar {sel.length} selecionada(s) com título/conteúdo acima</button>
       </div>}
     </div>
     <div className="flex justify-end gap-2">
       <button onClick={onClose} className="px-4 py-2 rounded-full border border-slate-300 text-xs font-extrabold cursor-pointer">Cancelar</button>
       <button disabled={saving} onClick={salvar} className="px-5 py-2 rounded-full bg-[#12a437] text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"><Save className="w-4 h-4 inline"/> Salvar aulas</button>
     </div></>}
    </div>
   </div></div>;
};

export const FaltaCalendarioModal:React.FC<{
  turma:Turma; aluno:GridAluno; disc:GridDisciplina; disciplinas:GridDisciplina[]; divisao:DivisaoAcademica;
  pendenteInicial?:FaltaPendente|null; fechada:boolean;
  onClose:()=>void; onConfirm:(p:FaltaPendente,total:number)=>void;
  onShowToast:(m:string,t?:'success'|'info'|'warning')=>void;
}>=({turma,aluno,disc,divisao,pendenteInicial,fechada,onClose,onConfirm,onShowToast})=>{
  const [loading,setLoading]=useState(true);const [datasAula,setDatasAula]=useState<string[]>([]);
  const [existentes,setExistentes]=useState<string[]>([]);const [sel,setSel]=useState<string[]>(pendenteInicial?.datas||[]);
  const [digitadas,setDigitadas]=useState(String(pendenteInicial?.digitadas||0));
  const [replica,setReplica]=useState(!!pendenteInicial?.replica);
  const [mes,setMes]=useState(()=>{const d=divisao.dataInicio?new Date(divisao.dataInicio+'T00:00:00'):new Date();return new Date(d.getFullYear(),d.getMonth(),1);});
  useEffect(()=>{(async()=>{
    const r=await fetchSituacaoAulasDivisao(disc.turmaDisciplinaId,divisao);setLoading(false);
    if(r.error||!r.data){onShowToast(r.error||'Erro ao ler aulas.','warning');return;}
    const dadas=r.data.aulas.filter(a=>a.dada&&a.data);
    setDatasAula([...new Set(dadas.map(a=>a.data!))].sort());
    const faltaIds=new Set(r.data.chamadas.filter(c=>c.alunoId===aluno.id&&!c.presente&&!c.abonada).map(c=>c.aulaId));
    const datasFalta=[...new Set(dadas.filter(a=>faltaIds.has(a.id)).map(a=>a.data!))].sort();
    setExistentes(datasFalta);
    if(!pendenteInicial)setSel(datasFalta);
  })();},[]);
  const total=sel.length+Math.max(0,Number(digitadas)||0);
  const diasMes=useMemo(()=>{const ano=mes.getFullYear(),m=mes.getMonth();const primeiro=new Date(ano,m,1);const offset=(primeiro.getDay()+6)%7;const qtd=new Date(ano,m+1,0).getDate();
    return [...Array(offset).fill(null),...Array.from({length:qtd},(_,i)=>`${ano}-${String(m+1).padStart(2,'0')}-${String(i+1).padStart(2,'0')}`)];},[mes]);
  const alternarReplica=async(v:boolean)=>{
    if(v){const ok=await confirmarAcao({mensagem:'Replicar a falta das datas selecionadas para todas as disciplinas daquele dia?',rotuloConfirmar:'Sim, replicar'});if(!ok.confirmado)return;}
    setReplica(v);
  };
  const confirmar=()=>{
    const p:FaltaPendente={alunoId:aluno.id,turmaId:turma.id,turmaDisciplinaId:disc.turmaDisciplinaId,divisaoId:divisao.id,divisaoOrdem:divisao.ordem,
      datas:sel.filter(d=>!existentes.includes(d)),datasRemover:existentes.filter(d=>!sel.includes(d)),
      digitadas:Math.max(0,Math.floor(Number(digitadas)||0)),replica,atualizadoEm:new Date().toISOString()};
    onConfirm(p,total);
  };
  return <div className={shell} onClick={onClose} role="dialog" aria-modal="true" aria-label={`Faltas de ${aluno.nome_completo}`}>
   <div className={`${card} max-w-lg`} onClick={e=>e.stopPropagation()}>
    <div className="p-5 pb-3 flex justify-between gap-3 shrink-0"><div>
      <h3 className="text-sm font-black text-[#0c326f] flex gap-1.5 items-center"><CalendarDays className="w-4 h-4"/> Faltas · {disc.nome}</h3>
      <p className="text-[11px] font-semibold text-slate-500">{aluno.nome_completo} · {divisao.nome}. {fechada?'Divisão fechada: aplica ao salvar.':'Só aplica no fechamento da divisão; até lá fica pendente e cruza com o SIDEGE.'}</p></div>
      <button onClick={onClose} aria-label="Fechar" className="cursor-pointer text-slate-400"><X className="w-5 h-5"/></button></div>
    <div className="px-5 pb-5 space-y-4 overflow-y-auto">
     {loading?<CarregandoPadrao tela="calendário de faltas"/>:<>
     <div>
       <div className="flex items-center justify-between mb-2">
         <button className="cursor-pointer" aria-label="Mês anterior" onClick={()=>setMes(new Date(mes.getFullYear(),mes.getMonth()-1,1))}><ChevronLeft className="w-5 h-5"/></button>
         <b className="text-xs uppercase text-[#0c326f]">{mes.toLocaleDateString('pt-BR',{month:'long',year:'numeric'})}</b>
         <button className="cursor-pointer" aria-label="Próximo mês" onClick={()=>setMes(new Date(mes.getFullYear(),mes.getMonth()+1,1))}><ChevronRight className="w-5 h-5"/></button>
       </div>
       <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-black text-slate-400">{['S','T','Q','Q','S','S','D'].map((d,i)=><span key={i}>{d}</span>)}
       {diasMes.map((data,i)=>data===null?<span key={i}/>:(()=>{
         const temAula=datasAula.includes(data);const marcada=sel.includes(data);
         return <button key={data} disabled={!temAula} title={temAula?br(data):'Sem aula dada nesta data'}
           onClick={()=>setSel(marcada?sel.filter(d=>d!==data):[...sel,data].sort())}
           className={`py-2 rounded-lg text-xs font-extrabold ${marcada?'bg-rose-600 text-white':temAula?'bg-sky-50 text-[#0c326f] hover:bg-sky-100 cursor-pointer':'text-slate-300'}`}>{Number(data.slice(8))}</button>;
       })())}</div>
       <p className="text-[11px] font-semibold text-slate-500 mt-2">Datas marcadas: {sel.length?sel.map(br).join(', '):'nenhuma'} · já no SIDEGE: {existentes.length}</p>
     </div>
     <label className="flex gap-2 items-start text-xs font-bold text-slate-700 cursor-pointer">
       <input type="checkbox" checked={replica} onChange={e=>void alternarReplica(e.target.checked)}/>
       Replicar para todas as disciplinas do dia (com confirmação). Faltou em 2 ou mais disciplinas no dia, todas consideram falta.
     </label>
     <div className="grid grid-cols-2 gap-3">
       <div><label className={label}>Ou digitar faltas a mais</label>
         <input type="number" min="0" className={input} value={digitadas} onChange={e=>setDigitadas(e.target.value)}/></div>
       <div><label className={label}>Total que fica</label>
         <input type="number" min="0" className={input} value={total} onChange={e=>setDigitadas(String(Math.max(0,(Number(e.target.value)||0)-sel.length)))}/></div>
     </div>
     <p className="text-[11px] font-semibold text-slate-500">Digitado não vira chamada na hora: soma ao SIDEGE no fechamento, preferindo dias em que já faltou em outra disciplina.</p>
     <div className="flex justify-end gap-2">
       <button onClick={onClose} className="px-4 py-2 rounded-full border border-slate-300 text-xs font-extrabold cursor-pointer">Cancelar</button>
       <button onClick={confirmar} className="px-5 py-2 rounded-full bg-[#12a437] text-white text-xs font-extrabold cursor-pointer"><Check className="w-4 h-4 inline"/> Confirmar faltas</button>
     </div></>}
    </div>
   </div></div>;
};
