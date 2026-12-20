import React, { useState, useEffect } from 'react';
import { ArrowLeft, BookOpen, User, Layers, Info, Loader2, Lock, AlertTriangle } from 'lucide-react';
import { Student, SiproUser } from '../../types/student';
import { Turma } from '../../types/avaliacao';
import {
  fetchAlunosDaTurmaGrid,
  fetchDisciplinasDaTurmaGrid,
  fetchParametroAcademico,
  fetchTotaisDaDivisao,
  fetchFaltasEAulasGrid,
  fetchConsolidacaoAcademica,
  DivisaoAcademica,
  ParametroAcademico,
  GridAluno,
  GridDisciplina,
  GridFaltaMap,
  GridAulasInfo,
  TotalLinha,
  ConsolidacaoAcademica,
} from '../../lib/siproGridApi';
import { isSupabaseReady } from '../../lib/supabase';
import { ResultadosDSlFrequencia } from './ResultadosDSlFrequencia';

interface VisualizarAvaliacaoProps {
  turma: Turma;
  student?: Student;
  currentUser?: SiproUser | null;
  onBack: () => void;
}

export const VisualizarAvaliacao: React.FC<VisualizarAvaliacaoProps> = ({
  turma,
  student,
  currentUser,
  onBack,
}) => {
  const [viewMode, setViewMode] = useState<'MATRIZ' | 'TRANSPOSTO'>(student ? 'TRANSPOSTO' : 'MATRIZ');

  // --- DIVISÕES VINDAS DO BANCO ---
  const [parametro, setParametro] = useState<ParametroAcademico | null>(null);
  const [divisoes, setDivisoes] = useState<DivisaoAcademica[]>([]);
  const [selectedDivisaoId, setSelectedDivisaoId] = useState<string>('');
  const [parametroError, setParametroError] = useState<string | null>(null);

  // --- DADOS REAIS (PostgREST) ---
  const [dbStudents, setDbStudents] = useState<GridAluno[]>([]);
  const [dbDisciplinas, setDbDisciplinas] = useState<GridDisciplina[]>([]);
  const [dbTotais, setDbTotais] = useState<Record<string, TotalLinha>>({});
  const [dbFaltasMap, setDbFaltasMap] = useState<GridFaltaMap>({});
  const [dbAulasInfo, setDbAulasInfo] = useState<GridAulasInfo>({ aulasDadasMap: {}, aulasPrevistasMap: {}, aulasPendentesMap: {} });
  const [isLoadingGrid, setIsLoadingGrid] = useState<boolean>(false);
  const [apiError, setApiError] = useState<string | null>(null);

  // --- CONSOLIDAÇÃO OFICIAL (média anual / nota final / origem) ---
  const [consolidacao, setConsolidacao] = useState<ConsolidacaoAcademica | null>(null);
  const [consolidacaoError, setConsolidacaoError] = useState<string | null>(null);
  const [isLoadingConsolidacao, setIsLoadingConsolidacao] = useState<boolean>(false);

  const divisaoAtual = divisoes.find((d) => d.id === selectedDivisaoId) || null;

  useEffect(() => {
    let active = true;
    async function loadParametro() {
      if (!isSupabaseReady()) {
        setParametroError('Sistema indisponível no momento. Tente novamente.');
        return;
      }
      const res = await fetchParametroAcademico(turma.escolaId, turma.id);
      if (!active) return;
      if (res.error || !res.parametro) {
        setParametro(null);
        setDivisoes([]);
        setParametroError(res.error);
        return;
      }
      setParametro(res.parametro);
      setDivisoes(res.parametro.divisoes);
      setParametroError(null);
      setSelectedDivisaoId((prev) =>
        res.parametro!.divisoes.some((d) => d.id === prev) ? prev : res.parametro!.divisoes[0].id
      );
    }
    loadParametro();
    return () => { active = false; };
  }, [turma.id, turma.escolaId]);

  useEffect(() => {
    let active = true;

    async function loadGridData() {
      if (!divisaoAtual || !isSupabaseReady()) return;
      setIsLoadingGrid(true);
      setApiError(null);

      const [resAlunos, resDisc] = await Promise.all([
        fetchAlunosDaTurmaGrid(turma.id, turma.escolaId),
        fetchDisciplinasDaTurmaGrid(turma.id),
      ]);

      if (!active) return;

      if (resAlunos.error) {
        setApiError(resAlunos.error);
        setIsLoadingGrid(false);
        return;
      }
      if (resDisc.error) {
        setApiError(resDisc.error);
        setIsLoadingGrid(false);
        return;
      }
      if (resDisc.data.length === 0) {
        setApiError(
          'A turma ainda não possui disciplinas vinculadas. Sem esse vínculo não há notas por disciplina.'
        );
        setIsLoadingGrid(false);
        return;
      }

      const tdIds = resDisc.data.map((d) => d.turmaDisciplinaId);
      const [resTotais, resFaltas] = await Promise.all([
        fetchTotaisDaDivisao(tdIds, divisaoAtual),
        fetchFaltasEAulasGrid(tdIds, turma.id, divisaoAtual),
      ]);

      if (!active) return;

      if (resTotais.error) setApiError(resTotais.error);
      if (resFaltas.error) setApiError((prev) => prev ?? resFaltas.error);

      const totaisMap: Record<string, TotalLinha> = {};
      resTotais.data.forEach((row) => {
        const key = `${row.alunoId}_${row.turmaDisciplinaId}`;
        const current = totaisMap[key];
        if (current?.atualizadoEm && row.atualizadoEm && current.atualizadoEm > row.atualizadoEm) return;
        totaisMap[key] = row;
      });

      setDbStudents(resAlunos.data);
      setDbDisciplinas(resDisc.data);
      setDbTotais(totaisMap);
      setDbFaltasMap(resFaltas.faltasMap);
      setDbAulasInfo(resFaltas.aulasInfo);
      setIsLoadingGrid(false);
    }

    loadGridData();
    return () => { active = false; };
  }, [turma.id, turma.escolaId, divisaoAtual?.id]);

  // Consolidação só é montada na visão por divisões, onde a média/nota final aparecem.
  useEffect(() => {
    let active = true;
    async function loadConsolidacao() {
      if (viewMode !== 'TRANSPOSTO') return;
      setIsLoadingConsolidacao(true);
      setConsolidacaoError(null);
      const res = await fetchConsolidacaoAcademica(turma.id, turma.escolaId);
      if (!active) return;
      if (res.error || !res.data) {
        setConsolidacao(null);
        setConsolidacaoError(res.error);
      } else {
        setConsolidacao(res.data);
      }
      setIsLoadingConsolidacao(false);
    }
    loadConsolidacao();
    return () => { active = false; };
  }, [viewMode, turma.id, turma.escolaId]);

  const displayStudents = student ? dbStudents.filter((s) => s.id === student.id) : dbStudents;

  const getTotal = (alunoId: string, turmaDisciplinaId: string) =>
    dbTotais[`${alunoId}_${turmaDisciplinaId}`] ?? null;

  const getFalta = (alunoId: string, turmaDisciplinaId: string): number | null => {
    const aulasDadas = dbAulasInfo.aulasDadasMap[turmaDisciplinaId] ?? 0;
    if (aulasDadas === 0) return null;
    return dbFaltasMap[`${alunoId}_${turmaDisciplinaId}`] ?? 0;
  };

  const formatNum = (value: number | null | undefined, casas = 2) =>
    value === null || value === undefined ? '—' : Number(value).toFixed(casas);

  const alunoConsolidado = displayStudents[0]?.id
    ? consolidacao?.disciplinas.filter((d) => d.alunoId === displayStudents[0].id) ?? []
    : [];

  const pendenciasAluno = [...new Set(alunoConsolidado.flatMap((d) => d.pendencias))];
  const origemAluno = alunoConsolidado.find((d) => d.origem)?.origem ?? null;
  const atualizadoEmAluno = alunoConsolidado
    .map((d) => d.atualizadoEm)
    .filter((v): v is string => !!v)
    .sort()
    .pop() ?? null;

  return (
    <div className="space-y-6 animate-in fade-in duration-200">

      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-4 rounded-2xl border border-sky-200 shadow-xs">
        <div>
          <button
            onClick={onBack}
            className="inline-flex items-center text-xs font-extrabold text-sky-800 hover:text-sky-950 mb-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 mr-1" />
            Voltar para Pesquisa
          </button>
          <h1 className="text-xl font-black text-sky-950 tracking-tight flex items-center gap-2">
            <span>Visualizar Avaliação/Frequência</span>
            <span className="text-xs font-extrabold bg-sky-100 text-sky-900 border border-sky-300 px-2.5 py-0.5 rounded-full uppercase">
              Somente Leitura
            </span>
          </h1>
        </div>

        <div className="flex items-center space-x-2 bg-sky-50 p-1 rounded-xl border border-sky-200 text-xs">
          <span className="font-bold text-sky-900 px-2">Visão:</span>
          <button
            onClick={() => setViewMode('MATRIZ')}
            className={`px-3 py-1.5 rounded-lg font-extrabold cursor-pointer transition-all ${
              viewMode === 'MATRIZ' ? 'bg-sky-600 text-white shadow-2xs' : 'text-sky-800 hover:bg-sky-100'
            }`}
          >
            Turma x Disciplinas
          </button>
          <button
            onClick={() => setViewMode('TRANSPOSTO')}
            className={`px-3 py-1.5 rounded-lg font-extrabold cursor-pointer transition-all ${
              viewMode === 'TRANSPOSTO' ? 'bg-sky-600 text-white shadow-2xs' : 'text-sky-800 hover:bg-sky-100'
            }`}
          >
            Aluno x Divisões
          </button>
        </div>
      </div>

      {/* BLOCO 1: Dados da Turma */}
      <div className="bg-white rounded-2xl shadow-xs border border-sky-200 p-5 space-y-4">
        <div className="flex items-center space-x-2 border-b border-sky-100 pb-3">
          <BookOpen className="w-4 h-4 text-sky-700" />
          <h2 className="text-xs font-extrabold text-sky-950 uppercase tracking-wider">
            Dados da Turma
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="md:col-span-3 bg-sky-50/80 p-3 rounded-xl border border-sky-200">
            <span className="text-[11px] font-extrabold text-sky-800 uppercase block mb-0.5">
              Nome da Turma - Endereço
            </span>
            <span className="font-extrabold text-sky-950 text-sm">
              {turma.nome}{turma.enderecoEscola ? ` — ${turma.enderecoEscola}` : ''}
            </span>
          </div>

          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Ano Administrativo</span>
            <span className="font-mono font-bold text-slate-800">{turma.anoAdministrativo || '—'}</span>
          </div>

          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Período Letivo</span>
            <span className="font-bold text-slate-800">{turma.periodoLetivo || '—'}</span>
          </div>

          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Nível de Ensino</span>
            <span className="font-bold text-slate-800">{turma.nivel || '—'}</span>
          </div>

          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Ano / Série / Etapa</span>
            <span className="font-bold text-slate-800">{turma.etapa || '—'}</span>
          </div>

          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Turno</span>
            <span className="font-bold text-slate-800">{turma.turno || '—'}</span>
          </div>

          <div className="md:col-span-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Parâmetro Pedagógico Aplicado</span>
            <span className="font-semibold text-slate-800">
              {parametro
                ? `${parametro.descricao} (${parametro.tipoDivisao || 'tipo não informado'}) • ${parametro.divisoes.length} divisão(ões) • ${parametro.quantidadeCasasDecimais} casa(s) decimal(is)`
                : '—'}
            </span>
          </div>
        </div>
      </div>

      {parametroError && (
        <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-4 text-xs text-rose-950 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-black uppercase tracking-wider">Divisões acadêmicas não configuradas</p>
            <p className="font-semibold leading-relaxed">{parametroError}</p>
          </div>
        </div>
      )}

      <ResultadosDSlFrequencia turma={turma} alunos={displayStudents} disciplinas={dbDisciplinas} divisao={divisaoAtual} alunoSelecionadoId={student?.id} />

      {/* BLOCO 2: Divisão da Turma */}
      <div className="bg-white rounded-2xl shadow-xs border border-sky-200 p-5 space-y-4">
        <div className="flex items-center space-x-2 border-b border-sky-100 pb-3">
          <Layers className="w-4 h-4 text-sky-700" />
          <h2 className="text-xs font-extrabold text-sky-950 uppercase tracking-wider">
            Divisão da Turma & Período de Avaliação
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs items-center">
          <div>
            <label className="block text-xs font-extrabold text-sky-900 mb-1.5">
              Selecione a Divisão da Turma:
            </label>
            <select
              value={selectedDivisaoId}
              onChange={(e) => setSelectedDivisaoId(e.target.value)}
              disabled={divisoes.length === 0}
              className="w-full px-4 py-2.5 text-xs font-bold border border-sky-300 rounded-xl bg-white text-sky-950 focus:ring-2 focus:ring-sky-500 shadow-2xs disabled:bg-slate-100"
            >
              {divisoes.length === 0 && <option value="">Sem divisões configuradas</option>}
              {divisoes.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nome}{d.recuperacaoFinal ? ' (recuperação)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="bg-sky-50 border border-sky-200 rounded-xl p-3.5 flex items-start space-x-3">
            <Info className="w-5 h-5 text-sky-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-extrabold text-sky-950 text-xs">Informações da Divisão</p>
              {divisaoAtual ? (
                <div className="text-xs font-bold text-sky-800 mt-0.5 space-y-0.5">
                  <p>
                    {divisaoAtual.nome} — {divisaoAtual.formulaCalculo || 'fórmula não informada'} — Nota máxima{' '}
                    {divisaoAtual.valorDivisao.toFixed(2)}
                  </p>
                  <p className="font-medium text-sky-700">
                    Vigência: {divisaoAtual.dataInicio || '—'} a {divisaoAtual.dataFim || '—'}
                  </p>
                </div>
              ) : (
                <p className="text-xs font-bold text-sky-800 mt-0.5">Nenhuma divisão ativa configurada</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {apiError && (
        <div className="bg-rose-50 border border-rose-300 rounded-2xl p-4 text-xs text-rose-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span className="font-semibold">{apiError}</span>
        </div>
      )}

      {/* BLOCO 3: Grid Principal */}
      {isLoadingGrid ? (
        <div className="bg-white rounded-2xl shadow-xs border border-sky-200 p-12 text-center flex flex-col items-center justify-center space-y-3">
          <Loader2 className="w-8 h-8 text-sky-600 animate-spin" />
          <p className="text-sm font-bold text-sky-900">Carregando dados de alunos, notas e frequência...</p>
          <p className="text-xs text-sky-600">Consultando alunos, disciplinas, notas e frequência.</p>
        </div>
      ) : viewMode === 'MATRIZ' ? (
        /* FORMATO 1: Matriz completa (Alunos nas LINHAS x Disciplinas nas COLUNAS) */
        <div className="bg-white rounded-2xl shadow-xs border border-sky-200 overflow-hidden space-y-3">

          <div className="p-4 bg-sky-900 text-white flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider">
                Alunos Enturmados — {divisaoAtual?.nome ?? 'sem divisão'}
              </h3>
              <p className="text-[11px] text-sky-200">
                Total de alunos na turma: <span className="font-extrabold text-white">{displayStudents.length}</span>
              </p>
            </div>
            <div className="flex items-center space-x-3 text-[11px]">
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span> L = Enturmado Ativo
              </span>
            </div>
          </div>

          <div className="overflow-x-auto overflow-y-auto max-h-[600px] relative border-t border-sky-200">
            <table className="w-full text-left border-collapse text-xs">

              <thead className="sticky top-0 bg-sky-100 text-sky-950 font-extrabold z-20 shadow-2xs">
                <tr>
                  <th className="py-2.5 px-3 border-r border-b border-sky-300 min-w-[220px] bg-sky-100 sticky left-0 z-30">
                    Código SIMADE / Nome do Aluno
                  </th>
                  <th className="py-2.5 px-2 border-r border-b border-sky-300 text-center w-12 bg-sky-100 sticky left-[220px] z-30">
                    Sit.
                  </th>
                  <th className="py-2.5 px-2 border-r border-b border-sky-300 text-center w-12 bg-sky-100 sticky left-[268px] z-30">
                    SL
                  </th>

                  {dbDisciplinas.map((disc) => {
                    const previstas = dbAulasInfo.aulasPrevistasMap[disc.turmaDisciplinaId] ?? 0;
                    const dadas = dbAulasInfo.aulasDadasMap[disc.turmaDisciplinaId] ?? 0;
                    const pendentes = dbAulasInfo.aulasPendentesMap[disc.turmaDisciplinaId] ?? 0;
                    return (
                      <th key={disc.turmaDisciplinaId} colSpan={3} className="py-2 px-3 border-r border-b border-sky-300 text-center bg-sky-100/90">
                        <div className="font-extrabold text-sky-950 text-xs whitespace-nowrap">{disc.nome}</div>
                        <div className="text-[10px] font-normal text-sky-800 mt-0.5">
                          Prev: {previstas} | Dadas: {dadas} | Pend: {pendentes}
                        </div>
                      </th>
                    );
                  })}
                </tr>

                <tr className="bg-sky-200/70 text-[10px] uppercase tracking-wider text-sky-950 border-b border-sky-300">
                  <th className="py-1 px-3 border-r border-sky-300 sticky left-0 z-30 bg-sky-200">Aluno</th>
                  <th className="py-1 px-2 border-r border-sky-300 text-center sticky left-[220px] z-30 bg-sky-200">Sit.</th>
                  <th className="py-1 px-2 border-r border-sky-300 text-center sticky left-[268px] z-30 bg-sky-200">SL</th>

                  {dbDisciplinas.map((disc) => (
                    <React.Fragment key={`${disc.turmaDisciplinaId}-sub`}>
                      <th className="py-1 px-1.5 border-r border-sky-300 text-center w-8" title="Dispensa">D</th>
                      <th className="py-1 px-2 border-r border-sky-300 text-center min-w-[50px]">Nota</th>
                      <th className="py-1 px-2 border-r border-sky-300 text-center min-w-[45px]">Falta</th>
                    </React.Fragment>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200 bg-white">
                {displayStudents.length === 0 ? (
                  <tr>
                    <td colSpan={3 + dbDisciplinas.length * 3} className="py-8 text-center text-slate-500 font-medium">
                      Não há alunos enturmados nesta turma.
                    </td>
                  </tr>
                ) : (
                  displayStudents.map((st) => (
                    <tr key={st.id} className="hover:bg-sky-50/50 transition-colors">

                      <td className="py-2.5 px-3 border-r border-slate-200 font-bold text-slate-900 sticky left-0 bg-white z-10 whitespace-nowrap">
                        <div className="text-[11px] font-mono text-sky-800 font-bold">{st.codigo_simade || 'SIMADE-N/A'}</div>
                        <div className="text-xs font-black text-slate-900">{st.nome_completo}</div>
                        <div className="text-[10px] text-slate-400 font-normal">INEP: {st.codigo_inep || 'N/A'}</div>
                      </td>

                      <td className="py-2.5 px-2 border-r border-slate-200 text-center sticky left-[220px] bg-white z-10 font-bold">
                        <span className="inline-block px-1.5 py-0.5 rounded text-[10px] bg-emerald-100 text-emerald-800 border border-emerald-300">
                          L
                        </span>
                      </td>

                      <td className="py-2.5 px-2 border-r border-slate-200 text-center sticky left-[268px] bg-white z-10 text-[10px] font-bold text-slate-500">
                        {st.exclusivo_sala_recursos ? 'Sim' : '-'}
                      </td>

                      {dbDisciplinas.map((disc) => {
                        const total = getTotal(st.id, disc.turmaDisciplinaId);
                        const falta = getFalta(st.id, disc.turmaDisciplinaId);
                        const isSecretaria = total?.origem === 'manual_secretaria';

                        return (
                          <React.Fragment key={`${st.id}-${disc.turmaDisciplinaId}`}>
                            <td className="py-2 px-1.5 border-r border-slate-200 text-center font-mono text-[10px] text-slate-400" title="Dispensa não existe no contrato atual">
                              -
                            </td>

                            <td
                              className={`py-2 px-2 border-r border-slate-200 text-center font-mono font-bold text-xs ${
                                isSecretaria ? 'bg-amber-50 text-amber-950 font-black' : 'text-slate-900'
                              }`}
                            >
                              <div className="flex flex-col items-center justify-center space-y-0.5">
                                <span>{formatNum(total?.total ?? null)}</span>
                                {isSecretaria && (
                                  <span
                                    title="Total definido e bloqueado pela Secretaria"
                                    className="inline-flex items-center gap-0.5 px-1 py-0.2 text-[8px] font-black bg-amber-100 text-amber-900 border border-amber-300 rounded-full"
                                  >
                                    <Lock className="w-2.5 h-2.5 text-amber-800" />
                                    <span>Secretaria</span>
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-2 px-2 border-r border-slate-200 text-center font-mono text-xs text-slate-700">
                              {falta === null ? '—' : falta}
                            </td>
                          </React.Fragment>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* FORMATO 2: Visão Transposta (Disciplinas nas LINHAS x Divisões nas COLUNAS) */
        <div className="bg-white rounded-2xl shadow-xs border border-sky-200 p-5 space-y-4">
          <div className="p-3 bg-sky-900 text-white rounded-xl flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <User className="w-4 h-4 text-sky-200" />
              <span className="font-extrabold text-xs">
                Aluno: {displayStudents[0]?.codigo_simade || 'SIMADE/N-A'} - {displayStudents[0]?.nome_completo || '—'}
              </span>
            </div>
            <span className="text-[11px] text-sky-200 font-mono">INEP: {displayStudents[0]?.codigo_inep || 'N/A'}</span>
          </div>

          {!student && displayStudents.length > 1 && (
            <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              Exibindo o primeiro aluno enturmado. Pesquise por aluno para ver a visão individual.
            </p>
          )}

          {consolidacaoError && (
            <div className="bg-rose-50 border border-rose-300 rounded-xl p-3 text-xs text-rose-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span className="font-semibold">{consolidacaoError}</span>
            </div>
          )}

          {isLoadingConsolidacao ? (
            <div className="p-10 text-center flex flex-col items-center space-y-2">
              <Loader2 className="w-7 h-7 text-sky-600 animate-spin" />
              <p className="text-xs font-bold text-sky-900">Consolidando médias e frequência...</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 shadow-2xs">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-sky-100 text-sky-950 font-extrabold border-b border-sky-200 uppercase tracking-wider">
                    <th className="py-3 px-3 border-r border-sky-200 min-w-[180px]">Componente Curricular</th>

                    {(consolidacao?.parametro.divisoes ?? divisoes).map((div) => (
                      <th key={div.id} colSpan={5} className="py-2 px-2 border-r border-sky-200 text-center bg-sky-200/60">
                        {div.nome}
                      </th>
                    ))}

                    <th colSpan={2} className="py-2 px-2 text-center bg-emerald-100 text-emerald-950">
                      Consolidação
                    </th>
                  </tr>

                  <tr className="bg-sky-50 text-[10px] font-bold text-sky-900 border-b border-sky-200 uppercase">
                    <th className="py-1.5 px-3 border-r border-sky-200">Disciplina</th>
                    {(consolidacao?.parametro.divisoes ?? divisoes).map((div) => (
                      <React.Fragment key={`${div.id}-sub`}>
                        <th className="py-1.5 px-2 border-r border-sky-200 text-center">Nota</th>
                        <th className="py-1.5 px-1 border-r border-sky-200 text-center">Prev.</th>
                        <th className="py-1.5 px-1 border-r border-sky-200 text-center">Dadas</th>
                        <th className="py-1.5 px-1 border-r border-sky-200 text-center">Pend.</th>
                        <th className="py-1.5 px-2 border-r border-sky-200 text-center">Falta</th>
                      </React.Fragment>
                    ))}
                    <th className="py-1.5 px-2 border-r border-sky-200 text-center bg-emerald-50">Média Anual</th>
                    <th className="py-1.5 px-2 border-r border-sky-200 text-center bg-emerald-50">Nota Final</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {dbDisciplinas.map((disc) => {
                    const consolidado = alunoConsolidado.find((d) => d.turmaDisciplinaId === disc.turmaDisciplinaId);

                    return (
                      <tr key={disc.turmaDisciplinaId} className="hover:bg-sky-50/50 transition-colors">
                        <td className="py-2.5 px-3 border-r border-slate-200 font-bold text-slate-900">
                          {disc.nome}
                        </td>

                        {(consolidacao?.parametro.divisoes ?? divisoes).map((div) => {
                          const d = consolidado?.divisoes.find((x) => x.divisaoId === div.id);
                          return (
                            <React.Fragment key={`${disc.turmaDisciplinaId}-${div.id}`}>
                              <td className="py-2 px-2 border-r border-slate-200 text-center font-mono font-bold text-slate-900">
                                {formatNum(d?.notaTotal ?? null)}
                              </td>
                              <td className="py-2 px-1 border-r border-slate-200 text-center font-mono text-[11px] text-slate-500">
                                {d ? d.aulasPrevistas : '—'}
                              </td>
                              <td className="py-2 px-1 border-r border-slate-200 text-center font-mono text-[11px] text-slate-500">
                                {d ? d.aulasDadas : '—'}
                              </td>
                              <td className="py-2 px-1 border-r border-slate-200 text-center font-mono text-[11px] text-slate-500">
                                {d ? d.aulasPendentes : '—'}
                              </td>
                              <td className="py-2 px-2 border-r border-slate-200 text-center font-mono text-slate-800">
                                {d?.faltas === null || d?.faltas === undefined ? '—' : d.faltas}
                              </td>
                            </React.Fragment>
                          );
                        })}

                        <td className="py-2 px-2 border-r border-slate-200 text-center font-mono font-black text-emerald-800 bg-emerald-50/60">
                          {formatNum(consolidado?.mediaAnual ?? null, parametro?.quantidadeCasasDecimais ?? 2)}
                        </td>
                        <td className="py-2 px-2 border-r border-slate-200 text-center font-mono font-black text-emerald-900 bg-emerald-50/60">
                          {formatNum(consolidado?.notaFinal ?? null, parametro?.quantidadeCasasDecimais ?? 2)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Origem e atualização dos registros */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-[11px] text-slate-700 space-y-1">
            <p>
              <strong>Origem dos dados:</strong>{' '}
              {origemAluno === 'automatico'
                ? 'nota final oficial consolidada'
                : 'sem nota final consolidada'}
            </p>
            <p>
              <strong>Última atualização:</strong>{' '}
              {atualizadoEmAluno ? new Date(atualizadoEmAluno).toLocaleString('pt-BR') : '—'}
            </p>
            <p>
              <strong>Consolidação gerada em:</strong>{' '}
              {consolidacao ? new Date(consolidacao.geradoEm).toLocaleString('pt-BR') : '—'}
            </p>
            {pendenciasAluno.length > 0 && (
              <div className="text-amber-900 font-semibold">
                <p>Pendências de configuração/dados:</p>
                <ul className="list-disc pl-5">
                  {pendenciasAluno.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {/* BLOCO 4: Optativa */}
      <div className="bg-white rounded-2xl shadow-xs border border-sky-200 p-5 space-y-3">
        <h2 className="text-xs font-extrabold text-sky-950 uppercase tracking-wider">
          Componente Curricular Optativo
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs items-center">
          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-slate-600 font-semibold">
            O contrato atual não possui tabela de componente optativo. Nenhum valor é exibido para não
            apresentar dado fictício.
          </div>

          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex items-center justify-around font-extrabold text-slate-800">
            <span>Nota: <strong className="text-slate-500 font-mono">—</strong></span>
            <span>Frequência: <strong className="text-slate-500 font-mono">—</strong></span>
          </div>
        </div>
      </div>

      {/* Footer Back Button */}
      <div className="flex justify-end pt-2">
        <button
          onClick={onBack}
          className="px-6 py-2.5 text-xs font-extrabold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-full shadow-2xs transition-all cursor-pointer"
        >
          VOLTAR PARA PESQUISA
        </button>
      </div>

    </div>
  );
};
