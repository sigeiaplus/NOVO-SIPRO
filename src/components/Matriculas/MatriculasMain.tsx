import React, { useState, useEffect, useCallback } from 'react';
import {
  GraduationCap,
  PlusCircle,
  FileSpreadsheet,
  History,
  RefreshCw
} from 'lucide-react';
import { Matricula, SituacaoMatricula, ImportPreviewSummary } from '../../types/matricula';
import { Student, School } from '../../types/student';
import {
  fetchMatriculas,
  fetchResumoMatriculas,
  saveMatricula,
  FiltrosBuscaMatriculas,
  INITIAL_MATRICULAS
} from '../../lib/matriculasApi';
import { anoLetivoSelecionado } from '../../lib/anoLetivoFiltro';
import { MatriculasList } from './MatriculasList';
import { NovaMatriculaForm } from './NovaMatriculaForm';
import { ImportadorMatriculasXlsx } from './ImportadorMatriculasXlsx';
import { HistoricoMatriculas } from './HistoricoMatriculas';
import { MatriculaDetailModal } from './MatriculaDetailModal';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';

interface MatriculasMainProps {
  activeSchool: School;
  allStudents: Student[];
  schools: School[];
  onShowToast: (msg: string, type?: 'success' | 'warning' | 'info') => void;
  onSaveStudentGlobal?: (student: Student, mode: 'INCLUIR' | 'EDITAR') => Promise<void>;
  initialTab?: string;
  initialAlunoId?: string;
  onIncluirAluno?: () => void;
}

