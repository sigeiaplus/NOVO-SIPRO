// Calendário Escolar: o calendário é uma entidade em si (nome, ano
// letivo, programa, parâmetros, meta de dias), vinculado às turmas;
// as datas moram dentro dele. Tabelas fechadas, só pela Edge
// admin-calendario (sessão, papel, escola e ano encerrado no servidor).

import { getSupabaseClient, isSupabaseReady } from './supabase';
import { limparMensagemTecnica } from './mensagemLimpa';

export type TipoCalendario =
  | 'feriado_nacional' | 'feriado_estadual' | 'feriado_municipal'
  | 'recesso' | 'ferias' | 'reposicao' | 'sabado_letivo' | 'evento'
  | 'reuniao_pais' | 'conselho_classe' | 'jogos_escolares'
  | 'programacao' | 'suspensao' | 'ponto_facultativo' | 'outro';

export const TIPOS_CALENDARIO: Array<{
  valor: TipoCalendario; rotulo: string; diaLetivoPadrao: boolean;
}> = [
  { valor: 'feriado_nacional', rotulo: 'Feriado nacional', diaLetivoPadrao: false },
  { valor: 'feriado_estadual', rotulo: 'Feriado estadual', diaLetivoPadrao: false },
  { valor: 'feriado_municipal', rotulo: 'Feriado municipal', diaLetivoPadrao: false },
  { valor: 'recesso', rotulo: 'Recesso', diaLetivoPadrao: false },
  { valor: 'ferias', rotulo: 'Férias', diaLetivoPadrao: false },
  { valor: 'reposicao', rotulo: 'Reposição', diaLetivoPadrao: true },
  { valor: 'sabado_letivo', rotulo: 'Sábado letivo', diaLetivoPadrao: true },
  { valor: 'evento', rotulo: 'Evento', diaLetivoPadrao: true },
  { valor: 'reuniao_pais', rotulo: 'Reunião de pais', diaLetivoPadrao: false },
  { valor: 'conselho_classe', rotulo: 'Conselho de classe', diaLetivoPadrao: false },
  { valor: 'jogos_escolares', rotulo: 'Jogos escolares', diaLetivoPadrao: true },
  { valor: 'programacao', rotulo: 'Programação', diaLetivoPadrao: true },
  { valor: 'suspensao', rotulo: 'Suspensão de aula', diaLetivoPadrao: false },
  { valor: 'ponto_facultativo', rotulo: 'Ponto facultativo', diaLetivoPadrao: false },
  { valor: 'outro', rotulo: 'Outro', diaLetivoPadrao: false },
];

export const rotuloTipoCalendario = (tipo: string): string =>
  TIPOS_CALENDARIO.find((t) => t.valor === tipo)?.rotulo ?? tipo;

export interface Calendario {
  id: string;
  escolaId: string;
  periodoLetivoId: string;
  nome: string;
  descricao: string;
  programaCurricularId: string;
  parametroId: string;
  metaDiasLetivos: number;
  dataInicio: string;
  dataFim: string;
  situacao: string;
  turmaIds: string[];
  totalDatas: number;
}

export interface EventoCalendario {
  id: string;
  calendarioId: string;
  escolaId: string;
  periodoLetivoId: string;
  programaCurricularId: string;
  data: string;
  dataFim: string;
  tipo: TipoCalendario;
  titulo: string;
  descricao: string;
  horaInicio: string;
  horaFim: string;
  diaLetivo: boolean;
  aplicaTodasTurmas: boolean;
  turmaIds: string[];
  observacao: string;
}

export interface BaseCalendario {
  calendarios: Calendario[];
  anoLetivo: {
    id: string; nome: string; ano: number;
    dataInicial: string; dataFinal: string;
    situacao: string; encerrado: boolean;
  } | null;
  periodos: Array<{
    id: string; nome: string; tipo: string; ordem: number;
    dataInicio: string; dataFim: string; recuperacaoFinal: boolean;
  }>;
  parametros: Array<{ id: string; descricao: string; tipoDivisao: string }>;
  programas: Array<{ id: string; nome: string; parametroId: string; situacao: string }>;
  turmas: Array<{
    id: string; nome: string; nomeSimples: string; turno: string;
    etapaAgregada: string; etapaEnsino: string;
    programaCurricularId: string; diasSemana: unknown[];
  }>;
}

async function chamar(body: Record<string, unknown>) {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { data: null as any, error: 'Sistema indisponível no momento. Tente novamente.' };
  }
  const { data, error } = await client.functions.invoke('admin-calendario', { body });
  if (error) {
    let msg = String((error as any)?.message || '');
    try {
      const corpo = await (error as any)?.context?.json?.();
      if (corpo?.erro) msg = String(corpo.erro);
    } catch {}
    return { data: null, error: limparMensagemTecnica(msg) || 'Erro ao comunicar com o servidor. Tente novamente.' };
  }
  if (data?.erro) return { data: null, error: String(data.erro) };
  return { data, error: null };
}

export async function fetchBaseCalendario(escolaId: string, periodoLetivoId: string) {
  const res = await chamar({ acao: 'base', escolaId, periodoLetivoId });
  return { data: (res.data ?? null) as BaseCalendario | null, error: res.error };
}

export async function salvarCalendario(escolaId: string, calendario: Partial<Calendario>) {
  const res = await chamar({ acao: 'salvar_calendario', escolaId, calendario });
  return { data: (res.data?.calendario ?? null) as Calendario | null, error: res.error };
}

export async function duplicarCalendario(escolaId: string, id: string) {
  const res = await chamar({ acao: 'duplicar_calendario', escolaId, id });
  return { data: (res.data?.calendario ?? null) as Calendario | null, error: res.error };
}

