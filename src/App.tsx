import React, { useState, useEffect, useCallback } from 'react';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { StudentSearch } from './components/StudentSearch';
import { FormContainer } from './components/MultiStepForm/FormContainer';
import { AvaliacaoFrequenciaMain } from './components/AvaliacaoFrequencia/AvaliacaoFrequenciaMain';
import { MatrizCurricularMain } from './components/MatrizCurricular/MatrizCurricularMain';
import { InicioDashboard } from './components/InicioDashboard';
import { MatriculasMain } from './components/Matriculas/MatriculasMain';
import { TransporteEscolarMain } from './components/TransporteEscolar/TransporteEscolarMain';
import {
  DeleteConfirmModal,
  AlertAttentionModal,
  ToastNotification,
} from './components/StudentModalConfirm';
import { LoginModal } from './components/LoginModal';
import { LandingPage } from './components/LandingPage';
import { INITIAL_SCHOOLS, INITIAL_STUDENTS } from './data/mockData';
import { Student, School, FormMode, SiproUser } from './types/student';
import {
  fetchSchoolsFromSupabase,
  fetchStudentsFromSupabase,
  saveStudentToSupabase,
  deleteStudentFromSupabase,
  isSupabaseReady,
} from './lib/supabase';
import { RefreshCw } from 'lucide-react';

