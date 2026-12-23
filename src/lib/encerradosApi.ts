import { getSupabaseClient } from './supabase';

/** Alunos com matrícula encerrada (encerramento do ano letivo) na escola.
 *  Fonte: encerramentos_ano_letivo. Quem está aqui mostra tag ENCERRADO,
 *  nunca Ativo. */
export async function fetchAlunosEncerrados(escolaId: string): Promise<Set<string>> {
  const client = getSupabaseClient();
  if (!client || !escolaId) return new Set();
  const { data, error } = await client
    .from('encerramentos_ano_letivo')
    .select('aluno_id')
    .eq('escola_id', escolaId);
  if (error || !data) return new Set();
  return new Set((data as any[]).map((r) => String(r.aluno_id)).filter(Boolean));
}
