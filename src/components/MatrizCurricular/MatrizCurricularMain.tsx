import React, { useState, useEffect, useCallback } from 'react';
import { Calendar, Layers, Settings, BookOpen, RefreshCw, Layers3, ArrowRight, Award, Building2, Target } from 'lucide-react';
import { PeriodoLetivo, Divisao, Parametro, MatrizCurricular } from '../../types/matrizCurricular';
import { School } from '../../types/student';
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
import { MetasAulasMediasMatriz } from './MetasAulasMediasMatriz';

interface Props {
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning') => void;
  currentSubView?: string;
  activeSchool?: School;
}

export const MatrizCurricularMain: React.FC<Props> = ({ onShowToast, currentSubView, activeSchool }) => {
  const [activeTab, setActiveTab] = useState<
    'periodo' | 'divisao' | 'parametro' | 'matriz' | 'componente' | 'metas'
  >('matriz');
  const [selectedMatrizIdForComponentes, setSelectedMatrizIdForComponentes] = useState<string>('');

  useEffect(() => {
    if (currentSubView === 'matriz-periodo') setActiveTab('periodo');
    else if (currentSubView === 'matriz-divisao') setActiveTab('divisao');
    else if (currentSubView === 'matriz-parametro') setActiveTab('parametro');
    else if (currentSubView === 'matriz-matriz') setActiveTab('matriz');
    else if (currentSubView === 'matriz-componentes') setActiveTab('componente');
    else if (currentSubView === 'matriz-metas') setActiveTab('metas');
  }, [currentSubView]);

  const [loading, setLoading] = useState(true);
  const [periodos, setPeriodos] = useState<PeriodoLetivo[]>([]);
  const [divisoes, setDivisoes] = useState<Divisao[]>([]);
  const [parametros, setParametros] = useState<Parametro[]>([]);
  const [matrizes, setMatrizes] = useState<MatrizCurricular[]>([]);

  const loadAllData = useCallback(async () => {
    setLoading(true);
    const escolaId = activeSchool?.id;
    const [pRes, dRes, parRes, mRes] = await Promise.all([
      fetchPeriodosLetivos(escolaId),
      fetchDivisoes(escolaId),
      fetchParametros(escolaId),
      fetchMatrizesCurriculares(escolaId),
    ]);

    setPeriodos(pRes.data);
    setDivisoes(dRes.data);
    setParametros(parRes.data);
    setMatrizes(mRes.data);
    setLoading(false);
  }, [activeSchool?.id]);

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
      <div className="bg-gradient-to-r from-sky-950 via-sky-900 to-sky-800 text-white p-5 rounded-2xl shadow-md border border-sky-700/50 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center space-x-2">
            <span className="p-1.5 rounded-lg bg-sky-700/50 text-sky-200 border border-sky-500/30">
              <Layers3 className="w-5 h-5" />
            </span>
            <span className="text-[11px] font-black uppercase tracking-widest text-sky-300">
              Módulo de Gestão Acadêmica SIPRO+
            </span>
          </div>
          <h1 className="text-xl font-black tracking-tight text-white">
            Estrutura da Matriz Curricular & Componentes
          </h1>
          <p className="text-xs text-sky-200 max-w-2xl">
            Configure Períodos Letivos, Divisões acadêmicas, Parâmetros, Matrizes e a Grade de Componentes Curriculares (Disciplinas/Carga Horária).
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

      {/* Architectural Flow Diagram */}
      <div className="bg-sky-50/80 p-3.5 rounded-xl border border-sky-200 flex flex-wrap items-center justify-center gap-2 text-xs font-bold text-sky-950">
        <span className="px-2.5 py-1 bg-white rounded-lg border border-sky-300 shadow-2xs flex items-center space-x-1.5">
          <Calendar className="w-3.5 h-3.5 text-sky-700" />
          <span>Período Letivo ({periodos.length})</span>
        </span>
        <ArrowRight className="w-3.5 h-3.5 text-sky-400 shrink-0" />

        <span className="px-2.5 py-1 bg-white rounded-lg border border-sky-300 shadow-2xs flex items-center space-x-1.5">
          <Layers className="w-3.5 h-3.5 text-sky-700" />
          <span>Divisões ({divisoes.length})</span>
        </span>
        <ArrowRight className="w-3.5 h-3.5 text-sky-400 shrink-0" />

        <span className="px-2.5 py-1 bg-white rounded-lg border border-sky-300 shadow-2xs flex items-center space-x-1.5">
          <Settings className="w-3.5 h-3.5 text-sky-700" />
          <span>Parâmetros ({parametros.length})</span>
        </span>
        <ArrowRight className="w-3.5 h-3.5 text-sky-400 shrink-0" />

        <span className="px-2.5 py-1 bg-white rounded-lg border border-sky-300 shadow-2xs flex items-center space-x-1.5">
          <BookOpen className="w-3.5 h-3.5 text-sky-700" />
          <span>Matriz Curricular ({matrizes.length})</span>
        </span>
        <ArrowRight className="w-3.5 h-3.5 text-sky-400 shrink-0" />

        <span className="px-2.5 py-1 bg-sky-800 text-white rounded-lg border border-sky-900 shadow-2xs flex items-center space-x-1.5 font-extrabold">
          <Award className="w-3.5 h-3.5 text-sky-200" />
          <span>Componentes & Carga Horária</span>
        </span>
        <ArrowRight className="w-3.5 h-3.5 text-sky-400 shrink-0" />

        <span className="px-2.5 py-1 bg-white rounded-lg border border-sky-300 shadow-2xs flex items-center space-x-1.5">
          <Target className="w-3.5 h-3.5 text-sky-700" />
          <span>Metas & Médias</span>
        </span>
      </div>

      {/* Tab Navigation */}
      <div className="flex border-b border-sky-200 overflow-x-auto no-scrollbar space-x-1">
        <button
          onClick={() => setActiveTab('periodo')}
          className={`flex items-center space-x-2 px-4 py-3 text-xs font-black transition-all border-b-2 cursor-pointer whitespace-nowrap ${
            activeTab === 'periodo'
              ? 'border-sky-700 text-sky-950 bg-white rounded-t-xl shadow-2xs'
              : 'border-transparent text-slate-600 hover:text-sky-900 hover:bg-sky-100/50'
          }`}
        >
          <Calendar className="w-4 h-4 text-sky-700" />
          <span>1. PERÍODOS LETIVOS ({periodos.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('divisao')}
          className={`flex items-center space-x-2 px-4 py-3 text-xs font-black transition-all border-b-2 cursor-pointer whitespace-nowrap ${
            activeTab === 'divisao'
              ? 'border-sky-700 text-sky-950 bg-white rounded-t-xl shadow-2xs'
              : 'border-transparent text-slate-600 hover:text-sky-900 hover:bg-sky-100/50'
          }`}
        >
          <Layers className="w-4 h-4 text-sky-700" />
          <span>2. DIVISÕES ({divisoes.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('parametro')}
          className={`flex items-center space-x-2 px-4 py-3 text-xs font-black transition-all border-b-2 cursor-pointer whitespace-nowrap ${
            activeTab === 'parametro'
              ? 'border-sky-700 text-sky-950 bg-white rounded-t-xl shadow-2xs'
              : 'border-transparent text-slate-600 hover:text-sky-900 hover:bg-sky-100/50'
          }`}
        >
          <Settings className="w-4 h-4 text-sky-700" />
          <span>3. PARÂMETROS ({parametros.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('matriz')}
          className={`flex items-center space-x-2 px-4 py-3 text-xs font-black transition-all border-b-2 cursor-pointer whitespace-nowrap ${
            activeTab === 'matriz'
              ? 'border-sky-700 text-sky-950 bg-white rounded-t-xl shadow-2xs'
              : 'border-transparent text-slate-600 hover:text-sky-900 hover:bg-sky-100/50'
          }`}
        >
          <BookOpen className="w-4 h-4 text-sky-700" />
          <span>4. MATRIZ CURRICULAR ({matrizes.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('componente')}
          className={`flex items-center space-x-2 px-4 py-3 text-xs font-black transition-all border-b-2 cursor-pointer whitespace-nowrap ${
            activeTab === 'componente'
              ? 'border-sky-700 text-sky-950 bg-white rounded-t-xl shadow-2xs'
              : 'border-transparent text-slate-600 hover:text-sky-900 hover:bg-sky-100/50'
          }`}
        >
          <Award className="w-4 h-4 text-sky-700" />
          <span>5. COMPONENTES / GRADE (DISCIPLINAS)</span>
        </button>

        <button
          onClick={() => setActiveTab('metas')}
          className={`flex items-center space-x-2 px-4 py-3 text-xs font-black transition-all border-b-2 cursor-pointer whitespace-nowrap ${
            activeTab === 'metas'
              ? 'border-sky-700 text-sky-950 bg-white rounded-t-xl shadow-2xs'
              : 'border-transparent text-slate-600 hover:text-sky-900 hover:bg-sky-100/50'
          }`}
        >
          <Target className="w-4 h-4 text-sky-700" />
          <span>6. METAS DE AULAS & MÉDIAS</span>
        </button>
      </div>

      {/* Tab Content */}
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
      ) : (
        <div className="pt-2">
          {activeTab === 'periodo' && (
            <PeriodoLetivoList activeSchool={activeSchool} periodos={periodos} onRefresh={loadAllData} onShowToast={onShowToast} />
          )}

          {activeTab === 'divisao' && (
            <DivisaoList activeSchool={activeSchool} divisoes={divisoes} onRefresh={loadAllData} onShowToast={onShowToast} />
          )}

          {activeTab === 'parametro' && (
            <ParametroList
              activeSchool={activeSchool}
              parametros={parametros}
              divisoesDisponiveis={divisoes}
              onRefresh={loadAllData}
              onShowToast={onShowToast}
            />
          )}

          {activeTab === 'matriz' && (
            <MatrizCurricularList
              activeSchool={activeSchool}
              matrizes={matrizes}
              periodos={periodos}
              parametros={parametros}
              onRefresh={loadAllData}
              onShowToast={onShowToast}
              onManageComponentes={handleManageComponentesForMatriz}
            />
          )}

          {activeTab === 'componente' && (
            <ComponentesCurricularesManager
              activeSchool={activeSchool}
              matrizes={matrizes}
              initialMatrizId={selectedMatrizIdForComponentes}
              onShowToast={onShowToast}
              onBackToMatrizes={() => setActiveTab('matriz')}
            />
          )}

          {activeTab === 'metas' && (
            <MetasAulasMediasMatriz
              activeSchool={activeSchool}
              matrizes={matrizes}
              parametros={parametros}
              onShowToast={onShowToast}
              onRefresh={loadAllData}
              onGoToComponentes={handleManageComponentesForMatriz}
            />
          )}
        </div>
      )}
    </div>
  );
};

