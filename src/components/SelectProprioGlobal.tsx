import { useEffect } from 'react';

/**
 * Lista seletiva própria do SIREDE: substitui visualmente todo <select>
 * nativo (dropdown azul do navegador) por botão + lista azul/verde do
 * sistema, sem mudar valor, opções nem onChange das telas. O select
 * original fica oculto e continua sendo a fonte do valor; escolher na
 * lista dispara input/change como o navegador faria.
 */
export function SelectProprioGlobal() {
  useEffect(() => {
    let aberto: { wrap: HTMLElement; lista: HTMLElement; botao: HTMLButtonElement } | null = null;

    const fechar = () => {
      if (!aberto) return;
      aberto.lista.remove();
      aberto.botao.setAttribute('aria-expanded', 'false');
      aberto = null;
    };

    const rotulo = (sel: HTMLSelectElement) =>
      sel.options[sel.selectedIndex]?.textContent?.trim() || sel.options[0]?.textContent?.trim() || 'Selecione';

    const sincronizar = (sel: HTMLSelectElement) => {
      const wrap = sel.parentElement;
      const botao = wrap?.querySelector<HTMLButtonElement>(':scope > .sirede-select-botao');
      if (!botao) return;
      // CONGELAMENTO (corrigido): escrever no DOM sem conferir se mudou
      // realimentava o MutationObserver abaixo — textContent novo gera
      // mutação, que chamava varrer(), que escrevia de novo, em loop de
      // microtarefas que travava a tela inteira. Só escreve se diferente.
      const rot = rotulo(sel);
      const texto = botao.querySelector('.sirede-select-texto');
      if (texto && texto.textContent !== rot) texto.textContent = rot;
      if (botao.disabled !== sel.disabled) botao.disabled = sel.disabled;
      if (botao.title !== rot) botao.title = rot;
    };

    const escolher = (sel: HTMLSelectElement, valor: string) => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set;
      if (setter) setter.call(sel, valor); else sel.value = valor;
      sel.dispatchEvent(new Event('input', { bubbles: true }));
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      sincronizar(sel);
      fechar();
    };

    const abrir = (sel: HTMLSelectElement, wrap: HTMLElement, botao: HTMLButtonElement) => {
      if (aberto?.botao === botao) { fechar(); return; }
      fechar();
      const lista = document.createElement('div');
      lista.className = 'sirede-select-lista';
      lista.setAttribute('role', 'listbox');
      Array.from(sel.options).forEach((op) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'sirede-select-item' + (op.value === sel.value ? ' sirede-select-item-ativo' : '');
        item.textContent = op.textContent?.trim() || op.value;
        item.disabled = op.disabled;
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', String(op.value === sel.value));
        item.addEventListener('click', () => escolher(sel, op.value));
        lista.appendChild(item);
      });
      document.body.appendChild(lista);
      const r = botao.getBoundingClientRect();
      lista.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - r.width - 8))}px`;
      lista.style.width = `${Math.max(r.width, 180)}px`;
      const abaixo = window.innerHeight - r.bottom;
      if (abaixo < 220 && r.top > abaixo) {
        lista.style.bottom = `${window.innerHeight - r.top + 6}px`;
        lista.style.maxHeight = `${Math.min(320, r.top - 16)}px`;
      } else {
        lista.style.top = `${r.bottom + 6}px`;
        lista.style.maxHeight = `${Math.min(320, abaixo - 16)}px`;
      }
      botao.setAttribute('aria-expanded', 'true');
      aberto = { wrap, lista, botao };
      lista.querySelector<HTMLButtonElement>('.sirede-select-item-ativo')?.focus({ preventScroll: true });
    };

    const melhorar = (sel: HTMLSelectElement) => {
      if (sel.dataset.siredeSelect) { sincronizar(sel); return; }
      if (sel.multiple || sel.size > 1) return;
      sel.dataset.siredeSelect = '1';
      const wrap = document.createElement('span');
      wrap.className = 'sirede-select-wrap';
      // Só a largura que a tela deu ao select. Copiar borda/padding/fundo
      // desenhava caixa dentro de caixa (borda dupla) em volta do botão.
      wrap.className += ' ' + sel.className.split(/\s+/)
        .filter((c) => /^(w-|min-w-|max-w-|flex-1|basis-|col-span)/.test(c)).join(' ');
      sel.parentNode?.insertBefore(wrap, sel);
      wrap.appendChild(sel);
      sel.classList.add('sirede-select-oculto');
      sel.setAttribute('aria-hidden', 'true');
      sel.tabIndex = -1;
      const botao = document.createElement('button');
      botao.type = 'button';
      botao.className = 'sirede-select-botao';
      botao.setAttribute('aria-haspopup', 'listbox');
      botao.setAttribute('aria-expanded', 'false');
      const aria = sel.getAttribute('aria-label') || sel.title;
      if (aria) botao.setAttribute('aria-label', aria);
      botao.innerHTML = '<span class="sirede-select-texto"></span><svg class="sirede-select-seta" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
      botao.addEventListener('click', () => abrir(sel, wrap, botao));
      botao.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (!aberto) abrir(sel, wrap, botao);
        }
      });
      wrap.appendChild(botao);
      sel.addEventListener('change', () => sincronizar(sel));
      sincronizar(sel);
    };

    // Varredura sem se realimentar: o observador é desligado enquanto a
    // própria varredura mexe no DOM (wrap/botão/rótulo) e religado depois;
    // mutações em sequência são juntadas num quadro só (requestAnimationFrame)
    // e só interessam se envolvem um <select> (novo ou disabled alterado).
    let varrendo = false;
    let quadroAgendado = 0;
    const opcoesObs: MutationObserverInit = {
      childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'],
    };
    const varrer = () => {
      if (varrendo) return;
      varrendo = true;
      obs.disconnect();
      try {
        document.querySelectorAll<HTMLSelectElement>('select').forEach(melhorar);
      } finally {
        varrendo = false;
        obs.observe(document.body, opcoesObs);
      }
    };
    const agendarVarrer = () => {
      if (quadroAgendado) return;
      quadroAgendado = requestAnimationFrame(() => { quadroAgendado = 0; varrer(); });
    };
    const envolveSelect = (m: MutationRecord): boolean => {
      // disabled alterado ou opções trocadas dentro do próprio select
      if (m.target instanceof HTMLSelectElement) return true;
      const temSelect = (n: Node) =>
        n instanceof HTMLSelectElement ||
        (n instanceof Element && n.querySelector('select') !== null);
      return Array.from(m.addedNodes).some(temSelect);
    };
    const obs = new MutationObserver((mutacoes) => {
      if (mutacoes.some(envolveSelect)) agendarVarrer();
    });
    varrer();

    const aoClicarFora = (e: MouseEvent) => {
      if (aberto && !aberto.lista.contains(e.target as Node) && !aberto.wrap.contains(e.target as Node)) fechar();
    };
    const aoTeclar = (e: KeyboardEvent) => {
      if (!aberto) return;
      const itens = Array.from(aberto.lista.querySelectorAll<HTMLButtonElement>('.sirede-select-item:not(:disabled)'));
      const atual = itens.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'Escape') { fechar(); aberto?.botao.focus(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); itens[Math.min(atual + 1, itens.length - 1)]?.focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); itens[Math.max(atual - 1, 0)]?.focus(); }
      else if (e.key === 'Home') { e.preventDefault(); itens[0]?.focus(); }
      else if (e.key === 'End') { e.preventDefault(); itens[itens.length - 1]?.focus(); }
    };
    const aoRolar = () => fechar();
    document.addEventListener('mousedown', aoClicarFora);
    document.addEventListener('keydown', aoTeclar);
    window.addEventListener('resize', aoRolar);
    window.addEventListener('scroll', aoRolar, true);
    return () => {
      if (quadroAgendado) cancelAnimationFrame(quadroAgendado);
      obs.disconnect(); fechar();
      document.removeEventListener('mousedown', aoClicarFora);
      document.removeEventListener('keydown', aoTeclar);
      window.removeEventListener('resize', aoRolar);
      window.removeEventListener('scroll', aoRolar, true);
    };
  }, []);
  return null;
}
