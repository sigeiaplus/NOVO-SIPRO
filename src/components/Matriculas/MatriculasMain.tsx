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
  saveMatricula,
  INITIAL_MATRICULAS
} from '../../lib/matriculasApi';
import { MatriculasList } from './MatriculasList';
import { NovaMatriculaForm } from './NovaMatriculaForm';
import { ImportadorMatriculasXlsx } from './ImportadorMatriculasXlsx';
import { HistoricoMatriculas } from './HistoricoMatriculas';
import { MatriculaDetailModal } from './MatriculaDetailModal';

interface MatriculasMainProps {
  activeSchool: School;
  allStudents: Student[];
  schools: School[];
  onShowToast: (msg: string, type?: 'success' | 'warning' | 'info') => void;
  onSaveStudentGlobal?: (student: Student, mode: 'INCLUIR' | 'EDITAR') => Promise<void>;
  initialTab?: string;
}

export const MatriculasMain: React.FC<MatriculasMainProps> = ({
  activeSchool,
  allStudents,
  schools,
  onShowToast,
  onSaveStudentGlobal,
  initialTab,
}) => {
  const [activeTab, setActiveTab] = useState<'ativas' | 'nova' | 'importar' | 'historico'>(
    (initialTab as any) || 'ativas'
  );

  const [matriculas, setMatriculas] = useState<Matricula[]>(INITIAL_MATRICULAS);
  const [loading, setLoading] = useState<boolean>(true);

  // Modals & Active Edit States
  const [selectedMatriculaForDetail, setSelectedMatriculaForDetail] = useState<Matricula | null>(null);
  const [editingMatricula, setEditingMatricula] = useState<Matricula | null>(null);

  // Load matriculas for active school
  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchMatriculas(activeSchool.id, allStudents);
      if (res.data) {
        setMatriculas(res.data);
      }
    } catch (err) {
      console.error('Erro ao carregar matrículas:', err);
    } finally {
      setLoading(false);
    }
  }, [activeSchool.id, allStudents]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Handler for saving single or updated matricula and student
  const handleSaveMatriculaAndStudent = async (
    matriculaData: Partial<Matricula>,
    newStudentData?: Partial<Student>
  ) => {
    let studentId = matriculaData.alunoId!;

    // Create new student globally if requested
    if (newStudentData && onSaveStudentGlobal) {
      const realStudentId = `std-${Date.now()}`;
      studentId = realStudentId;

      const fullStudent: Student = {
        id: realStudentId,
        codigoSimade: newStudentData.codigoSimade || `SIM-${Date.now().toString().slice(-6)}`,
        codigoInep: newStudentData.codigoInep || '',
        nomeCompleto: newStudentData.nomeCompleto || 'Novo Aluno',
        dataNascimento: newStudentData.dataNascimento || '',
        sexo: newStudentData.sexo || 'Outro',
        corRaca: newStudentData.corRaca || 'Não declarada',
        nacionalidade: 'Brasileira',
        ufNascimento: activeSchool.uf || 'MG',
        municipioNascimento: activeSchool.city || 'Municipio',
        escolaAtualId: activeSchool.id,
        situacaoCadastral: 'Ativo',
        arquivoPermanente: false,
        averbadoNome: false,
        documentos: newStudentData.documentos || {},
        filiacao: newStudentData.filiacao || [],
        endereco: newStudentData.endereco || {},
      };

      await onSaveStudentGlobal(fullStudent, 'INCLUIR');
      matriculaData.alunoId = realStudentId;
    }

    const fullMatricula: Matricula = {
      id: matriculaData.id || `mat-${Date.now()}`,
      alunoId: studentId,
      anoLetivo: matriculaData.anoLetivo || 2026,
      turmaId: matriculaData.turmaId || '',
      turmaNome: matriculaData.turmaNome || '',
      serie: matriculaData.serie || 'Série Inicial',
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
      alunoFiliacaoMae: matriculaData.alunoFiliacaoMae,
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
  const handleChangeSituacao = async (matricula: Matricula, novaSituacao: SituacaoMatricula) => {
    const updated: Matricula = {
      ...matricula,
      situacao: novaSituacao,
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
    let createdCount = 0;

    for (const item of summary.items) {
      if (item.statusType === 'error') continue;

      let alunoId = item.alunoEncontrado?.id;

      // If new student, create student first
      if (item.isNovoAluno && onSaveStudentGlobal) {
        alunoId = `std-imp-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
        const newStud: Student = {
          id: alunoId,
          codigoSimade: `SIM-${Date.now().toString().slice(-6)}`,
          codigoInep: item.row.inep || '',
          nomeCompleto: item.row.nomeCompleto,
          dataNascimento: item.row.dataNascimento,
          sexo: 'Outro',
          corRaca: 'Não declarada',
          nacionalidade: 'Brasileira',
          ufNascimento: activeSchool.uf || 'MG',
          municipioNascimento: activeSchool.city || 'Municipio',
          escolaAtualId: activeSchool.id,
          situacaoCadastral: 'Ativo',
          arquivoPermanente: false,
          averbadoNome: false,
          documentos: { cpf: item.row.cpf || '' },
          filiacao: [
            { nome: item.row.nomeMae || '', tipo: 'Mãe', resideComAluno: true },
            { nome: item.row.nomePai || '', tipo: 'Pai', resideComAluno: true },
          ],
        };
        await onSaveStudentGlobal(newStud, 'INCLUIR');
      }

      if (alunoId) {
        const mat: Matricula = {
          id: `mat-imp-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          alunoId,
          anoLetivo: item.row.anoLetivo || 2026,
          turmaNome: item.row.turmaNome || '',
          serie: item.row.serie || '1º Ano - Ensino Fundamental I',
          situacao: 'Ativa',
          dataMatricula: new Date().toISOString().split('T')[0],
          tipoMatricula: item.row.tipoMatricula || 'Regular',
          status: 'Ativo',
          escolaOrigem: item.row.escolaOrigem || '',
          
          alunoNome: item.row.nomeCompleto,
          alunoCpf: item.row.cpf,
          alunoInep: item.row.inep,
          alunoDataNascimento: item.row.dataNascimento,
          alunoEscolaId: activeSchool.id,
          alunoFiliacaoMae: item.row.nomeMae,
        };

        await saveMatricula(mat, activeSchool.id, matriculas);
        createdCount++;
      }
    }

    onShowToast(`Importação concluída! ${createdCount} matrículas registradas com sucesso.`, 'success');
    setActiveTab('ativas');
    await loadData();
  };

  return (
    <div className="space-y-6 pb-12 animate-fade-in">
      
      {/* Submenu Navigation Tabs */}
      <div className="bg-white p-2 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          
          {/* Tab 1: Matrículas Ativas */}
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
            <span>Matrículas Ativas</span>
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
        <div className="flex flex-col items-center justify-center py-24 text-slate-600 space-y-4 bg-white/60 rounded-3xl border border-slate-200/80 shadow-xs my-6 backdrop-blur-xs">
          <div className="relative flex items-center justify-center">
            <div className="w-12 h-12 border-4 border-sky-200 border-t-sky-600 rounded-full animate-spin"></div>
            <RefreshCw className="w-5 h-5 text-sky-600 absolute animate-pulse" />
          </div>
          <div className="text-center space-y-1">
            <p className="text-xs font-black text-slate-800 uppercase tracking-widest">
              Carregando informações...
            </p>
            <p className="text-[11px] font-semibold text-slate-500">
              Aguarde um momento enquanto o sistema processa os dados.
            </p>
          </div>
        </div>
      ) : activeTab === 'ativas' && !editingMatricula ? (
        <MatriculasList
          matriculas={matriculas}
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
        <NovaMatriculaForm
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
          allMatriculas={matriculas}
          allStudents={allStudents}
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
