import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  Check,
  Loader2,
  Plus,
  X,
  Save,
  Info,
  RotateCcw,
  Trash2,
  MousePointerClick,
} from 'lucide-react';
import { School } from '../../types/student';
import { Turma } from '../../types/avaliacao';
import {
  fetchDisciplinasDaTurmaGrid,
  fetchParametroAcademico,
  DivisaoAcademica,
  GridDisciplina,
} from '../../lib/siproGridApi';
import {
  DataSugerida,
  DistribuicaoDaDisciplina,
  fetchAulasExistentesPorData,
  fetchDistribuicaoDaDisciplina,
  gerarAulasPelaDistribuicao,
  LIMITE_TITULO_AULA,
  listarDatasSugeridas,
} from '../../lib/geracaoAulasSemanalApi';
import { dataLocalISO, somarDias } from '../../lib/registroAulasApi';
import {
  CalendarioLetivo,
  DataBloqueada,
  fetchCalendarioLetivo,
  motivoNaoLetivo,
  proximaDataLetiva,
} from '../../lib/calendarioLetivoApi';
import { isSupabaseReady } from '../../lib/supabase';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';
import { TurmasCardsSeletor } from '../ui/TurmaCardQuadrado';
import { CardMensagem } from '../ui/ToastPadrao';

interface GerarAulasDistribuicaoSemanalProps {
  activeSchool: School;
  turmas: Turma[];
  onShowToast: (message: string, type?: 'success' | 'info' | 'warning') => void;
  onBack: () => void;
}

const NOMES_DIAS: Record<number, string> = {
  1: 'Segunda',
  2: 'Terça',
  3: 'Quarta',
  4: 'Quinta',
  5: 'Sexta',
  6: 'Sábado',
  7: 'Domingo',
};

const formatarBR = (iso: string): string => {
  const partes = String(iso).slice(0, 10).split('-');
  return partes.length === 3 ? `${partes[2]}/${partes[1]}/${partes[0]}` : iso;
};

/**
 * Geração de aulas pela distribuição semanal da turma.
 *
 * A distribuição semanal é a única referência para sugerir datas. Nenhum
 * horário fixo é lido, exigido ou criado.
 */
