import React from 'react';
import { ArrowUpRight, BookOpenCheck, GraduationCap, ShieldCheck, Users } from 'lucide-react';

export const LandingPage: React.FC = () => (
  <div className="min-h-screen bg-[#FFF7F0] text-slate-900 font-sans grid place-items-center p-0 sm:p-6">
    <section className="w-full max-w-6xl bg-white sm:rounded-[28px] overflow-hidden grid md:grid-cols-[.9fr_1.1fr] shadow-[0_24px_70px_rgba(154,52,18,.16)] animate-[fadeUp_.55s_ease_both]">
      <aside className="bg-gradient-to-br from-[#9A3412] via-[#EA580C] to-[#FF9A45] text-white p-10 sm:p-14 min-h-[280px] md:min-h-[560px] flex flex-col justify-between">
        <img src="/sipro_logo.svg" alt="SIREDE+" className="w-24 h-24 object-contain bg-white rounded-3xl p-2" />
        <div className="hidden md:grid grid-cols-2 gap-4 w-40" aria-hidden="true">
          {[GraduationCap, Users, BookOpenCheck, ShieldCheck].map((Icon, i) => (
            <span key={i} className="h-16 rounded-2xl bg-white text-[#EA580C] grid place-items-center"><Icon className="w-8 h-8" /></span>
          ))}
        </div>
        <strong>Secretaria &amp; Administração Escolar</strong>
      </aside>
      <main className="p-10 sm:p-16 flex flex-col justify-center">
        <div className="text-6xl sm:text-8xl font-black tracking-tighter text-[#F97316] leading-none">SIREDE<span className="text-[#9A3412]">+</span></div>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-[#7C2D12] leading-tight mt-10 mb-5">SIREDE+ - Sistema de Gestão e Secretaria Escolar</h1>
        <p className="text-lg leading-relaxed text-slate-700">O <strong>SIREDE+</strong> organiza matrículas, turmas, matriz curricular, documentos, transporte e relatórios da secretaria em um só lugar.</p>
        <a href="https://sigeiauth.vercel.app/acesso.html" className="mt-10 self-start inline-flex items-center gap-2 bg-[#C2410C] hover:bg-[#EA580C] text-white font-extrabold tracking-wide px-7 py-4 rounded-xl transition hover:-translate-y-0.5">
          ACESSAR O SISTEMA <ArrowUpRight className="w-5 h-5" />
        </a>
        <small className="mt-14 text-slate-500">O acesso é restrito a servidores autorizados.</small>
      </main>
    </section>
    <style>{`@keyframes fadeUp{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}`}</style>
  </div>
);
