import React, { useState, useEffect, useCallback } from 'react';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { StudentSearch } from './components/StudentSearch';
import { FormContainer } from './components/MultiStepForm/FormContainer';
import { AvaliacaoFrequenciaMain } from './components/AvaliacaoFrequencia/AvaliacaoFrequenciaMain';
import { FechamentoTrimestres } from './components/Fechamento/FechamentoTrimestres';
import { EncerramentoAnoLetivo } from './components/Encerramento/EncerramentoAnoLetivo';
import { MatrizCurricularMain } from './components/MatrizCurricular/MatrizCurricularMain';
import { InicioDashboard } from './components/InicioDashboard';
import { SelectProprioGlobal } from './components/SelectProprioGlobal';
import { MatriculasMain } from './components/Matriculas/MatriculasMain';
import { TransporteEscolarMain } from './components/TransporteEscolar/TransporteEscolarMain';
import { EnturmacaoMain } from './components/Enturmacao/EnturmacaoMain';
import { HorariosAulasMain } from './components/HorariosAulas/HorariosAulasMain';
import { RedesConfiguracoesMain } from './components/Redes/RedesConfiguracoesMain';
import { LocationBreadcrumbBar, caminhoDaPagina } from './components/LocationBreadcrumbBar';
import { ServicosModulo, TelaEmBreve } from './components/ServicosModulo';
import { AulasMain } from './components/Aulas/AulasMain';
import {
  DeleteConfirmModal,
  AlertAttentionModal,
  ToastNotification,
} from './components/StudentModalConfirm';
import { LandingPage } from './components/LandingPage';
import { INITIAL_SCHOOLS, INITIAL_STUDENTS } from './data/mockData';
import { Student, School, FormMode, SiproUser } from './types/student';
import {
  getSupabaseClient,
  DEFAULT_SUPABASE_URL,
  DEFAULT_SUPABASE_ANON_KEY,
  fetchSchoolsFromSupabase,
  fetchStudentsFromSupabase,
  saveStudentToSupabase,
  deleteStudentFromSupabase,
  isSupabaseReady,
  garantirSessaoAuth,
} from './lib/supabase';
import { RefreshCw } from 'lucide-react';
import { limparMensagemTecnica } from './lib/mensagemLimpa';

