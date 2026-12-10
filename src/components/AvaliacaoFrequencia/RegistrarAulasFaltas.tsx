import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Save,
  Loader2,
  Lock,
  AlertTriangle,
  BookOpen,
  Layers,
  RotateCcw,
  Info,
  CalendarDays,
  Users,
} from 'lucide-react';
import { School, SiproUser } from '../../types/student';
import { Turma } from '../../types/avaliacao';
import {
  fetchAlunosDaTurmaGrid,
  fetchDisciplinasDaTurmaGrid,
  fetchParametroAcademico,
  divisaoEstaFechada,
  DivisaoAcademica,
  GridAluno,
  GridDisciplina,
} from '../../lib/siproGridApi';
import {
  fetchSituacaoAulasDivisao,
  salvarRegistroAulas,
  dataReferenciaPadrao,
} from '../../lib/registroAulasApi';
import { isSupabaseReady } from '../../lib/supabase';

interface RegistrarAulasFaltasProps {
  activeSchool: School;
  turmas: Turma[];
  currentUser?: SiproUser | null;
  onShowToast: (message: string, type?: 'success' | 'info' | 'warning') => void;
  onBack: () => void;
}

type MapaFaltas = Record<string, string>;

const parseInteiro = (raw: string): number | null => {
  const value = raw.trim();
  if (value === '') return null;
  const n = Number(value);
  return Number.isInteger(n) ? n : null;
};

/**
 * Registro simplificado de aulas dadas e faltas.
 *
 * Grava na estrutura existente: 1 linha em `aulas` por aula dada e 1 linha em
 * `chamadas` por aluno/aula (presença automática). A falta é a chamada com
 * `presente = false`. É a mesma leitura usada pelo SIDED+.
 */
