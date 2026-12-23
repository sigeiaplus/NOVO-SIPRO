// recuperacoesApi.ts — Etapa 4 (SIREDE): consulta/histórico de recuperações
// e lançamento da recuperação final também pela secretaria, pelas mesmas
// regras do SIDEGE. Não recalcula nota oficial no cliente nem usa
// recuperacao_paralela. Recuperação final só pela flag
// recuperacao_final=true da divisão, nunca pelo nome.
// A tabela recuperacoes é fechada (RLS sem policy): a consulta passa pela
// Edge Function registrar-recuperacao-final (ação "consultar"), que valida
// sessão, papel e escola no servidor. Erro de consulta continua erro —
// nunca é tratado como "nenhuma pendente".
import { garantirSessaoAuth, getSupabaseClient, isSupabaseReady } from './supabase';

export interface Recuperacao {
  id: string; alunoId: string; turmaDisciplinaId: string; divisaoId: string | null;
  tipo: 'divisao' | 'anual'; notaOriginal: number | null; notaRecuperacao: number | null;
  notaConsiderada: number | null; origem: string; justificativa: string | null;
  situacao: string; criadoEm: string | null;
}

function mapear(r: any): Recuperacao {
  return {
    id: String(r.id), alunoId: String(r.aluno_id), turmaDisciplinaId: String(r.turma_disciplina_id ?? ''),
    divisaoId: r.divisao_id ?? null, tipo: r.tipo,
    notaOriginal: r.nota_original ?? null, notaRecuperacao: r.nota_recuperacao ?? null,
    notaConsiderada: r.nota_considerada ?? null, origem: r.origem,
    justificativa: r.justificativa ?? null, situacao: r.situacao, criadoEm: r.criado_em ?? null,
  };
}

async function consultar(body: Record<string, unknown>): Promise<{ data: Recuperacao[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: [], error: 'Sistema indisponível no momento. Tente novamente.' };
  const sessao = await garantirSessaoAuth();
  if (!sessao) {
    return { data: [], error: 'Sessão não estabelecida. Entre de novo pelo SIGEIA-AUTH e tente outra vez.' };
  }
  const { data, error } = await client.functions.invoke('registrar-recuperacao-final', {
    body: { acao: 'consultar', ...body },
  });
  if (error || !data?.ok) {
    let erroCorpo: string | null = data?.erro ?? null;
    if (!erroCorpo && error) {
      try {
        const corpo = await (error as any).context?.json?.();
        erroCorpo = corpo?.erro || corpo?.message || null;
      } catch {}
    }
    return { data: [], error: erroCorpo || 'Erro ao consultar recuperações. Tente novamente.' };
  }
  return { data: (data.recuperacoes ?? []).map(mapear), error: null };
}

export async function fetchRecuperacoes(params: {
  turmaDisciplinaIds: string[]; divisaoId?: string; tipo?: 'divisao' | 'anual';
}): Promise<{ data: Recuperacao[]; error: string | null }> {
  if (!params.turmaDisciplinaIds.length) return { data: [], error: null };
  return consultar({
    turma_disciplina_ids: params.turmaDisciplinaIds,
    divisao_id: params.divisaoId ?? null,
    tipo: params.tipo ?? null,
  });
}

/** Pendentes para encerramento: recuperação não concluída bloqueia. */
export function recuperacoesPendentes(lista: Recuperacao[]): Recuperacao[] {
  return lista.filter((r) => r.situacao !== 'concluida' && r.situacao !== 'cancelada');
}

export async function fetchRecuperacoesRecentes(limite = 200): Promise<{ data: Recuperacao[]; error: string | null }> {
  return consultar({ limite });
}

/** Contexto da recuperação final: média anual configurada, soma oficial das
 * divisões normais (nota original) e registros já lançados. A tabela
 * recuperacoes só é lida pela Edge Function (ação "consultar"). */
export interface ContextoRecuperacaoFinal {
  mediaMinimaAnual: number | null;
  /** chave `${alunoId}_${turmaDisciplinaId}` -> soma das divisões normais */
  somaOriginal: Record<string, number>;
  /** chave `${alunoId}_${turmaDisciplinaId}` -> registro anual existente */
  registros: Record<string, Recuperacao>;
  error: string | null;
}

