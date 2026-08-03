import { getSupabaseClient, isSupabaseReady } from './supabase';
import {
  PeriodoLetivo,
  Divisao,
  Parametro,
  MatrizCurricular,
  ParametroDivisaoConfig,
  ComponenteCurricular,
} from '../types/matrizCurricular';
import {
  INITIAL_PERIODOS_LETIVOS,
  INITIAL_DIVISOES,
  INITIAL_PARAMETROS,
  INITIAL_MATRIZES,
} from '../data/mockMatrizCurricular';

// Local storage key fallbacks if Supabase table is empty or offline
const STORAGE_KEYS = {
  PERIODOS: 'sipro_periodos_letivos',
  DIVISOES: 'sipro_divisoes',
  PARAMETROS: 'sipro_parametros',
  MATRIZES: 'sipro_matrizes',
  COMPONENTES: 'sipro_componentes_curriculares',
};

// Helper to read local storage fallback
function getLocal<T>(key: string, initial: T): T {
  try {
    const item = localStorage.getItem(key);
    return item ? JSON.parse(item) : initial;
  } catch {
    return initial;
  }
}

function setLocal<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

// --- 1. PERÍODOS LETIVOS ---

export async function fetchPeriodosLetivos(escolaId?: string): Promise<{ data: PeriodoLetivo[]; error: string | null }> {
  const client = getSupabaseClient();
  if (client) {
    try {
      let query = client
        .from('periodos_letivos')
        .select('*')
        .order('ano_administrativo', { ascending: false });

      if (escolaId) {
        query = query.or(`escola_id.eq.${escolaId},escola_id.is.null`);
      }

      const { data, error } = await query;

      if (!error && data) {
        const mapped: PeriodoLetivo[] = data.map((item: any) => ({
          id: item.id,
          escolaId: item.escola_id || undefined,
          nome: item.nome,
          anoAdministrativo: item.ano_administrativo,
          dataInicial: item.data_inicial || '',
          dataFinal: item.data_final || '',
          situacao: item.situacao || 'Ativo',
          criadoEm: item.criado_em,
          atualizadoEm: item.atualizado_em,
        }));
        return { data: mapped, error: null };
      }
    } catch (e: any) {
      console.warn('Erro ao buscar periodos_letivos do Supabase, usando local:', e);
    }
  }

  const localAll = getLocal<PeriodoLetivo[]>(STORAGE_KEYS.PERIODOS, INITIAL_PERIODOS_LETIVOS);
  const filtered = escolaId
    ? localAll.filter((p) => !p.escolaId || p.escolaId === escolaId)
    : localAll;
  return { data: filtered, error: null };
}

export async function savePeriodoLetivo(periodo: PeriodoLetivo, escolaId?: string): Promise<{ success: boolean; error: string | null }> {
  const targetEscolaId = periodo.escolaId || escolaId;
  const periodoWithEscola = { ...periodo, escolaId: targetEscolaId };

  const client = getSupabaseClient();
  if (client) {
    try {
      const row = {
        id: periodoWithEscola.id,
        escola_id: targetEscolaId || null,
        nome: periodoWithEscola.nome,
        ano_administrativo: periodoWithEscola.anoAdministrativo,
        data_inicial: periodoWithEscola.dataInicial || null,
        data_final: periodoWithEscola.dataFinal || null,
        situacao: periodoWithEscola.situacao,
        atualizado_em: new Date().toISOString(),
      };
      const { error } = await client.from('periodos_letivos').upsert(row);
      if (error) {
        console.warn('Upsert periodos_letivos Supabase:', error.message);
      }
    } catch (e: any) {
      console.warn('Falha salvar periodo Supabase:', e);
    }
  }

  // Update Local Storage
  const local = getLocal<PeriodoLetivo[]>(STORAGE_KEYS.PERIODOS, INITIAL_PERIODOS_LETIVOS);
  const index = local.findIndex((p) => p.id === periodoWithEscola.id);
  if (index >= 0) {
    local[index] = periodoWithEscola;
  } else {
    local.unshift(periodoWithEscola);
  }
  setLocal(STORAGE_KEYS.PERIODOS, local);

  return { success: true, error: null };
}

