import React, { useState, useEffect } from 'react';
import { RefreshCw, AlertTriangle, School as SchoolIcon } from 'lucide-react';
import { Student, School, SiproUser } from '../../types/student';
import { Turma } from '../../types/avaliacao';
import { fetchTurmasFromSupabase, isSupabaseReady } from '../../lib/supabase';
import { SearchAvaliacao } from './SearchAvaliacao';
import { VisualizarAvaliacao } from './VisualizarAvaliacao';
import { LancarAvaliacao } from './LancarAvaliacao';
import { LancarNotaFinal } from './LancarNotaFinal';
import { RegistrarAulasFaltas } from './RegistrarAulasFaltas';
import { GerarAulasDistribuicaoSemanal } from './GerarAulasDistribuicaoSemanal';

interface AvaliacaoFrequenciaMainProps {
  activeSchool: School;
  students: Student[];
  onShowToast: (message: string, type?: 'success' | 'info' | 'warning') => void;
  currentUser?: SiproUser | null;
}

export const AvaliacaoFrequenciaMain: React.FC<AvaliacaoFrequenciaMainProps> = ({
  activeSchool,
  students,
  onShowToast,
  currentUser,
}) => {
  const [screenMode, setScreenMode] = useState<
    'SEARCH' | 'VIEW' | 'EDIT' | 'NOTA_FINAL' | 'REGISTRO_AULAS' | 'GERAR_AULAS'
  >('SEARCH');
  const [dbTurmas, setDbTurmas] = useState<Turma[]>([]);
  const [isLoadingDb, setIsLoadingDb] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeTurma, setActiveTurma] = useState<Turma | null>(null);
  const [activeStudent, setActiveStudent] = useState<Student | undefined>(undefined);

  // Turmas reais da escola ativa. Sem turmas fictícias: quando o banco não tem
  // turmas vinculadas à escola, a tela informa o fato em vez de inventar dados.
  useEffect(() => {
    let isMounted = true;
    async function loadTurmas() {
      if (!isSupabaseReady()) {
        setDbTurmas([]);
        setLoadError('Supabase não está configurado: não há como carregar as turmas reais.');
        return;
      }
      setIsLoadingDb(true);
      setLoadError(null);
      const res = await fetchTurmasFromSupabase(activeSchool.id);
      if (!isMounted) return;
      setIsLoadingDb(false);
      if (res.error) {
        setDbTurmas([]);
        setLoadError(res.error);
        return;
      }
      setDbTurmas(res.data);
    }
    loadTurmas();
    return () => { isMounted = false; };
  }, [activeSchool.id]);

  const handleOpenView = (turma: Turma, student?: Student) => {
    setActiveTurma(turma);
    setActiveStudent(student);
    setScreenMode('VIEW');
  };

  const handleOpenEdit = (turma: Turma, student?: Student) => {
    setActiveTurma(turma);
    setActiveStudent(student);
    setScreenMode('EDIT');
  };

  if (isLoadingDb) {
    return (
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
    );
  }

  if (loadError) {
    return (
      <div className="bg-white rounded-2xl border-2 border-rose-200 shadow-xs p-8 my-6 max-w-3xl mx-auto">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
          <div className="space-y-2">
            <h2 className="text-sm font-black text-rose-950 uppercase tracking-wider">
              Não foi possível carregar as turmas
            </h2>
            <p className="text-xs font-semibold text-rose-900 leading-relaxed">{loadError}</p>
            <p className="text-[11px] text-slate-600">
              Nenhum dado foi substituído por informação de demonstração.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (dbTurmas.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-sky-200 shadow-xs p-10 my-6 max-w-3xl mx-auto text-center space-y-3">
        <SchoolIcon className="w-10 h-10 text-sky-400 mx-auto" />
        <h2 className="text-sm font-black text-sky-950 uppercase tracking-wider">
          Nenhuma turma cadastrada para esta escola
        </h2>
        <p className="text-xs font-semibold text-slate-600 max-w-lg mx-auto leading-relaxed">
          A tabela <code className="font-mono">turmas</code> não possui registros com
          <code className="font-mono"> escola_id = {activeSchool.id}</code>. Cadastre a turma e suas
          disciplinas (<code className="font-mono">turma_disciplinas</code>) para lançar avaliação e frequência.
        </p>
      </div>
    );
  }

  return (
    <div>
      {screenMode === 'SEARCH' ? (
        <SearchAvaliacao
          activeSchool={activeSchool}
          students={students}
          turmas={dbTurmas}
          onOpenView={handleOpenView}
          onOpenEdit={handleOpenEdit}
          onOpenNotaFinal={() => setScreenMode('NOTA_FINAL')}
          onOpenRegistroAulas={() => setScreenMode('REGISTRO_AULAS')}
          onOpenGerarAulas={() => setScreenMode('GERAR_AULAS')}
        />
      ) : screenMode === 'VIEW' && activeTurma ? (
        <VisualizarAvaliacao
          turma={activeTurma}
          student={activeStudent}
          currentUser={currentUser}
          onBack={() => setScreenMode('SEARCH')}
        />
      ) : screenMode === 'GERAR_AULAS' ? (
        <GerarAulasDistribuicaoSemanal
          activeSchool={activeSchool}
          turmas={dbTurmas}
          onShowToast={onShowToast}
          onBack={() => setScreenMode('SEARCH')}
        />
      ) : screenMode === 'REGISTRO_AULAS' ? (
        <RegistrarAulasFaltas
          activeSchool={activeSchool}
          turmas={dbTurmas}
          currentUser={currentUser}
          onShowToast={onShowToast}
          onBack={() => setScreenMode('SEARCH')}
        />
      ) : screenMode === 'NOTA_FINAL' ? (
        <LancarNotaFinal
          activeSchool={activeSchool}
          turmas={dbTurmas}
          currentUser={currentUser}
          onShowToast={onShowToast}
          onBack={() => setScreenMode('SEARCH')}
        />
      ) : screenMode === 'EDIT' && activeTurma ? (
        <LancarAvaliacao
          turma={activeTurma}
          student={activeStudent}
          currentUser={currentUser}
          onShowToast={onShowToast}
          onBack={() => setScreenMode('SEARCH')}
        />
      ) : null}
    </div>
  );
};