export async function fetchContextoRecuperacaoFinal(params: {
  turmaDisciplinaIds: string[];
  divisaoFinalId: string;
  ordemFinal: number;
  parametroId?: string;
}): Promise<ContextoRecuperacaoFinal> {
  const vazio: ContextoRecuperacaoFinal = {
    mediaMinimaAnual: null, somaOriginal: {}, registros: {}, error: null,
  };
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady() || params.turmaDisciplinaIds.length === 0) {
    return { ...vazio, error: 'Sistema indisponível no momento. Tente novamente.' };
  }

  const [resRecs, resParametro] = await Promise.all([
    fetchRecuperacoes({ turmaDisciplinaIds: params.turmaDisciplinaIds, tipo: 'anual' }),
    params.parametroId
      ? client.from('parametros').select('media_minima_anual').eq('id', params.parametroId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (resRecs.error) return { ...vazio, error: resRecs.error };

  // Notas oficiais paginadas: uma turma inteira passa de 1.000 linhas.
  const oficiais: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await client
      .from('notas_confirmadas')
      .select('aluno_id,turma_disciplina_id,divisao_id,trimestre,nota_final')
      .in('turma_disciplina_id', params.turmaDisciplinaIds)
      .order('id', { ascending: true })
      .range(from, from + 999);
    if (error) {
      return { ...vazio, error: 'Não foi possível ler a nota anual oficial. Tente novamente.' };
    }
    oficiais.push(...((data ?? []) as any[]));
    if (!data || data.length < 1000) break;
  }

  // Mesma leitura da Edge Function: nota original é a soma das
  // notas_confirmadas das divisões normais (fora a divisão final).
  const somaOriginal: Record<string, number> = {};
  for (const row of oficiais) {
    if (String(row.divisao_id) === String(params.divisaoFinalId)) continue;
    if (Number(row.trimestre) === Number(params.ordemFinal)) continue;
    const nota = row.nota_final === null || row.nota_final === undefined ? null : Number(row.nota_final);
    if (nota === null || !Number.isFinite(nota)) continue;
    const chave = `${row.aluno_id}_${row.turma_disciplina_id}`;
    somaOriginal[chave] = (somaOriginal[chave] ?? 0) + nota;
  }

  const registros: Record<string, Recuperacao> = {};
  for (const rec of resRecs.data) {
    if (rec.situacao === 'cancelada') continue;
    registros[`${rec.alunoId}_${rec.turmaDisciplinaId}`] = rec;
  }

  const mediaBruta = (resParametro as any)?.data?.media_minima_anual;
  const mediaMinimaAnual =
    mediaBruta === null || mediaBruta === undefined || !Number.isFinite(Number(mediaBruta))
      ? null
      : Number(mediaBruta);

  return { mediaMinimaAnual, somaOriginal, registros, error: null };
}

const NOME_AVALIACAO_SECRETARIA = 'Recuperação Final — Secretaria';

/**
 * Lança a nota da recuperação final pela secretaria, no mesmo caminho do
 * SIDEGE: a nota é gravada numa avaliação tipo "recuperacao" da divisão
 * final (reaproveitando a existente da disciplina, sem duplicar) e o
 * registro oficial é feito pela Edge Function registrar-recuperacao-final,
 * que valida sessão, papel e escola no servidor, recalcula a nota anual
 * oficial e a média anual configurada, aplica a maior nota preservando a
 * original, respeita bloqueado_secretaria e consolida em
 * notas_confirmadas. A tabela recuperacoes nunca é acessada direto daqui.
 */
export async function registrarRecuperacaoFinalSecretaria(params: {
  alunoId: string;
  turmaId: string;
  turmaDisciplinaId: string;
  disciplinaNome: string;
  professorId?: string;
  divisaoFinalId: string;
  ordemFinal: number;
  valorDivisao: number;
  notaRecuperacao: number;
  origem: 'automatica' | 'manual';
  justificativa: string | null;
}): Promise<{ error: string | null; notaConsiderada: number | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { error: 'Sistema indisponível no momento. Tente novamente.', notaConsiderada: null };
  }
  const sessao = await garantirSessaoAuth();
  if (!sessao) {
    return {
      error: 'Sessão não estabelecida. Entre de novo pelo SIGEIA-AUTH e salve outra vez.',
      notaConsiderada: null,
    };
  }
  if (params.origem === 'manual' && (!params.justificativa || params.justificativa.trim().length < 5)) {
    return { error: 'Inclusão manual exige justificativa (mínimo 5 caracteres).', notaConsiderada: null };
  }

  // 1. Avaliação de recuperação da disciplina na divisão final: reaproveita
  // a da secretaria ou a única existente; se houver várias do professor,
  // cria a da secretaria para não sobrescrever avaliação ambígua.
  const { data: avaliacoes, error: erroAvaliacoes } = await client
    .from('avaliacoes')
    .select('id,nome,trimestre,divisao_id')
    .eq('turma_disciplina_id', params.turmaDisciplinaId)
    .eq('tipo', 'recuperacao')
    .or(`divisao_id.eq.${params.divisaoFinalId},and(divisao_id.is.null,trimestre.eq.${params.ordemFinal})`);
  if (erroAvaliacoes) {
    return { error: 'Não foi possível conferir a avaliação de recuperação. Tente novamente.', notaConsiderada: null };
  }
  const existentes = (avaliacoes ?? []) as any[];
  let avaliacaoId: string | null =
    existentes.find((a) => String(a.nome ?? '') === NOME_AVALIACAO_SECRETARIA)?.id ??
    (existentes.length === 1 ? existentes[0].id : null);

  if (!avaliacaoId) {
    const { data: criada, error: erroCriar } = await client
      .from('avaliacoes')
      .insert({
        nome: NOME_AVALIACAO_SECRETARIA,
        pontos: params.valorDivisao > 0 ? params.valorDivisao : 100,
        trimestre: params.ordemFinal,
        tipo: 'recuperacao',
        turma_id: params.turmaId,
        turma_disciplina_id: params.turmaDisciplinaId,
        professor_id: params.professorId ?? null,
        disciplina: params.disciplinaNome,
        data: new Date().toISOString().slice(0, 10),
        observacoes: 'Recuperação final lançada pela secretaria no SIREDE',
        divisao_id: params.divisaoFinalId,
      })
      .select('id')
      .single();
    if (erroCriar || !criada?.id) {
      return { error: 'Não foi possível criar a avaliação de recuperação. Tente novamente.', notaConsiderada: null };
    }
    avaliacaoId = String(criada.id);
  }

  // 2. Nota na avaliação (a Edge Function lê a nota gravada, não a enviada).
  const { error: erroNota } = await client
    .from('notas')
    .upsert(
      {
        avaliacao_id: avaliacaoId,
        aluno_id: params.alunoId,
        nota: params.notaRecuperacao,
        nao_realizado: false,
        ausente: false,
        excluido_rec: false,
        lancado_em: new Date().toISOString(),
      },
      { onConflict: 'avaliacao_id,aluno_id' }
    );
  if (erroNota) {
    return { error: 'Não foi possível gravar a nota da recuperação. Tente novamente.', notaConsiderada: null };
  }

  // 3. Registro oficial + consolidação no servidor.
  const { data, error } = await client.functions.invoke('registrar-recuperacao-final', {
    body: {
      aluno_id: params.alunoId,
      turma_disciplina_id: params.turmaDisciplinaId,
      avaliacao_origem_id: avaliacaoId,
      divisao_final_id: params.divisaoFinalId,
      origem: params.origem,
      justificativa: params.justificativa,
    },
  });
  if (error || !data?.ok) {
    let mensagem = data?.erro as string | undefined;
    if (!mensagem && error && typeof (error as any).context?.json === 'function') {
      try {
        mensagem = (await (error as any).context.json())?.erro;
      } catch {
        mensagem = undefined;
      }
    }
    return {
      error: mensagem || 'Erro ao registrar a recuperação final. Tente novamente.',
      notaConsiderada: null,
    };
  }
  const considerada = Number(data.nota_considerada);
  return { error: null, notaConsiderada: Number.isFinite(considerada) ? considerada : null };
}

