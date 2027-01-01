import { compararTextoAlfabetico, ordenarTurmas } from './ordenacao';
import { Matricula, SituacaoMatricula, ImportPreviewItem, ImportPreviewSummary, ImportMatriculaRow } from '../types/matricula';
import { Student } from '../types/student';
import { getSupabaseClient, isSupabaseReady } from './supabase';
import { periodoAnoLetivoSelecionado } from './anoLetivoFiltro';
import { limparMensagemTecnica } from './mensagemLimpa';

// Matrículas de verdade: tabela fechada no servidor, acessada só pela
// Edge Function admin-matriculas (sessão, papel, escola e ano
// encerrado conferidos lá). localStorage antigo não é fonte: edição
// guardada só no aparelho não vale mais.
export const INITIAL_MATRICULAS: Matricula[] = [];

export function cleanString(str?: string): string {
  if (!str) return '';
  return str.replace(/[^a-zA-Z0-9]/g, '').toLowerCase().trim();
}

export interface SchoolTurmaOption {
  id: string;
  nome: string;
  nomeSimples?: string | null;
  serie?: string;
  codigo?: string | null;
  etapa?: string | null;
  nivel?: string | null;
  turno?: string | null;
  etapaAgregada?: string | null;
  etapaEnsino?: string | null;
  capacidade?: number | null;
}

