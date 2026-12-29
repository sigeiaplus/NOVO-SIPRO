import { ordenarAlunos } from '../../lib/ordenacao';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Search,
  Filter,
  RefreshCw,
  UserPlus,
  ArrowRightLeft,
  XCircle,
  FileText,
  History,
  CheckCircle2,
  AlertTriangle,
  ChevronLeft,
  Users,
  Building2,
  Calendar,
  Layers,
  GraduationCap,
  Sparkles,
  Edit,
  Trash2,
  Check,
  Eraser,
  BookOpen
} from 'lucide-react';
import { Student, School as SchoolType } from '../../types/student';
import { Turma } from '../../types/avaliacao';
import { EnturmacaoRecord, EnturmacaoAuditLog } from '../../types/enturmacao';
import {
  fetchEnturmacoes,
  fetchEnturmacaoHistory,
  enturmarAluno,
  remanejarAluno,
  cancelarEnturmacao,
  enturmarAlunosLote,
} from '../../lib/enturmacaoApi';
import { fetchTurmasFromSupabase, saveTurmaToSupabase, getSupabaseClient } from '../../lib/supabase';
import { EnturmarModal } from './EnturmarModal';
import { RemanejarModal } from './RemanejarModal';
import { CancelarModal } from './CancelarModal';
import { HistoricoModal } from './HistoricoModal';
import { FiltroTurmas, TurmaCardQuadrado, TurmasLayoutToggle, classeLayoutTurmas, useFiltroTurmas, useLayoutTurmas } from '../ui/TurmaCardQuadrado';
import { formatDateToDisplay } from '../../utils/codeAndDateUtils';
import { fetchAlunosEncerrados } from '../../lib/encerradosApi';
import { periodoAnoLetivoSelecionado } from '../../lib/anoLetivoFiltro';

interface EnturmacaoMainProps {
  activeSchool: SchoolType;
  allStudents: Student[];
  onShowToast: (message: string, type: 'success' | 'error' | 'info') => void;
  onSaveStudentGlobal?: (stud: Student) => Promise<void>;
  currentUser?: { nome: string } | null;
}

