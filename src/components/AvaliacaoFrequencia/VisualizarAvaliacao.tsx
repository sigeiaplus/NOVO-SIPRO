import React, { useState, useEffect } from 'react';
import { ArrowLeft, BookOpen, User, Layers, Info, Lock, AlertTriangle } from 'lucide-react';
import { Student, SiproUser } from '../../types/student';
import { Disciplina, Turma } from '../../types/avaliacao';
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
import { alunoMatriculaEncerrada, situacaoSL } from '../../lib/resultadosApi';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';
import { formatDateToDisplay } from '../../utils/codeAndDateUtils';

interface VisualizarAvaliacaoProps {
  turma: Turma;
  student?: Student;
  disciplinaSelecionada?: Disciplina;
  currentUser?: SiproUser | null;
  onBack: () => void;
  onEditar?: () => void;
}

export const VisualizarAvaliacao: React.FC<VisualizarAvaliacaoProps> = ({
  turma,
  student,
  disciplinaSelecionada,
  currentUser,
  onBack,
  onEditar,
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
  const [isLoadingGrid, setIsLoadingGrid] = useState<boolean>(true);
  const [apiError, setApiError] = useState<string | null>(null);

  // --- CONSOLIDAÇÃO OFICIAL (média anual / nota final / origem) ---
  const [consolidacao, setConsolidacao] = useState<ConsolidacaoAcademica | null>(null);
  const [consolidacaoError, setConsolidacaoError] = useState<string | null>(null);
  const [isLoadingConsolidacao, setIsLoadingConsolidacao] = useState<boolean>(!!disciplinaSelecionada);

  const divisaoAtual = divisoes.find((d) => d.id === selectedDivisaoId) || null;

  useEffect(() => {
    let active = true;
    async function loadParametro() {
      if (!isSupabaseReady()) {
        setParametroError('Sistema indisponível no momento. Tente novamente.');
        setIsLoadingGrid(false);
        return;
      }
      const res = await fetchParametroAcademico(turma.escolaId, turma.id);
      if (!active) return;
      if (res.error || !res.parametro) {
        setParametro(null);
        setDivisoes([]);
        setParametroError(res.error);
        setIsLoadingGrid(false);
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
      if (viewMode !== 'TRANSPOSTO' && !disciplinaSelecionada) return;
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
  }, [viewMode, turma.id, turma.escolaId, disciplinaSelecionada?.id]);

  const displayStudents = student ? dbStudents.filter((s) => s.id === student.id) : dbStudents;
  const normNome = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const disciplinasVisiveis = disciplinaSelecionada
    ? dbDisciplinas.filter((d) => d.id === disciplinaSelecionada.id || d.turmaDisciplinaId === disciplinaSelecionada.id || normNome(d.nome) === normNome(disciplinaSelecionada.nome))
    : dbDisciplinas;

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

  if (isLoadingGrid && dbStudents.length === 0) {
    return <CarregandoPadrao tela="notas e frequência" className="my-6" />;
  }

  return (
    <div className="space-y-6">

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
            <span>Visualizar Avaliação/Frequência{disciplinaSelecionada ? ` — ${disciplinaSelecionada.nome}` : ''}</span>
            <span className="text-xs font-extrabold bg-sky-100 text-sky-900 border border-sky-300 px-2.5 py-0.5 rounded-full uppercase">
              Somente Leitura
            </span>
          </h1>
        </div>

        {onEditar && (
          <button type="button" onClick={onEditar}
            className="px-4 py-2 bg-[#12a437] hover:bg-[#0e8a2e] text-white text-xs font-extrabold rounded-full cursor-pointer">
            Editar notas e faltas
          </button>
        )}
        {!disciplinaSelecionada && (<div className="flex items-center space-x-2 bg-sky-50 p-1 rounded-xl border border-sky-200 text-xs">
          <span className="font-bold text-sky-900 px-2">Visão:</span>
          <button
            onClick={() => setViewMode('MATRIZ')}
            className={`px-3 py-1.5 rounded-lg font-extrabold cursor-pointer transition-all ${
              viewMode === 'MATRIZ' ? 'bg-sky-600 text-white shadow-2xs' : 'text-sky-800 hover:bg-sky-100'
            }`}
          >
            Turma em cards
          </button>
          <button
            onClick={() => setViewMode('TRANSPOSTO')}
            className={`px-3 py-1.5 rounded-lg font-extrabold cursor-pointer transition-all ${
              viewMode === 'TRANSPOSTO' ? 'bg-sky-600 text-white shadow-2xs' : 'text-sky-800 hover:bg-sky-100'
            }`}
          >
            Aluno x Divisões
          </button>
        </div>)}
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

      {/* BLOCO 2: Divisão da Turma (por disciplina nao ha selecao: planilha direta) */}
      {!disciplinaSelecionada && (<div className="space-y-4">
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
                    Vigência: {formatDateToDisplay(divisaoAtual.dataInicio) || '—'} a {formatDateToDisplay(divisaoAtual.dataFim) || '—'}
                  </p>
                </div>
              ) : (
                <p className="text-xs font-bold text-sky-800 mt-0.5">Nenhuma divisão ativa configurada</p>
              )}
            </div>
          </div>
        </div>
      </div>)}

      {apiError && (
        <div className="bg-rose-50 border border-rose-300 rounded-2xl p-4 text-xs text-rose-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span className="font-semibold">{apiError}</span>
        </div>
      )}

      {/* BLOCO 3: Grid Principal */}
      {disciplinaSelecionada && (isLoadingGrid || isLoadingConsolidacao) ? (
        <CarregandoPadrao tela="notas e frequência" className="my-6" />
      ) : disciplinaSelecionada ? (
        /* Por disciplina: ARTES direto na planilha ALUNO(A) | 1 DIVISAO | 2 DIVISAO... */
        <div className="bg-white rounded-2xl shadow-xs border border-sky-200 overflow-hidden">
          <div className="p-4 bg-[#0c326f] text-white flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider">{disciplinaSelecionada.nome}</h3>
              <p className="text-[11px] text-sky-200">Professor(a): {disciplinasVisiveis[0]?.professorNome || disciplinaSelecionada.professorNome || 'sem professor(a) vinculado(a)'} • {displayStudents.length} aluno(s)</p>
            </div>
            <span className="flex items-center gap-1 text-[11px]"><span className="w-2.5 h-2.5 rounded-full bg-[#12a437]"></span> L = Enturmado Ativo</span>
          </div>
          {consolidacaoError && (
            <div className="m-4 bg-rose-50 border border-rose-300 rounded-xl p-3 text-xs text-rose-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span className="font-semibold">{consolidacaoError}</span>
            </div>
          )}
          {displayStudents.length === 0 ? (
            <p className="py-8 text-center text-slate-500 text-sm">Não há alunos enturmados nesta turma.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-sky-100 text-sky-950">
                    <th rowSpan={2} className="px-3 py-2 border border-sky-200 sticky left-0 bg-sky-100 min-w-[180px]">Aluno(a)</th>
                    <th rowSpan={2} className="px-2 py-2 border border-sky-200 text-center">Sit. L</th>
                    <th rowSpan={2} className="px-2 py-2 border border-sky-200 text-center">SL</th>
                    {[...(consolidacao?.parametro.divisoes ?? divisoes)].sort((a, b) => a.ordem - b.ordem).map((div) => (
                      <th key={div.id} colSpan={3} className="px-2 py-2 border border-sky-200 text-center">{div.nome}{div.recuperacaoFinal ? ' (recuperação)' : ''}</th>
                    ))}
                  </tr>
                  <tr className="bg-sky-50 text-sky-900">
                    {[...(consolidacao?.parametro.divisoes ?? divisoes)].sort((a, b) => a.ordem - b.ordem).flatMap((div) => ['D', 'Nota', 'Falta'].map((rotulo) => (
                      <th key={`${div.id}-${rotulo}`} className="px-2 py-1.5 border border-sky-200 text-center">{rotulo}</th>
                    )))}
                  </tr>
                </thead>
                <tbody>
                  {displayStudents.map((st) => {
                    const cons = consolidacao?.disciplinas.find((d) => d.alunoId === st.id && (d.turmaDisciplinaId === disciplinasVisiveis[0]?.turmaDisciplinaId || normNome(d.disciplinaNome) === normNome(disciplinaSelecionada.nome)));
                    return (
                    <tr key={st.id} className={alunoMatriculaEncerrada(st) ? 'bg-slate-100 text-slate-500' : 'hover:bg-sky-50/50'}>
                      <td className="px-3 py-2 border border-slate-200 sticky left-0 bg-white">
                        <span className="font-mono text-[11px] text-sky-800 font-bold">{st.codigo_simade || '-'}</span>{' '}
                        <span className="font-black text-slate-900">{st.nome_completo}</span>
                        <span className="block text-[10px] text-slate-400">INEP: {st.codigo_inep || '-'}</span>
                      </td>
                      <td className="px-2 py-2 border border-slate-200 text-center"><span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">L</span></td>
                      <td className="px-2 py-2 border border-slate-200 text-center font-bold">{situacaoSL({ situacao: st.situacao_final }) === 'ENCERRADA'
                        ? <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-200 text-slate-600">Matrícula encerrada</span> : 'ATIVA'}</td>
                      {[...(consolidacao?.parametro.divisoes ?? divisoes)].sort((a, b) => a.ordem - b.ordem).flatMap((div) => {
                        const d = cons?.divisoes.find((x) => x.divisaoId === div.id);
                        const cls = 'px-2 py-2 border border-slate-200 text-center font-mono font-bold';
                        return [
                          <td key={`${div.id}-d`} className={cls}>{d?.notaTotal == null ? '-' : d.notaTotal >= div.valorDivisao * 0.6 ? 'APV' : 'REC'}</td>,
                          <td key={`${div.id}-n`} className={cls}>{formatNum(d?.notaTotal ?? null)}</td>,
                          <td key={`${div.id}-f`} className={cls}>{d?.faltas === null || d?.faltas === undefined ? '-' : d.faltas}</td>,
                        ];
                      })}
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : isLoadingGrid ? (
        <CarregandoPadrao tela="notas e frequência" className="my-6" />
      ) : viewMode === 'MATRIZ' ? (
        /* Planilha: aluno, SL e por disciplina D | Nota | Falta */
        <div className="bg-white rounded-2xl shadow-xs border border-sky-200 overflow-hidden">
          <div className="p-4 bg-[#0c326f] text-white flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider">
                Alunos enturmados — {divisaoAtual?.nome ?? 'sem divisão'}{disciplinaSelecionada ? ` · ${disciplinaSelecionada.nome}` : ''}
              </h3>
              <p className="text-[11px] text-sky-200">Total de alunos na turma: <span className="font-extrabold text-white">{displayStudents.length}</span></p>
            </div>
            <span className="flex items-center gap-1 text-[11px]"><span className="w-2.5 h-2.5 rounded-full bg-[#12a437]"></span> L = Enturmado Ativo</span>
          </div>
          {displayStudents.length === 0 ? (
            <p className="py-8 text-center text-slate-500 text-sm">Não há alunos enturmados nesta turma.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-sky-100 text-sky-950">
                    <th rowSpan={2} className="px-3 py-2 border border-sky-200 sticky left-0 bg-sky-100 min-w-[180px]">Aluno</th>
                    <th rowSpan={2} className="px-2 py-2 border border-sky-200 text-center">Sit. L</th>
                    <th rowSpan={2} className="px-2 py-2 border border-sky-200 text-center">SL</th>
                    {disciplinasVisiveis.map((disc) => (
                      <th key={disc.turmaDisciplinaId} colSpan={3} className="px-2 py-2 border border-sky-200 text-center">
                        {disc.nome}
                        <span className="block text-[10px] font-semibold text-slate-500">Professor(a): {disc.professorNome || 'sem professor(a) vinculado(a)'}</span>
                      </th>
                    ))}
                  </tr>
                  <tr className="bg-sky-50 text-sky-900">
                    {disciplinasVisiveis.flatMap((disc) => ['D', 'Nota', 'Falta'].map((rotulo) => (
                      <th key={`${disc.turmaDisciplinaId}-${rotulo}`} className="px-2 py-1.5 border border-sky-200 text-center">{rotulo}</th>
                    )))}
                  </tr>
                </thead>
                <tbody>
                  {displayStudents.map((st) => (
                    <tr key={st.id} className={alunoMatriculaEncerrada(st) ? 'bg-slate-100 text-slate-500' : 'hover:bg-sky-50/50'}>
                      <td className="px-3 py-2 border border-slate-200 sticky left-0 bg-white">
                        <span className="font-mono text-[11px] text-sky-800 font-bold">{st.codigo_simade || '-'}</span>{' '}
                        <span className="font-black text-slate-900">{st.nome_completo}</span>
                        <span className="block text-[10px] text-slate-400">INEP: {st.codigo_inep || '-'}</span>
                      </td>
                      <td className="px-2 py-2 border border-slate-200 text-center"><span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">L</span></td>
                      <td className="px-2 py-2 border border-slate-200 text-center font-bold">{situacaoSL({ situacao: st.situacao_final }) === 'ENCERRADA'
                        ? <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-200 text-slate-600">Matrícula encerrada</span> : 'ATIVA'}</td>
                      {disciplinasVisiveis.flatMap((disc) => {
                        const total = getTotal(st.id, disc.turmaDisciplinaId);
                        const falta = getFalta(st.id, disc.turmaDisciplinaId);
                        const isSecretaria = total?.origem === 'manual_secretaria';
                        const d = total?.total == null || !divisaoAtual ? '-' : total.total >= divisaoAtual.valorDivisao * 0.6 ? 'APV' : 'REC';
                        const cls = `px-2 py-2 border border-slate-200 text-center font-mono font-bold${isSecretaria ? ' bg-amber-50' : ''}`;
                        return [
                          <td key={`${disc.turmaDisciplinaId}-d`} className={cls} title={isSecretaria ? 'Total definido pela Secretaria' : undefined}>{d}</td>,
                          <td key={`${disc.turmaDisciplinaId}-n`} className={cls}>{formatNum(total?.total ?? null)}</td>,
                          <td key={`${disc.turmaDisciplinaId}-f`} className={cls}>{falta === null ? '-' : falta}</td>,
                        ];
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        /* Aluno x divisões em planilha */
        <div className="bg-white rounded-2xl shadow-xs border border-sky-200 p-5 space-y-4">
          <div className="p-3 bg-[#0c326f] text-white rounded-xl flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center space-x-2">
              <User className="w-4 h-4 text-sky-200" />
              <span className="font-extrabold text-xs">
                Aluno: {displayStudents[0]?.codigo_simade || '-'} - {displayStudents[0]?.nome_completo || '-'}
              </span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">L</span>
            </div>
            <span className="text-[11px] text-sky-200 font-mono">INEP: {displayStudents[0]?.codigo_inep || '-'}</span>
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
            <CarregandoPadrao tela="médias e frequência" className="my-6" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-sky-100 text-sky-950">
                    <th rowSpan={2} className="px-3 py-2 border border-sky-200">Disciplina</th>
                    <th rowSpan={2} className="px-2 py-2 border border-sky-200 text-center">SL</th>
                    {(consolidacao?.parametro.divisoes ?? divisoes).map((div) => (
                      <th key={div.id} colSpan={3} className="px-2 py-2 border border-sky-200 text-center">{div.nome}</th>
                    ))}
                    <th colSpan={2} className="px-2 py-2 border border-sky-200 text-center">Consolidação</th>
                  </tr>
                  <tr className="bg-sky-50 text-sky-900">
                    {(consolidacao?.parametro.divisoes ?? divisoes).flatMap((div) => ['D', 'Nota', 'Falta'].map((rotulo) => (
                      <th key={`${div.id}-${rotulo}`} className="px-2 py-1.5 border border-sky-200 text-center">{rotulo}</th>
                    )))}
                    <th className="px-2 py-1.5 border border-sky-200 text-center">Média anual</th>
                    <th className="px-2 py-1.5 border border-sky-200 text-center">Nota final</th>
                  </tr>
                </thead>
                <tbody>
                  {disciplinasVisiveis.map((disc) => {
                    const consolidado = alunoConsolidado.find((d) => d.turmaDisciplinaId === disc.turmaDisciplinaId);
                    const aluno = displayStudents[0];
                    return (
                      <tr key={disc.turmaDisciplinaId} className="hover:bg-sky-50/50">
                        <td className="px-3 py-2 border border-slate-200">
                          <span className="font-black text-[#0c326f]">{disc.nome}</span>
                          <span className="block text-[10px] font-semibold text-slate-500">Professor(a): {disc.professorNome || 'sem professor(a) vinculado(a)'}</span>
                        </td>
                        <td className="px-2 py-2 border border-slate-200 text-center font-bold">{aluno && situacaoSL({ situacao: aluno.situacao_final }) === 'ENCERRADA'
                          ? <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-200 text-slate-600">Matrícula encerrada</span> : 'ATIVA'}</td>
                        {(consolidacao?.parametro.divisoes ?? divisoes).flatMap((div) => {
                          const d = consolidado?.divisoes.find((x) => x.divisaoId === div.id);
                          const cls = 'px-2 py-2 border border-slate-200 text-center font-mono font-bold';
                          return [
                            <td key={`${div.id}-d`} className={cls}>{d?.notaTotal == null ? '-' : d.notaTotal >= div.valorDivisao * 0.6 ? 'APV' : 'REC'}</td>,
                            <td key={`${div.id}-n`} className={cls}>{formatNum(d?.notaTotal ?? null)}</td>,
                            <td key={`${div.id}-f`} className={cls}>{d?.faltas === null || d?.faltas === undefined ? '-' : d.faltas}</td>,
                          ];
                        })}
                        <td className="px-2 py-2 border border-slate-200 text-center font-mono font-bold bg-emerald-50/70">{formatNum(consolidado?.mediaAnual ?? null, parametro?.quantidadeCasasDecimais ?? 2)}</td>
                        <td className="px-2 py-2 border border-slate-200 text-center font-mono font-bold bg-emerald-50/70">{formatNum(consolidado?.notaFinal ?? null, parametro?.quantidadeCasasDecimais ?? 2)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-[11px] text-slate-700 space-y-1">
            <p>
              <strong>Origem dos dados:</strong>{' '}
              {origemAluno === 'automatico' ? 'nota final oficial consolidada' : 'sem nota final consolidada'}
            </p>
            <p>
              <strong>Última atualização:</strong>{' '}
              {atualizadoEmAluno ? new Date(atualizadoEmAluno).toLocaleString('pt-BR') : '-'}
            </p>
            <p>
              <strong>Consolidação gerada em:</strong>{' '}
              {consolidacao ? new Date(consolidacao.geradoEm).toLocaleString('pt-BR') : '-'}
            </p>
            {pendenciasAluno.length > 0 && (
              <div className="text-amber-900 font-semibold">
                <p>Pendências de configuração/dados:</p>
                <ul className="list-disc pl-5">
                  {pendenciasAluno.map((p) => <li key={p}>{p}</li>)}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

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
