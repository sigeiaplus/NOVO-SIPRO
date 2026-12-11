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
  if (!client || !isSupabaseReady()) return { data: [], error: 'Supabase não está configurado.' };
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
      if (error) return { data: [], error: `Erro ao consultar chamadas: ${error.message}` };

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
  if (!client || !isSupabaseReady()) return { data: null, error: 'Supabase não está configurado.' };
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

  if (error) return { data: null, error: `Erro ao consultar aulas: ${error.message}` };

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
// Marcar aula como dada (não cria aula)
// ─────────────────────────────────────────────

export async function marcarAulaDada(
  aulaId: string,
  dada: boolean
): Promise<{ success: boolean; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { success: false, error: 'Supabase não está configurado.' };
  if (!aulaId) return { success: false, error: 'Aula não informada.' };

  const { data: aula, error: aulaError } = await client
    .from('aulas')
    .select('id,status,divisao_id')
    .eq('id', aulaId)
    .maybeSingle();
  if (aulaError) return { success: false, error: `Erro ao consultar a aula: ${aulaError.message}` };
  if (!aula) return { success: false, error: 'Aula não encontrada. Nenhuma aula é criada aqui.' };

  if (aula.divisao_id) {
    const { data: div, error: divError } = await client
      .from('divisoes')
      .select('id,nome,situacao')
      .eq('id', aula.divisao_id)
      .maybeSingle();
    if (divError) return { success: false, error: `Erro ao consultar a divisão: ${divError.message}` };
    if (div && divisaoEstaFechada({ situacao: div.situacao })) {
      return {
        success: false,
        error: `A divisão "${div.nome ?? div.id}" está fechada. Não é permitido marcar aulas nesta divisão.`,
      };
    }
  }

  const { error } = await client
    .from('aulas')
    .update({ status: dada ? 'realizada' : 'pendente' })
    .eq('id', aulaId);
  if (error) return { success: false, error: `Erro ao atualizar a aula: ${error.message}` };

  return { success: true, error: null };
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
  if (!client || !isSupabaseReady()) return falhaFaltas('Supabase não está configurado.');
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
    .select('id,nome,situacao')
    .eq('id', entrada.divisao.id)
    .maybeSingle();
  if (divError) return falhaFaltas(`Erro ao consultar a divisão: ${divError.message}`);
  if (!divRow) return falhaFaltas('Divisão não encontrada no banco.');
  if (divisaoEstaFechada({ situacao: divRow.situacao })) {
    return falhaFaltas(
      `A divisão "${divRow.nome ?? divRow.id}" está fechada (situação ${divRow.situacao}). ` +
        'Não é permitido alterar faltas nesta divisão.'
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
      if (error) return falhaFaltas(`Erro ao gravar a chamada: ${error.message}`);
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
    if (error) return falhaFaltas(`Erro ao registrar faltas: ${error.message}`);
  }

  for (const lote of chunks(paraPresenca, 100)) {
    const { error } = await client
      .from('chamadas')
      .update({ presente: true, salvo_em: agora })
      .in('id', lote);
    if (error) return falhaFaltas(`Erro ao ajustar faltas: ${error.message}`);
  }

  return {
    success: true,
    error: null,
    chamadasCriadas: inserir.length,
    faltasAjustadas: paraFalta.length + paraPresenca.length,
    aulasDadas: aulasDadas.length,
  };
}