export async function deletePeriodoLetivo(id: string): Promise<{ success: boolean; error: string | null }> {
  // Check dependency in Matrizes
  const { data: matrizes } = await fetchMatrizesCurriculares();
  const linkedMatriz = matrizes.find((m) => m.periodoLetivoId === id);
  if (linkedMatriz) {
    return {
      success: false,
      error: `Não é possível excluir este Período Letivo pois ele está em uso pela Matriz Curricular "${linkedMatriz.nome}".`,
    };
  }

  const client = getSupabaseClient();
  if (client) {
    try {
      await client.from('periodos_letivos').delete().eq('id', id);
    } catch {}
  }

  const local = getLocal<PeriodoLetivo[]>(STORAGE_KEYS.PERIODOS, INITIAL_PERIODOS_LETIVOS);
  const filtered = local.filter((p) => p.id !== id);
  setLocal(STORAGE_KEYS.PERIODOS, filtered);

  return { success: true, error: null };
}


// --- 2. DIVISÕES ---

export async function fetchDivisoes(escolaId?: string): Promise<{ data: Divisao[]; error: string | null }> {
  const client = getSupabaseClient();
  if (client) {
    try {
      let query = client
        .from('divisoes')
        .select('*')
        .order('ordem', { ascending: true });

      if (escolaId) {
        query = query.or(`escola_id.eq.${escolaId},escola_id.is.null`);
      }

      const { data, error } = await query;

      if (!error && data) {
        const mapped: Divisao[] = data.map((item: any) => ({
          id: item.id,
          escolaId: item.escola_id || undefined,
          nome: item.nome,
          tipo: item.tipo,
          ordem: item.ordem || 1,
          recuperacaoFinal: !!item.recuperacao_final,
          conceitoFinal: !!item.conceito_final,
          considerarMaiorNota: !!item.considerar_maior_nota,
          dataInicio: item.data_inicio || item.data_inicial || undefined,
          dataFim: item.data_fim || item.data_final || undefined,
          situacao: item.situacao || 'Ativo',
          criadoEm: item.criado_em,
          atualizadoEm: item.atualizado_em,
        }));
        return { data: mapped, error: null };
      }
    } catch (e: any) {
      console.warn('Erro ao buscar divisoes do Supabase:', e);
    }
  }

  const localAll = getLocal<Divisao[]>(STORAGE_KEYS.DIVISOES, INITIAL_DIVISOES);
  const filtered = escolaId
    ? localAll.filter((d) => !d.escolaId || d.escolaId === escolaId)
    : localAll;
  return { data: filtered, error: null };
}

export async function saveDivisao(divisao: Divisao, escolaId?: string): Promise<{ success: boolean; error: string | null }> {
  const targetEscolaId = divisao.escolaId || escolaId;
  const divisaoWithEscola = { ...divisao, escolaId: targetEscolaId };

  const client = getSupabaseClient();
  if (client) {
    try {
      const row = {
        id: divisaoWithEscola.id,
        escola_id: targetEscolaId || null,
        nome: divisaoWithEscola.nome,
        tipo: divisaoWithEscola.tipo,
        ordem: divisaoWithEscola.ordem,
        recuperacao_final: divisaoWithEscola.recuperacaoFinal,
        conceito_final: divisaoWithEscola.conceitoFinal,
        considerar_maior_nota: divisaoWithEscola.considerarMaiorNota,
        data_inicio: divisaoWithEscola.dataInicio || null,
        data_fim: divisaoWithEscola.dataFim || null,
        situacao: divisaoWithEscola.situacao,
        atualizado_em: new Date().toISOString(),
      };
      await client.from('divisoes').upsert(row);
    } catch (e: any) {
      console.warn('Falha salvar divisao Supabase:', e);
    }
  }

  const local = getLocal<Divisao[]>(STORAGE_KEYS.DIVISOES, INITIAL_DIVISOES);
  const index = local.findIndex((d) => d.id === divisaoWithEscola.id);
  if (index >= 0) {
    local[index] = divisaoWithEscola;
  } else {
    local.push(divisaoWithEscola);
  }
  setLocal(STORAGE_KEYS.DIVISOES, local);

  return { success: true, error: null };
}

