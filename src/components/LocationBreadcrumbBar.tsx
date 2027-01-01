import React from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  LayoutGrid,
  Save,
  RotateCcw
} from 'lucide-react';
import { MODULOS_MENU, moduloDaView } from './Sidebar';
import { MODULOS } from './ServicosModulo';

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
        ? 'Incluir Novo Estudante'
        : formMode === 'EDITAR'
        ? 'Alterar Cadastro'
        : formMode === 'ASSOCIAR'
        ? 'Associar Estudante à Escola'
        : 'Visualizar Estudante';
    return ['Início', 'Estudantes', modeLabel];
  }

  switch (currentView) {
    case 'inicio':
    case 'dashboard':
      return ['Início'];
    case 'modulo-matriz':
    case 'modulo-programa-pedagogico':
      return ['Início', 'Programa Curricular'];
    case 'matriz-matriz':
    case 'matriz-curricular':
      return ['Início', 'Programa Curricular', 'Ano letivo e regras', 'Programa Curricular'];
    case 'matriz-componentes':
      return ['Início', 'Programa Curricular', 'Ano letivo e regras', 'Componentes Curriculares'];
    case 'matriz-parametro':
      return ['Início', 'Programa Curricular', 'Ano letivo e regras', 'Parâmetros'];
    case 'matriz-divisao':
      return ['Início', 'Programa Curricular', 'Ano letivo e regras', 'Períodos'];
    case 'matriz-ano-letivo-regras':
    case 'matriz-periodo':
      return ['Início', 'Programa Curricular', 'Ano letivo e regras', 'Ano Letivo'];
    case 'matriz-ano-letivo':
      return ['Início', 'Programa Curricular', 'Encerramento geral'];
    case 'matriz-calendario':
      return ['Início', 'Programa Curricular', 'Calendário Escolar'];
    case 'modulo-estudantes':
      return ['Início', 'Estudantes'];
    case 'pesquisar-aluno':
    case 'aluno':
      return ['Início', 'Estudantes', 'Buscar estudante'];
    case 'matriculas':
    case 'matricula':
      return ['Início', 'Estudantes', 'Matrículas'];
    case 'enturmar':
    case 'turma':
    case 'enturmacao':
      return ['Início', 'Estudantes', 'Enturmar'];
    case 'avaliacao-frequencia':
      return ['Início', 'Estudantes', 'Aulas e Notas'];
    case 'encerramento-ano-letivo':
      return ['Início', 'Estudantes', 'Encerramento'];
    case 'modulo-pedagogico':
    case 'modulo-aulas':
      return ['Início', 'Pedagógico'];
    case 'pedagogico-turmas':
      return ['Início', 'Pedagógico', 'Turmas'];
    case 'pedagogico-vinculos-professores':
      return ['Início', 'Pedagógico', 'Atribuir Professores'];
    case 'pedagogico-planejamento-habilidades':
      return ['Início', 'Pedagógico', 'Planejamento', 'Habilidades'];
    case 'pedagogico-documentos':
      return ['Início', 'Pedagógico', 'Documentos'];
    case 'horarios-aulas':
    case 'aulas-distribuicao':
      return ['Início', 'Pedagógico', 'Distribuição Semanal'];
    case 'fechamento-trimestres':
      return ['Início', 'Pedagógico', 'Fechamento de Período'];
    case 'aulas-lancamento':
    case 'aulas-dadas':
      return ['Início', 'Estudantes', 'Aulas e Notas'];
    case 'cadastro-escolar':
      return ['Início', 'Estudantes', 'Cadastro Escolar'];
    case 'matriz-renovacao':
      return ['Início', 'Programa Curricular', 'Renovação'];
    case 'modulo-escola':
      return ['Início', 'Escola'];
    case 'transporte-escolar':
    case 'transporte':
      return ['Início', 'Escola', 'Transporte Escolar'];
    case 'modulo-administrativo':
      return ['Início', 'Administrativo'];
    case 'administrativo-pessoas-e-acessos':
      return ['Início', 'Administrativo', 'Pessoas e Acessos'];
    case 'ano-letivo-escolher':
      return ['Início', 'Ano Letivo'];
    case 'pedagogico-relatorios':
      return ['Início', 'Pedagógico', 'Relatórios'];
    case 'administrativo-configuracoes':
      return ['Início', 'Administrativo', 'Configurações'];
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
  const crumbs = caminhoDaPagina(currentView, isFormOpen, formMode);
  const [menuAberto, setMenuAberto] = React.useState(false);
  const balaoRef = React.useRef<HTMLDivElement>(null);

  // Balão no módulo (Início ou Início › Módulo): mostra os módulos da
  // barra lateral. Balão na tela (Início › Módulo › Tela): mostra as
  // outras telas daquele módulo, mais "Ver todos" para os cards dele.
  const balaoNaTela = crumbs.length >= 3;
  const moduloAtual = isFormOpen ? 'modulo-estudantes' : moduloDaView(currentView);
  // Dentro de submódulo, o balão lista só as telas dele. Fora dele,
  // lista os cards do módulo, sem misturar Programa Curricular e
  // Pedagógico.
  const telasAnoLetivoERegras = [
    'matriz-periodo', 'matriz-divisao', 'matriz-parametro',
    'matriz-matriz', 'matriz-componentes',
  ];
  const servicosDoBalao = (() => {
    const servicos = MODULOS[moduloAtual]?.servicos ?? [];
    if (telasAnoLetivoERegras.includes(currentView) || currentView === 'matriz-ano-letivo-regras') {
      return servicos.filter((servico) => telasAnoLetivoERegras.includes(servico.view));
    }
    if (currentView === 'pedagogico-planejamento-habilidades') {
      return servicos.filter((servico) => servico.titulo === 'Habilidades');
    }
    if (moduloAtual === 'modulo-matriz') {
      return servicos.filter((servico) => !telasAnoLetivoERegras.includes(servico.view));
    }
    if (moduloAtual === 'modulo-pedagogico') {
      return servicos.filter((servico) => servico.titulo !== 'Habilidades');
    }
    return servicos;
  })();
  const outrasTelas = balaoNaTela
    ? servicosDoBalao.filter(
        (servico) => servico.view !== currentView && servico.titulo !== crumbs[crumbs.length - 1],
      )
    : [];

  React.useEffect(() => {
    setMenuAberto(false);
  }, [currentView, isFormOpen]);

  React.useEffect(() => {
    if (!menuAberto) return;
    const aoClicarFora = (e: MouseEvent) => {
      if (balaoRef.current && !balaoRef.current.contains(e.target as Node)) {
        setMenuAberto(false);
      }
    };
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuAberto(false);
    };
    document.addEventListener('mousedown', aoClicarFora);
    document.addEventListener('keydown', aoTeclar);
    return () => {
      document.removeEventListener('mousedown', aoClicarFora);
      document.removeEventListener('keydown', aoTeclar);
    };
  }, [menuAberto]);

  const irPara = (view: string) => {
    setMenuAberto(false);
    onNavigate(view);
  };

  const clicarCrumbAnterior = (idx: number) => {
    if (idx === 0) onNavigate('inicio');
    // Pedagógico › Planejamento › Habilidades: Planejamento abre na
    // própria tela de Habilidades. Programa Curricular › Ano letivo
    // e regras › tela: o submódulo volta para a entrada dele. No
    // módulo, o clique volta aos cards daquele módulo.
    else if (currentView === 'pedagogico-planejamento-habilidades' && idx === 2) {
      onNavigate('pedagogico-planejamento-habilidades');
    }
    else if (crumbs[2] === 'Ano letivo e regras' && idx === 2) {
      onNavigate('matriz-ano-letivo-regras');
    }
    else if (moduloAtual) onNavigate(moduloAtual);
    else onNavigate('modulo-estudantes');
  };

  return (
    <div className="relative z-30 bg-white border border-slate-200/90 rounded-2xl p-2.5 sm:px-4 sm:py-2.5 mb-4 shadow-xs flex flex-wrap items-center justify-between gap-2.5">

      {/* Caminho: Início › Módulo › Tela. O balão azul é clicável. */}
      <div className="flex items-center space-x-1.5 text-xs text-slate-600 font-medium min-w-0 flex-1">
        {crumbs.map((crumb, idx) => {
          const ultimo = idx === crumbs.length - 1;
          return (
            <React.Fragment key={idx}>
              {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />}
              {ultimo ? (
                <div className="relative min-w-0" ref={balaoRef}>
                  <button
                    type="button"
                    onClick={() => setMenuAberto((aberto) => !aberto)}
                    aria-haspopup="menu"
                    aria-expanded={menuAberto}
                    title={balaoNaTela ? 'Ver outras telas deste módulo' : 'Ver módulos'}
                    className="flex items-center gap-1 max-w-full font-extrabold text-[#08234d] bg-[#eef4fb] hover:bg-[#dbe7f5] px-2.5 py-1 rounded-lg border border-[#b9d0ea] cursor-pointer transition-colors"
                  >
                    <span className="truncate">{crumb}</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 shrink-0 text-[#0C326F] transition-transform ${menuAberto ? 'rotate-180' : ''}`}
                    />
                  </button>

                  {menuAberto && (
                    <div
                      role="menu"
                      className="absolute left-0 top-full mt-2 z-50 w-64 max-w-[85vw] bg-white border border-slate-200 rounded-2xl shadow-xl p-1.5"
                    >
                      <p className="px-3 pt-2 pb-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400">
                        {balaoNaTela ? `Outras telas de ${crumbs.length >= 4 ? crumbs[2] : crumbs[1]}` : 'Módulos'}
                      </p>
                      {!balaoNaTela &&
                        MODULOS_MENU.map((modulo) => {
                          const Icon = modulo.icon;
                          const atual = modulo.id === moduloAtual;
                          return (
                            <button
                              key={modulo.id}
                              type="button"
                              role="menuitem"
                              onClick={() => irPara(modulo.id)}
                              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold text-left cursor-pointer transition-colors ${
                                atual
                                  ? 'bg-[#eef4fb] text-[#08234d]'
                                  : 'text-slate-700 hover:bg-[#eef4fb] hover:text-[#0C326F]'
                              }`}
                            >
                              <Icon className="w-4 h-4 shrink-0 text-[#12A437]" />
                              <span className="flex-1 truncate">{modulo.titulo}</span>
                              {atual && <Check className="w-4 h-4 shrink-0 text-[#12A437]" />}
                            </button>
                          );
                        })}
                      {balaoNaTela &&
                        outrasTelas.map((servico) => {
                          const Icon = servico.icon;
                          return (
                            <button
                              key={servico.view}
                              type="button"
                              role="menuitem"
                              onClick={() => irPara(servico.view)}
                              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold text-left text-slate-700 hover:bg-[#eef4fb] hover:text-[#0C326F] cursor-pointer transition-colors"
                            >
                              <Icon className="w-4 h-4 shrink-0 text-[#12A437]" />
                              <span className="flex-1 truncate">{servico.titulo}</span>
                              {servico.emBreve && (
                                <span className="px-2 py-0.5 text-[10px] font-black uppercase tracking-wider bg-slate-100 text-slate-500 rounded-md shrink-0">
                                  Em breve
                                </span>
                              )}
                            </button>
                          );
                        })}
                      {balaoNaTela && (
                        <>
                          <div className="my-1.5 border-t border-slate-100" />
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => irPara(moduloAtual)}
                            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-extrabold text-left text-[#0C326F] hover:bg-[#eef4fb] cursor-pointer transition-colors"
                          >
                            <LayoutGrid className="w-4 h-4 shrink-0 text-[#12A437]" />
                            <span className="flex-1 truncate">Ver todos</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <span
                  onClick={() => clicarCrumbAnterior(idx)}
                  className="truncate hover:text-[#0c326f] cursor-pointer font-semibold transition-colors"
                >
                  {crumb}
                </span>
              )}
            </React.Fragment>
          );
        })}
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
