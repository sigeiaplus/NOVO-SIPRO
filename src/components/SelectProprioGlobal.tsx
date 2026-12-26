import { useEffect } from 'react';

/**
 * Lista seletiva própria do SIREDE: substitui visualmente todo <select>
 * nativo (dropdown azul do navegador) por botão + lista azul/verde do
 * sistema, sem mudar valor, opções nem onChange das telas. O select
 * original fica oculto e continua sendo a fonte do valor; escolher na
 * lista dispara input/change como o navegador faria.
 *
 * REMOVECHILD (corrigido): o embrulho próprio era inserido antes do
 * select e o select era MOVIDO para dentro dele (appendChild). O React
 * continuava achando que o select era filho do pai original; ao trocar
 * de tela/formulário (ex.: editar em Usuários), ele tentava remover o
 * select do pai antigo e quebrava com "removeChild: The node to be
 * removed is not a child of this node", derrubando a tela. Agora o
 * embrulho entra como IRMÃO, logo depois do select oculto no lugar, e
 * nenhum nó do React é movido/removido. Embrulho órfão (select saiu da
 * tela) é limpo na varredura.
 *
 * DUPLICAÇÃO (corrigido): o select original era escondido só pela classe
 * `sirede-select-oculto`. Ao selecionar, o campo deixava de ser inválido,
 * o React reescrevia o className do select e apagava a classe que o
 * escondia — o select nativo reaparecia empilhado embaixo do botão
 * próprio, dois campos idênticos. Agora o select é escondido com estilo
 * inline `!important` (o React não apaga estilo que não controla) e a
 * varredura reesconde se algo mexer.
 */