export async function deleteDivisao(id: string): Promise<{ success: boolean; error: string | null }> {
  // Business Rule: Cannot delete Divisão if linked to a Parâmetro
  const { data: parametros } = await fetchParametros();
  const linkedParametro = parametros.find((p) => p.divisoes.some((d) => d.divisaoId === id));
  if (linkedParametro) {
    return {
      success: false,
      error: `Não é possível excluir esta Divisão pois ela está vinculada ao Parâmetro de Matriz Curricular "${linkedParametro.descricao}".`,
    };
  }

  const client = getSupabaseClient();
  if (client) {
    try {
      await client.from('divisoes').delete().eq('id', id);
    } catch {}
  }

  const local = getLocal<Divisao[]>(STORAGE_KEYS.DIVISOES, INITIAL_DIVISOES);
  const filtered = local.filter((d) => d.id !== id);
  setLocal(STORAGE_KEYS.DIVISOES, filtered);

  return { success: true, error: null };
}


// --- 3. PARÂMETROS ---

export async function fetchParametros(escolaId?: string): Promise<{ data: Parametro[]; error: string | null }> {
  const client = getSupabaseClient();
  if (client) {
    try {
      let query = client
        .from('parametros')
        .select('*, parametro_divisoes(*, divisoes(*))')
        .order('id', { ascending: true });

      if (escolaId) {
        query = query.or(`escola_id.eq.${escolaId},escola_id.is.null`);
      }

      const { data: pData, error: pErr } = await query;

      if (!pErr && pData) {
        const mapped: Parametro[] = pData.map((p: any) => {
          const divList: ParametroDivisaoConfig[] = (p.parametro_divisoes || []).map((pd: any) => ({
            divisaoId: pd.divisao_id,
            divisaoNome: pd.divisoes?.nome || pd.divisao_nome || 'Divisão',
            ordemDivisao: pd.ordem_divisao || 1,
            tipoLancamento: pd.tipo_lancamento || 'Avaliação/Frequência',
            formulaCalculo: pd.formula_calculo || 'Soma',
            valorDivisao: Number(pd.valor_divisao || 0),
            recuperacaoFinal: pd.divisoes?.recuperacao_final,
            conceitoFinal: pd.divisoes?.conceito_final,
            considerarMaiorNota: pd.divisoes?.considerar_maior_nota,
            dataInicio: pd.data_inicio || pd.divisoes?.data_inicio || pd.divisoes?.data_inicial || undefined,
            dataFim: pd.data_fim || pd.divisoes?.data_fim || pd.divisoes?.data_final || undefined,
          }));

          return {
            id: p.id,
            escolaId: p.escola_id || undefined,
            codigo: p.codigo || p.id,
            descricao: p.descricao,
            medida: p.medida || 'Nota',
            organizacaoCurso: p.organizacao_curso || 'Anual',
            tipoDivisao: p.tipo_divisao || 'Trimestral',
            quantidadeCasasDecimais: p.quantidade_casas_decimais ?? 2,
            situacao: p.situacao || 'Ativo',
            divisoes: divList,
            criadoEm: p.criado_em,
            atualizadoEm: p.atualizado_em,
          };
        });
        return { data: mapped, error: null };
      }
    } catch (e: any) {
      console.warn('Erro ao buscar parametros do Supabase:', e);
    }
  }

  const localAll = getLocal<Parametro[]>(STORAGE_KEYS.PARAMETROS, INITIAL_PARAMETROS);
  const filtered = escolaId
    ? localAll.filter((p) => !p.escolaId || p.escolaId === escolaId)
    : localAll;
  return { data: filtered, error: null };
}

