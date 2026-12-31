import dadosVersao from '../versao.json';

/**
 * Fonte única da versão do SIREDE.
 *
 * O número mora só em src/versao.json. O menu lateral e o card de
 * atualização leem daqui, e a publicação gera o /versao.json público
 * a partir do mesmo arquivo (vite.config.ts). Cada update publicado
 * sobe um número: v0.0, v0.1, v0.2... Só vira v1.0 quando Henrique
 * decidir.
 */
export const VERSAO_ATUAL: string = dadosVersao.versao || 'v0.0';

/** "v0.10" -> [0, 10]. Versão fora do padrão vira lista vazia. */
export function partesDaVersao(versao: string): number[] {
  const limpa = String(versao || '').trim().replace(/^v/i, '');
  if (!/^\d+(\.\d+)*$/.test(limpa)) return [];
  return limpa.split('.').map((parte) => Number(parte));
}

/** Compara duas versões: negativo, zero ou positivo. */
export function compararVersoes(a: string, b: string): number {
  const pa = partesDaVersao(a);
  const pb = partesDaVersao(b);
  const tamanho = Math.max(pa.length, pb.length);
  for (let i = 0; i < tamanho; i += 1) {
    const diferenca = (pa[i] || 0) - (pb[i] || 0);
    if (diferenca !== 0) return diferenca;
  }
  return 0;
}

export function versaoMaisNova(publicada: string, atual: string = VERSAO_ATUAL): boolean {
  return partesDaVersao(publicada).length > 0 && compararVersoes(publicada, atual) > 0;
}

/** "Mais tarde" adia aquela versão por 6 horas, igual ao Buraco. */
export const ADIAMENTO_ATUALIZACAO_MS = 6 * 60 * 60 * 1000;

const chaveAdiamento = (versao: string) => `sirede_atualizacao_adiada_${versao}`;

/** Até quando o aviso desta versão está adiado (0 = não adiado). */
export function adiadoAte(versao: string): number {
  try {
    const valor = Number(localStorage.getItem(chaveAdiamento(versao)) || 0);
    return Number.isFinite(valor) ? valor : 0;
  } catch {
    return 0;
  }
}

export function adiarAtualizacao(versao: string, agora: number = Date.now()): number {
  const ate = agora + ADIAMENTO_ATUALIZACAO_MS;
  try {
    localStorage.setItem(chaveAdiamento(versao), String(ate));
  } catch {
    // Sem armazenamento, o card só some nesta abertura.
  }
  return ate;
}

/**
 * Mostra o card só para versão mais nova e fora do adiamento.
 * Versão ainda mais nova tem chave própria, então o aviso volta
 * mesmo dentro das 6 horas da anterior.
 */
export function deveMostrarAtualizacao(
  publicada: string,
  atual: string = VERSAO_ATUAL,
  agora: number = Date.now(),
): boolean {
  if (!versaoMaisNova(publicada, atual)) return false;
  return adiadoAte(publicada) <= agora;
}
