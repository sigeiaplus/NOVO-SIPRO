// Filtro único de Ano letivo do sistema.
//
// Um só campo: o ano letivo é o ano do período letivo da escola
// (a coluna antiga `ano_administrativo` no banco é esse mesmo ano,
// mapeada na leitura; na tela não existe campo duplo).
// O período escolhido escopa turmas, divisões, parâmetros, matriz e
// as telas relacionadas. Ano encerrado aparece no filtro com a
// situação "Encerrado" e fica somente consulta; ano novo começa sem
// misturar com o anterior, sem apagar nada.

export interface AnoLetivoOpcao {
  periodoId: string;
  nome: string;
  ano: number;
  situacao: string; // 'Ativo' | 'Inativo' | 'Encerrado'
  encerrado: boolean;
}

const chave = (escolaId: string) => `sirede_ano_letivo_periodo_${escolaId}`;
const chaveAno = (escolaId: string) => `sirede_ano_letivo_ano_${escolaId}`;

export function periodoAnoLetivoSelecionado(escolaId?: string | null): string {
  if (!escolaId) return '';
  try {
    return localStorage.getItem(chave(escolaId)) || '';
  } catch {
    return '';
  }
}

export function selecionarPeriodoAnoLetivo(escolaId: string, periodoId: string, ano?: number) {
  try {
    if (periodoId) localStorage.setItem(chave(escolaId), periodoId);
    else localStorage.removeItem(chave(escolaId));
    if (ano) localStorage.setItem(chaveAno(escolaId), String(ano));
    else if (!periodoId) localStorage.removeItem(chaveAno(escolaId));
  } catch {}
  window.dispatchEvent(
    new CustomEvent('sirede:ano-letivo-selecionado', { detail: { escolaId, periodoId, ano } }),
  );
}

/** Ano (número) do filtro global; 0 quando ainda não escolhido. */
export function anoLetivoSelecionado(escolaId?: string | null): number {
  if (!escolaId) return 0;
  try {
    return Number(localStorage.getItem(chaveAno(escolaId))) || 0;
  } catch {
    return 0;
  }
}

/** Padrão: ano mais recente ainda não encerrado; sem nenhum, o mais recente. */
export function periodoPadraoAnoLetivo(opcoes: AnoLetivoOpcao[]): AnoLetivoOpcao | null {
  if (!opcoes.length) return null;
  const ordenadas = [...opcoes].sort((a, b) => b.ano - a.ano);
  return ordenadas.find((o) => !o.encerrado) ?? ordenadas[0];
}

export function rotuloAnoLetivo(opcao: AnoLetivoOpcao): string {
  return `${opcao.ano} — ${opcao.nome} · ${opcao.situacao}`;
}
