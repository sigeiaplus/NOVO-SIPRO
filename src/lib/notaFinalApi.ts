// notaFinalApi.ts
//
// NOTA FINAL no contrato real do SIDED+ (avaliacoes.js):
//   - A avaliação de nota final é uma linha em `avaliacoes` com
//     `nome` iniciado por "__NOTA_FINAL__" e `tipo = 'confirmar_nota'`,
//     `pontos = 1`, `trimestre` = ordem da divisão.
//   - O valor lançado fica em `notas` com a chave (avaliacao_id, aluno_id):
//     `nota` = soma do aluno na divisão e `recuperacao_paralela` = nota final.
//   - A consolidação para o relatório fica em `notas_confirmadas`, com chave
//     (aluno_id, trimestre, turma_disciplina_id): `nota_final`,
//     `soma_original`, `justificativa`, `professor_id` e `divisao_id` (quando a
//     coluna existir).
//
// Nenhuma tabela nova é criada aqui. Quando a base não tem alguma coluna, a
// gravação usa o conjunto mínimo aceito e devolve a mensagem do banco.

import { getSupabaseClient, isSupabaseReady } from './supabase';

export const NOTA_FINAL_PREFIX = '__NOTA_FINAL__';

export interface ItemNotaFinal {
  alunoId: string;
  turmaDisciplinaId: string;
  disciplinaId?: string | null;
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

function novoIdUuid(): string {
  const c = (globalThis as any).crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function colunaAusente(message: string, coluna: string): boolean {
  const m = String(message || '').toLowerCase();
  return m.includes(coluna.toLowerCase()) && (m.includes('column') || m.includes('coluna'));
}

/**
 * Lança/atualiza a NOTA FINAL de uma divisão.
 *
 * Reutiliza a avaliação NOTA FINAL existente da mesma turma/disciplina/divisão.
 * Não cria outra tabela e não duplica a avaliação.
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

  const trimestre = String(params.divisao.ordem);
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
      // 1. Avaliação NOTA FINAL: reutiliza a existente da turma/disciplina/divisão.
      const { data: avais, error: avError } = await client
        .from('avaliacoes')
        .select('id,nome,turma_disciplina_id,trimestre')
        .eq('turma_disciplina_id', tdId)
        .eq('trimestre', trimestre);
      if (avError) return falhaNotaFinal(`Erro ao consultar a avaliação NOTA FINAL: ${avError.message}`);

      let avaliacaoId =
        (avais ?? []).find((a: any) => String(a.nome ?? '').startsWith(NOTA_FINAL_PREFIX))?.id ??
        (avais ?? []).find((a: any) => String(a.nome ?? '').toLowerCase().includes('nota final'))?.id ??
        '';

      if (!avaliacaoId) {
        const disciplinaId = alunos.find((a) => a.disciplinaId)?.disciplinaId ?? null;
        const completo = {
          id: novoIdUuid(),
          turma_disciplina_id: tdId,
          trimestre,
          nome: `${NOTA_FINAL_PREFIX}Nota Final`,
          titulo: 'Nota Final',
          tipo: 'confirmar_nota',
          pontos: 1,
          turma_id: params.turmaId,
          ...(disciplinaId ? { disciplina: disciplinaId } : {}),
        };

        let { error } = await client.from('avaliacoes').insert(completo);
        if (error) {
          // Base sem alguma coluna usada pelo SIDED+: grava o mínimo do contrato
          // local e devolve o motivo no erro apenas se nem isso funcionar.
          const { error: erroMinimo } = await client.from('avaliacoes').insert({
            id: completo.id,
            turma_disciplina_id: tdId,
            trimestre,
            titulo: 'Nota Final',
            pontos: 1,
          });
          if (erroMinimo) {
            return falhaNotaFinal(
              `Erro ao criar a avaliação NOTA FINAL: ${erroMinimo.message} ` +
                '(a base precisa das colunas nome/tipo usadas pelo SIDED+).'
            );
          }
          error = null;
        }
        avaliacaoId = completo.id;
        avaliacoes += 1;
      }

      // 2. `notas`: soma do aluno na divisão + nota final confirmada.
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
      if (resNotas.error && colunaAusente(resNotas.error.message, 'recuperacao_paralela')) {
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
      const professorId =
        alunos.find((a) => a.professorId)?.professorId ??
        (await client
          .from('turma_disciplinas')
          .select('professor_id')
          .eq('id', tdId)
          .maybeSingle()
        ).data?.professor_id ??
        null;

      const confirmadasRows = alunos.map((item) => ({
        turma_id: params.turmaId,
        turma_disciplina_id: tdId,
        aluno_id: item.alunoId,
        professor_id: item.professorId ?? professorId ?? null,
        trimestre,
        nota_final: item.total,
        soma_original: item.total,
        justificativa: 'Lançado via Nota Final (SIPRO)',
        updated_at: new Date().toISOString(),
        divisao_id: params.divisao.id,
      }));

      let resConf = await client
        .from('notas_confirmadas')
        .upsert(confirmadasRows, { onConflict: 'aluno_id,trimestre,turma_disciplina_id' });
      if (resConf.error && colunaAusente(resConf.error.message, 'divisao_id')) {
        resConf = await client.from('notas_confirmadas').upsert(
          confirmadasRows.map(({ divisao_id, ...rest }) => rest),
          { onConflict: 'aluno_id,trimestre,turma_disciplina_id' }
        );
      }
      if (resConf.error) {
        return falhaNotaFinal(
          `Erro ao gravar em "notas_confirmadas": ${resConf.error.message}`
        );
      }
      confirmadas += confirmadasRows.length;
    }

    return { success: true, error: null, avaliacoes, notas, confirmadas };
  } catch (e: any) {
    return falhaNotaFinal(e?.message || 'Falha ao lançar a NOTA FINAL.');
  }
}
