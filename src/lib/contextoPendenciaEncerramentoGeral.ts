export interface ContextoPendenciaEncerramentoGeral {
  tipo: string;
  titulo: string;
  view: string;
  escolaId: string;
  periodoId: string;
  periodoNome: string;
  ano: number;
  quantidade: number;
  turmaId?: string | null;
  turmaNome?: string | null;
  alunoId?: string | null;
  disciplinaId?: string | null;
  turmaDisciplinaId?: string | null;
  divisaoId?: string | null;
  criadoEm: number;
}

const CHAVE = 'sirede:encerramento-geral:contexto-pendencia';
const VALIDADE_MS = 5 * 60 * 1000;

/**
 * Guarda, só nesta aba e por poucos minutos, de qual pendência do
 * Encerramento geral a pessoa veio. A tela de destino usa o período para
 * pré-selecionar quando ela tem esse filtro; nada acadêmico é gravado aqui.
 */
export function guardarContextoPendenciaEncerramentoGeral(
  contexto: Omit<ContextoPendenciaEncerramentoGeral, 'criadoEm'>,
) {
  try {
    sessionStorage.setItem(CHAVE, JSON.stringify({ ...contexto, criadoEm: Date.now() }));
  } catch {
    // Sem sessionStorage, o botão Resolver segue só com a navegação.
  }
}

export function consumirContextoPendenciaEncerramentoGeral(
  view: string,
): ContextoPendenciaEncerramentoGeral | null {
  try {
    const bruto = sessionStorage.getItem(CHAVE);
    if (!bruto) return null;
    const contexto = JSON.parse(bruto) as ContextoPendenciaEncerramentoGeral;
    if (
      contexto.view !== view
      || !contexto.periodoId
      || Date.now() - Number(contexto.criadoEm || 0) > VALIDADE_MS
    ) {
      if (Date.now() - Number(contexto.criadoEm || 0) > VALIDADE_MS) {
        sessionStorage.removeItem(CHAVE);
      }
      return null;
    }
    sessionStorage.removeItem(CHAVE);
    return contexto;
  } catch {
    return null;
  }
}
