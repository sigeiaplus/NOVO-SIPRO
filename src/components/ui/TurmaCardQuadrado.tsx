import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Eye, FileText, LayoutGrid, List, Pencil, School, Trash2, X } from 'lucide-react';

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
  /** Enturmar: documento abre pra enturmar, olho visualiza enturmados. Sem lápis. */
  onEnturmar?: () => void;
  enturmados?: string[];
  tituloVisualizacao?: string;
  /** Só o card: clicar nele entra, sem olho/lápis/livrinho. */
  apenasCard?: boolean;
  /** Olho entra na tela só visualizando (Avaliações), em vez do relatório. */
  onVisualizar?: () => void;
  /** Card maior, sem espaço sobrando (Fechar Período). */
  grande?: boolean;
  /** Lixeira (Encerramento): entrar e remover encerramentos da turma. */
  onLixeira?: () => void;
}> = ({ nome, codigo, etapa, turno, detalhe, relatorio = [], onEditar, tituloEditar = 'Editar turma', onDisciplinas, selecionada = false, onSelecionar, onEnturmar, enturmados, tituloVisualizacao, apenasCard = false, onVisualizar, grande = false, onLixeira }) => {
  const [relatorioAberto, setRelatorioAberto] = useState(false);
  const [enturmadosAberto, setEnturmadosAberto] = useState(false);
  const linhas: Array<[string, string]> = [
    ['Turma', nome],
    ...(codigo ? [['Código', codigo] as [string, string]] : []),
    ...(etapa ? [['Etapa', etapa] as [string, string]] : []),
    ...(turno ? [['Turno', turno] as [string, string]] : []),
    ...relatorio,
  ];
  return (
    <>
      <div className={`sirede-turma-card${selecionada ? ' sirede-turma-card-selecionada' : ''}${apenasCard ? ' sirede-turma-card-clicavel' : ''}${grande ? ' sirede-turma-card-grande' : ''}`} onClick={onSelecionar} role={onSelecionar ? 'button' : undefined} aria-pressed={onSelecionar ? selecionada : undefined} title={apenasCard ? `Entrar em ${nome}` : undefined}>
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
        {!apenasCard && (<div className="flex items-center gap-2 pt-3 mt-auto shrink-0">
          <button type="button" onClick={(e) => { e.stopPropagation(); if (onVisualizar) onVisualizar(); else if (onEnturmar || tituloVisualizacao) setEnturmadosAberto(true); else setRelatorioAberto(true); }}
            title={tituloVisualizacao || (onEnturmar ? 'Visualizar estudantes enturmados' : 'Relatório geral da turma')}
            aria-label={onEnturmar ? `Visualizar enturmados de ${nome}` : `Relatório geral de ${nome}`}
            className="inline-flex items-center justify-center w-10 h-10 shrink-0 rounded-xl border border-sky-300 text-sky-800 hover:bg-sky-100 cursor-pointer">
            <Eye className="w-5 h-5" />
          </button>
          {onEnturmar ? (
            <button type="button" onClick={(e) => { e.stopPropagation(); onEnturmar(); }} title="Enturmar estudantes"
              aria-label={`Enturmar estudantes em ${nome}`}
              className="inline-flex items-center justify-center w-10 h-10 shrink-0 rounded-xl border border-[#0c326f] bg-[#0c326f] text-white hover:bg-[#12a437] cursor-pointer">
              <FileText className="w-5 h-5" />
            </button>
          ) : (
            <>
              <button type="button" onClick={(e) => { e.stopPropagation(); onEditar(); }} title={tituloEditar}
                aria-label={`${tituloEditar}: ${nome}`}
                className="inline-flex items-center justify-center w-10 h-10 shrink-0 rounded-xl border border-emerald-300 text-emerald-800 hover:bg-emerald-100 cursor-pointer">
                <Pencil className="w-5 h-5" />
              </button>
              {onLixeira && (
                <button type="button" onClick={(e) => { e.stopPropagation(); onLixeira(); }} title="Remover encerramentos"
                  aria-label={`Remover encerramentos de ${nome}`}
                  className="inline-flex items-center justify-center w-10 h-10 shrink-0 rounded-xl border border-rose-300 text-rose-700 hover:bg-rose-100 cursor-pointer">
                  <Trash2 className="w-5 h-5" />
                </button>
              )}
              {onDisciplinas && (
                <button type="button" onClick={(e) => { e.stopPropagation(); onDisciplinas(); }} title="Disciplinas da turma"
                  aria-label={`Disciplinas de ${nome}`}
                  className="inline-flex items-center justify-center w-10 h-10 shrink-0 rounded-xl border border-sky-800 bg-[#0c326f] text-white hover:bg-[#12a437] cursor-pointer">
                  <BookOpen className="w-5 h-5" />
                </button>
              )}
            </>
          )}
        </div>)}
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
      {enturmadosAberto && createPortal(
        <div className="fixed inset-0 z-[9997] flex items-center justify-center p-4 bg-slate-950/55"
          onClick={() => setEnturmadosAberto(false)} role="dialog" aria-modal="true" aria-label={`Estudantes enturmados em ${nome}`}>
          <div className="w-full max-w-md max-h-[85vh] overflow-y-auto bg-white rounded-2xl shadow-2xl"
            onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-3 px-4 py-3 bg-[#0c326f] text-white sticky top-0">
              <h3 className="text-sm font-extrabold min-w-0 break-words">{tituloVisualizacao || 'Enturmados'} — {nome} ({enturmados?.length || 0})</h3>
              <button type="button" onClick={() => setEnturmadosAberto(false)} aria-label="Fechar"
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg hover:bg-white/15 cursor-pointer shrink-0">
                <X className="w-5 h-5" />
              </button>
            </div>
            {(enturmados?.length || 0) === 0 ? (
              <p className="p-6 text-center text-sm text-slate-500">Nenhum registro nesta turma.</p>
            ) : (
              <ol className="divide-y divide-slate-100 text-sm">
                {enturmados!.map((aluno, i) => (
                  <li key={`${aluno}-${i}`} className="px-4 py-2.5 font-semibold text-slate-900">{i + 1}. {aluno}</li>
                ))}
              </ol>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
};

export default TurmaCardQuadrado;


/** Filtro de turmas do sistema todo: só código, etapa, nível de ensino e turno. */
export interface TurmaFiltravel { codigo?: string | null; etapa?: string | null; nivel?: string | null; turno?: string | null }
export function useFiltroTurmas<T extends TurmaFiltravel>(turmas: T[]) {
  const [codigo, setCodigo] = useState('');
  const [etapa, setEtapa] = useState('');
  const [nivel, setNivel] = useState('');
  const [turno, setTurno] = useState('');
  const opcoes = useMemo(() => ({
    etapas: [...new Set(turmas.map((t) => t.etapa).filter(Boolean))].sort() as string[],
    niveis: [...new Set(turmas.map((t) => t.nivel).filter(Boolean))].sort() as string[],
    turnos: [...new Set(turmas.map((t) => t.turno).filter(Boolean))].sort() as string[],
  }), [turmas]);
  const filtradas = useMemo(() => turmas.filter((t) =>
    (!codigo.trim() || (t.codigo || '').toLowerCase().includes(codigo.trim().toLowerCase())) &&
    (!etapa || t.etapa === etapa) &&
    (!nivel || t.nivel === nivel) &&
    (!turno || t.turno === turno)
  ), [turmas, codigo, etapa, nivel, turno]);
  const limpar = () => { setCodigo(''); setEtapa(''); setNivel(''); setTurno(''); };
  const filtro = { codigo, setCodigo, etapa, setEtapa, nivel, setNivel, turno, setTurno, opcoes, limpar };
  return { filtradas, filtro };
}
export const FiltroTurmas: React.FC<{ filtro: ReturnType<typeof useFiltroTurmas>['filtro'] }> = ({ filtro }) => {
  const rotulo = 'block text-[11px] font-bold text-slate-500 uppercase mb-1';
  const campo = 'w-full text-xs p-2.5 rounded-xl border border-slate-300 bg-white font-medium focus:outline-none focus:ring-2 focus:ring-[#0c326f]';
  const sel = (valor: string, set: (v: string) => void, opcoes: string[], todos: string) => (
    <select value={valor} onChange={(e) => set(e.target.value)} className={campo}>
      <option value="">{todos}</option>
      {opcoes.map((v) => <option key={v} value={v}>{v}</option>)}
    </select>
  );
  return (
    <div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <div className="min-w-0"><label className={rotulo}>Código da turma</label>
          <input type="text" value={filtro.codigo} onChange={(e) => filtro.setCodigo(e.target.value)} placeholder="Código..." className={campo} /></div>
        <div className="min-w-0"><label className={rotulo}>Etapa</label>{sel(filtro.etapa, filtro.setEtapa, filtro.opcoes.etapas, 'Todas')}</div>
        <div className="min-w-0"><label className={rotulo}>Nível de ensino</label>{sel(filtro.nivel, filtro.setNivel, filtro.opcoes.niveis, 'Todos')}</div>
        <div className="min-w-0"><label className={rotulo}>Turno</label>{sel(filtro.turno, filtro.setTurno, filtro.opcoes.turnos, 'Todos')}</div>
        <button type="button" onClick={filtro.limpar}
          className="h-11 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs uppercase tracking-wider rounded-full cursor-pointer">Limpar</button>
      </div>
    </div>
  );
};

/** Cards de turma para selecionar: quadrados ou lista. */
export const TurmasCardsSeletor: React.FC<{
  turmas: Array<{ id: string; nome: string; codigo?: string | null; etapa?: string | null; nivel?: string | null; turno?: string | null }>;
  turmaId: string;
  onSelecionar: (id: string) => void;
}> = ({ turmas, turmaId, onSelecionar }) => {
  const [layout, setLayout] = useLayoutTurmas();
  const { filtradas, filtro } = useFiltroTurmas(turmas);
  if (turmas.length === 0) return <p className="text-xs font-semibold text-slate-500">Sem turmas cadastradas nesta escola.</p>;
  return (
    <div className="space-y-3">
      <FiltroTurmas filtro={filtro} />
      <div className="flex justify-end"><TurmasLayoutToggle layout={layout} onTrocar={setLayout} /></div>
      {filtradas.length === 0 ? <p className="text-xs font-semibold text-slate-500">Nenhuma turma encontrada para esse filtro.</p> : (
      <div className={classeLayoutTurmas(layout)}>
        {filtradas.map((t) => (
          <TurmaCardQuadrado key={t.id} nome={t.nome} codigo={t.codigo} etapa={t.etapa} turno={t.turno}
            apenasCard
            selecionada={t.id === turmaId}
            onSelecionar={() => onSelecionar(t.id)}
            onEditar={() => onSelecionar(t.id)} tituloEditar="Selecionar turma" />
        ))}
      </div>)}
    </div>
  );
};

export type LayoutTurmas = 'quadrados' | 'lista';
export function useLayoutTurmas(): [LayoutTurmas, (l: LayoutTurmas) => void] {
  const [layout, setLayout] = useState<LayoutTurmas>(() => {
    try { return localStorage.getItem('sirede_layout_turmas') === 'lista' ? 'lista' : 'quadrados'; } catch { return 'quadrados'; }
  });
  const trocar = (l: LayoutTurmas) => { setLayout(l); try { localStorage.setItem('sirede_layout_turmas', l); } catch {} };
  return [layout, trocar];
}
export const classeLayoutTurmas = (layout: LayoutTurmas) =>
  layout === 'lista' ? 'sirede-turmas-grid sirede-turmas-lista' : 'sirede-turmas-grid';
export const TurmasLayoutToggle: React.FC<{ layout: LayoutTurmas; onTrocar: (l: LayoutTurmas) => void }> = ({ layout, onTrocar }) => (
  <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-full p-1 w-fit" role="group" aria-label="Visualização das turmas">
    {([
      ['quadrados', LayoutGrid, 'Quadrados'],
      ['lista', List, 'Lista'],
    ] as const).map(([id, Icon, rotulo]) => (
      <button key={id} type="button" onClick={() => onTrocar(id)} title={rotulo} aria-label={rotulo} aria-pressed={layout === id}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-extrabold cursor-pointer ${layout === id ? 'bg-[#0c326f] text-white' : 'text-slate-600 hover:bg-[#eef4fb]'}`}>
        <Icon className="w-3.5 h-3.5" /><span className="hidden sm:inline">{rotulo}</span>
      </button>
    ))}
  </div>
);
