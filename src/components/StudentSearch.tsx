import React, { useState } from 'react';
import {
  generateSimadeCode,
  generateInepCode,
  formatMaskedDate,
  formatDateToDisplay,
} from '../utils/codeAndDateUtils';
import {
  Search,
  RotateCcw,
  UserPlus,
  Eye,
  Edit,
  Trash2,
  UserCheck,
  MoreVertical,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Building,
  Calendar,
  Sparkles,
  X,
  History,
  GraduationCap,
  ShieldAlert,
  CheckCircle2,
  FileText
} from 'lucide-react';
import { Student, SearchFilters, School, SchoolHistoryRecord } from '../types/student';

interface StudentSearchProps {
  students: Student[];
  activeSchool: School;
  onOpenForm: (mode: 'INCLUIR' | 'ASSOCIAR' | 'EDITAR' | 'VISUALIZAR', student?: Student) => void;
  onDeleteStudent: (student: Student) => void;
  onQuickAction: (actionName: string, student: Student) => void;
  onSaveStudent?: (student: Student) => void;
}

export const StudentSearch: React.FC<StudentSearchProps> = ({
  students,
  activeSchool,
  onOpenForm,
  onDeleteStudent,
  onQuickAction,
  onSaveStudent,
}) => {
  const [filters, setFilters] = useState<SearchFilters>({
    codigoSimade: '',
    codigoInep: '',
    nomeAluno: '',
    dataNascimento: '',
    nomeFiliacao: '',
  });

  // PRIVACY MANDATE: Initial state is hasSearched = false & searchResults = []
  const [hasSearched, setHasSearched] = useState<boolean>(false);
  const [searchResults, setSearchResults] = useState<Student[]>([]);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  
  // Menus and Modals
  const [activeOverflowMenu, setActiveOverflowMenu] = useState<string | null>(null);
  const [historyModalStudent, setHistoryModalStudent] = useState<Student | null>(null);
  const [historyModalType, setHistoryModalType] = useState<'ESCOLAS' | 'MATRICULAS' | null>(null);

  // Pagination
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [rowsPerPage, setRowsPerPage] = useState<number>(10);

  // Validation Rule for Pesquisar Button:
  // Habilita se Código SIMADE OU Código INEP estiver preenchido isoladamente, 
  // OU se pelo menos 2 dos 3 campos (Nome do Aluno, Data de Nascimento, Nome da Filiação) estiverem preenchidos.
  const checkCanSearch = (): boolean => {
    if (filters.codigoSimade.trim() !== '' || filters.codigoInep.trim() !== '') {
      return true;
    }

    let filledCombinedCount = 0;
    if (filters.nomeAluno.trim().length >= 2) filledCombinedCount++;
    if (filters.dataNascimento.trim() !== '') filledCombinedCount++;
    if (filters.nomeFiliacao.trim().length >= 2) filledCombinedCount++;

    return filledCombinedCount >= 2;
  };

  const isSearchValid = checkCanSearch();

  const handleSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!isSearchValid) return;

    setIsSearching(true);
    setHasSearched(true);
    setCurrentPage(1);

    setTimeout(() => {
      const filtered = students.filter((s) => {
        // Exact / contains check
        if (filters.codigoSimade.trim() !== '') {
          return s.codigoSimade.toLowerCase().includes(filters.codigoSimade.trim().toLowerCase());
        }
        if (filters.codigoInep.trim() !== '') {
          return s.codigoInep.toLowerCase().includes(filters.codigoInep.trim().toLowerCase());
        }

        // Combined fields match
        let matches = true;
        if (filters.nomeAluno.trim() !== '') {
          matches = matches && s.nomeCompleto.toLowerCase().includes(filters.nomeAluno.trim().toLowerCase());
        }
        if (filters.dataNascimento.trim() !== '') {
          matches = matches && s.dataNascimento === filters.dataNascimento;
        }
        if (filters.nomeFiliacao.trim() !== '') {
          const filiacaoMatch = s.filiacao?.some((f) =>
            f.nome.toLowerCase().includes(filters.nomeFiliacao.trim().toLowerCase())
          );
          matches = matches && filiacaoMatch;
        }

        return matches;
      });

      setSearchResults(filtered);
      setIsSearching(false);
    }, 200);
  };

  const handleClear = () => {
    setFilters({
      codigoSimade: '',
      codigoInep: '',
      nomeAluno: '',
      dataNascimento: '',
      nomeFiliacao: '',
    });
    setHasSearched(false);
    setSearchResults([]);
    setCurrentPage(1);
  };

  const handleRefresh = () => {
    if (hasSearched) {
      handleSearch();
    }
  };

  // Rule: Botão "Incluir Novo Aluno" fica habilitado SOMENTE após uma pesquisa ser executada e NÃO retornar nenhum resultado
  const isIncluirNovoEnabled = hasSearched && searchResults.length === 0;

  // Prefills the new student form with the search filter values
  const handleIncluirComFiltros = () => {
    const prefilledStudent: Partial<Student> = {
      nomeCompleto: filters.nomeAluno || '',
      dataNascimento: filters.dataNascimento ? formatDateToDisplay(filters.dataNascimento) : '',
      codigoSimade: filters.codigoSimade || generateSimadeCode(filters.dataNascimento),
      codigoInep: filters.codigoInep || generateInepCode(),
      filiacao: filters.nomeFiliacao ? [
        {
          nome: filters.nomeFiliacao,
          tipo: 'Mãe',
          cpf: '',
          telefone: '',
          resideComAluno: true,
        },
        {
          nome: '',
          tipo: 'Pai',
          cpf: '',
          telefone: '',
          resideComAluno: false,
        }
      ] : undefined,
    };

    onOpenForm('INCLUIR', prefilledStudent as Student);
  };

  // Pagination calculations
  const totalResults = searchResults.length;
  const totalPages = Math.ceil(totalResults / rowsPerPage) || 1;
  const startIndex = (currentPage - 1) * rowsPerPage;
  const paginatedResults = searchResults.slice(startIndex, startIndex + rowsPerPage);

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '-';
    return formatDateToDisplay(dateStr);
  };

  // Quick Auto-Generator for SIMADE and INEP using SIREDE+ strict rules
  const handleAutoGenerateCodes = (student: Student) => {
    const newSimade = student.codigoSimade || generateSimadeCode(student.dataNascimento);
    const newInep = student.codigoInep || generateInepCode();

    const updatedStudent: Student = {
      ...student,
      codigoSimade: newSimade,
      codigoInep: newInep,
      ultimaAtualizacao: new Date().toISOString().split('T')[0],
    };

    if (onSaveStudent) {
      onSaveStudent(updatedStudent);
    }

    // Update in search results state
    setSearchResults((prev) =>
      prev.map((s) => (s.id === student.id ? updatedStudent : s))
    );

    setActiveOverflowMenu(null);
  };

  // Default history records if none exist
  const getStudentHistory = (student: Student): SchoolHistoryRecord[] => {
    if (student.historicoVinculos && student.historicoVinculos.length > 0) {
      return student.historicoVinculos;
    }
    return [
      {
        id: `hist-${student.id}-current`,
        escolaId: student.escolaAtualId || activeSchool.id,
        nomeEscola: activeSchool.name,
        inepEscola: activeSchool.codeInep,
        anoLetivo: student.matricula?.anoLetivo || '2026',
        etapaTurma: `${student.matricula?.etapaModalidade || 'Ensino Fundamental'} - ${student.matricula?.anoSeriePretendida || 'Ano Regular'}`,
        turno: student.matricula?.turnoPreferencial || 'Matutino',
        periodoLetivo: `${student.matricula?.anoLetivo || '2026'} - 1º Semestre (Período Letivo Ativo)`,
        situacao: 'Ativo',
        dataInicio: student.dataCriacao || '2026-02-01',
      },
      {
        id: `hist-${student.id}-prev`,
        escolaId: 'sch-002',
        nomeEscola: 'Escola Estadual Tiradentes',
        inepEscola: '31045892',
        anoLetivo: '2025',
        etapaTurma: 'Ensino Fundamental - Série Anterior',
        turno: 'Vespertino',
        periodoLetivo: '2025 - Anual',
        situacao: 'Transferido',
        dataInicio: '2025-02-01',
        dataFim: '2025-12-15',
      },
    ];
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      
      {/* Top Filter Card styled according to SIMADE layout */}
      <div className="bg-white rounded-3xl shadow-sm border border-slate-200 p-6 space-y-5">
        
        {/* Top Header & Incluir Novo Aluno button */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-sky-900 tracking-tight flex items-center gap-2">
              <span>Pesquisar Aluno</span>
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Informe os filtros para pesquisar o cadastro do estudante na rede.
            </p>
          </div>

          <div>
            <button
              onClick={handleIncluirComFiltros}
              disabled={!isIncluirNovoEnabled}
              id="btn-incluir-novo-aluno"
              title={
                !isIncluirNovoEnabled
                  ? 'O botão "INCLUIR NOVO ALUNO" é habilitado após realizar uma pesquisa sem resultados.'
                  : 'Cadastrar um aluno novo'
              }
              className={`rounded-full px-6 py-2.5 text-xs font-bold tracking-wider uppercase transition-all shadow-2xs flex items-center gap-2 ${
                isIncluirNovoEnabled
                  ? 'bg-slate-200 hover:bg-emerald-600 hover:text-white text-slate-800 cursor-pointer border border-slate-300'
                  : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed opacity-80'
              }`}
            >
              <span>INCLUIR NOVO ALUNO</span>
              <span className="text-sm font-extrabold">+</span>
            </button>
          </div>
        </div>

        {/* Inputs Form */}
        <form onSubmit={handleSearch} className="space-y-5">
          
          {/* Row 1: SIMADE & INEP */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <input
                type="text"
                placeholder="Código SIMADE"
                value={filters.codigoSimade}
                onChange={(e) => setFilters({ ...filters, codigoSimade: e.target.value })}
                className="w-full px-5 py-2.5 text-xs border border-slate-300 rounded-full bg-white focus:outline-none focus:ring-2 focus:ring-[#0066d9] focus:border-[#0066d9] text-slate-800 placeholder:text-slate-400 font-medium"
              />
            </div>

            <div>
              <input
                type="text"
                placeholder="Código INEP"
                value={filters.codigoInep}
                onChange={(e) => setFilters({ ...filters, codigoInep: e.target.value })}
                className="w-full px-5 py-2.5 text-xs border border-slate-300 rounded-full bg-white focus:outline-none focus:ring-2 focus:ring-[#0066d9] focus:border-[#0066d9] text-slate-800 placeholder:text-slate-400 font-medium"
              />
            </div>
          </div>

          {/* Row 2: Nome do Aluno & Data de Nascimento */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <input
                type="text"
                placeholder="Nome do Aluno"
                value={filters.nomeAluno}
                onChange={(e) => setFilters({ ...filters, nomeAluno: e.target.value })}
                className="w-full px-5 py-2.5 text-xs border border-slate-300 rounded-full bg-white focus:outline-none focus:ring-2 focus:ring-[#0066d9] focus:border-[#0066d9] text-slate-800 placeholder:text-slate-400 font-medium"
              />
            </div>

            <div className="relative">
              <input
                type="text"
                placeholder="Data de Nascimento (DD/MM/AAAA)"
                maxLength={10}
                value={filters.dataNascimento}
                onChange={(e) => {
                  const masked = formatMaskedDate(e.target.value);
                  setFilters({ ...filters, dataNascimento: masked });
                }}
                className="w-full px-5 py-2.5 text-xs border border-slate-300 rounded-full bg-white focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500 text-slate-800 placeholder:text-slate-400 font-medium pl-10 font-mono"
              />
              <Calendar className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {/* Row 3: Nome da Filiação & Action Buttons */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
            <div className="md:col-span-2">
              <input
                type="text"
                placeholder="Nome da Filiação"
                value={filters.nomeFiliacao}
                onChange={(e) => setFilters({ ...filters, nomeFiliacao: e.target.value })}
                className="w-full px-5 py-2.5 text-xs border border-slate-300 rounded-full bg-white focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500 text-slate-800 placeholder:text-slate-400 font-medium"
              />
            </div>

            <div className="flex items-center gap-3 justify-end">
              <button
                type="submit"
                disabled={!isSearchValid}
                className={`rounded-full px-8 py-2.5 text-xs font-extrabold uppercase tracking-wider transition-all shadow-sm flex items-center justify-center gap-2 ${
                  isSearchValid
                    ? 'bg-sky-600 hover:bg-sky-700 text-white cursor-pointer'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed border border-slate-300'
                }`}
              >
                <span>PESQUISAR</span>
                <Search className="w-3.5 h-3.5 stroke-[3]" />
              </button>

              <button
                type="button"
                onClick={handleClear}
                className="rounded-full px-8 py-2.5 text-xs font-extrabold text-sky-700 border-2 border-sky-600 hover:bg-sky-50 uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>LIMPAR</span>
                <RotateCcw className="w-3.5 h-3.5 stroke-[3]" />
              </button>
            </div>
          </div>

        </form>

      </div>

      {/* Results Table Card with Light Blue Header */}
      <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
        
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-sky-100 text-sky-950 text-xs font-extrabold uppercase tracking-wider border-b border-sky-200">
                <th className="py-3.5 px-4 font-extrabold border-r border-sky-200">Código SIMADE</th>
                <th className="py-3.5 px-4 font-extrabold border-r border-sky-200">Nome do Aluno</th>
                <th className="py-3.5 px-4 font-extrabold border-r border-sky-200">Nome da Filiação</th>
                <th className="py-3.5 px-4 font-extrabold text-center border-r border-sky-200">Data de Nascimento</th>
                <th className="py-3.5 px-4 font-extrabold text-center border-r border-sky-200">Código INEP</th>
                <th className="py-3.5 px-4 font-extrabold text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs text-slate-800">
              
              {isSearching ? (
                <tr>
                  <td colSpan={6} className="py-16 text-center text-slate-600 bg-slate-50/50">
                    <div className="flex flex-col items-center justify-center space-y-3">
                      <RefreshCw className="w-8 h-8 animate-spin text-sky-600" />
                      <p className="text-xs font-black text-sky-950 uppercase tracking-wider">
                        Carregando informações do aluno no sistema...
                      </p>
                    </div>
                  </td>
                </tr>
              ) : !hasSearched ? (
                /* Privacy Protection State (Zero list before searching) */
                <tr>
                  <td colSpan={6} className="py-16 text-center text-slate-500 bg-slate-50/30">
                    <div className="max-w-md mx-auto space-y-3 p-4">
                      <div className="w-12 h-12 rounded-full bg-sky-100 text-sky-700 flex items-center justify-center mx-auto">
                        <ShieldAlert className="w-6 h-6" />
                      </div>
                      <p className="font-bold text-slate-800 text-sm">
                        Proteção de Privacidade & LGPD Escolar
                      </p>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        A listagem inicial de estudantes é mantida em sigilo. Preencha os campos de pesquisa acima para localizar um aluno específico na rede.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : paginatedResults.length > 0 ? (
                paginatedResults.map((student) => {
                  const isAssociatedToCurrentSchool = student.escolaAtualId === activeSchool.id;

                  return (
                    <tr key={student.id} className="hover:bg-blue-50/40 transition-colors">
                      
                      {/* Código SIMADE */}
                      <td className="py-3.5 px-4 font-mono font-semibold text-slate-700 whitespace-nowrap">
                        {student.codigoSimade || 'XXXXXXX'}
                      </td>

                      {/* Nome do Aluno */}
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-900">{student.nomeCompleto}</div>
                        {student.nomeSocial && (
                          <div className="text-[10px] text-slate-500 italic">
                            Social: {student.nomeSocial}
                          </div>
                        )}
                        <div className="flex items-center gap-1 mt-1 flex-wrap">
                          {isAssociatedToCurrentSchool ? (
                            <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-300">
                              <Building className="h-3 w-3 mr-1" />
                              Escola Ativa
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-300">
                              Outra Escola
                            </span>
                          )}
                          {student.remanejado && (
                            <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-extrabold bg-emerald-600 text-white uppercase tracking-wider border border-emerald-700 shadow-2xs">
                              REMANEJADO
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Nome da Filiação */}
                      <td className="py-3.5 px-4 max-w-[220px]">
                        {student.filiacao && student.filiacao.length > 0 ? (
                          <div className="space-y-0.5">
                            {student.filiacao.slice(0, 2).map((fil, idx) => (
                              <div key={idx} className="truncate text-slate-700 text-xs">
                                {fil.nome}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400 italic">Não informada</span>
                        )}
                      </td>

                      {/* Data de Nascimento */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap font-medium text-slate-700">
                        {formatDate(student.dataNascimento)}
                      </td>

                      {/* Código INEP */}
                      <td className="py-3.5 px-4 text-center font-mono text-slate-600 whitespace-nowrap">
                        {student.codigoInep || 'XXXXXXXXXXXX'}
                      </td>

                      {/* Action Icons */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          
                          {/* 1. Visualizar (Eye) */}
                          <button
                            onClick={() => onOpenForm('VISUALIZAR', student)}
                            className="p-1.5 text-slate-600 hover:text-blue-600 hover:bg-blue-100 rounded-lg transition-colors"
                            title="Visualizar Aluno"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {/* 2. Alterar (Pencil) */}
                          <button
                            onClick={() => onOpenForm('EDITAR', student)}
                            disabled={!isAssociatedToCurrentSchool}
                            className={`p-1.5 rounded-lg transition-colors ${
                              isAssociatedToCurrentSchool
                                ? 'text-slate-600 hover:text-amber-600 hover:bg-amber-100 cursor-pointer'
                                : 'text-slate-300 cursor-not-allowed opacity-50'
                            }`}
                            title="Alterar Cadastro"
                          >
                            <Edit className="w-4 h-4" />
                          </button>

                          {/* 3. Excluir (Trash) */}
                          <button
                            onClick={() => onDeleteStudent(student)}
                            className="p-1.5 text-slate-600 hover:text-rose-600 hover:bg-rose-100 rounded-lg transition-colors"
                            title="Excluir Aluno"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>

                          {/* 4. Associar à escola (IN RED OUTLINE BOX as highlighted in screenshot 1) */}
                          <button
                            onClick={() => onOpenForm('ASSOCIAR', student)}
                            disabled={isAssociatedToCurrentSchool}
                            className={`p-1 rounded border-2 transition-all flex items-center justify-center relative group ${
                              !isAssociatedToCurrentSchool
                                ? 'border-rose-600 text-rose-600 hover:bg-rose-600 hover:text-white bg-rose-50 cursor-pointer font-bold shadow-xs'
                                : 'border-slate-300 text-slate-300 cursor-not-allowed opacity-40'
                            }`}
                            title="Associar à escola"
                          >
                            <UserCheck className="w-4 h-4" />
                            {/* Hover tooltip banner */}
                            <span className="absolute bottom-full mb-1 left-1/2 -translate-x-1/2 hidden group-hover:block bg-slate-900 text-white text-[10px] font-bold px-2 py-0.5 rounded shadow-lg whitespace-nowrap z-40">
                              Associar à escola
                            </span>
                          </button>

                          {/* 5. 3-Dots Menu (MoreVertical) */}
                          <div className="relative">
                            <button
                              onClick={() =>
                                setActiveOverflowMenu(
                                  activeOverflowMenu === student.id ? null : student.id
                                )
                              }
                              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-200 rounded-lg transition-colors"
                              title="Mais opções"
                            >
                              <MoreVertical className="w-4 h-4" />
                            </button>

                            {/* Popup Menu styled according to screenshot 2 */}
                            {activeOverflowMenu === student.id && (
                              <div className="absolute right-0 mt-1 w-56 bg-white border border-slate-300 rounded-xl shadow-2xl overflow-hidden z-50 text-left">
                                <div className="bg-[#004b87] text-white px-3 py-2 text-xs font-bold truncate">
                                  {student.nomeCompleto}
                                </div>

                                <div className="py-1 divide-y divide-slate-100 text-xs">
                                  <button
                                    onClick={() => {
                                      onOpenForm('VISUALIZAR', student);
                                      setActiveOverflowMenu(null);
                                    }}
                                    className="w-full text-left px-3 py-2 text-slate-700 hover:bg-blue-50 hover:text-[#004b87] flex items-center gap-2"
                                  >
                                    <FileText className="w-3.5 h-3.5 text-blue-600" />
                                    <span>Cadastro do Aluno</span>
                                  </button>

                                  <button
                                    onClick={() => {
                                      setHistoryModalStudent(student);
                                      setHistoryModalType('ESCOLAS');
                                      setActiveOverflowMenu(null);
                                    }}
                                    className="w-full text-left px-3 py-2 text-slate-700 hover:bg-blue-50 hover:text-[#004b87] flex items-center gap-2"
                                  >
                                    <History className="w-3.5 h-3.5 text-blue-600" />
                                    <span className="font-semibold text-rose-700">Histórico de Escolas</span>
                                  </button>

                                  <button
                                    onClick={() => {
                                      setHistoryModalStudent(student);
                                      setHistoryModalType('MATRICULAS');
                                      setActiveOverflowMenu(null);
                                    }}
                                    className="w-full text-left px-3 py-2 text-slate-700 hover:bg-blue-50 hover:text-[#004b87] flex items-center gap-2"
                                  >
                                    <GraduationCap className="w-3.5 h-3.5 text-blue-600" />
                                    <span>Histórico de Matrículas</span>
                                  </button>

                                  <button
                                    onClick={() => handleAutoGenerateCodes(student)}
                                    className="w-full text-left px-3 py-2 text-emerald-800 hover:bg-emerald-50 flex items-center gap-2 font-semibold"
                                  >
                                    <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                                    <span>Gerar Código SIMADE / INEP</span>
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>

                        </div>
                      </td>

                    </tr>
                  );
                })
              ) : (
                /* Search finished with zero results */
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500 bg-slate-50/50">
                    <div className="max-w-md mx-auto space-y-3">
                      <p className="font-bold text-slate-800 text-sm">Nenhum aluno encontrado</p>
                      <p className="text-xs text-slate-500">
                        Não encontramos nenhum aluno com os filtros especificados. O botão "INCLUIR NOVO ALUNO" foi liberado.
                      </p>
                      <button
                        onClick={handleIncluirComFiltros}
                        className="mt-2 inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-full shadow-sm cursor-pointer"
                      >
                        <UserPlus className="w-4 h-4" />
                        <span>Cadastrar Novo Aluno Agora</span>
                      </button>
                    </div>
                  </td>
                </tr>
              )}

            </tbody>
          </table>
        </div>

        {/* Table Footer */}
        <div className="p-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-50/80 text-xs text-slate-600 font-medium">
          <div className="flex items-center gap-3">
            <button
              onClick={handleRefresh}
              className="p-1.5 text-blue-600 hover:bg-blue-100 rounded-full transition-colors"
              title="Atualizar"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <span>
              Mostrando {hasSearched && totalResults > 0 ? startIndex + 1 : 0}-
              {hasSearched ? Math.min(startIndex + rowsPerPage, totalResults) : 0} de {hasSearched ? totalResults : 0}
            </span>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <span>Linhas por página:</span>
              <select
                value={rowsPerPage}
                onChange={(e) => {
                  setRowsPerPage(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="px-2 py-1 bg-white border border-slate-300 rounded-md focus:outline-none"
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
              </select>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
                disabled={currentPage === 1 || !hasSearched}
                className="p-1 text-slate-600 hover:bg-slate-200 rounded disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="font-bold px-1">{currentPage}</span>
              <button
                onClick={() => setCurrentPage((prev) => Math.min(prev + 1, totalPages))}
                disabled={currentPage === totalPages || totalResults === 0 || !hasSearched}
                className="p-1 text-slate-600 hover:bg-slate-200 rounded disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

      </div>

      {/* Histórico de Escolas e Matrículas Modal */}
      {historyModalStudent && historyModalType && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full overflow-hidden border border-slate-200 animate-fadeIn">
            
            <div className="bg-[#004b87] p-5 text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white/10 rounded-xl">
                  {historyModalType === 'ESCOLAS' ? (
                    <History className="w-6 h-6 text-blue-200" />
                  ) : (
                    <GraduationCap className="w-6 h-6 text-blue-200" />
                  )}
                </div>
                <div>
                  <h3 className="text-lg font-bold">
                    {historyModalType === 'ESCOLAS' ? 'Histórico de Vínculos de Escolas' : 'Histórico de Matrículas e Período Letivo'}
                  </h3>
                  <p className="text-xs text-blue-100">
                    Estudante: <strong>{historyModalStudent.nomeCompleto}</strong> (SIMADE: {historyModalStudent.codigoSimade})
                  </p>
                </div>
              </div>

              <button
                onClick={() => {
                  setHistoryModalStudent(null);
                  setHistoryModalType(null);
                }}
                className="p-1 text-blue-200 hover:text-white rounded-lg hover:bg-white/10 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              
              {/* Summary Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="bg-blue-50 border border-blue-200 rounded-xl p-3">
                  <span className="text-[10px] font-bold uppercase text-blue-800">Escola Ativa Atual</span>
                  <p className="font-extrabold text-slate-800 mt-0.5">{activeSchool.name}</p>
                  <p className="text-[11px] text-slate-500">INEP: {activeSchool.codeInep}</p>
                </div>

                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                  <span className="text-[10px] font-bold uppercase text-emerald-800">Período Letivo Atual</span>
                  <p className="font-extrabold text-emerald-900 mt-0.5">
                    {historyModalStudent.matricula?.anoLetivo || '2026'} - 1º Semestre
                  </p>
                  <span className="inline-block mt-1 bg-emerald-200 text-emerald-900 font-bold px-1.5 py-0.2 rounded text-[10px]">
                    Vínculo Ativo
                  </span>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <span className="text-[10px] font-bold uppercase text-slate-600">Turma e Turno</span>
                  <p className="font-extrabold text-slate-800 mt-0.5">
                    {historyModalStudent.matricula?.anoSeriePretendida || '5º Ano Regular'} ({historyModalStudent.matricula?.turnoPreferencial || 'Matutino'})
                  </p>
                  <p className="text-[11px] text-slate-500">{historyModalStudent.matricula?.etapaModalidade || 'Ensino Fundamental I'}</p>
                </div>
              </div>

              {/* History Table */}
              <div>
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-blue-600" />
                  Registros Históricos de Escolas e Turmas
                </h4>

                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 uppercase text-[10px]">
                      <tr>
                        <th className="p-2.5">Escola</th>
                        <th className="p-2.5">Etapa / Turma</th>
                        <th className="p-2.5">Turno</th>
                        <th className="p-2.5">Período Letivo</th>
                        <th className="p-2.5">Situação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-slate-800">
                      {getStudentHistory(historyModalStudent).map((item) => (
                        <tr key={item.id} className="hover:bg-slate-50">
                          <td className="p-2.5 font-bold">
                            <div>{item.nomeEscola}</div>
                            {item.inepEscola && <span className="text-[10px] text-slate-500 font-normal">INEP: {item.inepEscola}</span>}
                          </td>
                          <td className="p-2.5">{item.etapaTurma}</td>
                          <td className="p-2.5 font-semibold">{item.turno}</td>
                          <td className="p-2.5">{item.periodoLetivo}</td>
                          <td className="p-2.5">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                                item.situacao === 'Ativo'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {item.situacao}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

            </div>

            <div className="bg-slate-50 px-6 py-3 border-t border-slate-200 flex justify-end">
              <button
                onClick={() => {
                  setHistoryModalStudent(null);
                  setHistoryModalType(null);
                }}
                className="bg-[#004b87] text-white px-5 py-2 rounded-xl text-xs font-bold hover:bg-[#003764] transition-colors"
              >
                Fechar Histórico
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
};
