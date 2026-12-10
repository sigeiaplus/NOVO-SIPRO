import { getSupabaseClient } from './supabase';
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

// --- FOREIGN KEY HELPERS ---

export async function ensureDivisaoInSupabase(div: ParametroDivisaoConfig): Promise<void> {
  const client = getSupabaseClient();
  if (!client || !div.divisaoId) return;
  try {
    const { data } = await client.from('divisoes').select('id').eq('id', div.divisaoId).maybeSingle();
    if (!data) {
      await client.from('divisoes').upsert({
        id: div.divisaoId,
        nome: div.divisaoNome || 'Divisão',
        tipo: 'Trimestral',
        ordem: div.ordemDivisao || 1,
        data_inicio: div.dataInicio || null,
        data_fim: div.dataFim || null,
        situacao: 'Ativo',
      });
    }
  } catch (e) {
    console.warn('ensureDivisaoInSupabase warning:', e);
  }
}

export async function ensurePeriodoInSupabase(periodoId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client || !periodoId) return;
  try {
    const { data } = await client.from('periodos_letivos').select('id').eq('id', periodoId).maybeSingle();
    if (!data) {
      const match = INITIAL_PERIODOS_LETIVOS.find((p) => p.id === periodoId);
      await client.from('periodos_letivos').upsert({
        id: periodoId,
        nome: match?.nome || 'ANO LETIVO 2026',
        ano_administrativo: match?.anoAdministrativo || 2026,
        data_inicial: match?.dataInicial || '2026-02-01',
        data_final: match?.dataFinal || '2026-12-18',
        situacao: match?.situacao || 'Ativo',
      });
    }
  } catch (e) {
    console.warn('ensurePeriodoInSupabase warning:', e);
  }
}

export async function ensureParametroInSupabase(parametroId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client || !parametroId) return;
  try {
    const { data } = await client.from('parametros').select('id').eq('id', parametroId).maybeSingle();
    if (!data) {
      const match = INITIAL_PARAMETROS.find((p) => p.id === parametroId);
      if (match) {
        await saveParametro(match);
      } else {
        await client.from('parametros').upsert({
          id: parametroId,
          descricao: 'SISTEMA TRIMESTRAL DE 100 PONTOS',
          medida: 'Nota',
          organizacao_curso: 'Anual',
          tipo_divisao: 'Trimestral',
          quantidade_casas_decimais: 2,
          situacao: 'Ativo',
        });
      }
    }
  } catch (e) {
    console.warn('ensureParametroInSupabase warning:', e);
  }
}

export async function ensureMatrizInSupabase(matrizId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client || !matrizId) return false;
  try {
    const { data } = await client
      .from('matrizes_curriculares')
      .select('id')
      .eq('id', matrizId)
      .maybeSingle();

    if (data && data.id) {
      return true;
    }

    const m = INITIAL_MATRIZES.find((x) => x.id === matrizId);
    if (m?.periodoLetivoId) await ensurePeriodoInSupabase(m.periodoLetivoId);
    if (m?.parametroId) await ensureParametroInSupabase(m.parametroId);

    const row = {
      id: matrizId,
      codigo: m?.codigo || matrizId,
      nome: m?.nome || 'MATRIZ ENSINO FUNDAMENTAL',
      tipo_ensino: m?.tipoEnsino || 'EDUCAÇÃO REGULAR',
      nivel: m?.nivel || 'ENSINO FUNDAMENTAL',
      etapa: m?.etapa || '1º AO 9º ANO',
      curso: m?.curso || 'ENSINO FUNDAMENTAL - 9 ANOS',
      turno: m?.turno || 'MANHÃ / TARDE',
      especificidade: m?.especificidade || 'NÃO SE APLICA',
      ano_administrativo: Number(m?.anoAdministrativo) || 2026,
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
      if (err2) return false;
    }
    return true;
  } catch (e: any) {
    console.warn('Erro ao garantir matriz no Supabase:', e);
    return false;
  }
}

// --- 1. PERÍODOS LETIVOS ---