export const GerarAulasDistribuicaoSemanal: React.FC<GerarAulasDistribuicaoSemanalProps> = ({
  activeSchool,
  turmas,
  onShowToast,
  onBack,
}) => {
  const [turmaId, setTurmaId] = useState<string>('');
  const [turmaDisciplinaId, setTurmaDisciplinaId] = useState<string>('');

  const [disciplinas, setDisciplinas] = useState<GridDisciplina[]>([]);
  const [divisoes, setDivisoes] = useState<DivisaoAcademica[]>([]);
  const [distribuicao, setDistribuicao] = useState<DistribuicaoDaDisciplina | null>(null);

  const [periodoInicio, setPeriodoInicio] = useState<string>(dataLocalISO());
  const [periodoFim, setPeriodoFim] = useState<string>(somarDias(dataLocalISO(), 30));
  const [existentes, setExistentes] = useState<Record<string, number>>({});
  // Calendário letivo real (calendario_escolar + periodos_letivos).
  const [calendario, setCalendario] = useState<CalendarioLetivo | null>(null);
  const [isLoadingCalendario, setIsLoadingCalendario] = useState<boolean>(false);
  // Datas adicionadas à mão: nunca são remarcadas automaticamente.
  const [datasManuais, setDatasManuais] = useState<Record<string, true>>({});

  const [selecao, setSelecao] = useState<Record<string, number>>({});
  const [manualData, setManualData] = useState<string>('');
  const [modalData, setModalData] = useState<string | null>(null);
  const [modalQtd, setModalQtd] = useState<string>('1');
  const [modalTitulo, setModalTitulo] = useState<string>('');
  const [modalDescricao, setModalDescricao] = useState<string>('');

  // Quantidade lembrada de datas desmarcadas (desmarcar não apaga a configuração).
  const [memoQtd, setMemoQtd] = useState<Record<string, number>>({});
  // Aula personalizada por data (título -> aulas.nome, descrição -> aulas.descricao).
  const [personalizacoes, setPersonalizacoes] = useState<Record<string, { titulo: string; descricao: string }>>({});
  const [tituloGeral, setTituloGeral] = useState<string>('');
  const [descricaoGeral, setDescricaoGeral] = useState<string>('');

  const [isLoadingBase, setIsLoadingBase] = useState<boolean>(true);
  const [isLoadingDist, setIsLoadingDist] = useState<boolean>(false);
  const [isLoadingExistentes, setIsLoadingExistentes] = useState<boolean>(false);
  const [isGerando, setIsGerando] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const turma = turmas.find((t) => t.id === turmaId) || null;
  const disciplinaAtual = disciplinas.find((d) => d.turmaDisciplinaId === turmaDisciplinaId) || null;

  useEffect(() => {
    if (!turmaId && turmas.length > 0) setTurmaId(turmas[0].id);
  }, [turmas, turmaId]);

  // Calendário escolar e período letivo da turma.
  useEffect(() => {
    let active = true;
    if (!turmaId || !isSupabaseReady()) { setIsLoadingBase(false); return; }

    async function loadCalendario() {
      setIsLoadingCalendario(true);
      const res = await fetchCalendarioLetivo({ escolaId: activeSchool.id, turmaId });
      if (!active) return;
      setIsLoadingCalendario(false);
      if (res.error) {
        setCalendario(null);
        setError(res.error);
        return;
      }
      setCalendario(res.data);
    }

    loadCalendario();
    return () => {
      active = false;
    };
  }, [turmaId, activeSchool.id]);

  // Turma: disciplinas e divisões.
  useEffect(() => {
    let active = true;
    if (!turmaId || !isSupabaseReady()) { setIsLoadingBase(false); return; }

    async function loadBase() {
      setIsLoadingBase(true);
      setError(null);
      const [pRes, dRes] = await Promise.all([
        fetchParametroAcademico(activeSchool.id, turmaId),
        fetchDisciplinasDaTurmaGrid(turmaId),
      ]);
      if (!active) return;

      setDivisoes(pRes.parametro?.divisoes ?? []);
      setDisciplinas(dRes.data);
      setTurmaDisciplinaId((prev) =>
        dRes.data.some((d) => d.turmaDisciplinaId === prev) ? prev : dRes.data[0]?.turmaDisciplinaId ?? ''
      );
      setSelecao({});
      setMemoQtd({});
      setPersonalizacoes({});
      setDatasManuais({});
      if (pRes.error) setError(pRes.error);
      if (dRes.error) setError(dRes.error);
      if (dRes.data.length === 0) {
        setError('A turma ainda não possui disciplinas vinculadas.');
      }
      setIsLoadingBase(false);
    }

    loadBase();
    return () => {
      active = false;
    };
  }, [turmaId, activeSchool.id]);

  // Disciplina: distribuição semanal.
  useEffect(() => {
    let active = true;
    if (!turmaId || !turmaDisciplinaId) {
      setDistribuicao(null);
      return;
    }

    async function loadDistribuicao() {
      setIsLoadingDist(true);
      const res = await fetchDistribuicaoDaDisciplina(turmaId, turmaDisciplinaId);
      if (!active) return;
      setDistribuicao(res.data);
      setSelecao({});
      setMemoQtd({});
      setPersonalizacoes({});
      setDatasManuais({});
      setError(res.error);
      setIsLoadingDist(false);
    }

    loadDistribuicao();
    return () => {
      active = false;
    };
  }, [turmaId, turmaDisciplinaId]);

  // Aulas já cadastradas no período. Trocar a data no campo dispara uma
  // consulta por tecla/mudança: espera 350ms parado (debounce) e descarta
  // resposta de consulta antiga que chegue depois da nova.
  const consultaExistentesRef = useRef(0);
  const carregarExistentes = useCallback(async () => {
    if (!turmaDisciplinaId) return;
    const minhaConsulta = ++consultaExistentesRef.current;
    setIsLoadingExistentes(true);
    const res = await fetchAulasExistentesPorData(turmaDisciplinaId, periodoInicio, periodoFim);
    if (consultaExistentesRef.current !== minhaConsulta) return;
    setIsLoadingExistentes(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setExistentes(res.data);
  }, [turmaDisciplinaId, periodoInicio, periodoFim]);

  useEffect(() => {
    const timer = setTimeout(() => { void carregarExistentes(); }, 350);
    return () => clearTimeout(timer);
  }, [carregarExistentes]);

  /** Lê as aulas já cadastradas de uma data fora do período consultado. */
  const carregarExistentesDaData = useCallback(
    async (data: string) => {
      if (!turmaDisciplinaId) return;
      const res = await fetchAulasExistentesPorData(turmaDisciplinaId, data, data);
      if (res.error) {
        setError(res.error);
        return;
      }
      setExistentes((prev) => ({ ...prev, ...res.data }));
    },
    [turmaDisciplinaId]
  );

  const sugeridas: DataSugerida[] = useMemo(
    () =>
      distribuicao
        ? listarDatasSugeridas({ inicio: periodoInicio, fim: periodoFim, dias: distribuicao.dias })
        : [],
    [distribuicao, periodoInicio, periodoFim]
  );

  // Linhas = datas sugeridas + datas adicionadas manualmente + período com
  // aulas já cadastradas, sempre ordenadas por data.
  /** Datas sugeridas pela distribuição que o calendário bloqueia. */
  const datasIgnoradas = useMemo(() => {
    if (!calendario) return [] as DataBloqueada[];
    const out: DataBloqueada[] = [];
    for (const s of sugeridas) {
      const motivo = motivoNaoLetivo(s.data, calendario);
      if (motivo) out.push({ data: s.data, motivo });
    }
    return out;
  }, [sugeridas, calendario]);

  const linhas = useMemo(() => {
    const mapa = new Map<string, { data: string; diaSemana: number; previstas: number; sugerida: boolean }>();
    sugeridas.forEach((s) => {
      if (calendario && motivoNaoLetivo(s.data, calendario)) return;
      mapa.set(s.data, { data: s.data, diaSemana: s.diaSemana, previstas: s.aulasPrevistas, sugerida: true });
    });
    Object.keys(selecao).forEach((data) => {
      if (mapa.has(data)) return;
      mapa.set(data, {
        data,
        diaSemana: diaDaSemana(data),
        previstas: distribuicao?.dias[diaDaSemana(data)] ?? 0,
        sugerida: false,
      });
    });
    return [...mapa.values()].sort((a, b) => a.data.localeCompare(b.data));
  }, [sugeridas, selecao, distribuicao, calendario]);

  const totalSelecionado = Object.keys(selecao).length;
  const totalACriar = useMemo(
    () =>
      (Object.entries(selecao) as [string, number][]).reduce(
        (acc: number, [data, qtd]) => acc + Math.max(0, Number(qtd) - (existentes[data] ?? 0)),
        0
      ),
    [selecao, existentes]
  );

  // Período longo = centenas de linhas com input: renderiza em lotes de
  // 120 para a tela não travar no celular; selecionar/gerar usa a lista
  // inteira (linhas), não só a parte visível.
  const [limiteLinhas, setLimiteLinhas] = useState(120);
  useEffect(() => { setLimiteLinhas(120); }, [turmaDisciplinaId, periodoInicio, periodoFim]);
  const linhasVisiveis = useMemo(() => linhas.slice(0, limiteLinhas), [linhas, limiteLinhas]);

  /**
   * Quantidade padrão de uma data: a quantidade configurada na distribuição
   * semanal para aquele dia da semana. Sem configuração, usa 1.
   * É isto que garante 2 ou 3 aulas independentes na mesma data.
   */
  const quantidadePadrao = (data: string): number => {
    const previstas = distribuicao?.dias[diaDaSemana(data)] ?? 0;
    return previstas > 0 ? previstas : 1;
  };

  const selecionarData = (data: string) => {
    setSelecao((prev) =>
      prev[data] !== undefined ? prev : { ...prev, [data]: memoQtd[data] ?? quantidadePadrao(data) }
    );
  };

  const desselecionarData = (data: string) => {
    if (selecao[data] === undefined) return;
    setMemoQtd((m) => ({ ...m, [data]: selecao[data] }));
    setSelecao((prev) => {
      const next = { ...prev };
      delete next[data];
      return next;
    });
  };

  const alternarData = (data: string) => {
    if (selecao[data] !== undefined) desselecionarData(data);
    else selecionarData(data);
    setError(null);
  };

  const removerData = (data: string) => desselecionarData(data);

  /** Marca todas as datas da lista. Quantidades já definidas são preservadas. */
  const selecionarTodas = () => {
    setSelecao((prev) => {
      const next = { ...prev };
      linhas.forEach((l) => {
        if (next[l.data] === undefined) {
          next[l.data] = memoQtd[l.data] ?? quantidadePadrao(l.data);
        }
      });
      return next;
    });
    setError(null);
  };

  /** Desmarca todas. Quantidades e títulos ficam guardados para uma nova marcação. */
  const desmarcarTodas = () => {
    setMemoQtd((m) => ({ ...m, ...selecao }));
    setSelecao({});
    setError(null);
  };

  const aplicarPersonalizacaoGeral = () => {
    const datas = Object.keys(selecao);
    if (datas.length === 0) {
      setError('Selecione pelo menos uma data para aplicar o título e a descrição.');
      return;
    }
    const titulo = tituloGeral.trim();
    if (titulo.length > LIMITE_TITULO_AULA) {
      setError(`O título da aula deve ter no máximo ${LIMITE_TITULO_AULA} caracteres.`);
      return;
    }
    const descricao = descricaoGeral.trim();
    setPersonalizacoes((prev) => {
      const next = { ...prev };
      datas.forEach((d) => {
        next[d] = { titulo, descricao };
      });
      return next;
    });
    setError(null);
    onShowToast(`Título e descrição aplicados a ${datas.length} data(s).`, 'success');
  };

  const abrirModal = (data: string) => {
    setSelecao((prev) =>
      prev[data] !== undefined
        ? prev
        : { ...prev, [data]: memoQtd[data] ?? quantidadePadrao(data) }
    );
    setModalData(data);
    setModalQtd(String(selecao[data] ?? memoQtd[data] ?? quantidadePadrao(data)));
    setModalTitulo(personalizacoes[data]?.titulo ?? '');
    setModalDescricao(personalizacoes[data]?.descricao ?? '');
    setError(null);
    if (data < periodoInicio || data > periodoFim) void carregarExistentesDaData(data);
  };

  const confirmarModal = () => {
    if (!modalData) return;
    const qtd = Number(modalQtd);
    if (!Number.isInteger(qtd) || qtd < 1) {
      setError('A quantidade de aulas da data deve ser um número inteiro maior que zero.');
      return;
    }
    const titulo = modalTitulo.trim();
    if (titulo.length > LIMITE_TITULO_AULA) {
      setError(`O título da aula deve ter no máximo ${LIMITE_TITULO_AULA} caracteres.`);
      return;
    }
    const data = modalData;
    setSelecao((prev) => ({ ...prev, [data]: qtd }));
    setPersonalizacoes((prev) => ({ ...prev, [data]: { titulo, descricao: modalDescricao.trim() } }));
    setModalData(null);
    setError(null);
  };

  const adicionarDataManual = () => {
    const data = String(manualData || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) {
      setError('Informe uma data válida para adicionar.');
      return;
    }
    const motivo = calendario ? motivoNaoLetivo(data, calendario) : null;
    if (motivo) {
      setError(`A data ${formatarBR(data)} não é letiva: ${motivo}`);
      onShowToast(`Data não letiva: ${formatarBR(data)}.`, 'warning');
      return;
    }
    setDatasManuais((prev) => ({ ...prev, [data]: true }));
    setSelecao((prev) => ({ ...prev, [data]: prev[data] ?? quantidadePadrao(data) }));
    setManualData('');
    setError(null);
    if (data < periodoInicio || data > periodoFim) {
      void carregarExistentesDaData(data);
      onShowToast(
        `A data ${formatarBR(data)} está fora do período consultado. Confira o calendário e as aulas já cadastradas.`,
        'info'
      );
    }
  };

  const handleGerar = async () => {
    if (!turma || !disciplinaAtual) {
      setError('Selecione turma e disciplina.');
      return;
    }
    if (totalSelecionado === 0) {
      setError('Selecione pelo menos uma data.');
      return;
    }
    if (totalACriar === 0) {
      setError('Todas as datas selecionadas já têm a quantidade de aulas informada. Nada a criar.');
      return;
    }

    // Revalida o calendário antes de salvar. Datas automáticas passam para a
    // próxima data letiva do mesmo dia da semana; datas manuais exigem ajuste.
    const novas: Record<string, { quantidade: number; titulo: string; descricao: string }> = {};
    const manuaisBloqueadas: DataBloqueada[] = [];
    const substituicoes: string[] = [];

    const adicionarItem = (
      data: string,
      quantidade: number,
      personal?: { titulo: string; descricao: string }
    ) => {
      const atual = novas[data];
      novas[data] = {
        quantidade: (atual?.quantidade ?? 0) + quantidade,
        titulo: personal?.titulo ?? atual?.titulo ?? '',
        descricao: personal?.descricao ?? atual?.descricao ?? '',
      };
    };

    for (const [data, qtdBruta] of Object.entries(selecao) as [string, number][]) {
      const quantidade = Math.max(1, Math.trunc(Number(qtdBruta) || 1));
      const personal = personalizacoes[data];
      const motivo = calendario ? motivoNaoLetivo(data, calendario) : null;
      if (!motivo) {
        adicionarItem(data, quantidade, personal);
        continue;
      }
      if (datasManuais[data]) {
        manuaisBloqueadas.push({ data, motivo });
        continue;
      }
      const alvo = proximaDataLetiva(data, calendario, diaDaSemana(data));
      if (!alvo) {
        manuaisBloqueadas.push({ data, motivo: `${motivo} Nenhuma data letiva seguinte encontrada.` });
        continue;
      }
      substituicoes.push(`${formatarBR(data)} → ${formatarBR(alvo)}`);
      adicionarItem(alvo, quantidade, personal);
    }

    if (manuaisBloqueadas.length > 0) {
      setError(
        'Datas não letivas na seleção manual: ' +
          manuaisBloqueadas.map((b) => `${formatarBR(b.data)} (${b.motivo})`).join('; ') +
          '. Ajuste ou remova essas datas antes de gerar.'
      );
      onShowToast('Há datas não letivas na seleção. Nenhuma aula foi criada.', 'warning');
      return;
    }

    setIsGerando(true);
    const res = await gerarAulasPelaDistribuicao({
      turmaId: turma.id,
      turmaDisciplinaId: disciplinaAtual.turmaDisciplinaId,
      professorId: disciplinaAtual.professorId ?? null,
      itens: Object.entries(novas).map(([data, item]) => ({
        data,
        quantidade: item.quantidade,
        titulo: item.titulo,
        descricao: item.descricao,
      })),
      divisoes,
      escolaId: activeSchool.id,
      calendario,
    });
    setIsGerando(false);

    if (!res.success) {
      setError(res.error);
      onShowToast(res.error || 'Falha ao gerar as aulas.', 'warning');
      return;
    }

    onShowToast(
      `${res.criadas} aula(s) criada(s) em ${disciplinaAtual.nome}. ` +
        `${substituicoes.length > 0 ? `${substituicoes.length} data(s) não letiva(s) remarcada(s): ${substituicoes.join(', ')}. ` : ''}` +
        `${res.ignoradas > 0 ? `${res.ignoradas} aula(s) já existiam na data. ` : ''}` +
        `${res.avisos.join(' ')}`,
      res.criadas > 0 ? 'success' : 'info'
    );
    setError(null);
    setSelecao({});
    setMemoQtd({});
    setPersonalizacoes({});
    setDatasManuais({});
    await carregarExistentes();
  };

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
          <h1 className="text-xl font-black text-sky-950 tracking-tight">Gerar Aulas pela Distribuição Semanal</h1>
          <p className="text-[11px] font-semibold text-slate-500">
            As datas são sugeridas pela distribuição semanal da turma. Nenhum horário fixo é usado.
          </p>
        </div>

        <button
          type="button"
          onClick={handleGerar}
          disabled={isGerando || !disciplinaAtual || totalACriar === 0}
          className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-full text-xs transition-all shadow-md flex items-center gap-2 cursor-pointer uppercase tracking-wider disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isGerando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>Gerar {totalACriar} aula(s)</span>
        </button>
      </div>

      {error && <CardMensagem tipo="error" mensagem={error} />}

      {/* Seletores e período */}
      <div className="bg-white rounded-2xl shadow-xs border border-sky-200 p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          {turmas.length > 1 ? (
          <div className="md:col-span-full">
            <label className="block text-xs font-extrabold text-sky-900 mb-1.5">Turma</label>
            <TurmasCardsSeletor turmas={turmas} turmaId={turmaId} onSelecionar={setTurmaId} />
          </div>
          ) : (
          <div className="md:col-span-full flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-black text-[#08234d]">{turmas[0]?.nome}</p>
            <button type="button" onClick={onBack} className="px-4 py-2 rounded-full border border-[#0c326f] text-[#0c326f] text-xs font-extrabold cursor-pointer">Trocar de turma</button>
          </div>
          )}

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
                  {d.nome} — Professor(a): {d.professorNome || 'sem professor(a) vinculado(a)'}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-extrabold text-sky-900 mb-1.5">Período — início</label>
            <input
              type="date"
              value={periodoInicio}
              onChange={(e) => setPeriodoInicio(e.target.value)}
              className="w-full px-4 py-2.5 text-xs font-bold border border-sky-300 rounded-xl bg-white text-sky-950 focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div>
            <label className="block text-xs font-extrabold text-sky-900 mb-1.5">Período — fim</label>
            <input
              type="date"
              value={periodoFim}
              onChange={(e) => setPeriodoFim(e.target.value)}
              className="w-full px-4 py-2.5 text-xs font-bold border border-sky-300 rounded-xl bg-white text-sky-950 focus:ring-2 focus:ring-sky-500"
            />
          </div>
        </div>

        {/* Distribuição semanal da disciplina */}
        {isLoadingDist ? (
          <CarregandoPadrao tela="distribuição semanal" compacto />
        ) : distribuicao ? (
          <div className="bg-sky-50 border border-sky-200 rounded-xl p-3.5 space-y-2">
            <p className="text-xs font-extrabold text-sky-950 flex items-center gap-2">
              <Info className="w-4 h-4 text-sky-700" />
              Distribuição semanal de {distribuicao.nomeReferencia} ({distribuicao.totalSemanal} aula(s) por semana)
            </p>
            <div className="flex flex-wrap gap-2">
              {[1, 2, 3, 4, 5, 6, 7].map((dia) => {
                const qtd = distribuicao.dias[dia] ?? 0;
                return (
                  <span
                    key={dia}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold border ${
                      qtd > 0
                        ? 'bg-white border-sky-300 text-sky-900'
                        : 'bg-slate-100 border-slate-200 text-slate-400'
                    }`}
                  >
                    {NOMES_DIAS[dia]}: {qtd}
                  </span>
                );
              })}
            </div>
            <p className="text-[11px] font-semibold text-sky-800">
              {distribuicao.fonte === 'componente'
                ? 'Distribuição pelo componente curricular da turma'
                : 'Distribuição pelo nome da disciplina'}
              {distribuicao.cargaHorariaSemanal !== null
                ? ` — carga horária semanal cadastrada: ${distribuicao.cargaHorariaSemanal}`
                : ''}
            </p>
          </div>
        ) : null}
      </div>

      {/* Calendário letivo real (calendario_escolar + periodos_letivos) */}
      <div className="bg-white rounded-2xl shadow-xs border border-sky-200 p-4 space-y-2 text-xs">
        {isLoadingCalendario ? (
          <CarregandoPadrao tela="calendário escolar" compacto />
        ) : (
          <>
            <p className="font-extrabold text-sky-950 flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-sky-700" /> Calendário letivo
            </p>
            <p className="font-semibold text-slate-600">
              {calendario?.periodo
                ? `Período letivo: ${calendario.periodo.nome} (${calendario.periodo.inicio ? formatarBR(calendario.periodo.inicio) : '—'} a ${calendario.periodo.fim ? formatarBR(calendario.periodo.fim) : '—'}).`
                : 'A turma não tem período letivo vinculado. Só o calendário escolar é usado.'}
            </p>
            {datasIgnoradas.length > 0 && (
              <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 space-y-1">
                <p className="font-extrabold text-amber-900">
                  {datasIgnoradas.length} data(s) da distribuição não são letivas e foram retiradas da lista:
                </p>
                <ul className="list-disc pl-5 font-semibold text-amber-900 space-y-0.5">
                  {datasIgnoradas.slice(0, 8).map((d) => (
                    <li key={d.data}>
                      {formatarBR(d.data)} — {d.motivo}
                    </li>
                  ))}
                  {datasIgnoradas.length > 8 && (
                    <li>e mais {datasIgnoradas.length - 8} data(s).</li>
                  )}
                </ul>
              </div>
            )}
            {calendario?.avisos.map((aviso) => (
              <p key={aviso} className="font-semibold text-slate-500">
                {aviso}
              </p>
            ))}
          </>
        )}
      </div>

      {/* Calendário / lista de datas */}
      <div className="bg-white rounded-2xl shadow-xs border border-sky-200 overflow-hidden">
        <div className="p-4 bg-sky-900 text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-sky-200" />
            <h3 className="text-xs font-extrabold uppercase tracking-wider">
              Datas do período — {formatarBR(periodoInicio)} a {formatarBR(periodoFim)}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-extrabold bg-white/10 px-3 py-1 rounded-full">
              {totalSelecionado} data(s) — {totalACriar} aula(s) a criar
            </span>
            <button
              type="button"
              onClick={carregarExistentes}
              disabled={isLoadingExistentes}
              className="text-[11px] font-extrabold bg-white/10 hover:bg-white/20 px-3 py-1 rounded-full flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3 h-3" /> Recarregar
            </button>
          </div>
        </div>

        <div className="p-3 flex flex-col sm:flex-row items-start sm:items-center gap-2 border-b border-sky-100 bg-sky-50">
          <span className="text-[11px] font-extrabold text-sky-900 uppercase tracking-wider">
            Adicionar data manual:
          </span>
          <input
            type="date"
            value={manualData}
            onChange={(e) => setManualData(e.target.value)}
            className="px-3 py-1.5 text-xs font-bold border border-sky-300 rounded-full bg-white text-sky-950"
          />
          <button
            type="button"
            onClick={adicionarDataManual}
            className="px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider bg-sky-700 hover:bg-sky-800 text-white rounded-full flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" /> Adicionar
          </button>
          <span className="text-[11px] font-semibold text-slate-600 flex items-center gap-1">
            <MousePointerClick className="w-3.5 h-3.5" />
            Duplo clique na data para definir a quantidade de aulas.
          </span>
        </div>

        <div className="p-3 flex flex-wrap items-center gap-2 border-b border-sky-100 bg-white">
          <button
            type="button"
            onClick={selecionarTodas}
            disabled={linhas.length === 0}
            className="px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider bg-emerald-600 hover:bg-emerald-700 text-white rounded-full flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Check className="w-3 h-3" /> Selecionar todas
          </button>
          <button
            type="button"
            onClick={desmarcarTodas}
            disabled={totalSelecionado === 0}
            className="px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-full flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <X className="w-3 h-3" /> Desmarcar todas
          </button>
          <span className="text-[11px] font-semibold text-slate-600">
            As quantidades e os títulos de cada data são mantidos.
          </span>
        </div>

        <div className="p-4 border-b border-sky-100 bg-sky-50/50 space-y-3">
          <p className="text-[11px] font-extrabold text-sky-900 uppercase tracking-wider">
            Aula personalizada (opcional)
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="text"
              value={tituloGeral}
              maxLength={LIMITE_TITULO_AULA}
              onChange={(e) => setTituloGeral(e.target.value)}
              placeholder="Título da aula"
              aria-label="Título da aula"
              className="w-full px-4 py-2 text-xs font-bold border border-sky-300 rounded-xl bg-white text-sky-950 focus:ring-2 focus:ring-sky-500"
            />
            <textarea
              rows={2}
              value={descricaoGeral}
              onChange={(e) => setDescricaoGeral(e.target.value)}
              placeholder="Descrição / conteúdo da aula"
              aria-label="Descrição da aula"
              className="w-full px-4 py-2 text-xs font-semibold border border-sky-300 rounded-xl bg-white text-sky-950 focus:ring-2 focus:ring-sky-500"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={aplicarPersonalizacaoGeral}
              disabled={totalSelecionado === 0}
              className="px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider bg-sky-700 hover:bg-sky-800 text-white rounded-full cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Aplicar às {totalSelecionado} data(s) selecionada(s)
            </button>
            <span className="text-[11px] font-semibold text-slate-600">
              Para ajustar uma data, use o duplo clique na linha.
            </span>
          </div>
        </div>

        {isLoadingBase ? (
          <CarregandoPadrao tela="disciplinas" className="border-0 rounded-none" />
        ) : linhas.length === 0 ? (
          <div className="p-10 text-center text-xs font-semibold text-slate-600">
            {distribuicao
              ? 'Nenhuma data deste período tem aula prevista na distribuição semanal. Ajuste o período ou adicione uma data manual.'
              : 'Selecione turma e disciplina para ver as datas sugeridas.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-sky-100 text-sky-950 font-extrabold">
                <tr>
                  <th className="py-2.5 px-3 border-b border-r border-sky-300 w-16 text-center">Usar</th>
                  <th className="py-2.5 px-3 border-b border-r border-sky-300">Data</th>
                  <th className="py-2.5 px-3 border-b border-r border-sky-300">Dia</th>
                  <th className="py-2.5 px-3 border-b border-r border-sky-300 text-center w-36">
                    Previstas na distribuição
                  </th>
                  <th className="py-2.5 px-3 border-b border-r border-sky-300 text-center w-32">Já cadastradas</th>
                  <th className="py-2.5 px-3 border-b border-r border-sky-300 text-center w-32">Aulas</th>
                  <th className="py-2.5 px-3 border-b border-sky-300 text-center w-24">A criar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {linhasVisiveis.map((linha) => {
                  const selecionada = selecao[linha.data] !== undefined;
                  const qtd = selecao[linha.data] ?? 0;
                  const jaTem = existentes[linha.data] ?? 0;
                  const aCriar = selecionada ? Math.max(0, qtd - jaTem) : 0;

                  return (
                    <tr
                      key={linha.data}
                      onDoubleClick={() => abrirModal(linha.data)}
                      className={`transition-colors cursor-pointer ${
                        selecionada ? 'bg-emerald-50/60 hover:bg-emerald-50' : 'hover:bg-sky-50/60'
                      }`}
                      title="Duplo clique para definir a quantidade de aulas"
                    >
                      <td className="py-2 px-3 border-r border-slate-200 text-center">
                        <button
                          type="button"
                          onClick={() => alternarData(linha.data)}
                          aria-label={`Selecionar ${formatarBR(linha.data)}`}
                          className={`w-6 h-6 rounded-md border-2 flex items-center justify-center cursor-pointer ${
                            selecionada
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-white border-slate-300 text-transparent'
                          }`}
                        >
                          <Check className="w-4 h-4" />
                        </button>
                      </td>
                      <td className="py-2 px-3 border-r border-slate-200 font-mono font-extrabold text-slate-900">
                        {formatarBR(linha.data)}
                        {!linha.sugerida && (
                          <span className="ml-2 text-[10px] font-black uppercase text-amber-700 bg-amber-100 border border-amber-300 px-1.5 py-0.2 rounded-full">
                            manual
                          </span>
                        )}
                        {selecionada && personalizacoes[linha.data]?.titulo && (
                          <span className="block text-[11px] font-bold text-sky-800 truncate max-w-[220px]">
                            {personalizacoes[linha.data].titulo}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 border-r border-slate-200 font-bold text-slate-700">
                        {NOMES_DIAS[linha.diaSemana]}
                      </td>
                      <td className="py-2 px-3 border-r border-slate-200 text-center font-mono font-bold text-sky-800">
                        {linha.previstas > 0 ? linha.previstas : '—'}
                      </td>
                      <td className="py-2 px-3 border-r border-slate-200 text-center font-mono font-bold text-slate-700">
                        {jaTem}
                      </td>
                      <td className="py-2 px-3 border-r border-slate-200 text-center">
                        <input
                          type="number"
                          min={1}
                          step={1}
                          value={selecionada ? qtd : ''}
                          disabled={!selecionada}
                          onClick={(e) => e.stopPropagation()}
                          onDoubleClick={(e) => e.stopPropagation()}
                          onChange={(e) => {
                            const n = Number(e.target.value);
                            if (!Number.isInteger(n) || n < 1) {
                              setSelecao((prev) => ({ ...prev, [linha.data]: 1 }));
                              return;
                            }
                            setSelecao((prev) => ({ ...prev, [linha.data]: n }));
                          }}
                          placeholder="—"
                          aria-label={`Aulas em ${formatarBR(linha.data)}`}
                          className="w-20 px-2 py-1 text-xs text-center border border-slate-300 rounded-full font-mono font-extrabold bg-white text-slate-900 focus:ring-2 focus:ring-sky-500 disabled:bg-slate-100 disabled:text-slate-400"
                        />
                      </td>
                      <td className="py-2 px-3 text-center font-mono font-extrabold text-emerald-700">
                        {aCriar > 0 ? aCriar : '—'}
                        {selecionada && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              removerData(linha.data);
                            }}
                            aria-label={`Remover ${formatarBR(linha.data)}`}
                            className="ml-1 inline-flex items-center text-rose-600 hover:text-rose-800 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {linhas.length > linhasVisiveis.length && (
              <div className="p-3 text-center border-t border-sky-100">
                <button
                  type="button"
                  onClick={() => setLimiteLinhas((n) => n + 120)}
                  className="px-4 py-2 text-[11px] font-extrabold uppercase tracking-wider bg-sky-700 hover:bg-sky-800 text-white rounded-full cursor-pointer"
                >
                  Mostrar mais datas ({linhasVisiveis.length} de {linhas.length})
                </button>
              </div>
            )}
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
          onClick={handleGerar}
          disabled={isGerando || !disciplinaAtual || totalACriar === 0}
          className="px-8 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-full text-xs transition-all shadow-md flex items-center gap-2 cursor-pointer uppercase tracking-wider disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isGerando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>GERAR AULAS ({totalACriar})</span>
        </button>
      </div>

      {/* Modal de quantidade (duplo clique) */}
      {modalData && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full shadow-2xl border border-sky-200 overflow-hidden">
            <div className="p-4 bg-sky-900 text-white flex items-center justify-between">
              <h3 className="font-extrabold text-sm uppercase tracking-wide">
                Aulas em {formatarBR(modalData)} — {NOMES_DIAS[diaDaSemana(modalData)]}
              </h3>
              <button
                type="button"
                onClick={() => setModalData(null)}
                className="text-sky-200 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <label className="block text-xs font-extrabold text-sky-900">Quantidade de aulas</label>
              <input
                type="number"
                min={1}
                step={1}
                autoFocus
                value={modalQtd}
                onChange={(e) => setModalQtd(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') confirmarModal();
                  if (e.key === 'Escape') setModalData(null);
                }}
                className="w-full px-4 py-2.5 text-sm font-extrabold text-center border border-sky-300 rounded-xl bg-white text-sky-950 focus:ring-2 focus:ring-sky-500"
              />
              <p className="text-[11px] font-semibold text-slate-600">
                Já cadastradas nesta data: {existentes[modalData] ?? 0}. A quantidade informada é o total
                desejado para a data; o sistema cria apenas o que falta.
              </p>
              <label className="block text-xs font-extrabold text-sky-900 pt-1">Título da aula (opcional)</label>
              <input
                type="text"
                value={modalTitulo}
                maxLength={LIMITE_TITULO_AULA}
                onChange={(e) => setModalTitulo(e.target.value)}
                className="w-full px-4 py-2 text-xs font-bold border border-sky-300 rounded-xl bg-white text-sky-950 focus:ring-2 focus:ring-sky-500"
              />
              <label className="block text-xs font-extrabold text-sky-900">Descrição / conteúdo (opcional)</label>
              <textarea
                rows={3}
                value={modalDescricao}
                onChange={(e) => setModalDescricao(e.target.value)}
                className="w-full px-4 py-2 text-xs font-semibold border border-sky-300 rounded-xl bg-white text-sky-950 focus:ring-2 focus:ring-sky-500"
              />
              {distribuicao && (distribuicao.dias[diaDaSemana(modalData)] ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => setModalQtd(String(distribuicao.dias[diaDaSemana(modalData)]))}
                  className="text-[11px] font-extrabold text-sky-800 underline cursor-pointer"
                >
                  Usar a quantidade da distribuição ({distribuicao.dias[diaDaSemana(modalData)]})
                </button>
              )}
            </div>

            <div className="p-4 bg-slate-100 border-t border-slate-200 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setModalData(null)}
                className="px-5 py-2.5 text-xs font-bold text-slate-700 bg-white hover:bg-slate-200 border border-slate-300 rounded-full cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmarModal}
                className="px-6 py-2.5 text-xs font-black text-white bg-emerald-600 hover:bg-emerald-700 rounded-full shadow-md cursor-pointer uppercase tracking-wider"
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/** 1 = segunda ... 7 = domingo (mesma regra da API). */
function diaDaSemana(iso: string): number {
  const [ano, mes, dia] = String(iso).slice(0, 10).split('-').map(Number);
  const d = new Date(Date.UTC(ano, (mes || 1) - 1, dia || 1));
  const js = d.getUTCDay();
  return js === 0 ? 7 : js;
}
