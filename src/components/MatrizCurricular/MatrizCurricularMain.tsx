import React, { useState, useEffect, useCallback } from 'react';
import { Calendar, Layers, Settings, BookOpen, RefreshCw, Layers3, ArrowRight, Award, Building2 } from 'lucide-react';
import { PeriodoLetivo, Divisao, Parametro, MatrizCurricular } from '../../types/matrizCurricular';
import { School, SiproUser } from '../../types/student';
import {
  fetchPeriodosLetivos,
  fetchDivisoes,
  fetchParametros,
  fetchMatrizesCurriculares,
} from '../../lib/matrizCurricularApi';
import { PeriodoLetivoList } from './PeriodoLetivoList';
import { DivisaoList } from './DivisaoList';
import { ParametroList } from './ParametroList';
import { MatrizCurricularList } from './MatrizCurricularList';
import { ComponentesCurricularesManager } from './ComponentesCurricularesManager';
import { AnoLetivoEncerramento } from './AnoLetivoEncerramento';
import { CalendarioEscolar } from './CalendarioEscolar';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';

interface Props {
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning') => void;
  currentSubView?: string;
  activeSchool?: School;
  currentUser?: SiproUser | null;
  onNavigate?: (view: string) => void;
  anoLetivoPeriodoId?: string;
  anoLetivo?: number;
  anoLetivoSituacao?: string;
}

