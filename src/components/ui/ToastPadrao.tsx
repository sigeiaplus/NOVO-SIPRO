import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Info, Megaphone, X, XCircle } from 'lucide-react';
import { EVENTO_TOAST_SIREDE, TipoToast, ToastGlobalDetalhe } from '../../lib/toastGlobal';

/**
 * Cards padrão do SIREDE (prints aprovados pelo Henrique):
 * - Atenção: confirma antes de salvar/editar, Cancelar / Confirmar.
 * - Processando: fundo borrado igual card, "Processando / Aguarde um momento".
 * - Sucesso: depois de salvar, botão Entendi. Erro/Atenção/Informação idem.
 * Vale para o sistema todo: o host é montado uma vez no App, escuta o
 * evento global de mensagens e intercepta o clique nos botões de
 * salvar/confirmar das telas aprovadas (Matrículas, Enturmar,
 * Avaliação/Frequência, Encerramento, Fechar Divisão, Distribuição
 * Semanal, Lançamento de Aulas, Aulas Dadas, Matriz e Escola/Secretaria).
 */
const TITULOS: Record<TipoToast, string> = {
  success: 'Sucesso',
  error: 'Erro',
  warning: 'Atenção',
  info: 'Informação',
};

const Icone: React.FC<{ tipo: TipoToast }> = ({ tipo }) => {
  if (tipo === 'success') return <Check className="sirede-toast-icone" aria-hidden="true" />;
  if (tipo === 'error') return <XCircle className="sirede-toast-icone" aria-hidden="true" />;
  if (tipo === 'warning') return <Megaphone className="sirede-toast-icone" aria-hidden="true" />;
  return <Info className="sirede-toast-icone" aria-hidden="true" />;
};

/** Card fixo dentro da tela (visualização/edição) — mesmo padrão. */
export const CardMensagem: React.FC<{
  mensagem: string;
  tipo?: TipoToast;
  titulo?: string;
  onClose?: () => void;
  className?: string;
}> = ({ mensagem, tipo = 'success', titulo, onClose, className = '' }) => (
  <div
    className={`sirede-toast sirede-toast-${tipo} ${className}`}
    role={tipo === 'error' || tipo === 'warning' ? 'alert' : 'status'}
  >
    <Icone tipo={tipo} />
    <div className="sirede-toast-texto">
      <p className="sirede-toast-titulo">{titulo || TITULOS[tipo]}</p>
      <p className="sirede-toast-mensagem">{mensagem}</p>
    </div>
    {onClose && (
      <button type="button" className="sirede-toast-fechar" onClick={onClose} aria-label="Fechar mensagem">
        <X className="w-4 h-4" />
      </button>
    )}
  </div>
);

interface MensagemNaTela extends ToastGlobalDetalhe { id: number; }
interface ConfirmacaoPendente { mensagem: string; botao: HTMLButtonElement; }

// Botões que salvam/editam de verdade nas telas aprovadas.
const BOTAO_SALVAR = /(salvar|gravar|registrar|confirmar e|confirmar matrícula|confirmar enturma|confirmar encerramento|confirmar fechamento|confirmar reabertura|confirmar cancelamento|confirmar import|confirmar para|atualizar matrículas|importar matrículas|fechar divisão|reabrir divisão|gerar aulas|criar reposição|aplicar título|confirmar averbação|confirmar vinculação)/i;
// Nunca interceptar: exclusão já tem confirmação própria, e estes só abrem tela/card.
const BOTAO_IGNORAR = /(exclu|apagar|remover|confirmar inclusão|confirmar alteração|filtrar|pesquisar|ver todos|limpar)/i;

