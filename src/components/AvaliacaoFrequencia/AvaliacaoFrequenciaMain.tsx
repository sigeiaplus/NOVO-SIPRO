import React, { useState, useEffect, useMemo } from 'react';
import { RefreshCw } from 'lucide-react';
import { Student, School, SiproUser } from '../../types/student';
import { Turma, AvaliacaoFrequenciaItem } from '../../types/avaliacao';
import { INITIAL_TURMAS, INITIAL_AVALIACAO_RECORDS, INITIAL_DISCIPLINAS } from '../../data/mockAvaliacao';
import { fetchTurmasFromSupabase, isSupabaseReady } from '../../lib/supabase';
import { SearchAvaliacao } from './SearchAvaliacao';
import { VisualizarAvaliacao } from './VisualizarAvaliacao';
import { LancarAvaliacao } from './LancarAvaliacao';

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
  const [screenMode, setScreenMode] = useState<'SEARCH' | 'VIEW' | 'EDIT'>('SEARCH');
  const [allTurmas, setAllTurmas] = useState<Turma[]>(INITIAL_TURMAS);
  const [dbTurmas, setDbTurmas] = useState<Turma[]>([]);
  const [isLoadingDb, setIsLoadingDb] = useState<boolean>(false);
  const [avaliacaoRecords, setAvaliacaoRecords] = useState<AvaliacaoFrequenciaItem[]>(INITIAL_AVALIACAO_RECORDS);

  const [activeTurma, setActiveTurma] = useState<Turma | null>(null);
  const [activeStudent, setActiveStudent] = useState<Student | undefined>(undefined);

  // Fetch real turmas from Supabase table 'turmas' when activeSchool changes
  useEffect(() => {
    let isMounted = true;
    async function loadTurmas() {
      if (!isSupabaseReady()) return;
      setIsLoadingDb(true);
      const res = await fetchTurmasFromSupabase(activeSchool.id);
      if (isMounted) {
        setIsLoadingDb(false);
        if (!res.error && res.data.length > 0) {
          setDbTurmas(res.data);
        } else {
          setDbTurmas([]);
        }
      }
    }
    loadTurmas();
    return () => { isMounted = false; };
  }, [activeSchool.id]);

  // Filter or dynamically build turmas strictly for the current active school ("Minha Escola")
  const schoolTurmas = useMemo(() => {
    // 1. If we have real DB turmas loaded from Supabase for this school
    if (dbTurmas.length > 0) {
      return dbTurmas;
    }

    // 2. Check if local INITIAL_TURMAS has turmas for this school
    const existing = allTurmas.filter((t) => t.escolaId === activeSchool.id);
    if (existing.length > 0) {
      return existing;
    }

    // 3. Fallback: build real standard turmas tailored specifically for this active school
    const schoolAddress = `${activeSchool.name.toUpperCase()}, ${activeSchool.city.toUpperCase()}/${activeSchool.uf.toUpperCase()}`;
    
    // Find students associated with this school or fallback to general students
    const schoolStudentIds = students
      .filter((s) => s.escolaAtualId === activeSchool.id || s.historicoVinculos?.some((h) => h.escolaId === activeSchool.id))
      .map((s) => s.id);

    const fallbackStudents = schoolStudentIds.length > 0 ? schoolStudentIds : students.slice(0, 3).map((s) => s.id);

    const generatedTurmas: Turma[] = [
      {
        id: `turma-501-${activeSchool.id}`,
        codigo: 'TURMA-501',
        nome: '5º Ano EF I - Turma 501',
        anoAdministrativo: '2026',
        periodoLetivo: '2026 - Anual (Trimestral)',
        tipoEnsino: 'Ensino Regular',
        nivel: 'Ensino Fundamental',
        etapa: '5º Ano',
        turno: 'Matutino',
        tipoTurma: 'Regular',
        situacao: 'Ativo',
        escolaId: activeSchool.id,
        enderecoEscola: schoolAddress,
        matrizCurricular: `PGM - ENSINO REGULAR - 5º ANO - 2026-${activeSchool.codeInep || 'V1'}`,
        disciplinas: INITIAL_DISCIPLINAS,
        alunosIds: fallbackStudents,
      },
      {
        id: `turma-301-${activeSchool.id}`,
        codigo: 'TURMA-301',
        nome: '3º Ano EF I - Turma 301',
        anoAdministrativo: '2026',
        periodoLetivo: '2026 - Anual (Trimestral)',
        tipoEnsino: 'Ensino Regular',
        nivel: 'Ensino Fundamental',
        etapa: '3º Ano',
        turno: 'Vespertino',
        tipoTurma: 'Regular',
        situacao: 'Ativo',
        escolaId: activeSchool.id,
        enderecoEscola: schoolAddress,
        matrizCurricular: `PGM - ENSINO REGULAR - 3º ANO - 2026-${activeSchool.codeInep || 'V1'}`,
        disciplinas: INITIAL_DISCIPLINAS.slice(0, 6),
        alunosIds: fallbackStudents,
      },
      {
        id: `turma-701-${activeSchool.id}`,
        codigo: 'TURMA-701',
        nome: '7º Ano EF II - Turma 701',
        anoAdministrativo: '2026',
        periodoLetivo: '2026 - Anual (Trimestral)',
        tipoEnsino: 'Ensino Regular',
        nivel: 'Ensino Fundamental',
        etapa: '7º Ano',
        turno: 'Matutino',
        tipoTurma: 'Regular',
        situacao: 'Ativo',
        escolaId: activeSchool.id,
        enderecoEscola: schoolAddress,
        matrizCurricular: `PGM - ENSINO REGULAR - 7º ANO - 2026-${activeSchool.codeInep || 'V1'}`,
        disciplinas: INITIAL_DISCIPLINAS,
        alunosIds: fallbackStudents,
      },
    ];

    return generatedTurmas;
  }, [dbTurmas, allTurmas, activeSchool, students]);

  // Open View Mode
  const handleOpenView = (turma: Turma, student?: Student) => {
    setActiveTurma(turma);
    setActiveStudent(student);
    setScreenMode('VIEW');
  };

  // Open Edit Mode
  const handleOpenEdit = (turma: Turma, student?: Student) => {
    setActiveTurma(turma);
    setActiveStudent(student);
    setScreenMode('EDIT');
  };

  // Save Records from Edit Mode
  const handleSaveRecords = (updatedRecords: AvaliacaoFrequenciaItem[]) => {
    setAvaliacaoRecords(updatedRecords);
  };

  return (
    <div>
      {isLoadingDb ? (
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
      ) : screenMode === 'SEARCH' ? (
        <SearchAvaliacao
          activeSchool={activeSchool}
          students={students}
          turmas={schoolTurmas}
          onOpenView={handleOpenView}
          onOpenEdit={handleOpenEdit}
        />
      ) : screenMode === 'VIEW' && activeTurma ? (
        <VisualizarAvaliacao
          turma={activeTurma}
          student={activeStudent}
          allStudents={students}
          avaliacaoRecords={avaliacaoRecords}
          currentUser={currentUser}
          onBack={() => setScreenMode('SEARCH')}
        />
      ) : screenMode === 'EDIT' && activeTurma ? (
        <LancarAvaliacao
          turma={activeTurma}
          student={activeStudent}
          allStudents={students}
          avaliacaoRecords={avaliacaoRecords}
          currentUser={currentUser}
          onSaveRecords={handleSaveRecords}
          onShowToast={onShowToast}
          onBack={() => setScreenMode('SEARCH')}
        />
      ) : null}
    </div>
  );
};
