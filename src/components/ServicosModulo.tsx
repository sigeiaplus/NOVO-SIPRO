import React from 'react';
import {
  ArrowLeft,
  BookOpen,
  BookOpenCheck,
  Building2,
  Bus,
  CalendarCheck2,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Construction,
  FileText,
  GraduationCap,
  Layers3,
  ListChecks,
  NotebookPen,
  Search,
  Settings,
  Users,
} from 'lucide-react';

/**
 * Tela de serviços de um módulo principal.
 *
 * O menu lateral só tem os módulos (Início, Programa Curricular,
 * Estudantes, Pedagógico, Escola e Administrativo). Ao clicar num
 * módulo, abre esta tela com cards clicáveis: ícone, nome e uma
 * linha do que cada um faz. Sem botão dentro do card — o card
 * inteiro clica e navega.
 *
 * Programa Curricular e Pedagógico são módulos separados. Ano
 * letivo e regras é card de entrada do Programa Curricular;
 * Planejamento é card do Pedagógico. Só a navegação mudou; telas,
 * regras, dados e links atuais continuam os mesmos.
 */

interface ServicoCard {
  titulo: string;
  descricao: string;
  view: string;
  icon: React.ComponentType<{ className?: string }>;
  emBreve?: boolean;
}

interface SecaoModulo {
  titulo?: string;
  descricao?: string;
  servicos: ServicoCard[];
}

interface ModuloInfo {
  titulo: string;
  servicos: ServicoCard[];
  secoes?: SecaoModulo[];
}

const ANO_LETIVO_E_REGRAS: ServicoCard[] = [
  {
    titulo: 'Ano Letivo',
    descricao: 'Anos letivos, datas de início e término.',
    view: 'matriz-periodo',
    icon: CalendarDays,
  },
  {
    titulo: 'Períodos',
    descricao: 'Trimestres e demais períodos do ano letivo.',
    view: 'matriz-divisao',
    icon: ListChecks,
  },
  {
    titulo: 'Parâmetros',
    descricao: 'Regras do programa, datas dos períodos, média e frequência mínima.',
    view: 'matriz-parametro',
    icon: ClipboardList,
  },
  {
    titulo: 'Programa Curricular',
    descricao: 'Os programas da escola, organizados por etapa e ano.',
    view: 'matriz-matriz',
    icon: Layers3,
  },
  {
    titulo: 'Componentes Curriculares',
    descricao: 'Disciplinas de cada programa, com carga horária.',
    view: 'matriz-componentes',
    icon: BookOpen,
  },
];

const PROGRAMA_CURRICULAR_DEMAIS: ServicoCard[] = [
  {
    titulo: 'Calendário Escolar',
    descricao: '200 dias letivos, feriados, recessos, reposições e eventos do ano.',
    view: 'matriz-calendario',
    icon: CalendarDays,
  },
  {
    titulo: 'Encerramento geral',
    descricao: 'Situações conferidas, pendências e encerramento do ano.',
    view: 'matriz-ano-letivo',
    icon: CalendarCheck2,
  },
  {
    titulo: 'Renovação',
    descricao: 'Renova matrículas para o ano letivo seguinte, em lote.',
    view: 'matriz-renovacao',
    icon: CalendarCheck2,
  },
];

const PLANEJAMENTO: ServicoCard[] = [
  {
    titulo: 'Habilidades',
    descricao: 'Consulte e crie habilidades por etapa agregada, etapa e componente.',
    view: 'pedagogico-planejamento-habilidades',
    icon: ListChecks,
  },
  {
    titulo: 'Plano de Ensino',
    descricao: 'O que será trabalhado ao longo do ano letivo, por etapa e componente.',
    view: 'pedagogico-planejamento-habilidades',
    icon: BookOpenCheck,
    emBreve: true,
  },
  {
    titulo: 'Plano de Aula',
    descricao: 'As aulas planejadas pelo professor, ligadas às habilidades.',
    view: 'pedagogico-planejamento-habilidades',
    icon: NotebookPen,
    emBreve: true,
  },
];