export const ToastGlobalHost: React.FC = () => {
  const [mensagens, setMensagens] = useState<MensagemNaTela[]>([]);
  const [confirmacao, setConfirmacao] = useState<ConfirmacaoPendente | null>(null);
  const [processando, setProcessando] = useState(false);
  const proximoId = useRef(1);
  const timerProcessando = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pararProcessando = useCallback(() => {
    setProcessando(false);
    if (timerProcessando.current) { clearTimeout(timerProcessando.current); timerProcessando.current = null; }
  }, []);

  useEffect(() => {
    const aoReceber = (evento: Event) => {
      const detalhe = (evento as CustomEvent<ToastGlobalDetalhe>).detail;
      if (!detalhe?.mensagem) return;
      pararProcessando();
      const id = proximoId.current++;
      setMensagens((prev) => [...prev, { ...detalhe, id }]);
    };
    window.addEventListener(EVENTO_TOAST_SIREDE, aoReceber);
    return () => window.removeEventListener(EVENTO_TOAST_SIREDE, aoReceber);
  }, [pararProcessando]);

  // Atenção antes de salvar/editar, em todas as telas aprovadas.
  useEffect(() => {
    const aoClicar = (evento: MouseEvent) => {
      const alvo = evento.target as HTMLElement | null;
      const botao = alvo?.closest?.('button') as HTMLButtonElement | null;
      if (!botao || botao.disabled) return;
      if (botao.closest('.sirede-modal-fundo')) return; // nossos próprios cards
      const liberado = Number(botao.dataset.siredeConfirmado || 0);
      if (Date.now() - liberado < 3000) return; // clique já confirmado no Atenção
      const texto = (botao.innerText || botao.textContent || '').replace(/\s+/g, ' ').trim();
      if (!texto || BOTAO_IGNORAR.test(texto) || !BOTAO_SALVAR.test(texto)) return;
      evento.preventDefault();
      evento.stopPropagation();
      const acao = texto.charAt(0).toLowerCase() + texto.slice(1);
      setConfirmacao({ mensagem: `Deseja ${acao}?`, botao });
    };
    document.addEventListener('click', aoClicar, true);
    return () => document.removeEventListener('click', aoClicar, true);
  }, []);

  const confirmar = () => {
    if (!confirmacao) return;
    const { botao } = confirmacao;
    setConfirmacao(null);
    botao.dataset.siredeConfirmado = String(Date.now());
    setProcessando(true);
    if (timerProcessando.current) clearTimeout(timerProcessando.current);
    // Segurança: se a tela não avisar sucesso/erro, o Processando não prende.
    timerProcessando.current = setTimeout(pararProcessando, 45000);
    botao.click();
  };

  const atual = mensagens[0];
  const fecharAtual = () => setMensagens((prev) => prev.slice(1));

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (confirmacao) setConfirmacao(null);
      else if (atual) fecharAtual();
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  });

  return (
    <>
      {processando && !confirmacao && !atual && (
        <div className="sirede-modal-fundo" role="status" aria-live="polite" aria-label="Processando">
          <div className="sirede-modal-card sirede-modal-processando">
            <span className="sirede-carregando-circulo" aria-hidden="true" />
            <p className="sirede-modal-titulo sirede-modal-titulo-processando">Processando</p>
            <p className="sirede-carregando-sub">Aguarde um momento</p>
          </div>
        </div>
      )}

      {confirmacao && (
        <div className="sirede-modal-fundo" role="alertdialog" aria-modal="true" aria-label="Atenção">
          <div className="sirede-modal-card">
            <button type="button" className="sirede-modal-x" onClick={() => setConfirmacao(null)} aria-label="Fechar">
              <X className="w-5 h-5" />
            </button>
            <span className="sirede-modal-icone sirede-modal-icone-atencao" aria-hidden="true">
              <Megaphone className="w-9 h-9" />
            </span>
            <p className="sirede-modal-titulo sirede-modal-titulo-atencao">Atenção</p>
            <p className="sirede-modal-mensagem">{confirmacao.mensagem}</p>
            <div className="sirede-modal-rodape">
              <button type="button" className="sirede-modal-cancelar" onClick={() => setConfirmacao(null)}>Cancelar</button>
              <button type="button" className="sirede-modal-confirmar" onClick={confirmar} autoFocus>Confirmar</button>
            </div>
          </div>
        </div>
      )}

      {!confirmacao && atual && (
        <div className="sirede-modal-fundo" role="alertdialog" aria-modal="true" aria-label={atual.titulo || TITULOS[atual.tipo]}>
          <div className="sirede-modal-card">
            <button type="button" className="sirede-modal-x" onClick={fecharAtual} aria-label="Fechar">
              <X className="w-5 h-5" />
            </button>
            <span className={`sirede-modal-icone sirede-modal-icone-${atual.tipo}`} aria-hidden="true">
              {atual.tipo === 'success' ? <Check className="w-9 h-9" />
                : atual.tipo === 'warning' ? <Megaphone className="w-9 h-9" />
                : atual.tipo === 'error' ? <AlertTriangle className="w-9 h-9" />
                : <Info className="w-9 h-9" />}
            </span>
            <p className={`sirede-modal-titulo sirede-modal-titulo-${atual.tipo}`}>{atual.titulo || TITULOS[atual.tipo]}</p>
            <p className="sirede-modal-mensagem">{atual.mensagem}</p>
            <div className="sirede-modal-rodape sirede-modal-rodape-centro">
              <button type="button" className="sirede-modal-entendi" onClick={fecharAtual} autoFocus>Entendi</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default ToastGlobalHost;
