import { EnturmacaoRecord, EnturmacaoAuditLog } from '../types/enturmacao';
import { Student } from '../types/student';
import { Turma } from '../types/avaliacao';
import { getSupabaseClient, isSupabaseReady } from './supabase';
import { saveMatricula, fetchHistoricoMatriculas } from './matriculasApi';
import { anoLetivoSelecionado } from './anoLetivoFiltro';
import { limparMensagemTecnica } from './mensagemLimpa';
import { comCacheCarga, invalidarCacheCarga } from './cacheCarga';

// Fonte única: matrícula + histórico da matrícula. Nada de tabela
// paralela de enturmação, localStorage, alunos_ids ou JSON do aluno.
async function dados(escolaId: string, forcar = false, anoInformado?: number) {
  const anoChave = anoInformado || anoLetivoSelecionado(escolaId) || 0;
  return comCacheCarga(
    `enturmacao:${escolaId}:${anoChave}`, 30_000,
    () => buscarDados(escolaId, anoChave),
    forcar,
  );
}

async function buscarDados(escolaId: string, anoInformado?: number) {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { matriculas: [] as any[], error: 'Sistema indisponível.' };
  const anoLetivo = anoInformado || anoLetivoSelecionado(escolaId) || 0;
  const { data, error } = await client.functions.invoke('admin-matriculas', {
    body: { acao: 'enturmacao-dados', escolaId, anoLetivo },
  });
  if (error || data?.erro) {
    let msg = String(data?.erro || (error as any)?.message || '');
    try { const c = await (error as any)?.context?.json?.(); if (c?.erro) msg = String(c.erro); } catch {}
    return { matriculas: [] as any[], error: limparMensagemTecnica(msg) || 'Erro ao carregar enturmação.' };
  }
  return { matriculas: (data?.matriculas ?? []) as any[], error: null };
}
export async function fetchEnturmacoes(escolaId?: string, _p?: string, turmaId?: string, opcoes?: { forcar?: boolean; anoLetivo?: number }): Promise<{ data: EnturmacaoRecord[]; error: string | null }> {
  if (!escolaId) return { data: [], error: null };
  const { matriculas, error } = await dados(escolaId, opcoes?.forcar, opcoes?.anoLetivo);
  if (error) return { data: [], error };
  // Enturmados do ano incluem Concluída (ano encerrado): a turma continua
  // mostrando quem foi enturmado nela. Sem enturmação segue só pré-enturmação
  // Ativa/Pendente sem turma, filtrada na tela.
  const records = matriculas.filter((m) => ['Ativa', 'Pendente', 'Concluída'].includes(m.situacao))
    .filter((m) => !turmaId || turmaId === 'TODOS' || m.turmaId === turmaId)
    .map((m) => ({
      id: m.id, alunoId: m.alunoId, alunoNome: m.alunoNome,
      alunoSimade: m.alunoSimade && !String(m.alunoSimade).startsWith('{') ? m.alunoSimade : '',
      alunoCpf: m.alunoCpf, matriculaId: m.id, escolaId,
      periodoLetivoId: String(m.anoLetivo), periodoLetivoNome: String(m.anoLetivo),
      turmaId: m.turmaId || '', turmaNome: m.turmaNome || '',
      turmaDestinoId: m.turmaId || '', turmaDestinoNome: m.turmaNome || '',
      tipoMovimentacao: 'ENTURMACAO' as const,
      situacao: (m.situacao === 'Concluída' ? 'Encerrada' : 'Ativa') as const,
      situacaoMatricula: m.situacao,
      dataEnturmacao: m.dataMatricula || '', usuarioResponsavel: '',
      observacoes: m.observacoes || '', criadoEm: m.criadoEm, atualizadoEm: m.atualizadoEm,
      etapaEnsino: m.etapaEnsino || m.serie || '', etapaAgregada: m.etapaAgregada || '',
      tipoEnsino: m.tipoEnsino || '', turno: m.turno || '',
      // Tag Remanejado mora na matrícula do ano: só aparece se o
      // remanejamento aconteceu nesta matrícula. Renovação cria
      // matrícula nova zerada, sem tag herdada (Henrique, 2027-01-02).
      remanejado: (m.historico ?? []).some((h: any) => h?.acao === 'remanejamento'),
    } as EnturmacaoRecord));
  return { data: records, error };
}
export async function fetchEnturmacaoHistory(alunoId?: string, escolaId?: string): Promise<{ data: EnturmacaoAuditLog[]; error: string | null }> {
  if (!escolaId) return { data: [], error: null };
  const { matriculas, error } = await dados(escolaId);
  if (error) return { data: [], error };
  const logs: EnturmacaoAuditLog[] = [];
  for (const m of matriculas.filter((x) => !alunoId || x.alunoId === alunoId)) {
    for (const h of (m.historico ?? [])) logs.push({
      id: `${m.id}-${h.em || logs.length}`, enturmacaoId: m.id, alunoId: m.alunoId,
      alunoNome: m.alunoNome || '', matriculaId: m.id, escolaId,
      periodoLetivoId: String(m.anoLetivo), periodoLetivoNome: String(m.anoLetivo),
      turmaOrigemId: h.turma_origem_id || undefined, turmaDestinoId: h.turma_id || undefined,
      tipoMovimentacao: h.acao === 'remanejamento' ? 'REMANEJAMENTO' : 'ENTURMACAO',
      motivo: h.justificativa || undefined, observacoes: h.justificativa || undefined,
      usuarioResponsavel: h.autor || '', dataMovimentacao: h.em || m.atualizadoEm || '', criadoEm: h.em || m.atualizadoEm || '',
    });
  }
  logs.sort((a, b) => String(b.dataMovimentacao).localeCompare(String(a.dataMovimentacao)));
  return { data: logs, error };
}
const norm = (v?: string) => (v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export function validarEnturmacao(aluno: Student, turmaDestino: Turma, escolaId: string, _p?: string, current: EnturmacaoRecord[] = []) {
  if (turmaDestino.escolaId && turmaDestino.escolaId !== escolaId) return { valido: false, mensagem: 'Turma de outra escola.' };
  if (current.some((e) => e.alunoId === aluno.id && e.turmaId === turmaDestino.id)) return { valido: false, mensagem: 'Estudante já está nesta turma.' };
  const pre = current.find((e) => e.alunoId === aluno.id && ['Ativa', 'Pendente'].includes((e as any).situacaoMatricula || 'Ativa')) as any;
  if (!pre) return { valido: false, mensagem: 'Estudante sem pré-enturmação neste ano letivo. Faça a matrícula primeiro.' };
  const etapaTurma = (turmaDestino as any).etapaEnsino || turmaDestino.etapa || '';
  if (pre.etapaEnsino && etapaTurma && norm(pre.etapaEnsino) !== norm(etapaTurma) && !norm(etapaTurma).startsWith(norm(pre.etapaEnsino)))
    return { valido: false, mensagem: `Pré-enturmação é ${pre.etapaEnsino}; turma é ${etapaTurma}.` };
  // Turno divergente não bloqueia: ao enturmar, a matrícula herda
  // o turno da turma (Henrique, 2027-01-02).
  const capacidade = Number((turmaDestino as any).capacidade ?? (turmaDestino as any).numeroMaximoAlunos ?? (turmaDestino as any).limiteVagas ?? 0);
  const ocupadas = current.filter((e) => e.turmaId === turmaDestino.id).length;
  if (capacidade > 0 && ocupadas >= capacidade) return { valido: false, mensagem: `Turma sem vaga: ${ocupadas}/${capacidade}.` };
  return { valido: true };
}
export function validarRemanejamento(aluno: Student, turmaDestino: Turma, escolaId: string, p?: string) {
  return validarEnturmacao(aluno, turmaDestino, escolaId, p, []);
}
async function mover(aluno: Student, escolaId: string, turmaId: string, turmaNome: string, justificativa: string) {
  const ano = anoLetivoSelecionado(escolaId) || 0;
  if (!ano) return { success: false, error: 'Selecione o ano letivo no cabeçalho.' };
  const { data: existentes } = await fetchHistoricoMatriculas(escolaId, aluno.id);
  const atual = existentes.find((m) => Number(m.anoLetivo) === ano && ['Ativa', 'Pendente'].includes(m.situacao));
  if (!atual) return { success: false, error: 'Aluno sem pré-enturmação ativa/pendente neste ano letivo.' };
  const res = await saveMatricula({ ...atual, turmaId, turmaNome, situacao: atual.situacao, justificativa: justificativa.trim() }, escolaId, existentes);
  if (res.success) {
    invalidarCacheCarga(`enturmacao:${escolaId}`);
    invalidarCacheCarga('contagens-turmas:');
    invalidarCacheCarga('turmas:');
  }
  return { success: res.success, error: res.error };
}
export async function enturmarAluno(params: any) {
  const { data: atuais } = await fetchEnturmacoes(params.escolaId);
  const val = validarEnturmacao(params.aluno, params.turma, params.escolaId, params.periodoLetivoId, atuais);
  if (!val.valido) return { success: false, error: val.mensagem || 'Validação falhou.' };
  const r = await mover(params.aluno, params.escolaId, params.turma.id, params.turma.nome, params.observacoes || 'Enturmação pela secretaria.');
  return r.success ? { success: true, data: atuais.find((e) => e.alunoId === params.aluno.id), error: null } : { success: false, error: r.error };
}
export async function remanejarAluno(params: any) {
  if (!params.motivo?.trim()) return { success: false, error: 'Informe a justificativa do remanejamento.' };
  const { data: atuais } = await fetchEnturmacoes(params.escolaId);
  const val = validarEnturmacao(params.aluno, params.turmaDestino, params.escolaId, params.periodoLetivoId, atuais);
  if (!val.valido) return { success: false, error: val.mensagem || 'Remanejamento inválido.' };
  const r = await mover(params.aluno, params.escolaId, params.turmaDestino.id, params.turmaDestino.nome, params.motivo);
  return r.success ? { success: true, data: atuais.find((e) => e.alunoId === params.aluno.id), error: null } : { success: false, error: r.error };
}
export async function cancelarEnturmacao(params: any) {
  if (!params.motivo?.trim()) return { success: false, error: 'Informe o motivo do cancelamento da enturmação.' };
  const r = await mover(params.aluno, params.escolaId, '', '', params.motivo);
  return { success: r.success, error: r.error };
}
export async function enturmarAlunosLote(params: any) {
  // Antes cada estudante do lote buscava a enturmação inteira de
  // novo no servidor. Agora busca uma vez e valida todos nela,
  // contando quem já entrou no lote para a vaga continuar certa.
  const { data: atuais } = await fetchEnturmacoes(params.escolaId, undefined, undefined, { forcar: true });
  const registros = [...atuais];
  let successCount = 0; const errors: string[] = [];
  for (const aluno of params.alunos) {
    const val = validarEnturmacao(aluno, params.turma, params.escolaId, params.periodoLetivoId, registros);
    if (!val.valido) { errors.push(`${aluno.nomeCompleto}: ${val.mensagem || 'Validação falhou.'}`); continue; }
    const r = await mover(aluno, params.escolaId, params.turma.id, params.turma.nome, params.observacoes || 'Enturmação pela secretaria.');
    if (r.success) {
      successCount++;
      registros.push({ alunoId: aluno.id, turmaId: params.turma.id } as EnturmacaoRecord);
    } else {
      errors.push(`${aluno.nomeCompleto}: ${r.error}`);
    }
  }
  return { successCount, errors };
}
