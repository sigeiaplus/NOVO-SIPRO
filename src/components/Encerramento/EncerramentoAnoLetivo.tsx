import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock,
  FileWarning,
  Info,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  Users,
  XCircle,
} from 'lucide-react';
import { School, SiproUser } from '../../types/student';
import {
  AnaliseAluno,
  AnaliseTurmaEncerramento,
  EncerramentoRegistro,
  SQL_ENCERRAMENTO_ARQUIVO,
  TurmaAtivaEncerramento,
  analisarTurmaEncerramento,
  encerrarAlunos,
  fetchEncerramentosEscola,
  fetchTurmasAtivasEncerramento,
} from '../../lib/encerramentoAnoLetivoApi';
import { validarEncerramento, type PendenciaEncerramento } from '../../lib/encerramentoValidacaoApi';
import { fetchRecuperacoes, recuperacoesPendentes } from '../../lib/recuperacoesApi';

interface EncerramentoAnoLetivoProps {
  activeSchool: School;
  currentUser: SiproUser | null;
  onShowToast: (message: string, type?: 'success' | 'info' | 'warning') => void;
}

function formatarNota(valor: number | null | undefined): string {
  if (valor === null || valor === undefined) return '—';
  return Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function formatarDataHora(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR');
}

function badgeSituacao(situacao: 'Aprovado' | 'Reprovado' | 'Reclassificação' | null) {
  if (!situacao) return null;
  if (situacao === 'Reclassificação') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-extrabold border bg-amber-50 text-amber-800 border-amber-300">
        <AlertTriangle className="w-3.5 h-3.5" />
        Reclassificação
      </span>
    );
  }
  const aprovado = situacao === 'Aprovado';
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-extrabold border ${
        aprovado
          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
          : 'bg-rose-50 text-rose-800 border-rose-200'
      }`}
    >
      {aprovado ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
      {situacao}
    </span>
  );
}

export const EncerramentoAnoLetivo: React.FC<EncerramentoAnoLetivoProps> = ({
  activeSchool,
  currentUser,
  onShowToast,
}) => {
  const escolaId = activeSchool?.id ?? '';

  const [turmas, setTurmas] = useState<TurmaAtivaEncerramento[]>([]);
  const [loadingTurmas, setLoadingTurmas] = useState<boolean>(false);
  const [erroTurmas, setErroTurmas] = useState<string | null>(null);

  const [turmaSelecionada, setTurmaSelecionada] = useState<TurmaAtivaEncerramento | null>(null);
  const [analise, setAnalise] = useState<AnaliseTurmaEncerramento | null>(null);
  const [loadingAnalise, setLoadingAnalise] = useState<boolean>(false);
  const [erroAnalise, setErroAnalise] = useState<string | null>(null);

  const [encerramentos, setEncerramentos] = useState<EncerramentoRegistro[]>([]);
  const [tabelaExiste, setTabelaExiste] = useState<boolean>(true);
  const [erroEncerramentos, setErroEncerramentos] = useState<string | null>(null);

  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [justificativa, setJustificativa] = useState<string>('');
  const [expandidos, setExpandidos] = useState<Set<string>>(new Set());
  const [expandidosRegistros, setExpandidosRegistros] = useState<Set<string>>(new Set());
  const [mostrarConfirmacao, setMostrarConfirmacao] = useState<boolean>(false);
  const [salvando, setSalvando] = useState<boolean>(false);
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const [pendenciasValidacao, setPendenciasValidacao] = useState<PendenciaEncerramento[]>([]);

  useEffect(() => {
    if (!mostrarConfirmacao) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !salvando) setMostrarConfirmacao(false);
    };
    document.addEventListener('keydown', aoTeclar);
    const overflowAnterior = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', aoTeclar);
      document.body.style.overflow = overflowAnterior;
    };
  }, [mostrarConfirmacao, salvando]);

  const carregarEncerramentos = useCallback(async () => {
    if (!escolaId) return;
    const res = await fetchEncerramentosEscola(escolaId);
    setEncerramentos(res.data);
    setTabelaExiste(res.tableExists);
    setErroEncerramentos(res.error);
  }, [escolaId]);

  const carregarTurmas = useCallback(async () => {
    if (!escolaId) return;
    setLoadingTurmas(true);
    setErroTurmas(null);
    const res = await fetchTurmasAtivasEncerramento(escolaId);
    setTurmas(res.data);
    setErroTurmas(res.error);
    setLoadingTurmas(false);
  }, [escolaId]);

  useEffect(() => {
    setTurmaSelecionada(null);
    setAnalise(null);
    setSelecionados(new Set());
    setJustificativa('');
    setErroAcao(null);
    carregarTurmas();
    carregarEncerramentos();
  }, [escolaId, carregarTurmas, carregarEncerramentos]);

  const analisarTurma = useCallback(
    async (turma: TurmaAtivaEncerramento) => {
      setLoadingAnalise(true);
      setErroAnalise(null);
      setAnalise(null);
      setSelecionados(new Set());
      setErroAcao(null);
      const res = await analisarTurmaEncerramento(turma.id, escolaId);
      setLoadingAnalise(false);
      if (res.error || !res.data) {
        setErroAnalise(res.error || 'Não foi possível analisar a turma.');
        return;
      }
      setAnalise(res.data);
    },
    [escolaId]
  );

  const abrirTurma = (turma: TurmaAtivaEncerramento) => {
    setTurmaSelecionada(turma);
    setExpandidos(new Set());
    setJustificativa('');
    analisarTurma(turma);
  };

  const voltarParaTurmas = () => {
    setTurmaSelecionada(null);
    setAnalise(null);
    setErroAnalise(null);
    setSelecionados(new Set());
    setJustificativa('');
    setErroAcao(null);
    carregarEncerramentos();
  };

  const encerradosPorAluno = useMemo(() => {
    const map = new Map<string, EncerramentoRegistro>();
    if (!turmaSelecionada) return map;
    encerramentos
      .filter(
        (e) =>
          e.turmaId === turmaSelecionada.id &&
          e.periodoLetivoId === turmaSelecionada.periodoLetivoId
      )
      .forEach((e) => map.set(e.alunoId, e));
    return map;
  }, [encerramentos, turmaSelecionada]);

  const encerramentosDaTurma = useMemo(() => {
    if (!turmaSelecionada) return [];
    return encerramentos.filter(
      (e) =>
        e.turmaId === turmaSelecionada.id &&
        e.periodoLetivoId === turmaSelecionada.periodoLetivoId
    );
  }, [encerramentos, turmaSelecionada]);

  const alunos = analise?.alunos ?? [];
  const totalAlunos = alunos.length;
  const totalAptos = alunos.filter((a) => a.apto && !encerradosPorAluno.has(a.alunoId)).length;
  const totalPendentes = alunos.filter((a) => !a.apto && !encerradosPorAluno.has(a.alunoId)).length;
  const totalEncerrados = alunos.filter((a) => encerradosPorAluno.has(a.alunoId)).length;
  const aptosSelecionaveis = alunos.filter(
    (a) => a.apto && !encerradosPorAluno.has(a.alunoId)
  );
  const aprovadosSelecionaveis = aptosSelecionaveis.filter((a) => a.resultado === 'Aprovado');
  const reprovadosSelecionaveis = aptosSelecionaveis.filter((a) => a.resultado === 'Reprovado');
  const reclassificacaoSelecionaveis = aptosSelecionaveis.filter(
    (a) => a.resultado === 'Reclassificação'
  );
  const reprovadosReclassificacaoSelecionaveis = [
    ...reprovadosSelecionaveis,
    ...reclassificacaoSelecionaveis,
  ];
  const selecionarGrupo = (grupo: AnaliseAluno[]) =>
    setSelecionados(new Set(grupo.map((a) => a.alunoId)));

  const toggleAluno = (aluno: AnaliseAluno) => {
    if (!aluno.apto || encerradosPorAluno.has(aluno.alunoId)) return;
    setSelecionados((prev) => {
      const next = new Set(prev);
      if (next.has(aluno.alunoId)) next.delete(aluno.alunoId);
      else next.add(aluno.alunoId);
      return next;
    });
  };

  const toggleExpandido = (alunoId: string) => {
    setExpandidos((prev) => {
      const next = new Set(prev);
      if (next.has(alunoId)) next.delete(alunoId);
      else next.add(alunoId);
      return next;
    });
  };

  const toggleRegistroExpandido = (id: string) => {
    setExpandidosRegistros((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const justificativaTrim = justificativa.trim();
  const podeConfirmar =
    tabelaExiste &&
    selecionados.size > 0 &&
    justificativaTrim.length > 0 &&
    !salvando &&
    !!turmaSelecionada;

  const confirmarEncerramento = async () => {
    if (!turmaSelecionada || !podeConfirmar) return;
    setSalvando(true);
    setErroAcao(null);
    setPendenciasValidacao([]);
    // Etapa 7 no fluxo real: validarEncerramento bloqueia antes de gravar.
    const selecionadosAnalise = alunos.filter((a) => selecionados.has(a.alunoId));
    const tdIds = analise?.disciplinas.map((d) => d.turmaDisciplinaId) ?? [];
    const resRecs = await fetchRecuperacoes({ turmaDisciplinaIds: tdIds });
    const recPendentesSelecionados = recuperacoesPendentes(resRecs.data)
      .filter((r) => selecionados.has(r.alunoId)).length;
    const validacao = validarEncerramento({
      notasPendentes: selecionadosAnalise.filter((a) => !a.apto).length,
      recuperacoesPendentes: recPendentesSelecionados,
      resultadosIndefinidos: selecionadosAnalise.filter((a) => !a.resultado).length,
      jaEncerrado: selecionadosAnalise.some((a) => encerradosPorAluno.has(a.alunoId)),
      confirmado: justificativaTrim.length > 0,
    });
    if (resRecs.error || !validacao.podeEncerrar) {
      setSalvando(false);
      setPendenciasValidacao(validacao.pendencias);
      const msg = resRecs.error
        ? `Não foi possível validar recuperações pendentes; encerramento bloqueado até a consulta funcionar. Motivo: ${resRecs.error}`
        : `Encerramento bloqueado: ${validacao.pendencias.map((p) => p.detalhe).join('; ')}`;
      setErroAcao(msg);
      onShowToast(msg, 'warning');
      return;
    }
    const res = await encerrarAlunos({
      escolaId,
      turmaId: turmaSelecionada.id,
      alunoIds: [...selecionados],
      justificativa,
      usuario: currentUser
        ? {
            id: currentUser.id,
            nome: currentUser.nome,
            login: currentUser.login,
            role: currentUser.role,
          }
        : null,
      escolaNome: activeSchool?.name ?? null,
    });
    setSalvando(false);
    if (!res.success) {
      setErroAcao(res.error || 'Não foi possível registrar o encerramento.');
      onShowToast(res.error || 'Não foi possível registrar o encerramento.', 'warning');
      return;
    }
    setMostrarConfirmacao(false);
    onShowToast(
      `${res.data.length} aluno(s) encerrado(s) com resultado registrado.`,
      'success'
    );
    setSelecionados(new Set());
    setJustificativa('');
    await carregarEncerramentos();
    await analisarTurma(turmaSelecionada);
  };

  // ─────────────────────────────────────────────
  // Lista de turmas ativas
  // ─────────────────────────────────────────────
  if (!turmaSelecionada) {
    return (
      <div className="space-y-4 animate-in fade-in">
        <div className="bg-gradient-to-r from-sky-700 via-sky-600 to-cyan-600 rounded-3xl p-5 sm:p-6 text-white shadow-md">
          <div className="flex items-start gap-3">
            <div className="p-2.5 bg-white/15 rounded-2xl border border-white/20">
              <ClipboardCheck className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-black tracking-tight">
                Encerramento do Ano Letivo
              </h1>
              <p className="text-xs sm:text-sm text-sky-50/90 font-medium mt-1">
                Registra o resultado acadêmico final (Aprovado/Reprovado) por aluno. Selecione uma
                turma ativa da escola {activeSchool?.name ? `“${activeSchool.name}”` : 'ativa'}.
              </p>
            </div>
          </div>
        </div>

        {!tabelaExiste && (
          <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900 space-y-1">
              <p className="font-extrabold">
                A tabela de encerramentos ainda não foi criada no banco.
              </p>
              <p>
                É possível analisar as turmas e consultar pendências, mas o registro do encerramento
                fica bloqueado até a aplicação do SQL proposto em{' '}
                <code className="font-mono font-bold">{SQL_ENCERRAMENTO_ARQUIVO}</code>. Nenhuma
                alteração de banco é feita automaticamente pelo sistema.
              </p>
            </div>
          </div>
        )}

        {erroEncerramentos && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3 text-xs text-rose-800 font-semibold">
            {erroEncerramentos}
          </div>
        )}

        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 text-slate-800">
              <Users className="w-4 h-4 text-sky-600" />
              <h2 className="text-xs font-extrabold uppercase tracking-wider">
                Turmas ativas da escola
              </h2>
              <span className="text-[11px] font-bold text-slate-500">
                {turmas.length} turma(s)
              </span>
            </div>
            <button
              onClick={() => {
                carregarTurmas();
                carregarEncerramentos();
              }}
              disabled={loadingTurmas}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingTurmas ? 'animate-spin' : ''}`} />
              Atualizar
            </button>
          </div>

          {loadingTurmas ? (
            <div className="p-8 flex items-center justify-center gap-2 text-xs font-bold text-slate-600">
              <Loader2 className="w-4 h-4 animate-spin text-sky-600" />
              Carregando turmas ativas...
            </div>
          ) : erroTurmas ? (
            <div className="p-4 text-xs text-rose-700 font-semibold">{erroTurmas}</div>
          ) : turmas.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 font-semibold">
              Nenhuma turma ativa encontrada para esta escola.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600 uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-extrabold">Turma</th>
                    <th className="text-left px-4 py-2.5 font-extrabold">Período letivo</th>
                    <th className="text-left px-4 py-2.5 font-extrabold">Ano</th>
                    <th className="text-left px-4 py-2.5 font-extrabold">Turno</th>
                    <th className="text-right px-4 py-2.5 font-extrabold">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {turmas.map((t) => (
                    <tr key={t.id} className="hover:bg-sky-50/40">
                      <td className="px-4 py-3 font-extrabold text-slate-800">
                        {t.nome}
                        {t.codigo ? (
                          <span className="ml-2 text-[10px] font-bold text-slate-400">
                            {t.codigo}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-slate-600 font-semibold">
                        {t.periodoNome || '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-600 font-semibold">
                        {t.anoLetivo ?? t.ano ?? '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-600 font-semibold">{t.turno || '—'}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => abrirTurma(t)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-extrabold bg-sky-600 text-white hover:bg-sky-700 cursor-pointer"
                        >
                          Analisar turma
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {encerramentos.length > 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center gap-2 text-slate-800">
              <Lock className="w-4 h-4 text-emerald-600" />
              <h2 className="text-xs font-extrabold uppercase tracking-wider">
                Encerramentos já registrados pela escola
              </h2>
              <span className="text-[11px] font-bold text-slate-500">
                {encerramentos.length} registro(s)
              </span>
            </div>
            <div className="overflow-x-auto max-h-80">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600 uppercase text-[10px] tracking-wider sticky top-0">
                  <tr>
                    <th className="text-left px-4 py-2 font-extrabold">Aluno</th>
                    <th className="text-left px-4 py-2 font-extrabold">Turma</th>
                    <th className="text-left px-4 py-2 font-extrabold">Período</th>
                    <th className="text-left px-4 py-2 font-extrabold">Situação</th>
                    <th className="text-left px-4 py-2 font-extrabold">Encerrado em</th>
                    <th className="text-left px-4 py-2 font-extrabold">Responsável</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {encerramentos.map((e) => (
                    <tr key={e.id}>
                      <td className="px-4 py-2.5 font-bold text-slate-800">{e.alunoNome || e.alunoId}</td>
                      <td className="px-4 py-2.5 text-slate-600">{e.turmaNome || e.turmaId}</td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {e.periodoLetivoNome || e.periodoLetivoId} ({e.anoLetivo})
                      </td>
                      <td className="px-4 py-2.5">{badgeSituacao(e.situacaoFinal)}</td>
                      <td className="px-4 py-2.5 text-slate-600">{formatarDataHora(e.encerradoEm)}</td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {e.usuarioResponsavelNome || e.usuarioResponsavelLogin || e.usuarioResponsavelId}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ─────────────────────────────────────────────
  // Detalhe da turma
  // ─────────────────────────────────────────────
  return (
    <div className="space-y-4 animate-in fade-in">
      <div className="bg-gradient-to-r from-sky-700 via-sky-600 to-cyan-600 rounded-3xl p-5 text-white shadow-md">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-start gap-3 min-w-0">
            <button
              onClick={voltarParaTurmas}
              className="p-2 rounded-xl bg-white/15 border border-white/20 hover:bg-white/25 cursor-pointer shrink-0"
              title="Voltar para turmas"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-black tracking-tight truncate">
                {turmaSelecionada.nome}
              </h1>
              <p className="text-[11px] sm:text-xs text-sky-50/90 font-semibold mt-0.5">
                Período: {turmaSelecionada.periodoNome || '—'} · Ano:{' '}
                {turmaSelecionada.anoLetivo ?? turmaSelecionada.ano ?? '—'} · Escola:{' '}
                {activeSchool?.name || '—'}
              </p>
            </div>
          </div>
          <button
            onClick={() => analisarTurma(turmaSelecionada)}
            disabled={loadingAnalise}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-extrabold bg-white/15 border border-white/25 hover:bg-white/25 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingAnalise ? 'animate-spin' : ''}`} />
            Reanalisar
          </button>
        </div>
      </div>

      {!tabelaExiste && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-900 space-y-1">
            <p className="font-extrabold">Registro bloqueado: tabela de encerramento ausente.</p>
            <p>
              Aplique o SQL proposto em <code className="font-mono font-bold">{SQL_ENCERRAMENTO_ARQUIVO}</code>{' '}
              para habilitar o registro. A análise abaixo é somente leitura.
            </p>
          </div>
        </div>
      )}

      {loadingAnalise ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 flex flex-col items-center justify-center gap-2 text-xs font-bold text-slate-600">
          <Loader2 className="w-6 h-6 animate-spin text-sky-600" />
          Analisando aulas, notas oficiais, professores e fechamentos da turma...
        </div>
      ) : erroAnalise ? (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 text-xs text-rose-800 font-semibold flex items-start gap-2">
          <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
          {erroAnalise}
        </div>
      ) : analise ? (
        <>
          {/* Parâmetro e avisos */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-2">
            <div className="flex items-center gap-2 text-slate-800 flex-wrap">
              <Info className="w-4 h-4 text-sky-600" />
              <span className="text-xs font-extrabold">
                Parâmetro: {analise.parametro.descricao || analise.parametro.codigo || analise.parametro.id}
              </span>
              <span className="text-[11px] font-bold text-slate-500">
                Média mínima anual:{' '}
                {analise.parametro.mediaMinimaAnual !== null
                  ? formatarNota(analise.parametro.mediaMinimaAnual)
                  : 'não configurada'}
              </span>
              <span className="text-[11px] font-bold text-slate-500">
                Casas decimais: {analise.parametro.quantidadeCasasDecimais}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {analise.parametro.divisoes.map((d) => (
                <span
                  key={d.id}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-extrabold border ${
                    d.recuperacaoFinal
                      ? 'bg-violet-50 text-violet-800 border-violet-200'
                      : 'bg-sky-50 text-sky-800 border-sky-200'
                  }`}
                >
                  {d.nome} · {formatarNota(d.valorDivisao)} pts
                  {d.recuperacaoFinal ? ' · Recuperação (EII)' : ''}
                </span>
              ))}
            </div>
            {analise.avisos.map((av, i) => (
              <p key={i} className="text-[11px] text-sky-900 bg-sky-50 border border-sky-200 rounded-xl px-3 py-2 font-semibold">
                {av}
              </p>
            ))}
            <p className="text-[10px] text-slate-400 font-semibold">
              Análise gerada em {formatarDataHora(analise.geradoEm)}
            </p>
          </div>

          {/* Pendências da turma */}
          {analise.pendenciasTurma.length > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4">
              <div className="flex items-center gap-2 text-amber-900 mb-2">
                <AlertTriangle className="w-4 h-4" />
                <h2 className="text-xs font-extrabold uppercase tracking-wider">
                  Pendências da turma ({analise.pendenciasTurma.length})
                </h2>
              </div>
              <ul className="list-disc pl-5 space-y-1 text-[11px] text-amber-900 font-semibold">
                {analise.pendenciasTurma.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
              <p className="text-[11px] text-amber-800 font-bold mt-2">
                Enquanto houver pendência da turma, nenhum aluno desta turma pode ser encerrado.
              </p>
            </div>
          )}

          {/* Contadores */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="bg-white border border-slate-200 rounded-2xl p-3">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">Alunos</p>
              <p className="text-lg font-black text-slate-800">{totalAlunos}</p>
            </div>
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">Aptos a encerrar</p>
              <p className="text-lg font-black text-emerald-800">{totalAptos}</p>
            </div>
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-amber-700">Com pendência</p>
              <p className="text-lg font-black text-amber-800">{totalPendentes}</p>
            </div>
            <div className="bg-sky-50 border border-sky-200 rounded-2xl p-3">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-sky-700">Já encerrados</p>
              <p className="text-lg font-black text-sky-800">{totalEncerrados}</p>
            </div>
          </div>

          {/* Seleção + justificativa */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
            <div className="flex items-center gap-2 text-slate-800">
              <FileWarning className="w-4 h-4 text-sky-600" />
              <h2 className="text-xs font-extrabold uppercase tracking-wider">
                Registrar encerramento dos alunos selecionados
              </h2>
            </div>
            <div className="text-[11px] font-bold text-slate-600">
              Selecionados: <span className="text-sky-700">{selecionados.size}</span> aluno(s).
              Marque individualmente os alunos aptos na lista abaixo.
            </div>
            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                Justificativa do encerramento <span className="text-rose-600">*</span>
              </label>
              <textarea
                value={justificativa}
                onChange={(e) => setJustificativa(e.target.value)}
                rows={3}
                placeholder="Descreva o motivo do encerramento (obrigatório). Ex.: Encerramento do ano letivo 2026 após fechamento do 3º trimestre e conferência das notas oficiais."
                className="w-full text-xs rounded-xl border border-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-sky-300 focus:border-sky-400"
              />
              <p className="text-[10px] text-slate-500 font-semibold mt-1">
                A justificativa é registrada junto com o resultado, o responsável e a data/hora. O
                histórico de outros anos é preservado.
              </p>
            </div>
            {erroAcao && (
              <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-[11px] text-rose-800 font-bold flex items-start gap-2">
                <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                {erroAcao}
              </div>
            )}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="text-[10px] text-slate-500 font-semibold">
                A confirmação exige aluno selecionado e justificativa preenchida.
                {!tabelaExiste ? ' O registro está bloqueado até aplicar o SQL proposto.' : ''}
              </p>
              <button
                onClick={() => setMostrarConfirmacao(true)}
                disabled={!podeConfirmar}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                Confirmar encerramento
              </button>
            </div>
          </div>

          {/* Lista de alunos */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-slate-800">
                <Users className="w-4 h-4 text-sky-600" />
                <h2 className="text-xs font-extrabold uppercase tracking-wider">Alunos da turma</h2>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {aprovadosSelecionaveis.length > 0 && (
                  <button
                    type="button"
                    onClick={() => selecionarGrupo(aprovadosSelecionaveis)}
                    className="min-h-11 px-3 py-2 rounded-xl text-[11px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300 hover:bg-emerald-200 cursor-pointer"
                  >
                    Selecionar aprovados ({aprovadosSelecionaveis.length})
                  </button>
                )}
                {reprovadosReclassificacaoSelecionaveis.length > 0 && (
                  <button
                    type="button"
                    onClick={() => selecionarGrupo(reprovadosReclassificacaoSelecionaveis)}
                    className="min-h-11 px-3 py-2 rounded-xl text-[11px] font-extrabold bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-200 cursor-pointer"
                  >
                    Selecionar reprovados/reclassificação ({reprovadosSelecionaveis.length}/
                    {reclassificacaoSelecionaveis.length})
                  </button>
                )}
                {totalAptos > 0 && (
                  <button
                    type="button"
                    onClick={() => selecionarGrupo(aptosSelecionaveis)}
                    className="min-h-11 px-3 py-2 rounded-xl text-[11px] font-extrabold bg-sky-100 text-sky-800 border border-sky-300 hover:bg-sky-200 cursor-pointer"
                  >
                    Selecionar todos os aptos ({totalAptos})
                  </button>
                )}
                {selecionados.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelecionados(new Set())}
                    className="min-h-11 px-3 py-2 rounded-xl text-[11px] font-extrabold bg-white text-slate-600 border border-slate-300 hover:bg-slate-100 cursor-pointer"
                  >
                    Limpar seleção
                  </button>
                )}
              </div>
            </div>

            {alunos.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 font-semibold">
                Nenhum aluno vinculado a esta turma.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {alunos.map((aluno) => {
                  const registro = encerradosPorAluno.get(aluno.alunoId);
                  const encerrado = !!registro;
                  const aberto = expandidos.has(aluno.alunoId);
                  const podeMarcar = aluno.apto && !encerrado;
                  return (
                    <div key={aluno.alunoId} className={encerrado ? 'bg-sky-50/40' : aluno.apto ? 'bg-white' : 'bg-amber-50/30'}>
                      <div className="px-4 py-3 flex items-start gap-3 flex-wrap">
                        <input
                          type="checkbox"
                          checked={selecionados.has(aluno.alunoId)}
                          disabled={!podeMarcar}
                          onChange={() => toggleAluno(aluno)}
                          className="mt-1 w-4 h-4 accent-sky-600 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                          title={
                            encerrado
                              ? 'Aluno já encerrado neste período'
                              : aluno.apto
                              ? 'Selecionar aluno'
                              : 'Aluno com pendências não pode ser selecionado'
                          }
                        />
                        <div className="flex-1 min-w-[200px]">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-extrabold text-slate-800">{aluno.nome}</span>
                            {aluno.codigoSimade && (
                              <span className="text-[10px] font-bold text-slate-400">
                                SIMADE {aluno.codigoSimade}
                              </span>
                            )}
                            {encerrado ? (
                              <>
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-extrabold bg-sky-100 text-sky-800 border border-sky-200">
                                  <Lock className="w-3 h-3" />
                                  Já encerrado
                                </span>
                                {badgeSituacao(registro.situacaoFinal)}
                              </>
                            ) : aluno.apto ? (
                              <>
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Apto
                                </span>
                                {badgeSituacao(aluno.resultado)}
                              </>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-extrabold bg-amber-100 text-amber-800 border border-amber-200">
                                <AlertTriangle className="w-3 h-3" />
                                Pendente ({aluno.pendencias.length})
                              </span>
                            )}
                          </div>
                          {encerrado && registro && (
                            <p className="text-[10px] text-slate-500 font-semibold mt-1">
                              Encerrado em {formatarDataHora(registro.encerradoEm)} por{' '}
                              {registro.usuarioResponsavelNome || registro.usuarioResponsavelLogin || registro.usuarioResponsavelId}
                            </p>
                          )}
                          {aluno.frequenciaPercentual !== null && (
                            <p className={`text-[10px] font-semibold mt-0.5 ${aluno.reclassificacao ? 'text-amber-700' : 'text-slate-500'}`}>
                              Frequência: {aluno.frequenciaPercentual.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%
                              {' '}(mínimo {aluno.frequenciaMinima}%)
                              {aluno.reclassificacao ? ' — abaixo do mínimo: reclassificação (LDB)' : ''}
                            </p>
                          )}
                          {aluno.situacaoCadastro && (
                            <p className="text-[10px] text-slate-500 font-semibold mt-0.5">
                              Situação cadastral: {aluno.situacaoCadastro}
                            </p>
                          )}
                        </div>
                        <button
                          onClick={() => toggleExpandido(aluno.alunoId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          {aberto ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                          {aberto ? 'Ocultar detalhes' : 'Ver notas e pendências'}
                        </button>
                      </div>

                      {aberto && (
                        <div className="px-4 pb-4 space-y-3">
                          {aluno.pendencias.length > 0 && (
                            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                              <p className="text-[11px] font-extrabold text-amber-900 mb-1">
                                Pendências que bloqueiam o encerramento
                              </p>
                              <ul className="list-disc pl-5 space-y-0.5 text-[11px] text-amber-900 font-semibold">
                                {aluno.pendencias.map((p, i) => (
                                  <li key={i}>{p}</li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {encerrado && registro && (
                            <div className="bg-sky-50 border border-sky-200 rounded-xl p-3 space-y-1">
                              <p className="text-[11px] font-extrabold text-sky-900">
                                Registro do encerramento
                              </p>
                              <p className="text-[11px] text-sky-900 font-semibold">
                                Situação final: <strong>{registro.situacaoFinal}</strong> · Média mínima anual:{' '}
                                {formatarNota(registro.mediaMinimaAnual)}
                              </p>
                              <p className="text-[11px] text-sky-900 font-semibold whitespace-pre-wrap">
                                Justificativa: {registro.justificativa}
                              </p>
                              <p className="text-[10px] text-sky-800 font-semibold">
                                Responsável: {registro.usuarioResponsavelNome || '—'}
                                {registro.usuarioResponsavelLogin ? ` (${registro.usuarioResponsavelLogin})` : ''}
                                {registro.usuarioResponsavelRole ? ` · ${registro.usuarioResponsavelRole}` : ''}
                                {registro.usuarioResponsavelOrigem ? ` · origem ${registro.usuarioResponsavelOrigem}` : ''}
                                {' · '}
                                {formatarDataHora(registro.encerradoEm)}
                              </p>
                            </div>
                          )}

                          <div className="overflow-x-auto border border-slate-200 rounded-xl">
                            <table className="w-full text-[11px]">
                              <thead className="bg-slate-50 text-slate-600 uppercase text-[10px] tracking-wider">
                                <tr>
                                  <th className="text-left px-3 py-2 font-extrabold">Disciplina</th>
                                  {analise.parametro.divisoes
                                    .filter((d) => !d.recuperacaoFinal)
                                    .map((d) => (
                                      <th key={d.id} className="text-center px-2 py-2 font-extrabold">
                                        {d.nome}
                                      </th>
                                    ))}
                                  <th className="text-center px-2 py-2 font-extrabold">Soma normais</th>
                                  {analise.parametro.divisoes
                                    .filter((d) => d.recuperacaoFinal)
                                    .map((d) => (
                                      <th key={d.id} className="text-center px-2 py-2 font-extrabold">
                                        {d.nome}
                                      </th>
                                    ))}
                                  <th className="text-center px-2 py-2 font-extrabold">Resultado final</th>
                                  <th className="text-center px-2 py-2 font-extrabold">Situação</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {aluno.disciplinas.map((disc) => {
                                  const rec = disc.recuperacoes[0];
                                  return (
                                    <tr key={disc.turmaDisciplinaId}>
                                      <td className="px-3 py-2 font-bold text-slate-800">
                                        {disc.disciplinaNome}
                                      </td>
                                      {analise.parametro.divisoes
                                        .filter((d) => !d.recuperacaoFinal)
                                        .map((d) => {
                                          const n = disc.divisoesNormais.find((x) => x.divisaoId === d.id);
                                          return (
                                            <td key={d.id} className="px-2 py-2 text-center text-slate-700 font-semibold">
                                              {n ? formatarNota(n.notaFinal) : '—'}
                                            </td>
                                          );
                                        })}
                                      <td className="px-2 py-2 text-center font-extrabold text-slate-800">
                                        {formatarNota(disc.somaDivisoesNormais)}
                                      </td>
                                      {analise.parametro.divisoes
                                        .filter((d) => d.recuperacaoFinal)
                                        .map((d) => {
                                          const r = disc.recuperacoes.find((x) => x.divisaoId === d.id);
                                          return (
                                            <td key={d.id} className="px-2 py-2 text-center text-slate-700 font-semibold" title={r?.observacao || ''}>
                                              {r && r.notaFinal !== null ? formatarNota(r.notaFinal) : '—'}
                                              {r?.aplicada ? ' ✓' : ''}
                                            </td>
                                          );
                                        })}
                                      <td className="px-2 py-2 text-center font-extrabold text-sky-800">
                                        {formatarNota(disc.resultadoFinal)}
                                      </td>
                                      <td className="px-2 py-2 text-center">
                                        {disc.aprovado === null
                                          ? '—'
                                          : disc.aprovado
                                          ? badgeSituacao('Aprovado')
                                          : badgeSituacao('Reprovado')}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                          {aluno.disciplinas.some((d) => d.recuperacoes.length > 0) && (
                            <div className="space-y-1">
                              {aluno.disciplinas.flatMap((d) =>
                                d.recuperacoes
                                  .filter((r) => r.observacao)
                                  .map((r, i) => (
                                    <p key={`${d.turmaDisciplinaId}-${i}`} className="text-[10px] text-slate-500 font-semibold">
                                      {d.disciplinaNome} · {r.divisaoNome}: {r.observacao}
                                    </p>
                                  ))
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Salvar também embaixo, mesma ação do botão de cima */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex items-center justify-between gap-3 flex-wrap">
            <p className="text-[11px] font-bold text-slate-600">
              Selecionados: <span className="text-sky-700">{selecionados.size}</span> aluno(s).
              A confirmação exige justificativa preenchida acima.
            </p>
            <button
              type="button"
              onClick={() => setMostrarConfirmacao(true)}
              disabled={!podeConfirmar}
              className="min-h-11 inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-extrabold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              Confirmar encerramento
            </button>
          </div>

          {/* Encerramentos da turma */}
          {encerramentosDaTurma.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center gap-2 text-slate-800">
                <Lock className="w-4 h-4 text-emerald-600" />
                <h2 className="text-xs font-extrabold uppercase tracking-wider">
                  Encerramentos registrados nesta turma/período
                </h2>
                <span className="text-[11px] font-bold text-slate-500">
                  {encerramentosDaTurma.length}
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {encerramentosDaTurma.map((e) => {
                  const aberto = expandidosRegistros.has(e.id);
                  return (
                    <div key={e.id}>
                      <div className="px-4 py-2.5 flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-extrabold text-slate-800">{e.alunoNome || e.alunoId}</span>
                          {badgeSituacao(e.situacaoFinal)}
                          <span className="text-[10px] text-slate-500 font-semibold inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {formatarDataHora(e.encerradoEm)}
                          </span>
                          <span className="text-[10px] text-slate-500 font-semibold">
                            {e.usuarioResponsavelNome || e.usuarioResponsavelLogin || e.usuarioResponsavelId}
                          </span>
                        </div>
                        <button
                          onClick={() => toggleRegistroExpandido(e.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-extrabold bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          {aberto ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                          Detalhes
                        </button>
                      </div>
                      {aberto && (
                        <div className="px-4 pb-3 space-y-1">
                          <p className="text-[11px] text-slate-700 font-semibold whitespace-pre-wrap">
                            <strong>Justificativa:</strong> {e.justificativa}
                          </p>
                          <p className="text-[10px] text-slate-500 font-semibold">
                            Média mínima anual usada: {formatarNota(e.mediaMinimaAnual)} · Período:{' '}
                            {e.periodoLetivoNome || e.periodoLetivoId} · Ano letivo: {e.anoLetivo}
                          </p>
                          {e.resultadoUtilizado?.disciplinas && (
                            <div className="overflow-x-auto border border-slate-200 rounded-xl mt-1">
                              <table className="w-full text-[11px]">
                                <thead className="bg-slate-50 text-slate-600 uppercase text-[10px] tracking-wider">
                                  <tr>
                                    <th className="text-left px-3 py-1.5 font-extrabold">Disciplina</th>
                                    <th className="text-center px-2 py-1.5 font-extrabold">Soma normais</th>
                                    <th className="text-center px-2 py-1.5 font-extrabold">Resultado final</th>
                                    <th className="text-center px-2 py-1.5 font-extrabold">Situação</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {(e.resultadoUtilizado.disciplinas as any[]).map((d: any, i: number) => (
                                    <tr key={`${e.id}-${i}`}>
                                      <td className="px-3 py-1.5 font-bold text-slate-700">{d.disciplinaNome}</td>
                                      <td className="px-2 py-1.5 text-center">{formatarNota(d.somaDivisoesNormais)}</td>
                                      <td className="px-2 py-1.5 text-center font-extrabold text-sky-800">
                                        {formatarNota(d.resultadoFinal)}
                                      </td>
                                      <td className="px-2 py-1.5 text-center font-bold">
                                        {d.aprovado === true ? 'Aprovado' : d.aprovado === false ? 'Reprovado' : '—'}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      ) : null}

      {/* Modal de confirmação */}
      {mostrarConfirmacao && turmaSelecionada && createPortal(
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs"
          onClick={() => { if (!salvando) setMostrarConfirmacao(false); }}
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar encerramento do ano letivo"
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2rem)] flex flex-col overflow-hidden animate-in fade-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3 p-5 pb-3 shrink-0">
              <div className="p-2 bg-amber-100 rounded-xl border border-amber-200">
                <AlertTriangle className="w-5 h-5 text-amber-700" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-800">Confirmar encerramento do ano letivo</h3>
                <p className="text-xs text-slate-600 font-semibold mt-1">
                  Você está encerrando <strong>{selecionados.size}</strong> aluno(s) da turma{' '}
                  <strong>{turmaSelecionada.nome}</strong> ({turmaSelecionada.periodoNome || 'período não informado'}).
                  O resultado final será gravado e não poderá ser duplicado para o mesmo aluno, turma e período.
                </p>
              </div>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto px-5 space-y-4">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
              <ul className="text-[11px] font-semibold text-slate-700 space-y-1">
                {alunos
                  .filter((a) => selecionados.has(a.alunoId))
                  .map((a) => (
                    <li key={a.alunoId} className="flex items-center justify-between gap-2">
                      <span>{a.nome}</span>
                      {badgeSituacao(a.resultado)}
                    </li>
                  ))}
              </ul>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                Justificativa
              </p>
              <p className="text-[11px] text-slate-700 font-semibold whitespace-pre-wrap">{justificativaTrim}</p>
            </div>
            {pendenciasValidacao.length > 0 && (
              <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 space-y-1">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-rose-700">Validação de encerramento — pendências</p>
                {pendenciasValidacao.map((p) => (
                  <p key={p.tipo} className="text-[11px] font-bold text-rose-800">{p.detalhe}</p>
                ))}
              </div>
            )}
            </div>
            <div className="flex items-center justify-end gap-2 p-5 pt-3 shrink-0 border-t border-slate-100 bg-white">
              <button
                onClick={() => setMostrarConfirmacao(false)}
                disabled={salvando}
                className="px-4 py-2 rounded-xl text-xs font-extrabold bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={confirmarEncerramento}
                disabled={salvando || !podeConfirmar}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                {salvando ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                {salvando ? 'Registrando...' : 'Confirmar e registrar'}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
};

export default EncerramentoAnoLetivo;
