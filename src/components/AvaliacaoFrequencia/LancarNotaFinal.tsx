import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Lock,
  CheckCircle2,
  Circle,
  BookOpen,
  Layers,
  RotateCcw,
  Info,
} from 'lucide-react';
import { School, SiproUser } from '../../types/student';
import { Turma } from '../../types/avaliacao';
import {
  fetchAlunosDaTurmaGrid,
  fetchDisciplinasDaTurmaGrid,
  fetchParametroAcademico,
  fetchTotaisDaDivisao,
  DivisaoAcademica,
  GridAluno,
  GridDisciplina,
  ParametroAcademico,
} from '../../lib/siproGridApi';
import { isSupabaseReady } from '../../lib/supabase';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';
import { TurmasCardsSeletor } from '../ui/TurmaCardQuadrado';
import { CardMensagem } from '../ui/ToastPadrao';

interface LancarNotaFinalProps {
  activeSchool: School;
  turmas: Turma[];
  currentUser?: SiproUser | null;
  onShowToast: (message: string, type?: 'success' | 'info' | 'warning') => void;
  onBack: () => void;
}

/**
 * Consulta da nota final oficial por aluno, disciplina e período.
 *
 * A nota final é calculada e atualizada exclusivamente pelo SIDED+ em
 * `notas_confirmadas.nota_final`. Esta tela do SIREDE é somente leitura:
 * não cria avaliações, não grava notas e não bloqueia o SIDED+.
 */