export interface ResultadoExclusaoRecuperacaoFinal {
  /** true quando havia registro e ele foi excluído no servidor. */
  excluida: boolean;
  quantidade: number;
  error: string | null;
}

/**
 * Alterar a nota de uma divisão normal invalida a recuperação final já
 * registrada daquele aluno/disciplina: o registro (divisão com
 * recuperacao_final=true, tipo 'anual') é excluído automaticamente e o
 * usuário é avisado por quem chamou.
 *
 * Fluxo real: quem grava nota de divisão é o SIDEGE (avaliacoes.js), e é
 * lá que a exclusão é disparada ao salvar nota alterada, com aviso ao
 * usuário. No SIREDE a nota da divisão é somente leitura (a única nota
 * gravada aqui é a da própria recuperação final, pela secretaria); esta
 * função fica como caminho oficial caso uma nota de divisão passe a ser
 * alterada e gravada aqui. Só alteração de nota EXISTENTE exclui:
 * primeiro lançamento (sem nota anterior) e valor igual não chamam o
 * servidor.
 *
 * A tabela recuperacoes é fechada (RLS sem policy): NENHUMA exclusão
 * direta daqui e nenhuma policy improvisada. A exclusão é pedida à Edge
 * Function registrar-recuperacao-final, ação
 * "excluir-por-alteracao-nota" (fonte no repo do SIDEGE,
 * supabase/functions/registrar-recuperacao-final/index.ts), que valida
 * sessão/papel/escola, apaga só o registro anual do aluno/disciplina,
 * desfaz a consolidação em notas_confirmadas da divisão final e devolve
 * { ok: true, excluidas: n }. Até a função ser publicada com a ação
 * nova, esta chamada devolve erro explícito — nunca finge que excluiu —
 * e a tela deve avisar que a recuperação final pode estar desatualizada.
 */
