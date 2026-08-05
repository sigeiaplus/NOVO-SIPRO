// siproGridApi.ts
import { getSupabaseClient, isSupabaseReady } from './supabase';

export interface GridAluno {
  id: string;
  nome_completo: string;
  codigo_simade?: string;
  codigo_inep?: string;
  data_nascimento?: string;
  situacao_final?: string;
  turma_id?: string;
  escola_id?: string;
}

export interface GridDisciplina {
  id: string;           // disciplina_id
  turmaDisciplinaId: string; // id de turma_disciplinas
  nome: string;
  professorId?: string;
}

export interface GridNotaMap {
  [key: string]: number | null; // key: `${alunoId}_${turmaDisciplinaId}`
}

export interface GridFaltaMap {
  [key: string]: number; // key: `${alunoId}_${turmaDisciplinaId}`
}

export interface GridAulasInfo {
  aulasDadasMap: { [turmaDisciplinaId: string]: number };
  aulasPrevistasMap: { [turmaDisciplinaId: string]: number };
}

// ─────────────────────────────────────────────
// 1. ALUNOS
// ─────────────────────────────────────────────

/**
 * Busca alunos pelo vínculo atual (turma_id + escola_id).
 * NUNCA usa turma_origem_id nem tabela 'students'.
 */
export async function fetchAlunosDaTurmaGrid(
  turmaId: string,
  escolaId: string
): Promise<{ data: GridAluno[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: [], error: 'Supabase não conectado' };

  const { data, error } = await client
    .from('alunos')
    .select('id,nome_completo,codigo_simade,codigo_inep,data_nascimento,situacao_final,turma_id,escola_id')
    .eq('turma_id', turmaId)
    .eq('escola_id', escolaId)
    .order('nome_completo', { ascending: true });

  if (error) return { data: [], error: error.message };
  return { data: data ?? [], error: null };
}

// ─────────────────────────────────────────────
// 2. DISCIPLINAS
// ─────────────────────────────────────────────

/**
 * Busca disciplinas via turma_disciplinas → disciplinas.
 * Nunca usa texto solto.
 */
export async function fetchDisciplinasDaTurmaGrid(
  turmaId: string
): Promise<{ data: GridDisciplina[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: [], error: 'Supabase não conectado' };

  const { data: tdData, error: tdError } = await client
    .from('turma_disciplinas')
    .select('id,disciplina_id,professor_id')
    .eq('turma_id', turmaId);

  if (tdError) return { data: [], error: tdError.message };
  if (!tdData || tdData.length === 0) return { data: [], error: null };

  const discIds = [...new Set(tdData.map((r: any) => r.disciplina_id).filter(Boolean))];
  if (discIds.length === 0) return { data: [], error: null };

  const { data: discData, error: discError } = await client
    .from('disciplinas')
    .select('id,nome')
    .in('id', discIds);

  if (discError) return { data: [], error: discError.message };

  const discMap = new Map<string, string>();
  (discData ?? []).forEach((d: any) => discMap.set(d.id, d.nome));

  const result: GridDisciplina[] = tdData.map((td: any) => ({
    id: td.disciplina_id,
    turmaDisciplinaId: td.id,
    nome: discMap.get(td.disciplina_id) ?? 'Disciplina Sem Nome',
    professorId: td.professor_id,
  }));

  return { data: result, error: null };
}

// ─────────────────────────────────────────────
// 3. NOTAS AGREGADAS
// ─────────────────────────────────────────────

/**
 * Lê totais direto de totais_disciplina_trimestre.
 * Chave única: `${alunoId}_${turmaDisciplinaId}`.
 * Sem fallback para avaliacoes/notas. Sem indexação por disciplina_id.
 */
export async function fetchNotasAgregadasGrid(
  turmaDisciplinaIds: string[],
  trimestre: string
): Promise<{ data: GridNotaMap; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: {}, error: null };
  if (turmaDisciplinaIds.length === 0) return { data: {}, error: null };

  const trimNum = parseInt(String(trimestre).replace(/\D/g, ''), 10) || 1;

  const { data, error } = await client
    .from('totais_disciplina_trimestre')
    .select('aluno_id,turma_disciplina_id,total')
    .in('turma_disciplina_id', turmaDisciplinaIds)
    .eq('trimestre', trimNum);

  if (error) return { data: {}, error: error.message };

  const map: GridNotaMap = {};
  (data ?? []).forEach((t: any) => {
    if (t.aluno_id && t.turma_disciplina_id && t.total !== null && t.total !== undefined) {
      map[`${t.aluno_id}_${t.turma_disciplina_id}`] = Number(t.total);
    }
  });

  return { data: map, error: null };
}

// ─────────────────────────────────────────────
// 4. FALTAS E AULAS
// ─────────────────────────────────────────────

/**
 * Conta faltas via aulas → chamadas (presente=false).
 * Aulas previstas via metas_aulas; fallback 40.
 */
