import React, { useEffect, useMemo, useState } from 'react';
import {
  School as SchoolIcon,
  UserCheck,
  Shield,
  Users,
  GraduationCap,
  School,
  AlertCircle,
  Bell,
  ChevronRight,
  Sparkles,
  CheckCircle2,
  FileText,
} from 'lucide-react';
import { School as SchoolType, SiproUser, Student } from '../types/student';
import { fetchTurmasFromSupabase, isSupabaseReady } from '../lib/supabase';
import { fetchPendenciasEncerramentoInicio, PendenciasEncerramentoInicio } from '../lib/pendenciasInicioApi';
import { CarregandoPadrao } from './ui/CarregandoPadrao';
import { fetchAlunosEncerradosComErro } from '../lib/encerradosApi';
import { fetchResumoMatriculas } from '../lib/matriculasApi';
import { anoLetivoSelecionado } from '../lib/anoLetivoFiltro';
import { periodoAnoLetivoSelecionado } from '../lib/anoLetivoFiltro';

interface InicioDashboardProps {
  activeSchool: SchoolType;
  currentUser: SiproUser | null;
  students?: Student[];
  onNavigate: (view: string) => void;
  dadosIniciais?: {
    totalTurmas: number | null;
    pendEnc: PendenciasEncerramentoInicio | null;
  } | null;
}

// Resultado guardado por escola: voltar ao Início não recarrega nem
// repete a tela de carregamento; só busca de novo se trocar de escola.
interface ContagemInicio {
  totalTurmas: number;
  totalAlunos: number;
  matriculasAtivas: number;
  encerrados: Set<string>;
}

const cacheInicio = new Map<string, {
  contagem: ContagemInicio | null;
  pendEnc: PendenciasEncerramentoInicio | null;
}>();

const saudacaoDoHorario = (): string => {
  const hora = new Date().getHours();
  if (hora < 12) return 'Bom dia';
  if (hora < 18) return 'Boa tarde';
  return 'Boa noite';
};

const primeiroNome = (nome?: string): string => {
  const primeiro = (nome || '').trim().split(/\s+/)[0] || '';
  if (!primeiro) return '';
  return primeiro.charAt(0).toUpperCase() + primeiro.slice(1).toLowerCase();
};

