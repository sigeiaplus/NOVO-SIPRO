// geracaoAulasSemanalApi.ts
//
// Geração de aulas pela DISTRIBUIÇÃO SEMANAL da turma.
//
// Fonte única da distribuição (já existente, não alterada aqui):
//   turmas.horarios_por_dia = {
//     versao: 1,
//     porDisciplina: { "<nome normalizado>": { "1": 1, "2": 2, ... "7": 0 } }
//   }
// A chave é o nome normalizado do componente curricular. A resolução usa o
// componente vinculado à turma (`turma_disciplinas.componente_id` →
// `componentes_curriculares.disciplina_nome`) e só depois o nome da disciplina.
//
// Este módulo NÃO lê `horarios`. Nenhum horário fixo é exigido ou criado.

import { getSupabaseClient, isSupabaseReady } from './supabase';
import { fetchFechamentoAtivo } from './fechamentoDivisaoApi';
import {
  atribuirDivisaoPorData,
  divisaoEstaFechada,
  DivisaoAcademica,
} from './siproGridApi';
import { fetchDistribuicaoSemanal, normalizarDisciplina } from './horariosAulasApi';
import { dataLocalISO, somarDias } from './registroAulasApi';
import {
  CalendarioLetivo,
  DataBloqueada,
  fetchCalendarioLetivo,
  motivoNaoLetivo,
} from './calendarioLetivoApi';

const LIMITE_AULAS_POR_DATA = 30;
const LIMITE_TOTAL_AULAS = 300;

export interface DistribuicaoDaDisciplina {
  /** Chave real usada em `turmas.horarios_por_dia.porDisciplina`. */
  chave: string;
  /** De onde veio o nome usado como chave: componente curricular ou disciplina. */
  fonte: 'componente' | 'disciplina';
  nomeReferencia: string;
  /** Aulas por dia da semana (1 = segunda ... 7 = domingo). */
  dias: Record<number, number>;
  totalSemanal: number;
  cargaHorariaSemanal: number | null;
  aulasAnuais: number | null;
}

export interface DataSugerida {
  data: string;
  /** 1 = segunda ... 7 = domingo. */
  diaSemana: number;
  aulasPrevistas: number;
}

export interface AulaExistentePorData {
  [data: string]: number;
}

function diasZerados(): Record<number, number> {
  return { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
}

function normalizarDias(raw: any): Record<number, number> {
  const dias = diasZerados();
  for (let d = 1; d <= 7; d++) {
    const n = Math.max(0, Math.round(Number(raw?.[String(d)] ?? 0) || 0));
    dias[d] = Number.isFinite(n) ? n : 0;
  }
  return dias;
}

/**
 * Resolve a distribuição semanal da disciplina da turma.
 * Não inventa valores: sem distribuição cadastrada, devolve erro explícito.
 */
export async function fetchDistribuicaoDaDisciplina(
  turmaId: string,
  turmaDisciplinaId: string
): Promise<{ data: DistribuicaoDaDisciplina | null; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: null, error: 'Sistema indisponível no momento. Tente novamente.' };
  if (!turmaId || !turmaDisciplinaId) return { data: null, error: 'Selecione turma e disciplina.' };

  const { data: td, error: tdError } = await client
    .from('turma_disciplinas')
    .select('id,turma_id,disciplina_id,componente_id')
    .eq('id', turmaDisciplinaId)
    .maybeSingle();
  if (tdError) return { data: null, error: 'Erro ao consultar a disciplina da turma. Tente novamente.' };
  if (!td) return { data: null, error: 'Disciplina da turma não encontrada.' };

  let componenteNome = '';
  let cargaHorariaSemanal: number | null = null;
  let aulasAnuais: number | null = null;
  if (td.componente_id) {
    const { data: comp, error: compError } = await client
      .from('componentes_curriculares')
      .select('id,disciplina_nome,carga_horaria_semanal,aulas_anuais')
      .eq('id', td.componente_id)
      .maybeSingle();
    if (compError) {
      return { data: null, error: 'Erro ao consultar o componente curricular. Tente novamente.' };
    }
    componenteNome = String(comp?.disciplina_nome ?? '');
    const carga = Number(comp?.carga_horaria_semanal);
    cargaHorariaSemanal = Number.isFinite(carga) ? carga : null;
    const anuais = Number(comp?.aulas_anuais);
    aulasAnuais = Number.isFinite(anuais) ? anuais : null;
  }

  let disciplinaNome = '';
  if (td.disciplina_id) {
    const { data: disc } = await client
      .from('disciplinas')
      .select('id,nome')
      .eq('id', td.disciplina_id)
      .maybeSingle();
    disciplinaNome = String(disc?.nome ?? '');
  }

  const distRes = await fetchDistribuicaoSemanal(turmaId);
  if (distRes.error) return { data: null, error: distRes.error };

  const candidatos: { nome: string; fonte: 'componente' | 'disciplina' }[] = [];
  if (componenteNome) candidatos.push({ nome: componenteNome, fonte: 'componente' });
  if (disciplinaNome) candidatos.push({ nome: disciplinaNome, fonte: 'disciplina' });

  for (const candidato of candidatos) {
    const chave = normalizarDisciplina(candidato.nome);
    if (!chave || !distRes.data[chave]) continue;
    const dias = normalizarDias(distRes.data[chave]);
    const totalSemanal = Object.values(dias).reduce((a, b) => a + b, 0);
    return {
      data: {
        chave,
        fonte: candidato.fonte,
        nomeReferencia: candidato.nome,
        dias,
        totalSemanal,
        cargaHorariaSemanal,
        aulasAnuais,
      },
      error: null,
    };
  }

  const nomes = candidatos.map((c) => c.nome).filter(Boolean).join(' / ');
  return {
    data: null,
    error:
      `A distribuição semanal desta turma não tem aulas cadastradas para ${nomes || 'esta disciplina'}. ` +
      'Cadastre a distribuição semanal em Horários antes de gerar as aulas.',
  };
}

