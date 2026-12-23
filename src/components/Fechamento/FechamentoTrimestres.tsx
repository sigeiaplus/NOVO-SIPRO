import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  History,
  Info,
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
  IndicadorFechamento,
  PendenciaFechamento,
  TurmaDisciplinaEscola,
  fecharDivisaoTurmaDisciplina,
  fetchFechamentosAtivosDetalhados,
  fetchIndicadoresDivisao,
  fetchTurmasDisciplinas,
  reabrirDivisaoTurmaDisciplina,
} from '../../lib/fechamentoDivisaoApi';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';

interface Props {
  activeSchool: School;
  currentUser?: SiproUser | null;
  onShowToast: (message: string, type?: 'success' | 'info' | 'warning') => void;
}

const MENSAGEM_PENDENCIA =
  'Existem pendências nesta divisão, mas elas não impedem o fechamento. Confira os indicadores de Aulas e Notas.';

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

const formatarData = (valor?: string | null) => {
  if (!valor) return '—';
  const texto = String(valor);
  const d = /^\d{4}-\d{2}-\d{2}$/.test(texto)
    ? new Date(`${texto}T00:00:00`)
    : new Date(texto);
  if (Number.isNaN(d.getTime())) return texto;
  return d.toLocaleDateString('pt-BR');
};

