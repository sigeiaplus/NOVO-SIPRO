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
  id: string; // disciplina_id
  turmaDisciplinaId: string; // id de turma_disciplinas
  nome: string;
  professorId?: string;
}

export interface GridNotaMap {
  [key: string]: number | null; // key: `${alunoId}_${turmaDisciplinaId}` -> nota agregada
}

export interface GridFaltaMap {
  [key: string]: number; // key: `${alunoId}_${turmaDisciplinaId}` -> total de faltas
}

export interface GridAulasInfo {
  aulasDadasMap: { [turmaDisciplinaId: string]: number };
  aulasPrevistasMap: { [turmaDisciplinaId: string]: number };
}

/**
 * REGRA OBRIGATÓRIA 1 — Filtro de alunos por turma
 * alunos?turma_id=eq.<TURMA_ID>&escola_id=eq.<ESCOLA_ID>&select=id,nome_completo,codigo_simade,codigo_inep,data_nascimento,situacao_final&order=nome_completo.asc
 * Usa turma_id (vínculo atual, NUNCA turma_origem_id) e escola_id sempre.
 */
export async function fetchAlunosDaTurmaGrid(
  turmaId: string,
  escolaId: string
): Promise<{ data: GridAluno[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { data: [], error: 'Supabase não conectado' };
  }

  try {
    const { data, error } = await client
      .from('alunos')
      .select('id,nome_completo,codigo_simade,codigo_inep,data_nascimento,situacao_final,turma_id,escola_id')
      .eq('turma_id', turmaId)
      .eq('escola_id', escolaId)
      .order('nome_completo', { ascending: true });

    if (error) {
      console.warn('PostgREST alunos query error:', error.message);
      // Fallback query to 'students' table using same logic if 'alunos' table is empty/not present
      const { data: stdData, error: stdErr } = await client
        .from('students')
        .select('id,nome_completo,codigo_simade,codigo_inep,data_nascimento,situacao_cadastral,escola_atual_id')
        .eq('escola_atual_id', escolaId);

      if (!stdErr && stdData && stdData.length > 0) {
        const mapped: GridAluno[] = stdData.map((s: any) => ({
          id: s.id,
          nome_completo: s.nome_completo,
          codigo_simade: s.codigo_simade,
          codigo_inep: s.codigo_inep,
          data_nascimento: s.data_nascimento,
          situacao_final: s.situacao_cadastral || 'Ativo',
          turma_id: turmaId,
          escola_id: escolaId,
        }));
        return { data: mapped, error: null };
      }

      return { data: [], error: error.message };
    }

    return { data: data || [], error: null };
  } catch (err: any) {
    return { data: [], error: err?.message || 'Erro ao buscar alunos' };
  }
}

/**
 * REGRA OBRIGATÓRIA 2 & 3 — Disciplinas da turma (duas etapas)
 * 1. turma_disciplinas?turma_id=eq.<TURMA_ID>&select=id,disciplina_id,professor_id
 * 2. disciplinas?id=in.(<ids>)&select=id,nome
 * Retorna lista estruturada via tabela turma_disciplinas (nunca texto solto).
 */
export async function fetchDisciplinasDaTurmaGrid(
  turmaId: string
): Promise<{ data: GridDisciplina[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { data: [], error: 'Supabase não conectado' };
  }

  try {
    // Etapa 1: Buscar turma_disciplinas
    const { data: tdData, error: tdError } = await client
      .from('turma_disciplinas')
      .select('id,disciplina_id,professor_id')
      .eq('turma_id', turmaId);

    if (tdError || !tdData || tdData.length === 0) {
      return { data: [], error: tdError?.message || null };
    }

    // Etapa 2: Extrair IDs únicos de disciplinas
    const disciplinaIdsUnicos = [...new Set(tdData.map((item) => item.disciplina_id))].filter(Boolean);
    if (disciplinaIdsUnicos.length === 0) {
      return { data: [], error: null };
    }

    // Consulta secundária à tabela disciplinas
    const { data: discData, error: discError } = await client
      .from('disciplinas')
      .select('id,nome')
      .in('id', disciplinaIdsUnicos);

    if (discError) {
      return { data: [], error: discError.message };
    }

    // Etapa 4: Montar mapa em memória
    const discMap = new Map<string, string>();
    (discData || []).forEach((d: any) => discMap.set(d.id, d.nome));

    const result: GridDisciplina[] = tdData.map((td: any) => ({
      id: td.disciplina_id,
      turmaDisciplinaId: td.id,
      nome: discMap.get(td.disciplina_id) || 'Disciplina Sem Nome',
      professorId: td.professor_id,
    }));

    return { data: result, error: null };
  } catch (err: any) {
    return { data: [], error: err?.message || 'Erro ao buscar disciplinas' };
  }
}

