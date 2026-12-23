import React, { useMemo, useState } from 'react';
import { BookOpen, CalendarDays, Edit3, Eye, RotateCcw, School, UserCheck } from 'lucide-react';
import { Student, School as SchoolType } from '../../types/student';
import { Turma } from '../../types/avaliacao';
import { TurmasDoAlunoModal } from './TurmasDoAlunoModal';
import { TurmaCardQuadrado } from '../ui/TurmaCardQuadrado';

interface SearchAvaliacaoProps {
  activeSchool?: SchoolType;
  students: Student[];
  turmas: Turma[];
  onOpenView: (turma: Turma, selectedStudent?: Student) => void;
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
  const [activeTab, setActiveTab] = useState<'aluno' | 'turma' | 'disciplina'>('turma');
  const [modalStudent, setModalStudent] = useState<Student | null>(null);
  const [modalTurmas, setModalTurmas] = useState<Turma[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);

  // Filtros opcionais (as listas já aparecem direto, sem tela de pesquisa)
  const [filtroTurma, setFiltroTurma] = useState('');
  const [filtroTurno, setFiltroTurno] = useState('');
  const [filtroDisciplina, setFiltroDisciplina] = useState('');

  const [modoAluno, setModoAluno] = useState<'simples' | 'complexo'>('simples');
  const [alunoNome, setAlunoNome] = useState('');
  const [alunoTurmaId, setAlunoTurmaId] = useState('');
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

  const alunosFiltrados = useMemo(() => alunosDaEscola.filter((s) => {
    if (!nomeCorresponde(s.nomeCompleto, alunoNome)) return false;
    if (modoAluno === 'simples') {
      if (alunoTurmaId && !(turmas.find((t) => t.id === alunoTurmaId)?.alunosIds || []).includes(s.id)) return false;
      return true;
    }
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
  }), [alunosDaEscola, alunoNome, alunoTurmaId, alunoMatricula, alunoInep, alunoNascimento, alunoFiliacao, modoAluno, turmas]);

  const turmasFiltradas = useMemo(() => turmas.filter((t) => {
    if (filtroTurno && norm(t.turno) !== norm(filtroTurno)) return false;
    if (!filtroTurma.trim()) return true;
    const alvo = norm(`${t.codigo} ${t.nome} ${t.etapa} ${t.turno} ${t.nivel}`);
    return norm(filtroTurma).split(/\s+/).every((termo) => alvo.includes(termo));
  }), [turmas, filtroTurma, filtroTurno]);

  const linhasDisciplina = useMemo(() => turmas.flatMap((t) =>
    (t.disciplinas || []).map((d) => ({ turma: t, disciplina: d })),
  ).filter(({ turma, disciplina }) => {
    if (!filtroDisciplina.trim()) return true;
    const alvo = norm(`${disciplina.nome} ${turma.nome} ${turma.codigo}`);
    return norm(filtroDisciplina).split(/\s+/).every((termo) => alvo.includes(termo));
  }), [turmas, filtroDisciplina]);

  const abrirAluno = (s: Student) => {
    setModalStudent(s);
    setModalTurmas(turmas.filter((t) => (t.alunosIds || []).includes(s.id)));
    setIsModalOpen(true);
  };

  const limparAluno = () => {
    setAlunoNome(''); setAlunoTurmaId(''); setAlunoMatricula('');
    setAlunoInep(''); setAlunoNascimento(''); setAlunoFiliacao('');
  };

  const acoesTurma = (turma: Turma) => (
    <div className="flex items-center justify-center gap-2">
      <button onClick={() => onOpenView(turma)} className="sirede-acao-btn text-sky-700 hover:bg-sky-100 rounded-lg border border-sky-300 cursor-pointer" title="Visualizar Avaliação/Frequência">
        <Eye className="w-4 h-4" /><span>Ver</span>
      </button>
      <button onClick={() => onOpenEdit(turma)} className="sirede-acao-btn text-emerald-700 hover:bg-emerald-100 rounded-lg border border-emerald-300 cursor-pointer" title="Lançar Avaliação/Frequência">
        <Edit3 className="w-4 h-4" /><span>Lançar</span>
      </button>
    </div>
  );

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
          <p className="text-xs text-sky-800 mt-1">Turmas, disciplinas e alunos da sua escola, direto na tela. Filtro é opcional.</p>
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
        {aba('disciplina', 'DISCIPLINAS', BookOpen)}
        {aba('aluno', 'ALUNOS', UserCheck)}
      </div>

      {activeTab === 'turma' && (
        <div className="bg-white rounded-2xl border border-sky-200 overflow-hidden w-full">
          <div className="p-4 border-b border-sky-100 grid grid-cols-1 md:grid-cols-[1fr_220px] gap-3 items-end">
            <div className="min-w-0">
              <label className={rotulo}>Filtrar turmas (opcional)</label>
              <input value={filtroTurma} onChange={(e) => setFiltroTurma(e.target.value)} placeholder="Nome, código, etapa..." className={campo} />
            </div>
            <div className="min-w-0">
              <label className={rotulo}>Turno</label>
              <select value={filtroTurno} onChange={(e) => setFiltroTurno(e.target.value)} className={campo}>
                <option value="">Todos os turnos</option>
                {[...new Set(turmas.map((t) => t.turno).filter(Boolean))].map((turno) => (
                  <option key={turno} value={turno}>{turno}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="p-4">
            {turmasFiltradas.length === 0 ? (
              <p className="py-12 text-center text-slate-500 text-sm">Nenhuma turma encontrada.</p>
            ) : (
              <div className="sirede-turmas-grid">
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
                    onEditar={() => onOpenEdit(turma)} tituloEditar="Lançar avaliação/frequência" />
                ))}
              </div>
            )}
          </div>
          <p className="px-4 py-3 text-xs text-slate-600 border-t border-slate-200">{turmasFiltradas.length} de {turmas.length} turma(s)</p>
        </div>
      )}

