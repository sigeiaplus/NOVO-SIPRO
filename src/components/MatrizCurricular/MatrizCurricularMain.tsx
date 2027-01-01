import React, { useState, useEffect, useCallback } from 'react';
import { ArrowLeft, BookOpen, Building2, CalendarDays, ClipboardList, Layers3, ListChecks, RefreshCw } from 'lucide-react';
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
  >(currentSubView === 'matriz-ano-letivo' ? 'ano'
    : currentSubView === 'matriz-ano-letivo-regras' || currentSubView === 'matriz-periodo' ? 'periodo'
    : currentSubView === 'matriz-divisao' ? 'divisao'
    : currentSubView === 'matriz-parametro' ? 'parametro'
    : currentSubView === 'matriz-componentes' ? 'componente'
    : currentSubView === 'matriz-calendario' ? 'calendario'
    : 'matriz');
  const [selectedMatrizIdForComponentes, setSelectedMatrizIdForComponentes] = useState<string>('');

  useEffect(() => {
    if (currentSubView === 'matriz-ano-letivo-regras' || currentSubView === 'matriz-periodo') setActiveTab('periodo');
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

  // Ano letivo e regras é submódulo do Programa Curricular, igual ao
  // Planejamento no Pedagógico: título, voltar, cards no topo e a
  // tela escolhida embaixo. Calendário Escolar e Encerramento geral
  // ficam fora do submódulo, sem os 5 cards.
  const cardsAnoLetivoERegras = [
    { tab: 'periodo', view: 'matriz-periodo', titulo: 'Ano Letivo', descricao: 'Anos letivos, datas de início e término.', icon: CalendarDays },
    { tab: 'divisao', view: 'matriz-divisao', titulo: 'Períodos', descricao: 'Trimestres e demais períodos do ano letivo.', icon: ListChecks },
    { tab: 'parametro', view: 'matriz-parametro', titulo: 'Parâmetros', descricao: 'Regras do programa, datas dos períodos, média e frequência mínima.', icon: ClipboardList },
    { tab: 'matriz', view: 'matriz-matriz', titulo: 'Programa Curricular', descricao: 'Os programas da escola, organizados por etapa e ano.', icon: Layers3 },
    { tab: 'componente', view: 'matriz-componentes', titulo: 'Componentes Curriculares', descricao: 'Disciplinas de cada programa, com carga horária.', icon: BookOpen },
  ] as const;
  const noSubmodulo = cardsAnoLetivoERegras.some((card) => card.tab === activeTab);

  return (
    <div className="space-y-5">
      {noSubmodulo && (
        <>
          {/* Topo do submódulo, igual ao Planejamento */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <h1 className="flex items-center gap-2 text-xl font-black tracking-tight text-slate-900 sm:text-2xl">
                <CalendarDays className="h-6 w-6 shrink-0 text-[#12A437]" />
                <span>Ano letivo e regras</span>
              </h1>
              <p className="text-sm font-semibold text-slate-600">
                Ano letivo, períodos, parâmetros, programa curricular e componentes curriculares.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={loadAllData}
                disabled={loading}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#0C326F]/25 bg-white px-3.5 py-2 text-xs font-extrabold text-[#0C326F] transition-colors hover:bg-[#eef4fb] disabled:cursor-wait disabled:opacity-60"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                <span>Atualizar</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate?.('modulo-matriz')}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#0C326F]/25 bg-white px-3.5 py-2 text-xs font-extrabold text-[#0C326F] transition-colors hover:bg-[#eef4fb]"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Voltar para Programa Curricular</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {cardsAnoLetivoERegras.map((card) => {
              const Icon = card.icon;
              const ativo = card.tab === activeTab;
              const conteudo = (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div className="rounded-xl bg-[#eef4fb] p-3 text-[#0C326F]">
                      <Icon className="h-6 w-6" />
                    </div>
                    {ativo && (
                      <span className="rounded-md bg-[#12A437] px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">
                        Você está aqui
                      </span>
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-black text-slate-900">{card.titulo}</p>
                    <p className="text-xs font-medium leading-relaxed text-slate-500">{card.descricao}</p>
                  </div>
                </>
              );
              return ativo ? (
                <div key={card.view} aria-current="page" className="space-y-3 rounded-2xl border-2 border-[#12A437] bg-white p-5">
                  {conteudo}
                </div>
              ) : (
                <button
                  key={card.view}
                  type="button"
                  onClick={() => (onNavigate ? onNavigate(card.view) : setActiveTab(card.tab))}
                  className="cursor-pointer space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-[#0C326F]/40 hover:bg-[#eef4fb]/50"
                >
                  {conteudo}
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Fora do submódulo, o banner atual continua como está. */}
      {activeTab !== 'ano' && !noSubmodulo && (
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

