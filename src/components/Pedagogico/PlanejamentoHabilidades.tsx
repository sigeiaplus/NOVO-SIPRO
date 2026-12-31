import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpenCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  NotebookPen,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import {
  criarHabilidade,
  fetchFiltrosHabilidades,
  listarHabilidades,
  type Habilidade,
} from '../../lib/planejamentoApi';
import {
  confirmarAcao,
  iniciarProcessando,
  mostrarErro,
  mostrarSucesso,
  pararProcessando,
} from '../../lib/toastGlobal';

/**
 * Programa Pedagógico › Planejamento › Habilidades.
 *
 * Submódulo Planejamento dentro do Programa Pedagógico: Habilidades é a tela
 * pronta; Plano de Ensino e Plano de Aula aparecem como espaço em
 * breve, sem clique para tela morta. Secretaria cria habilidade nova;
 * professor só consulta (podeCriar vem do servidor e pode ser travado
 * pela prop). Filtros de etapa/componente/busca e paginação no
 * servidor, pela Edge admin-planejamento.
 */

interface PlanejamentoHabilidadesProps {
  escolaId: string;
  onNavigate: (view: string) => void;
  /** Trava extra de quem chama; o servidor continua mandando. */
  podeCriar?: boolean;
}

const POR_PAGINA = 20;

const maiusculas = (valor: string) => valor.toLocaleUpperCase('pt-BR');

/** Etapa agregada gravada -> nome na tela. Sem citar origem. */
const ROTULO_ETAPA_AGREGADA: Record<string, string> = {
  educacao_infantil: 'Educação Infantil',
  ensino_fundamental: 'Ensino Fundamental',
  ensino_medio: 'Ensino Médio',
};
const rotuloEtapaAgregada = (valor: string) =>
  ROTULO_ETAPA_AGREGADA[valor] ?? valor.replace(/_/g, ' ');

/** Etapas (anos) de cada etapa agregada, na ordem: 1º, 2º, ... */
const ETAPAS_POR_AGREGADA: Record<string, number[]> = {
  educacao_infantil: [1, 2, 3],
  ensino_fundamental: [1, 2, 3, 4, 5, 6, 7, 8, 9],
  ensino_medio: [1, 2, 3],
};
const rotuloEtapaAno = (agregada: string, numero: number) =>
  agregada === 'educacao_infantil' ? `${numero}º` : `${numero}º ano`;

const rotuloComponente = (valor: string) => {
  const conhecido: Record<string, string> = {
    lingua_portuguesa: 'Língua Portuguesa',
    lingua_inglesa: 'Língua Inglesa',
    educacao_fisica: 'Educação Física',
    ensino_religioso: 'Ensino Religioso',
    matematica: 'Matemática',
    ciencias: 'Ciências',
    historia: 'História',
    geografia: 'Geografia',
    arte: 'Arte',
    computacao: 'Computação',
  };
  if (conhecido[valor]) return conhecido[valor];
  const texto = valor.replace(/_/g, ' ').trim();
  return texto ? texto.charAt(0).toLocaleUpperCase('pt-BR') + texto.slice(1) : valor;
};

const comContagem = (rotulo: string, total?: number) =>
  total ? `${rotulo} (${total.toLocaleString('pt-BR')})` : rotulo;

const classeCampo =
  'w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-[#0C326F] focus:ring-2 focus:ring-[#0C326F]/15';
const classeRotulo = 'block text-[11px] font-black uppercase tracking-wider text-slate-500';

interface FormHabilidade {
  codigo: string;
  descricao: string;
  etapa: string;
  anos: string;
  componente: string;
}

const FORM_VAZIO: FormHabilidade = {
  codigo: '',
  descricao: '',
  etapa: '',
  anos: '',
  componente: '',
};

