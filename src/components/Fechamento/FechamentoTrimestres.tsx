import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  History,
  Info,
  Layers,
  Loader2,
  Lock,
  RefreshCw,
  School as SchoolIcon,
  Unlock,
  X,
} from 'lucide-react';
import { School, SiproUser } from '../../types/student';
import { Divisao } from '../../types/matrizCurricular';
import { fetchDivisoes } from '../../lib/matrizCurricularApi';
import {
  FechamentoAtivoDetalhado,
  PendenciaFechamento,
  TurmaDisciplinaEscola,
  fecharDivisaoTurmaDisciplina,
  fetchFechamentosAtivosDetalhados,
  fetchTurmasDisciplinas,
  reabrirDivisaoTurmaDisciplina,
} from '../../lib/fechamentoDivisaoApi';

interface Props {
  activeSchool: School;
  currentUser?: SiproUser | null;
  onShowToast: (message: string, type?: 'success' | 'info' | 'warning') => void;
}

const formatarDataHora = (valor?: string | null) => {
  if (!valor) return '—';
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return String(valor);
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const combinacaoFechada = (
  fechamentos: FechamentoAtivoDetalhado[],
  turmaDisciplinaId: string,
  divisao: Divisao
): FechamentoAtivoDetalhado | undefined =>
  fechamentos.find(
    (f) =>
      f.turmaDisciplinaId === turmaDisciplinaId &&
      (f.divisaoId
        ? f.divisaoId === divisao.id
        : Number(f.trimestre) === Number(divisao.ordem))
  );

export const FechamentoTrimestres: React.FC<Props> = ({
  activeSchool,
  currentUser,
  onShowToast,
}) => {
  const userRole = (currentUser?.role || '').toLowerCase();
  const podeReabrir = !!currentUser?.id;
  const podeFechar =
    userRole.includes('admin') ||
    userRole.includes('secretaria') ||
    userRole.includes('diretor') ||
    userRole.includes('professor');

  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [tds, setTds] = useState<TurmaDisciplinaEscola[]>([]);
  const [divisoes, setDivisoes] = useState<Divisao[]>([]);
  const [fechamentos, setFechamentos] = useState<FechamentoAtivoDetalhado[]>([]);

  const [turmaId, setTurmaId] = useState('');
  const [turmaDisciplinaId, setTurmaDisciplinaId] = useState('');
  const [divisaoId, setDivisaoId] = useState('');

  const [confirmacao, setConfirmacao] = useState<'FECHAR' | 'REABRIR' | null>(null);
  const [executando, setExecutando] = useState(false);
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const [pendencias, setPendencias] = useState<PendenciaFechamento[]>([]);

  const carregar = useCallback(async () => {
    setLoading(true);
    setErro(null);

    const [tdsRes, divRes] = await Promise.all([
      fetchTurmasDisciplinas(activeSchool.id),
      fetchDivisoes(activeSchool.id),
    ]);

    if (tdsRes.error) {
      setErro(tdsRes.error);
      setTds([]);
      setFechamentos([]);
      setLoading(false);
      return;
    }
    if (divRes.error) {
      setErro(divRes.error);
      setDivisoes([]);
      setLoading(false);
      return;
    }

    const listaDivisoes = divRes.data
      .filter((d) => !d.escolaId || d.escolaId === activeSchool.id)
      .sort((a, b) => Number(a.ordem) - Number(b.ordem));

    setTds(tdsRes.data);
    setDivisoes(listaDivisoes);

    const fechRes = await fetchFechamentosAtivosDetalhados(tdsRes.data.map((t) => t.id));
    if (fechRes.error) {
      setErro(fechRes.error);
      setFechamentos([]);
    } else {
      setFechamentos(fechRes.data);
    }
    setLoading(false);
  }, [activeSchool.id]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const turmas = useMemo(() => {
    const map = new Map<string, { id: string; nome: string; codigo?: string | null }>();
    tds.forEach((td) => {
      if (!map.has(td.turmaId)) {
        map.set(td.turmaId, { id: td.turmaId, nome: td.turmaNome, codigo: td.turmaCodigo });
      }
    });
    return [...map.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [tds]);

  const disciplinasDaTurma = useMemo(
    () => tds.filter((td) => td.turmaId === turmaId),
    [tds, turmaId]
  );

  useEffect(() => {
    if (turmas.length > 0 && !turmas.some((t) => t.id === turmaId)) {
      setTurmaId(turmas[0].id);
    }
  }, [turmas, turmaId]);

  useEffect(() => {
    if (
      disciplinasDaTurma.length > 0 &&
      !disciplinasDaTurma.some((td) => td.id === turmaDisciplinaId)
    ) {
      setTurmaDisciplinaId(disciplinasDaTurma[0].id);
    }
  }, [disciplinasDaTurma, turmaDisciplinaId]);

  useEffect(() => {
    if (divisoes.length > 0 && !divisoes.some((d) => d.id === divisaoId)) {
      setDivisaoId(divisoes[0].id);
    }
  }, [divisoes, divisaoId]);

  const turmaSelecionada = turmas.find((t) => t.id === turmaId) || null;
  const tdSelecionado = disciplinasDaTurma.find((td) => td.id === turmaDisciplinaId) || null;
  const divisaoSelecionada = divisoes.find((d) => d.id === divisaoId) || null;

  const fechamentoSelecionado =
    tdSelecionado && divisaoSelecionada
      ? combinacaoFechada(fechamentos, tdSelecionado.id, divisaoSelecionada)
      : undefined;

  const fechamentosLista = useMemo(() => {
    return fechamentos
      .map((f) => {
        const td = tds.find((t) => t.id === f.turmaDisciplinaId);
        const div =
          divisoes.find((d) => f.divisaoId && d.id === f.divisaoId) ||
          divisoes.find((d) => Number(d.ordem) === Number(f.trimestre));
        return { ...f, td, div };
      })
      .filter((f) => !!f.td)
      .sort((a, b) =>
        `${a.td?.turmaNome} ${a.td?.disciplinaNome} ${a.div?.ordem}`.localeCompare(
          `${b.td?.turmaNome} ${b.td?.disciplinaNome} ${b.div?.ordem}`,
          'pt-BR'
        )
      );
  }, [fechamentos, tds, divisoes]);

  const abrirConfirmacao = (tipo: 'FECHAR' | 'REABRIR') => {
    setErroAcao(null);
    setPendencias([]);
    setConfirmacao(tipo);
  };

  const confirmarAcao = async () => {
    if (!confirmacao || !tdSelecionado || !divisaoSelecionada) return;
    if (confirmacao === 'FECHAR' && !podeFechar) {
      onShowToast('Seu perfil não tem permissão para fechar divisões.', 'warning');
      setConfirmacao(null);
      return;
    }
    if (confirmacao === 'REABRIR' && !podeReabrir) {
      onShowToast('Faça login com um usuário autorizado do SIPRO para reabrir uma divisão.', 'warning');
      setConfirmacao(null);
      return;
    }

    setExecutando(true);
    setErroAcao(null);
    setPendencias([]);

    if (confirmacao === 'FECHAR') {
      const res = await fecharDivisaoTurmaDisciplina(
        divisaoSelecionada,
        tdSelecionado.id,
        activeSchool.id
      );
      setExecutando(false);
      if (!res.success) {
        setErroAcao(res.error || 'Não foi possível fechar a divisão.');
        setPendencias(res.pendencias || []);
        setConfirmacao(null);
        return;
      }
      onShowToast(
        res.turmas > 0
          ? `Divisão "${divisaoSelecionada.nome}" fechada para ${tdSelecionado.disciplinaNome || 'a disciplina'} (${tdSelecionado.turmaNome}).`
          : 'Esta combinação já estava fechada.',
        res.turmas > 0 ? 'success' : 'info'
      );
    } else {
      const res = await reabrirDivisaoTurmaDisciplina(
        divisaoSelecionada,
        tdSelecionado.id,
        currentUser?.id
      );
      setExecutando(false);
      if (!res.success) {
        setErroAcao(res.error || 'Não foi possível reabrir a divisão.');
        setConfirmacao(null);
        return;
      }
      onShowToast(
        res.turmas > 0
          ? `Divisão "${divisaoSelecionada.nome}" reaberta para ${tdSelecionado.disciplinaNome || 'a disciplina'} (${tdSelecionado.turmaNome}).`
          : 'Nenhum fechamento ativo foi encontrado para reabrir.',
        'success'
      );
    }

    setConfirmacao(null);
    await carregar();
  };

  if (loading) {
    return (
      <div className="bg-white/60 rounded-3xl border border-slate-200/80 shadow-xs p-16 my-6 flex flex-col items-center justify-center text-slate-600 space-y-3">
        <Loader2 className="w-8 h-8 text-sky-600 animate-spin" />
        <p className="text-xs font-black uppercase tracking-widest">Carregando fechamentos...</p>
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      <div className="bg-gradient-to-r from-sky-950 via-sky-900 to-sky-800 text-white p-5 rounded-2xl shadow-md border border-sky-700/50 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center space-x-2">
            <span className="p-1.5 rounded-lg bg-sky-700/50 text-sky-200 border border-sky-500/30">
              <Lock className="w-5 h-5" />
            </span>
            <span className="text-[11px] font-black uppercase tracking-widest text-sky-300">
              Gestão Acadêmica SIPRO+
            </span>
          </div>
          <h1 className="text-xl font-black tracking-tight">Fechamento e Reabertura de Trimestres</h1>
          <p className="text-xs text-sky-200 max-w-3xl">
            O bloqueio vale somente para a combinação turma + disciplina + divisão. As notas finais
            continuam sendo calculadas e sincronizadas pelo SIDED+ em <code>notas_confirmadas</code>.
          </p>
          <div className="pt-1.5 flex items-center gap-2 text-xs font-bold text-sky-100">
            <SchoolIcon className="w-3.5 h-3.5 text-sky-300" />
            <span>Unidade ativa: {activeSchool.name}</span>
          </div>
        </div>
        <button
          onClick={carregar}
          className="inline-flex items-center space-x-2 px-3.5 py-2 rounded-xl bg-sky-800/80 text-sky-100 font-extrabold text-xs hover:bg-sky-700 transition-all border border-sky-600/50 cursor-pointer self-start md:self-auto"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Atualizar</span>
        </button>
      </div>

      <div className="bg-sky-50 border border-sky-200 rounded-2xl p-4 text-xs text-sky-950 flex items-start gap-3">
        <Info className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
        <p className="font-semibold leading-relaxed">
          Fechar uma divisão bloqueia alterações acadêmicas (aulas, chamadas e faltas) apenas para a
          turma, disciplina e divisão selecionadas. Outras disciplinas, turmas e divisões continuam
          abertas. Reabrir restaura a edição e registra a data de reabertura no histórico.
        </p>
      </div>

      {erro && (
        <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-4 text-xs text-rose-950 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
          <span className="font-semibold leading-relaxed">{erro}</span>
        </div>
      )}

      {erroAcao && (
        <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 text-xs text-amber-950 space-y-2">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <p className="font-semibold leading-relaxed">{erroAcao}</p>
          </div>
          {pendencias.length > 0 && (
            <div className="bg-white/70 border border-amber-200 rounded-xl p-3 space-y-1">
              {pendencias.map((p) => (
                <div key={p.turmaDisciplinaId} className="text-[11px]">
                  <strong>{p.turma}:</strong> {p.motivos.join('; ')}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Seleção */}
      <div className="bg-white rounded-2xl border border-sky-200 shadow-xs p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-sky-100 pb-3">
          <Layers className="w-4 h-4 text-sky-700" />
          <h2 className="text-xs font-extrabold text-sky-950 uppercase tracking-wider">
            Selecionar turma, disciplina e trimestre/divisão
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block text-xs font-extrabold text-sky-900 mb-1.5">Turma</label>
            <select
              value={turmaId}
              onChange={(e) => setTurmaId(e.target.value)}
              disabled={turmas.length === 0}
              className="w-full px-3.5 py-2.5 text-xs font-bold border border-sky-300 rounded-xl bg-white text-sky-950 focus:ring-2 focus:ring-sky-500 disabled:bg-slate-100"
            >
              {turmas.length === 0 && <option value="">Sem turmas nesta escola</option>}
              {turmas.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nome}
                  {t.codigo ? ` (${t.codigo})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-extrabold text-sky-900 mb-1.5">Disciplina</label>
            <select
              value={turmaDisciplinaId}
              onChange={(e) => setTurmaDisciplinaId(e.target.value)}
              disabled={disciplinasDaTurma.length === 0}
              className="w-full px-3.5 py-2.5 text-xs font-bold border border-sky-300 rounded-xl bg-white text-sky-950 focus:ring-2 focus:ring-sky-500 disabled:bg-slate-100"
            >
              {disciplinasDaTurma.length === 0 && <option value="">Sem disciplinas vinculadas</option>}
              {disciplinasDaTurma.map((td) => (
                <option key={td.id} value={td.id}>
                  {td.disciplinaNome || td.disciplinaId || 'Disciplina sem nome'}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-extrabold text-sky-900 mb-1.5">
              Trimestre / Divisão
            </label>
            <select
              value={divisaoId}
              onChange={(e) => setDivisaoId(e.target.value)}
              disabled={divisoes.length === 0}
              className="w-full px-3.5 py-2.5 text-xs font-bold border border-sky-300 rounded-xl bg-white text-sky-950 focus:ring-2 focus:ring-sky-500 disabled:bg-slate-100"
            >
              {divisoes.length === 0 && <option value="">Sem divisões configuradas</option>}
              {divisoes.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nome}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Situação da combinação selecionada */}
      {tdSelecionado && divisaoSelecionada ? (
        <div className="bg-white rounded-2xl border border-sky-200 shadow-xs p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-xs font-extrabold text-sky-950 uppercase tracking-wider flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-sky-700" />
                Situação da combinação selecionada
              </h2>
              <p className="text-xs font-bold text-slate-800">
                {turmaSelecionada?.nome || tdSelecionado.turmaNome} •{' '}
                {tdSelecionado.disciplinaNome || tdSelecionado.disciplinaId || 'Disciplina'} •{' '}
                {divisaoSelecionada.nome}
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-extrabold border ${
                fechamentoSelecionado
                  ? 'bg-rose-100 text-rose-800 border-rose-300'
                  : 'bg-emerald-100 text-emerald-800 border-emerald-300'
              }`}
            >
              {fechamentoSelecionado ? (
                <>
                  <Lock className="w-3.5 h-3.5" /> FECHADA
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" /> ABERTA
                </>
              )}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
              <span className="block text-[10px] font-extrabold uppercase text-slate-500 mb-0.5">
                Turma
              </span>
              <strong className="text-slate-800">{turmaSelecionada?.nome || tdSelecionado.turmaNome}</strong>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
              <span className="block text-[10px] font-extrabold uppercase text-slate-500 mb-0.5">
                Disciplina
              </span>
              <strong className="text-slate-800">
                {tdSelecionado.disciplinaNome || tdSelecionado.disciplinaId || '—'}
              </strong>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
              <span className="block text-[10px] font-extrabold uppercase text-slate-500 mb-0.5">
                Divisão
              </span>
              <strong className="text-slate-800">{divisaoSelecionada.nome}</strong>
            </div>
          </div>

          {fechamentoSelecionado ? (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-3.5 text-xs text-rose-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-extrabold">Divisão fechada nesta combinação</p>
                  <p className="font-semibold mt-0.5">
                    Fechada em {formatarDataHora(fechamentoSelecionado.fechadoEm)}. A consulta dos
                    dados continua liberada; a edição acadêmica desta combinação está bloqueada.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => abrirConfirmacao('REABRIR')}
                disabled={!podeReabrir}
                title={podeReabrir ? 'Reabrir esta combinação' : 'Usuário autenticado necessário'}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-extrabold hover:bg-emerald-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0"
              >
                <Unlock className="w-4 h-4" /> Reabrir divisão
              </button>
            </div>
          ) : (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 text-xs text-emerald-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-extrabold">Divisão aberta nesta combinação</p>
                  <p className="font-semibold mt-0.5">
                    O fechamento só será aplicado a esta turma, disciplina e divisão, após a
                    confirmação e a verificação das pendências do SIDED+.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => abrirConfirmacao('FECHAR')}
                disabled={!podeFechar}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-sky-800 text-white text-xs font-extrabold hover:bg-sky-900 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0"
              >
                <Lock className="w-4 h-4" /> Fechar divisão
              </button>
            </div>
          )}
          <p className="text-[11px] font-semibold text-slate-500">
            A reabertura está disponível para usuários autenticados do SIPRO e preserva o histórico.
          </p>
        </div>
      ) : (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs font-semibold text-amber-950">
          Selecione turma, disciplina e divisão para ver a situação desta combinação.
        </div>
      )}

      {/* Situação das divisões da turma/disciplina */}
      {tdSelecionado && divisoes.length > 0 && (
        <div className="bg-white rounded-2xl border border-sky-200 shadow-xs p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-sky-700" />
            <h2 className="text-xs font-extrabold text-sky-950 uppercase tracking-wider">
              Situação por divisão — {turmaSelecionada?.nome || tdSelecionado.turmaNome} /{' '}
              {tdSelecionado.disciplinaNome || 'Disciplina'}
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {divisoes.map((d) => {
              const fech = combinacaoFechada(fechamentos, tdSelecionado.id, d);
              const ativa = d.id === divisaoId;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setDivisaoId(d.id)}
                  className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                    ativa
                      ? 'border-sky-500 bg-sky-50 shadow-xs'
                      : 'border-slate-200 bg-white hover:border-sky-300 hover:bg-sky-50/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-extrabold text-sky-950">{d.nome}</span>
                    {fech ? (
                      <Lock className="w-3.5 h-3.5 text-rose-700 shrink-0" />
                    ) : (
                      <Unlock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    )}
                  </div>
                  <span
                    className={`inline-block mt-2 px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                      fech
                        ? 'bg-rose-100 text-rose-800 border-rose-300'
                        : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    }`}
                  >
                    {fech ? 'FECHADA' : 'ABERTA'}
                  </span>
                  {fech?.fechadoEm && (
                    <p className="mt-1.5 text-[10px] font-semibold text-slate-600">
                      {formatarDataHora(fech.fechadoEm)}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Fechamentos existentes */}
      <div className="bg-white rounded-2xl border border-sky-200 shadow-xs overflow-hidden">
        <div className="p-4 bg-sky-900 text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-sky-200" />
            <h2 className="text-xs font-extrabold uppercase tracking-wider">
              Fechamentos ativos nesta escola ({fechamentosLista.length})
            </h2>
          </div>
        </div>

        {fechamentosLista.length === 0 ? (
          <div className="p-8 text-center text-xs font-semibold text-slate-500">
            Nenhum fechamento ativo nesta escola.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-sky-100 text-sky-950 font-extrabold">
                <tr>
                  <th className="py-2.5 px-3 border-b border-sky-300">Turma</th>
                  <th className="py-2.5 px-3 border-b border-sky-300">Disciplina</th>
                  <th className="py-2.5 px-3 border-b border-sky-300">Divisão</th>
                  <th className="py-2.5 px-3 border-b border-sky-300">Fechada em</th>
                  <th className="py-2.5 px-3 border-b border-sky-300 text-center">Situação</th>
                  <th className="py-2.5 px-3 border-b border-sky-300 text-center">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {fechamentosLista.map((f) => (
                  <tr key={f.id} className="hover:bg-sky-50/50">
                    <td className="py-2.5 px-3 font-bold text-slate-800">{f.td?.turmaNome}</td>
                    <td className="py-2.5 px-3 font-bold text-slate-800">
                      {f.td?.disciplinaNome || '—'}
                    </td>
                    <td className="py-2.5 px-3 font-bold text-slate-800">
                      {f.div?.nome || `Divisão ${f.trimestre}`}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700">
                      {formatarDataHora(f.fechadoEm)}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100 text-rose-800 border border-rose-300">
                        <Lock className="w-3 h-3" /> FECHADA
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <button
                        type="button"
                        disabled={!podeReabrir}
                        title={podeReabrir ? 'Reabrir esta combinação' : 'Usuário autenticado necessário'}
                        onClick={() => {
                          if (f.td) {
                            setTurmaId(f.td.turmaId);
                            setTurmaDisciplinaId(f.td.id);
                          }
                          if (f.div) setDivisaoId(f.div.id);
                          abrirConfirmacao('REABRIR');
                        }}
                        className="px-3 py-1 rounded-full text-[10px] font-extrabold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer inline-flex items-center gap-1"
                      >
                        <Unlock className="w-3 h-3" /> Reabrir
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal de confirmação */}
      {confirmacao && tdSelecionado && divisaoSelecionada && (
        <div className="fixed inset-0 bg-sky-950/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 border border-sky-200 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center space-x-3">
                {confirmacao === 'FECHAR' ? (
                  <Lock className="w-6 h-6 text-rose-600 shrink-0" />
                ) : (
                  <Unlock className="w-6 h-6 text-emerald-600 shrink-0" />
                )}
                <h3 className="text-sm font-black uppercase text-sky-950">
                  {confirmacao === 'FECHAR' ? 'Confirmar Fechamento' : 'Confirmar Reabertura'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => !executando && setConfirmacao(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-sky-50 border border-sky-200 rounded-xl p-3 text-xs text-sky-950 space-y-1">
              <p>
                <strong>Turma:</strong> {turmaSelecionada?.nome || tdSelecionado.turmaNome}
              </p>
              <p>
                <strong>Disciplina:</strong>{' '}
                {tdSelecionado.disciplinaNome || tdSelecionado.disciplinaId || '—'}
              </p>
              <p>
                <strong>Divisão:</strong> {divisaoSelecionada.nome}
              </p>
            </div>

            <p className="text-xs text-slate-700 leading-relaxed">
              {confirmacao === 'FECHAR' ? (
                <>
                  Após fechar, <strong>somente esta combinação</strong> ficará bloqueada para
                  alterações acadêmicas (aulas, chamadas e faltas). Outras disciplinas, turmas e
                  divisões continuam abertas. A data/hora do fechamento será registrada em{' '}
                  <code className="font-mono">trimestres_fechados</code>. As notas finais continuam
                  sincronizadas pelo SIDED+.
                </>
              ) : (
                <>
                  Deseja reabrir esta combinação? As permissões de edição acadêmica voltam a valer.
                  O registro de fechamento é preservado no histórico e recebe a data/hora de
                  abertura. A reabertura fica registrada para o usuário autenticado do SIPRO.
                </>
              )}
            </p>

            <div className="flex items-center justify-end space-x-2 pt-2">
              <button
                type="button"
                disabled={executando}
                onClick={() => setConfirmacao(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold hover:bg-slate-200 cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={executando}
                onClick={confirmarAcao}
                className={`px-4 py-2 rounded-xl text-white text-xs font-extrabold cursor-pointer disabled:opacity-50 inline-flex items-center gap-2 ${
                  confirmacao === 'FECHAR'
                    ? 'bg-rose-700 hover:bg-rose-800'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {executando && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{confirmacao === 'FECHAR' ? 'Confirmar fechamento' : 'Confirmar reabertura'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
