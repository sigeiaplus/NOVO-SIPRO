import { ordenarTurmas } from './ordenacao';
import { limparMensagemTecnica } from './mensagemLimpa';
import { periodoAnoLetivoSelecionado } from './anoLetivoFiltro';
// horariosAulasApi.ts
//
// Horários das turmas e geração de aulas reais no SIPRO+.
//
// Contrato real do banco (inspecionado via PostgREST em 2026-12-08):
//   horarios(id uuid, turma_id uuid, dia_semana int 1=seg..7=dom, slot int,
//            hora_inicio time, hora_fim time, disciplina text, professor_id uuid,
//            criado_em timestamptz)
//   aulas(id uuid, data date, nome text (tema), descricao text (conteúdo),
//         status text, turma_id uuid, professor_id uuid, turma_disciplina_id uuid,
//         divisao_id text, reposicao bool, created_at timestamptz, ...)
//   calendario_escolar(id uuid, escola_id uuid, data date, data_fim date,
//                      tipo text, descricao text)
//   periodos_letivos(id text, escola_id, nome, ano_administrativo, data_inicial, data_final)
//   divisoes(id text, escola_id, nome, ordem, data_inicio, data_fim, situacao)
//
// Nenhuma tabela nova é criada: os horários usam `horarios` e as aulas usam
// `aulas` (o mesmo registro lido pelo SIDED+ em `aulas.nome` / `aulas.descricao`).

import { getSupabaseClient } from './supabase';
import type { Divisao } from '../types/matrizCurricular';

// ─────────────────────────────────────────────
// Tipos
// ─────────────────────────────────────────────

export interface TurmaHorario {
  id: string;
  nome: string;
  nomeSimples?: string | null;
  codigo: string | null;
  turno: string | null;
  escolaId: string | null;
  periodoLetivoId: string | null;
}

export interface HorarioAula {
  id: string;
  turmaId: string;
  diaSemana: number;
  slot: number;
  horaInicio: string;
  horaFim: string;
  disciplina: string;
  /** Vínculo real em `turma_disciplinas`. Nulo em horários antigos. */
  turmaDisciplinaId: string | null;
  professorId: string | null;
}

export interface AulaRegistro {
  id: string;
  turmaId: string | null;
  turmaDisciplinaId: string | null;
  data: string | null;
  nome: string | null;
  descricao: string | null;
  status: string | null;
  divisaoId: string | null;
  professorId: string | null;
  reposicao: boolean;
  aulaOrigemId: string | null;
}

export interface PeriodoLetivoJanela {
  id: string;
  nome: string;
  dataInicial: string | null;
  dataFinal: string | null;
}

export interface CalendarioBloqueio {
  data: string;
  dataFim: string | null;
  tipo: string;
  descricao: string | null;
}

export interface PlanejamentoAulas {
  datas: string[];
  proximoNumero: number;
  avisos: string[];
}

export const DIAS_SEMANA = [
  { id: 1, nome: 'Segunda-feira', curto: 'SEG' },
  { id: 2, nome: 'Terça-feira', curto: 'TER' },
  { id: 3, nome: 'Quarta-feira', curto: 'QUA' },
  { id: 4, nome: 'Quinta-feira', curto: 'QUI' },
  { id: 5, nome: 'Sexta-feira', curto: 'SEX' },
  { id: 6, nome: 'Sábado', curto: 'SÁB' },
  { id: 7, nome: 'Domingo', curto: 'DOM' },
];

export const CONTEUDO_PADRAO_AULA = 'Cumprimento de carga horária';

// ─────────────────────────────────────────────
// Utilitários
// ─────────────────────────────────────────────