export const InicioDashboard: React.FC<InicioDashboardProps> = ({
  activeSchool,
  currentUser,
  students = [],
  onNavigate,
  dadosIniciais = null,
}) => {
  // Conta do ano letivo escolhido no cabeçalho: turmas desse ano,
  // alunos enturmados nelas e matrículas ativas (enturmado e não
  // encerrado) — a mesma conta da tela de Matrículas. Cache por
  // escola + ano: trocar o ano não mistura 2026 com 2027.
  const chaveCache = `${activeSchool.id}|${periodoAnoLetivoSelecionado(activeSchool.id)}`;
  const fonteInicial = cacheInicio.get(chaveCache) ?? null;
  const [contagem, setContagem] = useState<ContagemInicio | null>(fonteInicial?.contagem ?? null);
  const [pendEnc, setPendEnc] = useState<PendenciasEncerramentoInicio | null>(
    fonteInicial?.pendEnc ?? dadosIniciais?.pendEnc ?? null,
  );
  const [pendCarregando, setPendCarregando] = useState(!fonteInicial && !dadosIniciais);
  const [turmasCarregando, setTurmasCarregando] = useState<boolean>(!fonteInicial);

  useEffect(() => {
    const fonte = cacheInicio.get(chaveCache) ?? null;
    if (fonte) {
      setContagem(fonte.contagem);
      setPendEnc(fonte.pendEnc);
      setPendCarregando(false);
      setTurmasCarregando(false);
      return;
    }
    let isMounted = true;
    setPendCarregando(!dadosIniciais);
    setTurmasCarregando(true);
    Promise.all([
      isSupabaseReady()
        ? fetchTurmasFromSupabase(activeSchool.id).catch(() => null)
        : Promise.resolve(null),
      fetchAlunosEncerradosComErro(activeSchool.id, anoLetivoSelecionado(activeSchool.id)).catch(() => null),
      fetchResumoMatriculas(activeSchool.id, anoLetivoSelecionado(activeSchool.id)).catch(() => null),
      dadosIniciais
        ? Promise.resolve(dadosIniciais.pendEnc)
        : fetchPendenciasEncerramentoInicio(activeSchool.id).catch(() => null),
    ]).then(([turmasRes, encRes, resumoRes, pendRes]) => {
      if (!isMounted) return;
      let novaContagem: ContagemInicio | null = null;
      if (turmasRes && !turmasRes.error && encRes && !encRes.error && resumoRes?.data) {
        // Total e ativas vêm da tabela de matrículas, mesma conta da
        // tela de Matrículas; turmas do ano escolhido no cabeçalho.
        novaContagem = {
          totalTurmas: turmasRes.data.length,
          totalAlunos: resumoRes.data.totalAlunos,
          matriculasAtivas: resumoRes.data.matriculasAtivas,
          encerrados: encRes.data,
        };
      }
      const dados = { contagem: novaContagem, pendEnc: pendRes };
      cacheInicio.set(chaveCache, dados);
      setContagem(novaContagem);
      setPendEnc(pendRes);
      setPendCarregando(false);
      setTurmasCarregando(false);
    });
    return () => { isMounted = false; };
  }, [activeSchool.id, chaveCache, dadosIniciais]);

  const totalTurmas = contagem?.totalTurmas ?? null;

  // Contagens reais a partir dos alunos já carregados, só da escola ativa.
  const resumo = useMemo(() => {
    const daEscola = students.filter((s) => s.escolaAtualId === activeSchool.id);
    const encerrados = contagem?.encerrados ?? new Set<string>();
    const pendentes = daEscola.filter((s) => s.situacaoCadastral === 'Pendente' && !encerrados.has(s.id));
    const semEnturmacao = daEscola.filter(
      (s) =>
        s.situacaoCadastral === 'Ativo' && !encerrados.has(s.id) && !s.matricula?.turmaId && !s.matricula?.turma
    );
    // Pendência é aluno pendente OU ativo sem enturmação, sem contar
    // o mesmo aluno duas vezes.
    const comPendencia = new Set([...pendentes, ...semEnturmacao].map((s) => s.id));
    return {
      pendentes: pendentes.length,
      semEnturmacao: semEnturmacao.length,
      totalPendencias: comPendencia.size,
    };
  }, [students, activeSchool.id, contagem]);

  // Encerramento só vira pendência na janela de 7 dias antes do fim
  // do ano letivo; fora dela, turma não encerrada não conta.
  const totalEncerramento = pendEnc?.naJanela
    ? (pendEnc.turmasNaoEncerradas ?? 0) + (pendEnc.aulasPendentes ?? 0) + (pendEnc.recuperacoesPendentes ?? 0)
    : 0;
  const totalPendenciasGeral = resumo.totalPendencias + totalEncerramento;

  const nome = primeiroNome(currentUser?.nome);
  const saudacao = nome ? `${saudacaoDoHorario()}, ${nome}` : saudacaoDoHorario();

  const cardsResumo = [
    {
      titulo: 'Total de Estudantes',
      valor: turmasCarregando ? '...' : contagem ? String(contagem.totalAlunos) : '--',
      icon: Users,
      iconClass: 'bg-sky-100 text-sky-800',
      hoverClass: 'hover:border-sky-300',
      badge: null as string | null,
    },
    {
      titulo: 'Matrículas Ativas',
      valor: turmasCarregando ? '...' : contagem ? String(contagem.matriculasAtivas) : '--',
      icon: GraduationCap,
      iconClass: 'bg-emerald-100 text-emerald-800',
      hoverClass: 'hover:border-emerald-300',
      badge: null,
    },
    {
      titulo: 'Turmas Abertas',
      valor: turmasCarregando ? '...' : totalTurmas === null ? '--' : String(totalTurmas),
      icon: School,
      iconClass: 'bg-indigo-100 text-indigo-800',
      hoverClass: 'hover:border-indigo-300',
      badge: !turmasCarregando && totalTurmas === null ? 'Sem dados' : null,
    },
    {
      titulo: 'Pendências',
      valor: String(totalPendenciasGeral),
      icon: AlertCircle,
      iconClass: 'bg-amber-100 text-amber-800',
      hoverClass: 'hover:border-amber-300',
      badge: null,
    },
    {
      // Avisos ainda não têm fonte de dados: "Em breve" honesto,
      // sem número inventado.
      titulo: 'Avisos do Sistema',
      valor: 'Em breve',
      icon: Bell,
      iconClass: 'bg-purple-100 text-purple-800',
      hoverClass: 'hover:border-purple-300',
      badge: 'Em breve',
    },
  ];

  const linhasEncerramento = pendEnc?.naJanela
    ? [
        ...(pendEnc.turmasNaoEncerradas !== null
          ? [{
              titulo: 'Turmas não encerradas',
              descricao: `${pendEnc.alunosNaoEncerrados ?? 0} estudante(s) ainda sem encerramento, a poucos dias do fim do ano letivo.`,
              quantidade: pendEnc.turmasNaoEncerradas,
              view: 'encerramento-ano-letivo',
            }]
          : []),
        ...(pendEnc.aulasPendentes !== null
          ? [{
              titulo: 'Aulas pendentes',
              descricao: 'Aulas cadastradas ainda não marcadas como dadas.',
              quantidade: pendEnc.aulasPendentes,
              view: 'aulas-dadas',
            }]
          : []),
        ...(pendEnc.recuperacoesPendentes !== null
          ? [{
              titulo: 'Recuperações pendentes',
              descricao: 'Recuperações registradas ainda não concluídas.',
              quantidade: pendEnc.recuperacoesPendentes,
              view: 'encerramento-ano-letivo',
            }]
          : []),
      ]
    : [];

  const linhasPendencias = [
    {
      titulo: 'Estudantes com cadastro pendente',
      descricao: 'Cadastro incompleto esperando conferência.',
      quantidade: resumo.pendentes,
      view: 'pesquisar-aluno',
    },
    {
      titulo: 'Estudantes ativos sem enturmação',
      descricao: 'Ativos ainda fora de turma, aguardando enturmação.',
      quantidade: resumo.semEnturmacao,
      view: 'enturmar',
    },
  ];

  if (turmasCarregando || pendCarregando) {
    return <CarregandoPadrao tela="Início" className="my-6" />;
  }

  return (
    <div className="space-y-4 pb-12 animate-fade-in w-full min-w-0">
      {/* 1. CARD DE BOAS-VINDAS */}
      <div className="relative overflow-hidden bg-gradient-to-br from-sky-900 via-sky-850 to-indigo-950 text-white rounded-3xl p-6 sm:p-8 shadow-xl border border-sky-800/50">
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
                {saudacao}
              </h1>
              <p className="text-sky-200 font-bold text-sm sm:text-base">
                Sistema Inteligente de Registro Estudantil e Dados Escolares
              </p>
              <p className="text-sky-100/80 text-xs sm:text-sm max-w-2xl leading-relaxed">
                Gerencie informações escolares, matrículas, turmas, estudantes e processos administrativos de forma integrada e eficiente.
              </p>
            </div>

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
                <span>Consulta de Estudantes</span>
              </button>
            </div>
          </div>

          {/* User & School Identity Details (sem e-mail: papel e escola) */}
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
                <p className="text-[10px] text-sky-200/80 truncate">
                  {currentUser?.role || 'Secretaria'} • {activeSchool.name}
                </p>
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

      {/* 2. RESUMO COM NÚMEROS REAIS DA ESCOLA ATIVA */}
      <div className="space-y-3">
        <div>
          <h2 className="text-base font-black text-slate-900 tracking-tight flex items-center space-x-2">
            <FileText className="w-4 h-4 text-sky-600" />
            <span>Resumo Operacional da Secretaria</span>
          </h2>
          <p className="text-xs text-slate-500 font-medium">
            Indicadores gerais e quantitativos da unidade escolar
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {cardsResumo.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.titulo}
                className={`bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between ${card.hoverClass} transition-all`}
              >
                <div className="flex items-center justify-between">
                  <div className={`p-2.5 rounded-xl ${card.iconClass}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  {card.badge && (
                    <span className="px-2 py-0.5 text-[10px] font-black uppercase tracking-wider bg-slate-100 text-slate-500 rounded-md">
                      {card.badge}
                    </span>
                  )}
                </div>
                <div className="mt-4">
                  <p className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                    {card.titulo}
                  </p>
                  <p className="text-xl font-black text-slate-900 mt-0.5">{card.valor}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. PENDÊNCIAS REAIS DERIVÁVEIS DOS ALUNOS CARREGADOS */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 rounded-xl bg-amber-100 text-amber-800">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider">
                Pendências
              </h3>
              <p className="text-xs text-slate-500">
                O que precisa de atenção na secretaria desta escola
              </p>
            </div>
          </div>
          <span className="inline-flex items-center px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-extrabold shrink-0">
            {totalPendenciasGeral} no total
          </span>
        </div>

        <div className="p-4 sm:p-6 space-y-3">
          {[...linhasEncerramento, ...linhasPendencias].map((linha) => (
            <button
              key={linha.titulo}
              type="button"
              onClick={() => onNavigate(linha.view)}
              className="w-full text-left flex items-center gap-3 bg-slate-50 hover:bg-orange-50 border border-slate-200 hover:border-orange-300 rounded-2xl p-4 transition-all cursor-pointer"
            >
              <span className="text-2xl font-black text-slate-900 min-w-10 text-center">
                {linha.quantidade}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-black text-slate-900">{linha.titulo}</span>
                <span className="block text-xs font-medium text-slate-600">{linha.descricao}</span>
              </span>
              <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
            </button>
          ))}

          {totalPendenciasGeral === 0 && (
            <p className="flex items-center gap-2 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Nenhuma pendência nesta escola{pendEnc?.naJanela ? '' : ' — encerramento entra na conta a partir de 7 dias antes do fim do ano letivo'}.</span>
            </p>
          )}

          {pendEnc?.aviso && (
            <p className="text-[11px] font-medium text-slate-500 px-1">{pendEnc.aviso}</p>
          )}
          <p className="text-[11px] font-medium text-slate-500 px-1">
            Avisos do sistema e alertas de documentação: <strong>Em breve</strong> — ainda
            não há fonte de dados para essas contagens, por isso nenhum número é mostrado.
          </p>
        </div>
      </div>
    </div>
  );
};
