import React, { useState } from 'react';
import { Search, Plus, Eye, Edit3, Trash2, Calendar, CheckCircle2, XCircle, AlertCircle, RefreshCw, Power, ArrowLeft, Save, X } from 'lucide-react';
import { PeriodoLetivo } from '../../types/matrizCurricular';
import { School } from '../../types/student';
import { savePeriodoLetivo, deletePeriodoLetivo } from '../../lib/matrizCurricularApi';
import { formatDateToDisplay } from '../../utils/codeAndDateUtils';

interface Props {
  periodos: PeriodoLetivo[];
  onRefresh: () => void;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning') => void;
  activeSchool?: School;
}

export const PeriodoLetivoList: React.FC<Props> = ({ periodos, onRefresh, onShowToast, activeSchool }) => {
  const [filterNome, setFilterNome] = useState('');
  const [filterAno, setFilterAno] = useState('');
  const [filterSituacao, setFilterSituacao] = useState('TODOS');

  const [modalMode, setModalMode] = useState<'INCLUIR' | 'EDITAR' | 'VISUALIZAR' | null>(null);
  const [selectedItem, setSelectedItem] = useState<PeriodoLetivo | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<PeriodoLetivo | null>(null);
  const [statusCandidate, setStatusCandidate] = useState<PeriodoLetivo | null>(null);

  // Form State
  const [formNome, setFormNome] = useState('');
  const [formAno, setFormAno] = useState<number>(new Date().getFullYear());
  const [formDataInicial, setFormDataInicial] = useState('');
  const [formDataFinal, setFormDataFinal] = useState('');
  const [formSituacao, setFormSituacao] = useState<'Ativo' | 'Inativo'>('Ativo');

  const filtered = periodos.filter((p) => {
    const matchNome = p.nome.toLowerCase().includes(filterNome.toLowerCase());
    const matchAno = filterAno ? p.anoAdministrativo.toString() === filterAno : true;
    const matchSit = filterSituacao === 'TODOS' ? true : p.situacao === filterSituacao;
    return matchNome && matchAno && matchSit;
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
      onShowToast(`${successCount} Período(s) Letivo(s) excluído(s) com sucesso.`, 'success');
    }
  };

  const handleBatchStatus = async (newStatus: 'Ativo' | 'Inativo') => {
    if (selectedIds.length === 0) return;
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
      setFormAno(item.anoAdministrativo);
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
      onShowToast('Preencha o Nome do Período Letivo.', 'warning');
      return;
    }

    const payload: PeriodoLetivo = {
      id: selectedItem ? selectedItem.id : `per-${Date.now()}`,
      escolaId: selectedItem?.escolaId || activeSchool?.id,
      nome: formNome.trim(),
      anoAdministrativo: Number(formAno),
      dataInicial: formDataInicial,
      dataFinal: formDataFinal,
      situacao: formSituacao,
    };

    const res = await savePeriodoLetivo(payload, activeSchool?.id);
    if (res.error) {
      onShowToast(`Erro ao salvar: ${res.error}`, 'warning');
    } else {
      onShowToast(
        selectedItem ? 'Período Letivo alterado com sucesso!' : 'Novo Período Letivo cadastrado!',
        'success'
      );
      setModalMode(null);
      onRefresh();
    }
  };

  const handleDelete = async () => {
    if (!deleteCandidate) return;
    const res = await deletePeriodoLetivo(deleteCandidate.id);
    if (!res.success) {
      onShowToast(res.error || 'Erro ao excluir período letivo.', 'warning');
    } else {
      onShowToast(`Período Letivo "${deleteCandidate.nome}" excluído com sucesso.`, 'info');
      onRefresh();
    }
    setDeleteCandidate(null);
  };

  const handleToggleStatus = async () => {
    if (!statusCandidate) return;
    const nextSit = statusCandidate.situacao === 'Ativo' ? 'Inativo' : 'Ativo';
    const updated: PeriodoLetivo = {
      ...statusCandidate,
      situacao: nextSit,
    };
    await savePeriodoLetivo(updated, activeSchool?.id);
    onShowToast(`Período Letivo "${statusCandidate.nome}" agora está ${nextSit}.`, 'info');
    setStatusCandidate(null);
    onRefresh();
  };

  if (modalMode) {
    return (
      <div className="bg-white rounded-xl border border-sky-200 shadow-xs overflow-hidden animate-in fade-in duration-150 space-y-6">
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
                  {modalMode === 'INCLUIR' && 'Incluir Período Letivo'}
                  {modalMode === 'EDITAR' && `Alterar Período Letivo: ${selectedItem?.nome || ''}`}
                  {modalMode === 'VISUALIZAR' && `Detalhes do Período Letivo: ${selectedItem?.nome || ''}`}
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
              <span>Dados Principais do Período Letivo</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                  Nome do Período Letivo <span className="text-rose-600">*</span>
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
                  Ano Administrativo <span className="text-rose-600">*</span>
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
              1. Pesquisar Períodos Letivos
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
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Ano Administrativo</label>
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
              onClick={() => handleBatchStatus('Ativo')}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer transition-all flex items-center space-x-1"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Ativar Selecionados</span>
            </button>
            <button
              onClick={() => handleBatchStatus('Inativo')}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer transition-all flex items-center space-x-1"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Inativar Selecionados</span>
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
                <th className="py-2.5 px-3">Nome do Período</th>
                <th className="py-2.5 px-3">Ano</th>
                <th className="py-2.5 px-3">Data Inicial</th>
                <th className="py-2.5 px-3">Data Final</th>
                <th className="py-2.5 px-3 text-center">Situação</th>
                <th className="py-2.5 px-3 text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-medium">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400 font-bold">
                    Nenhum período letivo encontrado com os filtros aplicados.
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
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-700">{item.anoAdministrativo}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-600">{formatDateToDisplay(item.dataInicial) || '—'}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-600">{formatDateToDisplay(item.dataFinal) || '—'}</td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            item.situacao === 'Ativo'
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                              : 'bg-slate-100 text-slate-600 border border-slate-300'
                          }`}
                        >
                          {item.situacao === 'Ativo' ? <CheckCircle2 className="w-3 h-3 text-emerald-600" /> : <XCircle className="w-3 h-3 text-slate-400" />}
                          <span>{item.situacao}</span>
                        </span>
                      </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center justify-center space-x-1">
                        <button
                          onClick={() => handleOpenModal('VISUALIZAR', item)}
                          title="Visualizar Detalhes"
                          className="p-1 rounded bg-slate-100 text-slate-700 hover:bg-sky-100 hover:text-sky-900 transition-all"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => handleOpenModal('EDITAR', item)}
                          title="Alterar Período"
                          className="p-1 rounded bg-slate-100 text-slate-700 hover:bg-amber-100 hover:text-amber-900 transition-all"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => setStatusCandidate(item)}
                          title={item.situacao === 'Ativo' ? 'Inativar' : 'Ativar'}
                          className="p-1 rounded bg-slate-100 text-slate-700 hover:bg-indigo-100 hover:text-indigo-900 transition-all"
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => setDeleteCandidate(item)}
                          title="Excluir Período"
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
              <h3 className="text-sm font-black uppercase">Confirmar Exclusão</h3>
            </div>
            <p className="text-xs text-slate-700">
              Tem certeza que deseja excluir o Período Letivo <strong>"{deleteCandidate.nome}"</strong>?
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
                Excluir Definitivamente
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Status Toggle Confirmation Modal */}
      {statusCandidate && (
        <div className="fixed inset-0 bg-sky-950/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 border border-sky-200 shadow-2xl space-y-4">
            <div className="flex items-center space-x-3 text-sky-900">
              <RefreshCw className="w-6 h-6 shrink-0 text-sky-600" />
              <h3 className="text-sm font-black uppercase">Alterar Situação</h3>
            </div>
            <p className="text-xs text-slate-700">
              Deseja alterar a situação do período <strong>"{statusCandidate.nome}"</strong> para{' '}
              <strong className="text-sky-900">{statusCandidate.situacao === 'Ativo' ? 'INATIVO' : 'ATIVO'}</strong>?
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