/** Datas do período em que a distribuição prevê aula. Dias com 0 não entram. */
export function listarDatasSugeridas(params: {
  inicio: string;
  fim: string;
  dias: Record<number, number>;
}): DataSugerida[] {
  const inicio = String(params.inicio || '').slice(0, 10);
  const fim = String(params.fim || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio) || !/^\d{4}-\d{2}-\d{2}$/.test(fim) || fim < inicio) {
    return [];
  }

  const out: DataSugerida[] = [];
  let cursor = inicio;
  let guarda = 0;
  while (cursor <= fim && guarda < 800) {
    const dia = diaDaSemanaIso(cursor);
    const previstas = Math.max(0, Number(params.dias[dia] ?? 0) || 0);
    if (previstas > 0) out.push({ data: cursor, diaSemana: dia, aulasPrevistas: previstas });
    cursor = somarDias(cursor, 1);
    guarda += 1;
  }
  return out;
}

/** 1 = segunda ... 7 = domingo. */
export function diaDaSemanaIso(iso: string): number {
  const [ano, mes, dia] = String(iso).slice(0, 10).split('-').map(Number);
  const d = new Date(Date.UTC(ano, (mes || 1) - 1, dia || 1));
  const js = d.getUTCDay();
  return js === 0 ? 7 : js;
}

/** Aulas já cadastradas por data para a disciplina (todas as situações). */
export async function fetchAulasExistentesPorData(
  turmaDisciplinaId: string,
  inicio: string,
  fim: string
): Promise<{ data: AulaExistentePorData; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: {}, error: 'Sistema indisponível no momento. Tente novamente.' };
  if (!turmaDisciplinaId) return { data: {}, error: null };

  let query = client.from('aulas').select('id,data').eq('turma_disciplina_id', turmaDisciplinaId);
  if (/^\d{4}-\d{2}-\d{2}$/.test(inicio)) query = query.gte('data', inicio);
  if (/^\d{4}-\d{2}-\d{2}$/.test(fim)) query = query.lte('data', fim);

  const { data, error } = await query.limit(5000);
  if (error) return { data: {}, error: 'Erro ao consultar aulas existentes. Tente novamente.' };

  const mapa: AulaExistentePorData = {};
  (data ?? []).forEach((a: any) => {
    const d = String(a.data ?? '').slice(0, 10);
    if (!d) return;
    mapa[d] = (mapa[d] ?? 0) + 1;
  });
  return { data: mapa, error: null };
}

export interface ItemGeracao {
  data: string;
  /** Total de aulas desejado NAQUELA data (não é soma ao que já existe). */
  quantidade: number;
  /** Aula personalizada (opcional): gravado em `aulas.nome`. Vazio = nome padrão "Aula NN". */
  titulo?: string | null;
  /** Aula personalizada (opcional): gravado em `aulas.descricao`. */
  descricao?: string | null;
}

export const LIMITE_TITULO_AULA = 120;

export interface ResultadoGeracao {
  success: boolean;
  error: string | null;
  criadas: number;
  ignoradas: number;
  ids: string[];
  avisos: string[];
  porData: { data: string; criadas: number; existentes: number }[];
  /** Datas não letivas recusadas na gravação, com o motivo. */
  bloqueadas: DataBloqueada[];
}

