import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type { School } from '../../types/student';
import type { MatrizCurricular } from '../../types/matrizCurricular';
import { fetchMatrizesCurriculares } from '../../lib/matrizCurricularApi';
import {
  fetchEnderecoEscola, fetchProgramaCurricularDetalhes, fetchTurmasPedagogico,
  nomeGeradoTurma, proximaOrdemTurma, salvarTurmaPedagogico, turmaVazia,
  type ProgramaCurricularDetalhes, type TurmaPedagogico,
} from '../../lib/turmasPedagogicoApi';
import { confirmarAcao, iniciarProcessando, mostrarToast, pararProcessando } from '../../lib/toastGlobal';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';

interface Props {
  activeSchool: School;
  anoLetivoPeriodoId?: string;
  anoLetivo?: number;
  anoLetivoSituacao?: string;
  onShowToast?: (m: string, tipo?: string) => void;
}

const campo =
  'min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-[#0C326F] disabled:bg-slate-100 disabled:text-slate-500';
const rotulo = 'mb-1 block text-[11px] font-black uppercase tracking-wide text-slate-600';
const cartao = 'rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5';

const ETAPAS: Record<string, string[]> = {
  'Educação Infantil': ['Creche (0 a 3 anos)', 'Pré-escola (4 e 5 anos)', 'Unificada (0 a 5 anos)'],
  'Ensino Fundamental': ['1º ano', '2º ano', '3º ano', '4º ano', '5º ano', '6º ano', '7º ano', '8º ano', '9º ano'],
  'Multi e correção de fluxo (Ensino Fundamental)': [
    'Educação Infantil e Ensino Fundamental – multietapa',
    'Ensino Fundamental – multi',
    'Ensino Fundamental – correção de fluxo',
  ],
  'Ensino Médio': ['1ª série', '2ª série', '3ª série', '4ª série', 'Não seriada'],
  'Ensino Médio – Normal/Magistério': ['1ª série', '2ª série', '3ª série', '4ª série'],
  'Educação de Jovens e Adultos': [
    'Ensino Fundamental – anos iniciais (1º segmento)',
    'Ensino Fundamental – anos finais (2º segmento)',
    'Ensino Fundamental – anos iniciais e anos finais (EJA Multietapas)',
    'Ensino Médio (3º segmento)',
    'Curso FIC integrado na modalidade EJA – nível fundamental',
    'Curso FIC integrado na modalidade EJA – nível médio',
    'Curso técnico integrado na modalidade EJA',
  ],
  'Curso Técnico e Qualificação Profissional': [
    'Curso técnico – concomitante',
    'Curso técnico – subsequente',
    'Curso técnico – misto',
    'Qualificação profissional (Curso FIC) – concomitante',
    'Qualificação profissional (Curso FIC) – não vinculada',
  ],
};

const TIPOS_TURMA = [
  'Curricular (etapa de ensino)',
  'Curricular (etapa de ensino) com Atividade Complementar',
  'Atividade Complementar',
  'Atendimento Educacional Especializado (AEE)',
];

const BNCC: { area: string; itens: [number, string][] }[] = [
  { area: 'Linguagens', itens: [[10, 'Arte'], [11, 'Educação Física'], [23, 'Libras'], [8, 'Língua/Literatura Estrangeira – Espanhol'], [30, 'Língua/Literatura Estrangeira – Francês'], [7, 'Língua/Literatura Estrangeira – Inglês'], [9, 'Língua/Literatura Estrangeira – outra'], [27, 'Língua Indígena'], [6, 'Língua/Literatura Portuguesa'], [31, 'Língua Portuguesa como Segunda Língua']] },
  { area: 'Matemática', itens: [[3, 'Matemática']] },
  { area: 'Ciências da Natureza', itens: [[4, 'Biologia'], [5, 'Ciências'], [2, 'Física'], [1, 'Química']] },
  { area: 'Ciências Humanas e Sociais', itens: [[28, 'Estudos Sociais'], [14, 'Filosofia'], [13, 'Geografia'], [12, 'História'], [29, 'Sociologia']] },
  { area: 'Outras áreas', itens: [[25, 'Áreas do conhecimento pedagógicas'], [17, 'Áreas do conhecimento profissionalizantes'], [26, 'Ensino religioso'], [32, 'Estágio curricular supervisionado'], [16, 'Informática/Computação'], [33, 'Projeto de vida'], [99, 'Outras áreas do conhecimento']] },
];

const DIAS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
const TURNOS = ['Manhã', 'Tarde', 'Noite', 'Integral', 'Vespertino', 'Matutino'];
const TIPOS_ENSINO: [string, string][] = [
  ['REG', 'Regular'], ['EJA', 'EJA'], ['ESP', 'Educação Especial'], ['BIL', 'Bilíngue de Surdos'],
  ['ALT', 'Formação por Alternância'], ['TEC', 'Curso Técnico'], ['QUA', 'Qualificação Profissional'],
  ['AC', 'Atividade Complementar'], ['AEE', 'AEE'],
];

