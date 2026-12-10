// registroAulasApi.ts
//
// Registro simplificado de aulas dadas e faltas do SIPRO.
//
// Contrato real do banco (inspecionado via PostgREST em 2026-12-10):
//   aulas(id, data, nome, descricao, status, turma_id, turma_disciplina_id,
//     professor_id, divisao_id, reposicao, aula_origem_id, created_at, ...)
//   chamadas(id, aula_id, aluno_id, presente, salvo_em, falta_justificada,
//     tipo_justificativa, detalhes_justificativa, observacoes_justificativa,
//     falta_abonada)
//
// Regras que este módulo segue:
//   - 1 linha em `aulas` = 1 aula dada. O total da disciplina na divisão é a
//     contagem de linhas (mesma leitura usada pelo SIDED+ em
//     `fetchConsolidacaoAcademica`).
//   - 1 linha em `chamadas` por aluno e aula. Falta = `presente = false` sem
//     `falta_abonada` (mesma leitura do SIDED+ em `fetchFaltasPorAula`).
//   - Nada de tabela nova, nada de coluna nova, nada de registro artificial.
//   - A gravação é por diferença (delta): salvar duas vezes o mesmo valor não
//     cria aula nem duplica chamada.
//   - Divisão fechada (`divisoes.situacao` diferente de Ativo/Aberto) é
//     recusada aqui, na API, relendo o banco antes de gravar.

import { getSupabaseClient, isSupabaseReady } from './supabase';
import {
  atribuirDivisaoPorData,
  divisaoEstaFechada,
  DivisaoAcademica,
} from './siproGridApi';

const STATUS_NAO_REALIZADO = ['CANCELADA', 'FUTURA'];
const TAMANHO_LOTE = 80;

function normalize(value?: string | null): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function chunks<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

export interface AulaRegistrada {
  id: string;
  data: string | null;
  status: string | null;
  divisaoId: string | null;
  turmaDisciplinaId: string | null;
  reposicao: boolean;
}

export interface ChamadaAula {
  id: string;
  aulaId: string;
  alunoId: string;
  presente: boolean;
  abonada: boolean;
  justificada: boolean;
}

export interface SituacaoAulasDivisao {
  aulas: AulaRegistrada[];
  chamadas: ChamadaAula[];
  /** Faltas por aluno: chamadas com `presente = false` e sem abono. */
  faltasPorAluno: Record<string, number>;
  aulasDadas: number;
}

// ─────────────────────────────────────────────
// Leitura
// ─────────────────────────────────────────────

export async function fetchChamadasDasAulas(
  aulaIds: string[]
): Promise<{ data: ChamadaAula[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: [], error: 'Supabase não está configurado.' };
  if (aulaIds.length === 0) return { data: [], error: null };

  const out: ChamadaAula[] = [];
  for (const lote of chunks(aulaIds, TAMANHO_LOTE)) {
    // Paginação obrigatória: uma divisão com 40 aulas e 35 alunos passa de
    // 1000 chamadas, que é o limite padrão de linhas do PostgREST.
    for (let from = 0; ; from += 1000) {
      const { data, error } = await client
        .from('chamadas')
        .select('id,aula_id,aluno_id,presente,falta_abonada,falta_justificada')
        .in('aula_id', lote)
        .order('id', { ascending: true })
        .range(from, from + 999);
      if (error) return { data: [], error: `Erro ao consultar chamadas: ${error.message}` };

      const rows = data ?? [];
      rows.forEach((c: any) => {
        out.push({
          id: String(c.id),
          aulaId: String(c.aula_id),
          alunoId: String(c.aluno_id),
          presente: c.presente === true,
          abonada: c.falta_abonada === true,
          justificada: c.falta_justificada === true,
        });
      });
      if (rows.length < 1000) break;
    }
  }
  return { data: out, error: null };
}

/**
 * Aulas realmente contabilizadas da disciplina na divisão.
 * A divisão vem de `divisao_id` quando existe; registros legados sem divisão
 * são atribuídos pela vigência configurada (mesma regra do consolidado).
 */
