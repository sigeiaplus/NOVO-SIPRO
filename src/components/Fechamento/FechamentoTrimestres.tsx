import { ordenarTurmas } from '../../lib/ordenacao';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ArrowLeft,
  Clock,
  Info,
  Lock,
  RefreshCw,
  School as SchoolIcon,
  Unlock,
} from 'lucide-react';
import { School, SiproUser } from '../../types/student';
import { Divisao } from '../../types/matrizCurricular';
import { fetchDivisoes } from '../../lib/matrizCurricularApi';
import {
  FechamentoAtivoDetalhado,
  IndicadorFechamento,
  TurmaDisciplinaEscola,
  fecharDivisaoTurmaDisciplina,
  fecharTodasDisciplinasTurmaDivisao,
  fetchFechamentosAtivosDetalhados,
  fetchIndicadoresDivisao,
  fetchTurmasDisciplinas,
  reabrirDivisaoTurmaDisciplina,
} from '../../lib/fechamentoDivisaoApi';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';
import { confirmarAcao, iniciarProcessando, mostrarToast } from '../../lib/toastGlobal';
import { aplicarFaltasPendentes } from '../../lib/aulasFaltasManualApi';
import { consumirContextoPendenciaEncerramentoGeral } from '../../lib/contextoPendenciaEncerramentoGeral';
import { CustomSelect } from '../ui/CustomSelect';
import { FiltroTurmas, TurmaCardQuadrado, TurmasLayoutToggle, classeLayoutTurmas, useFiltroTurmas, useLayoutTurmas } from '../ui/TurmaCardQuadrado';

interface Props {
  activeSchool: School;
  currentUser?: SiproUser | null;
  onShowToast: (message: string, type?: 'success' | 'info' | 'warning') => void;
}

