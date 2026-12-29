import React from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpenCheck,
  Bus,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  GraduationCap,
  Landmark,
  LayoutGrid,
  LockKeyhole,
  ShieldCheck,
  FileSearch,
  UserCheck,
  Users,
} from 'lucide-react';

const ACESSO_URL = 'https://sigeiauth.vercel.app/acesso.html?sent=sirede';

const modulos = [
  {
    Icon: Users,
    titulo: 'Matrículas e Enturmação',
    texto:
      'Cadastro de estudantes, matrículas, associação à escola e organização das turmas da rede em um único fluxo de trabalho.',
  },
  {
    Icon: LayoutGrid,
    titulo: 'Programa Curricular',
    texto:
      'Estrutura das disciplinas, cargas horárias e configurações acadêmicas que orientam o ano letivo de cada escola.',
  },
  {
    Icon: ClipboardCheck,
    titulo: 'Aulas e Notas',
    texto:
      'Registro de aulas, chamadas, notas e faltas por turma, disciplina e período, com fechamento organizado por período.',
  },
  {
    Icon: CalendarClock,
    titulo: 'Horários e Aulas',
    texto:
      'Distribuição semanal das aulas e acompanhamento do cumprimento da carga horária prevista para cada turma.',
  },
  {
    Icon: Bus,
    titulo: 'Transporte Escolar',
    texto:
      'Controle do transporte dos estudantes atendidos pela rede, integrado ao cadastro e às informações da secretaria.',
  },
  {
    Icon: BarChart3,
    titulo: 'Relatórios e Documentos',
    texto:
      'Consultas, relatórios e documentos da secretaria gerados a partir dos dados oficiais registrados no sistema.',
  },
];

const passos = [
  {
    numero: '1',
    titulo: 'Acesse o portal SIGEIA',
    texto: 'Clique em “ACESSAR O SISTEMA” para ir ao portal único de acesso dos sistemas da rede.',
  },
  {
    numero: '2',
    titulo: 'Identifique-se com suas credenciais',
    texto: 'No endereço sigeiauth.vercel.app, entre com o seu CPF e a sua senha cadastrados. Confira o endereço antes de digitar: é o único lugar de login.',
  },
  {
    numero: '3',
    titulo: 'Selecione a escola e o portal',
    texto: 'Quem tem vínculo com mais de uma escola ou sistema escolhe onde quer entrar; quem tem um só acesso vai direto.',
  },
];

const compromissos = [
  'Dados escolares centralizados e organizados por rede e por escola',
  'Rotina da secretaria padronizada, do cadastro ao encerramento do ano letivo',
  'Acesso controlado por perfil, somente para servidores autorizados',
];

const BotaoAcesso: React.FC<{ variante?: 'primario' | 'claro'; className?: string }> = ({
  variante = 'primario',
  className = '',
}) => (
  <a
    href={ACESSO_URL}
    className={
      variante === 'primario'
        ? `inline-flex items-center justify-center gap-2 rounded-xl bg-[#0e8a2e] px-7 py-4 text-sm font-extrabold tracking-wide text-white shadow-[0_10px_24px_rgba(154,52,18,0.28)] transition duration-300 hover:-translate-y-0.5 hover:bg-[#0c326f] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#84a9d4] ${className}`
        : `inline-flex items-center justify-center gap-2 rounded-xl bg-white px-7 py-4 text-sm font-extrabold tracking-wide text-[#0c326f] shadow-[0_10px_24px_rgba(124,45,18,0.35)] transition duration-300 hover:-translate-y-0.5 hover:bg-[#eef4fb] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#84a9d4] ${className}`
    }
  >
    ACESSAR O SISTEMA
    <ArrowRight className="h-5 w-5" aria-hidden="true" />
  </a>
);

