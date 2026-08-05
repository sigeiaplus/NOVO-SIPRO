import { Matricula, SituacaoMatricula, ImportPreviewItem, ImportPreviewSummary, ImportMatriculaRow } from '../types/matricula';
import { Student } from '../types/student';
import { getSupabaseClient } from './supabase';
import { resolveTurmaName, isTurmaId } from '../utils/codeAndDateUtils';

const STORAGE_KEYS = {
  MATRICULAS: 'sipro_matriculas_v1',
  ALUNOS: 'sipro_alunos_cache_v1',
};

function getLocal<T>(key: string, fallback: T): T {
  try {
    const data = localStorage.getItem(key);
    return data ? JSON.parse(data) : fallback;
  } catch {
    return fallback;
  }
}

function setLocal<T>(key: string, data: T) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (e) {
    console.warn(`Erro ao salvar ${key} no localStorage:`, e);
  }
}

// Initial matriculas default to empty array (only real data)
export const INITIAL_MATRICULAS: Matricula[] = [];

// Helper to normalize strings for comparison
export function cleanString(str?: string): string {
  if (!str) return '';
  return str.replace(/[^a-zA-Z0-9]/g, '').toLowerCase().trim();
}

import { INITIAL_TURMAS } from '../data/mockAvaliacao';

export interface SchoolTurmaOption {
  id: string;
  nome: string;
  serie?: string;
}

/**
 * Fetch list of available turmas for the given school
 */
export async function fetchTurmasDaEscola(escolaId: string, allStudents: Student[] = []): Promise<SchoolTurmaOption[]> {
  const turmasMap = new Map<string, SchoolTurmaOption>();

  // 1. Include ALL INITIAL_TURMAS for fast lookup
  INITIAL_TURMAS.forEach((t) => {
    turmasMap.set(t.id, { id: t.id, nome: t.nome, serie: t.etapa });
  });

  // 2. Query Supabase turmas table if connected
  const client = getSupabaseClient();
  if (client) {
    try {
      const { data } = await client
        .from('turmas')
        .select('id, nome, etapa, escola_id');

      if (data && data.length > 0) {
        data.forEach((t: any) => {
          if (t.nome) {
            turmasMap.set(t.id, {
              id: t.id,
              nome: t.nome,
              serie: t.etapa,
            });
            turmasMap.set(`t-${t.nome}`, {
              id: t.id,
              nome: t.nome,
              serie: t.etapa,
            });
          }
        });
      }
    } catch (e) {
      console.warn('Erro ao carregar turmas da escola:', e);
    }
  }

  // 3. Check student list for active assigned classes
  allStudents.forEach((s) => {
    if (s.matricula?.turma || s.matricula?.turmaId) {
      const tName = s.matricula.turma;
      const tId = s.matricula.turmaId || `t-${tName}`;
      if (tName && !turmasMap.has(tId)) {
        turmasMap.set(tId, {
          id: tId,
          nome: tName,
          serie: s.matricula.anoSeriePretendida || s.matricula.etapaModalidade,
        });
      }
    }
  });

  // 4. Default fallback standard classes
  const padrao = [
    { id: 'turma-101', nome: '1º Ano A - Matutino', serie: '1º Ano - Ensino Fundamental I' },
    { id: 'turma-201', nome: '2º Ano A - Matutino', serie: '2º Ano - Ensino Fundamental I' },
    { id: 'turma-301', nome: '3º Ano A - Matutino', serie: '3º Ano - Ensino Fundamental I' },
    { id: 'turma-401', nome: '4º Ano A - Matutino', serie: '4º Ano - Ensino Fundamental I' },
    { id: 'turma-501', nome: '5º Ano A - Matutino', serie: '5º Ano - Ensino Fundamental I' },
    { id: 'turma-601', nome: '6º Ano A - Matutino', serie: '6º Ano - Ensino Fundamental II' },
    { id: 'turma-701', nome: '7º Ano A - Vespertino', serie: '7º Ano - Ensino Fundamental II' },
    { id: 'turma-801', nome: '8º Ano A - Vespertino', serie: '8º Ano - Ensino Fundamental II' },
    { id: 'turma-901', nome: '9º Ano A - Vespertino', serie: '9º Ano - Ensino Fundamental II' },
    { id: 'turma-em1', nome: '1º Ano EM A - Integral', serie: '1º Ano - Ensino Médio' },
    { id: 'turma-em2', nome: '2º Ano EM A - Integral', serie: '2º Ano - Ensino Médio' },
    { id: 'turma-em3', nome: '3º Ano EM A - Integral', serie: '3º Ano - Ensino Médio' },
    { id: 'turma-302', nome: '3º Ano EF I - Turma 302', serie: '3º Ano - Ensino Fundamental I' },
    { id: 'turma-601-tir', nome: '6º Ano EF II - Turma 601', serie: '6º Ano - Ensino Fundamental II' },
  ];
  padrao.forEach((t) => {
    if (!turmasMap.has(t.id)) turmasMap.set(t.id, t);
  });

  return Array.from(turmasMap.values());
}