export async function fetchSituacaoAulasDivisao(
  turmaDisciplinaId: string,
  divisao: DivisaoAcademica
): Promise<{ data: SituacaoAulasDivisao | null; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: null, error: 'Supabase não está configurado.' };
  if (!turmaDisciplinaId || !divisao?.id) {
    return { data: { aulas: [], chamadas: [], faltasPorAluno: {}, aulasDadas: 0 }, error: null };
  }

  const { data, error } = await client
    .from('aulas')
    .select('id,data,status,divisao_id,turma_disciplina_id,reposicao')
    .eq('turma_disciplina_id', turmaDisciplinaId)
    .order('data', { ascending: true })
    .order('id', { ascending: true })
    .limit(5000);

  if (error) return { data: null, error: `Erro ao consultar aulas: ${error.message}` };

  const aulas: AulaRegistrada[] = [];
  (data ?? []).forEach((a: any) => {
    if (STATUS_NAO_REALIZADO.includes(normalize(a.status))) return;
    const div = atribuirDivisaoPorData(
      { divisao_id: a.divisao_id ?? null, data: a.data ?? null },
      [divisao]
    );
    if (!div || div.id !== divisao.id) return;
    aulas.push({
      id: String(a.id),
      data: a.data ? String(a.data).slice(0, 10) : null,
      status: a.status ?? null,
      divisaoId: a.divisao_id ?? null,
      turmaDisciplinaId: a.turma_disciplina_id ?? null,
      reposicao: a.reposicao === true,
    });
  });

  const chamadasRes = await fetchChamadasDasAulas(aulas.map((a) => a.id));
  if (chamadasRes.error) return { data: null, error: chamadasRes.error };

  const faltasPorAluno: Record<string, number> = {};
  chamadasRes.data.forEach((c) => {
    if (c.presente || c.abonada) return;
    faltasPorAluno[c.alunoId] = (faltasPorAluno[c.alunoId] ?? 0) + 1;
  });

  return {
    data: { aulas, chamadas: chamadasRes.data, faltasPorAluno, aulasDadas: aulas.length },
    error: null,
  };
}

/** Dias da semana (1=segunda ... 7=domingo) com horário fixo da disciplina. */
export async function fetchDiasDaDisciplina(
  turmaId: string,
  turmaDisciplinaId: string
): Promise<{ data: number[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: [], error: 'Supabase não está configurado.' };

  let { data, error } = await client
    .from('horarios')
    .select('dia_semana')
    .eq('turma_disciplina_id', turmaDisciplinaId);

  // Bancos antigos podem não ter `turma_disciplina_id` em `horarios`.
  if (error) {
    const fallback = await client.from('horarios').select('dia_semana').eq('turma_id', turmaId);
    if (fallback.error) return { data: [], error: null };
    data = fallback.data as any;
    error = null;
  }

  const dias = new Set<number>();
  (data ?? []).forEach((h: any) => {
    const d = Number(h.dia_semana);
    if (d >= 1 && d <= 7) dias.add(d);
  });
  return { data: [...dias], error: null };
}

// ─────────────────────────────────────────────
// Datas
// ─────────────────────────────────────────────