export async function fetchPeriodosLetivos(escolaId?: string): Promise<{ data: PeriodoLetivo[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { data: [], error: 'Cliente Supabase não configurado.' };

  try {
    let query = client.from('periodos_letivos').select('*').order('ano_administrativo', { ascending: false });
    if (escolaId) {
      query = query.or(`escola_id.eq.${escolaId},escola_id.is.null`);
    }

    const { data, error } = await query;
    if (error) return { data: [], error: error.message };

    if (!data || data.length === 0) {
      for (const p of INITIAL_PERIODOS_LETIVOS) {
        await client.from('periodos_letivos').upsert({
          id: p.id,
          escola_id: p.escolaId || escolaId || null,
          nome: p.nome,
          ano_administrativo: p.anoAdministrativo,
          data_inicial: p.dataInicial || null,
          data_final: p.dataFinal || null,
          situacao: p.situacao,
        });
      }
      const reFetch = await client.from('periodos_letivos').select('*').order('ano_administrativo', { ascending: false });
      if (reFetch.data) {
        return {
          data: reFetch.data.map((item: any) => ({
            id: item.id,
            escolaId: item.escola_id || undefined,
            nome: item.nome,
            anoAdministrativo: item.ano_administrativo,
            dataInicial: item.data_inicial || '',
            dataFinal: item.data_final || '',
            situacao: item.situacao || 'Ativo',
            criadoEm: item.criado_em,
            atualizadoEm: item.atualizado_em,
          })),
          error: null,
        };
      }
    }

    const mapped: PeriodoLetivo[] = (data || []).map((item: any) => ({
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
  } catch (e: any) {
    return { data: [], error: e?.message || 'Erro ao carregar períodos letivos.' };
  }
}

export async function savePeriodoLetivo(periodo: PeriodoLetivo, escolaId?: string): Promise<{ success: boolean; error: string | null }> {
  const targetEscolaId = periodo.escolaId || escolaId;
  const periodoWithEscola = { ...periodo, escolaId: targetEscolaId };

  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Cliente Supabase não configurado.' };

  try {
    const row = {
      id: periodoWithEscola.id,
      escola_id: targetEscolaId || null,
      nome: periodoWithEscola.nome,
      ano_administrativo: Number(periodoWithEscola.anoAdministrativo),
      data_inicial: periodoWithEscola.dataInicial || null,
      data_final: periodoWithEscola.dataFinal || null,
      situacao: periodoWithEscola.situacao,
      atualizado_em: new Date().toISOString(),
    };
    const { error } = await client.from('periodos_letivos').upsert(row);
    if (error) return { success: false, error: error.message };
    return { success: true, error: null };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Falha ao salvar período letivo.' };
  }
}

export async function deletePeriodoLetivo(id: string): Promise<{ success: boolean; error: string | null }> {
  const { data: matrizes } = await fetchMatrizesCurriculares();
  const linkedMatriz = matrizes.find((m) => m.periodoLetivoId === id);
  if (linkedMatriz) {
    return {
      success: false,
      error: `Não é possível excluir este Período Letivo pois ele está em uso pela Matriz Curricular "${linkedMatriz.nome}".`,
    };
  }

  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Cliente Supabase não configurado.' };

  try {
    const { error } = await client.from('periodos_letivos').delete().eq('id', id);
    if (error) return { success: false, error: error.message };
    return { success: true, error: null };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Erro ao excluir período letivo.' };
  }
}

// --- 2. DIVISÕES ---

export async function fetchDivisoes(escolaId?: string): Promise<{ data: Divisao[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { data: [], error: 'Cliente Supabase não configurado.' };

  try {
    let query = client.from('divisoes').select('*').order('ordem', { ascending: true });
    if (escolaId) {
      query = query.or(`escola_id.eq.${escolaId},escola_id.is.null`);
    }

    const { data, error } = await query;
    if (error) return { data: [], error: error.message };

    if (!data || data.length === 0) {
      for (const d of INITIAL_DIVISOES) {
        await client.from('divisoes').upsert({
          id: d.id,
          escola_id: d.escolaId || escolaId || null,
          nome: d.nome,
          tipo: d.tipo,
          ordem: d.ordem,
          recuperacao_final: d.recuperacaoFinal,
          conceito_final: d.conceitoFinal,
          considerar_maior_nota: d.considerarMaiorNota,
          data_inicio: d.dataInicio || null,
          data_fim: d.dataFim || null,
          situacao: d.situacao,
        });
      }
      const reFetch = await client.from('divisoes').select('*').order('ordem', { ascending: true });
      if (reFetch.data) {
        return {
          data: reFetch.data.map((item: any) => ({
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
          })),
          error: null,
        };
      }
    }

    const mapped: Divisao[] = (data || []).map((item: any) => ({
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
  } catch (e: any) {
    return { data: [], error: e?.message || 'Erro ao carregar divisões.' };
  }
}

export async function saveDivisao(divisao: Divisao, escolaId?: string): Promise<{ success: boolean; error: string | null }> {
  const targetEscolaId = divisao.escolaId || escolaId;
  const divisaoWithEscola = { ...divisao, escolaId: targetEscolaId };

  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Cliente Supabase não configurado.' };

  try {
    const row = {
      id: divisaoWithEscola.id,
      escola_id: targetEscolaId || null,
      nome: divisaoWithEscola.nome,
      tipo: divisaoWithEscola.tipo,
      ordem: Number(divisaoWithEscola.ordem) || 1,
      recuperacao_final: divisaoWithEscola.recuperacaoFinal,
      conceito_final: divisaoWithEscola.conceitoFinal,
      considerar_maior_nota: divisaoWithEscola.considerarMaiorNota,
      data_inicio: divisaoWithEscola.dataInicio || null,
      data_fim: divisaoWithEscola.dataFim || null,
      situacao: divisaoWithEscola.situacao,
      atualizado_em: new Date().toISOString(),
    };
    const { error } = await client.from('divisoes').upsert(row);
    if (error) return { success: false, error: error.message };
    return { success: true, error: null };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Falha ao salvar divisão.' };
  }
}

export async function deleteDivisao(id: string): Promise<{ success: boolean; error: string | null }> {
  const { data: parametros } = await fetchParametros();
  const linkedParametro = parametros.find((p) => p.divisoes.some((d) => d.divisaoId === id));
  if (linkedParametro) {
    return {
      success: false,
      error: `Não é possível excluir esta Divisão pois ela está vinculada ao Parâmetro de Matriz Curricular "${linkedParametro.descricao}".`,
    };
  }

  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Cliente Supabase não configurado.' };

  try {
    const { error } = await client.from('divisoes').delete().eq('id', id);
    if (error) return { success: false, error: error.message };
    return { success: true, error: null };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Erro ao excluir divisão.' };
  }
}

// --- 3. PARÂMETROS ---

export async function fetchParametros(escolaId?: string): Promise<{ data: Parametro[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { data: [], error: 'Cliente Supabase não configurado.' };

  try {
    let query = client
      .from('parametros')
      .select('*, parametro_divisoes(*, divisoes(*))')
      .order('id', { ascending: true });

    if (escolaId) {
      query = query.or(`escola_id.eq.${escolaId},escola_id.is.null`);
    }

    const { data: pData, error: pErr } = await query;
    if (pErr) return { data: [], error: pErr.message };

    if (!pData || pData.length === 0) {
      for (const p of INITIAL_PARAMETROS) {
        await saveParametro(p, escolaId);
      }
      const reFetch = await client
        .from('parametros')
        .select('*, parametro_divisoes(*, divisoes(*))')
        .order('id', { ascending: true });
      if (reFetch.data) {
        return {
          data: reFetch.data.map((p: any) => mapParametroRow(p)),
          error: null,
        };
      }
    }

    const mapped: Parametro[] = (pData || []).map((p: any) => mapParametroRow(p));
    return { data: mapped, error: null };
  } catch (e: any) {
    return { data: [], error: e?.message || 'Erro ao carregar parâmetros.' };
  }
}

function mapParametroRow(p: any): Parametro {
  const divList: ParametroDivisaoConfig[] = (p.parametro_divisoes || []).map((pd: any) => ({
    divisaoId: pd.divisao_id,
    divisaoNome: pd.divisoes?.nome || pd.divisao_nome || 'Divisão',
    ordemDivisao: pd.ordem_divisao || 1,
    tipoLancamento: pd.tipo_lancamento || 'Avaliação/Frequência',
    formulaCalculo: pd.formula_calculo || 'Soma',
    valorDivisao: Number(pd.valor_divisao || 0),
    mediaMinima:
      pd.media_minima === null || pd.media_minima === undefined ? null : Number(pd.media_minima),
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
    mediaMinimaAnual:
      p.media_minima_anual === null || p.media_minima_anual === undefined
        ? null
        : Number(p.media_minima_anual),
    situacao: p.situacao || 'Ativo',
    divisoes: divList,
    criadoEm: p.criado_em,
    atualizadoEm: p.atualizado_em,
  };
}

export async function saveParametro(parametro: Parametro, escolaId?: string): Promise<{ success: boolean; error: string | null }> {
  if (!parametro.divisoes || parametro.divisoes.length === 0) {
    return { success: false, error: 'Selecione pelo menos uma divisão ativa para compor o Parâmetro.' };
  }

  const targetEscolaId = parametro.escolaId || escolaId;
  const parametroWithEscola = { ...parametro, escolaId: targetEscolaId };

  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Cliente Supabase não configurado.' };

  try {
    for (const d of parametroWithEscola.divisoes) {
      if (d.divisaoId) {
        await ensureDivisaoInSupabase(d);
      }
    }

    const pRow = {
      id: parametroWithEscola.id,
      escola_id: targetEscolaId || null,
      codigo: parametroWithEscola.codigo || parametroWithEscola.id,
      descricao: parametroWithEscola.descricao,
      medida: parametroWithEscola.medida,
      organizacao_curso: parametroWithEscola.organizacaoCurso,
      tipo_divisao: parametroWithEscola.tipoDivisao,
      quantidade_casas_decimais: Number(parametroWithEscola.quantidadeCasasDecimais) || 2,
      situacao: parametroWithEscola.situacao,
      atualizado_em: new Date().toISOString(),
    };
    const { error: pErr } = await client.from('parametros').upsert(pRow);
    if (pErr) return { success: false, error: pErr.message };

    await client.from('parametro_divisoes').delete().eq('parametro_id', parametroWithEscola.id);

    // A coluna `media_minima` só entra no payload quando já existe configuração
    // (garante compatibilidade com bancos ainda sem o patch) e é enviada em
    // TODAS as linhas, pois o insert em lote exige chaves uniformes.
    const incluirMediaMinima = parametroWithEscola.divisoes.some(
      (d) => typeof d.mediaMinima === 'number'
    );

    const pdRows = parametroWithEscola.divisoes.map((d, index) => ({
      id: `pd-${parametroWithEscola.id}-${d.divisaoId}`,
      parametro_id: parametroWithEscola.id,
      divisao_id: d.divisaoId,
      ordem_divisao: Number(d.ordemDivisao) || index + 1,
      tipo_lancamento: d.tipoLancamento,
      formula_calculo: d.formulaCalculo,
      valor_divisao: Number(d.valorDivisao) || 0,
      data_inicio: d.dataInicio || null,
      data_fim: d.dataFim || null,
      ...(incluirMediaMinima ? { media_minima: d.mediaMinima ?? null } : {}),
    }));

    const { error: pdErr } = await client.from('parametro_divisoes').insert(pdRows);
    if (pdErr) {
      const pdRowsClean = pdRows.map(({ data_inicio, data_fim, ...rest }) => rest);
      const { error: pdErr2 } = await client.from('parametro_divisoes').insert(pdRowsClean);
      if (pdErr2) return { success: false, error: pdErr2.message };
    }

    return { success: true, error: null };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Falha ao salvar parâmetro.' };
  }
}

export async function deleteParametro(id: string): Promise<{ success: boolean; error: string | null }> {
  const { data: matrizes } = await fetchMatrizesCurriculares();
  const linkedMatriz = matrizes.find((m) => m.parametroId === id);
  if (linkedMatriz) {
    return {
      success: false,
      error: `Não é possível excluir este Parâmetro pois ele está em uso pela Matriz Curricular "${linkedMatriz.nome}".`,
    };
  }

  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Cliente Supabase não configurado.' };

  try {
    await client.from('parametro_divisoes').delete().eq('parametro_id', id);
    const { error } = await client.from('parametros').delete().eq('id', id);
    if (error) return { success: false, error: error.message };
    return { success: true, error: null };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Erro ao excluir parâmetro.' };
  }
}

// --- 4. MATRIZ CURRICULAR ---

export async function fetchMatrizesCurriculares(escolaId?: string): Promise<{ data: MatrizCurricular[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { data: [], error: 'Cliente Supabase não configurado.' };

  try {
    let query = client
      .from('matrizes_curriculares')
      .select('*, periodos_letivos(nome), parametros(descricao)')
      .order('id', { ascending: true });

    if (escolaId) {
      query = query.or(`escola_id.eq.${escolaId},escola_id.is.null`);
    }

    const { data, error } = await query;
    if (error) return { data: [], error: error.message };

    if (!data || data.length === 0) {
      for (const m of INITIAL_MATRIZES) {
        await saveMatrizCurricular(m, escolaId);
      }
      const reFetch = await client
        .from('matrizes_curriculares')
        .select('*, periodos_letivos(nome), parametros(descricao)')
        .order('id', { ascending: true });
      if (reFetch.data) {
        return {
          data: reFetch.data.map((m: any) => mapMatrizRow(m)),
          error: null,
        };
      }
    }

    const mapped: MatrizCurricular[] = (data || []).map((m: any) => mapMatrizRow(m));
    return { data: mapped, error: null };
  } catch (e: any) {
    return { data: [], error: e?.message || 'Erro ao carregar matrizes.' };
  }
}

function mapMatrizRow(m: any): MatrizCurricular {
  return {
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
    anoAdministrativo: m.ano_administrativo || 2026,
    periodoLetivoId: m.periodo_letivo_id,
    periodoLetivoNome: m.periodos_letivos?.nome || 'Período Letivo',
    parametroId: m.parametro_id,
    parametroDescricao: m.parametros?.descricao || 'Parâmetro',
    situacao: m.situacao || 'Ativo',
    criadoEm: m.criado_em,
    atualizadoEm: m.atualizado_em,
  };
}

export async function saveMatrizCurricular(matriz: MatrizCurricular, escolaId?: string): Promise<{ success: boolean; error: string | null }> {
  const targetEscolaId = matriz.escolaId || escolaId;
  const matrizWithEscola = { ...matriz, escolaId: targetEscolaId };

  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Cliente Supabase não configurado.' };

  try {
    if (matrizWithEscola.periodoLetivoId) {
      await ensurePeriodoInSupabase(matrizWithEscola.periodoLetivoId);
    }
    if (matrizWithEscola.parametroId) {
      await ensureParametroInSupabase(matrizWithEscola.parametroId);
    }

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
      ano_administrativo: Number(matrizWithEscola.anoAdministrativo) || 2026,
      periodo_letivo_id: matrizWithEscola.periodoLetivoId || null,
      parametro_id: matrizWithEscola.parametroId || null,
      situacao: matrizWithEscola.situacao,
      atualizado_em: new Date().toISOString(),
    };
    const { error } = await client.from('matrizes_curriculares').upsert(row);
    if (error) {
      const rowClean = { ...row, periodo_letivo_id: null, parametro_id: null };
      const { error: err2 } = await client.from('matrizes_curriculares').upsert(rowClean);
      if (err2) return { success: false, error: err2.message };
    }
    return { success: true, error: null };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Falha ao salvar matriz curricular.' };
  }
}

export async function deleteMatrizCurricular(id: string): Promise<{ success: boolean; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Cliente Supabase não configurado.' };

  try {
    await client.from('componentes_curriculares').delete().eq('matriz_id', id);
    const { error } = await client.from('matrizes_curriculares').delete().eq('id', id);
    if (error) return { success: false, error: error.message };
    return { success: true, error: null };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Erro ao excluir matriz.' };
  }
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

export async function fetchComponentesCurriculares(
  matrizId?: string,
  escolaId?: string,
  autoGerarPadrao: boolean = true
): Promise<{ data: ComponenteCurricular[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { data: [], error: 'Cliente Supabase não configurado.' };

  try {
    let query = client.from('componentes_curriculares').select('*').order('ordem_exibicao', { ascending: true });
    if (matrizId) {
      query = query.eq('matriz_id', matrizId);
    }
    if (escolaId) {
      query = query.or(`escola_id.eq.${escolaId},escola_id.is.null`);
    }

    const { data, error } = await query;
    if (error) return { data: [], error: error.message };

    if (matrizId && autoGerarPadrao && (!data || data.length === 0)) {
      await generateDefaultBNCCForMatriz(matrizId, escolaId);
      const reFetch = await client.from('componentes_curriculares').select('*').eq('matriz_id', matrizId).order('ordem_exibicao', { ascending: true });
      if (reFetch.data) {
        return {
          data: reFetch.data.map((c: any) => mapComponenteRow(c)),
          error: null,
        };
      }
    }

    const mapped: ComponenteCurricular[] = (data || []).map((c: any) => mapComponenteRow(c));
    return { data: mapped, error: null };
  } catch (e: any) {
    return { data: [], error: e?.message || 'Erro ao buscar componentes curriculares.' };
  }
}

function mapComponenteRow(c: any): ComponenteCurricular {
  return {
    id: c.id,
    escolaId: c.escola_id || undefined,
    matrizId: c.matriz_id,
    disciplinaId: c.disciplina_id || undefined,
    disciplinaNome: c.disciplina_nome,
    codigoDisciplina: c.codigo_disciplina,
    areaConhecimento: c.area_conhecimento || 'Linguagens',
    tipoComponente: c.tipo_componente || 'BNCC',
    cargaHorariaSemanal: Number(c.carga_horaria_semanal) || 0,
    aulasAnuais: Number(c.aulas_anuais) || (typeof c.carga_horaria_anual === 'number' ? c.carga_horaria_anual : 160),
    cargaHorariaAnual: typeof c.carga_horaria_anual === 'string'
      ? c.carga_horaria_anual
      : `${c.carga_horaria_anual || 160}:00:00`,
    obrigatoria: c.obrigatoria ?? true,
    ordemExibicao: Number(c.ordem_exibicao) || 1,
    situacao: c.situacao || 'Ativo',
    criadoEm: c.criado_em,
    atualizadoEm: c.atualizado_em,
  };
}

export async function saveComponenteCurricular(componente: ComponenteCurricular, escolaId?: string): Promise<{ success: boolean; error: string | null }> {
  const targetEscolaId = componente.escolaId || escolaId;
  const compWithEscola = { ...componente, escolaId: targetEscolaId };

  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Cliente Supabase não configurado.' };

  try {
    await ensureMatrizInSupabase(compWithEscola.matrizId);

    // Vínculo real com `disciplinas`. Só é gravado quando a correspondência é
    // segura (nome exato e, se houver mais de um, nível compatível com a etapa).
    const disciplinaId =
      compWithEscola.disciplinaId ||
      (await resolverDisciplinaDoComponente(compWithEscola.disciplinaNome, compWithEscola.matrizId)) ||
      null;

    const row = {
      id: compWithEscola.id,
      escola_id: targetEscolaId || null,
      matriz_id: compWithEscola.matrizId,
      disciplina_id: disciplinaId,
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

    let { error } = await client.from('componentes_curriculares').upsert(row);

    // Banco ainda sem a coluna de vínculo: salva o componente sem ela.
    if (error && /disciplina_id/i.test(error.message)) {
      const { disciplina_id, ...semVinculo } = row;
      const res = await client.from('componentes_curriculares').upsert(semVinculo);
      error = res.error;
    }

    if (error) {
      // Se der erro de sintaxe por ser coluna INTEGER no Supabase
      if (error.message.includes('invalid input syntax for type integer') || error.message.includes('carga_horaria_anual')) {
        const horasInt = parseInt(String(compWithEscola.cargaHorariaAnual).split(':')[0], 10) || Number(compWithEscola.aulasAnuais) || 0;
        const rowWithInt = { ...row, carga_horaria_anual: horasInt };
        const res = await client.from('componentes_curriculares').upsert(rowWithInt);
        error = res.error;
      }
    }

    if (error && error.message.includes('aulas_anuais')) {
      const { aulas_anuais, ...rowWithoutAulas } = row;
      let res = await client.from('componentes_curriculares').upsert(rowWithoutAulas);
      if (res.error && (res.error.message.includes('invalid input syntax for type integer') || res.error.message.includes('carga_horaria_anual'))) {
        const horasInt = parseInt(String(compWithEscola.cargaHorariaAnual).split(':')[0], 10) || Number(compWithEscola.aulasAnuais) || 0;
        const rowNoAulasInt = { ...rowWithoutAulas, carga_horaria_anual: horasInt };
        res = await client.from('componentes_curriculares').upsert(rowNoAulasInt);
      }
      error = res.error;
    }

    if (error) {
      console.error('Erro Supabase ao salvar componente_curricular:', error.message);
      return { success: false, error: error.message };
    }

    return { success: true, error: null };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Falha ao salvar componente curricular.' };
  }
}

// --- 5b. VÍNCULO REAL ENTRE COMPONENTES, DISCIPLINAS E TURMA_DISCIPLINAS ---
//
// `componentes_curriculares` identifica a disciplina pelo nome, o que confunde
// componentes diferentes com o mesmo nome (ex.: Português do Fundamental I e do
// Fundamental II). O vínculo oficial é `componentes_curriculares.disciplina_id`
// → `disciplinas.id`; a turma usa `turma_disciplinas` (disciplina_id +
// componente_id) e horários/aulas usam `turma_disciplina_id`.

export interface DisciplinaCatalogo {
  id: string;
  nome: string;
  nivel: string | null;
}

function normalizarNome(valor?: string | null): string {
  return (valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/** Nível escolar esperado pela etapa da matriz (ex.: "6º AO 9º ANO" → Fundamental II). */
function nivelDaEtapa(etapa?: string | null): string | null {
  const texto = normalizarNome(etapa);
  if (!texto) return null;
  const faixa = /([1-9])ao([1-9])/.exec(texto) || /([1-9])([1-9])ano/.exec(texto);
  if (faixa) return Number(faixa[1]) <= 5 ? 'Fundamental I' : 'Fundamental II';
  if (/fundamental1|primeiroaoquinto/.test(texto)) return 'Fundamental I';
  if (/fundamental2|sextoaonono/.test(texto)) return 'Fundamental II';
  return null;
}

export async function fetchDisciplinasCatalogo(): Promise<{ data: DisciplinaCatalogo[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { data: [], error: 'Cliente Supabase não configurado.' };

  const { data, error } = await client.from('disciplinas').select('id,nome,nivel').order('nome', { ascending: true });
  if (error) return { data: [], error: error.message };

  return {
    data: (data ?? []).map((d: any) => ({ id: String(d.id), nome: d.nome ?? '', nivel: d.nivel ?? null })),
    error: null,
  };
}

/**
 * Procura a disciplina real do componente. Só devolve id quando há uma única
 * correspondência segura: nome exato; se o nome repetir em mais de um nível,
 * exige que o nível seja o da etapa da matriz. Nunca cria disciplina.
 */
export async function resolverDisciplinaDoComponente(
  disciplinaNome: string,
  matrizId?: string
): Promise<string | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const alvo = normalizarNome(disciplinaNome);
  if (!alvo) return null;

  const [discRes, matrizRes] = await Promise.all([
    client.from('disciplinas').select('id,nome,nivel'),
    matrizId
      ? client.from('matrizes_curriculares').select('nivel,etapa').eq('id', matrizId).maybeSingle()
      : Promise.resolve({ data: null, error: null } as any),
  ]);

  if (discRes.error || !discRes.data) return null;

  const candidatas = (discRes.data as any[]).filter((d) => normalizarNome(d.nome) === alvo);
  if (candidatas.length === 0) return null;
  if (candidatas.length === 1) return String(candidatas[0].id);

  const nivel = nivelDaEtapa(matrizRes?.data?.etapa) || matrizRes?.data?.nivel || null;
  if (!nivel) return null;
  const compativeis = candidatas.filter((d) => normalizarNome(d.nivel) === normalizarNome(nivel));
  return compativeis.length === 1 ? String(compativeis[0].id) : null;
}

export interface DiagnosticoVinculosDisciplinas {
  componentes: { total: number; vinculados: number; semVinculo: number; ambiguos: number };
  horarios: { total: number; vinculados: number; semVinculo: number; invalidos: number };
  aulas: { total: number; semVinculo: number; seguras: number; pendentes: number };
  turmaDisciplinas: { total: number; semComponente: number; nomesDivergentes: number };
  colunas: { componenteDisciplinaId: boolean; horarioTurmaDisciplinaId: boolean };
}

/** Diagnóstico somente leitura dos vínculos de disciplina da escola. */
export async function diagnosticarVinculosDisciplinas(
  escolaId: string
): Promise<{ data: DiagnosticoVinculosDisciplinas | null; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: 'Cliente Supabase não configurado.' };
  if (!escolaId) return { data: null, error: 'Escola não informada.' };

  try {
    const [compRes, discRes, turmasRes] = await Promise.all([
      client.from('componentes_curriculares').select('*').or(`escola_id.eq.${escolaId},escola_id.is.null`),
      client.from('disciplinas').select('id,nome,nivel'),
      client.from('turmas').select('id').eq('escola_id', escolaId),
    ]);
    if (compRes.error) return { data: null, error: `Erro ao consultar componentes: ${compRes.error.message}` };
    if (discRes.error) return { data: null, error: `Erro ao consultar disciplinas: ${discRes.error.message}` };
    if (turmasRes.error) return { data: null, error: `Erro ao consultar turmas: ${turmasRes.error.message}` };

    const turmaIds = (turmasRes.data ?? []).map((t: any) => String(t.id));
    const disciplinas = (discRes.data ?? []) as any[];
    const componentes = (compRes.data ?? []) as any[];
    const colunaComponente = componentes.some((c) => Object.prototype.hasOwnProperty.call(c, 'disciplina_id'));

    const tdRes = turmaIds.length
      ? await client.from('turma_disciplinas').select('id,turma_id,disciplina_id,professor_id,componente_id').in('turma_id', turmaIds)
      : { data: [], error: null as any };
    if (tdRes.error) return { data: null, error: `Erro ao consultar turma_disciplinas: ${tdRes.error.message}` };

    const horariosSemVinculo = 'id,turma_id,turma_disciplina_id';
    let horRes: any = turmaIds.length
      ? await client.from('horarios').select(horariosSemVinculo).in('turma_id', turmaIds)
      : { data: [], error: null };
    let colunaHorario = !horRes.error;
    if (horRes.error && /turma_disciplina_id/i.test(horRes.error.message)) {
      colunaHorario = false;
      horRes = turmaIds.length
        ? await client.from('horarios').select('id,turma_id').in('turma_id', turmaIds)
        : { data: [], error: null };
    }
    if (horRes.error) return { data: null, error: `Erro ao consultar horários: ${horRes.error.message}` };

    // Lê todas as aulas da escola em páginas de 1000 (limite padrão do PostgREST).
    const aulas: any[] = [];
    if (turmaIds.length) {
      for (let offset = 0; ; offset += 1000) {
        const pagina = await client
          .from('aulas')
          .select('id,turma_id,turma_disciplina_id,professor_id')
          .in('turma_id', turmaIds)
          .order('id', { ascending: true })
          .range(offset, offset + 999);
        if (pagina.error) return { data: null, error: `Erro ao consultar aulas: ${pagina.error.message}` };
        aulas.push(...((pagina.data ?? []) as any[]));
        if ((pagina.data ?? []).length < 1000) break;
      }
    }

    const tds = (tdRes.data ?? []) as any[];
    const tdIds = new Set(tds.map((r) => String(r.id)));
    const compById = new Map(componentes.map((c) => [String(c.id), c]));
    const discById = new Map(disciplinas.map((d) => [String(d.id), d]));

    const porNome = new Map<string, number>();
    disciplinas.forEach((d) => {
      const chave = normalizarNome(d.nome);
      porNome.set(chave, (porNome.get(chave) || 0) + 1);
    });

    const comVinculo = componentes.filter((c) => c.disciplina_id).length;
    const ambiguos = componentes.filter(
      (c) => !c.disciplina_id && (porNome.get(normalizarNome(c.disciplina_nome)) || 0) > 1
    ).length;

    let horariosVinculados = 0;
    let horariosInvalidos = 0;
    for (const h of (horRes.data ?? []) as any[]) {
      if (!h.turma_disciplina_id) continue;
      if (tdIds.has(String(h.turma_disciplina_id))) horariosVinculados += 1;
      else horariosInvalidos += 1;
    }

    let aulasSeguras = 0;
    let aulasPendentes = 0;
    for (const a of aulas) {
      if (a.turma_disciplina_id) continue;
      const candidatas = tds.filter(
        (r) => String(r.turma_id) === String(a.turma_id) && a.professor_id && String(r.professor_id) === String(a.professor_id)
      );
      if (candidatas.length === 1) aulasSeguras += 1;
      else aulasPendentes += 1;
    }

    const semComponente = tds.filter((r) => !r.componente_id).length;
    const nomesDivergentes = tds.filter((r) => {
      if (!r.componente_id) return false;
      const comp = compById.get(String(r.componente_id));
      const disc = discById.get(String(r.disciplina_id));
      if (!comp || !disc) return false;
      return normalizarNome(comp.disciplina_nome) !== normalizarNome(disc.nome);
    }).length;

    const totalAulas = aulas.length;
    const totalHorarios = (horRes.data ?? []).length;

    return {
      data: {
        componentes: {
          total: componentes.length,
          vinculados: comVinculo,
          semVinculo: componentes.length - comVinculo,
          ambiguos,
        },
        horarios: {
          total: totalHorarios,
          vinculados: horariosVinculados,
          semVinculo: totalHorarios - horariosVinculados - horariosInvalidos,
          invalidos: horariosInvalidos,
        },
        aulas: {
          total: totalAulas,
          semVinculo: aulasSeguras + aulasPendentes,
          seguras: aulasSeguras,
          pendentes: aulasPendentes,
        },
        turmaDisciplinas: { total: tds.length, semComponente, nomesDivergentes },
        colunas: { componenteDisciplinaId: colunaComponente, horarioTurmaDisciplinaId: colunaHorario },
      },
      error: null,
    };
  } catch (e: any) {
    return { data: null, error: e?.message || 'Falha no diagnóstico de vínculos de disciplina.' };
  }
}

export async function deleteComponenteCurricular(id: string): Promise<{ success: boolean; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Cliente Supabase não configurado.' };

  try {
    const { error } = await client.from('componentes_curriculares').delete().eq('id', id);
    if (error) return { success: false, error: error.message };
    return { success: true, error: null };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Erro ao excluir componente curricular.' };
  }
}

export async function generateDefaultBNCCForMatriz(matrizId: string, escolaId?: string): Promise<{ success: boolean; count: number; error: string | null }> {
  const componentes: ComponenteCurricular[] = DEFAULT_BNCC_DISCIPLINAS.map((def, i) => ({
    id: `comp-${matrizId}-${i + 1}`,
    matrizId,
    escolaId,
    ...def,
    situacao: 'Ativo',
  }));

  let savedCount = 0;
  for (const comp of componentes) {
    const res = await saveComponenteCurricular(comp, escolaId);
    if (res.success) savedCount++;
  }

  return { success: true, count: savedCount, error: null };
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

// --- 6. METAS DE AULAS POR DISCIPLINA/DIVISÃO (MATRIZ CURRICULAR) ---
//
// A meta configurada na matriz usa a MESMA tabela do SIDED+ (`metas_aulas`),
// acrescentando o componente curricular e a divisão. As linhas operacionais do
// SIDED+ (turma_id / turma_disciplina_id / trimestre) permanecem intactas.

export interface MetaAulaMatriz {
  componenteCurricularId: string;
  divisaoId: string;
  totalAulas: number | null;
}

/** UUID v4 para bases onde `metas_aulas.id` é UUID e não tem default. */
function novoIdMeta(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export async function fetchMetasAulasMatriz(
  componenteIds: string[]
): Promise<{ data: MetaAulaMatriz[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { data: [], error: 'Cliente Supabase não configurado.' };
  if (componenteIds.length === 0) return { data: [], error: null };

  try {
    const { data, error } = await client
      .from('metas_aulas')
      .select('id,componente_curricular_id,divisao_id,total_aulas')
      .in('componente_curricular_id', componenteIds);

    if (error) return { data: [], error: error.message };

    return {
      data: (data || [])
        .filter((row: any) => row.componente_curricular_id && row.divisao_id)
        .map((row: any) => ({
          componenteCurricularId: row.componente_curricular_id,
          divisaoId: row.divisao_id,
          totalAulas:
            row.total_aulas === null || row.total_aulas === undefined
              ? null
              : Number(row.total_aulas),
        })),
      error: null,
    };
  } catch (e: any) {
    return { data: [], error: e?.message || 'Erro ao carregar metas de aulas da matriz.' };
  }
}

export interface MetaAulaMatrizPayload {
  componenteCurricularId: string;
  /** Chave única da meta: a divisão. Não há mais dependência de `trimestre`/ordem. */
  divisaoId: string;
  /** Só usado como fallback em bancos antigos com `trimestre` NOT NULL (1..3). */
  ordemDivisao?: number;
  /** null limpa a meta da disciplina naquela divisão. */
  totalAulas: number | null;
}

/** Ordem 1 a 3: único intervalo aceito pela coluna legada `metas_aulas.trimestre`. */
function aceitaTrimestreLegado(ordem: number): boolean {
  return Number.isInteger(ordem) && ordem >= 1 && ordem <= 3;
}

export async function saveMetasAulasMatriz(
  metas: MetaAulaMatrizPayload[],
  escolaId?: string
): Promise<{ success: boolean; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Cliente Supabase não configurado.' };

  try {
    // A chave lógica é (componente_curricular_id, divisao_id). `metas_aulas.id`
    // pode ser TEXT (id determinístico) ou UUID (default do banco), por isso a
    // linha é localizada por componente/divisão e o id só entra se o banco exigir.
    const filtroMeta = (meta: MetaAulaMatrizPayload) =>
      client
        .from('metas_aulas')
        .select('id')
        .eq('componente_curricular_id', meta.componenteCurricularId)
        .eq('divisao_id', meta.divisaoId)
        .is('turma_disciplina_id', null);

    // Insere a meta sem `trimestre`. Bancos antigos com a coluna `trimestre`
    // NOT NULL / limitada a 1..3 recebem um retry legado (ver abaixo).
    const inserirMeta = async (base: Record<string, any>, ordemDivisao?: number) => {
      let row: Record<string, any> = { ...base };
      let { error } = await client.from('metas_aulas').insert(row);
      if (!error) return null;

      // Bancos onde `metas_aulas.id` não tem default: gera o identificador.
      if (/null value in column "id"/i.test(error.message)) {
        row = { ...row, id: novoIdMeta() };
        ({ error } = await client.from('metas_aulas').insert(row));
        if (!error) return null;
      }

      if (/trimestre/i.test(error.message)) {
        // Compatibilidade: base antiga sem o patch SQL. Grava o trimestre
        // legado quando a ordem cabe nele (1..3).
        if (aceitaTrimestreLegado(Number(ordemDivisao))) {
          const retry = await client
            .from('metas_aulas')
            .insert({ ...row, trimestre: String(Number(ordemDivisao)) });
          if (!retry.error) return null;
          return retry.error.message;
        }
        return 'A coluna metas_aulas.trimestre ainda bloqueia esta divisão. Execute o SQL entregue para liberar metas por divisão.';
      }

      return error.message;
    };

    for (const meta of metas) {
      if (meta.totalAulas === null) {
        const { error } = await client
          .from('metas_aulas')
          .delete()
          .eq('componente_curricular_id', meta.componenteCurricularId)
          .eq('divisao_id', meta.divisaoId)
          .is('turma_disciplina_id', null);
        if (error) return { success: false, error: error.message };
        continue;
      }

      const row = {
        escola_id: escolaId || null,
        componente_curricular_id: meta.componenteCurricularId,
        divisao_id: meta.divisaoId,
        total_aulas: Math.round(Number(meta.totalAulas)),
      };

      const { data: existentes, error: selErr } = await filtroMeta(meta);
      if (selErr) return { success: false, error: selErr.message };

      if (existentes && existentes.length > 0) {
        const { error } = await client
          .from('metas_aulas')
          .update(row)
          .eq('componente_curricular_id', meta.componenteCurricularId)
          .eq('divisao_id', meta.divisaoId)
          .is('turma_disciplina_id', null);
        if (error) return { success: false, error: error.message };
        continue;
      }

      const erroInsert = await inserirMeta(row, meta.ordemDivisao);
      if (erroInsert) return { success: false, error: erroInsert };
    }

    return { success: true, error: null };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Falha ao salvar metas de aulas da matriz.' };
  }
}

// --- 7. MÉDIAS MÍNIMAS DO PARÂMETRO PEDAGÓGICO ---

export async function saveMediasParametro(
  parametroId: string,
  mediaMinimaAnual: number | null,
  divisoes: { divisaoId: string; mediaMinima: number | null }[]
): Promise<{ success: boolean; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { success: false, error: 'Cliente Supabase não configurado.' };
  if (!parametroId) return { success: false, error: 'Parâmetro pedagógico não informado.' };

  try {
    const { error: pErr } = await client
      .from('parametros')
      .update({ media_minima_anual: mediaMinimaAnual })
      .eq('id', parametroId);
    if (pErr) return { success: false, error: pErr.message };

    for (const divisao of divisoes) {
      const { error } = await client
        .from('parametro_divisoes')
        .update({ media_minima: divisao.mediaMinima })
        .eq('parametro_id', parametroId)
        .eq('divisao_id', divisao.divisaoId);
      if (error) return { success: false, error: error.message };
    }

    return { success: true, error: null };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Falha ao salvar médias mínimas.' };
  }
}