/**
 * REGRA OBRIGATÓRIA 4 — Notas (valores agregados)
 * 1. avaliacoes?turma_disciplina_id=in.(<ids>)&trimestre=eq.<N>&select=id,pontos,turma_disciplina_id
 * 2. notas?avaliacao_id=in.(<ids das avaliações>)&select=id,avaliacao_id,aluno_id,nota,ausente,nao_realizado
 * Agrega notas.nota por aluno e turma_disciplina_id. Retorna null quando não houver lançamento.
 */
export async function fetchNotasAgregadasGrid(
  turmaDisciplinaIds: string[],
  trimestre: string
): Promise<{ data: GridNotaMap; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { data: {}, error: null };
  }

  try {
    const map: GridNotaMap = {};
    const trimNum = parseInt(String(trimestre).replace(/\D/g, ''), 10) || 1;

    // 1. Tentar ler da fonte única de leitura: totais_disciplina_trimestre (trimestre é smallint)
    try {
      const { data: totaisData, error: totaisErr } = await client
        .from('totais_disciplina_trimestre')
        .select('aluno_id,turma_disciplina_id,disciplina_id,total,trimestre,origem,bloqueado_secretaria')
        .eq('trimestre', trimNum);

      if (totaisErr) {
        console.warn('totais_disciplina_trimestre query notice:', totaisErr.message);
      }

      if (totaisData && totaisData.length > 0) {
        totaisData.forEach((t: any) => {
          if (t.total !== null && t.total !== undefined) {
            const val = Number(t.total);
            if (t.aluno_id) {
              if (t.turma_disciplina_id) {
                map[`${t.aluno_id}_${t.turma_disciplina_id}`] = val;
              }
              if (t.disciplina_id) {
                map[`${t.aluno_id}_${t.disciplina_id}`] = val;
              }

              if (t.aluno_id === '00546a84-a9db-4554-a7fc-21a3d6b33694' || String(t.aluno_id).includes('00546a84')) {
                console.log('[SIGEA+ DEBUG] Daniel total record in totais_disciplina_trimestre:', {
                  aluno_id: t.aluno_id,
                  turma_disciplina_id: t.turma_disciplina_id,
                  disciplina_id: t.disciplina_id,
                  trimestre: t.trimestre,
                  totalRaw: t.total,
                  parsedTotal: val,
                });
              }
            }
          }
        });
      }
    } catch (e) {
      console.warn('Busca em totais_disciplina_trimestre:', e);
    }

    // 2. Se a tabela de totais agregados ainda estiver sem registros, calcular via avaliacoes + notas
    if (turmaDisciplinaIds.length > 0) {
      const { data: avData } = await client
        .from('avaliacoes')
        .select('id,pontos,turma_disciplina_id')
        .in('turma_disciplina_id', turmaDisciplinaIds);

      if (avData && avData.length > 0) {
        const avIds = avData.map((a: any) => a.id);
        const avToTdMap = new Map<string, string>();
        avData.forEach((a: any) => avToTdMap.set(a.id, a.turma_disciplina_id));

        const { data: notasData } = await client
          .from('notas')
          .select('id,avaliacao_id,aluno_id,nota,ausente,nao_realizado')
          .in('avaliacao_id', avIds);

        if (notasData && notasData.length > 0) {
          notasData.forEach((n: any) => {
            if (n.nota === null || n.nota === undefined) return;
            const tdId = avToTdMap.get(n.avaliacao_id);
            if (!tdId) return;

            const key = `${n.aluno_id}_${tdId}`;
            if (map[key] === undefined) {
              const existing = map[key] ?? 0;
              map[key] = existing + Number(n.nota);
            }
          });
        }
      }
    }

    return { data: map, error: null };
  } catch (err: any) {
    return { data: {}, error: err?.message || 'Erro ao buscar notas' };
  }
}

