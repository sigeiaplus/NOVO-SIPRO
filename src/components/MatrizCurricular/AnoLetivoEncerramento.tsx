import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle, CalendarCheck2, CheckCircle2, FileWarning, GraduationCap,
  Layers3, Lock, RefreshCw, School, Users, Wrench,
} from 'lucide-react';
import { School as Escola } from '../../types/student';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';
import {
  encerrarAnoLetivo, fecharAnoLetivoNovamente, fetchStatusAnoLetivo, reabrirAnoLetivoTemporariamente, PendenciaAnoLetivo, PeriodoAnoLetivo, StatusAnoLetivo,
} from '../../lib/anoLetivoApi';
import { guardarContextoPendenciaEncerramentoGeral } from '../../lib/contextoPendenciaEncerramentoGeral';
import { confirmarAcao, iniciarProcessando, mostrarToast } from '../../lib/toastGlobal';
import { selecionarPeriodoAnoLetivo } from '../../lib/anoLetivoFiltro';

interface Props {
  activeSchool?: Escola;
  onNavigate: (view: string) => void;
  anoLetivoPeriodoId?: string;
}

const dataBr = (iso?: string | null) => {
  if (!iso) return 'sem data';
  const [ano, mes, dia] = String(iso).slice(0, 10).split('-');
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : String(iso);
};