const PEDAGOGICO_DEMAIS: ServicoCard[] = [
  {
    titulo: 'Turmas',
    descricao: 'Criar e editar turmas do ano letivo escolhido.',
    view: 'pedagogico-turmas',
    icon: Users,
  },
  {
    titulo: 'Atribuir Professores',
    descricao: 'Professor, turma, componente e período do vínculo.',
    view: 'pedagogico-vinculos-professores',
    icon: Users,
  },
  {
    titulo: 'Planejamento',
    descricao: 'Habilidades, plano de ensino e plano de aula.',
    view: 'pedagogico-planejamento-habilidades',
    icon: NotebookPen,
  },
  {
    titulo: 'Documentos',
    descricao: 'Declarações e documentos escolares dos estudantes.',
    view: 'pedagogico-documentos',
    icon: FileText,
  },
  {
    titulo: 'Relatórios',
    descricao: 'Vida escolar, desempenho, frequência e resultados, em construção.',
    view: 'pedagogico-relatorios',
    icon: FileText,
    emBreve: true,
  },
  {
    titulo: 'Distribuição Semanal',
    descricao: 'Quantas aulas de cada disciplina em cada dia.',
    view: 'aulas-distribuicao',
    icon: CalendarDays,
  },
  {
    titulo: 'Fechamento de Período',
    descricao: 'Fecha o período por turma e disciplina.',
    view: 'fechamento-trimestres',
    icon: ClipboardCheck,
  },
];

const ANO_LETIVO_E_REGRAS_ENTRADA: ServicoCard = {
  titulo: 'Ano letivo e regras',
  descricao: 'Ano letivo, períodos, parâmetros, programa curricular e componentes curriculares.',
  view: 'matriz-ano-letivo-regras',
  icon: CalendarDays,
};

export const MODULOS: Record<string, ModuloInfo> = {
  'modulo-matriz': {
    titulo: 'Programa Curricular',
    servicos: [
      ANO_LETIVO_E_REGRAS_ENTRADA,
      ...ANO_LETIVO_E_REGRAS,
      ...PROGRAMA_CURRICULAR_DEMAIS,
    ],
    secoes: [
      {
        servicos: [ANO_LETIVO_E_REGRAS_ENTRADA, ...PROGRAMA_CURRICULAR_DEMAIS],
      },
    ],
  },
  'modulo-pedagogico': {
    titulo: 'Pedagógico',
    servicos: [...PEDAGOGICO_DEMAIS, PLANEJAMENTO[0]],
  },
  'modulo-estudantes': {
    titulo: 'Estudantes',
    servicos: [
      {
        titulo: 'Buscar estudante',
        descricao: 'Ache um estudante com filtro completo, sem listar todos.',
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
        titulo: 'Cadastro Escolar',
        descricao: 'Link público para responsáveis e análise das solicitações.',
        view: 'cadastro-escolar',
        icon: ClipboardList,
      },
      {
        titulo: 'Enturmar',
        descricao: 'Coloque cada estudante na turma certa.',
        view: 'enturmar',
        icon: Users,
      },
      {
        titulo: 'Aulas e Notas',
        descricao: 'Notas e faltas, turma por turma.',
        view: 'avaliacao-frequencia',
        icon: ClipboardCheck,
      },
      {
        titulo: 'Encerramento',
        descricao: 'Fecha o ano do estudante: aprovado, reprovado ou reclassificado.',
        view: 'encerramento-ano-letivo',
        icon: CheckCircle2,
      },
    ],
  },
  'modulo-escola': {
    titulo: 'Escola',
    servicos: [
      {
        titulo: 'Transporte Escolar',
        descricao: 'Rotas, veículos e estudantes que usam o transporte.',
        view: 'transporte-escolar',
        icon: Bus,
      },
    ],
  },
  'modulo-administrativo': {
    titulo: 'Administrativo',
    servicos: [
      {
        titulo: 'Pessoas e Acessos',
        descricao: 'Servidores, cargos, sistema designado e acesso ao SIGEIA numa tela só.',
        view: 'administrativo-pessoas-e-acessos',
        icon: Users,
      },
      {
        titulo: 'Configurações',
        descricao: 'Ajustes gerais do sistema, em construção.',
        view: 'administrativo-configuracoes',
        icon: Settings,
        emBreve: true,
      },
    ],
  },
};

