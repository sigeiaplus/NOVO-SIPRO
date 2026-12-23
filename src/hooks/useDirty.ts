import { useMemo } from 'react';

/**
 * Botão salvar padrão do SIREDE: sem alteração fica inabilitado,
 * alterando habilita, desfazendo a alteração inabilita de novo.
 *
 * const { dirty } = useDirty(valoresAtuais, valoresCarregados);
 * <button disabled={!dirty || salvando}>Salvar</button>
 *
 * A comparação é pelo conteúdo (não pela identidade do objeto), com
 * chaves ordenadas: montar o mesmo objeto em outra ordem não conta
 * como alteração. `null`/`undefined`/`''` de campo vazio devem ser
 * normalizados pela tela antes (ex.: falta vazia = 0) quando os dois
 * lados representam a mesma coisa.
 */
export function snapshotEstavel(valor: unknown): string {
  if (valor === null || valor === undefined) return 'null';
  if (typeof valor === 'number') return Number.isFinite(valor) ? String(valor) : 'null';
  if (typeof valor === 'boolean' || typeof valor === 'string') return JSON.stringify(valor);
  if (Array.isArray(valor)) return `[${valor.map(snapshotEstavel).join(',')}]`;
  if (typeof valor === 'object') {
    const entradas = Object.entries(valor as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${JSON.stringify(k)}:${snapshotEstavel(v)}`);
    return `{${entradas.join(',')}}`;
  }
  return JSON.stringify(String(valor));
}

export function useDirty<T>(atual: T, inicial: T): { dirty: boolean } {
  const dirty = useMemo(
    () => snapshotEstavel(atual) !== snapshotEstavel(inicial),
    [atual, inicial]
  );
  return { dirty };
}

export default useDirty;
