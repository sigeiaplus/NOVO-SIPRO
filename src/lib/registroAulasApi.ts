// registroAulasApi.ts
//
// Aulas dadas e faltas do SIPRO sobre o contrato real do banco:
//   aulas(id, data, nome, descricao, status, turma_id, turma_disciplina_id,
//     professor_id, divisao_id, reposicao, aula_origem_id, created_at)
//   chamadas(id, aula_id, aluno_id, presente, salvo_em, falta_justificada,
//     tipo_justificativa, detalhes_justificativa, observacoes_justificativa,
//     falta_abonada)
//
// Regras:
//   - `aulas` é criada apenas por GERAR AULAS / distribuição semanal. Este
//     módulo NUNCA cria, duplica nem apaga aulas. Ele só marca a aula como dada
//     (aulas.status) e grava a chamada em `chamadas`.
//   - Aula dada = `aulas.status` diferente de CANCELADA, FUTURA ou PENDENTE.
//   - Falta = `chamadas.presente = false` sem `falta_abonada` (mesma leitura do
//     SIDED+ em `fetchFaltasPorAula`).
//   - Ausência de linha em `chamadas` = presença. Por isso a falta simplificada
//     cria a linha de presença nas aulas existentes antes de marcar a falta.
//   - Divisão fechada é recusada relendo `divisoes.situacao` antes de gravar.

import { getSupabaseClient, isSupabaseReady } from './supabase';
import { fetchFechamentosAtivos, fetchFechamentoAtivo } from './fechamentoDivisaoApi';
import {
  atribuirDivisaoPorData,
  divisaoEstaFechada,
  DivisaoAcademica,
} from './siproGridApi';

/** Status que NÃO representam aula efetivamente dada. */
export const STATUS_NAO_DADA = ['CANCELADA', 'FUTURA', 'PENDENTE'];

const STATUS_NAO_REALIZADO = STATUS_NAO_DADA;
const TAMANHO_LOTE = 80;

function normalize(value?: string | null): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function chunks<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

export function aulaEstaDada(status?: string | null): boolean {
  return !STATUS_NAO_REALIZADO.includes(normalize(status));
}

export interface AulaRegistrada {
  id: string;
  data: string | null;
  status: string | null;
  divisaoId: string | null;
  turmaDisciplinaId: string | null;
  reposicao: boolean;
  /** true quando o status representa aula efetivamente dada. */
  dada: boolean;
}

export interface ChamadaAula {
  id: string;
  aulaId: string;
  alunoId: string;
  presente: boolean;
  abonada: boolean;
  justificada: boolean;
}

export interface SituacaoAulasDivisao {
  /** Todas as aulas da disciplina na divisão, dadas e não dadas. */
  aulas: AulaRegistrada[];
  chamadas: ChamadaAula[];
  /** Faltas por aluno: chamadas com `presente = false` e sem abono. */
  faltasPorAluno: Record<string, number>;
  /** Aulas com status de aula dada (contabilizadas). */
  aulasDadas: number;
}

// ─────────────────────────────────────────────
// Leitura
// ─────────────────────────────────────────────

export async function fetchChamadasDasAulas(
  aulaIds: string[]
): Promise<{ data: ChamadaAula[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: [], error: 'Sistema indisponível no momento. Tente novamente.' };
  if (aulaIds.length === 0) return { data: [], error: null };

  const out: ChamadaAula[] = [];
  for (const lote of chunks(aulaIds, TAMANHO_LOTE)) {
    // Paginação obrigatória: uma divisão com 40 aulas e 35 alunos passa de
    // 1000 chamadas, que é o limite padrão de linhas do PostgREST.
    for (let from = 0; ; from += 1000) {
      const { data, error } = await client
        .from('chamadas')
        .select('id,aula_id,aluno_id,presente,falta_abonada,falta_justificada')
        .in('aula_id', lote)
        .order('id', { ascending: true })
        .range(from, from + 999);
      if (error) return { data: [], error: 'Erro ao consultar chamadas. Tente novamente.' };

      const rows = data ?? [];
      rows.forEach((c: any) => {
        out.push({
          id: String(c.id),
          aulaId: String(c.aula_id),
          alunoId: String(c.aluno_id),
          presente: c.presente === true,
          abonada: c.falta_abonada === true,
          justificada: c.falta_justificada === true,
        });
      });
      if (rows.length < 1000) break;
    }
  }
  return { data: out, error: null };
}

