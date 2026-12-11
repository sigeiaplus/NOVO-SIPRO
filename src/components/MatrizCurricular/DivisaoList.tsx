import React, { useCallback, useEffect, useState } from 'react';
import { Search, Plus, Eye, Edit3, Trash2, Layers, CheckCircle2, XCircle, AlertCircle, Lock, Unlock, Clock, ArrowLeft, Save, X, Calendar } from 'lucide-react';
import { Divisao, TipoDivisao } from '../../types/matrizCurricular';
import { School, SiproUser } from '../../types/student';
import { saveDivisao, deleteDivisao } from '../../lib/matrizCurricularApi';
import {
  ResumoFechamentoDivisao,
  fecharDivisaoAcademica,
  reabrirDivisaoAcademica,
  fetchResumosFechamento,
} from '../../lib/fechamentoDivisaoApi';

// Data real gravada em `trimestres_fechados.fechado_em`. Sem registro, mostra '—'.
const formatarDataFechamento = (valor?: string | null) => {
  if (!valor) return '—';
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return String(valor);
  return data.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

interface Props {
  divisoes: Divisao[];
  onRefresh: () => void;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning') => void;
  activeSchool?: School;
  currentUser?: SiproUser | null;
}

export const DivisaoList: React.FC<Props> = ({ divisoes, onRefresh, onShowToast, activeSchool, currentUser }) => {
  // Reabrir é restrito ao Administrador (regra do fechamento.js).
  const isAdmin = (currentUser?.role || '').toLowerCase().includes('admin');

  // Resumo do fechamento oficial: `trimestres_fechados` (SIDED+).
  const [resumos, setResumos] = useState<Record<string, ResumoFechamentoDivisao>>({});
  const [resumoErro, setResumoErro] = useState<string | null>(null);

  const carregarResumos = useCallback(async () => {
    const res = await fetchResumosFechamento(
      divisoes.map((d) => ({ id: d.id, ordem: d.ordem })),
      activeSchool?.id
    );
    if (res.error) {
      setResumoErro(res.error);
      setResumos({});
      return;
    }
    setResumoErro(null);
    setResumos(res.data);
  }, [divisoes, activeSchool?.id]);

  useEffect(() => {
    carregarResumos();
  }, [carregarResumos]);

  const estaFechada = (d: Divisao) => !!resumos[d.id]?.fechada;
  const [filterNome, setFilterNome] = useState('');
  const [filterTipo, setFilterTipo] = useState('TODOS');
  const [filterSituacao, setFilterSituacao] = useState('TODOS');

  const [modalMode, setModalMode] = useState<'INCLUIR' | 'EDITAR' | 'VISUALIZAR' | null>(null);
  const [selectedItem, setSelectedItem] = useState<Divisao | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<Divisao | null>(null);
  const [statusCandidate, setStatusCandidate] = useState<Divisao | null>(null);

  // Form State
  const [formNome, setFormNome] = useState('');
  const [formTipo, setFormTipo] = useState<TipoDivisao>('Trimestral');
  const [formOrdem, setFormOrdem] = useState<number>(1);
  const [formDataInicio, setFormDataInicio] = useState<string>('');
  const [formDataFim, setFormDataFim] = useState<string>('');
  const [formRecuperacaoFinal, setFormRecuperacaoFinal] = useState<boolean>(false);
  const [formConceitoFinal, setFormConceitoFinal] = useState<boolean>(false);
  const [formConsiderarMaiorNota, setFormConsiderarMaiorNota] = useState<boolean>(false);
  const [formSituacao, setFormSituacao] = useState<'Ativo' | 'Inativo'>('Ativo');

  const filtered = divisoes.filter((d) => {
    const matchNome = d.nome.toLowerCase().includes(filterNome.toLowerCase());
    const matchTipo = filterTipo === 'TODOS' ? true : d.tipo === filterTipo;
    const matchSit =
      filterSituacao === 'TODOS'
        ? true
        : filterSituacao === 'FECHADA'
        ? !!resumos[d.id]?.fechada
        : !resumos[d.id]?.fechada;
    return matchNome && matchTipo && matchSit;
  });

  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const toggleSelectAll = () => {
    if (selectedIds.length === filtered.length && filtered.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filtered.map((item) => item.id));
    }
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBatchDelete = async () => {
    if (selectedIds.length === 0) return;
    let successCount = 0;
    let failCount = 0;
    for (const id of selectedIds) {
      const res = await deleteDivisao(id);
      if (res.success) {
        successCount++;
      } else {
        failCount++;
      }
    }
    setSelectedIds([]);
    onRefresh();
    if (failCount > 0) {
      onShowToast(`${successCount} excluído(s). ${failCount} não puderam ser excluídos pois possuem vínculo.`, 'warning');
    } else {
      onShowToast(`${successCount} Divisão(ões) excluída(s) com sucesso.`, 'success');
    }
  };

  const handleBatchStatus = async (novo: 'ABERTA' | 'FECHADA') => {
    if (selectedIds.length === 0) return;
    if (novo === 'ABERTA' && !isAdmin) {
      onShowToast('Somente o Administrador pode reabrir uma divisão.', 'warning');
      return;
    }
    const total = selectedIds.length;
    let ok = 0;
    let falhas = 0;
    let comPendencia = 0;
    for (const id of selectedIds) {
      const d = divisoes.find((item) => item.id === id);
      if (!d) continue;
      const res =
        novo === 'FECHADA'
          ? await fecharDivisaoAcademica(d, activeSchool?.id)
          : await reabrirDivisaoAcademica(d, activeSchool?.id);
      if (res.success) ok += 1;
      else {
        falhas += 1;
        const pendencias = (res as { pendencias?: unknown[] }).pendencias;
        if (Array.isArray(pendencias) && pendencias.length > 0) comPendencia += 1;
      }
    }
    setSelectedIds([]);
    onRefresh();
    const acao = novo === 'FECHADA' ? 'fechada(s)' : 'reaberta(s)';
    const detalhe = falhas > 0 ? ` ${falhas} não puderam ser ${novo === 'FECHADA' ? 'fechadas' : 'reabertas'}${comPendencia > 0 ? ` (${comPendencia} com pendências)` : ''}.` : '';
    onShowToast(`${ok} de ${total} divisão(ões) ${acao}.${detalhe}`, falhas > 0 ? 'warning' : 'success');
  };

  const handleOpenModal = (mode: 'INCLUIR' | 'EDITAR' | 'VISUALIZAR', item?: Divisao) => {
    setModalMode(mode);
    setSelectedItem(item || null);

    if (item && (mode === 'EDITAR' || mode === 'VISUALIZAR')) {
      setFormNome(item.nome);
      setFormTipo(item.tipo);
      setFormOrdem(item.ordem);
      setFormDataInicio(item.dataInicio || '');
      setFormDataFim(item.dataFim || '');
      setFormRecuperacaoFinal(item.recuperacaoFinal);
      setFormConceitoFinal(item.conceitoFinal);
      setFormConsiderarMaiorNota(item.considerarMaiorNota);
      setFormSituacao(item.situacao);
    } else {
      const nextOrdem = divisoes.length + 1;
      setFormNome('');
      setFormTipo('Trimestral');
      setFormOrdem(nextOrdem);
      
      // Datas padrão sugeridas conforme a ordem do trimestre
      if (nextOrdem === 1) {
        setFormDataInicio('2026-02-01');
        setFormDataFim('2026-05-31');
      } else if (nextOrdem === 2) {
        setFormDataInicio('2026-06-01');
        setFormDataFim('2026-08-31');
      } else if (nextOrdem === 3) {
        setFormDataInicio('2026-09-01');
        setFormDataFim('2026-12-20');
      } else {
        setFormDataInicio('');
        setFormDataFim('');
      }

      setFormRecuperacaoFinal(false);
      setFormConceitoFinal(false);
      setFormConsiderarMaiorNota(false);
      setFormSituacao('Ativo');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formNome.trim()) {
      onShowToast('Preencha o Nome da Divisão.', 'warning');
      return;
    }

    const payload: Divisao = {
      id: selectedItem ? selectedItem.id : `div-${Date.now()}`,
      escolaId: selectedItem?.escolaId || activeSchool?.id,
      nome: formNome.trim().toUpperCase(),
      tipo: formTipo,
      ordem: Number(formOrdem),
      dataInicio: formDataInicio || undefined,
      dataFim: formDataFim || undefined,
      recuperacaoFinal: formRecuperacaoFinal,
      conceitoFinal: formConceitoFinal,
      considerarMaiorNota: formConsiderarMaiorNota,
      situacao: formSituacao,
    };

    const res = await saveDivisao(payload, activeSchool?.id);
    if (res.error) {
      onShowToast(`Erro ao salvar: ${res.error}`, 'warning');
    } else {
      onShowToast(
        selectedItem ? 'Divisão alterada com sucesso!' : 'Nova Divisão incluída com sucesso!',
        'success'
      );
      setModalMode(null);
      onRefresh();
    }
  };

  const handleDelete = async () => {
    if (!deleteCandidate) return;
    const res = await deleteDivisao(deleteCandidate.id);
    if (!res.success) {
      onShowToast(res.error || 'Não foi possível excluir esta Divisão.', 'warning');
    } else {
      onShowToast(`Divisão "${deleteCandidate.nome}" excluída com sucesso.`, 'info');
      onRefresh();
    }
    setDeleteCandidate(null);
  };

  const handleToggleStatus = async () => {
    if (!statusCandidate) return;
    const fechando = !estaFechada(statusCandidate);

    // Regra do SIDED+: somente o Administrador reabre.
    if (!fechando && !isAdmin) {
      onShowToast('Somente o Administrador pode reabrir uma divisão.', 'warning');
      setStatusCandidate(null);
      return;
    }

    const res = fechando
      ? await fecharDivisaoAcademica(statusCandidate, activeSchool?.id)
      : await reabrirDivisaoAcademica(statusCandidate, activeSchool?.id);

    if (!res.success) {
      onShowToast(res.error || `Erro ao ${fechando ? 'fechar' : 'reabrir'} a divisão.`, 'warning');
      setStatusCandidate(null);
      return;
    }

    onShowToast(
      fechando
        ? `Divisão "${statusCandidate.nome}" FECHADA (${res.turmas} turma(s)). Data e hora gravadas no banco.`
        : `Divisão "${statusCandidate.nome}" REABERTA (${res.turmas} turma(s)).`,
      'success'
    );
    setStatusCandidate(null);
    onRefresh();
  };

  if (modalMode) {
    return (
      <div className="bg-white rounded-xl border border-sky-200 shadow-xs overflow-hidden animate-in fade-in duration-150 space-y-6">
        {/* Full Screen Header */}
        <div className="bg-sky-900 text-white p-4 md:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-sky-800">
          <div className="flex items-center space-x-3">
            <button
              type="button"
              onClick={() => setModalMode(null)}
              className="p-2.5 rounded-xl bg-sky-800 hover:bg-sky-700 text-sky-100 hover:text-white transition-all flex items-center space-x-2 text-xs font-bold cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Voltar para Lista</span>
            </button>
            <div>
              <span className="text-[10px] font-black uppercase text-sky-300 tracking-wider">
                {modalMode === 'INCLUIR' && 'Novo Cadastro'}
                {modalMode === 'EDITAR' && 'Edição de Registro'}
                {modalMode === 'VISUALIZAR' && 'Visualização Completa'}
              </span>
              <h2 className="text-base md:text-lg font-black text-white uppercase tracking-wide flex items-center space-x-2">
                <Layers className="w-5 h-5 text-sky-300" />
                <span>
                  {modalMode === 'INCLUIR' && 'Incluir Nova Divisão'}
                  {modalMode === 'EDITAR' && `Alterar Divisão: ${selectedItem?.nome || ''}`}
                  {modalMode === 'VISUALIZAR' && `Detalhes da Divisão: ${selectedItem?.nome || ''}`}
                </span>
              </h2>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => setModalMode(null)}
              className="px-4 py-2 rounded-xl bg-sky-800/80 text-sky-100 hover:bg-sky-700 font-bold text-xs transition-all cursor-pointer flex items-center space-x-1"
            >
              <X className="w-4 h-4" />
              <span>{modalMode === 'VISUALIZAR' ? 'Fechar Tela' : 'Cancelar'}</span>
            </button>
            {modalMode !== 'VISUALIZAR' && (
              <button
                type="button"
                onClick={handleSave}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs transition-all shadow-sm cursor-pointer flex items-center space-x-2"
              >
                <Save className="w-4 h-4" />
                <span>Salvar Divisão</span>
              </button>
            )}
          </div>
        </div>

        {/* Full Screen Form */}
        <form onSubmit={handleSave} className="p-6 md:p-8 space-y-6 text-xs max-w-5xl mx-auto">
          <div className="bg-sky-50/50 p-5 rounded-2xl border border-sky-100 space-y-4">
            <h3 className="text-xs font-black uppercase tracking-wider text-sky-900 border-b border-sky-200/80 pb-2 flex items-center space-x-2">
              <Layers className="w-4 h-4 text-sky-700" />
              <span>Identificação da Divisão Acadêmica</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                  Nome da Divisão <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formNome}
                  onChange={(e) => setFormNome(e.target.value)}
                  placeholder="Ex: 1º TRIMESTRE"
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold uppercase bg-white"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                  Tipo da Divisão <span className="text-rose-600">*</span>
                </label>
                <select
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formTipo}
                  onChange={(e) => setFormTipo(e.target.value as TipoDivisao)}
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-white"
                >
                  <option value="Trimestral">Trimestral</option>
                  <option value="Bimestral">Bimestral</option>
                  <option value="Semestral">Semestral</option>
                  <option value="Anual">Anual</option>
                  <option value="Personalizado">Personalizado</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">Ordem da Divisão</label>
                <input
                  type="number"
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formOrdem}
                  onChange={(e) => setFormOrdem(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-white"
                  min={1}
                />
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">Situação do Registro</label>
                <select
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formSituacao}
                  onChange={(e) => setFormSituacao(e.target.value as any)}
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-white"
                >
                  <option value="Ativo">ABERTA (Ativo)</option>
                  <option value="Inativo">FECHADA (Inativo)</option>
                </select>
              </div>
            </div>

            {/* CAMPOS DE DATAS DE INÍCIO E FIM DA DIVISÃO / TRIMESTRE */}
            <div className="p-4 bg-amber-50/70 border border-amber-200 rounded-2xl space-y-3">
              <div className="flex items-center justify-between">
                <p className="font-extrabold text-amber-950 text-xs uppercase tracking-wider flex items-center space-x-2">
                  <Calendar className="w-4 h-4 text-amber-700" />
                  <span>Vigência / Calendário do Trimestre (Início e Fim)</span>
                </p>
                <span className="text-[10px] text-amber-800 font-medium">Auto-cálculo de aulas/notas</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                    Data de Início <span className="text-amber-700">*</span>
                  </label>
                  <input
                    type="date"
                    disabled={modalMode === 'VISUALIZAR'}
                    value={formDataInicio}
                    onChange={(e) => setFormDataInicio(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                    Data de Fim <span className="text-amber-700">*</span>
                  </label>
                  <input
                    type="date"
                    disabled={modalMode === 'VISUALIZAR'}
                    value={formDataFim}
                    onChange={(e) => setFormDataFim(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-white"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-3 p-5 bg-sky-50/70 border border-sky-200 rounded-2xl">
            <p className="font-extrabold text-sky-950 text-xs uppercase tracking-wider mb-2 flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 text-sky-700" />
              <span>Regras e Indicadores Especiais</span>
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <label className="flex items-center space-x-3 p-3 bg-white rounded-xl border border-sky-100 cursor-pointer hover:bg-sky-100/50 transition-all">
                <input
                  type="checkbox"
                  disabled={modalMode === 'VISUALIZAR'}
                  checked={formRecuperacaoFinal}
                  onChange={(e) => setFormRecuperacaoFinal(e.target.checked)}
                  className="w-4 h-4 text-sky-600 rounded"
                />
                <div>
                  <span className="font-bold text-slate-800 block">Recuperação Final</span>
                  <span className="text-[10px] text-slate-500">Divisão de recuperação extraordinária</span>
                </div>
              </label>

              <label className="flex items-center space-x-3 p-3 bg-white rounded-xl border border-sky-100 cursor-pointer hover:bg-sky-100/50 transition-all">
                <input
                  type="checkbox"
                  disabled={modalMode === 'VISUALIZAR'}
                  checked={formConceitoFinal}
                  onChange={(e) => setFormConceitoFinal(e.target.checked)}
                  className="w-4 h-4 text-sky-600 rounded"
                />
                <div>
                  <span className="font-bold text-slate-800 block">Conceito Final</span>
                  <span className="text-[10px] text-slate-500">Avaliação por parecer ou conceitos</span>
                </div>
              </label>

              <label className="flex items-center space-x-3 p-3 bg-white rounded-xl border border-sky-100 cursor-pointer hover:bg-sky-100/50 transition-all">
                <input
                  type="checkbox"
                  disabled={modalMode === 'VISUALIZAR'}
                  checked={formConsiderarMaiorNota}
                  onChange={(e) => setFormConsiderarMaiorNota(e.target.checked)}
                  className="w-4 h-4 text-sky-600 rounded"
                />
                <div>
                  <span className="font-bold text-slate-800 block">Considerar Maior Nota</span>
                  <span className="text-[10px] text-slate-500">Prevalece a maior nota alcançada</span>
                </div>
              </label>
            </div>
          </div>

          {modalMode === 'VISUALIZAR' && selectedItem && (
            <div className="p-4 bg-sky-50 rounded-xl border border-sky-200 text-xs text-sky-900 space-y-2">
              <p className="font-extrabold uppercase text-[11px] tracking-wider text-sky-950">Histórico do Registro:</p>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                <div>Código Interno: <span className="font-mono font-bold">{selectedItem.id}</span></div>
                <div>Situação: <span className="font-bold">{estaFechada(selectedItem) ? 'FECHADA' : 'ABERTA'}</span></div>
                <div>Fechada em: <span className="font-mono">{formatarDataFechamento(resumos[selectedItem.id]?.fechadoEm)}</span></div>
                <div>Criado em: <span className="font-mono">{selectedItem.criadoEm || 'N/A'}</span></div>
              </div>
            </div>
          )}

          {/* Action Footer */}
          <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setModalMode(null)}
              className="px-5 py-2.5 rounded-xl bg-slate-100 text-slate-700 font-bold hover:bg-slate-200 transition-all cursor-pointer flex items-center space-x-2"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{modalMode === 'VISUALIZAR' ? 'Voltar para a Tabela' : 'Cancelar Alterações'}</span>
            </button>

            {modalMode !== 'VISUALIZAR' && (
              <button
                type="submit"
                className="px-6 py-2.5 rounded-xl bg-sky-900 hover:bg-sky-950 text-white font-black text-xs transition-all shadow-md cursor-pointer flex items-center space-x-2"
              >
                <Save className="w-4 h-4 text-sky-300" />
                <span>CONFIRMAR E SALVAR</span>
              </button>
            )}
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Search & Actions Bar */}
      <div className="bg-white p-4 rounded-xl border border-sky-200 shadow-2xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center space-x-2">
            <Layers className="w-5 h-5 text-sky-700" />
            <h2 className="text-sm font-black text-sky-950 uppercase tracking-wider">
              2. Pesquisar Divisões
            </h2>
          </div>
          <button
            onClick={() => handleOpenModal('INCLUIR')}
            className="inline-flex items-center justify-center space-x-2 px-3.5 py-2 rounded-xl bg-sky-700 text-white font-extrabold text-xs hover:bg-sky-800 transition-all shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>INCLUIR NOVA DIVISÃO</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Descrição / Nome da Divisão</label>
            <div className="relative">
              <input
                type="text"
                placeholder="Ex: 1º TRIMESTRE"
                value={filterNome}
                onChange={(e) => setFilterNome(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-sky-500"
              />
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Tipo da Divisão</label>
            <select
              value={filterTipo}
              onChange={(e) => setFilterTipo(e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-sky-500"
            >
              <option value="TODOS">Todos os Tipos</option>
              <option value="Trimestral">Trimestral</option>
              <option value="Bimestral">Bimestral</option>
              <option value="Semestral">Semestral</option>
              <option value="Anual">Anual</option>
              <option value="Personalizado">Personalizado</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Situação</label>
            <select
              value={filterSituacao}
              onChange={(e) => setFilterSituacao(e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-sky-500"
            >
              <option value="TODOS">Todas as Situações</option>
              <option value="ABERTA">ABERTA</option>
              <option value="FECHADA">FECHADA</option>
            </select>
          </div>
        </div>
      </div>

      {resumoErro && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold p-3 rounded-xl">
          Não foi possível ler o fechamento das divisões: {resumoErro}
        </div>
      )}

      {/* Batch Actions Bar */}
      {selectedIds.length > 0 && (
        <div className="bg-sky-900 text-white p-3 rounded-xl flex flex-wrap items-center justify-between gap-3 shadow-md animate-in fade-in">
          <div className="flex items-center space-x-2">
            <span className="w-5 h-5 rounded-md bg-sky-700 text-sky-100 flex items-center justify-center text-xs font-black">
              {selectedIds.length}
            </span>
            <span className="text-xs font-bold">item(ns) selecionado(s)</span>
          </div>

          <div className="flex items-center space-x-2">
            <button
              disabled={!isAdmin}
              title={isAdmin ? 'Reabrir divisões selecionadas' : 'Somente o Administrador pode reabrir'}
              onClick={() => handleBatchStatus('ABERTA')}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer transition-all flex items-center space-x-1"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Reabrir Selecionadas</span>
            </button>
            <button
              onClick={() => handleBatchStatus('FECHADA')}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer transition-all flex items-center space-x-1"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Fechar Selecionadas</span>
            </button>
            <button
              onClick={handleBatchDelete}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer transition-all flex items-center space-x-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Excluir Selecionados</span>
            </button>
            <button
              onClick={() => setSelectedIds([])}
              className="px-3 py-1.5 rounded-lg bg-sky-800 hover:bg-sky-700 text-sky-200 text-xs font-bold cursor-pointer transition-all"
            >
              Desmarcar
            </button>
          </div>
        </div>
      )}

      {/* Datatable */}
      <div className="bg-white rounded-xl border border-sky-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-sky-900 text-white font-extrabold text-[11px] uppercase tracking-wider">
                <th className="py-2.5 px-3 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={selectedIds.length === filtered.length && filtered.length > 0}
                    onChange={toggleSelectAll}
                    className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer"
                  />
                </th>
                <th className="py-2.5 px-3">Nome da Divisão</th>
                <th className="py-2.5 px-3">Tipo</th>
                <th className="py-2.5 px-3 text-center">Ordem</th>
                <th className="py-2.5 px-3 text-center">Início / Fim (Vigência)</th>
                <th className="py-2.5 px-3 text-center">Rec. Final</th>
                <th className="py-2.5 px-3 text-center">Conceito Final</th>
                <th className="py-2.5 px-3 text-center">Maior Nota</th>
                <th className="py-2.5 px-3 text-center">Fechamento (Data/Hora)</th>
                <th className="py-2.5 px-3 text-center">Situação</th>
                <th className="py-2.5 px-3 text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-medium">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-slate-400 font-bold">
                    Nenhuma divisão encontrada.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const isSelected = selectedIds.includes(item.id);
                  return (
                    <tr
                      key={item.id}
                      className={`transition-all ${
                        isSelected ? 'bg-sky-100/70 hover:bg-sky-100' : 'hover:bg-sky-50/60'
                      }`}
                    >
                      <td className="py-2.5 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectRow(item.id)}
                          className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer"
                        />
                      </td>
                      <td className="py-2.5 px-3 font-bold text-sky-950">{item.nome}</td>
                      <td className="py-2.5 px-3 text-slate-700">{item.tipo}</td>
                      <td className="py-2.5 px-3 text-center font-mono font-bold text-sky-900">{item.ordem}</td>
                      <td className="py-2.5 px-3 text-center text-xs">
                        {item.dataInicio || item.dataFim ? (
                          <span className="inline-flex items-center space-x-1 px-2 py-1 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 font-medium text-[11px]">
                            <Calendar className="w-3 h-3 text-amber-700 shrink-0" />
                            <span>
                              {item.dataInicio ? item.dataInicio.split('-').reverse().join('/') : '?'}
                              {' à '}
                              {item.dataFim ? item.dataFim.split('-').reverse().join('/') : '?'}
                            </span>
                          </span>
                        ) : (
                          <span className="text-slate-400 font-normal italic text-[11px]">Não informada</span>
                        )}
                      </td>
                    <td className="py-2.5 px-3 text-center">
                      <span className={`font-bold ${item.recuperacaoFinal ? 'text-amber-700' : 'text-slate-400'}`}>
                        {item.recuperacaoFinal ? 'Sim' : 'Não'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span className={`font-bold ${item.conceitoFinal ? 'text-indigo-700' : 'text-slate-400'}`}>
                        {item.conceitoFinal ? 'Sim' : 'Não'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span className={`font-bold ${item.considerarMaiorNota ? 'text-emerald-700' : 'text-slate-400'}`}>
                        {item.considerarMaiorNota ? 'Sim' : 'Não'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-center text-[11px]">
                      {estaFechada(item) ? (
                        <span className="inline-flex items-center space-x-1 px-2 py-1 rounded-lg bg-rose-50 text-rose-900 border border-rose-200 font-bold">
                          <Clock className="w-3 h-3 text-rose-700 shrink-0" />
                          <span>{formatarDataFechamento(resumos[item.id]?.fechadoEm)}</span>
                        </span>
                      ) : (
                        <span className="text-slate-400 font-normal italic text-[11px]">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span
                        className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                          !estaFechada(item)
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : 'bg-rose-100 text-rose-800 border border-rose-300'
                        }`}
                      >
                        {!estaFechada(item) ? <CheckCircle2 className="w-3 h-3 text-emerald-600" /> : <Lock className="w-3 h-3 text-rose-600" />}
                        <span>{estaFechada(item) ? 'FECHADA' : 'ABERTA'}</span>
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center justify-center space-x-1">
                        <button
                          onClick={() => handleOpenModal('VISUALIZAR', item)}
                          title="Visualizar"
                          className="p-1 rounded bg-slate-100 text-slate-700 hover:bg-sky-100 hover:text-sky-900 transition-all"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => handleOpenModal('EDITAR', item)}
                          title="Alterar"
                          className="p-1 rounded bg-slate-100 text-slate-700 hover:bg-amber-100 hover:text-amber-900 transition-all"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => setStatusCandidate(item)}
                          title={
                            estaFechada(item)
                              ? isAdmin
                                ? 'Reabrir divisão'
                                : 'Somente o Administrador pode reabrir'
                              : 'Fechar divisão'
                          }
                          className={`p-1 rounded transition-all ${
                            estaFechada(item)
                              ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                              : 'bg-slate-100 text-slate-700 hover:bg-rose-100 hover:text-rose-900'
                          }`}
                        >
                          {estaFechada(item) ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                        </button>

                        <button
                          onClick={() => setDeleteCandidate(item)}
                          title="Excluir"
                          className="p-1 rounded bg-slate-100 text-slate-700 hover:bg-rose-100 hover:text-rose-900 transition-all"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {deleteCandidate && (
        <div className="fixed inset-0 bg-sky-950/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 border border-rose-200 shadow-2xl space-y-4">
            <div className="flex items-center space-x-3 text-rose-700">
              <AlertCircle className="w-6 h-6 shrink-0" />
              <h3 className="text-sm font-black uppercase">Confirmar Exclusão de Divisão</h3>
            </div>
            <p className="text-xs text-slate-700">
              Pense bem! Você confirma a exclusão da divisão <strong>"{deleteCandidate.nome}"</strong>?
            </p>
            <div className="flex items-center justify-end space-x-2 pt-2">
              <button
                onClick={() => setDeleteCandidate(null)}
                className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                onClick={handleDelete}
                className="px-3 py-1.5 rounded-lg bg-rose-700 text-white text-xs font-bold hover:bg-rose-800"
              >
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Status Toggle Modal */}
      {statusCandidate && (
        <div className="fixed inset-0 bg-sky-950/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 border border-sky-200 shadow-2xl space-y-4">
            <div className="flex items-center space-x-3 text-sky-900">
              {estaFechada(statusCandidate) ? (
                <Unlock className="w-6 h-6 shrink-0 text-emerald-600" />
              ) : (
                <Lock className="w-6 h-6 shrink-0 text-rose-600" />
              )}
              <h3 className="text-sm font-black uppercase">
                {estaFechada(statusCandidate) ? 'Reabrir Divisão' : 'Fechar Divisão'}
              </h3>
            </div>
            <p className="text-xs text-slate-700">
              {estaFechada(statusCandidate) ? (
                <>Deseja reabrir a divisão <strong>"{statusCandidate.nome}"</strong>? As notas, chamadas e aulas voltam a ser aceitas. O fechamento fica no histórico (data de abertura registrada).</>
              ) : (
                <>Deseja fechar a divisão <strong>"{statusCandidate.nome}"</strong>? O sistema verifica as pendências do SIDED+ (metas de aulas, chamadas e notas). Notas, chamadas e geração de aulas passam a ser recusadas nesta divisão, e a data/hora do fechamento fica registrada.</>
              )}
            </p>
            <div className="flex items-center justify-end space-x-2 pt-2">
              <button
                onClick={() => setStatusCandidate(null)}
                className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                onClick={handleToggleStatus}
                className="px-3 py-1.5 rounded-lg bg-sky-800 text-white text-xs font-bold hover:bg-sky-900"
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
