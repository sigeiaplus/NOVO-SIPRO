// calendarioLetivoApi.ts
//
// Leitura única do calendário letivo real do banco (partilhado com o SIDED+).
//
// Tabelas reais (inspecionadas via PostgREST em 2026-12-08, ver
// horariosAulasApi.ts):
//   calendario_escolar(id uuid, escola_id uuid, data date, data_fim date,
//                      tipo text, descricao text)
//   periodos_letivos(id text, escola_id, nome, ano_administrativo,
//                    data_inicial, data_final, situacao)
//   turmas.periodo_letivo_id
//
// Nenhuma lista fixa de feriados existe no código: os bloqueios vêm sempre
// destas tabelas. Tipos desconhecidos NÃO bloqueiam (funcionam como exceção
// explícita configurada no calendário).

import { getSupabaseClient, isSupabaseReady } from './supabase';
import { fetchBloqueiosCalendario } from './calendarioEscolarApi';

export interface BloqueioCalendario {
  data: string;
  dataFim: string | null;
  tipo: string;
  descricao: string | null;
}

export interface PeriodoLetivoVigente {
  id: string;
  nome: string;
  inicio: string | null;
  fim: string | null;
}

export interface CalendarioLetivo {
  bloqueios: BloqueioCalendario[];
  periodo: PeriodoLetivoVigente | null;
  /** Problemas de leitura (ex.: calendário vazio). Não impedem a geração. */
  avisos: string[];
}

export interface DataBloqueada {
  data: string;
  motivo: string;
}

function normalizar(valor?: string | null): string {
  return (valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function dataValida(iso?: string | null): iso is string {
  return !!iso && /^\d{4}-\d{2}-\d{2}/.test(String(iso).slice(0, 10));
}

function diaSeguinte(iso: string): string {
  const [ano, mes, dia] = iso.slice(0, 10).split('-').map(Number);
  const d = new Date(Date.UTC(ano, (mes || 1) - 1, (dia || 1) + 1));
  return d.toISOString().slice(0, 10);
}

/** Tipos do calendário escolar que suspendem aula (feriado, recesso, férias...). */
export function tipoSuspendeAula(tipo?: string | null): boolean {
  const t = normalizar(tipo);
  if (!t) return false;
  if (t.startsWith('feriado')) return true;
  if (t.startsWith('recesso')) return true;
  if (t.startsWith('ferias')) return true;
  if (t.startsWith('suspensao')) return true;
  return ['naoletivo', 'naoletiva', 'pontofacultativo', 'greve'].includes(t);
}

function descreverTipo(tipo?: string | null): string {
  const t = normalizar(tipo);
  if (t.startsWith('feriado')) return 'feriado';
  if (t.startsWith('recesso')) return 'recesso';
  if (t.startsWith('ferias')) return 'férias';
  if (t.startsWith('suspensao')) return 'suspensão de aula';
  if (t === 'pontofacultativo') return 'ponto facultativo';
  if (t === 'greve') return 'greve';
  if (t.startsWith('naoletiv')) return 'dia não letivo';
  return tipo ? String(tipo) : 'data não letiva';
}

/**
 * Lê o calendário escolar da escola (inclui registos globais, escola_id nulo)
 * e o ano letivo da turma.
 */
export async function fetchCalendarioLetivo(params: {
  escolaId: string | null;
  turmaId: string | null;
}): Promise<{ data: CalendarioLetivo; error: string | null }> {
  const vazio: CalendarioLetivo = { bloqueios: [], periodo: null, avisos: [] };
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: vazio, error: 'Sistema indisponível no momento. Tente novamente.' };

  const avisos: string[] = [];

  let periodoLetivoId: string | null = null;
  if (params.turmaId) {
    const { data: turma, error: turmaError } = await client
      .from('turmas')
      .select('id,periodo_letivo_id')
      .eq('id', params.turmaId)
      .maybeSingle();
    if (turmaError) {
      return { data: vazio, error: 'Erro ao consultar a turma. Tente novamente.' };
    }
    periodoLetivoId = turma?.periodo_letivo_id ? String(turma.periodo_letivo_id) : null;
  }

  const [calRes, periodoRes] = await Promise.all([
    params.escolaId
      ? fetchBloqueiosCalendario(params.escolaId, params.turmaId)
      : Promise.resolve({ bloqueios: [], liberacoes: [], error: null as string | null }),
    periodoLetivoId
      ? client
          .from('periodos_letivos')
          .select('id,nome,data_inicial,data_final')
          .eq('id', periodoLetivoId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null } as { data: any; error: any }),
  ]);

  if (calRes.error) {
    return {
      data: vazio,
      error: 'Erro ao consultar o calendário escolar. Tente novamente.',
    };
  }
  if (periodoRes.error) {
    return {
      data: vazio,
      error: 'Erro ao consultar o ano letivo. Tente novamente.',
    };
  }

  const bloqueios: BloqueioCalendario[] = [...calRes.bloqueios, ...calRes.liberacoes]
    .filter((c: any) => dataValida(c.data))
    .map((c: any) => ({
      data: String(c.data).slice(0, 10),
      dataFim: dataValida(c.dataFim) ? String(c.dataFim).slice(0, 10) : null,
      tipo: String(c.tipo ?? ''),
      descricao: c.descricao ? String(c.descricao) : null,
    }));

  let periodo: PeriodoLetivoVigente | null = null;
  if (periodoRes.data) {
    const p: any = periodoRes.data;
    periodo = {
      id: String(p.id),
      nome: p.nome ?? '',
      inicio: dataValida(p.data_inicial) ? String(p.data_inicial).slice(0, 10) : null,
      fim: dataValida(p.data_final) ? String(p.data_final).slice(0, 10) : null,
    };
  } else {
    avisos.push(
      'A turma não tem ano letivo vinculado em "turmas.periodo_letivo_id". ' +
        'Só o calendário escolar foi usado na validação.'
    );
  }

  if (bloqueios.length === 0) {
    avisos.push('Nenhum feriado, recesso ou suspensão cadastrado no Calendário Escolar para esta escola.');
  }

  return { data: { bloqueios, periodo, avisos }, error: null };
}