/**
 * Fetch all matriculas filtered by school (escola_id via alunos table join or real students list)
 */
export async function fetchMatriculas(
  escolaId: string,
  allStudents: Student[] = []
): Promise<{ data: Matricula[]; error: string | null }> {
  const mapById = new Map<string, Matricula>();

  // Load school turmas to resolve IDs to real names
  const dbTurmas = await fetchTurmasDaEscola(escolaId, allStudents);

  // 1. Try fetching from Supabase
  const client = getSupabaseClient();
  if (client) {
    try {
      const { data, error } = await client
        .from('matriculas')
        .select(`
          id,
          aluno_id,
          ano_letivo,
          turma_id,
          serie,
          situacao,
          data_matricula,
          tipo_matricula,
          status,
          escola_origem,
          observacoes,
          criado_em,
          atualizado_em,
          alunos!inner (
            id,
            nome_completo,
            cpf,
            codigo_inep,
            data_nascimento,
            escola_id,
            nome_mae,
            nome_pai,
            endereco
          )
        `)
        .eq('alunos.escola_id', escolaId);

      if (!error && data) {
        data.forEach((item: any) => {
          const a = item.alunos || {};
          const tName = resolveTurmaName(item.turma_nome, item.turma_id, dbTurmas);
          mapById.set(item.id, {
            id: item.id,
            alunoId: item.aluno_id,
            anoLetivo: Number(item.ano_letivo) || 2026,
            turmaId: item.turma_id || '',
            turmaNome: tName,
            serie: item.serie || 'Série Inicial',
            situacao: (item.situacao as any) || 'Ativa',
            dataMatricula: item.data_matricula || new Date().toISOString().split('T')[0],
            tipoMatricula: (item.tipo_matricula as any) || 'Regular',
            status: (item.status as any) || 'Ativo',
            escolaOrigem: item.escola_origem || '',
            observacoes: item.observacoes || '',
            criadoEm: item.criado_em,
            atualizadoEm: item.atualizado_em,
            alunoNome: a.nome_completo || 'Aluno Sem Nome',
            alunoCpf: a.cpf || '',
            alunoInep: a.codigo_inep || '',
            alunoDataNascimento: a.data_nascimento || '',
            alunoEscolaId: a.escola_id || escolaId,
            alunoFiliacaoMae: a.nome_mae || '',
            alunoFiliacaoPai: a.nome_pai || '',
            alunoEndereco: a.endereco || '',
          });
        });
      }
    } catch (e: any) {
      console.warn('Erro ao consultar matrículas no Supabase, utilizando fallback local:', e);
    }
  }

  // 2. Read local storage saved matriculas (local edits have immediate priority)
  const localMatriculas = getLocal<Matricula[]>(STORAGE_KEYS.MATRICULAS, []);
  localMatriculas.forEach((m) => {
    if (m.alunoEscolaId === escolaId) {
      const existingInMap = mapById.get(m.id);
      if (existingInMap) {
        mapById.set(m.id, {
          ...existingInMap,
          situacao: m.situacao !== undefined ? m.situacao : existingInMap.situacao,
          turmaId: m.turmaId !== undefined ? m.turmaId : existingInMap.turmaId,
          turmaNome: resolveTurmaName(m.turmaNome || existingInMap.turmaNome, m.turmaId || existingInMap.turmaId, dbTurmas),
          serie: m.serie !== undefined ? m.serie : existingInMap.serie,
          anoLetivo: m.anoLetivo !== undefined ? m.anoLetivo : existingInMap.anoLetivo,
          atualizadoEm: m.atualizadoEm || existingInMap.atualizadoEm,
        });
      } else {
        mapById.set(m.id, {
          ...m,
          turmaNome: resolveTurmaName(m.turmaNome, m.turmaId, dbTurmas),
        });
      }
    }
  });

  // 3. For real students belonging to escolaId in allStudents, derive their active matricula if not present
  const schoolStudents = allStudents.filter((s) => s.escolaAtualId === escolaId);
  schoolStudents.forEach((s) => {
    const existingForStudent = Array.from(mapById.values()).some((m) => m.alunoId === s.id);
    if (!existingForStudent) {
      const derivedMat: Matricula = {
        id: `mat-std-${s.id}`,
        alunoId: s.id,
        anoLetivo: s.matricula?.anoLetivo ? Number(s.matricula.anoLetivo) : 2026,
        turmaId: s.matricula?.turmaId || '',
        turmaNome: resolveTurmaName(s.matricula?.turma, s.matricula?.turmaId, dbTurmas),
        serie: s.matricula?.anoSeriePretendida || s.matricula?.etapaModalidade || '1º Ano - Ensino Fundamental I',
        situacao: (s.matricula?.situacaoMatricula as SituacaoMatricula) || 'Ativa',
        dataMatricula: s.dataCriacao ? s.dataCriacao.split('T')[0] : new Date().toISOString().split('T')[0],
        tipoMatricula: 'Regular',
        status: 'Ativo',
        escolaOrigem: s.matricula?.escolaOrigem || '',
        observacoes: s.matricula?.observacoesVidaEscolar || '',
        alunoNome: s.nomeCompleto,
        alunoSimade: s.codigoSimade || '',
        alunoCpf: s.documentos?.cpf || '',
        alunoInep: s.codigoInep || '',
        alunoDataNascimento: s.dataNascimento || '',
        alunoEscolaId: escolaId,
        alunoFiliacaoMae: s.filiacao?.find((f) => f.tipo === 'Mãe')?.nome || '',
        alunoFiliacaoPai: s.filiacao?.find((f) => f.tipo === 'Pai')?.nome || '',
        alunoEndereco: s.endereco?.logradouro ? `${s.endereco.logradouro}, ${s.endereco.numero || ''} - ${s.endereco.bairro || ''}` : '',
      };
      mapById.set(derivedMat.id, derivedMat);
    }
  });

  // 4. Enrich student details with latest data from allStudents
  const resultList = Array.from(mapById.values()).map((m) => {
    const matchedStud = allStudents.find((s) => s.id === m.alunoId);
    let resolvedTurma = resolveTurmaName(m.turmaNome, m.turmaId, dbTurmas);
    if ((!resolvedTurma || isTurmaId(resolvedTurma)) && matchedStud?.matricula?.turma) {
      resolvedTurma = resolveTurmaName(matchedStud.matricula.turma, matchedStud.matricula.turmaId, dbTurmas);
    }

    const fallbackTurma =
      (m.turmaNome && !isTurmaId(m.turmaNome) ? m.turmaNome : '') ||
      (matchedStud?.matricula?.turma && !isTurmaId(matchedStud.matricula.turma) ? matchedStud.matricula.turma : '') ||
      (m.turmaId ? resolveTurmaName('', m.turmaId, dbTurmas) : '');

    const base = matchedStud
      ? {
          ...m,
          alunoNome: matchedStud.nomeCompleto || m.alunoNome,
          alunoSimade: matchedStud.codigoSimade || m.alunoSimade,
          alunoCpf: matchedStud.documentos?.cpf || m.alunoCpf,
          alunoInep: matchedStud.codigoInep || m.alunoInep,
          alunoDataNascimento: matchedStud.dataNascimento || m.alunoDataNascimento,
          alunoEscolaId: escolaId,
          alunoFiliacaoMae: matchedStud.filiacao?.find((f) => f.tipo === 'Mãe')?.nome || m.alunoFiliacaoMae,
          alunoFiliacaoPai: matchedStud.filiacao?.find((f) => f.tipo === 'Pai')?.nome || m.alunoFiliacaoPai,
        }
      : m;

    return {
      ...base,
      turmaNome: resolvedTurma || fallbackTurma || base.turmaNome || 'Não enturmado',
    };
  });

  return { data: resultList, error: null };
}

