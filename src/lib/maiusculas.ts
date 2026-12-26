// maiusculas.ts
//
// Campo que a tela mostra em MAIÚSCULAS salva em maiúsculas no banco.
// A conversão acontece no valor real do campo (não só no CSS), inclusive
// quando o registro antigo veio em minúsculas e a pessoa salva sem focar
// naquele campo: antes de salvar/confirmar, sincroniza e só então deixa
// a ação seguir, para o estado da tela receber o valor convertido.
//
// Exceções (valor preservado como digitado): login, e-mail, senha, URL e
// campos técnicos; números, datas, horários e tipos não textuais; campos
// marcados com `data-preserve-case`. Dados antigos não são reescritos em
// massa: vale ao salvar/editar daqui pra frente.

const TIPOS_TEXTO = new Set(['text', 'search', '']);
const TERMOS_PRESERVADOS =
  /(e-?mail|senha|password|url|token|chave|secret|usuario|usuário|login|site|link|codigo|código|uuid)/i;
const BOTAO_SALVAR =
  /(salvar|gravar|registrar|confirmar|atualizar|incluir|criar|adicionar|finalizar|enviar)/i;

let convertendo = false;

function deveConverter(el: HTMLInputElement | HTMLTextAreaElement): boolean {
  if (el.disabled || el.readOnly) return false;
  if (el.hasAttribute('data-preserve-case')) return false;
  if (el.closest('[data-preserve-case]')) return false;
  if (el instanceof HTMLInputElement && !TIPOS_TEXTO.has(el.type)) return false;

  const autocomplete = (el.getAttribute('autocomplete') || '').toLowerCase();
  if (
    autocomplete.includes('email') ||
    autocomplete.includes('password') ||
    autocomplete.includes('username') ||
    autocomplete.includes('url')
  ) {
    return false;
  }

  const identificacao = [
    el.name,
    el.id,
    el.getAttribute('placeholder'),
    el.getAttribute('aria-label'),
    el.getAttribute('autocomplete'),
  ].join(' ');
  if (TERMOS_PRESERVADOS.test(identificacao)) return false;
  return true;
}

/** Converte o valor real e avisa a tela; devolve se algo mudou. */
function sincronizarCampo(el: HTMLInputElement | HTMLTextAreaElement): boolean {
  if (!deveConverter(el)) return false;
  const maiusculo = el.value.toLocaleUpperCase('pt-BR');
  if (maiusculo === el.value) return false;

  const inicio = el.selectionStart;
  const fim = el.selectionEnd;
  const prototipo =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototipo, 'value')?.set;

  convertendo = true;
  try {
    if (setter) setter.call(el, maiusculo);
    else el.value = maiusculo;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  } finally {
    convertendo = false;
  }

  try {
    if (inicio !== null && fim !== null && document.activeElement === el) {
      el.setSelectionRange(inicio, fim);
    }
  } catch {}
  return true;
}

function sincronizarTodos(): number {
  let mudou = 0;
  document
    .querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      'input[type="text"], input[type="search"], input:not([type]), textarea',
    )
    .forEach((el) => {
      if (sincronizarCampo(el)) mudou += 1;
    });
  return mudou;
}

/** Maiúsculas para payload novo, respeitando exceções técnicas. */
export function maiusculasBanco(valor: string): string {
  return String(valor ?? '').toLocaleUpperCase('pt-BR');
}

export function instalarMaiusculas(): void {
  const aoEditar = (event: Event) => {
    if (convertendo) return;
    const el = event.target;
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      sincronizarCampo(el);
    }
  };

  document.addEventListener('input', aoEditar, true);
  document.addEventListener('change', aoEditar, true);
  document.addEventListener('compositionend', aoEditar, true);
  document.addEventListener('focusin', aoEditar, true);
  document.addEventListener('focusout', aoEditar, true);

  // Salvar por botão: se algum campo ainda estava em minúsculas no estado
  // (registro antigo mostrado em maiúsculas pelo CSS), sincroniza primeiro
  // e repete o clique depois que a tela recebe o valor convertido.
  document.addEventListener(
    'click',
    (event) => {
      const alvo = event.target as HTMLElement | null;
      const botao = alvo?.closest?.('button, [role="button"]') as HTMLElement | null;
      if (!botao || botao.dataset.maiusculasSincronizado === '1') return;
      const texto = botao.getAttribute('aria-label') || botao.textContent || '';
      if (!BOTAO_SALVAR.test(texto)) return;
      if (sincronizarTodos() === 0) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      botao.dataset.maiusculasSincronizado = '1';
      window.setTimeout(() => {
        delete botao.dataset.maiusculasSincronizado;
        botao.click();
      }, 0);
    },
    true,
  );

  document.addEventListener(
    'submit',
    (event) => {
      const form = event.target as HTMLFormElement | null;
      if (!form || form.dataset.maiusculasSincronizado === '1') return;
      if (sincronizarTodos() === 0) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      form.dataset.maiusculasSincronizado = '1';
      const submitter = (event as SubmitEvent).submitter as HTMLElement | undefined;
      window.setTimeout(() => {
        delete form.dataset.maiusculasSincronizado;
        if (submitter) form.requestSubmit(submitter as HTMLButtonElement);
        else form.requestSubmit();
      }, 0);
    },
    true,
  );
}
