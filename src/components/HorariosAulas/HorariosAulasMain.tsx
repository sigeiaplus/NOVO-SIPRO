import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock,
  Info,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { School } from '../../types/student';
import { Divisao } from '../../types/matrizCurricular';
import { fetchDivisoes } from '../../lib/matrizCurricularApi';
import { GridDisciplina, fetchDisciplinasDaTurmaGrid } from '../../lib/siproGridApi';
import {
  AulaRegistro,
  CalendarioBloqueio,
  DIAS_SEMANA,
  HorarioAula,
  PlanejamentoAulas,
  TurmaHorario,
  atualizarAula,
  excluirHorario,
  fetchAulasDaTurmaDisciplina,
  fetchCalendarioEscolar,
  fetchHorariosDaTurma,
  fetchPeriodoLetivoDaTurma,
  fetchTurmasDaEscolaHorarios,
  gerarAulasReais,
  normalizarDisciplina,
  planejarAulas,
  salvarHorario,
} from '../../lib/horariosAulasApi';

interface Props {
  activeSchool: School;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning') => void;
}

const formatarDataBr = (iso?: string | null) => {
  if (!iso) return '—';
  const [a, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
};

export const HorariosAulasMain: React.FC<Props> = ({ activeSchool, onShowToast }) => {
  const [tab, setTab] = useState<'horarios' | 'aulas'>('horarios');

  const [turmas, setTurmas] = useState<TurmaHorario[]>([]);
  const [turmaId, setTurmaId] = useState('');
  const [loadingTurmas, setLoadingTurmas] = useState(false);

  const [disciplinas, setDisciplinas] = useState<GridDisciplina[]>([]);
  const [horarios, setHorarios] = useState<HorarioAula[]>([]);
  const [loadingTurma, setLoadingTurma] = useState(false);

  const [novoDia, setNovoDia] = useState('1');
  const [novaDisciplina, setNovaDisciplina] = useState('');
  const [horaInicio, setHoraInicio] = useState('13:00');
  const [horaFim, setHoraFim] = useState('13:50');
  const [salvandoHorario, setSalvandoHorario] = useState(false);

  const [divisoes, setDivisoes] = useState<Divisao[]>([]);
  const [gerDisciplinaId, setGerDisciplinaId] = useState('');
  const [gerDivisaoId, setGerDivisaoId] = useState('');
  const [gerQuantidade, setGerQuantidade] = useState('10');
  const [planejamento, setPlanejamento] = useState<PlanejamentoAulas | null>(null);
  const [planejando, setPlanejando] = useState(false);
  const [gerando, setGerando] = useState(false);

  const [aulas, setAulas] = useState<AulaRegistro[]>([]);
  const [loadingAulas, setLoadingAulas] = useState(false);
  const [rascunhos, setRascunhos] = useState<Record<string, { nome: string; descricao: string }>>({});
  const [salvandoAulaId, setSalvandoAulaId] = useState<string | null>(null);

  const turma = useMemo(() => turmas.find((t) => t.id === turmaId) || null, [turmas, turmaId]);
  const disciplinaSelecionada = useMemo(
    () => disciplinas.find((d) => d.turmaDisciplinaId === gerDisciplinaId) || null,
    [disciplinas, gerDisciplinaId]
  );
  const divisaoSelecionada = useMemo(
    () => divisoes.find((d) => d.id === gerDivisaoId) || null,
    [divisoes, gerDivisaoId]
  );

  // ── Turmas e divisões da escola ──────────────────────────────
  useEffect(() => {
    let ativo = true;
    async function carregar() {
      setLoadingTurmas(true);
      const [tRes, dRes] = await Promise.all([
        fetchTurmasDaEscolaHorarios(activeSchool.id),
        fetchDivisoes(activeSchool.id),
      ]);
      if (!ativo) return;
      setLoadingTurmas(false);
      if (tRes.error) onShowToast(tRes.error, 'warning');
      setTurmas(tRes.data);
      setDivisoes(dRes.data);
      setTurmaId((prev) => (prev && tRes.data.some((t) => t.id === prev) ? prev : tRes.data[0]?.id || ''));
    }
    carregar();
    return () => {
      ativo = false;
    };
  }, [activeSchool.id, onShowToast]);

  // ── Disciplinas e horários da turma ─────────────────────────
  const carregarTurma = useCallback(async (id: string) => {
    if (!id) {
      setDisciplinas([]);
      setHorarios([]);
      return;
    }
    setLoadingTurma(true);
    const [dRes, hRes] = await Promise.all([fetchDisciplinasDaTurmaGrid(id), fetchHorariosDaTurma(id)]);
    setLoadingTurma(false);
    if (dRes.error) onShowToast(dRes.error, 'warning');
    if (hRes.error) onShowToast(hRes.error, 'warning');
    setDisciplinas(dRes.data);
    setHorarios(hRes.data);
    setGerDisciplinaId((prev) =>
      prev && dRes.data.some((d) => d.turmaDisciplinaId === prev) ? prev : dRes.data[0]?.turmaDisciplinaId || ''
    );
    setNovaDisciplina((prev) =>
      prev && dRes.data.some((d) => normalizarDisciplina(d.nome) === normalizarDisciplina(prev))
        ? prev
        : dRes.data[0]?.nome || ''
    );
  }, [onShowToast]);

  useEffect(() => {
    carregarTurma(turmaId);
  }, [turmaId, carregarTurma]);

  // ── Aulas da disciplina selecionada ────────────────────────
  const carregarAulas = useCallback(async (turmaDisciplinaId: string) => {
    if (!turmaDisciplinaId) {
      setAulas([]);
      return;
    }
    setLoadingAulas(true);
    const res = await fetchAulasDaTurmaDisciplina(turmaDisciplinaId);
    setLoadingAulas(false);
    if (res.error) onShowToast(res.error, 'warning');
    setAulas(res.data);
    const map: Record<string, { nome: string; descricao: string }> = {};
    res.data.forEach((a) => {
      map[a.id] = { nome: a.nome || '', descricao: a.descricao || '' };
    });
    setRascunhos(map);
  }, [onShowToast]);

  useEffect(() => {
    setPlanejamento(null);
    carregarAulas(gerDisciplinaId);
  }, [gerDisciplinaId, carregarAulas]);

  // ── Horários ───────────────────────────────────────────────
  const handleAdicionarHorario = async () => {
    if (!turmaId) {
      onShowToast('Selecione a turma.', 'warning');
      return;
    }
    if (!novaDisciplina) {
      onShowToast('A turma não possui disciplinas vinculadas (turma_disciplinas).', 'warning');
      return;
    }
    setSalvandoHorario(true);
    const res = await salvarHorario({
      turmaId,
      diaSemana: Number(novoDia),
      horaInicio,
      horaFim,
      disciplina: novaDisciplina,
    });
    setSalvandoHorario(false);
    if (!res.success) {
      onShowToast(res.error || 'Erro ao salvar horário.', 'warning');
      return;
    }
    onShowToast('Horário cadastrado com sucesso.', 'success');
    const hRes = await fetchHorariosDaTurma(turmaId);
    setHorarios(hRes.data);
    setPlanejamento(null);
  };

  const handleExcluirHorario = async (id: string) => {
    const res = await excluirHorario(id);
    if (!res.success) {
      onShowToast(res.error || 'Erro ao excluir horário.', 'warning');
      return;
    }
    onShowToast('Horário removido.', 'info');
    const hRes = await fetchHorariosDaTurma(turmaId);
    setHorarios(hRes.data);
    setPlanejamento(null);
  };

  const horariosPorDia = useMemo(() => {
    const map: Record<number, HorarioAula[]> = {};
    horarios.forEach((h) => {
      map[h.diaSemana] = [...(map[h.diaSemana] || []), h];
    });
    Object.values(map).forEach((lista) => lista.sort((a, b) => a.horaInicio.localeCompare(b.horaInicio)));
    return map;
  }, [horarios]);

  const disciplinasSemVinculo = useMemo(() => {
    const nomes = new Set(disciplinas.map((d) => normalizarDisciplina(d.nome)));
    return horarios.filter((h) => !nomes.has(normalizarDisciplina(h.disciplina)));
  }, [horarios, disciplinas]);

  // ── Planejamento e geração ─────────────────────────────────
  const handleCalcular = async () => {
    if (!turma) {
      onShowToast('Selecione a turma.', 'warning');
      return;
    }
    if (!disciplinaSelecionada) {
      onShowToast('Selecione a disciplina.', 'warning');
      return;
    }
    if (!divisaoSelecionada) {
      onShowToast('Selecione a divisão.', 'warning');
      return;
    }
    const quantidade = Number(gerQuantidade);
    if (!Number.isFinite(quantidade) || quantidade <= 0) {
      onShowToast('Informe a quantidade de aulas a gerar.', 'warning');
      return;
    }

    setPlanejando(true);
    const [periodoRes, calendarioRes, aulasRes] = await Promise.all([
      fetchPeriodoLetivoDaTurma(turma, activeSchool.id),
      fetchCalendarioEscolar(activeSchool.id),
      fetchAulasDaTurmaDisciplina(disciplinaSelecionada.turmaDisciplinaId),
    ]);
    setPlanejando(false);

    if (calendarioRes.error) onShowToast(calendarioRes.error, 'warning');

    const plano = planejarAulas({
      horarios,
      disciplinaNome: disciplinaSelecionada.nome,
      aulasExistentes: aulasRes.data,
      inicio: divisaoSelecionada.dataInicio || '',
      fim: divisaoSelecionada.dataFim || '',
      quantidade: Math.round(quantidade),
      bloqueios: calendarioRes.data as CalendarioBloqueio[],
      periodo: periodoRes.data,
    });

    setPlanejamento(plano);
    if (plano.datas.length === 0) {
      onShowToast(plano.avisos[0] || 'Nenhuma data disponível para geração.', 'warning');
    }
  };

  const handleGerar = async () => {
    if (!turma || !disciplinaSelecionada || !divisaoSelecionada || !planejamento) {
      onShowToast('Calcule a prévia antes de gerar as aulas.', 'warning');
      return;
    }
    const quantidade = Math.round(Number(gerQuantidade));
    setGerando(true);
    const res = await gerarAulasReais({
      turmaId: turma.id,
      turmaDisciplinaId: disciplinaSelecionada.turmaDisciplinaId,
      professorId: disciplinaSelecionada.professorId ?? null,
      divisaoId: divisaoSelecionada.id,
      planejamento,
      quantidade,
    });
    setGerando(false);

    if (res.error) {
      onShowToast(`Erro ao gerar aulas: ${res.error}`, 'warning');
      return;
    }
    if (res.criadas === 0) {
      onShowToast(res.avisos[0] || 'Nenhuma aula foi gerada.', 'warning');
      return;
    }
    onShowToast(`${res.criadas} aula(s) geradas e gravadas no banco.`, 'success');
    setPlanejamento(null);
    carregarAulas(disciplinaSelecionada.turmaDisciplinaId);
  };

  const handleSalvarAula = async (aula: AulaRegistro) => {
    const draft = rascunhos[aula.id];
    if (!draft) return;
    setSalvandoAulaId(aula.id);
    const res = await atualizarAula(aula.id, draft.nome, draft.descricao);
    setSalvandoAulaId(null);
    if (!res.success) {
      onShowToast(res.error || 'Erro ao salvar a aula.', 'warning');
      return;
    }
    onShowToast('Tema e conteúdo atualizados.', 'success');
    setAulas((prev) => prev.map((a) => (a.id === aula.id ? { ...a, nome: draft.nome, descricao: draft.descricao } : a)));
  };

  // ── Render ─────────────────────────────────────────────────
  if (loadingTurmas) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-slate-600 space-y-4 bg-white/60 rounded-3xl border border-slate-200/80 shadow-xs my-6">
        <div className="relative flex items-center justify-center">
          <div className="w-12 h-12 border-4 border-sky-200 border-t-sky-600 rounded-full animate-spin"></div>
          <RefreshCw className="w-5 h-5 text-sky-600 absolute animate-pulse" />
        </div>
        <p className="text-xs font-black text-slate-800 uppercase tracking-widest">Carregando horários e aulas...</p>
      </div>
    );
  }

  if (turmas.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-sky-200 shadow-xs p-10 my-6 max-w-3xl mx-auto text-center space-y-3">
        <CalendarDays className="w-10 h-10 text-sky-400 mx-auto" />
        <h2 className="text-sm font-black text-sky-950 uppercase tracking-wider">Nenhuma turma cadastrada para esta escola</h2>
        <p className="text-xs font-semibold text-slate-600 max-w-lg mx-auto leading-relaxed">
          Cadastre a turma e suas disciplinas (<code className="font-mono">turma_disciplinas</code>) para configurar
          horários e gerar aulas.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Cabeçalho */}
      <div className="bg-gradient-to-r from-sky-950 via-sky-900 to-sky-800 text-white p-5 rounded-2xl shadow-md border border-sky-700/50 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center space-x-2">
            <span className="p-1.5 rounded-lg bg-sky-700/50 text-sky-200 border border-sky-500/30">
              <Clock className="w-5 h-5" />
            </span>
            <span className="text-[11px] font-black uppercase tracking-widest text-sky-300">
              Módulo de Gestão Acadêmica SIPRO+
            </span>
          </div>
          <h1 className="text-xl font-black tracking-tight text-white">Horários da Turma & Geração de Aulas</h1>
          <p className="text-xs text-sky-200 max-w-2xl">
            Cadastre os horários por dia da semana e gere as aulas reais do período usando o calendário escolar e o
            período letivo da turma.
          </p>
        </div>

        <div className="flex flex-col gap-2 md:items-end">
          <label className="text-[10px] font-black uppercase tracking-widest text-sky-300">Turma</label>
          <select
            value={turmaId}
            onChange={(e) => setTurmaId(e.target.value)}
            className="min-w-[230px] px-3 py-2 rounded-xl bg-sky-900/80 border border-sky-600/60 text-xs font-extrabold text-white outline-none focus:ring-2 focus:ring-sky-400"
          >
            {turmas.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nome}
                {t.turno ? ` — ${t.turno}` : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Abas */}
      <div className="flex border-b border-sky-200 overflow-x-auto no-scrollbar space-x-1">
        <button
          onClick={() => setTab('horarios')}
          className={`flex items-center space-x-2 px-4 py-3 text-xs font-black transition-all border-b-2 cursor-pointer whitespace-nowrap ${
            tab === 'horarios'
              ? 'border-sky-700 text-sky-950 bg-white rounded-t-xl shadow-2xs'
              : 'border-transparent text-slate-600 hover:text-sky-900 hover:bg-sky-100/50'
          }`}
        >
          <Clock className="w-4 h-4 text-sky-700" />
          <span>1. HORÁRIOS DA TURMA ({horarios.length})</span>
        </button>
        <button
          onClick={() => setTab('aulas')}
          className={`flex items-center space-x-2 px-4 py-3 text-xs font-black transition-all border-b-2 cursor-pointer whitespace-nowrap ${
            tab === 'aulas'
              ? 'border-sky-700 text-sky-950 bg-white rounded-t-xl shadow-2xs'
              : 'border-transparent text-slate-600 hover:text-sky-900 hover:bg-sky-100/50'
          }`}
        >
          <Wand2 className="w-4 h-4 text-sky-700" />
          <span>2. GERAR AULAS REAIS</span>
        </button>
      </div>

      {tab === 'horarios' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-3">
            <h2 className="text-xs font-black text-sky-950 uppercase tracking-wider flex items-center gap-2">
              <Plus className="w-4 h-4 text-sky-700" /> Cadastrar horário
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">Dia da semana</label>
                <select
                  value={novoDia}
                  onChange={(e) => setNovoDia(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-sky-400"
                >
                  {DIAS_SEMANA.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.nome}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1 lg:col-span-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">Disciplina</label>
                <select
                  value={novaDisciplina}
                  onChange={(e) => setNovaDisciplina(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-sky-400"
                >
                  {disciplinas.length === 0 && <option value="">Sem disciplinas na turma</option>}
                  {disciplinas.map((d) => (
                    <option key={d.turmaDisciplinaId} value={d.nome}>
                      {d.nome}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">Início</label>
                <input
                  type="time"
                  value={horaInicio}
                  onChange={(e) => setHoraInicio(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-sky-400"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">Término</label>
                <input
                  type="time"
                  value={horaFim}
                  onChange={(e) => setHoraFim(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-sky-400"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                onClick={handleAdicionarHorario}
                disabled={salvandoHorario}
                className="inline-flex items-center space-x-2 px-4 py-2 rounded-xl bg-sky-700 text-white text-xs font-extrabold hover:bg-sky-800 transition-all disabled:opacity-60 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{salvandoHorario ? 'Salvando...' : 'Adicionar horário'}</span>
              </button>
            </div>
          </div>

          {loadingTurma ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs font-bold text-slate-500">
              Carregando horários da turma...
            </div>
          ) : horarios.length === 0 ? (
            <div className="bg-white rounded-2xl border border-amber-200 p-6 text-center space-y-1">
              <Info className="w-6 h-6 text-amber-500 mx-auto" />
              <p className="text-xs font-black text-amber-900 uppercase tracking-wide">Nenhum horário cadastrado</p>
              <p className="text-[11px] font-semibold text-slate-600">
                Sem horário cadastrado não é possível gerar aulas para esta turma.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {DIAS_SEMANA.map((dia) => {
                const lista = horariosPorDia[dia.id] || [];
                if (lista.length === 0) return null;
                return (
                  <div key={dia.id} className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                    <div className="px-3 py-2 bg-sky-50 border-b border-sky-100 flex items-center justify-between">
                      <span className="text-[11px] font-black uppercase tracking-widest text-sky-900">{dia.nome}</span>
                      <span className="text-[10px] font-bold text-sky-700">{lista.length} aula(s)</span>
                    </div>
                    <ul className="divide-y divide-slate-100">
                      {lista.map((h) => {
                        const semVinculo = disciplinasSemVinculo.some((s) => s.id === h.id);
                        return (
                          <li key={h.id} className="px-3 py-2 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-[11px] font-black text-slate-900 truncate">{h.disciplina}</p>
                              <p className="text-[10px] font-semibold text-slate-500">
                                {h.horaInicio} – {h.horaFim}
                                {semVinculo && <span className="ml-1 text-amber-700">• disciplina não vinculada à turma</span>}
                              </p>
                            </div>
                            <button
                              onClick={() => handleExcluirHorario(h.id)}
                              title="Excluir horário"
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'aulas' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-3">
            <h2 className="text-xs font-black text-sky-950 uppercase tracking-wider flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-sky-700" /> Gerar aulas da divisão
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">Disciplina</label>
                <select
                  value={gerDisciplinaId}
                  onChange={(e) => setGerDisciplinaId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-sky-400"
                >
                  {disciplinas.length === 0 && <option value="">Sem disciplinas na turma</option>}
                  {disciplinas.map((d) => (
                    <option key={d.turmaDisciplinaId} value={d.turmaDisciplinaId}>
                      {d.nome}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">Divisão</label>
                <select
                  value={gerDivisaoId}
                  onChange={(e) => {
                    setGerDivisaoId(e.target.value);
                    setPlanejamento(null);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-sky-400"
                >
                  <option value="">Selecione a divisão</option>
                  {divisoes.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.nome}
                      {d.dataInicio && d.dataFim ? ` (${formatarDataBr(d.dataInicio)} a ${formatarDataBr(d.dataFim)})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">Quantidade de aulas</label>
                <input
                  type="number"
                  min={1}
                  value={gerQuantidade}
                  onChange={(e) => {
                    setGerQuantidade(e.target.value);
                    setPlanejamento(null);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-sky-400"
                />
              </div>

              <div className="flex items-end">
                <button
                  onClick={handleCalcular}
                  disabled={planejando}
                  className="w-full inline-flex items-center justify-center space-x-2 px-4 py-2 rounded-xl bg-slate-800 text-white text-xs font-extrabold hover:bg-slate-900 transition-all disabled:opacity-60 cursor-pointer"
                >
                  <CalendarDays className="w-4 h-4" />
                  <span>{planejando ? 'Calculando...' : 'Calcular prévia'}</span>
                </button>
              </div>
            </div>

            {planejamento && (
              <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-black text-sky-950 uppercase tracking-widest">
                    {planejamento.datas.length} data(s) · numeração a partir de Aula{' '}
                    {String(planejamento.proximoNumero).padStart(2, '0')}
                  </p>
                  <button
                    onClick={handleGerar}
                    disabled={gerando || planejamento.datas.length === 0}
                    className="inline-flex items-center space-x-2 px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-extrabold hover:bg-emerald-800 transition-all disabled:opacity-60 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{gerando ? 'Gerando...' : `Gerar ${planejamento.datas.length} aula(s)`}</span>
                  </button>
                </div>

                {planejamento.datas.length > 0 && (
                  <p className="text-[11px] font-semibold text-sky-900 leading-relaxed">
                    Datas: {planejamento.datas.slice(0, 12).map((d) => formatarDataBr(d)).join(', ')}
                    {planejamento.datas.length > 12 ? ` … (+${planejamento.datas.length - 12})` : ''}
                  </p>
                )}

                {planejamento.avisos.map((aviso, idx) => (
                  <p key={idx} className="text-[11px] font-semibold text-amber-800 flex items-start gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {aviso}
                  </p>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-black text-sky-950 uppercase tracking-wider flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-sky-700" /> Aulas registradas
                {disciplinaSelecionada ? ` — ${disciplinaSelecionada.nome}` : ''}
              </h2>
              <span className="text-[10px] font-bold text-slate-500">{aulas.length} aula(s) no banco</span>
            </div>

            {loadingAulas ? (
              <div className="p-8 text-center text-xs font-bold text-slate-500">Carregando aulas...</div>
            ) : aulas.length === 0 ? (
              <div className="p-8 text-center space-y-1">
                <Info className="w-6 h-6 text-slate-400 mx-auto" />
                <p className="text-xs font-black text-slate-700 uppercase tracking-wide">Nenhuma aula registrada</p>
                <p className="text-[11px] font-semibold text-slate-500">
                  Calcule a prévia e gere as aulas para criar os registros reais no banco.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-widest text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-black">Data</th>
                      <th className="px-3 py-2 font-black">Tema</th>
                      <th className="px-3 py-2 font-black">Conteúdo</th>
                      <th className="px-3 py-2 font-black">Divisão</th>
                      <th className="px-3 py-2 font-black">Status</th>
                      <th className="px-3 py-2 font-black text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {aulas.map((aula) => {
                      const draft = rascunhos[aula.id] || { nome: '', descricao: '' };
                      const alterado =
                        draft.nome !== (aula.nome || '') || draft.descricao !== (aula.descricao || '');
                      return (
                        <tr key={aula.id} className="align-top">
                          <td className="px-3 py-2 text-[11px] font-black text-slate-800 whitespace-nowrap">
                            {formatarDataBr(aula.data)}
                          </td>
                          <td className="px-3 py-2 min-w-[150px]">
                            <input
                              value={draft.nome}
                              onChange={(e) =>
                                setRascunhos((prev) => ({ ...prev, [aula.id]: { ...draft, nome: e.target.value } }))
                              }
                              className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-[11px] font-bold text-slate-800 outline-none focus:ring-2 focus:ring-sky-400"
                            />
                          </td>
                          <td className="px-3 py-2 min-w-[220px]">
                            <input
                              value={draft.descricao}
                              onChange={(e) =>
                                setRascunhos((prev) => ({ ...prev, [aula.id]: { ...draft, descricao: e.target.value } }))
                              }
                              className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-[11px] font-semibold text-slate-700 outline-none focus:ring-2 focus:ring-sky-400"
                            />
                          </td>
                          <td className="px-3 py-2 text-[10px] font-bold text-slate-600 whitespace-nowrap">
                            {divisoes.find((d) => d.id === aula.divisaoId)?.nome || '—'}
                          </td>
                          <td className="px-3 py-2 text-[10px] font-bold text-slate-600 whitespace-nowrap">
                            {aula.status || '—'}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <button
                              onClick={() => handleSalvarAula(aula)}
                              disabled={!alterado || salvandoAulaId === aula.id}
                              className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-sky-700 text-white text-[10px] font-extrabold hover:bg-sky-800 transition-all disabled:opacity-40 cursor-pointer"
                            >
                              <Save className="w-3 h-3" />
                              <span>{salvandoAulaId === aula.id ? '...' : 'Salvar'}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
