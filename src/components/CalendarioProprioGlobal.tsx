import { useEffect } from 'react';

/**
 * Calendário próprio do SIREDE (azul #0C326F / verde #12A437) em todo
 * campo de data, sem o padrão do navegador. O input[type=date] original
 * fica oculto e continua sendo a fonte do valor (AAAA-MM-DD); na tela
 * aparece campo digitável DD/MM/AAAA + botão que abre o calendário.
 * O mesmo vale para horas: campo digitável HH:MM + relógio próprio
 * azul/verde, sem o seletor padrão do navegador.
 *
 * REMOVECHILD (corrigido): igual à lista seletiva, o campo nativo era
 * movido para dentro do embrulho próprio e o React quebrava ao remover
 * o campo do pai original ("removeChild: not a child"). Agora o
 * embrulho é irmão, logo depois do campo oculto no lugar; nenhum nó
 * do React é movido/removido e embrulho órfão é limpo na varredura.
 *
 * DUPLICAÇÃO (corrigido): o campo nativo era escondido só pela classe
 * `sirede-select-oculto`. Ao digitar no CPF, a data de nascimento virava
 * obrigatória/inválida, o React reescrevia o className do input e apagava
 * a classe que o escondia — o dd/mm/aaaa do navegador reaparecia em cima
 * do DD/MM/AAAA próprio, dois campos empilhados. Agora o nativo é
 * escondido com estilo inline `!important` (o React não apaga estilo que
 * não controla) e a varredura reesconde se algo mexer, igual à lista
 * seletiva própria.
 */
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const DIAS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

const isoParaBr = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};
const brParaIso = (br: string) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(br.trim());
  if (!m) return null;
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  if (d.getFullYear() !== Number(m[3]) || d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[1])) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
};
const mascaraHora = (v: string) => {
  const n = v.replace(/\D/g, '').slice(0, 4);
  return [n.slice(0, 2), n.slice(2)].filter(Boolean).join(':');
};
const horaValida = (v: string) => {
  const m = /^(\d{2}):(\d{2})$/.exec(v.trim());
  return !!m && Number(m[1]) <= 23 && Number(m[2]) <= 59;
};
const mascara = (v: string) => {
  const n = v.replace(/\D/g, '').slice(0, 8);
  return [n.slice(0, 2), n.slice(2, 4), n.slice(4)].filter(Boolean).join('/');
};