/**
 * REGRA OBRIGATÓRIA 5 — Faltas (contagem de chamadas) e Aulas
 * 1. aulas?turma_disciplina_id=in.(<ids>)&select=id,status,data,turma_disciplina_id
 * 2. chamadas?aula_id=in.(<ids das aulas>)&presente=eq.false&select=id,aula_id,aluno_id,presente
 * 3. metas_aulas?turma_id=eq.<TURMA_ID>&trimestre=eq.<N>&select=total_aulas
 */
export async function fetchFaltasEAulasGrid(
  turmaDisciplinaIds: string[],
  turmaId: string,
  trimestre: string
): Promise<{
  faltasMap: GridFaltaMap;
  aulasInfo: GridAulasInfo;
  error: string | null;
}> {
  const emptyRes = {
    faltasMap: {},
    aulasInfo: { aulasDadasMap: {}, aulasPrevistasMap: {} },
    error: null,
  };

  const client = getSupabaseClient();
  if (!client || !isSupabaseReady() || turmaDisciplinaIds.length === 0) {
    return emptyRes;
  }

  try {
    // 1. aulas
    const { data: aulasData, error: aulasErr } = await client
      .from('aulas')
      .select('id,status,data,turma_disciplina_id')
      .in('turma_disciplina_id', turmaDisciplinaIds);

    const aulasDadasMap: { [key: string]: number } = {};
    const aulaToTdMap = new Map<string, string>();
    const aulaIds: string[] = [];

    if (aulasData && !aulasErr) {
      aulasData.forEach((a: any) => {
        aulaToTdMap.set(a.id, a.turma_disciplina_id);
        aulaIds.push(a.id);

        if (a.status !== 'Cancelada') {
          aulasDadasMap[a.turma_disciplina_id] = (aulasDadasMap[a.turma_disciplina_id] || 0) + 1;
        }
      });
    }

    // 2. chamadas (faltas: presente = false)
    const faltasMap: GridFaltaMap = {};
    if (aulaIds.length > 0) {
      const { data: chamadasData } = await client
        .from('chamadas')
        .select('id,aula_id,aluno_id,presente')
        .in('aula_id', aulaIds)
        .eq('presente', false);

      if (chamadasData) {
        chamadasData.forEach((c: any) => {
          const tdId = aulaToTdMap.get(c.aula_id);
          if (!tdId) return;
          const key = `${c.aluno_id}_${tdId}`;
          faltasMap[key] = (faltasMap[key] || 0) + 1;
        });
      }
    }

    // 3. metas_aulas (trimestre é smallint)
    const trimNum = parseInt(String(trimestre).replace(/\D/g, ''), 10) || 1;
    const aulasPrevistasMap: { [key: string]: number } = {};
    const { data: metaData } = await client
      .from('metas_aulas')
      .select('total_aulas')
      .eq('turma_id', turmaId)
      .eq('trimestre', trimNum);

    const totalMetas = metaData?.[0]?.total_aulas || 40;
    turmaDisciplinaIds.forEach((tdId) => {
      aulasPrevistasMap[tdId] = totalMetas;
    });

    return {
      faltasMap,
      aulasInfo: { aulasDadasMap, aulasPrevistasMap },
      error: null,
    };
  } catch (err: any) {
    return emptyRes;
  }
}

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
 * Busca os totais manuais da Secretaria cadastrados na tabela sipro_totais_secretaria
 */
