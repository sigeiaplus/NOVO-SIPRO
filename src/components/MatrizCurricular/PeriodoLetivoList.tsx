import React, { useState } from 'react';
import { Search, Plus, Eye, Edit3, Trash2, Calendar, CheckCircle2, XCircle, AlertCircle, RefreshCw, Power, ArrowLeft, Save, X } from 'lucide-react';
import { PeriodoLetivo } from '../../types/matrizCurricular';
import { School } from '../../types/student';
import { savePeriodoLetivo, deletePeriodoLetivo } from '../../lib/matrizCurricularApi';
import { formatDateToDisplay } from '../../utils/codeAndDateUtils';
import { confirmarAcao, iniciarProcessando } from '../../lib/toastGlobal';
import { consumirContextoPendenciaEncerramentoGeral } from '../../lib/contextoPendenciaEncerramentoGeral';

interface Props {
  periodos: PeriodoLetivo[];
  onRefresh: () => void;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning') => void;
  activeSchool?: School;
  anoLetivoPeriodoId?: string;
}

export const PeriodoLetivoList: React.FC<Props> = ({ periodos, onRefresh, onShowToast, activeSchool, anoLetivoPeriodoId }) => {
  const contextoPendencia = consumirContextoPendenciaEncerramentoGeral('matriz-periodo');
  const periodoPreSelecionado = contextoPendencia
    && periodos.some((periodo) => String(periodo.id) === contextoPendencia.periodoId)
    ? contextoPendencia
    : null;
  const [filterNome, setFilterNome] = useState('');
  const [filterAno, setFilterAno] = useState(
    periodoPreSelecionado ? String(periodoPreSelecionado.ano) : '',
  );
  const [filterSituacao, setFilterSituacao] = useState('TODOS');

  const [modalMode, setModalMode] = useState<'INCLUIR' | 'EDITAR' | 'VISUALIZAR' | null>(null);
  const [selectedItem, setSelectedItem] = useState<PeriodoLetivo | null>(null);

  // Form State
  const [formNome, setFormNome] = useState('');
  const [formAno, setFormAno] = useState<number>(new Date().getFullYear());
  const [formDataInicial, setFormDataInicial] = useState('');
  const [formDataFinal, setFormDataFinal] = useState('');
  const [formSituacao, setFormSituacao] = useState<'Ativo' | 'Inativo' | 'Encerrado'>('Ativo');

  const filtered = periodos.filter((p) => {
    const matchNome = p.nome.toLowerCase().includes(filterNome.toLowerCase());
    const matchAno = filterAno ? p.anoLetivo.toString() === filterAno : true;
    const matchSit = filterSituacao === 'TODOS' ? true : p.situacao === filterSituacao;
    return matchNome && matchAno && matchSit;
  });

  const [selectedIds, setSelectedIds] = useState<string[]>(
    periodoPreSelecionado ? [periodoPreSelecionado.periodoId] : [],
  );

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
    const resposta = await confirmarAcao({
      mensagem: `Deseja excluir ${selectedIds.length} Ano(s) Letivo(s) selecionado(s)?`,
      variante: 'vermelho',
      rotuloConfirmar: 'Excluir definitivamente',
    });
    if (!resposta.confirmado) return;
    iniciarProcessando();
    let successCount = 0;
    let failCount = 0;
    for (const id of selectedIds) {
      const res = await deletePeriodoLetivo(id);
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
      onShowToast(`${successCount} Ano(s) Letivo(s) excluído(s) com sucesso.`, 'success');
    }
  };

  const handleBatchStatus = async (newStatus: 'Ativo' | 'Inativo') => {
    if (selectedIds.length === 0) return;
    const resposta = await confirmarAcao({
      mensagem: `Deseja alterar ${selectedIds.length} Ano(s) Letivo(s) selecionado(s) para ${newStatus}?`,
    });
    if (!resposta.confirmado) return;
    iniciarProcessando();
    for (const id of selectedIds) {
      const p = periodos.find((item) => item.id === id);
      if (p) {
        await savePeriodoLetivo({ ...p, situacao: newStatus }, activeSchool?.id);
      }
    }
    setSelectedIds([]);
    onRefresh();
    onShowToast(`${selectedIds.length} item(ns) alterado(s) para ${newStatus}.`, 'success');
  };

  const handleOpenModal = (mode: 'INCLUIR' | 'EDITAR' | 'VISUALIZAR', item?: PeriodoLetivo) => {
    setModalMode(mode);
    setSelectedItem(item || null);

    if (item && (mode === 'EDITAR' || mode === 'VISUALIZAR')) {
      setFormNome(item.nome);
      setFormAno(item.anoLetivo);
      setFormDataInicial(item.dataInicial);
      setFormDataFinal(item.dataFinal);
      setFormSituacao(item.situacao);
    } else {
      setFormNome(`Ano Letivo ${new Date().getFullYear() + 1}`);
      setFormAno(new Date().getFullYear() + 1);
      setFormDataInicial(`${new Date().getFullYear() + 1}-02-01`);
      setFormDataFinal(`${new Date().getFullYear() + 1}-12-18`);
      setFormSituacao('Ativo');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formNome.trim()) {
      onShowToast('Preencha o Nome do Ano Letivo.', 'warning');
      return;
    }

    const payload: PeriodoLetivo = {
      id: selectedItem ? selectedItem.id : `per-${Date.now()}`,
      escolaId: selectedItem?.escolaId || activeSchool?.id,
      nome: formNome.trim(),
      anoLetivo: Number(formAno),
      dataInicial: formDataInicial,
      dataFinal: formDataFinal,
      situacao: formSituacao,
    };

    const res = await savePeriodoLetivo(payload, activeSchool?.id);
    if (res.error) {
      onShowToast(`Erro ao salvar: ${res.error}`, 'warning');
    } else {
      onShowToast(
        selectedItem ? 'Ano Letivo alterado com sucesso!' : 'Novo Ano Letivo cadastrado!',
        'success'
      );
      setModalMode(null);
      window.dispatchEvent(new CustomEvent('sirede:ano-letivo-alterado'));
      onRefresh();
    }
  };

  const pedirExclusao = async (item: PeriodoLetivo) => {
    const resposta = await confirmarAcao({
      mensagem: `Deseja excluir o Ano Letivo "${item.nome}"?`,
      variante: 'vermelho',
      rotuloConfirmar: 'Excluir definitivamente',
    });
    if (resposta.confirmado) await handleDelete(item);
  };

  const handleDelete = async (deleteCandidate: PeriodoLetivo) => {
    iniciarProcessando();
    const res = await deletePeriodoLetivo(deleteCandidate.id);
    if (!res.success) {
      onShowToast(res.error || 'Erro ao excluir ano letivo.', 'warning');
    } else {
      onShowToast(`Ano Letivo "${deleteCandidate.nome}" excluído com sucesso.`, 'info');
      onRefresh();
    }
  };

  const pedirSituacao = async (item: PeriodoLetivo) => {
    const resposta = await confirmarAcao({
      mensagem: `Deseja alterar a situação do Ano Letivo "${item.nome}" para ${item.situacao === 'Ativo' ? 'INATIVO' : 'ATIVO'}?`,
    });
    if (resposta.confirmado) await handleToggleStatus(item);
  };

  const handleToggleStatus = async (statusCandidate: PeriodoLetivo) => {
    iniciarProcessando();
    const nextSit = statusCandidate.situacao === 'Ativo' ? 'Inativo' : 'Ativo';
    const updated: PeriodoLetivo = {
      ...statusCandidate,
      situacao: nextSit,
    };
    await savePeriodoLetivo(updated, activeSchool?.id);
    onShowToast(`Ano Letivo "${statusCandidate.nome}" agora está ${nextSit}.`, 'info');
    onRefresh();
  };

  if (modalMode) {
    return (
      <div data-ano-letivo-permitido={modalMode === 'INCLUIR' ? true : undefined} className="bg-white rounded-xl border border-sky-200 shadow-xs overflow-hidden animate-in fade-in duration-150 space-y-6">
        {/* Full Screen Top Navigation Header */}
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
                <Calendar className="w-5 h-5 text-sky-300" />
                <span>
                  {modalMode === 'INCLUIR' && 'Incluir Ano Letivo'}
                  {modalMode === 'EDITAR' && `Alterar Ano Letivo: ${selectedItem?.nome || ''}`}
                  {modalMode === 'VISUALIZAR' && `Detalhes do Ano Letivo: ${selectedItem?.nome || ''}`}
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
                <span>Salvar Período</span>
              </button>
            )}
          </div>
        </div>

        {/* Full Screen Form Content */}
        <form onSubmit={handleSave} className="p-6 md:p-8 space-y-6 text-xs max-w-5xl mx-auto">
          <div className="bg-sky-50/50 p-5 rounded-2xl border border-sky-100 space-y-4">
            <h3 className="text-xs font-black uppercase tracking-wider text-sky-900 border-b border-sky-200/80 pb-2 flex items-center space-x-2">
              <Calendar className="w-4 h-4 text-sky-700" />
              <span>Dados Principais do Ano Letivo</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                  Nome do Ano Letivo <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formNome}
                  onChange={(e) => setFormNome(e.target.value)}
                  placeholder="Ex: Ano Letivo 2027"
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-white"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                  Ano Letivo <span className="text-rose-600">*</span>
                </label>
                <input
                  type="number"
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formAno}
                  onChange={(e) => setFormAno(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-white"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">Data Inicial</label>
                <input
                  type="date"
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formDataInicial}
                  onChange={(e) => setFormDataInicial(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 bg-white font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">Data Final</label>
                <input
                  type="date"
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formDataFinal}
                  onChange={(e) => setFormDataFinal(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 bg-white font-mono"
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
                  <option value="Ativo">Ativo</option>
                  <option value="Inativo">Inativo</option>
                  {formSituacao === 'Encerrado' && <option value="Encerrado">Encerrado</option>}
                </select>
              </div>
            </div>
          </div>

          {modalMode === 'VISUALIZAR' && selectedItem && (
            <div className="p-4 bg-sky-50 rounded-xl border border-sky-200 text-xs text-sky-900 space-y-2">
              <p className="font-extrabold uppercase text-[11px] tracking-wider text-sky-950">Informações Internas:</p>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                <div>Identificador: <span className="font-mono font-bold">{selectedItem.id}</span></div>
                <div>Status: <span className="font-bold">{selectedItem.situacao}</span></div>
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
            <Calendar className="w-5 h-5 text-sky-700" />
            <h2 className="text-sm font-black text-sky-950 uppercase tracking-wider">
              1. Pesquisar Anos Letivos
            </h2>
          </div>
          <button
            onClick={() => handleOpenModal('INCLUIR')}
            className="inline-flex items-center justify-center space-x-2 px-3.5 py-2 rounded-xl bg-sky-700 text-white font-extrabold text-xs hover:bg-sky-800 transition-all shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>INCLUIR NOVO PERÍODO</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Nome do Período</label>
            <div className="relative">
              <input
                type="text"
                placeholder="Ex: Ano Letivo 2027"
                value={filterNome}
                onChange={(e) => setFilterNome(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-sky-500"
              />
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Ano Letivo</label>
            <input
              type="number"
              placeholder="Ex: 2027"
              value={filterAno}
              onChange={(e) => setFilterAno(e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Situação</label>
            <select
              value={filterSituacao}
              onChange={(e) => setFilterSituacao(e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-sky-500"
            >
              <option value="TODOS">Todas as Situações</option>
              <option value="Ativo">Ativo</option>
              <option value="Inativo">Inativo</option>
              <option value="Encerrado">Encerrado</option>
            </select>
          </div>
        </div>
      </div>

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
              data-sirede-confirmacao-propria="true" onClick={() => handleBatchStatus('Ativo')}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer transition-all flex items-center space-x-1"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Ativar Selecionados</span>
            </button>
            <button
              data-sirede-confirmacao-propria="true" onClick={() => handleBatchStatus('Inativo')}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer transition-all flex items-center space-x-1"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Inativar Selecionados</span>
            </button>
            <button
              data-sirede-confirmacao-propria="true" onClick={handleBatchDelete}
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

      {/* Cards em forma de lista */}
      <div className="sirede-lista-cards">
        <div className="sirede-lista-cabecalho">
          <label className="sirede-item-lista-selecao">
            <input type="checkbox" checked={selectedIds.length === filtered.length && filtered.length > 0} onChange={toggleSelectAll} />
            Selecionar todos
          </label>
          <span className="text-xs font-bold">{filtered.length} ano(s) letivo(s)</span>
        </div>
        {filtered.length === 0 ? (
          <div className="sirede-lista-vazia">Nenhum ano letivo encontrado com os filtros aplicados.</div>
        ) : filtered.map((item) => {
          const isSelected = selectedIds.includes(item.id);
          return (
            <article key={item.id} className={`sirede-item-lista-card ${isSelected ? 'sirede-item-lista-card-selecionado' : ''}`}>
              <label className="sirede-item-lista-selecao" aria-label={`Selecionar ${item.nome}`}>
                <input type="checkbox" checked={isSelected} onChange={() => toggleSelectRow(item.id)} />
              </label>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="sirede-item-lista-titulo">{item.nome}</span>
                  {item.id === anoLetivoPeriodoId && (
                    <span className="rounded-full bg-[#0C326F] px-2 py-0.5 text-[10px] font-extrabold text-white">No filtro</span>
                  )}
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold ${item.situacao === 'Ativo' ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-slate-100 text-slate-600 border border-slate-300'}`}>
                    {item.situacao === 'Ativo' ? <CheckCircle2 className="w-3 h-3 text-emerald-600" /> : <XCircle className="w-3 h-3 text-slate-400" />}
                    {item.situacao}
                  </span>
                </div>
                <div className="sirede-item-lista-detalhes">
                  <span>Ano letivo <strong>{item.anoLetivo}</strong></span>
                  <span>Início <strong>{formatDateToDisplay(item.dataInicial) || '—'}</strong></span>
                  <span>Fim <strong>{formatDateToDisplay(item.dataFinal) || '—'}</strong></span>
                </div>
              </div>
              <div className="sirede-item-lista-acoes">
                <button type="button" onClick={() => handleOpenModal('VISUALIZAR', item)} title="Visualizar Detalhes"><Eye className="w-4 h-4" /> Visualizar</button>
                <button type="button" disabled={item.situacao === 'Encerrado'} onClick={() => handleOpenModal('EDITAR', item)} title={item.situacao === 'Encerrado' ? 'Ano letivo encerrado: somente consulta' : 'Alterar Ano Letivo'}><Edit3 className="w-4 h-4" /> Alterar</button>
                <button type="button" disabled={item.situacao === 'Encerrado'} onClick={() => pedirSituacao(item)} title={item.situacao === 'Encerrado' ? 'Ano letivo encerrado' : item.situacao === 'Ativo' ? 'Inativar' : 'Ativar'}><Power className="w-4 h-4" /> {item.situacao === 'Ativo' ? 'Inativar' : 'Ativar'}</button>
                <button type="button" className="sirede-acao-excluir" disabled={item.situacao === 'Encerrado'} onClick={() => pedirExclusao(item)} title={item.situacao === 'Encerrado' ? 'Ano letivo encerrado' : 'Excluir Ano Letivo'}><Trash2 className="w-4 h-4" /> Excluir</button>
              </div>
            </article>
          );
        })}
      </div>

    </div>
  );
};
