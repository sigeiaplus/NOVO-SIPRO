import React from 'react';
import {
  ArrowLeft,
  BookOpen,
  BookOpenCheck,
  Building2,
  Bus,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Construction,
  FileText,
  GraduationCap,
  Layers3,
  ListChecks,
  Network,
  Search,
  Settings,
  Users,
} from 'lucide-react';

/**
 * Tela de serviços de um módulo principal.
 *
 * O menu lateral só tem os módulos (Início, Matriz Curricular, Alunos,
 * Aulas, Escola e Secretaria). Ao clicar num módulo, abre esta tela com
 * cards clicáveis: ícone, nome e uma linha do que cada um faz. Sem botão dentro do
 * card — o card inteiro clica e navega.
 */

interface ServicoCard {
  titulo: string;
  descricao: string;
  view: string;
  icon: React.ComponentType<{ className?: string }>;
  emBreve?: boolean;
}

interface ModuloInfo {
  titulo: string;
  servicos: ServicoCard[];
}

export const MODULOS: Record<string, ModuloInfo> = {
  'modulo-matriz': {
    titulo: 'Matriz Curricular',
    servicos: [
      {
        titulo: 'Matriz Curricular',
        descricao: 'As matrizes da escola, organizadas por etapa e ano.',
        view: 'matriz-matriz',
        icon: Layers3,
      },
      {
        titulo: 'Componentes (Grade)',
        descricao: 'Disciplinas de cada matriz, com carga horária.',
        view: 'matriz-componentes',
        icon: BookOpen,
      },
      {
        titulo: 'Parâmetros',
        descricao: 'Regras da matriz: média, frequência mínima e afins.',
        view: 'matriz-parametro',
        icon: ClipboardList,
      },
      {
        titulo: 'Divisões',
        descricao: 'Trimestres e demais divisões do ano letivo.',
        view: 'matriz-divisao',
        icon: ListChecks,
      },
      {
        titulo: 'Período Letivo',
        descricao: 'Anos letivos, datas de início e término.',
        view: 'matriz-periodo',
        icon: CalendarDays,
      },
    ],
  },
  'modulo-alunos': {
    titulo: 'Alunos',
    servicos: [
      {
        titulo: 'Pesquisar Aluno',
        descricao: 'Ache um aluno pelo nome ou matrícula.',
        view: 'pesquisar-aluno',
        icon: Search,
      },
      {
        titulo: 'Matrículas',
        descricao: 'Entrada, saída e situação de cada matrícula.',
        view: 'matriculas',
        icon: GraduationCap,
      },
      {
        titulo: 'Enturmar',
        descricao: 'Coloque cada aluno na turma certa.',
        view: 'enturmar',
        icon: Users,
      },
      {
        titulo: 'Avaliação e Frequência',
        descricao: 'Notas e faltas, turma por turma.',
        view: 'avaliacao-frequencia',
        icon: ClipboardCheck,
      },
      {
        titulo: 'Encerramento',
        descricao: 'Fecha o ano do aluno: aprovado, reprovado ou reclassificado.',
        view: 'encerramento-ano-letivo',
        icon: CheckCircle2,
      },
    ],
  },
  'modulo-aulas': {
    titulo: 'Aulas',
    servicos: [
      {
        titulo: 'Distribuição Semanal',
        descricao: 'Quantas aulas de cada disciplina em cada dia.',
        view: 'aulas-distribuicao',
        icon: CalendarDays,
      },
      {
        titulo: 'Lançamento de Aulas',
        descricao: 'Gere as aulas do período pela distribuição.',
        view: 'aulas-lancamento',
        icon: BookOpenCheck,
      },
      {
        titulo: 'Aulas Dadas',
        descricao: 'Marque o que foi lecionado e registre a chamada.',
        view: 'aulas-dadas',
        icon: Clock,
      },
    ],
  },
  'modulo-escola': {
    titulo: 'Escola',
    servicos: [
      {
        titulo: 'Transporte Escolar',
        descricao: 'Rotas, veículos e alunos que usam o transporte.',
        view: 'transporte-escolar',
        icon: Bus,
      },
    ],
  },
  'modulo-secretaria': {
    titulo: 'Secretaria',
    servicos: [
      {
        titulo: 'Fechamento de Divisão',
        descricao: 'Fecha trimestre por turma e disciplina.',
        view: 'fechamento-trimestres',
        icon: ClipboardCheck,
      },
      {
        titulo: 'Redes e Configurações',
        descricao: 'Rede de ensino da escola e regras do ano.',
        view: 'redes-configuracoes',
        icon: Network,
      },
      {
        titulo: 'Relatórios',
        descricao: 'Documentos e listas da secretaria, em construção.',
        view: 'relatorios',
        icon: FileText,
        emBreve: true,
      },
      {
        titulo: 'Configurações',
        descricao: 'Ajustes gerais do sistema, em construção.',
        view: 'configuracoes',
        icon: Settings,
        emBreve: true,
      },
    ],
  },
};