const MENSAGEM_PENDENCIA =
  'Existem pendências neste período, mas elas não impedem o fechamento. Confira os indicadores de Aulas e Notas.';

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
  const [layoutTurmas, setLayoutTurmas] = useLayoutTurmas();
  const [erro, setErro] = useState<string | null>(null);
  const [tds, setTds] = useState<TurmaDisciplinaEscola[]>([]);
  const [divisoes, setDivisoes] = useState<Divisao[]>([]);
  const [fechamentos, setFechamentos] = useState<FechamentoAtivoDetalhado[]>([]);

  // Duas telas, igual Aulas: 1) turmas em cards 2) função da turma.
  // Vindo do Resolver do Encerramento geral, já abre na turma/disciplina
  // da pendência (ex.: período ainda não fechada).
  const [contextoPendencia] = useState(() =>
    consumirContextoPendenciaEncerramentoGeral('fechamento-trimestres'));
  const [expandidaTurmaId, setExpandidaTurmaId] = useState<string | null>(
    contextoPendencia?.turmaId ?? null);
  const [disciplinaAbertaId, setDisciplinaAbertaId] = useState<string | null>(
    contextoPendencia?.turmaDisciplinaId ?? null);
  const [indicadores, setIndicadores] = useState<Record<string, IndicadorFechamento>>({});
  const [divisaoLoteId, setDivisaoLoteId] = useState<string>(contextoPendencia?.divisaoId ?? '');
  const [carregandoIndicadores, setCarregandoIndicadores] = useState(false);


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

  useEffect(() => {
    if (divisoes.length > 0 && !divisoes.some((d) => d.id === divisaoLoteId)) {
      setDivisaoLoteId(divisoes[0].id);
    }
  }, [divisoes, divisaoLoteId]);

  const turmas = useMemo(() => {
    const map = new Map<string, { id: string; nome: string; nomeSimples?: string | null; codigo?: string | null; etapa?: string | null; nivel?: string | null; turno?: string | null }>();
    tds.forEach((td) => {
      if (!map.has(td.turmaId)) {
        map.set(td.turmaId, { id: td.turmaId, nome: td.turmaNome, nomeSimples: td.turmaNomeSimples, codigo: td.turmaCodigo, etapa: td.turmaEtapa, nivel: td.turmaNivel, turno: td.turmaTurno });
      }
    });
    return ordenarTurmas([...map.values()]);
  }, [tds]);
  const { filtradas: turmasFiltradas, filtro: filtroTurmas } = useFiltroTurmas(turmas);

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
  }, [expandidaTurmaId, carregarIndicadoresTurma]);

  // Fluxo único: Atenção (vermelho no fechamento, só a data) →
  // Processando → Sucesso/Erro. Sem o card antigo de confirmação.
  const abrirFechar = async (td: TurmaDisciplinaEscola, divisao: Divisao) => {
    if (!podeFechar) {
      onShowToast('Seu perfil não tem permissão para fechar períodos.', 'warning');
      return;
    }
    let dataOficial = divisao.dataFim || hojeISO();
    for (;;) {
      const resposta = await confirmarAcao({
        mensagem: `Deseja fechar a período "${divisao.nome}" de ${td.disciplinaNome || 'disciplina'} (${td.turmaNome})?`,
        variante: 'vermelho',
        rotuloConfirmar: 'Confirmar fechamento',
        campoData: { rotulo: 'Data de fechamento', valorInicial: dataOficial },
      });
      if (!resposta.confirmado) return;
      dataOficial = resposta.data || '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dataOficial)) {
        onShowToast('Informe a data de fechamento.', 'warning');
        continue;
      }
      if (dataOficial > hojeISO()) {
        const futura = await confirmarAcao({
          mensagem: 'Você selecionou uma data futura para o fechamento deste período. Deseja continuar?',
          variante: 'vermelho',
          rotuloConfirmar: 'Confirmar data futura',
        });
        if (!futura.confirmado) continue;
      }
      break;
    }
    iniciarProcessando();
    const res = await fecharDivisaoTurmaDisciplina(divisao, td.id, activeSchool.id, dataOficial);
    if (!res.success) {
      const motivos = res.pendencias?.[0]?.motivos?.join('; ');
      onShowToast(
        `${res.error || 'Não foi possível fechar a período.'}${motivos ? ` ${motivos}` : ''}`,
        'warning'
      );
      return;
    }
    // Fechou: faltas pendentes do período vão para as chamadas/SIDEGE,
    // cruzando com o que o professor já gravou, sem duplicar.
    const aplicadas = await aplicarFaltasPendentes({
      escolaId: activeSchool.id,
      turmaId: td.turmaId,
      divisao: { id: divisao.id, nome: divisao.nome, ordem: Number(divisao.ordem), dataInicio: divisao.dataInicio, dataFim: divisao.dataFim } as any,
      turmaDisciplinaIds: tds.filter((x) => x.turmaId === td.turmaId).map((x) => x.id),
    });
    onShowToast(
      (res.turmas > 0
        ? `Período "${divisao.nome}" fechada para ${td.disciplinaNome || 'a disciplina'} (${td.turmaNome}).`
        : 'Esta combinação já estava fechada.') +
        (aplicadas.aplicadas > 0 ? ` Faltas pendentes aplicadas: ${aplicadas.aplicadas}.` : '') +
        (!aplicadas.success ? ` Faltas pendentes não aplicadas: ${aplicadas.error}` : ''),
      res.turmas > 0 && aplicadas.success ? 'success' : 'info'
    );
    await carregar();
  };

  // Fechar todas de uma vez: turma + período escolhidas, só as disciplinas
  // abertas, no mesmo Atenção vermelho com data do fechamento individual.
  const abrirFecharTodas = async (
    turma: { id: string; nome: string },
    disciplinas: TurmaDisciplinaEscola[]
  ) => {
    const divisao = divisoes.find((d) => d.id === divisaoLoteId) || divisoes[0];
    if (!divisao) return;
    if (!podeFechar) {
      onShowToast('Seu perfil não tem permissão para fechar períodos.', 'warning');
      return;
    }
    const abertas = disciplinas.filter((td) => !combinacaoFechada(fechamentos, td.id, divisao));
    const jaFechadas = disciplinas.filter((td) => combinacaoFechada(fechamentos, td.id, divisao));
    if (abertas.length === 0) {
      onShowToast(
        `Todas as disciplinas de ${turma.nome} já estão fechadas em "${divisao.nome}".`,
        'info'
      );
      return;
    }
    let dataOficial = divisao.dataFim || hojeISO();
    for (;;) {
      const resposta = await confirmarAcao({
        mensagem:
          `Deseja fechar todas as disciplinas de ${turma.nome} em "${divisao.nome}"? ` +
          `${abertas.length} disciplina(s) aberta(s) serão fechadas` +
          (jaFechadas.length > 0
            ? ` e ${jaFechadas.length} já fechada(s) não serão duplicadas`
            : '') +
          '. Pendências de aulas ou notas não impedem o fechamento.',
        variante: 'vermelho',
        rotuloConfirmar: 'Confirmar fechamento',
        campoData: { rotulo: 'Data de fechamento', valorInicial: dataOficial },
        detalhes: [
          ...abertas.map((td) => `Fechar: ${td.disciplinaNome || 'Disciplina sem nome'}`),
          ...jaFechadas.map((td) => `Já fechada: ${td.disciplinaNome || 'Disciplina sem nome'}`),
        ],
      });
      if (!resposta.confirmado) return;
      dataOficial = resposta.data || '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dataOficial)) {
        onShowToast('Informe a data de fechamento.', 'warning');
        continue;
      }
      if (dataOficial > hojeISO()) {
        const futura = await confirmarAcao({
          mensagem: 'Você selecionou uma data futura para o fechamento destas disciplinas. Deseja continuar?',
          variante: 'vermelho',
          rotuloConfirmar: 'Confirmar data futura',
        });
        if (!futura.confirmado) continue;
      }
      break;
    }

    iniciarProcessando();
    let res;
    try {
      res = await fecharTodasDisciplinasTurmaDivisao(
        divisao, turma.id, activeSchool.id, dataOficial
      );
    } catch {
      res = {
        success: false,
        error: 'Não foi possível fechar as disciplinas. Tente novamente.',
        resultados: [],
        fechadas: 0,
        jaFechadas: 0,
        erros: abertas.length,
      };
    }

    // Fechou alguma: faltas pendentes do período vão para as chamadas/SIDEGE
    // uma vez só, cruzando com o que o professor já gravou, sem duplicar.
    let textoFaltas = '';
    let faltasOk = true;
    if (res.fechadas > 0) {
      try {
        const aplicadas = await aplicarFaltasPendentes({
          escolaId: activeSchool.id,
          turmaId: turma.id,
          divisao: { id: divisao.id, nome: divisao.nome, ordem: Number(divisao.ordem), dataInicio: divisao.dataInicio, dataFim: divisao.dataFim } as any,
          turmaDisciplinaIds: disciplinas.map((td) => td.id),
        });
        faltasOk = aplicadas.success;
        if (aplicadas.aplicadas > 0) textoFaltas += ` Faltas pendentes aplicadas: ${aplicadas.aplicadas}.`;
        if (!aplicadas.success) textoFaltas += ` Faltas pendentes não aplicadas: ${aplicadas.error}`;
      } catch {
        faltasOk = false;
        textoFaltas += ' Faltas pendentes não aplicadas. Tente novamente.';
      }
    }

    // Atualiza só os fechamentos (leve), sem recarregar a tela inteira.
    try {
      const fechRes = await fetchFechamentosAtivosDetalhados(tds.map((td) => td.id));
      if (!fechRes.error) setFechamentos(fechRes.data);
    } catch {
      // O resultado disciplina por disciplina já está no card abaixo.
    }

    const resultados = res.resultados.length > 0
      ? res.resultados
      : disciplinas.map((td) => ({
          turmaDisciplinaId: td.id,
          disciplinaNome: td.disciplinaNome || 'Disciplina sem nome',
          status: 'erro' as const,
          error: res.error || 'Não foi possível fechar esta disciplina. Tente novamente.',
        }));
    const fechadas = resultados.filter((r) => r.status === 'fechada').length;
    const jaEstavam = resultados.filter((r) => r.status === 'ja_fechada').length;
    const erros = resultados.filter((r) => r.status === 'erro').length;
    mostrarToast(
      `"${divisao.nome}" · ${turma.nome}: ${fechadas} fechada(s), ` +
        `${jaEstavam} já estava(m) fechada(s) e ${erros} com erro.${textoFaltas}`,
      erros > 0 ? (fechadas + jaEstavam > 0 ? 'warning' : 'error') : faltasOk ? 'success' : 'warning',
      'Fechamento de todas as disciplinas',
      resultados.map((r) => ({
        aluno: turma.nome,
        disciplina: r.disciplinaNome,
        resultado: r.status === 'fechada' ? 'Fechada' : r.status === 'ja_fechada' ? 'Já estava fechada' : 'Erro',
        motivo: r.error || undefined,
        ok: r.status !== 'erro',
      })),
      ['Turma', 'Disciplina', 'Resultado']
    );
  };

  const abrirReabrir = async (td: TurmaDisciplinaEscola, divisao: Divisao) => {
    if (!podeReabrir) {
      onShowToast('Faça login com um usuário autorizado do SIREDE para reabrir um período.', 'warning');
      return;
    }
    const resposta = await confirmarAcao({
      mensagem: `Deseja reabrir a período "${divisao.nome}" de ${td.disciplinaNome || 'disciplina'} (${td.turmaNome})?`,
      rotuloConfirmar: 'Confirmar reabertura',
    });
    if (!resposta.confirmado) return;
    iniciarProcessando();
    const res = await reabrirDivisaoTurmaDisciplina(divisao, td.id, currentUser?.id, activeSchool.id);
    if (!res.success) {
      onShowToast(res.error || 'Não foi possível reabrir a período.', 'warning');
      return;
    }
    onShowToast(
      res.turmas > 0
        ? `Período "${divisao.nome}" reaberta para ${td.disciplinaNome || 'a disciplina'} (${td.turmaNome}).`
        : 'Nenhum fechamento ativo foi encontrado para reabrir.',
      'success'
    );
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
          <h1 className="text-xl font-black tracking-tight">Fechamento de Período</h1>
          <p className="text-xs text-sky-200 max-w-3xl">
            O fechamento vale somente para a combinação turma + disciplina + período e é um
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
          períodos. Pendências de aulas ou notas são apenas informativas e não impedem o
          fechamento. Reabrir preserva o histórico e o registro do fechamento.
        </p>
      </div>

      {erro && (
        <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-4 text-xs text-rose-950 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
          <span className="font-semibold leading-relaxed">{erro}</span>
        </div>
      )}

      {/* Tela 1: turmas em cards. Tela 2: disciplinas da turma escolhida. */}
      {!expandidaTurmaId ? (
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
          <><FiltroTurmas filtro={filtroTurmas} /><div className="flex justify-end my-3"><TurmasLayoutToggle layout={layoutTurmas} onTrocar={setLayoutTurmas} /></div><div className={classeLayoutTurmas(layoutTurmas)}>
            {turmasFiltradas.map((turma) => {
              const disciplinas = tds.filter((td) => td.turmaId === turma.id);
              return (
                  <TurmaCardQuadrado key={turma.id} nome={turma.nome} codigo={turma.codigo} etapa={turma.etapa} turno={turma.turno}
                    detalhe={`${disciplinas.length} disciplina(s) · ${fechamentos.filter((f) => f.turmaId === turma.id).length} fechamento(s) ativo(s)`}
                    apenasCard grande
                    onSelecionar={() => { setExpandidaTurmaId(turma.id); setDisciplinaAbertaId(null); }}
                    onEditar={() => { setExpandidaTurmaId(turma.id); setDisciplinaAbertaId(null); }}
                    tituloEditar="Gerenciar fechamento desta turma" />
              );
            })}
          </div></>
        )}
      </div>
      ) : (() => {
        const turma = turmas.find((t) => t.id === expandidaTurmaId);
        const disciplinas = tds
          .filter((td) => td.turmaId === expandidaTurmaId)
          .sort((a, b) => String(a.disciplinaNome || '').localeCompare(String(b.disciplinaNome || ''), 'pt-BR'));
        const divisaoLote = divisoes.find((d) => d.id === divisaoLoteId) || divisoes[0];
        const abertasLote = divisaoLote
          ? disciplinas.filter((td) => !combinacaoFechada(fechamentos, td.id, divisaoLote))
          : [];
        const fechadasLote = divisaoLote
          ? disciplinas.filter((td) => combinacaoFechada(fechamentos, td.id, divisaoLote))
          : [];
        return (
      <div className="space-y-3">
        <div className="bg-white rounded-2xl border border-sky-200 p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <button type="button" onClick={() => { setExpandidaTurmaId(null); setDisciplinaAbertaId(null); }}
              className="inline-flex items-center text-xs font-extrabold text-sky-800 hover:text-sky-950 mb-1 cursor-pointer">
              <ArrowLeft className="w-3.5 h-3.5 mr-1" /> Trocar de turma
            </button>
            <h2 className="text-base font-black text-sky-950">{turma?.nome || 'Turma'}</h2>
            <p className="text-[11px] font-semibold text-slate-500">Clique numa disciplina para ver os períodos. O número é fechadas/total.</p>
          </div>
          <span className="text-[11px] font-extrabold bg-sky-100 text-sky-900 px-3 py-1.5 rounded-full">{disciplinas.length} disciplina(s)</span>
        </div>
        {turma && disciplinas.length > 0 && divisoes.length > 0 && divisaoLote && (
          <div className="bg-white rounded-2xl border border-sky-200 p-4 space-y-3">
            <div>
              <h3 className="text-sm font-black text-sky-950">Fechar todas de uma vez</h3>
              <p className="text-[11px] font-semibold text-slate-500">
                Escolha a período e feche todas as disciplinas desta turma nela.
                As já fechadas não são duplicadas.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] gap-3 sm:items-end">
              <CustomSelect
                label="Período"
                value={divisaoLote.id}
                onChange={setDivisaoLoteId}
                options={divisoes.map((d) => {
                  const fechadas = disciplinas.filter((td) => combinacaoFechada(fechamentos, td.id, d)).length;
                  const abertas = disciplinas.length - fechadas;
                  return {
                    value: d.id,
                    label: d.nome,
                    badge: `${abertas} aberta(s)`,
                    badgeColor: abertas > 0 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800',
                    description: `${fechadas} fechada(s) de ${disciplinas.length} disciplina(s)`,
                  };
                })}
              />
              <button
                type="button"
                data-sirede-confirmacao-propria="true"
                onClick={() => abrirFecharTodas(turma, disciplinas)}
                disabled={!podeFechar || abertasLote.length === 0}
                title={
                  !podeFechar
                    ? 'Seu perfil não tem permissão para fechar períodos'
                    : abertasLote.length === 0
                      ? 'Todas as disciplinas já estão fechadas neste período'
                      : 'Fechar todas as disciplinas abertas neste período'
                }
                className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-800 text-white text-xs font-extrabold hover:bg-sky-900 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <Lock className="w-4 h-4 shrink-0" />
                {abertasLote.length === 0
                  ? 'Todas já fechadas'
                  : `Fechar todas as disciplinas (${abertasLote.length} aberta(s))`}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5">
                <span className="block text-[9px] font-extrabold uppercase text-amber-800">
                  Abertas ({abertasLote.length})
                </span>
                <span className="font-semibold text-slate-700">
                  {abertasLote.length > 0
                    ? abertasLote.map((td) => td.disciplinaNome || 'Disciplina sem nome').join(', ')
                    : 'Nenhuma.'}
                </span>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5">
                <span className="block text-[9px] font-extrabold uppercase text-emerald-800">
                  Fechadas ({fechadasLote.length})
                </span>
                <span className="font-semibold text-slate-700">
                  {fechadasLote.length > 0
                    ? fechadasLote.map((td) => td.disciplinaNome || 'Disciplina sem nome').join(', ')
                    : 'Nenhuma.'}
                </span>
              </div>
            </div>
          </div>
        )}
                    <div className="space-y-2">
                      {carregandoIndicadores && (
                        <CarregandoPadrao tela="indicadores de aulas e notas" compacto />
                      )}

                      {disciplinas.length === 0 ? (
                        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs font-semibold text-amber-950">
                          Esta turma não possui disciplinas vinculadas.
                        </div>
                      ) : (
                        disciplinas.map((td) => {
                          const fechadas = divisoes.filter((d) => combinacaoFechada(fechamentos, td.id, d)).length;
                          const aberta = disciplinaAbertaId === td.id;
                          return (
                          <div
                            key={td.id}
                            className="bg-white rounded-2xl border border-slate-200 overflow-hidden"
                          >
                            <button type="button" aria-expanded={aberta}
                              onClick={() => setDisciplinaAbertaId(aberta ? null : td.id)}
                              className="w-full flex items-center gap-2 px-4 py-3.5 text-left cursor-pointer hover:bg-sky-50">
                              <BookOpen className="w-4 h-4 text-sky-700 shrink-0" />
                              <span className="flex-1 min-w-0">
                                <span className="block text-sm font-extrabold text-sky-950 truncate">
                                  {td.disciplinaNome || td.disciplinaId || 'Disciplina sem nome'}{' '}
                                  <span className="sirede-numero text-[#12a437]">({fechadas}/{divisoes.length})</span>
                                </span>
                                <span className="block text-[10px] font-semibold text-slate-500">Professor(a): {td.professorNome || 'sem professor(a) vinculado(a)'}</span>
                              </span>
                              {aberta ? <ChevronUp className="w-4 h-4 text-sky-700 shrink-0" /> : <ChevronDown className="w-4 h-4 text-sky-700 shrink-0" />}
                            </button>
                            {aberta && (
                            <div className="px-3.5 pb-3.5">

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
                                        data-sirede-confirmacao-propria="true" onClick={() => abrirReabrir(td, divisao)}
                                        disabled={!podeReabrir}
                                        title={
                                          podeReabrir
                                            ? 'Reabrir esta combinação'
                                            : 'Usuário autenticado necessário'
                                        }
                                        className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-extrabold hover:bg-emerald-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                      >
                                        <Unlock className="w-4 h-4" /> Reabrir período
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        data-sirede-confirmacao-propria="true" onClick={() => abrirFechar(td, divisao)}
                                        disabled={!podeFechar}
                                        title={
                                          pendente
                                            ? 'Fechar período mesmo com pendências de aulas ou notas'
                                            : 'Fechar período'
                                        }
                                        className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-sky-800 text-white text-xs font-extrabold hover:bg-sky-900 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                      >
                                        <Lock className="w-4 h-4" /> Fechar período
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                            </div>
                            )}
                          </div>
                          );
                        })
                      )}
                    </div>
      </div>
        );
      })()}

    </div>
  );
};
