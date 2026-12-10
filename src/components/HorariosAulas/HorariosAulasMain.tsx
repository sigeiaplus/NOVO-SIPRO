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
  RefreshCw,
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
  const [tab, setTab] = useState<'horarios' | 'aulas'>('horarios');

  const [turmas, setTurmas] = useState<TurmaHorario[]>([]);
  const [turmaId, setTurmaId] = useState('');
  const [loadingTurmas, setLoadingTurmas] = useState(false);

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

  // Correção retroativa de divisões e exclusão de aulas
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

  // ── Diagnóstico das aulas sem divisão ──────────────────────
  const recarregarDiagnostico = useCallback(async () => {
    setCarregandoDiagnostico(true);
    const res = await diagnosticarDivisoesDaEscola(activeSchool.id);
    setCarregandoDiagnostico(false);
    if (res.error || !res.data) {
      onShowToast(res.error || 'Erro ao analisar as aulas sem divisão.', 'warning');
      return;
    }
    setDiagnostico(res.data);
  }, [activeSchool.id, onShowToast]);

  useEffect(() => {
    if (tab === 'aulas') recarregarDiagnostico();
  }, [tab, recarregarDiagnostico]);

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

  // ── Grade semanal ──────────────────────────────────────────
  const horariosPorDia = useMemo(() => {
    const map: Record<number, HorarioAula[]> = {};
    horarios.forEach((h) => {
      map[h.diaSemana] = [...(map[h.diaSemana] || []), h];
    });
    Object.values(map).forEach((lista) =>
      lista.sort((a, b) => {
        const slotA = Number(a.slot) || 0;
        const slotB = Number(b.slot) || 0;
        if (slotA !== slotB) return slotA - slotB;
        return a.horaInicio.localeCompare(b.horaInicio);
      })
    );
    return map;
  }, [horarios]);

  /**
   * Posições de cada dia = maior quantidade configurada em qualquer disciplina
   * para aquele dia, ou a quantidade já cadastrada (nunca esconde horários).
   * A grade usa a maior posição para definir o número de linhas.
   */
  const posicoesPorDia = useMemo(() => {
    const planejado: Record<number, number> = {};
    DIAS_SEMANA.forEach((dia) => {
      let maior = 0;
      Object.values(distribuicao).forEach((dias) => {
        maior = Math.max(maior, Number(dias?.[dia.id]) || 0);
      });
      planejado[dia.id] = maior;
    });

    const resultado: Record<number, number> = {};
    DIAS_SEMANA.forEach((dia) => {
      resultado[dia.id] = Math.max((horariosPorDia[dia.id] || []).length, planejado[dia.id]);
    });

    // Grade totalmente vazia: mostra uma posição por dia para permitir o
    // primeiro cadastro pelo próprio "+".
    if (DIAS_SEMANA.every((dia) => (resultado[dia.id] || 0) === 0)) {
      DIAS_SEMANA.forEach((dia) => {
        resultado[dia.id] = 1;
      });
    }
    return resultado;
  }, [distribuicao, horariosPorDia]);

  const maxSlots = Math.max(1, ...DIAS_SEMANA.map((d) => posicoesPorDia[d.id] || 0));

  const disciplinasSemVinculo = useMemo(() => {
    const ids = new Set(disciplinas.map((d) => d.turmaDisciplinaId));
    const nomes = new Set(disciplinas.map((d) => normalizarDisciplina(d.nome)));
    return horarios.filter((h) =>
      h.turmaDisciplinaId
        ? !ids.has(h.turmaDisciplinaId)
        : !nomes.has(normalizarDisciplina(h.disciplina))
    );
  }, [horarios, disciplinas]);

  const nomeProfessor = (id?: string | null) =>
    (id && professores.find((p) => p.id === id)?.nome) || '';

  const abrirNovoSlot = (dia: number, posicao: number) => {
    const lista = horariosPorDia[dia] || [];
    const anterior = lista[posicao - 2] || lista[lista.length - 1];
    const inicio = anterior?.horaFim || '13:00';
    const base =
      disciplinas.find((d) => normalizarDisciplina(d.nome) === normalizarDisciplina(configDisciplina)) ||
      disciplinas[0];
    setSlotForm({
      dia,
      posicao,
      horaInicio: inicio,
      horaFim: somarMinutos(inicio, 50),
      disciplina: base?.nome || '',
      turmaDisciplinaId: base?.turmaDisciplinaId || '',
      professorId: base?.professorId || '',
    });
  };

  const abrirEdicao = (dia: number, posicao: number, horario: HorarioAula) => {
    const vinculo =
      horario.turmaDisciplinaId ||
      disciplinas.find((d) => normalizarDisciplina(d.nome) === normalizarDisciplina(horario.disciplina))?.turmaDisciplinaId ||
      '';
    setSlotForm({
      id: horario.id,
      dia,
      posicao,
      horaInicio: horario.horaInicio,
      horaFim: horario.horaFim,
      disciplina: horario.disciplina,
      turmaDisciplinaId: vinculo,
      professorId: horario.professorId || '',
    });
  };

  const abrirPrimeiroLivre = () => {
    for (const dia of DIAS_SEMANA) {
      const lista = horariosPorDia[dia.id] || [];
      if (lista.length < (posicoesPorDia[dia.id] || 0)) {
        abrirNovoSlot(dia.id, lista.length + 1);
        return;
      }
    }
    const listaSegunda = horariosPorDia[1] || [];
    abrirNovoSlot(1, listaSegunda.length + 1);
  };

  const alterarDiaSlot = (dia: number) => {
    setSlotForm((prev) => {
      if (!prev) return prev;
      const posicao = dia === prev.dia ? prev.posicao : (horariosPorDia[dia] || []).length + 1;
      return { ...prev, dia, posicao };
    });
  };

  const alterarDisciplinaSlot = (turmaDisciplinaId: string) => {
    const disciplina = disciplinas.find((d) => d.turmaDisciplinaId === turmaDisciplinaId);
    setSlotForm((prev) =>
      prev
        ? {
            ...prev,
            turmaDisciplinaId,
            disciplina: disciplina?.nome || prev.disciplina,
            professorId: prev.professorId || disciplina?.professorId || '',
          }
        : prev
    );
  };

  const handleSalvarSlot = async () => {
    if (!slotForm) return;
    if (!turmaId) {
      onShowToast('Selecione a turma.', 'warning');
      return;
    }
    if (!slotForm.turmaDisciplinaId || !normalizarDisciplina(slotForm.disciplina)) {
      onShowToast('Selecione a disciplina vinculada à turma.', 'warning');
      return;
    }

    setSalvandoSlot(true);
    const res = await salvarHorario({
      id: slotForm.id,
      turmaId,
      diaSemana: slotForm.dia,
      slot: slotForm.posicao,
      horaInicio: slotForm.horaInicio,
      horaFim: slotForm.horaFim,
      disciplina: slotForm.disciplina,
      turmaDisciplinaId: slotForm.turmaDisciplinaId,
      professorId: slotForm.professorId || null,
    });
    setSalvandoSlot(false);

    if (!res.success) {
      onShowToast(res.error || 'Erro ao salvar horário.', 'warning');
      return;
    }

    if (res.aviso) onShowToast(res.aviso, 'warning');
    onShowToast(slotForm.id ? 'Horário atualizado.' : 'Horário cadastrado com sucesso.', 'success');
    setSlotForm(null);
    const hRes = await fetchHorariosDaTurma(turmaId);
    if (hRes.error) onShowToast(hRes.error, 'warning');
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
    setSlotForm((prev) => (prev?.id === id ? null : prev));
    const hRes = await fetchHorariosDaTurma(turmaId);
    if (hRes.error) onShowToast(hRes.error, 'warning');
    setHorarios(hRes.data);
    setPlanejamento(null);
  };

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

  const handleCorrigirDivisoes = async () => {
    if (!diagnostico || diagnostico.corrigiveis.length === 0) return;
    setCorrigindoDivisoes(true);
    const res = await corrigirDivisoesDeAulas(diagnostico.corrigiveis, diagnostico.divisoes);
    setCorrigindoDivisoes(false);
    setConfirmarCorrecao(false);

    if (res.error) {
      onShowToast(`Correção interrompida: ${res.error}`, 'warning');
    } else {
      onShowToast(`${res.corrigidas} aula(s) receberam divisão.`, 'success');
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
            Defina quantas aulas cada disciplina tem por dia, monte a grade semanal e gere as aulas reais usando o
            calendário escolar e o período letivo da turma.
          </p>
        </div>

        <div className="flex flex-col gap-2 md:items-end">
          <label className="text-[10px] font-black uppercase tracking-widest text-sky-300">Turma</label>
          <select
            value={turmaId}
            onChange={(e) => {
              setSlotForm(null);
              setTurmaId(e.target.value);
            }}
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
          {/* Distribuição semanal */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xs font-black text-sky-950 uppercase tracking-wider flex items-center gap-2">
                <LayoutGrid className="w-4 h-4 text-sky-700" /> 1. Distribuição semanal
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
                      Carga horária semanal não configurada na matriz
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

                  <span className="px-2 py-1 rounded-lg bg-slate-200/70 text-slate-600">
                    Na grade: {aulasCadastradasConfig}
                  </span>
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

          {/* Grade semanal */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xs font-black text-sky-950 uppercase tracking-wider flex items-center gap-2">
                  <CalendarDays className="w-4 h-4 text-sky-700" /> 2. Grade semanal da turma
                </h2>
                <p className="text-[10px] font-semibold text-slate-500">
                  Máximo de {maxSlots} chamada(s) por dia · {horarios.length} horário(s) cadastrado(s)
                  {configDisciplina ? ` · plano de ${configDisciplina}: ${totalSemanalConfig} aula(s)/semana` : ''}
                </p>
              </div>
              <button
                onClick={abrirPrimeiroLivre}
                className="inline-flex items-center space-x-2 px-3 py-2 rounded-xl bg-sky-700 text-white text-xs font-extrabold hover:bg-sky-800 transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Adicionar horário</span>
              </button>
            </div>

            {loadingTurma ? (
              <div className="p-8 text-center text-xs font-bold text-slate-500">Carregando grade semanal...</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[960px] border-collapse">
                  <thead>
                    <tr className="bg-slate-50">
                      <th className="w-[112px] px-3 py-2 text-left text-[10px] font-black uppercase tracking-widest text-slate-500 border-b border-slate-200">
                        Slot
                      </th>
                      {DIAS_SEMANA.map((dia) => (
                        <th key={dia.id} className="px-2 py-2 border-b border-l border-slate-200 text-center">
                          <span className="block text-[10px] font-black uppercase tracking-widest text-slate-700">
                            {dia.nome}
                          </span>
                          <span className="block text-[10px] font-semibold text-slate-400">
                            {posicoesPorDia[dia.id] || 0} posição(ões)
                          </span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from({ length: maxSlots }).map((_, idx) => {
                      const posicao = idx + 1;
                      const cores = SLOT_CORES[idx % SLOT_CORES.length];
                      return (
                        <tr key={posicao} className="align-top">
                          <td className="px-3 py-2 border-b border-slate-100">
                            <span className={`inline-flex items-center px-2 py-1 rounded-lg text-[10px] font-black ${cores.badge}`}>
                              Slot {posicao}
                            </span>
                            <span className="block mt-1 text-[10px] font-semibold text-slate-400">
                              {posicao}ª chamada
                            </span>
                          </td>

                          {DIAS_SEMANA.map((dia) => {
                            const lista = horariosPorDia[dia.id] || [];
                            const horario = lista[posicao - 1];
                            const ativo = posicao <= (posicoesPorDia[dia.id] || 0);
                            const semVinculo = horario && disciplinasSemVinculo.some((s) => s.id === horario.id);

                            return (
                              <td key={dia.id} className="px-2 py-2 border-b border-l border-slate-100">
                                {horario ? (
                                  <div className={`rounded-xl border px-2.5 py-2 space-y-1 ${cores.card}`}>
                                    <p className="text-[11px] font-black text-slate-900 whitespace-nowrap">
                                      {horario.horaInicio}–{horario.horaFim}
                                    </p>
                                    <p
                                      className="text-[10px] font-bold text-slate-700 truncate"
                                      title={semVinculo ? 'Disciplina não vinculada à turma' : horario.disciplina}
                                    >
                                      {horario.disciplina}
                                      {semVinculo && <span className="text-amber-700"> •</span>}
                                    </p>
                                    <p className="text-[10px] font-semibold text-slate-500 truncate">
                                      {nomeProfessor(horario.professorId) || 'Sem professor'}
                                    </p>
                                    <div className="flex items-center gap-1 pt-0.5">
                                      <button
                                        onClick={() => abrirEdicao(dia.id, posicao, horario)}
                                        className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md bg-white/80 border border-slate-200 text-[10px] font-bold text-slate-700 hover:bg-white transition-colors cursor-pointer"
                                      >
                                        <Pencil className="w-3 h-3" /> Editar
                                      </button>
                                      <button
                                        onClick={() => handleExcluirHorario(horario.id)}
                                        title="Excluir horário"
                                        className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-white/80 border border-slate-200 text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                      >
                                        <X className="w-3 h-3" />
                                      </button>
                                    </div>
                                  </div>
                                ) : ativo ? (
                                  <button
                                    onClick={() => abrirNovoSlot(dia.id, posicao)}
                                    title={`Adicionar ${posicao}ª chamada em ${dia.nome}`}
                                    className="w-full min-h-[76px] rounded-xl border-2 border-dashed border-slate-200 text-slate-400 hover:border-sky-400 hover:text-sky-600 hover:bg-sky-50/60 transition-all cursor-pointer flex items-center justify-center"
                                  >
                                    <Plus className="w-4 h-4" />
                                  </button>
                                ) : (
                                  <div className="w-full min-h-[76px] rounded-xl border border-dashed border-slate-100 bg-slate-50/40" />
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-semibold text-slate-500">
              <span>Dias sem aulas são permitidos.</span>
              <span className="text-slate-300">•</span>
              <span>Horários sobrepostos no mesmo dia são bloqueados.</span>
              <span className="text-slate-300">•</span>
              <span>O plano é salvo em <code className="font-mono">turmas.horarios_por_dia</code>.</span>
            </div>
          </div>
        </div>
      )}

      {tab === 'aulas' && (
        <div className="space-y-4">
          {/* Diagnóstico e correção retroativa de divisões */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-xs font-black text-sky-950 uppercase tracking-wider flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-sky-700" /> Aulas antigas sem divisão
                </h2>
                <p className="text-[10px] font-semibold text-slate-500 max-w-2xl">
                  O diagnóstico usa a divisão da aula original nas reposições e, nas demais aulas, a data quando
                  existe uma única divisão para ela. Datas sobrepostas e casos sem identificação segura ficam
                  para análise manual.
                </p>
              </div>
              <button
                onClick={recarregarDiagnostico}
                disabled={carregandoDiagnostico}
                className="inline-flex items-center space-x-2 px-3 py-2 rounded-xl border border-slate-300 text-xs font-extrabold text-slate-700 hover:bg-slate-100 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${carregandoDiagnostico ? 'animate-spin' : ''}`} />
                <span>{carregandoDiagnostico ? 'Analisando...' : 'Reanalisar'}</span>
              </button>
            </div>

            {diagnostico && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Aulas sem divisão</p>
                    <p className="text-lg font-black text-slate-900">{diagnostico.semDivisao}</p>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2">
                    <p className="text-[10px] font-black uppercase tracking-widest text-emerald-700">Correção segura</p>
                    <p className="text-lg font-black text-emerald-900">{diagnostico.corrigiveis.length}</p>
                  </div>
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
                    <p className="text-[10px] font-black uppercase tracking-widest text-amber-700">Análise manual</p>
                    <p className="text-lg font-black text-amber-900">{diagnostico.manuais.length}</p>
                  </div>
                </div>

                {diagnostico.reposicoesHerdadas + diagnostico.reposicoesPorData > 0 && (
                  <p className="text-[11px] font-semibold text-slate-600">
                    {diagnostico.reposicoesHerdadas} reposição(ões) usam a divisão da aula original
                    {diagnostico.reposicoesPorData > 0
                      ? ` · ${diagnostico.reposicoesPorData} sem vínculo usam a única divisão da própria data`
                      : ''}
                    .
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold text-slate-600">
                    {diagnostico.comDivisao} aula(s) já têm divisão. A correção altera só o campo{' '}
                    <code className="font-mono">divisao_id</code> — nenhuma aula é apagada ou recriada.
                  </p>
                  <button
                    onClick={() => setConfirmarCorrecao(true)}
                    disabled={diagnostico.corrigiveis.length === 0 || corrigindoDivisoes}
                    className="inline-flex items-center space-x-2 px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-extrabold hover:bg-emerald-800 transition-all disabled:opacity-50 cursor-pointer"
                  >
                    <Wrench className="w-4 h-4" />
                    <span>Corrigir {diagnostico.corrigiveis.length} aula(s)</span>
                  </button>
                </div>

                {diagnostico.avisos.map((aviso, idx) => (
                  <p key={idx} className="text-[11px] font-semibold text-amber-800 flex items-start gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {aviso}
                  </p>
                ))}

                {diagnostico.manuais.length > 0 && (
                  <details className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
                    <summary className="text-[11px] font-black text-slate-700 cursor-pointer">
                      {diagnostico.manuais.length} aula(s) precisam de análise manual
                    </summary>
                    <ul className="mt-2 space-y-1 max-h-56 overflow-y-auto pr-1">
                      {diagnostico.manuais.slice(0, 50).map((item) => (
                        <li key={item.id} className="text-[10px] font-semibold text-slate-600">
                          <span className="font-black text-slate-800">{formatarDataBr(item.data)}</span>
                          {item.turmaNome ? ` · ${item.turmaNome}` : ''} · {item.detalhe}
                        </li>
                      ))}
                      {diagnostico.manuais.length > 50 && (
                        <li className="text-[10px] font-semibold text-slate-500">
                          … e mais {diagnostico.manuais.length - 50} aula(s).
                        </li>
                      )}
                    </ul>
                  </details>
                )}
              </>
            )}
          </div>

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
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                onClick={() => handleSalvarAula(aula)}
                                disabled={!alterado || salvandoAulaId === aula.id}
                                className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-sky-700 text-white text-[10px] font-extrabold hover:bg-sky-800 transition-all disabled:opacity-40 cursor-pointer"
                              >
                                <Save className="w-3 h-3" />
                                <span>{salvandoAulaId === aula.id ? '...' : 'Salvar'}</span>
                              </button>
                              {!aula.reposicao && (
                                <button
                                  onClick={() => setReposicaoForm({ aula, data: '', salvando: false })}
                                  title="Criar reposição"
                                  aria-label={`Criar reposição da aula de ${formatarDataBr(aula.data)}`}
                                  className="inline-flex items-center justify-center w-7 h-7 rounded-lg border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 transition-colors cursor-pointer"
                                >
                                  <CalendarDays className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                onClick={() => abrirExclusaoAula(aula)}
                                title="Excluir aula"
                                aria-label={`Excluir aula de ${formatarDataBr(aula.data)}`}
                                className="inline-flex items-center justify-center w-7 h-7 rounded-lg border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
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

      {/* Confirmação da correção retroativa de divisões */}
      {confirmarCorrecao && diagnostico && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-xs font-black text-sky-950 uppercase tracking-wider">Confirmar correção das divisões</h3>
              <button
                onClick={() => setConfirmarCorrecao(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 transition-colors cursor-pointer"
                title="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <p className="text-xs font-semibold text-slate-700 leading-relaxed">
                {diagnostico.corrigiveis.length} aula(s) receberão a divisão da aula original (reposições) ou a única
                divisão válida para a data. Somente aulas com <code className="font-mono">divisao_id</code> vazio
                serão alteradas. As demais continuam sem divisão.
              </p>

              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 space-y-1">
                {diagnostico.divisoes
                  .filter((d) => diagnostico.corrigiveis.some((c) => c.divisaoId === d.id))
                  .map((d) => {
                    const quantidade = diagnostico.corrigiveis.filter((c) => c.divisaoId === d.id).length;
                    return (
                      <p key={d.id} className="text-[11px] font-bold text-slate-700 flex justify-between gap-2">
                        <span>{d.nome}</span>
                        <span>{quantidade} aula(s)</span>
                      </p>
                    );
                  })}
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
                <p className="text-[11px] font-semibold text-amber-900">
                  {diagnostico.manuais.length} aula(s) não serão alteradas e ficam na lista de análise manual.
                </p>
              </div>
            </div>

            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                onClick={() => setConfirmarCorrecao(false)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-extrabold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleCorrigirDivisoes}
                disabled={corrigindoDivisoes}
                className="inline-flex items-center space-x-2 px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-extrabold hover:bg-emerald-800 transition-all disabled:opacity-60 cursor-pointer"
              >
                <Wrench className="w-4 h-4" />
                <span>{corrigindoDivisoes ? 'Corrigindo...' : 'Confirmar correção'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmação de exclusão de aula */}
      {exclusao && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-rose-50 flex items-center justify-between">
              <div>
                <h3 className="text-xs font-black text-rose-900 uppercase tracking-wider">Excluir aula</h3>
                <p className="text-[10px] font-semibold text-rose-700">
                  {formatarDataBr(exclusao.aula.data)} · {exclusao.aula.nome || 'Sem tema'}
                </p>
              </div>
              <button
                onClick={() => setExclusao(null)}
                className="p-1.5 rounded-lg text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer"
                title="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              {exclusao.carregando ? (
                <p className="text-xs font-bold text-slate-600">Consultando chamadas e vínculos...</p>
              ) : exclusao.vinculos ? (
                <>
                  {exclusao.vinculos.reposicoes > 0 ? (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 space-y-1">
                      <p className="text-[11px] font-black text-rose-900 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5" /> Exclusão bloqueada
                      </p>
                      <p className="text-[11px] font-semibold text-rose-800">
                        Esta aula é origem de {exclusao.vinculos.reposicoes} reposição(ões). Exclua primeiro as
                        reposições para não quebrar o histórico.
                      </p>
                    </div>
                  ) : exclusao.vinculos.chamadas > 0 ? (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 space-y-1">
                      <p className="text-[11px] font-black text-amber-900 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5" /> Esta aula tem chamadas
                      </p>
                      <p className="text-[11px] font-semibold text-amber-800">
                        {exclusao.vinculos.chamadas} registro(s) de frequência serão excluídos junto com a aula para
                        não deixar chamadas órfãs. Não é possível manter a chamada sem a aula.
                      </p>
                    </div>
                  ) : (
                    <p className="text-[11px] font-semibold text-slate-700">
                      Nenhuma chamada ou reposição vinculada. Somente o registro da aula será excluído.
                    </p>
                  )}

                  <p className="text-[11px] font-semibold text-slate-500">
                    Tema, conteúdo e datas das outras aulas não são alterados. A ação não pode ser desfeita.
                  </p>
                </>
              ) : null}
            </div>

            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                onClick={() => setExclusao(null)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-extrabold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={confirmarExclusaoAula}
                disabled={
                  exclusao.carregando ||
                  exclusao.excluindo ||
                  !exclusao.vinculos ||
                  exclusao.vinculos.reposicoes > 0
                }
                className="inline-flex items-center space-x-2 px-4 py-2 rounded-xl bg-rose-700 text-white text-xs font-extrabold hover:bg-rose-800 transition-all disabled:opacity-50 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>
                  {exclusao.excluindo
                    ? 'Excluindo...'
                    : exclusao.vinculos && exclusao.vinculos.chamadas > 0
                    ? `Excluir aula e ${exclusao.vinculos.chamadas} chamada(s)`
                    : 'Excluir aula'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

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
                <p className="text-[11px] font-black text-sky-950">Divisão herdada da aula original</p>
                <p className="text-[11px] font-semibold text-sky-800">
                  {divisoes.find((d) => d.id === reposicaoForm.aula.divisaoId)?.nome ||
                    'A aula original não tem divisão. A reposição usará a única divisão da data original, se existir.'}
                </p>
              </div>

              <p className="text-[11px] font-semibold text-slate-600">
                Turma, disciplina, professor e conteúdo são copiados da aula original. A data da reposição não
                altera a divisão.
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

      {/* Modal de cadastro/edição de horário */}
      {slotForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <h3 className="text-xs font-black text-sky-950 uppercase tracking-wider">
                  {slotForm.id ? 'Editar horário' : 'Adicionar horário'}
                </h3>
                <p className="text-[10px] font-semibold text-slate-500">
                  {DIAS_SEMANA.find((d) => d.id === slotForm.dia)?.nome} · Slot {slotForm.posicao} ({slotForm.posicao}ª chamada)
                </p>
              </div>
              <button
                onClick={() => setSlotForm(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 transition-colors cursor-pointer"
                title="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">Dia da semana</label>
                <select
                  value={slotForm.dia}
                  onChange={(e) => alterarDiaSlot(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-sky-400"
                >
                  {DIAS_SEMANA.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.nome}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">Posição no dia</label>
                <div className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-black text-slate-700">
                  Slot {slotForm.posicao} · {slotForm.posicao}ª chamada
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">Início</label>
                <input
                  type="time"
                  value={slotForm.horaInicio}
                  onChange={(e) => {
                    const inicio = e.target.value;
                    setSlotForm((prev) =>
                      prev ? { ...prev, horaInicio: inicio, horaFim: prev.horaFim <= inicio ? somarMinutos(inicio, 50) : prev.horaFim } : prev
                    );
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-sky-400"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">Término</label>
                <input
                  type="time"
                  value={slotForm.horaFim}
                  onChange={(e) => setSlotForm((prev) => (prev ? { ...prev, horaFim: e.target.value } : prev))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-sky-400"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">Disciplina</label>
                <select
                  value={slotForm.turmaDisciplinaId}
                  onChange={(e) => alterarDisciplinaSlot(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-sky-400"
                >
                  <option value="">
                    {disciplinas.length === 0 ? 'Sem disciplinas na turma' : 'Selecione a disciplina da turma'}
                  </option>
                  {slotForm.turmaDisciplinaId &&
                    !disciplinas.some((d) => d.turmaDisciplinaId === slotForm.turmaDisciplinaId) && (
                      <option value={slotForm.turmaDisciplinaId}>
                        {slotForm.disciplina || 'Disciplina não vinculada à turma'}
                      </option>
                    )}
                  {disciplinas.map((d) => (
                    <option key={d.turmaDisciplinaId} value={d.turmaDisciplinaId}>
                      {d.nome}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1 sm:col-span-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">Professor responsável</label>
                <select
                  value={slotForm.professorId}
                  onChange={(e) => setSlotForm((prev) => (prev ? { ...prev, professorId: e.target.value } : prev))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-sky-400"
                >
                  <option value="">Sem professor</option>
                  {slotForm.professorId &&
                    !professores.some((p) => p.id === slotForm.professorId) && (
                      <option value={slotForm.professorId}>Professor vinculado ({slotForm.professorId.slice(0, 8)}…)</option>
                    )}
                  {professores.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                      {p.disciplina ? ` — ${p.disciplina}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                onClick={() => setSlotForm(null)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-extrabold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleSalvarSlot}
                disabled={salvandoSlot}
                className="inline-flex items-center space-x-2 px-4 py-2 rounded-xl bg-sky-700 text-white text-xs font-extrabold hover:bg-sky-800 transition-all disabled:opacity-60 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{salvandoSlot ? 'Salvando...' : 'Salvar horário'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