export async function excluirRecuperacaoFinalPorAlteracaoDeNota(params: {
  alunoId: string;
  turmaDisciplinaId: string;
  /** Divisão normal cuja nota mudou (nunca a divisão de recuperação final). */
  divisaoId?: string | null;
  notaAnterior: number | null;
  notaNova: number | null;
}): Promise<ResultadoExclusaoRecuperacaoFinal> {
  const anterior = params.notaAnterior;
  const nova = params.notaNova;
  // Sem nota anterior é primeiro lançamento: não exclui.
  const mudou =
    anterior !== null &&
    (nova === null || Math.abs(anterior - nova) > 0.0005);
  if (!mudou) return { excluida: false, quantidade: 0, error: null };

  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return {
      excluida: false,
      quantidade: 0,
      error: 'A nota mudou, mas não foi possível excluir a recuperação final registrada. Ela pode estar desatualizada.',
    };
  }
  const sessao = await garantirSessaoAuth();
  if (!sessao) {
    return {
      excluida: false,
      quantidade: 0,
      error: 'A nota mudou, mas a sessão não permitiu excluir a recuperação final registrada. Ela pode estar desatualizada.',
    };
  }
  const { data, error } = await client.functions.invoke('registrar-recuperacao-final', {
    body: {
      acao: 'excluir-por-alteracao-nota',
      aluno_id: params.alunoId,
      turma_disciplina_id: params.turmaDisciplinaId,
      divisao_id: params.divisaoId ?? null,
      nota_anterior: anterior,
      nota_nova: nova,
    },
  });
  if (error || !data?.ok) {
    let mensagem = data?.erro as string | undefined;
    if (!mensagem && error && typeof (error as any).context?.json === 'function') {
      try {
        mensagem = (await (error as any).context.json())?.erro;
      } catch {
        mensagem = undefined;
      }
    }
    return {
      excluida: false,
      quantidade: 0,
      error:
        mensagem ||
        'A nota mudou, mas não foi possível excluir a recuperação final registrada. Ela pode estar desatualizada.',
    };
  }
  const quantidade = Number(data.excluidas ?? data.quantidade ?? 0);
  const total = Number.isFinite(quantidade) ? quantidade : 0;
  return { excluida: total > 0, quantidade: total, error: null };
}