/**
 * Aulas da disciplina na divisão (todas) e chamadas das aulas dadas.
 * A divisão vem de `divisao_id` quando existe; registros legados sem divisão
 * são atribuídos pela vigência configurada (mesma regra do consolidado).
 */
export async function fetchSituacaoAulasDivisao(
  turmaDisciplinaId: string,
  divisao: DivisaoAcademica
): Promise<{ data: SituacaoAulasDivisao | null; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: null, error: 'Sistema indisponível no momento. Tente novamente.' };
  if (!turmaDisciplinaId || !divisao?.id) {
    return {
      data: { aulas: [], chamadas: [], faltasPorAluno: {}, aulasDadas: 0 },
      error: null,
    };
  }

  const { data, error } = await client
    .from('aulas')
    .select('id,data,status,divisao_id,turma_disciplina_id,reposicao')
    .eq('turma_disciplina_id', turmaDisciplinaId)
    .order('data', { ascending: true })
    .order('id', { ascending: true })
    .limit(5000);

  if (error) return { data: null, error: 'Erro ao consultar aulas. Tente novamente.' };

  const aulas: AulaRegistrada[] = [];
  (data ?? []).forEach((a: any) => {
    const div = atribuirDivisaoPorData(
      { divisao_id: a.divisao_id ?? null, data: a.data ?? null },
      [divisao]
    );
    if (!div || div.id !== divisao.id) return;
    aulas.push({
      id: String(a.id),
      data: a.data ? String(a.data).slice(0, 10) : null,
      status: a.status ?? null,
      divisaoId: a.divisao_id ?? null,
      turmaDisciplinaId: a.turma_disciplina_id ?? null,
      reposicao: a.reposicao === true,
      dada: aulaEstaDada(a.status),
    });
  });

  const aulasDadasIds = aulas.filter((a) => a.dada).map((a) => a.id);
  const chamadasRes = await fetchChamadasDasAulas(aulasDadasIds);
  if (chamadasRes.error) return { data: null, error: chamadasRes.error };

  const faltasPorAluno: Record<string, number> = {};
  chamadasRes.data.forEach((c) => {
    if (c.presente || c.abonada) return;
    faltasPorAluno[c.alunoId] = (faltasPorAluno[c.alunoId] ?? 0) + 1;
  });

  return {
    data: {
      aulas,
      chamadas: chamadasRes.data,
      faltasPorAluno,
      aulasDadas: aulasDadasIds.length,
    },
    error: null,
  };
}

// ─────────────────────────────────────────────
// Datas (usadas pela geração de aulas)
// ─────────────────────────────────────────────

