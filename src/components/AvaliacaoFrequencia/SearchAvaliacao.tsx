import React, { useMemo, useState } from 'react';
import { BookOpen, CalendarDays, Edit3, Eye, RotateCcw, School, UserCheck } from 'lucide-react';
import { Student, School as SchoolType } from '../../types/student';
import { Disciplina, Turma } from '../../types/avaliacao';
import { TurmasDoAlunoModal } from './TurmasDoAlunoModal';
import { TurmaCardQuadrado, TurmasLayoutToggle, classeLayoutTurmas, useLayoutTurmas } from '../ui/TurmaCardQuadrado';

interface SearchAvaliacaoProps {
  activeSchool?: SchoolType;
  students: Student[];
  turmas: Turma[];
  onOpenView: (turma: Turma, selectedStudent?: Student, disciplina?: Disciplina) => void;
  onOpenEdit: (turma: Turma, selectedStudent?: Student) => void;
  onOpenRegistroAulas?: () => void;
  onOpenGerarAulas?: () => void;
}

const norm = (v?: string) =>
  (v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Parcial: cada palavra buscada precisa ser começo do 1º ou do 2º nome.
 *  Nome completo (3+ palavras): todas precisam aparecer no nome. */
export function nomeCorresponde(nomeCompleto: string, busca: string): boolean {
  const palavras = norm(nomeCompleto).split(/\s+/).filter(Boolean);
  const termos = norm(busca).split(/\s+/).filter(Boolean);
  if (!termos.length) return true;
  if (termos.length >= 3) return termos.every((t) => palavras.some((p) => p.startsWith(t)));
  const primeiroSegundo = palavras.slice(0, 2);
  return termos.every((t) => primeiroSegundo.some((p) => p.startsWith(t)));
}

const campo = 'w-full min-w-0 px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-slate-800';
const rotulo = 'block text-xs font-extrabold text-sky-900 mb-1';

export const SearchAvaliacao: React.FC<SearchAvaliacaoProps> = ({
  activeSchool, students, turmas, onOpenView, onOpenEdit, onOpenRegistroAulas, onOpenGerarAulas,
}) => {
  const [activeTab, setActiveTab] = useState<'aluno' | 'turma'>('turma');
  const [layoutTurmas, setLayoutTurmas] = useLayoutTurmas();
  const [modalStudent, setModalStudent] = useState<Student | null>(null);
  const [modalTurmas, setModalTurmas] = useState<Turma[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);

  // Filtros opcionais (as listas já aparecem direto, sem tela de pesquisa)
  const [filtroCodigo, setFiltroCodigo] = useState('');
  const [filtroEtapa, setFiltroEtapa] = useState('');
  const [filtroNivel, setFiltroNivel] = useState('');
  const [turmaLivrinho, setTurmaLivrinho] = useState<Turma | null>(null);

  const [alunoNome, setAlunoNome] = useState('');
  const [alunoMatricula, setAlunoMatricula] = useState('');
  const [alunoInep, setAlunoInep] = useState('');
  const [alunoNascimento, setAlunoNascimento] = useState('');
  const [alunoFiliacao, setAlunoFiliacao] = useState('');

  // Só alunos reais da escola ativa (ou vinculados a uma turma dela).
  // Aluno de outra escola/sem vínculo nunca aparece aqui.
  const alunosDaEscola = useMemo(() => {
    const idsNasTurmas = new Set(turmas.flatMap((t) => t.alunosIds || []));
    return students.filter(
      (s) => (activeSchool && s.escolaAtualId === activeSchool.id) || idsNasTurmas.has(s.id),
    );
  }, [students, turmas, activeSchool]);

  const turmaDoAluno = (s: Student) => turmas.find((t) => (t.alunosIds || []).includes(s.id));

  // LGPD: filtro complexo obrigatório, sem pesquisar por turma.
  // Só busca com INEP ou matrícula sozinho, ou 2+ campos (nome, nascimento, filiação).
  const camposAluno = [alunoNome.trim().length >= 2, alunoNascimento.trim() !== '', alunoFiliacao.trim().length >= 2].filter(Boolean).length;
  const podeBuscarAluno = alunoMatricula.trim() !== '' || alunoInep.trim() !== '' || camposAluno >= 2;
  const alunosFiltrados = useMemo(() => !podeBuscarAluno ? [] : alunosDaEscola.filter((s) => {
    if (!nomeCorresponde(s.nomeCompleto, alunoNome)) return false;
    if (alunoMatricula.trim() && !norm(s.codigoSimade).includes(norm(alunoMatricula))) return false;
    if (alunoInep.trim() && !norm(s.codigoInep).includes(norm(alunoInep))) return false;
    if (alunoNascimento.trim()) {
      const nasc = norm(s.dataNascimento).replace(/\D/g, '');
      const busca = alunoNascimento.replace(/\D/g, '');
      const invertida = busca.length === 8 ? busca.slice(4) + busca.slice(2, 4) + busca.slice(0, 2) : busca;
      if (!nasc.includes(busca) && !nasc.includes(invertida)) return false;
    }
    if (alunoFiliacao.trim() && !(s.filiacao || []).some((f) => nomeCorresponde(f.nome, alunoFiliacao))) return false;
    return true;
  }), [alunosDaEscola, alunoNome, alunoMatricula, alunoInep, alunoNascimento, alunoFiliacao, podeBuscarAluno]);

  const turmasFiltradas = useMemo(() => turmas.filter((t) => {
    if (filtroCodigo.trim() && !norm(t.codigo).includes(norm(filtroCodigo))) return false;
    if (filtroEtapa && norm(t.etapa) !== norm(filtroEtapa)) return false;
    if (filtroNivel && norm(t.nivel) !== norm(filtroNivel)) return false;
    return true;
  }), [turmas, filtroCodigo, filtroEtapa, filtroNivel]);

  const abrirAluno = (s: Student) => {
    setModalStudent(s);
    setModalTurmas(turmas.filter((t) => (t.alunosIds || []).includes(s.id)));
    setIsModalOpen(true);
  };

  const limparAluno = () => {
    setAlunoNome(''); setAlunoMatricula('');
    setAlunoInep(''); setAlunoNascimento(''); setAlunoFiliacao('');
  };


  const aba = (id: typeof activeTab, texto: string, Icone: any) => (
    <button onClick={() => setActiveTab(id)}
      className={`flex-1 min-w-[160px] py-3 px-4 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer ${activeTab === id ? 'bg-sky-600 text-white' : 'text-sky-900 hover:bg-sky-50'}`}>
      <Icone className="w-4 h-4" /><span>{texto}</span>
    </button>
  );

  return (
    <div className="space-y-4 w-full min-w-0">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 w-full">
        <div className="min-w-0">
          <h1 className="text-2xl font-black text-sky-950 tracking-tight">Avaliação/Frequência</h1>
          <p className="text-xs text-sky-800 mt-1">Turmas e alunos da sua escola, direto na tela. No livrinho do card você entra só na disciplina escolhida.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenGerarAulas && (
            <button type="button" onClick={onOpenGerarAulas} className="px-5 py-2.5 bg-sky-700 hover:bg-sky-800 text-white text-xs font-extrabold uppercase tracking-wider rounded-full flex items-center gap-2 cursor-pointer">
              <CalendarDays className="w-4 h-4" />Distribuição Semanal de Aulas
            </button>
          )}
          {onOpenRegistroAulas && (
            <button type="button" onClick={onOpenRegistroAulas} className="px-5 py-2.5 bg-sky-700 hover:bg-sky-800 text-white text-xs font-extrabold uppercase tracking-wider rounded-full flex items-center gap-2 cursor-pointer">
              <UserCheck className="w-4 h-4" />Aulas Dadas e Faltas
            </button>
          )}
        </div>
      </div>

      {activeSchool && (
        <div className="bg-gradient-to-r from-sky-900 to-sky-800 text-white rounded-2xl p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-3 border border-sky-700 w-full">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 bg-white/10 rounded-xl text-sky-200 shrink-0"><School className="w-6 h-6" /></div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300 bg-sky-950/60 px-2 py-0.5 rounded-md">Escola Selecionada</span>
                {activeSchool.codeInep && <span className="text-[10px] font-mono text-sky-200">INEP: {activeSchool.codeInep}</span>}
              </div>
              <h2 className="text-sm md:text-base font-extrabold text-white mt-0.5">{activeSchool.name}</h2>
              <p className="text-xs text-sky-200">{activeSchool.city} - {activeSchool.uf} • {turmas.length} turma{turmas.length !== 1 ? 's' : ''} nesta unidade</p>
            </div>
          </div>
          <span className="text-xs font-semibold bg-emerald-500/20 text-emerald-200 px-3 py-1 rounded-full border border-emerald-400/30 shrink-0">• Turmas reais da sua escola</span>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-sky-200 p-1.5 flex flex-wrap gap-1 w-full">
        {aba('turma', 'TURMAS', School)}
        {aba('aluno', 'ALUNOS', UserCheck)}
      </div>

      {activeTab === 'turma' && (
        <div className="bg-white rounded-2xl border border-sky-200 overflow-hidden w-full">
          <div className="p-4 border-b border-sky-100 grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
            <div className="min-w-0"><label className={rotulo}>Código da turma</label>
              <input value={filtroCodigo} onChange={(e) => setFiltroCodigo(e.target.value)} placeholder="Código..." className={campo} /></div>
            <div className="min-w-0"><label className={rotulo}>Etapa</label>
              <select value={filtroEtapa} onChange={(e) => setFiltroEtapa(e.target.value)} className={campo}>
                <option value="">Todas</option>
                {[...new Set(turmas.map((t) => t.etapa).filter(Boolean))].map((v) => <option key={v} value={v}>{v}</option>)}
              </select></div>
            <div className="min-w-0"><label className={rotulo}>Nível de ensino</label>
              <select value={filtroNivel} onChange={(e) => setFiltroNivel(e.target.value)} className={campo}>
                <option value="">Todos</option>
                {[...new Set(turmas.map((t) => t.nivel).filter(Boolean))].map((v) => <option key={v} value={v}>{v}</option>)}
              </select></div>
          </div>
          <div className="p-4">
            {turmasFiltradas.length === 0 ? (
              <p className="py-12 text-center text-slate-500 text-sm">Nenhuma turma encontrada.</p>
            ) : (
              <><div className="flex justify-end mb-3"><TurmasLayoutToggle layout={layoutTurmas} onTrocar={setLayoutTurmas} /></div><div className={classeLayoutTurmas(layoutTurmas)}>
                {turmasFiltradas.map((turma) => (
                  <TurmaCardQuadrado key={turma.id} nome={turma.nome} codigo={turma.codigo}
                    etapa={turma.etapa} turno={turma.turno}
                    detalhe={`${turma.disciplinas?.length || 0} disciplina(s) • ${turma.alunosIds?.length || 0} aluno(s)`}
                    relatorio={[
                      ['Disciplinas', String(turma.disciplinas?.length || 0)],
                      ['Alunos', String(turma.alunosIds?.length || 0)],
                      ['Período letivo', turma.periodoLetivo || '-'],
                      ['Nível', turma.nivel || '-'],
                    ]}
                    onEditar={() => onOpenEdit(turma)} tituloEditar="Lançar avaliação/frequência"
                    onDisciplinas={() => setTurmaLivrinho(turma)} />
                ))}
              </div></>
            )}
          </div>
          <p className="px-4 py-3 text-xs text-slate-600 border-t border-slate-200">{turmasFiltradas.length} de {turmas.length} turma(s)</p>
        </div>
      )}

      {activeTab === 'aluno' && (
        <div className="bg-white rounded-2xl border border-sky-200 overflow-hidden w-full">
          <div className="p-4 border-b border-sky-100 space-y-3">
            <div className="flex flex-wrap gap-2 items-center justify-between">
              <p className="text-xs font-semibold text-slate-600">Pesquisar aluno: preencha mais de um campo (ex.: nome + nascimento, nome + filiação). Só INEP ou matrícula busca sozinho.</p>
              <button onClick={limparAluno} className="px-4 py-2 text-xs font-extrabold text-sky-800 border border-sky-600 rounded-full flex items-center gap-1.5 cursor-pointer uppercase">
                Limpar <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 items-end">
                <div className="min-w-0"><label className={rotulo}>Nome do aluno</label>
                  <input value={alunoNome} onChange={(e) => setAlunoNome(e.target.value)} placeholder="Nome completo" className={campo} /></div>
                <div className="min-w-0"><label className={rotulo}>Código de matrícula</label>
                  <input value={alunoMatricula} onChange={(e) => setAlunoMatricula(e.target.value)} placeholder="Código de matrícula" className={campo} /></div>
                <div className="min-w-0"><label className={rotulo}>INEP</label>
                  <input value={alunoInep} onChange={(e) => setAlunoInep(e.target.value)} placeholder="Código INEP" className={campo} /></div>
                <div className="min-w-0"><label className={rotulo}>Data de nascimento</label>
                  <input value={alunoNascimento} onChange={(e) => setAlunoNascimento(e.target.value)} placeholder="DD/MM/AAAA" className={campo} /></div>
                <div className="min-w-0"><label className={rotulo}>Filiação</label>
                  <input value={alunoFiliacao} onChange={(e) => setAlunoFiliacao(e.target.value)} placeholder="Nome da mãe/pai/responsável" className={campo} /></div>
              </div>
          </div>
          <div className="overflow-x-auto">
            <table className="sirede-table-wide text-left border-collapse text-xs">
              <thead><tr className="bg-sky-100/70 text-sky-950 font-extrabold border-b border-sky-200 uppercase tracking-wider">
                <th className="py-3 px-4">Aluno</th><th className="py-3 px-4">Matrícula</th>
                <th className="py-3 px-4">Turma</th><th className="py-3 px-4 text-center">Ações</th>
              </tr></thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {alunosFiltrados.length === 0 ? (
                  <tr><td colSpan={4} className="py-12 text-center text-slate-500">{podeBuscarAluno ? 'Nenhum aluno encontrado nesta escola para esse filtro.' : 'Preencha mais de um campo para pesquisar. Só INEP ou matrícula busca sozinho.'}</td></tr>
                ) : alunosFiltrados.slice(0, 100).map((s) => (
                  <tr key={s.id} className="hover:bg-sky-50/50">
                    <td className="py-3 px-4 font-bold text-slate-900">{s.nomeCompleto}</td>
                    <td className="py-3 px-4 font-mono text-slate-700">{s.codigoSimade || '-'}</td>
                    <td className="py-3 px-4 text-slate-700">{turmaDoAluno(s)?.nome || 'Sem turma'}</td>
                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      <button onClick={() => abrirAluno(s)} className="sirede-acao-btn text-sky-700 hover:bg-sky-100 rounded-lg border border-sky-300 cursor-pointer">
                        <Eye className="w-4 h-4" /><span>Ver turmas</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="px-4 py-3 text-xs text-slate-600 border-t border-slate-200">
            {podeBuscarAluno ? `${alunosFiltrados.length} aluno(s) encontrado(s)` : 'Nenhum aluno listado sem filtro.'}
          </p>
        </div>
      )}

      {turmaLivrinho && (
        <div className="fixed inset-0 z-[9997] flex items-center justify-center p-4 bg-slate-950/55"
          onClick={() => setTurmaLivrinho(null)} role="dialog" aria-modal="true" aria-label={`Disciplinas de ${turmaLivrinho.nome}`}>
          <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto bg-white rounded-2xl shadow-2xl"
            onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-3 px-4 py-3 bg-[#0c326f] text-white sticky top-0">
              <h3 className="text-sm font-extrabold min-w-0 break-words">Disciplinas — {turmaLivrinho.nome}</h3>
              <button type="button" onClick={() => setTurmaLivrinho(null)} aria-label="Fechar"
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg hover:bg-white/15 cursor-pointer shrink-0">✕</button>
            </div>
            <div className="p-4">
              {(turmaLivrinho.disciplinas || []).length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">Esta turma ainda não tem disciplinas vinculadas.</p>
              ) : (
                <div className="sirede-mini-grid">
                  {(turmaLivrinho.disciplinas || []).map((disciplina) => (
                    <button key={disciplina.id} type="button"
                      onClick={() => { const t = turmaLivrinho; setTurmaLivrinho(null); onOpenView(t, undefined, disciplina); }}
                      className="sirede-mini-card text-left cursor-pointer hover:border-[#12a437] hover:bg-emerald-50/50">
                      <BookOpen className="w-5 h-5 text-[#12a437]" />
                      <h4 className="mt-2">{disciplina.nome}</h4>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {modalStudent && (
        <TurmasDoAlunoModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          student={modalStudent}
          turmas={modalTurmas}
          onSelectAction={(turma, mode) => {
            setIsModalOpen(false);
            if (mode === 'VISUALIZAR') onOpenView(turma, modalStudent);
            else onOpenEdit(turma, modalStudent);
          }}
        />
      )}
    </div>
  );
};