export async function fetchFaltasEAulasGrid(
  turmaDisciplinaIds: string[],
  turmaId: string,
  trimestre: string
): Promise<{ faltasMap: GridFaltaMap; aulasInfo: GridAulasInfo; error: string | null }> {
  const empty = { faltasMap: {}, aulasInfo: { aulasDadasMap: {}, aulasPrevistasMap: {} }, error: null };

  const client = getSupabaseClient();
  if (!client || !isSupabaseReady() || turmaDisciplinaIds.length === 0) return empty;

  const trimNum = parseInt(String(trimestre).replace(/\D/g, ''), 10) || 1;

  // 1. aulas
  const { data: aulasData, error: aulasErr } = await client
    .from('aulas')
    .select('id,status,turma_disciplina_id')
    .in('turma_disciplina_id', turmaDisciplinaIds);

  if (aulasErr) return { ...empty, error: aulasErr.message };

  const aulasDadasMap: { [tdId: string]: number } = {};
  const aulaToTdMap = new Map<string, string>();
  const aulaIds: string[] = [];

  (aulasData ?? []).forEach((a: any) => {
    aulaToTdMap.set(a.id, a.turma_disciplina_id);
    aulaIds.push(a.id);
    if (a.status !== 'Cancelada') {
      aulasDadasMap[a.turma_disciplina_id] = (aulasDadasMap[a.turma_disciplina_id] ?? 0) + 1;
    }
  });

  // 2. chamadas
  const faltasMap: GridFaltaMap = {};
  if (aulaIds.length > 0) {
    const { data: chamadasData } = await client
      .from('chamadas')
      .select('aula_id,aluno_id')
      .in('aula_id', aulaIds)
      .eq('presente', false);

    (chamadasData ?? []).forEach((c: any) => {
      const tdId = aulaToTdMap.get(c.aula_id);
      if (!tdId) return;
      const key = `${c.aluno_id}_${tdId}`;
      faltasMap[key] = (faltasMap[key] ?? 0) + 1;
    });
  }

  // 3. metas_aulas
  const aulasPrevistasMap: { [tdId: string]: number } = {};
  const { data: metaData } = await client
    .from('metas_aulas')
    .select('total_aulas')
    .eq('turma_id', turmaId)
    .eq('trimestre', trimNum);

  const totalMetas = metaData?.[0]?.total_aulas ?? 40;
  turmaDisciplinaIds.forEach((tdId) => { aulasPrevistasMap[tdId] = totalMetas; });

  return { faltasMap, aulasInfo: { aulasDadasMap, aulasPrevistasMap }, error: null };
}

// ─────────────────────────────────────────────
// 5. TOTAIS SECRETARIA
// ─────────────────────────────────────────────

export interface SiproTotalSecretariaItem {
  id: string;
  alunoId: string;
  turmaId: string;
  turmaDisciplinaId: string;
  disciplinaId: string;
  trimestre: string;
  notaTotal: number | null;
  faltaTotal: number | null;
  bloqueado: boolean;
  observacao?: string;
  atualizadoEm?: string;
}

export interface SiproTotaisMap {
  [key: string]: SiproTotalSecretariaItem; // key: `${alunoId}_${turmaDisciplinaId}`
}

/**
 * Lê totais_disciplina_trimestre para a secretaria.
 * Chave única: `${alunoId}_${turmaDisciplinaId}`. Sem indexação por disciplina_id.
 */
export async function fetchSiproTotaisSecretaria(
  turmaId: string,
  trimestre: string
): Promise<{ data: SiproTotaisMap; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: {}, error: null };

  const trimNum = parseInt(String(trimestre).replace(/\D/g, ''), 10) || 1;

  const { data, error } = await client
    .from('totais_disciplina_trimestre')
    .select('id,aluno_id,turma_disciplina_id,disciplina_id,trimestre,total,origem,bloqueado_secretaria,atualizado_em')
    .eq('trimestre', trimNum);

  if (error) return { data: {}, error: error.message };

  const map: SiproTotaisMap = {};
  (data ?? []).forEach((row: any) => {
    if (!row.aluno_id || !row.turma_disciplina_id) return;
    map[`${row.aluno_id}_${row.turma_disciplina_id}`] = {
      id: row.id,
      alunoId: row.aluno_id,
      turmaId,
      turmaDisciplinaId: row.turma_disciplina_id,
      disciplinaId: row.disciplina_id,
      trimestre: String(row.trimestre),
      notaTotal: row.total !== null && row.total !== undefined ? Number(row.total) : null,
      faltaTotal: null,
      bloqueado: row.bloqueado_secretaria ?? false,
      observacao: row.origem ? `Origem: ${row.origem}` : undefined,
      atualizadoEm: row.atualizado_em,
    };
  });

  return { data: map, error: null };
}

/**
 * Upsert de totais pela secretaria em totais_disciplina_trimestre.
 */
export async function saveSiproTotaisSecretaria(
  items: SiproTotalSecretariaItem[]
): Promise<{ success: boolean; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { success: false, error: 'Supabase não conectado' };
  if (items.length === 0) return { success: true, error: null };

  const rows = items.map((item) => {
    const trimNum = parseInt(String(item.trimestre).replace(/\D/g, ''), 10) || 1;
    return {
      id: item.id || `tot-${item.alunoId}-${item.turmaDisciplinaId}-${trimNum}`,
      aluno_id: item.alunoId,
      turma_disciplina_id: item.turmaDisciplinaId || null,
      disciplina_id: item.disciplinaId || null,
      trimestre: trimNum,
      total: item.notaTotal,
      origem: 'manual_secretaria',
      bloqueado_secretaria: item.bloqueado ?? true,
      atualizado_em: new Date().toISOString(),
    };
  });

  const { error } = await client
    .from('totais_disciplina_trimestre')
    .upsert(rows, { onConflict: 'id' });

  if (error) return { success: false, error: error.message };
  return { success: true, error: null };
}

/**
 * Verifica se um registro específico está bloqueado pela secretaria.
 */
export async function checkIsSiproLockedForStudentAndDiscipline(
  alunoId: string,
  turmaDisciplinaId: string,
  trimestre: string
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return false;

  const trimNum = parseInt(String(trimestre).replace(/\D/g, ''), 10) || 1;

  const { data } = await client
    .from('totais_disciplina_trimestre')
    .select('bloqueado_secretaria')
    .eq('aluno_id', alunoId)
    .eq('turma_disciplina_id', turmaDisciplinaId)
    .eq('trimestre', trimNum)
    .eq('bloqueado_secretaria', true)
    .maybeSingle();

  return !!data?.bloqueado_secretaria;
}