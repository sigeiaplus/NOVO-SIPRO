import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Download, Link2, XCircle } from 'lucide-react';
import {
  comprovanteCadastroPublico, urlComprovanteCadastro,
  type ComprovanteCadastro,
} from '../../lib/cadastroEscolarApi';
import {
  baixarPdfComprovante, secoesComprovante, svgQrCode,
} from '../../lib/comprovanteCadastro';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';

/**
 * Comprovante do Cadastro Escolar: protocolo, QR Code local para a
 * URL online segura (protocolo + código secreto) e todos os campos
 * preenchidos. A mesma tela serve após o envio e na rota pública
 * /cadastro-escolar/comprovante; sem o código, nada é exposto.
 */
export const ComprovanteView: React.FC<{
  comprovante: ComprovanteCadastro;
  titulo?: string;
}> = ({ comprovante, titulo = 'Solicitação enviada!' }) => {
  const url = urlComprovanteCadastro(comprovante.protocolo, comprovante.codigo);
  const qr = useMemo(() => {
    try { return svgQrCode(url, 220); } catch { return ''; }
  }, [url]);
  const secoes = secoesComprovante(comprovante);
  const [copiado, setCopiado] = useState(false);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
    } catch { setCopiado(false); }
  };

  return (
    <div className="space-y-5">
      <div className="space-y-2 rounded-2xl border border-green-200 bg-green-50 p-5 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-[#12A437]" />
        <p className="text-base font-black text-slate-900">{titulo}</p>
        <p className="text-sm font-semibold text-slate-600">
          {comprovante.escolaNome} · Ano letivo {comprovante.anoLetivo}
          <br />
          Protocolo{' '}
          <strong className="text-base text-[#0C326F]">{comprovante.protocolo}</strong>
          {' '}· Situação: <strong>{comprovante.situacao}</strong>
        </p>
        {comprovante.motivoAnalise && (
          <p className="rounded-xl bg-white px-3 py-2 text-sm font-bold text-slate-700">
            {comprovante.motivoAnalise}
          </p>
        )}
        <p className="text-sm font-semibold text-slate-600">
          Guarde este comprovante. A secretaria confere os dados; o envio
          não efetiva a matrícula.
        </p>
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 p-5 text-center">
        {qr && (
          <div
            className="mx-auto w-fit rounded-xl border border-slate-200 bg-white p-2 [&>svg]:h-auto [&>svg]:max-w-full"
            dangerouslySetInnerHTML={{ __html: qr }}
          />
        )}
        <p className="text-sm font-semibold text-slate-600">
          Aponte a câmera para o QR Code para ver este comprovante online,
          com a situação atualizada pela secretaria.
        </p>
        <p className="break-all text-xs font-semibold text-slate-500">{url}</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={() => baixarPdfComprovante(comprovante, url)}
            className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#0C326F] px-4 py-3 text-sm font-extrabold text-white cursor-pointer hover:bg-[#12A437]"
          >
            <Download className="h-5 w-5" /> Baixar PDF do comprovante
          </button>
          <button
            type="button"
            onClick={() => void copiar()}
            className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-extrabold text-[#0C326F] cursor-pointer"
          >
            <Link2 className="h-5 w-5" /> {copiado ? 'Link copiado!' : 'Copiar link do comprovante'}
          </button>
        </div>
        <p className="text-xs font-semibold text-slate-500">
          Sem o código secreto do QR Code/link, ninguém vê estes dados online.
          Não compartilhe o link com quem não deve ver o cadastro.
        </p>
      </div>

      {secoes.map((secao) => (
        <fieldset key={secao.titulo} className="space-y-2 rounded-2xl border border-slate-200 p-4">
          <legend className="px-1 text-sm font-black text-slate-900">{secao.titulo}</legend>
          {secao.campos.map((item) => (
            <div key={`${secao.titulo}-${item.rotulo}`} className="flex flex-wrap gap-x-2 text-sm">
              <span className="font-black text-slate-500">{item.rotulo}:</span>
              <span className="min-w-0 break-words font-semibold text-slate-800">{item.valor}</span>
            </div>
          ))}
        </fieldset>
      ))}
    </div>
  );
};

/** Rota pública do QR: só abre com protocolo + código secreto. */
export const ComprovantePublico: React.FC<{
  protocolo: string;
  codigo: string;
}> = ({ protocolo, codigo }) => {
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [comprovante, setComprovante] = useState<ComprovanteCadastro | null>(null);

  useEffect(() => {
    let cancelado = false;
    if (!protocolo || !codigo) {
      setCarregando(false);
      setErro('Comprovante não encontrado. Confira o QR Code ou o link recebido.');
      return;
    }
    comprovanteCadastroPublico(protocolo, codigo).then(({ data, error }) => {
      if (cancelado) return;
      setCarregando(false);
      if (error || !data) {
        setErro(error || 'Comprovante não encontrado. Confira o QR Code ou o link recebido.');
      } else {
        setComprovante({ ...data, codigo });
      }
    });
    return () => { cancelado = true; };
  }, [protocolo, codigo]);

  return (
    <div className="min-h-screen bg-[#eef4fb] px-3 py-6 font-sans antialiased sm:px-4 sm:py-10">
      <div className="mx-auto w-full max-w-3xl space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
        <div className="space-y-2 text-center">
          <img src="/sipro_logo.svg?v=azul-verde-20261229" alt="SIREDE" className="mx-auto h-16 w-16 object-contain" />
          <h1 className="text-xl font-black tracking-tight text-slate-900">
            Comprovante de Cadastro Escolar
          </h1>
        </div>
        {carregando && <CarregandoPadrao tela="Comprovante" className="border-0 bg-transparent" />}
        {!carregando && erro && (
          <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-800">
            <XCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <span>{erro}</span>
          </div>
        )}
        {comprovante && (
          <ComprovanteView comprovante={comprovante} titulo="Comprovante da solicitação" />
        )}
      </div>
    </div>
  );
};