export const EnturmacaoMain: React.FC<EnturmacaoMainProps> = ({
  activeSchool,
  allStudents,
  onShowToast,
  onSaveStudentGlobal,
  currentUser,
}) => {
  // State for Turmas & Data
  const [turmas, setTurmas] = useState<Turma[]>([]);
  const [layoutTurmas, setLayoutTurmas] = useLayoutTurmas();
  const [alunosEncerrados, setAlunosEncerrados] = useState<Set<string>>(new Set());
  useEffect(() => { fetchAlunosEncerrados(activeSchool.id).then(setAlunosEncerrados); }, [activeSchool.id]);
  const [enturmacoes, setEnturmacoes] = useState<EnturmacaoRecord[]>([]);
  const [historyLogs, setHistoryLogs] = useState<EnturmacaoAuditLog[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // View Mode: 'SEARCH_TURMAS' | 'MANAGE_TURMA'
  const [selectedTurma, setSelectedTurma] = useState<Turma | null>(null);

  // Search Filters for Turmas (Phase 1)


  // Selection states
  const [selectedSemEnturmacaoIds, setSelectedSemEnturmacaoIds] = useState<string[]>([]);
  const [selectedEnturmadosIds, setSelectedEnturmadosIds] = useState<string[]>([]);

  // Modals state
  const [isEnturmarModalOpen, setIsEnturmarModalOpen] = useState<boolean>(false);
  const [selectedStudentsForEnturmar, setSelectedStudentsForEnturmar] = useState<Student[]>([]);

  const [isRemanejarModalOpen, setIsRemanejarModalOpen] = useState<boolean>(false);
  const [selectedStudentForRemanejar, setSelectedStudentForRemanejar] = useState<Student | null>(null);

  const [isCancelarModalOpen, setIsCancelarModalOpen] = useState<boolean>(false);
  const [selectedStudentForCancelar, setSelectedStudentForCancelar] = useState<Student | null>(null);

  const [isHistoricoModalOpen, setIsHistoricoModalOpen] = useState<boolean>(false);
  const [selectedStudentForHistorico, setSelectedStudentForHistorico] = useState<Student | null>(null);
  const [studentHistoryLogs, setStudentHistoryLogs] = useState<EnturmacaoAuditLog[]>([]);

  const userName = currentUser?.nome || 'Secretaria (SIGEIA+)';

  // Load Turmas & Hydrate Students
  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const { data: supaTurmas } = await fetchTurmasFromSupabase(activeSchool.id);
      const loadedTurmas: Turma[] = supaTurmas || [];

      setTurmas(loadedTurmas);

      const { data: entData } = await fetchEnturmacoes(activeSchool.id);
      setEnturmacoes(entData || []);

      const { data: histData } = await fetchEnturmacaoHistory(undefined, activeSchool.id);
      setHistoryLogs(histData || []);
    } catch (err) {
      console.warn('Erro ao carregar dados de enturmação:', err);
    } finally {
      setLoading(false);
    }
  }, [activeSchool.id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Hydrate school students with turma information
  const schoolStudentsWithTurma = useMemo(() => {
    const studentsInSchool = allStudents.filter(
      (s) => s.escolaAtualId === activeSchool.id || s.escolaOriginalId === activeSchool.id || s.matricula?.escolaOrigem === activeSchool.id
    );

    return studentsInSchool.map((s) => {
      let turmaId = s.matricula?.turmaId;
      let turmaNome = s.matricula?.turma;

      // Match against turmas list
      if (!turmaNome && turmaId) {
        const matched = turmas.find((t) => t.id === turmaId || t.codigo === turmaId);
        if (matched) turmaNome = matched.nome;
      }

      // Check if student ID is in any turma's alunosIds
      if (!turmaId || !turmaNome) {
        const matchedTurma = turmas.find((t) => t.alunosIds?.includes(s.id));
        if (matchedTurma) {
          turmaId = matchedTurma.id;
          turmaNome = matchedTurma.nome;
        }
      }

      return {
        ...s,
        matricula: {
          ...s.matricula,
          turmaId: turmaId || undefined,
          turma: turmaNome || undefined,
        },
      };
    });
  }, [allStudents, activeSchool.id, turmas]);

  const { filtradas: filteredTurmas, filtro: filtroTurmas } = useFiltroTurmas(turmas);

  // Students for currently selected Turma (Phase 2)
  const alunosEnturmados = useMemo(() => {
    if (!selectedTurma) return [];
    return ordenarAlunos(enturmacoes.filter((e) => e.turmaId === selectedTurma.id)
      .map((e) => schoolStudentsWithTurma.find((x) => x.id === e.alunoId) || ({
        id: e.alunoId, nomeCompleto: e.alunoNome || '', codigoSimade: e.alunoSimade || '',
        matricula: { turmaId: e.turmaId, turma: e.turmaNome },
      } as unknown as Student)));
  }, [selectedTurma, schoolStudentsWithTurma, enturmacoes]);

  // Students without class (Phase 2)
  const alunosSemEnturmacao = useMemo(() => {
    if (!selectedTurma) return [];
    const norm = (v?: string) => (v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const etapaTurma = (selectedTurma as any).etapaEnsino || selectedTurma.etapa || '';
    return ordenarAlunos(enturmacoes.filter((e: any) => !e.turmaId && ['Ativa', 'Pendente'].includes(e.situacaoMatricula || 'Ativa') && !alunosEncerrados.has(e.alunoId)
      && (!e.etapaEnsino || !etapaTurma || norm(e.etapaEnsino) === norm(etapaTurma) || norm(etapaTurma).startsWith(norm(e.etapaEnsino)))
      && (!e.turno || !selectedTurma.turno || norm(e.turno) === norm(selectedTurma.turno)))
      .map((e) => schoolStudentsWithTurma.find((x) => x.id === e.alunoId)).filter(Boolean) as Student[]);
  }, [schoolStudentsWithTurma, enturmacoes, selectedTurma, alunosEncerrados]);

  // Handlers for selection in Section 1 (Sem Enturmação)
  const handleToggleSelectAllSemEnturmacao = () => {
    if (selectedSemEnturmacaoIds.length === alunosSemEnturmacao.length) {
      setSelectedSemEnturmacaoIds([]);
    } else {
      setSelectedSemEnturmacaoIds(alunosSemEnturmacao.map((s) => s.id));
    }
  };

  const handleToggleSelectSemEnturmacao = (id: string) => {
    setSelectedSemEnturmacaoIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  // Handlers for selection in Section 2 (Enturmados)
  const handleToggleSelectAllEnturmados = () => {
    if (selectedEnturmadosIds.length === alunosEnturmados.length) {
      setSelectedEnturmadosIds([]);
    } else {
      setSelectedEnturmadosIds(alunosEnturmados.map((s) => s.id));
    }
  };

  const handleToggleSelectEnturmado = (id: string) => {
    setSelectedEnturmadosIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  // Action: Abrir modal de enturmação para estudantes selecionados
  const handleOpenEnturmarModal = (studentsToEnturmar?: Student[]) => {
    const targetStudents = studentsToEnturmar || alunosSemEnturmacao.filter((s) => selectedSemEnturmacaoIds.includes(s.id));

    if (targetStudents.length === 0) {
      onShowToast('Selecione ao menos um aluno na lista de "Estudantes sem enturmação".', 'info');
      return;
    }

    setSelectedStudentsForEnturmar(targetStudents);
    setIsEnturmarModalOpen(true);
  };

  // Action: Confirmar enturmação vinda do modal com busca de turmas
  const handleConfirmEnturmarModal = async (turmaDestino: Turma, observacoes: string) => {
    if (selectedStudentsForEnturmar.length === 0) return;

    setLoading(true);
    try {
      const res = await enturmarAlunosLote({
        estudantes: selectedStudentsForEnturmar,
        turma: turmaDestino,
        escolaId: activeSchool.id,
        periodoLetivoId: turmaDestino.periodoLetivoId || periodoAnoLetivoSelecionado(activeSchool.id),
        periodoLetivoNome: turmaDestino.periodoLetivo || turmaDestino.anoLetivo || '',
        usuario: userName,
        observacoes: observacoes || 'Enturmação pelo painel de enturmação',
        onSaveStudentCallback: onSaveStudentGlobal,
      });

      if (res.successCount > 0) {
        onShowToast(`${res.successCount} estudante(s) enturmado(s) na turma ${turmaDestino.nome} com sucesso!`, 'success');
        setSelectedSemEnturmacaoIds([]);

        const newAlunosIds = Array.from(new Set([...(turmaDestino.alunosIds || []), ...selectedStudentsForEnturmar.map((s) => s.id)]));
        const updatedTurma = { ...turmaDestino, alunosIds: newAlunosIds };
        if (selectedTurma && selectedTurma.id === turmaDestino.id) {
          setSelectedTurma(updatedTurma);
        }
        await saveTurmaToSupabase(updatedTurma);
        await loadData();
      } else {
        onShowToast('Falha ao enturmar alunos.', 'error');
      }
    } catch (e: any) {
      onShowToast(e?.message || 'Erro durante enturmação.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleEnturmarAlunosSemEnturmacao = async (studentsToEnturmar?: Student[]) => {
    handleOpenEnturmarModal(studentsToEnturmar);
  };

  // Confirm Remanejamento
  const handleConfirmRemanejar = async (
    turmaOrigem: { id: string; nome: string },
    turmaDestino: Turma,
    motivo: string,
    observacoes?: string
  ) => {
    if (!selectedStudentForRemanejar) return;

    const res = await remanejarAluno({
      estudante: selectedStudentForRemanejar,
      turmaOrigem: turmaOrigem,
      turmaDestino: turmaDestino,
      escolaId: activeSchool.id,
      periodoLetivoId: periodoAnoLetivoSelecionado(activeSchool.id),
      periodoLetivoNome: '',
      motivo: motivo,
      observacoes: observacoes,
      usuario: userName,
      onSaveStudentCallback: onSaveStudentGlobal,
    });

    if (res.success) {
      onShowToast(
        `Estudante ${selectedStudentForRemanejar.nomeCompleto} remanejado com sucesso para ${turmaDestino.nome}!`,
        'success'
      );

      // Remove student from selectedTurma
      if (selectedTurma) {
        const newAlunosIds = (selectedTurma.alunosIds || []).filter((id) => id !== selectedStudentForRemanejar.id);
        const updatedTurma = { ...selectedTurma, alunosIds: newAlunosIds };
        setSelectedTurma(updatedTurma);
        await saveTurmaToSupabase(updatedTurma);
      }

      await loadData();
    } else {
      onShowToast(res.error || 'Erro ao realizar remanejamento.', 'error');
    }
  };

  // Confirm Cancelamento
  const handleConfirmCancelar = async (motivo: string, observacoes?: string) => {
    if (!selectedStudentForCancelar) return;

    const res = await cancelarEnturmacao({
      estudante: selectedStudentForCancelar,
      escolaId: activeSchool.id,
      periodoLetivoId: periodoAnoLetivoSelecionado(activeSchool.id),
      motivo: motivo,
      observacoes: observacoes,
      usuario: userName,
      onSaveStudentCallback: onSaveStudentGlobal,
    });

    if (res.success) {
      onShowToast(`Enturmação de ${selectedStudentForCancelar.nomeCompleto} cancelada com sucesso.`, 'info');

      // Remove student from selectedTurma.alunosIds
      if (selectedTurma) {
        const newAlunosIds = (selectedTurma.alunosIds || []).filter((id) => id !== selectedStudentForCancelar.id);
        const updatedTurma = { ...selectedTurma, alunosIds: newAlunosIds };
        setSelectedTurma(updatedTurma);
        await saveTurmaToSupabase(updatedTurma);
      }

      await loadData();
    } else {
      onShowToast(res.error || 'Erro ao cancelar enturmação.', 'error');
    }
  };

  const handleOpenHistorico = async (student: Student) => {
    setSelectedStudentForHistorico(student);
    const { data: logs } = await fetchEnturmacaoHistory(student.id, activeSchool.id);
    setStudentHistoryLogs(logs || []);
    setIsHistoricoModalOpen(true);
  };


  return (
    <div className="space-y-6">

      {/* PHASE 1: SEARCH & TURMA LISTING */}
      {!selectedTurma && (
        <div className="space-y-6">
          
          <FiltroTurmas filtro={filtroTurmas} />

          <div className="w-full">
            {filteredTurmas.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500 font-semibold">
                Nenhuma turma encontrada nesta escola para esse filtro.
              </div>
            ) : (
              <><div className="flex justify-end mb-3"><TurmasLayoutToggle layout={layoutTurmas} onTrocar={setLayoutTurmas} /></div><div className={classeLayoutTurmas(layoutTurmas)}>
                {filteredTurmas.map((turma) => (
                  <TurmaCardQuadrado key={turma.id} nome={turma.nome} codigo={turma.codigo}
                    etapa={turma.etapa} turno={turma.turno}
                    detalhe={`${turma.alunosIds?.length || 0} estudante(s)`}
                    relatorio={[
                      ['Tipo de ensino', turma.tipoEnsino || '-'],
                      ['Nível', turma.nivel || '-'],
                      ['Estudantes', String(turma.alunosIds?.length || 0)],
                    ]}
                    onEditar={() => setSelectedTurma(turma)}
                    onEnturmar={() => setSelectedTurma(turma)}
                    enturmados={schoolStudentsWithTurma
                      .filter((st) => st.matricula?.turmaId === turma.id || st.matricula?.turmaId === turma.codigo || st.matricula?.turma === turma.nome || turma.alunosIds?.includes(st.id))
                      .map((st) => st.nomeCompleto)
                      .sort((a, b) => a.localeCompare(b, 'pt-BR'))} />
                ))}
              </div></>
            )}
            <p className="mt-3 text-xs text-slate-600 font-medium">{filteredTurmas.length} turma(s) nesta escola</p>
          </div>

        </div>
      )}

      {/* PHASE 2: SELECTED TURMA DETAILED MANAGEMENT */}
      {selectedTurma && (
        <div className="space-y-6">

          {/* Return Button */}
          <div>
            <button
              onClick={() => setSelectedTurma(null)}
              className="inline-flex items-center space-x-1.5 text-xs font-bold text-[#0c326f] hover:text-blue-900 bg-white hover:bg-sky-50 px-3.5 py-2 rounded-xl border border-slate-300 transition-all cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Voltar para Turmas</span>
            </button>
          </div>

          {/* Selected Turma Summary Bar */}
          <div className="bg-[#0c326f] text-white rounded-xl shadow-md overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse text-center">
                <thead className="bg-[#0c326f] uppercase text-[10px] font-bold text-sky-200 border-b border-sky-800">
                  <tr>
                    <th className="p-2.5 text-left border-r border-sky-800 min-w-[280px]">Turma</th>
                    <th className="p-2.5 border-r border-sky-800">Turno</th>
                    <th className="p-2.5 border-r border-sky-800">Ano Admin.</th>
                    <th className="p-2.5 border-r border-sky-800">Ano Letivo</th>
                    <th className="p-2.5 border-r border-sky-800">Tipo de Ensino</th>
                    <th className="p-2.5 border-r border-sky-800">Etapa agregada</th>
                    <th className="p-2.5 border-r border-sky-800">Etapa de ensino</th>
                    <th className="p-2.5 border-r border-sky-800">Dependência</th>
                    <th className="p-2.5 border-r border-sky-800">Capacidade</th>
                    <th className="p-2.5">Estudantes Ativos</th>
                  </tr>
                </thead>
                <tbody className="font-semibold text-[11px] text-white">
                  <tr>
                    <td className="p-2.5 text-left border-r border-sky-800 truncate font-bold">
                      {selectedTurma.codigo} - {selectedTurma.nome} - {selectedTurma.enderecoEscola || activeSchool.name}
                    </td>
                    <td className="p-2.5 border-r border-sky-800">{selectedTurma.turno}</td>
                    <td className="p-2.5 border-r border-sky-800">{selectedTurma.anoLetivo || "—"}</td>
                    <td className="p-2.5 border-r border-sky-800">{selectedTurma.anoLetivo || "—"}</td>
                    <td className="p-2.5 border-r border-sky-800">{selectedTurma.tipoEnsino || 'Regular'}</td>
                    <td className="p-2.5 border-r border-sky-800">{(selectedTurma as any).etapaAgregada || selectedTurma.nivel || '—'}</td>
                    <td className="p-2.5 border-r border-sky-800">{(selectedTurma as any).etapaEnsino || selectedTurma.etapa || '—'}</td>
                    <td className="p-2.5 border-r border-sky-800">—</td>
                    <td className="p-2.5 border-r border-sky-800">{(selectedTurma as any).capacidade ?? (selectedTurma as any).numeroMaximoAlunos ?? "—"}</td>
                    <td className="p-2.5 font-bold text-amber-300 text-sm">{alunosEnturmados.length}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* SECTION 1: ALUNOS SEM ENTURMAÇÃO */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-100 border-b border-slate-200">
              <h3 className="font-bold text-[#0c326f] text-sm tracking-tight">
                Estudantes sem enturmação
              </h3>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-[#0c326f] text-white uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="p-2.5 w-10 text-center border-r border-sky-800">
                      <input
                        type="checkbox"
                        checked={selectedSemEnturmacaoIds.length > 0 && selectedSemEnturmacaoIds.length === alunosSemEnturmacao.length}
                        onChange={handleToggleSelectAllSemEnturmacao}
                        className="rounded border-slate-300 text-[#0c326f] focus:ring-sky-500 cursor-pointer"
                      />
                    </th>
                    <th className="p-2.5 border-r border-sky-800">CÓDIGO</th>
                    <th className="p-2.5 border-r border-sky-800">NOME DO ALUNO</th>
                    <th className="p-2.5 border-r border-sky-800 text-center">SEXO</th>
                    <th className="p-2.5 border-r border-sky-800 text-center">TURNO</th>
                    <th className="p-2.5 text-center">AÇÕES</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-medium text-slate-800 text-[11px]">
                  {alunosSemEnturmacao.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-slate-400 italic">
                        Não há dados disponíveis de estudantes aguardando enturmação.
                      </td>
                    </tr>
                  ) : (
                    alunosSemEnturmacao.map((student) => {
                      const isSelected = selectedSemEnturmacaoIds.includes(student.id);
                      return (
                        <tr key={student.id} className={`hover:bg-sky-50/50 ${isSelected ? 'bg-sky-50/80' : ''}`}>
                          <td className="p-2.5 text-center border-r border-slate-200">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => handleToggleSelectSemEnturmacao(student.id)}
                              className="rounded border-slate-300 text-[#0c326f] focus:ring-sky-500 cursor-pointer"
                            />
                          </td>
                          <td className="p-2.5 border-r border-slate-200 font-bold text-slate-800">
                            {student.codigoSimade || 'N/A'}
                          </td>
                          <td className="p-2.5 border-r border-slate-200 font-bold text-slate-900">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span>{student.nomeCompleto}</span>
                              {student.remanejado && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-emerald-600 text-white uppercase tracking-wider shadow-2xs">
                                  REMANEJADO
                                </span>
                              )}
                            </div>
                            {student.matricula?.anoSeriePretendida && (
                              <span className="text-[10px] text-slate-500 font-normal">
                                ({student.matricula.anoSeriePretendida})
                              </span>
                            )}
                          </td>
                          <td className="p-2.5 border-r border-slate-200 text-center">
                            {student.sexo || '-'}
                          </td>
                          <td className="p-2.5 border-r border-slate-200 text-center uppercase font-medium">
                            {student.matricula?.turnoPreferencial || selectedTurma.turno}
                          </td>
                          <td className="p-2.5 text-center">
                            <button
                              onClick={() => handleEnturmarAlunosSemEnturmacao([student])}
                              className="px-2.5 py-1 bg-[#0c326f] hover:bg-[#0c326f] text-white text-[10px] font-bold rounded transition-all cursor-pointer"
                            >
                              Enturmar
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Footer Bar */}
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="space-x-4 font-semibold text-slate-700">
                <span>Quantidade de estudantes: <strong className="text-slate-900">{alunosSemEnturmacao.length}</strong></span>
                <span>Estudantes Selecionados: <strong className="text-[#0c326f]">{selectedSemEnturmacaoIds.length}</strong></span>
              </div>

              <button
                disabled={selectedSemEnturmacaoIds.length === 0}
                onClick={() => handleEnturmarAlunosSemEnturmacao()}
                className="px-4 py-2 bg-[#12a437] hover:bg-blue-700 disabled:opacity-40 text-white font-bold text-xs uppercase rounded-lg shadow-xs transition-all flex items-center space-x-1.5 cursor-pointer"
              >
                <span>ENTURMAR ALUNOS</span>
                <span>+</span>
              </button>
            </div>
          </div>

          {/* SECTION 2: ALUNOS ENTURMADOS */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-100 border-b border-slate-200">
              <h3 className="font-bold text-[#0c326f] text-sm tracking-tight">
                Estudantes enturmados
              </h3>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-[#0c326f] text-white uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="p-2.5 w-10 text-center border-r border-sky-800">
                      <input
                        type="checkbox"
                        checked={selectedEnturmadosIds.length > 0 && selectedEnturmadosIds.length === alunosEnturmados.length}
                        onChange={handleToggleSelectAllEnturmados}
                        className="rounded border-slate-300 text-[#0c326f] focus:ring-sky-500 cursor-pointer"
                      />
                    </th>
                    <th className="p-2.5 border-r border-sky-800 text-center">SITUAÇÃO</th>
                    <th className="p-2.5 border-r border-sky-800">MATRÍCULA</th>
                    <th className="p-2.5 border-r border-sky-800">CÓDIGO INEP</th>
                    <th className="p-2.5 border-r border-sky-800">NOME DO ALUNO + ETAPA DA MATRÍCULA</th>
                    <th className="p-2.5 border-r border-sky-800 text-center">DATA DE NASCIMENTO</th>
                    <th className="p-2.5 border-r border-sky-800">FILIAÇÃO 1</th>
                    <th className="p-2.5 text-center">AÇÕES</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-medium text-slate-800 text-[11px]">
                  {alunosEnturmados.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-6 text-center text-slate-400 italic">
                        Nenhum estudante enturmado nesta turma até o momento.
                      </td>
                    </tr>
                  ) : (
                    alunosEnturmados.map((student) => {
                      const isSelected = selectedEnturmadosIds.includes(student.id);
                      const mae = student.filiacao?.find((f) => (f.tipo as string) === 'Mãe' || (f.tipo as string) === 'MÃE')?.nome || student.filiacao?.[0]?.nome || '-';

                      return (
                        <tr key={student.id} className={`hover:bg-sky-50/50 ${isSelected ? 'bg-sky-50/80' : ''}`}>
                          <td className="p-2.5 text-center border-r border-slate-200">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => handleToggleSelectEnturmado(student.id)}
                              className="rounded border-slate-300 text-[#0c326f] focus:ring-sky-500 cursor-pointer"
                            />
                          </td>
                          <td className="p-2.5 border-r border-slate-200 text-center">
                            {alunosEncerrados.has(student.id) ? (
                              <span className="px-2 py-0.5 bg-slate-300 text-slate-700 text-[10px] font-bold rounded">ENCERRADO</span>
                            ) : (
                              <span className="px-2 py-0.5 bg-emerald-500 text-white text-[10px] font-bold rounded">Ativo</span>
                            )}
                          </td>
                          <td className="p-2.5 border-r border-slate-200 font-bold text-slate-900">
                            {student.codigoSimade || 'Não informado'}
                          </td>
                          <td className="p-2.5 border-r border-slate-200 font-medium text-slate-600">
                            {student.codigoInep || '-'}
                          </td>
                          <td className="p-2.5 border-r border-slate-200 font-bold text-slate-900 uppercase">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span>{student.nomeCompleto}</span>
                              {student.remanejado && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-emerald-600 text-white uppercase tracking-wider shadow-2xs">
                                  REMANEJADO
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="p-2.5 border-r border-slate-200 text-center font-medium">
                            {student.dataNascimento ? formatDateToDisplay(student.dataNascimento) : '-'}
                          </td>
                          <td className="p-2.5 border-r border-slate-200 font-medium text-slate-700 uppercase">
                            {mae}
                          </td>
                          <td className="p-2.5 text-center">
                            <div className="flex items-center justify-center space-x-2">
                              <button
                                onClick={() => {
                                  setSelectedStudentForRemanejar(student);
                                  setIsRemanejarModalOpen(true);
                                }}
                                className="p-1 text-sky-700 hover:text-sky-900 hover:bg-sky-100 rounded transition-all cursor-pointer"
                                title="Remanejar Estudante"
                              >
                                <ArrowRightLeft className="w-4 h-4" />
                              </button>

                              <button
                                onClick={() => {
                                  setSelectedStudentForCancelar(student);
                                  setIsCancelarModalOpen(true);
                                }}
                                className="p-1 text-rose-600 hover:text-rose-800 hover:bg-rose-100 rounded transition-all cursor-pointer"
                                title="Cancelar Enturmação"
                              >
                                <XCircle className="w-4 h-4" />
                              </button>

                              <button
                                onClick={() => handleOpenHistorico(student)}
                                className="p-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded transition-all cursor-pointer"
                                title="Histórico de Enturmação"
                              >
                                <History className="w-4 h-4" />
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

            {/* Footer Bar */}
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <div className="space-x-4 font-semibold text-slate-700">
                  <span>Quantidade de estudantes: <strong className="text-slate-900">{alunosEnturmados.length}</strong></span>
                  <span>Estudantes Selecionados: <strong className="text-[#0c326f]">{selectedEnturmadosIds.length}</strong></span>
                </div>
              </div>

              {/* Warning Banner */}
              <div className="p-2.5 bg-amber-400 text-amber-950 font-bold text-xs rounded-lg flex items-center space-x-2 shadow-xs">
                <AlertTriangle className="w-4 h-4 text-amber-900 shrink-0" />
                <span>Para as turmas do Ensino Médio não é permitido remanejar mais de um estudante por vez.</span>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end space-x-3 pt-1">
                <button
                  disabled={selectedEnturmadosIds.length === 0}
                  onClick={() => {
                    const studentToRemanejar = alunosEnturmados.find((s) => selectedEnturmadosIds.includes(s.id)) || alunosEnturmados[0];
                    if (studentToRemanejar) {
                      setSelectedStudentForRemanejar(studentToRemanejar);
                      setIsRemanejarModalOpen(true);
                    }
                  }}
                  className="px-4 py-2 bg-slate-300 hover:bg-slate-400 disabled:opacity-40 text-slate-800 font-bold text-xs uppercase rounded-lg transition-all cursor-pointer flex items-center space-x-1"
                >
                  <span>REMANEJAR ALUNOS</span>
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                </button>

                <button
                  disabled={selectedEnturmadosIds.length === 0}
                  onClick={() => {
                    const studentToCancel = alunosEnturmados.find((s) => selectedEnturmadosIds.includes(s.id)) || alunosEnturmados[0];
                    if (studentToCancel) {
                      setSelectedStudentForCancelar(studentToCancel);
                      setIsCancelarModalOpen(true);
                    }
                  }}
                  className="px-4 py-2 bg-slate-300 hover:bg-slate-400 disabled:opacity-40 text-slate-800 font-bold text-xs uppercase rounded-lg transition-all cursor-pointer flex items-center space-x-1"
                >
                  <span>REMANEJAR ALUNOS: OPTATIVAS</span>
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

          </div>

        </div>
      )}

      {/* MODALS */}
      <EnturmarModal
        isOpen={isEnturmarModalOpen}
        onClose={() => setIsEnturmarModalOpen(false)}
        selectedStudents={selectedStudentsForEnturmar}
        availableTurmas={turmas}
        activeSchool={activeSchool}
        periodoLetivo={{ id: periodoAnoLetivoSelecionado(activeSchool.id), nome: '' }}
        currentEnturmacoes={enturmacoes}
        currentUser={userName}
        onConfirm={handleConfirmEnturmarModal}
      />

      <RemanejarModal
        isOpen={isRemanejarModalOpen}
        onClose={() => setIsRemanejarModalOpen(false)}
        student={selectedStudentForRemanejar}
        availableTurmas={turmas}
        activeSchool={activeSchool}
        periodoLetivo={{ id: periodoAnoLetivoSelecionado(activeSchool.id), nome: '' }}
        currentUser={userName}
        onConfirm={handleConfirmRemanejar}
      />

      <CancelarModal
        isOpen={isCancelarModalOpen}
        onClose={() => setIsCancelarModalOpen(false)}
        student={selectedStudentForCancelar}
        activeSchool={activeSchool}
        periodoLetivo={{ id: periodoAnoLetivoSelecionado(activeSchool.id), nome: '' }}
        currentUser={userName}
        onConfirm={handleConfirmCancelar}
      />

      <HistoricoModal
        isOpen={isHistoricoModalOpen}
        onClose={() => setIsHistoricoModalOpen(false)}
        student={selectedStudentForHistorico}
        logs={studentHistoryLogs}
      />

    </div>
  );
};