function siglaEtapa(etapaAgregada: string, etapaEnsino: string): string {
  if (etapaAgregada === 'Educação Infantil') return 'EI';
  if (etapaAgregada === 'Ensino Fundamental') {
    const ano = Number(etapaEnsino.match(/\d+/)?.[0] || 0);
    return ano >= 6 ? 'EF AF' : 'EF AI';
  }
  if (etapaAgregada.startsWith('Multi')) return 'EF MULTI';
  if (etapaAgregada === 'Ensino Médio') return 'EM';
  if (etapaAgregada.includes('Normal')) return 'EM NORM';
  if (etapaAgregada.includes('Jovens')) return 'EJA';
  if (etapaAgregada.includes('Técnico')) return 'TEC';
  return 'EF AF';
}

function serieDaEtapa(etapaEnsino: string): string {
  const m = etapaEnsino.match(/(\d+)[ºª]/);
  if (m) return `${m[1]}º`;
  if (/creche/i.test(etapaEnsino)) return 'CRE';
  if (/pré-escola/i.test(etapaEnsino)) return 'PRE';
  if (/unificada/i.test(etapaEnsino)) return 'UNI';
  if (/não seriada/i.test(etapaEnsino)) return 'NS';
  return '';
}

const minutos = (inicio: string, fim: string) => {
  const [hi, mi] = inicio.split(':').map(Number);
  const [hf, mf] = fim.split(':').map(Number);
  if ([hi, mi, hf, mf].some((n) => Number.isNaN(n))) return 0;
  return Math.max(0, hf * 60 + mf - (hi * 60 + mi));
};
const horas = (totalMinutos: number) =>
  `${String(Math.floor(totalMinutos / 60)).padStart(2, '0')}:${String(totalMinutos % 60).padStart(2, '0')}`;
const dataBr = (iso?: string) => {
  if (!iso) return '';
  const [a, m, d] = iso.slice(0, 10).split('-');
  return d && m && a ? `${d}/${m}/${a}` : iso;
};

