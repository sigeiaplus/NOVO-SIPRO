import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight,
  Clock, Copy, Edit3, Eye, Layers, Link2, Lock, Plus, Save, Search,
  Trash2, Users, X,
} from 'lucide-react';
import { School } from '../../types/student';
import {
  BaseCalendario, Calendario, EventoCalendario, TIPOS_CALENDARIO,
  TipoCalendario, contarDiasLetivos, duplicarCalendario,
  excluirCalendario, excluirEventoCalendario, fetchBaseCalendario,
  fetchEventosCalendario, rotuloTipoCalendario, salvarCalendario,
  salvarEventoCalendario,
} from '../../lib/calendarioEscolarApi';
import { confirmarAcao, iniciarProcessando, pararProcessando } from '../../lib/toastGlobal';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';
import { ordenarTurmas } from '../../lib/ordenacao';

interface Props {
  activeSchool?: School;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning') => void;
  anoLetivoPeriodoId?: string;
  anoLetivo?: number;
  anoLetivoSituacao?: string;
}

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const br = (iso?: string) => {
  if (!iso) return '—';
  const [a, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
};
const isoDe = (ano: number, mes: number, dia: number) =>
  `${ano}-${String(mes + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;

interface FormCalendario {
  id: string;
  nome: string;
  descricao: string;
  programaCurricularId: string;
  parametroId: string;
  metaDiasLetivos: number;
  dataInicio: string;
  dataFim: string;
  situacao: string;
  turmaIds: string[];
}

interface FormData {
  id: string;
  tipo: TipoCalendario;
  titulo: string;
  data: string;
  dataFim: string;
  horaInicio: string;
  horaFim: string;
  diaLetivo: boolean;
  observacao: string;
}

const formDataVazio = (data: string): FormData => ({
  id: '', tipo: 'feriado_nacional', titulo: '', data, dataFim: data,
  horaInicio: '', horaFim: '', diaLetivo: false, observacao: '',
});

const inputCls = 'w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-white disabled:bg-slate-50';
const labelCls = 'block text-[11px] font-extrabold text-slate-700 mb-1';

export const CalendarioEscolar: React.FC<Props> = ({
  activeSchool, onShowToast, anoLetivoPeriodoId, anoLetivo,
}) => {
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState('');
  const [base, setBase] = useState<BaseCalendario | null>(null);
  const [calendarioAbertoId, setCalendarioAbertoId] = useState('');
  const [eventos, setEventos] = useState<EventoCalendario[]>([]);
  const [carregandoDatas, setCarregandoDatas] = useState(false);
  const [mesRef, setMesRef] = useState<{ ano: number; mes: number }>(() => {
    const hoje = new Date();
    return { ano: anoLetivo || hoje.getFullYear(), mes: hoje.getMonth() };
  });
  const [busca, setBusca] = useState('');
  const [filtroTipo, setFiltroTipo] = useState('TODOS');
  const [turmaResumo, setTurmaResumo] = useState('');
  const [formCalendario, setFormCalendario] = useState<FormCalendario | null>(null);
  const [formCalendarioInicial, setFormCalendarioInicial] = useState('');
  const [form, setForm] = useState<FormData | null>(null);
  const [formInicial, setFormInicial] = useState('');
  const [visualizando, setVisualizando] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const encerrado = base?.anoLetivo?.encerrado === true;
  const calendarios = useMemo(() => base?.calendarios ?? [], [base]);
  const calendarioAberto = useMemo(
    () => calendarios.find((c) => c.id === calendarioAbertoId) ?? null,
    [calendarios, calendarioAbertoId],
  );
  const turmas = useMemo(() => ordenarTurmas(base?.turmas ?? []), [base]);
  const nomeTurma = useCallback((id: string) => {
    const t = turmas.find((x) => x.id === id);
    return t ? (t.nomeSimples || t.nome) : id;
  }, [turmas]);
  const nomePrograma = (id: string) =>
    base?.programas.find((p) => p.id === id)?.nome || '';
  const nomeParametro = (id: string) =>
    base?.parametros.find((p) => p.id === id)?.descricao || '';
  const calendarioDaTurma = (turmaId: string) =>
    calendarios.find((c) => c.turmaIds.includes(turmaId));

  const carregarBase = useCallback(async () => {
    if (!activeSchool?.id || !anoLetivoPeriodoId) {
      setLoading(false);
      setErro('Escolha o ano letivo no cabeçalho para abrir o calendário.');
      return null;
    }
    setErro('');
    const res = await fetchBaseCalendario(activeSchool.id, anoLetivoPeriodoId);
    if (res.error) {
      setErro(res.error);
      return null;
    }
    setBase(res.data);
    return res.data;
  }, [activeSchool?.id, anoLetivoPeriodoId]);

  const carregarDatas = useCallback(async (calendarioId: string) => {
    if (!activeSchool?.id || !anoLetivoPeriodoId || !calendarioId) return;
    setCarregandoDatas(true);
    const res = await fetchEventosCalendario(activeSchool.id, anoLetivoPeriodoId, calendarioId);
    setCarregandoDatas(false);
    if (res.error) {
      onShowToast(`Erro ao carregar as datas: ${res.error}`, 'warning');
      return;
    }
    setEventos(res.data);
  }, [activeSchool?.id, anoLetivoPeriodoId, onShowToast]);

  useEffect(() => {
    setLoading(true);
    setCalendarioAbertoId('');
    setEventos([]);
    carregarBase().finally(() => setLoading(false));
  }, [carregarBase]);

  const abrirCalendario = (c: Calendario) => {
    setCalendarioAbertoId(c.id);
    setTurmaResumo('');
    setBusca('');
    setFiltroTipo('TODOS');
    const inicio = c.dataInicio || base?.anoLetivo?.dataInicial;
    if (inicio) {
      const [a, m] = inicio.split('-').map(Number);
      setMesRef({ ano: a, mes: m - 1 });
    }
    carregarDatas(c.id);
  };

  const recarregarTudo = async () => {
    const novaBase = await carregarBase();
    if (calendarioAbertoId) await carregarDatas(calendarioAbertoId);
    return novaBase;
  };

  const resumo = useMemo(() => {
    if (!base?.anoLetivo || !calendarioAberto) return null;
    return contarDiasLetivos({
      inicio: calendarioAberto.dataInicio || base.anoLetivo.dataInicial,
      fim: calendarioAberto.dataFim || base.anoLetivo.dataFinal,
      eventos,
      turmaId: turmaResumo || undefined,
      periodos: base.periodos,
      meta: calendarioAberto.metaDiasLetivos,
    });
  }, [base, calendarioAberto, eventos, turmaResumo]);

  const eventosFiltrados = useMemo(() => eventos.filter((e) => {
    if (filtroTipo !== 'TODOS' && e.tipo !== filtroTipo) return false;
    if (busca && !e.titulo.toLowerCase().includes(busca.toLowerCase())) return false;
    if (turmaResumo && !e.aplicaTodasTurmas && !e.turmaIds.includes(turmaResumo)) return false;
    return true;
  }), [eventos, filtroTipo, busca, turmaResumo]);

  const eventosDoDia = useCallback((iso: string) => eventos.filter((e) =>
    iso >= e.data && iso <= (e.dataFim || e.data) &&
    (!turmaResumo || e.aplicaTodasTurmas || e.turmaIds.includes(turmaResumo)),
  ), [eventos, turmaResumo]);

  // ── Calendário (criar/editar/vincular turmas) ────────────────────
  const abrirFormCalendario = (novo: FormCalendario) => {
    setFormCalendario(novo);
    setFormCalendarioInicial(JSON.stringify(novo));
  };
  const novoCalendario = () => abrirFormCalendario({
    id: '',
    nome: base?.anoLetivo ? `CALENDÁRIO ESCOLAR ${base.anoLetivo.ano}` : '',
    descricao: '',
    programaCurricularId: base?.programas[0]?.id || '',
    parametroId: base?.parametros[0]?.id || '',
    metaDiasLetivos: 200,
    dataInicio: base?.anoLetivo?.dataInicial || '',
    dataFim: base?.anoLetivo?.dataFinal || '',
    situacao: 'Ativo',
    turmaIds: [],
  });
  const editarCalendario = (c: Calendario) => abrirFormCalendario({
    id: c.id, nome: c.nome, descricao: c.descricao,
    programaCurricularId: c.programaCurricularId,
    parametroId: c.parametroId,
    metaDiasLetivos: c.metaDiasLetivos,
    dataInicio: c.dataInicio, dataFim: c.dataFim,
    situacao: c.situacao, turmaIds: [...c.turmaIds],
  });

  const formCalendarioAlterado = formCalendario
    ? JSON.stringify(formCalendario) !== formCalendarioInicial : false;
  const formCalendarioValido = !!formCalendario &&
    !!formCalendario.nome.trim() &&
    formCalendario.metaDiasLetivos >= 1 &&
    (!formCalendario.dataInicio || !formCalendario.dataFim ||
      formCalendario.dataFim >= formCalendario.dataInicio);

  const salvarFormCalendario = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!formCalendario || !activeSchool?.id || !anoLetivoPeriodoId || !formCalendarioValido) return;
    setSalvando(true);
    iniciarProcessando();
    const res = await salvarCalendario(activeSchool.id, {
      ...formCalendario,
      nome: formCalendario.nome.trim().toUpperCase(),
      descricao: formCalendario.descricao.trim().toUpperCase(),
      periodoLetivoId: anoLetivoPeriodoId,
    } as Partial<Calendario>);
    pararProcessando();
    setSalvando(false);
    if (res.error) {
      onShowToast(`Erro ao salvar o calendário: ${res.error}`, 'warning');
      return;
    }
    onShowToast(
      formCalendario.id ? 'Calendário alterado com sucesso!' : 'Calendário criado com sucesso!',
      'success',
    );
    const eraNovo = !formCalendario.id;
    setFormCalendario(null);
    const novaBase = await carregarBase();
    if (eraNovo && res.data) {
      const criado = novaBase?.calendarios.find((c) => c.id === res.data?.id) ?? res.data;
      abrirCalendario(criado);
    } else if (calendarioAbertoId) {
      carregarDatas(calendarioAbertoId);
    }
  };

  const duplicar = async (c: Calendario) => {
    if (!activeSchool?.id) return;
    const resposta = await confirmarAcao({
      mensagem: `Duplicar "${c.nome}" com as ${c.totalDatas} data(s)? As turmas não vão junto: vincule as turmas na cópia depois.`,
      rotuloConfirmar: 'Duplicar calendário',
    });
    if (!resposta.confirmado) return;
    iniciarProcessando();
    const res = await duplicarCalendario(activeSchool.id, c.id);
    pararProcessando();
    if (res.error) {
      onShowToast(`Erro ao duplicar: ${res.error}`, 'warning');
      return;
    }
    onShowToast('Calendário duplicado com sucesso!', 'success');
    carregarBase();
  };

  const excluirCal = async (c: Calendario) => {
    if (!activeSchool?.id) return;
    const resposta = await confirmarAcao({
      mensagem: `Deseja excluir o calendário "${c.nome}"? As turmas vinculadas ficam sem calendário.`,
      variante: 'vermelho',
      rotuloConfirmar: 'Excluir definitivamente',
    });
    if (!resposta.confirmado) return;
    iniciarProcessando();
    const res = await excluirCalendario(activeSchool.id, c.id);
    pararProcessando();
    if (res.error) {
      onShowToast(res.error, 'warning');
      return;
    }
    onShowToast('Calendário excluído.', 'success');
    setFormCalendario(null);
    if (calendarioAbertoId === c.id) setCalendarioAbertoId('');
    carregarBase();
  };

  // ── Data dentro do calendário ────────────────────────────────────
  const abrirForm = (novo: FormData, ver = false) => {
    setForm(novo);
    setFormInicial(JSON.stringify(novo));
    setVisualizando(ver);
  };
  const abrirEditar = (e: EventoCalendario, ver = false) => abrirForm({
    id: e.id, tipo: e.tipo, titulo: e.titulo, data: e.data,
    dataFim: e.dataFim || e.data, horaInicio: e.horaInicio,
    horaFim: e.horaFim, diaLetivo: e.diaLetivo, observacao: e.observacao,
  }, ver);

  const formAlterado = form ? JSON.stringify(form) !== formInicial : false;
  const formValido = !!form && !!form.titulo.trim() && !!form.data &&
    form.dataFim >= form.data &&
    (!form.horaInicio || !form.horaFim || form.horaFim >= form.horaInicio);

  const salvar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!form || !activeSchool?.id || !calendarioAberto || !formValido) return;
    setSalvando(true);
    iniciarProcessando();
    const res = await salvarEventoCalendario(activeSchool.id, {
      ...form,
      calendarioId: calendarioAberto.id,
      titulo: form.titulo.trim().toUpperCase(),
      observacao: form.observacao.trim().toUpperCase(),
      aplicaTodasTurmas: true,
      turmaIds: [],
    } as Partial<EventoCalendario>);
    pararProcessando();
    setSalvando(false);
    if (res.error) {
      onShowToast(`Erro ao salvar: ${res.error}`, 'warning');
      return;
    }
    onShowToast(form.id ? 'Data alterada com sucesso!' : 'Data incluída no calendário com sucesso!', 'success');
    setForm(null);
    recarregarTudo();
  };

  const excluir = async (e: EventoCalendario) => {
    if (!activeSchool?.id) return;
    const resposta = await confirmarAcao({
      mensagem: `Deseja excluir "${e.titulo}" (${br(e.data)}) do calendário?`,
      variante: 'vermelho',
      rotuloConfirmar: 'Excluir definitivamente',
    });
    if (!resposta.confirmado) return;
    iniciarProcessando();
    const res = await excluirEventoCalendario(activeSchool.id, e.id);
    pararProcessando();
    if (res.error) {
      onShowToast(`Erro ao excluir: ${res.error}`, 'warning');
      return;
    }
    onShowToast('Data excluída do calendário.', 'success');
    setForm(null);
    recarregarTudo();
  };

  if (loading) return <CarregandoPadrao tela="calendário escolar" className="my-6" />;

  if (erro) {
    return (
      <div className="bg-white p-6 rounded-xl border border-sky-200 shadow-2xs text-center space-y-3">
        <p className="text-sm font-black text-sky-950">Calendário Escolar</p>
        <p className="text-xs font-semibold text-slate-600">{erro}</p>
        <button type="button" onClick={() => { setLoading(true); carregarBase().finally(() => setLoading(false)); }}
          className="px-4 py-2 rounded-xl bg-sky-700 text-white font-extrabold text-xs hover:bg-sky-800 cursor-pointer">
          Tentar de novo
        </button>
      </div>
    );
  }

  const cabecalho = (titulo: string, voltar: () => void) => (
    <div className="bg-sky-900 text-white p-4 md:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-sky-800">
      <div className="flex items-center space-x-3">
        <button type="button" onClick={voltar} aria-label="Voltar"
          className="p-2.5 rounded-xl bg-sky-800 hover:bg-sky-700 text-sky-100 hover:text-white transition-all text-xs font-bold cursor-pointer">
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <span className="text-[10px] font-black uppercase text-sky-300 tracking-wider">
            Programa Curricular › Calendário Escolar
          </span>
          <h2 className="text-base md:text-lg font-black text-white uppercase tracking-wide flex items-center space-x-2">
            <CalendarDays className="w-5 h-5 text-sky-300" />
            <span>{titulo}</span>
          </h2>
        </div>
      </div>
      <button type="button" onClick={voltar}
        className="px-4 py-2 rounded-xl bg-sky-800/80 text-sky-100 hover:bg-sky-700 font-bold text-xs transition-all cursor-pointer flex items-center space-x-1 self-start md:self-auto">
        <X className="w-4 h-4" /><span>Fechar</span>
      </button>
    </div>
  );

  // ── Formulário do calendário ─────────────────────────────────────
  if (formCalendario) {
    const fc = formCalendario;
    return (
      <div className="bg-white rounded-xl border border-sky-200 shadow-xs overflow-hidden animate-in fade-in duration-150">
        {cabecalho(fc.id ? 'Editar calendário' : 'Novo calendário', () => setFormCalendario(null))}
        <form onSubmit={salvarFormCalendario} className="p-6 md:p-8 space-y-6 text-xs max-w-5xl mx-auto">
          {encerrado && (
            <p className="flex items-center gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-bold">
              <Lock className="w-4 h-4" /> Ano letivo encerrado: somente consulta.
            </p>
          )}
          <div className="bg-sky-50/50 p-5 rounded-2xl border border-sky-100 space-y-4">
            <h3 className="text-xs font-black uppercase tracking-wider text-sky-900 border-b border-sky-200/80 pb-2 flex items-center space-x-2">
              <CalendarDays className="w-4 h-4 text-sky-700" /><span>O calendário</span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className={labelCls}>Nome do calendário <span className="text-rose-600">*</span></label>
                <input type="text" disabled={encerrado} value={fc.nome}
                  onChange={(e) => setFormCalendario({ ...fc, nome: e.target.value.toUpperCase() })}
                  placeholder="EX: CALENDÁRIO ESCOLAR 2026"
                  className={`${inputCls} uppercase`} />
              </div>
              <div>
                <label className={labelCls}>Ano letivo</label>
                <input type="text" disabled value={base?.anoLetivo?.nome || ''} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Programa Curricular</label>
                <select disabled={encerrado} value={fc.programaCurricularId}
                  onChange={(e) => setFormCalendario({ ...fc, programaCurricularId: e.target.value })}
                  className={inputCls}>
                  <option value="">Sem programa</option>
                  {(base?.programas ?? []).map((p) => (
                    <option key={p.id} value={p.id}>{p.nome}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Parâmetros</label>
                <select disabled={encerrado} value={fc.parametroId}
                  onChange={(e) => setFormCalendario({ ...fc, parametroId: e.target.value })}
                  className={inputCls}>
                  <option value="">Sem parâmetros</option>
                  {(base?.parametros ?? []).map((p) => (
                    <option key={p.id} value={p.id}>{p.descricao}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Meta de dias letivos <span className="text-rose-600">*</span></label>
                <input type="number" min={1} max={366} disabled={encerrado}
                  value={fc.metaDiasLetivos}
                  onChange={(e) => setFormCalendario({ ...fc, metaDiasLetivos: Number(e.target.value) || 0 })}
                  className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Início do calendário</label>
                <input type="date" disabled={encerrado} value={fc.dataInicio}
                  onChange={(e) => setFormCalendario({ ...fc, dataInicio: e.target.value })}
                  className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Fim do calendário</label>
                <input type="date" disabled={encerrado} value={fc.dataFim}
                  onChange={(e) => setFormCalendario({ ...fc, dataFim: e.target.value })}
                  className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Situação</label>
                <select disabled={encerrado} value={fc.situacao}
                  onChange={(e) => setFormCalendario({ ...fc, situacao: e.target.value })}
                  className={inputCls}>
                  <option value="Ativo">Ativo</option>
                  <option value="Inativo">Inativo</option>
                </select>
              </div>
            </div>
            {(base?.periodos.length ?? 0) > 0 && (
              <div className="flex flex-wrap gap-2">
                {(base?.periodos ?? []).map((p) => (
                  <span key={p.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-900 text-sky-100 text-[11px] font-bold">
                    <Layers className="w-3.5 h-3.5 text-sky-300" />
                    {p.nome}{p.dataInicio ? ` · ${br(p.dataInicio)} a ${br(p.dataFim)}` : ''}
                  </span>
                ))}
              </div>
            )}
            <div>
              <label className={labelCls}>Descrição</label>
              <textarea disabled={encerrado} value={fc.descricao} rows={2}
                onChange={(e) => setFormCalendario({ ...fc, descricao: e.target.value.toUpperCase() })}
                className={`${inputCls} uppercase`} />
            </div>
          </div>

          <div className="space-y-3 p-5 bg-sky-50/70 border border-sky-200 rounded-2xl">
            <p className="font-extrabold text-sky-950 text-xs uppercase tracking-wider flex items-center space-x-2">
              <Link2 className="w-4 h-4 text-sky-700" /><span>Vincular às turmas</span>
            </p>
            <p className="text-[11px] font-semibold text-slate-600">
              A turma marcada passa a seguir este calendário (as datas dele valem para ela).
              Uma turma segue um calendário só: marcar aqui tira do calendário anterior.
            </p>
            {turmas.length === 0 ? (
              <p className="text-slate-500 font-semibold">Nenhuma turma neste ano letivo.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {turmas.map((t) => {
                  const marcada = fc.turmaIds.includes(t.id);
                  const outro = calendarioDaTurma(t.id);
                  return (
                    <label key={t.id}
                      className={`flex items-center space-x-2.5 p-3 rounded-xl border cursor-pointer transition-all ${marcada ? 'bg-sky-100 border-sky-300' : 'bg-white border-sky-100 hover:bg-sky-100/50'}`}>
                      <input type="checkbox" disabled={encerrado} checked={marcada}
                        onChange={(e) => setFormCalendario({
                          ...fc,
                          turmaIds: e.target.checked
                            ? [...fc.turmaIds, t.id]
                            : fc.turmaIds.filter((id) => id !== t.id),
                        })}
                        className="w-4 h-4 text-sky-600 rounded" />
                      <span className="font-bold text-slate-800">
                        {t.nomeSimples || t.nome}
                        <span className="block text-[10px] font-semibold text-slate-500">
                          {t.nome}{t.turno ? ` · ${t.turno}` : ''}
                          {outro && outro.id !== fc.id ? ` · hoje em ${outro.nome}` : ''}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <button type="button" onClick={() => setFormCalendario(null)}
              className="px-5 py-2.5 rounded-xl bg-slate-100 text-slate-700 font-bold hover:bg-slate-200 transition-all cursor-pointer flex items-center space-x-2">
              <ArrowLeft className="w-4 h-4" /><span>Cancelar alterações</span>
            </button>
            <div className="flex items-center space-x-2">
              {fc.id && !encerrado && (
                <button type="button" data-sirede-confirmacao-propria="true"
                  onClick={() => {
                    const atual = calendarios.find((c) => c.id === fc.id);
                    if (atual) excluirCal(atual);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs transition-all cursor-pointer flex items-center space-x-2">
                  <Trash2 className="w-4 h-4" /><span>Excluir</span>
                </button>
              )}
              {!encerrado && (
                <button type="submit"
                  disabled={!formCalendarioValido || !formCalendarioAlterado || salvando}
                  className="px-6 py-2.5 rounded-xl bg-sky-900 hover:bg-sky-950 disabled:opacity-40 disabled:cursor-not-allowed text-white font-black text-xs transition-all shadow-md cursor-pointer flex items-center space-x-2">
                  <Save className="w-4 h-4 text-sky-300" /><span>CONFIRMAR E SALVAR</span>
                </button>
              )}
            </div>
          </div>
          {!encerrado && !formCalendarioValido && (
            <p className="text-[11px] font-bold text-amber-700">
              Falta: {!fc.nome.trim() ? 'nome do calendário ' : ''}
              {fc.metaDiasLetivos < 1 ? 'meta de dias letivos ' : ''}
              {fc.dataInicio && fc.dataFim && fc.dataFim < fc.dataInicio ? 'fim maior ou igual ao início' : ''}
            </p>
          )}
        </form>
      </div>
    );
  }

  // ── Formulário da data (dentro do calendário aberto) ─────────────
  if (form && calendarioAberto) {
    const somenteLeitura = visualizando || encerrado;
    return (
      <div className="bg-white rounded-xl border border-sky-200 shadow-xs overflow-hidden animate-in fade-in duration-150">
        {cabecalho(
          `${visualizando ? 'Visualizar data' : form.id ? 'Editar data' : 'Incluir data'} · ${calendarioAberto.nome}`,
          () => setForm(null),
        )}
        <form onSubmit={salvar} className="p-6 md:p-8 space-y-6 text-xs max-w-5xl mx-auto">
          {encerrado && (
            <p className="flex items-center gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-bold">
              <Lock className="w-4 h-4" /> Ano letivo encerrado: somente consulta.
            </p>
          )}
          <p className="flex items-center gap-2 p-3 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 font-bold">
            <Users className="w-4 h-4 shrink-0" />
            Esta data fica dentro de {calendarioAberto.nome} e vale para as turmas
            vinculadas: {calendarioAberto.turmaIds.length
              ? calendarioAberto.turmaIds.map(nomeTurma).join(', ')
              : 'nenhuma turma vinculada ainda'}.
          </p>
          <div className="bg-sky-50/50 p-5 rounded-2xl border border-sky-100 space-y-4">
            <h3 className="text-xs font-black uppercase tracking-wider text-sky-900 border-b border-sky-200/80 pb-2 flex items-center space-x-2">
              <CalendarDays className="w-4 h-4 text-sky-700" /><span>Data do calendário</span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className={labelCls}>Título <span className="text-rose-600">*</span></label>
                <input type="text" disabled={somenteLeitura} value={form.titulo}
                  onChange={(e) => setForm({ ...form, titulo: e.target.value.toUpperCase() })}
                  placeholder="EX: REUNIÃO DE PAIS"
                  className={`${inputCls} uppercase`} />
              </div>
              <div>
                <label className={labelCls}>Tipo <span className="text-rose-600">*</span></label>
                <select disabled={somenteLeitura} value={form.tipo}
                  onChange={(e) => {
                    const tipo = e.target.value as TipoCalendario;
                    const padrao = TIPOS_CALENDARIO.find((t) => t.valor === tipo);
                    setForm({ ...form, tipo, diaLetivo: padrao?.diaLetivoPadrao ?? form.diaLetivo });
                  }}
                  className={inputCls}>
                  {TIPOS_CALENDARIO.map((t) => (
                    <option key={t.valor} value={t.valor}>{t.rotulo}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Data inicial <span className="text-rose-600">*</span></label>
                <input type="date" disabled={somenteLeitura} value={form.data}
                  onChange={(e) => setForm({ ...form, data: e.target.value, dataFim: form.dataFim < e.target.value ? e.target.value : form.dataFim })}
                  className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Data final</label>
                <input type="date" disabled={somenteLeitura} value={form.dataFim}
                  onChange={(e) => setForm({ ...form, dataFim: e.target.value })}
                  className={inputCls} />
              </div>
              <label className="flex items-center space-x-3 p-3 bg-white rounded-xl border border-sky-100 cursor-pointer hover:bg-sky-100/50 transition-all self-end">
                <input type="checkbox" disabled={somenteLeitura} checked={form.diaLetivo}
                  onChange={(e) => setForm({ ...form, diaLetivo: e.target.checked })}
                  className="w-4 h-4 text-sky-600 rounded" />
                <span>
                  <span className="font-bold text-slate-800 block">Conta como dia letivo</span>
                  <span className="text-[10px] text-slate-500">
                    Entra na conta dos {calendarioAberto.metaDiasLetivos} dias
                  </span>
                </span>
              </label>
              <div>
                <label className={labelCls}>
                  <Clock className="w-3.5 h-3.5 inline mr-1" />Horário inicial (opcional)
                </label>
                <input type="time" disabled={somenteLeitura} value={form.horaInicio}
                  onChange={(e) => setForm({ ...form, horaInicio: e.target.value })}
                  className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Horário final (opcional)</label>
                <input type="time" disabled={somenteLeitura} value={form.horaFim}
                  onChange={(e) => setForm({ ...form, horaFim: e.target.value })}
                  className={inputCls} />
              </div>
            </div>
            <div>
              <label className={labelCls}>Observação</label>
              <textarea disabled={somenteLeitura} value={form.observacao} rows={2}
                onChange={(e) => setForm({ ...form, observacao: e.target.value.toUpperCase() })}
                className={`${inputCls} uppercase`} />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <button type="button" onClick={() => setForm(null)}
              className="px-5 py-2.5 rounded-xl bg-slate-100 text-slate-700 font-bold hover:bg-slate-200 transition-all cursor-pointer flex items-center space-x-2">
              <ArrowLeft className="w-4 h-4" />
              <span>{visualizando ? 'Voltar para o calendário' : 'Cancelar alterações'}</span>
            </button>
            <div className="flex items-center space-x-2">
              {form.id && !somenteLeitura && (
                <button type="button" data-sirede-confirmacao-propria="true"
                  onClick={() => {
                    const atual = eventos.find((e) => e.id === form.id);
                    if (atual) excluir(atual);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs transition-all cursor-pointer flex items-center space-x-2">
                  <Trash2 className="w-4 h-4" /><span>Excluir</span>
                </button>
              )}
              {!somenteLeitura && (
                <button type="submit" disabled={!formValido || !formAlterado || salvando}
                  className="px-6 py-2.5 rounded-xl bg-sky-900 hover:bg-sky-950 disabled:opacity-40 disabled:cursor-not-allowed text-white font-black text-xs transition-all shadow-md cursor-pointer flex items-center space-x-2">
                  <Save className="w-4 h-4 text-sky-300" /><span>CONFIRMAR E SALVAR</span>
                </button>
              )}
            </div>
          </div>
          {!somenteLeitura && !formValido && (
            <p className="text-[11px] font-bold text-amber-700">
              Falta: {!form.titulo.trim() ? 'título ' : ''}
              {form.dataFim < form.data ? 'data final maior ou igual à inicial' : ''}
            </p>
          )}
        </form>
      </div>
    );
  }

  // ── Dentro de um calendário: resumo, mês e datas ─────────────────
  if (calendarioAberto) {
    const primeiroDia = new Date(Date.UTC(mesRef.ano, mesRef.mes, 1)).getUTCDay();
    const diasNoMes = new Date(Date.UTC(mesRef.ano, mesRef.mes + 1, 0)).getUTCDate();
    const celulas: Array<string | null> = [
      ...Array.from({ length: primeiroDia }, () => null),
      ...Array.from({ length: diasNoMes }, (_, i) => isoDe(mesRef.ano, mesRef.mes, i + 1)),
    ];
    const moverMes = (delta: number) => {
      const d = new Date(Date.UTC(mesRef.ano, mesRef.mes + delta, 1));
      setMesRef({ ano: d.getUTCFullYear(), mes: d.getUTCMonth() });
    };
    const inicioCal = calendarioAberto.dataInicio || base?.anoLetivo?.dataInicial || '';
    const fimCal = calendarioAberto.dataFim || base?.anoLetivo?.dataFinal || '';
    const turmasDoCalendario = turmas.filter((t) => calendarioAberto.turmaIds.includes(t.id));

    return (
      <div className="space-y-4">
        <div className="bg-white p-4 rounded-xl border border-sky-200 shadow-2xs space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center space-x-2 flex-wrap">
              <button type="button" onClick={() => setCalendarioAbertoId('')}
                className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-slate-100 text-slate-700 font-extrabold text-xs hover:bg-slate-200 cursor-pointer">
                <ArrowLeft className="w-4 h-4" /><span>Calendários</span>
              </button>
              <CalendarDays className="w-5 h-5 text-sky-700" />
              <h2 className="text-sm font-black text-sky-950 uppercase tracking-wider">
                {calendarioAberto.nome}
              </h2>
              {encerrado && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-black uppercase bg-slate-100 text-slate-500 rounded-md">
                  <Lock className="w-3 h-3" /> Somente consulta
                </span>
              )}
            </div>
            {!encerrado && (
              <div className="flex items-center space-x-2 flex-wrap">
                <button type="button" onClick={() => editarCalendario(calendarioAberto)}
                  className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-slate-100 text-slate-700 font-extrabold text-xs hover:bg-sky-100 hover:text-sky-900 cursor-pointer">
                  <Edit3 className="w-4 h-4" /><span>Editar calendário</span>
                </button>
                <button type="button" data-sirede-confirmacao-propria="true"
                  onClick={() => duplicar(calendarioAberto)}
                  className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-slate-100 text-slate-700 font-extrabold text-xs hover:bg-sky-100 hover:text-sky-900 cursor-pointer">
                  <Copy className="w-4 h-4" /><span>Duplicar</span>
                </button>
                <button type="button"
                  onClick={() => abrirForm(formDataVazio(inicioCal || isoDe(mesRef.ano, mesRef.mes, 1)))}
                  className="inline-flex items-center justify-center space-x-2 px-3.5 py-2 rounded-xl bg-sky-700 text-white font-extrabold text-xs hover:bg-sky-800 transition-all shadow-xs cursor-pointer">
                  <Plus className="w-4 h-4" /><span>INCLUIR DATA</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-900 text-[11px] font-bold">
              Ano letivo: {base?.anoLetivo?.nome}
            </span>
            {nomePrograma(calendarioAberto.programaCurricularId) && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] font-bold">
                Programa: {nomePrograma(calendarioAberto.programaCurricularId)}
              </span>
            )}
            {nomeParametro(calendarioAberto.parametroId) && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-900 text-[11px] font-bold">
                Parâmetros: {nomeParametro(calendarioAberto.parametroId)}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-900 text-sky-100 text-[11px] font-bold">
              <Users className="w-3.5 h-3.5 text-sky-300" />
              Turmas: {turmasDoCalendario.length
                ? turmasDoCalendario.map((t) => t.nomeSimples || t.nome).join(', ')
                : 'nenhuma vinculada'}
            </span>
            {(base?.periodos ?? []).map((p) => {
              const dias = resumo?.porPeriodo.find((x) => x.periodoId === p.id)?.dias;
              return (
                <span key={p.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-900 text-[11px] font-bold">
                  <Layers className="w-3.5 h-3.5 text-sky-700" />
                  {p.nome}{p.dataInicio ? ` · ${br(p.dataInicio)} a ${br(p.dataFim)}` : ''}
                  {typeof dias === 'number' ? ` · ${dias} dias` : ''}
                </span>
              );
            })}
          </div>

          {resumo && (
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-slate-100">
              <div className="p-3 rounded-xl bg-sky-50 border border-sky-100">
                <p className="text-[10px] font-black uppercase tracking-wider text-sky-700">Dias letivos</p>
                <p className="text-xl font-black text-sky-950">
                  {resumo.total}<span className="text-xs text-slate-500"> / {calendarioAberto.metaDiasLetivos}</span>
                </p>
                <div className="h-2 mt-1 rounded-full bg-sky-100 overflow-hidden">
                  <div className="h-full bg-[#12A437] rounded-full"
                    style={{ width: `${Math.min(100, (resumo.total / calendarioAberto.metaDiasLetivos) * 100)}%` }} />
                </div>
                <p className="text-[10px] font-bold text-slate-500 mt-1">
                  {resumo.faltam > 0
                    ? `Faltam ${resumo.faltam} dia(s)`
                    : `Meta de ${calendarioAberto.metaDiasLetivos} dias atingida`}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-sky-50 border border-sky-100">
                <p className="text-[10px] font-black uppercase tracking-wider text-sky-700">Seg a sex letivos</p>
                <p className="text-xl font-black text-sky-950">{resumo.diasSemanaLetivos}</p>
                <p className="text-[10px] font-bold text-slate-500">{br(inicioCal)} a {br(fimCal)}</p>
              </div>
              <div className="p-3 rounded-xl bg-sky-50 border border-sky-100">
                <p className="text-[10px] font-black uppercase tracking-wider text-sky-700">Sábado/reposição</p>
                <p className="text-xl font-black text-sky-950">+{resumo.diasExtras}</p>
                <p className="text-[10px] font-bold text-slate-500">dias extras letivos</p>
              </div>
              <div className="p-3 rounded-xl bg-sky-50 border border-sky-100">
                <p className="text-[10px] font-black uppercase tracking-wider text-sky-700">Feriado/recesso</p>
                <p className="text-xl font-black text-sky-950">−{resumo.diasTirados}</p>
                <p className="text-[10px] font-bold text-slate-500">dias de semana tirados</p>
              </div>
              <div className="p-3 rounded-xl bg-sky-50 border border-sky-100 col-span-2 lg:col-span-1">
                <label className="block text-[10px] font-black uppercase tracking-wider text-sky-700 mb-1">
                  Conta por turma
                </label>
                <select value={turmaResumo} onChange={(e) => setTurmaResumo(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-sky-500 font-bold bg-white">
                  <option value="">Turmas do calendário</option>
                  {turmasDoCalendario.map((t) => (
                    <option key={t.id} value={t.id}>{t.nomeSimples || t.nome}</option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-sky-200 shadow-2xs overflow-hidden">
          <div className="bg-sky-900 text-white px-4 py-3 flex items-center justify-between">
            <button type="button" onClick={() => moverMes(-1)} aria-label="Mês anterior"
              className="p-2 rounded-xl bg-sky-800 hover:bg-sky-700 text-sky-100 cursor-pointer">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <h3 className="text-sm font-black uppercase tracking-wider">
              {MESES[mesRef.mes]} de {mesRef.ano}
            </h3>
            <button type="button" onClick={() => moverMes(1)} aria-label="Próximo mês"
              className="p-2 rounded-xl bg-sky-800 hover:bg-sky-700 text-sky-100 cursor-pointer">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-7 text-center text-[10px] font-black uppercase tracking-wider text-sky-700 bg-sky-50 border-b border-sky-100">
            {DIAS_SEMANA.map((d) => <div key={d} className="py-2">{d}</div>)}
          </div>
          <div className="grid grid-cols-7">
            {celulas.map((iso, i) => {
              if (!iso) return <div key={`vazio-${i}`} className="min-h-[76px] sm:min-h-[92px] border-b border-r border-slate-100 bg-slate-50/50" />;
              const doDia = eventosDoDia(iso);
              const foraAno = !!inicioCal && !!fimCal && (iso < inicioCal || iso > fimCal);
              const fimDeSemana = i % 7 === 0 || i % 7 === 6;
              return (
                <button key={iso} type="button"
                  onClick={() => { if (!encerrado) abrirForm(formDataVazio(iso)); }}
                  className={`min-h-[76px] sm:min-h-[92px] border-b border-r border-slate-100 p-1.5 text-left align-top transition-all ${foraAno ? 'bg-slate-50 text-slate-400' : fimDeSemana ? 'bg-sky-50/40' : 'bg-white'} ${encerrado ? 'cursor-default' : 'hover:bg-sky-50 cursor-pointer'}`}>
                  <span className="text-xs font-black text-sky-950">{Number(iso.slice(8, 10))}</span>
                  <span className="mt-1 space-y-1 block">
                    {doDia.slice(0, 3).map((e) => (
                      <span key={e.id}
                        onClick={(ev) => { ev.stopPropagation(); abrirEditar(e, encerrado); }}
                        className={`block truncate rounded-md px-1.5 py-0.5 text-[10px] font-bold ${e.diaLetivo ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-100 text-rose-900'}`}
                        title={`${e.titulo} · ${rotuloTipoCalendario(e.tipo)}`}>
                        {e.horaInicio ? `${e.horaInicio} ` : ''}{e.titulo}
                      </span>
                    ))}
                    {doDia.length > 3 && (
                      <span className="block text-[10px] font-bold text-sky-700">+{doDia.length - 3} data(s)</span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="px-4 py-2.5 text-[11px] font-semibold text-slate-500 border-t border-slate-100">
            Verde conta como dia letivo; vermelho não conta.
            {encerrado ? '' : ' Clique num dia para incluir a data neste calendário, numa data para editar.'}
          </p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-sky-200 shadow-2xs space-y-3">
          <div className="flex items-center space-x-2">
            <Search className="w-5 h-5 text-sky-700" />
            <h2 className="text-sm font-black text-sky-950 uppercase tracking-wider">
              Datas deste calendário ({eventosFiltrados.length})
            </h2>
            {carregandoDatas && (
              <span className="text-[11px] font-bold text-slate-500">Carregando…</span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Buscar pelo título</label>
              <div className="relative">
                <input type="text" placeholder="Ex: REUNIÃO DE PAIS" value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-sky-500" />
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Tipo</label>
              <select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-sky-500">
                <option value="TODOS">Todos os tipos</option>
                {TIPOS_CALENDARIO.map((t) => (
                  <option key={t.valor} value={t.valor}>{t.rotulo}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-sky-200 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse min-w-[640px]">
              <thead>
                <tr className="bg-sky-900 text-white font-extrabold text-[11px] uppercase tracking-wider">
                  <th className="py-2.5 px-3">Data</th>
                  <th className="py-2.5 px-3">Título</th>
                  <th className="py-2.5 px-3">Tipo</th>
                  <th className="py-2.5 px-3">Horário</th>
                  <th className="py-2.5 px-3 text-center">Dia letivo</th>
                  <th className="py-2.5 px-3 text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 font-medium">
                {eventosFiltrados.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400 font-bold">
                      Nenhuma data neste calendário ainda. Clique num dia do mês para incluir.
                    </td>
                  </tr>
                ) : eventosFiltrados.map((e) => (
                  <tr key={e.id} className="hover:bg-sky-50/60 transition-all">
                    <td className="py-2.5 px-3 font-bold text-sky-950 whitespace-nowrap">
                      {br(e.data)}{e.dataFim && e.dataFim !== e.data ? ` a ${br(e.dataFim)}` : ''}
                    </td>
                    <td className="py-2.5 px-3 font-bold text-slate-800">{e.titulo}</td>
                    <td className="py-2.5 px-3 text-slate-700">{rotuloTipoCalendario(e.tipo)}</td>
                    <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                      {e.horaInicio ? `${e.horaInicio}${e.horaFim ? ` às ${e.horaFim}` : ''}` : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      {e.diaLetivo
                        ? <span className="inline-flex items-center gap-1 font-bold text-emerald-700"><CheckCircle2 className="w-3.5 h-3.5" />Sim</span>
                        : <span className="font-bold text-rose-700">Não</span>}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center justify-center space-x-1">
                        <button type="button" title="Visualizar" onClick={() => abrirEditar(e, true)}
                          className="p-1.5 rounded bg-slate-100 text-slate-700 hover:bg-sky-100 hover:text-sky-900 transition-all cursor-pointer">
                          <Eye className="w-4 h-4" />
                        </button>
                        {!encerrado && (
                          <>
                            <button type="button" title="Editar" onClick={() => abrirEditar(e)}
                              className="p-1.5 rounded bg-slate-100 text-slate-700 hover:bg-sky-100 hover:text-sky-900 transition-all cursor-pointer">
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button type="button" title="Excluir" data-sirede-confirmacao-propria="true"
                              onClick={() => excluir(e)}
                              className="p-1.5 rounded bg-slate-100 text-slate-700 hover:bg-rose-100 hover:text-rose-700 transition-all cursor-pointer">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // ── Lista de calendários do ano ──────────────────────────────────
  const turmasSemCalendario = turmas.filter((t) => !calendarioDaTurma(t.id));
  return (
    <div className="space-y-4">
      <div className="bg-white p-4 rounded-xl border border-sky-200 shadow-2xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center space-x-2 flex-wrap">
            <CalendarDays className="w-5 h-5 text-sky-700" />
            <h2 className="text-sm font-black text-sky-950 uppercase tracking-wider">
              Calendário Escolar {base?.anoLetivo ? `· ${base.anoLetivo.nome}` : ''}
            </h2>
            {encerrado && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-black uppercase bg-slate-100 text-slate-500 rounded-md">
                <Lock className="w-3 h-3" /> Somente consulta
              </span>
            )}
          </div>
          {!encerrado && (
            <button type="button" onClick={novoCalendario}
              className="inline-flex items-center justify-center space-x-2 px-3.5 py-2 rounded-xl bg-sky-700 text-white font-extrabold text-xs hover:bg-sky-800 transition-all shadow-xs cursor-pointer">
              <Plus className="w-4 h-4" /><span>NOVO CALENDÁRIO</span>
            </button>
          )}
        </div>
        <p className="text-xs font-semibold text-slate-600">
          Crie o calendário do ano, vincule às turmas e cadastre as datas dentro dele:
          feriados, recesso, reposição, sábado letivo, reunião de pais, conselho de
          classe, jogos e programações, contando os dias letivos até a meta.
        </p>
        {(base?.periodos.length || base?.parametros.length || base?.programas.length) ? (
          <div className="flex flex-wrap gap-2 pt-1">
            {(base?.periodos ?? []).map((p) => (
              <span key={p.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-900 text-sky-100 text-[11px] font-bold">
                <Layers className="w-3.5 h-3.5 text-sky-300" />
                {p.nome}{p.dataInicio ? ` · ${br(p.dataInicio)} a ${br(p.dataFim)}` : ''}
              </span>
            ))}
            {(base?.parametros ?? []).map((p) => (
              <span key={p.id} className="inline-flex items-center px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-900 text-[11px] font-bold">
                Parâmetro: {p.descricao}
              </span>
            ))}
            {(base?.programas ?? []).map((p) => (
              <span key={p.id} className="inline-flex items-center px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] font-bold">
                Programa: {p.nome}
              </span>
            ))}
          </div>
        ) : null}
        {turmasSemCalendario.length > 0 && (
          <p className="text-[11px] font-bold text-amber-700">
            Turma(s) sem calendário vinculado: {turmasSemCalendario
              .map((t) => t.nomeSimples || t.nome).join(', ')}.
          </p>
        )}
      </div>

      {calendarios.length === 0 ? (
        <div className="bg-white p-8 rounded-xl border border-sky-200 shadow-2xs text-center space-y-3">
          <CalendarDays className="w-10 h-10 text-sky-300 mx-auto" />
          <p className="text-sm font-black text-sky-950">Nenhum calendário neste ano letivo</p>
          <p className="text-xs font-semibold text-slate-600">
            Crie o calendário, vincule às turmas e cadastre as datas dentro dele.
          </p>
          {!encerrado && (
            <button type="button" onClick={novoCalendario}
              className="inline-flex items-center space-x-2 px-4 py-2.5 rounded-xl bg-sky-700 text-white font-extrabold text-xs hover:bg-sky-800 cursor-pointer">
              <Plus className="w-4 h-4" /><span>CRIAR CALENDÁRIO</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {calendarios.map((c) => (
            <div key={c.id}
              className="bg-white rounded-xl border border-sky-200 shadow-2xs overflow-hidden flex flex-col">
              <button type="button" onClick={() => abrirCalendario(c)}
                className="text-left p-4 space-y-2 flex-1 hover:bg-sky-50/60 transition-all cursor-pointer">
                <span className="flex items-center space-x-2">
                  <CalendarDays className="w-5 h-5 text-sky-700 shrink-0" />
                  <span className="text-sm font-black text-sky-950 uppercase tracking-wide">{c.nome}</span>
                  {c.situacao !== 'Ativo' && (
                    <span className="px-2 py-0.5 text-[10px] font-black uppercase bg-slate-100 text-slate-500 rounded-md">
                      {c.situacao}
                    </span>
                  )}
                </span>
                <span className="block text-xs font-semibold text-slate-600">
                  {br(c.dataInicio || base?.anoLetivo?.dataInicial)} a {br(c.dataFim || base?.anoLetivo?.dataFinal)}
                  {' · '}meta de {c.metaDiasLetivos} dias letivos
                  {' · '}{c.totalDatas} data(s)
                </span>
                {nomePrograma(c.programaCurricularId) && (
                  <span className="block text-xs font-semibold text-slate-600">
                    Programa: {nomePrograma(c.programaCurricularId)}
                  </span>
                )}
                {nomeParametro(c.parametroId) && (
                  <span className="block text-xs font-semibold text-slate-600">
                    Parâmetros: {nomeParametro(c.parametroId)}
                  </span>
                )}
                <span className="flex items-center gap-1.5 text-xs font-bold text-sky-900">
                  <Users className="w-4 h-4 text-sky-700 shrink-0" />
                  {c.turmaIds.length
                    ? c.turmaIds.map(nomeTurma).join(', ')
                    : 'Nenhuma turma vinculada'}
                </span>
              </button>
              {!encerrado && (
                <div className="flex items-center justify-end space-x-1 px-3 py-2 border-t border-slate-100">
                  <button type="button" title="Editar calendário e turmas"
                    onClick={() => editarCalendario(c)}
                    className="p-1.5 rounded bg-slate-100 text-slate-700 hover:bg-sky-100 hover:text-sky-900 transition-all cursor-pointer">
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button type="button" title="Duplicar calendário com as datas"
                    data-sirede-confirmacao-propria="true"
                    onClick={() => duplicar(c)}
                    className="p-1.5 rounded bg-slate-100 text-slate-700 hover:bg-sky-100 hover:text-sky-900 transition-all cursor-pointer">
                    <Copy className="w-4 h-4" />
                  </button>
                  <button type="button" title="Excluir calendário"
                    data-sirede-confirmacao-propria="true"
                    onClick={() => excluirCal(c)}
                    className="p-1.5 rounded bg-slate-100 text-slate-700 hover:bg-rose-100 hover:text-rose-700 transition-all cursor-pointer">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