/**
 * Validates business rule: "Não permitir duas matrículas ativas para o mesmo aluno no mesmo ano letivo."
 */
export function checkActiveEnrollmentRule(
  alunoId: string,
  anoLetivo: number,
  currentMatriculaId?: string,
  existingMatriculas: Matricula[] = []
): { isValid: boolean; conflictMessage?: string } {
  const activeConflict = existingMatriculas.find((m) => {
    if (m.id === currentMatriculaId) return false;
    if (m.alunoId !== alunoId) return false;
    if (Number(m.anoLetivo) !== Number(anoLetivo)) return false;
    return m.situacao === 'Ativa';
  });

  if (activeConflict) {
    return {
      isValid: false,
      conflictMessage: `O aluno já possui uma matrícula ATIVA (${activeConflict.serie} - ${activeConflict.turmaNome || 'Sem turma'}) no ano letivo de ${anoLetivo}. Altere a situação da matrícula existente antes de criar outra.`
    };
  }

  return { isValid: true };
}

/**
 * Save or update a single Matricula
 */
export async function saveMatricula(
  matricula: Matricula,
  escolaId: string,
  existingMatriculas: Matricula[] = []
): Promise<{ success: boolean; data?: Matricula; error: string | null }> {
  // Check active enrollment rule if saving as 'Ativa'
  if (matricula.situacao === 'Ativa') {
    const ruleCheck = checkActiveEnrollmentRule(
      matricula.alunoId,
      matricula.anoLetivo,
      matricula.id,
      existingMatriculas
    );
    if (!ruleCheck.isValid) {
      return { success: false, error: ruleCheck.conflictMessage || 'Conflito de matrícula ativa.' };
    }
  }

  // Local storage update
  const localMatriculas = getLocal<Matricula[]>(STORAGE_KEYS.MATRICULAS, INITIAL_MATRICULAS);
  const idx = localMatriculas.findIndex((m) => m.id === matricula.id);
  const updatedMatricula: Matricula = {
    ...matricula,
    alunoEscolaId: escolaId,
    atualizadoEm: new Date().toISOString(),
  };

  if (idx >= 0) {
    localMatriculas[idx] = updatedMatricula;
  } else {
    localMatriculas.unshift(updatedMatricula);
  }
  setLocal(STORAGE_KEYS.MATRICULAS, localMatriculas);

  // Supabase update if configured
  const client = getSupabaseClient();
  if (client) {
    try {
      const row = {
        id: updatedMatricula.id,
        aluno_id: updatedMatricula.alunoId,
        ano_letivo: updatedMatricula.anoLetivo,
        turma_id: updatedMatricula.turmaId || null,
        serie: updatedMatricula.serie,
        situacao: updatedMatricula.situacao,
        data_matricula: updatedMatricula.dataMatricula,
        tipo_matricula: updatedMatricula.tipoMatricula,
        status: updatedMatricula.status,
        escola_origem: updatedMatricula.escolaOrigem || null,
        observacoes: updatedMatricula.observacoes || null,
        atualizado_em: new Date().toISOString(),
      };

      const { error } = await client.from('matriculas').upsert(row);
      if (error) {
        console.error('Erro ao salvar matrícula no Supabase:', error.message);
      }
    } catch (e) {
      console.warn('Erro ao sincronizar matrícula no Supabase:', e);
    }
  }

  return { success: true, data: updatedMatricula, error: null };
}