export function dataLocalISO(d: Date = new Date()): string {
  const ano = d.getFullYear();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

export function somarDias(iso: string, delta: number): string {
  const [ano, mes, dia] = String(iso).slice(0, 10).split('-').map(Number);
  const d = new Date(Date.UTC(ano, (mes || 1) - 1, dia || 1));
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

// ─────────────────────────────────────────────
// Marcar aulas como dadas (não cria aula)
// ─────────────────────────────────────────────
//
// O banco tem a restrição `aulas_status_check`, que só aceita alguns valores
// de `aulas.status`. Os valores aceitos variam entre instalações, por isso a
// gravação tenta os candidatos até um ser aceito. O valor aceito é reaproveitado
// nas próximas gravações da mesma sessão.

const STATUS_DADA_CANDIDATOS = [
  'Realizada',
  'realizada',
  'REALIZADA',
  'Lecionada',
  'lecionada',
  'LECIONADA',
  'DADA',
];
const STATUS_NAO_DADA_CANDIDATOS = ['pendente', 'Pendente', 'FUTURA', 'PENDENTE', 'Pendente de lançamento'];

let statusDadaAceito: string | null = null;
let statusNaoDadaAceito: string | null = null;

function ehErroDeCheckConstraint(mensagem: string): boolean {
  return /check constraint|aulas_status_check|violates check/i.test(mensagem);
}

async function gravarStatusAulas(
  ids: string[],
  dada: boolean
): Promise<{ error: string | null; status: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { error: 'Sistema indisponível no momento. Tente novamente.', status: null };

  const memorizado = dada ? statusDadaAceito : statusNaoDadaAceito;
  const candidatos = [
    ...(memorizado ? [memorizado] : []),
    ...(dada ? STATUS_DADA_CANDIDATOS : STATUS_NAO_DADA_CANDIDATOS),
  ].filter((s, i, arr) => arr.indexOf(s) === i);

  let ultimoErro = '';
  for (const status of candidatos) {
    let falha: string | null = null;
    for (const lote of chunks(ids, 100)) {
      const { error } = await client.from('aulas').update({ status }).in('id', lote);
      if (error) {
        falha = error.message;
        break;
      }
    }
    if (!falha) {
      if (dada) statusDadaAceito = status;
      else statusNaoDadaAceito = status;
      return { error: null, status };
    }
    ultimoErro = falha;
    if (!ehErroDeCheckConstraint(falha)) break;
  }

  return { error: ultimoErro, status: null };
}

/**
 * Garante uma linha de chamada com presença para cada aluno e aula dada.
 * Ausência de linha em `chamadas` já significa presença, mas o fluxo oficial
 * (SIDED+) espera as chamadas lançadas quando a aula é marcada como dada.
 */
async function garantirPresencas(
  aulaIds: string[],
  alunos: string[]
): Promise<{ inseridas: number; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { inseridas: 0, error: 'Sistema indisponível no momento. Tente novamente.' };
  if (aulaIds.length === 0 || alunos.length === 0) return { inseridas: 0, error: null };

  const existentes = new Set<string>();
  for (const lote of chunks(aulaIds, TAMANHO_LOTE)) {
    for (let from = 0; ; from += 1000) {
      const { data, error } = await client
        .from('chamadas')
        .select('aula_id,aluno_id')
        .in('aula_id', lote)
        .order('id', { ascending: true })
        .range(from, from + 999);
      if (error) return { inseridas: 0, error: 'Erro ao consultar chamadas. Tente novamente.' };
      const rows = data ?? [];
      rows.forEach((c: any) => existentes.add(`${c.aula_id}|${c.aluno_id}`));
      if (rows.length < 1000) break;
    }
  }

  const agora = new Date().toISOString();
  const inserir: any[] = [];
  aulaIds.forEach((aulaId) => {
    alunos.forEach((alunoId) => {
      if (existentes.has(`${aulaId}|${alunoId}`)) return;
      inserir.push({
        id: novoIdUuid(),
        aula_id: aulaId,
        aluno_id: alunoId,
        presente: true,
        salvo_em: agora,
        falta_justificada: false,
        falta_abonada: false,
      });
    });
  });

  for (const lote of chunks(inserir, 400)) {
    const { error } = await client.from('chamadas').insert(lote);
    if (error) return { inseridas: 0, error: 'Erro ao gravar a chamada. Tente novamente.' };
  }

  return { inseridas: inserir.length, error: null };
}

/**
 * Marca (ou desmarca) aulas como dadas.
 * Marcar como dada também lança a chamada com presença de todos os alunos.
 */
export async function marcarAulasDadas(
  aulaIds: string[],
  dada: boolean,
  alunos: string[] = []
): Promise<{ success: boolean; error: string | null; atualizadas: number; chamadasCriadas: number }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { success: false, error: 'Sistema indisponível no momento. Tente novamente.', atualizadas: 0, chamadasCriadas: 0 };
  }
  const ids = aulaIds.filter(Boolean);
  if (ids.length === 0) {
    return { success: false, error: 'Nenhuma aula selecionada.', atualizadas: 0, chamadasCriadas: 0 };
  }

  const { data: aulas, error: aulaError } = await client
    .from('aulas')
    .select('id,divisao_id,turma_disciplina_id')
    .in('id', ids);
  if (aulaError) {
    return { success: false, error: 'Erro ao consultar as aulas. Tente novamente.', atualizadas: 0, chamadasCriadas: 0 };
  }
  if (!aulas || aulas.length === 0) {
    return { success: false, error: 'Aula não encontrada. Nenhuma aula é criada aqui.', atualizadas: 0, chamadasCriadas: 0 };
  }

  const divisaoIds = Array.from(new Set(aulas.map((a: any) => a.divisao_id).filter(Boolean)));
  if (divisaoIds.length > 0) {
    const { data: divs, error: divError } = await client
      .from('divisoes')
      .select('id,nome,situacao,ordem')
      .in('id', divisaoIds);
    if (divError) {
      return { success: false, error: 'Erro ao consultar a divisão. Tente novamente.', atualizadas: 0, chamadasCriadas: 0 };
    }
    const fechada = (divs ?? []).find((d: any) => divisaoEstaFechada({ situacao: d.situacao }));
    if (fechada) {
      return {
        success: false,
        error: `A divisão "${(fechada as any).nome ?? (fechada as any).id}" está fechada. Não é permitido marcar aulas nesta divisão.`,
        atualizadas: 0,
        chamadasCriadas: 0,
      };
    }

    // Fechamento oficial do SIDED+ (`trimestres_fechados`).
    const ordemPorDivisao = new Map<string, number>(
      (divs ?? []).map((d: any) => [String(d.id), Number(d.ordem)])
    );
    const pares = aulas
      .map((a: any) => ({
        td: String(a.turma_disciplina_id ?? ''),
        ordem: ordemPorDivisao.get(String(a.divisao_id)),
      }))
      .filter((p) => p.td && p.ordem != null && Number.isFinite(p.ordem));

    if (pares.length > 0) {
      const fechRes = await fetchFechamentosAtivos(
        [...new Set(pares.map((p) => p.td))],
        [...new Set(pares.map((p) => p.ordem as number))]
      );
      if (fechRes.error) {
        return {
          success: false,
          error: `Erro ao consultar o fechamento da divisão: ${fechRes.error}`,
          atualizadas: 0,
          chamadasCriadas: 0,
        };
      }
      const fechadasSet = new Set(
        fechRes.data.map((r) => `${r.turma_disciplina_id}|${r.trimestre}`)
      );
      const bloqueada = pares.find((p) => fechadasSet.has(`${p.td}|${p.ordem}`));
      if (bloqueada) {
        return {
          success: false,
          error: 'Divisão fechada. Não é permitido marcar aulas nesta divisão.',
          atualizadas: 0,
          chamadasCriadas: 0,
        };
      }
    }
  }

  const status = await gravarStatusAulas(ids.map((id) => String(id)), dada);
  if (status.error) {
    return { success: false, error: `Erro ao atualizar a aula: ${status.error}`, atualizadas: 0, chamadasCriadas: 0 };
  }

  let chamadasCriadas = 0;
  if (dada && alunos.length > 0) {
    const presencas = await garantirPresencas(ids.map((id) => String(id)), alunos);
    if (presencas.error) {
      return { success: false, error: presencas.error, atualizadas: ids.length, chamadasCriadas: 0 };
    }
    chamadasCriadas = presencas.inseridas;
  }

  return { success: true, error: null, atualizadas: ids.length, chamadasCriadas };
}