/** Compara nomes de disciplina ignorando acentos, caixa e pontuação. */
export function normalizarDisciplina(nome?: string | null): string {
  return (nome || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function novoIdUuid(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** Data no formato YYYY-MM-DD a partir de componentes locais (sem fuso). */
function formatarData(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function dataLocal(iso: string): Date {
  const [ano, mes, dia] = iso.split('-').map((n) => Number(n));
  return new Date(ano, (mes || 1) - 1, dia || 1);
}

/** Dia da semana ISO: 1=segunda ... 7=domingo. */
function diaSemanaIso(d: Date): number {
  return ((d.getDay() + 6) % 7) + 1;
}

function diaSeguinte(iso: string): string {
  const d = dataLocal(iso);
  d.setDate(d.getDate() + 1);
  return formatarData(d);
}

function dataValida(iso?: string | null): iso is string {
  if (!iso) return false;
  return /^\d{4}-\d{2}-\d{2}/.test(iso.slice(0, 10));
}

/** Tipos do calendário escolar que suspendem aula. */
function tipoSemAula(tipo?: string | null): boolean {
  const t = normalizarDisciplina(tipo);
  if (!t) return false;
  if (t.startsWith('feriado')) return true;
  return ['recesso', 'ferias', 'feriasescolares', 'naoletivo', 'pontofacultativo'].includes(t);
}

// ─────────────────────────────────────────────
// Consultas
// ─────────────────────────────────────────────

export async function fetchTurmasDaEscolaHorarios(
  escolaId: string
): Promise<{ data: TurmaHorario[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { data: [], error: 'Sistema indisponível no momento. Tente novamente.' };

  let consulta = client
    .from('turmas')
    .select('id,nome,nome_simples,codigo,turno,escola_id,periodo_letivo_id')
    .eq('escola_id', escolaId);
  const periodoAnoLetivo = periodoAnoLetivoSelecionado(escolaId);
  if (periodoAnoLetivo) consulta = consulta.eq('periodo_letivo_id', periodoAnoLetivo);
  const { data, error } = await consulta.order('nome', { ascending: true });

  if (error) return { data: [], error: 'Erro ao consultar turmas. Tente novamente.' };

  return {
    data: ordenarTurmas((data ?? []).map((t: any) => ({
      id: String(t.id),
      nome: t.nome ?? '',
      nomeSimples: t.nome_simples ?? null,
      codigo: t.codigo ?? null,
      turno: t.turno ?? null,
      escolaId: t.escola_id ?? null,
      periodoLetivoId: t.periodo_letivo_id ?? null,
    }))),
    error: null,
  };
}

// `horarios.turma_disciplina_id` é o vínculo oficial com `turma_disciplinas`.
// Enquanto a coluna não existir no banco, a leitura e a gravação usam o
// formato antigo (somente `disciplina` texto) e a tela avisa a diferença.
let horarioTemVinculo: boolean | null = null;
const ERRO_COLUNA_VINCULO = /turma_disciplina_id/i;

export async function fetchHorariosDaTurma(
  turmaId: string
): Promise<{ data: HorarioAula[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { data: [], error: 'Sistema indisponível no momento. Tente novamente.' };
  if (!turmaId) return { data: [], error: null };

  const semVinculo = 'id,turma_id,dia_semana,slot,hora_inicio,hora_fim,disciplina,professor_id';
  const comVinculo = `${semVinculo},turma_disciplina_id`;

  const consultar = (colunas: string) =>
    client
      .from('horarios')
      .select(colunas)
      .eq('turma_id', turmaId)
      .order('dia_semana', { ascending: true })
      .order('hora_inicio', { ascending: true });

  let resposta = await consultar(horarioTemVinculo === false ? semVinculo : comVinculo);
  if (resposta.error && ERRO_COLUNA_VINCULO.test(resposta.error.message)) {
    horarioTemVinculo = false;
    resposta = await consultar(semVinculo);
  } else if (!resposta.error) {
    horarioTemVinculo = true;
  }

  const { data, error } = resposta;
  if (error) return { data: [], error: 'Erro ao consultar horários. Tente novamente.' };

  return {
    data: (data ?? []).map((h: any) => ({
      id: String(h.id),
      turmaId: String(h.turma_id),
      diaSemana: Number(h.dia_semana),
      slot: Number(h.slot ?? 0),
      horaInicio: String(h.hora_inicio ?? '').slice(0, 5),
      horaFim: String(h.hora_fim ?? '').slice(0, 5),
      disciplina: h.disciplina ?? '',
      turmaDisciplinaId: h.turma_disciplina_id ?? null,
      professorId: h.professor_id ?? null,
    })),
    error: null,
  };
}

export async function salvarHorario(input: {
  id?: string;
  turmaId: string;
  diaSemana: number;
  /** Posição (1ª chamada, 2ª chamada...) dentro do dia. */
  slot?: number;
  horaInicio: string;
  horaFim: string;
  disciplina: string;
  /** Vínculo real da disciplina da turma (`turma_disciplinas.id`). */
  turmaDisciplinaId: string;
  professorId?: string | null;
}): Promise<{ success: boolean; error: string | null; aviso?: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Sistema indisponível no momento. Tente novamente.' };

  const inicio = input.horaInicio.slice(0, 5);
  const fim = input.horaFim.slice(0, 5);

  if (!normalizarDisciplina(input.disciplina)) {
    return { success: false, error: 'Selecione a disciplina do horário.' };
  }
  if (!input.turmaDisciplinaId) {
    return { success: false, error: 'Selecione a disciplina vinculada à turma.' };
  }
  if (!/^\d{2}:\d{2}$/.test(inicio) || !/^\d{2}:\d{2}$/.test(fim)) {
    return { success: false, error: 'Informe o horário de início e de término.' };
  }
  if (fim <= inicio) {
    return { success: false, error: 'O horário de término deve ser posterior ao de início.' };
  }

  // Evita duplicar o mesmo horário no mesmo dia da turma.
  const { data: existentes, error: errExistentes } = await client
    .from('horarios')
    .select('id,slot,hora_inicio,hora_fim,disciplina')
    .eq('turma_id', input.turmaId)
    .eq('dia_semana', input.diaSemana);

  if (errExistentes) return { success: false, error: 'Erro ao consultar horários. Tente novamente.' };

  const rows = (existentes ?? []) as any[];
  const duplicado = rows.some(
    (r) => r.id !== input.id && String(r.hora_inicio).slice(0, 5) === inicio
  );
  if (duplicado) {
    return { success: false, error: 'Já existe um horário com este início neste dia da semana.' };
  }

  const conflito = rows.some(
    (r) => r.id !== input.id && String(r.hora_inicio).slice(0, 5) < fim && String(r.hora_fim).slice(0, 5) > inicio
  );
  if (conflito) {
    return { success: false, error: 'Este horário se sobrepõe a outro já cadastrado para a turma.' };
  }

  const avisoSemColuna =
    'Não foi possível gravar o vínculo da disciplina. Procure a administração do sistema.';

  if (input.id) {
    const atualizar = (comVinculo: boolean) =>
      client
        .from('horarios')
        .update({
          dia_semana: input.diaSemana,
          ...(input.slot !== undefined ? { slot: input.slot } : {}),
          hora_inicio: inicio,
          hora_fim: fim,
          disciplina: input.disciplina,
          ...(comVinculo ? { turma_disciplina_id: input.turmaDisciplinaId } : {}),
          professor_id: input.professorId ?? null,
        })
        .eq('id', input.id);

    let { error } = await atualizar(horarioTemVinculo !== false);
    if (error && ERRO_COLUNA_VINCULO.test(error.message)) {
      horarioTemVinculo = false;
      const retry = await atualizar(false);
      error = retry.error;
      if (!error) return { success: true, error: null, aviso: avisoSemColuna };
    }
    if (error) return { success: false, error: limparMensagemTecnica(error.message) };
    return { success: true, error: null };
  }

  const proximoSlot = input.slot ?? rows.reduce((max, r) => Math.max(max, Number(r.slot ?? 0)), 0) + 1;

  const inserir = (comVinculo: boolean) =>
    client.from('horarios').insert({
      id: novoIdUuid(),
      turma_id: input.turmaId,
      dia_semana: input.diaSemana,
      slot: proximoSlot,
      hora_inicio: inicio,
      hora_fim: fim,
      disciplina: input.disciplina,
      ...(comVinculo ? { turma_disciplina_id: input.turmaDisciplinaId } : {}),
      professor_id: input.professorId ?? null,
      criado_em: new Date().toISOString(),
    });

  let { error } = await inserir(horarioTemVinculo !== false);
  if (error && ERRO_COLUNA_VINCULO.test(error.message)) {
    horarioTemVinculo = false;
    const retry = await inserir(false);
    error = retry.error;
    if (!error) return { success: true, error: null, aviso: avisoSemColuna };
  }

  if (error) return { success: false, error: limparMensagemTecnica(error.message) };
  return { success: true, error: null };
}

export async function excluirHorario(id: string): Promise<{ success: boolean; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Sistema indisponível no momento. Tente novamente.' };
  const { error } = await client.from('horarios').delete().eq('id', id);
  if (error) return { success: false, error: limparMensagemTecnica(error.message) };
  return { success: true, error: null };
}

export async function fetchAulasDaTurmaDisciplina(
  turmaDisciplinaId: string
): Promise<{ data: AulaRegistro[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { data: [], error: 'Sistema indisponível no momento. Tente novamente.' };
  if (!turmaDisciplinaId) return { data: [], error: null };

  const { data, error } = await client
    .from('aulas')
    .select('id,turma_id,turma_disciplina_id,data,nome,descricao,status,divisao_id,professor_id,reposicao,aula_origem_id')
    .eq('turma_disciplina_id', turmaDisciplinaId)
    .order('data', { ascending: true })
    .limit(2000);

  if (error) return { data: [], error: 'Erro ao consultar aulas. Tente novamente.' };

  return {
    data: (data ?? []).map((a: any) => ({
      id: String(a.id),
      turmaId: a.turma_id ?? null,
      turmaDisciplinaId: a.turma_disciplina_id ?? null,
      data: a.data ? String(a.data).slice(0, 10) : null,
      nome: a.nome ?? null,
      descricao: a.descricao ?? null,
      status: a.status ?? null,
      divisaoId: a.divisao_id ?? null,
      professorId: a.professor_id ?? null,
      reposicao: a.reposicao === true,
      aulaOrigemId: a.aula_origem_id ?? null,
    })),
    error: null,
  };
}

export async function atualizarAula(
  aulaId: string,
  nome: string,
  descricao: string
): Promise<{ success: boolean; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Sistema indisponível no momento. Tente novamente.' };
  if (!nome.trim()) return { success: false, error: 'O tema da aula não pode ficar vazio.' };

  const { error } = await client
    .from('aulas')
    .update({ nome: nome.trim(), descricao: descricao.trim() })
    .eq('id', aulaId);

  if (error) return { success: false, error: limparMensagemTecnica(error.message) };
  return { success: true, error: null };
}

// ─────────────────────────────────────────────
// Períodos ausentes em aulas antigas (diagnóstico e correção retroativa)
// ─────────────────────────────────────────────

/** Motivos que impedem atribuir a período com segurança. */
export type MotivoDivisaoManual =
  | 'sem_data'
  | 'reposicao_sem_origem'
  | 'escola_sem_divisoes'
  | 'divisoes_sem_datas'
  | 'fora_das_divisoes'
  | 'datas_sobrepostas';

export interface AulaSemDivisao {
  id: string;
  data: string | null;
  turmaId: string | null;
  turmaNome: string | null;
  reposicao: boolean;
  status: string | null;
  /** Aula original da reposição (`aulas.aula_origem_id`). */
  aulaOrigemId: string | null;
}

export interface AulaCorrigivel extends AulaSemDivisao {
  divisaoId: string;
  divisaoNome: string;
  /**
   * `true` quando a período vem da aula original. Neste caso a data da
   * reposição pode estar fora da vigência e não serve como guarda da correção.
   */
  divisaoHerdada: boolean;
}

export interface AulaDivisaoManual extends AulaSemDivisao {
  motivo: MotivoDivisaoManual;
  detalhe: string;
}

export interface DiagnosticoDivisoes {
  escolaId: string;
  total: number;
  comDivisao: number;
  semDivisao: number;
  corrigiveis: AulaCorrigivel[];
  manuais: AulaDivisaoManual[];
  divisoes: Divisao[];
  avisos: string[];
  /** Reposições com período herdada da aula original. */
  reposicoesHerdadas: number;
  /** Reposições sem vínculo que usam a período da própria data. */
  reposicoesPorData: number;
}

/** Lê os períodos da escola sem criar períodos padrão (somente leitura). */
export async function fetchDivisoesParaCorrecao(
  escolaId: string
): Promise<{ data: Divisao[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { data: [], error: 'Sistema indisponível no momento. Tente novamente.' };

  let consulta = client
    .from('divisoes')
    .select('id,escola_id,periodo_letivo_id,nome,tipo,ordem,data_inicio,data_fim,situacao,recuperacao_final,conceito_final,considerar_maior_nota')
    .or(`escola_id.eq.${escolaId},escola_id.is.null`);
  const periodoAnoLetivo = periodoAnoLetivoSelecionado(escolaId);
  if (periodoAnoLetivo) consulta = consulta.eq('periodo_letivo_id', periodoAnoLetivo);
  const { data, error } = await consulta.order('ordem', { ascending: true });

  if (error) return { data: [], error: 'Erro ao consultar períodos. Tente novamente.' };

  return {
    data: (data ?? []).map((d: any) => ({
      id: String(d.id),
      escolaId: d.escola_id ?? undefined,
      periodoLetivoId: d.periodo_letivo_id ?? undefined,
      nome: d.nome ?? '',
      tipo: d.tipo ?? 'Trimestral',
      ordem: Number(d.ordem) || 1,
      recuperacaoFinal: !!d.recuperacao_final,
      conceitoFinal: !!d.conceito_final,
      considerarMaiorNota: !!d.considerar_maior_nota,
      dataInicio: d.data_inicio ? String(d.data_inicio).slice(0, 10) : undefined,
      dataFim: d.data_fim ? String(d.data_fim).slice(0, 10) : undefined,
      situacao: d.situacao || 'Ativo',
    })),
    error: null,
  };
}

/**
 * Localiza a período de uma data. Retorna motivo quando não há correspondência
 * segura (nenhum período, datas inválidas ou mais de um período no dia).
 */
export function localizarDivisaoPorData(
  data: string,
  divisoes: Divisao[]
): { divisao: Divisao | null; motivo: MotivoDivisaoManual | null; detalhe: string } {
  const iso = String(data).slice(0, 10);
  const validas = divisoes.filter(
    (d) => d.dataInicio && d.dataFim && String(d.dataInicio).slice(0, 10) <= String(d.dataFim).slice(0, 10)
  );

  if (validas.length === 0) {
    return {
      divisao: null,
      motivo: 'divisoes_sem_datas',
      detalhe: 'Nenhum período da escola tem data de início e fim válidas.',
    };
  }

  const coberturas = validas.filter(
    (d) => iso >= String(d.dataInicio).slice(0, 10) && iso <= String(d.dataFim).slice(0, 10)
  );

  if (coberturas.length === 0) {
    return { divisao: null, motivo: 'fora_das_divisoes', detalhe: `A data ${iso} não está em nenhum período.` };
  }
  if (coberturas.length > 1) {
    return {
      divisao: null,
      motivo: 'datas_sobrepostas',
      detalhe: `A data ${iso} está em mais de um período: ${coberturas.map((d) => d.nome).join(', ')}.`,
    };
  }

  return { divisao: coberturas[0], motivo: null, detalhe: '' };
}

const TAMANHO_LOTE = 150;

function emLotes<T>(lista: T[], tamanho: number): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < lista.length; i += tamanho) lotes.push(lista.slice(i, i + tamanho));
  return lotes;
}

/** Diagnóstico das aulas da escola sem `divisao_id`. Somente leitura. */
export async function diagnosticarDivisoesDaEscola(
  escolaId: string
): Promise<{ data: DiagnosticoDivisoes | null; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: 'Sistema indisponível no momento. Tente novamente.' };

  const [divRes, totalRes] = await Promise.all([
    fetchDivisoesParaCorrecao(escolaId),
    client
      .from('aulas')
      .select('id,turmas!inner(escola_id)', { count: 'exact', head: true })
      .eq('turmas.escola_id', escolaId)
      .not('divisao_id', 'is', null),
  ]);

  if (divRes.error) return { data: null, error: divRes.error };
  if (totalRes.error) return { data: null, error: 'Erro ao contar aulas. Tente novamente.' };

  const aulas: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await client
      .from('aulas')
      .select('id,data,turma_id,turma_disciplina_id,reposicao,status,aula_origem_id,turmas!inner(nome,escola_id)')
      .eq('turmas.escola_id', escolaId)
      .is('divisao_id', null)
      .order('data', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + 999);

    if (error) return { data: null, error: 'Erro ao consultar aulas sem período. Tente novamente.' };
    aulas.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }

  // Aulas originais das reposições: a reposição preserva a período da original.
  const origemIds = Array.from(
    new Set(aulas.map((a) => a.aula_origem_id).filter((id: any): id is string => !!id))
  );
  const origens = new Map<string, { data: string | null; divisaoId: string | null }>();
  for (const lote of emLotes(origemIds, 100)) {
    const { data, error } = await client.from('aulas').select('id,data,divisao_id').in('id', lote);
    if (error) return { data: null, error: 'Erro ao consultar aulas de origem. Tente novamente.' };
    (data ?? []).forEach((o: any) => {
      origens.set(String(o.id), {
        data: o.data ? String(o.data).slice(0, 10) : null,
        divisaoId: o.divisao_id ?? null,
      });
    });
  }

  const divisoes = divRes.data.filter(
    (d) => String(d.situacao || 'Ativo').toLowerCase() !== 'inativo'
  );

  /** Período da aula original: `divisao_id` quando existe, senão a data original. */
  const divisaoDaOrigem = (
    origem: { data: string | null; divisaoId: string | null } | undefined
  ): Divisao | null => {
    if (!origem) return null;
    if (origem.divisaoId) {
      const vinculada = divRes.data.find((d) => d.id === origem.divisaoId);
      if (vinculada) return vinculada;
    }
    if (!origem.data) return null;
    return localizarDivisaoPorData(origem.data, divisoes).divisao;
  };

  const corrigiveis: AulaCorrigivel[] = [];
  const manuais: AulaDivisaoManual[] = [];

  for (const row of aulas) {
    const turma = Array.isArray(row.turmas) ? row.turmas[0] : row.turmas;
    const base: AulaSemDivisao = {
      id: String(row.id),
      data: row.data ? String(row.data).slice(0, 10) : null,
      turmaId: row.turma_id ?? null,
      turmaNome: turma?.nome ?? null,
      reposicao: row.reposicao === true,
      status: row.status ?? null,
      aulaOrigemId: row.aula_origem_id ? String(row.aula_origem_id) : null,
    };

    if (base.reposicao) {
      // A reposição preserva a período da aula original. A data da reposição
      // nunca substitui esse período.
      const herdada = divisaoDaOrigem(base.aulaOrigemId ? origens.get(base.aulaOrigemId) : undefined);
      if (herdada) {
        corrigiveis.push({
          ...base,
          divisaoId: herdada.id,
          divisaoNome: herdada.nome,
          divisaoHerdada: true,
        });
        continue;
      }
      if (!base.data) {
        manuais.push({ ...base, motivo: 'sem_data', detalhe: 'A reposição não tem data registrada.' });
        continue;
      }
      if (divisoes.length === 0) {
        manuais.push({ ...base, motivo: 'escola_sem_divisoes', detalhe: 'A escola não tem períodos cadastradas.' });
        continue;
      }
      // Sem vínculo com a original: a data da reposição só é usada quando há
      // uma única período correspondente.
      const pelaData = localizarDivisaoPorData(base.data, divisoes);
      if (!pelaData.divisao) {
        manuais.push({
          ...base,
          motivo: 'reposicao_sem_origem',
          detalhe: `Reposição sem aula original vinculada e sem período única para a data ${base.data}.`,
        });
        continue;
      }
      corrigiveis.push({
        ...base,
        divisaoId: pelaData.divisao.id,
        divisaoNome: pelaData.divisao.nome,
        divisaoHerdada: false,
      });
      continue;
    }
    if (!base.data) {
      manuais.push({ ...base, motivo: 'sem_data', detalhe: 'A aula não tem data registrada.' });
      continue;
    }
    if (divisoes.length === 0) {
      manuais.push({ ...base, motivo: 'escola_sem_divisoes', detalhe: 'A escola não tem períodos cadastradas.' });
      continue;
    }

    const localizada = localizarDivisaoPorData(base.data, divisoes);
    if (!localizada.divisao) {
      manuais.push({ ...base, motivo: localizada.motivo!, detalhe: localizada.detalhe });
      continue;
    }

    corrigiveis.push({
      ...base,
      divisaoId: localizada.divisao.id,
      divisaoNome: localizada.divisao.nome,
      divisaoHerdada: false,
    });
  }

  const reposicoesHerdadas = corrigiveis.filter((c) => c.reposicao && c.divisaoHerdada).length;
  const reposicoesPorData = corrigiveis.filter((c) => c.reposicao && !c.divisaoHerdada).length;

  const avisos: string[] = [];
  if (divisoes.length === 0) {
    avisos.push('A escola não tem períodos. Cadastre as datas em Programa Curricular antes de corrigir as aulas.');
  }
  if (reposicoesPorData > 0) {
    avisos.push(
      `${reposicoesPorData} reposição(ões) não têm vínculo com a aula original e usam a única período da própria data.`
    );
  }
  const sobrepostas = manuais.filter((m) => m.motivo === 'datas_sobrepostas').length;
  if (sobrepostas > 0) {
    avisos.push(`${sobrepostas} aula(s) ficaram de fora: a data está em mais de um período.`);
  }

  return {
    data: {
      escolaId,
      total: aulas.length + Number(totalRes.count ?? 0),
      comDivisao: Number(totalRes.count ?? 0),
      semDivisao: aulas.length,
      corrigiveis,
      manuais,
      divisoes,
      avisos,
      reposicoesHerdadas,
      reposicoesPorData,
    },
    error: null,
  };
}

/** Item da correção: período herdada de reposição dispensa a checagem de data. */
export interface ItemCorrecaoDivisao {
  id: string;
  divisaoId: string;
  divisaoHerdada?: boolean;
}

/**
 * Preenche `divisao_id` somente nas aulas listadas pelo diagnóstico seguro.
 * A atualização repete a validação e ignora aulas que já receberam período.
 */
export async function corrigirDivisoesDeAulas(
  itens: ItemCorrecaoDivisao[],
  divisoes: Divisao[]
): Promise<{ corrigidas: number; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { corrigidas: 0, error: 'Sistema indisponível no momento. Tente novamente.' };
  if (itens.length === 0) return { corrigidas: 0, error: null };

  // Grupos separados por período e por origem do período (original x data).
  const porGrupo = new Map<string, { divisaoId: string; herdada: boolean; ids: string[] }>();
  itens.forEach(({ id, divisaoId, divisaoHerdada }) => {
    if (!id || !divisaoId) return;
    const herdada = divisaoHerdada === true;
    const chave = `${divisaoId}#${herdada ? 'origem' : 'data'}`;
    const grupo = porGrupo.get(chave) ?? { divisaoId, herdada, ids: [] };
    grupo.ids.push(id);
    porGrupo.set(chave, grupo);
  });

  let corrigidas = 0;

  for (const grupo of porGrupo.values()) {
    const divisao = divisoes.find((d) => d.id === grupo.divisaoId);
    if (!divisao) continue;

    if (!grupo.herdada) {
      if (!divisao.dataInicio || !divisao.dataFim) continue;
      if (divisao.dataInicio > divisao.dataFim) continue;
    }

    for (const lote of emLotes(grupo.ids, TAMANHO_LOTE)) {
      const base = client
        .from('aulas')
        .update({ divisao_id: grupo.divisaoId })
        .in('id', lote)
        .is('divisao_id', null);

      // Reposição com período herdada: a data pode estar fora da vigência da
      // período, então a guarda é o próprio vínculo de reposição.
      const { data, error } = grupo.herdada
        ? await base.eq('reposicao', true).select('id')
        : await base
            .gte('data', String(divisao.dataInicio))
            .lte('data', String(divisao.dataFim))
            .select('id');

      if (error) return { corrigidas, error: limparMensagemTecnica(error.message) };
      corrigidas += (data ?? []).length;
    }
  }

  return { corrigidas, error: null };
}

// ─────────────────────────────────────────────
// Criação de reposição
// ─────────────────────────────────────────────

export interface NovaReposicao {
  id: string;
  data: string;
  divisaoId: string;
  avisos: string[];
}

/**
 * Cria uma reposição ligada à aula original. Herda turma, disciplina,
 * professor e `divisao_id` da original. A data da reposição não troca a
 * período: só é usada quando a própria aula original não tem período.
 */
export async function criarAulaReposicao(
  aulaOrigemId: string,
  data: string
): Promise<{ data: NovaReposicao | null; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: 'Sistema indisponível no momento. Tente novamente.' };

  const iso = String(data || '').slice(0, 10);
  if (!dataValida(iso)) return { data: null, error: 'Informe uma data válida para a reposição.' };

  const { data: origem, error: origemError } = await client
    .from('aulas')
    .select('id,data,nome,descricao,turma_id,turma_disciplina_id,professor_id,divisao_id,reposicao')
    .eq('id', aulaOrigemId)
    .maybeSingle();

  if (origemError) return { data: null, error: 'Erro ao consultar a aula original. Tente novamente.' };
  if (!origem) return { data: null, error: 'Aula original não encontrada.' };
  if (origem.reposicao === true) {
    return { data: null, error: 'Uma reposição não pode ser origem de outra reposição. Use a aula original.' };
  }
  if (!origem.turma_id || !origem.turma_disciplina_id) {
    return { data: null, error: 'A aula original não tem turma ou disciplina vinculada.' };
  }

  const avisos: string[] = [];
  let divisaoId: string | null = origem.divisao_id ?? null;

  if (!divisaoId) {
    // A original não tem período: identifica pela data original, nunca pela
    // data da reposição.
    const { data: turmaRes } = await client
      .from('turmas')
      .select('escola_id')
      .eq('id', origem.turma_id)
      .maybeSingle();
    const escolaId = turmaRes?.escola_id ? String(turmaRes.escola_id) : '';
    if (escolaId) {
      const divRes = await fetchDivisoesParaCorrecao(escolaId);
      const ativas = divRes.data.filter((d) => String(d.situacao || 'Ativo').toLowerCase() !== 'inativo');
      const dataOriginal = origem.data ? String(origem.data).slice(0, 10) : '';
      if (dataOriginal) {
        const localizada = localizarDivisaoPorData(dataOriginal, ativas);
        if (localizada.divisao) {
          divisaoId = localizada.divisao.id;
          avisos.push(
            `A aula original não tinha período. A período ${localizada.divisao.nome} foi identificada pela data original.`
          );
        }
      }
    }
  }

  if (!divisaoId) {
    avisos.push('A aula original não tem período identificável. A reposição ficará sem período para conferência manual.');
  }

  // Evita duas reposições iguais para a mesma aula e data.
  const { data: existentes, error: existentesError } = await client
    .from('aulas')
    .select('id')
    .eq('aula_origem_id', aulaOrigemId)
    .eq('data', iso)
    .limit(1);
  if (existentesError) return { data: null, error: 'Erro ao consultar reposições existentes. Tente novamente.' };
  if ((existentes ?? []).length > 0) return { data: null, error: 'Esta aula já tem uma reposição nesta data.' };

  const id = novoIdUuid();
  const { error } = await client.from('aulas').insert({
    id,
    data: iso,
    nome: origem.nome ? `Reposição — ${origem.nome}` : 'Reposição',
    descricao: origem.descricao ?? CONTEUDO_PADRAO_AULA,
    status: statusPorData(iso),
    turma_id: origem.turma_id,
    turma_disciplina_id: origem.turma_disciplina_id,
    professor_id: origem.professor_id ?? null,
    divisao_id: divisaoId,
    reposicao: true,
    aula_origem_id: aulaOrigemId,
    created_at: new Date().toISOString(),
  });

  if (error) return { data: null, error: limparMensagemTecnica(error.message) };
  return { data: { id, data: iso, divisaoId: divisaoId ?? '', avisos }, error: null };
}

// ─────────────────────────────────────────────
// Exclusão segura de aulas
// ─────────────────────────────────────────────

export interface AulaVinculos {
  chamadas: number;
  reposicoes: number;
}

export interface ResultadoExclusaoAula {
  success: boolean;
  error: string | null;
  needsConfirmation?: boolean;
  vinculos?: AulaVinculos;
  chamadasExcluidas?: number;
}

/** Conta os registros que dependem da aula antes de excluir. */
export async function fetchAulaVinculos(
  aulaId: string
): Promise<{ data: AulaVinculos | null; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: 'Sistema indisponível no momento. Tente novamente.' };

  const [chamadasRes, reposicoesRes] = await Promise.all([
    client.from('chamadas').select('id', { count: 'exact', head: true }).eq('aula_id', aulaId),
    client.from('aulas').select('id', { count: 'exact', head: true }).eq('aula_origem_id', aulaId),
  ]);

  if (chamadasRes.error) return { data: null, error: 'Erro ao consultar chamadas. Tente novamente.' };
  if (reposicoesRes.error) return { data: null, error: 'Erro ao consultar reposições. Tente novamente.' };

  return {
    data: { chamadas: Number(chamadasRes.count ?? 0), reposicoes: Number(reposicoesRes.count ?? 0) },
    error: null,
  };
}

/**
 * Exclui a aula. Sem confirmação, apenas informa os vínculos. Com confirmação,
 * remove primeiro as chamadas da aula (sem órfãos) e depois a aula. Uma aula que
 * serve de origem para reposições não é excluída.
 */
export async function excluirAula(
  aulaId: string,
  opcoes?: { excluirChamadas?: boolean }
): Promise<ResultadoExclusaoAula> {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Sistema indisponível no momento. Tente novamente.' };

  const vinculosRes = await fetchAulaVinculos(aulaId);
  if (vinculosRes.error || !vinculosRes.data) {
    return { success: false, error: vinculosRes.error || 'Não foi possível consultar os vínculos da aula.' };
  }
  const vinculos = vinculosRes.data;

  if (vinculos.reposicoes > 0) {
    return {
      success: false,
      error: `Esta aula é origem de ${vinculos.reposicoes} reposição(ões). Exclua as reposições antes desta aula.`,
      vinculos,
    };
  }

  if (vinculos.chamadas > 0 && !opcoes?.excluirChamadas) {
    return { success: false, error: null, needsConfirmation: true, vinculos };
  }

  if (vinculos.chamadas > 0) {
    const { error } = await client.from('chamadas').delete().eq('aula_id', aulaId);
    if (error) return { success: false, error: 'Erro ao excluir chamadas. Tente novamente.', vinculos };
  }

  const { error } = await client.from('aulas').delete().eq('id', aulaId);
  if (error) return { success: false, error: 'Erro ao excluir a aula. Tente novamente.', vinculos };

  return { success: true, error: null, vinculos, chamadasExcluidas: vinculos.chamadas };
}

export async function fetchCalendarioEscolar(
  escolaId: string
): Promise<{ data: CalendarioBloqueio[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { data: [], error: 'Sistema indisponível no momento. Tente novamente.' };

  let query = client
    .from('calendario_escolar')
    .select('data,data_fim,tipo,descricao')
    .order('data', { ascending: true });

  if (escolaId) query = query.or(`escola_id.eq.${escolaId},escola_id.is.null`);

  const { data, error } = await query;
  if (error) return { data: [], error: 'Erro ao consultar calendário escolar. Tente novamente.' };

  return {
    data: (data ?? [])
      .filter((c: any) => dataValida(c.data))
      .map((c: any) => ({
        data: String(c.data).slice(0, 10),
        dataFim: dataValida(c.data_fim) ? String(c.data_fim).slice(0, 10) : null,
        tipo: c.tipo ?? '',
        descricao: c.descricao ?? null,
      })),
    error: null,
  };
}

export async function fetchPeriodoLetivoDaTurma(
  turma: TurmaHorario,
  escolaId?: string
): Promise<{ data: PeriodoLetivoJanela | null; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: 'Sistema indisponível no momento. Tente novamente.' };

  if (turma.periodoLetivoId) {
    const { data, error } = await client
      .from('periodos_letivos')
      .select('id,nome,data_inicial,data_final')
      .eq('id', turma.periodoLetivoId)
      .maybeSingle();
    if (error) return { data: null, error: limparMensagemTecnica(error.message) };
    if (data) {
      return {
        data: {
          id: String(data.id),
          nome: data.nome ?? '',
          dataInicial: data.data_inicial ? String(data.data_inicial).slice(0, 10) : null,
          dataFinal: data.data_final ? String(data.data_final).slice(0, 10) : null,
        },
        error: null,
      };
    }
  }

  let query = client
    .from('periodos_letivos')
    .select('id,nome,data_inicial,data_final,situacao')
    .order('ano_administrativo', { ascending: false })
    .limit(20);
  if (escolaId) query = query.or(`escola_id.eq.${escolaId},escola_id.is.null`);

  const { data, error } = await query;
  if (error) return { data: null, error: limparMensagemTecnica(error.message) };

  const rows = (data ?? []) as any[];
  const ativo = rows.find((p) => String(p.situacao || '').toLowerCase() === 'ativo') ?? rows[0];
  if (!ativo) return { data: null, error: null };

  return {
    data: {
      id: String(ativo.id),
      nome: ativo.nome ?? '',
      dataInicial: ativo.data_inicial ? String(ativo.data_inicial).slice(0, 10) : null,
      dataFinal: ativo.data_final ? String(ativo.data_final).slice(0, 10) : null,
    },
    error: null,
  };
}

// ─────────────────────────────────────────────
// Planejamento (puro, sem banco) e geração
// ─────────────────────────────────────────────

/**
 * Distribui as aulas nas datas do período que tenham horário cadastrado para a
 * disciplina e que não estejam bloqueadas pelo calendário escolar.
 * Não grava nada: o resultado é usado na prévia e pela geração.
 */
export function planejarAulas(params: {
  horarios: HorarioAula[];
  disciplinaNome: string;
  /** Vínculo real da disciplina; tem prioridade sobre o nome. */
  turmaDisciplinaId?: string | null;
  aulasExistentes: { data: string | null; nome: string | null }[];
  inicio: string;
  fim: string;
  quantidade: number;
  bloqueios: CalendarioBloqueio[];
  periodo?: PeriodoLetivoJanela | null;
}): PlanejamentoAulas {
  const avisos: string[] = [];
  const alvo = normalizarDisciplina(params.disciplinaNome);

  const diasComHorario = new Set(
    params.horarios
      .filter((h) =>
        params.turmaDisciplinaId && h.turmaDisciplinaId
          ? h.turmaDisciplinaId === params.turmaDisciplinaId
          : normalizarDisciplina(h.disciplina) === alvo
      )
      .map((h) => Number(h.diaSemana))
  );

  if (diasComHorario.size === 0) {
    return {
      datas: [],
      proximoNumero: 1,
      avisos: [
        `Nenhum horário cadastrado para a disciplina "${params.disciplinaNome}" nesta turma. Cadastre os horários antes de gerar as aulas.`,
      ],
    };
  }

  // Numeração: continua a sequência já existente (Aula 01, Aula 02...).
  let maiorNumero = 0;
  for (const aula of params.aulasExistentes) {
    const m = /aula\s*0*(\d+)/i.exec(aula.nome || '');
    if (m) maiorNumero = Math.max(maiorNumero, Number(m[1]));
  }
  const proximoNumero = maiorNumero > 0 ? maiorNumero + 1 : params.aulasExistentes.length + 1;

  const ocupadas = new Set(
    params.aulasExistentes
      .map((a) => (dataValida(a.data) ? a.data.slice(0, 10) : null))
      .filter((d): d is string => !!d)
  );

  const bloqueadas = new Set<string>();
  for (const b of params.bloqueios) {
    if (!tipoSemAula(b.tipo)) continue;
    let atual = b.data;
    let guarda = 0;
    const fimBloqueio = dataValida(b.dataFim) && b.dataFim > atual ? b.dataFim : atual;
    while (atual <= fimBloqueio && guarda < 400) {
      bloqueadas.add(atual);
      if (atual === fimBloqueio) break;
      atual = diaSeguinte(atual);
      guarda += 1;
    }
  }

  let inicio = params.inicio;
  let fim = params.fim;

  if (!dataValida(inicio) || !dataValida(fim)) {
    return { datas: [], proximoNumero, avisos: ['A período selecionado não possui data de início e fim definidas.'] };
  }

  if (fim < inicio) {
    return {
      datas: [],
      proximoNumero,
      avisos: ['A período selecionado tem a data final anterior à data de início. Corrija as datas do período.'],
    };
  }

  if (params.periodo?.dataInicial && params.periodo.dataInicial > inicio) inicio = params.periodo.dataInicial;
  if (params.periodo?.dataFinal && params.periodo.dataFinal < fim) fim = params.periodo.dataFinal;

  if (fim < inicio) {
    return {
      datas: [],
      proximoNumero,
      avisos: ['A período está fora do ano letivo da turma.'],
    };
  }

  const datas: string[] = [];
  let atual = inicio;
  let guarda = 0;
  let ignoradasCalendario = 0;

  while (atual <= fim && datas.length < params.quantidade && guarda < 1000) {
    guarda += 1;
    const d = dataLocal(atual);
    if (diasComHorario.has(diaSemanaIso(d))) {
      if (bloqueadas.has(atual)) {
        ignoradasCalendario += 1;
      } else if (!ocupadas.has(atual)) {
        datas.push(atual);
      }
    }
    atual = diaSeguinte(atual);
  }

  if (ignoradasCalendario > 0) {
    avisos.push(`${ignoradasCalendario} dia(s) com horário foram ignorados por feriado/recesso no calendário escolar.`);
  }
  if (datas.length < params.quantidade) {
    avisos.push(
      `Apenas ${datas.length} data(s) disponível(is) no período para esta disciplina — as demais já possuem aula ou não têm horário.`
    );
  }

  return { datas, proximoNumero, avisos };
}

/** Status coerente com o que o SIPRO/SIDED+ entendem como aula realizada. */
function statusPorData(iso: string): string {
  const hoje = formatarData(new Date());
  return iso > hoje ? 'FUTURA' : 'pendente';
}

export async function gerarAulasReais(params: {
  turmaId: string;
  turmaDisciplinaId: string;
  professorId?: string | null;
  divisaoId: string;
  planejamento: PlanejamentoAulas;
  quantidade: number;
}): Promise<{ criadas: number; error: string | null; avisos: string[] }> {
  const client = getSupabaseClient();
  if (!client) return { criadas: 0, error: 'Sistema indisponível no momento. Tente novamente.', avisos: params.planejamento.avisos };

  const datas = params.planejamento.datas.slice(0, params.quantidade);
  if (datas.length === 0) {
    return { criadas: 0, error: null, avisos: params.planejamento.avisos };
  }

  const rows = datas.map((data, idx) => ({
    id: novoIdUuid(),
    data,
    nome: `Aula ${String(params.planejamento.proximoNumero + idx).padStart(2, '0')}`,
    descricao: CONTEUDO_PADRAO_AULA,
    status: statusPorData(data),
    turma_id: params.turmaId,
    turma_disciplina_id: params.turmaDisciplinaId,
    professor_id: params.professorId ?? null,
    divisao_id: params.divisaoId,
    reposicao: false,
    created_at: new Date().toISOString(),
  }));

  const { error } = await client.from('aulas').insert(rows);
  if (error) return { criadas: 0, error: limparMensagemTecnica(error.message), avisos: params.planejamento.avisos };

  return { criadas: rows.length, error: null, avisos: params.planejamento.avisos };
}

// ─────────────────────────────────────────────
// Distribuição semanal (quantidade de aulas por dia)
// ─────────────────────────────────────────────
//
// A distribuição é gravada em `turmas.horarios_por_dia` (coluna jsonb já
// existente), sem criar tabela nova:
//   { versao: 1, porDisciplina: { "matematica": { "1": 5, "2": 5, ... } } }
// A chave da disciplina é `normalizarDisciplina` para casar com
// `horarios.disciplina` (texto livre) e `componentes_curriculares.disciplina_nome`.

export interface DistribuicaoSemanal {
  [disciplinaNormalizada: string]: Record<number, number>;
}

export function diasZerados(): Record<number, number> {
  return { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
}

function normalizarDias(raw: any): Record<number, number> {
  const dias = diasZerados();
  for (const dia of DIAS_SEMANA) {
    const valor = raw?.[String(dia.id)] ?? raw?.[dia.id];
    const n = Math.max(0, Math.round(Number(valor) || 0));
    dias[dia.id] = Number.isFinite(n) ? n : 0;
  }
  return dias;
}

function lerHorariosPorDia(raw: any): any {
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return raw;
}

function parseDistribuicao(raw: any): DistribuicaoSemanal {
  const obj = lerHorariosPorDia(raw);
  const porDisciplina = obj && typeof obj === 'object' ? obj.porDisciplina : null;
  if (!porDisciplina || typeof porDisciplina !== 'object') return {};

  const out: DistribuicaoSemanal = {};
  Object.entries(porDisciplina).forEach(([chave, dias]) => {
    if (!chave || !dias || typeof dias !== 'object') return;
    out[chave] = normalizarDias(dias);
  });
  return out;
}

export async function fetchDistribuicaoSemanal(
  turmaId: string
): Promise<{ data: DistribuicaoSemanal; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { data: {}, error: 'Sistema indisponível no momento. Tente novamente.' };
  if (!turmaId) return { data: {}, error: null };

  const { data, error } = await client
    .from('turmas')
    .select('id,horarios_por_dia')
    .eq('id', turmaId)
    .maybeSingle();

  if (error) return { data: {}, error: 'Erro ao consultar a distribuição semanal. Tente novamente.' };
  return { data: parseDistribuicao(data?.horarios_por_dia), error: null };
}

export async function salvarDistribuicaoSemanal(
  turmaId: string,
  distribuicao: DistribuicaoSemanal
): Promise<{ success: boolean; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Sistema indisponível no momento. Tente novamente.' };
  if (!turmaId) return { success: false, error: 'Selecione a turma.' };

  const { data, error: errLeitura } = await client
    .from('turmas')
    .select('horarios_por_dia')
    .eq('id', turmaId)
    .maybeSingle();
  if (errLeitura) return { success: false, error: limparMensagemTecnica(errLeitura.message) };

  const atual = lerHorariosPorDia(data?.horarios_por_dia);
  const base = atual && typeof atual === 'object' && !Array.isArray(atual) ? atual : {};

  const porDisciplina: Record<string, Record<number, number>> = {
    ...(base.porDisciplina && typeof base.porDisciplina === 'object' ? base.porDisciplina : {}),
  };
  Object.entries(distribuicao).forEach(([chave, dias]) => {
    if (!chave) return;
    porDisciplina[chave] = normalizarDias(dias);
  });

  const { error } = await client
    .from('turmas')
    .update({
      horarios_por_dia: {
        ...base,
        versao: 1,
        porDisciplina,
        atualizadoEm: new Date().toISOString(),
      },
    })
    .eq('id', turmaId);

  if (error) return { success: false, error: limparMensagemTecnica(error.message) };
  return { success: true, error: null };
}

/**
 * Carga horária semanal por disciplina, lida de `componentes_curriculares`.
 * Valores da escola têm prioridade; sem configuração da escola, usa a programa
 * existente que tiver o mesmo nome de disciplina. Nunca inventa valores.
 */
export async function fetchCargaHorariaSemanal(
  escolaId: string
): Promise<{ data: Record<string, number>; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { data: {}, error: 'Sistema indisponível no momento. Tente novamente.' };

  const { data, error } = await client
    .from('componentes_curriculares')
    .select('disciplina_nome,carga_horaria_semanal,escola_id');

  if (error) return { data: {}, error: 'Erro ao consultar a carga horária semanal. Tente novamente.' };

  const mapa: Record<string, number> = {};
  const daEscola = new Set<string>();

  (data ?? []).forEach((row: any) => {
    const chave = normalizarDisciplina(row.disciplina_nome);
    const carga = Number(row.carga_horaria_semanal) || 0;
    if (!chave || carga <= 0) return;

    if (escolaId && row.escola_id === escolaId) {
      mapa[chave] = carga;
      daEscola.add(chave);
      return;
    }
    if (!daEscola.has(chave) && mapa[chave] === undefined) mapa[chave] = carga;
  });

  return { data: mapa, error: null };
}

export interface ProfessorRef {
  id: string;
  nome: string;
  disciplina: string | null;
}

export async function fetchProfessoresDaEscola(
  escolaId: string
): Promise<{ data: ProfessorRef[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { data: [], error: 'Sistema indisponível no momento. Tente novamente.' };

  let query = client.from('professores').select('id,nome,disciplina,escola_id').order('nome', { ascending: true });
  if (escolaId) query = query.or(`escola_id.eq.${escolaId},escola_id.is.null`);

  const { data, error } = await query;
  if (error) return { data: [], error: 'Erro ao consultar professores. Tente novamente.' };

  return {
    data: (data ?? []).map((p: any) => ({
      id: String(p.id),
      nome: p.nome ?? '',
      disciplina: p.disciplina ?? null,
    })),
    error: null,
  };
}