/**
 * Match Criteria for XLSX Import:
 * Priority 1: INEP
 * Priority 2: CPF
 * Priority 3: Nome Completo + Data de Nascimento
 */
export function matchStudent(
  row: ImportMatriculaRow,
  allStudents: Student[]
): { student: Student | null; matchType?: 'INEP' | 'CPF' | 'Nome + Data Nasc' } {
  const rowInep = cleanString(row.inep);
  const rowCpf = cleanString(row.cpf);
  const rowNome = cleanString(row.nomeCompleto);
  const rowDataNasc = row.dataNascimento?.trim();

  // 1. Match INEP
  if (rowInep.length >= 5) {
    const found = allStudents.find((s) => cleanString(s.codigoInep) === rowInep);
    if (found) return { student: found, matchType: 'INEP' };
  }

  // 2. Match CPF
  if (rowCpf.length >= 9) {
    const found = allStudents.find((s) => {
      const cpf = cleanString(s.documentos?.cpf);
      return cpf.length >= 9 && cpf === rowCpf;
    });
    if (found) return { student: found, matchType: 'CPF' };
  }

  // 3. Match Nome + Data de Nascimento
  if (rowNome && rowDataNasc) {
    const found = allStudents.find((s) => {
      const sNome = cleanString(s.nomeCompleto);
      const sData = s.dataNascimento?.trim();
      return sNome === rowNome && sData === rowDataNasc;
    });
    if (found) return { student: found, matchType: 'Nome + Data Nasc' };
  }

  return { student: null };
}

