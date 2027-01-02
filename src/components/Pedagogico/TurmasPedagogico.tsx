import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, Check, FileDown, FileSpreadsheet, Pencil, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import type { School } from '../../types/student';
import type { MatrizCurricular } from '../../types/matrizCurricular';
import { fetchMatrizesCurriculares } from '../../lib/matrizCurricularApi';
import {
  enderecoVazio, fetchContagensTurmas, fetchEnderecoEscola,
  fetchProgramaCurricularDetalhes, fetchTurmasPedagogico,
  nomeGeradoTurma, ordemAutomaticaTurma, salvarTurmaPedagogico, turmaVazia,
  type ContagensTurma, type EnderecoTurma,
  type ProgramaCurricularDetalhes, type TurmaPedagogico,
} from '../../lib/turmasPedagogicoApi';
import { fetchServidores, type Servidor } from '../../lib/servidoresUsuariosApi';
import { fetchEnturmacoes } from '../../lib/enturmacaoApi';
import { baixarPdfListaTurma, baixarPlanilhaListaTurma } from '../../lib/listaTurmaExport';
import { confirmarAcao, iniciarProcessando, mostrarToast, pararProcessando } from '../../lib/toastGlobal';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';
import { fetchAddressByCep, formatMaskedCep } from '../../utils/codeAndDateUtils';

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

// Na tela, nome curto e limpo; o valor guardado continua o mesmo.
const tipoTurmaCurto = (tipo: string) => tipo
  .replace('Curricular (etapa de ensino) com Atividade Complementar', 'Curricular com Atividade Complementar')
  .replace('Curricular (etapa de ensino)', 'Curricular');

const BNCC: { area: string; itens: [number, string][] }[] = [
  { area: 'Linguagens', itens: [[10, 'Arte'], [11, 'Educação Física'], [23, 'Libras'], [8, 'Língua/Literatura Estrangeira – Espanhol'], [30, 'Língua/Literatura Estrangeira – Francês'], [7, 'Língua/Literatura Estrangeira – Inglês'], [9, 'Língua/Literatura Estrangeira – outra'], [27, 'Língua Indígena'], [6, 'Língua/Literatura Portuguesa'], [31, 'Língua Portuguesa como Segunda Língua']] },
  { area: 'Matemática', itens: [[3, 'Matemática']] },
  { area: 'Ciências da Natureza', itens: [[4, 'Biologia'], [5, 'Ciências'], [2, 'Física'], [1, 'Química']] },
  { area: 'Ciências Humanas e Sociais', itens: [[28, 'Estudos Sociais'], [14, 'Filosofia'], [13, 'Geografia'], [12, 'História'], [29, 'Sociologia']] },
  { area: 'Outras áreas', itens: [[25, 'Áreas do conhecimento pedagógicas'], [17, 'Áreas do conhecimento profissionalizantes'], [26, 'Ensino religioso'], [32, 'Estágio curricular supervisionado'], [16, 'Informática/Computação'], [33, 'Projeto de vida'], [99, 'Outras áreas do conhecimento']] },
];

const DIAS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
// Um turno só: manhã = matutino e tarde = vespertino (Henrique, 2026-12-26).
const TURNOS = ['Manhã', 'Tarde', 'Noite', 'Integral', 'Outros'];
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
const minutosDia = (h: { inicio: string; fim: string; intervaloInicio?: string; intervaloFim?: string }) =>
  Math.max(0, minutos(h.inicio, h.fim)
    - (h.intervaloInicio && h.intervaloFim ? minutos(h.intervaloInicio, h.intervaloFim) : 0));
const horas = (totalMinutos: number) =>
  `${String(Math.floor(totalMinutos / 60)).padStart(2, '0')}:${String(totalMinutos % 60).padStart(2, '0')}`;
const rotulosContagens = (c: ContagensTurma): string[] => [
  `Estudantes: ${c.total}`,
  `Meninos: ${c.meninos}`,
  `Meninas: ${c.meninas}`,
  `AEE: ${c.aee}`,
  `Transporte: ${c.transporte}`,
  `Beneficiários: ${c.beneficiarios}`,
];