export const LancarNotaFinal: React.FC<LancarNotaFinalProps> = ({
  activeSchool,
  turmas,
  currentUser,
  onShowToast,
  onBack,
}) => {
  const [turmaId, setTurmaId] = useState<string>('');
  const [turmaDisciplinaId, setTurmaDisciplinaId] = useState<string>('');
  const [divisaoId, setDivisaoId] = useState<string>('');

  const [parametro, setParametro] = useState<ParametroAcademico | null>(null);
  const [divisoes, setDivisoes] = useState<DivisaoAcademica[]>([]);
  const [estudantes, setAlunos] = useState<GridAluno[]>([]);
  const [disciplinas, setDisciplinas] = useState<GridDisciplina[]>([]);

  const [notas, setNotas] = useState<Record<string, string>>({});
  const [atualizadoEm, setAtualizadoEm] = useState<Record<string, string | null>>({});
  const [isLoadingBase, setIsLoadingBase] = useState<boolean>(true);
  const [isLoadingNotas, setIsLoadingNotas] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState<number>(0);

  const turma = turmas.find((t) => t.id === turmaId) || null;
  const divisaoAtual = divisoes.find((d) => d.id === divisaoId) || null;
  const disciplinaAtual = disciplinas.find((d) => d.turmaDisciplinaId === turmaDisciplinaId) || null;

  const casas = parametro?.quantidadeCasasDecimais ?? 2;
  const valorMaximo = divisaoAtual?.valorDivisao ?? 0;

  useEffect(() => {
    if (!turmaId && turmas.length > 0) setTurmaId(turmas[0].id);
  }, [turmas, turmaId]);

  useEffect(() => {
    let active = true;
    if (!turmaId || !isSupabaseReady()) { setIsLoadingBase(false); return; }

    async function loadBase() {
      setIsLoadingBase(true);
      setError(null);

      const [pRes, aRes, dRes] = await Promise.all([
        fetchParametroAcademico(activeSchool.id, turmaId),
        fetchAlunosDaTurmaGrid(turmaId, activeSchool.id),
        fetchDisciplinasDaTurmaGrid(turmaId),
      ]);
      if (!active) return;

      setParametro(pRes.parametro);
      setDivisoes(pRes.parametro?.divisoes ?? []);
      setDivisaoId((prev) =>
        pRes.parametro?.divisoes.some((d) => d.id === prev) ? prev : pRes.parametro?.divisoes[0]?.id ?? ''
      );

      setAlunos(aRes.data);
      setDisciplinas(dRes.data);
      setTurmaDisciplinaId((prev) =>
        dRes.data.some((d) => d.turmaDisciplinaId === prev) ? prev : dRes.data[0]?.turmaDisciplinaId ?? ''
      );

      if (pRes.error) setError(pRes.error);
      else if (aRes.error) setError(aRes.error);
      else if (dRes.error) setError(dRes.error);
      else if (dRes.data.length === 0) {
        setError(
          'A turma ainda não possui disciplinas vinculadas. Sem esse vínculo não há nota final a consultar.'
        );
      }

      setIsLoadingBase(false);
    }

    loadBase();
    return () => {
      active = false;
    };
  }, [turmaId, activeSchool.id]);

  useEffect(() => {
    let active = true;
    if (!turmaDisciplinaId || !divisaoAtual || !isSupabaseReady()) {
      setNotas({});
      setAtualizadoEm({});
      return;
    }

    async function loadNotas() {
      setIsLoadingNotas(true);
      const res = await fetchTotaisDaDivisao([turmaDisciplinaId], divisaoAtual!);
      if (!active) return;

      if (res.error) {
        setError(res.error);
        setIsLoadingNotas(false);
        return;
      }

      const mapa: Record<string, string> = {};
      const atual: Record<string, string | null> = {};
      res.data.forEach((row) => {
        if (row.turmaDisciplinaId !== turmaDisciplinaId) return;
        atual[row.alunoId] = row.atualizadoEm;
        mapa[row.alunoId] = row.total === null ? '' : String(row.total);
      });

      setNotas(mapa);
      setAtualizadoEm(atual);
      setIsLoadingNotas(false);
    }

    loadNotas();
    return () => {
      active = false;
    };
  }, [turmaDisciplinaId, divisaoAtual?.id, reloadToken]);

  const preenchidas = estudantes.filter((a) => (notas[a.id] ?? '').trim() !== '').length;

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-4 rounded-2xl border border-sky-200 shadow-xs">
        <div>
          <button
            onClick={onBack}
            className="inline-flex items-center text-xs font-extrabold text-sky-800 hover:text-sky-950 mb-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 mr-1" />
            Voltar para Pesquisa
          </button>
          <h1 className="text-xl font-black text-sky-950 tracking-tight">
            Nota Final Consolidada
          </h1>
          <p className="text-[11px] font-semibold text-slate-500">
            Nota final oficial. O SIREDE apenas consulta.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold bg-sky-100 text-sky-900 border border-sky-300 px-3 py-1 rounded-full uppercase">
          <Lock className="w-3 h-3" /> Somente Leitura
        </span>
      </div>

      <div className="bg-sky-50 border-2 border-sky-200 rounded-2xl p-4 text-xs text-sky-950 flex items-start gap-3">
        <Info className="w-5 h-5 text-sky-700 shrink-0 mt-0.5" />
        <div>
          <p className="font-black uppercase tracking-wider">Nota final oficial</p>
          <p className="font-semibold mt-0.5">
            O SIREDE não grava nem sobrescreve notas finais. Quando o professor altera avaliações ou notas,
            o valor atualizado aparece automaticamente aqui. Perfil atual:{' '}
            <strong>{currentUser?.role || 'não informado'}</strong>.
          </p>
        </div>
      </div>

      {error && <CardMensagem tipo="error" mensagem={error} className="mx-0" />}

      <div className="bg-white rounded-2xl shadow-xs border border-sky-200 p-5 space-y-4">
        <div className="flex items-center space-x-2 border-b border-sky-100 pb-3">
          <BookOpen className="w-4 h-4 text-sky-700" />
          <h2 className="text-xs font-extrabold text-sky-950 uppercase tracking-wider">
            Turma, Disciplina e Período
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="md:col-span-full">
            <label className="block text-xs font-extrabold text-sky-900 mb-1.5">Turma</label>
            <TurmasCardsSeletor turmas={turmas} turmaId={turmaId} onSelecionar={setTurmaId} />
          </div>

          <div>
            <label className="block text-xs font-extrabold text-sky-900 mb-1.5">Disciplina</label>
            <select
              value={turmaDisciplinaId}
              onChange={(e) => setTurmaDisciplinaId(e.target.value)}
              disabled={disciplinas.length === 0}
              className="w-full px-4 py-2.5 text-xs font-bold border border-sky-300 rounded-xl bg-white text-sky-950 focus:ring-2 focus:ring-sky-500 disabled:bg-slate-100"
            >
              {disciplinas.length === 0 && <option value="">Sem disciplinas vinculadas</option>}
              {disciplinas.map((d) => (
                <option key={d.turmaDisciplinaId} value={d.turmaDisciplinaId}>
                  {d.nome} — Professor(a): {d.professorNome || 'sem professor(a) vinculado(a)'}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-extrabold text-sky-900 mb-1.5">Trimestre / Período</label>
            <select
              value={divisaoId}
              onChange={(e) => setDivisaoId(e.target.value)}
              disabled={divisoes.length === 0}
              className="w-full px-4 py-2.5 text-xs font-bold border border-sky-300 rounded-xl bg-white text-sky-950 focus:ring-2 focus:ring-sky-500 disabled:bg-slate-100"
            >
              {divisoes.length === 0 && <option value="">Sem períodos configuradas</option>}
              {divisoes.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nome}
                </option>
              ))}
            </select>
          </div>
        </div>

        {divisaoAtual && (
          <div className="bg-sky-50 border border-sky-200 rounded-xl p-3.5 flex items-start space-x-3">
            <Info className="w-5 h-5 text-sky-700 shrink-0 mt-0.5" />
            <div className="text-xs font-bold text-sky-800">
              <p>
                {divisaoAtual.nome} — nota máxima {valorMaximo.toFixed(casas)} — {parametro?.medida || 'Nota'} —{' '}
                {casas} casa(s) decimal(is)
              </p>
              <p className="font-medium text-sky-700">
                {preenchidas} de {estudantes.length} estudante(s) com nota final consolidada nesta disciplina e período.
              </p>
            </div>
          </div>
        )}
      </div>

      <div className="bg-white rounded-2xl shadow-xs border border-sky-200 overflow-hidden">
        <div className="p-4 bg-sky-900 text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-sky-200" />
            <h3 className="text-xs font-extrabold uppercase tracking-wider">
              {disciplinaAtual ? disciplinaAtual.nome : 'Disciplina'} — {divisaoAtual?.nome ?? 'sem período'}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setReloadToken((n) => n + 1)}
            disabled={isLoadingNotas}
            className="text-[11px] font-extrabold bg-white/10 hover:bg-white/20 px-3 py-1 rounded-full flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3 h-3" />
            Recarregar notas
          </button>
        </div>

        {isLoadingBase || isLoadingNotas ? (
          <CarregandoPadrao tela="estudantes e notas finais" className="my-6" />
        ) : estudantes.length === 0 ? (
          <div className="p-10 text-center text-xs font-semibold text-slate-600">
            Não há estudantes enturmados nesta turma.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-sky-100 text-sky-950 font-extrabold">
                <tr>
                  <th className="py-2.5 px-3 border-b border-r border-sky-300 min-w-[260px]">Estudante</th>
                  <th className="py-2.5 px-3 border-b border-r border-sky-300 text-center w-40">
                    Situação da nota
                  </th>
                  <th className="py-2.5 px-3 border-b border-r border-sky-300 text-center w-40">
                    Nota final{divisaoAtual ? ` (0–${valorMaximo.toFixed(casas)})` : ''}
                  </th>
                  <th className="py-2.5 px-3 border-b border-sky-300 text-center w-40">Atualizada em</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {estudantes.map((aluno) => {
                  const raw = (notas[aluno.id] ?? '').trim();
                  const preenchida = raw !== '';
                  return (
                    <tr key={aluno.id} className="hover:bg-sky-50/50 transition-colors">
                      <td className="py-2.5 px-3 border-r border-slate-200">
                        <div className="text-[11px] font-mono text-sky-800 font-bold">
                          {aluno.codigo_simade || 'Matrícula N/A'}
                        </div>
                        <div className="text-xs font-black text-slate-900">{aluno.nome_completo}</div>
                      </td>
                      <td className="py-2.5 px-3 border-r border-slate-200 text-center">
                        {preenchida ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300">
                            <CheckCircle2 className="w-3 h-3" />
                            Lançada
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-300">
                            <Circle className="w-3 h-3" />
                            Pendente
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 border-r border-slate-200 text-center font-mono font-black text-slate-900">
                        {preenchida ? Number(raw).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-center text-[11px] text-slate-500">
                        {atualizadoEm[aluno.id] ? new Date(atualizadoEm[aluno.id] as string).toLocaleString('pt-BR') : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