export const TurmasPedagogico: React.FC<Props> = ({
  activeSchool, anoLetivoPeriodoId = '', anoLetivo, anoLetivoSituacao,
}) => {
  const encerrado = anoLetivoSituacao === 'Encerrado';
  const [carregando, setCarregando] = useState(true);
  const [turmas, setTurmas] = useState<TurmaPedagogico[]>([]);
  const [programas, setProgramas] = useState<MatrizCurricular[]>([]);
  const [busca, setBusca] = useState('');
  const [form, setForm] = useState<TurmaPedagogico | null>(null);
  const [inicial, setInicial] = useState('');
  const [aba, setAba] = useState(0);
  const [detalhes, setDetalhes] = useState<ProgramaCurricularDetalhes | null>(null);
  const [atividade, setAtividade] = useState({ area: '', subarea: '', codigo: '', nome: '' });
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    setCarregando(true);
    const [t, p] = await Promise.all([
      fetchTurmasPedagogico(activeSchool.id, anoLetivoPeriodoId),
      fetchMatrizesCurriculares(activeSchool.id, anoLetivoPeriodoId || undefined),
    ]);
    setTurmas(t.data);
    setProgramas(p.data);
    if (t.error) mostrarToast(t.error, 'error');
    if (p.error) mostrarToast(p.error, 'error');
    setCarregando(false);
  }, [activeSchool.id, anoLetivoPeriodoId]);

  useEffect(() => { void carregar(); }, [carregar]);

  const baseNomeCompleta = !!form
    && !!form.etapaSigla.trim()
    && !!form.tipoEnsinoSigla.trim()
    && !!form.serieSigla.trim()
    && !!form.turno;
  const sugestaoOrdem = useMemo(
    () => (form && baseNomeCompleta ? proximaOrdemTurma(turmas, form) : ''),
    [form, turmas, baseNomeCompleta],
  );
  const nomeGerado = form ? nomeGeradoTurma(form) : '';
  const cargaSemanal = useMemo(
    () => (form?.horarios ?? []).reduce((soma, h) => soma + minutos(h.inicio, h.fim), 0),
    [form],
  );
  const alterado = !!form && JSON.stringify({ ...form, nome: nomeGerado, cargaSemanalMinutos: cargaSemanal }) !== inicial;

  const abrir = async (turma?: TurmaPedagogico) => {
    const base = turma
      ? { ...turma, endereco: { ...turma.endereco }, horarios: turma.horarios.map((h) => ({ ...h })) }
      : turmaVazia(activeSchool.id, anoLetivoPeriodoId);
    if (!turma) base.endereco = await fetchEnderecoEscola(activeSchool.id);
    if (turma) {
      // Turma antiga sem as siglas novas: completa só para editar, sem
      // inventar etapa/série/tipo/turno numa turma nova.
      if (!base.etapaAgregada) base.etapaAgregada = 'Ensino Fundamental';
      if (!base.etapaEnsino) base.etapaEnsino = '8º ano';
      base.serieSigla = base.serieSigla || serieDaEtapa(base.etapaEnsino);
      base.etapaSigla = base.etapaSigla || siglaEtapa(base.etapaAgregada, base.etapaEnsino);
      base.tipoEnsinoSigla = base.tipoEnsinoSigla || 'REG';
      base.turno = base.turno || 'Noite';
      if (!base.ordemTurma) {
        const partes = base.nome.trim().split(/\s+/);
        base.ordemTurma = partes.length > 1 ? partes[partes.length - 1] : '';
      }
    }
    setForm(base);
    setInicial(JSON.stringify({
      ...base,
      nome: nomeGeradoTurma(base),
      cargaSemanalMinutos: base.horarios.reduce((s, h) => s + minutos(h.inicio, h.fim), 0),
    }));
    setAba(0);
    setDetalhes(null);
    if (base.programaCurricularId) {
      const programa = programas.find((p) => p.id === base.programaCurricularId);
      const res = await fetchProgramaCurricularDetalhes(base.programaCurricularId, programa?.parametroId || '');
      setDetalhes(res.data);
    }
  };

  const mudar = (patch: Partial<TurmaPedagogico>) =>
    setForm((atual) => (atual ? { ...atual, ...patch } : atual));

  const mudarEtapa = (etapaAgregada: string, etapaEnsino: string) =>
    mudar({
      etapaAgregada,
      etapaEnsino,
      serieSigla: serieDaEtapa(etapaEnsino),
      etapaSigla: siglaEtapa(etapaAgregada, etapaEnsino),
      nivel: etapaAgregada.toLocaleUpperCase('pt-BR'),
      anoSerie: etapaEnsino.toLocaleUpperCase('pt-BR'),
    });

  const selecionarPrograma = async (programaId: string) => {
    mudar({ programaCurricularId: programaId });
    setDetalhes(null);
    if (!programaId) return;
    const programa = programas.find((p) => p.id === programaId);
    const res = await fetchProgramaCurricularDetalhes(programaId, programa?.parametroId || '');
    if (res.error) mostrarToast(res.error, 'error');
    setDetalhes(res.data);
  };

  const alternarDia = (dia: number) => {
    if (!form) return;
    const marcado = form.diasSemana.includes(dia);
    const diasSemana = marcado
      ? form.diasSemana.filter((d) => d !== dia)
      : [...form.diasSemana, dia].sort();
    let horarios = form.horarios.filter((h) => diasSemana.includes(h.dia));
    if (!marcado) {
      const referencia = form.mesmoHorario ? form.horarios[0] : undefined;
      horarios = [...horarios, { dia, inicio: referencia?.inicio || '08:00', fim: referencia?.fim || '12:00' }]
        .sort((a, b) => a.dia - b.dia);
    }
    mudar({ diasSemana, horarios });
  };

  const mudarHorario = (dia: number, campoHorario: 'inicio' | 'fim', valor: string) => {
    if (!form) return;
    mudar({
      horarios: form.horarios.map((h) =>
        form.mesmoHorario || h.dia === dia ? { ...h, [campoHorario]: valor } : h),
    });
  };

  const validar = (): string | null => {
    if (!form) return 'Turma não aberta.';
    if (encerrado) return `Ano letivo ${anoLetivo ?? ''} encerrado: somente consulta.`;
    if (!anoLetivoPeriodoId) return 'Escolha o Ano letivo no cabeçalho antes de criar a turma.';
    if (!form.serieSigla.trim() || !form.etapaSigla.trim() || !form.tipoEnsinoSigla.trim() || !form.turno) {
      return 'Informe etapa, tipo de ensino, série e turno para desbloquear a ordem da turma.';
    }
    if (!form.ordemTurma.trim()) return 'Informe a ordem da turma: 1, 2, A, B ou outro texto curto.';
    if (form.ordemTurma.trim().length > 20) return 'A ordem da turma precisa ser um texto curto.';
    if (turmas.some((t) => t.id !== form.id && t.nome.trim().toLocaleUpperCase('pt-BR') === nomeGerado)) {
      return `Já existe a turma ${nomeGerado} neste ano letivo.`;
    }
    if (form.diasSemana.length === 0) return 'Selecione ao menos um dia da semana.';
    if (form.horarios.some((h) => !h.inicio || !h.fim || minutos(h.inicio, h.fim) <= 0)) {
      return 'Confira o horário de funcionamento: o fim precisa ser depois do início.';
    }
    const curricular = form.tipoTurma.startsWith('Curricular');
    if (curricular && (!form.etapaAgregada || !form.etapaEnsino)) return 'Informe a etapa de ensino.';
    if (curricular && form.etapaAgregada !== 'Educação Infantil' && !form.formaOrganizacao) {
      return 'Informe a forma de organização da turma.';
    }
    if ((form.tipoTurma.includes('Atividade Complementar') || form.tipoTurma === 'Atividade Complementar')
      && form.atividadesComplementares.length === 0) {
      return 'Adicione ao menos um tipo de atividade complementar.';
    }
    if (form.atividadesComplementares.length > 6) return 'São no máximo 6 tipos de atividade complementar.';
    const precisaEixo = /FIC integrado|Qualificação profissional/i.test(form.etapaEnsino)
      || form.itinerarioTipoCurso === 'Qualificação profissional técnica';
    if (precisaEixo && (!form.eixoCodigo.trim() || !form.eixoNome.trim())) {
      return 'Informe código e nome do eixo tecnológico.';
    }
    const precisaCurso = /Curso técnico/i.test(form.etapaEnsino)
      || form.itinerarioTipoCurso === 'Curso técnico';
    if (precisaCurso && (!form.cursoTecnicoCodigo.trim() || !form.cursoTecnicoNome.trim())) {
      return 'Informe código e nome do curso técnico.';
    }
    if (/Ensino Médio/.test(form.etapaAgregada) && form.organizacaoCurricular.length === 0) {
      return 'Informe a organização curricular do Ensino Médio.';
    }
    if (form.organizacaoCurricular.includes('Itinerário Formativo de Aprofundamento (IFA)')
      && form.itinerarioAreas.length === 0) {
      return 'Informe a área do itinerário formativo de aprofundamento.';
    }
    if (form.organizacaoCurricular.includes('Itinerário de Formação Técnica e Profissional (IFTP)')
      && !form.itinerarioTipoCurso) {
      return 'Informe o tipo do curso do itinerário técnico e profissional.';
    }
    const bnccObrigatorio = curricular && form.etapaAgregada !== 'Educação Infantil';
    if (bnccObrigatorio && form.componentesBncc.length === 0) {
      return 'Selecione ao menos um componente curricular BNCC.';
    }
    if (form.enderecoTipo === 'outro' && (!form.endereco.logradouro.trim() || !form.endereco.municipio.trim())) {
      return 'Informe o endereço da turma ou use o endereço da escola.';
    }
    return null;
  };

  const salvar = async () => {
    if (!form || salvando) return;
    const erro = validar();
    if (erro) { mostrarToast(erro, 'warning'); return; }
    const resposta = await confirmarAcao({
      mensagem: form.id ? `Salvar as alterações da turma ${nomeGerado}?` : `Criar a turma ${nomeGerado}?`,
      detalhes: [
        `Ano letivo: ${anoLetivo ?? ''}`,
        `Tipo: ${form.tipoTurma}`,
        `Carga horária semanal: ${horas(cargaSemanal)}`,
      ],
      rotuloConfirmar: 'Confirmar e salvar',
    });
    if (!resposta.confirmado) return;
    setSalvando(true);
    iniciarProcessando();
    const res = await salvarTurmaPedagogico({
      ...form,
      nome: nomeGerado,
      ordemTurma: form.ordemTurma.trim().toLocaleUpperCase('pt-BR'),
      cargaSemanalMinutos: cargaSemanal,
      periodoLetivoId: anoLetivoPeriodoId,
      escolaId: activeSchool.id,
    });
    pararProcessando();
    setSalvando(false);
    if (!res.success) { mostrarToast(res.error || 'Erro ao salvar a turma.', 'error'); return; }
    mostrarToast(form.id ? `Turma ${nomeGerado} atualizada.` : `Turma ${nomeGerado} criada.`, 'success');
    setForm(null);
    await carregar();
  };

  const filtradas = turmas.filter((t) =>
    `${t.nome} ${t.etapaEnsino} ${t.turno} ${t.tipoTurma}`.toLocaleLowerCase('pt-BR')
      .includes(busca.trim().toLocaleLowerCase('pt-BR')));

  if (carregando) return <CarregandoPadrao tela="Turmas" className="my-6" />;

  if (!form) {
    return (
      <div className="space-y-4 pb-24">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-black tracking-tight text-slate-900">Turmas</h1>
            <p className="text-xs font-semibold text-slate-600">
              Ano letivo {anoLetivo ?? ''}{encerrado ? ' · Encerrado, somente consulta' : ''} · {turmas.length} turma(s)
            </p>
          </div>
          <button type="button" disabled={encerrado} onClick={() => void abrir()}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#12A437] px-4 text-xs font-extrabold text-white disabled:bg-slate-300">
            <Plus className="h-4 w-4" /> Nova turma
          </button>
        </div>
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar turma, etapa ou turno"
            className={`${campo} pl-9`} />
        </label>
        {filtradas.length === 0 ? (
          <div className={`${cartao} text-center text-sm font-bold text-slate-700`}>
            Nenhuma turma neste ano letivo.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filtradas.map((turma) => (
              <button key={turma.id} type="button" onClick={() => void abrir(turma)}
                className={`${cartao} text-left transition-colors hover:border-[#0C326F]/40`}>
                <span className="flex items-start justify-between gap-2">
                  <span className="text-base font-black text-slate-900">{turma.nome}</span>
                  <Pencil className="h-4 w-4 shrink-0 text-[#0C326F]" />
                </span>
                <span className="mt-1 block text-xs font-semibold text-slate-600">
                  {turma.etapaEnsino || turma.tipoTurma} · {turma.turno || 'Sem turno'}
                </span>
                <span className="mt-2 block text-[11px] font-bold text-slate-500">
                  {turma.tipoTurma} · {horas(turma.cargaSemanalMinutos)} por semana
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  const abas = ['Identificação', 'Funcionamento', 'Estrutura', 'Componentes'];
  const curricular = form.tipoTurma.startsWith('Curricular');
  const comComplementar = form.tipoTurma.includes('Atividade Complementar');

  return (
    <div className="space-y-4 pb-28">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => setForm(null)}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-xs font-extrabold text-[#0C326F]">
          <ArrowLeft className="h-4 w-4" /> Voltar
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-black tracking-tight text-slate-900">
            {form.id ? 'Editar turma' : 'Nova turma'} · {nomeGerado || 'nome vai aparecendo aqui'}
          </h1>
          <p className="text-xs font-semibold text-slate-600">
            Etapa + tipo de ensino + série + turno formam o nome; a ordem fecha o nome
          </p>
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Abas da turma">
        {abas.map((nome, indice) => (
          <button key={nome} type="button" role="tab" aria-selected={aba === indice}
            onClick={() => setAba(indice)}
            className={`min-h-11 shrink-0 rounded-xl px-4 text-xs font-extrabold ${
              aba === indice ? 'bg-[#0C326F] text-white' : 'border border-slate-300 bg-white text-[#0C326F]'}`}>
            {nome}
          </button>
        ))}
      </div>

      <fieldset disabled={encerrado} className="space-y-4">
        {aba === 0 && (
          <section className={`${cartao} space-y-4`}>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
              <label><span className={rotulo}>Etapa</span>
                <input className={campo} value={form.etapaSigla} onChange={(e) => mudar({ etapaSigla: e.target.value })} placeholder="EF AF" /></label>
              <label><span className={rotulo}>Tipo de ensino</span>
                <select className={campo} value={form.tipoEnsinoSigla} onChange={(e) => mudar({ tipoEnsinoSigla: e.target.value })}>
                  <option value="">Selecione</option>
                  {TIPOS_ENSINO.map(([sigla, nome]) => <option key={sigla} value={sigla}>{sigla} · {nome}</option>)}
                </select></label>
              <label><span className={rotulo}>Série</span>
                <input className={campo} value={form.serieSigla} onChange={(e) => mudar({ serieSigla: e.target.value })} placeholder="8º" /></label>
              <label><span className={rotulo}>Turno</span>
                <select className={campo} value={form.turno} onChange={(e) => mudar({ turno: e.target.value })}>
                  <option value="">Selecione</option>
                  {TURNOS.map((turno) => <option key={turno} value={turno}>{turno}</option>)}
                </select></label>
              <label><span className={rotulo}>Ordem da turma</span>
                <input className={campo} value={form.ordemTurma} maxLength={20}
                  disabled={!baseNomeCompleta}
                  list="ordens-turma-sugeridas"
                  placeholder={baseNomeCompleta ? '1, 2, A, B…' : 'Preencha etapa, ensino, série e turno'}
                  onChange={(e) => mudar({ ordemTurma: e.target.value.toLocaleUpperCase('pt-BR') })} />
                <datalist id="ordens-turma-sugeridas">
                  {[sugestaoOrdem, '1', '2', '3', 'A', 'B', 'C'].filter(Boolean)
                    .filter((valor, indice, lista) => lista.indexOf(valor) === indice)
                    .map((valor) => <option key={valor} value={valor} />)}
                </datalist>
                {baseNomeCompleta && sugestaoOrdem && (
                  <span className="mt-1 block text-[11px] font-semibold text-slate-500">
                    Sugestão: {sugestaoOrdem} · pode usar A, B ou outro texto curto
                  </span>
                )}
              </label>
              <label><span className={rotulo}>Nome da turma</span>
                <input className={`${campo} bg-[#eef4fb] font-black text-[#0C326F]`}
                  value={nomeGerado} readOnly placeholder="Vai aparecendo aqui" /></label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label><span className={rotulo}>Tipo de mediação didático-pedagógica</span>
                <select className={campo} value={form.mediacao} onChange={(e) => mudar({ mediacao: e.target.value })}>
                  <option>Presencial</option><option>Semipresencial</option>
                  <option>Educação a distância – EaD</option>
                </select></label>
              <label><span className={rotulo}>Número máximo de alunos</span>
                <input className={campo} type="number" min={1} value={form.numeroMaximoAlunos ?? ''}
                  onChange={(e) => mudar({ numeroMaximoAlunos: e.target.value ? Number(e.target.value) : null })} /></label>
              <label><span className={rotulo}>Calendário letivo</span>
                <select className={campo} value="" disabled>
                  <option value="">Calendário letivo · tela futura</option>
                </select></label>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {([
                ['educacaoEspecial', 'Turma de Educação Especial'],
                ['bilingueSurdos', 'Turma de Educação Bilíngue de Surdos'],
                ['formacaoAlternancia', 'Turma de Formação por Alternância'],
              ] as const).map(([chave, nome]) => (
                <label key={chave} className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 text-xs font-extrabold text-slate-700">
                  {nome}
                  <select className="min-h-9 rounded-lg border border-slate-300 px-2"
                    value={form[chave] ? 'Sim' : 'Não'}
                    onChange={(e) => mudar({ [chave]: e.target.value === 'Sim' } as Partial<TurmaPedagogico>)}>
                    <option>Não</option><option>Sim</option>
                  </select>
                </label>
              ))}
            </div>

            <label className="block"><span className={rotulo}>Descrição</span>
              <textarea className={`${campo} min-h-20`} value={form.descricao}
                onChange={(e) => mudar({ descricao: e.target.value })} /></label>

            <label className="block"><span className={rotulo}>Programa Curricular</span>
              <select className={campo} value={form.programaCurricularId}
                onChange={(e) => void selecionarPrograma(e.target.value)}>
                <option value="">Selecione o Programa Curricular</option>
                {programas.map((programa) => (
                  <option key={programa.id} value={programa.id}>{programa.nome}</option>
                ))}
              </select></label>

            {detalhes && (
              <div className="space-y-3 rounded-2xl bg-[#eef4fb] p-4 text-xs font-semibold text-slate-700">
                <p className="font-black text-[#0C326F]">
                  Recebido do Programa Curricular: {detalhes.cargaSemanalTotal} aula(s) por semana
                  {' · '}{detalhes.aulasAnuaisTotal} aula(s) no ano
                </p>
                {detalhes.parametroDescricao && <p>Parâmetro: {detalhes.parametroDescricao}</p>}
                {detalhes.periodos.length > 0 && (
                  <p>Períodos: {detalhes.periodos.map((p) =>
                    `${p.nome}${p.dataInicio ? ` (${dataBr(p.dataInicio)} a ${dataBr(p.dataFim)})` : ''}`).join(' · ')}</p>
                )}
                {detalhes.componentes.length > 0 && (
                  <p>Componentes: {detalhes.componentes.map((c) => `${c.nome} (${c.cargaSemanal}/semana)`).join(' · ')}</p>
                )}
                {detalhes.componentes.length === 0 && <p>Este programa ainda não tem componentes cadastrados.</p>}
              </div>
            )}

            <div className="space-y-3">
              <span className={rotulo}>Endereço</span>
              <div className="flex flex-wrap gap-2">
                {([['escola', 'Endereço da escola'], ['outro', 'Outro endereço']] as const).map(([valor, nome]) => (
                  <button key={valor} type="button" onClick={() => mudar({ enderecoTipo: valor })}
                    className={`min-h-11 rounded-xl px-4 text-xs font-extrabold ${
                      form.enderecoTipo === valor ? 'bg-[#12A437] text-white' : 'border border-slate-300 bg-white text-[#0C326F]'}`}>
                    {nome}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {([
                  ['cep', 'CEP'], ['logradouro', 'Logradouro'], ['numero', 'Número'], ['complemento', 'Complemento'],
                  ['bairro', 'Bairro'], ['municipio', 'Município'], ['uf', 'UF'],
                ] as const).map(([chave, nome]) => (
                  <label key={chave} className={chave === 'logradouro' ? 'col-span-2' : ''}>
                    <span className={rotulo}>{nome}</span>
                    <input className={campo} value={form.endereco[chave]}
                      disabled={form.enderecoTipo === 'escola'}
                      onChange={(e) => mudar({ endereco: { ...form.endereco, [chave]: e.target.value } })} />
                  </label>
                ))}
              </div>
            </div>
          </section>
        )}

        {aba === 1 && (
          <section className={`${cartao} space-y-4`}>
            <label className="block"><span className={rotulo}>Local de funcionamento diferenciado da turma</span>
              <select className={campo} value={form.localDiferenciado}
                onChange={(e) => mudar({ localDiferenciado: e.target.value })}>
                <option>A turma não está em local de funcionamento diferenciado</option>
                <option>Sala anexa</option>
                <option>Unidade de atendimento socioeducativo</option>
                <option>Unidade prisional</option>
              </select></label>
            <label className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 text-xs font-extrabold text-slate-700">
              Turma funciona no mesmo horário todos os dias
              <select className="min-h-9 rounded-lg border border-slate-300 px-2"
                value={form.mesmoHorario ? 'Sim' : 'Não'}
                onChange={(e) => mudar({ mesmoHorario: e.target.value === 'Sim' })}>
                <option>Sim</option><option>Não</option>
              </select>
            </label>
            <div>
              <span className={rotulo}>Dias da semana</span>
              <div className="flex flex-wrap gap-2">
                {DIAS.map((dia, indice) => (
                  <button key={dia} type="button" onClick={() => alternarDia(indice)}
                    aria-pressed={form.diasSemana.includes(indice)}
                    className={`min-h-11 rounded-xl px-3 text-xs font-extrabold ${
                      form.diasSemana.includes(indice) ? 'bg-[#12A437] text-white' : 'border border-slate-300 bg-white text-[#0C326F]'}`}>
                    {dia}
                  </button>
                ))}
              </div>
            </div>
            {form.diasSemana.length === 0 ? (
              <p className="rounded-xl bg-amber-50 p-3 text-xs font-bold text-amber-900">
                Selecione ao menos um dia da semana para habilitar o horário.
              </p>
            ) : (
              <div className="space-y-2">
                {form.horarios.map((horario) => (
                  <div key={horario.dia} className="grid grid-cols-[1fr_auto_auto_auto] items-end gap-2">
                    <span className="pb-3 text-xs font-extrabold text-slate-700">{DIAS[horario.dia]}</span>
                    <label><span className={rotulo}>Início</span>
                      <input className={campo} type="time" value={horario.inicio}
                        onChange={(e) => mudarHorario(horario.dia, 'inicio', e.target.value)} /></label>
                    <label><span className={rotulo}>Fim</span>
                      <input className={campo} type="time" value={horario.fim}
                        onChange={(e) => mudarHorario(horario.dia, 'fim', e.target.value)} /></label>
                    <span className="pb-3 text-xs font-black text-[#0C326F]">
                      {horas(minutos(horario.inicio, horario.fim))}
                    </span>
                  </div>
                ))}
                <p className="text-sm font-black text-[#0C326F]">
                  Carga horária semanal: {horas(cargaSemanal)}
                </p>
              </div>
            )}
          </section>
        )}

        {aba === 2 && (
          <section className={`${cartao} space-y-4`}>
            <label className="block"><span className={rotulo}>Tipo de turma</span>
              <select className={campo} value={form.tipoTurma} onChange={(e) => mudar({ tipoTurma: e.target.value })}>
                {TIPOS_TURMA.map((tipo) => <option key={tipo}>{tipo}</option>)}
              </select></label>

            {curricular && (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label><span className={rotulo}>Etapa agregada</span>
                    <select className={campo} value={form.etapaAgregada}
                      onChange={(e) => mudarEtapa(e.target.value, ETAPAS[e.target.value]?.[0] || '')}>
                      {Object.keys(ETAPAS).map((etapa) => <option key={etapa}>{etapa}</option>)}
                    </select></label>
                  <label><span className={rotulo}>Etapa de ensino</span>
                    <select className={campo} value={form.etapaEnsino}
                      onChange={(e) => mudarEtapa(form.etapaAgregada, e.target.value)}>
                      {(ETAPAS[form.etapaAgregada] || []).map((etapa) => <option key={etapa}>{etapa}</option>)}
                    </select></label>
                </div>
                {form.etapaAgregada !== 'Educação Infantil' && (
                  <label className="block"><span className={rotulo}>Forma de organização da turma</span>
                    <select className={campo} value={form.formaOrganizacao}
                      onChange={(e) => mudar({ formaOrganizacao: e.target.value })}>
                      <option value="">Selecione</option>
                      <option>Série/ano (séries anuais)</option>
                      <option>Períodos semestrais</option>
                      <option>Ciclo(s)</option>
                      <option>Grupos não seriados com base na idade ou competência</option>
                      <option>Módulos</option>
                    </select></label>
                )}
                {/Ensino Médio/.test(form.etapaAgregada) && (
                  <div>
                    <span className={rotulo}>Organização curricular</span>
                    <div className="flex flex-wrap gap-2">
                      {['Formação Geral Básica (FGB)', 'Itinerário Formativo de Aprofundamento (IFA)',
                        'Itinerário de Formação Técnica e Profissional (IFTP)'].map((opcao) => {
                        const marcada = form.organizacaoCurricular.includes(opcao);
                        return (
                          <button key={opcao} type="button"
                            onClick={() => mudar({
                              organizacaoCurricular: marcada
                                ? form.organizacaoCurricular.filter((o) => o !== opcao)
                                : [...form.organizacaoCurricular, opcao],
                            })}
                            className={`min-h-11 rounded-xl px-3 text-xs font-extrabold ${
                              marcada ? 'bg-[#12A437] text-white' : 'border border-slate-300 bg-white text-[#0C326F]'}`}>
                            {opcao}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {form.organizacaoCurricular.includes('Itinerário Formativo de Aprofundamento (IFA)') && (
                  <div>
                    <span className={rotulo}>Áreas do itinerário formativo</span>
                    <div className="flex flex-wrap gap-2">
                      {['Linguagens e suas tecnologias', 'Matemática e suas tecnologias',
                        'Ciências da Natureza e suas tecnologias', 'Ciências Humanas e Sociais Aplicadas'].map((area) => {
                        const marcada = form.itinerarioAreas.includes(area);
                        return (
                          <button key={area} type="button"
                            onClick={() => mudar({
                              itinerarioAreas: marcada
                                ? form.itinerarioAreas.filter((a) => a !== area)
                                : [...form.itinerarioAreas, area],
                            })}
                            className={`min-h-11 rounded-xl px-3 text-xs font-extrabold ${
                              marcada ? 'bg-[#12A437] text-white' : 'border border-slate-300 bg-white text-[#0C326F]'}`}>
                            {area}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {form.organizacaoCurricular.includes('Itinerário de Formação Técnica e Profissional (IFTP)') && (
                  <label className="block"><span className={rotulo}>Tipo do curso do itinerário</span>
                    <select className={campo} value={form.itinerarioTipoCurso}
                      onChange={(e) => mudar({ itinerarioTipoCurso: e.target.value })}>
                      <option value="">Selecione</option>
                      <option>Curso técnico</option>
                      <option>Qualificação profissional técnica</option>
                    </select></label>
                )}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label><span className={rotulo}>Código do eixo tecnológico</span>
                    <input className={campo} data-preserve-case value={form.eixoCodigo}
                      onChange={(e) => mudar({ eixoCodigo: e.target.value })} /></label>
                  <label><span className={rotulo}>Nome do eixo tecnológico</span>
                    <input className={campo} value={form.eixoNome}
                      onChange={(e) => mudar({ eixoNome: e.target.value })} /></label>
                  <label><span className={rotulo}>Código do curso técnico</span>
                    <input className={campo} data-preserve-case value={form.cursoTecnicoCodigo}
                      onChange={(e) => mudar({ cursoTecnicoCodigo: e.target.value })} /></label>
                  <label><span className={rotulo}>Nome do curso técnico</span>
                    <input className={campo} value={form.cursoTecnicoNome}
                      onChange={(e) => mudar({ cursoTecnicoNome: e.target.value })} /></label>
                  <label><span className={rotulo}>Carga horária total do curso</span>
                    <input className={campo} type="number" min={0} value={form.cargaHorariaTotalCurso ?? ''}
                      onChange={(e) => mudar({ cargaHorariaTotalCurso: e.target.value ? Number(e.target.value) : null })} /></label>
                </div>
                <p className="text-[11px] font-semibold text-slate-500">
                  Códigos de eixo e curso vêm das tabelas oficiais do Caderno de Conceitos e
                  Orientações; catálogo no sistema é pendência, sem código inventado.
                </p>
              </>
            )}

            {form.tipoTurma === 'Atendimento Educacional Especializado (AEE)' && (
              <p className="rounded-xl bg-[#eef4fb] p-3 text-xs font-bold text-slate-700">
                Turma de AEE: na Estrutura só o tipo é informado, sem etapa nem componentes.
              </p>
            )}

            {comComplementar && (
              <div className="space-y-3">
                <span className={rotulo}>Atividades complementares (até 6)</span>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {(['area', 'subarea', 'codigo', 'nome'] as const).map((chave) => (
                    <label key={chave}><span className={rotulo}>
                      {chave === 'area' ? 'Área' : chave === 'subarea' ? 'Subárea' : chave === 'codigo' ? 'Código' : 'Tipo de atividade'}
                    </span>
                      <input className={campo} value={atividade[chave]}
                        data-preserve-case={chave === 'codigo' || undefined}
                        onChange={(e) => setAtividade({ ...atividade, [chave]: e.target.value })} /></label>
                  ))}
                </div>
                <button type="button"
                  disabled={!atividade.nome.trim() || form.atividadesComplementares.length >= 6}
                  onClick={() => {
                    mudar({ atividadesComplementares: [...form.atividadesComplementares, atividade] });
                    setAtividade({ area: '', subarea: '', codigo: '', nome: '' });
                  }}
                  className="min-h-11 rounded-xl bg-[#0C326F] px-4 text-xs font-extrabold text-white disabled:bg-slate-300">
                  Adicionar atividade
                </button>
                <div className="space-y-2">
                  {form.atividadesComplementares.map((item, indice) => (
                    <div key={`${item.codigo}-${indice}`}
                      className="flex min-h-11 items-center gap-3 rounded-xl border border-slate-200 px-3 text-xs font-bold text-slate-700">
                      <span className="min-w-0 flex-1 truncate">
                        {item.codigo ? `${item.codigo} · ` : ''}{item.nome}
                        {item.area ? ` · ${item.area}` : ''}{item.subarea ? ` · ${item.subarea}` : ''}
                      </span>
                      <button type="button" aria-label="Remover atividade"
                        onClick={() => mudar({
                          atividadesComplementares: form.atividadesComplementares.filter((_, i) => i !== indice),
                        })}
                        className="p-2 text-red-700"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] font-semibold text-slate-500">
                  Catálogo oficial de áreas, subáreas e tipos ainda é pendência; informe o código
                  da tabela do Caderno de Conceitos e Orientações, sem inventar.
                </p>
              </div>
            )}
          </section>
        )}

        {aba === 3 && (
          <section className={`${cartao} space-y-4`}>
            {!curricular || form.etapaAgregada === 'Educação Infantil' ? (
              <p className="text-sm font-bold text-slate-700">
                Componentes BNCC não são exigidos para este tipo de turma.
              </p>
            ) : BNCC.map((grupo) => (
              <div key={grupo.area}>
                <span className={rotulo}>{grupo.area}</span>
                <div className="flex flex-wrap gap-2">
                  {grupo.itens.map(([codigo, nome]) => {
                    const marcado = form.componentesBncc.includes(codigo);
                    return (
                      <button key={codigo} type="button" aria-pressed={marcado}
                        onClick={() => mudar({
                          componentesBncc: marcado
                            ? form.componentesBncc.filter((c) => c !== codigo)
                            : [...form.componentesBncc, codigo].sort((a, b) => a - b),
                        })}
                        className={`min-h-11 rounded-xl px-3 text-xs font-extrabold ${
                          marcado ? 'bg-[#12A437] text-white' : 'border border-slate-300 bg-white text-[#0C326F]'}`}>
                        {codigo}. {nome}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </section>
        )}
      </fieldset>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 p-3 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <span className="min-w-0 flex-1 truncate text-xs font-extrabold text-slate-700">{nomeGerado}</span>
          {aba > 0 && (
            <button type="button" onClick={() => setAba(aba - 1)}
              className="min-h-11 rounded-xl border border-slate-300 px-4 text-xs font-extrabold text-[#0C326F]">
              Anterior
            </button>
          )}
          {aba < abas.length - 1 && (
            <button type="button" onClick={() => setAba(aba + 1)}
              className="min-h-11 rounded-xl border border-[#0C326F] px-4 text-xs font-extrabold text-[#0C326F]">
              Continuar
            </button>
          )}
          <button type="button" disabled={!alterado || encerrado || salvando} onClick={() => void salvar()}
            className="min-h-11 rounded-xl bg-[#12A437] px-5 text-xs font-extrabold text-white disabled:bg-slate-300">
            Salvar turma
          </button>
        </div>
      </div>
    </div>
  );
};