export const LandingPage: React.FC = () => (
  <div className="min-h-screen bg-[#eef4fb] font-sans text-slate-900 antialiased">
    {/* Barra institucional superior */}
    <div className="bg-[#061a3a] text-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-6 gap-y-1 px-4 py-2 text-center text-xs font-semibold tracking-wide sm:justify-between sm:px-6 sm:text-left lg:px-8">
        <span className="inline-flex items-center gap-2">
          <Landmark className="h-4 w-4 text-[#84a9d4]" aria-hidden="true" />
          SIGEIA+ · Sistema de Gestão Educacional de Integração Administrativa
        </span>
        <span className="hidden items-center gap-2 text-[#dbe7f5] md:inline-flex">
          <LockKeyhole className="h-4 w-4 text-[#84a9d4]" aria-hidden="true" />
          Acesso restrito a servidores autorizados
        </span>
      </div>
    </div>

    {/* Cabeçalho */}
    <header className="sticky top-0 z-40 border-b border-[#b9d0ea] bg-white shadow-[0_2px_12px_rgba(154,52,18,0.08)]">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:flex-nowrap sm:gap-4 sm:px-6 lg:px-8">
        <a href="#inicio" className="flex min-w-0 items-center gap-3 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#84a9d4] rounded-xl">
          <img
            src="/sipro_logo.svg?v=azul-verde-20261229"
            alt="SIREDE"
            className="h-12 w-12 shrink-0 rounded-2xl border border-[#b9d0ea] bg-[#eef4fb] object-contain p-1.5"
          />
          <span className="min-w-0 leading-tight">
            <span className="block text-2xl font-black tracking-tight text-[#12a437]">
              SIREDE
            </span>
            <span className="block text-[11px] font-semibold uppercase leading-snug tracking-wide text-slate-600 sm:text-xs sm:tracking-wider">
              Registro Estudantil e Dados Escolares
            </span>
          </span>
        </a>

        <nav className="hidden items-center gap-8 text-sm font-bold text-slate-700 lg:flex" aria-label="Navegação da página">
          <a href="#sistema" className="transition hover:text-[#0e8a2e] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#84a9d4] rounded-md">
            O sistema
          </a>
          <a href="#modulos" className="transition hover:text-[#0e8a2e] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#84a9d4] rounded-md">
            Módulos
          </a>
          <a href="#acesso" className="transition hover:text-[#0e8a2e] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#84a9d4] rounded-md">
            Como acessar
          </a>
        </nav>

        <BotaoAcesso className="shrink-0 px-3 py-2.5 text-xs sm:px-6 sm:py-3 sm:text-sm" />
      </div>
      <div className="h-1 bg-gradient-to-r from-[#08234d] via-[#12a437] to-[#84a9d4]" aria-hidden="true" />
    </header>

    <main id="inicio">
      {/* Hero */}
      <section id="sistema" className="bg-[#eef4fb]">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:px-8 lg:py-24">
          <div className="animate-[fadeUp_.6s_ease_both]">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#84a9d4] bg-white px-4 py-1.5 text-xs font-extrabold uppercase tracking-widest text-[#0c326f]">
              <GraduationCap className="h-4 w-4" aria-hidden="true" />
              Gestão da rede escolar
            </span>

            <h1 className="mt-6 text-3xl font-black leading-[1.12] sm:text-4xl tracking-tight text-[#061a3a] sm:text-5xl lg:text-6xl">
              SIREDE — Sistema Inteligente de Registro Estudantil e Dados Escolares
            </h1>

            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-slate-700">
              O <strong className="text-[#08234d]">SIREDE</strong> organiza matrículas, turmas, programa
              curricular, avaliações, frequência, horários, transporte e relatórios da secretaria em um
              só lugar, com os dados da rede centralizados e o acesso controlado por perfil.
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-4">
              <BotaoAcesso />
              <a
                href="#modulos"
                className="inline-flex items-center justify-center gap-2 rounded-xl border-2 border-[#0e8a2e] bg-white px-7 py-[14px] text-sm font-extrabold tracking-wide text-[#0c326f] transition duration-300 hover:-translate-y-0.5 hover:bg-[#dbe7f5] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#84a9d4]"
              >
                CONHECER OS MÓDULOS
              </a>
              <a
                href="/validar-documento"
                className="inline-flex items-center justify-center gap-2 rounded-xl border-2 border-[#0c326f] bg-white px-7 py-[14px] text-sm font-extrabold tracking-wide text-[#0c326f] transition duration-300 hover:-translate-y-0.5 hover:bg-[#dbe7f5] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#84a9d4]"
              >
                <FileSearch className="h-5 w-5" aria-hidden="true" />
                CHECAR AUTENTICIDADE DO BOLETIM
              </a>
            </div>

            <ul className="mt-10 space-y-3">
              {compromissos.map((item) => (
                <li key={item} className="flex items-start gap-3 text-[15px] font-medium leading-relaxed text-slate-700">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0e8a2e]" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          {/* Painel institucional */}
          <div
            className="animate-[fadeUp_.6s_ease_both] overflow-hidden rounded-[28px] bg-gradient-to-br from-[#08234d] via-[#0e8a2e] to-[#12a437] text-white shadow-[0_24px_60px_rgba(154,52,18,0.30)]"
            style={{ animationDelay: '120ms' }}
          >
            <div className="p-8 sm:p-10">
              <div className="flex items-center gap-4">
                <img
                  src="/sipro_logo.svg?v=azul-verde-20261229"
                  alt=""
                  aria-hidden="true"
                  className="h-20 w-20 rounded-3xl bg-white object-contain p-2"
                />
                <div className="leading-tight">
                  <p className="text-4xl font-black tracking-tight">
                    SIREDE
                  </p>
                  <p className="mt-1 text-sm font-semibold uppercase tracking-wider text-[#dbe7f5]">
                    Secretaria &amp; Administração
                  </p>
                </div>
              </div>

              <p className="mt-8 text-base leading-relaxed text-[#eef4fb]">
                Portal da secretaria escolar para o acompanhamento completo da rede: do cadastro do
                estudante ao encerramento do ano letivo.
              </p>

              <div className="mt-8 grid grid-cols-2 gap-3">
                {[
                  { Icon: Users, rotulo: 'Matrículas' },
                  { Icon: BookOpenCheck, rotulo: 'Programa Curricular' },
                  { Icon: ClipboardCheck, rotulo: 'Avaliações' },
                  { Icon: Bus, rotulo: 'Transporte' },
                ].map(({ Icon, rotulo }) => (
                  <div
                    key={rotulo}
                    className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3.5 text-[#08234d] transition duration-300 hover:-translate-y-0.5"
                  >
                    <Icon className="h-6 w-6 shrink-0 text-[#0e8a2e]" aria-hidden="true" />
                    <span className="text-sm font-extrabold leading-tight">{rotulo}</span>
                  </div>
                ))}
              </div>

              <div className="mt-8 flex items-start gap-3 rounded-2xl bg-[#061a3a] px-5 py-4">
                <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0 text-[#84a9d4]" aria-hidden="true" />
                <p className="text-sm leading-relaxed text-[#dbe7f5]">
                  Sistema de trabalho da secretaria escolar, usado pela EE Professor Raymundo Candido
                  (INEP 31330647) e por escolas autorizadas. Não é site de banco nem de órgão do governo.
                </p>
              </div>
            </div>
            <div className="h-2 bg-[#061a3a]" aria-hidden="true" />
          </div>
        </div>
      </section>

      {/* Módulos */}
      <section id="modulos" className="border-y border-[#b9d0ea] bg-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#84a9d4] bg-[#eef4fb] px-4 py-1.5 text-xs font-extrabold uppercase tracking-widest text-[#0c326f]">
              <LayoutGrid className="h-4 w-4" aria-hidden="true" />
              Módulos do sistema
            </span>
            <h2 className="mt-5 text-3xl font-black tracking-tight text-[#061a3a] sm:text-4xl">
              Tudo o que a secretaria precisa, em um só sistema
            </h2>
            <p className="mt-4 text-lg leading-relaxed text-slate-600">
              Cada área da rotina escolar tem o seu módulo, trabalhando sobre a mesma base de dados
              da rede e da escola.
            </p>
          </div>

          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {modulos.map(({ Icon, titulo, texto }, i) => (
              <article
                key={titulo}
                className="group animate-[fadeUp_.6s_ease_both] rounded-3xl border border-[#b9d0ea] bg-[#eef4fb] p-7 shadow-[0_8px_24px_rgba(154,52,18,0.08)] transition duration-300 hover:-translate-y-1 hover:border-[#84a9d4] hover:bg-white hover:shadow-[0_16px_36px_rgba(154,52,18,0.16)]"
                style={{ animationDelay: `${i * 80}ms` }}
              >
                <span className="inline-grid h-14 w-14 place-items-center rounded-2xl bg-[#0e8a2e] text-white shadow-[0_8px_18px_rgba(154,52,18,0.30)] transition duration-300 group-hover:bg-[#0c326f]">
                  <Icon className="h-7 w-7" aria-hidden="true" />
                </span>
                <h3 className="mt-5 text-xl font-extrabold text-[#061a3a]">{titulo}</h3>
                <p className="mt-2.5 leading-relaxed text-slate-600">{texto}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Como acessar */}
      <section id="acesso" className="bg-[#eef4fb]">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#84a9d4] bg-white px-4 py-1.5 text-xs font-extrabold uppercase tracking-widest text-[#0c326f]">
              <UserCheck className="h-4 w-4" aria-hidden="true" />
              Como acessar
            </span>
            <h2 className="mt-5 text-3xl font-black tracking-tight text-[#061a3a] sm:text-4xl">
              Acesso pelo portal único SIGEIA
            </h2>
            <p className="mt-4 text-lg leading-relaxed text-slate-600">
              Não há login nesta página e ninguém da escola pede a sua senha por mensagem, ligação ou e-mail.
              O botão de acesso leva ao endereço <strong>sigeiauth.vercel.app</strong> — confira esse endereço
              na barra do navegador antes de digitar CPF e senha. É o único lugar de login do SIGEIA+.
            </p>
          </div>

          <ol className="mt-12 grid gap-6 md:grid-cols-3">
            {passos.map(({ numero, titulo, texto }, i) => (
              <li
                key={numero}
                className="animate-[fadeUp_.6s_ease_both] rounded-3xl border border-[#b9d0ea] bg-white p-7 shadow-[0_8px_24px_rgba(154,52,18,0.08)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_16px_36px_rgba(154,52,18,0.16)]"
                style={{ animationDelay: `${i * 100}ms` }}
              >
                <span className="grid h-12 w-12 place-items-center rounded-full bg-[#12a437] text-xl font-black text-white shadow-[0_8px_18px_rgba(154,52,18,0.30)]">
                  {numero}
                </span>
                <h3 className="mt-5 text-lg font-extrabold text-[#061a3a]">{titulo}</h3>
                <p className="mt-2 leading-relaxed text-slate-600">{texto}</p>
              </li>
            ))}
          </ol>

          <div className="mx-auto mt-10 flex max-w-3xl items-start gap-4 rounded-3xl border border-[#84a9d4] bg-white px-6 py-5 shadow-[0_8px_24px_rgba(154,52,18,0.08)]">
            <ShieldCheck className="mt-0.5 h-7 w-7 shrink-0 text-[#0e8a2e]" aria-hidden="true" />
            <p className="leading-relaxed text-slate-700">
              <strong className="text-[#061a3a]">Esqueceu a sua senha?</strong> Entre em contato com a
              secretaria escolar para redefinir a sua senha. Nunca compartilhe as suas credenciais de
              acesso com outra pessoa.
            </p>
          </div>
        </div>
      </section>

      {/* Chamada final */}
      <section className="bg-gradient-to-r from-[#08234d] via-[#0e8a2e] to-[#12a437]">
        <div className="mx-auto flex max-w-7xl flex-col items-center gap-8 px-4 py-14 text-center sm:px-6 lg:flex-row lg:justify-between lg:px-8 lg:text-left">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-black tracking-tight text-white sm:text-4xl">
              Pronto para entrar no SIREDE?
            </h2>
            <p className="mt-3 text-lg leading-relaxed text-[#dbe7f5]">
              Acesse pelo portal SIGEIA com as suas credenciais de servidor autorizado.
            </p>
          </div>
          <BotaoAcesso variante="claro" className="shrink-0" />
        </div>
      </section>
    </main>

    {/* Rodapé */}
    <footer className="bg-[#061a3a] text-[#dbe7f5]">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex flex-col items-start justify-between gap-8 md:flex-row md:items-center">
          <div className="flex items-center gap-4">
            <img
              src="/sipro_logo.svg?v=azul-verde-20261229"
              alt=""
              aria-hidden="true"
              className="h-14 w-14 rounded-2xl bg-white object-contain p-1.5"
            />
            <div className="leading-tight">
              <p className="text-2xl font-black tracking-tight text-white">
                SIREDE
              </p>
              <p className="mt-0.5 text-sm font-semibold text-[#b9d0ea]">
                Sistema Inteligente de Registro Estudantil e Dados Escolares
              </p>
            </div>
          </div>

          <nav className="flex flex-wrap gap-x-8 gap-y-3 text-sm font-bold" aria-label="Navegação do rodapé">
            <a href="#sistema" className="transition hover:text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-[#84a9d4] rounded-md">
              O sistema
            </a>
            <a href="#modulos" className="transition hover:text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-[#84a9d4] rounded-md">
              Módulos
            </a>
            <a href="#acesso" className="transition hover:text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-[#84a9d4] rounded-md">
              Como acessar
            </a>
            <a href={ACESSO_URL} className="text-[#12a437] transition hover:text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-[#84a9d4] rounded-md">
              Acessar o sistema
            </a>
          </nav>
        </div>
          <nav className="flex flex-wrap gap-x-8 gap-y-3 text-sm font-bold" aria-label="Sistemas SIGEIA+">
            <a href="https://sigeiaplus.vercel.app/" className="transition hover:text-white">SIGEIA+</a>
            <a href="https://sidege.vercel.app/" className="transition hover:text-white">SIDEGE</a>
            <a href="https://sialuno.vercel.app/" className="transition hover:text-white">SIALUNO</a>
          </nav>

        <div className="mt-10 border-t border-[#061a3a] pt-6 text-sm leading-relaxed text-[#b9d0ea]">
          <p>
            SIREDE, sistema de secretaria escolar do SIGEIA+, usado pela EE Professor Raymundo Candido
            (INEP 31330647) e por escolas autorizadas. Uso interno, acesso restrito a servidores autorizados.
            Login somente em sigeiauth.vercel.app.
          </p>
          <p className="mt-1">© {new Date().getFullYear()} SIREDE. Todos os direitos reservados.</p>
        </div>
      </div>
    </footer>

    <style>{`
      html { scroll-behavior: smooth; }
      @keyframes fadeUp {
        from { opacity: 0; transform: translateY(18px); }
        to { opacity: 1; transform: translateY(0); }
      }
      @media (prefers-reduced-motion: reduce) {
        html { scroll-behavior: auto; }
        *, *::before, *::after {
          animation-duration: 0.01ms !important;
          animation-iteration-count: 1 !important;
          transition-duration: 0.01ms !important;
        }
      }
    `}</style>
  </div>
);
