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
  MoreVertical
} from 'lucide-react';
import { Matricula, MatriculaFilters, SituacaoMatricula } from '../../types/matricula';
import { Student, School } from '../../types/student';
import { fetchTurmasDaEscola, SchoolTurmaOption } from '../../lib/matriculasApi';
import { formatDateToDisplay } from '../../utils/codeAndDateUtils';

interface MatriculasListProps {
  matriculas: Matricula[];
  allStudents: Student[];
  activeSchool: School;
  onViewMatricula: (matricula: Matricula) => void;
  onEditMatricula: (matricula: Matricula) => void;
  onEnturmarAluno: (matricula: Matricula) => void;
  onChangeSituacao: (matricula: Matricula, novaSituacao: SituacaoMatricula) => void;
  onViewHistorico: (alunoId: string) => void;
  onOpenNovaMatricula: () => void;
}

export const MatriculasList: React.FC<MatriculasListProps> = ({
  matriculas,
  allStudents,
  activeSchool,
  onViewMatricula,
  onEditMatricula,
  onEnturmarAluno,
  onChangeSituacao,
  onViewHistorico,
  onOpenNovaMatricula,
}) => {
  // Filters state
  const [filters, setFilters] = useState<MatriculaFilters>({
    anoLetivo: '2026',
    turma: 'TODAS',
    serie: 'TODAS',
    situacao: 'TODAS',
    nomeAluno: '',
    simade: '',
    cpf: '',
    inep: '',
  });

  // Situacao Modal State
  const [situacaoModalMatricula, setSituacaoModalMatricula] = useState<Matricula | null>(null);
  const [targetSituacao, setTargetSituacao] = useState<SituacaoMatricula>('Ativa');

  // Multiselect state
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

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
  const itemsPerPage = 10;

  // School turmas loaded from database/config
  const [dbTurmas, setDbTurmas] = useState<SchoolTurmaOption[]>([]);

  useEffect(() => {
    fetchTurmasDaEscola(activeSchool.id).then((t) => setDbTurmas(t));
  }, [activeSchool.id]);

  // Extract unique filter options dynamically from records and school turmas
  const anosLetivosDisponiveis = useMemo(() => {
    const setAnos = new Set(matriculas.map((m) => String(m.anoLetivo)));
    setAnos.add('2026');
    setAnos.add('2025');
    return Array.from(setAnos).sort().reverse();
  }, [matriculas]);

  const turmasDisponiveis = useMemo(() => {
    const setTurmas = new Set<string>();
    matriculas.forEach((m) => {
      if (m.turmaNome) setTurmas.add(m.turmaNome);
    });
    dbTurmas.forEach((t) => {
      if (t.nome) setTurmas.add(t.nome);
    });
    allStudents.forEach((s) => {
      if (s.escolaAtualId === activeSchool.id && s.matricula?.turma) {
        setTurmas.add(s.matricula.turma);
      }
    });
    return Array.from(setTurmas).sort();
  }, [matriculas, dbTurmas, allStudents, activeSchool.id]);

  const seriesDisponiveis = useMemo(() => {
    const setSeries = new Set<string>();
    matriculas.forEach((m) => {
      if (m.serie) setSeries.add(m.serie);
    });
    return Array.from(setSeries).sort();
  }, [matriculas]);

  // Filtered matrículas
  const filteredMatriculas = useMemo(() => {
    return matriculas.filter((m) => {
      if (filters.anoLetivo !== 'TODOS' && String(m.anoLetivo) !== filters.anoLetivo) {
        return false;
      }
      if (filters.turma !== 'TODAS') {
        if (filters.turma === 'SEM_TURMA') {
          if (m.turmaNome && m.turmaNome.trim() !== '') return false;
        } else if (m.turmaNome !== filters.turma) {
          return false;
        }
      }
      if (filters.serie !== 'TODAS' && m.serie !== filters.serie) {
        return false;
      }
      if (filters.situacao !== 'TODAS' && m.situacao !== filters.situacao) {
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
  }, [matriculas, filters]);

  // Paginated matrículas
  const totalPages = Math.ceil(filteredMatriculas.length / itemsPerPage) || 1;
  const paginatedMatriculas = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredMatriculas.slice(start, start + itemsPerPage);
  }, [filteredMatriculas, currentPage]);

  const handleResetFilters = () => {
    setFilters({
      anoLetivo: '2026',
      turma: 'TODAS',
      serie: 'TODAS',
      situacao: 'TODAS',
      nomeAluno: '',
      simade: '',
      cpf: '',
      inep: '',
    });
    setCurrentPage(1);
  };

  return (
    <div className="space-y-5 animate-fade-in">
      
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

      {/* FILTROS DE BUSCA */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center space-x-2 text-xs font-black text-slate-800 uppercase tracking-wider">
            <Filter className="w-4 h-4 text-sky-600" />
            <span>Filtros de Pesquisa de Matrícula</span>
          </div>

          <button
            onClick={handleResetFilters}
            className="text-[11px] font-bold text-sky-600 hover:text-sky-800 flex items-center space-x-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 inline" />
            <span>Limpar Filtros</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          
          {/* Nome Aluno */}
          <div>
            <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
              Nome do Aluno
            </label>
            <div className="relative">
              <input
                type="text"
                placeholder="Buscar por nome..."
                value={filters.nomeAluno}
                onChange={(e) => {
                  setFilters({ ...filters, nomeAluno: e.target.value });
                  setCurrentPage(1);
                }}
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-medium bg-slate-50/50"
              />
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            </div>
          </div>

          {/* Ano Letivo */}
          <div>
            <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
              Ano Letivo
            </label>
            <select
              value={filters.anoLetivo}
              onChange={(e) => {
                setFilters({ ...filters, anoLetivo: e.target.value });
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-slate-50/50"
            >
              <option value="TODOS">Todos os Anos</option>
              {anosLetivosDisponiveis.map((ano) => (
                <option key={ano} value={ano}>{ano}</option>
              ))}
            </select>
          </div>

          {/* Situação */}
          <div>
            <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
              Situação da Matrícula
            </label>
            <select
              value={filters.situacao}
              onChange={(e) => {
                setFilters({ ...filters, situacao: e.target.value });
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-slate-50/50"
            >
              <option value="TODAS">Todas as Situações</option>
              <option value="Ativa">Ativa</option>
              <option value="Pendente">Pendente</option>
              <option value="Concluída">Concluída</option>
              <option value="Transferido">Transferido</option>
              <option value="Cancelada">Cancelada</option>
            </select>
          </div>

          {/* Série */}
          <div>
            <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
              Série / Etapa
            </label>
            <select
              value={filters.serie}
              onChange={(e) => {
                setFilters({ ...filters, serie: e.target.value });
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-medium bg-slate-50/50"
            >
              <option value="TODAS">Todas as Séries</option>
              {seriesDisponiveis.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          {/* Turma */}
          <div>
            <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
              Turma
            </label>
            <select
              value={filters.turma}
              onChange={(e) => {
                setFilters({ ...filters, turma: e.target.value });
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-medium bg-slate-50/50"
            >
              <option value="TODAS">Todas as Turmas</option>
              <option value="SEM_TURMA">-- Não Enturmados --</option>
              {turmasDisponiveis.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>

          {/* SIMADE (Primary Identifier) */}
          <div>
            <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
              Código SIMADE
            </label>
            <input
              type="text"
              placeholder="Ex: 10123456"
              value={filters.simade}
              onChange={(e) => {
                setFilters({ ...filters, simade: e.target.value });
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 text-xs border border-sky-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-sky-50/40 text-sky-950 font-mono"
            />
          </div>

          {/* INEP */}
          <div>
            <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
              Código INEP
            </label>
            <input
              type="text"
              placeholder="Ex: 1192837401"
              value={filters.inep}
              onChange={(e) => {
                setFilters({ ...filters, inep: e.target.value });
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-medium bg-slate-50/50 font-mono"
            />
          </div>

          {/* CPF */}
          <div>
            <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
              CPF do Aluno
            </label>
            <input
              type="text"
              placeholder="000.000.000-00"
              value={filters.cpf}
              onChange={(e) => {
                setFilters({ ...filters, cpf: e.target.value });
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-medium bg-slate-50/50 font-mono"
            />
          </div>

        </div>
      </div>

      {/* Batch Actions Bar */}
      {selectedIds.length > 0 && (
        <div className="bg-sky-900 text-white p-3 rounded-2xl flex flex-wrap items-center justify-between gap-3 shadow-md animate-in fade-in">
          <div className="flex items-center space-x-2">
            <span className="w-5 h-5 rounded-md bg-sky-700 text-sky-100 flex items-center justify-center text-xs font-black">
              {selectedIds.length}
            </span>
            <span className="text-xs font-bold">matrícula(s) selecionada(s)</span>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={() => setSelectedIds([])}
              className="px-3 py-1.5 rounded-lg bg-sky-800 hover:bg-sky-700 text-sky-200 text-xs font-bold cursor-pointer transition-all"
            >
              Desmarcar Todas
            </button>
          </div>
        </div>
      )}

      {/* LISTAGEM DE MATRÍCULAS (TABELA) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-slate-700">
            Exibindo <strong className="text-sky-700">{filteredMatriculas.length}</strong> matrículas encontradas
          </div>
        </div>

        {paginatedMatriculas.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="w-12 h-12 bg-sky-50 text-sky-600 rounded-2xl flex items-center justify-center mx-auto">
              <GraduationCap className="w-6 h-6" />
            </div>
            <p className="text-sm font-bold text-slate-800">
              Nenhuma matrícula encontrada com os filtros selecionados.
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Tente redefinir os filtros ou clique em "Nova Matrícula" para registrar um aluno nesta escola.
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
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-100/80 text-slate-700 text-[11px] font-black uppercase tracking-wider border-b border-slate-200">
                  <th className="py-3 px-3 text-center w-10">
                    <input
                      type="checkbox"
                      checked={selectedIds.length === filteredMatriculas.length && filteredMatriculas.length > 0}
                      onChange={toggleSelectAll}
                      className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer"
                    />
                  </th>
                  <th className="py-3 px-4">Aluno / Filiação</th>
                  <th className="py-3 px-3">SIMADE / INEP / CPF</th>
                  <th className="py-3 px-3">Nascimento</th>
                  <th className="py-3 px-3 text-center">Ano</th>
                  <th className="py-3 px-3">Série / Etapa</th>
                  <th className="py-3 px-3">Turma</th>
                  <th className="py-3 px-3 text-center">Data Matrícula</th>
                  <th className="py-3 px-3 text-center">Situação</th>
                  <th className="py-3 px-4 text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {paginatedMatriculas.map((m) => {
                  const isSelected = selectedIds.includes(m.id);
                  return (
                    <tr
                      key={m.id}
                      className={`transition-all group ${
                        isSelected ? 'bg-sky-100/70 hover:bg-sky-100' : 'hover:bg-sky-50/50'
                      }`}
                    >
                      <td className="py-3.5 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectRow(m.id)}
                          className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer"
                        />
                      </td>
                    
                    {/* Aluno */}
                    <td className="py-3.5 px-4 font-bold text-slate-900">
                      <div className="flex items-start space-x-2.5">
                        <div className="p-2 rounded-xl bg-sky-100 text-sky-800 font-black shrink-0 mt-0.5">
                          {m.alunoNome ? m.alunoNome.charAt(0) : 'A'}
                        </div>
                        <div>
                          <p className="font-extrabold text-slate-900 group-hover:text-sky-700 transition-colors">
                            {m.alunoNome || 'Aluno Não Identificado'}
                          </p>
                          <p className="text-[10px] text-slate-500 font-medium">
                            Mãe: {m.alunoFiliacaoMae || 'Não informada'}
                          </p>
                        </div>
                      </div>
                    </td>

                    {/* SIMADE / INEP / CPF */}
                    <td className="py-3.5 px-3 font-mono font-medium text-slate-700">
                      <div className="space-y-0.5">
                        <span className="inline-block bg-sky-100 text-sky-900 font-black text-[10px] px-1.5 py-0.2 rounded border border-sky-300">
                          SIMADE: {m.alunoSimade || '--'}
                        </span>
                        <span className="block text-slate-800 font-bold text-[11px]">INEP: {m.alunoInep || '--'}</span>
                        <span className="text-[10px] text-slate-500 block">CPF: {m.alunoCpf || '--'}</span>
                      </div>
                    </td>

                    {/* Data Nascimento */}
                    <td className="py-3.5 px-3 text-slate-700 font-medium whitespace-nowrap">
                      {formatDateToDisplay(m.alunoDataNascimento) || '--'}
                    </td>

                    {/* Ano Letivo */}
                    <td className="py-3.5 px-3 text-center font-black text-sky-900">
                      {m.anoLetivo}
                    </td>

                    {/* Série */}
                    <td className="py-3.5 px-3 font-semibold text-slate-800">
                      {m.serie}
                    </td>

                    {/* Turma */}
                    <td className="py-3.5 px-3">
                      {m.turmaNome ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-sky-100 text-sky-900 font-extrabold text-[11px] border border-sky-200">
                          {m.turmaNome}
                        </span>
                      ) : (
                        <span className="text-amber-700 bg-amber-50 px-2 py-0.5 rounded text-[10px] font-bold border border-amber-200">
                          Não enturmado
                        </span>
                      )}
                    </td>

                    {/* Data Matrícula */}
                    <td className="py-3.5 px-3 text-center text-slate-600 font-medium whitespace-nowrap">
                      {formatDateToDisplay(m.dataMatricula)}
                    </td>

                    {/* Situação */}
                    <td className="py-3.5 px-3 text-center">
                      <span className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${
                        m.situacao === 'Ativa'
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : m.situacao === 'Pendente'
                          ? 'bg-amber-100 text-amber-800 border border-amber-300'
                          : m.situacao === 'Transferido'
                          ? 'bg-purple-100 text-purple-800 border border-purple-300'
                          : 'bg-slate-200 text-slate-700'
                      }`}>
                        {m.situacao}
                      </span>
                    </td>

                    {/* Ações */}
                    <td className="py-3.5 px-4 text-center">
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
                          title="Enturmar Aluno"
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
                          title="Ver Histórico do Aluno"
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
          <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
            <div className="text-xs text-slate-500 font-medium">
              Página <strong className="text-slate-800">{currentPage}</strong> de <strong className="text-slate-800">{totalPages}</strong>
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
        <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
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
              <label className="block text-xs font-extrabold text-slate-700">
                Selecione a Nova Situação:
              </label>
              <select
                value={targetSituacao}
                onChange={(e) => setTargetSituacao(e.target.value as SituacaoMatricula)}
                className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl font-extrabold focus:ring-2 focus:ring-sky-500"
              >
                <option value="Ativa">Ativa (Em curso)</option>
                <option value="Pendente">Pendente (Documentação/Matrícula)</option>
                <option value="Concluída">Concluída (Aprovado/Fim do ano)</option>
                <option value="Transferido">Transferido (Saída da escola)</option>
                <option value="Cancelada">Cancelada</option>
              </select>
            </div>

            <div className="pt-2 flex justify-end space-x-2">
              <button
                onClick={() => setSituacaoModalMatricula(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  onChangeSituacao(situacaoModalMatricula, targetSituacao);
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

    </div>
  );
};
