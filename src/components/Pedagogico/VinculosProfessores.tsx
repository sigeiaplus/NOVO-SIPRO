import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle, ArrowLeft, CalendarDays, Check, History, Link2, Plus, Save, Search, Trash2, Undo2, X,
} from 'lucide-react';
import type { School } from '../../types/student';
import {
  encerrarVinculoProfessor, fetchVinculosProfessores, formatarDocumento,
  salvarVinculoProfessor, vinculoProfessorVazio,
  type OpcaoComponenteVinculo, type OpcaoProfessorVinculo,
  type OpcaoTurmaVinculo, type VinculoProfessorTurma,
} from '../../lib/servidoresUsuariosApi';
import {
  iniciarProcessando, mostrarToast, pararProcessando,
} from '../../lib/toastGlobal';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';
import {
  EditorJustificativa, JustificativaFormatada, textoPuroJustificativa,
} from '../ui/EditorJustificativa';
import {
  FiltroTurmas, TurmaCardQuadrado, TurmasLayoutToggle,
  classeLayoutTurmas, useFiltroTurmas, useLayoutTurmas,
} from '../ui/TurmaCardQuadrado';

interface Props {
  activeSchool: School;
  anoLetivoPeriodoId?: string;
  anoLetivo?: number;
  anoLetivoSituacao?: string;
  onShowToast?: (m: string, tipo?: string) => void;
}

interface LinhaVinculo extends VinculoProfessorTurma {
  chave: string;
  remover: boolean;
  justificativaRemocao: string;
}

/** Estado editável de uma turma: linhas do bloco + retrato inicial. */
interface BlocoTurma {
  linhas: LinhaVinculo[];
  inicial: string;
}

const campoInvalido = (i: boolean) => i ? ' border-red-500 ring-2 ring-red-100' : '';
const campo =
  'min-h-12 w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-base font-semibold text-slate-800 outline-none transition focus:border-[#12A437] focus:ring-4 focus:ring-[#12A437]/15 disabled:bg-slate-100 disabled:text-slate-500 sm:text-sm';
const rotulo = 'mb-1 block text-[11px] font-black uppercase tracking-wide text-slate-600';
const cartao = 'rounded-3xl border border-[#0C326F]/10 bg-white p-4 shadow-[0_10px_30px_rgba(12,50,111,0.08)] sm:p-5';

const dataBr = (iso?: string) => {
  if (!iso) return 'sem data de término';
  const [a, m, d] = iso.slice(0, 10).split('-');
  return d && m && a ? `${d}/${m}/${a}` : iso;
};

const dataHoraBr = (iso?: string) => {
  if (!iso) return '';
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return dataBr(iso);
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  }).format(data);
};

const hoje = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
}).format(new Date());

const situacaoLinha = (linha: LinhaVinculo) => {
  if (linha.remover) return 'Remover ao salvar';
  if (!linha.id && !linha.servidorId) return 'Sem professor';
  if (linha.situacao === 'Encerrado') {
    return linha.dataFim && linha.dataFim < hoje() ? 'Terminado' : 'Encerrado';
  }
  const dia = hoje();
  if (linha.dataInicio && linha.dataInicio > dia) return 'Futuro';
  if (linha.dataFim && linha.dataFim < dia) return 'Terminado';
  return 'Ativo';
};

const seloSituacao = (situacao: string) =>
  situacao === 'Ativo'
    ? 'bg-emerald-100 text-emerald-800'
    : situacao === 'Futuro'
      ? 'bg-sky-100 text-sky-800'
      : situacao === 'Remover ao salvar'
        ? 'bg-red-100 text-red-800'
        : situacao === 'Sem professor'
          ? 'bg-amber-100 text-amber-900 ring-1 ring-amber-300'
          : 'bg-slate-200 text-slate-700';

/** Nome simples da turma (801) quando vier; senão o nome oficial. */
const nomeTurma = (turma: OpcaoTurmaVinculo) =>
  (turma.nomeSimples ?? '').trim() || (turma.nome ?? '').trim()
  || (turma.codigo ?? '').trim() || 'Turma sem nome';

/** Nome oficial ao lado do simples, sem repetir quando são o mesmo. */
const nomeOficialTurma = (turma: OpcaoTurmaVinculo) => {
  const oficial = (turma.nome ?? '').trim();
  return oficial && oficial !== nomeTurma(turma) ? oficial : '';
};

/** Documento pode vir vazio/null (CPF pendente): não formatar vazio. */
const documentoProfessor = (professor: OpcaoProfessorVinculo) => {
  const documento = (professor.documento ?? '').trim();
  return documento ? formatarDocumento(documento) : 'CPF pendente';
};

let sequenciaLinha = 0;
const novaChave = () => `linha-${Date.now()}-${++sequenciaLinha}`;

/**
 * Nome limpo da disciplina: sem sufixo de nível (Fundamental I/II) e
 * sem código, para dedupe. "Matemática (Fundamental I)" e
 * "MATEMÁTICA - MAT" são a mesma disciplina.
 */
