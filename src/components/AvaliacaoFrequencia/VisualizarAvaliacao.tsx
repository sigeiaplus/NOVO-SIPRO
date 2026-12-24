import React, { useState, useEffect } from 'react';
import { ArrowLeft, BookOpen, Layers, Info, AlertTriangle } from 'lucide-react';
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
import { alunoMatriculaEncerrada, rotuloD, rotuloDAnoTodo, tituloRotuloD, classeRotuloD, notaAbaixoMedia, faltaAcimaLimite } from '../../lib/resultadosApi';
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
  }, [turma.id, turma.escolaId, disciplinaSelecionada?.id]);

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
            <span className="flex items-center gap-1 text-[11px]"><span className="w-2.5 h-2.5 rounded-full bg-[#12a437]"></span> A = Ativa · E = Encerrada</span>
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
            <div className="overflow-x-auto sirede-lista-planilha-wrap">
              <table className="sirede-lista-planilha text-left text-xs">
                <thead>
                  <tr className="bg-sky-100 text-sky-950">
                    <th rowSpan={2} className="px-3 py-2 border border-sky-200 sticky left-0 bg-sky-100 min-w-[180px]">Aluno(a)</th>
                    <th rowSpan={2} className="px-2 py-2 border border-sky-200 text-center">Sit. L</th>
                    {[...(consolidacao?.parametro.divisoes ?? divisoes)].sort((a, b) => a.ordem - b.ordem).map((div) => (
                      <th key={div.id} colSpan={3} className="px-2 py-2 border border-sky-200 text-center">{div.nome}{div.recuperacaoFinal ? ' (recuperação)' : ''}</th>
                    ))}
                    <th rowSpan={2} className="px-2 py-2 border border-sky-200 text-center bg-sky-100" title="Nota final do ano inteiro">TOTAL</th>
                  </tr>
                  <tr className="bg-sky-50 text-sky-900">
                    {[...(consolidacao?.parametro.divisoes ?? divisoes)].sort((a, b) => a.ordem - b.ordem).flatMap((div) => ['SF', 'Nota', 'Falta'].map((rotulo) => (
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
                        <span className="text-[11px] text-sky-800 font-bold sirede-numero">{st.codigo_simade || '-'}</span>{' '}
                        <span className="font-black text-slate-900">{st.nome_completo}</span>
                        <span className="block text-[10px] text-slate-400">INEP: {st.codigo_inep || '-'}</span>
                      </td>
                      <td className="px-2 py-2 border border-slate-200 text-center">{alunoMatriculaEncerrada(st)
                        ? <span title="Matrícula encerrada" className="px-2 py-0.5 rounded text-[11px] font-black bg-slate-300 text-slate-700">E</span>
                        : <span title="Ativa" className="px-2 py-0.5 rounded text-[11px] font-black bg-emerald-100 text-emerald-800">A</span>}</td>
                      {[...(consolidacao?.parametro.divisoes ?? divisoes)].sort((a, b) => a.ordem - b.ordem).flatMap((div) => {
                        const d = cons?.divisoes.find((x) => x.divisaoId === div.id);
                        const cls = 'px-2 py-2 border border-slate-200 text-center sirede-numero';
                        // Coluna da recuperação final: D do ano todo nesta matéria.
                        const divisoesCons = cons?.divisoes ?? [];
                        const regulares = divisoesCons.filter((x) => !(consolidacao?.parametro.divisoes.find((pd) => pd.id === x.divisaoId)?.recuperacaoFinal));
                        const rot = div.recuperacaoFinal
                          ? rotuloDAnoTodo({
                              somaOriginal: regulares.length > 0 && regulares.every((x) => x.notaTotal !== null)
                                ? regulares.reduce((acc, x) => acc + (x.notaTotal ?? 0), 0)
                                : cons?.mediaAnual,
                              notaRecuperacao: d?.notaTotal,
                              mediaAnual: regulares.reduce((acc, x) => acc + x.valorDivisao, 0) * 0.6 || null,
                              faltasAno: regulares.reduce((acc, x) => acc + (x.faltas ?? 0), 0),
                              aulasDadasAno: regulares.reduce((acc, x) => acc + (x.aulasDadas ?? 0), 0),
                            })
                          : rotuloD({ nota: d?.notaTotal, media: div.valorDivisao * 0.6, faltas: d?.faltas, aulasDadas: d?.aulasDadas, recuperacaoFinal: div.recuperacaoFinal });
                        return [
                          <td key={`${div.id}-d`} className={cls}><span className={classeRotuloD[rot]} title={tituloRotuloD[rot]}>{rot}</span></td>,
                          <td key={`${div.id}-n`} className={`${cls}${notaAbaixoMedia(d?.notaTotal, div.valorDivisao * 0.6) ? ' sirede-numero-vermelho' : ''}`}>{formatNum(d?.notaTotal ?? null)}</td>,
                          <td key={`${div.id}-f`} className={cls}>{d?.faltas === null || d?.faltas === undefined ? '-' : d.faltas}</td>,
                        ];
                      })}
                      <td className="px-2 py-2 border border-slate-200 text-center sirede-numero font-extrabold bg-sky-50" title="Nota final do ano inteiro">{formatNum(cons?.notaFinal ?? cons?.mediaAnual ?? null)}</td>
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
      ) : (
        /* Planilha: aluno, Sit. L e por disciplina SF | Nota | Falta | TOTAL.
           SF vale só para a divisão selecionada; TOTAL é o ano inteiro. */
        <div className="bg-white rounded-2xl shadow-xs border border-sky-200 overflow-hidden">
          <div className="p-4 bg-[#0c326f] text-white flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider">
                Alunos enturmados — {divisaoAtual?.nome ?? 'sem divisão'}{disciplinaSelecionada ? ` · ${disciplinaSelecionada.nome}` : ''}
              </h3>
              <p className="text-[11px] text-sky-200">Total de alunos na turma: <span className="font-extrabold text-white">{displayStudents.length}</span></p>
            </div>
            <span className="flex items-center gap-1 text-[11px]"><span className="w-2.5 h-2.5 rounded-full bg-[#12a437]"></span> A = Ativa · E = Encerrada</span>
          </div>
          {displayStudents.length === 0 ? (
            <p className="py-8 text-center text-slate-500 text-sm">Não há alunos enturmados nesta turma.</p>
          ) : (
            <div className="overflow-x-auto sirede-lista-planilha-wrap">
              <table className="sirede-lista-planilha text-left text-xs">
                <thead>
                  <tr className="bg-sky-100 text-sky-950">
                    <th rowSpan={2} className="px-3 py-2 border border-sky-200 sticky left-0 bg-sky-100 min-w-[180px]">Aluno</th>
                    <th rowSpan={2} className="px-2 py-2 border border-sky-200 text-center">Sit. L</th>
                    {disciplinasVisiveis.map((disc) => (
                      <th key={disc.turmaDisciplinaId} colSpan={4} className="px-2 py-2 border border-sky-200 text-center">
                        {disc.nome}
                        <span className="block text-[10px] font-semibold text-slate-500">Professor(a): {disc.professorNome || 'sem professor(a) vinculado(a)'}</span>
                        <span className="block text-[10px] font-semibold text-slate-400">Aulas Previstas {dbAulasInfo.aulasPrevistasMap[disc.turmaDisciplinaId] ?? 0} · Aulas Dadas {dbAulasInfo.aulasDadasMap[disc.turmaDisciplinaId] ?? 0}</span>
                      </th>
                    ))}
                  </tr>
                  <tr className="bg-sky-50 text-sky-900">
                    {disciplinasVisiveis.flatMap((disc) => ['SF', 'Nota', 'Falta', 'TOTAL'].map((rotulo) => (
                      <th key={`${disc.turmaDisciplinaId}-${rotulo}`} className="px-2 py-1.5 border border-sky-200 text-center">{rotulo}</th>
                    )))}
                  </tr>
                </thead>
                <tbody>
                  {displayStudents.map((st) => (
                    <tr key={st.id} className={alunoMatriculaEncerrada(st) ? 'bg-slate-100 text-slate-500' : 'hover:bg-sky-50/50'}>
                      <td className="px-3 py-2 border border-slate-200 sticky left-0 bg-white">
                        <span className="text-[11px] text-sky-800 font-bold sirede-numero">{st.codigo_simade || '-'}</span>{' '}
                        <span className="font-black text-slate-900">{st.nome_completo}</span>
                        <span className="block text-[10px] text-slate-400">INEP: {st.codigo_inep || '-'}</span>
                      </td>
                      <td className="px-2 py-2 border border-slate-200 text-center">{alunoMatriculaEncerrada(st)
                        ? <span title="Matrícula encerrada" className="px-2 py-0.5 rounded text-[11px] font-black bg-slate-300 text-slate-700">E</span>
                        : <span title="Ativa" className="px-2 py-0.5 rounded text-[11px] font-black bg-emerald-100 text-emerald-800">A</span>}</td>
                      {disciplinasVisiveis.flatMap((disc) => {
                        const total = getTotal(st.id, disc.turmaDisciplinaId);
                        const falta = getFalta(st.id, disc.turmaDisciplinaId);
                        const isSecretaria = total?.origem === 'manual_secretaria';
                        const dadasDisc = dbAulasInfo.aulasDadasMap[disc.turmaDisciplinaId] ?? 0;
                        // Recuperação final selecionada: D do ano todo por matéria.
                        const consDisc = divisaoAtual?.recuperacaoFinal
                          ? consolidacao?.disciplinas.find((x) => x.alunoId === st.id && x.turmaDisciplinaId === disc.turmaDisciplinaId)
                          : null;
                        const regularesDisc = (consDisc?.divisoes ?? []).filter((x) => !(consolidacao?.parametro.divisoes.find((pd) => pd.id === x.divisaoId)?.recuperacaoFinal));
                        const d = divisaoAtual?.recuperacaoFinal
                          ? rotuloDAnoTodo({
                              somaOriginal: regularesDisc.length > 0 && regularesDisc.every((x) => x.notaTotal !== null)
                                ? regularesDisc.reduce((acc, x) => acc + (x.notaTotal ?? 0), 0)
                                : consDisc?.mediaAnual,
                              notaRecuperacao: total?.total,
                              mediaAnual: regularesDisc.reduce((acc, x) => acc + x.valorDivisao, 0) * 0.6 || null,
                              faltasAno: regularesDisc.reduce((acc, x) => acc + (x.faltas ?? 0), 0),
                              aulasDadasAno: regularesDisc.reduce((acc, x) => acc + (x.aulasDadas ?? 0), 0),
                            })
                          : rotuloD({ nota: total?.total, media: divisaoAtual ? divisaoAtual.valorDivisao * 0.6 : null, faltas: falta, aulasDadas: dadasDisc, recuperacaoFinal: divisaoAtual?.recuperacaoFinal });
                        const cls = `px-2 py-2 border border-slate-200 text-center sirede-numero${isSecretaria ? ' bg-amber-50' : ''}`;
                        const consTotal = consolidacao?.disciplinas.find((x) => x.alunoId === st.id && x.turmaDisciplinaId === disc.turmaDisciplinaId);
                        const totalAno = consTotal?.notaFinal ?? consTotal?.mediaAnual ?? null;
                        return [
                          <td key={`${disc.turmaDisciplinaId}-d`} className={cls} title={isSecretaria ? 'Total definido pela Secretaria' : undefined}><span className={classeRotuloD[d]} title={tituloRotuloD[d]}>{d}</span></td>,
                          <td key={`${disc.turmaDisciplinaId}-n`} className={`${cls}${notaAbaixoMedia(total?.total, divisaoAtual ? divisaoAtual.valorDivisao * 0.6 : null) ? ' sirede-numero-vermelho' : ''}`}>{formatNum(total?.total ?? null)}</td>,
                          <td key={`${disc.turmaDisciplinaId}-f`} className={`${cls}${faltaAcimaLimite(falta, dadasDisc) ? ' sirede-numero-vermelho' : ''}`}>{falta === null ? '-' : falta}</td>,
                          <td key={`${disc.turmaDisciplinaId}-total`} className={`${cls} font-extrabold bg-sky-50`} title="Nota final do ano inteiro">{formatNum(totalAno)}</td>,
                        ];
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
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