export async function excluirCalendario(escolaId: string, id: string) {
  const res = await chamar({ acao: 'excluir_calendario', escolaId, id });
  return { data: res.data, error: res.error };
}

export async function fetchEventosCalendario(
  escolaId: string, periodoLetivoId: string, calendarioId?: string,
) {
  const res = await chamar({ acao: 'listar', escolaId, periodoLetivoId, calendarioId: calendarioId || '' });
  return { data: (res.data?.eventos ?? []) as EventoCalendario[], error: res.error };
}

export async function salvarEventoCalendario(escolaId: string, evento: Partial<EventoCalendario>) {
  const res = await chamar({ acao: 'salvar', escolaId, evento });
  return { data: (res.data?.evento ?? null) as EventoCalendario | null, error: res.error };
}

export async function excluirEventoCalendario(escolaId: string, id: string) {
  const res = await chamar({ acao: 'excluir', escolaId, id });
  return { data: res.data, error: res.error };
}

/** Bloqueios/liberações para os leitores antigos (geração de aulas). */
export async function fetchBloqueiosCalendario(escolaId: string, turmaId?: string | null) {
  const res = await chamar({
    acao: 'listar_bloqueios', escolaId, turmaId: turmaId || '',
  });
  return {
    bloqueios: (res.data?.bloqueios ?? []) as Array<{
      data: string; dataFim: string | null; tipo: string; descricao: string | null;
    }>,
    liberacoes: (res.data?.liberacoes ?? []) as Array<{
      data: string; dataFim: string | null; tipo: string; descricao: string | null;
    }>,
    error: res.error,
  };
}

// ── Conta dos 200 dias letivos ────────────────────────────────────
// Dia letivo = segunda a sexta dentro do ano letivo, fora de
// feriado/recesso/férias/suspensão que valha para a turma, mais
// reposição/sábado letivo (e evento marcado como dia letivo) fora
// dos dias de semana. Evento em dia de semana já letivo não conta
// duas vezes; reunião/conselho marcados não letivos tiram o dia.

export const META_DIAS_LETIVOS = 200;

const somarDia = (iso: string): string => {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + 1)).toISOString().slice(0, 10);
};
const diaSemana = (iso: string): number => {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d)).getUTCDay(); // 0 dom .. 6 sáb
};

function expandir(evento: EventoCalendario): string[] {
  const dias: string[] = [];
  let cursor = evento.data;
  const fim = evento.dataFim && evento.dataFim > evento.data ? evento.dataFim : evento.data;
  let guarda = 0;
  while (cursor <= fim && guarda < 400) {
    dias.push(cursor);
    if (cursor === fim) break;
    cursor = somarDia(cursor);
    guarda += 1;
  }
  return dias;
}

const valeParaTurma = (e: EventoCalendario, turmaId?: string) =>
  e.aplicaTodasTurmas || (!!turmaId && e.turmaIds.includes(turmaId));

export interface ResumoDiasLetivos {
  total: number;
  meta: number;
  faltam: number;
  diasSemanaLetivos: number;
  diasExtras: number;
  diasTirados: number;
  porPeriodo: Array<{ periodoId: string; nome: string; dias: number }>;
}

export function contarDiasLetivos(params: {
  inicio: string;
  fim: string;
  eventos: EventoCalendario[];
  turmaId?: string;
  periodos?: BaseCalendario['periodos'];
  meta?: number;
}): ResumoDiasLetivos {
  const meta = params.meta && params.meta > 0 ? params.meta : META_DIAS_LETIVOS;
  const { inicio, fim } = params;
  const eventos = params.eventos.filter((e) => valeParaTurma(e, params.turmaId));
  const naoLetivos = new Set<string>();
  const extras = new Set<string>();
  for (const e of eventos) {
    for (const dia of expandir(e)) {
      if (dia < inicio || dia > fim) continue;
      if (!e.diaLetivo) naoLetivos.add(dia);
      else extras.add(dia);
    }
  }
  // Quem tira o dia manda: feriado no sábado letivo não conta.
  for (const dia of naoLetivos) extras.delete(dia);

  let diasSemanaLetivos = 0;
  let diasTirados = 0;
  const porPeriodo = (params.periodos ?? [])
    .filter((p) => !p.recuperacaoFinal && p.dataInicio && p.dataFim)
    .map((p) => ({ periodoId: p.id, nome: p.nome, dias: 0, ini: p.dataInicio, fim: p.dataFim }));

  if (inicio && fim && inicio <= fim) {
    let cursor = inicio;
    let guarda = 0;
    while (cursor <= fim && guarda < 500) {
      const ds = diaSemana(cursor);
      const semana = ds >= 1 && ds <= 5;
      const letivo = (semana && !naoLetivos.has(cursor)) || extras.has(cursor);
      if (semana && naoLetivos.has(cursor)) diasTirados += 1;
      if (semana && letivo) diasSemanaLetivos += 1;
      if (letivo) {
        const periodo = porPeriodo.find((p) => cursor >= p.ini && cursor <= p.fim);
        if (periodo) periodo.dias += 1;
      }
      if (cursor === fim) break;
      cursor = somarDia(cursor);
      guarda += 1;
    }
  }
  const diasExtras = [...extras].filter((d) => {
    const ds = diaSemana(d);
    return ds === 0 || ds === 6;
  }).length;
  const total = diasSemanaLetivos + diasExtras;
  return {
    total,
    meta,
    faltam: Math.max(0, meta - total),
    diasSemanaLetivos,
    diasExtras,
    diasTirados,
    porPeriodo: porPeriodo.map(({ periodoId, nome, dias }) => ({ periodoId, nome, dias })),
  };
}