/** Mapa data → motivo, com os intervalos do calendário expandidos dia a dia. */
// Cache por objeto de calendário: motivoNaoLetivo() é chamado uma vez por
// data sugerida (centenas) e reconstruir o mapa expandindo cada intervalo
// dia a dia a cada chamada era custo quadrático na tela de distribuição.
const cacheMapaBloqueios = new WeakMap<CalendarioLetivo, Map<string, string>>();

export function mapaDeBloqueios(calendario: CalendarioLetivo | null | undefined): Map<string, string> {
  if (!calendario) return new Map<string, string>();
  const emCache = cacheMapaBloqueios.get(calendario);
  if (emCache) return emCache;
  const mapa = new Map<string, string>();

  for (const b of calendario.bloqueios) {
    // Bloqueio já vem filtrado (dia não letivo) da Edge; sábado
    // letivo/reposição são liberação e não bloqueiam.
    const tNorm = normalizar(b.tipo);
    if (tNorm === 'sabadoletivo' || tNorm === 'reposicao') continue;
    const rotulo = descreverTipo(b.tipo);
    const detalhe = b.descricao ? ` — ${b.descricao}` : '';
    const inicio = b.data;
    const fim = b.dataFim && b.dataFim > inicio ? b.dataFim : inicio;
    let cursor = inicio;
    let guarda = 0;
    while (cursor <= fim && guarda < 400) {
      if (!mapa.has(cursor)) {
        mapa.set(
          cursor,
          `${rotulo.charAt(0).toUpperCase()}${rotulo.slice(1)} no calendário escolar${detalhe}`
        );
      }
      if (cursor === fim) break;
      cursor = diaSeguinte(cursor);
      guarda += 1;
    }
  }
  for (const b of calendario.bloqueios) {
    const t = normalizar(b.tipo);
    if (t !== 'sabadoletivo' && t !== 'reposicao') continue;
    const inicio = b.data;
    const fim = b.dataFim && b.dataFim > inicio ? b.dataFim : inicio;
    let cursor = inicio;
    let guarda = 0;
    while (cursor <= fim && guarda < 400) {
      mapa.delete(cursor);
      if (cursor === fim) break;
      cursor = diaSeguinte(cursor);
      guarda += 1;
    }
  }
  cacheMapaBloqueios.set(calendario, mapa);
  return mapa;
}

/** Motivo pelo qual a data não é letiva; null quando é letiva. */
export function motivoNaoLetivo(
  data: string,
  calendario: CalendarioLetivo | null | undefined
): string | null {
  const iso = String(data || '').slice(0, 10);
  if (!dataValida(iso)) return 'Data inválida.';

  const mapa = mapaDeBloqueios(calendario);
  const bloqueio = mapa.get(iso);
  if (bloqueio) return bloqueio;

  const periodo = calendario?.periodo ?? null;
  if (periodo?.inicio && iso < periodo.inicio) {
    return `Fora do ano letivo "${periodo.nome}" (início ${periodo.inicio}).`;
  }
  if (periodo?.fim && iso > periodo.fim) {
    return `Fora do ano letivo "${periodo.nome}" (fim ${periodo.fim}).`;
  }
  return null;
}

/** Separa as datas letivas das bloqueadas, com o motivo de cada bloqueio. */
export function validarDatasLetivas(
  datas: string[],
  calendario: CalendarioLetivo | null | undefined
): { letivas: string[]; bloqueadas: DataBloqueada[] } {
  const letivas: string[] = [];
  const bloqueadas: DataBloqueada[] = [];
  for (const data of datas) {
    const iso = String(data || '').slice(0, 10);
    const motivo = motivoNaoLetivo(iso, calendario);
    if (motivo) bloqueadas.push({ data: iso, motivo });
    else letivas.push(iso);
  }
  return { letivas, bloqueadas };
}

/**
 * Próxima data letiva. Com `diaSemana` (1=segunda...7=domingo), procura o
 * mesmo dia da semana nas semanas seguintes; sem ele, procura o dia seguinte.
 */
export function proximaDataLetiva(
  data: string,
  calendario: CalendarioLetivo | null | undefined,
  diaSemana?: number | null
): string | null {
  if (!dataValida(data)) return null;
  const passo = diaSemana ? 7 : 1;
  const tentativas = diaSemana ? 26 : 60;
  let cursor = data;
  for (let i = 0; i < tentativas; i++) {
    cursor = diaSemana ? somarDiasISO(cursor, passo) : diaSeguinte(cursor);
    if (!motivoNaoLetivo(cursor, calendario)) return cursor;
  }
  return null;
}

function somarDiasISO(iso: string, dias: number): string {
  const [ano, mes, dia] = iso.slice(0, 10).split('-').map(Number);
  const d = new Date(Date.UTC(ano, (mes || 1) - 1, (dia || 1) + dias));
  return d.toISOString().slice(0, 10);
}
