import React, { useEffect, useRef } from 'react';
import { Bold, Italic, Underline, List, ListOrdered, RemoveFormatting } from 'lucide-react';

/** Texto puro de uma justificativa formatada (para validar tamanho). */
export const textoPuroJustificativa = (valor: string) =>
  (valor || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .trim();

const TAGS_OK = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'UL', 'OL', 'LI', 'BR', 'P', 'DIV', 'SPAN']);

/** Mantém só a formatação simples (negrito, itálico, sublinhado e listas). */
export const limparHtmlJustificativa = (valor: string) => {
  if (!valor) return '';
  if (typeof document === 'undefined') return valor.replace(/<[^>]*>/g, '');
  const caixa = document.createElement('div');
  caixa.innerHTML = valor;
  const limpar = (no: Node) => {
    [...no.childNodes].forEach((filho) => {
      if (filho.nodeType === Node.ELEMENT_NODE) {
        const el = filho as HTMLElement;
        if (!TAGS_OK.has(el.tagName)) {
          el.replaceWith(...[...el.childNodes]);
          return;
        }
        [...el.attributes].forEach((a) => el.removeAttribute(a.name));
        limpar(el);
      }
    });
  };
  limpar(caixa);
  return caixa.innerHTML;
};

/** Mostra a justificativa já formatada, sem deixar HTML estranho passar. */
export const JustificativaFormatada: React.FC<{ valor?: string | null; className?: string }> = ({ valor, className }) =>
  valor ? (
    <span
      className={`sirede-justificativa-formatada ${className || ''}`}
      dangerouslySetInnerHTML={{ __html: limparHtmlJustificativa(valor) }}
    />
  ) : null;

interface Props {
  value: string;
  onChange: (valor: string) => void;
  placeholder?: string;
  compacto?: boolean;
  ariaLabel?: string;
}

/** Campo de justificativa com formatação: negrito, itálico, sublinhado e listas. */
export const EditorJustificativa: React.FC<Props> = ({ value, onChange, placeholder, compacto, ariaLabel }) => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (el && document.activeElement !== el && el.innerHTML !== (value || '')) {
      el.innerHTML = limparHtmlJustificativa(value || '');
    }
  }, [value]);

  const comando = (cmd: string) => {
    ref.current?.focus();
    document.execCommand(cmd, false);
    if (ref.current) onChange(limparHtmlJustificativa(ref.current.innerHTML));
  };

  const botoes = [
    { cmd: 'bold', titulo: 'Negrito', Icone: Bold },
    { cmd: 'italic', titulo: 'Itálico', Icone: Italic },
    { cmd: 'underline', titulo: 'Sublinhado', Icone: Underline },
    { cmd: 'insertUnorderedList', titulo: 'Lista', Icone: List },
    { cmd: 'insertOrderedList', titulo: 'Lista numerada', Icone: ListOrdered },
    { cmd: 'removeFormat', titulo: 'Limpar formatação', Icone: RemoveFormatting },
  ];

  return (
    <div className="sirede-editor-justificativa">
      <div className="sirede-editor-barra" role="toolbar" aria-label="Formatação da justificativa">
        {botoes.map(({ cmd, titulo, Icone }) => (
          <button
            key={cmd}
            type="button"
            title={titulo}
            aria-label={titulo}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => comando(cmd)}
          >
            <Icone className="w-3.5 h-3.5" />
          </button>
        ))}
      </div>
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={ariaLabel || placeholder || 'Justificativa'}
        data-placeholder={placeholder || 'Justificativa'}
        className={`sirede-editor-campo ${compacto ? 'sirede-editor-compacto' : ''}`}
        onInput={() => ref.current && onChange(limparHtmlJustificativa(ref.current.innerHTML))}
        onBlur={() => ref.current && onChange(limparHtmlJustificativa(ref.current.innerHTML))}
      />
    </div>
  );
};