export async function fetchSiproTotaisSecretaria(
  turmaId: string,
  trimestre: string
): Promise<{ data: SiproTotaisMap; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { data: {}, error: null };
  }

  try {
    const { data, error } = await client
      .from('sipro_totais_secretaria')
      .select('*')
      .eq('turma_id', turmaId)
      .eq('trimestre', trimestre);

    if (error) {
      return { data: {}, error: error.message };
    }

    const map: SiproTotaisMap = {};
    (data || []).forEach((row: any) => {
      const item: SiproTotalSecretariaItem = {
        id: row.id,
        alunoId: row.aluno_id,
        turmaId: row.turma_id,
        turmaDisciplinaId: row.turma_disciplina_id,
        disciplinaId: row.disciplina_id,
        trimestre: row.trimestre,
        notaTotal: row.nota_total !== null ? Number(row.nota_total) : null,
        faltaTotal: row.falta_total !== null ? Number(row.falta_total) : null,
        bloqueado: row.bloqueado ?? true,
        observacao: row.observacao,
        atualizadoEm: row.atualizado_em,
      };

      // Index por aluno_id + turma_disciplina_id e também por aluno_id + disciplina_id
      map[`${row.aluno_id}_${row.turma_disciplina_id}`] = item;
      map[`${row.aluno_id}_${row.disciplina_id}`] = item;
    });

    return { data: map, error: null };
  } catch (err: any) {
    return { data: {}, error: err?.message || 'Erro ao buscar totais manuais da Secretaria' };
  }
}

/**
 * Salva e bloqueia os totais manuais da Secretaria na tabela sipro_totais_secretaria
 */
export async function saveSiproTotaisSecretaria(
  items: SiproTotalSecretariaItem[]
): Promise<{ success: boolean; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { success: false, error: 'Supabase não conectado' };
  }

  if (items.length === 0) {
    return { success: true, error: null };
  }

  try {
    const recordsToUpsert = items.map((item) => ({
      id: item.id || `sipro-${item.alunoId}-${item.turmaDisciplinaId}-${item.trimestre.replace(/\s+/g, '')}`,
      aluno_id: item.alunoId,
      turma_id: item.turmaId,
      turma_disciplina_id: item.turmaDisciplinaId,
      disciplina_id: item.disciplinaId,
      trimestre: item.trimestre,
      nota_total: item.notaTotal,
      falta_total: item.faltaTotal,
      bloqueado: item.bloqueado ?? true,
      observacao: item.observacao || 'Definido e bloqueado pela Secretaria (SIPRO)',
      criado_por: 'Secretaria (SIPRO)',
      atualizado_em: new Date().toISOString(),
    }));

    const { error } = await client
      .from('sipro_totais_secretaria')
      .upsert(recordsToUpsert, { onConflict: 'id' });

    if (error) {
      console.error('Erro ao salvar sipro_totais_secretaria:', error);
      return { success: false, error: error.message };
    }

    // Também salvar em totais_disciplina_trimestre com origem manual_secretaria e bloqueado_secretaria true
    try {
      const totaisToUpsert = items.map((item) => ({
        id: `tot-${item.alunoId}-${item.turmaDisciplinaId}-${item.trimestre.replace(/\s+/g, '')}`,
        aluno_id: item.alunoId,
        turma_disciplina_id: item.turmaDisciplinaId,
        disciplina_id: item.disciplinaId,
        trimestre: item.trimestre,
        total: item.notaTotal,
        origem: 'manual_secretaria',
        bloqueado_secretaria: true,
        atualizado_em: new Date().toISOString(),
      }));

      await client
        .from('totais_disciplina_trimestre')
        .upsert(totaisToUpsert, { onConflict: 'id' });
    } catch (e) {
      console.warn('Sincronização com totais_disciplina_trimestre:', e);
    }

    return { success: true, error: null };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Erro ao persistir totais da Secretaria' };
  }
}

/**
 * Verifica se uma combinação específica (aluno + disciplina + trimestre) foi BLOQUEADA pela Secretaria
 */
export async function checkIsSiproLockedForStudentAndDiscipline(
  alunoId: string,
  turmaDisciplinaId: string,
  trimestre: string
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return false;

  try {
    const { data } = await client
      .from('sipro_totais_secretaria')
      .select('bloqueado')
      .eq('aluno_id', alunoId)
      .eq('turma_disciplina_id', turmaDisciplinaId)
      .eq('trimestre', trimestre)
      .eq('bloqueado', true)
      .maybeSingle();

    return !!data?.bloqueado;
  } catch (err) {
    return false;
  }
}
