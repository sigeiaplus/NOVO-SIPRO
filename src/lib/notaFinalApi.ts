// notaFinalApi.ts
//
// NOTA FINAL no contrato real do SIDED+ (avaliacoes.js):
//
// Criação da avaliação (POST em `avaliacoes`), campos reais:
//   nome              = "__NOTA_FINAL__Nota Final"
//   pontos            = 1
//   trimestre         = ordem/valor da divisão
//   tipo              = "normal"   (a nota final NÃO usa tipo "confirmar_nota")
//   turma_id, turma_disciplina_id, professor_id
//   disciplina        = NOME da disciplina (texto), quando houver
//   observacoes       = null
//   divisao_id        = só quando a coluna existe
// Não existe (e não é enviado) `titulo`; a avaliação é identificada pelo
// prefixo "__NOTA_FINAL__" em `nome`.
//
// Lançamento:
//   notas              → (avaliacao_id, aluno_id): nota = soma da divisão,
//                        recuperacao_paralela = nota final, nao_realizado = false
//   notas_confirmadas  → chave (aluno_id, trimestre, turma_disciplina_id):
//                        nota_final, soma_original, professor_id, justificativa,
//                        updated_at e divisao_id (quando a coluna existe)
//
// Nenhuma tabela ou coluna é criada aqui. Se o banco recusar uma coluna
// opcional, essa coluna é retirada do payload e a gravação é repetida.

import { getSupabaseClient, isSupabaseReady } from './supabase';

export const NOTA_FINAL_PREFIX = '__NOTA_FINAL__';
export const NOTA_FINAL_NOME = `${NOTA_FINAL_PREFIX}Nota Final`;

export interface ItemNotaFinal {
  alunoId: string;
  turmaDisciplinaId: string;
  /** Nome da disciplina, gravado em `avaliacoes.disciplina` (texto). */
  disciplinaNome?: string | null;
  professorId?: string | null;
  /** Total do aluno na divisão (soma das avaliações). */
  total: number;
}

export interface ResultadoNotaFinal {
  success: boolean;
  error: string | null;
  avaliacoes: number;
  notas: number;
  confirmadas: number;
}

const falhaNotaFinal = (error: string): ResultadoNotaFinal => ({
  success: false,
  error,
  avaliacoes: 0,
  notas: 0,
  confirmadas: 0,
});

