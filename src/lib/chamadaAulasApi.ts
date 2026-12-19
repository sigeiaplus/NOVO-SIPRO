// chamadaAulasApi.ts
//
// Frequência (chamada) das aulas que JÁ existem em `aulas`.
//
// Regras:
//   - Este módulo NUNCA cria aula. Ele só lê `aulas` e grava `chamadas`.
//   - 1 linha em `chamadas` por aluno e aula. Falta = `presente = false`
//     sem abono (mesma leitura do SIDED+ em `fetchFaltasPorAula`).
//   - Aula dada é identificada pelo status em `aulas` (ver marcarAulaRealizada
//     em horariosAulasApi). Status cancelada/futura/pendente não contam.
//   - Divisão fechada é recusada na API, relendo o banco antes de gravar.

import { getSupabaseClient, isSupabaseReady } from './supabase';
import { fetchFechamentoAtivo } from './fechamentoDivisaoApi';
import {
  atribuirDivisaoPorData,
  divisaoEstaFechada,
  DivisaoAcademica,
} from './siproGridApi';

/** Status que NÃO representam aula efetivamente dada. */
export const STATUS_NAO_DADA = ['CANCELADA', 'FUTURA', 'PENDENTE'];

function normalize(value?: string | null): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function aulaEstaDada(status?: string | null): boolean {
  return !STATUS_NAO_DADA.includes(normalize(status));
}

function chunks<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

export interface AulaDaDivisao {
  id: string;
  data: string | null;
  nome: string | null;
  status: string | null;
  dada: boolean;
}

export interface ChamadaAluno {
  alunoId: string;
  presente: boolean;
  abonada: boolean;
  justificada: boolean;
}

export interface FrequenciaDaDivisao {
  aulas: AulaDaDivisao[];
  /** Aulas com status de aula dada (contabilizadas). */
  aulasDadas: number;
  chamadasPorAula: Record<string, ChamadaAluno[]>;
  /** Faltas por aluno nas aulas dadas. */
  faltasPorAluno: Record<string, number>;
}

