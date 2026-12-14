import type { KeyboardEvent } from 'react';

// Enter vai para o campo de baixo, na mesma coluna. Usar no <tbody>.
export function enterParaBaixo(e: KeyboardEvent<HTMLTableSectionElement>) {
  const campo = e.target;
  if (e.key !== 'Enter' || !(campo instanceof HTMLInputElement)) return;
  e.preventDefault();

  const celula = campo.closest('td');
  let linha = celula?.parentElement?.nextElementSibling as HTMLTableRowElement | null | undefined;

  // Pula as linhas com campo bloqueado
  while (celula && linha) {
    const proximo = linha.cells[celula.cellIndex]?.querySelector<HTMLInputElement>('input:not(:disabled)');
    if (proximo) {
      proximo.focus();
      proximo.select();
      return;
    }
    linha = linha.nextElementSibling as HTMLTableRowElement | null;
  }
}
