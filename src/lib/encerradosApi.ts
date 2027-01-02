import { getSupabaseClient } from './supabase';
import { comCacheCarga } from './cacheCarga';

/** Alunos com matrícula encerrada (encerramento do ano letivo) na escola.
 *  Fonte: encerramentos_ano_letivo. Quem está aqui mostra tag ENCERRADO,
 *  nunca Ativo. */
export async function fetchAlunosEncerradosComErro(
  escolaId: string,
  opcoes?: { forcar?: boolean },
): Promise<{ data: Set<string>; error: string | null }> {
  if (!escolaId) return { data: new Set(), error: 'Sistema indisponível no momento. Tente novamente.' };
  return comCacheCarga(
    `encerrados:${escolaId}`, 30_000,
    () => buscarAlunosEncerrados(escolaId),
    opcoes?.forcar,
  );
}

async function buscarAlunosEncerrados(
  escolaId: string,
): Promise<{ data: Set<string>; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !escolaId) return { data: new Set(), error: 'Sistema indisponível no momento. Tente novamente.' };
  const { data, error } = await client
    .from('encerramentos_ano_letivo')
    .select('aluno_id')
    .eq('escola_id', escolaId);
  if (error || !data) return { data: new Set(), error: 'Erro ao carregar os alunos encerrados. Tente novamente.' };
  return { data: new Set((data as any[]).map((r) => String(r.aluno_id)).filter(Boolean)), error: null };
}

export async function fetchAlunosEncerrados(escolaId: string): Promise<Set<string>> {
  const { data } = await fetchAlunosEncerradosComErro(escolaId);
  return data;
}

/** Encerrados de uma turma (para bloquear nota/frequência). */
export async function fetchAlunosEncerradosDaTurma(turmaId: string): Promise<Set<string>> {
  const client = getSupabaseClient();
  if (!client || !turmaId) return new Set();
  const { data, error } = await client
    .from('encerramentos_ano_letivo')
    .select('aluno_id')
    .eq('turma_id', turmaId);
  if (error || !data) return new Set();
  return new Set((data as any[]).map((r) => String(r.aluno_id)).filter(Boolean));
}

/** Encerrados a partir de turma_disciplina(s): resolve a(s) turma(s). */
export async function fetchAlunosEncerradosDasTurmaDisciplinas(
  turmaDisciplinaIds: string[]
): Promise<Set<string>> {
  const client = getSupabaseClient();
  const ids = [...new Set((turmaDisciplinaIds || []).filter(Boolean).map(String))];
  if (!client || ids.length === 0) return new Set();
  const { data: tds, error } = await client
    .from('turma_disciplinas')
    .select('turma_id')
    .in('id', ids);
  if (error || !tds) return new Set();
  const turmaIds = [...new Set((tds as any[]).map((r) => String(r.turma_id)).filter(Boolean))];
  if (turmaIds.length === 0) return new Set();
  const { data, error: erroEnc } = await client
    .from('encerramentos_ano_letivo')
    .select('aluno_id')
    .in('turma_id', turmaIds);
  if (erroEnc || !data) return new Set();
  return new Set((data as any[]).map((r) => String(r.aluno_id)).filter(Boolean));
}