async function chamarFuncao(body: Record<string, unknown>) {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { data: null as any, error: 'Sistema indisponível no momento. Tente novamente.' };
  }
  const { data, error } = await client.functions.invoke('admin-matriculas', { body });
  if (error) {
    // A função devolve { erro } com status; o cliente empacota a mensagem.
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

/** Turmas reais da escola conectada, no ano letivo escolhido. */
export async function fetchTurmasDaEscola(
  escolaId: string,
  _allStudents: Student[] = [],
): Promise<{ data: SchoolTurmaOption[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !escolaId) return { data: [], error: 'Sistema indisponível no momento. Tente novamente.' };
  let consulta = client
    .from('turmas')
    .select('id, nome, nome_simples:sigla, codigo, etapa_agregada, etapa_ensino, etapa_ensino_inep, ano_serie, nivel, turno, escola_id, periodo_letivo_id, numero_maximo_alunos, limite_vagas, tipo_ensino_sigla')
    .eq('escola_id', escolaId);
  const periodoAnoLetivo = periodoAnoLetivoSelecionado(escolaId);
  if (periodoAnoLetivo) consulta = consulta.eq('periodo_letivo_id', periodoAnoLetivo);
  const { data, error } = await consulta.order('nome');
  if (error || !data) return { data: [], error: 'Erro ao carregar as turmas da escola. Tente novamente.' };
  const seen = new Set<string>();
  const etapaEnsinoCanonica = (valor?: string | null) => {
    const norm = String(valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
    const ano = norm.match(/^([1-9])\s*[ºO°]?\s*(ANO)?$/);
    if (ano) return `${ano[1]}º ano`;
    const serie = norm.match(/^([1-3])\s*[ªAºO°]?\s*(SERIE)$/);
    if (serie) return `${serie[1]}ª série`;
    return String(valor || '').trim();
  };
  const etapaAgregadaCanonica = (valor?: string | null, etapaEnsino?: string | null) => {
    const norm = String(valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
    const ensino = etapaEnsinoCanonica(etapaEnsino);
    if (norm.includes('FUNDAMENTAL') || /^[1-9]º ano$/.test(ensino)) return 'Ensino Fundamental';
    if (norm.includes('MEDIO') || /^[1-3]ª série$/.test(ensino)) return 'Ensino Médio';
    if (norm.includes('INFANTIL')) return 'Educação Infantil';
    return String(valor || '').trim();
  };
  const turmas = data.filter((t: any) => t.id && t.nome && !seen.has(t.id) && seen.add(t.id))
    .map((t: any) => {
      const etapaEnsino = etapaEnsinoCanonica(t.ano_serie || t.etapa_ensino_inep || t.etapa_ensino);
      const etapaAgregada = etapaAgregadaCanonica(t.etapa_agregada || t.nivel, etapaEnsino);
      return { id: t.id, nome: t.nome, nomeSimples: t.nome_simples || null, serie: etapaEnsino || undefined, codigo: t.codigo ? String(t.codigo) : null, etapa: etapaEnsino || null, etapaAgregada: etapaAgregada || null, etapaEnsino: etapaEnsino || null, capacidade: t.numero_maximo_alunos ?? t.limite_vagas ?? null, nivel: etapaAgregada || null, turno: t.turno || null };
    });
  return { data: ordenarTurmas(turmas), error: null };
}

export interface FiltrosBuscaMatriculas {
  anoLetivo?: number;
  turmaId?: string;
  situacao?: string;
  serie?: string;
  tipoEnsino?: string;
  etapaAgregada?: string;
  etapaEnsino?: string;
  turno?: string;
  nomeAluno?: string;
  nascimento?: string;
  filiacao?: string;
  cpf?: string;
  inep?: string;
  simade?: string;
  codigoMatricula?: string;
}

/**
 * Lista de Matrículas: completa por escola/ano letivo, com os campos
 * do topo como filtros. Diferente de Pesquisar Alunos (LGPD).
 */
export async function fetchMatriculas(
  escolaId: string,
  _allStudents: Student[] = [],
  filtros?: FiltrosBuscaMatriculas,
): Promise<{ data: Matricula[]; error: string | null }> {
  if (!filtros) return { data: [], error: null };
  const { data, error } = await chamarFuncao({ acao: 'listar', escolaId, filtros });
  const nomes = new Map(_allStudents.map((a) => [String(a.id), a.nomeCompleto]));
  const matriculas = ((data?.matriculas ?? []) as Matricula[]).slice().sort((a: any, b: any) =>
    compararTextoAlfabetico(a.alunoNome || nomes.get(String(a.alunoId)) || '', b.alunoNome || nomes.get(String(b.alunoId)) || '') ||
    compararTextoAlfabetico(a.id, b.id));
  return { data: matriculas, error };
}

export interface ResumoMatriculas {
  totalAlunos: number;
  matriculasAtivas: number;
  totalMatriculas: number;
  porTurma: Record<string, number>;
}

/** Conta única da tabela, usada no Início e em Matrículas. */
export async function fetchResumoMatriculas(escolaId: string, anoLetivo: number) {
  const { data, error } = await chamarFuncao({ acao: 'resumo', escolaId, anoLetivo });
  return {
    data: (data ?? null) as ResumoMatriculas | null,
    error,
  };
}

export async function fetchHistoricoMatriculas(escolaId: string, alunoId: string) {
  const { data, error } = await chamarFuncao({ acao: 'historico', escolaId, alunoId });
  return { data: (data?.matriculas ?? []) as Matricula[], error };
}

export function checkActiveEnrollmentRule(
  alunoId: string,
  anoLetivo: number,
  currentMatriculaId?: string,
  existingMatriculas: Matricula[] = []
): { isValid: boolean; conflictMessage?: string } {
  const activeConflict = existingMatriculas.find((m) =>
    m.id !== currentMatriculaId && m.alunoId === alunoId &&
    Number(m.anoLetivo) === Number(anoLetivo) && m.situacao === 'Ativa');
  if (activeConflict) {
    return {
      isValid: false,
      conflictMessage: `O aluno já possui uma matrícula ATIVA (${activeConflict.serie} - ${activeConflict.turmaNome || 'Sem turma'}) no ano letivo de ${anoLetivo}. Altere a situação da matrícula existente antes de criar outra.`,
    };
  }
  return { isValid: true };
}

/** Salva na tabela pelo servidor; trava de uma ativa por aluno/ano é do banco. */
export async function saveMatricula(
  matricula: Matricula,
  escolaId: string,
  _existingMatriculas: Matricula[] = []
): Promise<{ success: boolean; data?: Matricula; error: string | null }> {
  const { data, error } = await chamarFuncao({
    acao: 'salvar', escolaId,
    matricula: {
      id: matricula.id, alunoId: matricula.alunoId, anoLetivo: matricula.anoLetivo,
      turmaId: matricula.turmaId || '', turmaNome: matricula.turmaNome || '',
      serie: matricula.etapaEnsino || matricula.serie, tipoEnsino: matricula.tipoEnsino || '', etapaAgregada: matricula.etapaAgregada || '', etapaEnsino: matricula.etapaEnsino || matricula.serie, turno: matricula.turno || '', situacao: matricula.situacao,
      tipoMatricula: matricula.tipoMatricula, dataMatricula: matricula.dataMatricula,
      dataEncerramento: matricula.dataEncerramento || '', motivoEncerramento: matricula.motivoEncerramento || '',
      escolaOrigem: matricula.escolaOrigem || '', observacoes: matricula.observacoes || '',
      justificativa: matricula.justificativa || '',
    },
  });
  if (error || !data?.matricula) return { success: false, error: error || 'Não foi possível salvar a matrícula.' };
  return { success: true, data: data.matricula as Matricula, error: null };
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

  const vistos = new Set<string>();
  rows.forEach((row) => {
    const chave = [cleanString(row.inep), cleanString(row.cpf), cleanString(row.nomeCompleto)+cleanString(row.dataNascimento)].filter(Boolean).join('|');
    if (chave && vistos.has(chave)) { errosCount++; items.push({row,isNovoAluno:false,statusText:'Erro: linha duplicada na planilha.',statusType:'error',errorMessage:'Duplicidade na planilha'}); return; }
    if (chave) vistos.add(chave);
    if (!row.nomeCompleto || !row.dataNascimento || !row.anoLetivo || !(row.etapaEnsino || row.serie) || !row.etapaAgregada || !row.tipoEnsino || !row.turno) {
      errosCount++;
      items.push({
        row,
        isNovoAluno: false,
        statusText: 'Erro: nome, nascimento, ano letivo, tipo de ensino, etapa agregada, etapa de ensino e turno são obrigatórios. Nada é preenchido automaticamente.',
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
        row.anoLetivo,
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
          statusType: 'error',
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
      errosCount++;
      items.push({ row, isNovoAluno: false, statusText: 'Erro: aluno não encontrado. Inclua o aluno em Pesquisar Alunos antes de importar; importador não cria aluno.', statusType: 'error', errorMessage: 'Aluno não encontrado' });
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
  justificativa?: string;
}

export async function saveMatriculasLote(
  selectedIds: string[],
  updates: BatchMatriculaUpdates,
  escolaId: string,
  _existingMatriculas: Matricula[] = []
): Promise<{ success: boolean; updatedCount: number; error: string | null }> {
  if (!selectedIds.length) {
    return { success: false, updatedCount: 0, error: 'Nenhuma matrícula selecionada para alteração.' };
  }
  const { data, error } = await chamarFuncao({
    acao: 'lote', escolaId, ids: selectedIds,
    updates: {
      situacao: updates.situacao, turmaId: updates.turmaId,
      turmaNome: updates.turmaNome, serie: updates.serie, anoLetivo: updates.anoLetivo,
    },
    justificativa: updates.justificativa || 'Alteração em lote pela secretaria.',
  });
  if (error) return { success: false, updatedCount: 0, error };
  return { success: true, updatedCount: Number(data?.atualizadas) || 0, error: null };
}
