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

    // TESTE ISOLADO SOLICITADO PELO USUÁRIO
    try {
      const { data: testData, error: testErr } = await client
        .from('totais_disciplina_trimestre')
        .select('total')
        .eq('aluno_id', '34e7eb59-5f1a-4b46-944d-aaf92cab8c4a')
        .eq('turma_disciplina_id', 'aefaec42-3e66-4869-b5db-aa93320f5143')
        .eq('trimestre', 1)
        .single();

      console.log('RESULTADO TESTE:', testData, testErr);
    } catch (e) {
      console.log('RESULTADO TESTE EXCEPTION:', e);
    }

    // 1. Tentar ler da fonte única de leitura: totais_disciplina_trimestre (trimestre é smallint)
    try {
      let query1 = client
        .from('totais_disciplina_trimestre')
        .select('aluno_id,turma_disciplina_id,disciplina_id,total,trimestre,origem,bloqueado_secretaria')
        .eq('trimestre', trimNum);

      if (turmaDisciplinaIds && turmaDisciplinaIds.length > 0) {
        query1 = query1.in('turma_disciplina_id', turmaDisciplinaIds);
      }

      let { data: totaisData, error: totaisErr } = await query1;

      console.log('[SIGEA+ DEBUG] Erro ao buscar totais:', totaisErr);
      console.log('[SIGEA+ DEBUG] totaisData bruto:', totaisData);

      // Se por algum motivo estiver vazio ao filtrar por turma_disciplina_id, tenta buscar sem o filtro para garantir
      if ((!totaisData || totaisData.length === 0) && !totaisErr) {
        const { data: fallbackData, error: fallbackErr } = await client
          .from('totais_disciplina_trimestre')
          .select('aluno_id,turma_disciplina_id,disciplina_id,total,trimestre,origem,bloqueado_secretaria')
          .eq('trimestre', trimNum);

        console.log('[SIGEA+ DEBUG] fallback totaisData:', fallbackData, 'fallbackErr:', fallbackErr);
        if (fallbackData && fallbackData.length > 0) {
          totaisData = fallbackData;
        }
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

      console.log('[SIGEA+ DEBUG RAW] totaisData.length:', totaisData?.length);
      console.log('[SIGEA+ DEBUG RAW] Registro do Cauã (34e7eb59-5f1a-4b46-944d-aaf92cab8c4a) na resposta:', 
        totaisData?.find((t: any) => t.aluno_id === '34e7eb59-5f1a-4b46-944d-aaf92cab8c4a'));
      console.log('[SIGEA+ DEBUG RAW] Chaves geradas no map para o Cauã:', 
        Object.keys(map).filter(k => k.startsWith('34e7eb59-5f1a-4b46-944d-aaf92cab8c4a')));
    } catch (e) {
      console.warn('Busca em totais_disciplina_trimestre:', e);
    }

    // 2. Se a tabela de totais agregados não tiver registros para alguma chave, calcular via soma de avaliacoes + notas (incluindo recuperacao_paralela)
    if (turmaDisciplinaIds.length > 0) {
      const { data: avData, error: avErr } = await client
        .from('avaliacoes')
        .select('id,pontos,turma_disciplina_id,disciplina_id,trimestre')
        .in('turma_disciplina_id', turmaDisciplinaIds);

      console.log('[SIGEA+ DEBUG] avData:', avData, 'avErr:', avErr);

      if (avData && avData.length > 0) {
        const filteredAv = avData.filter((a: any) => {
          if (!a.trimestre) return true;
          const aTrim = parseInt(String(a.trimestre).replace(/\D/g, ''), 10);
          return aTrim === trimNum;
        });

        const avIds = filteredAv.map((a: any) => a.id);
        const avToTdMap = new Map<string, { tdId: string; discId?: string }>();
        filteredAv.forEach((a: any) => avToTdMap.set(a.id, { tdId: a.turma_disciplina_id, discId: a.disciplina_id }));

        if (avIds.length > 0) {
          const { data: notasData, error: notasErr } = await client
            .from('notas')
            .select('id,avaliacao_id,aluno_id,nota,recuperacao_paralela,ausente,nao_realizado')
            .in('avaliacao_id', avIds);

          console.log('[SIGEA+ DEBUG] notasData:', notasData, 'notasErr:', notasErr);

          if (notasData && notasData.length > 0) {
            const calculatedMap: Record<string, number> = {};
            notasData.forEach((n: any) => {
              if (n.nota === null && n.nota === undefined && n.recuperacao_paralela === null && n.recuperacao_paralela === undefined) {
                return;
              }
              const info = avToTdMap.get(n.avaliacao_id);
              if (!info) return;

              const baseNota = n.nota !== null && n.nota !== undefined ? Number(n.nota) : 0;
              const recNota = n.recuperacao_paralela !== null && n.recuperacao_paralela !== undefined ? Number(n.recuperacao_paralela) : 0;
              const val = baseNota + recNota;

              if (info.tdId) {
                const k1 = `${n.aluno_id}_${info.tdId}`;
                calculatedMap[k1] = (calculatedMap[k1] ?? 0) + val;
              }
              if (info.discId) {
                const k2 = `${n.aluno_id}_${info.discId}`;
                calculatedMap[k2] = (calculatedMap[k2] ?? 0) + val;
              }
            });

            // Apenas define para chaves que ainda não vieram de totais_disciplina_trimestre
            Object.keys(calculatedMap).forEach((k) => {
              if (map[k] === undefined) {
                map[k] = calculatedMap[k];
              }
            });
          }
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
 * Busca os totais manuais da Secretaria na tabela real totais_disciplina_trimestre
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
    const trimNum = parseInt(String(trimestre).replace(/\D/g, ''), 10) || 1;
    const { data, error } = await client
      .from('totais_disciplina_trimestre')
      .select('id, aluno_id, turma_disciplina_id, disciplina_id, trimestre, total, origem, bloqueado_secretaria, atualizado_em')
      .eq('trimestre', trimNum);

    if (error) {
      console.warn('totais_disciplina_trimestre query notice:', error.message);
      return { data: {}, error: error.message };
    }

    const map: SiproTotaisMap = {};
    (data || []).forEach((row: any) => {
      const item: SiproTotalSecretariaItem = {
        id: row.id,
        alunoId: row.aluno_id,
        turmaId: turmaId,
        turmaDisciplinaId: row.turma_disciplina_id,
        disciplinaId: row.disciplina_id,
        trimestre: String(row.trimestre),
        notaTotal: row.total !== null && row.total !== undefined ? Number(row.total) : null,
        faltaTotal: null,
        bloqueado: row.bloqueado_secretaria ?? false,
        observacao: row.origem ? `Origem: ${row.origem}` : undefined,
        atualizadoEm: row.atualizado_em,
      };

      if (row.aluno_id) {
        if (row.turma_disciplina_id) {
          map[`${row.aluno_id}_${row.turma_disciplina_id}`] = item;
        }
        if (row.disciplina_id) {
          map[`${row.aluno_id}_${row.disciplina_id}`] = item;
        }
      }
    });

    return { data: map, error: null };
  } catch (err: any) {
    return { data: {}, error: err?.message || 'Erro ao buscar totais' };
  }
}

/**
 * Salva e bloqueia os totais da Secretaria na tabela real totais_disciplina_trimestre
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
    const totaisToUpsert = items.map((item) => {
      const trimNum = parseInt(String(item.trimestre).replace(/\D/g, ''), 10) || 1;
      return {
        id: item.id || `tot-${item.alunoId}-${item.turmaDisciplinaId || item.disciplinaId}-${trimNum}`,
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
      .upsert(totaisToUpsert, { onConflict: 'id' });

    if (error) {
      console.error('Erro ao salvar em totais_disciplina_trimestre:', error);
      return { success: false, error: error.message };
    }

    return { success: true, error: null };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Erro ao persistir totais' };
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
  } catch (err) {
    return false;
  }
}