export async function saveParametro(parametro: Parametro, escolaId?: string): Promise<{ success: boolean; error: string | null }> {
  if (!parametro.divisoes || parametro.divisoes.length === 0) {
    return { success: false, error: 'Selecione pelo menos uma divisão ativa para compor o Parâmetro.' };
  }

  const targetEscolaId = parametro.escolaId || escolaId;
  const parametroWithEscola = { ...parametro, escolaId: targetEscolaId };

  const client = getSupabaseClient();
  if (client) {
    try {
      const pRow = {
        id: parametroWithEscola.id,
        escola_id: targetEscolaId || null,
        codigo: parametroWithEscola.codigo || parametroWithEscola.id,
        descricao: parametroWithEscola.descricao,
        medida: parametroWithEscola.medida,
        organizacao_curso: parametroWithEscola.organizacaoCurso,
        tipo_divisao: parametroWithEscola.tipoDivisao,
        quantidade_casas_decimais: parametroWithEscola.quantidadeCasasDecimais,
        situacao: parametroWithEscola.situacao,
        atualizado_em: new Date().toISOString(),
      };
      await client.from('parametros').upsert(pRow);

      // Clean and re-insert parametro_divisoes
      await client.from('parametro_divisoes').delete().eq('parametro_id', parametroWithEscola.id);

      const pdRows = parametroWithEscola.divisoes.map((d, index) => ({
        id: `pd-${parametroWithEscola.id}-${d.divisaoId}`,
        parametro_id: parametroWithEscola.id,
        divisao_id: d.divisaoId,
        ordem_divisao: d.ordemDivisao || index + 1,
        tipo_lancamento: d.tipoLancamento,
        formula_calculo: d.formulaCalculo,
        valor_divisao: d.valorDivisao,
        data_inicio: d.dataInicio || null,
        data_fim: d.dataFim || null,
      }));
      await client.from('parametro_divisoes').insert(pdRows);
    } catch (e: any) {
      console.warn('Falha ao salvar parametro no Supabase:', e);
    }
  }

  const local = getLocal<Parametro[]>(STORAGE_KEYS.PARAMETROS, INITIAL_PARAMETROS);
  const index = local.findIndex((p) => p.id === parametroWithEscola.id);
  if (index >= 0) {
    local[index] = parametroWithEscola;
  } else {
    local.push(parametroWithEscola);
  }
  setLocal(STORAGE_KEYS.PARAMETROS, local);

  return { success: true, error: null };
}

export async function deleteParametro(id: string): Promise<{ success: boolean; error: string | null }> {
  // Business Rule: Cannot delete Parâmetro if attached to a Matriz Curricular
  const { data: matrizes } = await fetchMatrizesCurriculares();
  const linkedMatriz = matrizes.find((m) => m.parametroId === id);
  if (linkedMatriz) {
    return {
      success: false,
      error: `Não é possível excluir este Parâmetro pois ele está em uso pela Matriz Curricular "${linkedMatriz.nome}".`,
    };
  }

  const client = getSupabaseClient();
  if (client) {
    try {
      await client.from('parametro_divisoes').delete().eq('parametro_id', id);
      await client.from('parametros').delete().eq('id', id);
    } catch {}
  }

  const local = getLocal<Parametro[]>(STORAGE_KEYS.PARAMETROS, INITIAL_PARAMETROS);
  const filtered = local.filter((p) => p.id !== id);
  setLocal(STORAGE_KEYS.PARAMETROS, filtered);

  return { success: true, error: null };
}


// --- 4. MATRIZ CURRICULAR ---