export async function marcarAulaDada(
  aulaId: string,
  dada: boolean,
  alunos: string[] = []
): Promise<{ success: boolean; error: string | null; chamadasCriadas: number }> {
  const res = await marcarAulasDadas([aulaId], dada, alunos);
  return { success: res.success, error: res.error, chamadasCriadas: res.chamadasCriadas };
}

// ─────────────────────────────────────────────
// Faltas simplificadas (quantidade por aluno)
// ─────────────────────────────────────────────

export interface EntradaFaltasSimplificadas {
  turmaDisciplinaId: string;
  divisao: DivisaoAcademica;
  /** Todos os alunos que devem ter chamada nas aulas dadas. */
  alunos: string[];
  /** Aluno ausente do mapa fica sem alteração. */
  faltasPorAluno: Record<string, number>;
}

export interface ResultadoFaltas {
  success: boolean;
  error: string | null;
  chamadasCriadas: number;
  faltasAjustadas: number;
  aulasDadas: number;
}

const falhaFaltas = (error: string): ResultadoFaltas => ({
  success: false,
  error,
  chamadasCriadas: 0,
  faltasAjustadas: 0,
  aulasDadas: 0,
});

function novoIdUuid(): string {
  const c = (globalThis as any).crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Lança a quantidade de faltas por aluno nas aulas que JÁ existem e estão
 * marcadas como dadas. Não cria aula. As chamadas que faltam são inseridas com
 * presença; a falta é gravada em `chamadas.presente = false`.
 */
export async function salvarFaltasSimplificadas(
  entrada: EntradaFaltasSimplificadas
): Promise<ResultadoFaltas> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return falhaFaltas('Sistema indisponível no momento. Tente novamente.');
  if (!entrada.turmaDisciplinaId) return falhaFaltas('Selecione a disciplina da turma.');
  if (!entrada.divisao?.id) return falhaFaltas('Selecione a divisão.');
  if (entrada.alunos.length === 0) return falhaFaltas('A turma não possui alunos vinculados.');

  for (const [alunoId, valor] of Object.entries(entrada.faltasPorAluno)) {
    const faltas = Number(valor);
    if (!alunoId) return falhaFaltas('Aluno inválido no lançamento de faltas.');
    if (!Number.isInteger(faltas) || faltas < 0) {
      return falhaFaltas('A quantidade de faltas deve ser um número inteiro maior ou igual a zero.');
    }
  }

  // Situação oficial da divisão, relida do banco antes de qualquer gravação.
  const { data: divRow, error: divError } = await client
    .from('divisoes')
    .select('id,nome,situacao,ordem')
    .eq('id', entrada.divisao.id)
    .maybeSingle();
  if (divError) return falhaFaltas('Erro ao consultar a divisão. Tente novamente.');
  if (!divRow) return falhaFaltas('Divisão não encontrada.');
  if (divisaoEstaFechada({ situacao: divRow.situacao })) {
    return falhaFaltas(
      `A divisão "${divRow.nome ?? divRow.id}" está fechada (situação ${divRow.situacao}). ` +
        'Não é permitido alterar faltas nesta divisão.'
    );
  }

  // Fechamento oficial do SIDED+ (`trimestres_fechados`).
  const fechamento = await fetchFechamentoAtivo(entrada.turmaDisciplinaId, Number((divRow as any).ordem));
  if (fechamento.error) return falhaFaltas(`Erro ao consultar o fechamento da divisão: ${fechamento.error}`);
  if (fechamento.fechada) {
    return falhaFaltas(
      `A divisão "${divRow.nome ?? divRow.id}" foi fechada` +
        (fechamento.fechadoEm ? ` em ${new Date(fechamento.fechadoEm).toLocaleString('pt-BR')}` : '') +
        '. Não é permitido alterar faltas nesta divisão.'
    );
  }

  const situacaoRes = await fetchSituacaoAulasDivisao(entrada.turmaDisciplinaId, entrada.divisao);
  if (situacaoRes.error || !situacaoRes.data) {
    return falhaFaltas(situacaoRes.error || 'Não foi possível ler as aulas da disciplina.');
  }
  const situacao = situacaoRes.data;
  const aulasDadas = situacao.aulas.filter((a) => a.dada);

  for (const valor of Object.values(entrada.faltasPorAluno)) {
    if (Number(valor) > aulasDadas.length) {
      return falhaFaltas(
        `As faltas (${Number(valor)}) não podem passar do total de aulas dadas (${aulasDadas.length}).`
      );
    }
  }

  // Chamada existente por aula + aluno.
  const existentes = new Map<string, ChamadaAula>();
  situacao.chamadas.forEach((c) => existentes.set(`${c.aulaId}|${c.alunoId}`, c));

  // Presenças que faltam (aulas dadas sem linha em `chamadas`).
  const agora = new Date().toISOString();
  const inserir: any[] = [];
  entrada.alunos.forEach((alunoId) => {
    aulasDadas.forEach((aula) => {
      if (existentes.has(`${aula.id}|${alunoId}`)) return;
      inserir.push({
        id: novoIdUuid(),
        aula_id: aula.id,
        aluno_id: alunoId,
        presente: true,
        salvo_em: agora,
        falta_justificada: false,
        falta_abonada: false,
      });
    });
  });

  if (inserir.length > 0) {
    for (const lote of chunks(inserir, 400)) {
      const { error } = await client.from('chamadas').insert(lote);
      if (error) return falhaFaltas('Erro ao gravar a chamada. Tente novamente.');
    }
  }

  // Ordena as chamadas pela data da aula para escolher de forma estável.
  const dataDaAula = new Map<string, string>();
  aulasDadas.forEach((a) => dataDaAula.set(a.id, String(a.data ?? '')));

  const chamadasPorAluno = new Map<string, ChamadaAula[]>();
  const todas = [...situacao.chamadas];
  inserir.forEach((row) => {
    todas.push({
      id: row.id,
      aulaId: row.aula_id,
      alunoId: row.aluno_id,
      presente: true,
      abonada: false,
      justificada: false,
    });
  });
  todas.forEach((c) => {
    chamadasPorAluno.set(c.alunoId, [...(chamadasPorAluno.get(c.alunoId) ?? []), c]);
  });

  const paraFalta: string[] = [];
  const paraPresenca: string[] = [];

  for (const [alunoId, valor] of Object.entries(entrada.faltasPorAluno)) {
    const desejadas = Number(valor);
    const doAluno = chamadasPorAluno.get(alunoId) ?? [];
    const faltasAtuais = doAluno.filter((c) => !c.presente && !c.abonada);

    if (desejadas > faltasAtuais.length) {
      const candidatas = doAluno
        .filter((c) => c.presente && !c.justificada)
        .sort((a, b) => String(dataDaAula.get(a.aulaId) ?? '').localeCompare(String(dataDaAula.get(b.aulaId) ?? '')));
      const faltam = desejadas - faltasAtuais.length;
      if (candidatas.length < faltam) {
        return falhaFaltas(
          `Não há aulas dadas suficientes para ${faltam} falta(s). Confira as aulas marcadas como dadas.`
        );
      }
      candidatas.slice(0, faltam).forEach((c) => paraFalta.push(c.id));
    } else if (desejadas < faltasAtuais.length) {
      const candidatas = faltasAtuais
        .filter((c) => !c.justificada)
        .sort((a, b) => String(dataDaAula.get(b.aulaId) ?? '').localeCompare(String(dataDaAula.get(a.aulaId) ?? '')));
      const sobram = faltasAtuais.length - desejadas;
      if (candidatas.length < sobram) {
        return falhaFaltas(
          'Não foi possível reduzir as faltas: as faltas restantes estão justificadas e são preservadas.'
        );
      }
      candidatas.slice(0, sobram).forEach((c) => paraPresenca.push(c.id));
    }
  }

  for (const lote of chunks(paraFalta, 100)) {
    const { error } = await client
      .from('chamadas')
      .update({ presente: false, salvo_em: agora })
      .in('id', lote);
    if (error) return falhaFaltas('Erro ao registrar faltas. Tente novamente.');
  }

  for (const lote of chunks(paraPresenca, 100)) {
    const { error } = await client
      .from('chamadas')
      .update({ presente: true, salvo_em: agora })
      .in('id', lote);
    if (error) return falhaFaltas('Erro ao ajustar faltas. Tente novamente.');
  }

  return {
    success: true,
    error: null,
    chamadasCriadas: inserir.length,
    faltasAjustadas: paraFalta.length + paraPresenca.length,
    aulasDadas: aulasDadas.length,
  };
}
