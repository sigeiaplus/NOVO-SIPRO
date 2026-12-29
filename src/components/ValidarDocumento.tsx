import React, { useState } from 'react';
import { BadgeCheck, FileSearch, XCircle } from 'lucide-react';
import { validarCodigoDocumento, type ResultadoValidacao } from '../lib/documentosApi';

/**
 * Página pública de validação do código impresso no documento.
 * Sem login e só pelo código: quando válido, devolve documento,
 * aluno, ano letivo, situação e data/hora da emissão. Nenhum outro
 * dado do estudante aparece aqui.
 */
export const ValidarDocumento: React.FC<{ codigoInicial?: string }> = ({ codigoInicial = '' }) => {
  const [codigo, setCodigo] = useState(codigoInicial);
  const [conferindo, setConferindo] = useState(false);
  const [resultado, setResultado] = useState<ResultadoValidacao | null>(null);
  const [erro, setErro] = useState('');

  const conferir = async () => {
    if (!codigo.trim() || conferindo) return;
    setConferindo(true);
    setResultado(null);
    setErro('');
    const { data, error } = await validarCodigoDocumento(codigo);
    setConferindo(false);
    if (error || !data) setErro(error || 'Código não encontrado.');
    else setResultado(data);
  };

  const dataBr = (iso: string) => {
    const data = new Date(iso);
    if (Number.isNaN(data.getTime())) return iso;
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    }).format(data);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#eef4fb] px-4 py-10 font-sans antialiased">
      <div className="w-full max-w-md space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="space-y-2 text-center">
          <img src="/sipro_logo.svg?v=azul-verde-20261229" alt="SIREDE" className="mx-auto h-16 w-16 object-contain" />
          <h1 className="text-xl font-black tracking-tight text-slate-900">
            Checar autenticidade do boletim
          </h1>
          <p className="text-sm font-semibold text-slate-600">
            Digite apenas o código de autenticidade impresso no boletim.
          </p>
        </div>

        <label className="block">
          <span className="mb-1 block text-xs font-black uppercase tracking-wider text-slate-500">
            Código de autenticidade
          </span>
          <input
            value={codigo}
            onChange={(e) => setCodigo(e.target.value.toUpperCase())}
            onKeyDown={(e) => { if (e.key === 'Enter') void conferir(); }}
            placeholder="XXXX-XXXX-XXXX"
            autoComplete="off"
            className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-center text-base font-extrabold tracking-widest text-slate-900 outline-none focus:border-[#0C326F]"
          />
        </label>

        <button
          type="button"
          disabled={!codigo.trim() || conferindo}
          onClick={() => void conferir()}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#0C326F] px-4 py-3 text-sm font-extrabold text-white cursor-pointer hover:bg-[#12A437] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <FileSearch className="h-5 w-5" />
          {conferindo ? 'Conferindo…' : 'Conferir código'}
        </button>

        {erro && (
          <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-800">
            <XCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <span>{erro} Confira o código impresso no documento.</span>
          </div>
        )}

        {resultado?.valido && (
          <div className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
            <p className="flex items-center gap-2 font-black">
              <BadgeCheck className="h-5 w-5 shrink-0 text-[#12A437]" />
              Documento válido
            </p>
            <p><span className="font-bold">Documento:</span> {resultado.documento}</p>
            {resultado.aluno && (
              <p><span className="font-bold">Estudante:</span> {resultado.aluno}</p>
            )}
            {resultado.anoLetivo && (
              <p><span className="font-bold">Ano letivo:</span> {resultado.anoLetivo}</p>
            )}
            {resultado.situacao && (
              <p><span className="font-bold">Situação:</span> {resultado.situacao}</p>
            )}
            <p><span className="font-bold">Emitido em:</span> {dataBr(resultado.emitidoEm)}</p>
          </div>
        )}
      </div>
    </div>
  );
};
