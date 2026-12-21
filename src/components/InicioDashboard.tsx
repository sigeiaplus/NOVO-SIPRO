import React from 'react';
import {
  School as SchoolIcon,
  UserCheck,
  Shield,
  Users,
  GraduationCap,
  School,
  AlertCircle,
  Bell,
  Construction,
  ChevronRight,
  Sparkles,
  CheckCircle2,
  Clock,
  FileText
} from 'lucide-react';
import { School as SchoolType, SiproUser } from '../types/student';

interface InicioDashboardProps {
  activeSchool: SchoolType;
  currentUser: SiproUser | null;
  onNavigate: (view: string) => void;
}

// Prepared interface for future dynamic pendencies/alerts
export interface PendenciaAlertItem {
  id: string;
  categoria: 'Matrícula' | 'Enturmação' | 'Documentação' | 'Frequência' | 'Avaliação' | 'Administrativo';
  titulo: string;
  descricao: string;
  quantidade?: number;
  nivel: 'Urgente' | 'Atenção' | 'Informativo';
  acaoView?: string;
}

export const InicioDashboard: React.FC<InicioDashboardProps> = ({
  activeSchool,
  currentUser,
  onNavigate,
}) => {
  // Prepared structure for future real alerts (currently empty as instructed)
  const pendenciasFuturas: PendenciaAlertItem[] = [];

  return (
    <div className="space-y-6 pb-12 animate-fade-in">
      
      {/* 1. CARD DE BOAS-VINDAS */}
      <div className="relative overflow-hidden bg-gradient-to-br from-sky-900 via-sky-850 to-indigo-950 text-white rounded-3xl p-6 sm:p-8 shadow-xl border border-sky-800/50">
        {/* Subtle decorative background circles */}
        <div className="absolute -right-12 -bottom-12 w-64 h-64 bg-sky-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute right-32 top-0 w-48 h-48 bg-indigo-500/10 rounded-full blur-2xl pointer-events-none" />

        <div className="relative z-10 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-2">
              <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-sky-400/15 border border-sky-300/30 text-sky-200 text-xs font-semibold backdrop-blur-md">
                <Sparkles className="w-3.5 h-3.5 text-sky-300" />
                <span>Página Inicial - SIGEIA+</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                Bem-vindo ao SIGEIA+
              </h1>
              <p className="text-sky-200 font-bold text-sm sm:text-base">
                Sistema Inteligente de Gestão Escolar
              </p>
              <p className="text-sky-100/80 text-xs sm:text-sm max-w-2xl leading-relaxed">
                Gerencie informações escolares, matrículas, turmas, alunos e processos administrativos de forma integrada e eficiente.
              </p>
            </div>

            {/* Quick Actions Shortcuts */}
            <div className="flex flex-wrap gap-2.5 pt-2 md:pt-0">
              <button
                onClick={() => onNavigate('matriculas')}
                className="px-4 py-2.5 bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-xs rounded-xl shadow-md transition-all flex items-center space-x-2 active:scale-98 cursor-pointer"
              >
                <GraduationCap className="w-4 h-4" />
                <span>Gerenciar Matrículas</span>
              </button>

              <button
                onClick={() => onNavigate('pesquisar-aluno')}
                className="px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-xl border border-white/20 backdrop-blur-md transition-all flex items-center space-x-2 active:scale-98 cursor-pointer"
              >
                <Users className="w-4 h-4" />
                <span>Consulta de Alunos</span>
              </button>
            </div>
          </div>

          {/* User & School Identity Details */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-sky-700/40">
            
            <div className="flex items-center space-x-3 bg-sky-950/40 border border-sky-700/50 p-3.5 rounded-2xl backdrop-blur-xs">
              <div className="p-2.5 rounded-xl bg-sky-500/20 text-sky-300">
                <SchoolIcon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-extrabold uppercase text-sky-300 tracking-wider">
                  Escola Logada
                </p>
                <p className="text-xs font-bold text-white truncate" title={activeSchool.name}>
                  {activeSchool.name}
                </p>
                <p className="text-[10px] text-sky-200/80 font-mono">INEP: {activeSchool.codeInep}</p>
              </div>
            </div>

            <div className="flex items-center space-x-3 bg-sky-950/40 border border-sky-700/50 p-3.5 rounded-2xl backdrop-blur-xs">
              <div className="p-2.5 rounded-xl bg-indigo-500/20 text-indigo-300">
                <UserCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-extrabold uppercase text-sky-300 tracking-wider">
                  Usuário Conectado
                </p>
                <p className="text-xs font-bold text-white truncate">
                  {currentUser?.nome || 'Secretaria Escolar'}
                </p>
                <p className="text-[10px] text-sky-200/80">{currentUser?.email || 'secretaria@sigea.gov.br'}</p>
              </div>
            </div>

            <div className="flex items-center space-x-3 bg-sky-950/40 border border-sky-700/50 p-3.5 rounded-2xl backdrop-blur-xs">
              <div className="p-2.5 rounded-xl bg-emerald-500/20 text-emerald-300">
                <Shield className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-extrabold uppercase text-sky-300 tracking-wider">
                  Perfil de Acesso
                </p>
                <p className="text-xs font-bold text-white uppercase tracking-wide">
                  {currentUser?.role || 'Administrador'}
                </p>
                <p className="text-[10px] text-emerald-300 font-semibold flex items-center space-x-1">
                  <CheckCircle2 className="w-3 h-3 inline" />
                  <span>Acesso Total Concedido</span>
                </p>
              </div>
            </div>

          </div>
        </div>
      </div>


      {/* 2. ÁREA DE RESUMO (PREPARAÇÃO FUTURA) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-black text-slate-900 tracking-tight flex items-center space-x-2">
              <FileText className="w-4 h-4 text-sky-600" />
              <span>Resumo Operacional da Secretaria</span>
            </h2>
            <p className="text-xs text-slate-500 font-medium">
              Indicadores gerais e quantitativos da unidade escolar
            </p>
          </div>
          <span className="px-2.5 py-1 text-[11px] font-bold bg-slate-200 text-slate-700 rounded-lg">
            Em estruturação
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          
          {/* Total de alunos */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between hover:border-sky-300 transition-all">
            <div className="flex items-center justify-between">
              <div className="p-2.5 rounded-xl bg-sky-100 text-sky-800">
                <Users className="w-5 h-5" />
              </div>
              <span className="px-2 py-0.5 text-[10px] font-black uppercase tracking-wider bg-slate-100 text-slate-500 rounded-md">
                Em breve
              </span>
            </div>
            <div className="mt-4">
              <p className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                Total de Alunos
              </p>
              <p className="text-xl font-black text-slate-900 mt-0.5">--</p>
            </div>
          </div>

          {/* Matrículas Ativas */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between hover:border-emerald-300 transition-all">
            <div className="flex items-center justify-between">
              <div className="p-2.5 rounded-xl bg-emerald-100 text-emerald-800">
                <GraduationCap className="w-5 h-5" />
              </div>
              <span className="px-2 py-0.5 text-[10px] font-black uppercase tracking-wider bg-slate-100 text-slate-500 rounded-md">
                Em breve
              </span>
            </div>
            <div className="mt-4">
              <p className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                Matrículas Ativas
              </p>
              <p className="text-xl font-black text-slate-900 mt-0.5">--</p>
            </div>
          </div>

          {/* Turmas */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between hover:border-indigo-300 transition-all">
            <div className="flex items-center justify-between">
              <div className="p-2.5 rounded-xl bg-indigo-100 text-indigo-800">
                <School className="w-5 h-5" />
              </div>
              <span className="px-2 py-0.5 text-[10px] font-black uppercase tracking-wider bg-slate-100 text-slate-500 rounded-md">
                Em breve
              </span>
            </div>
            <div className="mt-4">
              <p className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                Turmas Abertas
              </p>
              <p className="text-xl font-black text-slate-900 mt-0.5">--</p>
            </div>
          </div>

          {/* Pendências */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between hover:border-amber-300 transition-all">
            <div className="flex items-center justify-between">
              <div className="p-2.5 rounded-xl bg-amber-100 text-amber-800">
                <AlertCircle className="w-5 h-5" />
              </div>
              <span className="px-2 py-0.5 text-[10px] font-black uppercase tracking-wider bg-slate-100 text-slate-500 rounded-md">
                Em breve
              </span>
            </div>
            <div className="mt-4">
              <p className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                Pendências
              </p>
              <p className="text-xl font-black text-slate-900 mt-0.5">--</p>
            </div>
          </div>

          {/* Avisos */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between hover:border-purple-300 transition-all">
            <div className="flex items-center justify-between">
              <div className="p-2.5 rounded-xl bg-purple-100 text-purple-800">
                <Bell className="w-5 h-5" />
              </div>
              <span className="px-2 py-0.5 text-[10px] font-black uppercase tracking-wider bg-slate-100 text-slate-500 rounded-md">
                Em breve
              </span>
            </div>
            <div className="mt-4">
              <p className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                Avisos do Sistema
              </p>
              <p className="text-xl font-black text-slate-900 mt-0.5">--</p>
            </div>
          </div>

        </div>
      </div>


      {/* 3. MÓDULO DE PENDÊNCIAS */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 rounded-xl bg-amber-100 text-amber-800">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                PENDÊNCIAS
              </h3>
              <p className="text-xs text-slate-500">
                Central de alertas, inconsistências e notificações da secretaria escolar
              </p>
            </div>
          </div>

          <span className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-extrabold">
            <Clock className="w-3.5 h-3.5" />
            <span>Módulo em Preparação</span>
          </span>
        </div>

        <div className="p-8 text-center space-y-4 max-w-xl mx-auto">
          <div className="w-16 h-16 bg-amber-50 text-amber-600 rounded-3xl flex items-center justify-center mx-auto border border-amber-200/80 shadow-xs">
            <Construction className="w-8 h-8 animate-pulse" />
          </div>

          <div className="space-y-2">
            <p className="text-lg font-black text-slate-800 tracking-tight">
              🚧 Em breve...
            </p>
            <p className="text-xs text-slate-600 leading-relaxed font-medium">
              Este espaço será utilizado para acompanhar pendências, alertas e ações necessárias dentro da gestão escolar.
            </p>
          </div>

          <div className="pt-2 text-left bg-slate-50 border border-slate-200/80 rounded-2xl p-4 text-xs space-y-2 text-slate-600">
            <p className="font-extrabold text-slate-800 text-[11px] uppercase tracking-wider">
              Recursos de Acompanhamento Planejados:
            </p>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
              <li className="flex items-center space-x-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-500"></span>
                <span>Alertas de matrículas pendentes</span>
              </li>
              <li className="flex items-center space-x-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                <span>Alunos sem enturmação</span>
              </li>
              <li className="flex items-center space-x-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-indigo-500"></span>
                <span>Documentações a homologar</span>
              </li>
              <li className="flex items-center space-x-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                <span>Frequências e pautas do diário</span>
              </li>
            </ul>
          </div>
        </div>
      </div>

    </div>
  );
};