async function fetchChamadasDasAulas(
  aulaIds: string[]
): Promise<{ data: { aulaId: string; alunoId: string; presente: boolean; abonada: boolean; justificada: boolean }[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: [], error: 'Sistema indisponível no momento. Tente novamente.' };
  if (aulaIds.length === 0) return { data: [], error: null };

  const out: { aulaId: string; alunoId: string; presente: boolean; abonada: boolean; justificada: boolean }[] = [];
  for (const lote of chunks(aulaIds, 80)) {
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
 * Lê as aulas existentes da disciplina na divisão e as chamadas já gravadas.
 * Não cria, não altera e não remove nada.
 */
export async function fetchFrequenciaDaDisciplina(
  turmaDisciplinaId: string,
  divisao: DivisaoAcademica | null
): Promise<{ data: FrequenciaDaDivisao | null; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: null, error: 'Sistema indisponível no momento. Tente novamente.' };
  if (!turmaDisciplinaId) {
    return { data: { aulas: [], aulasDadas: 0, chamadasPorAula: {}, faltasPorAluno: {} }, error: null };
  }

  let query = client
    .from('aulas')
    .select('id,data,nome,status,divisao_id,turma_disciplina_id')
    .eq('turma_disciplina_id', turmaDisciplinaId)
    .order('data', { ascending: true })
    .order('id', { ascending: true })
    .limit(5000);

  const { data, error } = await query;
  if (error) return { data: null, error: 'Erro ao consultar aulas. Tente novamente.' };

  const aulas: AulaDaDivisao[] = [];
  (data ?? []).forEach((a: any) => {
    const div = divisao
      ? atribuirDivisaoPorData({ divisao_id: a.divisao_id ?? null, data: a.data ?? null }, [divisao])
      : null;
    if (divisao && (!div || div.id !== divisao.id)) return;
    aulas.push({
      id: String(a.id),
      data: a.data ? String(a.data).slice(0, 10) : null,
      nome: a.nome ?? null,
      status: a.status ?? null,
      dada: aulaEstaDada(a.status),
    });
  });

  const aulasDadasIds = aulas.filter((a) => a.dada).map((a) => a.id);
  const chamadasRes = await fetchChamadasDasAulas(aulasDadasIds);
  if (chamadasRes.error) return { data: null, error: chamadasRes.error };

  const chamadasPorAula: Record<string, ChamadaAluno[]> = {};
  const faltasPorAluno: Record<string, number> = {};
  chamadasRes.data.forEach((c) => {
    chamadasPorAula[c.aulaId] = [
      ...(chamadasPorAula[c.aulaId] ?? []),
      { alunoId: c.alunoId, presente: c.presente, abonada: c.abonada, justificada: c.justificada },
    ];
    if (!c.presente && !c.abonada) {
      faltasPorAluno[c.alunoId] = (faltasPorAluno[c.alunoId] ?? 0) + 1;
    }
  });

  return {
    data: { aulas, aulasDadas: aulasDadasIds.length, chamadasPorAula, faltasPorAluno },
    error: null,
  };
}

// ─────────────────────────────────────────────
// Gravação da chamada de UMA aula existente
// ─────────────────────────────────────────────

function novoIdUuid(): string {
  const c = (globalThis as any).crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export interface RegistroPresenca {
  alunoId: string;
  presente: boolean;
}

export interface ResultadoChamada {
  success: boolean;
  error: string | null;
  inseridas: number;
  atualizadas: number;
  faltas: number;
}

const falhaChamada = (error: string): ResultadoChamada => ({
  success: false,
  error,
  inseridas: 0,
  atualizadas: 0,
  faltas: 0,
});

/**
 * Grava a chamada de uma aula existente: presença/falta por aluno.
 * Atualiza as chamadas existentes e insere somente as que faltam. Nunca cria
 * aula e nunca apaga chamadas.
 */
export async function salvarChamadaAula(params: {
  aulaId: string;
  turmaDisciplinaId: string;
  registros: RegistroPresenca[];
}): Promise<ResultadoChamada> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return falhaChamada('Sistema indisponível no momento. Tente novamente.');
  if (!params.aulaId) return falhaChamada('Selecione a aula.');
  if (params.registros.length === 0) return falhaChamada('Nenhum aluno para registrar.');

  // A aula precisa existir e pertencer à disciplina da turma informada.
  const { data: aula, error: aulaError } = await client
    .from('aulas')
    .select('id,turma_disciplina_id,divisao_id,data,status')
    .eq('id', params.aulaId)
    .maybeSingle();
  if (aulaError) return falhaChamada('Erro ao consultar a aula. Tente novamente.');
  if (!aula) return falhaChamada('Aula não encontrada. Nenhuma aula é criada por esta tela.');
  if (aula.turma_disciplina_id && String(aula.turma_disciplina_id) !== params.turmaDisciplinaId) {
    return falhaChamada('A aula selecionada não pertence à disciplina escolhida.');
  }

  // Divisão fechada é relida do banco antes de gravar.
  if (aula.divisao_id) {
    const { data: div, error: divError } = await client
      .from('divisoes')
      .select('id,nome,situacao,ordem')
      .eq('id', aula.divisao_id)
      .maybeSingle();
    if (divError) return falhaChamada('Erro ao consultar a divisão. Tente novamente.');
    if (div && divisaoEstaFechada({ situacao: div.situacao })) {
      return falhaChamada(
        `A divisão "${div.nome ?? div.id}" está fechada (situação ${div.situacao}). ` +
          'Não é permitido alterar a chamada nesta divisão.'
      );
    }

    // Fechamento oficial do SIDED+ (`trimestres_fechados`).
    const ordemDivisao = Number(div?.ordem);
    const fechamento = Number.isFinite(ordemDivisao)
      ? await fetchFechamentoAtivo(params.turmaDisciplinaId, ordemDivisao)
      : { fechada: false, fechadoEm: null, error: null };
    if (fechamento.error) {
      return falhaChamada(`Erro ao consultar o fechamento da divisão: ${fechamento.error}`);
    }
    if (fechamento.fechada) {
      return falhaChamada(
        `A divisão "${div?.nome ?? aula.divisao_id}" foi fechada` +
          (fechamento.fechadoEm ? ` em ${new Date(fechamento.fechadoEm).toLocaleString('pt-BR')}` : '') +
          '. Não é permitido alterar a chamada nesta divisão.'
      );
    }
  }

  const { data: existentes, error: existentesError } = await client
    .from('chamadas')
    .select('id,aluno_id,falta_justificada')
    .eq('aula_id', params.aulaId);
  if (existentesError) return falhaChamada('Erro ao consultar chamadas da aula. Tente novamente.');

  const porAluno = new Map<string, { id: string; justificada: boolean }>();
  (existentes ?? []).forEach((c: any) =>
    porAluno.set(String(c.aluno_id), { id: String(c.id), justificada: c.falta_justificada === true })
  );

  const agora = new Date().toISOString();
  let inseridas = 0;
  let atualizadas = 0;
  let faltas = 0;

  const inserir: any[] = [];
  const atualizarPresente: string[] = [];
  const atualizarFalta: string[] = [];

  params.registros.forEach((registro) => {
    if (!registro.alunoId) return;
    if (!registro.presente) faltas += 1;
    const existente = porAluno.get(registro.alunoId);
    if (existente) {
      // Falta justificada é preservada: a chamada não a converte em presença.
      if (registro.presente && existente.justificada) return;
      (registro.presente ? atualizarPresente : atualizarFalta).push(existente.id);
      return;
    }
    inserir.push({
      id: novoIdUuid(),
      aula_id: params.aulaId,
      aluno_id: registro.alunoId,
      presente: registro.presente,
      salvo_em: agora,
      falta_justificada: false,
      falta_abonada: false,
    });
  });

  if (atualizarPresente.length > 0) {
    for (const lote of chunks(atualizarPresente, 100)) {
      const { error } = await client
        .from('chamadas')
        .update({ presente: true, salvo_em: agora })
        .in('id', lote);
      if (error) return falhaChamada('Erro ao atualizar a chamada. Tente novamente.');
    }
    atualizadas += atualizarPresente.length;
  }

  if (atualizarFalta.length > 0) {
    for (const lote of chunks(atualizarFalta, 100)) {
      const { error } = await client
        .from('chamadas')
        .update({ presente: false, salvo_em: agora })
        .in('id', lote);
      if (error) return falhaChamada('Erro ao registrar faltas. Tente novamente.');
    }
    atualizadas += atualizarFalta.length;
  }

  if (inserir.length > 0) {
    for (const lote of chunks(inserir, 400)) {
      const { error } = await client.from('chamadas').insert(lote);
      if (error) return falhaChamada('Erro ao gravar a chamada. Tente novamente.');
    }
    inseridas = inserir.length;
  }

  return { success: true, error: null, inseridas, atualizadas, faltas };
}
