import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CalendarDays,
  Check,
  Info,
  Loader2,
  RotateCcw,
  Save,
  Users,
  X,
} from 'lucide-react';
import { Turma } from '../../types/avaliacao';
import {
  DivisaoAcademica,
  fetchDisciplinasDaTurmaGrid,
  GridAluno,
  GridDisciplina,
  divisaoEstaFechada,
} from '../../lib/siproGridApi';
import {
  fetchFrequenciaDaDisciplina,
  FrequenciaDaDivisao,
  salvarChamadaAula,
} from '../../lib/chamadaAulasApi';
import { useDirty } from '../../hooks/useDirty';
import { alunoMatriculaEncerrada } from '../../lib/resultadosApi';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';
import { CardMensagem } from '../ui/ToastPadrao';

interface ChamadaFrequenciaProps {
  turma: Turma;
  divisao: DivisaoAcademica | null;
  alunos: GridAluno[];
  podeEditar: boolean;
  onShowToast: (message: string, type?: 'success' | 'info' | 'warning') => void;
  /** Avisa a tela de origem que a frequência mudou. */
  onSaved?: () => void;
}

const formatarDataBr = (iso?: string | null) => {
  if (!iso) return '—';
  const [a, m, d] = String(iso).slice(0, 10).split('-');
  return d && m && a ? `${d}/${m}/${a}` : iso;
};

type Presencas = Record<string, boolean>;

/**
 * Chamada das aulas que já existem.
 *
 * Fica dentro do fluxo da turma (Pesquisar Turma → Lançar → Aba Frequência),
 * usa a disciplina da turma e a período já selecionadas e grava somente
 * `chamadas`. Não cria aula e não cria tabela.
 */
