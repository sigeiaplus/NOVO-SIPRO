import { getSupabaseClient } from './supabase';
import { comCacheCarga } from './cacheCarga';

/**
 * Estudantes com matrícula encerrada no ano letivo selecionado.
 *
 * Fonte única: a matrícula do ano (public.matriculas.situacao), lida
 * pela função do banco alunos_encerrados_ano. Nenhuma tela lê mais
 * encerramento de outro ano nem marca global do estudante: renovou,
 * a matrícula nova nasce Ativa e o selo ENCERRADO fica no ano dele.
 * O ano letivo é obrigatório de propósito, para a próxima tela não
 * repetir o defeito de pintar encerrado herdado.
 */
export async function fetchAlunosEncerradosComErro(
  escolaId: string,
  anoLetivo: number,
  opcoes?: { forcar?: boolean },
): Promise<{ data: Set<string>; error: string | null }> {
  if (!escolaId || !anoLetivo) return { data: new Set(), error: 'Sistema indisponível no momento. Tente novamente.' };
  return comCacheCarga(
    `encerrados:${escolaId}:${anoLetivo}`, 30_000,
    () => buscarAlunosEncerrados(escolaId, anoLetivo),
    opcoes?.forcar,
  );
}

async function buscarAlunosEncerrados(
  escolaId: string,
  anoLetivo: number,
): Promise<{ data: Set<string>; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !escolaId || !anoLetivo) return { data: new Set(), error: 'Sistema indisponível no momento. Tente novamente.' };
  const { data, error } = await client.rpc('alunos_encerrados_ano', {
    p_escola_id: escolaId,
    p_ano_letivo: anoLetivo,
  });
  if (error || !data) return { data: new Set(), error: 'Erro ao carregar os alunos encerrados. Tente novamente.' };
  return { data: new Set((data as any[]).map((r) => String(r.aluno_id)).filter(Boolean)), error: null };
}

export async function fetchAlunosEncerrados(escolaId: string, anoLetivo: number): Promise<Set<string>> {
  const { data } = await fetchAlunosEncerradosComErro(escolaId, anoLetivo);
  return data;
}

/** Encerrados de uma turma, pela matrícula naquela turma (bloquear nota/frequência). */
export async function fetchAlunosEncerradosDaTurma(turmaId: string): Promise<Set<string>> {
  const client = getSupabaseClient();
  if (!client || !turmaId) return new Set();
  const { data, error } = await client.rpc('alunos_encerrados_turma', { p_turma_id: turmaId });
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
  const conjuntos = await Promise.all(turmaIds.map((turmaId) => fetchAlunosEncerradosDaTurma(turmaId)));
  const encerrados = new Set<string>();
  for (const conjunto of conjuntos) for (const alunoId of conjunto) encerrados.add(alunoId);
  return encerrados;
}