export const PlanejamentoHabilidades: React.FC<PlanejamentoHabilidadesProps> = ({
  escolaId,
  onNavigate,
  podeCriar: podeCriarProp,
}) => {
  const [etapas, setEtapas] = useState<string[]>([]);
  const [componentes, setComponentes] = useState<string[]>([]);
  const [contagensAgregada, setContagensAgregada] = useState<Record<string, number>>({});
  const [contagensEtapa, setContagensEtapa] = useState<Record<string, number>>({});
  const [podeCriarServidor, setPodeCriarServidor] = useState(false);
  const podeCriar = (podeCriarProp ?? true) && podeCriarServidor;

  const [etapa, setEtapa] = useState('');
  const [etapaAno, setEtapaAno] = useState('');
  const [componente, setComponente] = useState('');
  const [buscaDigitada, setBuscaDigitada] = useState('');
  const [busca, setBusca] = useState('');
  const [pagina, setPagina] = useState(1);
  const [recarregar, setRecarregar] = useState(0);

  const [habilidades, setHabilidades] = useState<Habilidade[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPaginas, setTotalPaginas] = useState(1);
  const [carregando, setCarregando] = useState(true);
  const [erroLista, setErroLista] = useState('');
  const [detalheId, setDetalheId] = useState('');

  const [formAberto, setFormAberto] = useState(false);
  const [form, setForm] = useState<FormHabilidade>(FORM_VAZIO);
  const [salvando, setSalvando] = useState(false);

  const sequenciaRef = useRef(0);

  // Busca com respiro: digitar não dispara uma consulta por letra.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setBusca(buscaDigitada.trim());
      setPagina(1);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [buscaDigitada]);

  useEffect(() => {
    if (!escolaId) return;
    let cancelado = false;
    fetchFiltrosHabilidades(escolaId).then((res) => {
      if (cancelado || res.error || !res.data) return;
      setEtapas(res.data.etapas);
      setComponentes(res.data.componentes);
      setContagensAgregada(res.data.contagensEtapaAgregada);
      setContagensEtapa(res.data.contagensEtapa);
      setPodeCriarServidor(res.data.podeCriar);
    });
    return () => { cancelado = true; };
  }, [escolaId, recarregar]);

  const carregarLista = useCallback(async () => {
    if (!escolaId) return;
    const sequencia = ++sequenciaRef.current;
    setCarregando(true);
    const res = await listarHabilidades(escolaId, {
      etapa,
      etapaAno,
      componente,
      busca,
      pagina,
      porPagina: POR_PAGINA,
    });
    if (sequencia !== sequenciaRef.current) return;
    setCarregando(false);
    if (res.error || !res.data) {
      setErroLista(res.error || 'Não foi possível carregar as habilidades.');
      setHabilidades([]);
      setTotal(0);
      setTotalPaginas(1);
      return;
    }
    setErroLista('');
    setHabilidades(res.data.habilidades);
    setTotal(res.data.total);
    setTotalPaginas(res.data.totalPaginas);
    setPodeCriarServidor(res.data.podeCriar);
    if (res.data.total > 0 && pagina > res.data.totalPaginas) {
      setPagina(res.data.totalPaginas);
    }
  }, [escolaId, etapa, etapaAno, componente, busca, pagina]);

  useEffect(() => { void carregarLista(); }, [carregarLista, recarregar]);

  const temFiltro = Boolean(etapa || etapaAno || componente || buscaDigitada.trim());
  const limparFiltros = () => {
    setEtapa('');
    setEtapaAno('');
    setComponente('');
    setBuscaDigitada('');
    setPagina(1);
  };
  // Etapas (anos) da agregada escolhida; sem agregada, o seletor
  // espera a escolha para não misturar 1º do Fundamental com 1º do Médio.
  const etapasAno = etapa ? (ETAPAS_POR_AGREGADA[etapa] ?? []) : [];

  const formValido = Boolean(
    form.codigo.trim() && form.descricao.trim() && form.etapa.trim()
    && form.anos.trim() && form.componente.trim(),
  );

  const fecharForm = () => {
    if (salvando) return;
    setFormAberto(false);
    setForm(FORM_VAZIO);
  };

  const salvar = async () => {
    if (!formValido || salvando || !podeCriar) return;
    // Etapa/componente vindos do seletor já estão no formato gravado;
    // digitados à mão salvam em maiúsculas, como o resto do formulário.
    const nova = {
      codigo: maiusculas(form.codigo.trim()),
      descricao: maiusculas(form.descricao.trim()),
      etapa: etapas.includes(form.etapa) ? form.etapa : maiusculas(form.etapa.trim()),
      anos: form.anos.split(/[,;]/).map((ano) => maiusculas(ano.trim())).filter(Boolean),
      componente: componentes.includes(form.componente)
        ? form.componente
        : maiusculas(form.componente.trim()),
    };

    const resposta = await confirmarAcao({
      titulo: 'Atenção',
      mensagem: `Criar a habilidade ${nova.codigo}?`,
      rotuloConfirmar: 'Criar habilidade',
      detalhes: [
        nova.descricao,
        `${nova.etapa} · ${nova.anos.join(', ')} · ${nova.componente}`,
      ],
    });
    if (!resposta.confirmado) return;

    setSalvando(true);
    iniciarProcessando();
    const res = await criarHabilidade(escolaId, nova);
    pararProcessando();
    setSalvando(false);

    if (res.error) {
      mostrarErro(res.error, 'Erro');
      return;
    }
    mostrarSucesso(`Habilidade ${nova.codigo} criada com sucesso.`, 'Sucesso');
    setFormAberto(false);
    setForm(FORM_VAZIO);
    // Cai na lista já filtrada pela habilidade criada, para ela aparecer.
    setEtapa(nova.etapa);
    setEtapaAno('');
    setComponente(nova.componente);
    setBuscaDigitada('');
    setBusca('');
    setPagina(1);
    setDetalheId(res.data?.id ?? '');
    setRecarregar((valor) => valor + 1);
  };

  const inicioFaixa = total === 0 ? 0 : (pagina - 1) * POR_PAGINA + 1;
  const fimFaixa = Math.min(total, inicioFaixa + habilidades.length - 1);

  return (
    <div className="space-y-5 pb-12">
      {/* Topo do submódulo */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="flex items-center gap-2 text-xl font-black tracking-tight text-slate-900 sm:text-2xl">
            <NotebookPen className="h-6 w-6 shrink-0 text-[#12A437]" />
            <span>Planejamento</span>
          </h1>
          <p className="text-sm font-semibold text-slate-600">
            Habilidades para montar o plano de ensino e os planos de aula.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('modulo-programa-pedagogico')}
          className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-[#0C326F]/25 bg-white px-3.5 py-2 text-xs font-extrabold text-[#0C326F] transition-colors hover:bg-[#eef4fb]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Voltar para Programa Pedagógico</span>
        </button>
      </div>

      {/* Espaços do Planejamento: Habilidades pronta, os planos em breve.
          Card em breve não clica: nada de tela morta. */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <div className="space-y-3 rounded-2xl border-2 border-[#12A437] bg-white p-5">
          <div className="flex items-start justify-between gap-2">
            <div className="rounded-xl bg-[#eef4fb] p-3 text-[#0C326F]">
              <ListChecks className="h-6 w-6" />
            </div>
            <span className="rounded-md bg-[#12A437] px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">
              Você está aqui
            </span>
          </div>
          <div className="space-y-1">
            <p className="text-sm font-black text-slate-900">Habilidades</p>
            <p className="text-xs font-medium leading-relaxed text-slate-500">
              Consulte por etapa agregada, etapa, componente, código ou texto
              {total > 0 ? ` — ${total} ${total === 1 ? 'habilidade' : 'habilidades'} no filtro atual` : ''}.
            </p>
          </div>
        </div>

        <div aria-disabled="true" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-start justify-between gap-2">
            <div className="rounded-xl bg-slate-100 p-3 text-slate-500">
              <BookOpenCheck className="h-6 w-6" />
            </div>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-slate-500">
              Em breve
            </span>
          </div>
          <div className="space-y-1">
            <p className="text-sm font-black text-slate-900">Plano de Ensino</p>
            <p className="text-xs font-medium leading-relaxed text-slate-500">
              O que será trabalhado ao longo do ano letivo, por etapa e componente.
            </p>
          </div>
        </div>

        <div aria-disabled="true" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-start justify-between gap-2">
            <div className="rounded-xl bg-slate-100 p-3 text-slate-500">
              <NotebookPen className="h-6 w-6" />
            </div>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-slate-500">
              Em breve
            </span>
          </div>
          <div className="space-y-1">
            <p className="text-sm font-black text-slate-900">Plano de Aula</p>
            <p className="text-xs font-medium leading-relaxed text-slate-500">
              As aulas planejadas pelo professor, ligadas às habilidades.
            </p>
          </div>
        </div>
      </div>

      {/* Habilidades */}
      <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-black tracking-tight text-slate-900">Habilidades</h2>
            <p className="text-xs font-semibold text-slate-500" aria-live="polite">
              {carregando
                ? 'Carregando habilidades...'
                : total === 1
                  ? '1 habilidade encontrada'
                  : `${total} habilidades encontradas`}
            </p>
          </div>
          {podeCriar && (
            <button
              type="button"
              onClick={() => setFormAberto(true)}
              className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl bg-[#12A437] px-4 py-2.5 text-xs font-extrabold text-white transition-opacity hover:opacity-90"
            >
              <Plus className="h-4 w-4" />
              <span>Nova habilidade</span>
            </button>
          )}
        </div>

        {/* Filtros: select simples, substituído pelo seletor próprio global. */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_0.8fr_1fr_1.4fr_auto]">
          <div className="space-y-1.5">
            <label htmlFor="planejamento-etapa-agregada" className={classeRotulo}>Etapa agregada</label>
            <select
              id="planejamento-etapa-agregada"
              value={etapa}
              onChange={(e) => { setEtapa(e.target.value); setEtapaAno(''); setPagina(1); }}
              className={classeCampo}
            >
              <option value="">Todas as etapas agregadas</option>
              {etapas.map((opcao) => (
                <option key={opcao} value={opcao}>
                  {comContagem(rotuloEtapaAgregada(opcao), contagensAgregada[opcao])}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="planejamento-etapa" className={classeRotulo}>Etapa</label>
            <select
              id="planejamento-etapa"
              value={etapaAno}
              disabled={!etapa}
              onChange={(e) => { setEtapaAno(e.target.value); setPagina(1); }}
              className={`${classeCampo} disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400`}
            >
              <option value="">{etapa ? 'Todas as etapas' : 'Escolha a etapa agregada'}</option>
              {etapasAno.map((numero) => (
                <option key={numero} value={String(numero)}>
                  {comContagem(
                    rotuloEtapaAno(etapa, numero),
                    contagensEtapa[`${etapa}|${numero}`],
                  )}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="planejamento-componente" className={classeRotulo}>Componente</label>
            <select
              id="planejamento-componente"
              value={componente}
              onChange={(e) => { setComponente(e.target.value); setPagina(1); }}
              className={classeCampo}
            >
              <option value="">Todos os componentes</option>
              {componentes.map((opcao) => (
                <option key={opcao} value={opcao}>{rotuloComponente(opcao)}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
            <label htmlFor="planejamento-busca" className={classeRotulo}>Buscar</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="planejamento-busca"
                type="search"
                value={buscaDigitada}
                onChange={(e) => setBuscaDigitada(e.target.value)}
                placeholder="Código ou texto da habilidade"
                className={`${classeCampo} pl-9`}
              />
            </div>
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={limparFiltros}
              disabled={!temFiltro}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#0C326F]/25 bg-[#eef4fb] px-3.5 py-2.5 text-xs font-extrabold text-[#0C326F] transition-opacity disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Limpar</span>
            </button>
          </div>
        </div>

        {erroLista ? (
          <div className="space-y-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-center">
            <p className="text-sm font-bold text-red-800">{erroLista}</p>
            <button
              type="button"
              onClick={() => setRecarregar((valor) => valor + 1)}
              className="cursor-pointer rounded-xl bg-[#0C326F] px-4 py-2 text-xs font-extrabold text-white"
            >
              Tentar novamente
            </button>
          </div>
        ) : carregando && habilidades.length === 0 ? (
          <div className="space-y-3" aria-hidden="true">
            {[0, 1, 2].map((linha) => (
              <div key={linha} className="h-20 animate-pulse rounded-2xl bg-slate-100" />
            ))}
          </div>
        ) : habilidades.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-center">
            <p className="text-sm font-black text-slate-800">Nenhuma habilidade encontrada</p>
            <p className="mt-1 text-xs font-medium text-slate-500">
              Ajuste a etapa agregada, a etapa, o componente ou o texto da busca.
            </p>
          </div>
        ) : (
          <ul className={`space-y-3 ${carregando ? 'opacity-60' : ''}`}>
            {habilidades.map((habilidade) => {
              const aberto = detalheId === habilidade.id;
              const meta = [
                habilidade.etapa ? rotuloEtapaAgregada(habilidade.etapa) : '',
                habilidade.anos
                  .map((ano) => {
                    const numero = Number(String(ano).match(/\d+/)?.[0]);
                    return numero
                      ? rotuloEtapaAno(habilidade.etapa, numero)
                      : ano;
                  })
                  .join(', '),
                habilidade.componente ? rotuloComponente(habilidade.componente) : '',
              ].filter(Boolean).join(' · ');
              return (
                <li
                  key={habilidade.id || habilidade.codigo}
                  className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
                >
                  <button
                    type="button"
                    onClick={() => setDetalheId(aberto ? '' : habilidade.id)}
                    aria-expanded={aberto}
                    className="flex w-full cursor-pointer items-start gap-3 p-4 text-left transition-colors hover:bg-[#eef4fb]/60"
                  >
                    <span className="shrink-0 rounded-lg bg-[#0C326F] px-2 py-1 text-[11px] font-black tracking-wide text-white">
                      {habilidade.codigo || 'SEM CÓDIGO'}
                    </span>
                    <span className="min-w-0 flex-1 space-y-1">
                      <span className="block break-words text-sm font-semibold leading-relaxed text-slate-800">
                        {habilidade.descricao}
                      </span>
                      {meta && (
                        <span className="block break-words text-xs font-semibold text-slate-500">
                          {meta}
                        </span>
                      )}
                      {habilidade.criadaNaEscola && (
                        <span className="inline-block rounded-md bg-[#12A437]/10 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#0e8a2e]">
                          Criada na escola
                        </span>
                      )}
                    </span>
                    <ChevronDown
                      className={`mt-1 h-4 w-4 shrink-0 text-[#0C326F] transition-transform ${aberto ? 'rotate-180' : ''}`}
                    />
                  </button>

                  {aberto && (
                    <div className="grid grid-cols-1 gap-4 border-t border-slate-100 bg-[#eef4fb]/50 p-4 sm:grid-cols-2">
                      <div className="min-w-0 space-y-1">
                        <p className={classeRotulo}>Unidade temática</p>
                        <p className="break-words text-sm font-semibold text-slate-800">
                          {habilidade.unidadeTematica || 'Não informada'}
                        </p>
                      </div>
                      <div className="min-w-0 space-y-1.5">
                        <p className={classeRotulo}>Objetos de conhecimento</p>
                        {habilidade.objetos.length > 0 ? (
                          <ul className="space-y-1">
                            {habilidade.objetos.map((objeto) => (
                              <li
                                key={objeto}
                                className="break-words text-sm font-semibold text-slate-800"
                              >
                                {objeto}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-sm font-semibold text-slate-800">Não informados</p>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {/* Paginação */}
        {total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <p className="text-xs font-semibold text-slate-500">
              Mostrando {inicioFaixa}–{fimFaixa} de {total}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPagina((valor) => Math.max(1, valor - 1))}
                disabled={pagina <= 1 || carregando}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#0C326F]/25 bg-white px-3 py-2 text-xs font-extrabold text-[#0C326F] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Anterior</span>
              </button>
              <span className="px-1 text-xs font-black text-slate-700">
                Página {pagina} de {totalPaginas}
              </span>
              <button
                type="button"
                onClick={() => setPagina((valor) => Math.min(totalPaginas, valor + 1))}
                disabled={pagina >= totalPaginas || carregando}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#0C326F]/25 bg-white px-3 py-2 text-xs font-extrabold text-[#0C326F] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span>Próxima</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Nova habilidade (só secretaria): modal centralizado, maiúsculas,
          salvar travado sem os obrigatórios. */}
      {formAberto && podeCriar && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-3 sm:items-center"
          onClick={fecharForm}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Nova habilidade"
            className="max-h-[92vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-3xl bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-black tracking-tight text-slate-900">Nova habilidade</h2>
                <p className="text-xs font-semibold text-slate-500">
                  Preencha todos os campos para salvar.
                </p>
              </div>
              <button
                type="button"
                onClick={fecharForm}
                disabled={salvando}
                aria-label="Fechar"
                className="shrink-0 cursor-pointer rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 disabled:opacity-40"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <label htmlFor="nova-habilidade-codigo" className={classeRotulo}>Código *</label>
                <input
                  id="nova-habilidade-codigo"
                  value={form.codigo}
                  onChange={(e) => setForm({ ...form, codigo: maiusculas(e.target.value) })}
                  placeholder="EX.: EF08HI01"
                  className={classeCampo}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="nova-habilidade-descricao" className={classeRotulo}>Descrição *</label>
                <textarea
                  id="nova-habilidade-descricao"
                  value={form.descricao}
                  onChange={(e) => setForm({ ...form, descricao: maiusculas(e.target.value) })}
                  placeholder="DESCREVA A HABILIDADE"
                  rows={4}
                  className={`${classeCampo} resize-y`}
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="nova-habilidade-etapa" className={classeRotulo}>Etapa *</label>
                  {etapas.length > 0 ? (
                    <select
                      id="nova-habilidade-etapa"
                      value={form.etapa}
                      onChange={(e) => setForm({ ...form, etapa: e.target.value })}
                      className={classeCampo}
                    >
                      <option value="">Selecione a etapa</option>
                      {etapas.map((opcao) => (
                        <option key={opcao} value={opcao}>{rotuloEtapaAgregada(opcao)}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      id="nova-habilidade-etapa"
                      value={form.etapa}
                      onChange={(e) => setForm({ ...form, etapa: maiusculas(e.target.value) })}
                      placeholder="EX.: ENSINO FUNDAMENTAL"
                      className={classeCampo}
                    />
                  )}
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="nova-habilidade-anos" className={classeRotulo}>Anos *</label>
                  <input
                    id="nova-habilidade-anos"
                    value={form.anos}
                    onChange={(e) => setForm({ ...form, anos: maiusculas(e.target.value) })}
                    placeholder="EX.: 8º ANO"
                    className={classeCampo}
                  />
                  <p className="text-[11px] font-medium text-slate-400">
                    Mais de um ano: separe por vírgula.
                  </p>
                </div>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="nova-habilidade-componente" className={classeRotulo}>Componente *</label>
                {componentes.length > 0 ? (
                  <select
                    id="nova-habilidade-componente"
                    value={form.componente}
                    onChange={(e) => setForm({ ...form, componente: e.target.value })}
                    className={classeCampo}
                  >
                    <option value="">Selecione o componente</option>
                    {componentes.map((opcao) => (
                      <option key={opcao} value={opcao}>{opcao}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    id="nova-habilidade-componente"
                    value={form.componente}
                    onChange={(e) => setForm({ ...form, componente: maiusculas(e.target.value) })}
                    placeholder="EX.: HISTÓRIA"
                    className={classeCampo}
                  />
                )}
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={fecharForm}
                disabled={salvando}
                className="cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-extrabold text-slate-700 disabled:opacity-40"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void salvar()}
                disabled={!formValido || salvando}
                className="cursor-pointer rounded-xl bg-[#12A437] px-4 py-2.5 text-xs font-extrabold text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
              >
                {salvando ? 'Salvando...' : 'Salvar habilidade'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
