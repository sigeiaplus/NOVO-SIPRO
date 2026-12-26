import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Info,
  LayoutGrid,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Wand2,
  Wrench,
  X,
} from 'lucide-react';
import { School } from '../../types/student';
import { Divisao } from '../../types/matrizCurricular';
import { fetchDivisoes } from '../../lib/matrizCurricularApi';
import { GridDisciplina, fetchDisciplinasDaTurmaGrid } from '../../lib/siproGridApi';
import {
  AulaRegistro,
  AulaVinculos,
  CalendarioBloqueio,
  DIAS_SEMANA,
  DiagnosticoDivisoes,
  DistribuicaoSemanal,
  HorarioAula,
  PlanejamentoAulas,
  ProfessorRef,
  TurmaHorario,
  atualizarAula,
  corrigirDivisoesDeAulas,
  criarAulaReposicao,
  diagnosticarDivisoesDaEscola,
  diasZerados,
  excluirAula,
  excluirHorario,
  fetchAulaVinculos,
  fetchAulasDaTurmaDisciplina,
  fetchCalendarioEscolar,
  fetchCargaHorariaSemanal,
  fetchDistribuicaoSemanal,
  fetchHorariosDaTurma,
  fetchPeriodoLetivoDaTurma,
  fetchProfessoresDaEscola,
  fetchTurmasDaEscolaHorarios,
  gerarAulasReais,
  normalizarDisciplina,
  planejarAulas,
  salvarDistribuicaoSemanal,
  salvarHorario,
} from '../../lib/horariosAulasApi';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';
import { TurmasCardsSeletor } from '../ui/TurmaCardQuadrado';

interface Props {
  activeSchool: School;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning') => void;
}

interface SlotForm {
  id?: string;
  dia: number;
  posicao: number;
  horaInicio: string;
  horaFim: string;
  disciplina: string;
  turmaDisciplinaId: string;
  professorId: string;
}