export function CalendarioProprioGlobal() {
  useEffect(() => {
    const registro = new Map<HTMLInputElement, { wrap: HTMLElement; texto: HTMLInputElement; botao: HTMLButtonElement }>();
    let aberto: { popup: HTMLElement; fundo?: HTMLElement; botao?: HTMLButtonElement; reposicionar?: () => void } | null = null;
    const ehMobile = () => window.innerWidth <= 640;
    const fechar = () => { aberto?.popup.remove(); aberto?.fundo?.remove(); aberto = null; };
    // Mobile: calendário/horário viram card centralizado com fundo.
    const montarPopup = (popup: HTMLElement) => {
      let fundo: HTMLElement | undefined;
      if (ehMobile()) {
        popup.classList.add('sirede-calendario-mobile');
        fundo = document.createElement('div');
        fundo.className = 'sirede-seletor-fundo';
        fundo.addEventListener('click', fechar);
        document.body.appendChild(fundo);
      }
      document.body.appendChild(popup);
      aberto = { popup, fundo };
    };

    const definirValor = (input: HTMLInputElement, iso: string) => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      if (setter) setter.call(input, iso); else input.value = iso;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };

    const ESCONDER: [string, string][] = [
      ['position', 'absolute'], ['opacity', '0'], ['pointer-events', 'none'],
      ['width', '1px'], ['height', '1px'], ['min-height', '0'],
      ['padding', '0'], ['border', '0'], ['margin', '0'],
    ];
    const esconder = (input: HTMLInputElement) => {
      for (const [prop, valor] of ESCONDER) {
        if (input.style.getPropertyValue(prop) !== valor) {
          input.style.setProperty(prop, valor, 'important');
        }
      }
      if (!input.classList.contains('sirede-select-oculto')) {
        input.classList.add('sirede-select-oculto');
      }
      if (input.getAttribute('aria-hidden') !== 'true') input.setAttribute('aria-hidden', 'true');
      if (input.tabIndex !== -1) input.tabIndex = -1;
    };

    const abrir = (input: HTMLInputElement, texto: HTMLInputElement, botao: HTMLButtonElement) => {
      if (aberto?.botao === botao) { fechar(); return; }
      fechar();
      const base = /^(\d{4})-(\d{2})-(\d{2})/.exec(input.value || '');
      let ano = base ? Number(base[1]) : new Date().getFullYear();
      let mes = base ? Number(base[2]) - 1 : new Date().getMonth();
      const popup = document.createElement('div');
      popup.className = 'sirede-calendario';
      popup.setAttribute('role', 'dialog');
      popup.setAttribute('aria-label', 'Calendário');
      montarPopup(popup);
      if (aberto) aberto.botao = botao;

      const posicionar = () => {
        if (ehMobile()) return;
        const r = botao.getBoundingClientRect();
        const altura = popup.offsetHeight || 360;
        popup.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - 300))}px`;
        // Sem espaço embaixo, abre acima do campo; nunca fora da tela.
        const abaixo = r.bottom + 6;
        popup.style.top = `${abaixo + altura <= window.innerHeight - 8
          ? abaixo
          : Math.max(8, r.top - altura - 6)}px`;
      };
      if (aberto) aberto.reposicionar = posicionar;

      const desenhar = () => {
        popup.innerHTML = '';
        const cab = document.createElement('div');
        cab.className = 'sirede-calendario-cab';
        const ant = document.createElement('button');
        ant.type = 'button'; ant.textContent = '‹'; ant.setAttribute('aria-label', 'Mês anterior');
        ant.onclick = () => { mes--; if (mes < 0) { mes = 11; ano--; } desenhar(); };
        const titulo = document.createElement('span');
        titulo.textContent = `${MESES[mes]} de ${ano}`;
        const prox = document.createElement('button');
        prox.type = 'button'; prox.textContent = '›'; prox.setAttribute('aria-label', 'Próximo mês');
        prox.onclick = () => { mes++; if (mes > 11) { mes = 0; ano++; } desenhar(); };
        cab.append(ant, titulo, prox);
        popup.appendChild(cab);

        const grade = document.createElement('div');
        grade.className = 'sirede-calendario-grade';
        DIAS.forEach((d) => {
          const el = document.createElement('span');
          el.className = 'sirede-calendario-semana'; el.textContent = d;
          grade.appendChild(el);
        });
        const primeiro = new Date(ano, mes, 1).getDay();
        const total = new Date(ano, mes + 1, 0).getDate();
        for (let i = 0; i < primeiro; i++) grade.appendChild(document.createElement('span'));
        const hoje = new Date();
        for (let dia = 1; dia <= total; dia++) {
          const iso = `${ano}-${String(mes + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
          const el = document.createElement('button');
          el.type = 'button'; el.textContent = String(dia);
          el.className = 'sirede-calendario-dia'
            + (iso === input.value ? ' sirede-calendario-dia-ativo' : '')
            + (dia === hoje.getDate() && mes === hoje.getMonth() && ano === hoje.getFullYear() ? ' sirede-calendario-dia-hoje' : '');
          if ((input.min && iso < input.min) || (input.max && iso > input.max)) el.disabled = true;
          el.onclick = () => { definirValor(input, iso); texto.value = isoParaBr(iso); fechar(); texto.focus(); };
          grade.appendChild(el);
        }
        popup.appendChild(grade);

        const rodape = document.createElement('div');
        rodape.className = 'sirede-calendario-rodape';
        const limpar = document.createElement('button');
        limpar.type = 'button'; limpar.textContent = 'Limpar';
        limpar.onclick = () => { definirValor(input, ''); texto.value = ''; fechar(); };
        const hojeBtn = document.createElement('button');
        hojeBtn.type = 'button'; hojeBtn.textContent = 'Hoje';
        hojeBtn.onclick = () => {
          const iso = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
          definirValor(input, iso); texto.value = isoParaBr(iso); fechar();
        };
        rodape.append(limpar, hojeBtn);
        popup.appendChild(rodape);
        posicionar();
      };
      desenhar();
    };

    const preparar = (input: HTMLInputElement) => {
      if (input.dataset.siredeCalendario) return;
      input.dataset.siredeCalendario = '1';
      const wrap = document.createElement('span');
      wrap.className = 'sirede-data-wrap';
      esconder(input);
      input.after(wrap); // irmão, sem mover o campo do React

      const texto = document.createElement('input');
      texto.type = 'text';
      texto.inputMode = 'numeric';
      texto.placeholder = 'DD/MM/AAAA';
      texto.maxLength = 10;
      texto.className = 'sirede-data-texto';
      texto.value = isoParaBr(input.value);
      texto.disabled = input.disabled;
      if (input.id) texto.id = `${input.id}-texto`;
      const rotulo = document.querySelector(`label[for="${input.id}"]`);
      if (rotulo && texto.id) rotulo.setAttribute('for', texto.id);

      const botao = document.createElement('button');
      botao.type = 'button';
      botao.className = 'sirede-data-botao';
      botao.setAttribute('aria-label', 'Abrir calendário');
      botao.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>';
      botao.disabled = input.disabled;
      botao.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
      botao.onclick = (e) => { e.preventDefault(); e.stopPropagation(); abrir(input, texto, botao); };
      // Clicar no campo tambem abre no primeiro clique; digitar segue
      // possivel com o calendario aberto embaixo.
      texto.addEventListener('click', () => { if (aberto?.botao !== botao) abrir(input, texto, botao); });

      texto.addEventListener('input', () => {
        const m = mascara(texto.value);
        if (texto.value !== m) texto.value = m;
        const iso = brParaIso(m);
        if (iso) { delete texto.dataset.invalido; definirValor(input, iso); }
        else if (!m) { delete texto.dataset.invalido; definirValor(input, ''); }
      });
      texto.addEventListener('blur', () => {
        const iso = brParaIso(texto.value);
        if (iso) { delete texto.dataset.invalido; texto.value = isoParaBr(iso); }
        else if (texto.value) texto.dataset.invalido = '1';
        else delete texto.dataset.invalido;
      });

      wrap.append(texto, botao);
      registro.set(input, { wrap, texto, botao });
    };

    const sincronizar = (input: HTMLInputElement) => {
      esconder(input);
      const texto = registro.get(input)?.texto;
      if (!texto) return;
      const invalido = !!texto.dataset.invalido
        || input.getAttribute('aria-invalid') === 'true';
      texto.classList.toggle('sirede-data-invalido', invalido);
      if (texto.getAttribute('aria-invalid') !== String(invalido)) {
        texto.setAttribute('aria-invalid', String(invalido));
      }
      const botao = registro.get(input)?.botao;
      if (botao && botao.disabled !== input.disabled) botao.disabled = input.disabled;
      if (document.activeElement === texto || texto.dataset.invalido) return;
      const br = isoParaBr(input.value);
      if (texto.value !== br) texto.value = br;
      if (texto.disabled !== input.disabled) texto.disabled = input.disabled;
    };


    const abrirHora = (input: HTMLInputElement, texto: HTMLInputElement, botao: HTMLButtonElement) => {
      if (aberto?.botao === botao) { fechar(); return; }
      fechar();
      const atual = horaValida(input.value) ? input.value : '08:00';
      let [hora, minuto] = atual.split(':').map(Number);
      const popup = document.createElement('div');
      popup.className = 'sirede-calendario sirede-horario';
      popup.setAttribute('role', 'dialog');
      popup.setAttribute('aria-label', 'Escolher horário');
      montarPopup(popup);
      if (aberto) aberto.botao = botao;
      const posicionarHora = () => {
        if (ehMobile()) return;
        const r = botao.getBoundingClientRect();
        const altura = popup.offsetHeight || 340;
        popup.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - 264))}px`;
        const abaixo = r.bottom + 6;
        popup.style.top = `${abaixo + altura <= window.innerHeight - 8
          ? abaixo
          : Math.max(8, r.top - altura - 6)}px`;
      };
      if (aberto) aberto.reposicionar = posicionarHora;
      posicionarHora();

      const aplicar = () => {
        const valor = `${String(hora).padStart(2, '0')}:${String(minuto).padStart(2, '0')}`;
        definirValor(input, valor);
        texto.value = valor;
        const titulo = popup.querySelector('.sirede-horario-titulo');
        if (titulo) titulo.textContent = valor;
        popup.querySelectorAll<HTMLButtonElement>('[data-hora]').forEach((el) =>
          el.classList.toggle('sirede-calendario-dia-ativo', Number(el.dataset.hora) === hora));
        popup.querySelectorAll<HTMLButtonElement>('[data-minuto]').forEach((el) =>
          el.classList.toggle('sirede-calendario-dia-ativo', Number(el.dataset.minuto) === minuto));
      };

      const cab = document.createElement('div');
      cab.className = 'sirede-calendario-cab';
      const titulo = document.createElement('span');
      titulo.className = 'sirede-horario-titulo';
      titulo.textContent = atual;
      const rotuloCab = document.createElement('span');
      rotuloCab.textContent = 'Horário';
      cab.append(rotuloCab, titulo);
      popup.appendChild(cab);

      const colunas = document.createElement('div');
      colunas.className = 'sirede-horario-colunas';
      const coluna = (rotulo: string, valores: number[], atributo: string, escolher: (v: number) => void) => {
        const caixa = document.createElement('div');
        caixa.className = 'sirede-horario-coluna';
        const tituloColuna = document.createElement('span');
        tituloColuna.className = 'sirede-calendario-semana';
        tituloColuna.textContent = rotulo;
        caixa.appendChild(tituloColuna);
        const lista = document.createElement('div');
        lista.className = 'sirede-horario-lista';
        valores.forEach((valor) => {
          const el = document.createElement('button');
          el.type = 'button';
          el.textContent = String(valor).padStart(2, '0');
          el.className = 'sirede-horario-opcao';
          el.dataset[atributo] = String(valor);
          el.onclick = () => { escolher(valor); aplicar(); };
          lista.appendChild(el);
        });
        caixa.appendChild(lista);
        return caixa;
      };
      colunas.append(
        coluna('Hora', Array.from({ length: 24 }, (_, i) => i), 'hora', (v) => { hora = v; }),
        coluna('Minuto', [...new Set([0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, minuto])]
          .sort((a, b) => a - b), 'minuto', (v) => { minuto = v; }),
      );
      popup.appendChild(colunas);

      const rodape = document.createElement('div');
      rodape.className = 'sirede-calendario-rodape';
      const limpar = document.createElement('button');
      limpar.type = 'button'; limpar.textContent = 'Limpar';
      limpar.onclick = () => { definirValor(input, ''); texto.value = ''; fechar(); };
      const agora = document.createElement('button');
      agora.type = 'button'; agora.textContent = 'Agora';
      agora.onclick = () => {
        const d = new Date();
        hora = d.getHours(); minuto = d.getMinutes();
        aplicar(); fechar(); texto.focus();
      };
      const pronto = document.createElement('button');
      pronto.type = 'button'; pronto.textContent = 'Pronto';
      pronto.onclick = () => { aplicar(); fechar(); texto.focus(); };
      rodape.append(limpar, agora, pronto);
      popup.appendChild(rodape);
      aplicar();
      if (!ehMobile()) popup.querySelector<HTMLButtonElement>('.sirede-calendario-dia-ativo')
        ?.scrollIntoView({ block: 'center' });
    };

    const prepararHora = (input: HTMLInputElement) => {
      if (input.dataset.siredeHorario) return;
      input.dataset.siredeHorario = '1';
      const wrap = document.createElement('span');
      wrap.className = 'sirede-data-wrap';
      esconder(input);
      input.after(wrap); // irmão, sem mover o campo do React

      const texto = document.createElement('input');
      texto.type = 'text';
      texto.inputMode = 'numeric';
      texto.placeholder = 'HH:MM';
      texto.maxLength = 5;
      texto.className = 'sirede-data-texto sirede-hora-texto';
      texto.value = horaValida(input.value) ? input.value : '';
      texto.disabled = input.disabled;
      if (input.id) texto.id = `${input.id}-texto`;

      const botao = document.createElement('button');
      botao.type = 'button';
      botao.className = 'sirede-data-botao sirede-hora-botao';
      botao.setAttribute('aria-label', 'Abrir seletor de horário');
      botao.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
      botao.disabled = input.disabled;
      botao.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
      botao.onclick = (e) => { e.preventDefault(); e.stopPropagation(); abrirHora(input, texto, botao); };
      texto.addEventListener('click', () => { if (aberto?.botao !== botao) abrirHora(input, texto, botao); });

      texto.addEventListener('input', () => {
        const m = mascaraHora(texto.value);
        if (texto.value !== m) texto.value = m;
        if (horaValida(m)) { delete texto.dataset.invalido; definirValor(input, m); }
        else if (!m) { delete texto.dataset.invalido; definirValor(input, ''); }
      });
      texto.addEventListener('blur', () => {
        if (horaValida(texto.value) || !texto.value) delete texto.dataset.invalido;
        else texto.dataset.invalido = '1';
      });

      wrap.append(texto, botao);
      registro.set(input, { wrap, texto, botao });
    };

    const sincronizarHora = (input: HTMLInputElement) => {
      esconder(input);
      const texto = registro.get(input)?.texto;
      if (!texto) return;
      const invalido = !!texto.dataset.invalido
        || input.getAttribute('aria-invalid') === 'true';
      texto.classList.toggle('sirede-data-invalido', invalido);
      if (texto.getAttribute('aria-invalid') !== String(invalido)) {
        texto.setAttribute('aria-invalid', String(invalido));
      }
      if (document.activeElement === texto || texto.dataset.invalido) return;
      const valor = horaValida(input.value) ? input.value : '';
      if (texto.value !== valor) texto.value = valor;
      if (texto.disabled !== input.disabled) texto.disabled = input.disabled;
      const botao = registro.get(input)?.botao;
      if (botao && botao.disabled !== input.disabled) botao.disabled = input.disabled;
    };

    const varrer = () => {
      registro.forEach(({ wrap }, input) => {
        if (!input.isConnected) { wrap.remove(); registro.delete(input); }
      });
      document.querySelectorAll<HTMLInputElement>('input[type="date"]').forEach((input) => {
        preparar(input);
        sincronizar(input);
      });
      document.querySelectorAll<HTMLInputElement>('input[type="time"]').forEach((input) => {
        prepararHora(input);
        sincronizarHora(input);
      });
    };
    varrer();
    const observador = new MutationObserver(varrer);
    observador.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['value', 'disabled', 'class', 'aria-invalid'] });
    const aoClicarFora = (e: MouseEvent) => {
      if (aberto && !aberto.popup.contains(e.target as Node)
        && !(e.target as HTMLElement).closest('.sirede-data-botao, .sirede-hora-botao')) fechar();
    };
    const aoTeclar = (e: KeyboardEvent) => { if (e.key === 'Escape') fechar(); };
    document.addEventListener('mousedown', aoClicarFora);
    document.addEventListener('keydown', aoTeclar);
    const aoRedimensionar = () => { aberto?.reposicionar?.(); };
    window.addEventListener('resize', aoRedimensionar);
    return () => {
      observador.disconnect();
      registro.forEach(({ wrap }) => wrap.remove());
      registro.clear();
      document.removeEventListener('mousedown', aoClicarFora);
      document.removeEventListener('keydown', aoTeclar);
      window.removeEventListener('resize', aoRedimensionar);
      fechar();
    };
  }, []);
  return null;
}

export default CalendarioProprioGlobal;
