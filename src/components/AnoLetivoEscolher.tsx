import React from 'react';
import { ArrowLeft, CalendarDays, Check } from 'lucide-react';
import type { AnoLetivoOpcao } from '../lib/anoLetivoFiltro';

interface Props {
  opcoes: AnoLetivoOpcao[];
  selecionadoId: string;
  onSelecionar: (opcao: AnoLetivoOpcao) => void;
  onVoltar: () => void;
  onCriarAno: () => void;
}

/** Tela própria para escolher o ano letivo; calendário é só visual aqui. */
export const AnoLetivoEscolher: React.FC<Props> = ({
  opcoes,
  selecionadoId,
  onSelecionar,
  onVoltar,
  onCriarAno,
}) => (
  <div data-ano-letivo-permitido className="mx-auto w-full max-w-3xl space-y-4 pb-12">
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={onVoltar}
        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-xs font-extrabold text-[#0C326F]"
      >
        <ArrowLeft className="h-4 w-4" /> Voltar
      </button>
      <div>
        <h1 className="text-xl font-black tracking-tight text-slate-900">Ano Letivo</h1>
        <p className="text-xs font-semibold text-slate-600">
          Escolha o ano. Turmas, períodos, parâmetros e programas aparecem só dele.
        </p>
      </div>
    </div>

    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {[...opcoes].sort((a, b) => b.ano - a.ano).map((opcao) => {
        const atual = opcao.periodoId === selecionadoId;
        return (
          <button
            key={opcao.periodoId}
            type="button"
            onClick={() => onSelecionar(opcao)}
            className={`flex min-h-24 items-center gap-3 rounded-2xl border bg-white p-4 text-left shadow-xs transition-colors ${
              atual ? 'border-[#12A437]' : 'border-slate-200 hover:border-[#0C326F]/40'
            }`}
          >
            <span className="rounded-xl bg-[#eef4fb] p-3 text-[#0C326F]">
              <CalendarDays className="h-6 w-6" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-lg font-black text-slate-900">{opcao.ano}</span>
              <span className="block truncate text-xs font-semibold text-slate-600">{opcao.nome}</span>
              <span
                className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${
                  opcao.encerrado ? 'bg-slate-200 text-slate-700' : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {opcao.situacao}
              </span>
              {opcao.encerrado && (
                <span className="mt-1 block text-[11px] font-semibold text-slate-500">
                  Somente consulta
                </span>
              )}
            </span>
            {atual && <Check className="h-5 w-5 shrink-0 text-[#12A437]" />}
          </button>
        );
      })}
    </div>

    {opcoes.length === 0 && (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm font-bold text-slate-700">
        Nenhum ano letivo cadastrado nesta escola.
      </div>
    )}

    <button
      type="button"
      onClick={onCriarAno}
      className="min-h-11 rounded-xl bg-[#12A437] px-4 py-2 text-xs font-extrabold text-white"
    >
      Criar novo ano letivo
    </button>
  </div>
);
