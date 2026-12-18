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
  CheckCircle2,
  Circle,
  Users,
  CheckCheck,
  CheckSquare,
  Square,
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
  marcarAulasDadas,
  salvarFaltasSimplificadas,
  AulaRegistrada,
  SituacaoAulasDivisao,
} from '../../lib/registroAulasApi';
import { fetchFechamentoAtivo } from '../../lib/fechamentoDivisaoApi';
import { isSupabaseReady } from '../../lib/supabase';
import { enterParaBaixo } from '../../lib/enterParaBaixo';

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

const formatarData = (iso: string | null): string => {
  if (!iso) return 'sem data';
  const [ano, mes, dia] = iso.slice(0, 10).split('-');
  if (!ano || !mes || !dia) return iso;
  return `${dia}/${mes}/${ano}`;
};

/**
 * Painel de Aulas Dadas e Faltas.
 *
 * - Lista as aulas que JÁ existem em `aulas` e permite apenas marcar/desmarcar
 *   a aula como dada (`aulas.status`). Nenhuma aula é criada, duplicada ou
 *   apagada aqui.
 * - As faltas são gravadas em `chamadas` (1 linha por aluno e aula dada) e são
 *   lidas pelo SIDED+ como `presente = false` sem abono.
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

  const [situacao, setSituacao] = useState<SituacaoAulasDivisao | null>(null);
  const [faltas, setFaltas] = useState<MapaFaltas>({});

  const [isLoadingBase, setIsLoadingBase] = useState<boolean>(false);
  const [isLoadingDados, setIsLoadingDados] = useState<boolean>(false);
  const [fechamentoOficial, setFechamentoOficial] = useState<{ fechada: boolean; fechadoEm: string | null }>({
    fechada: false,
    fechadoEm: null,
  });
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [marcandoId, setMarcandoId] = useState<string>('');
  const [selecionadas, setSelecionadas] = useState<string[]>([]);
  const [isMarcandoLote, setIsMarcandoLote] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState<number>(0);

  const turma = turmas.find((t) => t.id === turmaId) || null;
  const divisaoAtual = divisoes.find((d) => d.id === divisaoId) || null;
  const disciplinaAtual = disciplinas.find((d) => d.turmaDisciplinaId === turmaDisciplinaId) || null;
  const divisaoFechada = divisaoAtual
    ? divisaoEstaFechada(divisaoAtual) || fechamentoOficial.fechada
    : false;
  const podeEditar = !!turma && !!disciplinaAtual && !!divisaoAtual && !divisaoFechada;

  const aulas: AulaRegistrada[] = situacao?.aulas ?? [];
  const aulasDadas = situacao?.aulasDadas ?? 0;
  const aulasNaoDadas = aulas.length - aulasDadas;

  const selecionadasValidas = useMemo(
    () => selecionadas.filter((id) => aulas.some((a) => a.id === id)),
    [selecionadas, aulas]
  );
  const todasSelecionadas = aulas.length > 0 && selecionadasValidas.length === aulas.length;
  const selecionadasParaMarcar = selecionadasValidas.filter(
    (id) => !(aulas.find((a) => a.id === id)?.dada ?? false)
  );
  const selecionadasParaDesmarcar = selecionadasValidas.filter(
    (id) => aulas.find((a) => a.id === id)?.dada ?? false
  );

  const userRole = (currentUser?.role || '').toLowerCase();
  const podeSalvar =
    userRole.includes('secretaria') ||
    userRole.includes('diretor') ||
    userRole.includes('admin') ||
    userRole.includes('professor');

  useEffect(() => {
    if (!turmaId && turmas.length > 0) setTurmaId(turmas[0].id);
  }, [turmas, turmaId]);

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
          'A turma não possui disciplinas vinculadas em "turma_disciplinas". Sem esse vínculo não existe aula.'
        );
      }

      setIsLoadingBase(false);
    }

    loadBase();
    return () => {
      active = false;
    };
  }, [turmaId, activeSchool.id]);

  // Fechamento oficial em `trimestres_fechados` para a combinação exata.
  useEffect(() => {
    let active = true;
    if (!turmaDisciplinaId || !divisaoAtual) {
      setFechamentoOficial({ fechada: false, fechadoEm: null });
      return;
    }
    (async () => {
      const res = await fetchFechamentoAtivo(turmaDisciplinaId, Number(divisaoAtual.ordem));
      if (!active) return;
      if (res.error) setError(res.error);
      setFechamentoOficial({ fechada: res.fechada, fechadoEm: res.fechadoEm });
    })();
    return () => {
      active = false;
    };
  }, [turmaDisciplinaId, divisaoAtual?.id, reloadToken]);

  useEffect(() => {
    let active = true;
    if (!turmaDisciplinaId || !divisaoAtual || !isSupabaseReady()) {
      setSituacao(null);
      setFaltas({});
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
      Object.entries(res.data.faltasPorAluno).forEach(([alunoId, qtd]) => {
        mapa[alunoId] = String(qtd);
      });

      setSituacao(res.data);
      setFaltas(mapa);
      setIsLoadingDados(false);
    }

    loadDados();
    return () => {
      active = false;
    };
  }, [turmaDisciplinaId, divisaoAtual?.id, reloadToken]);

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

  const alternarSelecao = (aulaId: string) => {
    setSelecionadas((prev) =>
      prev.includes(aulaId) ? prev.filter((id) => id !== aulaId) : [...prev, aulaId]
    );
  };

  const alternarSelecionarTudo = () => {
    setSelecionadas(todasSelecionadas ? [] : aulas.map((a) => a.id));
  };

  const alunosIds = useMemo(() => alunos.map((a) => a.id), [alunos]);

  const marcarLote = useCallback(
    async (ids: string[], dada: boolean) => {
      if (!podeEditar || ids.length === 0) return;
      setIsMarcandoLote(true);
      const res = await marcarAulasDadas(ids, dada, dada ? alunosIds : []);
      setIsMarcandoLote(false);
      if (!res.success) {
        onShowToast(res.error || 'Falha ao marcar as aulas.', 'warning');
        return;
      }
      onShowToast(
        dada
          ? `${res.atualizadas} aula(s) marcada(s) como dadas. Chamada lançada com presença para ${alunosIds.length} aluno(s).`
          : `${res.atualizadas} aula(s) desmarcada(s).`,
        'success'
      );
      setSelecionadas([]);
      setReloadToken((n) => n + 1);
    },
    [podeEditar, alunosIds, onShowToast]
  );

  const handleMarcar = useCallback(
    async (aula: AulaRegistrada) => {
      if (!podeEditar) return;
      setMarcandoId(aula.id);
      const res = await marcarAulasDadas([aula.id], !aula.dada, aula.dada ? [] : alunosIds);
      setMarcandoId('');
      if (!res.success) {
        onShowToast(res.error || 'Falha ao marcar a aula.', 'warning');
        return;
      }
      onShowToast(
        aula.dada
          ? 'Aula desmarcada (não conta como dada).'
          : `Aula marcada como dada. Chamada lançada com presença para ${alunosIds.length} aluno(s).`,
        'success'
      );
      setSelecionadas((prev) => prev.filter((id) => id !== aula.id));
      setReloadToken((n) => n + 1);
    },
    [podeEditar, alunosIds, onShowToast]
  );

  const handleSalvar = useCallback(async () => {
    setError(null);

    if (!turma || !disciplinaAtual || !divisaoAtual) {
      setError('Selecione turma, disciplina e divisão.');
      return;
    }
    if (divisaoFechada) {
      onShowToast(
        `A divisão "${divisaoAtual.nome}" está fechada${fechamentoOficial.fechadoEm ? ` desde ${new Date(fechamentoOficial.fechadoEm).toLocaleString('pt-BR')}` : ` (situação ${divisaoAtual.situacao || 'não ativa'})`}.`,
        'warning'
      );
      return;
    }
    if (aulasDadas === 0) {
      setError('Não há aula marcada como dada nesta divisão. Marque as aulas antes de lançar faltas.');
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
      if (n > aulasDadas) {
        setError(
          `As faltas de ${aluno.nome_completo} (${n}) não podem passar do total de aulas dadas (${aulasDadas}).`
        );
        return;
      }
      faltasEnviar[aluno.id] = n;
    }

    setIsSaving(true);
    const res = await salvarFaltasSimplificadas({
      turmaDisciplinaId: disciplinaAtual.turmaDisciplinaId,
      divisao: divisaoAtual,
      alunos: alunos.map((a) => a.id),
      faltasPorAluno: faltasEnviar,
    });
    setIsSaving(false);

    if (!res.success) {
      setError(res.error);
      onShowToast(res.error || 'Falha ao gravar as faltas.', 'warning');
      return;
    }

    onShowToast(
      `Faltas gravadas em "chamadas" — ${Object.keys(faltasEnviar).length} aluno(s), ${res.aulasDadas} aula(s) dada(s).`,
      'success'
    );
    setReloadToken((n) => n + 1);
  }, [turma, disciplinaAtual, divisaoAtual, divisaoFechada, fechamentoOficial.fechadoEm, aulasDadas, faltas, alunos, onShowToast]);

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
          <h1 className="text-xl font-black text-sky-950 tracking-tight">Aulas Dadas e Faltas</h1>
          <p className="text-[11px] font-semibold text-slate-500">
            Marque as aulas existentes como dadas e informe só a quantidade de faltas de cada aluno.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSalvar}
          disabled={isSaving || !podeEditar || isLoadingDados || !podeSalvar}
          className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-full text-xs transition-all shadow-md flex items-center gap-2 cursor-pointer uppercase tracking-wider disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>Salvar Faltas</span>
        </button>
      </div>

      {divisaoFechada && (
        <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 text-xs text-amber-950 flex items-start gap-3">
          <Lock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-black uppercase tracking-wider">Divisão fechada</p>
            <p className="font-semibold mt-0.5">
              A divisão "{divisaoAtual?.nome}" está fechada
              {fechamentoOficial.fechada && fechamentoOficial.fechadoEm
                ? ` desde ${new Date(fechamentoOficial.fechadoEm).toLocaleString('pt-BR')}`
                : ` (situação ${divisaoAtual?.situacao || 'não ativa'})`}.
              O painel está bloqueado na tela e também na API. As notas finais continuam sincronizadas pelo SIDED+.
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

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-bold text-sky-900">
          <div className="bg-sky-50 border border-sky-200 rounded-xl p-3">
            Aulas cadastradas: <strong className="font-mono">{aulas.length}</strong>
          </div>
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
            Marcadas como dadas: <strong className="font-mono">{aulasDadas}</strong>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
            Não dadas: <strong className="font-mono">{aulasNaoDadas}</strong>
          </div>
        </div>
      </div>

      {/* Aulas existentes */}
      <div className="bg-white rounded-2xl shadow-xs border border-sky-200 overflow-hidden">
        <div className="p-4 bg-sky-900 text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-sky-200" />
            <h3 className="text-xs font-extrabold uppercase tracking-wider">
              Aulas existentes — {disciplinaAtual ? disciplinaAtual.nome : 'Disciplina'} —{' '}
              {divisaoAtual?.nome ?? 'sem divisão'}
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => marcarLote(selecionadasParaMarcar, true)}
              disabled={!podeEditar || isMarcandoLote || selecionadasParaMarcar.length === 0}
              className="text-[11px] font-extrabold bg-emerald-600 hover:bg-emerald-500 px-3 py-1 rounded-full flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isMarcandoLote ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCheck className="w-3 h-3" />}
              Marcar selecionadas ({selecionadasParaMarcar.length})
            </button>
            <button
              type="button"
              onClick={() => marcarLote(selecionadasParaDesmarcar, false)}
              disabled={!podeEditar || isMarcandoLote || selecionadasParaDesmarcar.length === 0}
              className="text-[11px] font-extrabold bg-white/10 hover:bg-white/20 px-3 py-1 rounded-full flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <RotateCcw className="w-3 h-3" />
              Desmarcar ({selecionadasParaDesmarcar.length})
            </button>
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
        </div>

        {isLoadingBase || isLoadingDados ? (
          <div className="p-12 text-center flex flex-col items-center justify-center space-y-3">
            <Loader2 className="w-8 h-8 text-sky-600 animate-spin" />
            <p className="text-sm font-bold text-sky-900">Carregando aulas...</p>
          </div>
        ) : aulas.length === 0 ? (
          <div className="p-10 text-center text-xs font-semibold text-slate-600 space-y-1">
            <p>Nenhuma aula cadastrada para esta disciplina e divisão.</p>
            <p className="text-slate-500">
              As aulas são criadas em GERAR AULAS (distribuição semanal). Este painel não cria aulas.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[460px]">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-sky-100 text-sky-950 font-extrabold sticky top-0">
                <tr>
                  <th className="py-2.5 px-2 border-b border-r border-sky-300 text-center w-10">
                    <input
                      type="checkbox"
                      checked={todasSelecionadas}
                      onChange={alternarSelecionarTudo}
                      disabled={!podeEditar || aulas.length === 0}
                      aria-label="Selecionar todas as aulas"
                      className="w-4 h-4 accent-sky-700 cursor-pointer align-middle"
                    />
                  </th>
                  <th className="py-2.5 px-3 border-b border-r border-sky-300 min-w-[110px]">Data</th>
                  <th className="py-2.5 px-3 border-b border-r border-sky-300">Status</th>
                  <th className="py-2.5 px-3 border-b border-r border-sky-300 text-center w-40">Situação</th>
                  <th className="py-2.5 px-3 border-b border-sky-300 text-center w-40">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {aulas.map((aula) => (
                  <tr
                    key={aula.id}
                    className={`transition-colors ${
                      selecionadas.includes(aula.id) ? 'bg-sky-50' : 'hover:bg-sky-50/50'
                    }`}
                  >
                    <td className="py-2 px-2 border-r border-slate-200 text-center">
                      <input
                        type="checkbox"
                        checked={selecionadas.includes(aula.id)}
                        onChange={() => alternarSelecao(aula.id)}
                        disabled={!podeEditar}
                        aria-label={`Selecionar aula de ${formatarData(aula.data)}`}
                        className="w-4 h-4 accent-sky-700 cursor-pointer align-middle"
                      />
                    </td>
                    <td className="py-2 px-3 border-r border-slate-200 font-mono font-bold text-slate-800">
                      {formatarData(aula.data)}
                    </td>
                    <td className="py-2 px-3 border-r border-slate-200 font-bold text-slate-600">
                      {aula.status || '—'}
                      {aula.reposicao ? ' (reposição)' : ''}
                    </td>
                    <td className="py-2 px-3 border-r border-slate-200 text-center">
                      {aula.dada ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300">
                          <CheckCircle2 className="w-3 h-3" /> DADA
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-slate-100 text-slate-600 border border-slate-300">
                          <Circle className="w-3 h-3" /> NÃO DADA
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleMarcar(aula)}
                        disabled={!podeEditar || marcandoId === aula.id}
                        className={`px-3 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider border cursor-pointer disabled:opacity-50 ${
                          aula.dada
                            ? 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                            : 'bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700'
                        }`}
                      >
                        {marcandoId === aula.id ? (
                          <Loader2 className="w-3 h-3 animate-spin inline" />
                        ) : aula.dada ? (
                          <span className="inline-flex items-center gap-1">
                            <Square className="w-3 h-3" /> Desmarcar
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <CheckSquare className="w-3 h-3" /> Marcar como dada
                          </span>
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Faltas */}
      <div className="bg-white rounded-2xl shadow-xs border border-sky-200 overflow-hidden">
        <div className="p-4 bg-emerald-800 text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-200" />
            <h3 className="text-xs font-extrabold uppercase tracking-wider">Faltas por aluno</h3>
          </div>
          <span className="text-[11px] font-bold text-emerald-100">
            Aulas dadas: {aulasDadas} | Faltas lançadas: {totalFaltas}
          </span>
        </div>

        {isLoadingBase || isLoadingDados ? (
          <div className="p-10 text-center text-xs font-bold text-sky-900">Carregando...</div>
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
              <tbody onKeyDown={enterParaBaixo} className="divide-y divide-slate-200">
                {alunos.map((aluno) => (
                  <tr key={aluno.id} className="hover:bg-sky-50/50 transition-colors">
                    <td className="py-2.5 px-3 border-r border-slate-200">
                      <div className="text-[11px] font-mono text-sky-800 font-bold">
                        {aluno.codigo_simade || 'SIMADE-N/A'}
                      </div>
                      <div className="text-xs font-black text-slate-900">{aluno.nome_completo}</div>
                    </td>
                    <td className="py-2.5 px-3 border-r border-slate-200 text-center font-mono font-bold text-slate-700">
                      {situacao?.faltasPorAluno[aluno.id] ?? 0}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <input
                        type="number"
                        min={0}
                        max={aulasDadas}
                        step={1}
                        inputMode="numeric"
                        value={faltas[aluno.id] ?? ''}
                        disabled={!podeEditar || isLoadingDados || aulasDadas === 0}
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
          disabled={isSaving || !podeEditar || isLoadingDados || !podeSalvar}
          className="px-8 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-full text-xs transition-all shadow-md flex items-center gap-2 cursor-pointer uppercase tracking-wider disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>SALVAR FALTAS</span>
        </button>
      </div>

      <div className="bg-sky-50 border border-sky-200 rounded-2xl p-4 text-[11px] font-semibold text-sky-900 flex items-start gap-2">
        <Info className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
        <span>
          Ao marcar a aula como dada, a chamada é lançada com presença para todos os alunos. Depois, a
          quantidade de faltas de cada aluno é aplicada em ordem cronológica das aulas da divisão. Tudo
          fica em <code className="font-mono">chamadas</code> (1 linha por aluno e aula). O SIDED+ lê as
          faltas como <code className="font-mono">presente = false</code> sem abono. Nenhuma aula é criada
          aqui.
        </span>
      </div>
    </div>
  );
};
