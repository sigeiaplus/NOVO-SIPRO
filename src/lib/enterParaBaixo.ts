import type { KeyboardEvent } from 'react';

// Enter e seta para baixo vão para o campo de baixo, na mesma coluna.
// Seta para cima volta; esquerda/direita andam na linha. Campo
// bloqueado é pulado. Usar no contêiner da planilha de Avaliações.
export function enterParaBaixo(e: KeyboardEvent<HTMLElement>) {
  const campo = e.target;
  if (!(campo instanceof HTMLInputElement)) return;
  const teclas = ['Enter', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'];
  if (!teclas.includes(e.key)) return;
  e.preventDefault();

  const celula = campo.closest('td');
  const linhaAtual = celula?.parentElement as HTMLTableRowElement | null | undefined;
  if (!celula || !linhaAtual) return;

  const focar = (proximo: HTMLInputElement | null | undefined) => {
    if (!proximo) return false;
    proximo.focus();
    proximo.select();
    return true;
  };

  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    const campos = Array.from(linhaAtual.querySelectorAll<HTMLInputElement>('input:not(:disabled)'));
    const indice = campos.indexOf(campo);
    const destino = e.key === 'ArrowRight' ? campos[indice + 1] : campos[indice - 1];
    focar(destino);
    return;
  }

  const paraBaixo = e.key === 'Enter' || e.key === 'ArrowDown';
  let linha = (paraBaixo ? linhaAtual.nextElementSibling : linhaAtual.previousElementSibling) as HTMLTableRowElement | null;
  while (linha) {
    const proximo = linha.cells?.[celula.cellIndex]?.querySelector<HTMLInputElement>('input:not(:disabled)');
    if (focar(proximo)) return;
    linha = (paraBaixo ? linha.nextElementSibling : linha.previousElementSibling) as HTMLTableRowElement | null;
  }
}
