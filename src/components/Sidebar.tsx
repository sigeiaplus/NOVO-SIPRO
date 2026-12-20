import React, { useState } from 'react';
import { Home, Users, GraduationCap, School, FileText, Settings, Layers3, Building2, Bus, ChevronDown, ChevronRight, X } from 'lucide-react';
import { SiproLogo } from './SiproLogo';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  currentView: string;
  onNavigate: (view: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  onClose,
  currentView,
  onNavigate,
}) => {
  // Expandable menu accordions default to open so sub-items are immediately visible
  const [expandedMenus, setExpandedMenus] = useState<string[]>([
    'matriz-curricular',
    'aluno',
    'escola',
    'secretaria',
  ]);

  if (!isOpen) return null;

  const toggleAccordion = (menuId: string) => {
    setExpandedMenus((prev) =>
      prev.includes(menuId) ? prev.filter((id) => id !== menuId) : [...prev, menuId]
    );
  };

  const handleItemClick = (item: { id: string; subItems?: { id: string; title: string }[] }) => {
    if (item.subItems && item.subItems.length > 0) {
      toggleAccordion(item.id);
    } else {
      onNavigate(item.id);
      if (window.innerWidth < 1024) {
        onClose();
      }
    }
  };

  const handleSubItemClick = (subId: string) => {
    onNavigate(subId);
    if (window.innerWidth < 1024) {
      onClose();
    }
  };

  const menuItems = [
    {
      title: '🏠 Início',
      icon: Home,
      id: 'inicio',
    },
    {
      title: 'Matriz Curricular',
      icon: Layers3,
      id: 'matriz-curricular',
      subItems: [
        { title: 'Matriz Curricular', id: 'matriz-matriz' },
        { title: 'Componentes (Grade)', id: 'matriz-componentes' },
        { title: 'Parâmetros', id: 'matriz-parametro' },
        { title: 'Divisões', id: 'matriz-divisao' },
        { title: 'Período Letivo', id: 'matriz-periodo' },
      ],
    },
    {
      title: 'Alunos',
      icon: Users,
      id: 'aluno',
      subItems: [
        { title: 'Pesquisar Aluno', id: 'pesquisar-aluno' },
        { title: 'Matrículas', id: 'matriculas' },
        { title: 'Enturmar', id: 'enturmar' },
        { title: 'Avaliação/Frequência', id: 'avaliacao-frequencia' },
        { title: 'Encerramento', id: 'encerramento-ano-letivo' },
      ],
    },
    {
      title: 'ESCOLA',
      icon: School,
      id: 'escola',
      subItems: [
        { title: 'Horários e Aulas', id: 'horarios-aulas' },
        { title: 'Transporte Escolar', id: 'transporte-escolar' },
      ],
    },
    {
      title: 'Secretaria',
      icon: Building2,
      id: 'secretaria',
      subItems: [
        { title: 'Matrículas', id: 'matriculas' },
        { title: 'Enturmação', id: 'enturmar' },
        { title: 'Fechamento de Divisão', id: 'fechamento-trimestres' },
        { title: 'Redes e Configurações', id: 'redes-configuracoes' },
        { title: 'Relatórios', id: 'relatorios' },
      ],
    },
    {
      title: 'Turma / Enturmação',
      icon: School,
      id: 'enturmar',
    },
    {
      title: 'Matrícula & Vínculo',
      icon: GraduationCap,
      id: 'matriculas',
    },
    {
      title: 'Relatórios da Secretaria',
      icon: FileText,
      id: 'relatorios',
    },
    {
      title: 'Configurações',
      icon: Settings,
      id: 'configuracoes',
    },
  ];

  return (
    <>
      {/* Backdrop for mobile overlays */}
      <div
        className="fixed inset-0 bg-sky-950/40 backdrop-blur-xs z-40 lg:hidden"
        onClick={onClose}
      />

      <aside className="fixed top-16 left-0 bottom-0 w-64 max-w-[85vw] bg-white text-black border-r border-orange-100 z-50 flex flex-col shadow-xl transition-all duration-300">
        <div className="p-3.5 border-b border-sky-200 bg-sky-100/80 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <SiproLogo size="xs" theme="light" />
          </div>
          <button
            onClick={onClose}
            className="p-1 text-sky-700 hover:text-sky-950 rounded-lg hover:bg-sky-200/80 cursor-pointer lg:hidden"
            title="Fechar Menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isExpanded = expandedMenus.includes(item.id);
            const isChildActive = item.subItems && item.subItems.some((sub) => sub.id === currentView);
            const isDirectActive = currentView === item.id;
            const isSelected = isDirectActive || isChildActive;

            return (
              <div key={item.id} className="space-y-1">
                <button
                  onClick={() => handleItemClick(item)}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-orange-100 text-black border border-orange-300/80 shadow-2xs font-extrabold'
                      : 'text-black hover:bg-orange-50 hover:text-black'
                  }`}
                >
                  <div className="flex items-center space-x-2.5">
                    <Icon className={`h-4 w-4 shrink-0 ${isSelected ? 'text-sky-700' : 'text-sky-600'}`} />
                    <span className="truncate">{item.title}</span>
                  </div>
                  {item.subItems && item.subItems.length > 0 && (
                    <div className="p-0.5 rounded-md text-sky-700">
                      {isExpanded ? (
                        <ChevronDown className="h-4 w-4 text-sky-700" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-sky-600" />
                      )}
                    </div>
                  )}
                </button>

                {/* Sub-items accordion rendering */}
                {item.subItems && isExpanded && (
                  <div className="pl-6 space-y-1 pt-0.5 pb-1 border-l-2 border-sky-200 ml-3">
                    {item.subItems.map((sub) => {
                      const isSubActive = currentView === sub.id;
                      return (
                        <button
                          key={sub.id}
                          onClick={() => handleSubItemClick(sub.id)}
                          className={`w-full text-left px-3 py-2 rounded-xl text-xs transition-all flex items-center space-x-2 cursor-pointer ${
                            isSubActive
                              ? 'bg-[#F97316] text-white font-extrabold shadow-xs'
                              : 'text-black hover:text-black hover:bg-orange-100/70 font-medium'
                          }`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${isSubActive ? 'bg-white' : 'bg-sky-500'}`}></span>
                          <span className="truncate">{sub.title}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="p-3.5 border-t border-sky-200 bg-sky-100/70 text-[11px] text-sky-800">
          <p className="font-extrabold text-sky-950">SIREDE+ v2.5</p>
          <p className="text-[10px] text-sky-700 mt-0.5">Rede Municipal de Ensino</p>
        </div>
      </aside>
    </>
  );
};