export const RegistrarAulasFaltas: React.FC<RegistrarAulasFaltasProps> = ({
  activeSchool,
  turmas,
  currentUser,
  onShowToast,
  onBack,
}) => {
  const [turmaId, setTurmaId] = useState<string>('');
  const [turmaDisciplinaId, setTurmaDisciplinaId] = useState<string>('');
  const [divisaoId, setDivisaoId] = useState<string>('');

  const [divisoes, setDivisoes] = useState<DivisaoAcademica[]>([]);
  const [alunos, setAlunos] = useState<GridAluno[]>([]);
  const [disciplinas, setDisciplinas] = useState<GridDisciplina[]>([]);

  const [aulasDadas, setAulasDadas] = useState<string>('0');
  const [aulasRegistradas, setAulasRegistradas] = useState<number | null>(null);
  const [dataReferencia, setDataReferencia] = useState<string>(dataReferenciaPadrao(null));
  const [faltas, setFaltas] = useState<MapaFaltas>({});
  const [faltasAtuais, setFaltasAtuais] = useState<Record<string, number>>({});

  const [isLoadingBase, setIsLoadingBase] = useState<boolean>(false);
  const [isLoadingDados, setIsLoadingDados] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState<number>(0);

  const turma = turmas.find((t) => t.id === turmaId) || null;
  const divisaoAtual = divisoes.find((d) => d.id === divisaoId) || null;
  const disciplinaAtual = disciplinas.find((d) => d.turmaDisciplinaId === turmaDisciplinaId) || null;
  const divisaoFechada = divisaoAtual ? divisaoEstaFechada(divisaoAtual) : false;
  const podeEditar = !!turma && !!disciplinaAtual && !!divisaoAtual && !divisaoFechada;

  useEffect(() => {
    if (!turmaId && turmas.length > 0) setTurmaId(turmas[0].id);
  }, [turmas, turmaId]);

  // Parâmetro (divisões), alunos e disciplinas da turma.
  useEffect(() => {
    let active = true;
    if (!turmaId || !isSupabaseReady()) return;

    async function loadBase() {
      setIsLoadingBase(true);
      setError(null);

      const [pRes, aRes, dRes] = await Promise.all([
        fetchParametroAcademico(activeSchool.id, turmaId),
        fetchAlunosDaTurmaGrid(turmaId, activeSchool.id),
        fetchDisciplinasDaTurmaGrid(turmaId),
      ]);
      if (!active) return;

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
          'A turma não possui disciplinas vinculadas em "turma_disciplinas". Sem esse vínculo não há aula a registrar.'
        );
      }

      setIsLoadingBase(false);
    }

    loadBase();
    return () => {
      active = false;
    };
  }, [turmaId, activeSchool.id]);

  // Aulas e faltas já gravadas na disciplina + divisão.
  useEffect(() => {
    let active = true;
    if (!turmaDisciplinaId || !divisaoAtual || !isSupabaseReady()) {
      setAulasRegistradas(null);
      setFaltas({});
      setFaltasAtuais({});
      return;
    }

    async function loadDados() {
      setIsLoadingDados(true);
      const res = await fetchSituacaoAulasDivisao(turmaDisciplinaId, divisaoAtual!);
      if (!active) return;

      if (res.error || !res.data) {
        setError(res.error || 'Não foi possível ler as aulas da disciplina.');
        setIsLoadingDados(false);
        return;
      }

      const mapa: MapaFaltas = {};
      res.data.faltasPorAluno &&
        Object.entries(res.data.faltasPorAluno).forEach(([alunoId, qtd]) => {
          mapa[alunoId] = String(qtd);
        });

      setAulasRegistradas(res.data.aulasDadas);
      setAulasDadas(String(res.data.aulasDadas));
      setFaltasAtuais(res.data.faltasPorAluno ?? {});
      setFaltas(mapa);
      setDataReferencia(dataReferenciaPadrao(divisaoAtual));
      setIsLoadingDados(false);
    }

    loadDados();
    return () => {
      active = false;
    };
  }, [turmaDisciplinaId, divisaoAtual?.id, reloadToken]);

  const aulasInformadas = parseInteiro(aulasDadas);
  const deltaAulas =
    aulasInformadas !== null && aulasRegistradas !== null ? aulasInformadas - aulasRegistradas : 0;

  const totalFaltas = useMemo(
    () =>
      alunos.reduce((acc, aluno) => {
        const n = parseInteiro(faltas[aluno.id] ?? '');
        return acc + (n ?? 0);
      }, 0),
    [alunos, faltas]
  );

  const handleFaltaChange = (alunoId: string, raw: string) => {
    if (!podeEditar) return;
    setFaltas((prev) => ({ ...prev, [alunoId]: raw }));
    setError(null);
  };

  const handleSalvar = useCallback(async () => {
    setError(null);

    if (!turma || !disciplinaAtual || !divisaoAtual) {
      setError('Selecione turma, disciplina e divisão.');
      return;
    }
    if (divisaoEstaFechada(divisaoAtual)) {
      onShowToast(
        `A divisão "${divisaoAtual.nome}" está fechada (situação ${divisaoAtual.situacao || 'não ativa'}).`,
        'warning'
      );
      return;
    }

    const aulas = parseInteiro(aulasDadas);
    if (aulas === null || aulas < 0) {
      setError('Informe a quantidade de aulas dadas como número inteiro maior ou igual a zero.');
      return;
    }

    const faltasEnviar: Record<string, number> = {};
    for (const aluno of alunos) {
      const raw = (faltas[aluno.id] ?? '').trim();
      if (raw === '') continue;
      const n = parseInteiro(raw);
      if (n === null || n < 0) {
        setError(`Faltas inválidas para ${aluno.nome_completo}. Use número inteiro maior ou igual a zero.`);
        return;
      }
      if (n > aulas) {
        setError(
          `As faltas de ${aluno.nome_completo} (${n}) não podem passar do total de aulas dadas (${aulas}).`
        );
        return;
      }
      faltasEnviar[aluno.id] = n;
    }

    setIsSaving(true);
    const res = await salvarRegistroAulas({
      turmaId: turma.id,
      turmaDisciplinaId: disciplinaAtual.turmaDisciplinaId,
      professorId: disciplinaAtual.professorId ?? null,
      divisaoId: divisaoAtual.id,
      dataReferencia,
      aulasDadas: aulas,
      faltasPorAluno: faltasEnviar,
    });
    setIsSaving(false);

    if (!res.success) {
      setError(res.error);
      onShowToast(res.error || 'Falha ao registrar aulas e faltas.', 'warning');
      return;
    }

    onShowToast(
      `Registro salvo em "${divisaoAtual.nome}" — ${disciplinaAtual.nome}. ${res.detalhes.join(' ')}`,
      'success'
    );
    setReloadToken((n) => n + 1);
  }, [
    turma,
    disciplinaAtual,
    divisaoAtual,
    aulasDadas,
    faltas,
    alunos,
    dataReferencia,
    onShowToast,
  ]);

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
            Registrar Aulas Dadas e Faltas
          </h1>
          <p className="text-[11px] font-semibold text-slate-500">
            Informe a quantidade de aulas e só o número de faltas de cada aluno. A presença é automática.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSalvar}
          disabled={isSaving || !podeEditar || isLoadingDados}
          className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-full text-xs transition-all shadow-md flex items-center gap-2 cursor-pointer uppercase tracking-wider disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>Salvar Registro</span>
        </button>
      </div>

      {divisaoFechada && (
        <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 text-xs text-amber-950 flex items-start gap-3">
          <Lock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-black uppercase tracking-wider">Divisão fechada</p>
            <p className="font-semibold mt-0.5">
              A divisão "{divisaoAtual?.nome}" está com situação "{divisaoAtual?.situacao}". O registro está
              bloqueado na tela e também na API.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-4 text-xs text-rose-950 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
          <span className="font-semibold leading-relaxed">{error}</span>
        </div>
      )}

      {/* Seletores */}
      <div className="bg-white rounded-2xl shadow-xs border border-sky-200 p-5 space-y-4">
        <div className="flex items-center space-x-2 border-b border-sky-100 pb-3">
          <BookOpen className="w-4 h-4 text-sky-700" />
          <h2 className="text-xs font-extrabold text-sky-950 uppercase tracking-wider">
            Turma, Disciplina e Divisão
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block text-xs font-extrabold text-sky-900 mb-1.5">Turma</label>
            <select
              value={turmaId}
              onChange={(e) => setTurmaId(e.target.value)}
              className="w-full px-4 py-2.5 text-xs font-bold border border-sky-300 rounded-xl bg-white text-sky-950 focus:ring-2 focus:ring-sky-500"
            >
              {turmas.length === 0 && <option value="">Sem turmas cadastradas</option>}
              {turmas.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nome}
                </option>
              ))}
            </select>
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
                  {d.nome}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-extrabold text-sky-900 mb-1.5">Trimestre / Divisão</label>
            <select
              value={divisaoId}
              onChange={(e) => setDivisaoId(e.target.value)}
              disabled={divisoes.length === 0}
              className="w-full px-4 py-2.5 text-xs font-bold border border-sky-300 rounded-xl bg-white text-sky-950 focus:ring-2 focus:ring-sky-500 disabled:bg-slate-100"
            >
              {divisoes.length === 0 && <option value="">Sem divisões configuradas</option>}
              {divisoes.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nome}
                  {divisaoEstaFechada(d) ? ' — FECHADA' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block text-xs font-extrabold text-sky-900 mb-1.5">
              Aulas dadas nesta disciplina e divisão
            </label>
            <input
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              value={aulasDadas}
              disabled={!podeEditar || isLoadingDados}
              onChange={(e) => {
                setAulasDadas(e.target.value);
                setError(null);
              }}
              className="w-full px-4 py-2.5 text-xs font-extrabold border border-sky-300 rounded-xl bg-white text-sky-950 focus:ring-2 focus:ring-sky-500 disabled:bg-slate-100"
            />
            <p className="mt-1 text-[11px] font-semibold text-slate-500">
              Total já registrado no banco: {aulasRegistradas === null ? '—' : aulasRegistradas}
              {deltaAulas !== 0 && aulasInformadas !== null
                ? deltaAulas > 0
                  ? ` — ${deltaAulas} aula(s) nova(s)`
                  : ` — ${Math.abs(deltaAulas)} aula(s) a remover`
                : ''}
            </p>
          </div>

          <div>
            <label className="block text-xs font-extrabold text-sky-900 mb-1.5">Data de referência</label>
            <div className="relative">
              <CalendarDays className="w-4 h-4 text-sky-700 absolute left-3 top-3" />
              <input
                type="date"
                value={dataReferencia}
                disabled={!podeEditar || isLoadingDados}
                onChange={(e) => setDataReferencia(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 text-xs font-bold border border-sky-300 rounded-xl bg-white text-sky-950 focus:ring-2 focus:ring-sky-500 disabled:bg-slate-100"
              />
            </div>
            <p className="mt-1 text-[11px] font-semibold text-slate-500">
              As aulas novas começam nesta data e recuam nos dias de horário da disciplina, quando existir.
            </p>
          </div>

          <div className="bg-sky-50 border border-sky-200 rounded-xl p-3.5 flex items-start space-x-3">
            <Info className="w-5 h-5 text-sky-700 shrink-0 mt-0.5" />
            <div className="text-xs font-bold text-sky-800 space-y-0.5">
              <p>
                Aulas dadas: {aulasInformadas === null ? '—' : aulasInformadas} | Faltas lançadas: {totalFaltas}
              </p>
              <p className="font-medium text-sky-700">
                Presença automática para {alunos.length} aluno(s). Faltas nunca maiores que as aulas.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Lista de alunos */}
      <div className="bg-white rounded-2xl shadow-xs border border-sky-200 overflow-hidden">
        <div className="p-4 bg-sky-900 text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-sky-200" />
            <h3 className="text-xs font-extrabold uppercase tracking-wider">
              {disciplinaAtual ? disciplinaAtual.nome : 'Disciplina'} — {divisaoAtual?.nome ?? 'sem divisão'}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setReloadToken((n) => n + 1)}
            disabled={isLoadingDados}
            className="text-[11px] font-extrabold bg-white/10 hover:bg-white/20 px-3 py-1 rounded-full flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3 h-3" />
            Recarregar
          </button>
        </div>

        {isLoadingBase || isLoadingDados ? (
          <div className="p-12 text-center flex flex-col items-center justify-center space-y-3">
            <Loader2 className="w-8 h-8 text-sky-600 animate-spin" />
            <p className="text-sm font-bold text-sky-900">Carregando aulas e faltas...</p>
          </div>
        ) : alunos.length === 0 ? (
          <div className="p-10 text-center text-xs font-semibold text-slate-600">
            Não há alunos enturmados nesta turma.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-sky-100 text-sky-950 font-extrabold">
                <tr>
                  <th className="py-2.5 px-3 border-b border-r border-sky-300 min-w-[260px]">Aluno</th>
                  <th className="py-2.5 px-3 border-b border-r border-sky-300 text-center w-40">
                    Faltas já registradas
                  </th>
                  <th className="py-2.5 px-3 border-b border-sky-300 text-center w-44">Faltas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {alunos.map((aluno) => (
                  <tr key={aluno.id} className="hover:bg-sky-50/50 transition-colors">
                    <td className="py-2.5 px-3 border-r border-slate-200">
                      <div className="text-[11px] font-mono text-sky-800 font-bold">
                        {aluno.codigo_simade || 'SIMADE-N/A'}
                      </div>
                      <div className="text-xs font-black text-slate-900">{aluno.nome_completo}</div>
                    </td>
                    <td className="py-2.5 px-3 border-r border-slate-200 text-center font-mono font-bold text-slate-700">
                      {faltasAtuais[aluno.id] ?? 0}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <input
                        type="number"
                        min={0}
                        max={aulasInformadas ?? undefined}
                        step={1}
                        inputMode="numeric"
                        value={faltas[aluno.id] ?? ''}
                        disabled={!podeEditar || isLoadingDados}
                        onChange={(e) => handleFaltaChange(aluno.id, e.target.value)}
                        placeholder="0"
                        aria-label={`Faltas de ${aluno.nome_completo}`}
                        className="w-24 px-2 py-1 text-xs text-center border border-slate-300 rounded-full font-mono font-extrabold bg-white text-slate-900 focus:ring-2 focus:ring-sky-500 disabled:bg-slate-100 disabled:text-slate-500"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between pt-2">
        <button
          type="button"
          onClick={onBack}
          className="px-6 py-2.5 text-xs font-extrabold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-full shadow-2xs transition-all cursor-pointer"
        >
          CANCELAR / VOLTAR
        </button>

        <button
          type="button"
          onClick={handleSalvar}
          disabled={isSaving || !podeEditar || isLoadingDados}
          className="px-8 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-full text-xs transition-all shadow-md flex items-center gap-2 cursor-pointer uppercase tracking-wider disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>SALVAR AULAS E FALTAS</span>
        </button>
      </div>

      <div className="bg-sky-50 border border-sky-200 rounded-2xl p-4 text-[11px] font-semibold text-sky-900 flex items-start gap-2">
        <Layers className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
        <span>
          Cada aula registrada vira uma linha em <code className="font-mono">aulas</code> e uma chamada por aluno
          em <code className="font-mono">chamadas</code>. O SIDED+ lê as aulas dadas pela contagem de linhas e as
          faltas pelas chamadas com <code className="font-mono">presente = false</code> sem abono.
        </span>
      </div>
    </div>
  );
};