export default function App() {
  const [schools, setSchools] = useState<School[]>(INITIAL_SCHOOLS);
  const [activeSchool, setActiveSchool] = useState<School>(INITIAL_SCHOOLS[0]);
  const [students, setStudents] = useState<Student[]>([]);

  // User Authentication state
  const [currentUser, setCurrentUser] = useState<SiproUser | null>(() => {
    try {
      const stored = sessionStorage.getItem('sipro_user') || sessionStorage.getItem('ded_user');
      if (stored) {
        return JSON.parse(stored);
      }
    } catch {}
    return null;
  });

  const [isLoginModalOpen, setIsLoginModalOpen] = useState<boolean>(false);

  // Backend Database Loading State
  const [dbLoading, setDbLoading] = useState<boolean>(true);
  const [viewLoading, setViewLoading] = useState<boolean>(false);

  // App Navigation state - Default to 'inicio' (Página Inicial)
  const [currentView, setCurrentView] = useState<string>('inicio');
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(false);

  const handleNavigateView = (viewId: string) => {
    if (viewId === currentView && !isFormOpen) return;
    setViewLoading(true);
    setCurrentView(viewId);
    setIsFormOpen(false);
    setIsSidebarOpen(false);
    setTimeout(() => {
      setViewLoading(false);
    }, 150);
  };

  // Form View state
  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [formMode, setFormMode] = useState<FormMode>('INCLUIR');
  const [selectedStudent, setSelectedStudent] = useState<Student | undefined>(undefined);

  // Modals & Notifications
  const [deleteCandidate, setDeleteCandidate] = useState<Student | null>(null);
  const [alertModal, setAlertModal] = useState<{ title: string; message: string } | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'info' | 'warning' } | null>(null);

  const showToast = (message: string, type: 'success' | 'info' | 'warning' = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 4500);
  };

  // Align active school to logged-in user's school constraint
  const updateSchoolFromUser = useCallback((user: SiproUser | null, availableSchools: School[]) => {
    if (!user) return;
    if (user.escolaId) {
      const matched = availableSchools.find((s) => s.id === user.escolaId);
      if (matched) {
        setActiveSchool(matched);
      }
    }
  }, []);

  // Handle User Login
  const handleLoginSuccess = (user: SiproUser) => {
    setCurrentUser(user);
    sessionStorage.setItem('sipro_user', JSON.stringify(user));
    sessionStorage.setItem('ded_user', JSON.stringify(user));

    updateSchoolFromUser(user, schools);
    showToast(`Autenticado com sucesso como ${user.nome} (${user.role}).`, 'success');
  };

  // Handle User Logout
  const handleLogout = () => {
    setCurrentUser(null);
    sessionStorage.removeItem('sipro_user');
    sessionStorage.removeItem('ded_user');
    showToast('Sessão encerrada com sucesso.', 'info');
  };

  // Load Data directly from Backend Database
  const loadSupabaseData = useCallback(async () => {
    setDbLoading(true);

    const configured = isSupabaseReady();
    if (!configured) {
      setStudents(INITIAL_STUDENTS);
      setSchools(INITIAL_SCHOOLS);
      updateSchoolFromUser(currentUser, INITIAL_SCHOOLS);
      setDbLoading(false);
      return;
    }

    // Fetch Schools
    const schoolRes = await fetchSchoolsFromSupabase();
    let currentSchoolList = INITIAL_SCHOOLS;
    if (schoolRes.data && schoolRes.data.length > 0) {
      currentSchoolList = schoolRes.data;
      setSchools(schoolRes.data);
    }

    // Align school according to user permissions
    updateSchoolFromUser(currentUser, currentSchoolList);

    // Fetch Students
    const studentRes = await fetchStudentsFromSupabase();
    if (studentRes.error) {
      setStudents(INITIAL_STUDENTS);
    } else {
      if (studentRes.data.length === 0) {
        setStudents(INITIAL_STUDENTS);
      } else {
        setStudents(studentRes.data);
      }
    }

    setDbLoading(false);
  }, [currentUser, updateSchoolFromUser]);

  useEffect(() => {
    loadSupabaseData();
  }, [loadSupabaseData]);


  const handleOpenForm = (mode: FormMode, student?: Student) => {
    setFormMode(mode);
    setSelectedStudent(student);
    setIsFormOpen(true);
  };

  const handleCloseForm = () => {
    setIsFormOpen(false);
    setSelectedStudent(undefined);
  };

  const handleSaveStudent = async (savedStudent: Student, mode: FormMode) => {
    const studentToSave: Student = {
      ...savedStudent,
      escolaAtualId: activeSchool.id,
      ultimaAtualizacao: new Date().toISOString().split('T')[0],
    };

    // Save directly to backend database if connected
    if (isSupabaseReady()) {
      const res = await saveStudentToSupabase(studentToSave);
      if (res.error) {
        showToast(`Erro ao gravar dados: ${res.error}`, 'warning');
      } else {
        showToast('Aluno salvo com sucesso no banco de dados!', 'success');
      }
    } else {
      showToast('Aluno salvo no cadastro escolar com sucesso!', 'success');
    }

    // Optimistically update UI state
    setStudents((prev) => {
      const index = prev.findIndex((s) => s.id === studentToSave.id);
      if (index >= 0) {
        const updated = [...prev];
        updated[index] = studentToSave;
        return updated;
      } else {
        return [studentToSave, ...prev];
      }
    });

    handleCloseForm();
  };

  const handleDeleteConfirm = async (reason: string) => {
    if (!deleteCandidate) return;

    const studentId = deleteCandidate.id;
    const studentName = deleteCandidate.nomeCompleto;

    // Delete directly from backend
    if (isSupabaseReady()) {
      const res = await deleteStudentFromSupabase(studentId);
      if (res.error) {
        showToast(`Erro ao excluir aluno: ${res.error}`, 'warning');
      } else {
        showToast(`Aluno ${studentName} removido do cadastro com sucesso.`, 'info');
      }
    } else {
      showToast(`Aluno ${studentName} removido do cadastro (Motivo: ${reason}).`, 'info');
    }

    setStudents((prev) => prev.filter((s) => s.id !== studentId));
    setDeleteCandidate(null);
  };

  const handleQuickAction = (actionName: string, student: Student) => {
    if (actionName === 'Averbar Nome') {
      handleOpenForm('ASSOCIAR', student);
    } else if (actionName === 'Emitir Declaração') {
      setAlertModal({
        title: 'Declaração de Matrícula Gerada',
        message: `A Declaração de Frequência e Vínculo Escolar do aluno ${student.nomeCompleto} (Código SIMADE: ${student.codigoSimade}) foi gerada para a unidade ${activeSchool.name}.`,
      });
    } else if (actionName === 'Ficha de Saúde') {
      setAlertModal({
        title: 'Ficha de Saúde & AEE',
        message: `Relatório de saúde e laudos AEE do aluno ${student.nomeCompleto} consolidados no sistema SIPRO.`,
      });
    }
  };

  const getPageTitle = () => {
    if (currentView === 'inicio' || currentView === 'dashboard') return 'Página Inicial - Visão Geral';
    if (currentView === 'matriculas' || currentView === 'matricula') return 'Gestão de Matrículas Escolare';
    if (currentView === 'matriz-periodo') return 'Estrutura Escolar - Períodos Letivos';
    if (currentView === 'matriz-divisao') return 'Estrutura Escolar - Divisões Acadêmicas';
    if (currentView === 'matriz-parametro') return 'Estrutura Escolar - Parâmetros da Matriz';
    if (currentView === 'matriz-componentes') return 'Estrutura Escolar - Componentes Curriculares (Grade)';
    if (currentView === 'matriz-matriz' || currentView === 'matriz-curricular') return 'Estrutura Escolar - Matriz Curricular';
    if (currentView === 'transporte-escolar' || currentView === 'transporte') return 'Escola - Transporte Escolar';
    if (currentView === 'avaliacao-frequencia') return 'Avaliação e Frequência Escolar';
    if (isFormOpen) {
      if (formMode === 'INCLUIR') return 'Incluir Novo Aluno';
      if (formMode === 'ASSOCIAR') return 'Associar Aluno à Escola';
      if (formMode === 'EDITAR') return 'Alterar Aluno';
      return 'Visualizar Aluno';
    }
    return 'Pesquisar Aluno';
  };

  if (!currentUser) {
    return (
      <div className="min-h-screen bg-slate-900 font-sans antialiased">
        <LandingPage onOpenLogin={() => setIsLoginModalOpen(true)} />

        <LoginModal
          isOpen={isLoginModalOpen}
          onClose={() => setIsLoginModalOpen(false)}
          onLoginSuccess={handleLoginSuccess}
          currentUser={currentUser}
          schools={schools}
        />

        {/* Toast Notification */}
        {toast && (
          <ToastNotification
            message={toast.message}
            type={toast.type}
            onClose={() => setToast(null)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col text-slate-800 font-sans antialiased">
      
      {/* Top Header */}
      <Header
        onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
        activeSchool={activeSchool}
        schools={schools}
        onSelectSchool={(school) => {
          setActiveSchool(school);
          showToast(`Unidade ativa alterada para: ${school.name}`, 'info');
        }}
        pageTitle={getPageTitle()}
        currentUser={currentUser}
        onOpenLoginModal={() => setIsLoginModalOpen(true)}
        onLogout={handleLogout}
      />

      {/* Main Layout Body */}
      <div className="flex-1 flex relative">
        
        {/* Navigation Sidebar */}
        <Sidebar
          isOpen={isSidebarOpen}
          onClose={() => setIsSidebarOpen(false)}
          currentView={currentView}
          onNavigate={handleNavigateView}
        />

        {/* Primary Content Container */}
        <main className={`flex-1 p-3 sm:p-6 max-w-7xl mx-auto w-full transition-all duration-300 ${isSidebarOpen ? 'lg:pl-64' : 'lg:pl-0'}`}>
          
          {dbLoading || viewLoading ? (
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
          ) : currentView === 'inicio' || currentView === 'dashboard' ? (
            <InicioDashboard
              activeSchool={activeSchool}
              currentUser={currentUser}
              onNavigate={handleNavigateView}
            />
          ) : currentView === 'transporte-escolar' || currentView === 'transporte' ? (
            <TransporteEscolarMain
              activeSchool={activeSchool}
              allStudents={students}
              onShowToast={showToast}
            />
          ) : currentView === 'matriculas' || currentView === 'matricula' ? (
            <MatriculasMain
              activeSchool={activeSchool}
              allStudents={students}
              schools={schools}
              onShowToast={showToast}
              onSaveStudentGlobal={async (stud, mode) => {
                await handleSaveStudent(stud, mode);
              }}
            />
          ) : currentView.startsWith('matriz') ? (
            <MatrizCurricularMain activeSchool={activeSchool} onShowToast={showToast} currentSubView={currentView} />
          ) : currentView === 'avaliacao-frequencia' ? (
            <AvaliacaoFrequenciaMain
              activeSchool={activeSchool}
              students={students}
              onShowToast={showToast}
            />
          ) : isFormOpen ? (
            <FormContainer
              mode={formMode}
              initialStudent={selectedStudent}
              allStudents={students}
              activeSchool={activeSchool}
              onClose={handleCloseForm}
              onSaveStudent={handleSaveStudent}
              onShowToast={showToast}
            />
          ) : (
            <StudentSearch
              students={students}
              activeSchool={activeSchool}
              onOpenForm={handleOpenForm}
              onDeleteStudent={(student) => setDeleteCandidate(student)}
              onQuickAction={handleQuickAction}
              onSaveStudent={handleSaveStudent}
            />
          )}

        </main>
      </div>

      {/* User Login Modal */}
      <LoginModal
        isOpen={isLoginModalOpen}
        onClose={() => setIsLoginModalOpen(false)}
        onLoginSuccess={handleLoginSuccess}
        currentUser={currentUser}
        schools={schools}
      />


      {/* Delete Confirmation Modal */}
      {deleteCandidate && (
        <DeleteConfirmModal
          student={deleteCandidate}
          onConfirm={handleDeleteConfirm}
          onCancel={() => setDeleteCandidate(null)}
        />
      )}

      {/* Attention / Alert Modal */}
      {alertModal && (
        <AlertAttentionModal
          title={alertModal.title}
          message={alertModal.message}
          onClose={() => setAlertModal(null)}
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <ToastNotification
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}

    </div>
  );
}