// Route Helper utilities
const parseHashRoute = (hash: string) => {
  const clean = hash.replace(/^#\/?/, '').trim();
  if (!clean || clean === 'inicio' || clean === 'dashboard') {
    return { view: 'inicio', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (clean === 'aluno/pesquisa' || clean === 'pesquisar-aluno' || clean === 'aluno') {
    return { view: 'pesquisar-aluno', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (clean === 'aluno/novo' || clean === 'aluno/incluir') {
    return { view: 'pesquisar-aluno', isFormOpen: true, formMode: 'INCLUIR' as FormMode };
  }
  if (clean === 'aluno/editar') {
    return { view: 'pesquisar-aluno', isFormOpen: true, formMode: 'EDITAR' as FormMode };
  }
  if (clean === 'aluno/associar') {
    return { view: 'pesquisar-aluno', isFormOpen: true, formMode: 'ASSOCIAR' as FormMode };
  }
  if (clean === 'aluno/matricula' || clean === 'matriculas') {
    return { view: 'matriculas', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (clean === 'aluno/enturmar' || clean === 'enturmar' || clean === 'turma') {
    return { view: 'enturmar', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (clean === 'aluno/avaliacao-frequencia' || clean === 'avaliacao-frequencia') {
    return { view: 'avaliacao-frequencia', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (clean === 'aluno/encerramento' || clean === 'encerramento' || clean === 'encerramento-ano-letivo') {
    return { view: 'encerramento-ano-letivo', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (clean === 'escola/transporte-escolar' || clean === 'transporte-escolar') {
    return { view: 'transporte-escolar', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (clean === 'escola/horarios-aulas' || clean === 'horarios-aulas') {
    return { view: 'horarios-aulas', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (clean === 'secretaria/fechamento-trimestres' || clean === 'fechamento-trimestres') {
    return { view: 'fechamento-trimestres', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (clean.startsWith('matriz-curricular/') || clean.startsWith('matriz')) {
    const sub = clean.split('/')[1] || clean;
    if (sub === 'componentes') return { view: 'matriz-componentes', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
    if (sub === 'parametros') return { view: 'matriz-parametro', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
    if (sub === 'divisoes') return { view: 'matriz-divisao', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
    if (sub === 'periodos') return { view: 'matriz-periodo', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
    return { view: 'matriz-matriz', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }

  if (
    clean === 'modulo-matriz' || clean === 'modulo-alunos' || clean === 'modulo-aulas' ||
    clean === 'modulo-escola' || clean === 'modulo-secretaria' ||
    clean === 'aulas-distribuicao' || clean === 'aulas-lancamento' || clean === 'aulas-dadas' ||
    clean === 'relatorios' || clean === 'configuracoes' || clean === 'redes-configuracoes'
  ) {
    return { view: clean, isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }

  return { view: clean, isFormOpen: false, formMode: 'INCLUIR' as FormMode };
};

const buildHashRoute = (view: string, isFormOpen: boolean, formMode?: FormMode) => {
  if (isFormOpen) {
    if (formMode === 'INCLUIR') return '#/aluno/novo';
    if (formMode === 'EDITAR') return '#/aluno/editar';
    if (formMode === 'ASSOCIAR') return '#/aluno/associar';
    return '#/aluno/novo';
  }
  switch (view) {
    case 'inicio':
    case 'dashboard':
      return '#/inicio';
    case 'pesquisar-aluno':
    case 'aluno':
      return '#/aluno/pesquisa';
    case 'matriculas':
    case 'matricula':
      return '#/aluno/matricula';
    case 'enturmar':
    case 'turma':
      return '#/aluno/enturmar';
    case 'avaliacao-frequencia':
      return '#/aluno/avaliacao-frequencia';
    case 'encerramento-ano-letivo':
      return '#/aluno/encerramento';
    case 'transporte-escolar':
    case 'transporte':
      return '#/escola/transporte-escolar';
    case 'horarios-aulas':
      return '#/escola/horarios-aulas';
    case 'modulo-matriz':
    case 'modulo-alunos':
    case 'modulo-aulas':
    case 'modulo-escola':
    case 'modulo-secretaria':
    case 'aulas-distribuicao':
    case 'aulas-lancamento':
    case 'aulas-dadas':
    case 'relatorios':
    case 'configuracoes':
      return `#/${view}`;
    case 'redes-configuracoes':
      return '#/redes-configuracoes';
    case 'fechamento-trimestres':
      return '#/secretaria/fechamento-trimestres';
    case 'matriz-matriz':
    case 'matriz-curricular':
      return '#/matriz-curricular/matriz';
    case 'matriz-componentes':
      return '#/matriz-curricular/componentes';
    case 'matriz-parametro':
      return '#/matriz-curricular/parametros';
    case 'matriz-divisao':
      return '#/matriz-curricular/divisoes';
    case 'matriz-periodo':
      return '#/matriz-curricular/periodos';
    default:
      return `#/${view}`;
  }
};

export default function App() {
  const [schools, setSchools] = useState<School[]>(INITIAL_SCHOOLS);
  const [activeSchool, setActiveSchool] = useState<School>(INITIAL_SCHOOLS[0]);
  const [students, setStudents] = useState<Student[]>([]);

  // User Authentication state
  const [currentUser, setCurrentUser] = useState<SiproUser | null>(() => {
    try {
      // Login salvo no localStorage (sobrevive a recarregar e fechar/abrir).
      // sessionStorage antigo só é migrado uma vez, nunca é a fonte.
      let stored = localStorage.getItem('sipro_user');
      if (!stored) {
        stored = sessionStorage.getItem('sipro_user') || sessionStorage.getItem('ded_user');
        if (stored) localStorage.setItem('sipro_user', stored);
      }
      sessionStorage.removeItem('sipro_user');
      sessionStorage.removeItem('ded_user');
      if (stored) {
        return JSON.parse(stored);
      }
    } catch {}
    return null;
  });


  // Backend Database Loading State
  const [dbLoading, setDbLoading] = useState<boolean>(true);
  const [handoffPendente, setHandoffPendente] = useState<boolean>(() => { try { return Boolean(new URLSearchParams(window.location.search).get('handoff')); } catch { return false; } });
  const [viewLoading, setViewLoading] = useState<boolean>(false);

  // App Navigation & Form View State with Hash & LocalStorage persistence
  const [currentView, setCurrentView] = useState<string>(() => {
    try {
      const initialHash = window.location.hash;
      if (initialHash && initialHash !== '#') {
        return parseHashRoute(initialHash).view;
      }
      const savedRoute = localStorage.getItem('sipro_current_route');
      if (savedRoute) {
        const parsed = JSON.parse(savedRoute);
        if (parsed.view) return parsed.view;
      }
    } catch {}
    return 'inicio';
  });

  const [isFormOpen, setIsFormOpen] = useState<boolean>(() => {
    try {
      const initialHash = window.location.hash;
      if (initialHash && initialHash !== '#') {
        return parseHashRoute(initialHash).isFormOpen;
      }
      const savedRoute = localStorage.getItem('sipro_current_route');
      if (savedRoute) {
        const parsed = JSON.parse(savedRoute);
        return Boolean(parsed.isFormOpen);
      }
    } catch {}
    return false;
  });

  const [formMode, setFormMode] = useState<FormMode>(() => {
    try {
      const initialHash = window.location.hash;
      if (initialHash && initialHash !== '#') {
        return parseHashRoute(initialHash).formMode;
      }
      const savedRoute = localStorage.getItem('sipro_current_route');
      if (savedRoute) {
        const parsed = JSON.parse(savedRoute);
        if (parsed.formMode) return parsed.formMode;
      }
    } catch {}
    return 'INCLUIR';
  });

  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(false);
  const [selectedStudent, setSelectedStudent] = useState<Student | undefined>(undefined);

  // Draft indicator state
  const [hasActiveDraft, setHasActiveDraft] = useState<boolean>(false);

  const checkActiveDrafts = useCallback(() => {
    try {
      const draftForm = localStorage.getItem('sipro_draft_student_form');
      const draftMatricula = localStorage.getItem('sipro_draft_nova_matricula');
      setHasActiveDraft(Boolean(draftForm || draftMatricula));
    } catch {
      setHasActiveDraft(false);
    }
  }, []);

  useEffect(() => {
    checkActiveDrafts();
    const interval = setInterval(checkActiveDrafts, 2000);
    return () => clearInterval(interval);
  }, [checkActiveDrafts]);

  const clearAllDrafts = () => {
    try {
      localStorage.removeItem('sipro_draft_student_form');
      localStorage.removeItem('sipro_draft_nova_matricula');
      setHasActiveDraft(false);
      showToast('Rascunhos locais descartados com sucesso.', 'info');
    } catch {}
  };

  // Synchronize route changes to window.location.hash and localStorage
  const syncRouteToWindow = useCallback((view: string, formOpen: boolean, mode: FormMode) => {
    const hash = buildHashRoute(view, formOpen, mode);
    if (window.location.hash !== hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search + hash);
    }
    try {
      localStorage.setItem(
        'sipro_current_route',
        JSON.stringify({ view, isFormOpen: formOpen, formMode: mode })
      );
    } catch {}
  }, []);

  // Listen to browser Back / Forward buttons and URL hash changes
  useEffect(() => {
    const handleHashChange = () => {
      const parsed = parseHashRoute(window.location.hash);
      setCurrentView(parsed.view);
      setIsFormOpen(parsed.isFormOpen);
      setFormMode(parsed.formMode);
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // Sync initial or updated state
  useEffect(() => {
    syncRouteToWindow(currentView, isFormOpen, formMode);
  }, [currentView, isFormOpen, formMode, syncRouteToWindow]);

  const handleNavigateView = (viewId: string) => {
    if (viewId === currentView && !isFormOpen) return;
    setCurrentView(viewId);
    setIsFormOpen(false);
    setIsSidebarOpen(false);
    syncRouteToWindow(viewId, false, 'INCLUIR');
  };

  // Modals & Notifications
  const [deleteCandidate, setDeleteCandidate] = useState<Student | null>(null);
  const [alertModal, setAlertModal] = useState<{ title: string; message: string } | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'info' | 'warning' } | null>(null);

  const showToast = (message: string, type: 'success' | 'info' | 'warning' = 'success') => {
    setToast({ message: limparMensagemTecnica(message), type });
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
  const handleLoginSuccess = (user: SiproUser, avisarSucesso = true) => {
    setCurrentUser(user);
    localStorage.setItem('sipro_user', JSON.stringify(user));
    sessionStorage.removeItem('sipro_user');
    sessionStorage.removeItem('ded_user');

    updateSchoolFromUser(user, schools);
    // Login concluído sempre cai na tela inicial, ignorando a rota salva
    // ou o hash antigo (que fazia cair em Avaliação/Frequência).
    // Recarregar já logado não passa por aqui e mantém a tela atual.
    setCurrentView('inicio');
    setIsFormOpen(false);
    setFormMode('INCLUIR');
    syncRouteToWindow('inicio', false, 'INCLUIR');
    if (avisarSucesso) showToast(`Autenticado com sucesso como ${user.nome} (${user.role}).`, 'success');
  };


  // Entrada pelo SIGEIA-AUTH: troca código único por sessão, sem token na URL.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const codigo = params.get('handoff');
    if (!codigo) { setHandoffPendente(false); return; }
    if ((window as any).__siredeHandoffCodigo === codigo) return;
    (window as any).__siredeHandoffCodigo = codigo;
    (async () => {
      try {
        const res = await fetch(`${DEFAULT_SUPABASE_URL}/functions/v1/handoff-sessao`, {
          method: 'POST',
          headers: { apikey: DEFAULT_SUPABASE_ANON_KEY, Authorization: `Bearer ${DEFAULT_SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ acao: 'trocar', codigo }),
        });
        const data = await res.json();
        if (!res.ok || !data.usuario) throw new Error(data.erro || 'acesso inválido');
        const user: SiproUser = { ...data.usuario, escolaId: data.escola_id || data.usuario.escola_id };
        let sessaoOk = false;
        if (data.token_hash) {
          const client = getSupabaseClient()!;
          const { data: sessaoAuth, error: erroSessao } = await client.auth.verifyOtp({ type: 'magiclink', token_hash: data.token_hash });
          if (!erroSessao && sessaoAuth?.session) {
            // Garante a gravação no localStorage antes de seguir: sem isso
            // a tela fica "logada" (sipro_user) mas sem sessão para salvar.
            if (!localStorage.getItem('sirede-auth-session')) {
              await client.auth.setSession({
                access_token: sessaoAuth.session.access_token,
                refresh_token: sessaoAuth.session.refresh_token,
              }).catch(() => {});
            }
            sessaoOk = Boolean(localStorage.getItem('sirede-auth-session'));
          }
        }
        if (sessaoOk) {
          try { localStorage.removeItem('sirede_renovacao_em'); } catch {}
          handleLoginSuccess(user);
        } else {
          // Sem sessão Auth a tela não pode fingir sucesso: o aviso fica
          // visível (antes a mensagem de sucesso apagava este aviso).
          handleLoginSuccess(user, false);
          showToast('Sessão não estabelecida. Saia e entre de novo pelo SIGEIA-AUTH para conseguir salvar.', 'warning');
        }
      } catch {
        showToast('Acesso expirado. Entre novamente pelo SIGEIA-AUTH.', 'warning');
      } finally {
        setHandoffPendente(false);
        params.delete('handoff');
        const q = params.toString();
        window.history.replaceState({}, '', window.location.pathname + (q ? `?${q}` : '') + window.location.hash);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Login salvo no localStorage mas sem sessão Auth (ex.: sessão antiga
  // perdida): renova pelo SIGEIA-AUTH, que reaproveita a sessão dele e
  // devolve um handoff novo, sem pedir senha de novo. Trava de 5 minutos
  // evita laço se algo falhar; logout limpa o login e não renova.
  useEffect(() => {
    if (!currentUser || handoffPendente) return;
    let cancelado = false;
    (async () => {
      const sessao = await garantirSessaoAuth();
      if (cancelado || sessao) return;
      try {
        const ultima = Number(localStorage.getItem('sirede_renovacao_em') || 0);
        if (Date.now() - ultima < 5 * 60 * 1000) return;
        localStorage.setItem('sirede_renovacao_em', String(Date.now()));
      } catch { return; }
      window.location.href = 'https://sigeiauth.vercel.app/acesso.html?sent=sirede&renovar=1';
    })();
    return () => { cancelado = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, handoffPendente]);

  // Handle User Logout
  const handleLogout = () => {
    getSupabaseClient()?.auth.signOut({ scope: 'local' }).catch(() => {});
    setCurrentUser(null);
    localStorage.removeItem('sipro_user');
    sessionStorage.removeItem('sipro_user');
    sessionStorage.removeItem('ded_user');
    try { sessionStorage.removeItem('sirede-auth-session'); localStorage.removeItem('sirede-auth-session'); localStorage.removeItem('sirede_renovacao_em'); } catch {}
    window.location.replace(window.location.pathname);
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

    // Escolas e alunos em paralelo (antes um esperava o outro).
    const [schoolRes, studentRes] = await Promise.all([
      fetchSchoolsFromSupabase(),
      fetchStudentsFromSupabase(),
    ]);
    let currentSchoolList = INITIAL_SCHOOLS;
    if (schoolRes.data && schoolRes.data.length > 0) {
      currentSchoolList = schoolRes.data;
      setSchools(schoolRes.data);
    }
    updateSchoolFromUser(currentUser, currentSchoolList);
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
  // Só recarrega quando muda a pessoa/escola, não a cada objeto novo.
  }, [currentUser?.id, currentUser?.escolaId, updateSchoolFromUser]);

  useEffect(() => {
    loadSupabaseData();
  }, [loadSupabaseData]);


  const handleOpenForm = (mode: FormMode, student?: Student) => {
    setFormMode(mode);
    setSelectedStudent(student);
    setIsFormOpen(true);
    syncRouteToWindow(currentView, true, mode);
  };

  const handleCloseForm = () => {
    setIsFormOpen(false);
    setSelectedStudent(undefined);
    syncRouteToWindow(currentView, false, 'INCLUIR');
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
        showToast('Aluno salvo com sucesso!', 'success');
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
        message: `Relatório de saúde e laudos AEE do aluno ${student.nomeCompleto} consolidados no sistema SIREDE.`,
      });
    }
  };

  // Nome da página = onde você está: módulo › tela/função.
  const getPageTitle = () => {
    const caminho = caminhoDaPagina(currentView, isFormOpen, formMode);
    return caminho.length > 1 ? caminho.slice(1).join(' › ') : 'Início';
  };

  // Aba do navegador acompanha, curta: "Matriz Curricular › Divisões | SIREDE".
  useEffect(() => {
    document.title = currentUser ? `${getPageTitle()} | SIREDE` : 'SIREDE | SIGEIA+';
  }, [currentView, isFormOpen, formMode, currentUser]);

  if (!currentUser && handoffPendente) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#eef4fb] font-sans antialiased">
        <div className="text-center">
          <img src="/sipro_logo.svg" alt="SIREDE" className="mx-auto h-16 w-16 object-contain" />
          <p className="mt-4 text-base font-bold text-[#0c326f]">Acessando o SIREDE…</p>
          <div className="mx-auto mt-4 h-1.5 w-48 overflow-hidden rounded-full bg-[#b9d0ea]"><div className="h-full w-1/2 animate-pulse rounded-full bg-[#12a437]" /></div>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="min-h-screen bg-slate-900 font-sans antialiased">
        <SelectProprioGlobal />
        <LandingPage />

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
      <SelectProprioGlobal />
      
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
        onOpenLoginModal={() => { window.location.href = 'https://sigeiauth.vercel.app/acesso.html'; }}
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
        <main key={currentView} className={`sirede-entrada flex-1 p-3 sm:p-6 max-w-7xl mx-auto w-full transition-all duration-300 ${isSidebarOpen ? 'lg:pl-64' : 'lg:pl-0'}`}>
          
          {/* Location / Path indicator bar */}
          <LocationBreadcrumbBar
            currentView={currentView}
            isFormOpen={isFormOpen}
            formMode={formMode}
            onNavigate={handleNavigateView}
            hasActiveDraft={hasActiveDraft}
            onClearDraft={clearAllDrafts}
          />

          {false ? (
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
              students={students}
              onNavigate={handleNavigateView}
            />
          ) : currentView.startsWith('modulo-') ? (
            <ServicosModulo modulo={currentView} onNavigate={handleNavigateView} />
          ) : currentView === 'aulas-distribuicao' ? (
            <HorariosAulasMain activeSchool={activeSchool} onShowToast={showToast} />
          ) : currentView === 'aulas-lancamento' ? (
            <AulasMain
              modo="lancamento"
              activeSchool={activeSchool}
              currentUser={currentUser}
              onShowToast={showToast}
              onNavigate={handleNavigateView}
            />
          ) : currentView === 'aulas-dadas' ? (
            <AulasMain
              modo="dadas"
              activeSchool={activeSchool}
              currentUser={currentUser}
              onShowToast={showToast}
              onNavigate={handleNavigateView}
            />
          ) : currentView === 'relatorios' ? (
            <TelaEmBreve titulo="Relatórios" onNavigate={handleNavigateView} />
          ) : currentView === 'configuracoes' ? (
            <TelaEmBreve titulo="Configurações" onNavigate={handleNavigateView} />
          ) : currentView === 'transporte-escolar' || currentView === 'transporte' ? (
            <TransporteEscolarMain
              activeSchool={activeSchool}
              allStudents={students}
              onShowToast={showToast}
            />
          ) : currentView === 'horarios-aulas' ? (
            <HorariosAulasMain activeSchool={activeSchool} onShowToast={showToast} />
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
          ) : currentView === 'enturmar' || currentView === 'turma' || currentView === 'enturmacao' ? (
            <EnturmacaoMain
              activeSchool={activeSchool}
              allStudents={students}
              onShowToast={showToast}
              onSaveStudentGlobal={async (stud) => {
                await handleSaveStudent(stud, 'EDITAR');
              }}
              currentUser={currentUser}
            />
          ) : currentView.startsWith('matriz') ? (
            <MatrizCurricularMain activeSchool={activeSchool} onShowToast={showToast} currentSubView={currentView} currentUser={currentUser} />
          ) : currentView === 'fechamento-trimestres' ? (
            <FechamentoTrimestres
              activeSchool={activeSchool}
              currentUser={currentUser}
              onShowToast={showToast}
            />
          ) : currentView === 'encerramento-ano-letivo' ? (
            <EncerramentoAnoLetivo
              activeSchool={activeSchool}
              currentUser={currentUser}
              onShowToast={showToast}
            />
          ) : currentView === 'redes-configuracoes' ? (
            <RedesConfiguracoesMain onShowToast={showToast} />
          ) : currentView === 'avaliacao-frequencia' ? (
            <AvaliacaoFrequenciaMain
              activeSchool={activeSchool}
              students={students}
              onShowToast={showToast}
              currentUser={currentUser}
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

