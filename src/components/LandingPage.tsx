import React, { useState } from 'react';
import {
  Shield,
  FileText,
  Users,
  GraduationCap,
  Bus,
  BarChart3,
  ArrowRight,
  Sparkles,
} from 'lucide-react';

interface LandingPageProps {
  onOpenLogin: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onOpenLogin }) => {
  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col font-sans selection:bg-sky-500 selection:text-white">
      {/* Fixed Navigation Bar */}
      <nav className="fixed top-0 left-0 right-0 z-40 bg-slate-900/90 backdrop-blur-md border-b border-slate-800 px-6 sm:px-10 h-16 flex items-center justify-between shadow-lg">
        <a href="#" className="flex items-center space-x-3 text-white font-extrabold tracking-tight">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-sky-600 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-sky-500/20">
            <Shield className="w-5 h-5 text-white" />
          </div>
          <span className="text-lg font-black tracking-wide text-white">SIPRO+</span>
        </a>

        <button
          onClick={onOpenLogin}
          className="px-5 py-2 bg-white hover:bg-slate-100 text-sky-700 font-extrabold text-xs uppercase tracking-wider rounded-xl transition-all shadow-md hover:shadow-lg hover:-translate-y-0.5 active:translate-y-0 cursor-pointer"
        >
          ACESSAR SISTEMA
        </button>
      </nav>

      {/* Hero Section */}
      <section className="relative pt-32 pb-20 px-6 sm:px-12 flex flex-col items-center justify-center text-center overflow-hidden bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950">
        {/* Background glow effects */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-sky-600/15 rounded-full blur-3xl"></div>
          <div className="absolute top-1/3 left-1/3 w-[350px] h-[350px] bg-indigo-600/10 rounded-full blur-2xl"></div>
        </div>

        {/* Badge */}
        <div className="inline-flex items-center space-x-2 bg-emerald-500/10 border border-emerald-500/30 px-4 py-1.5 rounded-full text-emerald-400 text-xs font-black uppercase tracking-widest mb-6 relative z-10 backdrop-blur-xs">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
          <span>Secretaria & Administração Escolar</span>
        </div>

        {/* Title & Subtitle */}
        <h1 className="text-4xl sm:text-6xl md:text-7xl font-black text-white tracking-tight leading-tight max-w-4xl mb-6 relative z-10">
          Gestão escolar <br />
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-sky-400 via-indigo-300 to-emerald-400">
            com alta precisão.
          </span>
        </h1>

        <p className="text-slate-300 text-sm sm:text-base md:text-lg max-w-2xl leading-relaxed mb-10 relative z-10 font-medium">
          Matrículas, documentos, turmas, matriz curricular, transporte escolar e relatórios institucionais — tudo unificado em uma única plataforma.
        </p>

        {/* CTA Button */}
        <div className="relative z-10 flex flex-col sm:flex-row items-center gap-4">
          <button
            onClick={onOpenLogin}
            className="px-8 py-4 bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white rounded-2xl font-black text-sm uppercase tracking-wider shadow-xl shadow-sky-600/25 transition-all hover:scale-105 active:scale-95 flex items-center space-x-3 cursor-pointer group"
          >
            <span>Entrar no Sistema</span>
            <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
          </button>
        </div>
      </section>

      {/* Feature Cards Grid */}
      <section className="py-16 px-6 sm:px-12 max-w-6xl mx-auto w-full relative z-10">
        <div className="text-center mb-12">
          <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
            Recursos Integrados do SIPRO+
          </h2>
          <p className="text-slate-400 text-xs sm:text-sm mt-2 font-medium">
            Tudo o que sua equipe administrativa e pedagógica precisa no dia a dia.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {/* Card 1 */}
          <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl p-6 hover:border-sky-500/50 hover:bg-slate-800 transition-all shadow-lg group">
            <div className="w-12 h-12 rounded-xl bg-sky-500/10 text-sky-400 flex items-center justify-center mb-4 border border-sky-500/20 group-hover:scale-110 transition-transform">
              <GraduationCap className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-white mb-1">Matrículas & Alunos</h3>
            <p className="text-xs text-slate-400 leading-relaxed font-medium">
              Gerencie matrículas, históricos e dados cadastrais completos.
            </p>
          </div>

          {/* Card 2 */}
          <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl p-6 hover:border-emerald-500/50 hover:bg-slate-800 transition-all shadow-lg group">
            <div className="w-12 h-12 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center mb-4 border border-emerald-500/20 group-hover:scale-110 transition-transform">
              <FileText className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-white mb-1">Documentos & Declarações</h3>
            <p className="text-xs text-slate-400 leading-relaxed font-medium">
              Emita declarações de transferência, históricos e fichas com agilidade.
            </p>
          </div>

          {/* Card 3 */}
          <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl p-6 hover:border-indigo-500/50 hover:bg-slate-800 transition-all shadow-lg group">
            <div className="w-12 h-12 rounded-xl bg-indigo-500/10 text-indigo-400 flex items-center justify-center mb-4 border border-indigo-500/20 group-hover:scale-110 transition-transform">
              <Users className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-white mb-1">Turmas & Matriz Curricular</h3>
            <p className="text-xs text-slate-400 leading-relaxed font-medium">
              Organize enturmação, etapas, períodos letivos e diário de classe.
            </p>
          </div>

          {/* Card 4 */}
          <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl p-6 hover:border-amber-500/50 hover:bg-slate-800 transition-all shadow-lg group">
            <div className="w-12 h-12 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center mb-4 border border-amber-500/20 group-hover:scale-110 transition-transform">
              <Bus className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-white mb-1">Transporte Escolar</h3>
            <p className="text-xs text-slate-400 leading-relaxed font-medium">
              Controle rotas, veículos, bairros atendidos e vínculo com alunos.
            </p>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto py-8 border-t border-slate-800 text-center text-xs text-slate-500">
        <p>© {new Date().getFullYear()} SIPRO+ — Sistema de Gestão e Secretaria Escolar.</p>
      </footer>
    </div>
  );
};