/**
 * Generate preview of batch import
 */
export function generateImportPreview(
  rows: ImportMatriculaRow[],
  allStudents: Student[],
  existingMatriculas: Matricula[]
): ImportPreviewSummary {
  const items: ImportPreviewItem[] = [];
  let alunosEncontradosCount = 0;
  let novosAlunosCount = 0;
  let matriculasCriadasCount = 0;
  let errosCount = 0;

  rows.forEach((row) => {
    if (!row.nomeCompleto || !row.dataNascimento) {
      errosCount++;
      items.push({
        row,
        isNovoAluno: false,
        statusText: 'Erro: Nome completo e Data de Nascimento são obrigatórios.',
        statusType: 'error',
        errorMessage: 'Campos obrigatórios ausentes'
      });
      return;
    }

    const { student, matchType } = matchStudent(row, allStudents);

    if (student) {
      alunosEncontradosCount++;

      // Check duplicate active enrollment for same year
      const activeCheck = checkActiveEnrollmentRule(
        student.id,
        row.anoLetivo || 2026,
        undefined,
        existingMatriculas
      );

      if (!activeCheck.isValid) {
        errosCount++;
        items.push({
          row,
          alunoEncontrado: {
            id: student.id,
            nomeCompleto: student.nomeCompleto,
            criterioMatch: matchType!
          },
          isNovoAluno: false,
          statusText: `Aviso/Bloqueio: ${activeCheck.conflictMessage}`,
          statusType: 'warning',
          errorMessage: activeCheck.conflictMessage
        });
        return;
      }

      matriculasCriadasCount++;
      items.push({
        row,
        alunoEncontrado: {
          id: student.id,
          nomeCompleto: student.nomeCompleto,
          criterioMatch: matchType!
        },
        isNovoAluno: false,
        statusText: `Aluno Existente (${matchType}) - Nova Matrícula será vinculada.`,
        statusType: 'success'
      });
    } else {
      novosAlunosCount++;
      matriculasCriadasCount++;
      items.push({
        row,
        isNovoAluno: true,
        statusText: 'Novo Aluno será cadastrado e vinculado à escola atual.',
        statusType: 'success'
      });
    }
  });

  return {
    totalRows: rows.length,
    alunosEncontradosCount,
    novosAlunosCount,
    matriculasCriadasCount,
    errosCount,
    items
  };
}

