import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle, ArrowRight, CalendarCheck2, CheckCircle2, GraduationCap,
  Layers3, Lock, RefreshCw, School, Users,
} from 'lucide-react';
import { School as Escola } from '../../types/student';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';
import {
  encerrarAnoLetivo, fetchStatusAnoLetivo, PendenciaAnoLetivo, StatusAnoLetivo,
} from '../../lib/anoLetivoApi';
import { guardarContextoPendenciaEncerramentoGeral } from '../../lib/contextoPendenciaEncerramentoGeral';
import { confirmarAcao, iniciarProcessando, mostrarToast } from '../../lib/toastGlobal';

interface Props {
  activeSchool?: Escola;
  onNavigate: (view: string) => void;
}

const dataBr = (iso?: string | null) => {
  if (!iso) return 'sem data';
  const [ano, mes, dia] = String(iso).slice(0, 10).split('-');
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : String(iso);
};

export const AnoLetivoEncerramento: React.FC<Props> = ({ activeSchool, onNavigate }) => {
  const [status, setStatus] = useState<StatusAnoLetivo | null>(null);
  const [periodoId, setPeriodoId] = useState('');
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async (periodo?: string) => {
    if (!activeSchool?.id) return;
    setLoading(true);
    const res = await fetchStatusAnoLetivo(activeSchool.id, periodo);
    if (res.error || !res.data) {
      setErro(res.error || 'Não foi possível conferir o ano letivo agora.');
      setStatus(null);
    } else {
      setErro(null);
      setStatus(res.data);
      setPeriodoId(res.data.periodo?.id ?? '');
    }
    setLoading(false);
  }, [activeSchool?.id]);

  useEffect(() => { carregar(); }, [carregar]);

  const encerrar = async () => {
    if (!activeSchool?.id || !status?.periodo || !status.pode_encerrar) return;
    const abertas = status.resumo.fechamentos_abertos;
    const resposta = await confirmarAcao({
      titulo: 'Encerrar o ano letivo?',
      mensagem: `Encerrar ${status.periodo.nome} nesta escola?`,
      variante: 'vermelho',
      rotuloConfirmar: 'Encerrar ano letivo',
      detalhes: [
        `${status.resumo.turmas_fechadas} de ${status.resumo.turmas} turma(s) fechada(s) e ${status.resumo.alunos_encerrados} de ${status.resumo.alunos} aluno(s) encerrado(s).`,
        abertas > 0
          ? `Serão fechadas ${abertas} divisão(ões) ainda aberta(s), incluindo a recuperação final.`
          : 'Todas as divisões já estão fechadas.',
        'Depois de encerrado, este ano fica somente consulta: não cria nem edita turma, matriz, aluno, nota, falta, aula e o restante do ano.',
        'Para trabalhar no ano seguinte, crie o novo período letivo.',
      ],
    });
    if (!resposta.confirmado) return;
    iniciarProcessando();
    const res = await encerrarAnoLetivo(activeSchool.id, status.periodo.id);
    if (res.error || !res.data) {
      mostrarToast(res.error || 'Não foi possível encerrar o ano letivo agora.', 'error', 'Erro');
      await carregar(status.periodo.id);
      return;
    }
    setStatus(res.data);
    window.dispatchEvent(new CustomEvent('sirede:ano-letivo-encerrado'));
    mostrarToast(
      res.data.ja_encerrado
        ? 'Este ano letivo já estava encerrado.'
        : `Ano letivo encerrado. ${res.data.divisoes_fechadas_agora ?? 0} divisão(ões) fechada(s) agora. Este ano ficou somente consulta.`,
      'success',
      'Sucesso',
    );
  };

  const resolverPendencia = (
    pendencia: Pick<PendenciaAnoLetivo, 'tipo' | 'titulo' | 'quantidade' | 'acao_view'>,
  ) => {
    if (activeSchool?.id && status?.periodo) {
      guardarContextoPendenciaEncerramentoGeral({
        tipo: pendencia.tipo,
        titulo: pendencia.titulo,
        view: pendencia.acao_view,
        escolaId: activeSchool.id,
        periodoId: status.periodo.id,
        periodoNome: status.periodo.nome,
        ano: status.periodo.ano,
        quantidade: pendencia.quantidade,
      });
    }
    onNavigate(pendencia.acao_view);
  };

  if (loading && !status) return <CarregandoPadrao tela="encerramento geral" className="my-6" />;

  const resumo = status?.resumo;
  const pendenciasDoTipo = (tipo: string) =>
    status?.pendencias.filter((pendencia) => pendencia.tipo === tipo) ?? [];
  const totalPendencias = (pendencias: PendenciaAnoLetivo[]) =>
    pendencias.reduce((total, pendencia) => total + pendencia.quantidade, 0);

  const pendenciasTurmas = pendenciasDoTipo('turmas');
  const turmasPendentes = resumo
    ? Math.max(
      resumo.turmas - resumo.turmas_fechadas,
      totalPendencias(pendenciasTurmas),
      resumo.turmas === 0 ? 1 : 0,
    )
    : 0;
  const pendenciasAlunos = pendenciasDoTipo('alunos');
  const alunosPendentes = resumo
    ? Math.max(
      resumo.alunos - resumo.alunos_encerrados,
      totalPendencias(pendenciasAlunos),
      resumo.alunos === 0 ? 1 : 0,
    )
    : 0;
  const pendenciasDivisoes = pendenciasDoTipo('divisoes');
  const divisoesPendentes = resumo
    ? Math.max(totalPendencias(pendenciasDivisoes), resumo.fechamentos_total === 0 ? 1 : 0)
    : 0;

  // Só as três situações conferidas viram card. As pendências ficam numa
  // lista só, logo abaixo, sem repetir um card "Pendências da escola".
  // Divisão ainda aberta não é pendência: ela fecha junto ao encerrar.
  const cards = resumo ? [
    {
      titulo: 'Turmas fechadas',
      valor: `${resumo.turmas_fechadas} de ${resumo.turmas}`,
      detalhe: turmasPendentes === 0
        ? 'Todas as turmas estão fechadas.'
        : resumo.turmas === 0
          ? 'Nenhuma turma vinculada a este período.'
          : `${turmasPendentes} turma(s) ainda pendente(s) de fechamento ou vínculo.`,
      icon: School,
      ok: resumo.turmas > 0 && turmasPendentes === 0,
      pendentes: turmasPendentes,
      pendencia: pendenciasTurmas[0] ?? {
        tipo: 'turmas',
        titulo: 'Turma ainda não fechada',
        quantidade: turmasPendentes,
        acao_view: 'encerramento-ano-letivo',
      },
    },
    {
      titulo: 'Alunos encerrados',
      valor: `${resumo.alunos_encerrados} de ${resumo.alunos}`,
      detalhe: alunosPendentes === 0
        ? 'Resultado final registrado para cada aluno.'
        : resumo.alunos === 0
          ? 'Nenhum aluno vinculado às turmas deste período.'
          : `${alunosPendentes} aluno(s) ainda pendente(s) de encerramento ou turma.`,
      icon: Users,
      ok: resumo.alunos > 0 && alunosPendentes === 0,
      pendentes: alunosPendentes,
      pendencia: pendenciasAlunos[0] ?? {
        tipo: 'alunos',
        titulo: 'Aluno ainda não encerrado',
        quantidade: alunosPendentes,
        acao_view: resumo.alunos === 0 ? 'enturmar' : 'encerramento-ano-letivo',
      },
    },
    {
      titulo: 'Divisões fechadas',
      valor: `${resumo.fechamentos_fechados} de ${resumo.fechamentos_total}`,
      detalhe: divisoesPendentes > 0
        ? 'Há divisão sem cadastro, parâmetro ou valor para conferir.'
        : resumo.fechamentos_abertos > 0
          ? `${resumo.fechamentos_abertos} fecham junto ao encerrar o ano. Não é pendência.`
          : 'Todas as divisões já estão fechadas.',
      icon: Layers3,
      ok: resumo.fechamentos_total > 0 && divisoesPendentes === 0,
      pendentes: divisoesPendentes,
      pendencia: pendenciasDivisoes[0] ?? {
        tipo: 'divisoes',
        titulo: 'Divisão ainda não configurada',
        quantidade: divisoesPendentes,
        acao_view: 'matriz-divisao',
      },
    },
  ] : [];

  return (
    <div className="space-y-5 pb-12">
      <div className="rounded-2xl border border-[#0C326F]/20 bg-white p-5 shadow-xs">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="space-y-1.5">
            <p className="flex items-center gap-2 text-[11px] font-black uppercase tracking-widest text-[#12A437]">
              <CalendarCheck2 className="h-4 w-4" /> Matriz › Encerramento geral
            </p>
            <h2 className="text-xl font-black tracking-tight text-[#0C326F]">
              Encerramento geral
            </h2>
            <p className="max-w-2xl text-sm font-medium leading-relaxed text-slate-600">
              Só encerra quando todas as turmas e alunos estiverem fechados e não
              houver pendências na escola. Ao encerrar, todas as divisões ainda
              abertas são fechadas e o ano fica somente consulta.
            </p>
            {activeSchool && (
              <p className="pt-1 text-xs font-extrabold text-slate-700">
                Você está conectado na: <span className="text-[#0C326F]">{activeSchool.name}</span>
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => carregar(periodoId || undefined)}
            disabled={loading}
            className="inline-flex shrink-0 cursor-pointer items-center gap-2 self-start rounded-xl border border-[#0C326F]/20 bg-[#eef4fb] px-3.5 py-2 text-xs font-extrabold text-[#0C326F] transition-colors hover:bg-[#dbe7f5] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar conferência
          </button>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <label className="block space-y-1.5">
            <span className="text-xs font-black text-slate-700">Período letivo</span>
            <select
              value={periodoId}
              disabled={loading || !status?.periodos.length}
              onChange={(e) => carregar(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-slate-800 outline-none focus:border-[#12A437]"
            >
              {!status?.periodos.length && <option value="">Nenhum período cadastrado</option>}
              {status?.periodos.map((p) => {
                const encerrado = status.encerrados.some(
                  (e) => String(e.periodo_letivo_id) === String(p.id));
                return (
                  <option key={p.id} value={p.id}>
                    {p.nome} · {dataBr(p.data_inicial)} a {dataBr(p.data_final)}
                    {encerrado ? ' · ENCERRADO' : ''}
                  </option>
                );
              })}
            </select>
          </label>
          {status?.periodo && (
            <span className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-black ${
              status.encerrado
                ? 'bg-slate-100 text-slate-600'
                : status.pode_encerrar
                  ? 'bg-green-50 text-[#0e8a2e]'
                  : 'bg-amber-50 text-amber-800'
            }`}>
              {status.encerrado ? <Lock className="h-3.5 w-3.5" /> : <GraduationCap className="h-3.5 w-3.5" />}
              {status.encerrado
                ? `Encerrado em ${dataBr(status.encerrado_em)} · somente consulta`
                : status.pode_encerrar
                  ? 'Pronto para encerrar'
                  : 'Com pendências'}
            </span>
          )}
        </div>
      </div>

      {erro && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm font-bold text-red-800">
          {erro}
        </div>
      )}

      {status && (
        <>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
            {cards.map((card) => {
              const Icon = card.icon;
              return (
                <div key={card.titulo} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                  <div className="flex items-start justify-between gap-3">
                    <span className={`rounded-xl p-2.5 ${card.ok ? 'bg-green-50 text-[#12A437]' : 'bg-[#eef4fb] text-[#0C326F]'}`}>
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${
                      card.ok ? 'bg-green-50 text-[#0e8a2e]' : 'bg-amber-50 text-amber-800'
                    }`}>
                      {card.ok
                        ? <><CheckCircle2 className="h-3.5 w-3.5" /> OK</>
                        : <><AlertTriangle className="h-3.5 w-3.5" /> Pendente · {card.pendentes}</>}
                    </span>
                  </div>
                  <p className="mt-4 text-2xl font-black tracking-tight text-[#0C326F]">{card.valor}</p>
                  <p className="mt-1 text-sm font-black text-slate-900">{card.titulo}</p>
                  <p className="mt-1 text-xs font-medium leading-relaxed text-slate-500">{card.detalhe}</p>
                  {!card.ok && (
                    <button
                      type="button"
                      onClick={() => resolverPendencia(card.pendencia)}
                      className="mt-4 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#0C326F] px-3.5 py-2.5 text-xs font-extrabold text-white transition-colors hover:bg-[#08234d] sm:w-auto"
                    >
                      Resolver
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-base font-black text-[#0C326F]">Pendências da escola</h3>
                <p className="text-xs font-medium text-slate-500">
                  Situação conferida mostra OK. Pendência tem botão Resolver para a tela certa.
                </p>
              </div>
              <span className={`inline-flex items-center gap-1.5 self-start rounded-xl px-3 py-1.5 text-xs font-black ${
                status.pendencias.length === 0
                  ? 'bg-green-50 text-[#0e8a2e]'
                  : 'bg-amber-50 text-amber-800'
              }`}>
                {status.pendencias.length === 0
                  ? <><CheckCircle2 className="h-4 w-4" /> OK · Zero pendências</>
                  : <><AlertTriangle className="h-4 w-4" /> Pendente · {status.resumo.pendencias_total}</>}
              </span>
            </div>

            {status.pendencias.length === 0 ? (
              <div className="mt-4 flex items-start gap-3 rounded-2xl bg-green-50 p-4 text-sm font-bold text-[#0e8a2e]">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                <span>
                  {status.encerrado
                    ? 'OK. Ano letivo encerrado. Este ano está somente consulta.'
                    : 'OK. Tudo fechado e sem pendências. O botão de encerrar está liberado.'}
                </span>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {status.pendencias.map((pendencia, idx) => (
                  <div
                    key={`${pendencia.tipo}-${idx}`}
                    className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50/60 p-4 sm:flex-row sm:items-center"
                  >
                    <span className="shrink-0 rounded-xl bg-white p-2.5 text-amber-700">
                      <AlertTriangle className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-black text-slate-900">
                        {pendencia.titulo}
                        <span className="ml-2 rounded-md bg-white px-2 py-0.5 text-[11px] font-black text-amber-800">
                          Pendente · {pendencia.quantidade}
                        </span>
                      </p>
                      <p className="mt-0.5 text-xs font-medium leading-relaxed text-slate-600">
                        {pendencia.detalhe}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-stretch gap-1 sm:items-end">
                      <span className="text-[11px] font-bold text-slate-500">
                        Destino: {pendencia.acao_rotulo.replace(/^Abrir\s+/i, '')}
                      </span>
                      <button
                        type="button"
                        onClick={() => resolverPendencia(pendencia)}
                        aria-label={`${pendencia.acao_rotulo}: ${pendencia.titulo}`}
                        title={pendencia.acao_rotulo}
                        className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#0C326F] px-3.5 py-2.5 text-xs font-extrabold text-white transition-colors hover:bg-[#08234d]"
                      >
                        Resolver
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-5 flex flex-col gap-3 rounded-2xl bg-[#eef4fb] p-4 sm:flex-row sm:items-center">
              <Lock className="h-5 w-5 shrink-0 text-[#0C326F]" />
              <p className="flex-1 text-xs font-semibold leading-relaxed text-slate-700">
                Depois de encerrar, não cria nem edita turma, matriz e nada deste
                ano. Para o ano seguinte, crie o novo período letivo.
              </p>
              <button
                type="button"
                onClick={encerrar}
                disabled={!status.pode_encerrar || loading}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#12A437] px-5 py-3 text-sm font-black text-white transition-all enabled:cursor-pointer enabled:hover:bg-[#0e8a2e] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
              >
                <Lock className="h-4 w-4" />
                {status.encerrado ? 'Ano letivo encerrado' : 'Encerrar ano letivo'}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
