import React from 'react';
import {
  ChevronRight,
  Save,
  RotateCcw
} from 'lucide-react';

interface LocationBreadcrumbBarProps {
  currentView: string;
  isFormOpen: boolean;
  formMode?: string;
  onNavigate: (view: string) => void;
  hasActiveDraft?: boolean;
  onClearDraft?: () => void;
}

/**
 * Caminho de onde a pessoa está: módulo › tela/função.
 * Usado na barra de caminho, no topo e no título da aba do navegador.
 */
export function caminhoDaPagina(
  currentView: string,
  isFormOpen = false,
  formMode?: string,
): string[] {
  if (isFormOpen) {
    const modeLabel =
      formMode === 'INCLUIR'
        ? 'Incluir Novo Aluno'
        : formMode === 'EDITAR'
        ? 'Alterar Cadastro'
        : formMode === 'ASSOCIAR'
        ? 'Associar Aluno à Escola'
        : 'Visualizar Aluno';
    return ['Início', 'Alunos', modeLabel];
  }

  switch (currentView) {
    case 'inicio':
    case 'dashboard':
      return ['Início'];
    case 'modulo-matriz':
      return ['Início', 'Matriz Curricular'];
    case 'matriz-matriz':
    case 'matriz-curricular':
      return ['Início', 'Matriz Curricular'];
    case 'matriz-componentes':
      return ['Início', 'Matriz Curricular', 'Componentes (Grade)'];
    case 'matriz-parametro':
      return ['Início', 'Matriz Curricular', 'Parâmetros'];
    case 'matriz-divisao':
      return ['Início', 'Matriz Curricular', 'Divisões'];
    case 'matriz-periodo':
      return ['Início', 'Matriz Curricular', 'Período Letivo'];
    case 'modulo-alunos':
      return ['Início', 'Alunos'];
    case 'pesquisar-aluno':
    case 'aluno':
      return ['Início', 'Alunos', 'Pesquisar Aluno'];
    case 'matriculas':
    case 'matricula':
      return ['Início', 'Alunos', 'Matrículas'];
    case 'enturmar':
    case 'turma':
    case 'enturmacao':
      return ['Início', 'Alunos', 'Enturmar'];
    case 'avaliacao-frequencia':
      return ['Início', 'Alunos', 'Avaliação e Frequência'];
    case 'encerramento-ano-letivo':
      return ['Início', 'Alunos', 'Encerramento'];
    case 'modulo-aulas':
      return ['Início', 'Aulas'];
    case 'horarios-aulas':
    case 'aulas-distribuicao':
      return ['Início', 'Aulas', 'Distribuição Semanal'];
    case 'aulas-lancamento':
      return ['Início', 'Aulas', 'Lançamento de Aulas'];
    case 'aulas-dadas':
      return ['Início', 'Aulas', 'Aulas Dadas'];
    case 'modulo-escola':
      return ['Início', 'Escola'];
    case 'transporte-escolar':
    case 'transporte':
      return ['Início', 'Escola', 'Transporte Escolar'];
    case 'modulo-secretaria':
      return ['Início', 'Secretaria'];
    case 'fechamento-trimestres':
      return ['Início', 'Secretaria', 'Fechamento de Divisão'];
    case 'redes-configuracoes':
      return ['Início', 'Secretaria', 'Redes e Configurações'];
    case 'relatorios':
      return ['Início', 'Secretaria', 'Relatórios'];
    case 'configuracoes':
      return ['Início', 'Secretaria', 'Configurações'];
    default:
      return ['Início', currentView];
  }
}

export const LocationBreadcrumbBar: React.FC<LocationBreadcrumbBarProps> = ({
  currentView,
  isFormOpen,
  formMode,
  onNavigate,
  hasActiveDraft = false,
  onClearDraft,
}) => {
  const routeInfo = { crumbs: caminhoDaPagina(currentView, isFormOpen, formMode) };

  return (
    <div className="bg-white/80 backdrop-blur-md border border-slate-200/90 rounded-2xl p-2.5 sm:px-4 sm:py-2.5 mb-4 shadow-xs flex flex-wrap items-center justify-between gap-2.5 animate-in fade-in">
      
      {/* Breadcrumb Navigation Trail */}
      <div className="flex items-center space-x-1.5 text-xs text-slate-600 font-medium overflow-x-auto min-w-0 flex-1">
        {routeInfo.crumbs.map((crumb, idx) => (
          <React.Fragment key={idx}>
            {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />}
            <span
              onClick={() => {
                if (idx === routeInfo.crumbs.length - 1) return;
                if (idx === 0) onNavigate('inicio');
                else if (idx === 1 && currentView.startsWith('matriz')) onNavigate('modulo-matriz');
                else if (idx === 1 && (currentView.startsWith('aulas-') || currentView === 'horarios-aulas')) onNavigate('modulo-aulas');
                else if (idx === 1 && (currentView === 'transporte-escolar' || currentView === 'transporte')) onNavigate('modulo-escola');
                else if (idx === 1 && ['fechamento-trimestres', 'redes-configuracoes', 'relatorios', 'configuracoes'].includes(currentView)) onNavigate('modulo-secretaria');
                else if (idx === 1) onNavigate('modulo-alunos');
              }}
              className={`truncate ${
                idx === routeInfo.crumbs.length - 1
                  ? 'font-extrabold text-[#9A3412] bg-orange-50 px-2.5 py-1 rounded-lg border border-orange-200/80'
                  : 'hover:text-[#C2410C] cursor-pointer font-semibold transition-colors'
              }`}
            >
              {crumb}
            </span>
          </React.Fragment>
        ))}
      </div>

      {/* Right: Draft Status Indicator (only shown when a draft exists) */}
      {hasActiveDraft && (
        <div className="flex items-center space-x-2 shrink-0">
          <div className="flex items-center space-x-1.5 bg-amber-50 text-amber-900 px-2.5 py-1 rounded-xl border border-amber-200 text-[11px] font-bold animate-pulse">
            <Save className="w-3.5 h-3.5 text-amber-600" />
            <span className="hidden sm:inline">Rascunho salvo localmente</span>
            <span className="sm:hidden">Rascunho salvo</span>
            {onClearDraft && (
              <button
                onClick={onClearDraft}
                title="Descartar rascunho salvo"
                className="ml-1 p-0.5 hover:bg-amber-200/60 rounded text-amber-800 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      )}

    </div>
  );
};
