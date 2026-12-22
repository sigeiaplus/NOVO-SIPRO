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

export const LocationBreadcrumbBar: React.FC<LocationBreadcrumbBarProps> = ({
  currentView,
  isFormOpen,
  formMode,
  onNavigate,
  hasActiveDraft = false,
  onClearDraft,
}) => {
  // Map view IDs to breadcrumb hierarchy
  const getRouteInfo = () => {
    if (isFormOpen) {
      const modeLabel =
        formMode === 'INCLUIR'
          ? 'Incluir Novo Aluno'
          : formMode === 'EDITAR'
          ? 'Alterar Cadastro'
          : formMode === 'ASSOCIAR'
          ? 'Associar Aluno à Escola'
          : 'Visualizar Aluno';

      return {
        crumbs: ['Início', 'Aluno', modeLabel],
      };
    }

    switch (currentView) {
      case 'inicio':
      case 'dashboard':
        return { crumbs: ['Início', 'Painel Geral'] };
      case 'pesquisar-aluno':
      case 'aluno':
        return { crumbs: ['Início', 'Aluno', 'Pesquisar Aluno'] };
      case 'matriculas':
      case 'matricula':
        return { crumbs: ['Início', 'Aluno', 'Gestão de Matrículas'] };
      case 'enturmar':
      case 'turma':
      case 'enturmacao':
        return { crumbs: ['Início', 'Aluno', 'Módulo Enturmar'] };
      case 'avaliacao-frequencia':
        return { crumbs: ['Início', 'Aluno', 'Avaliação e Frequência'] };
      case 'encerramento-ano-letivo':
        return { crumbs: ['Início', 'Alunos', 'Encerramento'] };
      case 'fechamento-trimestres':
        return { crumbs: ['Início', 'Secretaria', 'Fechamento de Divisão'] };
      case 'transporte-escolar':
      case 'transporte':
        return { crumbs: ['Início', 'Escola', 'Transporte Escolar'] };
      case 'horarios-aulas':
        return { crumbs: ['Início', 'Aulas', 'Distribuição Semanal'] };
      case 'modulo-matriz':
        return { crumbs: ['Início', 'Matriz Curricular'] };
      case 'modulo-alunos':
        return { crumbs: ['Início', 'Alunos'] };
      case 'modulo-aulas':
        return { crumbs: ['Início', 'Aulas'] };
      case 'modulo-escola':
        return { crumbs: ['Início', 'Escola'] };
      case 'modulo-secretaria':
        return { crumbs: ['Início', 'Secretaria'] };
      case 'aulas-distribuicao':
        return { crumbs: ['Início', 'Aulas', 'Distribuição Semanal'] };
      case 'aulas-lancamento':
        return { crumbs: ['Início', 'Aulas', 'Lançamento de Aulas'] };
      case 'aulas-dadas':
        return { crumbs: ['Início', 'Aulas', 'Aulas Dadas'] };
      case 'relatorios':
        return { crumbs: ['Início', 'Secretaria', 'Relatórios'] };
      case 'configuracoes':
        return { crumbs: ['Início', 'Secretaria', 'Configurações'] };
      case 'redes-configuracoes':
        return { crumbs: ['Início', 'Secretaria', 'Redes e Configurações'] };
      case 'matriz-matriz':
      case 'matriz-curricular':
        return { crumbs: ['Início', 'Estrutura Escolar', 'Matriz Curricular'] };
      case 'matriz-componentes':
        return { crumbs: ['Início', 'Estrutura Escolar', 'Componentes (Grade)'] };
      case 'matriz-parametro':
        return { crumbs: ['Início', 'Estrutura Escolar', 'Parâmetros da Matriz'] };
      case 'matriz-divisao':
        return { crumbs: ['Início', 'Estrutura Escolar', 'Divisões Acadêmicas'] };
      case 'matriz-periodo':
        return { crumbs: ['Início', 'Estrutura Escolar', 'Períodos Letivos'] };
      default:
        return { crumbs: ['Início', currentView] };
    }
  };

  const routeInfo = getRouteInfo();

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
                  ? 'font-extrabold text-sky-900 bg-sky-50 px-2.5 py-1 rounded-lg border border-sky-200/80'
                  : 'hover:text-sky-700 cursor-pointer font-semibold transition-colors'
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