// Regras condicionais do Questionário de Turma (INEP/Educacenso 2026),
// num lugar só: campo só aparece/exige quando o tipo e a etapa pedem.
type RegrasTurma = ReturnType<typeof regrasTurma>;
function regrasTurma(form: TurmaPedagogico) {
  const curricular = form.tipoTurma.startsWith('Curricular');
  const comComplementar = form.tipoTurma === 'Atividade Complementar'
    || form.tipoTurma === 'Curricular (etapa de ensino) com Atividade Complementar';
  const etapa = form.etapaEnsino;
  const ensinoMedio = curricular && form.etapaAgregada === 'Ensino Médio';
  const ifa = ensinoMedio && form.organizacaoCurricular.includes('Itinerário Formativo de Aprofundamento (IFA)');
  const iftp = ensinoMedio && form.organizacaoCurricular.includes('Itinerário de Formação Técnica e Profissional (IFTP)');
  const eixoEtapa = curricular && (/FIC integrado/i.test(etapa) || /Qualificação profissional/i.test(etapa));
  const cursoEtapa = curricular && /Curso técnico/i.test(etapa);
  const cargaEtapa = curricular && (
    /Curso técnico – (concomitante|subsequente)/i.test(etapa)
    || /Qualificação profissional/i.test(etapa)
    || /FIC integrado/i.test(etapa)
    || /Curso técnico integrado/i.test(etapa));
  return {
    curricular, comComplementar, ensinoMedio, ifa, iftp,
    etapa: curricular,
    formaOrganizacao: curricular && form.etapaAgregada !== 'Educação Infantil',
    organizacaoCurricular: ensinoMedio,
    eixo: eixoEtapa || (iftp && form.itinerarioTipoCurso === 'Qualificação profissional técnica'),
    curso: cursoEtapa || (iftp && form.itinerarioTipoCurso === 'Curso técnico'),
    cargaTotal: cargaEtapa || iftp,
    bncc: false,
  };
}
function limparOcultos(form: TurmaPedagogico): TurmaPedagogico {
  const r = regrasTurma(form);
  const limpo = { ...form };
  if (!r.etapa) {
    limpo.etapaAgregada = ''; limpo.etapaEnsino = ''; limpo.nivel = ''; limpo.anoSerie = '';
    limpo.etapaSigla = ''; limpo.serieSigla = '';
  }
  if (!r.formaOrganizacao) limpo.formaOrganizacao = '';
  if (!r.organizacaoCurricular) limpo.organizacaoCurricular = [];
  if (!r.ifa) limpo.itinerarioAreas = [];
  if (!r.iftp) limpo.itinerarioTipoCurso = '';
  if (!r.eixo) { limpo.eixoCodigo = ''; limpo.eixoNome = ''; }
  if (!r.curso) { limpo.cursoTecnicoCodigo = ''; limpo.cursoTecnicoNome = ''; }
  if (!r.cargaTotal) limpo.cargaHorariaTotalCurso = null;
  if (!r.bncc) limpo.componentesBncc = [];
  if (!r.comComplementar) limpo.atividadesComplementares = [];
  return limpo;
}
const campoInvalido = (invalido: boolean) =>
  invalido ? ' border-red-500 ring-2 ring-red-100' : '';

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
  const [servidores, setServidores] = useState<Servidor[]>([]);
  const [contagens, setContagens] = useState<Map<string, ContagensTurma>>(new Map());
  const [erroContagens, setErroContagens] = useState<string | null>(null);
  const [enderecoEscola, setEnderecoEscola] = useState<EnderecoTurma>(enderecoVazio());
  const [exportando, setExportando] = useState('');

  const carregar = useCallback(async (forcar = false) => {
    // Reabrir Turmas reusa a carga recente; depois de salvar, força.
    if (forcar) setCarregando(true);
    const [t, p, sv, ct, end] = await Promise.all([
      fetchTurmasPedagogico(activeSchool.id, anoLetivoPeriodoId, { forcar }),
      fetchMatrizesCurriculares(activeSchool.id, anoLetivoPeriodoId || undefined, { forcar }),
      fetchServidores(activeSchool.id, { forcar }),
      fetchContagensTurmas(activeSchool.id, anoLetivoPeriodoId, { forcar }),
      fetchEnderecoEscola(activeSchool.id),
    ]);
    setTurmas(t.data);
    setProgramas(p.data);
    setServidores(sv.data);
    setContagens(new Map(ct.data.map((c) => [c.turmaId, c])));
    setErroContagens(ct.error);
    setErroContagens(ct.error);
    setEnderecoEscola(end);
    if (t.error) mostrarToast(t.error, 'error');
    if (p.error) mostrarToast(p.error, 'error');
    setCarregando(false);
  }, [activeSchool.id, anoLetivoPeriodoId]);

  useEffect(() => { void carregar(); }, [carregar]);

  const regras = form ? regrasTurma(form) : null;
  const baseNomeCompleta = !!form
    && (!regras?.curricular || (!!form.etapaAgregada && !!form.etapaEnsino && !!form.etapaSigla.trim() && !!form.serieSigla.trim()))
    && !!form.tipoEnsinoSigla.trim()
    && !!form.turno;
  const ordemAutomatica = useMemo(
    () => (form && baseNomeCompleta ? ordemAutomaticaTurma(turmas, form) : ''),
    [form, turmas, baseNomeCompleta],
  );
  const nomeGerado = form ? nomeGeradoTurma(form, ordemAutomatica || form.ordemTurma) : '';
  const cargaSemanal = useMemo(
    () => (form?.horarios ?? []).reduce((soma, h) => soma + minutosDia(h), 0),
    [form],
  );
  const alterado = !!form && JSON.stringify({ ...form, nome: nomeGerado, cargaSemanalMinutos: cargaSemanal }) !== inicial;

  const abrir = async (turma?: TurmaPedagogico) => {
    const base = turma
      ? { ...turma, endereco: { ...turma.endereco }, horarios: turma.horarios.map((h) => ({ ...h })) }
      : turmaVazia(activeSchool.id, anoLetivoPeriodoId);
    // Endereço da escola vem da tabela escolas, sem duplicar
    // digitação; o campo da turma guarda só o manual diferente.
    if (base.enderecoTipo === 'escola') base.endereco = enderecoVazio();
    if (turma) {
      // Turma antiga sem as siglas novas: completa só para editar, sem
      // inventar etapa/série/tipo/turno numa turma nova.
      if (base.etapaAgregada && base.etapaEnsino) {
        base.serieSigla = base.serieSigla || serieDaEtapa(base.etapaEnsino);
        base.etapaSigla = base.etapaSigla || siglaEtapa(base.etapaAgregada, base.etapaEnsino);
      }
      base.tipoEnsinoSigla = base.tipoEnsinoSigla || 'REG';
      base.turno = base.turno || 'Noite';
      if (!base.ordemTurma) {
        const partes = base.nome.trim().split(/\s+/);
        base.ordemTurma = partes.length > 1 ? partes[partes.length - 1] : '';
      }
    }
    const baseLimpa = limparOcultos(base);
    Object.assign(base, baseLimpa);
    setForm(base);
    setInicial(JSON.stringify({
      ...base,
      nome: nomeGeradoTurma(base),
      cargaSemanalMinutos: base.horarios.reduce((s, h) => s + minutosDia(h), 0),
    }));
    setAba(0);
    setDetalhes(null);
    if (base.programaCurricularId) {
      const programa = programas.find((p) => p.id === base.programaCurricularId);
      const res = await fetchProgramaCurricularDetalhes(base.programaCurricularId, programa?.parametroId || '');
      setDetalhes(res.data);
    }
  };

  // Código da turma igual ao antigo SIPRO (secretaria_dashboard.html,
  // gerarCodigoTurma): primeiro dígito não-zero do código da escola
  // + 6 dígitos aleatórios, 7 no total. Gerar só preenche o campo;
  // salvar continua sendo da secretaria.
  const gerarCodigo = async () => {
    if (!form) return;
    if (form.codigo.trim()) {
      const resposta = await confirmarAcao({
        mensagem: `Trocar o código ${form.codigo.trim()} por um código gerado?`,
        rotuloConfirmar: 'Gerar novo código',
      });
      if (!resposta.confirmado) return;
    }
    const codigoEscola = (activeSchool.codeInep || '000000').toString();
    const primeiroNaoZero = codigoEscola.split('').find((d) => d !== '0') || '0';
    const usados = new Set(turmas.filter((t) => t.id !== form.id).map((t) => t.codigo.trim()));
    let candidato = '';
    for (let tentativa = 0; tentativa < 50; tentativa += 1) {
      const resto = Math.floor(1000000 + Math.random() * 9000000).toString().slice(0, 6);
      candidato = `${primeiroNaoZero}${resto}`.slice(0, 7);
      if (!usados.has(candidato)) break;
    }
    mudar({ codigo: candidato });
  };

  const mudar = (patch: Partial<TurmaPedagogico>) =>
    setForm((atual) => (atual ? limparOcultos({ ...atual, ...patch }) : atual));

  // Etapa agregada e Etapa de ensino SEPARADAS, como no Censo
  // (Henrique, 2026-12-26): agregada escolhe o agrupamento e a de
  // ensino só mostra as opções daquele agrupamento.
  const mudarEtapaAgregada = (etapaAgregada: string) =>
    mudar({
      etapaAgregada,
      etapaEnsino: '',
      serieSigla: '',
      etapaSigla: '',
      nivel: etapaAgregada.toLocaleUpperCase('pt-BR'),
      anoSerie: '',
    });

  const mudarEtapaEnsino = (etapaEnsino: string) => {
    if (!form) return;
    mudar({
      etapaEnsino,
      serieSigla: serieDaEtapa(etapaEnsino),
      etapaSigla: siglaEtapa(form.etapaAgregada, etapaEnsino),
      anoSerie: etapaEnsino.toLocaleUpperCase('pt-BR'),
    });
  };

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
      horarios = [...horarios, {
        dia, inicio: referencia?.inicio || '08:00', fim: referencia?.fim || '12:00',
        intervaloInicio: referencia?.intervaloInicio || '', intervaloFim: referencia?.intervaloFim || '',
      }]
        .sort((a, b) => a.dia - b.dia);
    }
    mudar({ diasSemana, horarios });
  };

  const mudarHorario = (dia: number, campoHorario: 'inicio' | 'fim' | 'intervaloInicio' | 'intervaloFim', valor: string) => {
    if (!form) return;
    mudar({
      horarios: form.horarios.map((h) =>
        form.mesmoHorario || h.dia === dia ? { ...h, [campoHorario]: valor } : h),
    });
  };

  const coordenadores = servidores.filter((sv) =>
    sv.cargos.some((cargo) => /supervisor|coordenador/i.test(cargo)));
  const pendencias: { texto: string; aba: number }[] = (() => {
    if (!form || !regras) return [];
    const lista: { texto: string; aba: number }[] = [];
    const falta = (texto: string, abaDestino: number) => lista.push({ texto, aba: abaDestino });
    if (encerrado) falta(`Ano letivo ${anoLetivo ?? ''} encerrado: somente consulta.`, 0);
    if (!anoLetivoPeriodoId) falta('Escolha o Ano letivo no cabeçalho.', 0);
    if (regras.curricular && !form.etapaAgregada) falta('Selecione a etapa agregada da turma.', 0);
    else if (regras.curricular && !form.etapaEnsino) falta('Selecione a etapa de ensino da turma.', 0);
    if (!form.tipoEnsinoSigla.trim()) falta('Selecione o tipo de ensino.', 0);
    if (!form.turno) falta('Selecione o turno.', 0);
    if (form.numeroMaximoAlunos !== null
      && (!Number.isInteger(form.numeroMaximoAlunos) || form.numeroMaximoAlunos <= 0)) {
      falta('Número máximo de estudantes precisa ser um número inteiro maior que zero, ou ficar vazio.', 0);
    }
    if (nomeGerado && turmas.some((t) => t.id !== form.id && t.nome.trim().toLocaleUpperCase('pt-BR') === nomeGerado)) {
      falta(`Já existe a turma ${nomeGerado} neste ano letivo.`, 0);
    }
    const nomeSimples = form.nomeSimples.trim().toLocaleUpperCase('pt-BR');
    if (nomeSimples.length > 20) falta('O nome simples precisa ser um texto curto, tipo 801.', 2);
    if (nomeSimples && turmas.some((t) => t.id !== form.id
      && t.nomeSimples.trim().toLocaleUpperCase('pt-BR') === nomeSimples)) {
      falta(`Já existe turma com nome simples ${nomeSimples} neste ano letivo.`, 2);
    }
    const codigoTurma = form.codigo.trim();
    if (codigoTurma && turmas.some((t) => t.id !== form.id && t.codigo.trim() === codigoTurma)) {
      falta(`Já existe turma com o código ${codigoTurma}. Troque o código na Estrutura.`, 2);
    }
    if (form.coordenadorServidorId && !coordenadores.some((sv) => sv.id === form.coordenadorServidorId)) {
      falta('Coordenador(a)/Supervisor(a) precisa ser de Servidores, com esse cargo.', 0);
    }
    if (form.diasSemana.length === 0) falta('Selecione ao menos um dia da semana.', 1);
    if (form.diasSemana.length > 0 && form.horarios.some((h) => !h.inicio || !h.fim || minutos(h.inicio, h.fim) <= 0)) {
      falta('Confira o horário: o fim precisa ser depois do início.', 1);
    }
    if (form.horarios.some((h) => Boolean(h.intervaloInicio) !== Boolean(h.intervaloFim))) {
      falta('Informe início e fim do intervalo, ou deixe os dois vazios.', 1);
    }
    if (form.horarios.some((h) => h.intervaloInicio && h.intervaloFim && (
      minutos(h.intervaloInicio, h.intervaloFim) <= 0
      || h.intervaloInicio < h.inicio || h.intervaloFim > h.fim || minutosDia(h) <= 0))) {
      falta('O intervalo precisa ficar dentro do horário da aula.', 1);
    }
    if (regras.formaOrganizacao && form.etapaEnsino && !form.formaOrganizacao) {
      falta('Informe a forma de organização da turma.', 2);
    }
    if (regras.comComplementar && form.atividadesComplementares.length === 0) {
      falta('Adicione ao menos um tipo de atividade complementar.', 2);
    }
    if (form.atividadesComplementares.length > 6) falta('São no máximo 6 tipos de atividade complementar.', 2);
    if (regras.eixo && (!form.eixoCodigo.trim() || !form.eixoNome.trim())) {
      falta('Informe código e nome do eixo tecnológico.', 2);
    }
    if (regras.curso && (!form.cursoTecnicoCodigo.trim() || !form.cursoTecnicoNome.trim())) {
      falta('Informe código e nome do curso técnico.', 2);
    }
    if (regras.cargaTotal && !(form.cargaHorariaTotalCurso && form.cargaHorariaTotalCurso > 0)) {
      falta('Informe a carga horária total do curso.', 2);
    }
    if (regras.organizacaoCurricular && form.organizacaoCurricular.length === 0) {
      falta('Informe a organização curricular do Ensino Médio.', 2);
    }
    if (regras.ifa && form.itinerarioAreas.length === 0) {
      falta('Informe a área do itinerário formativo de aprofundamento.', 2);
    }
    if (regras.iftp && !form.itinerarioTipoCurso) {
      falta('Informe o tipo do curso do itinerário técnico e profissional.', 2);
    }
    if (regras.curricular && !form.programaCurricularId) {
      falta('Selecione o Programa Curricular: os componentes já vêm dele.', 0);
    }
    if (form.enderecoTipo === 'outro' && (!form.endereco.logradouro.trim() || !form.endereco.municipio.trim())) {
      falta('Informe logradouro e município do endereço da turma, ou use o endereço da escola.', 0);
    }
    return lista;
  })();
  const faltando = pendencias.map((item) => item.texto);
  const validar = (): string | null => faltando[0] ?? null;

  const salvar = async () => {
    if (!form || salvando) return;
    const erro = validar();
    if (erro) { mostrarToast(erro, 'warning'); return; }
    // A aba Conferência é a confirmação: só chega aqui sem pendências.
    setSalvando(true);
    iniciarProcessando();
    const enderecoManualVazio = Object.values(form.endereco).every((v) => !String(v ?? '').trim());
    const res = await salvarTurmaPedagogico({
      ...limparOcultos(form),
      enderecoTipo: enderecoManualVazio ? 'escola' : form.enderecoTipo,
      endereco: {
        ...form.endereco,
        complemento: '',
      },
      nome: nomeGerado,
      ordemTurma: ordemAutomatica,
      cargaSemanalMinutos: cargaSemanal,
      periodoLetivoId: anoLetivoPeriodoId,
      escolaId: activeSchool.id,
    });
    pararProcessando();
    setSalvando(false);
    if (!res.success) { mostrarToast(res.error || 'Erro ao salvar a turma.', 'error'); return; }
    mostrarToast(form.id ? `Turma ${nomeGerado} atualizada.` : `Turma ${nomeGerado} criada.`, 'success');
    setForm(null);
    await carregar(true);
  };

  // Exportar lista da turma vale também em ano letivo fechado/
  // encerrado somente consulta (Henrique, 2027-01-02): lê os
  // enturmados pela matrícula do ano selecionado, em ordem
  // alfabética, sem gravar nada.
  const exportarLista = async (
    turma: { id: string; nome: string; nomeSimples: string; turno: string },
    formato: 'pdf' | 'planilha',
  ) => {
    if (!turma.id || exportando) return;
    setExportando(`${turma.id}:${formato}`);
    try {
      const { data, error } = await fetchEnturmacoes(
        activeSchool.id, undefined, turma.id, { anoLetivo },
      );
      if (error) { mostrarToast(error, 'error'); return; }
      const estudantes = data
        .filter((registro) => registro.turmaId === turma.id)
        .map((registro) => ({
          nome: registro.alunoNome || '',
          codigoMatricula: registro.alunoSimade || '',
          situacao: registro.situacaoMatricula || registro.situacao || '',
        }))
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
      const opcoes = {
        escolaNome: activeSchool.name,
        turmaNomeSimples: turma.nomeSimples,
        turmaNomeOficial: turma.nome,
        anoLetivo: anoLetivo ?? 0,
        turno: turma.turno,
        estudantes,
      };
      if (formato === 'pdf') baixarPdfListaTurma(opcoes);
      else await baixarPlanilhaListaTurma(opcoes);
      mostrarToast(
        `Lista da turma ${turma.nomeSimples || turma.nome} exportada: ${estudantes.length} estudante(s).`,
        'success',
      );
    } catch {
      mostrarToast('Não foi possível exportar a lista da turma. Tente novamente.', 'error');
    } finally {
      setExportando('');
    }
  };

  const botoesExportar = (turma: { id: string; nome: string; nomeSimples: string; turno: string }) => (
    <>
      <button type="button" disabled={!turma.id || Boolean(exportando)}
        onClick={() => void exportarLista(turma, 'pdf')}
        title="Exportar lista da turma em PDF"
        className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#0C326F] px-3 text-xs font-extrabold text-white disabled:bg-slate-300">
        <FileDown className="h-4 w-4" />
        {exportando === `${turma.id}:pdf` ? 'Exportando...' : 'Exportar PDF'}
      </button>
      <button type="button" disabled={!turma.id || Boolean(exportando)}
        onClick={() => void exportarLista(turma, 'planilha')}
        title="Exportar lista da turma em planilha"
        className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-[#0C326F] bg-white px-3 text-xs font-extrabold text-[#0C326F] disabled:border-slate-300 disabled:text-slate-400">
        <FileSpreadsheet className="h-4 w-4" />
        {exportando === `${turma.id}:planilha` ? 'Exportando...' : 'Planilha'}
      </button>
    </>
  );

  const contagemAtual = form?.id ? contagens.get(form.id) : undefined;
  const filtradas = turmas.filter((t) =>
    `${t.nome} ${t.nomeSimples} ${t.codigo} ${t.coordenadorNome} ${t.etapaEnsino} ${t.turno} ${t.tipoTurma}`
      .toLocaleLowerCase('pt-BR')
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
              <div key={turma.id} className={`${cartao} transition-colors hover:border-[#0C326F]/40`}>
              <button type="button" onClick={() => void abrir(turma)} className="block w-full text-left">
                <span className="flex items-start justify-between gap-2">
                  <span className="text-base font-black text-slate-900">
                    {turma.nome}
                    {turma.nomeSimples && (
                      <span className="ml-2 rounded-full bg-[#eef4fb] px-2 py-0.5 text-[11px] font-black text-[#0C326F]">
                        {turma.nomeSimples}
                      </span>
                    )}
                  </span>
                  <Pencil className="h-4 w-4 shrink-0 text-[#0C326F]" />
                </span>
                <span className="mt-1 block text-xs font-semibold text-slate-600">
                  {turma.etapaEnsino || turma.tipoTurma} · {turma.turno || 'Sem turno'}
                  {turma.coordenadorNome ? ` · Coord.: ${turma.coordenadorNome}` : ''}
                </span>
                <span className="mt-2 block text-[11px] font-bold text-slate-500">
                  {tipoTurmaCurto(turma.tipoTurma)} · {horas(turma.cargaSemanalMinutos)} por semana
                  {' · '}Código: {turma.codigo || 'Não informado'}
                </span>
                {contagens.get(turma.id) && (
                  <span className="mt-2 flex flex-wrap gap-1 text-[11px] font-extrabold text-[#0C326F]">
                    {rotulosContagens(contagens.get(turma.id)!).map((rotuloContagem) => (
                      <span key={rotuloContagem} className="rounded-full bg-[#eef4fb] px-2 py-0.5">
                        {rotuloContagem}
                      </span>
                    ))}
                  </span>
                )}
              </button>
              <div className="mt-3 flex gap-2 border-t border-slate-200 pt-3">
                {botoesExportar(turma)}
              </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  const abas = ['Identificação', 'Funcionamento', 'Estrutura', 'Conferência'];
  const curricular = regras?.curricular ?? false;
  const comComplementar = regras?.comComplementar ?? false;
  const programaNome = programas.find((programa) => programa.id === form.programaCurricularId)?.nome || '';
  const enderecoResumo = form.enderecoTipo === 'escola'
    ? [enderecoEscola.logradouro, enderecoEscola.numero, enderecoEscola.bairro,
      enderecoEscola.municipio, enderecoEscola.uf].filter(Boolean).join(', ') || 'Endereço da escola'
    : [form.endereco.logradouro, form.endereco.numero, form.endereco.bairro,
      form.endereco.municipio, form.endereco.uf].filter(Boolean).join(', ');
  const resumoConferencia: { titulo: string; aba: number; itens: [string, string][] }[] = [
    {
      titulo: 'Identificação', aba: 0,
      itens: [
        ['Tipo de turma', tipoTurmaCurto(form.tipoTurma)],
        ...(curricular ? [
          ['Etapa agregada', form.etapaAgregada || 'Não selecionada'] as [string, string],
          ['Etapa de ensino', form.etapaEnsino || 'Não selecionada'] as [string, string],
        ] : []),
        ['Tipo de ensino', form.tipoEnsinoSigla || 'Não selecionado'],
        ['Turno', form.turno || 'Não selecionado'],
        ['Mediação', form.mediacao],
        ['Número máximo de estudantes', form.numeroMaximoAlunos ? String(form.numeroMaximoAlunos) : '—'],
        ['Coordenador(a)/Supervisor(a)', form.coordenadorNome || '—'],
        ...(curricular ? [['Programa Curricular', programaNome || 'Não selecionado'] as [string, string]] : []),
        ['Endereço', enderecoResumo || '—'],
      ],
    },
    {
      titulo: 'Funcionamento', aba: 1,
      itens: [
        ['Local de funcionamento', form.localDiferenciado],
        ['Dias', form.diasSemana.map((dia) => DIAS[dia]).join(' · ') || 'Nenhum dia selecionado'],
        ['Horário', form.horarios.length === 0 ? '—' : form.mesmoHorario
          ? `${form.horarios[0].inicio} às ${form.horarios[0].fim} todos os dias`
          : form.horarios.map((h) => `${DIAS[h.dia]} ${h.inicio} às ${h.fim}`).join(' · ')],
        ['Intervalo', (() => {
          const comIntervalo = form.horarios.filter((h) => h.intervaloInicio && h.intervaloFim);
          if (comIntervalo.length === 0) return 'Sem intervalo';
          const iguais = comIntervalo.every((h) =>
            h.intervaloInicio === comIntervalo[0].intervaloInicio
            && h.intervaloFim === comIntervalo[0].intervaloFim);
          // Mesmo horário (ou intervalo igual em todos os dias): mostra
          // uma vez só, sem repetir 20:15 às 20:30 cinco vezes.
          if (form.mesmoHorario || iguais) {
            return `${comIntervalo[0].intervaloInicio} às ${comIntervalo[0].intervaloFim}`;
          }
          return comIntervalo
            .map((h) => `${DIAS[h.dia]} ${h.intervaloInicio} às ${h.intervaloFim}`).join(' · ');
        })()],
        ['Carga horária semanal', `${horas(cargaSemanal)} · já descontando o intervalo`],
      ],
    },
    {
      titulo: 'Estrutura', aba: 2,
      itens: [
        ...(regras?.formaOrganizacao
          ? [['Forma de organização', form.formaOrganizacao || 'Não informada'] as [string, string]] : []),
        ...(regras?.organizacaoCurricular
          ? [['Organização curricular', form.organizacaoCurricular.join(' · ') || 'Não informada'] as [string, string]] : []),
        ...(regras?.ifa
          ? [['Áreas do itinerário', form.itinerarioAreas.join(' · ') || 'Não informadas'] as [string, string]] : []),
        ...(regras?.iftp
          ? [['Tipo do curso do itinerário', form.itinerarioTipoCurso || 'Não informado'] as [string, string]] : []),
        ...(regras?.eixo
          ? [['Eixo tecnológico', [form.eixoCodigo, form.eixoNome].filter(Boolean).join(' · ') || 'Não informado'] as [string, string]] : []),
        ...(regras?.curso
          ? [['Curso técnico', [form.cursoTecnicoCodigo, form.cursoTecnicoNome].filter(Boolean).join(' · ') || 'Não informado'] as [string, string]] : []),
        ...(regras?.cargaTotal
          ? [['Carga horária total do curso', form.cargaHorariaTotalCurso ? `${form.cargaHorariaTotalCurso} horas` : 'Não informada'] as [string, string]] : []),
        ...(comComplementar
          ? [['Atividades complementares', form.atividadesComplementares.map((item) => item.nome).join(' · ') || 'Nenhuma adicionada'] as [string, string]] : []),
        ...(detalhes && detalhes.componentes.length > 0
          ? [['Componentes do Programa', detalhes.componentes.map((c) => `${c.nome} (${c.cargaSemanal}/semana)`).join(' · ')] as [string, string]] : []),
        ['Nome da turma', nomeGerado || '—'],
        ['Nome simples', form.nomeSimples || '—'],
        ['Código', form.codigo || 'Não informado'],
      ],
    },
  ];

  return (
    <div className="space-y-4 pb-28">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => setForm(null)}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-xs font-extrabold text-[#0C326F]">
          <ArrowLeft className="h-4 w-4" /> Voltar
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-black tracking-tight text-slate-900">
            {form.id ? 'Editar turma' : 'Nova turma'}
          </h1>
          <p className="text-xs font-semibold text-slate-600">
            Preencha as etapas; o nome da turma fica no final, na Estrutura
          </p>
        </div>
        {form.id && (
          <div className="flex w-full gap-2 sm:w-auto">
            {botoesExportar({
              id: form.id, nome: nomeGerado || form.nome,
              nomeSimples: form.nomeSimples, turno: form.turno,
            })}
          </div>
        )}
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
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label><span className={rotulo}>Tipo de turma *</span>
                <select className={campo} value={form.tipoTurma}
                  onChange={(e) => mudar({ tipoTurma: e.target.value })}>
                  {TIPOS_TURMA.map((tipo) => <option key={tipo} value={tipo}>{tipoTurmaCurto(tipo)}</option>)}
                </select></label>
              {curricular && (
                <>
                  <label><span className={rotulo}>Etapa agregada *</span>
                    <select className={`${campo}${campoInvalido(!form.etapaAgregada)}`}
                      aria-invalid={!form.etapaAgregada}
                      value={form.etapaAgregada}
                      onChange={(e) => mudarEtapaAgregada(e.target.value)}>
                      <option value="">Selecione a etapa agregada</option>
                      {Object.keys(ETAPAS).map((grupo) => (
                        <option key={grupo} value={grupo}>{grupo}</option>
                      ))}
                    </select></label>
                  <label><span className={rotulo}>Etapa de ensino *</span>
                    <select className={`${campo}${campoInvalido(!!form.etapaAgregada && !form.etapaEnsino)}`}
                      aria-invalid={!!form.etapaAgregada && !form.etapaEnsino}
                      value={form.etapaEnsino}
                      disabled={!form.etapaAgregada}
                      onChange={(e) => mudarEtapaEnsino(e.target.value)}>
                      <option value="">
                        {form.etapaAgregada ? 'Selecione a etapa de ensino' : 'Selecione a etapa agregada primeiro'}
                      </option>
                      {(ETAPAS[form.etapaAgregada] ?? []).map((etapa) => (
                        <option key={etapa} value={etapa}>{etapa}</option>
                      ))}
                    </select></label>
                </>
              )}
              <label><span className={rotulo}>Tipo de ensino *</span>
                <select className={`${campo}${campoInvalido(!form.tipoEnsinoSigla)}`}
                  aria-invalid={!form.tipoEnsinoSigla}
                  value={form.tipoEnsinoSigla} onChange={(e) => mudar({ tipoEnsinoSigla: e.target.value })}>
                  <option value="">Selecione</option>
                  {TIPOS_ENSINO.map(([sigla, nome]) => <option key={sigla} value={sigla}>{sigla} · {nome}</option>)}
                </select></label>
              <label><span className={rotulo}>Turno *</span>
                <select className={`${campo}${campoInvalido(!form.turno)}`} aria-invalid={!form.turno}
                  value={form.turno} onChange={(e) => mudar({ turno: e.target.value })}>
                  <option value="">Selecione</option>
                  {TURNOS.map((turno) => <option key={turno} value={turno}>{turno}</option>)}
                </select></label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label><span className={rotulo}>Coordenador(a)/Supervisor(a)</span>
                <select className={campo} value={form.coordenadorServidorId}
                  onChange={(e) => {
                    const escolhido = coordenadores.find((sv) => sv.id === e.target.value);
                    mudar({
                      coordenadorServidorId: e.target.value,
                      coordenadorNome: escolhido?.nome ?? '',
                    });
                  }}>
                  <option value="">Sem coordenador(a)/supervisor(a)</option>
                  {coordenadores.map((sv) => (
                    <option key={sv.id} value={sv.id}>
                      {sv.nome}{sv.situacao !== 'Ativo' ? ` · ${sv.situacao}` : ''}
                    </option>
                  ))}
                </select>
                {coordenadores.length === 0 && (
                  <span className="mt-1 block text-[11px] font-semibold text-slate-500">
                    Nenhum servidor com cargo Supervisor(a)/Coordenador(a) ainda.
                  </span>
                )}</label>
            </div>

            {form.id && (
              <div className="rounded-2xl bg-[#eef4fb] p-4">
                <span className={rotulo}>Estudantes enturmados · contagens calculadas</span>
                {contagemAtual ? (
                  <div className="flex flex-wrap gap-1 text-[11px] font-extrabold text-[#0C326F]">
                    {rotulosContagens(contagemAtual).map((rotuloContagem) => (
                      <span key={rotuloContagem} className="rounded-full bg-white px-2 py-1">
                        {rotuloContagem}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs font-semibold text-slate-600">
                    {erroContagens || 'Sem estudantes enturmados nesta turma neste ano.'} Nada é digitado aqui.
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label><span className={rotulo}>Tipo de mediação didático-pedagógica</span>
                <select className={campo} value={form.mediacao} onChange={(e) => mudar({ mediacao: e.target.value })}>
                  <option>Presencial</option><option>Semipresencial</option>
                  <option>Educação a distância – EaD</option>
                </select></label>
              <label><span className={rotulo}>Número máximo de estudantes</span>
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

            <label className="block"><span className={rotulo}>Programa Curricular{curricular ? ' *' : ''}</span>
              <select className={`${campo}${campoInvalido(curricular && !form.programaCurricularId)}`}
                aria-invalid={curricular && !form.programaCurricularId}
                value={form.programaCurricularId}
                onChange={(e) => void selecionarPrograma(e.target.value)}>
                <option value="">Selecione o Programa Curricular (componentes vêm dele)</option>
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
              {form.enderecoTipo === 'escola' && !enderecoEscola.logradouro && (
                <p className="rounded-xl bg-amber-50 p-3 text-xs font-bold text-amber-900">
                  A escola conectada ainda não tem endereço cadastrado; complete no cadastro
                  da escola ou use outro endereço nesta turma.
                </p>
              )}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {([
                  ['cep', 'CEP'], ['logradouro', 'Logradouro'], ['numero', 'Número'],
                  ['bairro', 'Bairro'], ['municipio', 'Município'], ['uf', 'UF'],
                ] as const).map(([chave, nome]) => (
                  <label key={chave} className={chave === 'logradouro' ? 'col-span-2' : ''}>
                    <span className={rotulo}>{nome}</span>
                    <input className={campo}
                      value={form.enderecoTipo === 'escola' ? enderecoEscola[chave] : form.endereco[chave]}
                      disabled={form.enderecoTipo === 'escola'}
                      placeholder={form.enderecoTipo === 'escola' ? 'Da escola conectada' : ''}
                      inputMode={chave === 'cep' ? 'numeric' : undefined}
                      onChange={(e) => {
                        if (chave !== 'cep') {
                          mudar({ endereco: { ...form.endereco, [chave]: e.target.value } });
                          return;
                        }
                        const cep = formatMaskedCep(e.target.value);
                        mudar({ endereco: { ...form.endereco, cep } });
                        if (cep.replace(/\D/g, '').length === 8) {
                          void fetchAddressByCep(cep).then((achado) => {
                            if (!achado) {
                              mostrarToast('CEP não encontrado. Digite o endereço manualmente.', 'error');
                              return;
                            }
                            mudar({ endereco: { ...form.endereco, cep,
                              logradouro: achado.logradouro, bairro: achado.bairro,
                              municipio: achado.municipio, uf: achado.uf } });
                          });
                        }
                      }} />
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
                onChange={(e) => {
                  const mesmo = e.target.value === 'Sim';
                  const referencia = form.horarios[0];
                  mudar({
                    mesmoHorario: mesmo,
                    horarios: mesmo && referencia
                      ? form.horarios.map((h) => ({
                        ...h, inicio: referencia.inicio, fim: referencia.fim,
                        intervaloInicio: referencia.intervaloInicio || '',
                        intervaloFim: referencia.intervaloFim || '',
                      }))
                      : form.horarios,
                  });
                }}>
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
                {form.mesmoHorario ? (
                  <div className="grid grid-cols-2 items-end gap-2 rounded-xl border border-slate-100 p-2 sm:grid-cols-[1fr_auto_auto_auto] sm:border-0 sm:p-0">
                    <span className="col-span-2 pb-1 text-xs font-extrabold text-slate-700 sm:col-span-1 sm:pb-3">
                      {form.diasSemana.map((dia) => DIAS[dia]).join(' · ')}
                    </span>
                    <label><span className={rotulo}>Início</span>
                      <input className={campo} type="time" value={form.horarios[0]?.inicio || ''}
                        onChange={(e) => mudarHorario(form.horarios[0].dia, 'inicio', e.target.value)} /></label>
                    <label><span className={rotulo}>Fim</span>
                      <input className={campo} type="time" value={form.horarios[0]?.fim || ''}
                        onChange={(e) => mudarHorario(form.horarios[0].dia, 'fim', e.target.value)} /></label>
                    <span className="pb-3 text-xs font-black text-[#0C326F]">
                      {horas(minutosDia(form.horarios[0]))} por dia
                    </span>
                    <span className="col-span-2 pb-1 text-xs font-extrabold text-slate-700 sm:col-span-1 sm:pb-3">Intervalo</span>
                    <label><span className={rotulo}>Início do intervalo</span>
                      <input className={campo} type="time" value={form.horarios[0]?.intervaloInicio || ''}
                        onChange={(e) => mudarHorario(form.horarios[0].dia, 'intervaloInicio', e.target.value)} /></label>
                    <label><span className={rotulo}>Fim do intervalo</span>
                      <input className={campo} type="time" value={form.horarios[0]?.intervaloFim || ''}
                        onChange={(e) => mudarHorario(form.horarios[0].dia, 'intervaloFim', e.target.value)} /></label>
                    <span className="pb-3 text-xs font-bold text-slate-500">
                      {form.horarios[0]?.intervaloInicio && form.horarios[0]?.intervaloFim
                        ? `desconta ${horas(minutos(form.horarios[0].intervaloInicio, form.horarios[0].intervaloFim))}`
                        : 'sem intervalo'}
                    </span>
                  </div>
                ) : form.horarios.map((horario) => (
                  <div key={horario.dia} className="grid grid-cols-2 items-end gap-2 rounded-xl border border-slate-100 p-2 sm:grid-cols-[1fr_auto_auto_auto] sm:border-0 sm:p-0">
                    <span className="col-span-2 pb-1 text-xs font-extrabold text-slate-700 sm:col-span-1 sm:pb-3">{DIAS[horario.dia]}</span>
                    <label><span className={rotulo}>Início</span>
                      <input className={campo} type="time" value={horario.inicio}
                        onChange={(e) => mudarHorario(horario.dia, 'inicio', e.target.value)} /></label>
                    <label><span className={rotulo}>Fim</span>
                      <input className={campo} type="time" value={horario.fim}
                        onChange={(e) => mudarHorario(horario.dia, 'fim', e.target.value)} /></label>
                    <span className="pb-3 text-xs font-black text-[#0C326F]">
                      {horas(minutosDia(horario))}
                    </span>
                    <span className="col-span-2 pb-1 text-xs font-extrabold text-slate-700 sm:col-span-1 sm:pb-3">Intervalo</span>
                    <label><span className={rotulo}>Início do intervalo</span>
                      <input className={campo} type="time" value={horario.intervaloInicio || ''}
                        onChange={(e) => mudarHorario(horario.dia, 'intervaloInicio', e.target.value)} /></label>
                    <label><span className={rotulo}>Fim do intervalo</span>
                      <input className={campo} type="time" value={horario.intervaloFim || ''}
                        onChange={(e) => mudarHorario(horario.dia, 'intervaloFim', e.target.value)} /></label>
                    <span className="pb-3 text-xs font-bold text-slate-500">
                      {horario.intervaloInicio && horario.intervaloFim
                        ? `desconta ${horas(minutos(horario.intervaloInicio, horario.intervaloFim))}`
                        : 'sem intervalo'}
                    </span>
                  </div>
                ))}
                <p className="text-sm font-black text-[#0C326F]">
                  Carga horária semanal: {horas(cargaSemanal)} · já descontando o intervalo
                </p>
              </div>
            )}
          </section>
        )}

        {aba === 2 && (
          <section className={`${cartao} space-y-4`}>
            {curricular && (
              <>
                <p className="rounded-xl bg-[#eef4fb] p-3 text-xs font-bold text-slate-700">
                  {tipoTurmaCurto(form.tipoTurma)} · Etapa: {form.etapaEnsino || 'selecione na Identificação'}
                </p>
                {regras?.formaOrganizacao && (
                  <label className="block"><span className={rotulo}>Forma de organização da turma *</span>
                    <select className={`${campo}${campoInvalido(!form.formaOrganizacao)}`}
                      aria-invalid={!form.formaOrganizacao} value={form.formaOrganizacao}
                      onChange={(e) => mudar({ formaOrganizacao: e.target.value })}>
                      <option value="">Selecione</option>
                      <option>Série/ano (séries anuais)</option>
                      <option>Períodos semestrais</option>
                      <option>Ciclo(s)</option>
                      <option>Grupos não seriados com base na idade ou competência</option>
                      <option>Módulos</option>
                    </select></label>
                )}
                {regras?.organizacaoCurricular && (
                  <div>
                    <span className={rotulo}>Organização curricular *</span>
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
                {regras?.ifa && (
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
                {regras?.iftp && (
                  <label className="block"><span className={rotulo}>Tipo do curso do itinerário</span>
                    <select className={campo} value={form.itinerarioTipoCurso}
                      onChange={(e) => mudar({ itinerarioTipoCurso: e.target.value })}>
                      <option value="">Selecione</option>
                      <option>Curso técnico</option>
                      <option>Qualificação profissional técnica</option>
                    </select></label>
                )}
                {(regras?.eixo || regras?.curso || regras?.cargaTotal) && (
                <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {regras?.eixo && (<>
                  <label><span className={rotulo}>Código do eixo tecnológico *</span>
                    <input className={`${campo}${campoInvalido(!form.eixoCodigo.trim())}`} data-preserve-case value={form.eixoCodigo}
                      onChange={(e) => mudar({ eixoCodigo: e.target.value })} /></label>
                  <label><span className={rotulo}>Nome do eixo tecnológico *</span>
                    <input className={`${campo}${campoInvalido(!form.eixoNome.trim())}`} value={form.eixoNome}
                      onChange={(e) => mudar({ eixoNome: e.target.value })} /></label>
                  </>)}
                  {regras?.curso && (<>
                  <label><span className={rotulo}>Código do curso técnico *</span>
                    <input className={`${campo}${campoInvalido(!form.cursoTecnicoCodigo.trim())}`} data-preserve-case value={form.cursoTecnicoCodigo}
                      onChange={(e) => mudar({ cursoTecnicoCodigo: e.target.value })} /></label>
                  <label><span className={rotulo}>Nome do curso técnico *</span>
                    <input className={`${campo}${campoInvalido(!form.cursoTecnicoNome.trim())}`} value={form.cursoTecnicoNome}
                      onChange={(e) => mudar({ cursoTecnicoNome: e.target.value })} /></label>
                  </>)}
                  {regras?.cargaTotal && (
                  <label><span className={rotulo}>Carga horária total do curso *</span>
                    <input className={`${campo}${campoInvalido(!(form.cargaHorariaTotalCurso && form.cargaHorariaTotalCurso > 0))}`}
                      type="number" min={1} value={form.cargaHorariaTotalCurso ?? ''}
                      onChange={(e) => mudar({ cargaHorariaTotalCurso: e.target.value ? Number(e.target.value) : null })} /></label>
                  )}
                </div>
                {(regras?.eixo || regras?.curso) && (
                <p className="text-[11px] font-semibold text-slate-500">
                  Códigos de eixo e curso vêm das tabelas oficiais do Caderno de Conceitos e
                  Orientações; catálogo no sistema é pendência, sem código inventado.
                </p>
                )}
                </>
                )}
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

            <div className="grid grid-cols-1 gap-3 border-t border-slate-200 pt-4 sm:grid-cols-2">
              <label><span className={rotulo}>Nome da turma</span>
                <input className={`${campo} bg-[#eef4fb] font-black text-[#0C326F]`}
                  value={nomeGerado} readOnly placeholder="Vai aparecendo aqui" />
                <span className="mt-1 block text-[11px] font-semibold text-slate-500">
                  Etapa + tipo de ensino + turno formam o nome; o número final é automático.
                </span></label>
              <label><span className={rotulo}>Nome simples</span>
                <input className={campo} value={form.nomeSimples} maxLength={20}
                  placeholder="801"
                  onChange={(e) => mudar({ nomeSimples: e.target.value.toLocaleUpperCase('pt-BR') })} />
                <span className="mt-1 block text-[11px] font-semibold text-slate-500">
                  Apelido curto ao lado do nome oficial, sem substituir.
                </span></label>
              <div>
                <span className={rotulo}>Código</span>
                <div className="flex gap-2">
                  <input className={`${campo} min-w-0 flex-1`} value={form.codigo} maxLength={20}
                    data-preserve-case
                    placeholder="Não informado"
                    aria-label="Código da turma"
                    onChange={(e) => mudar({ codigo: e.target.value.replace(/\s/g, '') })} />
                  <button type="button" title="Gerar código" aria-label="Gerar código"
                    onClick={() => void gerarCodigo()}
                    className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-[#0C326F] hover:bg-sky-50">
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                <span className="mt-1 block text-[11px] font-semibold text-slate-500">
                  Escreva o código ou gere um número; vazio fica sem código.
                </span>
              </div>
            </div>
          </section>
        )}

        {aba === 3 && (
          <section className={`${cartao} space-y-4`}>
            <div>
              <h2 className="text-base font-black text-slate-900">Conferência</h2>
              <p className="text-xs font-semibold text-slate-600">
                Confira tudo antes de salvar. Pendência obrigatória aparece marcada, com botão para corrigir.
              </p>
            </div>
            {pendencias.length > 0 ? (
              <div className="space-y-2 rounded-2xl border border-red-200 bg-red-50 p-4">
                <p className="flex items-center gap-2 text-sm font-black text-red-800">
                  <AlertCircle className="h-4 w-4" />
                  {pendencias.length} pendência(s) obrigatória(s)
                </p>
                {pendencias.map((item) => (
                  <div key={item.texto} className="flex flex-wrap items-center gap-3 rounded-xl bg-white px-3 py-2">
                    <span className="min-w-0 flex-1 text-xs font-bold text-red-800">{item.texto}</span>
                    <button type="button" onClick={() => setAba(item.aba)}
                      className="min-h-11 rounded-xl bg-[#0C326F] px-4 text-xs font-extrabold text-white">
                      Corrigir
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="flex items-center gap-2 rounded-2xl border border-green-200 bg-green-50 p-4 text-sm font-black text-green-800">
                <Check className="h-4 w-4" /> Tudo conferido, sem pendências. Pode confirmar e salvar.
              </p>
            )}
            {resumoConferencia.map((grupo) => (
              <div key={grupo.titulo} className="overflow-hidden rounded-2xl border border-slate-200">
                <div className="flex items-center justify-between gap-3 bg-[#eef4fb] px-4 py-2">
                  <h3 className="text-xs font-black uppercase tracking-wide text-[#0C326F]">{grupo.titulo}</h3>
                  <button type="button" onClick={() => setAba(grupo.aba)}
                    className="min-h-11 px-2 text-xs font-extrabold text-[#0C326F] underline">
                    Corrigir
                  </button>
                </div>
                <dl>
                  {grupo.itens.length === 0 && (
                    <div className="px-4 py-2 text-xs font-semibold text-slate-600">
                      Nada a informar nesta etapa para este tipo de turma.
                    </div>
                  )}
                  {grupo.itens.map(([rotuloItem, valor]) => (
                    <div key={rotuloItem}
                      className="grid grid-cols-1 gap-0.5 border-t border-slate-100 px-4 py-2 sm:grid-cols-[220px_1fr] sm:gap-3">
                      <dt className="text-[11px] font-black uppercase tracking-wide text-slate-500">{rotuloItem}</dt>
                      <dd className="text-sm font-bold break-words text-slate-800">{valor}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </section>
        )}

      </fieldset>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 p-3 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <span className="min-w-0 flex-1 text-xs font-extrabold text-slate-700">
            {faltando.length > 0 && (
              <span className="block font-bold text-red-700">Falta: {faltando.join(' · ')}</span>
            )}
          </span>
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
          {aba < 3 ? (
            <button type="button" disabled={!alterado || encerrado || salvando} onClick={() => setAba(3)}
              className="min-h-11 rounded-xl bg-[#12A437] px-5 text-xs font-extrabold text-white disabled:bg-slate-300">
              Salvar turma
            </button>
          ) : (
            <button type="button"
              disabled={!alterado || encerrado || salvando || pendencias.length > 0}
              onClick={() => void salvar()}
              className="min-h-11 rounded-xl bg-[#12A437] px-5 text-xs font-extrabold text-white disabled:bg-slate-300">
              {salvando ? 'Salvando...' : 'Confirmar e salvar'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
