import React from 'react';

// Tela de erro no lugar da tela branca: qualquer quebra de renderização
// (inclusive falha ao baixar a tela sob demanda depois de uma atualização)
// cai aqui, com caminho de volta. Falha de download de tela recarrega a
// página uma única vez sozinha, porque recarregar busca a versão nova.
const CHAVE_RECARGA = 'sirede-recarga-automatica';

function ehFalhaDeDownload(erro: unknown): boolean {
  const msg = String((erro as Error)?.message || erro || '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk|error loading dynamically imported module/i.test(msg);
}

interface Props {
  tela?: string;
  children: React.ReactNode;
}

interface State {
  erro: Error | null;
}

export class ErrorBoundaryTela extends React.Component<Props, State> {
  state: State = { erro: null };

  static getDerivedStateFromError(erro: Error): State {
    return { erro };
  }

  componentDidCatch(erro: Error) {
    console.error('Erro na tela', this.props.tela || '', erro);
    if (!ehFalhaDeDownload(erro)) return;
    try {
      const ultima = Number(sessionStorage.getItem(CHAVE_RECARGA) || 0);
      // No máximo uma recarga automática a cada 30 segundos: sem laço.
      if (Date.now() - ultima > 30_000) {
        sessionStorage.setItem(CHAVE_RECARGA, String(Date.now()));
        window.location.reload();
      }
    } catch {
      // Sem sessionStorage, fica o botão manual abaixo.
    }
  }

  render() {
    if (!this.state.erro) return this.props.children;
    const download = ehFalhaDeDownload(this.state.erro);
    return (
      <div className="mx-auto my-10 max-w-lg rounded-2xl border border-sky-200 bg-white p-6 text-center shadow-xs">
        <h2 className="text-base font-black text-[#0C326F]">
          {download ? 'Atualização do sistema' : 'Algo deu errado nesta tela'}
        </h2>
        <p className="mt-2 text-sm font-semibold text-slate-600">
          {download
            ? 'O sistema foi atualizado enquanto esta tela abria. Recarregue para pegar a versão nova.'
            : 'A tela não abriu, mas o restante do sistema continua funcionando. Tente de novo; se continuar, recarregue a página.'}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {!download && (
            <button
              type="button"
              onClick={() => this.setState({ erro: null })}
              className="cursor-pointer rounded-xl border border-[#0C326F]/25 bg-[#eef4fb] px-4 py-2 text-xs font-extrabold text-[#0C326F]"
            >
              Tentar de novo
            </button>
          )}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="cursor-pointer rounded-xl bg-[#12A437] px-4 py-2 text-xs font-extrabold text-white"
          >
            Recarregar página
          </button>
          <button
            type="button"
            onClick={() => { window.location.href = '/inicio'; }}
            className="cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-extrabold text-slate-700"
          >
            Ir para o Início
          </button>
        </div>
      </div>
    );
  }
}