export async function fetchMatrizesCurriculares(escolaId?: string): Promise<{ data: MatrizCurricular[]; error: string | null }> {
  const client = getSupabaseClient();
  if (client) {
    try {
      let query = client
        .from('matrizes_curriculares')
        .select('*, periodos_letivos(nome), parametros(descricao)')
        .order('id', { ascending: true });

      if (escolaId) {
        query = query.or(`escola_id.eq.${escolaId},escola_id.is.null`);
      }

      const { data, error } = await query;

      if (!error && data) {
        const mapped: MatrizCurricular[] = data.map((m: any) => ({
          id: m.id,
          escolaId: m.escola_id || undefined,
          codigo: m.codigo || m.id,
          nome: m.nome,
          tipoEnsino: m.tipo_ensino || 'EDUCAÇÃO REGULAR',
          nivel: m.nivel || 'ENSINO FUNDAMENTAL',
          etapa: m.etapa || '',
          curso: m.curso || '',
          turno: m.turno || 'MANHÃ / TARDE',
          especificidade: m.especificidade || 'NÃO SE APLICA',
          anoAdministrativo: m.ano_administrativo || 2027,
          periodoLetivoId: m.periodo_letivo_id,
          periodoLetivoNome: m.periodos_letivos?.nome || 'Período Letivo',
          parametroId: m.parametro_id,
          parametroDescricao: m.parametros?.descricao || 'Parâmetro',
          situacao: m.situacao || 'Ativo',
          criadoEm: m.criado_em,
          atualizadoEm: m.atualizado_em,
        }));
        return { data: mapped, error: null };
      }
    } catch (e: any) {
      console.warn('Erro ao buscar matrizes_curriculares do Supabase:', e);
    }
  }

  const localAll = getLocal<MatrizCurricular[]>(STORAGE_KEYS.MATRIZES, INITIAL_MATRIZES);
  const filtered = escolaId
    ? localAll.filter((m) => !m.escolaId || m.escolaId === escolaId)
    : localAll;
  return { data: filtered, error: null };
}

export async function saveMatrizCurricular(matriz: MatrizCurricular, escolaId?: string): Promise<{ success: boolean; error: string | null }> {
  const targetEscolaId = matriz.escolaId || escolaId;
  const matrizWithEscola = { ...matriz, escolaId: targetEscolaId };

  const client = getSupabaseClient();
  if (client) {
    try {
      const row = {
        id: matrizWithEscola.id,
        escola_id: targetEscolaId || null,
        codigo: matrizWithEscola.codigo || matrizWithEscola.id,
        nome: matrizWithEscola.nome,
        tipo_ensino: matrizWithEscola.tipoEnsino,
        nivel: matrizWithEscola.nivel,
        etapa: matrizWithEscola.etapa,
        curso: matrizWithEscola.curso,
        turno: matrizWithEscola.turno,
        especificidade: matrizWithEscola.especificidade,
        ano_administrativo: matrizWithEscola.anoAdministrativo,
        periodo_letivo_id: matrizWithEscola.periodoLetivoId,
        parametro_id: matrizWithEscola.parametroId,
        situacao: matrizWithEscola.situacao,
        atualizado_em: new Date().toISOString(),
      };
      await client.from('matrizes_curriculares').upsert(row);
    } catch (e: any) {
      console.warn('Falha ao salvar matriz no Supabase:', e);
    }
  }

  const local = getLocal<MatrizCurricular[]>(STORAGE_KEYS.MATRIZES, INITIAL_MATRIZES);
  const index = local.findIndex((m) => m.id === matrizWithEscola.id);
  if (index >= 0) {
    local[index] = matrizWithEscola;
  } else {
    local.push(matrizWithEscola);
  }
  setLocal(STORAGE_KEYS.MATRIZES, local);

  return { success: true, error: null };
}

export async function deleteMatrizCurricular(id: string): Promise<{ success: boolean; error: string | null }> {
  const client = getSupabaseClient();
  if (client) {
    try {
      await client.from('componentes_curriculares').delete().eq('matriz_id', id);
      await client.from('matrizes_curriculares').delete().eq('id', id);
    } catch {}
  }

  const local = getLocal<MatrizCurricular[]>(STORAGE_KEYS.MATRIZES, INITIAL_MATRIZES);
  const filtered = local.filter((m) => m.id !== id);
  setLocal(STORAGE_KEYS.MATRIZES, filtered);

  return { success: true, error: null };
}

// --- 5. COMPONENTES CURRICULARES (DISCIPLINAS DA MATRIZ) ---

