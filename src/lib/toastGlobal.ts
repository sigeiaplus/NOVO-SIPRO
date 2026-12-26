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
  /** Tabelinha do resultado (recuperação final): aluno, disciplina, resultado. */
  tabela?: LinhaTabelaToast[];
  /** Títulos das 3 colunas da tabelinha; padrão Aluno(a) | Disciplina | Resultado. */
  tabelaCabecalhos?: [string, string, string];
}

export interface LinhaTabelaToast {
  aluno: string;
  disciplina: string;
  resultado: string;
  motivo?: string;
  ok?: boolean;
}

export const EVENTO_TOAST_SIREDE = 'sirede:toast';

/** Tira emoji/marcador do começo ("✅ ...", "❌ ..."): o ícone do card já diz o tipo. */
export function limparMensagemToast(mensagem: string): string {
  return String(mensagem ?? '')
    .replace(/^[\s✅❌⚠️✔️✖️•-]+/u, '')
    .trim();
}

export function mostrarToast(
  mensagem: string,
  tipo: TipoToast = 'success',
  titulo?: string,
  tabela?: LinhaTabelaToast[],
  tabelaCabecalhos?: [string, string, string]
): void {
  const texto = limparMensagemToast(mensagem);
  if (!texto || typeof window === 'undefined') return;
  const detalhe: ToastGlobalDetalhe = { mensagem: texto, tipo, titulo, tabela, tabelaCabecalhos };
  window.dispatchEvent(new CustomEvent<ToastGlobalDetalhe>(EVENTO_TOAST_SIREDE, { detail: detalhe }));
}

export const mostrarSucesso = (mensagem: string, titulo?: string) => mostrarToast(mensagem, 'success', titulo);
export const mostrarErro = (mensagem: string, titulo?: string) => mostrarToast(mensagem, 'error', titulo);
export const mostrarAtencao = (mensagem: string, titulo?: string) => mostrarToast(mensagem, 'warning', titulo);
export const mostrarInformacao = (mensagem: string, titulo?: string) => mostrarToast(mensagem, 'info', titulo);

// ── Fluxo único Atenção → Processando → Sucesso/Erro ─────────────────────
// Cards de confirmação que já existiam nas telas (Fechamento, Encerramento,
// Avaliações, exclusões do Programa etc.) foram substituídos por este fluxo:
// a tela pede a confirmação aqui, mostra o Processando enquanto grava e o
// resultado sai no card Sucesso/Erro de sempre. Nada de card sobre card.
export interface OpcoesConfirmacao {
  mensagem: string;
  titulo?: string;
  rotuloConfirmar?: string;
  /** 'vermelho' = Atenção adaptado em vermelho (fechamento, exclusões). */
  variante?: 'padrao' | 'vermelho';
  /** Linhas extras no card (ex.: alunos do encerramento), rolando dentro. */
  detalhes?: string[];
  /** Único campo do card, quando a tela precisa dele (data do fechamento). */
  campoData?: { rotulo: string; valorInicial: string };
  /** Único campo de escolha do card (ex.: motivo da exclusão do aluno). */
  campoSelecao?: { rotulo: string; opcoes: string[]; valorInicial: string };
}

export interface ResultadoConfirmacao {
  confirmado: boolean;
  data?: string;
  selecao?: string;
}

export const EVENTO_CONFIRMACAO_SIREDE = 'sirede:confirmacao';
export const EVENTO_PROCESSANDO_SIREDE = 'sirede:processando';

export interface ConfirmacaoGlobalDetalhe extends OpcoesConfirmacao {
  resolver: (resultado: ResultadoConfirmacao) => void;
}

/** Abre o card Atenção padrão e espera Cancelar/Confirmar. */
export function confirmarAcao(opcoes: OpcoesConfirmacao): Promise<ResultadoConfirmacao> {
  if (typeof window === 'undefined') return Promise.resolve({ confirmado: false });
  return new Promise((resolver) => {
    const detalhe: ConfirmacaoGlobalDetalhe = { ...opcoes, resolver };
    window.dispatchEvent(new CustomEvent<ConfirmacaoGlobalDetalhe>(EVENTO_CONFIRMACAO_SIREDE, { detail: detalhe }));
  });
}

/** Card Processando (fundo borrado) enquanto a tela grava. */
export function iniciarProcessando(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(EVENTO_PROCESSANDO_SIREDE, { detail: { ativo: true } }));
}

/** Fecha o Processando (o card de resultado também fecha sozinho). */
export function pararProcessando(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(EVENTO_PROCESSANDO_SIREDE, { detail: { ativo: false } }));
}
