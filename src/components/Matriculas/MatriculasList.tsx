import { compararTextoAlfabetico } from '../../lib/ordenacao';
import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  Filter,
  Eye,
  Edit,
  GraduationCap,
  History,
  RotateCcw,
  CheckCircle,
  AlertCircle,
  UserCheck,
  Building,
  Calendar,
  Layers,
  ChevronLeft,
  ChevronRight,
  MoreVertical,
  CheckSquare,
  SlidersHorizontal,
  X
} from 'lucide-react';
import { Matricula, MatriculaFilters, SituacaoMatricula } from '../../types/matricula';
import { Student, School } from '../../types/student';
import { fetchTurmasDaEscola, SchoolTurmaOption, saveMatriculasLote, BatchMatriculaUpdates, FiltrosBuscaMatriculas } from '../../lib/matriculasApi';
import { formatDateToDisplay, resolveTurmaName, isTurmaId } from '../../utils/codeAndDateUtils';
import { CustomSelect } from '../ui/CustomSelect';
import { fetchAlunosEncerradosComErro } from '../../lib/encerradosApi';
import { situacaoMatriculaEfetiva } from '../../lib/matriculasContagem';
import { anoLetivoSelecionado } from '../../lib/anoLetivoFiltro';


const textoNormMatricula = (valor?: string | null) =>
  (valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const etapaEnsinoCanonica = (valor?: string | null) => {
  const bruto = (valor || '').trim();
  const norm = textoNormMatricula(bruto);
  const ano = norm.match(/^([1-9])\s*[ºO°]?\s*(ANO)?$/);
  if (ano) return `${ano[1]}º ano`;
  const serie = norm.match(/^([1-3])\s*[ªAºO°]?\s*(SERIE)$/);
  if (serie) return `${serie[1]}ª série`;
  return bruto;
};
const etapaAgregadaCanonica = (valor?: string | null, etapaEnsino?: string | null) => {
  const norm = textoNormMatricula(valor);
  const ensino = etapaEnsinoCanonica(etapaEnsino);
  if (norm.includes('FUNDAMENTAL') || /^[1-9]º ano$/.test(ensino)) return 'Ensino Fundamental';
  if (norm.includes('MEDIO') || /^[1-3]ª série$/.test(ensino)) return 'Ensino Médio';
  if (norm.includes('INFANTIL')) return 'Educação Infantil';
  return (valor || '').trim();
};
const tipoEnsinoCanonico = (valor?: string | null) => {
  const norm = textoNormMatricula(valor);
  if (norm === 'REG' || norm.includes('REGULAR')) return 'Regular';
  if (norm === 'EJA') return 'EJA';
  if (norm.includes('TECNICO')) return 'Técnico';
  return (valor || '').trim();
};
const turnoCanonico = (valor?: string | null) => {
  const norm = textoNormMatricula(valor);
  if (norm === 'MANHA') return 'Manhã';
  if (norm === 'TARDE') return 'Tarde';
  if (norm === 'NOITE') return 'Noite';
  if (norm === 'INTEGRAL') return 'Integral';
  if (norm === 'OUTROS') return 'Outros';
  return (valor || '').trim();
};
const mesmaEtapaEnsino = (a?: string | null, b?: string | null) =>
  etapaEnsinoCanonica(a) === etapaEnsinoCanonica(b);
const mesmaEtapaAgregada = (a: string | null | undefined, b: string | null | undefined, ensinoA?: string | null, ensinoB?: string | null) =>
  etapaAgregadaCanonica(a, ensinoA) === etapaAgregadaCanonica(b, ensinoB);

interface MatriculasListProps {
  matriculas: Matricula[];
  porTurma?: Record<string, number>;
  onBuscar?: (filtros: FiltrosBuscaMatriculas) => Promise<void>;
  allStudents: Student[];
  activeSchool: School;
  onViewMatricula: (matricula: Matricula) => void;
  onEditMatricula: (matricula: Matricula) => void;
  onEnturmarAluno: (matricula: Matricula) => void;
  onChangeSituacao: (matricula: Matricula, novaSituacao: SituacaoMatricula, justificativa?: string) => void;
  onViewHistorico: (alunoId: string) => void;
  onOpenNovaMatricula: () => void;
  onBatchUpdateSuccess?: () => void;
  onShowToast?: (msg: string, type?: 'success' | 'warning' | 'info') => void;
}

export const MatriculasList: React.FC<MatriculasListProps> = ({
  matriculas,
  onBuscar,
  allStudents,
  activeSchool,
  onViewMatricula,
  onEditMatricula,
  onEnturmarAluno,
  onChangeSituacao,
  onViewHistorico,
  onOpenNovaMatricula,
  onBatchUpdateSuccess,
  onShowToast,
}) => {
  // Filters state
  const anoFiltroGlobal = anoLetivoSelecionado(activeSchool.id);
  const [filters, setFilters] = useState<MatriculaFilters>({
    anoLetivo: anoFiltroGlobal ? String(anoFiltroGlobal) : 'TODOS',
    turma: 'TODAS',
    serie: 'TODAS',
    tipoEnsino: 'TODOS',
    etapaAgregada: 'TODAS',
    turno: 'TODOS',
    situacao: 'TODAS',
    nomeAluno: '',
    simade: '',
    cpf: '',
    inep: '',
  });

  // Situacao Modal State
  const [situacaoModalMatricula, setSituacaoModalMatricula] = useState<Matricula | null>(null);
  const [targetSituacao, setTargetSituacao] = useState<SituacaoMatricula>('Ativa');
  const [justificativaSituacao, setJustificativaSituacao] = useState('');
  const [dataEncerramentoSituacao, setDataEncerramentoSituacao] = useState('');
  const [justificativaLote, setJustificativaLote] = useState('');

  // Batch Edit Modal State
  const [showBatchModal, setShowBatchModal] = useState<boolean>(false);
  const [batchSaving, setBatchSaving] = useState<boolean>(false);
  const [applySituacao, setApplySituacao] = useState<boolean>(false);
  const [batchSituacao, setBatchSituacao] = useState<SituacaoMatricula>('Ativa');
  const [applyTurma, setApplyTurma] = useState<boolean>(false);
  const [batchTurma, setBatchTurma] = useState<string>('');
  const [applySerie, setApplySerie] = useState<boolean>(false);
  const [batchSerie, setBatchSerie] = useState<string>('');
  const [applyAno, setApplyAno] = useState<boolean>(false);
  const [batchAno, setBatchAno] = useState<string>(anoFiltroGlobal ? String(anoFiltroGlobal) : String(new Date().getFullYear()));

  // Multiselect state
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [filtroNascimento, setFiltroNascimento] = useState('');
  const [filtroFiliacao, setFiltroFiliacao] = useState('');
  const [mostrarMaisFiltros, setMostrarMaisFiltros] = useState(false);

  const toggleSelectAll = () => {
    if (selectedIds.length === filteredMatriculas.length && filteredMatriculas.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredMatriculas.map((item) => item.id));
    }
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // Pagination state
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [itemsPerPage, setItemsPerPage] = useState(25);

  // School turmas loaded from database/config
  const [dbTurmas, setDbTurmas] = useState<SchoolTurmaOption[]>([]);
  const [erroTurmas, setErroTurmas] = useState<string | null>(null);
  const [recarregarTurmas, setRecarregarTurmas] = useState(0);

  useEffect(() => {
    let ativo = true;
    fetchTurmasDaEscola(activeSchool.id, allStudents).then(({ data, error }) => {
      if (!ativo) return;
      setDbTurmas(data);
      setErroTurmas(error);
    });
    return () => { ativo = false; };
  }, [activeSchool.id, allStudents, recarregarTurmas]);

  const [alunosEncerrados, setAlunosEncerrados] = useState<Set<string>>(new Set());
  const [erroEncerrados, setErroEncerrados] = useState<string | null>(null);
  useEffect(() => {
    let ativo = true;
    fetchAlunosEncerradosComErro(activeSchool.id).then(({ data, error }) => {
      if (!ativo) return;
      setAlunosEncerrados(data);
      setErroEncerrados(error);
    });
    return () => { ativo = false; };
  }, [activeSchool.id, recarregarTurmas]);

  // Extract unique filter options dynamically from records and school turmas
  const anosLetivosDisponiveis = useMemo(() => {
    const setAnos = new Set(matriculas.map((m) => String(m.anoLetivo)));
    if (anoFiltroGlobal) setAnos.add(String(anoFiltroGlobal));
    return Array.from(setAnos).sort().reverse();
  }, [matriculas, anoFiltroGlobal]);

  const seriesDisponiveis = useMemo(() => {
    const setSeries = new Set<string>();
    matriculas.forEach((m) => {
      const etapaEnsino = etapaEnsinoCanonica(m.etapaEnsino || m.serie); if (etapaEnsino) setSeries.add(etapaEnsino);
    });
    dbTurmas.forEach((t) => { const etapaEnsino = etapaEnsinoCanonica(t.serie); if (etapaEnsino) setSeries.add(etapaEnsino); });
    return Array.from(setSeries);
  }, [matriculas, dbTurmas]);

  const opcoesUnicas = (valores: (string | null | undefined)[]) =>
    [...new Set(valores.map((v) => (v || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const tiposEnsinoDisponiveis = useMemo(
    () => opcoesUnicas([...matriculas.map((m) => tipoEnsinoCanonico(m.tipoEnsino)), 'Regular', 'EJA', 'Técnico']),
    [matriculas],
  );
  const etapasAgregadasDisponiveis = useMemo(
    () => opcoesUnicas([
      ...matriculas.map((m) => etapaAgregadaCanonica(m.etapaAgregada, m.etapaEnsino || m.serie)),
      ...dbTurmas.map((t) => etapaAgregadaCanonica(t.etapaAgregada || t.nivel, t.serie)),
    ]),
    [matriculas, dbTurmas],
  );
  const turnosDisponiveis = useMemo(
    () => opcoesUnicas([...matriculas.map((m) => turnoCanonico(m.turno)), ...dbTurmas.map((t) => turnoCanonico(t.turno)), 'Manhã', 'Tarde', 'Noite', 'Integral', 'Outros']),
    [matriculas, dbTurmas],
  );

  const cardsEtapas = useMemo(() => {
    const mapa = new Map<string, { etapaAgregada: string; etapaEnsino: string; total: number }>();
    matriculas.forEach((m) => {
      const etapaEnsino = etapaEnsinoCanonica(m.etapaEnsino || m.serie);
      const etapaAgregada = etapaAgregadaCanonica(m.etapaAgregada, etapaEnsino);
      if (!etapaEnsino && !etapaAgregada) return;
      const chave = `${etapaAgregada}|${etapaEnsino}`;
      const atual = mapa.get(chave) || { etapaAgregada, etapaEnsino, total: 0 };
      atual.total += 1;
      mapa.set(chave, atual);
    });
    return [...mapa.values()].sort((x, y) =>
      `${x.etapaAgregada} ${x.etapaEnsino}`.localeCompare(`${y.etapaAgregada} ${y.etapaEnsino}`, 'pt-BR'));
  }, [matriculas]);

  // Filtered matrículas: lista completa da escola/ano; campos do topo
  // são filtros comuns (diferente de Pesquisar Alunos, que segue LGPD).
  // Lista completa no servidor, escopada por escola e ano letivo.
  // Os campos do topo apenas filtram o que já pode ser mostrado.
  useEffect(() => {
    if (!onBuscar) return;
    const timer = setTimeout(() => {
      void onBuscar({
        anoLetivo: filters.anoLetivo !== 'TODOS' ? Number(filters.anoLetivo) : undefined,
        situacao: filters.situacao !== 'TODAS' ? filters.situacao : undefined,
        serie: filters.serie !== 'TODAS' ? filters.serie : undefined,
        tipoEnsino: filters.tipoEnsino && filters.tipoEnsino !== 'TODOS' ? filters.tipoEnsino : undefined,
        etapaAgregada: filters.etapaAgregada && filters.etapaAgregada !== 'TODAS' ? filters.etapaAgregada : undefined,
        etapaEnsino: filters.serie !== 'TODAS' ? filters.serie : undefined,
        turno: filters.turno && filters.turno !== 'TODOS' ? filters.turno : undefined,
        nomeAluno: filters.nomeAluno, nascimento: filtroNascimento,
        filiacao: filtroFiliacao, cpf: filters.cpf,
        inep: filters.inep, codigoMatricula: filters.simade,
      });
    }, 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, filtroNascimento, filtroFiliacao]);
  const filteredMatriculas = useMemo(() => {
    return [...matriculas].sort((a: any, b: any) =>
      compararTextoAlfabetico(a.alunoNome || allStudents.find((x) => x.id === a.alunoId)?.nomeCompleto || '', b.alunoNome || allStudents.find((x) => x.id === b.alunoId)?.nomeCompleto || '') ||
      compararTextoAlfabetico(a.id, b.id)).filter((m) => {
      const aluno = allStudents.find((a) => a.id === m.alunoId);
      if (filtroNascimento.trim()) {
        const nasc = (aluno?.dataNascimento || '').replace(/\D/g, '');
        const busca = filtroNascimento.replace(/\D/g, '');
        const invertida = busca.length === 8 ? busca.slice(4) + busca.slice(2, 4) + busca.slice(0, 2) : busca;
        if (!nasc.includes(busca) && !nasc.includes(invertida)) return false;
      }
      if (filtroFiliacao.trim() && !(aluno?.filiacao || []).some((f) => f.nome.toLowerCase().includes(filtroFiliacao.trim().toLowerCase()))) return false;
      if (filters.anoLetivo !== 'TODOS' && String(m.anoLetivo) !== filters.anoLetivo) {
        return false;
      }
      if (filters.serie !== 'TODAS' && !mesmaEtapaEnsino(m.etapaEnsino || m.serie, filters.serie)) {
        return false;
      }
      if (filters.tipoEnsino && filters.tipoEnsino !== 'TODOS' && tipoEnsinoCanonico(m.tipoEnsino) !== tipoEnsinoCanonico(filters.tipoEnsino)) return false;
      if (filters.etapaAgregada && filters.etapaAgregada !== 'TODAS' && !mesmaEtapaAgregada(m.etapaAgregada, filters.etapaAgregada, m.etapaEnsino || m.serie, filters.serie)) return false;
      if (filters.turno && filters.turno !== 'TODOS' && turnoCanonico(m.turno) !== turnoCanonico(filters.turno)) return false;
      if (filters.situacao !== 'TODAS' &&
          situacaoMatriculaEfetiva(m.situacao, alunosEncerrados.has(m.alunoId)) !== filters.situacao) {
        return false;
      }
      if (filters.nomeAluno.trim()) {
        const query = filters.nomeAluno.toLowerCase();
        const nome = (m.alunoNome || '').toLowerCase();
        if (!nome.includes(query)) return false;
      }
      if (filters.simade.trim()) {
        const query = filters.simade.trim().toLowerCase();
        const simade = (m.alunoSimade || '').toLowerCase();
        if (!simade.includes(query)) return false;
      }
      if (filters.cpf.trim()) {
        const query = filters.cpf.replace(/\D/g, '');
        const cpf = (m.alunoCpf || '').replace(/\D/g, '');
        if (!cpf.includes(query)) return false;
      }
      if (filters.inep.trim()) {
        const query = filters.inep.trim();
        const inep = (m.alunoInep || '').trim();
        if (!inep.includes(query)) return false;
      }
      return true;
    });
  }, [matriculas, filters , filtroNascimento, filtroFiliacao, allStudents, alunosEncerrados]);

  // Paginated matrículas
  const totalPages = Math.ceil(filteredMatriculas.length / itemsPerPage) || 1;
  const paginatedMatriculas = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredMatriculas.slice(start, start + itemsPerPage);
  }, [filteredMatriculas, currentPage, itemsPerPage]);

  const handleResetFilters = () => {
    setFilters({
      anoLetivo: anoFiltroGlobal ? String(anoFiltroGlobal) : 'TODOS',
      turma: 'TODAS',
      serie: 'TODAS',
      tipoEnsino: 'TODOS',
      etapaAgregada: 'TODAS',
      turno: 'TODOS',
      situacao: 'TODAS',
      nomeAluno: '',
      simade: '',
      cpf: '',
      inep: '',
    });
    setFiltroNascimento(''); setFiltroFiliacao('');
    setCurrentPage(1);
  };

  const handleConfirmBatchSave = async () => {
    if (selectedIds.length === 0) return;

    const updates: BatchMatriculaUpdates = {};
    if (applySituacao) updates.situacao = batchSituacao;
    if (applyTurma) {
      if (batchTurma === 'SEM_TURMA' || !batchTurma) {
        updates.turmaId = '';
        updates.turmaNome = '';
      } else {
        const matched = dbTurmas.find((t) => t.nome === batchTurma);
        updates.turmaNome = batchTurma;
        updates.turmaId = matched?.id || `t-${batchTurma}`;
      }
    }
    if (applySerie) updates.serie = batchSerie;
    if (applyAno) updates.anoLetivo = Number(batchAno) || anoFiltroGlobal || new Date().getFullYear();
    if (justificativaLote.trim().length < 3) { onShowToast?.('Informe a justificativa da alteração em lote.','warning'); return; }
    if (applyAno || applySerie) { onShowToast?.('Ano letivo e etapa de ensino não são alterados em lote.','warning'); return; }
    updates.justificativa = justificativaLote.trim();

    setBatchSaving(true);
    try {
      const res = await saveMatriculasLote(selectedIds, updates, activeSchool.id, matriculas);
      if (res.success) {
        if (onShowToast) {
          onShowToast(`${res.updatedCount} matrícula(s) alterada(s) em lote com sucesso!`, 'success');
        }
        setShowBatchModal(false);
        setSelectedIds([]);
        if (onBatchUpdateSuccess) {
          await onBatchUpdateSuccess();
        }
      } else if (onShowToast) {
        onShowToast(res.error || 'Erro ao alterar dados em lote.', 'warning');
      }
    } catch (err) {
      console.error('Erro ao salvar em lote:', err);
      if (onShowToast) {
        onShowToast('Erro ao salvar lote de matrículas.', 'warning');
      }
    } finally {
      setBatchSaving(false);
    }
  };

  return (
    <div className="w-full min-w-0 space-y-5 animate-fade-in">
      
      {/* Top Bar with School Context & Primary CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center space-x-2 text-xs text-sky-800 font-extrabold uppercase tracking-wider">
            <Building className="w-4 h-4 text-sky-600" />
            <span>Unidade Escolar: {activeSchool.name}</span>
          </div>
          <h2 className="text-lg font-black text-slate-900 mt-0.5">
            Consulta de Matrículas Ativas e Históricas
          </h2>
        </div>

        <button
          onClick={onOpenNovaMatricula}
          className="px-4 py-2.5 bg-sky-600 hover:bg-sky-700 text-white font-extrabold text-xs rounded-xl shadow-md transition-all flex items-center justify-center space-x-2 cursor-pointer active:scale-98"
        >
          <GraduationCap className="w-4.5 h-4.5" />
          <span>Nova Matrícula</span>
        </button>
      </div>

      {/* Etapas: filtro principal de Matrículas, sem cards de turma */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <h3 className="text-xs font-black text-slate-800 uppercase tracking-wider">Etapas</h3>
        {(erroTurmas || erroEncerrados) ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3">
            <p className="text-xs font-bold text-red-800">{erroTurmas || erroEncerrados}</p>
            <button type="button" onClick={() => setRecarregarTurmas((n) => n + 1)} className="cursor-pointer rounded-lg bg-[#0C326F] px-3 py-1.5 text-[11px] font-extrabold text-white">Tentar de novo</button>
          </div>
        ) : cardsEtapas.length === 0 ? (
          <p className="text-xs font-semibold text-slate-500">Nenhuma etapa encontrada.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {cardsEtapas.map((card) => {
              const selecionada = mesmaEtapaAgregada(filters.etapaAgregada, card.etapaAgregada, filters.serie, card.etapaEnsino) && mesmaEtapaEnsino(filters.serie, card.etapaEnsino);
              return (
                <button key={`${card.etapaAgregada}|${card.etapaEnsino}`} type="button" aria-pressed={selecionada}
                  onClick={() => { setFilters({ ...filters, etapaAgregada: selecionada ? 'TODAS' : (card.etapaAgregada || 'TODAS'), serie: selecionada ? 'TODAS' : (card.etapaEnsino || 'TODAS') }); setCurrentPage(1); }}
                  className={`min-h-[132px] w-full max-w-sm cursor-pointer rounded-2xl border p-4 text-left transition-all ${selecionada ? 'border-[#12A437] bg-emerald-50 ring-2 ring-[#12A437]/30' : 'border-slate-200 bg-slate-50 hover:border-[#0C326F]'}`}>
                  <span className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500">{card.etapaAgregada || 'Etapa agregada'}</span>
                  <span className="mt-1 block text-xl font-black text-[#0C326F]">{card.etapaEnsino || 'Etapa de ensino'}</span>
                  <span className="mt-2 block text-sm font-bold text-slate-600">{card.total} matrícula(s)</span>
                </button>
              );
            })}
          </div>
        )}
        {(filters.etapaAgregada !== 'TODAS' || filters.serie !== 'TODAS') && (
          <p className="text-[11px] font-bold text-sky-800">Mostrando matrículas da etapa selecionada. Clique no card de novo para limpar.</p>
        )}
      </div>

      {/* FILTROS DE BUSCA */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-black text-slate-800 uppercase tracking-wider">
              <Filter className="w-4 h-4 shrink-0 text-sky-600" />
              <span>Filtrar matrículas</span>
            </div>
            <p className="mt-1 text-xs font-semibold text-slate-500">
              Lista completa da escola no ano letivo. Use os campos para filtrar.
            </p>
          </div>

          <button
            type="button"
            onClick={handleResetFilters}
            className="inline-flex shrink-0 items-center gap-1 self-start text-[11px] font-bold text-sky-600 hover:text-sky-800 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Limpar filtros</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-[11px] font-extrabold text-slate-700 mb-1">Nome do estudante</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Buscar por nome..."
                value={filters.nomeAluno}
                onChange={(e) => { setFilters({ ...filters, nomeAluno: e.target.value }); setCurrentPage(1); }}
                style={{ paddingLeft: '2.75rem' }}
                className="w-full pr-3 py-2.5 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-medium bg-slate-50/50"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-extrabold text-slate-700 mb-1">Data de nascimento</label>
            <input
              type="text"
              inputMode="numeric"
              placeholder="DD/MM/AAAA"
              value={filtroNascimento}
              onChange={(e) => {
                const digitos = e.target.value.replace(/\D/g, '').slice(0, 8);
                const formatado = digitos.length > 4
                  ? `${digitos.slice(0, 2)}/${digitos.slice(2, 4)}/${digitos.slice(4)}`
                  : digitos.length > 2 ? `${digitos.slice(0, 2)}/${digitos.slice(2)}` : digitos;
                setFiltroNascimento(formatado);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl font-medium bg-slate-50/50"
            />
          </div>
        </div>

        <button
          type="button"
          aria-expanded={mostrarMaisFiltros}
          onClick={() => setMostrarMaisFiltros((v) => !v)}
          className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-extrabold text-[#0C326F] hover:border-[#12A437]"
        >
          <SlidersHorizontal className="h-4 w-4" />
          {mostrarMaisFiltros ? 'Menos filtros' : 'Mais filtros'}
        </button>

        {mostrarMaisFiltros && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <CustomSelect
              label="Ano Letivo"
              value={filters.anoLetivo}
              onChange={(val) => { setFilters({ ...filters, anoLetivo: val }); setCurrentPage(1); }}
              options={[{ value: 'TODOS', label: 'Todos os Anos' }, ...anosLetivosDisponiveis.map((a) => ({ value: a, label: a }))]}
            />
            <CustomSelect
              label="Situação da Matrícula"
              value={filters.situacao}
              onChange={(val) => { setFilters({ ...filters, situacao: val }); setCurrentPage(1); }}
              options={[
                { value: 'TODAS', label: 'Todas as Situações' },
                { value: 'Ativa', label: 'Ativa' },
                { value: 'Pendente', label: 'Pendente' },
                { value: 'Concluída', label: 'Concluída' },
                { value: 'Transferida', label: 'Transferida' },
                { value: 'Cancelada', label: 'Cancelada' },
                { value: 'Abandono', label: 'Abandono' },
                { value: 'Falecido', label: 'Falecido' },
              ]}
            />
            <CustomSelect
              label="Etapa de ensino"
              value={filters.serie}
              onChange={(val) => { setFilters({ ...filters, serie: val }); setCurrentPage(1); }}
              options={[{ value: 'TODAS', label: 'Todas as etapas de ensino' }, ...seriesDisponiveis.map((s) => ({ value: s, label: s }))]}
            />
            <CustomSelect
              label="Tipo de ensino"
              value={filters.tipoEnsino || 'TODOS'}
              onChange={(val) => { setFilters({ ...filters, tipoEnsino: val }); setCurrentPage(1); }}
              options={[{ value: 'TODOS', label: 'Todos os tipos' }, ...tiposEnsinoDisponiveis.map((v) => ({ value: v, label: v }))]}
            />
            <CustomSelect
              label="Etapa agregada"
              value={filters.etapaAgregada || 'TODAS'}
              onChange={(val) => { setFilters({ ...filters, etapaAgregada: val }); setCurrentPage(1); }}
              options={[{ value: 'TODAS', label: 'Todas as etapas agregadas' }, ...etapasAgregadasDisponiveis.map((v) => ({ value: v, label: v }))]}
            />
            <CustomSelect
              label="Turno"
              value={filters.turno || 'TODOS'}
              onChange={(val) => { setFilters({ ...filters, turno: val }); setCurrentPage(1); }}
              options={[{ value: 'TODOS', label: 'Todos os turnos' }, ...turnosDisponiveis.map((v) => ({ value: v, label: v }))]}
            />
            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 mb-1">Matrícula</label>
              <input type="text" placeholder="Ex: 10123456" value={filters.simade}
                onChange={(e) => { setFilters({ ...filters, simade: e.target.value }); setCurrentPage(1); }}
                className="w-full px-3 py-2 text-xs border border-sky-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-sky-50/40 text-sky-950 font-mono" />
            </div>
            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 mb-1">Código INEP</label>
              <input type="text" placeholder="Ex: 1192837401" value={filters.inep}
                onChange={(e) => { setFilters({ ...filters, inep: e.target.value }); setCurrentPage(1); }}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-medium bg-slate-50/50 font-mono" />
            </div>
            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 mb-1">Filiação</label>
              <input type="text" placeholder="Filiação 1 ou 2" value={filtroFiliacao}
                onChange={(e) => { setFiltroFiliacao(e.target.value); setCurrentPage(1); }}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl font-medium bg-slate-50/50" />
            </div>
            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 mb-1">CPF do Estudante</label>
              <input type="text" placeholder="000.000.000-00" value={filters.cpf}
                onChange={(e) => { setFilters({ ...filters, cpf: e.target.value }); setCurrentPage(1); }}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-medium bg-slate-50/50 font-mono" />
            </div>
          </div>
        )}
      </div>

      {/* Batch Actions Bar */}
      {selectedIds.length > 0 && (
        <div className="bg-gradient-to-r from-sky-900 via-sky-850 to-indigo-950 text-white p-3.5 rounded-2xl flex flex-wrap items-center justify-between gap-3 shadow-lg animate-in fade-in">
          <div className="flex items-center space-x-3">
            <span className="w-7 h-7 rounded-xl bg-sky-500/30 border border-sky-400/40 text-sky-200 flex items-center justify-center text-xs font-black shadow-inner">
              {selectedIds.length}
            </span>
            <div>
              <p className="text-xs font-extrabold text-white">
                {selectedIds.length} matrícula(s) selecionada(s)
              </p>
              <p className="text-[10px] text-sky-200/80">
                Ações em massa para os estudantes selecionados nesta lista
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={() => setShowBatchModal(true)}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs cursor-pointer transition-all shadow-md flex items-center space-x-1.5 active:scale-95"
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>Alterar Dados em Lote</span>
            </button>

            <button
              onClick={() => setSelectedIds([])}
              className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-sky-100 text-xs font-bold cursor-pointer transition-all"
            >
              Desmarcar Todas
            </button>
          </div>
        </div>
      )}

      {/* LISTAGEM DE MATRÍCULAS (TABELA) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        
        <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm font-bold text-slate-700">
            Exibindo <strong className="text-sky-700">{filteredMatriculas.length}</strong> matrícula(s) da lista completa
          </div>
          <label className="flex items-center gap-2 text-xs font-extrabold text-slate-700">
            Por página
            <select
              value={itemsPerPage}
              onChange={(e) => { setItemsPerPage(Number(e.target.value)); setCurrentPage(1); }}
              className="cursor-pointer rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-extrabold text-[#0C326F]"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </label>
        </div>

        {paginatedMatriculas.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="w-12 h-12 bg-sky-50 text-sky-600 rounded-2xl flex items-center justify-center mx-auto">
              <GraduationCap className="w-6 h-6" />
            </div>
            <p className="text-sm font-bold text-slate-800">
              'Nenhuma matrícula encontrada com os filtros selecionados.'
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Tente redefinir os filtros ou clique em "Nova Matrícula" para registrar um estudante nesta escola.
            </p>
            <button
              onClick={handleResetFilters}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-all cursor-pointer inline-flex items-center space-x-1.5 mt-2"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restaurar Filtros</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1220px] text-left border-collapse">
              <thead>
                <tr className="bg-slate-100/80 text-slate-700 text-xs font-black uppercase tracking-wider border-b border-slate-200">
                  <th className="py-4 px-4 text-center w-10">
                    <input
                      type="checkbox"
                      checked={selectedIds.length === filteredMatriculas.length && filteredMatriculas.length > 0}
                      onChange={toggleSelectAll}
                      className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer"
                    />
                  </th>
                  <th className="py-4 px-4">Estudante / Filiação</th>
                  <th className="py-4 px-4">Matrícula / INEP / CPF</th>
                  <th className="py-4 px-4">Nascimento</th>
                  <th className="py-4 px-4 text-center">Ano</th>
                  <th className="py-4 px-4">Etapa de ensino</th>
                  <th className="py-4 px-4">Turma</th>
                  <th className="py-4 px-4 text-center">Data Matrícula</th>
                  <th className="py-4 px-4 text-center">Situação</th>
                  <th className="py-4 px-4 text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-[13px]">
                {paginatedMatriculas.map((m) => {
                  const isSelected = selectedIds.includes(m.id);
                  return (
                    <tr
                      key={m.id}
                      className={`transition-all group ${
                        isSelected ? 'bg-sky-100/70 hover:bg-sky-100' : 'hover:bg-sky-50/50'
                      }`}
                    >
                      <td className="py-4 px-4 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectRow(m.id)}
                          className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer"
                        />
                      </td>
                    
                    {/* Aluno */}
                    <td className="py-4 px-4 font-bold text-slate-900">
                      <div className="flex items-start space-x-2.5">
                        <div className="p-2 rounded-xl bg-sky-100 text-sky-800 font-black shrink-0 mt-0.5">
                          {m.alunoNome ? m.alunoNome.charAt(0) : 'A'}
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="font-extrabold text-slate-900 group-hover:text-sky-700 transition-colors">
                              {m.alunoNome || 'Estudante Não Identificado'}
                            </p>
                            {allStudents.find((s) => s.id === m.alunoId)?.remanejado && (
                              <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-extrabold bg-emerald-600 text-white uppercase tracking-wider border border-emerald-700 shadow-2xs">
                                REMANEJADO
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-slate-500 font-medium">
                            Filiação 1: {m.alunoFiliacao1 || m.alunoFiliacaoMae || 'Não informada'}
                          </p>
                        </div>
                      </div>
                    </td>

                    {/* Matrícula / INEP / CPF */}
                    <td className="py-4 px-4 font-mono font-medium text-slate-700">
                      <div className="space-y-0.5">
                        <span className="inline-block bg-sky-100 text-sky-900 font-black text-[10px] px-1.5 py-0.2 rounded border border-sky-300">
                          Matrícula: {m.alunoSimade || '--'}
                        </span>
                        <span className="block text-slate-800 font-bold text-[11px]">INEP: {m.alunoInep || '--'}</span>
                        <span className="text-[10px] text-slate-500 block">CPF: {m.alunoCpf || '--'}</span>
                      </div>
                    </td>

                    {/* Data Nascimento */}
                    <td className="py-4 px-4 text-slate-700 font-medium whitespace-nowrap">
                      {formatDateToDisplay(m.alunoDataNascimento) || '--'}
                    </td>

                    {/* Ano Letivo */}
                    <td className="py-4 px-4 text-center font-black text-sky-900">
                      {m.anoLetivo}
                    </td>

                    {/* Série */}
                    <td className="py-4 px-4 font-semibold text-slate-800">
                      {etapaEnsinoCanonica(m.etapaEnsino || m.serie)}
                    </td>

                    {/* Turma */}
                    <td className="py-4 px-4">
                      {(() => {
                        const name = resolveTurmaName(m.turmaNome, m.turmaId, dbTurmas);
                        return name ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-sky-100 text-sky-900 font-extrabold text-[11px] border border-sky-200">
                            {name}
                          </span>
                        ) : (
                          <span className="text-amber-700 bg-amber-50 px-2 py-0.5 rounded text-[10px] font-bold border border-amber-200">
                            Não enturmado
                          </span>
                        );
                      })()}
                    </td>

                    {/* Data Matrícula */}
                    <td className="py-4 px-4 text-center text-slate-600 font-medium whitespace-nowrap">
                      {formatDateToDisplay(m.dataMatricula)}
                    </td>

                    {/* Situação */}
                    <td className="py-4 px-4 text-center">
                      <span className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${
                        alunosEncerrados.has(m.alunoId)
                          ? 'bg-slate-300 text-slate-700 border border-slate-400'
                          : m.situacao === 'Ativa'
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : m.situacao === 'Pendente'
                          ? 'bg-amber-100 text-amber-800 border border-amber-300'
                          : m.situacao === 'Transferida'
                          ? 'bg-purple-100 text-purple-800 border border-purple-300'
                          : 'bg-slate-200 text-slate-700'
                      }`}>
                        {alunosEncerrados.has(m.alunoId) ? 'ENCERRADO' : m.situacao}
                      </span>
                    </td>

                    {/* Ações */}
                    <td className="py-4 px-4 text-center">
                      <div className="flex items-center justify-center space-x-1">
                        
                        <button
                          onClick={() => onViewMatricula(m)}
                          title="Visualizar Detalhes da Matrícula"
                          className="p-1.5 text-slate-600 hover:text-sky-700 hover:bg-sky-100 rounded-lg transition-all cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>

                        <button
                          onClick={() => onEditMatricula(m)}
                          title="Editar Dados da Matrícula"
                          className="p-1.5 text-slate-600 hover:text-indigo-700 hover:bg-indigo-100 rounded-lg transition-all cursor-pointer"
                        >
                          <Edit className="w-4 h-4" />
                        </button>

                        <button
                          onClick={() => onEnturmarAluno(m)}
                          title="Enturmar Estudante"
                          className="p-1.5 text-slate-600 hover:text-emerald-700 hover:bg-emerald-100 rounded-lg transition-all cursor-pointer"
                        >
                          <UserCheck className="w-4 h-4" />
                        </button>

                        <button
                          onClick={() => {
                            setSituacaoModalMatricula(m);
                            setTargetSituacao(m.situacao);
                          }}
                          title="Alterar Situação"
                          className="p-1.5 text-slate-600 hover:text-amber-700 hover:bg-amber-100 rounded-lg transition-all cursor-pointer"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>

                        <button
                          onClick={() => onViewHistorico(m.alunoId)}
                          title="Ver Histórico do Estudante"
                          className="p-1.5 text-slate-600 hover:text-purple-700 hover:bg-purple-100 rounded-lg transition-all cursor-pointer"
                        >
                          <History className="w-4 h-4" />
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

        {/* PAGINAÇÃO */}
        {totalPages > 1 && (
          <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-slate-500 font-medium">
              Página <strong className="text-slate-800">{currentPage}</strong> de <strong className="text-slate-800">{totalPages}</strong>
              {' · '}{filteredMatriculas.length} matrícula(s)
            </div>

            <div className="flex items-center space-x-1">
              <button
                disabled={currentPage === 1}
                onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
                className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-700 disabled:opacity-40 hover:bg-slate-100 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-4 h-4 inline" /> Anterior
              </button>
              <button
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage((prev) => Math.min(prev + 1, totalPages))}
                className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-700 disabled:opacity-40 hover:bg-slate-100 cursor-pointer disabled:cursor-not-allowed"
              >
                Próximo <ChevronRight className="w-4 h-4 inline" />
              </button>
            </div>
          </div>
        )}

      </div>


      {/* QUICK MODAL TO ALTERAR SITUAÇÃO */}
      {situacaoModalMatricula && (
        <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center space-x-3 text-sky-900 border-b border-slate-100 pb-3">
              <div className="p-2.5 rounded-2xl bg-amber-100 text-amber-800">
                <CheckCircle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Alterar Situação da Matrícula
                </h3>
                <p className="text-xs text-slate-500">
                  {situacaoModalMatricula.alunoNome} ({situacaoModalMatricula.anoLetivo})
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <CustomSelect
                label="Selecione a Nova Situação"
                value={targetSituacao}
                onChange={(val) => setTargetSituacao(val as SituacaoMatricula)}
                options={[
                  { value: 'Ativa', label: 'Ativa (Em curso)' },
                  { value: 'Pendente', label: 'Pendente (Documentação/Matrícula)' },
                  { value: 'Concluída', label: 'Concluída (Aprovado/Fim do ano)' },
                  { value: 'Transferida', label: 'Transferida (Saída da escola)' },
                  { value: 'Cancelada', label: 'Cancelada' },
                  { value: 'Abandono', label: 'Abandono' },
                  { value: 'Falecido', label: 'Falecido' },
                ]}
              />
            </div>

            <label className="block">
              <span className="block text-[11px] font-extrabold text-slate-700 mb-1">Justificativa da movimentação</span>
              <textarea rows={2} value={justificativaSituacao}
                onChange={(e) => setJustificativaSituacao(e.target.value)}
                placeholder="Motivo obrigatório ao transferir, cancelar, concluir, abandono ou falecimento"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl font-medium bg-slate-50/50" />
            </label>
            {['Transferida','Cancelada','Concluída','Abandono','Falecido'].includes(targetSituacao) && <label className="block"><span className="block text-[11px] font-extrabold text-slate-700 mb-1">Data do encerramento *</span><input type="date" value={dataEncerramentoSituacao} onChange={(e)=>setDataEncerramentoSituacao(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl" /></label>}
            <div className="pt-2 flex justify-end space-x-2">
              <button
                onClick={() => setSituacaoModalMatricula(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  if (['Transferida','Cancelada','Concluída','Abandono','Falecido'].includes(targetSituacao) && (!dataEncerramentoSituacao || justificativaSituacao.trim().length < 3)) { onShowToast?.('Informe data e motivo do encerramento.','warning'); return; }
                  onChangeSituacao({ ...situacaoModalMatricula, dataEncerramento: dataEncerramentoSituacao, motivoEncerramento: justificativaSituacao.trim() }, targetSituacao, justificativaSituacao.trim());
                  setSituacaoModalMatricula(null);
                }}
                className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs rounded-xl shadow-md cursor-pointer"
              >
                Salvar Alteração
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BATCH EDIT MODAL (ALTERAÇÃO DE DADOS DE MATRÍCULA EM LOTE) */}
      {showBatchModal && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 sm:p-7 shadow-2xl border border-slate-200 space-y-6">
            
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center space-x-3">
                <div className="p-3 bg-amber-100 text-amber-900 rounded-2xl border border-amber-200">
                  <SlidersHorizontal className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    Alterar Dados de Matrícula em Lote
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Aplicando alterações simultâneas para <strong className="text-sky-700 font-extrabold">{selectedIds.length}</strong> estudante(s) selecionado(s)
                  </p>
                </div>
              </div>

              <button
                onClick={() => setShowBatchModal(false)}
                className="p-1.5 hover:bg-slate-100 rounded-xl text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form controls with checkboxes for field activation */}
            <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
              
              {/* Field 1: Situação da Matrícula */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="flex items-center space-x-2 text-xs font-black text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={applySituacao}
                      onChange={(e) => setApplySituacao(e.target.checked)}
                      className="w-4 h-4 text-sky-600 rounded border-slate-300 focus:ring-sky-500"
                    />
                    <span>Alterar Situação da Matrícula</span>
                  </label>
                  {applySituacao && (
                    <span className="text-[10px] font-extrabold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">Ativo</span>
                  )}
                </div>

                {applySituacao && (
                  <CustomSelect
                    value={batchSituacao}
                    onChange={(val) => setBatchSituacao(val as SituacaoMatricula)}
                    options={[
                      { value: 'Ativa', label: 'Ativa (Em curso)' },
                      { value: 'Pendente', label: 'Pendente (Aguardando documentação)' },
                      { value: 'Concluída', label: 'Concluída (Aprovado / Fim do ano)' },
                      { value: 'Transferida', label: 'Transferida (Transferência escolar)' },
                      { value: 'Cancelada', label: 'Cancelada' },
                      { value: 'Abandono', label: 'Abandono' },
                      { value: 'Falecido', label: 'Falecido' },
                    ]}
                  />
                )}
              </div>

              {/* Field 2: Turma de Enturmação */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="flex items-center space-x-2 text-xs font-black text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={applyTurma}
                      onChange={(e) => setApplyTurma(e.target.checked)}
                      className="w-4 h-4 text-sky-600 rounded border-slate-300 focus:ring-sky-500"
                    />
                    <span>Alterar Turma (Enturmação em Lote)</span>
                  </label>
                  {applyTurma && (
                    <span className="text-[10px] font-extrabold bg-sky-100 text-sky-800 px-2 py-0.5 rounded-full">Ativo</span>
                  )}
                </div>

                {applyTurma && (
                  <CustomSelect
                    placeholder="Selecione a turma de destino..."
                    value={batchTurma}
                    onChange={(val) => setBatchTurma(val)}
                    searchable
                    options={[
                      { value: 'SEM_TURMA', label: '-- Remover da Turma (Não Enturmado) --' },
                      ...dbTurmas.map((t) => ({ value: t.nome, label: t.nome, description: t.serie })),
                    ]}
                  />
                )}
              </div>

              {/* Field 3: Etapa de ensino */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="flex items-center space-x-2 text-xs font-black text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={applySerie}
                      onChange={(e) => setApplySerie(e.target.checked)}
                      className="w-4 h-4 text-sky-600 rounded border-slate-300 focus:ring-sky-500"
                    />
                    <span>Alterar Etapa de ensino</span>
                  </label>
                  {applySerie && (
                    <span className="text-[10px] font-extrabold bg-indigo-100 text-indigo-800 px-2 py-0.5 rounded-full">Ativo</span>
                  )}
                </div>

                {applySerie && (
                  <CustomSelect
                    value={batchSerie}
                    onChange={(val) => setBatchSerie(val)}
                    searchable
                    options={seriesDisponiveis.map((s) => ({ value: s, label: s }))}
                  />
                )}
              </div>

              {/* Field 4: Ano Letivo */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="flex items-center space-x-2 text-xs font-black text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={applyAno}
                      onChange={(e) => setApplyAno(e.target.checked)}
                      className="w-4 h-4 text-sky-600 rounded border-slate-300 focus:ring-sky-500"
                    />
                    <span>Alterar Ano Letivo</span>
                  </label>
                  {applyAno && (
                    <span className="text-[10px] font-extrabold bg-purple-100 text-purple-800 px-2 py-0.5 rounded-full">Ativo</span>
                  )}
                </div>

                {applyAno && (
                  <CustomSelect
                    value={batchAno}
                    onChange={(val) => setBatchAno(val)}
                    options={anosLetivosDisponiveis.map((a) => ({ value: a, label: a }))}
                  />
                )}
              </div>

            </div>

            <label className="block">
              <span className="block text-[11px] font-extrabold text-slate-700 mb-1">Justificativa da alteração em lote</span>
              <textarea rows={2} value={justificativaLote}
                onChange={(e) => setJustificativaLote(e.target.value)}
                placeholder="Motivo da alteração em lote"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl font-medium bg-slate-50/50" />
            </label>
            {/* Modal Actions */}
            <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setShowBatchModal(false)}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl cursor-pointer"
              >
                Cancelar
              </button>

              <button
                type="button"
                disabled={batchSaving || (!applySituacao && !applyTurma && !applySerie && !applyAno)}
                onClick={handleConfirmBatchSave}
                className="px-6 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs rounded-xl shadow-lg transition-all flex items-center space-x-2 cursor-pointer disabled:opacity-40"
              >
                <CheckSquare className="w-4 h-4" />
                <span>{batchSaving ? 'Atualizando Matrículas...' : `Confirmar para ${selectedIds.length} Estudante(s)`}</span>
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
};