interface ServicosModuloProps {
  modulo: string;
  onNavigate: (view: string) => void;
}

export const ServicosModulo: React.FC<ServicosModuloProps> = ({ modulo, onNavigate }) => {
  const info = MODULOS[modulo];
  if (!info) return null;

  return (
    <div className="space-y-5 pb-12 animate-fade-in">
      <div className="space-y-1">
        <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 flex items-center gap-2">
          <Building2 className="w-6 h-6 text-[#12a437] shrink-0" />
          <span>{info.titulo}</span>
        </h1>
        <p className="text-sm font-semibold text-slate-600">
          Clique em um dos serviços para acessar
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {info.servicos.map((servico) => {
          const Icon = servico.icon;
          return (
            <button
              key={servico.view}
              type="button"
              onClick={() => onNavigate(servico.view)}
              className="text-left bg-white p-5 rounded-2xl border border-slate-200 shadow-xs hover:border-orange-300 hover:bg-orange-50/60 active:scale-[0.99] transition-all cursor-pointer space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="p-3 rounded-2xl bg-orange-100 text-[#0c326f]">
                  <Icon className="w-6 h-6" />
                </div>
                {servico.emBreve && (
                  <span className="px-2 py-0.5 text-[10px] font-black uppercase tracking-wider bg-slate-100 text-slate-500 rounded-md">
                    Em breve
                  </span>
                )}
              </div>
              <div className="space-y-1">
                <p className="text-sm font-black text-slate-900">{servico.titulo}</p>
                <p className="text-xs font-medium text-slate-500 leading-relaxed">{servico.descricao}</p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface TelaEmBreveProps {
  titulo: string;
  onNavigate: (view: string) => void;
}

/** Tela honesta para serviço que ainda não existe (Relatórios, Configurações). */
export const TelaEmBreve: React.FC<TelaEmBreveProps> = ({ titulo, onNavigate }) => (
  <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-8 sm:p-10 my-6 max-w-2xl mx-auto text-center space-y-4 animate-fade-in">
    <div className="w-16 h-16 bg-orange-50 text-[#0e8a2e] rounded-3xl flex items-center justify-center mx-auto border border-orange-200/80">
      <Construction className="w-8 h-8" />
    </div>
    <div className="space-y-2">
      <h1 className="text-lg font-black text-slate-900 tracking-tight">{titulo}</h1>
      <p className="text-sm font-black text-slate-700">Em breve...</p>
      <p className="text-xs text-slate-600 leading-relaxed font-medium max-w-md mx-auto">
        Este serviço ainda está sendo construído e não tem tela pronta. Assim que
        ficar pronto, ele aparece aqui.
      </p>
    </div>
    <button
      type="button"
      onClick={() => onNavigate('modulo-secretaria')}
      className="inline-flex items-center gap-2 px-4 py-2.5 bg-orange-100 hover:bg-orange-200 text-[#08234d] font-extrabold text-xs rounded-xl transition-all cursor-pointer"
    >
      <ArrowLeft className="w-4 h-4" />
      <span>Voltar para Secretaria</span>
    </button>
  </div>
);