export const MatriculasMain: React.FC<MatriculasMainProps> = ({
  activeSchool,
  allStudents,
  schools,
  onShowToast,
  onSaveStudentGlobal,
  initialTab,
  initialAlunoId,
  onIncluirAluno,
}) => {
  const [activeTab, setActiveTab] = useState<'ativas' | 'nova' | 'importar' | 'historico'>(
    (initialTab as any) || (initialAlunoId ? 'nova' : 'ativas')
  );

  const [matriculas, setMatriculas] = useState<Matricula[]>(INITIAL_MATRICULAS);
  const [porTurma, setPorTurma] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState<boolean>(true);

  // Modals & Active Edit States
  const [selectedMatriculaForDetail, setSelectedMatriculaForDetail] = useState<Matricula | null>(null);
  const [editingMatricula, setEditingMatricula] = useState<Matricula | null>(null);

  // Sem baixar a lista inteira: resumo da tabela + pesquisa LGPD no
  // servidor quando a lista pede com filtro válido.
  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const ano = anoLetivoSelecionado(activeSchool.id);
      const res = await fetchResumoMatriculas(activeSchool.id, ano);
      if (res.data) setPorTurma(res.data.porTurma);
      if (res.error) onShowToast(res.error, 'warning');
    } finally {
      setLoading(false);
    }
  }, [activeSchool.id, onShowToast]);

  const buscarMatriculas = useCallback(async (filtros: FiltrosBuscaMatriculas) => {
    const res = await fetchMatriculas(activeSchool.id, allStudents, filtros);
    if (res.error) {
      onShowToast(res.error, 'warning');
      return;
    }
    setMatriculas(res.data);
  }, [activeSchool.id, allStudents, onShowToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Handler for saving single or updated matricula and student
  const handleSaveMatriculaAndStudent = async (
    matriculaData: Partial<Matricula>,
    newStudentData?: Partial<Student>
  ) => {
    const studentId = matriculaData.alunoId!;
    const fullMatricula: Matricula = {
      id: matriculaData.id || crypto.randomUUID(),
      alunoId: studentId,
      anoLetivo: matriculaData.anoLetivo || anoLetivoSelecionado(activeSchool.id) || 0,
      turmaId: matriculaData.turmaId || '',
      turmaNome: matriculaData.turmaNome || '',
      serie: matriculaData.etapaEnsino || matriculaData.serie || '', tipoEnsino: matriculaData.tipoEnsino, etapaAgregada: matriculaData.etapaAgregada, etapaEnsino: matriculaData.etapaEnsino, turno: matriculaData.turno, dataEncerramento: matriculaData.dataEncerramento, motivoEncerramento: matriculaData.motivoEncerramento, justificativa: matriculaData.justificativa,
      situacao: matriculaData.situacao || 'Ativa',
      dataMatricula: matriculaData.dataMatricula || new Date().toISOString().split('T')[0],
      tipoMatricula: matriculaData.tipoMatricula || 'Regular',
      status: 'Ativo',
      escolaOrigem: matriculaData.escolaOrigem || '',
      observacoes: matriculaData.observacoes || '',

      // Joined fields
      alunoNome: matriculaData.alunoNome,
      alunoCpf: matriculaData.alunoCpf,
      alunoInep: matriculaData.alunoInep,
      alunoDataNascimento: matriculaData.alunoDataNascimento,
      alunoEscolaId: activeSchool.id,
      alunoFiliacao1: matriculaData.alunoFiliacao1, alunoFiliacao2: matriculaData.alunoFiliacao2,
    };

    const res = await saveMatricula(fullMatricula, activeSchool.id, matriculas);
    if (!res.success) {
      onShowToast(res.error || 'Erro ao salvar matrícula.', 'warning');
      return;
    }

    onShowToast('Matrícula registrada/atualizada com sucesso!', 'success');
    setEditingMatricula(null);
    setActiveTab('ativas');
    await loadData();
  };

  // Handler for quick status change
  const handleChangeSituacao = async (matricula: Matricula, novaSituacao: SituacaoMatricula, justificativa?: string) => {
    const updated: Matricula = {
      ...matricula,
      situacao: novaSituacao,
      justificativa: justificativa || matricula.justificativa,
    };

    const res = await saveMatricula(updated, activeSchool.id, matriculas);
    if (!res.success) {
      onShowToast(res.error || 'Erro ao alterar situação.', 'warning');
      return;
    }

    onShowToast(`Situação da matrícula alterada para: ${novaSituacao}`, 'success');
    await loadData();
  };

  // Handler for batch XLSX import
  const handleConfirmBatchImport = async (summary: ImportPreviewSummary) => {
    let createdCount = 0; const falhas: string[] = [];
    for (const item of summary.items) {
      if (item.statusType === 'error' || !item.alunoEncontrado?.id) { falhas.push(`Linha ${item.row.rowNumber}: ${item.statusText}`); continue; }
      const mat: Matricula = { id: crypto.randomUUID(), alunoId: item.alunoEncontrado.id, anoLetivo: item.row.anoLetivo, turmaId: '', turmaNome: '', serie: item.row.etapaEnsino || item.row.serie, tipoEnsino: item.row.tipoEnsino, etapaAgregada: item.row.etapaAgregada, etapaEnsino: item.row.etapaEnsino || item.row.serie, turno: item.row.turno, situacao: 'Pendente', dataMatricula: new Date().toISOString().split('T')[0], tipoMatricula: item.row.tipoMatricula || 'Nova', status: 'Ativo', escolaOrigem: item.row.escolaOrigem || '', observacoes: item.row.observacoes || '', alunoNome: item.row.nomeCompleto, alunoCpf: item.row.cpf, alunoInep: item.row.inep, alunoDataNascimento: item.row.dataNascimento, alunoEscolaId: activeSchool.id, alunoFiliacao1: item.row.filiacao1, alunoFiliacao2: item.row.filiacao2 };
      const resImport = await saveMatricula(mat, activeSchool.id, matriculas);
      if (resImport.success) createdCount++; else falhas.push(`Linha ${item.row.rowNumber}: ${resImport.error || 'não salva'}`);
    }
    onShowToast(`Importação: ${createdCount} pré-enturmação(ões) salva(s)${falhas.length ? `; ${falhas.length} erro(s): ${falhas.slice(0,3).join(' | ')}` : ''}.`, falhas.length ? 'warning' : 'success');
    if (createdCount) { setActiveTab('ativas'); await loadData(); }
  };

  return (
    <div className="space-y-6 pb-12 animate-fade-in">
      
      {/* Submenu Navigation Tabs */}
      <div className="bg-white p-2 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          
          {/* Tab 1: Consultar */}
          <button
            onClick={() => {
              setActiveTab('ativas');
              setEditingMatricula(null);
            }}
            className={`px-4 py-2.5 rounded-xl text-xs font-extrabold transition-all flex items-center space-x-2 cursor-pointer ${
              activeTab === 'ativas'
                ? 'bg-sky-600 text-white shadow-md'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <GraduationCap className="w-4 h-4" />
            <span>Consultar</span>
          </button>

          {/* Tab 2: Nova Matrícula */}
          <button
            onClick={() => {
              setActiveTab('nova');
              setEditingMatricula(null);
            }}
            className={`px-4 py-2.5 rounded-xl text-xs font-extrabold transition-all flex items-center space-x-2 cursor-pointer ${
              activeTab === 'nova'
                ? 'bg-sky-600 text-white shadow-md'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <PlusCircle className="w-4 h-4" />
            <span>Nova Matrícula</span>
          </button>

          {/* Tab 3: Importar Matrículas */}
          <button
            onClick={() => {
              setActiveTab('importar');
              setEditingMatricula(null);
            }}
            className={`px-4 py-2.5 rounded-xl text-xs font-extrabold transition-all flex items-center space-x-2 cursor-pointer ${
              activeTab === 'importar'
                ? 'bg-sky-600 text-white shadow-md'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Importar Matrículas</span>
          </button>

          {/* Tab 4: Histórico */}
          <button
            onClick={() => {
              setActiveTab('historico');
              setEditingMatricula(null);
            }}
            className={`px-4 py-2.5 rounded-xl text-xs font-extrabold transition-all flex items-center space-x-2 cursor-pointer ${
              activeTab === 'historico'
                ? 'bg-sky-600 text-white shadow-md'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <History className="w-4 h-4" />
            <span>Histórico</span>
          </button>

        </div>

        <button
          onClick={loadData}
          title="Recarregar Matrículas"
          className="p-2 text-slate-500 hover:text-sky-700 hover:bg-slate-100 rounded-xl transition-all cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* View Content Rendering */}
      {loading ? (
        <CarregandoPadrao tela="matrículas" className="my-6" />
      ) : activeTab === 'ativas' && !editingMatricula ? (
        <MatriculasList
          matriculas={matriculas}
          porTurma={porTurma}
          onBuscar={buscarMatriculas}
          allStudents={allStudents}
          activeSchool={activeSchool}
          onViewMatricula={(m) => setSelectedMatriculaForDetail(m)}
          onEditMatricula={(m) => {
            setEditingMatricula(m);
            setActiveTab('nova');
          }}
          onEnturmarAluno={(m) => {
            setEditingMatricula(m);
            setActiveTab('nova');
          }}
          onChangeSituacao={handleChangeSituacao}
          onViewHistorico={() => setActiveTab('historico')}
          onOpenNovaMatricula={() => {
            setEditingMatricula(null);
            setActiveTab('nova');
          }}
          onBatchUpdateSuccess={loadData}
          onShowToast={onShowToast}
        />
      ) : activeTab === 'nova' ? (
        <NovaMatriculaForm onIncluirAluno={onIncluirAluno} initialAlunoId={initialAlunoId}
          allStudents={allStudents}
          activeSchool={activeSchool}
          existingMatriculas={matriculas}
          initialEditMatricula={editingMatricula}
          onSaveMatriculaAndStudent={handleSaveMatriculaAndStudent}
          onCancel={() => {
            setEditingMatricula(null);
            setActiveTab('ativas');
          }}
          onShowToast={onShowToast}
        />
      ) : activeTab === 'importar' ? (
        <ImportadorMatriculasXlsx
          allStudents={allStudents}
          activeSchool={activeSchool}
          existingMatriculas={matriculas}
          onConfirmBatchImport={handleConfirmBatchImport}
          onCancel={() => setActiveTab('ativas')}
          onShowToast={onShowToast}
        />
      ) : (
        <HistoricoMatriculas
          escolaId={activeSchool.id}
          allMatriculas={matriculas}
          allStudents={allStudents.filter((a) => a.escolaAtualId === activeSchool.id)}
          schools={schools}
        />
      )}

      {/* Matrícula Visualização Modal */}
      {selectedMatriculaForDetail && (
        <MatriculaDetailModal
          matricula={selectedMatriculaForDetail}
          student={allStudents.find((s) => s.id === selectedMatriculaForDetail.alunoId)}
          onClose={() => setSelectedMatriculaForDetail(null)}
          onEdit={(m) => {
            setSelectedMatriculaForDetail(null);
            setEditingMatricula(m);
            setActiveTab('nova');
          }}
          onPrint={(m) => {
            onShowToast(`Comprovante de Matrícula de ${m.alunoNome} enviado para impressão.`, 'info');
          }}
        />
      )}

    </div>
  );
};
