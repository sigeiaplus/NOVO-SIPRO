// toastGlobal.ts — mensagens padrão do SIREDE (sucesso / erro / atenção /
// informação). Qualquer tela ou lib avisa por aqui, sem prop e sem
// alert(): o ToastGlobalHost (montado uma vez no App) escuta o evento
// de janela e mostra o card padrão. Tipos antigos ('warning'/'info')
// continuam valendo: warning = atenção.
export type TipoToast = 'success' | 'error' | 'warning' | 'info';

export interface ToastGlobalDetalhe {
  mensagem: string;
  tipo: TipoToast;
  titulo?: string;
}

export const EVENTO_TOAST_SIREDE = 'sirede:toast';

/** Tira emoji/marcador do começo ("✅ ...", "❌ ..."): o ícone do card já diz o tipo. */
export function limparMensagemToast(mensagem: string): string {
  return String(mensagem ?? '')
    .replace(/^[\s✅❌⚠️✔️✖️•-]+/u, '')
    .trim();
}

export function mostrarToast(mensagem: string, tipo: TipoToast = 'success', titulo?: string): void {
  const texto = limparMensagemToast(mensagem);
  if (!texto || typeof window === 'undefined') return;
  const detalhe: ToastGlobalDetalhe = { mensagem: texto, tipo, titulo };
  window.dispatchEvent(new CustomEvent<ToastGlobalDetalhe>(EVENTO_TOAST_SIREDE, { detail: detalhe }));
}

export const mostrarSucesso = (mensagem: string, titulo?: string) => mostrarToast(mensagem, 'success', titulo);
export const mostrarErro = (mensagem: string, titulo?: string) => mostrarToast(mensagem, 'error', titulo);
export const mostrarAtencao = (mensagem: string, titulo?: string) => mostrarToast(mensagem, 'warning', titulo);
export const mostrarInformacao = (mensagem: string, titulo?: string) => mostrarToast(mensagem, 'info', titulo);
