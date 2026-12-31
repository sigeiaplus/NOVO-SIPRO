// Planejamento (Pedagógico): habilidades consultadas pela secretaria e
// pelos professores; só a secretaria cria habilidade nova. Tabelas
// fechadas, só pela Edge admin-planejamento (sessão, papel e escola
// conferidos no servidor, que também diz se pode criar).

import { getSupabaseClient, isSupabaseReady } from './supabase';
import { limparMensagemTecnica } from './mensagemLimpa';

export interface Habilidade {
  id: string;
  codigo: string;
  descricao: string;
  etapa: string;
  anos: string[];
  area: string;
  componente: string;
  unidadeTematica: string;
  objetos: string[];
  criadaNaEscola: boolean;
}

export interface NovaHabilidade {
  codigo: string;
  descricao: string;
  etapa: string;
  anos: string[];
  componente: string;
}

export interface FiltrosHabilidades {
  /** Etapas agregadas gravadas (educacao_infantil, ensino_fundamental, ensino_medio). */
  etapas: string[];
  componentes: string[];
  /** Contagem por etapa agregada, para mostrar no seletor. */
  contagensEtapaAgregada: Record<string, number>;
  /** Contagem por etapa (ano) dentro da agregada, chave "etapa|numero". */
  contagensEtapa: Record<string, number>;
  podeCriar: boolean;
}

export interface ListaHabilidades {
  habilidades: Habilidade[];
  total: number;
  pagina: number;
  totalPaginas: number;
  podeCriar: boolean;
}

async function chamar(body: Record<string, unknown>) {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { data: null as any, error: 'Sistema indisponível no momento. Tente novamente.' };
  }
  const { data, error } = await client.functions.invoke('admin-planejamento', { body });
  if (error) {
    let msg = String((error as any)?.message || '');
    try {
      const corpo = await (error as any)?.context?.json?.();
      if (corpo?.erro) msg = String(corpo.erro);
    } catch {}
    return { data: null, error: limparMensagemTecnica(msg) || 'Erro ao comunicar com o servidor. Tente novamente.' };
  }
  if (data?.erro) return { data: null, error: String(data.erro) };
  return { data, error: null };
}

/** Anos e objetos podem vir como lista ou texto único: a tela usa lista. */
const comoLista = (valor: unknown): string[] => {
  if (Array.isArray(valor)) {
    return valor.map((item) => String(item ?? '').trim()).filter(Boolean);
  }
  const texto = String(valor ?? '').trim();
  return texto ? [texto] : [];
};

const normalizarHabilidade = (bruta: any): Habilidade => ({
  id: String(bruta?.id ?? ''),
  codigo: String(bruta?.codigo ?? ''),
  descricao: String(bruta?.descricao ?? ''),
  etapa: String(bruta?.etapa ?? ''),
  anos: comoLista(bruta?.anos),
  area: String(bruta?.area ?? bruta?.areaConhecimento ?? ''),
  componente: String(bruta?.componente ?? ''),
  unidadeTematica: String(bruta?.unidadeTematica ?? ''),
  objetos: comoLista(bruta?.objetos ?? bruta?.objetosConhecimento),
  criadaNaEscola: Boolean(bruta?.criadaNaEscola),
});

export async function fetchFiltrosHabilidades(escolaId: string) {
  const res = await chamar({ acao: 'filtros', escolaId });
  const contagens = (valor: unknown): Record<string, number> =>
    valor && typeof valor === 'object'
      ? Object.fromEntries(
          Object.entries(valor as Record<string, unknown>)
            .map(([chave, total]) => [chave, Number(total) || 0]),
        )
      : {};
  const data: FiltrosHabilidades | null = res.data
    ? {
        etapas: comoLista(res.data.etapasAgregadas ?? res.data.etapas),
        componentes: comoLista(res.data.componentes),
        contagensEtapaAgregada: contagens(res.data.contagensEtapaAgregada),
        contagensEtapa: contagens(res.data.contagensEtapa),
        podeCriar: Boolean(res.data.podeCriar),
      }
    : null;
  return { data, error: res.error };
}

export async function listarHabilidades(
  escolaId: string,
  filtros: {
    /** Etapa agregada (educacao_infantil, ensino_fundamental, ensino_medio). */
    etapa?: string;
    /** Etapa dentro da agregada: número do ano (1º, 2º, ...). */
    etapaAno?: string;
    componente?: string;
    busca?: string;
    pagina?: number;
    porPagina?: number;
  } = {},
) {
  const res = await chamar({
    acao: 'listar',
    escolaId,
    etapaAgregada: filtros.etapa ?? '',
    etapaAno: filtros.etapaAno ?? '',
    componente: filtros.componente ?? '',
    busca: filtros.busca ?? '',
    pagina: filtros.pagina ?? 1,
    porPagina: filtros.porPagina ?? 20,
  });
  const data: ListaHabilidades | null = res.data
    ? {
        habilidades: (Array.isArray(res.data.habilidades) ? res.data.habilidades : [])
          .map(normalizarHabilidade),
        total: Number(res.data.total ?? 0),
        pagina: Number(res.data.pagina ?? filtros.pagina ?? 1),
        totalPaginas: Math.max(1, Number(res.data.totalPaginas ?? 1)),
        podeCriar: Boolean(res.data.podeCriar),
      }
    : null;
  return { data, error: res.error };
}

export async function criarHabilidade(escolaId: string, habilidade: NovaHabilidade) {
  const res = await chamar({ acao: 'criar', escolaId, habilidade });
  return {
    data: res.data?.habilidade ? normalizarHabilidade(res.data.habilidade) : null,
    error: res.error,
  };
}
