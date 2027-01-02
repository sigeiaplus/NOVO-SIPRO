import React, { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { InicioDashboard } from './components/InicioDashboard';
import { SelectProprioGlobal } from './components/SelectProprioGlobal';
import { CalendarioProprioGlobal } from './components/CalendarioProprioGlobal';
import { AnoLetivoEscolher } from './components/AnoLetivoEscolher';
import { LocationBreadcrumbBar, caminhoDaPagina } from './components/LocationBreadcrumbBar';
import { ServicosModulo, TelaEmBreve } from './components/ServicosModulo';
import { AtualizacaoCard } from './components/AtualizacaoCard';
import { ToastGlobalHost } from './components/ui/ToastPadrao';
import { confirmarAcao, iniciarProcessando, mostrarToast, TipoToast } from './lib/toastGlobal';
import { LandingPage } from './components/LandingPage';
import { RedefinirSenhaIdentidade } from './components/RedefinirSenhaIdentidade';
import { ValidarDocumento } from './components/ValidarDocumento';
import { CadastroPublico } from './components/CadastroEscolar/CadastroPublico';
import { ComprovantePublico } from './components/CadastroEscolar/ComprovanteCadastro';
import { Student, School, FormMode, SiproUser } from './types/student';
import {
  getSupabaseClient,
  DEFAULT_SUPABASE_URL,
  DEFAULT_SUPABASE_ANON_KEY,
  fetchSchoolsFromSupabase,
  fetchStudentsFromSupabase,
  fetchTurmasFromSupabase,
  saveStudentToSupabase,
  deleteStudentFromSupabase,
  isSupabaseReady,
  garantirSessaoAuth,
  renovarSessaoAuth,
} from './lib/supabase';
import { resolverEscolaDoVinculo } from './lib/autorizacaoSecretaria';
import { limparMensagemTecnica } from './lib/mensagemLimpa';
import { CarregandoPadrao, SkeletonTela } from './components/ui/CarregandoPadrao';
import { ErrorBoundaryTela } from './components/ui/ErrorBoundaryTela';
import { fetchPendenciasEncerramentoInicio, PendenciasEncerramentoInicio } from './lib/pendenciasInicioApi';
import { fetchAnosLetivos } from './lib/anoLetivoApi';
import {
  AnoLetivoOpcao, anoLetivoSelecionado, periodoAnoLetivoSelecionado, periodoPadraoAnoLetivo,
  selecionarPeriodoAnoLetivo,
} from './lib/anoLetivoFiltro';
import { instalarGuardAnoBloqueado } from './lib/anoBloqueadoGuard';

// Telas pesadas fora do pacote inicial: Início abre primeiro e cada tela
// baixa só quando chamada (ou no prefetch em segundo plano, abaixo).
const carregarStudentSearch = () => import('./components/StudentSearch').then((m) => ({ default: m.StudentSearch }));
const StudentSearch = React.lazy(carregarStudentSearch);
const carregarFormContainer = () => import('./components/MultiStepForm/FormContainer').then((m) => ({ default: m.FormContainer }));
const FormContainer = React.lazy(carregarFormContainer);
const carregarAvaliacaoFrequenciaMain = () => import('./components/AvaliacaoFrequencia/AvaliacaoFrequenciaMain').then((m) => ({ default: m.AvaliacaoFrequenciaMain }));
const AvaliacaoFrequenciaMain = React.lazy(carregarAvaliacaoFrequenciaMain);
const carregarFechamentoTrimestres = () => import('./components/Fechamento/FechamentoTrimestres').then((m) => ({ default: m.FechamentoTrimestres }));
const FechamentoTrimestres = React.lazy(carregarFechamentoTrimestres);
const carregarEncerramentoAnoLetivo = () => import('./components/Encerramento/EncerramentoAnoLetivo').then((m) => ({ default: m.EncerramentoAnoLetivo }));
const EncerramentoAnoLetivo = React.lazy(carregarEncerramentoAnoLetivo);
const carregarMatrizCurricularMain = () => import('./components/MatrizCurricular/MatrizCurricularMain').then((m) => ({ default: m.MatrizCurricularMain }));
const MatrizCurricularMain = React.lazy(carregarMatrizCurricularMain);
const carregarMatriculasMain = () => import('./components/Matriculas/MatriculasMain').then((m) => ({ default: m.MatriculasMain }));
const MatriculasMain = React.lazy(carregarMatriculasMain);
const carregarTransporteEscolarMain = () => import('./components/TransporteEscolar/TransporteEscolarMain').then((m) => ({ default: m.TransporteEscolarMain }));
const TransporteEscolarMain = React.lazy(carregarTransporteEscolarMain);
const carregarEnturmacaoMain = () => import('./components/Enturmacao/EnturmacaoMain').then((m) => ({ default: m.EnturmacaoMain }));
const EnturmacaoMain = React.lazy(carregarEnturmacaoMain);
const carregarHorariosAulasMain = () => import('./components/HorariosAulas/HorariosAulasMain').then((m) => ({ default: m.HorariosAulasMain }));
const HorariosAulasMain = React.lazy(carregarHorariosAulasMain);
const carregarTurmasPedagogico = () => import('./components/Pedagogico/TurmasPedagogico').then((m) => ({ default: m.TurmasPedagogico }));
const TurmasPedagogico = React.lazy(carregarTurmasPedagogico);
const carregarVinculosProfessores = () => import('./components/Pedagogico/VinculosProfessores').then((m) => ({ default: m.VinculosProfessores }));
const VinculosProfessores = React.lazy(carregarVinculosProfessores);
const carregarDocumentosPedagogico = () => import('./components/Pedagogico/DocumentosPedagogico').then((m) => ({ default: m.DocumentosPedagogico }));
const DocumentosPedagogico = React.lazy(carregarDocumentosPedagogico);
const carregarPlanejamentoHabilidades = () => import('./components/Pedagogico/PlanejamentoHabilidades').then((m) => ({ default: m.PlanejamentoHabilidades }));
const PlanejamentoHabilidades = React.lazy(carregarPlanejamentoHabilidades);
const carregarPessoasAcessosMain = () => import('./components/Secretaria/PessoasAcessosMain').then((m) => ({ default: m.PessoasAcessosMain }));
const PessoasAcessosMain = React.lazy(carregarPessoasAcessosMain);
const carregarCadastroEscolarMain = () => import('./components/CadastroEscolar/CadastroEscolarMain').then((m) => ({ default: m.CadastroEscolarMain }));
const CadastroEscolarMain = React.lazy(carregarCadastroEscolarMain);

const PREFETCH_POR_TELA: Record<string, () => Promise<unknown>> = {
  'pesquisar-aluno': carregarStudentSearch,
  'aluno': carregarStudentSearch,
  'matriculas': carregarMatriculasMain,
  'matricula': carregarMatriculasMain,
  'enturmar': carregarEnturmacaoMain,
  'turma': carregarEnturmacaoMain,
  'avaliacao-frequencia': carregarAvaliacaoFrequenciaMain,
  'aulas-lancamento': carregarAvaliacaoFrequenciaMain,
  'aulas-dadas': carregarAvaliacaoFrequenciaMain,
  'encerramento-ano-letivo': carregarEncerramentoAnoLetivo,
  'transporte-escolar': carregarTransporteEscolarMain,
  'transporte': carregarTransporteEscolarMain,
  'horarios-aulas': carregarHorariosAulasMain,
  'aulas-distribuicao': carregarHorariosAulasMain,
  'fechamento-trimestres': carregarFechamentoTrimestres,
  'pedagogico-turmas': carregarTurmasPedagogico,
  'pedagogico-vinculos-professores': carregarVinculosProfessores,
  'pedagogico-documentos': carregarDocumentosPedagogico,
  'pedagogico-planejamento-habilidades': carregarPlanejamentoHabilidades,
  'administrativo-pessoas-e-acessos': carregarPessoasAcessosMain,
  'cadastro-escolar': carregarCadastroEscolarMain,
  'matriz-renovacao': carregarCadastroEscolarMain,
};
// Escola/ano atuais para o pré-carregamento de dados, sem passar
// prop por todo o menu. Só leitura, na chave da escola conectada.
let contextoPrefetch = { escolaId: '', anoLetivoPeriodoId: '' };

const prefetchDadosTela = (viewId: string) => {
  const { escolaId, anoLetivoPeriodoId } = contextoPrefetch;
  if (!escolaId) return;
  // Enturmar e Turmas são as telas que mais esperavam o servidor:
  // ao passar o dedo/mouse no card, ou no tempo ocioso, os dados já
  // vão para o cache curto e o clique abre com a lista pronta.
  if (viewId === 'enturmar' || viewId === 'turma') {
    void fetchTurmasFromSupabase(escolaId).catch(() => null);
    void import('./lib/enturmacaoApi')
      .then((m) => m.fetchEnturmacoes(escolaId)).catch(() => null);
    void import('./lib/encerradosApi')
      .then((m) => m.fetchAlunosEncerrados(escolaId, anoLetivoSelecionado(escolaId))).catch(() => null);
  }
  if (viewId === 'pedagogico-turmas') {
    void import('./lib/turmasPedagogicoApi').then((m) => Promise.all([
      m.fetchTurmasPedagogico(escolaId, anoLetivoPeriodoId),
      m.fetchContagensTurmas(escolaId, anoLetivoPeriodoId),
      m.fetchEnderecoEscola(escolaId),
    ])).catch(() => null);
    void import('./lib/matrizCurricularApi')
      .then((m) => m.fetchMatrizesCurriculares(escolaId, anoLetivoPeriodoId || undefined))
      .catch(() => null);
    void import('./lib/servidoresUsuariosApi')
      .then((m) => m.fetchServidores(escolaId)).catch(() => null);
  }
};

const prefetchTela = (viewId: string) => {
  const carregar = viewId.startsWith('matriz') ? carregarMatrizCurricularMain : PREFETCH_POR_TELA[viewId];
  if (carregar) void carregar().catch(() => {});
  prefetchDadosTela(viewId);
};


// Route Helper utilities
const parseHashRoute = (hash: string) => {
  const clean = hash.replace(/^#\/?/, '').replace(/^\/+/, '').replace(/\/+$/, '').trim();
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
  if (clean === 'pedagogico/fechamento-periodo' || clean === 'secretaria/fechamento-trimestres' || clean === 'fechamento-trimestres') {
    return { view: 'fechamento-trimestres', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (clean === 'pedagogico/turmas' || clean === 'pedagogico-turmas') {
    return { view: 'pedagogico-turmas', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (clean === 'pedagogico/atribuir-professores' || clean === 'pedagogico/vincular-professores' || clean === 'pedagogico-vinculos-professores') {
    return { view: 'pedagogico-vinculos-professores', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (clean === 'pedagogico/documentos' || clean === 'pedagogico-documentos') {
    return { view: 'pedagogico-documentos', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  // Planejamento é submódulo do Pedagógico; abre nas Habilidades.
  if (clean === 'programa-pedagogico/planejamento/habilidades' || clean === 'programa-pedagogico/planejamento'
    || clean === 'pedagogico/planejamento/habilidades' || clean === 'pedagogico/planejamento'
    || clean === 'pedagogico-planejamento-habilidades' || clean === 'pedagogico-planejamento') {
    return { view: 'pedagogico-planejamento-habilidades', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (clean === 'programa-pedagogico/turmas') {
    return { view: 'pedagogico-turmas', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (clean === 'programa-pedagogico/atribuir-professores' || clean === 'programa-pedagogico/vincular-professores') {
    return { view: 'pedagogico-vinculos-professores', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (clean === 'programa-pedagogico/documentos') {
    return { view: 'pedagogico-documentos', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (clean === 'programa-pedagogico/relatorios') {
    return { view: 'pedagogico-relatorios', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (clean === 'programa-pedagogico/fechamento-periodo') {
    return { view: 'fechamento-trimestres', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (clean === 'programa-pedagogico/distribuicao-semanal') {
    return { view: 'aulas-distribuicao', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  // Administrativo: Servidores e Usuários viraram Pessoas e Acessos
  // (2026-12-29); as rotas antigas caem na tela única nova.
  if (clean === 'administrativo/pessoas-e-acessos' || clean === 'administrativo-pessoas-e-acessos'
    || clean === 'administrativo/servidores' || clean === 'administrativo-servidores'
    || clean === 'secretaria/servidores' || clean === 'secretaria-servidores'
    || clean === 'administrativo/usuarios' || clean === 'administrativo-usuarios'
    || clean === 'secretaria/usuarios' || clean === 'secretaria-usuarios') {
    return { view: 'administrativo-pessoas-e-acessos', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (clean === 'pedagogico/relatorios' || clean === 'pedagogico-relatorios' || clean === 'secretaria/relatorios' || clean === 'relatorios') {
    return { view: 'pedagogico-relatorios', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (clean === 'administrativo/configuracoes' || clean === 'administrativo-configuracoes' || clean === 'secretaria/configuracoes' || clean === 'configuracoes') {
    return { view: 'administrativo-configuracoes', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (clean === 'administrativo' || clean === 'modulo-administrativo' || clean === 'secretaria' || clean === 'modulo-secretaria') {
    return { view: 'modulo-administrativo', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  // Cadastro Escolar fica em Estudantes e Renovação em Programa Curricular.
  // Rotas antigas do módulo Cadastro Escolar caem nas rotas limpas novas;
  // o link público /cadastro-escolar?token=... continua o mesmo.
  if (clean === 'aluno/cadastro-escolar' || clean === 'cadastro-escolar/cadastro' || clean === 'cadastro-escolar') {
    return { view: 'cadastro-escolar', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (clean === 'programa-curricular/renovacao' || clean === 'matriz-curricular/renovacao' || clean === 'cadastro-escolar/renovacao' || clean === 'renovacao') {
    return { view: 'matriz-renovacao', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (clean === 'modulo-cadastro-escolar') {
    return { view: 'modulo-estudantes', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (clean === 'ano-letivo' || clean === 'ano-letivo-escolher') {
    return { view: 'ano-letivo-escolher', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (clean === 'redes-configuracoes') {
    return { view: 'modulo-administrativo', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  // Ano letivo e regras é submódulo do Programa Curricular, igual ao
  // Planejamento no Pedagógico: card de entrada e os 5 cards dentro.
  // A rota antiga da fusão continua abrindo e cai na URL nova.
  if (
    clean === 'programa-curricular/ano-letivo-e-regras' ||
    clean === 'programa-pedagogico/ano-letivo-e-regras' ||
    clean === 'matriz-ano-letivo-regras'
  ) {
    return { view: 'matriz-ano-letivo-regras', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (
    clean.startsWith('programa-curricular/ano-letivo-e-regras/') ||
    clean.startsWith('programa-pedagogico/ano-letivo-e-regras/')
  ) {
    const sub = clean.split('/')[2] || '';
    if (sub === 'ano-letivo') return { view: 'matriz-periodo', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
    if (sub === 'periodos') return { view: 'matriz-divisao', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
    if (sub === 'parametros') return { view: 'matriz-parametro', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
    if (sub === 'programa-curricular' || sub === 'programa') return { view: 'matriz-matriz', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
    if (sub === 'componentes-curriculares' || sub === 'componentes') return { view: 'matriz-componentes', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
    return { view: 'matriz-ano-letivo-regras', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  // Programa Curricular: URL nova /programa-curricular/...; a antiga
  // /matriz-curricular/... continua abrindo e cai na URL nova.
  if (clean.startsWith('programa-curricular/') || clean.startsWith('matriz-curricular/') || clean.startsWith('matriz')) {
    const sub = clean.split('/')[1] || clean;
    if (sub === 'componentes' || sub === 'componentes-curriculares') return { view: 'matriz-componentes', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
    if (sub === 'parametros') return { view: 'matriz-parametro', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
    if (sub === 'divisoes') return { view: 'matriz-divisao', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
    if (sub === 'periodos') return { view: 'matriz-periodo', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
    if (sub === 'ano-letivo' || sub === 'encerramento-geral') return { view: 'matriz-ano-letivo', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
    if (sub === 'calendario' || sub === 'calendario-escolar') return { view: 'matriz-calendario', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
    return { view: 'matriz-matriz', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }

  // Programa Curricular e Pedagógico são módulos separados. O link
  // antigo da fusão cai nos cards do Programa Curricular; as telas
  // antigas dele já foram redirecionadas acima, cada uma no seu módulo.
  if (
    clean === 'modulo-programa-pedagogico' || clean === 'programa-pedagogico' ||
    clean === 'modulo-matriz' || clean === 'programa-curricular'
  ) {
    return { view: 'modulo-matriz', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (clean === 'modulo-pedagogico' || clean === 'modulo-aulas' || clean === 'pedagogico') {
    return { view: 'modulo-pedagogico', isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }
  if (
    clean === 'modulo-estudantes' || clean === 'modulo-escola' || clean === 'modulo-administrativo' ||
    clean === 'aulas-distribuicao' || clean === 'aulas-lancamento' || clean === 'aulas-dadas'
  ) {
    return { view: clean, isFormOpen: false, formMode: 'INCLUIR' as FormMode };
  }

  return { view: clean, isFormOpen: false, formMode: 'INCLUIR' as FormMode };
};

const buildPathRoute = (view: string, isFormOpen: boolean, formMode?: FormMode) => {
  if (isFormOpen) {
    if (formMode === 'INCLUIR') return '/aluno/novo';
    if (formMode === 'EDITAR') return '/aluno/editar';
    if (formMode === 'ASSOCIAR') return '/aluno/associar';
    return '/aluno/novo';
  }
  switch (view) {
    case 'inicio':
    case 'dashboard':
      return '/inicio';
    case 'pesquisar-aluno':
    case 'aluno':
      return '/aluno/pesquisa';
    case 'matriculas':
    case 'matricula':
      return '/aluno/matricula';
    case 'enturmar':
    case 'turma':
      return '/aluno/enturmar';
    case 'avaliacao-frequencia':
      return '/aluno/avaliacao-frequencia';
    case 'encerramento-ano-letivo':
      return '/aluno/encerramento';
    case 'transporte-escolar':
    case 'transporte':
      return '/escola/transporte-escolar';
    case 'horarios-aulas':
      return '/escola/horarios-aulas';
    case 'modulo-matriz':
    case 'modulo-programa-pedagogico':
      return '/programa-curricular';
    case 'modulo-pedagogico':
    case 'modulo-aulas':
      return '/pedagogico';
    case 'modulo-estudantes':
    case 'modulo-escola':
    case 'aulas-distribuicao':
    case 'aulas-lancamento':
    case 'aulas-dadas':
      return `/${view}`;
    case 'modulo-administrativo':
      return '/administrativo';
    case 'pedagogico-turmas':
      return '/pedagogico/turmas';
    case 'pedagogico-vinculos-professores':
      return '/pedagogico/atribuir-professores';
    case 'pedagogico-documentos':
      return '/pedagogico/documentos';
    case 'pedagogico-planejamento-habilidades':
      return '/pedagogico/planejamento/habilidades';
    case 'administrativo-pessoas-e-acessos':
      return '/administrativo/pessoas-e-acessos';
    case 'pedagogico-relatorios':
      return '/pedagogico/relatorios';
    case 'administrativo-configuracoes':
      return '/administrativo/configuracoes';
    case 'cadastro-escolar':
      return '/aluno/cadastro-escolar';
    case 'matriz-renovacao':
      return '/programa-curricular/renovacao';
    case 'ano-letivo-escolher':
      return '/ano-letivo';
    case 'fechamento-trimestres':
      return '/pedagogico/fechamento-periodo';
    case 'matriz-ano-letivo-regras':
      return '/programa-curricular/ano-letivo-e-regras';
    case 'matriz-periodo':
      return '/programa-curricular/ano-letivo-e-regras/ano-letivo';
    case 'matriz-divisao':
      return '/programa-curricular/ano-letivo-e-regras/periodos';
    case 'matriz-parametro':
      return '/programa-curricular/ano-letivo-e-regras/parametros';
    case 'matriz-matriz':
    case 'matriz-curricular':
      return '/programa-curricular/ano-letivo-e-regras/programa-curricular';
    case 'matriz-componentes':
      return '/programa-curricular/ano-letivo-e-regras/componentes-curriculares';
    case 'matriz-ano-letivo':
      return '/programa-curricular/encerramento-geral';
    case 'matriz-calendario':
      return '/programa-curricular/calendario-escolar';
    default:
      return `/${view}`;
  }
};

export default function App() {
  // Sem escola inventada: começa vazio e só mostra dado real do banco.
  const [schools, setSchools] = useState<School[]>([]);
  const [activeSchool, setActiveSchool] = useState<School | null>(null);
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
  // Carregamento inicial um só: turmas/pendências do Início vêm junto
  // desta carga, e recarga posterior não desmonta o sistema inteiro.
  const jaCarregouRef = useRef(false);
  // Geração da carga: resultado de carga antiga (sem sessão ou de outro
  // login) nunca sobrescreve a carga nova nem apaga a escola já aberta.
  const cargaGeracaoRef = useRef(0);
  const teveEscolaRef = useRef(false);
  const [recarregarCarga, setRecarregarCarga] = useState(0);
  const [inicioDados, setInicioDados] = useState<{
    escolaId: string;
    totalTurmas: number | null;
    pendEnc: PendenciasEncerramentoInicio | null;
  } | null>(null);
  const [handoffPendente, setHandoffPendente] = useState<boolean>(() => { try { return Boolean(new URLSearchParams(window.location.search).get('handoff')); } catch { return false; } });
  // Link de redefinição gerado pela secretaria: tela pública de
  // confirmação de identidade. O token sai da barra de endereço
  // assim que a tela abre, para não ficar exposto no histórico.
  const [tokenRedefinir] = useState<string>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const token = params.get('redefinir') ?? '';
      if (token) {
        params.delete('redefinir');
        const resto = params.toString();
        window.history.replaceState(null, '', window.location.pathname);
      }
      return token;
    } catch { return ''; }
  });
  // Página pública de validação do código impresso nos documentos:
  // abre sem login e mostra só documento, situação e data.
  const [validarDocumento] = useState<{ aberto: boolean; codigo: string }>(() => {
    try {
      const aberto = window.location.pathname.replace(/\/+$/, '') === '/validar-documento';
      const codigo = new URLSearchParams(window.location.search).get('codigo') ?? '';
      return { aberto, codigo };
    } catch { return { aberto: false, codigo: '' }; }
  });
  // Cadastro Escolar público: link da escola/ano, sem login. O token
  // sai da barra de endereço assim que a tela abre.
  const [tokenCadastro] = useState<string>(() => {
    try {
      if (window.location.pathname.replace(/\/+$/, '') !== '/cadastro-escolar') return '';
      const token = new URLSearchParams(window.location.search).get('token') ?? '';
      if (token) window.history.replaceState(null, '', window.location.pathname);
      return token;
    } catch { return ''; }
  });
  // Comprovante público do Cadastro Escolar (QR Code): só abre com
  // protocolo + código secreto na URL; sem o código nada é exposto.
  const [comprovanteCadastro] = useState<{ aberto: boolean; protocolo: string; codigo: string }>(() => {
    try {
      const aberto = window.location.pathname.replace(/\/+$/, '') === '/cadastro-escolar/comprovante';
      const params = new URLSearchParams(window.location.search);
      return {
        aberto,
        protocolo: params.get('protocolo') ?? '',
        codigo: params.get('codigo') ?? '',
      };
    } catch { return { aberto: false, protocolo: '', codigo: '' }; }
  });
  const [viewLoading, setViewLoading] = useState<boolean>(false);
  // Endereço do SIREDE sempre abre a landing; sistema só depois do login
  // (que cai no Início). Rota interna com hash/recarregar mantém a tela.
  const [mostrarLanding, setMostrarLanding] = useState<boolean>(() => {
    try {
      const h = window.location.hash;
      const temHandoff = Boolean(new URLSearchParams(window.location.search).get('handoff'));
      const temToken = Boolean(new URLSearchParams(window.location.search).get('redefinir'));
      return !temHandoff && !temToken && window.location.pathname === '/' && (!h || h === '#');
    } catch { return true; }
  });

  // App Navigation & Form View State with Hash & LocalStorage persistence
  const [currentView, setCurrentView] = useState<string>(() => {
    try {
      const rotaInicial = window.location.pathname !== '/'
        ? window.location.pathname : window.location.hash;
      if (rotaInicial && rotaInicial !== '#') {
        return parseHashRoute(rotaInicial).view;
      }
      const savedRoute = localStorage.getItem('sipro_current_route');
      if (savedRoute) {
        const parsed = JSON.parse(savedRoute);
        if (parsed.view) {
          return parsed.view === 'modulo-programa-pedagogico' ? 'modulo-matriz' : parsed.view;
        }
      }
    } catch {}
    return 'inicio';
  });

  const [navegando, setNavegando] = useState(false);
  const navegandoTimerRef = useRef<number | null>(null);
  const [isFormOpen, setIsFormOpen] = useState<boolean>(() => {
    try {
      const rotaInicial = window.location.pathname !== '/'
        ? window.location.pathname : window.location.hash;
      if (rotaInicial && rotaInicial !== '#') {
        return parseHashRoute(rotaInicial).isFormOpen;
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
      const rotaInicial = window.location.pathname !== '/'
        ? window.location.pathname : window.location.hash;
      if (rotaInicial && rotaInicial !== '#') {
        return parseHashRoute(rotaInicial).formMode;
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
  const [anosLetivos, setAnosLetivos] = useState<AnoLetivoOpcao[]>([]);
  const [anoLetivoPeriodoId, setAnoLetivoPeriodoId] = useState<string>('');
  const anoLetivoAtual = anosLetivos.find((a) => a.periodoId === anoLetivoPeriodoId) ?? null;
  contextoPrefetch = { escolaId: activeSchool?.id || '', anoLetivoPeriodoId };
  const anoBloqueado = anoLetivoAtual?.encerrado ? anoLetivoAtual.ano : null;
  const currentViewRef = useRef(currentView);
  const viewAntesAnoRef = useRef<string>('inicio');
  currentViewRef.current = currentView;
  const [selectedStudent, setSelectedStudent] = useState<Student | undefined>(undefined);
  const [voltarParaMatricula, setVoltarParaMatricula] = useState(false);
  const [alunoParaMatriculaId, setAlunoParaMatriculaId] = useState<string | undefined>(undefined);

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

  // URL limpa: /pedagogico/turmas, sem escola_id, sistema ou #.
  // Escola, ano e sessão ficam guardados internamente; link antigo
  // com ?escola_id=...&sistema=...#/rota é limpo ao sincronizar.
  const syncRouteToWindow = useCallback((view: string, formOpen: boolean, mode: FormMode) => {
    const rota = buildPathRoute(view, formOpen, mode);
    const params = new URLSearchParams(window.location.search);
    const aguardandoEntrada = params.has('handoff') || params.has('redefinir');
    if (!aguardandoEntrada && (window.location.pathname !== rota || window.location.search || window.location.hash)) {
      window.history.replaceState(null, '', rota);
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
      const rota = window.location.hash.startsWith('#/')
        ? window.location.hash : window.location.pathname;
      if (rota === '/') return;
      const parsed = parseHashRoute(rota);
      setCurrentView(parsed.view);
      setIsFormOpen(parsed.isFormOpen);
      setFormMode(parsed.formMode);
    };

    window.addEventListener('hashchange', handleHashChange);
    window.addEventListener('popstate', handleHashChange);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
      window.removeEventListener('popstate', handleHashChange);
    };
  }, []);

  // Sync initial or updated state
  useEffect(() => {
    syncRouteToWindow(currentView, isFormOpen, formMode);
  }, [currentView, isFormOpen, formMode, syncRouteToWindow]);

  const handleNavigateView = (viewIdBruto: string) => {
    const viewId = viewIdBruto === 'modulo-programa-pedagogico' ? 'modulo-matriz' : viewIdBruto;
    if (viewId === currentView && !isFormOpen) return;
    // Feedback no clique: barra de progresso e prefetch da tela antes
    // mesmo de ela montar; a troca de tela continua imediata.
    prefetchTela(viewId);
    setNavegando(true);
    if (navegandoTimerRef.current) window.clearTimeout(navegandoTimerRef.current);
    navegandoTimerRef.current = window.setTimeout(() => setNavegando(false), 650);
    setCurrentView(viewId);
    setIsFormOpen(false);
    setIsSidebarOpen(false);
    syncRouteToWindow(viewId, false, 'INCLUIR');
  };

  // Depois que o Início abriu, baixa em segundo plano as telas mais
  // usadas, uma por vez e só com o navegador ocioso: o clique seguinte
  // encontra a tela pronta, sem atrasar a abertura.
  useEffect(() => {
    if (!currentUser || !activeSchool) return;
    let cancelado = false;
    const fila = ['enturmar', 'pedagogico-turmas', 'avaliacao-frequencia', 'matriculas', 'pedagogico-documentos', 'pesquisar-aluno'];
    const proxima = () => {
      if (cancelado) return;
      const viewId = fila.shift();
      if (!viewId) return;
      const carregar = PREFETCH_POR_TELA[viewId];
      prefetchDadosTela(viewId);
      Promise.resolve(carregar?.()).catch(() => {}).finally(() => {
        if (!cancelado) window.setTimeout(proxima, 400);
      });
    };
    const inicio = window.setTimeout(() => {
      const ocioso = (window as any).requestIdleCallback as
        | ((cb: () => void, opts?: { timeout: number }) => number) | undefined;
      if (ocioso) ocioso(proxima, { timeout: 4000 });
      else proxima();
    }, 1800);
    return () => { cancelado = true; window.clearTimeout(inicio); };
  }, [currentUser, activeSchool?.id]);

  // Filtro único de Ano letivo: escopa turmas, períodos, parâmetros,
  // programa e telas relacionadas. Ano encerrado no filtro = somente
  // consulta; ano novo opera sem misturar com o anterior.
  useEffect(() => {
    if (!currentUser || !activeSchool?.id) { setAnosLetivos([]); setAnoLetivoPeriodoId(''); return; }
    let cancelado = false;
    const conferir = () => {
      fetchAnosLetivos(activeSchool.id).then((res) => {
        if (cancelado || res.error) return;
        const encerradosIds = new Set(res.encerrados.map((e) => String(e.periodo_letivo_id)));
        const opcoes: AnoLetivoOpcao[] = res.periodos.map((periodo) => ({
          periodoId: String(periodo.id),
          nome: periodo.nome,
          ano: Number(periodo.ano_letivo ?? periodo.ano_administrativo),
          situacao: encerradosIds.has(String(periodo.id))
            ? 'Encerrado'
            : (periodo.situacao || 'Ativo'),
          encerrado: encerradosIds.has(String(periodo.id)),
        })).sort((a, b) => b.ano - a.ano);
        setAnosLetivos(opcoes);
        setAnoLetivoPeriodoId((atual) => {
          const guardado = periodoAnoLetivoSelecionado(activeSchool.id);
          const escolhido =
            opcoes.find((o) => o.periodoId === guardado) ??
            opcoes.find((o) => o.periodoId === atual) ??
            periodoPadraoAnoLetivo(opcoes);
          const id = escolhido?.periodoId ?? '';
          if (id && (id !== guardado || escolhido?.ano)) selecionarPeriodoAnoLetivo(activeSchool.id, id, escolhido?.ano);
          return id;
        });
      }).catch(() => {});
    };
    conferir();
    window.addEventListener('sirede:ano-letivo-encerrado', conferir);
    window.addEventListener('sirede:ano-letivo-alterado', conferir);
    return () => {
      cancelado = true;
      window.removeEventListener('sirede:ano-letivo-encerrado', conferir);
      window.removeEventListener('sirede:ano-letivo-alterado', conferir);
    };
  }, [currentUser?.id, activeSchool?.id]);

  useEffect(() => {
    if (!anoBloqueado) return;
    return instalarGuardAnoBloqueado(anoBloqueado, () => currentViewRef.current);
  }, [anoBloqueado]);

  // Modals & Notifications
  // Mensagem padrão do sistema inteiro: card sucesso/erro/atenção/informação
  // (ui/ToastPadrao + lib/toastGlobal). As telas continuam chamando
  // onShowToast(msg, tipo); 'warning' de erro de verdade vira card de erro.
  const showToast = (message: string, type: TipoToast = 'success') => {
    const texto = limparMensagemTecnica(message);
    const tipoFinal: TipoToast =
      type === 'warning' && /erro|falha|não foi possível|nao foi possivel|inválid|invalid/i.test(texto)
        ? 'error'
        : type;
    mostrarToast(texto, tipoFinal);
  };

  // Align active school to logged-in user's school constraint
  const updateSchoolFromUser = useCallback((user: SiproUser | null, availableSchools: School[]) => {
    if (!user || availableSchools.length === 0) return;
    const matched = user.escolaId
      ? availableSchools.find((s) => s.id === user.escolaId)
      : undefined;
    // Lista vazia é carga ainda não feita, não prova de escola nenhuma:
    // não apaga a escola aberta por causa dela.
    if (matched) setActiveSchool(matched);
  }, []);

  // Handle User Login
  const handleLoginSuccess = (user: SiproUser, avisarSucesso = true) => {
    setMostrarLanding(false);
    setCurrentUser(user);
    localStorage.setItem('sipro_user', JSON.stringify(user));
    sessionStorage.removeItem('sipro_user');
    sessionStorage.removeItem('ded_user');

    // Sem escola carregada ainda, volta ao carregamento: a carga nova
    // busca o vínculo antes de qualquer tela de erro aparecer.
    if (schools.length === 0) setDbLoading(true);
    // Mesmo usuário/escola de antes: o efeito de carga não rodaria de
    // novo sozinho e a tela ficava no erro até clicar "Tentar de novo".
    if (currentUser?.id === user.id && currentUser?.escolaId === user.escolaId) {
      setRecarregarCarga((n) => n + 1);
    } else {
      teveEscolaRef.current = false;
    }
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
        window.history.replaceState({}, '', window.location.pathname === '/' ? '/inicio' : window.location.pathname);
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
    window.location.replace('/');
  };

  // Load Data directly from Backend Database
  const loadSupabaseData = useCallback(async () => {
    const geracao = ++cargaGeracaoRef.current;
    const vigente = () => geracao === cargaGeracaoRef.current;
    // Só a primeira carga mostra a tela de carregamento; as seguintes
    // atualizam por trás, sem desmontar o sistema nem repetir a tela.
    if (!jaCarregouRef.current) setDbLoading(true);

    if (!isSupabaseReady()) {
      if (!vigente()) return;
      setStudents([]);
      setSchools([]);
      setActiveSchool(null);
      jaCarregouRef.current = true;
      setDbLoading(false);
      return;
    }

    // Login recém-feito: espera a sessão ficar pronta antes de buscar.
    // Sem isso a primeira busca pode voltar vazia e a tela dizia
    // "nenhuma escola", embora "Tentar de novo" funcionasse.
    let escolaId: string | null = currentUser?.escolaId || null;
    let schoolRes: { data: School[]; error: string | null } = { data: [], error: null };

    if (currentUser) {
      await garantirSessaoAuth().catch(() => null);
      for (let tentativa = 0; tentativa < 4; tentativa++) {
        if (!vigente()) return;
        if (escolaId) {
          schoolRes = await fetchSchoolsFromSupabase(escolaId);
          if ((schoolRes.data || []).length > 0) break;
        }
        // Escola salva vazia, antiga ou busca vazia: reconfere o vínculo
        // no servidor em vez de repetir o mesmo id até mostrar o erro.
        // Na terceira tentativa renova a sessão antes, caso o token
        // tenha sido recusado sem a tela perceber.
        if (tentativa === 0 || tentativa === 2) {
          if (tentativa === 2) await renovarSessaoAuth().catch(() => null);
          const resolvida = await resolverEscolaDoVinculo(escolaId).catch(() => null);
          if (!vigente()) return;
          if (resolvida && resolvida !== escolaId) {
            escolaId = resolvida;
            try {
              const salvo = JSON.parse(localStorage.getItem('sipro_user') || 'null');
              if (salvo && salvo.id === currentUser.id) {
                localStorage.setItem('sipro_user', JSON.stringify({ ...salvo, escolaId: resolvida }));
              }
            } catch {}
            schoolRes = await fetchSchoolsFromSupabase(escolaId);
            if ((schoolRes.data || []).length > 0) break;
          }
        }
        if (tentativa < 3) {
          if (!teveEscolaRef.current) setDbLoading(true);
          await new Promise((resolve) => setTimeout(resolve, 500 * (tentativa + 1)));
          await garantirSessaoAuth().catch(() => null);
        }
      }
    }

    if (!vigente()) return;
    const currentSchoolList = schoolRes.data || [];
    const escolaAlvo = escolaId
      ? currentSchoolList.find((s) => s.id === escolaId)
      : undefined;
    if (escolaAlvo) {
      teveEscolaRef.current = true;
      setSchools(currentSchoolList);
      setActiveSchool(escolaAlvo);
    } else if (!teveEscolaRef.current) {
      setSchools(currentSchoolList);
      setActiveSchool(null);
    }
    // Falha passageira numa recarga não derruba quem já estava dentro:
    // mantém a escola aberta em vez de voltar à tela de erro.

    // Estudantes, turmas e pendências só depois da escola resolvida, em
    // paralelo: buscar antes, com id vazio ou antigo, trazia lista vazia
    // mesmo com a escola certa; o Início abre pronto, sem segundo load.
    if (escolaAlvo) {
      const [studentRes, turmasRes, pendRes] = await Promise.all([
        fetchStudentsFromSupabase(escolaAlvo.id),
        fetchTurmasFromSupabase(escolaAlvo.id).catch(() => null),
        fetchPendenciasEncerramentoInicio(escolaAlvo.id).catch(() => null),
      ]);
      if (!vigente()) return;
      setStudents(studentRes.error ? [] : studentRes.data || []);
      setInicioDados({
        escolaId: escolaAlvo.id,
        totalTurmas: !turmasRes || turmasRes.error ? null : turmasRes.data.length,
        pendEnc: pendRes,
      });
    } else if (!teveEscolaRef.current) {
      setStudents([]);
    }

    // Carga sem login (landing) não conta como carregado: ao entrar,
    // a carga com o vínculo mostra carregamento, não a tela de erro.
    if (currentUser || currentSchoolList.length > 0) jaCarregouRef.current = true;
    setDbLoading(false);
  // Só recarrega quando muda a pessoa/escola, não a cada objeto novo.
  }, [currentUser?.id, currentUser?.escolaId]);

  useEffect(() => {
    loadSupabaseData();
  }, [loadSupabaseData, recarregarCarga]);

  const tentarCarregarEscolaDeNovo = () => {
    jaCarregouRef.current = false;
    setDbLoading(true);
    setRecarregarCarga((n) => n + 1);
  };

  const handleOpenForm = (mode: FormMode, student?: Student) => {
    setFormMode(mode);
    setSelectedStudent(student);
    setIsFormOpen(true);
    syncRouteToWindow(currentView, true, mode);
  };

  const handleCloseForm = () => {
    setIsFormOpen(false);
    setSelectedStudent(undefined);
    if (voltarParaMatricula) {
      setVoltarParaMatricula(false);
      setCurrentView('matriculas');
      syncRouteToWindow('matriculas', false, 'INCLUIR');
      return;
    }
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

    if (voltarParaMatricula && mode === 'INCLUIR') {
      setAlunoParaMatriculaId(studentToSave.id);
      setVoltarParaMatricula(false);
      setIsFormOpen(false);
      setSelectedStudent(undefined);
      setCurrentView('matriculas');
      syncRouteToWindow('matriculas', false, 'INCLUIR');
      showToast('Aluno incluído e selecionado na matrícula.', 'success');
      return;
    }
    handleCloseForm();
  };

  // Fluxo único: Atenção vermelho com o motivo → Processando → Sucesso/Erro.
  const pedirExclusaoAluno = async (student: Student) => {
    const resposta = await confirmarAcao({
      mensagem: `Deseja excluir/inativar ${student.nomeCompleto} do cadastro da escola?`,
      variante: 'vermelho',
      rotuloConfirmar: 'Confirmar exclusão',
      campoSelecao: {
        rotulo: 'Motivo da exclusão / inativação',
        opcoes: [
          'Transferência Ex-Officio',
          'Duplicidade de Cadastro na Base',
          'Erro de Digitação / Cadastro Indevido',
          'Desistência / Evasão Escolar',
        ],
        valorInicial: 'Transferência Ex-Officio',
      },
    });
    if (resposta.confirmado) await handleDeleteConfirm(student, resposta.selecao || 'Transferência Ex-Officio');
  };

  const handleDeleteConfirm = async (deleteCandidate: Student, reason: string) => {
    iniciarProcessando();
    const studentId = deleteCandidate.id;
    const studentName = deleteCandidate.nomeCompleto;

    // Delete directly from backend
    if (isSupabaseReady()) {
      const res = await deleteStudentFromSupabase(studentId);
      if (res.error) {
        showToast(`Erro ao excluir estudante: ${res.error}`, 'warning');
      } else {
        showToast(`Estudante ${studentName} removido do cadastro com sucesso.`, 'info');
      }
    } else {
      showToast(`Estudante ${studentName} removido do cadastro (Motivo: ${reason}).`, 'info');
    }

    setStudents((prev) => prev.filter((s) => s.id !== studentId));
  };

  const handleQuickAction = (actionName: string, student: Student) => {
    if (actionName === 'Averbar Nome') {
      handleOpenForm('ASSOCIAR', student);
    } else if (actionName === 'Emitir Declaração') {
      mostrarToast(`A Declaração de Frequência e Vínculo Escolar do estudante ${student.nomeCompleto} (Matrícula: ${student.codigoSimade}) foi gerada para a unidade ${activeSchool.name}.`, 'info', 'Declaração de Matrícula Gerada');
    } else if (actionName === 'Ficha de Saúde') {
      mostrarToast(`Relatório de saúde e laudos AEE do estudante ${student.nomeCompleto} consolidados no sistema SIREDE.`, 'info', 'Ficha de Saúde & AEE');
    }
  };

  // Nome da página = onde você está: módulo › tela/função.
  const getPageTitle = () => {
    const caminho = caminhoDaPagina(currentView, isFormOpen, formMode);
    return caminho.length > 1 ? caminho.slice(1).join(' › ') : 'Início';
  };

  // Aba do navegador acompanha, curta: "Programa Curricular › Ano letivo e regras › Períodos | SIREDE".
  useEffect(() => {
    document.title = currentUser ? `${getPageTitle()} | SIREDE` : 'SIREDE | SIGEIA+';
  }, [currentView, isFormOpen, formMode, currentUser]);

  if (tokenRedefinir) {
    return <RedefinirSenhaIdentidade token={tokenRedefinir} />;
  }

  if (validarDocumento.aberto) {
    return <ValidarDocumento codigoInicial={validarDocumento.codigo} />;
  }

  if (comprovanteCadastro.aberto) {
    return (
      <ComprovantePublico
        protocolo={comprovanteCadastro.protocolo}
        codigo={comprovanteCadastro.codigo}
      />
    );
  }

  if (tokenCadastro) {
    return <CadastroPublico token={tokenCadastro} />;
  }

  if (!currentUser && handoffPendente) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#eef4fb] font-sans antialiased">
        <div className="text-center">
          <img src="/sipro_logo.svg?v=azul-verde-20261229" alt="SIREDE" className="mx-auto h-16 w-16 object-contain" />
          <CarregandoPadrao tela="SIREDE" className="mt-4 border-0 bg-transparent" />
        </div>
      </div>
    );
  }

  if (!currentUser || mostrarLanding) {
    return (
      <div className="min-h-screen bg-slate-900 font-sans antialiased">
        <SelectProprioGlobal />
        <CalendarioProprioGlobal />
        <LandingPage />

        <ToastGlobalHost />
      </div>
    );
  }

  if (dbLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#eef4fb] font-sans antialiased">
        <CarregandoPadrao tela="Início" className="border-0 bg-transparent" />
      </div>
    );
  }

  if (!activeSchool) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#eef4fb] p-4 font-sans antialiased">
        <div className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm">
          <p className="text-base font-black text-slate-900">Não foi possível carregar a escola</p>
          <p className="mt-2 text-sm text-slate-600">Nenhuma escola real foi encontrada para o seu acesso. Tente de novo ou saia e entre pelo SIGEIA-AUTH.</p>
          <div className="mt-5 flex justify-center gap-3">
            <button type="button" onClick={tentarCarregarEscolaDeNovo} className="rounded-xl bg-[#12A437] px-4 py-2 text-sm font-bold text-white">Tentar de novo</button>
            <button type="button" onClick={handleLogout} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700">Sair</button>
          </div>
        </div>
        <ToastGlobalHost />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#eef4fb] flex flex-col text-slate-800 font-sans antialiased">
      {navegando && <div className="sirede-progresso-navegacao" aria-hidden="true" />}
      <SelectProprioGlobal />
        <CalendarioProprioGlobal />
      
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
        anoLetivo={anoLetivoAtual?.ano ?? null}
        anoLetivoSituacao={anoLetivoAtual?.situacao ?? null}
        onOpenAnoLetivo={() => {
          if (currentView !== 'ano-letivo-escolher') viewAntesAnoRef.current = currentView;
          handleNavigateView('ano-letivo-escolher');
        }}
      />

      {/* Main Layout Body */}
      <div className="flex-1 flex relative">
        
        {/* Navigation Sidebar */}
        <Sidebar
          isOpen={isSidebarOpen}
          onClose={() => setIsSidebarOpen(false)}
          currentView={currentView}
          onNavigate={handleNavigateView}
          onPrefetch={prefetchTela}
        />

        {/* Primary Content Container */}
        <main className={`sirede-entrada flex-1 p-3 sm:p-4 w-full min-w-0 bg-[#eef4fb] transition-[padding] duration-300 ease-in-out ${isSidebarOpen ? 'lg:pl-64' : 'lg:pl-0'}`}>
          
          {/* Location / Path indicator bar */}
          <LocationBreadcrumbBar
            currentView={currentView}
            isFormOpen={isFormOpen}
            formMode={formMode}
            onNavigate={handleNavigateView}
            hasActiveDraft={hasActiveDraft}
            onClearDraft={clearAllDrafts}
          />

          {anoBloqueado && (
            <div data-ano-letivo-permitido className="mb-4 flex flex-col gap-3 rounded-2xl border border-slate-300 bg-white p-4 shadow-xs sm:flex-row sm:items-center">
              <p className="flex-1 text-sm font-bold text-slate-700">
                Ano letivo {anoBloqueado} encerrado: somente consulta. Não é
                possível criar ou editar turma, programa e nada deste ano.
                Troque o Ano letivo no cabeçalho para trabalhar no ano novo.
              </p>
              <div className="flex shrink-0 gap-2">
                <button type="button" onClick={() => handleNavigateView('matriz-ano-letivo')} className="cursor-pointer rounded-xl border border-[#0C326F]/25 bg-[#eef4fb] px-3.5 py-2 text-xs font-extrabold text-[#0C326F]">
                  Abrir Encerramento geral
                </button>
                <button type="button" onClick={() => handleNavigateView('matriz-periodo')} className="cursor-pointer rounded-xl bg-[#12A437] px-3.5 py-2 text-xs font-extrabold text-white">
                  Criar novo ano letivo
                </button>
              </div>
            </div>
          )}

          {/* Animação/remontagem só do conteúdo da tela; caminho e
              barra de cima ficam estáveis ao navegar. */}
          <ErrorBoundaryTela key={currentView} tela={getPageTitle()}>
          <Suspense fallback={<SkeletonTela tela={getPageTitle()} />}>
          <div key={`${currentView}|${anoLetivoPeriodoId}`} className="sirede-entrada">
          {false ? (
            <CarregandoPadrao tela={getPageTitle()} className="my-6" />
          ) : currentView === 'inicio' || currentView === 'dashboard' ? (
            <InicioDashboard
              activeSchool={activeSchool}
              currentUser={currentUser}
              students={students}
              onNavigate={handleNavigateView}
              dadosIniciais={inicioDados?.escolaId === activeSchool.id ? inicioDados : null}
            />
          ) : currentView.startsWith('modulo-') ? (
            <ServicosModulo modulo={currentView === 'modulo-aulas' ? 'modulo-pedagogico' : currentView === 'modulo-programa-pedagogico' ? 'modulo-matriz' : currentView} onNavigate={handleNavigateView} onPrefetch={prefetchTela} />
          ) : currentView === 'ano-letivo-escolher' ? (
            <AnoLetivoEscolher
              opcoes={anosLetivos}
              selecionadoId={anoLetivoPeriodoId}
              onVoltar={() => handleNavigateView(viewAntesAnoRef.current || 'inicio')}
              onCriarAno={() => handleNavigateView('matriz-periodo')}
              onSelecionar={(opcao) => {
                setAnoLetivoPeriodoId(opcao.periodoId);
                if (activeSchool?.id) selecionarPeriodoAnoLetivo(activeSchool.id, opcao.periodoId, opcao.ano);
                handleNavigateView(viewAntesAnoRef.current || 'inicio');
              }}
            />
          ) : currentView === 'pedagogico-turmas' ? (
            <TurmasPedagogico
              activeSchool={activeSchool}
              anoLetivoPeriodoId={anoLetivoPeriodoId}
              anoLetivo={anoLetivoAtual?.ano}
              anoLetivoSituacao={anoLetivoAtual?.situacao}
              onShowToast={showToast}
            />
          ) : currentView === 'pedagogico-vinculos-professores' ? (
            <VinculosProfessores
              activeSchool={activeSchool}
              anoLetivoPeriodoId={anoLetivoPeriodoId}
              anoLetivo={anoLetivoAtual?.ano}
              anoLetivoSituacao={anoLetivoAtual?.situacao}
              onShowToast={showToast}
            />
          ) : currentView === 'pedagogico-documentos' ? (
            <DocumentosPedagogico
              activeSchool={activeSchool}
              anoLetivoPeriodoId={anoLetivoPeriodoId}
              anoLetivo={anoLetivoAtual?.ano}
              anoLetivoSituacao={anoLetivoAtual?.situacao}
              onShowToast={showToast}
            />
          ) : currentView === 'pedagogico-planejamento-habilidades' ? (
            <PlanejamentoHabilidades
              escolaId={activeSchool.id}
              onNavigate={handleNavigateView}
            />
          ) : currentView === 'cadastro-escolar' || currentView === 'matriz-renovacao' ? (
            <CadastroEscolarMain
              key={currentView}
              activeSchool={activeSchool}
              anoLetivo={anoLetivoAtual?.ano}
              abaInicial={currentView === 'matriz-renovacao' ? 'renovacao' : 'cadastro'}
              onShowToast={showToast}
            />
          ) : currentView === 'administrativo-pessoas-e-acessos' ? (
            <PessoasAcessosMain activeSchool={activeSchool} onShowToast={showToast} />
          ) : currentView === 'aulas-distribuicao' ? (
            <HorariosAulasMain activeSchool={activeSchool} onShowToast={showToast} />
          ) : currentView === 'aulas-lancamento' || currentView === 'aulas-dadas' ? (
            <AvaliacaoFrequenciaMain activeSchool={activeSchool} students={students} onShowToast={showToast} currentUser={currentUser} />
          ) : currentView === 'pedagogico-relatorios' ? (
            <TelaEmBreve titulo="Relatórios" modulo="modulo-pedagogico" moduloTitulo="Pedagógico" onNavigate={handleNavigateView} />
          ) : currentView === 'administrativo-configuracoes' ? (
            <TelaEmBreve titulo="Configurações" modulo="modulo-administrativo" moduloTitulo="Administrativo" onNavigate={handleNavigateView} />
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
              initialAlunoId={alunoParaMatriculaId}
              onIncluirAluno={() => {
                setAlunoParaMatriculaId(undefined);
                setVoltarParaMatricula(true);
                setCurrentView('pesquisar-aluno');
                setFormMode('INCLUIR');
                setSelectedStudent(undefined);
                setIsFormOpen(true);
                syncRouteToWindow('pesquisar-aluno', true, 'INCLUIR');
              }}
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
            <MatrizCurricularMain activeSchool={activeSchool} onShowToast={showToast} currentSubView={currentView} currentUser={currentUser} onNavigate={handleNavigateView} anoLetivoPeriodoId={anoLetivoPeriodoId} anoLetivo={anoLetivoAtual?.ano} anoLetivoSituacao={anoLetivoAtual?.situacao} />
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
              onNavigate={handleNavigateView}
            />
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
              onDeleteStudent={(student) => pedirExclusaoAluno(student)}
              onQuickAction={handleQuickAction}
              onSaveStudent={handleSaveStudent}
            />
          )}
          </div>
          </Suspense>
          </ErrorBoundaryTela>

        </main>
      </div>



      <AtualizacaoCard currentView={currentView} />
      <ToastGlobalHost />

    </div>
  );
}

