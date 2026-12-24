import React from 'react';

/** Legenda única das planilhas de notas/faltas (visualizar e editar):
 *  Sit. L, A/E, SF e os selos AP/RC/RF/RP, nas cores dos próprios selos. */
const ITENS: { selo: string; texto: string; classe: string }[] = [
  { selo: 'A', texto: 'Ativa', classe: 'bg-emerald-100 text-emerald-800' },
  { selo: 'E', texto: 'Encerrada', classe: 'bg-slate-200 text-slate-700' },
  { selo: 'AP', texto: 'Aprovado', classe: 'bg-emerald-100 text-emerald-800' },
  { selo: 'RC', texto: 'Recuperação', classe: 'bg-amber-200 text-amber-900' },
  { selo: 'RF', texto: 'Reclassificação (frequência)', classe: 'bg-orange-200 text-orange-900' },
  { selo: 'RP', texto: 'Reprovado', classe: 'bg-rose-200 text-rose-900' },
];

export const LegendaPlanilha: React.FC = () => (
  <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-semibold">
    <span>Sit. L = Situação Letiva</span>
    {ITENS.map((item) => (
      <span key={item.selo} className="flex items-center gap-1">
        <span className={`px-1.5 py-0.5 rounded text-[10px] font-black ${item.classe}`}>{item.selo}</span>
        {item.texto}
      </span>
    ))}
    <span>SF = Situação Final da divisão</span>
  </span>
);
