import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Eye, Pencil, School, X } from 'lucide-react';

/**
 * Card de turma aprovado: literalmente quadrado, nome e código, etapa,
 * turno, olho = relatório geral compacto, lápis = editar (sempre visível,
 * mesmo para quem só visualiza). Sem botão Abrir.
 */
export const TurmaCardQuadrado: React.FC<{
  nome: string;
  codigo?: string | null;
  etapa?: string | null;
  turno?: string | null;
  detalhe?: string;
  relatorio?: Array<[string, string]>;
  onEditar: () => void;
  tituloEditar?: string;
  /** Livrinho: selecionar disciplina e acessar só ela. */
  onDisciplinas?: () => void;
  selecionada?: boolean;
  onSelecionar?: () => void;
}> = ({ nome, codigo, etapa, turno, detalhe, relatorio = [], onEditar, tituloEditar = 'Editar turma', onDisciplinas, selecionada = false, onSelecionar }) => {
  const [relatorioAberto, setRelatorioAberto] = useState(false);
  const linhas: Array<[string, string]> = [
    ['Turma', nome],
    ...(codigo ? [['Código', codigo] as [string, string]] : []),
    ...(etapa ? [['Etapa', etapa] as [string, string]] : []),
    ...(turno ? [['Turno', turno] as [string, string]] : []),
    ...relatorio,
  ];
  return (
    <>
      <div className={`sirede-turma-card${selecionada ? ' sirede-turma-card-selecionada' : ''}`} onClick={onSelecionar} role={onSelecionar ? 'button' : undefined} aria-pressed={onSelecionar ? selecionada : undefined}>
        <div className="min-w-0">
          <span className="inline-flex p-2 rounded-xl bg-sky-50 border border-sky-200 text-sky-800">
            <School className="w-5 h-5" />
          </span>
          <h3 className="mt-3 text-sm font-extrabold text-sky-950 leading-snug break-words">
            {nome}{codigo ? ` (${codigo})` : ''}
          </h3>
          {etapa && <p className="mt-1 text-xs font-semibold text-slate-600">{etapa}</p>}
          {turno && <p className="text-xs font-semibold text-slate-600">{turno}</p>}
          {detalhe && <p className="mt-1 text-[11px] font-semibold text-slate-500">{detalhe}</p>}
        </div>
        <div className="flex items-center gap-2 pt-3 mt-auto shrink-0">
          <button type="button" onClick={(e) => { e.stopPropagation(); setRelatorioAberto(true); }} title="Relatório geral da turma"
            aria-label={`Relatório geral de ${nome}`}
            className="inline-flex items-center justify-center w-10 h-10 shrink-0 rounded-xl border border-sky-300 text-sky-800 hover:bg-sky-100 cursor-pointer">
            <Eye className="w-5 h-5" />
          </button>
          <button type="button" onClick={(e) => { e.stopPropagation(); onEditar(); }} title={tituloEditar}
            aria-label={`${tituloEditar}: ${nome}`}
            className="inline-flex items-center justify-center w-10 h-10 shrink-0 rounded-xl border border-emerald-300 text-emerald-800 hover:bg-emerald-100 cursor-pointer">
            <Pencil className="w-5 h-5" />
          </button>
          {onDisciplinas && (
            <button type="button" onClick={(e) => { e.stopPropagation(); onDisciplinas(); }} title="Disciplinas da turma"
              aria-label={`Disciplinas de ${nome}`}
              className="inline-flex items-center justify-center w-10 h-10 shrink-0 rounded-xl border border-sky-800 bg-[#0c326f] text-white hover:bg-[#12a437] cursor-pointer">
              <BookOpen className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>
      {relatorioAberto && createPortal(
        <div className="fixed inset-0 z-[9997] flex items-center justify-center p-4 bg-slate-950/55"
          onClick={() => setRelatorioAberto(false)} role="dialog" aria-modal="true" aria-label={`Relatório geral de ${nome}`}>
          <div className="w-full max-w-md bg-white rounded-2xl border border-sky-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-3 px-4 py-3 bg-sky-900 text-white">
              <h3 className="text-sm font-extrabold min-w-0 break-words">Relatório geral — {nome}</h3>
              <button type="button" onClick={() => setRelatorioAberto(false)} aria-label="Fechar"
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg hover:bg-white/15 cursor-pointer shrink-0">
                <X className="w-5 h-5" />
              </button>
            </div>
            <dl className="divide-y divide-slate-100 text-sm">
              {linhas.map(([rotulo, valor]) => (
                <div key={rotulo} className="flex items-start justify-between gap-4 px-4 py-2.5">
                  <dt className="font-bold text-slate-500 shrink-0">{rotulo}</dt>
                  <dd className="font-semibold text-slate-900 text-right break-words min-w-0">{valor}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
};

export default TurmaCardQuadrado;

/** Grade de cards quadrados para selecionar a turma (sem lista suspensa). */
export const TurmasCardsSeletor: React.FC<{
  turmas: Array<{ id: string; nome: string; codigo?: string | null; etapa?: string | null; turno?: string | null }>;
  turmaId: string;
  onSelecionar: (id: string) => void;
}> = ({ turmas, turmaId, onSelecionar }) => (
  turmas.length === 0
    ? <p className="text-xs font-semibold text-slate-500">Sem turmas cadastradas nesta escola.</p>
    : <div className="sirede-turmas-grid">
        {turmas.map((t) => (
          <TurmaCardQuadrado key={t.id} nome={t.nome} codigo={t.codigo} etapa={t.etapa} turno={t.turno}
            selecionada={t.id === turmaId}
            onSelecionar={() => onSelecionar(t.id)}
            onEditar={() => onSelecionar(t.id)} tituloEditar="Selecionar turma" />
        ))}
      </div>
);