/** Coluna citada pelo erro do PostgREST/Supabase, quando houver. */
function colunaCitada(message: string): string | null {
  const m = /['"`]([a-zA-Z0-9_]+)['"`]\s+column/i.exec(String(message || ''));
  if (m) return m[1];
  const m2 = /column\s+['"`]?([a-zA-Z0-9_]+)/i.exec(String(message || ''));
  return m2 ? m2[1] : null;
}

/**
 * Insere em `avaliacoes` com as colunas reais do SIDED+. Se o banco não tiver
 * uma coluna opcional, retira essa coluna e tenta de novo (sem `titulo`).
 */
async function inserirAvaliacaoNotaFinal(
  payloadInicial: Record<string, any>
): Promise<{ id: string | null; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { id: null, error: 'Supabase não está configurado.' };

  const payload = { ...payloadInicial };
  let ultimoErro = '';

  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const { data, error } = await client.from('avaliacoes').insert(payload).select('id');
    if (!error) {
      const id = (data ?? [])[0]?.id != null ? String((data ?? [])[0].id) : null;
      return { id, error: null };
    }
    ultimoErro = error.message;
    const coluna = colunaCitada(error.message);
    if (coluna && coluna in payload) {
      delete payload[coluna];
      continue;
    }
    break;
  }

  return { id: null, error: ultimoErro };
}

/**
 * Lança/atualiza a NOTA FINAL de uma divisão.
 *
 * Reutiliza a avaliação NOTA FINAL existente da mesma turma/disciplina/divisão
 * (uma só por turma_disciplina + trimestre) e atualiza as notas. Não cria
 * tabela nova e não duplica a avaliação.
 */
export async function lancarNotaFinal(params: {
  turmaId: string;
  divisao: { id: string; ordem: number };
  itens: ItemNotaFinal[];
}): Promise<ResultadoNotaFinal> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return falhaNotaFinal('Supabase não está configurado.');
  if (!params.turmaId) return falhaNotaFinal('Informe a turma.');
  if (!params.divisao?.id) return falhaNotaFinal('Selecione a divisão.');
  if (params.itens.length === 0) {
    return falhaNotaFinal('Nenhum total de aluno foi lançado nesta divisão. Confirme as notas antes.');
  }

  const trimestre = Number(params.divisao.ordem);
  if (!Number.isFinite(trimestre)) return falhaNotaFinal('A divisão não tem ordem válida.');

  const grupos = new Map<string, ItemNotaFinal[]>();
  params.itens.forEach((item) => {
    if (!item.alunoId || !item.turmaDisciplinaId) return;
    const lista = grupos.get(item.turmaDisciplinaId) ?? [];
    lista.push(item);
    grupos.set(item.turmaDisciplinaId, lista);
  });

  let avaliacoes = 0;
  let notas = 0;
  let confirmadas = 0;

  try {
    for (const [tdId, alunos] of grupos) {
      // Professor obrigatório no padrão do SIDED+.
      let professorId = alunos.find((a) => a.professorId)?.professorId ?? null;
      if (!professorId) {
        const { data: td } = await client
          .from('turma_disciplinas')
          .select('professor_id')
          .eq('id', tdId)
          .maybeSingle();
        professorId = td?.professor_id ?? null;
      }

      // 1. Reutiliza a avaliação NOTA FINAL da turma/disciplina/divisão.
      const { data: avais, error: avError } = await client
        .from('avaliacoes')
        .select('id,nome,trimestre')
        .eq('turma_disciplina_id', tdId)
        .eq('trimestre', trimestre);
      if (avError) return falhaNotaFinal(`Erro ao consultar a avaliação NOTA FINAL: ${avError.message}`);

      let avaliacaoId =
        (avais ?? []).find((a: any) => String(a.nome ?? '').startsWith(NOTA_FINAL_PREFIX))?.id ?? '';

      if (!avaliacaoId) {
        const disciplinaNome = alunos.find((a) => a.disciplinaNome)?.disciplinaNome ?? null;
        const payload: Record<string, any> = {
          nome: NOTA_FINAL_NOME,
          pontos: 1,
          trimestre,
          tipo: 'normal',
          turma_id: params.turmaId,
          turma_disciplina_id: tdId,
          professor_id: professorId,
          observacoes: null,
          divisao_id: params.divisao.id,
        };
        if (disciplinaNome) payload.disciplina = disciplinaNome;

        const criada = await inserirAvaliacaoNotaFinal(payload);
        if (criada.error || !criada.id) {
          return falhaNotaFinal(
            `Erro ao criar a avaliação NOTA FINAL: ${criada.error || 'o banco não devolveu o id.'}`
          );
        }
        avaliacaoId = criada.id;
        avaliacoes += 1;
      }

      // 2. `notas`: soma do aluno na divisão + nota final em recuperacao_paralela.
      const notasRows = alunos.map((item) => ({
        avaliacao_id: avaliacaoId,
        aluno_id: item.alunoId,
        nota: item.total,
        recuperacao_paralela: item.total,
        nao_realizado: false,
      }));

      let resNotas = await client
        .from('notas')
        .upsert(notasRows, { onConflict: 'avaliacao_id,aluno_id' });
      if (resNotas.error && colunaCitada(resNotas.error.message) === 'recuperacao_paralela') {
        resNotas = await client.from('notas').upsert(
          notasRows.map(({ recuperacao_paralela, ...rest }) => rest),
          { onConflict: 'avaliacao_id,aluno_id' }
        );
      }
      if (resNotas.error) {
        return falhaNotaFinal(`Erro ao gravar a nota final em "notas": ${resNotas.error.message}`);
      }
      notas += notasRows.length;

      // 3. `notas_confirmadas`: consolidação oficial lida pelo SIDED+.
      const confirmadasRows = alunos.map((item) => ({
        turma_id: params.turmaId,
        turma_disciplina_id: tdId,
        aluno_id: item.alunoId,
        professor_id: item.professorId ?? professorId ?? null,
        trimestre,
        nota_final: item.total,
        soma_original: item.total,
        justificativa: 'Lançado via Nota Final',
        updated_at: new Date().toISOString(),
        divisao_id: params.divisao.id,
      }));

      let resConf = await client
        .from('notas_confirmadas')
        .upsert(confirmadasRows, { onConflict: 'aluno_id,trimestre,turma_disciplina_id' });
      if (resConf.error && colunaCitada(resConf.error.message) === 'divisao_id') {
        resConf = await client.from('notas_confirmadas').upsert(
          confirmadasRows.map(({ divisao_id, ...rest }) => rest),
          { onConflict: 'aluno_id,trimestre,turma_disciplina_id' }
        );
      }
      if (resConf.error) {
        return falhaNotaFinal(`Erro ao gravar em "notas_confirmadas": ${resConf.error.message}`);
      }
      confirmadas += confirmadasRows.length;
    }

    return { success: true, error: null, avaliacoes, notas, confirmadas };
  } catch (e: any) {
    return falhaNotaFinal(e?.message || 'Falha ao lançar a NOTA FINAL.');
  }
}