interface ServicosModuloProps {
  modulo: string;
  onNavigate: (view: string) => void;
  onPrefetch?: (view: string) => void;
}

export const ServicosModulo: React.FC<ServicosModuloProps> = ({ modulo, onNavigate, onPrefetch }) => {
  const info = MODULOS[modulo];
  if (!info) return null;

  const secoes: SecaoModulo[] = info.secoes?.length
    ? info.secoes
    : [{ servicos: info.servicos }];

  const renderCard = (servico: ServicoCard) => {
    const Icon = servico.icon;
    const conteudo = (
      <>
        <div className="flex items-start justify-between gap-2">
          <div className="sirede-servico-icone p-3">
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
      </>
    );

    // Card em breve dentro do Planejamento não clica: nada de tela
    // morta. Relatórios continua abrindo a tela honesta de em breve.
    if (servico.emBreve && servico.view === 'pedagogico-planejamento-habilidades'
      && servico.titulo !== 'Habilidades') {
      return (
        <div
          key={servico.titulo}
          aria-disabled="true"
          className="sirede-servico-card text-left bg-white p-5 space-y-3"
        >
          {conteudo}
        </div>
      );
    }

    return (
      <button
        key={`${servico.view}-${servico.titulo}`}
        type="button"
        onClick={() => onNavigate(servico.view)}
        onMouseEnter={() => onPrefetch?.(servico.view)}
        onTouchStart={() => onPrefetch?.(servico.view)}
        onFocus={() => onPrefetch?.(servico.view)}
        className="sirede-servico-card text-left bg-white p-5 cursor-pointer space-y-3"
      >
        {conteudo}
      </button>
    );
  };

  return (
    <div className={`space-y-6 pb-12 sirede-modulo ${modulo}`}>
      <div className="space-y-1">
        <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 flex items-center gap-2">
          <Building2 className="w-6 h-6 text-[#12a437] shrink-0" />
          <span>{info.titulo}</span>
        </h1>
        <p className="text-sm font-semibold text-slate-600">
          Clique em um dos serviços para acessar
        </p>
      </div>

      {secoes.map((secao, indice) => (
        <section key={secao.titulo || `secao-${indice}`} className="sirede-submodulo space-y-3.5">
          {secao.titulo && (
            <div>
              <h2 className="sirede-submodulo-titulo">{secao.titulo}</h2>
              {secao.descricao && (
                <p className="sirede-submodulo-descricao">{secao.descricao}</p>
              )}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {secao.servicos.map(renderCard)}
          </div>
        </section>
      ))}
    </div>
  );
};

interface TelaEmBreveProps {
  titulo: string;
  modulo: string;
  moduloTitulo: string;
  onNavigate: (view: string) => void;
}

/** Tela honesta para serviço que ainda não existe (Relatórios, Configurações). */
export const TelaEmBreve: React.FC<TelaEmBreveProps> = ({ titulo, modulo, moduloTitulo, onNavigate }) => (
  <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-8 sm:p-10 my-6 max-w-2xl mx-auto text-center space-y-4 animate-fade-in">
    <div className="w-16 h-16 bg-[#eef4fb] text-[#0e8a2e] rounded-3xl flex items-center justify-center mx-auto border border-[#b9d0ea]">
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
      onClick={() => onNavigate(modulo)}
      className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#eef4fb] hover:bg-[#dbe7f5] text-[#08234d] font-extrabold text-xs rounded-xl transition-all cursor-pointer"
    >
      <ArrowLeft className="w-4 h-4" />
      <span>Voltar para {moduloTitulo}</span>
    </button>
  </div>
);