const falhaGeracao = (error: string): ResultadoGeracao => ({
  success: false,
  error,
  criadas: 0,
  ignoradas: 0,
  ids: [],
  avisos: [],
  porData: [],
  bloqueadas: [],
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

/**
 * Cria as aulas das datas informadas.
 *
 * - A quantidade de cada data é o TOTAL desejado para aquela data. Aulas já
 *   cadastradas são descontadas, então gerar duas vezes não duplica nada.
 * - Exige o professor vinculado à disciplina (`aulas.professor_id` é NOT NULL).
 * - Não cria chamadas: frequência continua no registro de aulas/faltas.
 */
export async function gerarAulasPelaDistribuicao(params: {
  turmaId: string;
  turmaDisciplinaId: string;
  professorId?: string | null;
  itens: ItemGeracao[];
  divisoes: DivisaoAcademica[];
  escolaId?: string | null;
  /** Calendário já lido pela interface. Sem ele, a API lê do banco. */
  calendario?: CalendarioLetivo | null;
}): Promise<ResultadoGeracao> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return falhaGeracao('Sistema indisponível no momento. Tente novamente.');
  if (!params.turmaId) return falhaGeracao('Selecione a turma.');
  if (!params.turmaDisciplinaId) return falhaGeracao('Selecione a disciplina.');
  if (params.itens.length === 0) return falhaGeracao('Selecione pelo menos uma data.');

  const itensSelecionados: ItemGeracao[] = [];
  const vistos = new Set<string>();
  for (const item of params.itens) {
    const data = String(item.data || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return falhaGeracao('Data inválida na seleção.');
    if (vistos.has(data)) return falhaGeracao(`A data ${data} aparece mais de uma vez na seleção.`);
    vistos.add(data);
    const quantidade = Number(item.quantidade);
    if (!Number.isInteger(quantidade) || quantidade < 1) {
      return falhaGeracao(`Informe a quantidade de aulas da data ${data} como inteiro maior que zero.`);
    }
    if (quantidade > LIMITE_AULAS_POR_DATA) {
      return falhaGeracao(`A data ${data} passa do limite de ${LIMITE_AULAS_POR_DATA} aulas.`);
    }
    const titulo = String(item.titulo ?? '').trim();
    if (titulo.length > LIMITE_TITULO_AULA) {
      return falhaGeracao(`O título da data ${data} passa do limite de ${LIMITE_TITULO_AULA} caracteres.`);
    }
    const descricao = String(item.descricao ?? '').trim();
    itensSelecionados.push({ data, quantidade, titulo, descricao });
  }
  if (itensSelecionados.length > 366) return falhaGeracao('A seleção tem datas demais. Reduza o período.');

  // Calendário letivo: lido sempre antes de gravar, mesmo que a chamada venha
  // de outro caminho. Nenhuma aula é criada em data não letiva.
  let calendario = params.calendario ?? null;
  if (!calendario) {
    const calRes = await fetchCalendarioLetivo({
      escolaId: params.escolaId ?? null,
      turmaId: params.turmaId,
    });
    if (calRes.error) return falhaGeracao(calRes.error);
    calendario = calRes.data;
  }

  const bloqueadas: DataBloqueada[] = [];
  const itens: ItemGeracao[] = [];
  for (const item of itensSelecionados) {
    const motivo = motivoNaoLetivo(item.data, calendario);
    if (motivo) bloqueadas.push({ data: item.data, motivo });
    else itens.push(item);
  }
  if (itens.length === 0) {
    return {
      ...falhaGeracao(
        'Todas as datas selecionadas são não letivas segundo o calendário escolar. Nenhuma aula foi criada.'
      ),
      bloqueadas,
    };
  }

  // Professor obrigatório em `aulas`.
  let professorId = params.professorId ? String(params.professorId) : '';
  if (!professorId) {
    const { data: td, error: tdError } = await client
      .from('turma_disciplinas')
      .select('id,professor_id')
      .eq('id', params.turmaDisciplinaId)
      .maybeSingle();
    if (tdError) return falhaGeracao('Erro ao consultar a disciplina da turma. Tente novamente.');
    professorId = td?.professor_id ? String(td.professor_id) : '';
  }
  if (!professorId) {
    return falhaGeracao(
      'A disciplina da turma não tem professor vinculado. ' +
        'Vincule o professor à disciplina da turma para gerar as aulas.'
    );
  }

  const datas = itens.map((i) => i.data).sort();
  const existentesRes = await fetchAulasExistentesPorData(
    params.turmaDisciplinaId,
    datas[0],
    datas[datas.length - 1]
  );
  if (existentesRes.error) return falhaGeracao(existentesRes.error);

  const avisos: string[] = [];
  if (bloqueadas.length > 0) {
    avisos.push(
      `${bloqueadas.length} data(s) não letiva(s) ignorada(s): ` +
        bloqueadas.map((b) => `${b.data} (${b.motivo})`).join('; ')
    );
  }
  const divisoesFechadas = new Set<string>();
  const semDivisao: string[] = [];

  const hoje = dataLocalISO();
  const rows: any[] = [];
  const ids: string[] = [];
  const porData: { data: string; criadas: number; existentes: number }[] = [];
  let ignoradas = 0;

  const { count: totalExistente } = await client
    .from('aulas')
    .select('id', { count: 'exact', head: true })
    .eq('turma_disciplina_id', params.turmaDisciplinaId);
  let sequencia = Number(totalExistente ?? 0);

  for (const item of itens) {
    const existentes = existentesRes.data[item.data] ?? 0;
    const criar = Math.max(0, item.quantidade - existentes);
    ignoradas += Math.min(existentes, item.quantidade);
    porData.push({ data: item.data, criadas: criar, existentes });

    const divisao = atribuirDivisaoPorData({ divisao_id: null, data: item.data }, params.divisoes);
    if (!divisao) {
      semDivisao.push(item.data);
    } else if (divisaoEstaFechada(divisao)) {
      divisoesFechadas.add(`${divisao.nome} (${divisao.situacao})`);
    }

    const tituloItem = String(item.titulo ?? '');
    const descricaoItem = String(item.descricao ?? '');

    for (let i = 0; i < criar; i++) {
      sequencia += 1;
      const id = novoIdUuid();
      ids.push(id);
      rows.push({
        id,
        data: item.data,
        nome: tituloItem
          ? criar > 1
            ? `${tituloItem} ${i + 1}`
            : tituloItem
          : `Aula ${String(sequencia).padStart(2, '0')}`,
        descricao: descricaoItem,
        status: item.data > hoje ? 'FUTURA' : 'pendente',
        turma_id: params.turmaId,
        turma_disciplina_id: params.turmaDisciplinaId,
        professor_id: professorId,
        divisao_id: divisao ? divisao.id : null,
        reposicao: false,
        created_at: new Date().toISOString(),
      });
    }
  }

  // Fechamento oficial do SIDED+ (`trimestres_fechados`).
  const idsDivisoesUsadas = [...new Set(rows.map((r) => r.divisao_id).filter(Boolean))];
  for (const idDivisao of idsDivisoesUsadas) {
    const div = params.divisoes.find((d) => d.id === idDivisao);
    if (!div) continue;
    const fechamento = await fetchFechamentoAtivo(params.turmaDisciplinaId, Number(div.ordem));
    if (fechamento.fechada) {
      divisoesFechadas.add(
        `${div.nome}` +
          (fechamento.fechadoEm ? ` (fechada em ${new Date(fechamento.fechadoEm).toLocaleString('pt-BR')})` : '')
      );
    }
  }

  if (divisoesFechadas.size > 0) {
    return falhaGeracao(
      `Divisão fechada: ${[...divisoesFechadas].join(', ')}. ` +
        'Não é permitido gerar aulas em divisão fechada.'
    );
  }
  if (rows.length > LIMITE_TOTAL_AULAS) {
    return falhaGeracao(`A seleção cria ${rows.length} aulas e passa do limite de ${LIMITE_TOTAL_AULAS}.`);
  }
  if (rows.length === 0) {
    if (itens.length === 0 && bloqueadas.length > 0) {
      return {
        ...falhaGeracao(
          'Todas as datas selecionadas são não letivas segundo o calendário escolar. ' +
            'Nenhuma aula foi criada.'
        ),
        bloqueadas,
      };
    }
    return {
      success: true,
      error: null,
      criadas: 0,
      ignoradas: itens.length,
      ids: [],
      avisos: [...avisos, 'Todas as datas selecionadas já têm a quantidade informada de aulas. Nada foi criado.'],
      porData,
      bloqueadas,
    };
  }
  if (semDivisao.length > 0) {
    avisos.push(
      `${semDivisao.length} data(s) sem divisão na vigência: ${semDivisao.slice(0, 5).join(', ')}` +
        `${semDivisao.length > 5 ? '...' : ''}. As aulas foram criadas sem divisão e não entram nos totais por divisão.`
    );
  }

  for (let i = 0; i < rows.length; i += 200) {
    const lote = rows.slice(i, i + 200);
    const { error } = await client.from('aulas').insert(lote);
    if (error) return falhaGeracao('Erro ao gravar as aulas. Tente novamente.');
  }

  return {
    success: true,
    error: null,
    criadas: rows.length,
    ignoradas,
    ids,
    avisos,
    porData,
    bloqueadas,
  };
}