export function SelectProprioGlobal() {
  useEffect(() => {
    let aberto: { wrap: HTMLElement; lista: HTMLElement; botao: HTMLButtonElement; fundo?: HTMLElement } | null = null;
    const ehMobile = () => window.innerWidth <= 640;

    const fechar = () => {
      if (!aberto) return;
      aberto.lista.remove();
      aberto.fundo?.remove();
      aberto.botao.setAttribute('aria-expanded', 'false');
      aberto = null;
    };

    // Opção curta e limpa ("8º ano"); o grupo do <optgroup> aparece só
    // como título visual na lista, nunca grudado no texto da opção.
    const rotuloOpcao = (op: HTMLOptionElement) => op.textContent?.trim() || op.value;
    const grupoOpcao = (op: HTMLOptionElement) =>
      op.parentElement instanceof HTMLOptGroupElement
        ? op.parentElement.label?.trim() || '' : '';

    const rotulo = (sel: HTMLSelectElement) => {
      const op = sel.options[sel.selectedIndex] || sel.options[0];
      return op ? rotuloOpcao(op) : 'Selecione';
    };

    const ESCONDER: [string, string][] = [
      ['position', 'absolute'], ['opacity', '0'], ['pointer-events', 'none'],
      ['width', '1px'], ['height', '1px'], ['min-height', '0'],
      ['padding', '0'], ['border', '0'], ['margin', '0'],
    ];
    const esconder = (sel: HTMLSelectElement) => {
      for (const [prop, valor] of ESCONDER) {
        if (sel.style.getPropertyValue(prop) !== valor) {
          sel.style.setProperty(prop, valor, 'important');
        }
      }
      if (!sel.classList.contains('sirede-select-oculto')) {
        sel.classList.add('sirede-select-oculto');
      }
    };

    const registro = new Map<HTMLSelectElement, { wrap: HTMLElement; botao: HTMLButtonElement }>();
    const sincronizar = (sel: HTMLSelectElement) => {
      esconder(sel);
      const botao = registro.get(sel)?.botao;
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

    const escolher = (sel: HTMLSelectElement, botao: HTMLButtonElement, valor: string) => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set;
      if (setter) setter.call(sel, valor); else sel.value = valor;
      sel.dispatchEvent(new Event('input', { bubbles: true }));
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      sincronizar(sel);
      fechar();
      botao.focus({ preventScroll: true });
    };

    const abrir = (sel: HTMLSelectElement, wrap: HTMLElement, botao: HTMLButtonElement) => {
      if (aberto?.botao === botao) { fechar(); return; }
      fechar();
      const lista = document.createElement('div');
      lista.className = 'sirede-select-lista';
      lista.setAttribute('role', 'listbox');

      const itensWrap = document.createElement('div');
      itensWrap.className = 'sirede-select-itens';
      const vistos = new Set<string>();
      let grupoAtual = '';
      Array.from(sel.options).forEach((op) => {
        const grupo = grupoOpcao(op);
        if (grupo && grupo !== grupoAtual) {
          grupoAtual = grupo;
          const titulo = document.createElement('div');
          titulo.className = 'sirede-select-grupo';
          titulo.textContent = grupo;
          titulo.dataset.grupo = grupo;
          itensWrap.appendChild(titulo);
        }
        const rot = rotuloOpcao(op);
        const chave = op.value ? 'v:' + op.value : 'r:' + rot;
        if (vistos.has(chave)) return; // opção repetida não entra duas vezes
        vistos.add(chave);
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'sirede-select-item' + (op.value === sel.value ? ' sirede-select-item-ativo' : '');
        item.textContent = rot;
        item.disabled = op.disabled;
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', String(op.value === sel.value));
        if (grupo) item.dataset.grupo = grupo;
        item.addEventListener('click', () => escolher(sel, botao, op.value));
        itensWrap.appendChild(item);
      });

      // Lista longa ganha busca; curta abre direto nas opções.
      let busca: HTMLInputElement | null = null;
      if (itensWrap.children.length > 8) {
        busca = document.createElement('input');
        busca.type = 'text';
        busca.className = 'sirede-select-busca';
        busca.placeholder = 'Buscar opção...';
        busca.setAttribute('aria-label', 'Buscar opção');
        busca.addEventListener('input', () => {
          const termo = busca!.value.trim().toLocaleLowerCase('pt-BR');
          const gruposVisiveis = new Set<string>();
          itensWrap.querySelectorAll<HTMLButtonElement>('.sirede-select-item').forEach((item) => {
            const visivel = !termo
              || item.textContent!.toLocaleLowerCase('pt-BR').includes(termo)
              || (item.dataset.grupo || '').toLocaleLowerCase('pt-BR').includes(termo);
            item.style.display = visivel ? '' : 'none';
            if (visivel && item.dataset.grupo) gruposVisiveis.add(item.dataset.grupo);
          });
          itensWrap.querySelectorAll<HTMLElement>('.sirede-select-grupo').forEach((titulo) => {
            titulo.style.display = gruposVisiveis.has(titulo.dataset.grupo || '') ? '' : 'none';
          });
        });
        lista.appendChild(busca);
      }
      lista.appendChild(itensWrap);
      // Mobile: card centralizado (modal) com fundo — não some ao
      // rolar, abrir teclado ou redimensionar; só fecha tocando fora,
      // no fundo, Esc ou escolhendo.
      let fundo: HTMLElement | undefined;
      if (ehMobile()) {
        lista.classList.add('sirede-select-lista-mobile');
        fundo = document.createElement('div');
        fundo.className = 'sirede-seletor-fundo';
        fundo.addEventListener('click', fechar);
        document.body.appendChild(fundo);
      }
      document.body.appendChild(lista);

      // Posição desktop: cabe na tela, abre para cima perto do fim.
      if (!ehMobile()) {
      const r = botao.getBoundingClientRect();
      const largura = Math.min(r.width, window.innerWidth - 16);
      lista.style.width = `${largura}px`;
      lista.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - largura - 8))}px`;
      const abaixo = window.innerHeight - r.bottom - 14;
      const acima = r.top - 14;
      if (abaixo < 240 && acima > abaixo) {
        lista.style.bottom = `${window.innerHeight - r.top + 6}px`;
        lista.style.maxHeight = `${Math.max(140, Math.min(340, acima))}px`;
      } else {
        lista.style.top = `${r.bottom + 6}px`;
        lista.style.maxHeight = `${Math.max(140, Math.min(340, abaixo))}px`;
      }
      }
      botao.setAttribute('aria-expanded', 'true');
      aberto = { wrap, lista, botao, fundo };

      const ativo = itensWrap.querySelector<HTMLButtonElement>('.sirede-select-item-ativo');
      if (ativo) {
        itensWrap.scrollTop = Math.max(0, ativo.offsetTop - itensWrap.clientHeight / 2);
      }
      // Mobile não foca busca/item: o teclado/rolagem fazia a lista sumir.
      if (!ehMobile()) {
        if (busca) busca.focus({ preventScroll: true });
        else (ativo || itensWrap.querySelector<HTMLButtonElement>('.sirede-select-item:not(:disabled)'))
          ?.focus({ preventScroll: true });
      }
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
      esconder(sel);
      sel.after(wrap); // irmão, sem mover o select do React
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
      registro.set(sel, { wrap, botao });
      sel.addEventListener('change', () => sincronizar(sel));
      sincronizar(sel);
    };

    // Varredura sem se realimentar: o observador é desligado enquanto a
    // própria varredura mexe no DOM (wrap/botão/rótulo) e religado depois;
    // mutações em sequência são juntadas num quadro só (requestAnimationFrame)
    // e só interessam se envolvem um <select> (novo, disabled ou className
    // reescrito pelo React ao validar o campo).
    let varrendo = false;
    let quadroAgendado = 0;
    const opcoesObs: MutationObserverInit = {
      childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'class'],
    };
    const varrer = () => {
      if (varrendo) return;
      varrendo = true;
      obs.disconnect();
      try {
        // Limpa embrulho de select que o React já tirou da tela.
        registro.forEach(({ wrap }, sel) => {
          if (!sel.isConnected) { wrap.remove(); registro.delete(sel); }
        });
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
      // disabled/className alterado ou opções trocadas dentro do próprio select
      if (m.target instanceof HTMLSelectElement) return true;
      const temSelect = (n: Node) =>
        n instanceof HTMLSelectElement ||
        (n instanceof Element && n.querySelector('select') !== null);
      return Array.from(m.addedNodes).some(temSelect)
        || Array.from(m.removedNodes).some(temSelect);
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
      const itens = Array.from(
        aberto.lista.querySelectorAll<HTMLButtonElement>('.sirede-select-item:not(:disabled)'),
      ).filter((item) => item.style.display !== 'none');
      const atual = itens.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'Escape') {
        const botao = aberto.botao;
        fechar();
        botao.focus({ preventScroll: true });
      }
      else if (e.key === 'ArrowDown') { e.preventDefault(); itens[Math.min(atual + 1, itens.length - 1)]?.focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); itens[Math.max(atual - 1, 0)]?.focus(); }
      else if (e.key === 'Home' && atual >= 0) { e.preventDefault(); itens[0]?.focus(); }
      else if (e.key === 'End' && atual >= 0) { e.preventDefault(); itens[itens.length - 1]?.focus(); }
      else if (e.key === 'Enter' && atual < 0 && itens.length === 1) { e.preventDefault(); itens[0].click(); }
    };
    const aoRolar = (e: Event) => {
      // Mobile: card centralizado fixo, rolar/redimensionar nunca fecha.
      if (ehMobile()) return;
      if (aberto && e.target instanceof Node && aberto.lista.contains(e.target)) return;
      fechar();
    };
    document.addEventListener('mousedown', aoClicarFora);
    document.addEventListener('keydown', aoTeclar);
    window.addEventListener('resize', aoRolar);
    window.addEventListener('scroll', aoRolar, true);
    return () => {
      if (quadroAgendado) cancelAnimationFrame(quadroAgendado);
      obs.disconnect(); fechar();
      registro.forEach(({ wrap }) => wrap.remove());
      registro.clear();
      document.removeEventListener('mousedown', aoClicarFora);
      document.removeEventListener('keydown', aoTeclar);
      window.removeEventListener('resize', aoRolar);
      window.removeEventListener('scroll', aoRolar, true);
    };
  }, []);
  return null;
}
