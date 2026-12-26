import React from 'react';
import { Menu, Building2, ChevronDown, Bell, HelpCircle, User, LogOut, ShieldCheck } from 'lucide-react';
import { School, SiproUser } from '../types/student';
import { SiproLogo } from './SiproLogo';

interface HeaderProps {
  onToggleSidebar: () => void;
  activeSchool: School;
  schools: School[];
  onSelectSchool: (school: School) => void;
  pageTitle: string;
  currentUser: SiproUser | null;
  onOpenLoginModal: () => void;
  onLogout: () => void;
  anoLetivo?: number | null;
  anoLetivoSituacao?: string | null;
  onOpenAnoLetivo?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  onToggleSidebar,
  activeSchool,
  schools,
  onSelectSchool,
  pageTitle,
  currentUser,
  onOpenLoginModal,
  onLogout,
  anoLetivo,
  anoLetivoSituacao,
  onOpenAnoLetivo,
}) => {
  const [showSchoolDropdown, setShowSchoolDropdown] = React.useState(false);
  const [showUserDropdown, setShowUserDropdown] = React.useState(false);

  // Filter allowed schools based on user profile
  const allowedSchools = React.useMemo(() => {
    if (!currentUser) return schools;
    const isAdmin = currentUser.role?.toLowerCase().includes('admin');
    if (isAdmin) return schools;

    if (currentUser.escolasIds && currentUser.escolasIds.length > 0) {
      return schools.filter((s) => currentUser.escolasIds?.includes(s.id));
    }

    if (currentUser.escolaId) {
      const userSchool = schools.find((s) => s.id === currentUser.escolaId);
      return userSchool ? [userSchool] : schools;
    }

    return schools;
  }, [schools, currentUser]);

  const isSchoolLocked = allowedSchools.length <= 1;

  const getUserInitials = (name?: string) => {
    if (!name) return 'US';
    const parts = name.trim().split(' ');
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  return (
    <header className="bg-white text-slate-800 border-b border-[#12a437] sticky top-0 z-50">
      <div className="mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          
          {/* Left section: Hamburger, Brand name & Page Title */}
          <div className="flex items-center space-x-4">
            <button
              onClick={onToggleSidebar}
              className="p-2 rounded-lg text-sky-800 hover:text-sky-950 hover:bg-sky-200/80 focus:outline-none transition-colors"
              title="Alternar Menu Lateral"
              id="btn-toggle-sidebar"
            >
              <Menu className="h-6 w-6" />
            </button>

            <div className="flex items-center space-x-3">
              <SiproLogo size="sm" theme="light" />
              <div className="hidden md:block h-5 w-px bg-sky-300" />
              <div className="hidden md:block">
                <span className="text-[10px] text-sky-700 uppercase tracking-wider block font-bold">Você está conectado na</span>
                <span className="text-sm font-extrabold text-sky-950 truncate block max-w-[320px]">{activeSchool.name}</span>
              </div>
            </div>
          </div>

          {/* Right section: Active School Switcher & User Profile Badge */}
          <div className="flex items-center space-x-2 sm:space-x-4">

            {/* Seletor de escola só quando há mais de uma; sem card
                "Escola do Login (Exclusiva)" no cabeçalho. */}
            {!isSchoolLocked && (
            <div className="relative">
              <button
                onClick={() => {
                  if (!isSchoolLocked) {
                    setShowSchoolDropdown(!showSchoolDropdown);
                  }
                }}
                disabled={isSchoolLocked}
                className={`flex items-center space-x-2 border px-3 py-1.5 rounded-xl text-left text-xs sm:text-sm transition-colors shadow-2xs ${
                  isSchoolLocked
                    ? 'bg-sky-50/90 border-sky-200/90 cursor-default'
                    : 'bg-white hover:bg-sky-50 border-sky-300'
                }`}
                id="btn-school-switcher"
                title={isSchoolLocked ? 'Sua escola está associada diretamente ao seu login' : 'Alternar escola'}
              >
                <Building2 className="h-4 w-4 text-sky-600 shrink-0" />
                <div className="max-w-[120px] sm:max-w-[180px] truncate">
                  <span className="block text-[10px] text-sky-700 font-bold uppercase flex items-center gap-1">
                    Escola
                  </span>
                  <span className="font-bold text-sky-950 truncate block">{activeSchool.name}</span>
                </div>
                {!isSchoolLocked && <ChevronDown className="h-3.5 w-3.5 text-sky-600 shrink-0" />}
              </button>

              {showSchoolDropdown && !isSchoolLocked && (
                <div className="absolute right-0 mt-2 w-72 bg-white border border-sky-200 rounded-xl shadow-xl py-1 z-50">
                  <div className="px-3 py-2 border-b border-sky-100 text-xs font-bold text-sky-800 uppercase">
                    Unidades Autorizadas para seu Login
                  </div>
                  {allowedSchools.map((school) => (
                    <button
                      key={school.id}
                      onClick={() => {
                        onSelectSchool(school);
                        setShowSchoolDropdown(false);
                      }}
                      className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between hover:bg-sky-50 ${
                        school.id === activeSchool.id ? 'bg-sky-100/80 text-sky-950 font-bold border-l-4 border-sky-600' : 'text-sky-900'
                      }`}
                    >
                      <div>
                        <p className="truncate font-semibold">{school.name}</p>
                        <p className="text-[10px] text-sky-600">{school.city}/{school.uf} • INEP: {school.codeInep}</p>
                      </div>
                      {school.id === activeSchool.id && (
                        <span className="text-[10px] bg-sky-600 text-white px-2 py-0.5 rounded font-bold">Ativa</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
            )}

            {anoLetivo ? (
              <button
                type="button"
                data-ano-letivo-permitido
                onClick={onOpenAnoLetivo}
                className="flex min-h-11 items-center gap-1.5 rounded-xl border border-[#0C326F]/20 bg-[#eef4fb] px-2.5 py-1.5 text-left text-[11px] font-extrabold text-[#0C326F] hover:bg-[#dbe7f5] sm:px-3 sm:text-xs"
                title="Escolher o ano letivo"
              >
                <span className="whitespace-nowrap">Ano Letivo: {anoLetivo}</span>
                {anoLetivoSituacao === 'Encerrado' && (
                  <span className="hidden rounded-full bg-slate-200 px-1.5 py-0.5 text-[9px] font-black uppercase text-slate-700 md:inline">Encerrado</span>
                )}
                <ChevronDown className="h-3.5 w-3.5 shrink-0" />
              </button>
            ) : null}

            {/* Quick Actions */}
            <div className="hidden sm:flex items-center space-x-1 border-l border-sky-200 pl-3">
              <button className="p-1.5 text-sky-700 hover:text-sky-950 rounded-lg hover:bg-sky-200/80 relative" title="Notificações">
                <Bell className="h-4 w-4" />
                <span className="absolute top-1 right-1 w-2 h-2 bg-sky-600 rounded-full"></span>
              </button>
              <button className="p-1.5 text-sky-700 hover:text-sky-950 rounded-lg hover:bg-sky-200/80" title="Ajuda SIREDE">
                <HelpCircle className="h-4 w-4" />
              </button>
            </div>

            {/* User Profile Badge & Dropdown */}
            <div className="relative border-l border-sky-200 pl-3">
              {currentUser ? (
                <button
                  onClick={() => setShowUserDropdown(!showUserDropdown)}
                  className="flex items-center space-x-2 text-left hover:bg-sky-200/80 p-1.5 rounded-xl transition-colors bg-white/80 border border-sky-200 shadow-2xs"
                >
                  <div className="hidden lg:block text-right">
                    <div className="inline-block bg-sky-200 text-sky-900 border border-sky-300 text-[10px] font-extrabold px-1.5 py-0.2 rounded uppercase mb-0.5">
                      {currentUser.role || 'Secretaria'}
                    </div>
                    <div className="text-xs font-bold text-sky-950 max-w-[130px] truncate">
                      {currentUser.nome}
                    </div>
                  </div>
                  <div className="h-8 w-8 rounded-full bg-sky-600 text-white font-bold flex items-center justify-center text-xs shadow-inner border border-sky-400 shrink-0">
                    {getUserInitials(currentUser.nome)}
                  </div>
                </button>
              ) : (
                <button
                  onClick={onOpenLoginModal}
                  className="flex items-center space-x-1.5 bg-sky-600 hover:bg-sky-700 text-white px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shadow-2xs"
                >
                  <User className="w-3.5 h-3.5" />
                  <span>Acessar Login</span>
                </button>
              )}

              {showUserDropdown && currentUser && (
                <div className="absolute right-0 mt-2 w-64 bg-white border border-sky-200 rounded-2xl shadow-xl py-2 z-50 text-sky-950">
                  <div className="px-4 py-2 border-b border-sky-100">
                    <p className="text-xs font-extrabold text-sky-950 truncate">{currentUser.nome}</p>
                    <p className="text-[11px] text-sky-700 truncate">{currentUser.role || 'Secretaria'} • {activeSchool.name}</p>
                    <div className="mt-1 flex items-center gap-1 text-[10px] text-emerald-700 font-bold">
                      <ShieldCheck className="w-3 h-3" />
                      <span>Perfil: {currentUser.role} ({currentUser.tipoSecretaria || 'Institucional'})</span>
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      setShowUserDropdown(false);
                      onOpenLoginModal();
                    }}
                    className="w-full text-left px-4 py-2 text-xs hover:bg-sky-50 flex items-center gap-2 text-sky-900 font-medium"
                  >
                    <User className="w-3.5 h-3.5 text-sky-600" />
                    <span>Trocar Perfil de Usuário</span>
                  </button>

                  <button
                    onClick={() => {
                      setShowUserDropdown(false);
                      onLogout();
                    }}
                    className="w-full text-left px-4 py-2 text-xs hover:bg-rose-50 text-rose-700 flex items-center gap-2 border-t border-sky-100 mt-1 font-bold"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sair da Conta</span>
                  </button>
                </div>
              )}
            </div>

          </div>

        </div>
      </div>
    </header>
  );
};


