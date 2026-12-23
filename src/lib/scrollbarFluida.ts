// Barra de rolagem fluida do SIREDE.
// A barrinha verde é arredondada no meio da rolagem e fica QUADRADA na
// ponta que encosta no topo/fim (e esquerda/direita na horizontal), para
// não escapar branco nos cantos. O navegador não avisa isso sozinho no
// CSS, então aqui só marcamos classes no elemento que rolou; o desenho
// fica todo no index.css. Leve: ouvinte passivo + requestAnimationFrame,
// sem ler layout a cada quadro e sem tocar na classe se nada mudou.

type Alvo = HTMLElement;

function marcar(el: Alvo, classe: string, ligado: boolean) {
  if (el.classList.contains(classe) !== ligado) el.classList.toggle(classe, ligado);
}

function atualizar(el: Alvo) {
  const rolaY = el.scrollHeight > el.clientHeight + 1;
  const rolaX = el.scrollWidth > el.clientWidth + 1;
  marcar(el, 'sirede-sb-topo', rolaY && el.scrollTop <= 1);
  marcar(
    el,
    'sirede-sb-fim',
    rolaY && el.scrollTop + el.clientHeight >= el.scrollHeight - 1,
  );
  marcar(el, 'sirede-sb-esq', rolaX && el.scrollLeft <= 1);
  marcar(
    el,
    'sirede-sb-dir',
    rolaX && el.scrollLeft + el.clientWidth >= el.scrollWidth - 1,
  );
}

const SELETOR_ROLAVEL =
  '.overflow-auto,.overflow-y-auto,.overflow-x-auto,.overflow-scroll,.overflow-y-scroll,.overflow-x-scroll';

function marcarRolaveis() {
  atualizar(document.documentElement);
  document.querySelectorAll<HTMLElement>(SELETOR_ROLAVEL).forEach(atualizar);
}

let instalado = false;

export function instalarScrollbarFluida() {
  if (instalado || typeof window === 'undefined') return;
  instalado = true;

  const pendentes = new Set<Alvo>();
  let quadro = 0;
  const agendar = (el: Alvo) => {
    pendentes.add(el);
    if (quadro) return;
    quadro = requestAnimationFrame(() => {
      quadro = 0;
      pendentes.forEach(atualizar);
      pendentes.clear();
    });
  };

  // capture: pega a rolagem de qualquer caixa interna, nao so da pagina.
  document.addEventListener(
    'scroll',
    (ev) => {
      const alvo = ev.target;
      agendar(alvo instanceof HTMLElement ? alvo : document.documentElement);
    },
    { capture: true, passive: true },
  );
  window.addEventListener('resize', () => agendar(document.documentElement), {
    passive: true,
  });

  // Estado inicial (topo quadrado ja na abertura) e caixas novas, como
  // modais e listas que surgem depois. Varredura curta, com espera.
  marcarRolaveis();
  let espera = 0;
  const observador = new MutationObserver(() => {
    window.clearTimeout(espera);
    espera = window.setTimeout(marcarRolaveis, 400);
  });
  const comecar = () => {
    marcarRolaveis();
    if (document.body) {
      observador.observe(document.body, { childList: true, subtree: true });
    }
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', comecar, { once: true });
  } else {
    comecar();
  }
}