const hojeISO = () => {
  const d = new Date();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mes}-${dia}`;
};

const chaveIndicador = (divisaoId: string, turmaDisciplinaId: string) =>
  `${divisaoId}|${turmaDisciplinaId}`;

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

  const [expandidaTurmaId, setExpandidaTurmaId] = useState<string | null>(null);
  const [indicadores, setIndicadores] = useState<Record<string, IndicadorFechamento>>({});
  const [carregandoIndicadores, setCarregandoIndicadores] = useState(false);

  const [selecaoModal, setSelecaoModal] = useState<{
    td: TurmaDisciplinaEscola;
    divisao: Divisao;
  } | null>(null);
  const [confirmacao, setConfirmacao] = useState<'FECHAR' | 'REABRIR' | null>(null);
  const [dataOficial, setDataOficial] = useState('');
  const [confirmarDataFutura, setConfirmarDataFutura] = useState(false);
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

  const carregarIndicadoresTurma = useCallback(
    async (turmaId: string) => {
      const tdsTurma = tds.filter((td) => td.turmaId === turmaId);
      if (tdsTurma.length === 0 || divisoes.length === 0) {
        setIndicadores({});
        return;
      }
      setCarregandoIndicadores(true);
      try {
        const resultados = await Promise.all(
          divisoes.map((divisao) => fetchIndicadoresDivisao(divisao, tdsTurma))
        );
        const mapa: Record<string, IndicadorFechamento> = {};
        resultados.forEach((res, index) => {
          const divisao = divisoes[index];
          res.data.forEach((ind) => {
            mapa[chaveIndicador(divisao.id, ind.turmaDisciplinaId)] = ind;
          });
        });
        setIndicadores(mapa);
      } finally {
        setCarregandoIndicadores(false);
      }
    },
    [tds, divisoes]
  );

  useEffect(() => {
    if (!expandidaTurmaId) {
      setIndicadores({});
      return;
    }
    carregarIndicadoresTurma(expandidaTurmaId);
  }, [expandidaTurmaId, carregarIndicadoresTurma, fechamentos]);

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

  const abrirFechar = (td: TurmaDisciplinaEscola, divisao: Divisao) => {
    setErroAcao(null);
    setPendencias([]);
    setConfirmarDataFutura(false);
    setSelecaoModal({ td, divisao });
    setDataOficial(divisao.dataFim || hojeISO());
    setConfirmacao('FECHAR');
  };

  const abrirReabrir = (td: TurmaDisciplinaEscola, divisao: Divisao) => {
    setErroAcao(null);
    setPendencias([]);
    setConfirmarDataFutura(false);
    setSelecaoModal({ td, divisao });
    setDataOficial('');
    setConfirmacao('REABRIR');
  };

  useEffect(() => {
    if (!confirmacao) return;
    const aoTeclar = (e: KeyboardEvent) => { if (e.key === 'Escape' && !executando) { setConfirmacao(null); setSelecaoModal(null); } };
    document.addEventListener('keydown', aoTeclar);
    const overflowAnterior = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', aoTeclar); document.body.style.overflow = overflowAnterior; };
  }, [confirmacao, executando]);

  const fecharModal = () => {
    if (executando) return;
    setConfirmacao(null);
    setSelecaoModal(null);
    setErroAcao(null);
    setPendencias([]);
    setConfirmarDataFutura(false);
  };

  const confirmarAcao = async () => {
    if (!confirmacao || !selecaoModal) return;
    const { td, divisao } = selecaoModal;

    if (confirmacao === 'FECHAR') {
      if (!podeFechar) {
        onShowToast('Seu perfil não tem permissão para fechar divisões.', 'warning');
        return;
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dataOficial)) {
        setErroAcao('Informe a data oficial do fechamento.');
        return;
      }
      if (dataOficial > hojeISO() && !confirmarDataFutura) {
        setConfirmarDataFutura(true);
        return;
      }

      setExecutando(true);
      setErroAcao(null);
      setPendencias([]);
      const res = await fecharDivisaoTurmaDisciplina(
        divisao,
        td.id,
        activeSchool.id,
        dataOficial
      );
      setExecutando(false);
      if (!res.success) {
        setErroAcao(res.error || 'Não foi possível fechar a divisão.');
        setPendencias(res.pendencias || []);
        return;
      }
      onShowToast(
        res.turmas > 0
          ? `Divisão "${divisao.nome}" fechada para ${td.disciplinaNome || 'a disciplina'} (${td.turmaNome}).`
          : 'Esta combinação já estava fechada.',
        res.turmas > 0 ? 'success' : 'info'
      );
    } else {
      if (!podeReabrir) {
        onShowToast('Faça login com um usuário autorizado do SIREDE para reabrir uma divisão.', 'warning');
        return;
      }
      setExecutando(true);
      setErroAcao(null);
      setPendencias([]);
      const res = await reabrirDivisaoTurmaDisciplina(divisao, td.id, currentUser?.id, activeSchool.id);
      setExecutando(false);
      if (!res.success) {
        setErroAcao(res.error || 'Não foi possível reabrir a divisão.');
        return;
      }
      onShowToast(
        res.turmas > 0
          ? `Divisão "${divisao.nome}" reaberta para ${td.disciplinaNome || 'a disciplina'} (${td.turmaNome}).`
          : 'Nenhum fechamento ativo foi encontrado para reabrir.',
        'success'
      );
    }

    setConfirmacao(null);
    setSelecaoModal(null);
    setDataOficial('');
    setConfirmarDataFutura(false);
    await carregar();
  };

  if (loading) {
    return (
      <CarregandoPadrao tela="fechamentos" className="my-6" />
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
              Gestão Acadêmica SIREDE
            </span>
          </div>
          <h1 className="text-xl font-black tracking-tight">Fechamento de Divisão</h1>
          <p className="text-xs text-sky-200 max-w-3xl">
            O fechamento vale somente para a combinação turma + disciplina + divisão e é um
            registro administrativo: não bloqueia a edição de notas e faltas. As notas finais
            continuam sendo calculadas e atualizadas automaticamente.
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
          Selecione uma turma ativa e clique no ícone de fechamento para ver suas disciplinas e
          divisões. Pendências de aulas ou notas são apenas informativas e não impedem o
          fechamento. Reabrir preserva o histórico e o registro do fechamento.
        </p>
      </div>

      {erro && (
        <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-4 text-xs text-rose-950 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
          <span className="font-semibold leading-relaxed">{erro}</span>
        </div>
      )}

      {/* Turmas ativas da escola */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <SchoolIcon className="w-4 h-4 text-sky-700" />
          <h2 className="text-xs font-extrabold text-sky-950 uppercase tracking-wider">
            Turmas ativas da escola ({turmas.length})
          </h2>
        </div>

        {turmas.length === 0 ? (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs font-semibold text-amber-950">
            Nenhuma turma ativa encontrada nesta escola.
          </div>
        ) : (
          <div className="space-y-3">
            {turmas.map((turma) => {
              const expandida = expandidaTurmaId === turma.id;
              const disciplinas = tds
                .filter((td) => td.turmaId === turma.id)
                .sort((a, b) =>
                  String(a.disciplinaNome || '').localeCompare(String(b.disciplinaNome || ''), 'pt-BR')
                );

              return (
                <div
                  key={turma.id}
                  className="bg-white rounded-2xl border border-sky-200 shadow-xs overflow-hidden"
                >
                  <div className="p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="p-2 rounded-xl bg-sky-50 border border-sky-200 text-sky-800 shrink-0">
                        <SchoolIcon className="w-5 h-5" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-sm font-extrabold text-sky-950 truncate">
                          {turma.nome}
                          {turma.codigo ? ` (${turma.codigo})` : ''}
                        </h3>
                        <p className="text-[11px] font-semibold text-slate-500">
                          {disciplinas.length} disciplina(s)
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setExpandidaTurmaId(expandida ? null : turma.id)}
                      aria-expanded={expandida}
                      title={expandida ? 'Recolher gerenciamento da turma' : 'Gerenciar fechamento desta turma'}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-800 text-white hover:bg-sky-900 transition-all cursor-pointer shrink-0"
                    >
                      <Lock className="w-4 h-4" />
                      {expandida ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>

                  {expandida && (
                    <div className="border-t border-sky-100 bg-sky-50/40 p-4 space-y-4">
                      {carregandoIndicadores && (
                        <CarregandoPadrao tela="indicadores de aulas e notas" compacto />
                      )}

                      {disciplinas.length === 0 ? (
                        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs font-semibold text-amber-950">
                          Esta turma não possui disciplinas vinculadas.
                        </div>
                      ) : (
                        disciplinas.map((td) => (
                          <div
                            key={td.id}
                            className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-3"
                          >
                            <div className="flex items-center gap-2">
                              <BookOpen className="w-4 h-4 text-sky-700 shrink-0" />
                              <h4 className="text-xs font-extrabold text-sky-950 uppercase tracking-wider">
                                {td.disciplinaNome || td.disciplinaId || 'Disciplina sem nome'}
                              </h4>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                              {divisoes.map((divisao) => {
                                const fechamento = combinacaoFechada(fechamentos, td.id, divisao);
                                const ind = indicadores[chaveIndicador(divisao.id, td.id)];
                                const pendente = !!ind && ind.motivos.length > 0;

                                return (
                                  <div
                                    key={divisao.id}
                                    className={`rounded-xl border p-3.5 space-y-2.5 ${
                                      fechamento
                                        ? 'border-rose-200 bg-rose-50/60'
                                        : pendente
                                          ? 'border-amber-300 bg-amber-50/60'
                                          : 'border-emerald-200 bg-emerald-50/40'
                                    }`}
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <div>
                                        <p className="text-xs font-extrabold text-sky-950">
                                          {divisao.nome}
                                        </p>
                                        <p className="text-[10px] font-semibold text-slate-500 flex items-center gap-1 mt-0.5">
                                          <Calendar className="w-3 h-3" />
                                          Último dia: {formatarData(divisao.dataFim)}
                                        </p>
                                      </div>
                                      <span
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                                          fechamento
                                            ? 'bg-rose-100 text-rose-800 border-rose-300'
                                            : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                        }`}
                                      >
                                        {fechamento ? (
                                          <>
                                            <Lock className="w-3 h-3" /> FECHADA
                                          </>
                                        ) : (
                                          <>
                                            <CheckCircle2 className="w-3 h-3" /> ABERTA
                                          </>
                                        )}
                                      </span>
                                    </div>

                                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                                      <div className="bg-white/80 border border-slate-200 rounded-lg p-2">
                                        <span className="block text-[9px] font-extrabold uppercase text-slate-500">
                                          AULAS
                                        </span>
                                        <strong className="text-slate-800">
                                          {ind
                                            ? `${ind.aulasLecionadas} de ${ind.aulasPrevistas}`
                                            : '...'}
                                        </strong>
                                        {ind && ind.aulasPendentes > 0 && (
                                          <span className="block text-[9px] font-bold text-amber-700">
                                            {ind.aulasPendentes} pendente(s)
                                          </span>
                                        )}
                                      </div>
                                      <div className="bg-white/80 border border-slate-200 rounded-lg p-2">
                                        <span className="block text-[9px] font-extrabold uppercase text-slate-500">
                                          NOTAS
                                        </span>
                                        <strong className="text-slate-800">
                                          {ind
                                            ? ind.exigeNota
                                              ? `${ind.notasRegistradas} de ${ind.notasEsperadas}`
                                              : 'Não exigida'
                                            : '...'}
                                        </strong>
                                      </div>
                                    </div>

                                    {fechamento && (
                                      <p className="text-[10px] font-semibold text-rose-900 leading-relaxed">
                                        Data oficial:{' '}
                                        {fechamento.dataFechamento
                                          ? formatarData(fechamento.dataFechamento)
                                          : formatarDataHora(fechamento.fechadoEm)}
                                        <br />
                                        Fechado em: {formatarDataHora(fechamento.fechadoEm)}
                                      </p>
                                    )}

                                    {pendente && ind && (
                                      <div className="bg-white/80 border border-amber-200 rounded-lg p-2 text-[10px] text-amber-950 font-semibold leading-relaxed space-y-1">
                                        <p>{MENSAGEM_PENDENCIA}</p>
                                        <ul className="list-disc pl-4 space-y-0.5">
                                          {ind.motivos.map((motivo) => (
                                            <li key={motivo}>{motivo}</li>
                                          ))}
                                        </ul>
                                      </div>
                                    )}

                                    {fechamento ? (
                                      <button
                                        type="button"
                                        onClick={() => abrirReabrir(td, divisao)}
                                        disabled={!podeReabrir}
                                        title={
                                          podeReabrir
                                            ? 'Reabrir esta combinação'
                                            : 'Usuário autenticado necessário'
                                        }
                                        className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-extrabold hover:bg-emerald-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                      >
                                        <Unlock className="w-4 h-4" /> Reabrir divisão
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => abrirFechar(td, divisao)}
                                        disabled={!podeFechar}
                                        title={
                                          pendente
                                            ? 'Fechar divisão mesmo com pendências de aulas ou notas'
                                            : 'Fechar divisão'
                                        }
                                        className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-sky-800 text-white text-xs font-extrabold hover:bg-sky-900 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                      >
                                        <Lock className="w-4 h-4" /> Fechar divisão
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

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
                  <th className="py-2.5 px-3 border-b border-sky-300">Data oficial</th>
                  <th className="py-2.5 px-3 border-b border-sky-300">Fechado em</th>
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
                    <td className="py-2.5 px-3 font-bold text-slate-800">
                      {f.dataFechamento ? formatarData(f.dataFechamento) : '—'}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700">
                      {formatarDataHora(f.fechadoEm)}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <button
                        type="button"
                        disabled={!podeReabrir}
                        title={podeReabrir ? 'Reabrir esta combinação' : 'Usuário autenticado necessário'}
                        onClick={() => {
                          const td = tds.find((t) => t.id === f.turmaDisciplinaId);
                          const div =
                            divisoes.find((d) => f.divisaoId && d.id === f.divisaoId) ||
                            divisoes.find((d) => Number(d.ordem) === Number(f.trimestre));
                          if (!td || !div) {
                            onShowToast('Não foi possível localizar a turma, a disciplina ou a divisão.', 'warning');
                            return;
                          }
                          abrirReabrir(td, div);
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
      {confirmacao && selecaoModal && createPortal(
        <div className="fixed inset-0 bg-sky-950/50 z-[9999] flex items-center justify-center p-4" onClick={fecharModal}>
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 border border-sky-200 shadow-2xl space-y-4" onClick={(e) => e.stopPropagation()}>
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
                onClick={fecharModal}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-sky-50 border border-sky-200 rounded-xl p-3 text-xs text-sky-950 space-y-1">
              <p>
                <strong>Turma:</strong> {selecaoModal.td.turmaNome}
              </p>
              <p>
                <strong>Disciplina:</strong>{' '}
                {selecaoModal.td.disciplinaNome || selecaoModal.td.disciplinaId || '—'}
              </p>
              <p>
                <strong>Divisão:</strong> {selecaoModal.divisao.nome}
              </p>
            </div>

            {erroAcao && (
              <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 text-xs text-amber-950 space-y-1.5">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <p className="font-semibold leading-relaxed">{erroAcao}</p>
                </div>
                {pendencias.length > 0 && (
                  <ul className="list-disc pl-6 text-[11px] font-semibold space-y-0.5">
                    {pendencias[0].motivos.map((motivo) => (
                      <li key={motivo}>{motivo}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {confirmacao === 'FECHAR' ? (
              <>
                <div className="space-y-1.5">
                  <label className="block text-xs font-extrabold text-sky-900">
                    Data oficial do fechamento
                  </label>
                  <input
                    type="date"
                    value={dataOficial}
                    disabled={executando}
                    onChange={(e) => {
                      setDataOficial(e.target.value);
                      setConfirmarDataFutura(false);
                    }}
                    className="w-full px-3.5 py-2.5 text-xs font-bold border border-sky-300 rounded-xl bg-white text-sky-950 focus:ring-2 focus:ring-sky-500"
                  />
                  <p className="text-[11px] font-semibold text-slate-500 leading-relaxed">
                    Sugestão: último dia da divisão ({formatarData(selecaoModal.divisao.dataFim)}).
                    Você pode informar outra data. Essa data oficial fica registrada como a data do
                    fechamento.
                  </p>
                </div>

                {confirmarDataFutura && (
                  <div className="bg-amber-50 border-2 border-amber-300 rounded-xl p-3 text-xs text-amber-950 font-semibold leading-relaxed flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <span>
                      Você selecionou uma data futura para o fechamento desta divisão. Deseja
                      continuar?
                    </span>
                  </div>
                )}

                <p className="text-xs text-slate-700 leading-relaxed">
                  Após fechar, <strong>somente esta combinação</strong> ficará registrada como
                  fechada. O fechamento é administrativo e não bloqueia a edição de notas, aulas,
                  chamadas e faltas. As notas finais continuam sendo atualizadas automaticamente.
                </p>
              </>
            ) : (
              <>
                <p className="text-xs text-slate-700 leading-relaxed">
                  Deseja reabrir esta combinação? A edição já está liberada mesmo com a divisão
                  fechada. O registro de fechamento é preservado no histórico e recebe a data/hora de
                  abertura. A reabertura fica registrada para o usuário autenticado do SIREDE.
                </p>
              </>
            )}

            <div className="flex items-center justify-end space-x-2 pt-2">
              <button
                type="button"
                disabled={executando}
                onClick={fecharModal}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold hover:bg-slate-200 cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={executando || (confirmacao === 'FECHAR' && !dataOficial)}
                onClick={confirmarAcao}
                className={`px-4 py-2 rounded-xl text-white text-xs font-extrabold cursor-pointer disabled:opacity-50 inline-flex items-center gap-2 ${
                  confirmacao === 'FECHAR'
                    ? 'bg-rose-700 hover:bg-rose-800'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {executando && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {confirmacao === 'FECHAR'
                    ? confirmarDataFutura
                      ? 'Confirmar data futura'
                      : 'Confirmar fechamento'
                    : 'Confirmar reabertura'}
                </span>
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
};
