import React, { useState } from 'react';
import { Search, Plus, Eye, Edit3, Trash2, Settings, CheckCircle2, XCircle, AlertCircle, Power, ArrowLeft, Save, X, Calendar } from 'lucide-react';
import { Parametro, Divisao, TipoDivisao, ParametroDivisaoConfig } from '../../types/matrizCurricular';
import { School } from '../../types/student';
import { saveParametro, deleteParametro } from '../../lib/matrizCurricularApi';

interface Props {
  parametros: Parametro[];
  divisoesDisponiveis: Divisao[];
  onRefresh: () => void;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning') => void;
  activeSchool?: School;
}

export const ParametroList: React.FC<Props> = ({
  parametros,
  divisoesDisponiveis,
  onRefresh,
  onShowToast,
  activeSchool,
}) => {
  const [filterCodigo, setFilterCodigo] = useState('');
  const [filterDescricao, setFilterDescricao] = useState('');
  const [filterOrg, setFilterOrg] = useState('TODOS');
  const [filterSituacao, setFilterSituacao] = useState('TODOS');

  const [modalMode, setModalMode] = useState<'INCLUIR' | 'EDITAR' | 'VISUALIZAR' | null>(null);
  const [selectedItem, setSelectedItem] = useState<Parametro | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<Parametro | null>(null);
  const [statusCandidate, setStatusCandidate] = useState<Parametro | null>(null);

  // Form State
  const [formCodigo, setFormCodigo] = useState('');
  const [formDescricao, setFormDescricao] = useState('');
  const [formMedida, setFormMedida] = useState<'Nota' | 'Conceito'>('Nota');
  const [formOrganizacao, setFormOrganizacao] = useState<'Anual' | 'Semestral' | 'Trimestral' | 'Bimestral'>('Anual');
  const [formTipoDivisao, setFormTipoDivisao] = useState<TipoDivisao>('Trimestral');
  const [formCasasDecimais, setFormCasasDecimais] = useState<number>(2);
  const [formSituacao, setFormSituacao] = useState<'Ativo' | 'Inativo'>('Ativo');

  // Selected Divisões for this Parâmetro
  const [selectedDivisoes, setSelectedDivisoes] = useState<ParametroDivisaoConfig[]>([]);

  const filtered = parametros.filter((p) => {
    const matchCod = filterCodigo ? (p.codigo || '').toLowerCase().includes(filterCodigo.toLowerCase()) : true;
    const matchDesc = p.descricao.toLowerCase().includes(filterDescricao.toLowerCase());
    const matchOrg = filterOrg === 'TODOS' ? true : p.organizacaoCurso === filterOrg;
    const matchSit = filterSituacao === 'TODOS' ? true : p.situacao === filterSituacao;
    return matchCod && matchDesc && matchOrg && matchSit;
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
      const res = await deleteParametro(id);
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
      onShowToast(`${successCount} Parâmetro(s) excluído(s) com sucesso.`, 'success');
    }
  };

  const handleBatchStatus = async (newStatus: 'Ativo' | 'Inativo') => {
    if (selectedIds.length === 0) return;
    for (const id of selectedIds) {
      const p = parametros.find((item) => item.id === id);
      if (p) {
        await saveParametro({ ...p, situacao: newStatus }, activeSchool?.id);
      }
    }
    setSelectedIds([]);
    onRefresh();
    onShowToast(`${selectedIds.length} parâmetro(s) alterado(s) para ${newStatus}.`, 'success');
  };

  const handleOpenModal = (mode: 'INCLUIR' | 'EDITAR' | 'VISUALIZAR', item?: Parametro) => {
    setModalMode(mode);
    setSelectedItem(item || null);

    if (item && (mode === 'EDITAR' || mode === 'VISUALIZAR')) {
      setFormCodigo(item.codigo || item.id);
      setFormDescricao(item.descricao);
      setFormMedida(item.medida);
      setFormOrganizacao(item.organizacaoCurso);
      setFormTipoDivisao(item.tipoDivisao);
      setFormCasasDecimais(item.quantidadeCasasDecimais);
      setFormSituacao(item.situacao);
      setSelectedDivisoes([...item.divisoes]);
    } else {
      setFormCodigo(`${parametros.length + 10}`);
      setFormDescricao('');
      setFormMedida('Nota');
      setFormOrganizacao('Anual');
      setFormTipoDivisao('Trimestral');
      setFormCasasDecimais(2);
      setFormSituacao('Ativo');

      // Pre-select active divisoes matching 'Trimestral' type
      const activeTrimestrais = divisoesDisponiveis
        .filter((d) => d.situacao === 'Ativo' && d.tipo === 'Trimestral')
        .map((d, index) => {
          const ord = d.ordem || index + 1;
          let dtInicio = d.dataInicio || '';
          let dtFim = d.dataFim || '';
          if (!dtInicio) {
            if (ord === 1) { dtInicio = '2026-02-01'; dtFim = '2026-05-31'; }
            else if (ord === 2) { dtInicio = '2026-06-01'; dtFim = '2026-08-31'; }
            else if (ord === 3) { dtInicio = '2026-09-01'; dtFim = '2026-12-20'; }
          }
          return {
            divisaoId: d.id,
            divisaoNome: d.nome,
            ordemDivisao: ord,
            tipoLancamento: 'Avaliação/Frequência' as const,
            formulaCalculo: 'Soma' as const,
            valorDivisao: 30,
            recuperacaoFinal: d.recuperacaoFinal,
            conceitoFinal: d.conceitoFinal,
            considerarMaiorNota: d.considerarMaiorNota,
            dataInicio: dtInicio,
            dataFim: dtFim,
          };
        });
      setSelectedDivisoes(activeTrimestrais);
    }
  };

  const handleToggleDivisaoSelection = (divisao: Divisao) => {
    const exists = selectedDivisoes.some((d) => d.divisaoId === divisao.id);
    if (exists) {
      setSelectedDivisoes((prev) => prev.filter((d) => d.divisaoId !== divisao.id));
    } else {
      setSelectedDivisoes((prev) => {
        const ord = divisao.ordem || prev.length + 1;
        let dtInicio = divisao.dataInicio || '';
        let dtFim = divisao.dataFim || '';
        if (!dtInicio) {
          if (ord === 1) { dtInicio = '2026-02-01'; dtFim = '2026-05-31'; }
          else if (ord === 2) { dtInicio = '2026-06-01'; dtFim = '2026-08-31'; }
          else if (ord === 3) { dtInicio = '2026-09-01'; dtFim = '2026-12-20'; }
        }
        return [
          ...prev,
          {
            divisaoId: divisao.id,
            divisaoNome: divisao.nome,
            ordemDivisao: ord,
            tipoLancamento: 'Avaliação/Frequência',
            formulaCalculo: 'Soma',
            valorDivisao: 30,
            recuperacaoFinal: divisao.recuperacaoFinal,
            conceitoFinal: divisao.conceitoFinal,
            considerarMaiorNota: divisao.considerarMaiorNota,
            dataInicio: dtInicio,
            dataFim: dtFim,
          },
        ];
      });
    }
  };

  const handleUpdateDivisaoConfig = (
    divisaoId: string,
    field: keyof ParametroDivisaoConfig,
    value: any
  ) => {
    setSelectedDivisoes((prev) =>
      prev.map((item) => (item.divisaoId === divisaoId ? { ...item, [field]: value } : item))
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formDescricao.trim()) {
      onShowToast('Preencha a Descrição do Parâmetro.', 'warning');
      return;
    }

    if (selectedDivisoes.length === 0) {
      onShowToast('Selecione pelo menos uma divisão ativa no quadro.', 'warning');
      return;
    }

    const payload: Parametro = {
      id: selectedItem ? selectedItem.id : `par-${Date.now()}`,
      escolaId: selectedItem?.escolaId || activeSchool?.id,
      codigo: formCodigo.trim(),
      descricao: formDescricao.trim().toUpperCase(),
      medida: formMedida,
      organizacaoCurso: formOrganizacao,
      tipoDivisao: formTipoDivisao,
      quantidadeCasasDecimais: Number(formCasasDecimais),
      situacao: formSituacao,
      divisoes: selectedDivisoes,
    };

    const res = await saveParametro(payload, activeSchool?.id);
    if (res.error) {
      onShowToast(`Erro ao salvar: ${res.error}`, 'warning');
    } else {
      onShowToast(
        selectedItem ? 'Parâmetro alterado com sucesso!' : 'Novo Parâmetro incluído com sucesso!',
        'success'
      );
      setModalMode(null);
      onRefresh();
    }
  };

  const handleDelete = async () => {
    if (!deleteCandidate) return;
    const res = await deleteParametro(deleteCandidate.id);
    if (!res.success) {
      onShowToast(res.error || 'Não foi possível excluir este Parâmetro.', 'warning');
    } else {
      onShowToast(`Parâmetro "${deleteCandidate.descricao}" excluído com sucesso.`, 'info');
      onRefresh();
    }
    setDeleteCandidate(null);
  };

  const handleToggleStatus = async () => {
    if (!statusCandidate) return;
    const nextSit = statusCandidate.situacao === 'Ativo' ? 'Inativo' : 'Ativo';
    const updated: Parametro = {
      ...statusCandidate,
      situacao: nextSit,
    };
    await saveParametro(updated, activeSchool?.id);
    onShowToast(`Parâmetro "${statusCandidate.descricao}" alterado para ${nextSit}.`, 'info');
    setStatusCandidate(null);
    onRefresh();
  };

  if (modalMode) {
    return (
      <div className="bg-white rounded-xl border border-sky-200 shadow-xs overflow-hidden animate-in fade-in duration-150 space-y-6">
        {/* Full Screen Top Header */}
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
                {modalMode === 'EDITAR' && 'Edição de Parâmetro'}
                {modalMode === 'VISUALIZAR' && 'Visualização Completa'}
              </span>
              <h2 className="text-base md:text-lg font-black text-white uppercase tracking-wide flex items-center space-x-2">
                <Settings className="w-5 h-5 text-sky-300" />
                <span>
                  {modalMode === 'INCLUIR' && 'Incluir Novo Parâmetro do Sistema'}
                  {modalMode === 'EDITAR' && `Alterar Parâmetro: ${selectedItem?.descricao || ''}`}
                  {modalMode === 'VISUALIZAR' && `Detalhes do Parâmetro: ${selectedItem?.descricao || ''}`}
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
                <span>Salvar Parâmetro</span>
              </button>
            )}
          </div>
        </div>

        {/* Full Screen Form Content */}
        <form onSubmit={handleSave} className="p-6 md:p-8 space-y-6 text-xs max-w-6xl mx-auto">
          <div className="bg-sky-50/50 p-5 rounded-2xl border border-sky-100 space-y-4">
            <h3 className="text-xs font-black uppercase tracking-wider text-sky-900 border-b border-sky-200/80 pb-2 flex items-center space-x-2">
              <Settings className="w-4 h-4 text-sky-700" />
              <span>Configurações Gerais do Parâmetro</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                  Descrição do Parâmetro <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  disabled={modalMode === 'VISUALIZAR' || modalMode === 'EDITAR'}
                  value={formDescricao}
                  onChange={(e) => setFormDescricao(e.target.value)}
                  placeholder="Ex: ENSINO FUNDAMENTAL - REGULAR TRIMESTRAL"
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold uppercase bg-white disabled:bg-slate-100"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">Medida</label>
                <select
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formMedida}
                  onChange={(e) => setFormMedida(e.target.value as any)}
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-white"
                >
                  <option value="Nota">Nota</option>
                  <option value="Conceito">Conceito</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">Organização do Curso</label>
                <select
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formOrganizacao}
                  onChange={(e) => setFormOrganizacao(e.target.value as any)}
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-white"
                >
                  <option value="Anual">Anual</option>
                  <option value="Semestral">Semestral</option>
                  <option value="Trimestral">Trimestral</option>
                  <option value="Bimestral">Bimestral</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">Tipo da Divisão</label>
                <select
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formTipoDivisao}
                  onChange={(e) => setFormTipoDivisao(e.target.value as TipoDivisao)}
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-white"
                >
                  <option value="Trimestral">Trimestral</option>
                  <option value="Bimestral">Bimestral</option>
                  <option value="Semestral">Semestral</option>
                  <option value="Anual">Anual</option>
                  <option value="Personalizado">Personalizado</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">Casas Decimais</label>
                <input
                  type="number"
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formCasasDecimais}
                  onChange={(e) => setFormCasasDecimais(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-white"
                  min={0}
                  max={4}
                />
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">Situação</label>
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

          {/* Quadro de Divisões */}
          <div className="space-y-3 p-5 bg-sky-50/70 border border-sky-200 rounded-2xl">
            <div className="flex items-center justify-between border-b border-sky-200 pb-2">
              <span className="font-extrabold text-sky-950 text-xs uppercase tracking-wider flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 text-sky-700" />
                <span>Quadro de Divisões Ativas e Regras do Parâmetro</span>
              </span>
              <span className="text-[11px] font-bold text-sky-800">
                * Selecione ao menos uma divisão para habilitar a estrutura
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 pt-2">
              {divisoesDisponiveis.map((div) => {
                const selectedConfig = selectedDivisoes.find((d) => d.divisaoId === div.id);
                const isSelected = !!selectedConfig;

                return (
                  <div
                    key={div.id}
                    className={`p-4 rounded-xl border transition-all ${
                      isSelected
                        ? 'bg-white border-sky-400 shadow-xs'
                        : 'bg-slate-50 border-slate-200 opacity-80 hover:opacity-100'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <label className="flex items-center space-x-3 cursor-pointer font-bold text-slate-900">
                        <input
                          type="checkbox"
                          disabled={modalMode === 'VISUALIZAR'}
                          checked={isSelected}
                          onChange={() => handleToggleDivisaoSelection(div)}
                          className="w-4.5 h-4.5 text-sky-600 rounded"
                        />
                        <span className="text-xs font-black uppercase text-sky-950">{div.nome}</span>
                        <span className="text-[10px] px-2 py-0.5 bg-sky-100 rounded-full font-bold text-sky-800">
                          {div.tipo}
                        </span>
                      </label>

                      {isSelected && (
                        <span className="text-[10px] font-extrabold text-emerald-800 bg-emerald-50 border border-emerald-300 px-2.5 py-0.5 rounded-full">
                          Divisão Vinculada
                        </span>
                      )}
                    </div>

                    {isSelected && selectedConfig && (
                      <div className="grid grid-cols-1 md:grid-cols-6 gap-3 pt-3 mt-3 border-t border-slate-100">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 mb-1">
                            Tipo de Lançamento
                          </label>
                          <select
                            disabled={modalMode === 'VISUALIZAR'}
                            value={selectedConfig.tipoLancamento}
                            onChange={(e) =>
                              handleUpdateDivisaoConfig(div.id, 'tipoLancamento', e.target.value)
                            }
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-medium"
                          >
                            <option value="Avaliação/Frequência">Avaliação / Frequência</option>
                            <option value="Avaliação">Apenas Avaliação</option>
                            <option value="Frequência">Apenas Frequência</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 mb-1">
                            Fórmula de Cálculo
                          </label>
                          <select
                            disabled={modalMode === 'VISUALIZAR'}
                            value={selectedConfig.formulaCalculo}
                            onChange={(e) =>
                              handleUpdateDivisaoConfig(div.id, 'formulaCalculo', e.target.value)
                            }
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-medium"
                          >
                            <option value="Soma">Soma</option>
                            <option value="Média">Média</option>
                            <option value="Maior Nota">Maior Nota</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 mb-1">
                            Pontos / Valor
                          </label>
                          <input
                            type="number"
                            disabled={modalMode === 'VISUALIZAR'}
                            value={selectedConfig.valorDivisao}
                            onChange={(e) =>
                              handleUpdateDivisaoConfig(div.id, 'valorDivisao', Number(e.target.value))
                            }
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-bold"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 mb-1">
                            Média Mínima
                          </label>
                          <input
                            type="number"
                            min={0}
                            step={0.01}
                            disabled={modalMode === 'VISUALIZAR' || formMedida !== 'Nota'}
                            value={
                              selectedConfig.mediaMinima === null ||
                              selectedConfig.mediaMinima === undefined
                                ? ''
                                : selectedConfig.mediaMinima
                            }
                            onChange={(e) =>
                              handleUpdateDivisaoConfig(
                                div.id,
                                'mediaMinima',
                                e.target.value === '' ? null : Number(e.target.value)
                              )
                            }
                            placeholder={formMedida === 'Nota' ? 'Ex: 6,00' : 'Não aplicável'}
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-bold disabled:bg-slate-100"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-amber-900 mb-1 flex items-center space-x-1">
                            <Calendar className="w-3 h-3 text-amber-700 shrink-0" />
                            <span>Data de Início</span>
                          </label>
                          <input
                            type="date"
                            disabled={modalMode === 'VISUALIZAR'}
                            value={selectedConfig.dataInicio || ''}
                            onChange={(e) =>
                              handleUpdateDivisaoConfig(div.id, 'dataInicio', e.target.value)
                            }
                            className="w-full px-2 py-1.5 text-xs border border-amber-300 rounded-lg bg-amber-50/50 font-bold text-slate-800"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-amber-900 mb-1 flex items-center space-x-1">
                            <Calendar className="w-3 h-3 text-amber-700 shrink-0" />
                            <span>Data de Fim</span>
                          </label>
                          <input
                            type="date"
                            disabled={modalMode === 'VISUALIZAR'}
                            value={selectedConfig.dataFim || ''}
                            onChange={(e) =>
                              handleUpdateDivisaoConfig(div.id, 'dataFim', e.target.value)
                            }
                            className="w-full px-2 py-1.5 text-xs border border-amber-300 rounded-lg bg-amber-50/50 font-bold text-slate-800"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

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
                <span>CONFIRMAR E SALVAR PARÂMETRO</span>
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
            <Settings className="w-5 h-5 text-sky-700" />
            <h2 className="text-sm font-black text-sky-950 uppercase tracking-wider">
              3. Pesquisar Parâmetros
            </h2>
          </div>
          <button
            onClick={() => handleOpenModal('INCLUIR')}
            className="inline-flex items-center justify-center space-x-2 px-3.5 py-2 rounded-xl bg-sky-700 text-white font-extrabold text-xs hover:bg-sky-800 transition-all shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>INCLUIR NOVO PARÂMETRO</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Código do Parâmetro</label>
            <input
              type="text"
              placeholder="Ex: 8 ou 13"
              value={filterCodigo}
              onChange={(e) => setFilterCodigo(e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-sky-500 font-mono"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Descrição do Parâmetro</label>
            <div className="relative">
              <input
                type="text"
                placeholder="Ex: REGULAR TRIMESTRAL"
                value={filterDescricao}
                onChange={(e) => setFilterDescricao(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-sky-500"
              />
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Organização do Curso</label>
            <select
              value={filterOrg}
              onChange={(e) => setFilterOrg(e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-sky-500"
            >
              <option value="TODOS">Todas</option>
              <option value="Anual">Anual</option>
              <option value="Semestral">Semestral</option>
              <option value="Trimestral">Trimestral</option>
              <option value="Bimestral">Bimestral</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Situação</label>
            <select
              value={filterSituacao}
              onChange={(e) => setFilterSituacao(e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-sky-500"
            >
              <option value="TODOS">Todas</option>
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
                <th className="py-2.5 px-3">Código</th>
                <th className="py-2.5 px-3">Descrição do Parâmetro</th>
                <th className="py-2.5 px-3">Organização</th>
                <th className="py-2.5 px-3">Medida</th>
                <th className="py-2.5 px-3">Tipo Divisão</th>
                <th className="py-2.5 px-3 text-center">Divisões Vinc.</th>
                <th className="py-2.5 px-3 text-center">Situação</th>
                <th className="py-2.5 px-3 text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-medium">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400 font-bold">
                    Nenhum parâmetro encontrado.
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
                      <td className="py-2.5 px-3 font-mono font-bold text-sky-900">{item.codigo || item.id}</td>
                    <td className="py-2.5 px-3 font-bold text-sky-950">{item.descricao}</td>
                    <td className="py-2.5 px-3 text-slate-700">{item.organizacaoCurso}</td>
                    <td className="py-2.5 px-3 text-slate-700">{item.medida}</td>
                    <td className="py-2.5 px-3 text-slate-700">{item.tipoDivisao}</td>
                    <td className="py-2.5 px-3 text-center">
                      <div className="flex flex-col items-center space-y-1">
                        <span className="inline-block px-2 py-0.5 bg-sky-100 text-sky-900 font-bold rounded-full text-[11px]">
                          {item.divisoes.length} Divisões
                        </span>
                        {item.divisoes.some((d) => d.dataInicio) && (
                          <span className="text-[10px] font-medium text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                            Com datas de vigência
                          </span>
                        )}
                      </div>
                    </td>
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
                          title="Visualizar Parâmetro"
                          className="p-1 rounded bg-slate-100 text-slate-700 hover:bg-sky-100 hover:text-sky-900 transition-all"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => handleOpenModal('EDITAR', item)}
                          title="Alterar Parâmetro"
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
                          title="Excluir Parâmetro"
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
              <h3 className="text-sm font-black uppercase">Excluir Parâmetro</h3>
            </div>
            <p className="text-xs text-slate-700">
              Tem certeza que deseja excluir o Parâmetro <strong>"{deleteCandidate.descricao}"</strong>?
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

      {/* Status Toggle Modal */}
      {statusCandidate && (
        <div className="fixed inset-0 bg-sky-950/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 border border-sky-200 shadow-2xl space-y-4">
            <div className="flex items-center space-x-3 text-sky-900">
              <Power className="w-6 h-6 shrink-0 text-sky-600" />
              <h3 className="text-sm font-black uppercase">Alterar Status do Parâmetro</h3>
            </div>
            <p className="text-xs text-slate-700">
              Deseja alterar a situação do parâmetro <strong>"{statusCandidate.descricao}"</strong> para{' '}
              <strong>{statusCandidate.situacao === 'Ativo' ? 'INATIVO' : 'ATIVO'}</strong>?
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
