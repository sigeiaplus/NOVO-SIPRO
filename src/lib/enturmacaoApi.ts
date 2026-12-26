import {
  EnturmacaoRecord,
  EnturmacaoAuditLog,
  TipoMovimentacaoEnturmacao,
  SituacaoEnturmacao,
} from '../types/enturmacao';
import { Student } from '../types/student';
import { Turma } from '../types/avaliacao';
import { getSupabaseClient, upsertWithColumnFallback } from './supabase';
import { saveMatricula, fetchHistoricoMatriculas } from './matriculasApi';
import { resolveTurmaName } from '../utils/codeAndDateUtils';

const STORAGE_KEYS = {
  ENTURMACOES: 'sipro_enturmacoes_v1',
  HISTORICO: 'sipro_enturmacoes_history_v1',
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

/**
  * Fetch all active & historical enturmações
  */
export async function fetchEnturmacoes(
  escolaId?: string,
  periodoLetivoId?: string,
  turmaId?: string
): Promise<{ data: EnturmacaoRecord[]; error: string | null }> {
  const localList = getLocal<EnturmacaoRecord[]>(STORAGE_KEYS.ENTURMACOES, []);
  const mapById = new Map<string, EnturmacaoRecord>();

  localList.forEach((e) => mapById.set(e.id, e));

  const client = getSupabaseClient();
  if (client) {
    try {
      let query = client.from('enturmacoes').select('*');
      if (escolaId) query = query.eq('escola_id', escolaId);
      if (periodoLetivoId) query = query.eq('periodo_letivo_id', periodoLetivoId);
      if (turmaId) query = query.eq('turma_id', turmaId);

      const { data, error } = await query;
      if (!error && data && data.length > 0) {
        data.forEach((item: any) => {
          mapById.set(item.id, {
            id: item.id,
            alunoId: item.aluno_id,
            alunoNome: item.aluno_nome,
            alunoSimade: item.aluno_simade,
            matriculaId: item.matricula_id,
            escolaId: item.escola_id,
            escolaNome: item.escola_nome,
            periodoLetivoId: item.periodo_letivo_id,
            periodoLetivoNome: item.periodo_letivo_nome,
            turmaId: item.turma_id,
            turmaNome: resolveTurmaName(item.turma_nome, item.turma_id),
            turmaOrigemId: item.turma_origem_id,
            turmaOrigemNome: resolveTurmaName(item.turma_origem_nome, item.turma_origem_id),
            turmaDestinoId: item.turma_destino_id,
            turmaDestinoNome: resolveTurmaName(item.turma_destino_nome, item.turma_destino_id),
            tipoMovimentacao: (item.tipo_movimentacao as TipoMovimentacaoEnturmacao) || 'ENTURMACAO',
            situacao: (item.situacao as SituacaoEnturmacao) || 'Ativa',
            dataEnturmacao: item.data_enturmacao || new Date().toISOString().split('T')[0],
            dataEncerramento: item.data_encerramento,
            motivo: item.motivo,
            observacoes: item.observacoes,
            usuarioResponsavel: item.usuario_responsavel || 'Secretaria (SIGEA+)',
            criadoEm: item.criado_em,
            atualizadoEm: item.atualizado_em,
          });
        });
      }
    } catch (e) {
      console.warn('Erro ao consultar enturmações no Supabase:', e);
    }
  }

  let result = Array.from(mapById.values());

  if (escolaId) {
    result = result.filter((r) => r.escolaId === escolaId);
  }
  if (periodoLetivoId) {
    result = result.filter((r) => !r.periodoLetivoId || r.periodoLetivoId === periodoLetivoId);
  }
  if (turmaId && turmaId !== 'TODOS') {
    result = result.filter((r) => r.turmaId === turmaId || r.turmaDestinoId === turmaId);
  }

  return { data: result, error: null };
}

/**
  * Fetch historical timeline of enturmações for a specific student or overall audit log
  */
export async function fetchEnturmacaoHistory(
  alunoId?: string,
  escolaId?: string
): Promise<{ data: EnturmacaoAuditLog[]; error: string | null }> {
  const localHistory = getLocal<EnturmacaoAuditLog[]>(STORAGE_KEYS.HISTORICO, []);
  const mapById = new Map<string, EnturmacaoAuditLog>();

  localHistory.forEach((h) => mapById.set(h.id, h));

  const client = getSupabaseClient();
  if (client) {
    try {
      let query = client.from('enturmacao_historico').select('*');
      if (alunoId) query = query.eq('aluno_id', alunoId);
      if (escolaId) query = query.eq('escola_id', escolaId);

      const { data, error } = await query.order('data_movimentacao', { ascending: false });
      if (!error && data && data.length > 0) {
        data.forEach((item: any) => {
          mapById.set(item.id, {
            id: item.id,
            enturmacaoId: item.enturmacao_id,
            alunoId: item.aluno_id,
            alunoNome: item.aluno_nome,
            matriculaId: item.matricula_id,
            escolaId: item.escola_id,
            periodoLetivoId: item.periodo_letivo_id,
            periodoLetivoNome: item.periodo_letivo_nome,
            turmaOrigemId: item.turma_origem_id,
            turmaOrigemNome: resolveTurmaName(item.turma_origem_nome, item.turma_origem_id),
            turmaDestinoId: item.turma_destino_id,
            turmaDestinoNome: resolveTurmaName(item.turma_destino_nome, item.turma_destino_id),
            tipoMovimentacao: (item.tipo_movimentacao as TipoMovimentacaoEnturmacao) || 'ENTURMACAO',
            motivo: item.motivo,
            observacoes: item.observacoes,
            usuarioResponsavel: item.usuario_responsavel || 'Secretaria (SIGEA+)',
            dataMovimentacao: item.data_movimentacao || new Date().toISOString(),
            criadoEm: item.criado_em || new Date().toISOString(),
          });
        });
      }
    } catch (e) {
      console.warn('Erro ao consultar histórico de enturmações no Supabase:', e);
    }
  }

  let result = Array.from(mapById.values());

  if (alunoId) {
    result = result.filter((h) => h.alunoId === alunoId);
  }
  if (escolaId) {
    result = result.filter((h) => h.escolaId === escolaId);
  }

  result.sort((a, b) => new Date(b.dataMovimentacao).getTime() - new Date(a.dataMovimentacao).getTime());

  return { data: result, error: null };
}

/**
  * Validate if a student can be enturmado into a target class
  */
export function validarEnturmacao(
  aluno: Student,
  turmaDestino: Turma,
  escolaId: string,
  periodoLetivoId?: string,
  currentEnturmacoes: EnturmacaoRecord[] = []
): { valido: boolean; mensagem?: string } {
  // 1. Validar escola
  const alunoEscola = aluno.escolaAtualId || aluno.matricula?.escolaOrigem;
  if (alunoEscola && alunoEscola !== escolaId) {
    return {
      valido: false,
      mensagem: `O aluno pertence a outra unidade escolar. A enturmação só é permitida na mesma escola.`,
    };
  }
  if (turmaDestino.escolaId && turmaDestino.escolaId !== escolaId) {
    return {
      valido: false,
      mensagem: `A turma selecionada (${turmaDestino.nome}) pertence a outra escola.`,
    };
  }

  // 2. Validar se turma está ativa
  if (turmaDestino.situacao && turmaDestino.situacao !== 'Ativo') {
    return {
      valido: false,
      mensagem: `A turma ${turmaDestino.nome} está inativa no sistema.`,
    };
  }

  // 3. Validar se aluno já está enturmado na MESMA turma com situação Ativa
  const enturmacaoAtivaMesmaTurma = currentEnturmacoes.find(
    (e) => e.alunoId === aluno.id && e.turmaId === turmaDestino.id && e.situacao === 'Ativa'
  );
  if (enturmacaoAtivaMesmaTurma || (aluno.matricula?.turmaId === turmaDestino.id)) {
    return {
      valido: false,
      mensagem: `O aluno ${aluno.nomeCompleto} já está enturmado ativamente na turma ${turmaDestino.nome}.`,
    };
  }

  // 4. Validar vagas da turma (capacidade máxima padrão: 35 alunos por turma)
  const capacidadeMaxima = 35;
  const totalAlunosNaTurma = turmaDestino.alunosIds ? turmaDestino.alunosIds.length : 0;
  if (totalAlunosNaTurma >= capacidadeMaxima) {
    return {
      valido: false,
      mensagem: `A turma ${turmaDestino.nome} atingiu o limite máximo de vagas (${capacidadeMaxima} alunos).`,
    };
  }

  return { valido: true };
}

/**
  * Validate if a student can be remanejado to another class
  */
export function validarRemanejamento(
  aluno: Student,
  turmaDestino: Turma,
  escolaId: string,
  periodoLetivoId?: string
): { valido: boolean; mensagem?: string } {
  const turmaAtualId = aluno.matricula?.turmaId;
  if (!turmaAtualId && !aluno.matricula?.turma) {
    return {
      valido: false,
      mensagem: `O aluno ${aluno.nomeCompleto} não possui uma enturmação ativa para remanejar. Utilize a opção "Enturmar".`,
    };
  }

  if (turmaAtualId === turmaDestino.id) {
    return {
      valido: false,
      mensagem: `A turma de destino é igual à turma atual do aluno (${turmaDestino.nome}). Escolha uma turma diferente.`,
    };
  }

  if (turmaDestino.situacao && turmaDestino.situacao !== 'Ativo') {
    return {
      valido: false,
      mensagem: `A turma de destino ${turmaDestino.nome} está inativa.`,
    };
  }

  if (turmaDestino.escolaId && turmaDestino.escolaId !== escolaId) {
    return {
      valido: false,
      mensagem: `A turma de destino deve pertencer à mesma escola (${escolaId}).`,
    };
  }

  const capacidadeMaxima = 35;
  const totalAlunosNaTurma = turmaDestino.alunosIds ? turmaDestino.alunosIds.length : 0;
  if (totalAlunosNaTurma >= capacidadeMaxima) {
    return {
      valido: false,
      mensagem: `A turma de destino ${turmaDestino.nome} não possui vagas disponíveis (limite de ${capacidadeMaxima}).`,
    };
  }

  return { valido: true };
}


// Enturmação/remanejamento gravam também na tabela de matrículas
// (fonte única); sem isso a matrícula ficaria divergente da turma.
async function sincronizarMatricula(params: {
  aluno: Student; escolaId: string; turmaId: string; turmaNome: string;
  serie?: string; anoLetivo: number; justificativa: string;
}): Promise<{ success: boolean; error: string | null }> {
  const { data: existentes } = await fetchHistoricoMatriculas(params.escolaId, params.aluno.id);
  const atual = existentes.find((m) => Number(m.anoLetivo) === params.anoLetivo &&
    ['Ativa', 'Pendente', 'Remanejada'].includes(m.situacao));
  const res = await saveMatricula({
    id: atual?.id || crypto.randomUUID(),
    alunoId: params.aluno.id, anoLetivo: params.anoLetivo,
    turmaId: params.turmaId, turmaNome: params.turmaNome,
    serie: params.serie || atual?.serie || '',
    situacao: 'Ativa',
    dataMatricula: atual?.dataMatricula || new Date().toISOString().split('T')[0],
    tipoMatricula: (atual?.tipoMatricula as any) || 'Regular',
    status: 'Ativo', escolaOrigem: atual?.escolaOrigem || '',
    observacoes: atual?.observacoes || '', justificativa: params.justificativa,
  }, params.escolaId, existentes);
  return { success: res.success, error: res.error };
}
const anoDaEnturmacao = (aluno: Student, periodoLetivoNome?: string) =>
  Number(String(periodoLetivoNome || '').match(/20\d{2}/)?.[0]) ||
  Number(aluno.matricula?.anoLetivo) || new Date().getFullYear();

/**
  * 1. ENTURMAR ALUNO (Criar nova enturmação)
  */
export async function enturmarAluno(params: {
  aluno: Student;
  turma: Turma;
  escolaId: string;
  periodoLetivoId: string;
  periodoLetivoNome?: string;
  usuario: string;
  observacoes?: string;
  currentEnturmacoes?: EnturmacaoRecord[];
  onSaveStudentCallback?: (stud: Student) => Promise<void>;
}): Promise<{ success: boolean; data?: EnturmacaoRecord; error: string | null }> {
  const { aluno, turma, escolaId, periodoLetivoId, periodoLetivoNome, usuario, observacoes, currentEnturmacoes = [] } = params;

  // Validate rules
  const val = validarEnturmacao(aluno, turma, escolaId, periodoLetivoId, currentEnturmacoes);
  if (!val.valido) {
    return { success: false, error: val.mensagem || 'Validação falhou.' };
  }
  const syncMat = await sincronizarMatricula({
    aluno, escolaId, turmaId: turma.id, turmaNome: turma.nome,
    serie: (turma as any).etapa || '', anoLetivo: anoDaEnturmacao(aluno, periodoLetivoNome),
    justificativa: observacoes || 'Enturmação pela secretaria.',
  });
  if (!syncMat.success) return { success: false, error: syncMat.error };

  const enturmacaoId = `ent-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
  const nowStr = new Date().toISOString();
  const dateToday = nowStr.split('T')[0];

  const record: EnturmacaoRecord = {
    id: enturmacaoId,
    alunoId: aluno.id,
    alunoNome: aluno.nomeCompleto,
    alunoSimade: aluno.codigoSimade,
    alunoCpf: aluno.documentos?.cpf,
    matriculaId: aluno.matricula?.anoLetivo ? `mat-${aluno.id}` : undefined,
    escolaId: escolaId,
    periodoLetivoId: periodoLetivoId,
    periodoLetivoNome: periodoLetivoNome || '2026 - Anual (Trimestral)',
    turmaId: turma.id,
    turmaNome: turma.nome,
    turmaDestinoId: turma.id,
    turmaDestinoNome: turma.nome,
    tipoMovimentacao: 'ENTURMACAO',
    situacao: 'Ativa',
    dataEnturmacao: dateToday,
    usuarioResponsavel: usuario || 'Secretaria (SIGEA+)',
    observacoes: observacoes || 'Enturmação inicial cadastrada via módulo SIGEA+.',
    criadoEm: nowStr,
    atualizadoEm: nowStr,
  };

  const auditLog: EnturmacaoAuditLog = {
    id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
    enturmacaoId: enturmacaoId,
    alunoId: aluno.id,
    alunoNome: aluno.nomeCompleto,
    matriculaId: record.matriculaId,
    escolaId: escolaId,
    periodoLetivoId: periodoLetivoId,
    periodoLetivoNome: periodoLetivoNome,
    turmaDestinoId: turma.id,
    turmaDestinoNome: turma.nome,
    tipoMovimentacao: 'ENTURMACAO',
    observacoes: record.observacoes,
    usuarioResponsavel: usuario,
    dataMovimentacao: nowStr,
    criadoEm: nowStr,
  };

  // 1. Encerrar enturmações anteriores do mesmo aluno que estejam com 'Ativa'
  const localEnturmacoes = getLocal<EnturmacaoRecord[]>(STORAGE_KEYS.ENTURMACOES, []);
  localEnturmacoes.forEach((e) => {
    if (e.alunoId === aluno.id && e.situacao === 'Ativa') {
      e.situacao = 'Encerrada';
      e.dataEncerramento = dateToday;
      e.atualizadoEm = nowStr;
    }
  });

  localEnturmacoes.unshift(record);
  setLocal(STORAGE_KEYS.ENTURMACOES, localEnturmacoes);

  const localHistory = getLocal<EnturmacaoAuditLog[]>(STORAGE_KEYS.HISTORICO, []);
  localHistory.unshift(auditLog);
  setLocal(STORAGE_KEYS.HISTORICO, localHistory);

  // 2. Sincronizar dados no Objeto do Aluno e Matrícula
  const updatedStudent: Student = {
    ...aluno,
    matricula: {
      ...(aluno.matricula || {
        anoLetivo: '2026',
        etapaModalidade: turma.etapa || 'Ensino Fundamental',
        anoSeriePretendida: turma.etapa || '5º Ano',
        turnoPreferencial: (turma.turno as any) || 'Matutino',
        situacaoMatricula: 'Ativa',
      }),
      turmaId: turma.id,
      turma: turma.nome,
      situacaoMatricula: 'Ativa',
    },
  };

  if (params.onSaveStudentCallback) {
    await params.onSaveStudentCallback(updatedStudent);
  }

  // 3. Persistir no Supabase real
  const client = getSupabaseClient();
  if (client) {
    try {
      // Upsert em enturmacoes
      await upsertWithColumnFallback(client, 'enturmacoes', {
        id: record.id,
        aluno_id: record.alunoId,
        aluno_nome: record.alunoNome,
        aluno_simade: record.alunoSimade,
        matricula_id: record.matriculaId,
        escola_id: record.escolaId,
        periodo_letivo_id: record.periodoLetivoId,
        turma_id: record.turmaId,
        turma_nome: record.turmaNome,
        turma_destino_id: record.turmaDestinoId,
        turma_destino_nome: record.turmaDestinoNome,
        tipo_movimentacao: record.tipoMovimentacao,
        situacao: record.situacao,
        data_enturmacao: record.dataEnturmacao,
        usuario_responsavel: record.usuarioResponsavel,
        observacoes: record.observacoes,
      });

      // Insert audit log
      await upsertWithColumnFallback(client, 'enturmacao_historico', {
        id: auditLog.id,
        enturmacao_id: auditLog.enturmacaoId,
        aluno_id: auditLog.alunoId,
        aluno_nome: auditLog.alunoNome,
        matricula_id: auditLog.matriculaId,
        escola_id: auditLog.escolaId,
        periodo_letivo_id: auditLog.periodoLetivoId,
        periodo_letivo_nome: auditLog.periodoLetivoNome,
        turma_destino_id: auditLog.turmaDestinoId,
        turma_destino_nome: auditLog.turmaDestinoNome,
        tipo_movimentacao: auditLog.tipoMovimentacao,
        observacoes: auditLog.observacoes,
        usuario_responsavel: auditLog.usuarioResponsavel,
        data_movimentacao: auditLog.dataMovimentacao,
      });

      // Atualizar coluna turma_id da tabela alunos
      await client.from('alunos').update({
        turma_id: turma.id,
        matricula: updatedStudent.matricula,
      }).eq('id', aluno.id);

      // Atualizar lista de alunos na turma
      const currentAlunosIds = Array.isArray(turma.alunosIds) ? [...turma.alunosIds] : [];
      if (!currentAlunosIds.includes(aluno.id)) {
        currentAlunosIds.push(aluno.id);
        await client.from('turmas').update({
          alunos_ids: currentAlunosIds,
        }).eq('id', turma.id);
      }
    } catch (e) {
      console.warn('Aviso Supabase ao salvar enturmação:', e);
    }
  }

  return { success: true, data: record, error: null };
}

/**
  * 2. REMANEJAR ALUNO (Transferir entre turmas da mesma escola)
  */
export async function remanejarAluno(params: {
  aluno: Student;
  turmaOrigem: { id: string; nome: string };
  turmaDestino: Turma;
  escolaId: string;
  periodoLetivoId: string;
  periodoLetivoNome?: string;
  motivo: string;
  observacoes?: string;
  usuario: string;
  onSaveStudentCallback?: (stud: Student) => Promise<void>;
}): Promise<{ success: boolean; data?: EnturmacaoRecord; error: string | null }> {
  const {
    aluno,
    turmaOrigem,
    turmaDestino,
    escolaId,
    periodoLetivoId,
    periodoLetivoNome,
    motivo,
    observacoes,
    usuario,
  } = params;

  // Validate rules
  const val = validarRemanejamento(aluno, turmaDestino, escolaId, periodoLetivoId);
  if (!val.valido) {
    return { success: false, error: val.mensagem || 'Remanejamento inválido.' };
  }
  const syncRem = await sincronizarMatricula({
    aluno, escolaId, turmaId: turmaDestino.id, turmaNome: turmaDestino.nome,
    serie: (turmaDestino as any).etapa || '',
    anoLetivo: anoDaEnturmacao(aluno, periodoLetivoNome),
    justificativa: motivo || observacoes || 'Remanejamento pela secretaria.',
  });
  if (!syncRem.success) return { success: false, error: syncRem.error };

  const enturmacaoId = `rem-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
  const nowStr = new Date().toISOString();
  const dateToday = nowStr.split('T')[0];

  // 1. Encerrar enturmação anterior como 'Remanejado'
  const localEnturmacoes = getLocal<EnturmacaoRecord[]>(STORAGE_KEYS.ENTURMACOES, []);
  localEnturmacoes.forEach((e) => {
    if (e.alunoId === aluno.id && e.situacao === 'Ativa') {
      e.situacao = 'Remanejado';
      e.dataEncerramento = dateToday;
      e.atualizadoEm = nowStr;
    }
  });

  const record: EnturmacaoRecord = {
    id: enturmacaoId,
    alunoId: aluno.id,
    alunoNome: aluno.nomeCompleto,
    alunoSimade: aluno.codigoSimade,
    alunoCpf: aluno.documentos?.cpf,
    matriculaId: aluno.matricula?.anoLetivo ? `mat-${aluno.id}` : undefined,
    escolaId: escolaId,
    periodoLetivoId: periodoLetivoId,
    periodoLetivoNome: periodoLetivoNome || '2026 - Anual (Trimestral)',
    turmaId: turmaDestino.id,
    turmaNome: turmaDestino.nome,
    turmaOrigemId: turmaOrigem.id,
    turmaOrigemNome: turmaOrigem.nome,
    turmaDestinoId: turmaDestino.id,
    turmaDestinoNome: turmaDestino.nome,
    tipoMovimentacao: 'REMANEJAMENTO',
    situacao: 'Ativa',
    dataEnturmacao: dateToday,
    motivo: motivo,
    observacoes: observacoes || `Remanejado da turma ${turmaOrigem.nome} para ${turmaDestino.nome}.`,
    usuarioResponsavel: usuario || 'Secretaria (SIGEA+)',
    criadoEm: nowStr,
    atualizadoEm: nowStr,
  };

  const auditLog: EnturmacaoAuditLog = {
    id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
    enturmacaoId: enturmacaoId,
    alunoId: aluno.id,
    alunoNome: aluno.nomeCompleto,
    matriculaId: record.matriculaId,
    escolaId: escolaId,
    periodoLetivoId: periodoLetivoId,
    periodoLetivoNome: periodoLetivoNome,
    turmaOrigemId: turmaOrigem.id,
    turmaOrigemNome: turmaOrigem.nome,
    turmaDestinoId: turmaDestino.id,
    turmaDestinoNome: turmaDestino.nome,
    tipoMovimentacao: 'REMANEJAMENTO',
    motivo: motivo,
    observacoes: record.observacoes,
    usuarioResponsavel: usuario,
    dataMovimentacao: nowStr,
    criadoEm: nowStr,
  };

  localEnturmacoes.unshift(record);
  setLocal(STORAGE_KEYS.ENTURMACOES, localEnturmacoes);

  const localHistory = getLocal<EnturmacaoAuditLog[]>(STORAGE_KEYS.HISTORICO, []);
  localHistory.unshift(auditLog);
  setLocal(STORAGE_KEYS.HISTORICO, localHistory);

  // 2. Atualizar objeto de aluno e suas informações de turma sem apagar notas ou histórico
  const updatedStudent: Student = {
    ...aluno,
    remanejado: true,
    matricula: {
      ...(aluno.matricula || {
        anoLetivo: '2026',
        etapaModalidade: turmaDestino.etapa || 'Ensino Fundamental',
        anoSeriePretendida: turmaDestino.etapa || '5º Ano',
        turnoPreferencial: (turmaDestino.turno as any) || 'Matutino',
        situacaoMatricula: 'Ativa',
      }),
      turmaId: turmaDestino.id,
      turma: turmaDestino.nome,
      situacaoMatricula: 'Ativa',
    },
  };

  if (params.onSaveStudentCallback) {
    await params.onSaveStudentCallback(updatedStudent);
  }

  // 3. Persistência Supabase
  const client = getSupabaseClient();
  if (client) {
    try {
      // Atualizar registros anteriores para Remanejado
      await client.from('enturmacoes')
        .update({ situacao: 'Remanejado', data_encerramento: dateToday })
        .eq('aluno_id', aluno.id)
        .eq('situacao', 'Ativa');

      // Inserir nova enturmação
      await upsertWithColumnFallback(client, 'enturmacoes', {
        id: record.id,
        aluno_id: record.alunoId,
        aluno_nome: record.alunoNome,
        aluno_simade: record.alunoSimade,
        matricula_id: record.matriculaId,
        escola_id: record.escolaId,
        periodo_letivo_id: record.periodoLetivoId,
        turma_id: record.turmaId,
        turma_nome: record.turmaNome,
        turma_origem_id: record.turmaOrigemId,
        turma_origem_nome: record.turmaOrigemNome,
        turma_destino_id: record.turmaDestinoId,
        turma_destino_nome: record.turmaDestinoNome,
        tipo_movimentacao: record.tipoMovimentacao,
        situacao: record.situacao,
        data_enturmacao: record.dataEnturmacao,
        motivo: record.motivo,
        usuario_responsavel: record.usuarioResponsavel,
        observacoes: record.observacoes,
      });

      // Registrar auditoria
      await upsertWithColumnFallback(client, 'enturmacao_historico', {
        id: auditLog.id,
        enturmacao_id: auditLog.enturmacaoId,
        aluno_id: auditLog.alunoId,
        aluno_nome: auditLog.alunoNome,
        matricula_id: auditLog.matriculaId,
        escola_id: auditLog.escolaId,
        periodo_letivo_id: auditLog.periodoLetivoId,
        periodo_letivo_nome: auditLog.periodoLetivoNome,
        turma_origem_id: auditLog.turmaOrigemId,
        turma_origem_nome: auditLog.turmaOrigemNome,
        turma_destino_id: auditLog.turmaDestinoId,
        turma_destino_nome: auditLog.turmaDestinoNome,
        tipo_movimentacao: auditLog.tipoMovimentacao,
        motivo: auditLog.motivo,
        observacoes: auditLog.observacoes,
        usuario_responsavel: auditLog.usuarioResponsavel,
        data_movimentacao: auditLog.dataMovimentacao,
      });

      // Atualizar alunos.turma_id e campo remanejado
      await client.from('alunos').update({
        turma_id: turmaDestino.id,
        matricula: updatedStudent.matricula,
        remanejado: true,
      }).eq('id', aluno.id);

      // Remover aluno da turmaOrigem e adicionar na turmaDestino
      if (turmaOrigem.id) {
        const { data: origemData } = await client.from('turmas').select('alunos_ids').eq('id', turmaOrigem.id).maybeSingle();
        if (origemData && Array.isArray(origemData.alunos_ids)) {
          const filtered = origemData.alunos_ids.filter((id: string) => id !== aluno.id);
          await client.from('turmas').update({ alunos_ids: filtered }).eq('id', turmaOrigem.id);
        }
      }

      const destAlunosIds = Array.isArray(turmaDestino.alunosIds) ? [...turmaDestino.alunosIds] : [];
      if (!destAlunosIds.includes(aluno.id)) {
        destAlunosIds.push(aluno.id);
        await client.from('turmas').update({ alunos_ids: destAlunosIds }).eq('id', turmaDestino.id);
      }
    } catch (e) {
      console.warn('Erro ao persisitir remanejamento no Supabase:', e);
    }
  }

  return { success: true, data: record, error: null };
}

/**
  * 3. CANCELAR ENTURMAÇÃO (Sem apagar registro físico do banco)
  */
export async function cancelarEnturmacao(params: {
  aluno: Student;
  enturmacaoId?: string;
  escolaId: string;
  periodoLetivoId?: string;
  motivo: string;
  observacoes?: string;
  usuario: string;
  onSaveStudentCallback?: (stud: Student) => Promise<void>;
}): Promise<{ success: boolean; error: string | null }> {
  const { aluno, enturmacaoId, escolaId, periodoLetivoId, motivo, observacoes, usuario } = params;

  if (!motivo || !motivo.trim()) {
    return { success: false, error: 'É obrigatório informar o motivo do cancelamento.' };
  }

  const nowStr = new Date().toISOString();
  const dateToday = nowStr.split('T')[0];

  const localEnturmacoes = getLocal<EnturmacaoRecord[]>(STORAGE_KEYS.ENTURMACOES, []);
  let targetRecord: EnturmacaoRecord | undefined;

  localEnturmacoes.forEach((e) => {
    if ((enturmacaoId && e.id === enturmacaoId) || (e.alunoId === aluno.id && e.situacao === 'Ativa')) {
      e.situacao = 'Cancelada';
      e.dataEncerramento = dateToday;
      e.motivo = motivo;
      e.atualizadoEm = nowStr;
      targetRecord = e;
    }
  });

  const turmaCanceladaNome = targetRecord?.turmaNome || aluno.matricula?.turma || 'Turma Anterior';
  const turmaCanceladaId = targetRecord?.turmaId || aluno.matricula?.turmaId;

  const auditLog: EnturmacaoAuditLog = {
    id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
    enturmacaoId: targetRecord?.id || `can-${Date.now()}`,
    alunoId: aluno.id,
    alunoNome: aluno.nomeCompleto,
    matriculaId: aluno.matricula?.anoLetivo ? `mat-${aluno.id}` : undefined,
    escolaId: escolaId,
    periodoLetivoId: periodoLetivoId || '',
    turmaOrigemId: turmaCanceladaId,
    turmaOrigemNome: turmaCanceladaNome,
    tipoMovimentacao: 'CANCELAMENTO',
    motivo: motivo,
    observacoes: observacoes || `Cancelamento de enturmação efetuado. Motivo: ${motivo}`,
    usuarioResponsavel: usuario || 'Secretaria (SIGEA+)',
    dataMovimentacao: nowStr,
    criadoEm: nowStr,
  };

  setLocal(STORAGE_KEYS.ENTURMACOES, localEnturmacoes);

  const localHistory = getLocal<EnturmacaoAuditLog[]>(STORAGE_KEYS.HISTORICO, []);
  localHistory.unshift(auditLog);
  setLocal(STORAGE_KEYS.HISTORICO, localHistory);

  // 2. Atualizar aluno para retirar a turma mantendo histórico
  const updatedStudent: Student = {
    ...aluno,
    matricula: {
      ...(aluno.matricula || {
        anoLetivo: '2026',
        etapaModalidade: 'Ensino Fundamental',
        anoSeriePretendida: '5º Ano',
        turnoPreferencial: 'Matutino',
      }),
      turmaId: undefined,
      turma: undefined,
      situacaoMatricula: 'Ativa', // Matrícula continua ativa na escola, mas sem turma
    },
  };

  if (params.onSaveStudentCallback) {
    await params.onSaveStudentCallback(updatedStudent);
  }

  // 3. Supabase Sync
  const client = getSupabaseClient();
  if (client) {
    try {
      if (targetRecord) {
        await client.from('enturmacoes')
          .update({
            situacao: 'Cancelada',
            data_encerramento: dateToday,
            motivo: motivo,
            observacoes: auditLog.observacoes,
          })
          .eq('id', targetRecord.id);
      } else {
        await client.from('enturmacoes')
          .update({
            situacao: 'Cancelada',
            data_encerramento: dateToday,
            motivo: motivo,
          })
          .eq('aluno_id', aluno.id)
          .eq('situacao', 'Ativa');
      }

      await upsertWithColumnFallback(client, 'enturmacao_historico', {
        id: auditLog.id,
        enturmacao_id: auditLog.enturmacaoId,
        aluno_id: auditLog.alunoId,
        aluno_nome: auditLog.alunoNome,
        matricula_id: auditLog.matriculaId,
        escola_id: auditLog.escolaId,
        periodo_letivo_id: auditLog.periodoLetivoId,
        turma_origem_id: auditLog.turmaOrigemId,
        turma_origem_nome: auditLog.turmaOrigemNome,
        tipo_movimentacao: 'CANCELAMENTO',
        motivo: auditLog.motivo,
        observacoes: auditLog.observacoes,
        usuario_responsavel: auditLog.usuarioResponsavel,
        data_movimentacao: auditLog.dataMovimentacao,
      });

      await client.from('alunos').update({
        turma_id: null,
        matricula: updatedStudent.matricula,
      }).eq('id', aluno.id);

      if (turmaCanceladaId) {
        const { data: tData } = await client.from('turmas').select('alunos_ids').eq('id', turmaCanceladaId).maybeSingle();
        if (tData && Array.isArray(tData.alunos_ids)) {
          const filtered = tData.alunos_ids.filter((id: string) => id !== aluno.id);
          await client.from('turmas').update({ alunos_ids: filtered }).eq('id', turmaCanceladaId);
        }
      }
    } catch (e) {
      console.warn('Erro Supabase no cancelamento de enturmação:', e);
    }
  }

  return { success: true, error: null };
}

/**
  * 4. ENTURMAÇÃO EM LOTE (Enturmar múltiplos alunos selecionados)
  */
export async function enturmarAlunosLote(params: {
  alunos: Student[];
  turma: Turma;
  escolaId: string;
  periodoLetivoId: string;
  periodoLetivoNome?: string;
  usuario: string;
  observacoes?: string;
  onSaveStudentCallback?: (stud: Student) => Promise<void>;
}): Promise<{ successCount: number; errors: string[] }> {
  const { alunos, turma, escolaId, periodoLetivoId, periodoLetivoNome, usuario, observacoes } = params;
  let successCount = 0;
  const errors: string[] = [];

  for (const aluno of alunos) {
    const res = await enturmarAluno({
      aluno,
      turma,
      escolaId,
      periodoLetivoId,
      periodoLetivoNome,
      usuario,
      observacoes: observacoes || `Enturmação em lote realizada para a turma ${turma.nome}`,
      onSaveStudentCallback: params.onSaveStudentCallback,
    });

    if (res.success) {
      successCount++;
    } else {
      errors.push(`${aluno.nomeCompleto}: ${res.error}`);
    }
  }

  return { successCount, errors };
}
