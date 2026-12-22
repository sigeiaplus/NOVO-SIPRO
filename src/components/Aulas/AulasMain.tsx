import React, { useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, School as SchoolIcon } from 'lucide-react';
import { School, SiproUser } from '../../types/student';
import { Turma } from '../../types/avaliacao';
import { fetchTurmasFromSupabase, isSupabaseReady } from '../../lib/supabase';
import { GerarAulasDistribuicaoSemanal } from '../AvaliacaoFrequencia/GerarAulasDistribuicaoSemanal';
import { RegistrarAulasFaltas } from '../AvaliacaoFrequencia/RegistrarAulasFaltas';

/**
 * Módulo Aulas: lançamento de aulas e aulas dadas.
 *
 * Reutiliza os mesmos componentes que antes ficavam dentro de
 * Avaliação/Frequência, carregando as turmas reais da escola ativa do
 * mesmo jeito. A seleção de turma já existe dentro de cada componente.
 * A distribuição semanal continua em HorariosAulasMain (view
 * aulas-distribuicao / horarios-aulas).
 */

interface AulasMainProps {
  modo: 'lancamento' | 'dadas';
  activeSchool: School;
  currentUser?: SiproUser | null;
  onShowToast: (message: string, type?: 'success' | 'info' | 'warning') => void;
  onNavigate: (view: string) => void;
}

export const AulasMain: React.FC<AulasMainProps> = ({
  modo,
  activeSchool,
  currentUser,
  onShowToast,
  onNavigate,
}) => {
  const [dbTurmas, setDbTurmas] = useState<Turma[]>([]);
  const [isLoadingDb, setIsLoadingDb] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    async function loadTurmas() {
      if (!isSupabaseReady()) {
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
    return () => {
      isMounted = false;
    };
  }, [activeSchool.id]);

  const voltar = () => onNavigate('modulo-aulas');

  if (isLoadingDb) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-slate-600 space-y-4 bg-white/60 rounded-3xl border border-slate-200/80 shadow-xs my-6">
        <div className="relative flex items-center justify-center">
          <div className="w-12 h-12 border-4 border-orange-200 border-t-[#F97316] rounded-full animate-spin"></div>
          <RefreshCw className="w-5 h-5 text-[#EA580C] absolute animate-pulse" />
        </div>
        <p className="text-xs font-black text-slate-800 uppercase tracking-widest">
          Carregando informações...
        </p>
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
      <div className="bg-white rounded-2xl border border-orange-200 shadow-xs p-10 my-6 max-w-3xl mx-auto text-center space-y-3">
        <SchoolIcon className="w-10 h-10 text-orange-400 mx-auto" />
        <h2 className="text-sm font-black text-orange-950 uppercase tracking-wider">
          Nenhuma turma cadastrada para esta escola
        </h2>
        <p className="text-xs font-semibold text-slate-600 max-w-lg mx-auto leading-relaxed">
          Ainda não há turmas cadastradas para esta escola. Cadastre a turma e suas
          disciplinas para lançar as aulas.
        </p>
      </div>
    );
  }

  if (modo === 'lancamento') {
    return (
      <GerarAulasDistribuicaoSemanal
        activeSchool={activeSchool}
        turmas={dbTurmas}
        onShowToast={onShowToast}
        onBack={voltar}
      />
    );
  }

  return (
    <RegistrarAulasFaltas
      activeSchool={activeSchool}
      turmas={dbTurmas}
      currentUser={currentUser}
      onShowToast={onShowToast}
      onBack={voltar}
    />
  );
};