export const ChamadaFrequencia: React.FC<ChamadaFrequenciaProps> = ({
  turma,
  divisao,
  alunos,
  podeEditar,
  onShowToast,
  onSaved,
}) => {
  const [disciplinas, setDisciplinas] = useState<GridDisciplina[]>([]);
  const [disciplinaId, setDisciplinaId] = useState<string>('');
  const [frequencia, setFrequencia] = useState<FrequenciaDaDivisao | null>(null);
  const [aulaId, setAulaId] = useState<string>('');
  const [presencas, setPresencas] = useState<Presencas>({});
  const [presencasIniciais, setPresencasIniciais] = useState<Presencas>({});
  const [isLoadingBase, setIsLoadingBase] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState<number>(0);

  const disciplinaAtual = disciplinas.find((d) => d.turmaDisciplinaId === disciplinaId) || null;
  const divisaoFechada = divisao ? divisaoEstaFechada(divisao) : false;
  // Fechamento é registro administrativo: não bloqueia a chamada.
  const podeMarcar = podeEditar;

  useEffect(() => {
    let active = true;
    async function loadBase() {
      setIsLoadingBase(true);
      const res = await fetchDisciplinasDaTurmaGrid(turma.id);
      if (!active) return;
      setIsLoadingBase(false);
      if (res.error) setError(res.error);
      setDisciplinas(res.data);
      setDisciplinaId((prev) =>
        res.data.some((d) => d.turmaDisciplinaId === prev) ? prev : res.data[0]?.turmaDisciplinaId ?? ''
      );
    }
    loadBase();
    return () => {
      active = false;
    };
  }, [turma.id]);

  useEffect(() => {
    let active = true;
    if (!disciplinaId) {
      setFrequencia(null);
      return;
    }
    async function loadFrequencia() {
      setIsLoading(true);
      setError(null);
      const res = await fetchFrequenciaDaDisciplina(disciplinaId, divisao);
      if (!active) return;
      setIsLoading(false);
      if (res.error || !res.data) {
        setFrequencia(null);
        setError(res.error || 'Não foi possível ler as aulas da disciplina.');
        return;
      }
      setFrequencia(res.data);
      setAulaId((prev) =>
        res.data!.aulas.some((a) => a.id === prev) ? prev : res.data!.aulas[0]?.id ?? ''
      );
    }
    loadFrequencia();
    return () => {
      active = false;
    };
  }, [disciplinaId, divisao?.id, reloadToken]);

  const aulaAtual = useMemo(
    () => frequencia?.aulas.find((a) => a.id === aulaId) || null,
    [frequencia, aulaId]
  );

  // Pré-carrega a chamada existente da aula selecionada (presença padrão).
  useEffect(() => {
    if (!aulaAtual || !frequencia) {
      setPresencas({});
      setPresencasIniciais({});
      return;
    }
    const mapa: Presencas = {};
    const registros = frequencia.chamadasPorAula[aulaAtual.id] ?? [];
    alunos.forEach((aluno) => {
      const registro = registros.find((r) => r.alunoId === aluno.id);
      mapa[aluno.id] = registro ? registro.presente : true;
    });
    setPresencas(mapa);
    setPresencasIniciais(mapa);
  }, [aulaAtual?.id, frequencia, alunos]);

  const totalFaltasAula = alunos.filter((a) => !alunoMatriculaEncerrada(a) && presencas[a.id] === false).length;
  const { dirty: chamadaAlterada } = useDirty(presencas, presencasIniciais);

  const handleSalvar = useCallback(async () => {
    if (!aulaAtual || !disciplinaAtual) return;
    if (!podeMarcar) {
      setError('Sem permissão para alterar a chamada neste período.');
      return;
    }
    setError(null);
    setIsSaving(true);
    const res = await salvarChamadaAula({
      aulaId: aulaAtual.id,
      turmaDisciplinaId: disciplinaAtual.turmaDisciplinaId,
      // Encerrado não entra: frequência dele não muda.
      registros: alunos.filter((a) => !alunoMatriculaEncerrada(a)).map((aluno) => ({ alunoId: aluno.id, presente: presencas[aluno.id] !== false })),
    });
    setIsSaving(false);

    if (!res.success) {
      setError(res.error);
      onShowToast(res.error || 'Falha ao gravar a chamada.', 'warning');
      return;
    }

    onShowToast(
      `Chamada de ${formatarDataBr(aulaAtual.data)} gravada: ${alunos.length - res.faltas} presença(s), ${res.faltas} falta(s).`,
      'success'
    );
    setReloadToken((n) => n + 1);
    onSaved?.();
  }, [aulaAtual, disciplinaAtual, alunos, presencas, podeMarcar, onShowToast, onSaved]);

  const contabilizadas = frequencia?.aulasDadas ?? 0;
  const totalAulas = frequencia?.aulas.length ?? 0;

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl shadow-xs border border-sky-200 p-5 space-y-4">
        <div className="flex items-center space-x-2 border-b border-sky-100 pb-3">
          <BookOpen className="w-4 h-4 text-sky-700" />
          <h2 className="text-xs font-extrabold text-sky-950 uppercase tracking-wider">
            Frequência da turma — aulas e chamada
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block text-xs font-extrabold text-sky-900 mb-1.5">Disciplina</label>
            <select
              value={disciplinaId}
              onChange={(e) => {
                setDisciplinaId(e.target.value);
                setAulaId('');
              }}
              disabled={isLoadingBase || disciplinas.length === 0}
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

          <div className="bg-sky-50 border border-sky-200 rounded-xl p-3 flex items-start space-x-2">
            <Info className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
            <div className="text-xs font-bold text-sky-900">
              <p>
                Período: {divisao?.nome ?? 'não selecionada'}
              </p>
              <p>
                Aulas cadastradas: {totalAulas} | Contabilizadas como dadas: {contabilizadas}
              </p>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-[11px] font-semibold text-slate-600">
            Aulas são criadas e marcadas como dadas em <strong>Escola → Horários e Aulas</strong>. Esta aba
            só registra a presença e a falta dos estudantes nas aulas existentes.
          </div>
        </div>

        {divisaoFechada && (
          <div className="bg-sky-50 border border-sky-300 rounded-xl p-3 text-xs text-sky-950 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
            <span className="font-semibold">
              A período "{divisao?.nome}" está fechada (situação {divisao?.situacao}), como registro
              administrativo. A chamada pode ser registrada normalmente.
            </span>
          </div>
        )}

        {error && <CardMensagem tipo="error" mensagem={error} className="mx-0" />}
      </div>

      {isLoading || isLoadingBase ? (
        <CarregandoPadrao tela="aulas e chamadas" className="my-6" />
      ) : totalAulas === 0 ? (
        <div className="bg-white rounded-2xl border border-sky-200 p-8 text-center space-y-2">
          <CalendarDays className="w-8 h-8 text-sky-400 mx-auto" />
          <p className="text-xs font-black text-sky-950 uppercase tracking-wider">
            Nenhuma aula cadastrada nesta disciplina e período
          </p>
          <p className="text-xs font-semibold text-slate-600 max-w-lg mx-auto">
            Cadastre as aulas em <strong>Escola → Horários e Aulas</strong>. A tela de frequência não cria
            aulas: ela só registra faltas nas aulas que já existem.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Aulas existentes */}
          <div className="bg-white rounded-2xl border border-sky-200 overflow-hidden">
            <div className="p-3 bg-sky-900 text-white flex items-center justify-between">
              <h3 className="text-[11px] font-extrabold uppercase tracking-wider">
                Aulas existentes ({totalAulas})
              </h3>
              <button
                type="button"
                onClick={() => setReloadToken((n) => n + 1)}
                className="text-[10px] font-extrabold bg-white/10 hover:bg-white/20 px-2 py-1 rounded-full flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Recarregar
              </button>
            </div>
            <ul className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
              {(frequencia?.aulas ?? []).map((aula) => {
                const faltasAula = (frequencia?.chamadasPorAula[aula.id] ?? []).filter(
                  (c) => !c.presente && !c.abonada
                ).length;
                return (
                  <li key={aula.id}>
                    <button
                      type="button"
                      onClick={() => setAulaId(aula.id)}
                      className={`w-full text-left px-3 py-2.5 text-xs transition-colors cursor-pointer ${
                        aula.id === aulaId ? 'bg-sky-100' : 'hover:bg-sky-50'
                      }`}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-black text-slate-900">{formatarDataBr(aula.data)}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[9px] font-black border ${
                            aula.dada
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                              : 'bg-slate-100 text-slate-600 border-slate-300'
                          }`}
                        >
                          {aula.dada ? 'DADA' : 'NÃO DADA'}
                        </span>
                      </span>
                      <span className="block text-[10px] font-semibold text-slate-500 truncate">
                        {aula.nome || 'Sem tema'} · {faltasAula} falta(s)
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Chamada da aula */}
          <div className="lg:col-span-2 bg-white rounded-2xl border border-sky-200 overflow-hidden">
            <div className="p-3 bg-sky-100 border-b border-sky-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-sky-800" />
                <h3 className="text-[11px] font-extrabold text-sky-950 uppercase tracking-wider">
                  Chamada — {aulaAtual ? formatarDataBr(aulaAtual.data) : 'selecione a aula'}
                </h3>
              </div>
              <span className="text-[10px] font-black text-slate-600">
                {totalFaltasAula} falta(s) marcada(s)
              </span>
            </div>

            {!aulaAtual ? (
              <p className="p-8 text-center text-xs font-semibold text-slate-500">
                Selecione uma aula na lista ao lado.
              </p>
            ) : estudantes.length === 0 ? (
              <p className="p-8 text-center text-xs font-semibold text-slate-500">
                Não há estudantes enturmados nesta turma.
              </p>
            ) : (
              <>
                <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 sticky top-0">
                      <tr>
                        <th className="py-2 px-3 border-b border-slate-200">Estudante</th>
                        <th className="py-2 px-3 border-b border-slate-200 text-center w-40">Frequência</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {alunos.map((aluno) => {
                        const presente = presencas[aluno.id] !== false;
                        const encerrado = alunoMatriculaEncerrada(aluno);
                        return (
                          <tr key={aluno.id} className={encerrado ? 'bg-slate-100 text-slate-500' : 'hover:bg-sky-50/40'}>
                            <td className="py-2 px-3">
                              <div className="text-[10px] font-mono text-sky-800 font-bold">
                                {aluno.codigo_simade || 'Matrícula N/A'}
                              </div>
                              <div className="text-xs font-bold text-slate-900">{aluno.nome_completo}{encerrado && <span title="Matrícula encerrada" className="ml-2 px-2 py-0.5 rounded text-[10px] font-black bg-slate-300 text-slate-700">ENCERRADO</span>}</div>
                            </td>
                            <td className="py-2 px-3 text-center">
                              <div className="inline-flex rounded-full border border-slate-300 overflow-hidden">
                                <button
                                  type="button"
                                  disabled={!podeMarcar || encerrado}
                                  onClick={() =>
                                    setPresencas((prev) => ({ ...prev, [aluno.id]: true }))
                                  }
                                  className={`px-3 py-1 text-[10px] font-black uppercase tracking-wider flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed ${
                                    presente ? 'bg-emerald-600 text-white' : 'bg-white text-slate-600'
                                  }`}
                                >
                                  <Check className="w-3 h-3" /> Presente
                                </button>
                                <button
                                  type="button"
                                  disabled={!podeMarcar || encerrado}
                                  onClick={() =>
                                    setPresencas((prev) => ({ ...prev, [aluno.id]: false }))
                                  }
                                  className={`px-3 py-1 text-[10px] font-black uppercase tracking-wider flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed ${
                                    !presente ? 'bg-rose-600 text-white' : 'bg-white text-slate-600'
                                  }`}
                                >
                                  <X className="w-3 h-3" /> Falta
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="p-3 border-t border-slate-200 flex items-center justify-between gap-2">
                  <p className="text-[10px] font-semibold text-slate-500">
                    A chamada fica registrada por estudante. Falta conta sem abono.
                  </p>
                  <button
                    type="button"
                    onClick={handleSalvar}
                    disabled={!podeMarcar || isSaving || !chamadaAlterada}
                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold uppercase tracking-wider rounded-full shadow-xs flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    Salvar chamada
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