const formatarDataBr = (iso?: string | null) => {
  if (!iso) return '—';
  const [a, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
};

const somarMinutos = (hhmm: string, minutos: number): string => {
  const [h, m] = hhmm.split(':').map((n) => Number(n) || 0);
  const total = (((h * 60 + m + minutos) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

/** Cores estáveis por posição da chamada, inspiradas na grade de referência. */
const SLOT_CORES = [
  { badge: 'bg-indigo-100 text-indigo-800', card: 'bg-indigo-50/80 border-indigo-200' },
  { badge: 'bg-orange-100 text-orange-800', card: 'bg-orange-50/80 border-orange-200' },
  { badge: 'bg-emerald-100 text-emerald-800', card: 'bg-emerald-50/80 border-emerald-200' },
  { badge: 'bg-amber-100 text-amber-800', card: 'bg-amber-50/80 border-amber-200' },
  { badge: 'bg-rose-100 text-rose-800', card: 'bg-rose-50/80 border-rose-200' },
  { badge: 'bg-cyan-100 text-cyan-800', card: 'bg-cyan-50/80 border-cyan-200' },
  { badge: 'bg-violet-100 text-violet-800', card: 'bg-violet-50/80 border-violet-200' },
];

export const HorariosAulasMain: React.FC<Props> = ({ activeSchool, onShowToast }) => {

  const [turmas, setTurmas] = useState<TurmaHorario[]>([]);
  const [turmaId, setTurmaId] = useState('');
  const [loadingTurmas, setLoadingTurmas] = useState(true);

  const [disciplinas, setDisciplinas] = useState<GridDisciplina[]>([]);
  const [horarios, setHorarios] = useState<HorarioAula[]>([]);
  const [loadingTurma, setLoadingTurma] = useState(false);

  // Distribuição semanal (quantidade de aulas por dia, por disciplina)
  const [configDisciplina, setConfigDisciplina] = useState('');
  const [distribuicao, setDistribuicao] = useState<DistribuicaoSemanal>({});
  const [distribuicaoSalva, setDistribuicaoSalva] = useState<DistribuicaoSemanal>({});
  const [cargasSemanais, setCargasSemanais] = useState<Record<string, number>>({});
  const [professores, setProfessores] = useState<ProfessorRef[]>([]);
  const [salvandoDistribuicao, setSalvandoDistribuicao] = useState(false);

  // Cadastro/edição de um slot da grade
  const [slotForm, setSlotForm] = useState<SlotForm | null>(null);
  const [salvandoSlot, setSalvandoSlot] = useState(false);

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

  // Correção retroativa de períodos e exclusão de aulas
  const [diagnostico, setDiagnostico] = useState<DiagnosticoDivisoes | null>(null);
  const [carregandoDiagnostico, setCarregandoDiagnostico] = useState(false);
  const [corrigindoDivisoes, setCorrigindoDivisoes] = useState(false);
  const [confirmarCorrecao, setConfirmarCorrecao] = useState(false);
  const [exclusao, setExclusao] = useState<{
    aula: AulaRegistro;
    vinculos: AulaVinculos | null;
    carregando: boolean;
    excluindo: boolean;
  } | null>(null);
  const [reposicaoForm, setReposicaoForm] = useState<{
    aula: AulaRegistro;
    data: string;
    salvando: boolean;
  } | null>(null);

  const turma = useMemo(() => turmas.find((t) => t.id === turmaId) || null, [turmas, turmaId]);
  const disciplinaSelecionada = useMemo(
    () => disciplinas.find((d) => d.turmaDisciplinaId === gerDisciplinaId) || null,
    [disciplinas, gerDisciplinaId]
  );
  const divisaoSelecionada = useMemo(
    () => divisoes.find((d) => d.id === gerDivisaoId) || null,
    [divisoes, gerDivisaoId]
  );

  // ── Turmas e períodos da escola ──────────────────────────────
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
      setTurmaId((prev) => (prev && tRes.data.some((t) => t.id === prev) ? prev : ''));
    }
    carregar();
    return () => {
      ativo = false;
    };
  }, [activeSchool.id, onShowToast]);

  // ── Disciplinas, horários, distribuição e carga horária da turma ──
  const carregarTurma = useCallback(
    async (id: string) => {
      if (!id) {
        setDisciplinas([]);
        setHorarios([]);
        setDistribuicao({});
        setDistribuicaoSalva({});
        return;
      }
      setLoadingTurma(true);
      const [dRes, hRes, distRes, cargaRes, profRes] = await Promise.all([
        fetchDisciplinasDaTurmaGrid(id),
        fetchHorariosDaTurma(id),
        fetchDistribuicaoSemanal(id),
        fetchCargaHorariaSemanal(activeSchool.id),
        fetchProfessoresDaEscola(activeSchool.id),
      ]);
      setLoadingTurma(false);
      if (dRes.error) onShowToast(dRes.error, 'warning');
      if (hRes.error) onShowToast(hRes.error, 'warning');
      if (distRes.error) onShowToast(distRes.error, 'warning');
      if (cargaRes.error) onShowToast(cargaRes.error, 'warning');
      if (profRes.error) onShowToast(profRes.error, 'warning');

      setDisciplinas(dRes.data);
      setHorarios(hRes.data);
      setCargasSemanais(cargaRes.data);
      setProfessores(profRes.data);

      // Quando a disciplina ainda não tem distribuição salva, aproveita a
      // distribuição real já existente em `horarios` como ponto de partida.
      const plano: DistribuicaoSemanal = { ...distRes.data };
      hRes.data.forEach((h) => {
        const chave = normalizarDisciplina(h.disciplina);
        if (!chave) return;
        if (!plano[chave]) plano[chave] = diasZerados();
        if (!distRes.data[chave]) {
          plano[chave][h.diaSemana] = (plano[chave][h.diaSemana] || 0) + 1;
        }
      });
      setDistribuicao(plano);
      setDistribuicaoSalva(plano);

      setGerDisciplinaId((prev) =>
        prev && dRes.data.some((d) => d.turmaDisciplinaId === prev) ? prev : dRes.data[0]?.turmaDisciplinaId || ''
      );
      setConfigDisciplina((prev) =>
        prev && dRes.data.some((d) => normalizarDisciplina(d.nome) === normalizarDisciplina(prev))
          ? prev
          : dRes.data[0]?.nome || ''
      );
    },
    [activeSchool.id, onShowToast]
  );

  useEffect(() => {
    carregarTurma(turmaId);
  }, [turmaId, carregarTurma]);

  // ── Aulas da disciplina selecionada ────────────────────────
  const carregarAulas = useCallback(
    async (turmaDisciplinaId: string) => {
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
    },
    [onShowToast]
  );

  useEffect(() => {
    setPlanejamento(null);
    carregarAulas(gerDisciplinaId);
  }, [gerDisciplinaId, carregarAulas]);

  // ── Diagnóstico das aulas sem período ──────────────────────
  const recarregarDiagnostico = useCallback(async () => {
    setCarregandoDiagnostico(true);
    const res = await diagnosticarDivisoesDaEscola(activeSchool.id);
    setCarregandoDiagnostico(false);
    if (res.error || !res.data) {
      onShowToast(res.error || 'Erro ao analisar as aulas sem período.', 'warning');
      return;
    }
    setDiagnostico(res.data);
  }, [activeSchool.id, onShowToast]);


  // ── Distribuição semanal ───────────────────────────────────
  const chaveConfig = normalizarDisciplina(configDisciplina);
  const diasConfig = distribuicao[chaveConfig] || diasZerados();
  const totalSemanalConfig = DIAS_SEMANA.reduce((soma, d) => soma + (Number(diasConfig[d.id]) || 0), 0);
  const cargaSemanalConfig = cargasSemanais[chaveConfig] || 0;
  const diferencaCarga = totalSemanalConfig - cargaSemanalConfig;
  const distribuicaoAlterada = JSON.stringify(distribuicao) !== JSON.stringify(distribuicaoSalva);
  const configTdId = useMemo(
    () => disciplinas.find((d) => normalizarDisciplina(d.nome) === chaveConfig)?.turmaDisciplinaId || '',
    [disciplinas, chaveConfig]
  );
  const aulasCadastradasConfig = useMemo(
    () =>
      horarios.filter((h) =>
        configTdId
          ? h.turmaDisciplinaId === configTdId ||
            (!h.turmaDisciplinaId && normalizarDisciplina(h.disciplina) === chaveConfig)
          : normalizarDisciplina(h.disciplina) === chaveConfig
      ).length,
    [horarios, configTdId, chaveConfig]
  );

  const atualizarDiaConfig = (dia: number, valor: string) => {
    const numero = Math.max(0, Math.min(99, Math.round(Number(valor) || 0)));
    if (!chaveConfig) return;
    setDistribuicao((prev) => ({
      ...prev,
      [chaveConfig]: { ...(prev[chaveConfig] || diasZerados()), [dia]: numero },
    }));
  };

  const handleSalvarDistribuicao = async () => {
    if (!turmaId) {
      onShowToast('Selecione a turma.', 'warning');
      return;
    }
    setSalvandoDistribuicao(true);
    const res = await salvarDistribuicaoSemanal(turmaId, distribuicao);
    setSalvandoDistribuicao(false);
    if (!res.success) {
      onShowToast(res.error || 'Erro ao salvar a distribuição semanal.', 'warning');
      return;
    }
    setDistribuicaoSalva(distribuicao);
    onShowToast('Distribuição semanal salva.', 'success');
  };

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
      onShowToast('Selecione a período.', 'warning');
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
      turmaDisciplinaId: disciplinaSelecionada.turmaDisciplinaId,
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
    onShowToast(`${res.criadas} aula(s) geradas com sucesso.`, 'success');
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

  const handleCorrigirDivisoes = async () => {
    if (!diagnostico || diagnostico.corrigiveis.length === 0) return;
    setCorrigindoDivisoes(true);
    const res = await corrigirDivisoesDeAulas(diagnostico.corrigiveis, diagnostico.divisoes);
    setCorrigindoDivisoes(false);
    setConfirmarCorrecao(false);

    if (res.error) {
      onShowToast(`Correção interrompida: ${res.error}`, 'warning');
    } else {
      onShowToast(`${res.corrigidas} aula(s) receberam período.`, 'success');
    }

    await recarregarDiagnostico();
    if (gerDisciplinaId) await carregarAulas(gerDisciplinaId);
  };

  const abrirExclusaoAula = async (aula: AulaRegistro) => {
    setExclusao({ aula, vinculos: null, carregando: true, excluindo: false });
    const res = await fetchAulaVinculos(aula.id);
    if (res.error || !res.data) {
      onShowToast(res.error || 'Erro ao consultar os vínculos da aula.', 'warning');
      setExclusao(null);
      return;
    }
    setExclusao((prev) => (prev && prev.aula.id === aula.id ? { ...prev, vinculos: res.data, carregando: false } : prev));
  };

  const confirmarExclusaoAula = async () => {
    if (!exclusao) return;
    setExclusao((prev) => (prev ? { ...prev, excluindo: true } : prev));
    const res = await excluirAula(exclusao.aula.id, { excluirChamadas: true });

    if (!res.success) {
      setExclusao((prev) => (prev ? { ...prev, excluindo: false } : prev));
      onShowToast(res.error || 'Não foi possível excluir a aula.', 'warning');
      return;
    }

    const chamadas = res.chamadasExcluidas || 0;
    onShowToast(
      chamadas > 0 ? `Aula excluída com ${chamadas} chamada(s).` : 'Aula excluída.',
      'info'
    );
    setAulas((prev) => prev.filter((a) => a.id !== exclusao.aula.id));
    setRascunhos((prev) => {
      const copia = { ...prev };
      delete copia[exclusao.aula.id];
      return copia;
    });
    setExclusao(null);
  };

  const handleCriarReposicao = async () => {
    if (!reposicaoForm) return;
    setReposicaoForm((prev) => (prev ? { ...prev, salvando: true } : prev));
    const res = await criarAulaReposicao(reposicaoForm.aula.id, reposicaoForm.data);

    if (res.error || !res.data) {
      setReposicaoForm((prev) => (prev ? { ...prev, salvando: false } : prev));
      onShowToast(res.error || 'Não foi possível criar a reposição.', 'warning');
      return;
    }

    res.data.avisos.forEach((aviso) => onShowToast(aviso, 'warning'));
    onShowToast(`Reposição criada em ${formatarDataBr(res.data.data)}.`, 'success');
    setReposicaoForm(null);
    if (gerDisciplinaId) await carregarAulas(gerDisciplinaId);
    await recarregarDiagnostico();
  };

  // ── Render ─────────────────────────────────────────────────
  if (loadingTurmas) {
    return (
      <CarregandoPadrao tela="distribuição semanal" className="my-6" />
    );
  }

  if (turmas.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-sky-200 shadow-xs p-10 my-6 max-w-3xl mx-auto text-center space-y-3">
        <CalendarDays className="w-10 h-10 text-sky-400 mx-auto" />
        <h2 className="text-sm font-black text-sky-950 uppercase tracking-wider">Nenhuma turma cadastrada para esta escola</h2>
        <p className="text-xs font-semibold text-slate-600 max-w-lg mx-auto leading-relaxed">
          Cadastre a turma e suas disciplinas para configurar a distribuição semanal.
        </p>
      </div>
    );
  }

  if (!turmaId) {
    return (
      <div className="space-y-4 sirede-aulas-selecionar">
        <div>
          <h1 className="text-2xl font-black text-[#08234d]">Distribuição Semanal</h1>
          <p className="text-xs font-semibold text-slate-600 mt-1">1. Selecione a turma. Depois você vai direto para a distribuição dela.</p>
        </div>
        <TurmasCardsSeletor turmas={turmas} turmaId={turmaId}
          onSelecionar={(id) => setTurmaId(id)} />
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
              Módulo de Gestão Acadêmica SIREDE
            </span>
          </div>
          <h1 className="text-xl font-black tracking-tight text-white">Distribuição Semanal</h1>
          <p className="text-xs text-sky-200 max-w-2xl">
            Defina quantas aulas cada disciplina tem por dia, em cards por dia da semana.
          </p>
        </div>

        <div className="shrink-0 text-right space-y-2">
          <p className="text-sm font-extrabold text-white">{turma?.nome || ''}</p>
          <button type="button" onClick={() => setTurmaId('')}
            className="px-4 py-2 rounded-full bg-white text-[#0c326f] text-xs font-extrabold cursor-pointer">Trocar de turma</button>
        </div>
      </div>

      <div className="space-y-4">
          {/* Distribuição semanal */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xs font-black text-sky-950 uppercase tracking-wider flex items-center gap-2">
                <LayoutGrid className="w-4 h-4 text-sky-700" /> Distribuição semanal
              </h2>
              <div className="flex items-center gap-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">Disciplina</label>
                <select
                  value={configDisciplina}
                  onChange={(e) => setConfigDisciplina(e.target.value)}
                  className="min-w-[190px] px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-sky-400"
                >
                  {disciplinas.length === 0 && <option value="">Sem disciplinas na turma</option>}
                  {disciplinas.map((d) => (
                    <option key={d.turmaDisciplinaId} value={d.nome}>
                      {d.nome}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="p-4 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-2">
                {DIAS_SEMANA.map((dia) => (
                  <div key={dia.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-2 space-y-1">
                    <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500">
                      {dia.curto}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={99}
                      value={diasConfig[dia.id] ?? 0}
                      onChange={(e) => atualizarDiaConfig(dia.id, e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-sm font-black text-slate-800 outline-none focus:ring-2 focus:ring-sky-400"
                    />
                    <p className="text-[10px] font-semibold text-slate-400 truncate">{dia.nome}</p>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                  <span className="px-2 py-1 rounded-lg bg-sky-100 text-sky-900">Total semanal: {totalSemanalConfig}</span>

                  {cargaSemanalConfig > 0 ? (
                    <span className="px-2 py-1 rounded-lg bg-slate-200/70 text-slate-700">
                      Carga horária: {cargaSemanalConfig} aulas
                    </span>
                  ) : (
                    <span className="px-2 py-1 rounded-lg bg-slate-200/70 text-slate-600">
                      Carga horária semanal não configurada na programa
                    </span>
                  )}

                  {cargaSemanalConfig > 0 && diferencaCarga === 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-100 text-emerald-900">
                      <Check className="w-3 h-3" /> Igual à carga horária
                    </span>
                  )}
                  {cargaSemanalConfig > 0 && diferencaCarga !== 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-100 text-amber-900">
                      <AlertTriangle className="w-3 h-3" />
                      {diferencaCarga > 0 ? `${diferencaCarga} aula(s) acima` : `${Math.abs(diferencaCarga)} aula(s) abaixo`} da carga horária
                    </span>
                  )}
                </div>

                <button
                  onClick={handleSalvarDistribuicao}
                  disabled={!distribuicaoAlterada || salvandoDistribuicao || !turmaId}
                  className="inline-flex items-center space-x-2 px-3 py-2 rounded-xl bg-sky-700 text-white text-xs font-extrabold hover:bg-sky-800 transition-all disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{salvandoDistribuicao ? 'Salvando...' : distribuicaoAlterada ? 'Salvar distribuição' : 'Distribuição salva'}</span>
                </button>
              </div>

              {totalSemanalConfig === 0 && (
                <p className="text-[11px] font-semibold text-slate-500 flex items-start gap-1.5">
                  <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400" />
                  Informe quantas aulas esta disciplina terá em cada dia. Dias com 0 continuam sem aulas — a
                  distribuição não é igualada automaticamente.
                </p>
              )}
            </div>
          </div>

      </div>

      {/* Modal de criação de reposição */}
      {reposicaoForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-sky-50 flex items-center justify-between">
              <div>
                <h3 className="text-xs font-black text-sky-950 uppercase tracking-wider">Criar reposição</h3>
                <p className="text-[10px] font-semibold text-sky-700">
                  Aula original de {formatarDataBr(reposicaoForm.aula.data)} · {reposicaoForm.aula.nome || 'Sem tema'}
                </p>
              </div>
              <button
                onClick={() => setReposicaoForm(null)}
                className="p-1.5 rounded-lg text-sky-700 hover:bg-sky-100 transition-colors cursor-pointer"
                title="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                  Data da reposição
                </label>
                <input
                  type="date"
                  value={reposicaoForm.data}
                  onChange={(e) => setReposicaoForm((prev) => (prev ? { ...prev, data: e.target.value } : prev))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-sky-400"
                />
              </div>

              <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 space-y-1">
                <p className="text-[11px] font-black text-sky-950">Período herdada da aula original</p>
                <p className="text-[11px] font-semibold text-sky-800">
                  {divisoes.find((d) => d.id === reposicaoForm.aula.divisaoId)?.nome ||
                    'A aula original não tem período. A reposição usará a única período da data original, se existir.'}
                </p>
              </div>

              <p className="text-[11px] font-semibold text-slate-600">
                Turma, disciplina, professor e conteúdo são copiados da aula original. A data da reposição não
                altera a período.
              </p>
            </div>

            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                onClick={() => setReposicaoForm(null)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-extrabold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleCriarReposicao}
                disabled={!reposicaoForm.data || reposicaoForm.salvando}
                className="inline-flex items-center space-x-2 px-4 py-2 rounded-xl bg-sky-700 text-white text-xs font-extrabold hover:bg-sky-800 transition-all disabled:opacity-50 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{reposicaoForm.salvando ? 'Criando...' : 'Criar reposição'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