export const AnoLetivoEncerramento: React.FC<Props> = ({ activeSchool, onNavigate, anoLetivoPeriodoId }) => {
  const [status, setStatus] = useState<StatusAnoLetivo | null>(null);
  const [periodos, setPeriodos] = useState<PeriodoAnoLetivo[]>([]);
  const [periodoId, setPeriodoId] = useState(anoLetivoPeriodoId || '');
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [justificativaReabertura, setJustificativaReabertura] = useState('');

  const carregar = useCallback(async (periodo?: string, forcar = false) => {
    if (!activeSchool?.id) return;
    setLoading(true);
    const res = await fetchStatusAnoLetivo(activeSchool.id, periodo, forcar);
    // Período real aparece mesmo se a conferência falhar: nunca mostrar
    // "Nenhum período cadastrado" para escola que tem período.
    if (res.data?.periodos?.length) setPeriodos(res.data.periodos);
    if (res.data?.periodo?.id) setPeriodoId(res.data.periodo.id);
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

  useEffect(() => { carregar(anoLetivoPeriodoId || undefined); }, [carregar, anoLetivoPeriodoId]);

  const encerrar = async () => {
    if (!activeSchool?.id || !status?.periodo || !status.pode_encerrar) return;
    const resposta = await confirmarAcao({
      titulo: 'Encerrar o ano letivo?',
      mensagem: `Encerrar ${status.periodo.nome} nesta escola?`,
      variante: 'vermelho',
      rotuloConfirmar: 'Encerrar ano letivo',
      detalhes: [
        `${status.resumo.turmas_fechadas} de ${status.resumo.turmas} turma(s) fechada(s) e ${status.resumo.alunos_encerrados} de ${status.resumo.estudantes} estudante(s) encerrado(s).`,
        `${status.resumo.fechamentos_fechados} de ${status.resumo.fechamentos_total} período(ões) fechada(s) e zero pendências na escola.`,
        'Depois de encerrado, este ano fica somente consulta: não cria nem edita turma, programa, estudante, nota, falta, aula e o restante do ano.',
        'Para trabalhar no ano seguinte, crie o novo ano letivo.',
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
        : 'Ano letivo encerrado. Este ano ficou somente consulta.',
      'success',
      'Sucesso',
    );
  };

  const reabrir = async () => {
    if (!activeSchool?.id || !status?.periodo || justificativaReabertura.trim().length < 3) return;
    const resposta = await confirmarAcao({
      titulo: 'Reabrir temporariamente?',
      mensagem: `Reabrir ${status.periodo.nome} só para corrigir?`,
      variante: 'vermelho',
      rotuloConfirmar: 'Reabrir temporariamente',
      detalhes: [
        `Justificativa: ${justificativaReabertura.trim()}`,
        'O encerramento original não é apagado. A edição fica liberada só neste ano, até fechar novamente.',
      ],
    });
    if (!resposta.confirmado) return;
    iniciarProcessando();
    const res = await reabrirAnoLetivoTemporariamente(
      activeSchool.id, status.periodo.id, justificativaReabertura.trim());
    if (res.error || !res.data) {
      mostrarToast(res.error || 'Não foi possível reabrir agora.', 'error', 'Erro');
      return;
    }
    setStatus(res.data);
    setJustificativaReabertura('');
    window.dispatchEvent(new CustomEvent('sirede:ano-letivo-encerrado'));
    mostrarToast('Ano temporariamente aberto para correção.', 'success', 'Sucesso');
  };

  const fecharNovamente = async () => {
    if (!activeSchool?.id || !status?.periodo) return;
    const resposta = await confirmarAcao({
      titulo: 'Fechar novamente?',
      mensagem: `Fechar ${status.periodo.nome} e voltar a somente consulta?`,
      variante: 'vermelho',
      rotuloConfirmar: 'Fechar novamente',
      detalhes: ['Quem abriu, quando e a justificativa ficam no histórico.'],
    });
    if (!resposta.confirmado) return;
    iniciarProcessando();
    const res = await fecharAnoLetivoNovamente(activeSchool.id, status.periodo.id);
    if (res.error || !res.data) {
      mostrarToast(res.error || 'Não foi possível fechar novamente.', 'error', 'Erro');
      await carregar(status.periodo.id, true);
      return;
    }
    setStatus(res.data);
    window.dispatchEvent(new CustomEvent('sirede:ano-letivo-encerrado'));
    mostrarToast('Ano fechado novamente. Voltou a somente consulta.', 'success', 'Sucesso');
  };

  const resolverPendencia = (pendencia: PendenciaAnoLetivo) => {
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
        turmaId: pendencia.turma_id,
        turmaNome: pendencia.turma_nome,
        alunoId: pendencia.aluno_id,
        disciplinaId: pendencia.disciplina_id,
        turmaDisciplinaId: pendencia.turma_disciplina_id,
        divisaoId: pendencia.divisao_id,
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
  const pendenciasAlunos = pendenciasDoTipo('estudantes');
  const alunosPendentes = resumo
    ? Math.max(
      resumo.alunos - resumo.alunos_encerrados,
      totalPendencias(pendenciasAlunos),
      resumo.alunos === 0 ? 1 : 0,
    )
    : 0;
  const pendenciasDivisoes = pendenciasDoTipo('divisoes');
  const pendenciasFechamento = pendenciasDoTipo('fechamento');
  const divisoesPendentes = resumo
    ? Math.max(
      totalPendencias(pendenciasDivisoes) + totalPendencias(pendenciasFechamento),
      resumo.fechamentos_abertos,
      resumo.fechamentos_total === 0 ? 1 : 0,
    )
    : 0;

  // Igual ao Encerramento de alunos: havendo pendência, só a lista de
  // pendências uma por uma. A tela de Encerramento geral (cards e botão)
  // só desbloqueia depois de zero pendências. Período aberta é pendência:
  // 135 de 180 nunca é OK.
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
    },
    {
      titulo: 'Estudantes encerrados',
      valor: `${resumo.alunos_encerrados} de ${resumo.estudantes}`,
      detalhe: alunosPendentes === 0
        ? 'Resultado final registrado para cada estudante.'
        : resumo.alunos === 0
          ? 'Nenhum estudante vinculado às turmas deste período.'
          : `${alunosPendentes} estudante(s) ainda pendente(s) de encerramento ou turma.`,
      icon: Users,
      ok: resumo.alunos > 0 && alunosPendentes === 0,
      pendentes: alunosPendentes,
    },
    {
      titulo: 'Períodos fechadas',
      valor: `${resumo.fechamentos_fechados} de ${resumo.fechamentos_total}`,
      detalhe: divisoesPendentes > 0
        ? `${resumo.fechamentos_abertos} período(ões) ainda aberta(s). Período aberta é pendência.`
        : 'Todas os períodos já estão fechadas.',
      icon: Layers3,
      ok: resumo.fechamentos_total > 0 && resumo.fechamentos_abertos === 0 && divisoesPendentes === 0,
      pendentes: divisoesPendentes,
    },
  ] : [];

  return (
    <div className="space-y-5 pb-12">
      <div className="rounded-2xl border border-[#0C326F]/20 bg-white p-5 shadow-xs">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="space-y-1.5">
            <p className="flex items-center gap-2 text-[11px] font-black uppercase tracking-widest text-[#12A437]">
              <CalendarCheck2 className="h-4 w-4" /> Programa › Encerramento geral
            </p>
            <h2 className="text-xl font-black tracking-tight text-[#0C326F]">
              Encerramento geral
            </h2>
            <p className="max-w-2xl text-sm font-medium leading-relaxed text-slate-600">
              Só encerra quando todas as turmas e estudantes estiverem fechados, todas
              os períodos estiverem fechadas e não houver pendências na escola.
              Período aberta é pendência. Depois de encerrado, o ano fica
              somente consulta.
            </p>
            {activeSchool && (
              <p className="pt-1 text-xs font-extrabold text-slate-700">
                Você está conectado na: <span className="text-[#0C326F]">{activeSchool.name}</span>
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => carregar(periodoId || undefined, true)}
            disabled={loading}
            className="inline-flex shrink-0 cursor-pointer items-center gap-2 self-start rounded-xl border border-[#0C326F]/20 bg-[#eef4fb] px-3.5 py-2 text-xs font-extrabold text-[#0C326F] transition-colors hover:bg-[#dbe7f5] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar conferência
          </button>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <label className="block space-y-1.5">
            <span className="text-xs font-black text-slate-700">Ano letivo</span>
            <select
              value={periodoId}
              disabled={loading || !periodos.length}
              onChange={(e) => {
                if (activeSchool?.id) selecionarPeriodoAnoLetivo(activeSchool.id, e.target.value);
                carregar(e.target.value);
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-slate-800 outline-none focus:border-[#12A437]"
            >
              {!periodos.length && (
                <option value="">
                  {loading
                    ? 'Carregando ano letivo…'
                    : erro
                      ? 'Não foi possível carregar o período'
                      : 'Nenhum período cadastrado'}
                </option>
              )}
              {periodos.map((p) => {
                const registro = (status?.encerrados ?? []).find(
                  (e) => String(e.periodo_letivo_id) === String(p.id));
                const encerrado = !!registro && !registro.temporariamente_aberto;
                return (
                  <option key={p.id} value={p.id}>
                    {p.ano_letivo ?? p.ano_administrativo} — {p.nome} · {dataBr(p.data_inicial)} a {dataBr(p.data_final)}
                    {' · '}{registro?.temporariamente_aberto ? 'Temporariamente aberto' : encerrado ? 'Encerrado' : (p.situacao || 'Ativo')}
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
              {status.temporariamente_aberto
                ? 'Temporariamente aberto para correção'
                : status.encerrado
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

      {status?.periodo && (status.encerrado || status.temporariamente_aberto ||
        (status.historico_reaberturas?.length ?? 0) > 0) && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 space-y-4">
          <div>
            <h3 className="text-base font-black text-[#0C326F]">
              {status.temporariamente_aberto
                ? 'Temporariamente aberto para correção'
                : 'Reabrir temporariamente'}
            </h3>
            <p className="text-xs font-semibold text-slate-600 mt-1">
              {status.temporariamente_aberto
                ? `Aberto por ${status.reabertura_atual?.aberto_por_nome || 'usuário'} em ${dataBr(status.reabertura_atual?.aberto_em)}. Edição liberada só neste ano até fechar novamente.`
                : 'Remove o encerramento só por um período, para corrigir. O encerramento original e os dados não são apagados.'}
            </p>
          </div>
          {status.encerrado && (
            <div className="space-y-2">
              <label className="block text-xs font-black text-slate-700">
                Justificativa obrigatória
                <textarea
                  value={justificativaReabertura}
                  onChange={(e) => setJustificativaReabertura(e.target.value)}
                  rows={3}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold outline-none focus:border-[#12A437]"
                  placeholder="Por que precisa corrigir este ano?"
                />
              </label>
              <button
                type="button" onClick={reabrir}
                disabled={justificativaReabertura.trim().length < 3 || loading}
                className="min-h-11 rounded-xl bg-[#0C326F] px-5 py-3 text-sm font-black text-white enabled:cursor-pointer disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                Reabrir temporariamente
              </button>
            </div>
          )}
          {status.temporariamente_aberto && (
            <button
              type="button" onClick={fecharNovamente}
              disabled={!status.pode_fechar_novamente || loading || status.pendencias.length > 0}
              className="min-h-11 rounded-xl bg-[#12A437] px-5 py-3 text-sm font-black text-white enabled:cursor-pointer disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              Fechar novamente
            </button>
          )}
          {status.temporariamente_aberto && !status.pode_fechar_novamente && (
            <p className="text-xs font-bold text-amber-800">
              Só quem reabriu pode fechar novamente. Em emergência, admin ou diretor também pode.
            </p>
          )}
          {(status.historico_reaberturas?.length ?? 0) > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-black uppercase tracking-wider text-slate-600">
                Histórico de reaberturas
              </p>
              {status.historico_reaberturas!.map((r) => (
                <div key={r.id} className="rounded-xl bg-white p-3 text-xs font-semibold text-slate-700">
                  <p><strong>Aberto</strong> por {r.aberto_por_nome || 'usuário'} ({r.aberto_por_papel || 'papel'}) em {dataBr(r.aberto_em)} — {r.justificativa}</p>
                  <p className="mt-1">
                    {r.fechado_em
                      ? <><strong>Fechado</strong> por {r.fechado_por_nome || 'usuário'} ({r.fechado_por_papel || 'papel'}) em {dataBr(r.fechado_em)}.</>
                      : <strong>Ainda aberto.</strong>}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {status && status.pendencias.length > 0 && (
        <>
          <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900 space-y-1">
              <p className="font-extrabold">
                Esta escola tem {status.pendencias.length} pendência(s) para resolver.
              </p>
              <p>
                A tela de Encerramento geral (confirmação) só aparece depois de
                resolver <strong>todas</strong> as pendências abaixo. Use o botão da coluna
                Ação para ir direto à função que resolve cada uma, resolva e clique em
                Atualizar conferência.
              </p>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center gap-2 text-slate-800">
              <FileWarning className="w-4 h-4 text-amber-600" />
              <h2 className="text-xs font-extrabold uppercase tracking-wider">
                Pendências para encerrar o ano
              </h2>
              <span className="text-[11px] font-bold text-slate-500">
                {status.pendencias.length} pendência(s)
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs min-w-[640px]">
                <thead className="bg-slate-50 text-slate-600 uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-extrabold">Componente Curricular</th>
                    <th className="text-left px-4 py-2.5 font-extrabold">Pendência</th>
                    <th className="text-right px-4 py-2.5 font-extrabold">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {status.pendencias.map((pendencia) => (
                    <tr key={pendencia.id} className="hover:bg-amber-50/40 align-top [content-visibility:auto] [contain-intrinsic-size:auto_56px]">
                      <td className="px-4 py-3 font-extrabold text-slate-800 whitespace-nowrap">
                        {pendencia.componente_curricular}
                      </td>
                      <td className="px-4 py-3 text-slate-700 font-semibold">{pendencia.pendencia}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => resolverPendencia(pendencia)}
                            className="min-h-11 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-extrabold bg-sky-600 text-white hover:bg-sky-700 cursor-pointer whitespace-nowrap"
                          >
                            <Wrench className="w-3.5 h-3.5" />
                            {pendencia.acao_label}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {status && status.pendencias.length === 0 && (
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
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-base font-black text-[#0C326F]">Pendências da escola</h3>
                <p className="text-xs font-medium text-slate-500">
                  Situação conferida mostra OK. Pendência tem botão na coluna Ação para a tela certa.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 self-start rounded-xl bg-green-50 px-3 py-1.5 text-xs font-black text-[#0e8a2e]">
                <CheckCircle2 className="h-4 w-4" /> OK · Zero pendências
              </span>
            </div>

            <div className="mt-4 flex items-start gap-3 rounded-2xl bg-green-50 p-4 text-sm font-bold text-[#0e8a2e]">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
              <span>
                {status.temporariamente_aberto
                  ? 'OK. Sem pendências. Já pode fechar novamente.'
                  : status.encerrado
                  ? 'OK. Ano letivo encerrado. Este ano está somente consulta.'
                  : 'OK. Tudo fechado e sem pendências. O botão de encerrar está liberado.'}
              </span>
            </div>

            <div className="mt-5 flex flex-col gap-3 rounded-2xl bg-[#eef4fb] p-4 sm:flex-row sm:items-center">
              <Lock className="h-5 w-5 shrink-0 text-[#0C326F]" />
              <p className="flex-1 text-xs font-semibold leading-relaxed text-slate-700">
                Depois de encerrar, não cria nem edita turma, programa e nada deste
                ano. Para o ano seguinte, crie o novo ano letivo.
              </p>
              <button
                type="button"
                onClick={status.temporariamente_aberto ? fecharNovamente : encerrar}
                disabled={loading || (status.temporariamente_aberto
                  ? !status.pode_fechar_novamente : !status.pode_encerrar)}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#12A437] px-5 py-3 text-sm font-black text-white transition-all enabled:cursor-pointer enabled:hover:bg-[#0e8a2e] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
              >
                <Lock className="h-4 w-4" />
                {status.temporariamente_aberto ? 'Fechar novamente' : status.encerrado ? 'Ano letivo encerrado' : 'Encerrar ano letivo'}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
