import { mostrarToast } from './toastGlobal';

const norm = (v: unknown) =>
  String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

const ACAO_BLOQUEADA =
  /\b(criar|novo|nova|adicionar|incluir|editar|alterar|salvar|excluir|remover|apagar|reabrir|lançar|lancar|registrar|enturmar|matricular|confirmar|associar|remanejar|inativar|ativar|gerar|distribuir|encerrar|fechar todas|fechar divisao|fechar periodo|fechar trimestre|fechar ano|cancelar matricula|sobrescrever|importar)\b/;
const ACAO_PERMITIDA =
  /^(voltar|cancelar|fechar|entendi|ok|ver todos|visualizar|consultar|pesquisar|buscar|filtrar|atualizar|trocar de turma|trocar turma|trocar de disciplina|abrir ano letivo|criar novo periodo|novo periodo|adicionar periodo|criar novo ano letivo|novo ano letivo)/;

/**
 * Ano encerrado = somente consulta na tela. Navegar, pesquisar, filtrar e
 * visualizar continuam; criar/editar/salvar/excluir são barrados aqui e
 * também pelas travas no banco. Criar o período do ano seguinte é a única
 * criação permitida, para a escola voltar a operar no ano novo.
 */
export function instalarGuardAnoBloqueado(
  ano: number,
  getView: () => string,
): () => void {
  let ultimoAviso = 0;
  const avisar = () => {
    const agora = Date.now();
    if (agora - ultimoAviso < 2500) return;
    ultimoAviso = agora;
    mostrarToast(
      `Ano letivo ${ano} encerrado: somente consulta. Não é possível criar ou editar dados deste ano.`,
      'warning',
      'Ano letivo encerrado',
    );
  };
  const barrar = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    avisar();
  };

  const aoClicar = (e: MouseEvent) => {
    const alvo = e.target as HTMLElement | null;
    if (!alvo?.closest) return;
    if (alvo.closest('aside, header, [data-ano-letivo-permitido]')) return;
    // Pessoas e acesso não são dados do ano encerrado.
    if (['administrativo-servidores', 'administrativo-usuarios', 'ano-letivo-escolher'].includes(getView())) return;
    // Confirmação do cadastro do período do ano seguinte.
    if (getView() === 'matriz-periodo' && alvo.closest('.sirede-modal-fundo')
        && document.querySelector('[data-ano-letivo-permitido] form')) return;
    const botao = alvo.closest('button, a, [role="button"]') as HTMLElement | null;
    if (!botao) return;
    if (botao.classList.contains('sirede-servico-card')) return;
    const texto = norm(
      botao.getAttribute('aria-label') || botao.getAttribute('title') || botao.textContent,
    );
    if (!texto) return;
    if (getView() === 'matriz-periodo' && /(novo|adicionar|criar).*periodo/.test(texto)) return;
    // Bloqueada antes da permitida: "Fechar todas as disciplinas" e
    // "Fechar período" não são o "Fechar" de fechar um card.
    if (ACAO_BLOQUEADA.test(texto)) { barrar(e); return; }
    if (ACAO_PERMITIDA.test(texto)) return;
  };

  const campoPermitido = (campo: HTMLElement) => {
    const tipo = norm((campo as HTMLInputElement).type);
    if (tipo === 'search') return true;
    const rotulo = norm([
      campo.getAttribute('placeholder'),
      campo.getAttribute('aria-label'),
      campo.getAttribute('name'),
      campo.id,
    ].join(' '));
    if (/(pesquis|busca|filtro)/.test(rotulo)) return true;
    if (campo.tagName === 'SELECT') {
      return /(periodo|turma|disciplina|divisao|trimestre|ano letivo|layout|visualizacao|turno|etapa|nivel|codigo)/.test(rotulo)
        || getView() === 'matriz-ano-letivo';
    }
    return false;
  };

  const aoFocar = (e: FocusEvent) => {
    const campo = e.target as HTMLElement | null;
    if (!campo?.closest) return;
    if (campo.closest('aside, header, [data-ano-letivo-permitido]')) return;
    if (['administrativo-servidores', 'administrativo-usuarios', 'ano-letivo-escolher'].includes(getView())) return;
    if (!/^(INPUT|TEXTAREA|SELECT)$/.test(campo.tagName)) return;
    if ((campo as HTMLInputElement).readOnly || (campo as HTMLInputElement).disabled) return;
    if (campoPermitido(campo)) return;
    campo.blur();
    avisar();
  };

  const aoEnviar = (e: SubmitEvent) => {
    const alvo = e.target as HTMLElement | null;
    if (alvo?.closest?.('[data-ano-letivo-permitido]')) return;
    if (['administrativo-servidores', 'administrativo-usuarios'].includes(getView())) return;
    barrar(e);
  };

  document.addEventListener('click', aoClicar, true);
  document.addEventListener('focusin', aoFocar, true);
  document.addEventListener('submit', aoEnviar, true);
  return () => {
    document.removeEventListener('click', aoClicar, true);
    document.removeEventListener('focusin', aoFocar, true);
    document.removeEventListener('submit', aoEnviar, true);
  };
}