export interface BatchMatriculaUpdates {
  situacao?: SituacaoMatricula;
  turmaId?: string;
  turmaNome?: string;
  serie?: string;
  turno?: string;
  anoLetivo?: number;
}

/**
 * Batch update multiple matrículas at once
 */
export async function saveMatriculasLote(
  selectedIds: string[],
  updates: BatchMatriculaUpdates,
  escolaId: string,
  existingMatriculas: Matricula[]
): Promise<{ success: boolean; updatedCount: number; error: string | null }> {
  if (!selectedIds || selectedIds.length === 0) {
    return { success: false, updatedCount: 0, error: 'Nenhuma matrícula selecionada para alteração.' };
  }

  const localMatriculas = getLocal<Matricula[]>(STORAGE_KEYS.MATRICULAS, INITIAL_MATRICULAS);
  let updatedCount = 0;

  const updatedList = existingMatriculas.map((m) => {
    if (!selectedIds.includes(m.id)) return m;

    updatedCount++;
    const updated: Matricula = {
      ...m,
      situacao: updates.situacao !== undefined ? updates.situacao : m.situacao,
      turmaId: updates.turmaId !== undefined ? updates.turmaId : m.turmaId,
      turmaNome: updates.turmaNome !== undefined ? updates.turmaNome : m.turmaNome,
      serie: updates.serie !== undefined ? updates.serie : m.serie,
      anoLetivo: updates.anoLetivo !== undefined ? updates.anoLetivo : m.anoLetivo,
      atualizadoEm: new Date().toISOString(),
    };

    // Update local cache
    const idx = localMatriculas.findIndex((lm) => lm.id === m.id);
    if (idx >= 0) {
      localMatriculas[idx] = updated;
    } else {
      localMatriculas.push(updated);
    }

    return updated;
  });

  setLocal(STORAGE_KEYS.MATRICULAS, localMatriculas);

  // Sync with Supabase if client is active
  const client = getSupabaseClient();
  if (client) {
    try {
      const dbPromises = selectedIds.map(async (id) => {
        const target = updatedList.find((m) => m.id === id);
        if (!target) return;

        try {
          // 1. Sync with public.alunos table
          const alunoUpdates: any = {};
          if (updates.situacao !== undefined) alunoUpdates.situacao_final = updates.situacao;
          if (updates.turmaId !== undefined || updates.turmaNome !== undefined) {
            alunoUpdates.turma_id = target.turmaId || target.turmaNome || null;
          }
          if (updates.serie !== undefined) {
            alunoUpdates.etapa = updates.serie;
            alunoUpdates.nivel_ensino = updates.serie;
          }
          if (updates.turno !== undefined) alunoUpdates.turno = updates.turno;

          if (Object.keys(alunoUpdates).length > 0 && target.alunoId) {
            await client.from('alunos').update(alunoUpdates).eq('id', target.alunoId);
          }

          // 2. Sync with public.matriculas table
          const dbRow: any = {
            aluno_id: target.alunoId,
            ano_letivo: target.anoLetivo,
            turma_id: target.turmaId || target.turmaNome || null,
            serie: target.serie,
            situacao: target.situacao,
            atualizado_em: new Date().toISOString(),
          };

          const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(target.id);
          if (isUuid) {
            dbRow.id = target.id;
            await client.from('matriculas').upsert(dbRow);
          } else {
            const { data: existingDb } = await client
              .from('matriculas')
              .select('id')
              .eq('aluno_id', target.alunoId)
              .maybeSingle();

            if (existingDb?.id) {
              await client.from('matriculas').update(dbRow).eq('id', existingDb.id);
            } else {
              await client.from('matriculas').insert(dbRow);
            }
          }
        } catch (itemErr) {
          console.warn(`Erro ao atualizar aluno/matrícula ${id} no Supabase:`, itemErr);
        }
      });

      await Promise.allSettled(dbPromises);
    } catch (e: any) {
      console.warn('Erro ao atualizar matrículas em lote no Supabase:', e);
    }
  }

  return { success: true, updatedCount, error: null };
}