export const MatrizCurricularMain: React.FC<Props> = ({ onShowToast, currentSubView, activeSchool, currentUser, onNavigate, anoLetivoPeriodoId, anoLetivo, anoLetivoSituacao }) => {
  const [activeTab, setActiveTab] = useState<
    'periodo' | 'ano' | 'divisao' | 'parametro' | 'matriz' | 'componente' | 'calendario'
  >(currentSubView === 'matriz-ano-letivo' ? 'ano' : 'matriz');
  const [selectedMatrizIdForComponentes, setSelectedMatrizIdForComponentes] = useState<string>('');

  useEffect(() => {
    if (currentSubView === 'matriz-periodo') setActiveTab('periodo');
    else if (currentSubView === 'matriz-ano-letivo') setActiveTab('ano');
    else if (currentSubView === 'matriz-divisao') setActiveTab('divisao');
    else if (currentSubView === 'matriz-parametro') setActiveTab('parametro');
    else if (currentSubView === 'matriz-matriz') setActiveTab('matriz');
    else if (currentSubView === 'matriz-componentes') setActiveTab('componente');
    else if (currentSubView === 'matriz-calendario') setActiveTab('calendario');
  }, [currentSubView]);

  const [loading, setLoading] = useState(true);
  const [periodos, setPeriodos] = useState<PeriodoLetivo[]>([]);
  const [divisoes, setDivisoes] = useState<Divisao[]>([]);
  const [parametros, setParametros] = useState<Parametro[]>([]);
  const [programas, setMatrizes] = useState<MatrizCurricular[]>([]);

  const loadAllData = useCallback(async () => {
    setLoading(true);
    const escolaId = activeSchool?.id;
    const periodoEscopo = anoLetivoPeriodoId || undefined;
    const [pRes, dRes, parRes, mRes] = await Promise.all([
      fetchPeriodosLetivos(escolaId),
      fetchDivisoes(escolaId, periodoEscopo),
      fetchParametros(escolaId, periodoEscopo),
      fetchMatrizesCurriculares(escolaId, periodoEscopo),
    ]);

    setPeriodos(pRes.data);
    setDivisoes(dRes.data);
    setParametros(parRes.data);
    setMatrizes(mRes.data);
    setLoading(false);
  }, [activeSchool?.id, anoLetivoPeriodoId]);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  const handleManageComponentesForMatriz = (matrizId: string) => {
    setSelectedMatrizIdForComponentes(matrizId);
    setActiveTab('componente');
  };

  return (
    <div className="space-y-5">
      {/* Module Title Banner */}
      {activeTab !== 'ano' && (
      <div className="bg-gradient-to-r from-sky-950 via-sky-900 to-sky-800 text-white p-5 rounded-2xl shadow-md border border-sky-700/50 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center space-x-2">
            <span className="p-1.5 rounded-lg bg-sky-700/50 text-sky-200 border border-sky-500/30">
              <Layers3 className="w-5 h-5" />
            </span>
            <span className="text-[11px] font-black uppercase tracking-widest text-sky-300">
              Módulo de Gestão Acadêmica SIREDE
            </span>
          </div>
          <h1 className="text-xl font-black tracking-tight text-white">
            Estrutura do Programa Curricular & Componentes
          </h1>
          <p className="text-xs text-sky-200 max-w-2xl">
            Configure Anos Letivos, Períodos acadêmicos, Parâmetros, Programas e a Grade de Componentes Curriculares (Disciplinas/Carga Horária).
          </p>
          {activeSchool && (
            <div className="pt-1.5 flex items-center space-x-2">
              <span className="inline-flex items-center space-x-1.5 px-3 py-1 bg-sky-900/90 text-sky-100 text-xs font-extrabold rounded-lg border border-sky-600/60 shadow-2xs">
                <Building2 className="w-3.5 h-3.5 text-sky-300" />
                <span>Unidade de Ensino: <strong className="text-white">{activeSchool.name}</strong> (INEP: {activeSchool.codeInep})</span>
              </span>
            </div>
          )}
        </div>

        <button
          onClick={loadAllData}
          disabled={loading}
          className="inline-flex items-center space-x-2 px-3.5 py-2 rounded-xl bg-sky-800/80 text-sky-100 font-extrabold text-xs hover:bg-sky-700 transition-all border border-sky-600/50 cursor-pointer self-start md:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Atualizar Estrutura</span>
        </button>
      </div>
      )}

      {/* Tab Content */}
      {loading ? (
        <CarregandoPadrao tela="programa curricular" className="my-6" />
      ) : (
        <div className="pt-2">
          {activeTab === 'periodo' && (
            <PeriodoLetivoList activeSchool={activeSchool} periodos={periodos} onRefresh={loadAllData} onShowToast={onShowToast} anoLetivoPeriodoId={anoLetivoPeriodoId} />
          )}

          {activeTab === 'ano' && (
            <AnoLetivoEncerramento
              activeSchool={activeSchool}
              onNavigate={(view) => onNavigate?.(view)}
              anoLetivoPeriodoId={anoLetivoPeriodoId}
            />
          )}

          {activeTab === 'divisao' && (
            <DivisaoList activeSchool={activeSchool} divisoes={divisoes} onRefresh={loadAllData} onShowToast={onShowToast} currentUser={currentUser} anoLetivoPeriodoId={anoLetivoPeriodoId} anoLetivo={anoLetivo} anoLetivoSituacao={anoLetivoSituacao} />
          )}

          {activeTab === 'parametro' && (
            <ParametroList
              activeSchool={activeSchool}
              parametros={parametros}
              divisoesDisponiveis={divisoes}
              onRefresh={loadAllData}
              onShowToast={onShowToast}
              anoLetivoPeriodoId={anoLetivoPeriodoId}
              anoLetivo={anoLetivo}
              anoLetivoSituacao={anoLetivoSituacao}
            />
          )}

          {activeTab === 'matriz' && (
            <MatrizCurricularList
              activeSchool={activeSchool}
              programas={programas}
              periodos={periodos}
              parametros={parametros}
              onRefresh={loadAllData}
              onShowToast={onShowToast}
              onManageComponentes={handleManageComponentesForMatriz}
              anoLetivoPeriodoId={anoLetivoPeriodoId}
              anoLetivo={anoLetivo}
              anoLetivoSituacao={anoLetivoSituacao}
            />
          )}

          {activeTab === 'calendario' && (
            <CalendarioEscolar
              activeSchool={activeSchool}
              onShowToast={onShowToast}
              anoLetivoPeriodoId={anoLetivoPeriodoId}
              anoLetivo={anoLetivo}
              anoLetivoSituacao={anoLetivoSituacao}
            />
          )}

          {activeTab === 'componente' && (
            <ComponentesCurricularesManager
              activeSchool={activeSchool}
              programas={programas}
              initialMatrizId={selectedMatrizIdForComponentes}
              onShowToast={onShowToast}
              onBackToMatrizes={() => setActiveTab('matriz')}
            />
          )}

        </div>
      )}
    </div>
  );
};