export const DEFAULT_BNCC_DISCIPLINAS = [
  {
    disciplinaNome: 'LÍNGUA PORTUGUESA',
    codigoDisciplina: 'LP01',
    areaConhecimento: 'Linguagens' as const,
    tipoComponente: 'BNCC' as const,
    cargaHorariaSemanal: 5,
    aulasAnuais: 200,
    cargaHorariaAnual: '166:40:00',
    obrigatoria: true,
    ordemExibicao: 1,
  },
  {
    disciplinaNome: 'MATEMÁTICA',
    codigoDisciplina: 'MAT01',
    areaConhecimento: 'Matemática' as const,
    tipoComponente: 'BNCC' as const,
    cargaHorariaSemanal: 5,
    aulasAnuais: 200,
    cargaHorariaAnual: '166:40:00',
    obrigatoria: true,
    ordemExibicao: 2,
  },
  {
    disciplinaNome: 'CIÊNCIAS DA NATUREZA',
    codigoDisciplina: 'CN01',
    areaConhecimento: 'Ciências da Natureza' as const,
    tipoComponente: 'BNCC' as const,
    cargaHorariaSemanal: 3,
    aulasAnuais: 120,
    cargaHorariaAnual: '100:00:00',
    obrigatoria: true,
    ordemExibicao: 3,
  },
  {
    disciplinaNome: 'HISTÓRIA',
    codigoDisciplina: 'HIS01',
    areaConhecimento: 'Ciências Humanas' as const,
    tipoComponente: 'BNCC' as const,
    cargaHorariaSemanal: 3,
    aulasAnuais: 120,
    cargaHorariaAnual: '100:00:00',
    obrigatoria: true,
    ordemExibicao: 4,
  },
  {
    disciplinaNome: 'GEOGRAFIA',
    codigoDisciplina: 'GEO01',
    areaConhecimento: 'Ciências Humanas' as const,
    tipoComponente: 'BNCC' as const,
    cargaHorariaSemanal: 3,
    aulasAnuais: 120,
    cargaHorariaAnual: '100:00:00',
    obrigatoria: true,
    ordemExibicao: 5,
  },
  {
    disciplinaNome: 'LÍNGUA INGLESA',
    codigoDisciplina: 'ING01',
    areaConhecimento: 'Linguagens' as const,
    tipoComponente: 'BNCC' as const,
    cargaHorariaSemanal: 2,
    aulasAnuais: 80,
    cargaHorariaAnual: '066:40:00',
    obrigatoria: true,
    ordemExibicao: 6,
  },
  {
    disciplinaNome: 'ARTE',
    codigoDisciplina: 'ART01',
    areaConhecimento: 'Linguagens' as const,
    tipoComponente: 'BNCC' as const,
    cargaHorariaSemanal: 2,
    aulasAnuais: 80,
    cargaHorariaAnual: '066:40:00',
    obrigatoria: true,
    ordemExibicao: 7,
  },
  {
    disciplinaNome: 'EDUCAÇÃO FÍSICA',
    codigoDisciplina: 'EDF01',
    areaConhecimento: 'Linguagens' as const,
    tipoComponente: 'BNCC' as const,
    cargaHorariaSemanal: 2,
    aulasAnuais: 80,
    cargaHorariaAnual: '066:40:00',
    obrigatoria: true,
    ordemExibicao: 8,
  },
  {
    disciplinaNome: 'ENSINO RELIGIOSO',
    codigoDisciplina: 'ER01',
    areaConhecimento: 'Ensino Religioso' as const,
    tipoComponente: 'BNCC' as const,
    cargaHorariaSemanal: 1,
    aulasAnuais: 40,
    cargaHorariaAnual: '033:20:00',
    obrigatoria: false,
    ordemExibicao: 9,
  },
  {
    disciplinaNome: 'PROJETO DE VIDA E CIDADANIA',
    codigoDisciplina: 'PV01',
    areaConhecimento: 'Parte Diversificada' as const,
    tipoComponente: 'Parte Diversificada' as const,
    cargaHorariaSemanal: 2,
    aulasAnuais: 80,
    cargaHorariaAnual: '066:40:00',
    obrigatoria: true,
    ordemExibicao: 10,
  },
];

