import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { EVENTO_TOAST_SIREDE, TipoToast, ToastGlobalDetalhe } from '../../lib/toastGlobal';

/**
 * Card padrão de mensagem do SIREDE: sucesso (verde), erro (vermelho),
 * atenção (âmbar) e informação (azul). Um visual só para o sistema
 * inteiro — toast flutuante e card fixo na tela usam este componente.
 */
const TITULOS: Record<TipoToast, string> = {
  success: 'Sucesso',
  error: 'Erro',
  warning: 'Atenção',
  info: 'Informação',
};

const Icone: React.FC<{ tipo: TipoToast }> = ({ tipo }) => {
  if (tipo === 'success') return <CheckCircle2 className="sirede-toast-icone" aria-hidden="true" />;
  if (tipo === 'error') return <XCircle className="sirede-toast-icone" aria-hidden="true" />;
  if (tipo === 'warning') return <AlertTriangle className="sirede-toast-icone" aria-hidden="true" />;
  return <Info className="sirede-toast-icone" aria-hidden="true" />;
};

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

interface ToastNaTela extends ToastGlobalDetalhe {
  id: number;
}

/**
 * Host único dos toasts: montado uma vez no App, escuta o evento global
 * (lib/toastGlobal) e empilha no máximo 4 cards, fechando sozinho.
 */
export const ToastGlobalHost: React.FC = () => {
  const [toasts, setToasts] = useState<ToastNaTela[]>([]);
  const proximoId = useRef(1);
  const timers = useRef<Record<number, ReturnType<typeof setTimeout>>>({});

  const fechar = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    if (timers.current[id]) {
      clearTimeout(timers.current[id]);
      delete timers.current[id];
    }
  }, []);

  useEffect(() => {
    const aoReceber = (evento: Event) => {
      const detalhe = (evento as CustomEvent<ToastGlobalDetalhe>).detail;
      if (!detalhe?.mensagem) return;
      const id = proximoId.current++;
      setToasts((prev) => [...prev.slice(-3), { ...detalhe, id }]);
      timers.current[id] = setTimeout(() => fechar(id), detalhe.tipo === 'error' ? 8000 : 5000);
    };
    window.addEventListener(EVENTO_TOAST_SIREDE, aoReceber);
    const timersAtuais = timers.current;
    return () => {
      window.removeEventListener(EVENTO_TOAST_SIREDE, aoReceber);
      Object.values(timersAtuais).forEach(clearTimeout);
    };
  }, [fechar]);

  if (toasts.length === 0) return null;
  return (
    <div className="sirede-toast-pilha" aria-live="polite">
      {toasts.map((t) => (
        <CardMensagem
          key={t.id}
          mensagem={t.mensagem}
          tipo={t.tipo}
          titulo={t.titulo}
          onClose={() => fechar(t.id)}
        />
      ))}
    </div>
  );
};

export default ToastGlobalHost;
