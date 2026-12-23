import React, { useEffect, useState } from 'react';
import { fetchRedes, criarRede, fetchEscolasVinculo, vincularEscolaRede, escolasSemRede, type RedeEnsino, type EscolaVinculo } from '../../lib/redesApi';
import { fetchConfiguracao, salvarConfiguracao, duplicarConfiguracao, configuracaoValida } from '../../lib/configuracoesApi';
import { fetchRecuperacoesRecentes, recuperacoesPendentes, type Recuperacao } from '../../lib/recuperacoesApi';
import { validarEncerramento } from '../../lib/encerramentoValidacaoApi';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';

export function RedesConfiguracoesMain({ onShowToast }: { onShowToast?: (m: string) => void }) {
  const [redes, setRedes] = useState<RedeEnsino[]>([]);
  const [escolas, setEscolas] = useState<EscolaVinculo[]>([]);
  const [recs, setRecs] = useState<Recuperacao[]>([]);
  const [nome, setNome] = useState(''); const [sigla, setSigla] = useState('');
  const [redeId, setRedeId] = useState(''); const [ano, setAno] = useState(new Date().getFullYear());
  const [media, setMedia] = useState(''); const [freq, setFreq] = useState('');
  const [recAnual, setRecAnual] = useState(false); const [reclass, setReclass] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [msg, setMsg] = useState(''); const [erro, setErro] = useState('');
  const carregar = async () => { setCarregando(true);
    const [r, e, rec] = await Promise.all([fetchRedes(), fetchEscolasVinculo(), fetchRecuperacoesRecentes()]);
    setRedes(r.data); setEscolas(e.data); setRecs(rec.data);
    setErro(r.error || e.error || rec.error || '');
    if (!redeId && r.data[0]) setRedeId(r.data[0].id); setCarregando(false);
  };
  useEffect(() => { carregar(); }, []);
  useEffect(() => {
    if (!redeId) return;
    fetchConfiguracao(redeId, ano).then(({ data }) => {
      setMedia(data?.mediaMinima != null ? String(data.mediaMinima) : '');
      setFreq(data?.frequenciaMinima != null ? String(data.frequenciaMinima) : '');
      setMsg(data && configuracaoValida(data) ? 'Configuração válida carregada.' : 'Sem configuração válida para esta rede/ano. Preencha os valores oficiais.');
    });
  }, [redeId, ano]);
  const pendentes = recuperacoesPendentes(recs);
  const validacao = validarEncerramento({ recuperacoesPendentes: pendentes.length, confirmado: true });
  const semRede = escolasSemRede(escolas);
  const acao = async (fn: () => Promise<{ error: string | null }>, ok: string) => {
    const { error } = await fn(); setErro(error || ''); setMsg(error ? '' : ok);
    if (!error) { onShowToast?.(ok); carregar(); }
  };
  return <div className="space-y-6">
    <h2 className="text-xl font-black">Redes e Configurações Acadêmicas</h2>
    <p className="text-sm text-slate-600">Nenhuma rede ou vínculo é criado automaticamente. Média e frequência só valem após preenchimento autorizado; sem configuração, resultados e frequência ficam pendentes.</p>
    {carregando && <CarregandoPadrao tela="redes e escolas" />}
    {erro && <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl p-3 text-sm">{erro}</div>}
    {msg && <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl p-3 text-sm">{msg}</div>}
    <section className="bg-white rounded-2xl border p-4 space-y-3">
      <h3 className="font-bold">Cadastrar rede</h3>
      <div className="flex flex-wrap gap-2">
        <input className="border rounded-lg px-3 py-2" placeholder="Nome da rede" value={nome} onChange={e => setNome(e.target.value)} />
        <input className="border rounded-lg px-3 py-2" placeholder="Sigla (opcional)" value={sigla} onChange={e => setSigla(e.target.value)} />
        <button className="bg-orange-600 text-white rounded-lg px-4 py-2 font-bold" onClick={() => acao(() => criarRede(nome, sigla), 'Rede cadastrada.')}>Cadastrar</button>
      </div>
      <ul className="text-sm">{redes.map(r => <li key={r.id}>{r.nome}{r.sigla ? ` (${r.sigla})` : ''} — {r.ativa ? 'ativa' : 'inativa'}</li>)}{!redes.length && <li>Nenhuma rede cadastrada.</li>}</ul>
    </section>
    <section className="bg-white rounded-2xl border p-4 space-y-3">
      <h3 className="font-bold">Escolas e vínculo com rede ({semRede.length} sem rede)</h3>
      {escolas.map(e => <div key={e.id} className="flex flex-wrap items-center gap-2 text-sm">
        <span className="flex-1">{e.nome}{!e.redeId && <strong className="text-amber-700"> — pendência: sem rede</strong>}</span>
        <select className="border rounded-lg px-2 py-1" value={e.redeId || ''} onChange={ev => acao(() => vincularEscolaRede(e.id, ev.target.value || null), 'Vínculo atualizado.')}>
          <option value="">Sem rede</option>{redes.map(r => <option key={r.id} value={r.id}>{r.nome}</option>)}
        </select></div>)}
    </section>
    <section className="bg-white rounded-2xl border p-4 space-y-3">
      <h3 className="font-bold">Configuração por rede e ano</h3>
      <div className="flex flex-wrap gap-2">
        <select className="border rounded-lg px-3 py-2" value={redeId} onChange={e => setRedeId(e.target.value)}><option value="">Selecione a rede</option>{redes.map(r => <option key={r.id} value={r.id}>{r.nome}</option>)}</select>
        <input type="number" className="border rounded-lg px-3 py-2 w-28" value={ano} onChange={e => setAno(Number(e.target.value))} />
        <input type="number" className="border rounded-lg px-3 py-2 w-40" placeholder="Média mínima" value={media} onChange={e => setMedia(e.target.value)} />
        <input type="number" className="border rounded-lg px-3 py-2 w-44" placeholder="Frequência mínima %" value={freq} onChange={e => setFreq(e.target.value)} />
        <label className="text-sm"><input type="checkbox" checked={recAnual} onChange={e => setRecAnual(e.target.checked)} /> Recuperação anual</label>
        <label className="text-sm"><input type="checkbox" checked={reclass} onChange={e => setReclass(e.target.checked)} /> Reclassificação</label>
        <button className="bg-orange-600 text-white rounded-lg px-4 py-2 font-bold" onClick={() => { if (!redeId || media.trim() === '' || freq.trim() === '') { setErro('Selecione a rede e informe média e frequência oficiais (sem valor padrão).'); return; } acao(() => salvarConfiguracao({ redeId, anoLetivo: ano, mediaMinima: Number(media), frequenciaMinima: Number(freq), recuperacaoAnual: recAnual, reclassificacaoFrequencia: reclass, progressaoDependencia: false, maxDisciplinasDependencia: null }), 'Configuração salva.'); }}>Salvar configuração</button>
        <button className="border rounded-lg px-4 py-2 font-bold" onClick={() => acao(() => duplicarConfiguracao(redeId, ano - 1, ano), 'Configuração duplicada do ano anterior.')}>Duplicar do ano anterior</button>
      </div>
    </section>
    <section className="bg-white rounded-2xl border p-4 space-y-2">
      <h3 className="font-bold">Recuperações e encerramento</h3>
      <p className="text-sm">{recs.length} recuperação(ões) registradas; {pendentes.length} pendente(s).</p>
      {validacao.pendencias.map(p => <p key={p.tipo} className="text-sm text-amber-800">{p.detalhe}</p>)}
      <ul className="text-sm space-y-1">{recs.slice(0, 50).map(r => <li key={r.id}>{r.tipo} — {r.situacao} — original {r.notaOriginal ?? '—'}, recuperação {r.notaRecuperacao ?? '—'}, considerada {r.notaConsiderada ?? '—'}{r.justificativa ? ` — ${r.justificativa}` : ''}</li>)}</ul>
    </section>
  </div>;
}