export async function ensureMatrizInSupabase(matrizId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  try {
    const { data } = await client
      .from('matrizes_curriculares')
      .select('id')
      .eq('id', matrizId)
      .maybeSingle();

    if (data && data.id) {
      return true;
    }

    const localMatrizes = getLocal<MatrizCurricular[]>(STORAGE_KEYS.MATRIZES, INITIAL_MATRIZES);
    const m = localMatrizes.find((x) => x.id === matrizId) || INITIAL_MATRIZES.find((x) => x.id === matrizId);

    const row = {
      id: matrizId,
      codigo: m?.codigo || matrizId,
      nome: m?.nome || 'Matriz Curricular',
      tipo_ensino: m?.tipoEnsino || 'EDUCAÇÃO REGULAR',
      nivel: m?.nivel || 'ENSINO FUNDAMENTAL',
      etapa: m?.etapa || '',
      curso: m?.curso || '',
      turno: m?.turno || 'MANHÃ / TARDE',
      especificidade: m?.especificidade || 'NÃO SE APLICA',
      ano_administrativo: Number(m?.anoAdministrativo) || 2027,
      periodo_letivo_id: m?.periodoLetivoId || null,
      parametro_id: m?.parametroId || null,
      situacao: m?.situacao || 'Ativo',
      atualizado_em: new Date().toISOString(),
    };

    const { error } = await client.from('matrizes_curriculares').upsert(row);
    if (error) {
      console.warn('Tentando garantir matriz sem FKs estritas:', error.message);
      const rowClean = { ...row, periodo_letivo_id: null, parametro_id: null };
      const { error: err2 } = await client.from('matrizes_curriculares').upsert(rowClean);
      if (err2) {
        console.warn('Aviso ao inserir matriz no Supabase (salvo localmente):', err2.message);
        return false;
      }
    }
    return true;
  } catch (e: any) {
    console.warn('Erro ao verificar matriz no Supabase:', e?.message || e);
    return false;
  }
}

export async function fetchComponentesCurriculares(matrizId?: string, escolaId?: string): Promise<{ data: ComponenteCurricular[]; error: string | null }> {
  const localAll = getLocal<ComponenteCurricular[]>(STORAGE_KEYS.COMPONENTES, []);
  let localFiltered = matrizId ? localAll.filter((c) => c.matrizId === matrizId) : localAll;
  if (escolaId) {
    localFiltered = localFiltered.filter((c) => !c.escolaId || c.escolaId === escolaId);
  }

  const client = getSupabaseClient();
  if (client) {
    try {
      let query = client.from('componentes_curriculares').select('*').order('ordem_exibicao', { ascending: true });
      if (matrizId) {
        query = query.eq('matriz_id', matrizId);
      }
      if (escolaId) {
        query = query.or(`escola_id.eq.${escolaId},escola_id.is.null`);
      }
      const { data, error } = await query;
      if (!error && data) {
        const mapped: ComponenteCurricular[] = data.map((c: any) => ({
          id: c.id,
          escolaId: c.escola_id || undefined,
          matrizId: c.matriz_id,
          disciplinaNome: c.disciplina_nome,
          codigoDisciplina: c.codigo_disciplina,
          areaConhecimento: c.area_conhecimento || 'Linguagens',
          tipoComponente: c.tipo_componente || 'BNCC',
          cargaHorariaSemanal: c.carga_horaria_semanal || 0,
          aulasAnuais: c.aulas_anuais || (typeof c.carga_horaria_anual === 'number' ? c.carga_horaria_anual : 160),
          cargaHorariaAnual: typeof c.carga_horaria_anual === 'string'
            ? c.carga_horaria_anual
            : `${c.carga_horaria_anual || 160}:00:00`,
          obrigatoria: c.obrigatoria ?? true,
          ordemExibicao: c.ordem_exibicao || 1,
          situacao: c.situacao || 'Ativo',
          criadoEm: c.criado_em,
          atualizadoEm: c.atualizado_em,
        }));

        const mapById = new Map<string, ComponenteCurricular>();
        mapped.forEach((c) => mapById.set(c.id, c));

        localFiltered.forEach((c) => {
          if (!mapById.has(c.id)) {
            mapById.set(c.id, c);
            saveComponenteCurricular(c, escolaId).catch(() => {});
          }
        });

        const merged = Array.from(mapById.values()).sort((a, b) => a.ordemExibicao - b.ordemExibicao);
        return { data: merged, error: null };
      }
    } catch (e) {
      console.warn('Erro ao buscar componentes_curriculares do Supabase:', e);
    }
  }

  return { data: localFiltered, error: null };
}

