// maiusculas.ts
//
// Conversão automática para MAIÚSCULAS nos campos de texto da interface
// (nomes, turmas, disciplinas, identificações e cadastros administrativos).
// É somente camada de apresentação do front-end: não altera backend,
// consultas, regras nem estruturas.
//
// Exceções (valor preservado como digitado):
// - e-mails, senhas, URLs e campos técnicos (usuário/login, token, chave);
// - números, datas, horários e demais tipos não textuais;
// - campos marcados com `data-preserve-case`.

const TIPOS_TEXTO = new Set(['text', 'search', '']);
const TERMOS_PRESERVADOS =
  /(e-?mail|senha|password|url|token|chave|usuario|usuário|login|site|link)/i;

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

  const identificacao = `${el.name || ''} ${el.id || ''} ${el.getAttribute('placeholder') || ''}`;
  if (TERMOS_PRESERVADOS.test(identificacao)) return false;

  return true;
}

/**
 * Instala a conversão global de digitação para maiúsculas.
 * Deve ser chamada uma única vez, na inicialização do front-end.
 */
export function instalarMaiusculas(): void {
  document.addEventListener(
    'input',
    (event) => {
      if (convertendo) return;
      const el = event.target;
      if (!(el instanceof HTMLInputElement) && !(el instanceof HTMLTextAreaElement)) return;
      if (!deveConverter(el)) return;

      const maiusculo = el.value.toLocaleUpperCase('pt-BR');
      if (maiusculo === el.value) return;

      const inicio = el.selectionStart;
      const fim = el.selectionEnd;

      // Atualiza pelo setter nativo para componentes controlados (React)
      // receberem o valor convertido no evento seguinte.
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
      } finally {
        convertendo = false;
      }

      try {
        if (inicio !== null && fim !== null) el.setSelectionRange(inicio, fim);
      } catch {
        // Alguns tipos de campo não aceitam seleção; o valor já foi convertido.
      }
    },
    true
  );
}
