import React, { useState } from 'react';
import {
  Search,
  RotateCcw,
  UserCheck,
  School,
  BookOpen,
  Eye,
  Edit3,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Filter,
  CalendarDays,
} from 'lucide-react';
import { Student, School as SchoolType } from '../../types/student';
import { Turma } from '../../types/avaliacao';
import { TurmasDoAlunoModal } from './TurmasDoAlunoModal';

interface SearchAvaliacaoProps {
  activeSchool?: SchoolType;
  students: Student[];
  turmas: Turma[];
  onOpenView: (turma: Turma, selectedStudent?: Student) => void;
  onOpenEdit: (turma: Turma, selectedStudent?: Student) => void;
  /** Abre o lançamento direto da nota final (por turma, disciplina e divisão). */
  onOpenNotaFinal?: () => void;
  /** Abre o registro simplificado de aulas dadas e faltas. */
  onOpenRegistroAulas?: () => void;
  /** Abre a geração de aulas pela distribuição semanal. */
  onOpenGerarAulas?: () => void;
}

export const SearchAvaliacao: React.FC<SearchAvaliacaoProps> = ({
  activeSchool,
  students,
  turmas,
  onOpenView,
  onOpenEdit,
  onOpenNotaFinal,
  onOpenRegistroAulas,
  onOpenGerarAulas,
}) => {
  const [activeTab, setActiveTab] = useState<'aluno' | 'turma' | 'disciplina'>('aluno');

  // Sync state when turmas prop updates (e.g., when active school changes)
  React.useEffect(() => {
    setFilteredTurmas(turmas);
    if (hasSearchedDisc) {
      setFilteredDiscTurmas(turmas);
    }
  }, [turmas]);

  // --- TAB 1 STATE: PESQUISAR POR ALUNO ---
  const [alunoSimade, setAlunoSimade] = useState('');
  const [alunoNome, setAlunoNome] = useState('');
  const [modalStudent, setModalStudent] = useState<Student | null>(null);
  const [modalTurmas, setModalTurmas] = useState<Turma[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [alunoNaoEncontrado, setAlunoNaoEncontrado] = useState(false);

  // --- TAB 2 STATE: PESQUISAR POR TURMA ---
  const [turmaCodigo, setTurmaCodigo] = useState('');
  const [turmaNome, setTurmaNome] = useState('');
  // Sem filtro de ano pré-selecionado: o ano vem do período letivo real da turma
  // (muitas turmas possuem periodo_letivo_id nulo no contrato atual).
  const [anoAdmin, setAnoAdmin] = useState('');
  const [periodoLetivo, setPeriodoLetivo] = useState('');
  const [tipoEnsino, setTipoEnsino] = useState('');
  const [nivelEnsino, setNivelEnsino] = useState('');
  const [etapa, setEtapa] = useState('');
  const [turno, setTurno] = useState('');
  const [filteredTurmas, setFilteredTurmas] = useState<Turma[]>(turmas);
  const [hasSearchedTurma, setHasSearchedTurma] = useState(true);

  // Pagination for Tab 2
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // --- TAB 3 STATE: PESQUISAR POR DISCIPLINA ---
  const [selectedDisciplina, setSelectedDisciplina] = useState('');
  const [discAnoAdmin, setDiscAnoAdmin] = useState('');
  const [discPeriodo, setDiscPeriodo] = useState('');
  const [discTurno, setDiscTurno] = useState('');
  const [filteredDiscTurmas, setFilteredDiscTurmas] = useState<Turma[]>([]);
  const [hasSearchedDisc, setHasSearchedDisc] = useState(false);

  // Search Action: Tab 3 (Disciplina)
  const handleSearchDisciplina = (e: React.FormEvent) => {
    e.preventDefault();
    setHasSearchedDisc(true);
    let result = [...turmas];

    if (selectedDisciplina) {
      result = result.filter((t) =>
        t.disciplinas.some((d) => d.nome.toLowerCase().includes(selectedDisciplina.toLowerCase()))
      );
    }
    if (discAnoAdmin) {
      result = result.filter((t) => t.anoAdministrativo === discAnoAdmin);
    }
    if (discPeriodo) {
      result = result.filter((t) => t.periodoLetivo === discPeriodo);
    }
    if (discTurno) {
      result = result.filter((t) => t.turno === discTurno);
    }

    setFilteredDiscTurmas(result);
  };

  const handleClearDisciplina = () => {
    setSelectedDisciplina('');
    setDiscAnoAdmin('2026');
    setDiscPeriodo('');
    setDiscTurno('');
    setFilteredDiscTurmas([]);
    setHasSearchedDisc(false);
  };

  // Search Action: Tab 1 (Aluno)
  const handleSearchAluno = (e: React.FormEvent) => {
    e.preventDefault();
    const querySimade = alunoSimade.trim().toLowerCase();
    const queryNome = alunoNome.trim().toLowerCase();

    if (!querySimade && !queryNome) return;

    const matchedStudent = students.find((s) => {
      const simadeMatch = querySimade && s.codigoSimade.toLowerCase().includes(querySimade);
      const nomeMatch = queryNome && s.nomeCompleto.toLowerCase().includes(queryNome);
      return simadeMatch || nomeMatch;
    });

    if (!matchedStudent) {
      // Nunca abrir a ficha de outro aluno (ou de um aluno fictício) quando a
      // busca não encontra correspondência.
      setAlunoNaoEncontrado(true);
      setModalStudent(null);
      setModalTurmas([]);
      setIsModalOpen(false);
      return;
    }

    setAlunoNaoEncontrado(false);

    // Turmas reais do aluno: vínculo atual em alunos.turma_id (exposto em alunosIds).
    const matchedTurmas = turmas.filter((t) => t.alunosIds.includes(matchedStudent.id));

    setModalStudent(matchedStudent);
    setModalTurmas(matchedTurmas);
    setIsModalOpen(true);
  };

  const handleClearAluno = () => {
    setAlunoSimade('');
    setAlunoNome('');
    setAlunoNaoEncontrado(false);
  };

  // Search Action: Tab 2 (Turma)
  const handleSearchTurma = (e: React.FormEvent) => {
    e.preventDefault();
    setHasSearchedTurma(true);
    let result = [...turmas];

    if (turmaCodigo.trim()) {
      result = result.filter((t) => t.codigo.toLowerCase().includes(turmaCodigo.trim().toLowerCase()));
    }
    if (turmaNome.trim()) {
      result = result.filter((t) => t.nome.toLowerCase().includes(turmaNome.trim().toLowerCase()));
    }
    if (anoAdmin) {
      result = result.filter((t) => t.anoAdministrativo === anoAdmin);
    }
    if (tipoEnsino) {
      result = result.filter((t) => t.tipoEnsino === tipoEnsino);
    }
    if (nivelEnsino) {
      result = result.filter((t) => t.nivel === nivelEnsino);
    }
    if (turno) {
      result = result.filter((t) => t.turno === turno);
    }

    setFilteredTurmas(result);
    setCurrentPage(1);
  };

  const handleClearTurma = () => {
    setTurmaCodigo('');
    setTurmaNome('');
    setAnoAdmin('');
    setPeriodoLetivo('');
    setTipoEnsino('');
    setNivelEnsino('');
    setEtapa('');
    setTurno('');
    setFilteredTurmas(turmas);
    setCurrentPage(1);
  };

  // Pagination math for Tab 2
  const totalItems = filteredTurmas.length;
  const totalPages = Math.ceil(totalItems / itemsPerPage) || 1;
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedTurmas = filteredTurmas.slice(startIndex, startIndex + itemsPerPage);

  return (
    <div className="space-y-6">
      
      {/* Title & Page Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-sky-950 tracking-tight flex items-center gap-2">
            <span>Pesquisar Avaliação/Frequência</span>
          </h1>
          <p className="text-xs text-sky-800 mt-1">
            Localize o lançamento de avaliação e frequência de alunos, turmas completas ou componentes curriculares da sua escola.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenGerarAulas && (
            <button
              type="button"
              onClick={onOpenGerarAulas}
              className="px-5 py-2.5 bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-extrabold uppercase tracking-wider rounded-full shadow-xs flex items-center gap-2 cursor-pointer"
            >
              <CalendarDays className="w-4 h-4" />
              Gerar Aulas (Distribuição)
            </button>
          )}

          {onOpenRegistroAulas && (
            <button
              type="button"
              onClick={onOpenRegistroAulas}
              className="px-5 py-2.5 bg-sky-700 hover:bg-sky-800 text-white text-xs font-extrabold uppercase tracking-wider rounded-full shadow-xs flex items-center gap-2 cursor-pointer"
            >
              <UserCheck className="w-4 h-4" />
              Registrar Aulas e Faltas
            </button>
          )}

          {onOpenNotaFinal && (
            <button
              type="button"
              onClick={onOpenNotaFinal}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold uppercase tracking-wider rounded-full shadow-xs flex items-center gap-2 cursor-pointer"
            >
              <BookOpen className="w-4 h-4" />
              Lançar Nota Final Direta
            </button>
          )}
        </div>
      </div>

      {/* Active School Banner */}
      {activeSchool && (
        <div className="bg-gradient-to-r from-sky-900 to-sky-800 text-white rounded-2xl p-4 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-3 border border-sky-700">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 bg-white/10 backdrop-blur-xs rounded-xl text-sky-200 shrink-0">
              <School className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300 bg-sky-950/60 px-2 py-0.5 rounded-md">
                  Escola Selecionada
                </span>
                {activeSchool.codeInep && (
                  <span className="text-[10px] font-mono font-medium text-sky-200">
                    INEP: {activeSchool.codeInep}
                  </span>
                )}
              </div>
              <h2 className="text-sm md:text-base font-extrabold text-white mt-0.5">
                {activeSchool.name}
              </h2>
              <p className="text-xs text-sky-200">
                {activeSchool.city} - {activeSchool.uf} • {turmas.length} turma{turmas.length !== 1 ? 's' : ''} encontrada{turmas.length !== 1 ? 's' : ''} nesta unidade
              </p>
            </div>
          </div>
          <div className="text-right shrink-0">
            <span className="inline-flex items-center text-xs font-semibold bg-emerald-500/20 text-emerald-200 px-3 py-1 rounded-full border border-emerald-400/30">
              • Exibindo turmas reais da sua escola
            </span>
          </div>
        </div>
      )}

      {/* Tabs Bar */}
      <div className="bg-white rounded-2xl shadow-xs border border-sky-200 p-1.5 flex flex-wrap gap-1">
        <button
          onClick={() => setActiveTab('aluno')}
          className={`flex-1 min-w-[200px] py-3 px-4 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center space-x-2 cursor-pointer ${
            activeTab === 'aluno'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'text-sky-900 hover:bg-sky-50 hover:text-sky-950'
          }`}
        >
          <UserCheck className="w-4 h-4" />
          <span>1. PESQUISAR POR ALUNO</span>
        </button>

        <button
          onClick={() => setActiveTab('turma')}
          className={`flex-1 min-w-[200px] py-3 px-4 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center space-x-2 cursor-pointer ${
            activeTab === 'turma'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'text-sky-900 hover:bg-sky-50 hover:text-sky-950'
          }`}
        >
          <School className="w-4 h-4" />
          <span>2. PESQUISAR POR TURMA</span>
        </button>

        <button
          onClick={() => setActiveTab('disciplina')}
          className={`flex-1 min-w-[200px] py-3 px-4 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center space-x-2 cursor-pointer ${
            activeTab === 'disciplina'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'text-sky-900 hover:bg-sky-50 hover:text-sky-950'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>3. PESQUISAR POR DISCIPLINA</span>
        </button>
      </div>

      {/* =========================================================================
          ABA 1: PESQUISAR POR ALUNO
         ========================================================================= */}
      {activeTab === 'aluno' && (
        <div className="bg-white rounded-2xl shadow-xs border border-sky-200 p-6 space-y-6">
          <div className="border-b border-sky-100 pb-3">
            <h2 className="text-sm font-extrabold text-sky-950 uppercase tracking-wider flex items-center gap-2">
              <Filter className="w-4 h-4 text-sky-600" />
              <span>Filtros de Busca por Aluno</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Informe o Código SIMADE ou o Nome do Aluno para visualizar suas turmas e lançamentos.
            </p>
          </div>

          <form onSubmit={handleSearchAluno} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-extrabold text-sky-900 mb-1">
                  Código SIMADE
                </label>
                <input
                  type="text"
                  value={alunoSimade}
                  onChange={(e) => setAlunoSimade(e.target.value)}
                  placeholder="Ex: SIM-2024-00192"
                  className="w-full px-4 py-2.5 text-xs border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-sky-500 font-mono text-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-sky-900 mb-1">
                  Nome do Aluno
                </label>
                <input
                  type="text"
                  value={alunoNome}
                  onChange={(e) => setAlunoNome(e.target.value)}
                  placeholder="Ex: Gabriel Oliveira Santos"
                  className="w-full px-4 py-2.5 text-xs border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-sky-500 text-slate-800"
                />
              </div>
            </div>

            {alunoNaoEncontrado && (
              <div className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 text-xs font-semibold text-amber-900">
                Nenhum aluno encontrado para o Código SIMADE / Nome informado. Nenhum registro de outro
                aluno foi aberto.
              </div>
            )}

            <div className="flex items-center justify-end space-x-3 pt-2">
              <button
                type="button"
                onClick={handleClearAluno}
                className="px-6 py-2.5 text-xs font-extrabold text-sky-800 border-2 border-sky-600 hover:bg-sky-50 rounded-full transition-all flex items-center gap-1.5 cursor-pointer uppercase tracking-wider"
              >
                <span>LIMPAR</span>
                <RotateCcw className="w-3.5 h-3.5 stroke-[3]" />
              </button>

              <button
                type="submit"
                className="px-8 py-2.5 text-xs font-extrabold text-white bg-sky-600 hover:bg-sky-700 rounded-full transition-all shadow-xs flex items-center gap-1.5 cursor-pointer uppercase tracking-wider"
              >
                <span>PESQUISAR</span>
                <Search className="w-3.5 h-3.5 stroke-[3]" />
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =========================================================================
          ABA 2: PESQUISAR POR TURMA
         ========================================================================= */}
      {activeTab === 'turma' && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl shadow-xs border border-sky-200 p-6 space-y-5">
            <div className="border-b border-sky-100 pb-3">
              <h2 className="text-sm font-extrabold text-sky-950 uppercase tracking-wider flex items-center gap-2">
                <Filter className="w-4 h-4 text-sky-600" />
                <span>Filtros de Busca por Turma</span>
              </h2>
            </div>

            <form onSubmit={handleSearchTurma} className="space-y-4">
              {/* Linha 1 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-extrabold text-sky-900 mb-1">
                    Código da Turma
                  </label>
                  <input
                    type="text"
                    value={turmaCodigo}
                    onChange={(e) => setTurmaCodigo(e.target.value)}
                    placeholder="Ex: TURMA-501"
                    className="w-full px-4 py-2 text-xs border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-sky-500 font-mono text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-sky-900 mb-1">
                    Nome da Turma
                  </label>
                  <input
                    type="text"
                    value={turmaNome}
                    onChange={(e) => setTurmaNome(e.target.value)}
                    placeholder="Ex: 5º Ano EF I - Turma 501"
                    className="w-full px-4 py-2 text-xs border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-sky-500 text-slate-800"
                  />
                </div>
              </div>

              {/* Linha 2 */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-extrabold text-sky-900 mb-1">
                    Ano Administrativo
                  </label>
                  <select
                    value={anoAdmin}
                    onChange={(e) => setAnoAdmin(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-sky-500 text-slate-800 font-medium"
                  >
                    <option value="">-- Todos os Anos --</option>
                    <option value="2026">2026</option>
                    <option value="2025">2025</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-sky-900 mb-1">
                    Período Letivo
                  </label>
                  <select
                    value={periodoLetivo}
                    onChange={(e) => setPeriodoLetivo(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-sky-500 text-slate-800 font-medium"
                  >
                    <option value="">-- Todos os Períodos --</option>
                    <option value="2026 - Anual (Trimestral)">2026 - Anual (Trimestral)</option>
                    <option value="2026 - 1º Semestre">2026 - 1º Semestre</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-sky-900 mb-1">
                    Tipo de Ensino
                  </label>
                  <select
                    value={tipoEnsino}
                    onChange={(e) => setTipoEnsino(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-sky-500 text-slate-800 font-medium"
                  >
                    <option value="">-- Todos os Tipos --</option>
                    <option value="Ensino Regular">Ensino Regular</option>
                    <option value="EJA">Educação de Jovens e Adultos (EJA)</option>
                  </select>
                </div>
              </div>

              {/* Linha 3 */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-extrabold text-sky-900 mb-1">
                    Nível de Ensino
                  </label>
                  <select
                    value={nivelEnsino}
                    onChange={(e) => setNivelEnsino(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-sky-500 text-slate-800 font-medium"
                  >
                    <option value="">-- Todos os Níveis --</option>
                    <option value="Ensino Fundamental">Ensino Fundamental</option>
                    <option value="Ensino Médio">Ensino Médio</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-sky-900 mb-1">
                    Etapa
                  </label>
                  <select
                    value={etapa}
                    onChange={(e) => setEtapa(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-sky-500 text-slate-800 font-medium"
                  >
                    <option value="">-- Todas as Etapas --</option>
                    <option value="3º Ano">3º Ano</option>
                    <option value="5º Ano">5º Ano</option>
                    <option value="7º Ano">7º Ano</option>
                    <option value="1º Ano">1º Ano (Médio)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-sky-900 mb-1">
                    Turno
                  </label>
                  <select
                    value={turno}
                    onChange={(e) => setTurno(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-sky-500 text-slate-800 font-medium"
                  >
                    <option value="">-- Todos os Turnos --</option>
                    <option value="Matutino">Matutino</option>
                    <option value="Vespertino">Vespertino</option>
                    <option value="Noturno">Noturno</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end space-x-3 pt-2">
                <button
                  type="button"
                  onClick={handleClearTurma}
                  className="px-6 py-2.5 text-xs font-extrabold text-sky-800 border-2 border-sky-600 hover:bg-sky-50 rounded-full transition-all flex items-center gap-1.5 cursor-pointer uppercase tracking-wider"
                >
                  <span>LIMPAR</span>
                  <RotateCcw className="w-3.5 h-3.5 stroke-[3]" />
                </button>

                <button
                  type="submit"
                  className="px-8 py-2.5 text-xs font-extrabold text-white bg-sky-600 hover:bg-sky-700 rounded-full transition-all shadow-xs flex items-center gap-1.5 cursor-pointer uppercase tracking-wider"
                >
                  <span>PESQUISAR</span>
                  <Search className="w-3.5 h-3.5 stroke-[3]" />
                </button>
              </div>
            </form>
          </div>

          {/* Resultado da Pesquisa por Turma (Na mesma tela) */}
          {hasSearchedTurma && (
            <div className="bg-white rounded-2xl shadow-xs border border-sky-200 overflow-hidden">
              <div className="p-4 bg-sky-100 border-b border-sky-200 flex items-center justify-between">
                <h3 className="text-xs font-extrabold text-sky-950 uppercase tracking-wider">
                  Turmas Encontradas ({filteredTurmas.length})
                </h3>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-sky-100/70 text-sky-950 font-extrabold border-b border-sky-200 uppercase tracking-wider">
                      <th className="py-3 px-4 border-r border-sky-200">Código</th>
                      <th className="py-3 px-4 border-r border-sky-200">Nome da Turma</th>
                      <th className="py-3 px-4 border-r border-sky-200">Ano Adm.</th>
                      <th className="py-3 px-4 border-r border-sky-200">Período Letivo</th>
                      <th className="py-3 px-4 border-r border-sky-200">Tipo de Ensino</th>
                      <th className="py-3 px-4 border-r border-sky-200">Nível</th>
                      <th className="py-3 px-4 border-r border-sky-200">Etapa</th>
                      <th className="py-3 px-4 border-r border-sky-200">Turno</th>
                      <th className="py-3 px-4 border-r border-sky-200">Tipo da Turma</th>
                      <th className="py-3 px-4 text-center">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {paginatedTurmas.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="py-12 text-center text-slate-500">
                          Nenhuma turma encontrada para os filtros aplicados.
                        </td>
                      </tr>
                    ) : (
                      paginatedTurmas.map((turma) => (
                        <tr key={turma.id} className="hover:bg-sky-50/50 transition-colors">
                          <td className="py-3 px-4 font-mono font-bold text-sky-900 whitespace-nowrap">
                            {turma.codigo}
                          </td>
                          <td className="py-3 px-4 font-bold text-slate-900 whitespace-nowrap">
                            {turma.nome}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-700">{turma.anoAdministrativo}</td>
                          <td className="py-3 px-4 text-slate-700">{turma.periodoLetivo}</td>
                          <td className="py-3 px-4 text-slate-700">{turma.tipoEnsino}</td>
                          <td className="py-3 px-4 text-slate-700">{turma.nivel}</td>
                          <td className="py-3 px-4 text-slate-700 font-medium">{turma.etapa}</td>
                          <td className="py-3 px-4 text-slate-700">{turma.turno}</td>
                          <td className="py-3 px-4 text-slate-700">{turma.tipoTurma}</td>
                          <td className="py-3 px-4 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center space-x-2">
                              <button
                                onClick={() => onOpenView(turma)}
                                className="p-1.5 text-sky-700 hover:text-sky-900 hover:bg-sky-100 rounded-lg transition-all cursor-pointer border border-sky-300"
                                title="Visualizar Avaliação/Frequência"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => onOpenEdit(turma)}
                                className="p-1.5 text-emerald-700 hover:text-emerald-900 hover:bg-emerald-100 rounded-lg transition-all cursor-pointer border border-emerald-300"
                                title="Lançar Avaliação/Frequência"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Rodapé da Tabela de Turmas */}
              <div className="bg-slate-50 px-4 py-3 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600">
                <div className="flex items-center space-x-4">
                  <span>
                    Mostrando {filteredTurmas.length === 0 ? 0 : startIndex + 1}-
                    {Math.min(startIndex + itemsPerPage, totalItems)} de {totalItems}
                  </span>
                  <div className="flex items-center space-x-1">
                    <span className="text-slate-500">Linhas por página:</span>
                    <select
                      value={itemsPerPage}
                      onChange={(e) => {
                        setItemsPerPage(Number(e.target.value));
                        setCurrentPage(1);
                      }}
                      className="px-2 py-1 text-xs border border-slate-300 rounded bg-white font-bold"
                    >
                      <option value={5}>5</option>
                      <option value={10}>10</option>
                      <option value={20}>20</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => setFilteredTurmas([...filteredTurmas])}
                    className="p-1.5 bg-white border border-slate-300 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                    title="Atualizar lista"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>

                  <div className="flex items-center space-x-1">
                    <button
                      disabled={currentPage === 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      className="p-1.5 bg-white border border-slate-300 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="px-2 font-bold text-slate-800">
                      {currentPage} / {totalPages}
                    </span>
                    <button
                      disabled={currentPage === totalPages}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      className="p-1.5 bg-white border border-slate-300 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

            </div>
          )}
        </div>
      )}

      {/* =========================================================================
          ABA 3: PESQUISAR POR DISCIPLINA
         ========================================================================= */}
      {activeTab === 'disciplina' && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl shadow-xs border border-sky-200 p-6 space-y-6">
            <div className="border-b border-sky-100 pb-3">
              <h2 className="text-sm font-extrabold text-sky-950 uppercase tracking-wider flex items-center gap-2">
                <Filter className="w-4 h-4 text-sky-600" />
                <span>Filtros de Busca por Disciplina / Componente Curricular</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Selecione o componente curricular para pesquisar lançamentos de avaliação e frequência em turmas da rede.
              </p>
            </div>

            <form onSubmit={handleSearchDisciplina} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-extrabold text-sky-900 mb-1">
                    Disciplina / Componente Curricular
                  </label>
                  <select
                    value={selectedDisciplina}
                    onChange={(e) => setSelectedDisciplina(e.target.value)}
                    className="w-full px-3 py-2.5 text-xs border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-sky-500 text-slate-800 font-medium"
                  >
                    <option value="">-- Todas as Disciplinas --</option>
                    <option value="Língua Portuguesa">Língua Portuguesa</option>
                    <option value="Matemática">Matemática</option>
                    <option value="Ciências / Biologia">Ciências / Biologia</option>
                    <option value="História">História</option>
                    <option value="Geografia">Geografia</option>
                    <option value="Arte">Arte</option>
                    <option value="Educação Física">Educação Física</option>
                    <option value="Língua Inglesa">Língua Inglesa</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-sky-900 mb-1">
                    Ano Administrativo
                  </label>
                  <select
                    value={discAnoAdmin}
                    onChange={(e) => setDiscAnoAdmin(e.target.value)}
                    className="w-full px-3 py-2.5 text-xs border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-sky-500 text-slate-800 font-medium"
                  >
                    <option value="2026">2026</option>
                    <option value="2025">2025</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-sky-900 mb-1">
                    Período Letivo
                  </label>
                  <select
                    value={discPeriodo}
                    onChange={(e) => setDiscPeriodo(e.target.value)}
                    className="w-full px-3 py-2.5 text-xs border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-sky-500 text-slate-800 font-medium"
                  >
                    <option value="">-- Todos os Períodos --</option>
                    <option value="2026 - Anual (Trimestral)">2026 - Anual (Trimestral)</option>
                    <option value="2026 - 1º Semestre">2026 - 1º Semestre</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-sky-900 mb-1">
                    Turno
                  </label>
                  <select
                    value={discTurno}
                    onChange={(e) => setDiscTurno(e.target.value)}
                    className="w-full px-3 py-2.5 text-xs border border-slate-300 rounded-xl bg-white focus:ring-2 focus:ring-sky-500 text-slate-800 font-medium"
                  >
                    <option value="">-- Todos os Turnos --</option>
                    <option value="Matutino">Matutino</option>
                    <option value="Vespertino">Vespertino</option>
                    <option value="Noturno">Noturno</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end space-x-3 pt-2">
                <button
                  type="button"
                  onClick={handleClearDisciplina}
                  className="px-6 py-2.5 text-xs font-extrabold text-sky-800 border-2 border-sky-600 hover:bg-sky-50 rounded-full transition-all flex items-center gap-1.5 cursor-pointer uppercase tracking-wider"
                >
                  <span>LIMPAR</span>
                  <RotateCcw className="w-3.5 h-3.5 stroke-[3]" />
                </button>

                <button
                  type="submit"
                  className="px-8 py-2.5 text-xs font-extrabold text-white bg-sky-600 hover:bg-sky-700 rounded-full transition-all shadow-xs flex items-center gap-1.5 cursor-pointer uppercase tracking-wider"
                >
                  <span>PESQUISAR</span>
                  <Search className="w-3.5 h-3.5 stroke-[3]" />
                </button>
              </div>
            </form>
          </div>

          {/* Resultado da Pesquisa por Disciplina */}
          {hasSearchedDisc && (
            <div className="bg-white rounded-2xl shadow-xs border border-sky-200 overflow-hidden">
              <div className="p-4 bg-sky-100 border-b border-sky-200 flex items-center justify-between">
                <h3 className="text-xs font-extrabold text-sky-950 uppercase tracking-wider">
                  Turmas com Lançamento em {selectedDisciplina || 'Componentes Curriculares'} ({filteredDiscTurmas.length})
                </h3>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-sky-100/70 text-sky-950 font-extrabold border-b border-sky-200 uppercase tracking-wider">
                      <th className="py-3 px-4 border-r border-sky-200">Código</th>
                      <th className="py-3 px-4 border-r border-sky-200">Nome da Turma</th>
                      <th className="py-3 px-4 border-r border-sky-200">Etapa / Série</th>
                      <th className="py-3 px-4 border-r border-sky-200">Turno</th>
                      <th className="py-3 px-4 border-r border-sky-200">Aulas Previstas</th>
                      <th className="py-3 px-4 border-r border-sky-200">Aulas Dadas</th>
                      <th className="py-3 px-4 text-center">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {filteredDiscTurmas.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-slate-500">
                          Nenhuma turma encontrada para a disciplina e filtros selecionados.
                        </td>
                      </tr>
                    ) : (
                      filteredDiscTurmas.map((turma) => {
                        const targetDisc = selectedDisciplina
                          ? turma.disciplinas.find((d) => d.nome.toLowerCase().includes(selectedDisciplina.toLowerCase()))
                          : turma.disciplinas[0];

                        return (
                          <tr key={turma.id} className="hover:bg-sky-50/50 transition-colors">
                            <td className="py-3 px-4 font-mono font-bold text-sky-900 whitespace-nowrap">
                              {turma.codigo}
                            </td>
                            <td className="py-3 px-4 font-bold text-slate-900 whitespace-nowrap">
                              {turma.nome}
                            </td>
                            <td className="py-3 px-4 text-slate-700">{turma.etapa}</td>
                            <td className="py-3 px-4 text-slate-700">{turma.turno}</td>
                            <td className="py-3 px-4 font-mono text-slate-700">
                              {targetDisc ? targetDisc.aulasPrevistas : '-'}
                            </td>
                            <td className="py-3 px-4 font-mono text-slate-700">
                              {targetDisc ? targetDisc.aulasDadas : '-'}
                            </td>
                            <td className="py-3 px-4 text-center whitespace-nowrap">
                              <div className="flex items-center justify-center space-x-2">
                                <button
                                  onClick={() => onOpenView(turma)}
                                  className="p-1.5 text-sky-700 hover:text-sky-900 hover:bg-sky-100 rounded-lg transition-all cursor-pointer border border-sky-300"
                                  title="Visualizar Avaliação/Frequência"
                                >
                                  <Eye className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => onOpenEdit(turma)}
                                  className="p-1.5 text-emerald-700 hover:text-emerald-900 hover:bg-emerald-100 rounded-lg transition-all cursor-pointer border border-emerald-300"
                                  title="Lançar Avaliação/Frequência"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal for Student Search Result */}
      {modalStudent && (
        <TurmasDoAlunoModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          student={modalStudent}
          turmas={modalTurmas}
          onSelectAction={(turma, mode) => {
            setIsModalOpen(false);
            if (mode === 'VISUALIZAR') {
              onOpenView(turma, modalStudent);
            } else {
              onOpenEdit(turma, modalStudent);
            }
          }}
        />
      )}

    </div>
  );
};