const nomeLimpoDisciplina = (nome?: string) => (nome ?? '')
  .replace(/\s*[-–·]\s*[A-Z]{2,5}\s*$/i, '')
  .replace(/\s*\(?\s*fundamental\s*(i{1,2}|1|2)\s*\)?\s*$/i, '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .trim().toLocaleLowerCase('pt-BR');

/**
 * Linhas de uma turma: vínculos existentes + uma linha vazia para cada
 * componente do programa ainda sem vínculo (turma sem vínculo aparece
 * como bloco com os componentes vazios, prontos para preencher).
 */
const montarLinhasTurma = (
  turma: OpcaoTurmaVinculo,
  todosVinculos: VinculoProfessorTurma[],
  todosComponentes: OpcaoComponenteVinculo[],
  escolaId: string,
  periodoLetivoId: string,
): LinhaVinculo[] => {
  // Uma linha por disciplina, sem duplicar e sem sumir professor:
  // vínculo não encerrado manda; se a disciplina só tem vínculo
  // encerrado (ex.: os 45 de 2026 migrados como histórico), o mais
  // recente dele é a linha da disciplina — é o professor daquele ano.
  // Encerrado ao lado de vigente fica só no Histórico da turma, e
  // linha vazia só nasce para disciplina sem nenhum vínculo.
  const daTurma = todosVinculos.filter((v) => v.turmaId === turma.id);
  const vistosExistentes = new Set<string>();
  const naoEncerrados = daTurma
    .filter((v) => v.situacao !== 'Encerrado')
    .filter((v) => {
      const chave = [
        nomeLimpoDisciplina(v.componenteNome), v.servidorId,
        v.dataInicio, v.dataFim,
      ].join('|');
      if (vistosExistentes.has(chave)) return false;
      vistosExistentes.add(chave);
      return true;
    });
  const disciplinasVigentes = new Set(
    naoEncerrados.map((v) => nomeLimpoDisciplina(v.componenteNome)),
  );
  const encerradoPorDisciplina = new Map<string, VinculoProfessorTurma>();
  for (const v of daTurma) {
    if (v.situacao !== 'Encerrado') continue;
    const chave = nomeLimpoDisciplina(v.componenteNome);
    if (!chave || disciplinasVigentes.has(chave)) continue;
    const atual = encerradoPorDisciplina.get(chave);
    const ordem = (x: VinculoProfessorTurma) =>
      `${x.dataFim || x.dataInicio}|${x.encerradoEm || ''}`;
    if (!atual || ordem(v) > ordem(atual)) {
      encerradoPorDisciplina.set(chave, v);
    }
  }
  const existentes = [...naoEncerrados, ...encerradoPorDisciplina.values()]
    .map((v) => ({
      ...v, chave: v.id, remover: false, justificativaRemocao: '',
    }));
  const disciplinasComVinculo = new Set(
    existentes.map((v) => nomeLimpoDisciplina(v.componenteNome)),
  );
  const vistos = new Set<string>();
  const vazias = todosComponentes
    .filter((c) => c.turmaId === turma.id)
    .filter((c) => {
      const chave = nomeLimpoDisciplina(c.nome);
      if (!chave || vistos.has(chave)) return false;
      vistos.add(chave);
      return !disciplinasComVinculo.has(chave);
    })
    .map((c) => ({
      ...vinculoProfessorVazio(),
      chave: novaChave(),
      escolaId,
      periodoLetivoId,
      turmaId: turma.id,
      turmaNome: nomeTurma(turma),
      componenteId: c.componenteId,
      componenteNome: c.nome,
      disciplinaId: c.disciplinaId,
      remover: false,
      justificativaRemocao: '',
    }));
  return [...existentes, ...vazias].sort((a, b) =>
    nomeLimpoDisciplina(a.componenteNome)
      .localeCompare(nomeLimpoDisciplina(b.componenteNome), 'pt-BR')
    || (a.dataInicio || '').localeCompare(b.dataInicio || ''));
};

const blocoDe = (linhas: LinhaVinculo[]): BlocoTurma => ({
  linhas,
  inicial: JSON.stringify(linhas),
});

const blocoAlterado = (bloco?: BlocoTurma) =>
  Boolean(bloco) && JSON.stringify(bloco!.linhas) !== bloco!.inicial;

const linhasPreenchidasDe = (linhas: LinhaVinculo[]) => linhas.filter((l) =>
  !l.remover && l.situacao !== 'Encerrado'
  && (l.servidorId || l.dataInicio || l.dataFim || l.id));

/** Contagem da tela: professor do ano conta mesmo encerrado/terminado. */
const totalComProfessorDe = (linhas: LinhaVinculo[]) =>
  linhas.filter((l) => !l.remover && l.servidorId).length;

const erroValidacaoDe = (bloco: BlocoTurma): string => {
  const { linhas } = bloco;
  const preenchidas = linhasPreenchidasDe(linhas);
  // Linha criada em "Novo vínculo" (não estava no retrato inicial) e
  // ainda incompleta bloqueia o salvar, em vez de ser ignorada.
  // Linhas vazias do programa já vêm no retrato e não bloqueiam.
  const chavesIniciais = new Set(
    (JSON.parse(bloco.inicial) as LinhaVinculo[]).map((l) => l.chave),
  );
  const novaIncompleta = linhas.some((l) =>
    !chavesIniciais.has(l.chave) && !l.remover
    && !(l.disciplinaId && l.servidorId && l.dataInicio));
  if (novaIncompleta) {
    return 'Complete componente, professor(a) e data de início do novo vínculo, ou exclua a linha.';
  }
  for (const linha of preenchidas) {
    if (!linha.disciplinaId || !linha.servidorId || !linha.dataInicio) {
      return 'Complete componente, professor(a) e data de início nas linhas preenchidas.';
    }
    if (linha.dataFim && linha.dataFim < linha.dataInicio) {
      return 'A data de término não pode ser antes da data de início.';
    }
  }
  for (let i = 0; i < preenchidas.length; i++) {
    for (let j = i + 1; j < preenchidas.length; j++) {
      const a = preenchidas[i];
      const b = preenchidas[j];
      if (a.disciplinaId !== b.disciplinaId) continue;
      const sobrepoe = a.dataInicio <= (b.dataFim || '9999-12-31')
        && b.dataInicio <= (a.dataFim || '9999-12-31');
      if (sobrepoe) {
        return `Já existe vínculo de ${a.componenteNome} nesta turma no mesmo período. Ajuste as datas ou remova um deles com justificativa.`;
      }
    }
  }
  const semJustificativa = linhas.some((l) =>
    l.remover && textoPuroJustificativa(l.justificativaRemocao).length < 3);
  if (semJustificativa) return 'Remover vínculo exige justificativa.';
  return '';
};

/** Pendências da Conferência, uma por uma. */
const pendenciasDoBloco = (bloco: BlocoTurma): string[] => {
  const lista: string[] = [];
  const { linhas } = bloco;
  const chavesIniciais = new Set(
    (JSON.parse(bloco.inicial) as LinhaVinculo[]).map((l) => l.chave),
  );
  for (const linha of linhas) {
    const nome = linha.componenteNome || 'Novo vínculo';
    if (!chavesIniciais.has(linha.chave) && !linha.remover
      && !(linha.disciplinaId && linha.servidorId && linha.dataInicio)) {
      lista.push(`${nome}: complete componente, professor(a) e data de início, ou exclua a linha.`);
      continue;
    }
    if (linha.remover
      && textoPuroJustificativa(linha.justificativaRemocao).length < 3) {
      lista.push(`${nome}: remover vínculo exige justificativa.`);
    }
  }
  for (const linha of linhasPreenchidasDe(linhas)) {
    if (!linha.disciplinaId || !linha.servidorId || !linha.dataInicio) {
      if (chavesIniciais.has(linha.chave)) {
        lista.push(`${linha.componenteNome || 'Vínculo'}: complete componente, professor(a) e data de início.`);
      }
    } else if (linha.dataFim && linha.dataFim < linha.dataInicio) {
      lista.push(`${linha.componenteNome}: a data de término não pode ser antes da data de início.`);
    }
  }
  const preenchidas = linhasPreenchidasDe(linhas);
  for (let i = 0; i < preenchidas.length; i++) {
    for (let j = i + 1; j < preenchidas.length; j++) {
      const a = preenchidas[i];
      const b = preenchidas[j];
      if (a.disciplinaId !== b.disciplinaId) continue;
      const sobrepoe = a.dataInicio <= (b.dataFim || '9999-12-31')
        && b.dataInicio <= (a.dataFim || '9999-12-31');
      if (sobrepoe) {
        lista.push(`Já existe vínculo de ${a.componenteNome} nesta turma no mesmo período. Ajuste as datas ou remova um deles com justificativa.`);
      }
    }
  }
  return lista;
};

/** O que de fato vai para o servidor ao salvar esta turma. */
const mudancasDoBloco = (bloco: BlocoTurma) => {
  const iniciais = JSON.parse(bloco.inicial) as LinhaVinculo[];
  const inicialPorChave = new Map(iniciais.map((l) => [l.chave, l]));
  const removidas = bloco.linhas.filter((l) => l.remover && l.id);
  const paraSalvar = linhasPreenchidasDe(bloco.linhas).filter((l) => {
    const antes = inicialPorChave.get(l.chave);
    return !antes || JSON.stringify({ ...l, remover: false, justificativaRemocao: '' })
      !== JSON.stringify({ ...antes, remover: false, justificativaRemocao: '' });
  });
  return { removidas, paraSalvar };
};

/**
 * Alteração que importa: algo para salvar/remover ou erro a corrigir.
 * Só apagar uma linha vazia do programa não conta.
 */
const alteracaoEfetiva = (bloco?: BlocoTurma): boolean => {
  if (!bloco || !blocoAlterado(bloco)) return false;
  const { removidas, paraSalvar } = mudancasDoBloco(bloco);
  return removidas.length > 0 || paraSalvar.length > 0
    || Boolean(erroValidacaoDe(bloco));
};

interface EventoHistorico {
  chave: string;
  quando: string;
  titulo: string;
  justificativa?: string;
  autor?: string;
}

const historicoDaTurma = (
  turmaId: string,
  vinculos: VinculoProfessorTurma[],
): EventoHistorico[] => {
  const eventos: EventoHistorico[] = [];
  for (const v of vinculos.filter((item) => item.turmaId === turmaId)) {
    if (v.criadoEm) {
      eventos.push({
        chave: `${v.id}-criado`,
        quando: v.criadoEm,
        titulo: `Vínculo criado: ${v.professorNome} · ${v.componenteNome} · ${dataBr(v.dataInicio)} até ${dataBr(v.dataFim)}`,
      });
    }
    if (v.atualizadoEm && v.atualizadoEm !== v.criadoEm
      && v.atualizadoEm !== v.encerradoEm) {
      eventos.push({
        chave: `${v.id}-atualizado`,
        quando: v.atualizadoEm,
        titulo: `Vínculo atualizado: ${v.professorNome} · ${v.componenteNome}`,
      });
    }
    if (v.encerradoEm) {
      eventos.push({
        chave: `${v.id}-encerrado`,
        quando: v.encerradoEm,
        titulo: `Vínculo removido/encerrado: ${v.professorNome} · ${v.componenteNome}`,
        justificativa: v.justificativaEncerramento,
        autor: v.encerradoPorNome,
      });
    }
  }
  return eventos.sort((a, b) => b.quando.localeCompare(a.quando));
};

export const VinculosProfessores: React.FC<Props> = ({
  activeSchool, anoLetivoPeriodoId = '', anoLetivo, anoLetivoSituacao,
}) => {
  const [anoEncerradoServidor, setAnoEncerradoServidor] = useState(false);
  const anoEncerrado = anoLetivoSituacao === 'Encerrado' || anoEncerradoServidor;
  const [carregando, setCarregando] = useState(true);
  const [vinculos, setVinculos] = useState<VinculoProfessorTurma[]>([]);
  const [turmas, setTurmas] = useState<OpcaoTurmaVinculo[]>([]);
  const [componentes, setComponentes] = useState<OpcaoComponenteVinculo[]>([]);
  const [professores, setProfessores] = useState<OpcaoProfessorVinculo[]>([]);
  const [buscaTurma, setBuscaTurma] = useState('');
  const [blocos, setBlocos] = useState<Record<string, BlocoTurma>>({});
  const [salvandoTurmaId, setSalvandoTurmaId] = useState<string | null>(null);
  const [removendo, setRemovendo] = useState<{
    turma: OpcaoTurmaVinculo;
    linha: LinhaVinculo;
  } | null>(null);
  const [justificativa, setJustificativa] = useState('');
  // Tela 1 = seleção de turmas; tela 2 = vínculos da turma escolhida.
  const [turmaSelecionadaId, setTurmaSelecionadaId] = useState<string | null>(null);
  const [conferencia, setConferencia] = useState(false);
  const [layout, setLayout] = useLayoutTurmas();
  const { filtradas: filtraveis, filtro } = useFiltroTurmas(
    turmas.map((t) => ({
      id: t.id,
      codigo: `${t.codigo} ${t.nomeSimples}`,
      etapa: t.anoSerieEtapa,
      nivel: t.nivel,
      turno: t.turno,
    })),
  );

  /**
   * Carrega todas as turmas do ano e monta um bloco por turma.
   * Ao recarregar depois de salvar uma turma, `preservar` mantém as
   * edições ainda não salvas das outras turmas.
   */
  const carregar = useCallback(async (
    preservar?: Record<string, BlocoTurma>,
  ) => {
    setCarregando(true);
    const res = await fetchVinculosProfessores(activeSchool.id, anoLetivoPeriodoId);
    setVinculos(res.vinculos);
    setTurmas(res.turmas);
    setComponentes(res.componentes);
    setProfessores(res.professores);
    setAnoEncerradoServidor(res.anoEncerrado);
    if (res.error) mostrarToast(res.error, 'error');
    const novos: Record<string, BlocoTurma> = {};
    for (const turma of res.turmas) {
      const guardado = preservar?.[turma.id];
      novos[turma.id] = guardado && blocoAlterado(guardado)
        ? guardado
        : blocoDe(montarLinhasTurma(
          turma, res.vinculos, res.componentes,
          activeSchool.id, anoLetivoPeriodoId,
        ));
    }
    setBlocos(novos);
    setCarregando(false);
  }, [activeSchool.id, anoLetivoPeriodoId]);

  useEffect(() => { void carregar(); }, [carregar]);

  const componentesDaTurma = useCallback((idTurma: string) => {
    // Uma opção por disciplina (nome limpo), preferindo a que tem
    // disciplina ligada: duplicada por nível/código some da lista.
    const porNome = new Map<string, OpcaoComponenteVinculo>();
    for (const c of componentes) {
      if (c.turmaId !== idTurma) continue;
      const chave = nomeLimpoDisciplina(c.nome);
      if (!chave) continue;
      const atual = porNome.get(chave);
      if (!atual || (!atual.disciplinaId && c.disciplinaId)) {
        porNome.set(chave, c);
      }
    }
    return [...porNome.values()].sort((a, b) =>
      nomeLimpoDisciplina(a.nome)
        .localeCompare(nomeLimpoDisciplina(b.nome), 'pt-BR'));
  }, [componentes]);

  const turmasFiltradas = useMemo(() => {
    const idsFiltro = new Set(filtraveis.map((t) => t.id));
    const busca = buscaTurma.trim().toLocaleLowerCase('pt-BR');
    return turmas.filter((t) => idsFiltro.has(t.id) && (!busca
      || `${t.codigo} ${t.nome} ${t.nomeSimples} ${t.turno} ${t.anoSerieEtapa} ${t.nivel} ${t.tipoEnsino} ${t.tipoTurma}`
        .toLocaleLowerCase('pt-BR')
        .includes(busca)));
  }, [buscaTurma, turmas, filtraveis]);

  const turmasComAlteracao = useMemo(
    () => turmas.filter((t) => alteracaoEfetiva(blocos[t.id])).length,
    [blocos, turmas],
  );

  const mudarLinha = (turmaId: string, chave: string, patch: Partial<LinhaVinculo>) =>
    setBlocos((atuais) => {
      const bloco = atuais[turmaId];
      if (!bloco) return atuais;
      return {
        ...atuais,
        [turmaId]: {
          ...bloco,
          linhas: bloco.linhas.map((l) =>
            l.chave === chave ? { ...l, ...patch } : l),
        },
      };
    });

  const novoVinculo = (turma: OpcaoTurmaVinculo) => {
    if (anoEncerrado || salvandoTurmaId) return;
    setBlocos((atuais) => {
      const bloco = atuais[turma.id] ?? blocoDe([]);
      return {
        ...atuais,
        [turma.id]: {
          ...bloco,
          linhas: [...bloco.linhas, {
            ...vinculoProfessorVazio(),
            chave: novaChave(),
            escolaId: activeSchool.id,
            periodoLetivoId: anoLetivoPeriodoId,
            turmaId: turma.id,
            turmaNome: nomeTurma(turma),
            remover: false,
            justificativaRemocao: '',
          }],
        },
      };
    });
  };

  const pedirRemocao = (turma: OpcaoTurmaVinculo, linha: LinhaVinculo) => {
    if (anoEncerrado || salvandoTurmaId) return;
    if (!linha.id) {
      // Linha ainda não salva: só sai da lista, sem histórico.
      setBlocos((atuais) => {
        const bloco = atuais[turma.id];
        if (!bloco) return atuais;
        return {
          ...atuais,
          [turma.id]: {
            ...bloco,
            linhas: bloco.linhas.filter((l) => l.chave !== linha.chave),
          },
        };
      });
      return;
    }
    setRemovendo({ turma, linha });
    setJustificativa(linha.justificativaRemocao || '');
  };

  const confirmarRemocao = () => {
    if (!removendo) return;
    if (textoPuroJustificativa(justificativa).length < 3) {
      mostrarToast('Informe a justificativa. Sem justificativa, o vínculo não é removido.', 'warning');
      return;
    }
    mudarLinha(removendo.turma.id, removendo.linha.chave, {
      remover: true,
      justificativaRemocao: justificativa,
    });
    setRemovendo(null);
    setJustificativa('');
  };

  const salvarTurma = async (turma: OpcaoTurmaVinculo) => {
    const bloco = blocos[turma.id];
    if (!bloco || salvandoTurmaId || anoEncerrado || !alteracaoEfetiva(bloco)) return;
    const erroValidacao = erroValidacaoDe(bloco);
    if (erroValidacao) {
      mostrarToast(erroValidacao, 'warning');
      return;
    }
    const { removidas, paraSalvar } = mudancasDoBloco(bloco);
    if (!removidas.length && !paraSalvar.length) return;

    // A aba Conferência é a confirmação: só chega aqui sem pendências.
    // Edições não salvas das outras turmas sobrevivem ao recarregar.
    const preservar = { ...blocos };
    delete preservar[turma.id];

    setSalvandoTurmaId(turma.id);
    iniciarProcessando();
    const erros: string[] = [];
    // Remover primeiro libera o componente para um vínculo substituto.
    for (const linha of removidas) {
      const res = await encerrarVinculoProfessor(
        activeSchool.id, anoLetivoPeriodoId, linha.id,
        linha.justificativaRemocao,
      );
      if (!res.success) {
        erros.push(`${linha.componenteNome}: ${res.error || 'erro ao remover'}`);
      }
    }
    for (const linha of paraSalvar) {
      const res = await salvarVinculoProfessor(
        activeSchool.id, anoLetivoPeriodoId, linha,
      );
      if (!res.success) {
        erros.push(`${linha.componenteNome}: ${res.error || 'erro ao salvar'}`);
      }
    }
    pararProcessando();
    setSalvandoTurmaId(null);
    if (erros.length) {
      mostrarToast(`Parte não foi salva: ${erros.join(' · ')}`, 'error');
    } else {
      mostrarToast(`Vínculos de ${nomeTurma(turma)} salvos.`, 'success');
    }
    setConferencia(false);
    await carregar(preservar);
  };

  if (carregando) {
    return <CarregandoPadrao tela="Atribuir Professores" className="my-6" />;
  }

  const dadoTurma = (rotuloDado: string, valor?: string) => (
    <div className="min-w-0">
      <p className="text-[11px] font-black uppercase tracking-wide text-slate-500">
        {rotuloDado}
      </p>
      <p className="break-words text-sm font-extrabold text-slate-900">
        {valor || 'Não informado'}
      </p>
    </div>
  );

  const renderLinha = (
    turma: OpcaoTurmaVinculo,
    linha: LinhaVinculo,
    opcoesComponentes: OpcaoComponenteVinculo[],
  ) => {
    const bloqueada = anoEncerrado || Boolean(salvandoTurmaId)
      || linha.remover || linha.situacao === 'Encerrado';
    const situacao = situacaoLinha(linha);
    const linhaPreenchida = !linha.remover && linha.situacao !== 'Encerrado'
      && Boolean(linha.servidorId || linha.dataInicio || linha.dataFim || linha.id);
    return (
      <article
        key={linha.chave}
        className={`relative rounded-3xl border p-3.5 pl-4 shadow-[0_6px_20px_rgba(12,50,111,0.06)] transition sm:p-4 sm:pl-5 ${
          linha.remover
            ? 'border-red-200 bg-red-50/70 before:bg-red-500'
            : 'border-[#0C326F]/10 bg-gradient-to-br from-white to-[#eef6ff] before:bg-[#12A437]'
        } before:absolute before:inset-y-0 before:left-0 before:w-1.5 before:rounded-l-3xl`}
      >
        <div className="mb-2 flex items-center justify-between gap-2 lg:hidden">
          <strong className="min-w-0 truncate text-sm text-[#0C326F]">
            {linha.componenteNome || 'Novo vínculo'}
          </strong>
          <span className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-black ${seloSituacao(situacao)}`}>
            {situacao}
          </span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1.1fr_1.3fr_0.95fr_0.95fr_minmax(10rem,auto)] lg:items-end">
          <label>
            <span className={`${rotulo} lg:sr-only`}>Componente curricular</span>
            <select
              className={`${campo}${campoInvalido(linhaPreenchida && !linha.disciplinaId)}`}
              aria-invalid={linhaPreenchida && !linha.disciplinaId}
              disabled={bloqueada}
              value={`${linha.componenteId}|${linha.disciplinaId}`}
              onChange={(e) => {
                const [componenteId, disciplinaId] = e.target.value.split('|');
                const componente = opcoesComponentes.find((c) =>
                  c.componenteId === componenteId
                  && c.disciplinaId === disciplinaId);
                mudarLinha(turma.id, linha.chave, {
                  componenteId: componenteId || '',
                  disciplinaId: disciplinaId || '',
                  componenteNome: componente?.nome ?? '',
                });
              }}
            >
              <option value="|">Selecione o componente</option>
              {linha.componenteNome && !opcoesComponentes.some((c) =>
                c.componenteId === linha.componenteId
                && c.disciplinaId === linha.disciplinaId) && (
                <option value={`${linha.componenteId}|${linha.disciplinaId}`}>
                  {linha.componenteNome}
                </option>
              )}
              {opcoesComponentes.map((componente) => (
                <option
                  key={`${componente.componenteId}|${componente.disciplinaId}`}
                  value={`${componente.componenteId}|${componente.disciplinaId}`}
                  disabled={!componente.disciplinaId}
                >
                  {componente.nome}
                  {componente.codigo ? ` · ${componente.codigo}` : ''}
                  {!componente.disciplinaId ? ' · sem disciplina ligada' : ''}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span className={`${rotulo} lg:sr-only`}>Professor(a)</span>
            <select
              className={`${campo}${campoInvalido(linhaPreenchida && !linha.servidorId)}`}
              aria-invalid={linhaPreenchida && !linha.servidorId}
              disabled={bloqueada}
              value={linha.servidorId}
              onChange={(e) => {
                const professor = professores.find((p) => p.id === e.target.value);
                mudarLinha(turma.id, linha.chave, {
                  servidorId: e.target.value,
                  professorNome: professor?.nome ?? '',
                });
              }}
            >
              <option value="">Selecione o professor(a)</option>
              {linha.servidorId && linha.professorNome
                && !professores.some((professor) =>
                  professor.id === linha.servidorId) && (
                <option value={linha.servidorId}>{linha.professorNome}</option>
              )}
              {professores.map((professor) => (
                <option
                  key={professor.id}
                  value={professor.id}
                  disabled={professor.situacao !== 'Ativo'
                    && professor.id !== linha.servidorId}
                >
                  {professor.nome} · {documentoProfessor(professor)}
                  {professor.situacao !== 'Ativo'
                    ? ` · ${professor.situacao}` : ''}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span className={`${rotulo} lg:sr-only`}>Data de início</span>
            <input
              className={`${campo}${campoInvalido(linhaPreenchida && !linha.dataInicio)}`}
              aria-invalid={linhaPreenchida && !linha.dataInicio}
              type="date"
              disabled={bloqueada}
              value={linha.dataInicio}
              onChange={(e) => mudarLinha(turma.id, linha.chave, {
                dataInicio: e.target.value,
              })}
            />
          </label>
          <label>
            <span className={`${rotulo} lg:sr-only`}>Data de término</span>
            <input
              className={campo}
              type="date"
              disabled={bloqueada}
              value={linha.dataFim}
              min={linha.dataInicio || undefined}
              onChange={(e) => mudarLinha(turma.id, linha.chave, {
                dataFim: e.target.value,
              })}
            />
          </label>

          <div className="flex items-center justify-between gap-2.5 sm:col-span-2 lg:col-span-1 lg:justify-end">
            {linha.remover ? (
              <button
                type="button"
                title="Desfazer remoção"
                aria-label="Desfazer remoção"
                disabled={Boolean(salvandoTurmaId)}
                onClick={() => mudarLinha(turma.id, linha.chave, {
                  remover: false, justificativaRemocao: '',
                })}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-[#0C326F]/25 bg-white px-3 text-[#0C326F] lg:min-w-11 lg:px-0 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Undo2 className="h-4 w-4" />
              </button>
            ) : linha.situacao !== 'Encerrado' ? (
              <button
                type="button"
                title="Excluir associação"
                aria-label={`Excluir associação de ${linha.componenteNome || 'componente'} em ${nomeTurma(turma)}`}
                disabled={anoEncerrado || Boolean(salvandoTurmaId)}
                onClick={() => pedirRemocao(turma, linha)}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-red-200 bg-white px-3 text-red-700 transition hover:bg-red-50 lg:min-w-11 lg:px-0 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
                <span className="text-xs font-extrabold lg:hidden">Excluir</span>
              </button>
            ) : (
              <span
                title="Vínculo encerrado: somente consulta"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 text-slate-400 lg:min-w-11 lg:px-0"
              >
                <Trash2 className="h-4 w-4" />
                <span className="text-xs font-extrabold lg:hidden">Encerrado</span>
              </span>
            )}
            <span className={`hidden shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-black lg:inline-flex ${seloSituacao(situacao)}`}>
              {situacao}
            </span>
          </div>
        </div>

        {linha.remover && (
          <div className="mt-3 rounded-xl bg-white p-3 text-xs font-semibold text-red-800">
            <strong>Remoção ao salvar · justificativa:</strong>{' '}
            <JustificativaFormatada valor={linha.justificativaRemocao} />
          </div>
        )}
        {linha.situacao === 'Encerrado' && linha.justificativaEncerramento
          && !/migra/i.test(linha.justificativaEncerramento) && (
          <div className="mt-3 rounded-xl bg-white p-3 text-xs font-semibold text-slate-700">
            <strong>Justificativa da remoção:</strong>{' '}
            <JustificativaFormatada valor={linha.justificativaEncerramento} />
            {linha.encerradoPorNome && (
              <span> · {linha.encerradoPorNome}</span>
            )}
            {linha.encerradoEm && (
              <span> · {dataHoraBr(linha.encerradoEm)}</span>
            )}
          </div>
        )}
      </article>
    );
  };

  const abrirTurma = (turmaId: string) => {
    setTurmaSelecionadaId(turmaId);
    setConferencia(false);
  };

  const voltarSelecao = () => {
    // Alterações não salvas ficam guardadas no bloco da turma e o
    // card dela avisa na tela de seleção.
    setTurmaSelecionadaId(null);
    setConferencia(false);
  };

  /** Tela 2: vínculos só da turma escolhida, sem abas. */
  const renderTurmaSelecionada = (turma: OpcaoTurmaVinculo) => {
    const bloco = blocos[turma.id] ?? blocoDe([]);
    const alterado = alteracaoEfetiva(bloco);
    const pendencias = pendenciasDoBloco(bloco);
    const preenchidas = totalComProfessorDe(bloco.linhas);
    const opcoesComponentes = componentesDaTurma(turma.id);
    const historico = historicoDaTurma(turma.id, vinculos);
    const salvandoEsta = salvandoTurmaId === turma.id;
    const { removidas, paraSalvar } = mudancasDoBloco(bloco);
    const resumoConferencia: { titulo: string; itens: [string, string][] }[] = [
      {
        titulo: 'Turma',
        itens: [
          ['Turma', nomeOficialTurma(turma)
            ? `${nomeTurma(turma)} · ${nomeOficialTurma(turma)}`
            : nomeTurma(turma)],
          ['Código', turma.codigo || 'Não informado'],
          ['Etapa', turma.anoSerieEtapa || 'Não informado'],
          ['Nível de ensino', turma.nivel || 'Não informado'],
          ['Turno', turma.turno || 'Não informado'],
          ['Ano letivo', turma.anoLetivo || (anoLetivo ? String(anoLetivo) : 'Não informado')],
        ],
      },
      {
        titulo: 'Vínculos',
        itens: [
          ...(paraSalvar.map((l) => [
            l.componenteNome || 'Componente',
            `${l.professorNome || 'Sem professor(a)'} · ${dataBr(l.dataInicio)} até ${dataBr(l.dataFim)}`,
          ] as [string, string])),
          ...(removidas.map((l) => [
            `Remover · ${l.componenteNome}`,
            `${l.professorNome} · ${textoPuroJustificativa(l.justificativaRemocao)}`,
          ] as [string, string])),
          ...(paraSalvar.length === 0 && removidas.length === 0
            ? [['Vínculos', 'Nenhuma alteração para salvar.'] as [string, string]]
            : []),
        ],
      },
    ];
    return (
      <section className="overflow-hidden rounded-[1.75rem] border border-[#0C326F]/10 bg-white shadow-[0_16px_40px_rgba(12,50,111,0.12)]">
        <header className="bg-gradient-to-r from-[#0C326F] via-[#0C326F] to-[#12A437] px-4 py-4 text-white sm:px-5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={voltarSelecao}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white/15 px-3 text-xs font-extrabold text-white"
            >
              <ArrowLeft className="h-4 w-4" /> Turmas
            </button>
            <h2 className="flex min-w-0 flex-1 items-center gap-2 text-base font-black">
              <CalendarDays className="h-4 w-4 shrink-0 text-[#12A437]" />
              <span className="break-words">
                {nomeTurma(turma)}
                {nomeOficialTurma(turma) && (
                  <span className="font-bold text-white/80">
                    {' '}· {nomeOficialTurma(turma)}
                  </span>
                )}
              </span>
            </h2>
            {alterado && (
              <span className="shrink-0 rounded-full bg-amber-300 px-2 py-0.5 text-[10px] font-black text-amber-950">
                Alterações não salvas
              </span>
            )}
            <span className="shrink-0 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-black">
              {preenchidas} vínculo(s) preenchido(s)
            </span>
          </div>
        </header>

        <div className="space-y-4 p-4 sm:p-5">
          <div className="grid grid-cols-2 gap-2.5 rounded-3xl border border-[#0C326F]/10 bg-[#f4f8fd] p-3 sm:gap-3 sm:p-4 lg:grid-cols-4">
            {dadoTurma('Código', turma.codigo)}
            {dadoTurma('Etapa', turma.anoSerieEtapa)}
            {dadoTurma('Nível de ensino', turma.nivel)}
            {dadoTurma('Turno', turma.turno)}
            {dadoTurma('Tipo de turma', turma.tipoTurma)}
            {dadoTurma('Tipo de ensino', turma.tipoEnsino)}
            {dadoTurma(
              'Ano letivo',
              turma.anoLetivo || (anoLetivo ? String(anoLetivo) : ''),
            )}
            {dadoTurma('Endereço', turma.endereco)}
          </div>

          {!conferencia ? (
            <div className="space-y-3">
              <p className="rounded-2xl border border-[#12A437]/20 bg-[#eefaf1] p-3.5 text-xs font-semibold leading-relaxed text-[#0C326F]">
                Depois da data de término, a turma simplesmente some para o
                professor. Antes do início, também não aparece. Remover
                vínculo salvo exige justificativa.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="min-w-0 flex-1 text-sm font-black text-[#0C326F]">
                  Associação de professores
                </h3>
                <button
                  type="button"
                  disabled={anoEncerrado || Boolean(salvandoTurmaId)}
                  onClick={() => novoVinculo(turma)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#12A437] px-4 text-xs font-extrabold text-white disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  <Plus className="h-4 w-4" /> Novo vínculo
                </button>
              </div>

              {opcoesComponentes.length === 0 && (
                <p className="rounded-xl bg-amber-50 p-3 text-xs font-bold text-amber-800">
                  Esta turma ainda não tem componentes do Programa Curricular para vincular.
                </p>
              )}

              {bloco.linhas.length > 0 && (
                <div className="hidden grid-cols-[1.1fr_1.3fr_0.95fr_0.95fr_minmax(10rem,auto)] gap-3 px-3 text-[11px] font-black uppercase tracking-wide text-slate-500 lg:grid">
                  <span>Componente curricular</span>
                  <span>Professor(a)</span>
                  <span>Data de início</span>
                  <span>Data de término</span>
                  <span className="sr-only">Excluir</span>
                </div>
              )}

              <div className="space-y-3">
                {bloco.linhas.map((linha) =>
                  renderLinha(turma, linha, opcoesComponentes))}
              </div>

              {bloco.linhas.length === 0 && (
                <p className="text-center text-sm font-bold text-slate-700">
                  Nenhuma associação nesta turma. Use Novo vínculo.
                </p>
              )}

              {historico.length > 0 && (
                <details className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <summary className="flex min-h-8 cursor-pointer items-center gap-2 text-sm font-black text-[#0C326F]">
                    <History className="h-4 w-4 shrink-0 text-[#12A437]" />
                    Histórico de atualização · {nomeTurma(turma)}
                    <span className="text-xs font-bold text-slate-600">
                      ({historico.length})
                    </span>
                  </summary>
                  <div className="mt-3 space-y-3">
                    {historico.map((evento) => (
                      <article key={evento.chave} className="border-l-4 border-[#12A437]/50 pl-3">
                        <p className="text-sm font-extrabold text-slate-900">{evento.titulo}</p>
                        <p className="text-xs font-semibold text-slate-600">
                          {dataHoraBr(evento.quando)}
                          {evento.autor ? ` · ${evento.autor}` : ''}
                        </p>
                        {evento.justificativa && (
                          <div className="mt-1 text-xs font-semibold text-slate-700">
                            <strong>Justificativa:</strong>{' '}
                            <JustificativaFormatada valor={evento.justificativa} />
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                </details>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <h3 className="text-base font-black text-slate-900">Conferência</h3>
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
                  {pendencias.map((texto) => (
                    <div key={texto} className="flex flex-wrap items-center gap-3 rounded-xl bg-white px-3 py-2">
                      <span className="min-w-0 flex-1 text-xs font-bold text-red-800">{texto}</span>
                      <button
                        type="button"
                        onClick={() => setConferencia(false)}
                        className="min-h-11 rounded-xl bg-[#0C326F] px-4 text-xs font-extrabold text-white"
                      >
                        Corrigir
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="flex items-center gap-2 rounded-2xl border border-green-200 bg-green-50 p-4 text-sm font-black text-green-800">
                  <Check className="h-4 w-4" />
                  {alterado
                    ? 'Tudo conferido, sem pendências. Pode confirmar e salvar.'
                    : 'Sem alterações para salvar nesta turma.'}
                </p>
              )}
              {resumoConferencia.map((grupo) => (
                <div key={grupo.titulo} className="overflow-hidden rounded-2xl border border-slate-200">
                  <div className="flex items-center justify-between gap-3 bg-[#eef4fb] px-4 py-2">
                    <h4 className="text-xs font-black uppercase tracking-wide text-[#0C326F]">{grupo.titulo}</h4>
                    {grupo.titulo === 'Vínculos' && (
                      <button
                        type="button"
                        onClick={() => setConferencia(false)}
                        className="min-h-11 px-2 text-xs font-extrabold text-[#0C326F] underline"
                      >
                        Corrigir
                      </button>
                    )}
                  </div>
                  <dl>
                    {grupo.itens.map(([rotuloItem, valor], indice) => (
                      <div
                        key={`${rotuloItem}-${indice}`}
                        className="grid grid-cols-1 gap-0.5 border-t border-slate-100 px-4 py-2 sm:grid-cols-[220px_1fr] sm:gap-3"
                      >
                        <dt className="text-[11px] font-black uppercase tracking-wide text-slate-500">{rotuloItem}</dt>
                        <dd className="break-words text-sm font-bold text-slate-800">{valor}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
            </div>
          )}

          <div className="sticky bottom-2 z-10 flex flex-wrap items-center gap-2 rounded-3xl border border-[#0C326F]/10 bg-white/95 p-3 shadow-[0_12px_32px_rgba(12,50,111,0.16)] backdrop-blur">
            <span className="min-w-0 flex-1 text-xs font-semibold text-slate-600">
              {alterado && pendencias.length > 0
                ? `${pendencias.length} pendência(s) para corrigir antes de confirmar.`
                : alterado
                  ? 'Salvar abre a Conferência antes de gravar.'
                  : 'Sem alterações nesta turma.'}
            </span>
            {!conferencia ? (
              <button
                type="button"
                disabled={!alterado || Boolean(salvandoTurmaId) || anoEncerrado}
                onClick={() => setConferencia(true)}
                className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-[#12A437] px-5 text-sm font-extrabold text-white shadow-[0_8px_20px_rgba(18,164,55,0.35)] transition active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none sm:flex-none"
              >
                <Save className="h-4 w-4" />
                {`Salvar ${nomeTurma(turma)}`}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setConferencia(false)}
                  className="min-h-11 rounded-xl border border-slate-300 px-4 text-xs font-extrabold text-[#0C326F]"
                >
                  Voltar aos vínculos
                </button>
                <button
                  type="button"
                  disabled={!alterado || pendencias.length > 0
                    || Boolean(salvandoTurmaId) || anoEncerrado}
                  onClick={() => void salvarTurma(turma)}
                  className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-[#12A437] px-5 text-sm font-extrabold text-white shadow-[0_8px_20px_rgba(18,164,55,0.35)] transition active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none sm:flex-none"
                >
                  <Save className="h-4 w-4" />
                  {salvandoEsta ? 'Salvando…' : 'Confirmar e salvar'}
                </button>
              </>
            )}
          </div>
        </div>
      </section>
    );
  };

  const turmaSelecionada = turmas.find((t) => t.id === turmaSelecionadaId);

  return (
    <div className="space-y-4 pb-6">
      <div className="relative overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-[#0C326F] via-[#103f85] to-[#12A437] px-4 py-5 text-white shadow-[0_16px_40px_rgba(12,50,111,0.22)] sm:px-6">
        <div aria-hidden className="pointer-events-none absolute -right-10 -top-14 h-40 w-40 rounded-full bg-white/10" />
        <div aria-hidden className="pointer-events-none absolute -bottom-16 right-24 h-32 w-32 rounded-full bg-[#12A437]/30" />
        <h1 className="relative flex items-center gap-2.5 text-2xl font-black tracking-tight">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/15">
            <Link2 className="h-5 w-5 text-white" />
          </span>
          Atribuir Professores
        </h1>
        <p className="relative mt-2 max-w-2xl text-sm font-semibold leading-relaxed text-white/85">
          {turmaSelecionada
            ? `Vínculos de ${nomeTurma(turmaSelecionada)}`
            : 'Selecione a turma e atribua cada componente ao professor, com início e término.'}
          {anoLetivo ? ` · Ano Letivo ${anoLetivo}` : ''}
          {!turmaSelecionada && turmas.length > 0
            ? ` · ${turmasFiltradas.length} de ${turmas.length} turma(s)`
            : ''}
          {turmasComAlteracao > 0
            ? ` · ${turmasComAlteracao} turma(s) com alterações não salvas`
            : ''}
        </p>
      </div>

      {anoEncerrado && (
        <div className={`${cartao} text-sm font-bold text-slate-700`}>
          Ano letivo encerrado: somente consulta dos vínculos.
        </div>
      )}

      {professores.length === 0 && turmas.length > 0 && (
        <p className="rounded-xl bg-amber-50 p-3 text-xs font-bold text-amber-800">
          Nenhuma pessoa com cargo Professor(a) em Servidores nesta escola.
        </p>
      )}

      {turmaSelecionada ? (
        renderTurmaSelecionada(turmaSelecionada)
      ) : (
        <>
          <section className={`${cartao} space-y-3`}>
            <label className="relative block">
              <span className={rotulo}>Pesquisar turma</span>
              <Search className="pointer-events-none absolute bottom-3 left-3 h-4 w-4 text-slate-500" />
              <input
                value={buscaTurma}
                onChange={(e) => setBuscaTurma(e.target.value)}
                placeholder="Nome simples, nome oficial, código, etapa, nível ou turno"
                className={`${campo} pl-9`}
              />
            </label>
            <FiltroTurmas filtro={filtro} />
            <div className="flex justify-end">
              <TurmasLayoutToggle layout={layout} onTrocar={setLayout} />
            </div>
          </section>

          {turmas.length === 0 ? (
            <section className={cartao}>
              <p className="text-sm font-bold text-slate-700">
                Nenhuma turma neste ano letivo para atribuir professores.
              </p>
            </section>
          ) : turmasFiltradas.length === 0 ? (
            <section className={cartao}>
              <p className="text-sm font-bold text-slate-700">
                Nenhuma turma encontrada para esse filtro.
              </p>
            </section>
          ) : (
            <div className={classeLayoutTurmas(layout)}>
              {turmasFiltradas.map((turma) => {
                const bloco = blocos[turma.id];
                const preenchidas = bloco
                  ? totalComProfessorDe(bloco.linhas)
                  : 0;
                const alterado = alteracaoEfetiva(bloco);
                return (
                  <TurmaCardQuadrado
                    key={turma.id}
                    nome={nomeTurma(turma)}
                    codigo={nomeOficialTurma(turma) || turma.codigo}
                    etapa={turma.anoSerieEtapa}
                    turno={turma.turno}
                    detalhe={`${preenchidas} vínculo(s) preenchido(s)${
                      alterado ? ' · alterações não salvas' : ''}`}
                    apenasCard
                    onSelecionar={() => abrirTurma(turma.id)}
                    onEditar={() => abrirTurma(turma.id)}
                    tituloEditar="Atribuir professores"
                  />
                );
              })}
            </div>
          )}
        </>
      )}

      {removendo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3">
          <section className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-black text-slate-900">
                  Remover associação
                </h2>
                <p className="mt-1 text-sm font-semibold text-slate-700">
                  {removendo.linha.professorNome} · {removendo.linha.componenteNome} ·{' '}
                  {nomeTurma(removendo.turma)}
                </p>
              </div>
              <button
                type="button"
                aria-label="Cancelar remoção"
                onClick={() => setRemovendo(null)}
                className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-slate-300 text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="mt-4 block">
              <span className={rotulo}>Justificativa obrigatória</span>
              <EditorJustificativa
                value={justificativa}
                onChange={setJustificativa}
                placeholder="Por que este vínculo será removido?"
                ariaLabel="Justificativa para remover o vínculo"
              />
            </label>
            <p className="mt-2 text-xs font-semibold text-slate-600">
              Sem justificativa, o vínculo não é removido. Ela fica no histórico
              da turma com autor e data ao salvar.
            </p>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setRemovendo(null)}
                className="min-h-11 rounded-xl border border-slate-300 px-4 text-sm font-extrabold text-[#0C326F]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={textoPuroJustificativa(justificativa).length < 3}
                onClick={confirmarRemocao}
                className="min-h-11 rounded-xl bg-red-600 px-4 text-sm font-extrabold text-white disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                Remover ao salvar
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
