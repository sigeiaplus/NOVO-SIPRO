import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Save,
  Loader2,
  Lock,
  AlertTriangle,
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
  saveSiproTotaisSecretaria,
  divisaoEstaFechada,
  DivisaoAcademica,
  GridAluno,
  GridDisciplina,
  ParametroAcademico,
  SiproTotalSecretariaItem,
} from '../../lib/siproGridApi';
import { isSupabaseReady } from '../../lib/supabase';
import { enterParaBaixo } from '../../lib/enterParaBaixo';

interface LancarNotaFinalProps {
  activeSchool: School;
  turmas: Turma[];
  currentUser?: SiproUser | null;
  onShowToast: (message: string, type?: 'success' | 'info' | 'warning') => void;
  onBack: () => void;
}

type MapaNotas = Record<string, string>;

const parseNota = (raw: string): number | null => {
  const value = raw.trim().replace(',', '.');
  if (value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

/**
 * Lançamento direto da nota final do aluno por disciplina e divisão.
 *
 * Grava na mesma estrutura consumida pelo SIDED+ (`totais_disciplina_trimestre`),
 * usando `divisao_id` oficial e `turma_disciplina_id` real. Não cria avaliações.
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
  const [alunos, setAlunos] = useState<GridAluno[]>([]);
  const [disciplinas, setDisciplinas] = useState<GridDisciplina[]>([]);

  const [notas, setNotas] = useState<MapaNotas>({});
  const [originais, setOriginais] = useState<Record<string, number | null>>({});
  const [bloqueios, setBloqueios] = useState<Record<string, boolean>>({});

  const [isLoadingBase, setIsLoadingBase] = useState<boolean>(false);
  const [isLoadingNotas, setIsLoadingNotas] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [savingAluno, setSavingAluno] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState<number>(0);

  const userRole = (currentUser?.role || '').toLowerCase();
  const podeLancar =
    userRole.includes('secretaria') ||
    userRole.includes('diretor') ||
    userRole.includes('admin');

  const turma = turmas.find((t) => t.id === turmaId) || null;
  const divisaoAtual = divisoes.find((d) => d.id === divisaoId) || null;
  const disciplinaAtual = disciplinas.find((d) => d.turmaDisciplinaId === turmaDisciplinaId) || null;
  const divisaoFechada = divisaoAtual ? divisaoEstaFechada(divisaoAtual) : false;
  const podeEditar = podeLancar && !divisaoFechada;

  const casas = parametro?.quantidadeCasasDecimais ?? 2;
  const valorMaximo = divisaoAtual?.valorDivisao ?? 0;
  const step = casas > 0 ? 1 / Math.pow(10, casas) : 1;

  // Turma inicial: primeira turma real da escola.
  useEffect(() => {
    if (!turmaId && turmas.length > 0) setTurmaId(turmas[0].id);
  }, [turmas, turmaId]);

  // Parâmetro, alunos e disciplinas da turma selecionada.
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
          'A turma não possui disciplinas vinculadas em "turma_disciplinas". Sem esse vínculo não há nota final a lançar.'
        );
      }

      setIsLoadingBase(false);
    }

    loadBase();
    return () => {
      active = false;
    };
  }, [turmaId, activeSchool.id]);

  // Notas já lançadas na divisão selecionada.
  useEffect(() => {
    let active = true;
    if (!turmaDisciplinaId || !divisaoAtual || !isSupabaseReady()) {
      setNotas({});
      setOriginais({});
      setBloqueios({});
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

      const mapa: MapaNotas = {};
      const orig: Record<string, number | null> = {};
      const bloq: Record<string, boolean> = {};

      res.data.forEach((row) => {
        if (row.turmaDisciplinaId !== turmaDisciplinaId) return;
        orig[row.alunoId] = row.total;
        bloq[row.alunoId] = row.bloqueado;
        mapa[row.alunoId] = row.total === null ? '' : String(row.total);
      });

      setNotas(mapa);
      setOriginais(orig);
      setBloqueios(bloq);
      setIsLoadingNotas(false);
    }

    loadNotas();
    return () => {
      active = false;
    };
  }, [turmaDisciplinaId, divisaoAtual?.id, reloadToken]);

  const handleChange = (alunoId: string, raw: string) => {
    if (!podeEditar) return;
    setNotas((prev) => ({ ...prev, [alunoId]: raw }));
    setError(null);
  };

  const preenchidas = alunos.filter((a) => (notas[a.id] ?? '').trim() !== '').length;

  const persistir = useCallback(
    async (alvos: GridAluno[], alunoIndividual?: string) => {
      if (!divisaoAtual || !turma || !disciplinaAtual) return;

      if (!podeLancar) {
        onShowToast('Somente Secretaria, Direção ou Administração podem lançar notas finais.', 'warning');
        return;
      }
      if (divisaoEstaFechada(divisaoAtual)) {
        onShowToast(
          `A divisão "${divisaoAtual.nome}" está fechada (situação ${divisaoAtual.situacao || 'não ativa'}). Não é possível salvar.`,
          'warning'
        );
        return;
      }

      const itens: SiproTotalSecretariaItem[] = [];

      for (const aluno of alvos) {
        const raw = (notas[aluno.id] ?? '').trim();
        const original = originais[aluno.id] ?? null;

        if (raw === '') {
          if (original !== null) {
            setError(
              `A nota de ${aluno.nome_completo} já está lançada. Apagar nota não é permitido nesta etapa: informe um novo valor ou deixe como está.`
            );
            return;
          }
          continue;
        }

        const parsed = parseNota(raw);
        if (parsed === null) {
          setError(`Nota inválida para ${aluno.nome_completo}.`);
          return;
        }
        if (parsed < 0 || parsed > valorMaximo) {
          setError(
            `A nota de ${aluno.nome_completo} deve estar entre 0 e ${valorMaximo.toFixed(casas)} (limite da divisão).`
          );
          return;
        }
        if (original !== null && Math.abs(original - parsed) < 1e-9) continue;

        itens.push({
          alunoId: aluno.id,
          turmaId: turma.id,
          turmaDisciplinaId: disciplinaAtual.turmaDisciplinaId,
          disciplinaId: disciplinaAtual.id,
          divisaoId: divisaoAtual.id,
          divisaoNome: divisaoAtual.nome,
          divisaoOrdem: divisaoAtual.ordem,
          valorDivisao: valorMaximo,
          notaTotal: parsed,
          // Preserva o bloqueio já existente; não cria nem remove travas nesta etapa.
          bloqueado: bloqueios[aluno.id] ?? false,
          observacao: 'Nota final lançada diretamente no SIPRO',
        });
      }

      if (itens.length === 0) {
        onShowToast('Nenhuma alteração a gravar.', 'info');
        return;
      }

      if (alunoIndividual) setSavingAluno(alunoIndividual);
      else setIsSaving(true);

      const res = await saveSiproTotaisSecretaria(itens);

      if (alunoIndividual) setSavingAluno(null);
      else setIsSaving(false);

      if (!res.success) {
        setError(res.error);
        onShowToast(res.error || 'Falha ao salvar a nota final.', 'warning');
        return;
      }

      onShowToast(
        `${itens.length} nota(s) final(is) gravada(s) em "${divisaoAtual.nome}" — ${disciplinaAtual.nome} (${res.atualizados} atualizada(s), ${res.criados} criada(s)).`,
        'success'
      );
      setError(null);
      setReloadToken((n) => n + 1);
    },
    [
      divisaoAtual,
      turma,
      disciplinaAtual,
      podeLancar,
      notas,
      originais,
      bloqueios,
      valorMaximo,
      casas,
      onShowToast,
    ]
  );

  const alterados = alunos.filter((a) => {
    const raw = (notas[a.id] ?? '').trim();
    const original = originais[a.id] ?? null;
    if (raw === '') return false;
    const parsed = parseNota(raw);
    if (parsed === null) return false;
    return original === null || Math.abs(original - parsed) > 1e-9;
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Bar */}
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
            Lançamento Direto da Nota Final
          </h1>
          <p className="text-[11px] font-semibold text-slate-500">
            Nota final do aluno por disciplina e divisão, sem criar avaliações.
          </p>
        </div>

        <button
          type="button"
          onClick={() => persistir(alunos)}
          disabled={isSaving || !podeEditar || isLoadingNotas || !disciplinaAtual || alterados.length === 0}
          className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-full text-xs transition-all shadow-md flex items-center gap-2 cursor-pointer uppercase tracking-wider disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>Salvar Turma ({alterados.length})</span>
        </button>
      </div>

      {/* Avisos */}
      {!podeLancar && (
        <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-4 text-xs text-rose-950 flex items-start gap-3">
          <Lock className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-black uppercase tracking-wider">Somente leitura para o seu perfil</p>
            <p className="font-semibold mt-0.5">
              O perfil "{currentUser?.role || 'não autenticado'}" não pode lançar nota final. O lançamento é
              restrito a Secretaria, Direção e Administração, a mesma regra do total consolidado.
            </p>
          </div>
        </div>
      )}

      {divisaoFechada && (
        <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 text-xs text-amber-950 flex items-start gap-3">
          <Lock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-black uppercase tracking-wider">Divisão fechada</p>
            <p className="font-semibold mt-0.5">
              A divisão "{divisaoAtual?.nome}" está com situação "{divisaoAtual?.situacao}". A gravação foi
              bloqueada na tela e também na API.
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

        {divisaoAtual && (
          <div className="bg-sky-50 border border-sky-200 rounded-xl p-3.5 flex items-start space-x-3">
            <Info className="w-5 h-5 text-sky-700 shrink-0 mt-0.5" />
            <div className="text-xs font-bold text-sky-800">
              <p>
                {divisaoAtual.nome} — nota máxima {valorMaximo.toFixed(casas)} — {parametro?.medida || 'Nota'} —{' '}
                {casas} casa(s) decimal(is)
              </p>
              <p className="font-medium text-sky-700">
                {preenchidas} de {alunos.length} aluno(s) com nota lançada nesta disciplina e divisão.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Lista de alunos */}
      <div className="bg-white rounded-2xl shadow-xs border border-sky-200 overflow-hidden">
        <div className="p-4 bg-sky-900 text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-sky-200" />
            <h3 className="text-xs font-extrabold uppercase tracking-wider">
              {disciplinaAtual ? disciplinaAtual.nome : 'Disciplina'} — {divisaoAtual?.nome ?? 'sem divisão'}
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
          <div className="p-12 text-center flex flex-col items-center justify-center space-y-3">
            <Loader2 className="w-8 h-8 text-sky-600 animate-spin" />
            <p className="text-sm font-bold text-sky-900">Carregando alunos e notas...</p>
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
                    Situação da nota
                  </th>
                  <th className="py-2.5 px-3 border-b border-r border-sky-300 text-center w-40">
                    Nota final{divisaoAtual ? ` (0–${valorMaximo.toFixed(casas)})` : ''}
                  </th>
                  <th className="py-2.5 px-3 border-b border-sky-300 text-center w-28">Salvar</th>
                </tr>
              </thead>
              <tbody onKeyDown={enterParaBaixo} className="divide-y divide-slate-200">
                {alunos.map((aluno) => {
                  const raw = (notas[aluno.id] ?? '').trim();
                  const original = originais[aluno.id] ?? null;
                  const preenchida = raw !== '';
                  const bloqueado = bloqueios[aluno.id] === true;

                  return (
                    <tr key={aluno.id} className="hover:bg-sky-50/50 transition-colors">
                      <td className="py-2.5 px-3 border-r border-slate-200">
                        <div className="text-[11px] font-mono text-sky-800 font-bold">
                          {aluno.codigo_simade || 'SIMADE-N/A'}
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
                        {bloqueado && (
                          <span className="ml-1 inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-[9px] font-black bg-amber-100 text-amber-900 border border-amber-300">
                            <Lock className="w-2.5 h-2.5" />
                            Bloqueada
                          </span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 border-r border-slate-200 text-center">
                        <input
                          type="number"
                          inputMode="decimal"
                          step={step}
                          min={0}
                          max={valorMaximo || undefined}
                          value={notas[aluno.id] ?? ''}
                          disabled={!podeEditar}
                          onChange={(e) => handleChange(aluno.id, e.target.value)}
                          placeholder="—"
                          aria-label={`Nota final de ${aluno.nome_completo}`}
                          className={`w-24 px-2 py-1 text-xs text-center border rounded-full font-mono font-extrabold focus:ring-2 focus:ring-sky-500 ${
                            preenchida
                              ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                              : 'bg-white border-slate-300 text-slate-900'
                          } disabled:bg-slate-100 disabled:text-slate-500`}
                        />
                      </td>

                      <td className="py-2.5 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => persistir([aluno], aluno.id)}
                          disabled={!podeEditar || isSaving || savingAluno === aluno.id}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-sky-600 hover:bg-sky-700 text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          {savingAluno === aluno.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Save className="w-3 h-3" />
                          )}
                          Salvar
                        </button>
                      </td>
                    </tr>
                  );
                })}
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
          onClick={() => persistir(alunos)}
          disabled={isSaving || !podeEditar || isLoadingNotas || !disciplinaAtual || alterados.length === 0}
          className="px-8 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-full text-xs transition-all shadow-md flex items-center gap-2 cursor-pointer uppercase tracking-wider disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>SALVAR NOTAS DA TURMA</span>
        </button>
      </div>
    </div>
  );
};
