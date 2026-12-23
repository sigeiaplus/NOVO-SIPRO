import React, { useState, useEffect } from 'react';
import { AlertTriangle, School as SchoolIcon } from 'lucide-react';
import { Student, School, SiproUser } from '../../types/student';
import { Disciplina, Turma } from '../../types/avaliacao';
import { fetchTurmasFromSupabase, isSupabaseReady } from '../../lib/supabase';
import { SearchAvaliacao } from './SearchAvaliacao';
import { VisualizarAvaliacao } from './VisualizarAvaliacao';
import { LancarAvaliacao } from './LancarAvaliacao';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';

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
  // Lançamento de aulas e aulas dadas saíram daqui: ficam no módulo
  // Aulas (views aulas-lancamento e aulas-dadas). Esta tela é só
  // notas e frequência.
  const [screenMode, setScreenMode] = useState<'SEARCH' | 'VIEW' | 'EDIT'>('SEARCH');
  const [dbTurmas, setDbTurmas] = useState<Turma[]>([]);
  const [isLoadingDb, setIsLoadingDb] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeTurma, setActiveTurma] = useState<Turma | null>(null);
  const [activeStudent, setActiveStudent] = useState<Student | undefined>(undefined);
  const [activeDisciplina, setActiveDisciplina] = useState<Disciplina | undefined>(undefined);

  // Turmas reais da escola ativa. Sem turmas fictícias: quando o banco não tem
  // turmas vinculadas à escola, a tela informa o fato em vez de inventar dados.
  useEffect(() => {
    let isMounted = true;
    async function loadTurmas() {
      if (!isSupabaseReady()) {
        setIsLoadingDb(false);
        setDbTurmas([]);
        setLoadError('Não foi possível carregar as turmas desta escola. Tente novamente.');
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

  const handleOpenView = (turma: Turma, student?: Student, disciplina?: Disciplina) => {
    setActiveTurma(turma);
    setActiveStudent(student);
    setActiveDisciplina(disciplina);
    setScreenMode('VIEW');
  };

  const handleOpenEdit = (turma: Turma, student?: Student, disciplina?: Disciplina) => {
    setActiveTurma(turma);
    setActiveStudent(student);
    setActiveDisciplina(disciplina);
    setScreenMode('EDIT');
  };

  if (isLoadingDb) {
    return (
      <CarregandoPadrao tela="avaliação e frequência" className="my-6" />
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
          Ainda não há turmas cadastradas para esta escola. Cadastre a turma e suas
          disciplinas para lançar avaliação e frequência.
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
        />
      ) : screenMode === 'VIEW' && activeTurma ? (
        <VisualizarAvaliacao
          turma={activeTurma}
          student={activeStudent}
          disciplinaSelecionada={activeDisciplina}
          currentUser={currentUser}
          onBack={() => setScreenMode('SEARCH')}
          onEditar={() => handleOpenEdit(activeTurma, activeStudent, activeDisciplina)}
        />
      ) : screenMode === 'EDIT' && activeTurma ? (
        <LancarAvaliacao
          turma={activeTurma}
          student={activeStudent}
          disciplinaSelecionada={activeDisciplina}
          currentUser={currentUser}
          onShowToast={onShowToast}
          onBack={() => setScreenMode('SEARCH')}
        />
      ) : null}
    </div>
  );
};
