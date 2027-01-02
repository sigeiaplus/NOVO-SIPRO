import React from 'react';
import { BookOpen, Building2, Home, Layers3, School, Users, X } from 'lucide-react';
import { VERSAO_ATUAL } from '../lib/versao';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  currentView: string;
  onNavigate: (view: string) => void;
  onPrefetch?: (view: string) => void;
}

/**
 * Menu lateral só com os módulos principais, sem mini lista suspensa.
 * Clicar num módulo abre a tela de cards dos serviços dele
 * (ServicosModulo); Início vai direto para a tela inicial.
 */
export const MODULOS_MENU = [
  { titulo: 'Início', icon: Home, id: 'inicio' },
  { titulo: 'Programa Curricular', icon: Layers3, id: 'modulo-matriz' },
  { titulo: 'Estudantes', icon: Users, id: 'modulo-estudantes' },
  { titulo: 'Pedagógico', icon: BookOpen, id: 'modulo-pedagogico' },
  { titulo: 'Escola', icon: School, id: 'modulo-escola' },
  { titulo: 'Administrativo', icon: Building2, id: 'modulo-administrativo' },
];

/** Qual módulo do menu fica marcado para cada tela aberta. */
export const moduloDaView = (view: string): string => {
  if (view === 'inicio' || view === 'dashboard') return 'inicio';
  if (view === 'modulo-matriz' || view === 'modulo-programa-pedagogico' || view.startsWith('matriz')) {
    return 'modulo-matriz';
  }
  if (
    view === 'modulo-pedagogico' || view === 'modulo-aulas' ||
    view.startsWith('pedagogico-') ||
    view === 'aulas-distribuicao' || view === 'horarios-aulas' ||
    view === 'fechamento-trimestres'
  ) {
    return 'modulo-pedagogico';
  }
  if (
    view === 'modulo-estudantes' ||
    ['pesquisar-aluno', 'aluno', 'matriculas', 'matricula', 'enturmar', 'turma', 'enturmacao',
     'avaliacao-frequencia', 'encerramento-ano-letivo', 'cadastro-escolar'].includes(view)
  ) {
    return 'modulo-estudantes';
  }
  if (view === 'modulo-escola' || view === 'transporte-escolar' || view === 'transporte') {
    return 'modulo-escola';
  }
  if (
    view === 'modulo-administrativo' ||
    ['administrativo-pessoas-e-acessos', 'administrativo-configuracoes'].includes(view)
  ) {
    return 'modulo-administrativo';
  }
  return '';
};

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  onClose,
  currentView,
  onNavigate,
  onPrefetch,
}) => {
  const moduloAtivo = moduloDaView(currentView);

  const handleClick = (id: string) => {
    onNavigate(id);
    if (window.innerWidth < 1024) {
      onClose();
    }
  };

  return (
    <>
      {/* Backdrop for mobile overlays */}
      <div
        className={`fixed inset-0 bg-orange-950/40 backdrop-blur-xs z-40 lg:hidden transition-opacity duration-300 ${isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
        onClick={onClose}
        aria-hidden="true"
      />

      <aside aria-hidden={!isOpen} className={`fixed top-16 left-0 bottom-0 w-64 max-w-[85vw] bg-white text-black border-r border-orange-100 z-50 flex flex-col shadow-xl transition-transform duration-300 ease-in-out ${isOpen ? 'translate-x-0' : '-translate-x-full pointer-events-none'}`}>
        <div className="p-3.5 border-b border-orange-200 bg-orange-100/80 flex items-center justify-between">
          <span className="text-xs font-extrabold uppercase tracking-wider text-[#0c326f]">Menu</span>
          <button
            onClick={onClose}
            className="p-1 text-orange-700 hover:text-orange-950 rounded-lg hover:bg-orange-200/80 cursor-pointer lg:hidden"
            title="Fechar Menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {MODULOS_MENU.map((item) => {
            const Icon = item.icon;
            const isSelected = moduloAtivo === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleClick(item.id)}
                onMouseEnter={() => onPrefetch?.(item.id)}
                onTouchStart={() => onPrefetch?.(item.id)}
                onFocus={() => onPrefetch?.(item.id)}
                className={`w-full flex items-center space-x-2.5 px-3 py-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-orange-100 text-black border border-orange-300/80 shadow-2xs font-extrabold'
                    : 'text-black hover:bg-orange-50 hover:text-black'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${isSelected ? 'text-[#0c326f]' : 'text-[#0e8a2e]'}`} />
                <span className="truncate">{item.titulo}</span>
              </button>
            );
          })}
        </nav>

        {/* Rodapé fixo do menu: versão atual vinda da fonte única
            (src/versao.json). A lista de módulos rola acima dele. */}
        <div className="shrink-0 p-3.5 border-t border-[#b9d0ea] bg-[#eef4fb] text-[11px] text-[#0c326f]">
          <p className="font-extrabold">SIREDE</p>
          <p className="font-bold text-[#12a437]">Versão {VERSAO_ATUAL}</p>
          <p className="text-[10px] text-slate-600 mt-0.5">Secretaria Escolar</p>
        </div>
      </aside>
    </>
  );
};