export function dataLocalISO(d: Date = new Date()): string {
  const ano = d.getFullYear();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

export function somarDias(iso: string, delta: number): string {
  const [ano, mes, dia] = String(iso).slice(0, 10).split('-').map(Number);
  const d = new Date(Date.UTC(ano, (mes || 1) - 1, dia || 1));
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/** 1=segunda ... 7=domingo. */
export function diaDaSemana(iso: string): number {
  const [ano, mes, dia] = String(iso).slice(0, 10).split('-').map(Number);
  const d = new Date(Date.UTC(ano, (mes || 1) - 1, dia || 1));
  const js = d.getUTCDay(); // 0=domingo
  return js === 0 ? 7 : js;
}

/**
 * Datas das novas aulas: parte da data informada e recua no calendário usando
 * os dias de horário fixo da disciplina quando existem. O horário é apenas
 * referência: sem horário cadastrado as aulas usam a data informada.
 */
export function planejarDatasDeAulas(params: {
  dataReferencia: string;
  quantidade: number;
  diasSemana: number[];
  datasOcupadas: string[];
}): string[] {
  const { quantidade, dataReferencia } = params;
  if (quantidade <= 0) return [];

  const ocupadas = new Set(params.datasOcupadas.map((d) => String(d).slice(0, 10)));
  const dias = new Set(params.diasSemana.filter((d) => d >= 1 && d <= 7));
  const out: string[] = [];

  if (dias.size > 0) {
    let cursor = dataReferencia;
    let guarda = 0;
    while (out.length < quantidade && guarda < 800) {
      if (dias.has(diaDaSemana(cursor)) && !ocupadas.has(cursor)) out.push(cursor);
      cursor = somarDias(cursor, -1);
      guarda += 1;
    }
  }

  while (out.length < quantidade) out.push(dataReferencia);
  return out;
}

/** Data padrão dentro da vigência da divisão (não inventa datas fora dela). */
export function dataReferenciaPadrao(divisao: {
  dataInicio?: string;
  dataFim?: string;
} | null): string {
  const hoje = dataLocalISO();
  const inicio = divisao?.dataInicio ? String(divisao.dataInicio).slice(0, 10) : '';
  const fim = divisao?.dataFim ? String(divisao.dataFim).slice(0, 10) : '';
  if (inicio && hoje < inicio) return inicio;
  if (fim && hoje > fim) return fim;
  return hoje;
}

// ─────────────────────────────────────────────
// Gravação
// ─────────────────────────────────────────────

export interface EntradaRegistroAulas {
  turmaId: string;
  turmaDisciplinaId: string;
  professorId?: string | null;
  divisaoId: string;
  /** Data de referência das novas aulas (AAAA-MM-DD). */
  dataReferencia: string;
  /** Total de aulas dadas desejado na disciplina + divisão. */
  aulasDadas: number;
  /** Faltas por aluno. Aluno ausente do mapa fica sem alteração. */
  faltasPorAluno: Record<string, number>;
}

export interface ResultadoRegistroAulas {
  success: boolean;
  error: string | null;
  aulasCriadas: number;
  aulasRemovidas: number;
  faltasAjustadas: number;
  aulasDadas: number;
  detalhes: string[];
}

function novoIdUuid(): string {
  const c = (globalThis as any).crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

const falha = (error: string): ResultadoRegistroAulas => ({
  success: false,
  error,
  aulasCriadas: 0,
  aulasRemovidas: 0,
  faltasAjustadas: 0,
  aulasDadas: 0,
  detalhes: [],
});

export async function salvarRegistroAulas(
  entrada: EntradaRegistroAulas
): Promise<ResultadoRegistroAulas> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return falha('Supabase não está configurado.');

  const { turmaId, turmaDisciplinaId, divisaoId, dataReferencia } = entrada;
  if (!turmaId) return falha('Selecione a turma.');
  if (!turmaDisciplinaId) return falha('Selecione a disciplina.');
  if (!divisaoId) return falha('Selecione a divisão.');

  const aulasDesejadas = Number(entrada.aulasDadas);
  if (!Number.isInteger(aulasDesejadas) || aulasDesejadas < 0) {
    return falha('A quantidade de aulas dadas deve ser um número inteiro maior ou igual a zero.');
  }

  const dataRef = String(dataReferencia || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataRef)) return falha('Informe uma data válida para as aulas.');

  for (const [alunoId, valor] of Object.entries(entrada.faltasPorAluno)) {
    const faltas = Number(valor);
    if (!Number.isInteger(faltas) || faltas < 0) {
      return falha('A quantidade de faltas não pode ser negativa nem fracionada.');
    }
    if (faltas > aulasDesejadas) {
      return falha('A quantidade de faltas não pode ser maior que a quantidade de aulas dadas.');
    }
    if (!alunoId) return falha('Aluno inválido no lançamento de faltas.');
  }

  // Situação oficial da divisão, relida do banco antes de qualquer gravação.
  const { data: divRow, error: divError } = await client
    .from('divisoes')
    .select('id,nome,tipo,ordem,situacao,data_inicio,data_fim')
    .eq('id', divisaoId)
    .maybeSingle();

  if (divError) return falha(`Erro ao consultar a divisão: ${divError.message}`);
  if (!divRow) return falha('Divisão não encontrada no banco.');
  if (divisaoEstaFechada({ situacao: divRow.situacao })) {
    return falha(
      `A divisão "${divRow.nome ?? divRow.id}" está fechada (situação ${divRow.situacao}). ` +
        'Não é permitido registrar nem alterar aulas e faltas em divisão fechada.'
    );
  }

  const divisao: DivisaoAcademica = {
    id: String(divRow.id),
    nome: divRow.nome ?? '',
    tipo: divRow.tipo ?? '',
    ordem: Number(divRow.ordem) || 1,
    valorDivisao: 0,
    formulaCalculo: '',
    tipoLancamento: '',
    recuperacaoFinal: false,
    conceitoFinal: false,
    considerarMaiorNota: false,
    situacao: divRow.situacao ?? undefined,
    dataInicio: divRow.data_inicio ? String(divRow.data_inicio).slice(0, 10) : undefined,
    dataFim: divRow.data_fim ? String(divRow.data_fim).slice(0, 10) : undefined,
    parametroId: '',
  };

  const situacaoRes = await fetchSituacaoAulasDivisao(turmaDisciplinaId, divisao);
  if (situacaoRes.error || !situacaoRes.data) {
    return falha(situacaoRes.error || 'Não foi possível ler as aulas da disciplina.');
  }
  const situacao = situacaoRes.data;

  // `aulas.professor_id` é NOT NULL neste banco: usa o professor informado ou o
  // professor vinculado à disciplina da turma.
  let professorId = entrada.professorId ? String(entrada.professorId) : '';
  if (!professorId) {
    const { data: tdRow, error: tdError } = await client
      .from('turma_disciplinas')
      .select('id,professor_id')
      .eq('id', turmaDisciplinaId)
      .maybeSingle();
    if (tdError) return falha(`Erro ao consultar a disciplina da turma: ${tdError.message}`);
    professorId = tdRow?.professor_id ? String(tdRow.professor_id) : '';
  }

  // Alunos da turma (somente ids): usados para criar presença automática.
  const { data: alunosRows, error: alunosError } = await client
    .from('alunos')
    .select('id')
    .eq('turma_id', turmaId)
    .order('nome_completo', { ascending: true });
  if (alunosError) return falha(`Erro ao consultar alunos da turma: ${alunosError.message}`);
  const alunos = (alunosRows ?? []).map((a: any) => String(a.id));
  if (alunos.length === 0) return falha('A turma não possui alunos vinculados.');

  const aulasAtuais = [...situacao.aulas].sort((a, b) =>
    String(a.data ?? '').localeCompare(String(b.data ?? ''))
  );
  const totalAtual = aulasAtuais.length;

  // ── Redução de aulas: só remove as mais recentes sem faltas registradas ──
  const remover: AulaRegistrada[] = [];
  if (aulasDesejadas < totalAtual) {
    const quantidadeRemover = totalAtual - aulasDesejadas;
    const candidatas = [...aulasAtuais].reverse().slice(0, quantidadeRemover);

    if (candidatas.length < quantidadeRemover) {
      return falha('Não foi possível identificar as aulas a remover com segurança.');
    }

    const idsCandidatas = candidatas.map((a) => a.id);
    const { data: origens, error: origensError } = await client
      .from('aulas')
      .select('id,aula_origem_id')
      .in('aula_origem_id', idsCandidatas);
    if (origensError) return falha(`Erro ao consultar reposições: ${origensError.message}`);
    if ((origens ?? []).length > 0) {
      return falha(
        'A redução foi bloqueada: uma das aulas mais recentes é origem de reposição. ' +
          'Exclua a reposição antes de reduzir a quantidade de aulas.'
      );
    }

    const chamadasPorAula = new Map<string, ChamadaAula[]>();
    situacao.chamadas.forEach((c) => {
      chamadasPorAula.set(c.aulaId, [...(chamadasPorAula.get(c.aulaId) ?? []), c]);
    });

    for (const aula of candidatas) {
      const faltasDaAula = (chamadasPorAula.get(aula.id) ?? []).filter((c) => !c.presente && !c.abonada);
      if (faltasDaAula.length > 0) {
        return falha(
          `A redução foi bloqueada: a aula de ${aula.data ?? 'data não informada'} tem faltas registradas. ` +
            'Reduza as faltas dos alunos antes de diminuir a quantidade de aulas, para não apagar histórico.'
        );
      }
      remover.push(aula);
    }
  }

  // ── Criação de aulas: presença automática para todos os alunos ──
  const criar: { id: string; data: string }[] = [];
  if (aulasDesejadas > totalAtual) {
    if (!professorId) {
      return falha(
        'A disciplina da turma não tem professor vinculado e a tabela "aulas" exige professor. ' +
          'Vincule o professor em turma_disciplinas antes de registrar aulas.'
      );
    }
    const quantidadeCriar = aulasDesejadas - totalAtual;
    const { data: dias } = await fetchDiasDaDisciplina(turmaId, turmaDisciplinaId);
    const datas = planejarDatasDeAulas({
      dataReferencia: dataRef,
      quantidade: quantidadeCriar,
      diasSemana: dias,
      datasOcupadas: aulasAtuais.map((a) => String(a.data ?? '')).filter(Boolean),
    });
    datas.forEach((data) => criar.push({ id: novoIdUuid(), data }));
  }

  // ── Plano de faltas: calculado antes de escrever qualquer linha ──
  const novasPorAluno = new Map<string, number>(); // faltas já previstas nas aulas novas
  const atualizarParaFalta: string[] = [];
  const atualizarParaPresenca: string[] = [];
  const aulasRemovidasSet = new Set(remover.map((a) => a.id));
  const chamadasValidas = situacao.chamadas.filter((c) => !aulasRemovidasSet.has(c.aulaId));

  const presentesPorAluno = new Map<string, ChamadaAula[]>();
  const faltasPorAlunoChamadas = new Map<string, ChamadaAula[]>();
  for (const c of chamadasValidas) {
    if (c.presente) {
      presentesPorAluno.set(c.alunoId, [...(presentesPorAluno.get(c.alunoId) ?? []), c]);
    } else if (!c.abonada) {
      faltasPorAlunoChamadas.set(c.alunoId, [...(faltasPorAlunoChamadas.get(c.alunoId) ?? []), c]);
    }
  }

  // Aulas novas entram com presença; a falta de cada aluno é marcada nelas primeiro.
  const faltasDisponiveisNovas = new Map<string, number>(alunos.map((id) => [id, criar.length]));

  for (const alunoId of alunos) {
    const bruto = entrada.faltasPorAluno[alunoId];
    if (bruto === undefined || bruto === null) continue;
    const desejadas = Number(bruto);
    const atuais = (faltasPorAlunoChamadas.get(alunoId) ?? []).length;

    if (desejadas > atuais) {
      let faltam = desejadas - atuais;

      // 1) marca faltas nas aulas novas (mais recentes primeiro).
      const disponiveisNovas = faltasDisponiveisNovas.get(alunoId) ?? 0;
      const usarNovas = Math.min(faltam, disponiveisNovas);
      if (usarNovas > 0) {
        faltasDisponiveisNovas.set(alunoId, disponiveisNovas - usarNovas);
        novasPorAluno.set(alunoId, (novasPorAluno.get(alunoId) ?? 0) + usarNovas);
        faltam -= usarNovas;
      }

      // 2) converte presenças existentes em faltas nas aulas mais antigas:
      // assim as aulas mais recentes continuam livres para uma redução futura.
      if (faltam > 0) {
        const candidatas = [...(presentesPorAluno.get(alunoId) ?? [])]
          .filter((c) => !c.justificada)
          .sort((a, b) => {
            const aulaA = situacao.aulas.find((x) => x.id === a.aulaId);
            const aulaB = situacao.aulas.find((x) => x.id === b.aulaId);
            return String(aulaA?.data ?? '').localeCompare(String(aulaB?.data ?? ''));
          });
        if (candidatas.length < faltam) {
          return falha(
            `As faltas informadas para um aluno excedem as aulas sem chamada registrada. ` +
              'Confira a quantidade de aulas dadas antes de salvar.'
          );
        }
        candidatas.slice(0, faltam).forEach((c) => atualizarParaFalta.push(c.id));
      }
    } else if (desejadas < atuais) {
      const sobram = atuais - desejadas;
      const candidatas = [...(faltasPorAlunoChamadas.get(alunoId) ?? [])]
        .filter((c) => !c.justificada)
        .sort((a, b) => {
          const aulaA = situacao.aulas.find((x) => x.id === a.aulaId);
          const aulaB = situacao.aulas.find((x) => x.id === b.aulaId);
          return String(aulaB?.data ?? '').localeCompare(String(aulaA?.data ?? ''));
        });
      if (candidatas.length < sobram) {
        return falha(
          'Não foi possível reduzir as faltas: as faltas restantes estão justificadas e são preservadas.'
        );
      }
      candidatas.slice(0, sobram).forEach((c) => atualizarParaPresenca.push(c.id));
    }
  }

  // ── Escrita ──
  const detalhes: string[] = [];
  let aulasRemovidas = 0;
  let aulasCriadas = 0;
  let faltasAjustadas = 0;

  if (remover.length > 0) {
    const ids = remover.map((a) => a.id);
    for (const lote of chunks(ids, TAMANHO_LOTE)) {
      const { error } = await client.from('chamadas').delete().in('aula_id', lote);
      if (error) return falha(`Erro ao remover chamadas das aulas: ${error.message}`);
    }
    for (const lote of chunks(ids, TAMANHO_LOTE)) {
      const { error } = await client.from('aulas').delete().in('id', lote);
      if (error) return falha(`Erro ao remover aulas: ${error.message}`);
    }
    aulasRemovidas = ids.length;
    detalhes.push(`${aulasRemovidas} aula(s) removida(s) por redução da quantidade.`);
  }

  if (criar.length > 0) {
    const agora = new Date().toISOString();
    const rows = criar.map((aula, idx) => ({
      id: aula.id,
      data: aula.data,
      nome: `Aula ${String(totalAtual + idx + 1).padStart(2, '0')}`,
      descricao: '',
      status: 'pendente',
      turma_id: turmaId,
      turma_disciplina_id: turmaDisciplinaId,
      professor_id: professorId,
      divisao_id: divisaoId,
      reposicao: false,
      created_at: agora,
    }));

    const { error } = await client.from('aulas').insert(rows);
    if (error) return falha(`Erro ao gravar as aulas: ${error.message}`);
    aulasCriadas = rows.length;

    const chamadasRows: any[] = [];
    criar.forEach((aula, posicao) => {
      alunos.forEach((alunoId) => {
        const marcadas = novasPorAluno.get(alunoId) ?? 0;
        // As faltas ocupam as aulas novas mais recentes (fim da lista).
        const indiceFalta = criar.length - marcadas;
        const ausente = marcadas > 0 && posicao >= indiceFalta;
        chamadasRows.push({
          id: novoIdUuid(),
          aula_id: aula.id,
          aluno_id: alunoId,
          presente: !ausente,
          salvo_em: agora,
          falta_justificada: false,
          falta_abonada: false,
        });
      });
    });

    for (const lote of chunks(chamadasRows, 400)) {
      const { error } = await client.from('chamadas').insert(lote);
      if (error) return falha(`Erro ao gravar a presença dos alunos: ${error.message}`);
    }
    detalhes.push(`${aulasCriadas} aula(s) registrada(s) com presença automática.`);
  }

  if (atualizarParaFalta.length > 0) {
    for (const lote of chunks(atualizarParaFalta, 100)) {
      const { error } = await client
        .from('chamadas')
        .update({ presente: false, salvo_em: new Date().toISOString() })
        .in('id', lote);
      if (error) return falha(`Erro ao registrar faltas: ${error.message}`);
    }
    faltasAjustadas += atualizarParaFalta.length;
  }

  if (atualizarParaPresenca.length > 0) {
    for (const lote of chunks(atualizarParaPresenca, 100)) {
      const { error } = await client
        .from('chamadas')
        .update({ presente: true, salvo_em: new Date().toISOString() })
        .in('id', lote);
      if (error) return falha(`Erro ao ajustar faltas: ${error.message}`);
    }
    faltasAjustadas += atualizarParaPresenca.length;
  }

  if (aulasCriadas === 0 && aulasRemovidas === 0 && faltasAjustadas === 0) {
    detalhes.push('Nada a alterar: os valores informados já estavam registrados.');
  } else if (faltasAjustadas > 0) {
    detalhes.push(`${faltasAjustadas} chamada(s) ajustada(s) para faltas/presença.`);
  }

  return {
    success: true,
    error: null,
    aulasCriadas,
    aulasRemovidas,
    faltasAjustadas,
    aulasDadas: aulasDesejadas,
    detalhes,
  };
}
