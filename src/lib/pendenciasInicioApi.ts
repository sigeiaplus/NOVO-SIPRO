import { getSupabaseClient, isSupabaseReady } from './supabase';
import { anoLetivoSelecionado, periodoAnoLetivoSelecionado } from './anoLetivoFiltro';
import { fetchRecuperacoes, recuperacoesPendentes } from './recuperacoesApi';

/**
 * Pendências de encerramento para a tela inicial.
 * Turma não encerrada só conta a partir de 7 dias antes da finalização
 * do ano letivo (data_final do ano letivo da turma; sem ela, maior
 * data_fim dos períodos da escola). Antes da janela, não é pendência.
 * Sem fonte ou sem data, nada é inventado: volta aviso honesto.
 */
export interface PendenciasEncerramentoInicio {
  naJanela: boolean;
  dataFinalAno: string | null;
  turmasNaoEncerradas: number | null;
  alunosNaoEncerrados: number | null;
  aulasPendentes: number | null;
  recuperacoesPendentes: number | null;
  aviso: string | null;
}

const norm = (v: unknown) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
const dataIso = (v: unknown) => {
  const s = String(v ?? '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
};

async function todas(client: any, montar: () => any): Promise<{ data: any[]; error: string | null }> {
  const out: any[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await montar().range(de, de + 999);
    if (error) return { data: out, error: error.message };
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return { data: out, error: null };
}

export async function fetchPendenciasEncerramentoInicio(
  escolaId: string
): Promise<PendenciasEncerramentoInicio> {
  const vazio: PendenciasEncerramentoInicio = {
    naJanela: false, dataFinalAno: null, turmasNaoEncerradas: null,
    alunosNaoEncerrados: null, aulasPendentes: null, recuperacoesPendentes: null, aviso: null,
  };
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady() || !escolaId) {
    return { ...vazio, aviso: 'Encerramento: sem conexão para conferir as pendências.' };
  }

  let consultaTurmas = client
    .from('turmas')
    .select('id,nome,status,periodo_letivo_id')
    .eq('escola_id', escolaId);
  const periodoAnoLetivo = periodoAnoLetivoSelecionado(escolaId);
  if (periodoAnoLetivo) consultaTurmas = consultaTurmas.eq('periodo_letivo_id', periodoAnoLetivo);
  const { data: turmasRows, error: turmasErro } = await consultaTurmas;
  if (turmasErro) return { ...vazio, aviso: 'Encerramento: não deu para conferir as turmas agora.' };
  const turmas = (turmasRows ?? []).filter((t: any) => {
    const st = norm(t.status);
    return !st || st === 'ATIVO' || st === 'ATIVA';
  });
  if (!turmas.length) return vazio;

  // Data final do ano letivo: período das turmas; reserva: períodos.
  let dataFinal: string | null = null;
  const periodoIds = [...new Set(turmas.map((t: any) => t.periodo_letivo_id).filter(Boolean).map(String))];
  if (periodoIds.length) {
    const { data: periodos } = await client
      .from('periodos_letivos')
      .select('id,data_final')
      .in('id', periodoIds);
    for (const p of periodos ?? []) {
      const d = dataIso(p.data_final);
      if (d && (!dataFinal || d > dataFinal)) dataFinal = d;
    }
  }
  if (!dataFinal) {
    const { data: divisoes } = await client
      .from('divisoes')
      .select('data_fim,data_final,escola_id')
      .eq('escola_id', escolaId);
    for (const d of divisoes ?? []) {
      const fim = dataIso(d.data_fim) || dataIso(d.data_final);
      if (fim && (!dataFinal || fim > dataFinal)) dataFinal = fim;
    }
  }
  if (!dataFinal) {
    return { ...vazio, aviso: 'Encerramento: data final do ano letivo não configurada, então turma não encerrada ainda não conta como pendência.' };
  }

  const hoje = new Date();
  const hojeIso = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
  const inicioJanela = new Date(`${dataFinal}T12:00:00`);
  inicioJanela.setDate(inicioJanela.getDate() - 7);
  const inicioIso = inicioJanela.toISOString().slice(0, 10);
  if (hojeIso < inicioIso) {
    return { ...vazio, dataFinalAno: dataFinal };
  }

  const turmaIds = turmas.map((t: any) => String(t.id));

  // Alunos por turma x encerramentos registrados
  const [alunosRes, encRes, tdRes] = await Promise.all([
    todas(client, () =>
      client.from('alunos').select('id,turma_id').eq('escola_id', escolaId).in('turma_id', turmaIds).order('id')),
    // Encerrado vem da matrícula do ano selecionado (fonte única
    // no banco), nunca de encerramento de outro ano.
    client.rpc('alunos_encerrados_ano', {
      p_escola_id: escolaId,
      p_ano_letivo: anoLetivoSelecionado(escolaId),
    }).then(({ data, error }: any) => ({ data: data ?? [], error: error ? error.message : null })),
    todas(client, () =>
      client.from('turma_disciplinas').select('id,turma_id').in('turma_id', turmaIds).order('id')),
  ]);
  let turmasNaoEncerradas: number | null = null;
  let alunosNaoEncerrados: number | null = null;
  if (!alunosRes.error && !encRes.error) {
    const encerrados = new Set(encRes.data.map((e: any) => `${e.turma_id}|${e.aluno_id}`));
    const pendentesPorTurma = new Map<string, number>();
    for (const a of alunosRes.data) {
      if (!encerrados.has(`${a.turma_id}|${a.id}`)) {
        pendentesPorTurma.set(String(a.turma_id), (pendentesPorTurma.get(String(a.turma_id)) ?? 0) + 1);
      }
    }
    turmasNaoEncerradas = pendentesPorTurma.size;
    alunosNaoEncerrados = [...pendentesPorTurma.values()].reduce((s, n) => s + n, 0);
  }

  // Aulas pendentes: cadastradas e não lecionadas (sem canceladas),
  // até a data final do ano, nas disciplinas das turmas da escola.
  let aulasPendentes: number | null = null;
  let recPendentes: number | null = null;
  if (!tdRes.error) {
    const tdIds = tdRes.data.map((t: any) => String(t.id));
    if (tdIds.length) {
      // Contagem no servidor, sem baixar milhares de aulas paginadas.
      const [contagem, recRes] = await Promise.all([
        client.from('aulas').select('id', { count: 'exact', head: true })
          .in('turma_disciplina_id', tdIds).lte('data', dataFinal)
          .or('status.is.null,and(status.neq.lecionada,status.not.ilike.%cancelad%)'),
        fetchRecuperacoes({ turmaDisciplinaIds: tdIds }),
      ]);
      if (!contagem.error && typeof contagem.count === 'number') aulasPendentes = contagem.count;
      if (!recRes.error) recPendentes = recuperacoesPendentes(recRes.data).length;
    } else {
      aulasPendentes = 0;
      recPendentes = 0;
    }
  }

  return {
    naJanela: true,
    dataFinalAno: dataFinal,
    turmasNaoEncerradas,
    alunosNaoEncerrados,
    aulasPendentes,
    recuperacoesPendentes: recPendentes,
    aviso: null,
  };
}