export async function saveComponenteCurricular(componente: ComponenteCurricular, escolaId?: string): Promise<{ success: boolean; error: string | null }> {
  const targetEscolaId = componente.escolaId || escolaId;
  const compWithEscola = { ...componente, escolaId: targetEscolaId };

  const local = getLocal<ComponenteCurricular[]>(STORAGE_KEYS.COMPONENTES, []);
  const idx = local.findIndex((c) => c.id === compWithEscola.id);
  if (idx >= 0) {
    local[idx] = compWithEscola;
  } else {
    local.push(compWithEscola);
  }
  setLocal(STORAGE_KEYS.COMPONENTES, local);

  const client = getSupabaseClient();
  if (client) {
    try {
      await ensureMatrizInSupabase(compWithEscola.matrizId);

      const row = {
        id: compWithEscola.id,
        escola_id: targetEscolaId || null,
        matriz_id: compWithEscola.matrizId,
        disciplina_nome: compWithEscola.disciplinaNome,
        codigo_disciplina: compWithEscola.codigoDisciplina || null,
        area_conhecimento: compWithEscola.areaConhecimento || 'Linguagens',
        tipo_componente: compWithEscola.tipoComponente || 'BNCC',
        carga_horaria_semanal: Number(compWithEscola.cargaHorariaSemanal) || 0,
        aulas_anuais: Number(compWithEscola.aulasAnuais) || 0,
        carga_horaria_anual: compWithEscola.cargaHorariaAnual || '00:00:00',
        obrigatoria: compWithEscola.obrigatoria ?? true,
        ordem_exibicao: Number(compWithEscola.ordemExibicao) || 1,
        situacao: compWithEscola.situacao || 'Ativo',
        atualizado_em: new Date().toISOString(),
      };

      const { error } = await client.from('componentes_curriculares').upsert(row);
      if (error) {
        console.warn('Aviso Supabase ao salvar componente_curricular:', error.message);
      }
    } catch (e: any) {
      console.warn('Falha ao salvar componente_curricular no Supabase:', e?.message || e);
    }
  }

  return { success: true, error: null };
}

export async function deleteComponenteCurricular(id: string): Promise<{ success: boolean; error: string | null }> {
  const client = getSupabaseClient();
  if (client) {
    try {
      await client.from('componentes_curriculares').delete().eq('id', id);
    } catch {}
  }

  const local = getLocal<ComponenteCurricular[]>(STORAGE_KEYS.COMPONENTES, []);
  const filtered = local.filter((c) => c.id !== id);
  setLocal(STORAGE_KEYS.COMPONENTES, filtered);

  return { success: true, error: null };
}

export async function generateDefaultBNCCForMatriz(matrizId: string, escolaId?: string): Promise<{ success: boolean; count: number; error: string | null }> {
  const componentes: ComponenteCurricular[] = DEFAULT_BNCC_DISCIPLINAS.map((def, i) => ({
    id: `comp-${matrizId}-${i + 1}-${Date.now()}`,
    matrizId,
    escolaId,
    ...def,
    situacao: 'Ativo',
  }));

  for (const comp of componentes) {
    await saveComponenteCurricular(comp, escolaId);
  }

  return { success: true, count: componentes.length, error: null };
}

/**
 * Calcula automaticamente em qual divisão/trimestre uma determinada data se enquadra,
 * utilizando as datas de início e fim cadastradas nas divisões/parâmetros.
 */
export function calcularDivisaoPorData(
  dataReferencia: string | Date,
  divisoes: (Divisao | ParametroDivisaoConfig)[]
): string | null {
  if (!dataReferencia || !divisoes || divisoes.length === 0) return null;
  const targetDateStr = typeof dataReferencia === 'string'
    ? dataReferencia.split('T')[0]
    : dataReferencia.toISOString().split('T')[0];

  for (const div of divisoes) {
    if (div.dataInicio && div.dataFim) {
      if (targetDateStr >= div.dataInicio && targetDateStr <= div.dataFim) {
        return 'divisaoNome' in div && div.divisaoNome
          ? div.divisaoNome
          : ('nome' in div ? div.nome : null);
      }
    }
  }
  return null;
}