      {activeTab === 'disciplina' && (
        <div className="bg-white rounded-2xl border border-sky-200 overflow-hidden w-full">
          <div className="p-4 border-b border-sky-100">
            <label className={rotulo}>Filtrar disciplinas (opcional)</label>
            <input value={filtroDisciplina} onChange={(e) => setFiltroDisciplina(e.target.value)} placeholder="Disciplina ou turma..." className={campo} />
          </div>
          <div className="overflow-x-auto">
            <table className="sirede-table-wide sirede-table-disciplina text-left border-collapse text-xs">
              <thead><tr className="bg-sky-100/70 text-sky-950 font-extrabold border-b border-sky-200 uppercase tracking-wider">
                <th className="py-3 px-4">Disciplina</th><th className="py-3 px-4">Turma</th>
                <th className="py-3 px-4">Turno</th><th className="py-3 px-4">Aulas Previstas</th>
                <th className="py-3 px-4">Aulas Dadas</th><th className="py-3 px-4 text-center">Ações</th>
              </tr></thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {linhasDisciplina.length === 0 ? (
                  <tr><td colSpan={6} className="py-12 text-center text-slate-500">Nenhuma disciplina encontrada.</td></tr>
                ) : linhasDisciplina.map(({ turma, disciplina }) => (
                  <tr key={`${turma.id}-${disciplina.id}`} className="hover:bg-sky-50/50">
                    <td className="py-3 px-4 font-bold text-slate-900 whitespace-nowrap">{disciplina.nome}</td>
                    <td className="py-3 px-4 text-slate-700 whitespace-nowrap">{turma.nome}</td>
                    <td className="py-3 px-4 text-slate-700">{turma.turno}</td>
                    <td className="py-3 px-4 font-mono text-slate-700">{disciplina.aulasPrevistas ?? '-'}</td>
                    <td className="py-3 px-4 font-mono text-slate-700">{disciplina.aulasDadas ?? '-'}</td>
                    <td className="py-3 px-4 text-center whitespace-nowrap">{acoesTurma(turma)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="px-4 py-3 text-xs text-slate-600 border-t border-slate-200">{linhasDisciplina.length} disciplina(s) nas turmas da escola</p>
        </div>
      )}

      {activeTab === 'aluno' && (
        <div className="bg-white rounded-2xl border border-sky-200 overflow-hidden w-full">
          <div className="p-4 border-b border-sky-100 space-y-3">
            <div className="flex flex-wrap gap-2 items-center justify-between">
              <div className="flex gap-1 bg-sky-50 border border-sky-200 rounded-xl p-1">
                {(['simples', 'complexo'] as const).map((modo) => (
                  <button key={modo} onClick={() => setModoAluno(modo)}
                    className={`px-4 py-2 rounded-lg text-xs font-extrabold uppercase cursor-pointer ${modoAluno === modo ? 'bg-sky-600 text-white' : 'text-sky-900'}`}>
                    Filtro {modo}
                  </button>
                ))}
              </div>
              <button onClick={limparAluno} className="px-4 py-2 text-xs font-extrabold text-sky-800 border-2 border-sky-600 rounded-full flex items-center gap-1.5 cursor-pointer uppercase">
                Limpar <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
            {modoAluno === 'simples' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-end">
                <div className="min-w-0">
                  <label className={rotulo}>Nome do aluno</label>
                  <input value={alunoNome} onChange={(e) => setAlunoNome(e.target.value)} placeholder="Primeiro e segundo nome, ou nome completo" className={campo} />
                </div>
                <div className="min-w-0">
                  <label className={rotulo}>Turma</label>
                  <select value={alunoTurmaId} onChange={(e) => setAlunoTurmaId(e.target.value)} className={campo}>
                    <option value="">Todas as turmas</option>
                    {turmas.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
                  </select>
                </div>
              </div>
            ) : (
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
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="sirede-table-wide text-left border-collapse text-xs">
              <thead><tr className="bg-sky-100/70 text-sky-950 font-extrabold border-b border-sky-200 uppercase tracking-wider">
                <th className="py-3 px-4">Aluno</th><th className="py-3 px-4">Matrícula</th>
                <th className="py-3 px-4">Turma</th><th className="py-3 px-4 text-center">Ações</th>
              </tr></thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {alunosFiltrados.length === 0 ? (
                  <tr><td colSpan={4} className="py-12 text-center text-slate-500">Nenhum aluno encontrado nesta escola para esse filtro.</td></tr>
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
            {alunosFiltrados.length} aluno(s) nesta escola{alunosFiltrados.length > 100 ? ' (mostrando os 100 primeiros, refine o filtro)' : ''}
          </p>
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
