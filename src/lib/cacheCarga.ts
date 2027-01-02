/**
 * Cache curto de carga, só na memória da aba.
 *
 * Serve para a mesma lista não ser buscada de novo a cada tela:
 * o Início já busca as turmas, o Enturmar reusava nada e buscava
 * tudo outra vez. Chave sempre com escola (e ano letivo quando a
 * consulta é do ano), para nunca mostrar dado de outra escola.
 * Nada vai para localStorage: fechou a aba, acabou o cache.
 * Erro nunca fica guardado e gravação invalida a chave na hora.
 */

interface Entrada<T> {
  em: number;
  valor: T;
}

const guardados = new Map<string, Entrada<unknown>>();
const emAndamento = new Map<string, Promise<unknown>>();

const temErro = (valor: unknown): boolean =>
  Boolean(valor && typeof valor === 'object' && (valor as { error?: unknown }).error);

export async function comCacheCarga<T>(
  chave: string,
  validadeMs: number,
  buscar: () => Promise<T>,
  forcar = false,
): Promise<T> {
  if (!forcar) {
    const guardado = guardados.get(chave) as Entrada<T> | undefined;
    if (guardado && Date.now() - guardado.em < validadeMs) return guardado.valor;
    const andando = emAndamento.get(chave) as Promise<T> | undefined;
    if (andando) return andando;
  }
  const promessa = buscar()
    .then((valor) => {
      if (!temErro(valor)) guardados.set(chave, { em: Date.now(), valor });
      return valor;
    })
    .finally(() => {
      if (emAndamento.get(chave) === promessa) emAndamento.delete(chave);
    });
  emAndamento.set(chave, promessa);
  return promessa;
}

/** Apaga tudo que começa com o prefixo (ex.: "turmas:<escolaId>"). */
export function invalidarCacheCarga(prefixo: string): void {
  for (const chave of [...guardados.keys()]) {
    if (chave.startsWith(prefixo)) guardados.delete(chave);
  }
  for (const chave of [...emAndamento.keys()]) {
    if (chave.startsWith(prefixo)) emAndamento.delete(chave);
  }
}
