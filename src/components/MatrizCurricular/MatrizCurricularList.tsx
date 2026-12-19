import React, { useState } from 'react';
import {
  Search,
  Plus,
  Eye,
  Edit3,
  Trash2,
  BookOpen,
  Copy,
  FileSpreadsheet,
  FileText,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Power,
  ArrowLeft,
  Save,
  X,
} from 'lucide-react';
import { MatrizCurricular, PeriodoLetivo, Parametro } from '../../types/matrizCurricular';
import { School } from '../../types/student';
import { saveMatrizCurricular, deleteMatrizCurricular } from '../../lib/matrizCurricularApi';

interface Props {
  matrizes: MatrizCurricular[];
  periodos: PeriodoLetivo[];
  parametros: Parametro[];
  onRefresh: () => void;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning') => void;
  onManageComponentes?: (matrizId: string) => void;
  activeSchool?: School;
}

export const MatrizCurricularList: React.FC<Props> = ({
  matrizes,
  periodos,
  parametros,
  onRefresh,
  onShowToast,
  onManageComponentes,
  activeSchool,
}) => {
  const [filterNome, setFilterNome] = useState('');
  const [filterPeriodo, setFilterPeriodo] = useState('TODOS');
  const [filterNivel, setFilterNivel] = useState('TODOS');
  const [filterSituacao, setFilterSituacao] = useState('TODOS');

  const [modalMode, setModalMode] = useState<'INCLUIR' | 'EDITAR' | 'VISUALIZAR' | null>(null);
  const [selectedItem, setSelectedItem] = useState<MatrizCurricular | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<MatrizCurricular | null>(null);
  const [statusCandidate, setStatusCandidate] = useState<MatrizCurricular | null>(null);

  // Form State
  const [formNome, setFormNome] = useState('');
  const [formTipoEnsino, setFormTipoEnsino] = useState('EDUCAÇÃO REGULAR');
  const [formNivel, setFormNivel] = useState('ENSINO FUNDAMENTAL');
  const [formEtapa, setFormEtapa] = useState('1º AO 9º ANO');
  const [formCurso, setFormCurso] = useState('ENSINO FUNDAMENTAL - 9 ANOS');
  const [formTurno, setFormTurno] = useState('MANHÃ / TARDE');
  const [formEspecificidade, setFormEspecificidade] = useState('NÃO SE APLICA');
  const [formAno, setFormAno] = useState<number>(2027);
  const [formPeriodoId, setFormPeriodoId] = useState('');
  const [formParametroId, setFormParametroId] = useState('');
  const [formSituacao, setFormSituacao] = useState<'Ativo' | 'Inativo'>('Ativo');

  const filtered = matrizes.filter((m) => {
    const matchNome = m.nome.toLowerCase().includes(filterNome.toLowerCase());
    const matchPer = filterPeriodo === 'TODOS' ? true : m.periodoLetivoId === filterPeriodo;
    const matchNiv = filterNivel === 'TODOS' ? true : m.nivel === filterNivel;
    const matchSit = filterSituacao === 'TODOS' ? true : m.situacao === filterSituacao;
    return matchNome && matchPer && matchNiv && matchSit;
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
      const res = await deleteMatrizCurricular(id);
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
      onShowToast(`${successCount} Matriz(es) Curricular(es) excluída(s) com sucesso.`, 'success');
    }
  };

  const handleBatchStatus = async (newStatus: 'Ativo' | 'Inativo') => {
    if (selectedIds.length === 0) return;
    for (const id of selectedIds) {
      const m = matrizes.find((item) => item.id === id);
      if (m) {
        await saveMatrizCurricular({ ...m, situacao: newStatus }, activeSchool?.id);
      }
    }
    setSelectedIds([]);
    onRefresh();
    onShowToast(`${selectedIds.length} matriz(es) alterada(s) para ${newStatus}.`, 'success');
  };

  const handleOpenModal = (mode: 'INCLUIR' | 'EDITAR' | 'VISUALIZAR', item?: MatrizCurricular) => {
    setModalMode(mode);
    setSelectedItem(item || null);

    if (item && (mode === 'EDITAR' || mode === 'VISUALIZAR')) {
      setFormNome(item.nome);
      setFormTipoEnsino(item.tipoEnsino);
      setFormNivel(item.nivel);
      setFormEtapa(item.etapa);
      setFormCurso(item.curso);
      setFormTurno(item.turno);
      setFormEspecificidade(item.especificidade);
      setFormAno(item.anoAdministrativo);
      setFormPeriodoId(item.periodoLetivoId);
      setFormParametroId(item.parametroId);
      setFormSituacao(item.situacao);
    } else {
      setFormNome('');
      setFormTipoEnsino('EDUCAÇÃO REGULAR');
      setFormNivel('ENSINO FUNDAMENTAL');
      setFormEtapa('1º AO 9º ANO');
      setFormCurso('ENSINO FUNDAMENTAL - 9 ANOS');
      setFormTurno('MANHÃ / TARDE');
      setFormEspecificidade('NÃO SE APLICA');
      setFormAno(2027);
      setFormPeriodoId(periodos[0]?.id || '');
      setFormParametroId(parametros[0]?.id || '');
      setFormSituacao('Ativo');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formNome.trim()) {
      onShowToast('Preencha o Nome da Matriz Curricular.', 'warning');
      return;
    }

    if (!formPeriodoId) {
      onShowToast('Selecione um Período Letivo.', 'warning');
      return;
    }

    if (!formParametroId) {
      onShowToast('Selecione um Parâmetro de Matriz Curricular.', 'warning');
      return;
    }

    const matchedPeriodo = periodos.find((p) => p.id === formPeriodoId);
    const matchedParametro = parametros.find((p) => p.id === formParametroId);

    const payload: MatrizCurricular = {
      id: selectedItem ? selectedItem.id : `mat-${Date.now()}`,
      escolaId: selectedItem?.escolaId || activeSchool?.id,
      codigo: selectedItem?.codigo || `${matrizes.length + 101}`,
      nome: formNome.trim().toUpperCase(),
      tipoEnsino: formTipoEnsino,
      nivel: formNivel,
      etapa: formEtapa,
      curso: formCurso,
      turno: formTurno,
      especificidade: formEspecificidade,
      anoAdministrativo: Number(formAno),
      periodoLetivoId: formPeriodoId,
      periodoLetivoNome: matchedPeriodo?.nome || 'Período Letivo',
      parametroId: formParametroId,
      parametroDescricao: matchedParametro?.descricao || 'Parâmetro',
      situacao: formSituacao,
    };

    const res = await saveMatrizCurricular(payload, activeSchool?.id);
    if (res.error) {
      onShowToast(`Erro ao salvar: ${res.error}`, 'warning');
    } else {
      onShowToast(
        selectedItem ? 'Matriz Curricular alterada com sucesso!' : 'Nova Matriz Curricular criada com sucesso!',
        'success'
      );
      setModalMode(null);
      onRefresh();
    }
  };

  const handleCopyMatriz = async (matriz: MatrizCurricular) => {
    const newId = `mat-${Date.now()}`;
    const newNome = `CÓPIA DE ${matriz.nome}`;

    const copied: MatrizCurricular = {
      ...matriz,
      id: newId,
      escolaId: matriz.escolaId || activeSchool?.id,
      codigo: `${matrizes.length + 201}`,
      nome: newNome,
      criadoEm: new Date().toISOString(),
    };

    const res = await saveMatrizCurricular(copied, activeSchool?.id);
    if (!res.error) {
      onShowToast(`Matriz Curricular copiada com sucesso como "${newNome}".`, 'success');
      onRefresh();
    } else {
      onShowToast(`Erro ao copiar matriz: ${res.error}`, 'warning');
    }
  };

  const handleDelete = async () => {
    if (!deleteCandidate) return;
    const res = await deleteMatrizCurricular(deleteCandidate.id);
    if (!res.success) {
      onShowToast(res.error || 'Erro ao excluir Matriz Curricular.', 'warning');
    } else {
      onShowToast(`Matriz Curricular "${deleteCandidate.nome}" excluída com sucesso.`, 'info');
      onRefresh();
    }
    setDeleteCandidate(null);
  };

  const handleToggleStatus = async () => {
    if (!statusCandidate) return;
    const nextSit = statusCandidate.situacao === 'Ativo' ? 'Inativo' : 'Ativo';
    const updated: MatrizCurricular = {
      ...statusCandidate,
      situacao: nextSit,
    };
    await saveMatrizCurricular(updated, activeSchool?.id);
    onShowToast(`Matriz Curricular "${statusCandidate.nome}" alterada para ${nextSit}.`, 'info');
    setStatusCandidate(null);
    onRefresh();
  };

  const handleExportPDF = (matriz: MatrizCurricular) => {
    onShowToast(`Exportando Matriz Curricular "${matriz.nome}" em formato PDF...`, 'info');
    // Simulated PDF Download
    const content = `SIREDE+ - MATRIZ CURRICULAR\n\nNome: ${matriz.nome}\nAno: ${matriz.anoAdministrativo}\nNível: ${matriz.nivel}\nCurso: ${matriz.curso}\nParâmetro: ${matriz.parametroDescricao}\nSituação: ${matriz.situacao}`;
    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `matriz_${matriz.codigo || matriz.id}.txt`;
    a.click();
  };

  const handleExportExcel = (matriz: MatrizCurricular) => {
    onShowToast(`Exportando Matriz Curricular "${matriz.nome}" em formato Excel/CSV...`, 'info');
    const content = `Código;Nome;Ano;Nível;Curso;Turno;Parâmetro;Situação\n"${matriz.codigo || matriz.id}";"${matriz.nome}";"${matriz.anoAdministrativo}";"${matriz.nivel}";"${matriz.curso}";"${matriz.turno}";"${matriz.parametroDescricao}";"${matriz.situacao}"`;
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `matriz_${matriz.codigo || matriz.id}.csv`;
    a.click();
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
                {modalMode === 'EDITAR' && 'Edição de Matriz'}
                {modalMode === 'VISUALIZAR' && 'Visualização Completa'}
              </span>
              <h2 className="text-base md:text-lg font-black text-white uppercase tracking-wide flex items-center space-x-2">
                <BookOpen className="w-5 h-5 text-sky-300" />
                <span>
                  {modalMode === 'INCLUIR' && 'Incluir Nova Matriz Curricular'}
                  {modalMode === 'EDITAR' && `Alterar Matriz: ${selectedItem?.nome || ''}`}
                  {modalMode === 'VISUALIZAR' && `Detalhes da Matriz: ${selectedItem?.nome || ''}`}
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
                <span>Salvar Matriz</span>
              </button>
            )}
          </div>
        </div>

        {/* Full Screen Form Body */}
        <form onSubmit={handleSave} className="p-6 md:p-8 space-y-6 text-xs max-w-5xl mx-auto">
          <div className="bg-sky-50/50 p-5 rounded-2xl border border-sky-100 space-y-4">
            <h3 className="text-xs font-black uppercase tracking-wider text-sky-900 border-b border-sky-200/80 pb-2 flex items-center space-x-2">
              <BookOpen className="w-4 h-4 text-sky-700" />
              <span>Identificação da Matriz Curricular</span>
            </h3>

            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                Nome da Matriz Curricular <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                disabled={modalMode === 'VISUALIZAR'}
                value={formNome}
                onChange={(e) => setFormNome(e.target.value)}
                placeholder="Ex: PGM - ENSINO REGULAR - ENSINO FUNDAMENTAL - 1º AO 9º ANO"
                className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold uppercase bg-white disabled:bg-slate-100"
                required
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                  Período Letivo <span className="text-rose-600">*</span>
                </label>
                <select
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formPeriodoId}
                  onChange={(e) => setFormPeriodoId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-white"
                  required
                >
                  <option value="">Selecione o Período Letivo...</option>
                  {periodos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome} ({p.anoAdministrativo})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                  Parâmetro da Matriz Curricular <span className="text-rose-600">*</span>
                </label>
                <select
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formParametroId}
                  onChange={(e) => setFormParametroId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-white"
                  required
                >
                  <option value="">Selecione o Parâmetro...</option>
                  {parametros.map((par) => (
                    <option key={par.id} value={par.id}>
                      {par.descricao} ({par.tipoDivisao})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="bg-slate-50/70 p-5 rounded-2xl border border-slate-200 space-y-4">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-2 flex items-center space-x-2">
              <FileText className="w-4 h-4 text-sky-700" />
              <span>Especificações Acadêmicas e de Ensino</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">Tipo de Ensino</label>
                <select
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formTipoEnsino}
                  onChange={(e) => setFormTipoEnsino(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-semibold bg-white"
                >
                  <option value="EDUCAÇÃO REGULAR">Educação Regular</option>
                  <option value="EJA">EJA - Jovens e Adultos</option>
                  <option value="EDUCAÇÃO ESPECIAL">Educação Especial</option>
                  <option value="EDUCAÇÃO PROFISSIONAL">Educação Profissional</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">Nível de Ensino</label>
                <select
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formNivel}
                  onChange={(e) => setFormNivel(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-semibold bg-white"
                >
                  <option value="ENSINO FUNDAMENTAL">Ensino Fundamental</option>
                  <option value="ENSINO MÉDIO">Ensino Médio</option>
                  <option value="EDUCAÇÃO INFANTIL">Educação Infantil</option>
                  <option value="ENSINO FUNDAMENTAL (EJA)">Ensino Fundamental (EJA)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">Etapa</label>
                <input
                  type="text"
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formEtapa}
                  onChange={(e) => setFormEtapa(e.target.value)}
                  placeholder="Ex: 1º AO 9º ANO"
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-semibold uppercase bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">Curso</label>
                <input
                  type="text"
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formCurso}
                  onChange={(e) => setFormCurso(e.target.value)}
                  placeholder="Ex: ENSINO FUNDAMENTAL - 9 ANOS"
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-semibold uppercase bg-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">Turno</label>
                <select
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formTurno}
                  onChange={(e) => setFormTurno(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-semibold bg-white"
                >
                  <option value="MANHÃ / TARDE">MANHÃ / TARDE</option>
                  <option value="MATUTINO">MATUTINO</option>
                  <option value="VESPERTINO">VESPERTINO</option>
                  <option value="NOITE">NOITE</option>
                  <option value="INTEGRAL">INTEGRAL</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">Especificidade</label>
                <input
                  type="text"
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formEspecificidade}
                  onChange={(e) => setFormEspecificidade(e.target.value)}
                  placeholder="Ex: NÃO SE APLICA"
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-semibold uppercase bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">Ano Administrativo</label>
                <input
                  type="number"
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formAno}
                  onChange={(e) => setFormAno(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-white"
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

          <div className="p-4 bg-amber-50/80 border border-amber-200 rounded-2xl text-[11px] text-amber-950 space-y-1">
            <p className="font-extrabold flex items-center space-x-1">
              <span>📌 Diretriz do Sistema SIMADE / SIREDE+</span>
            </p>
            <p>
              Esta Matriz vincula a divisão pedagógica do Parâmetro selecionado. Na próxima etapa, os componentes curriculares (Disciplinas) e suas cargas horárias serão vinculados diretamente a esta matriz para a abertura e alocação de Turmas.
            </p>
          </div>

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
                <span>CONFIRMAR E SALVAR MATRIZ</span>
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
            <BookOpen className="w-5 h-5 text-sky-700" />
            <h2 className="text-sm font-black text-sky-950 uppercase tracking-wider">
              4. Pesquisar Matrizes Curriculares
            </h2>
          </div>
          <button
            onClick={() => handleOpenModal('INCLUIR')}
            className="inline-flex items-center justify-center space-x-2 px-3.5 py-2 rounded-xl bg-sky-700 text-white font-extrabold text-xs hover:bg-sky-800 transition-all shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>INCLUIR NOVA MATRIZ</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Nome / Descrição da Matriz</label>
            <div className="relative">
              <input
                type="text"
                placeholder="Ex: PGM - ENSINO REGULAR"
                value={filterNome}
                onChange={(e) => setFilterNome(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-sky-500"
              />
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Período Letivo</label>
            <select
              value={filterPeriodo}
              onChange={(e) => setFilterPeriodo(e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-sky-500 font-medium"
            >
              <option value="TODOS">Todos os Períodos</option>
              {periodos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome} ({p.anoAdministrativo})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Nível de Ensino</label>
            <select
              value={filterNivel}
              onChange={(e) => setFilterNivel(e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-sky-500 font-medium"
            >
              <option value="TODOS">Todos os Níveis</option>
              <option value="ENSINO FUNDAMENTAL">Ensino Fundamental</option>
              <option value="ENSINO MÉDIO">Ensino Médio</option>
              <option value="ENSINO FUNDAMENTAL (EJA)">EJA</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Situação</label>
            <select
              value={filterSituacao}
              onChange={(e) => setFilterSituacao(e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-sky-500 font-medium"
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
                <th className="py-2.5 px-3">Matriz Curricular</th>
                <th className="py-2.5 px-3">Nível / Etapa</th>
                <th className="py-2.5 px-3">Turno</th>
                <th className="py-2.5 px-3">Período Letivo</th>
                <th className="py-2.5 px-3">Parâmetro Utilizado</th>
                <th className="py-2.5 px-3 text-center">Situação</th>
                <th className="py-2.5 px-3 text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-medium">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400 font-bold">
                    Nenhuma matriz curricular encontrada.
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
                    <td className="py-2.5 px-3">
                      <p className="font-bold text-sky-950">{item.nome}</p>
                      <p className="text-[10px] text-slate-500">{item.tipoEnsino} - {item.curso}</p>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">
                      <p className="font-semibold">{item.nivel}</p>
                      <p className="text-[10px] text-slate-500">{item.etapa}</p>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">{item.turno}</td>
                    <td className="py-2.5 px-3 text-slate-700 font-semibold">{item.periodoLetivoNome}</td>
                    <td className="py-2.5 px-3 text-slate-700 font-semibold">{item.parametroDescricao}</td>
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
                        {onManageComponentes && (
                          <button
                            type="button"
                            onClick={() => onManageComponentes(item.id)}
                            title="Gerenciar Grade Curricular e Disciplinas"
                            className="px-2 py-1 rounded bg-sky-800 text-white hover:bg-sky-900 transition-all text-[10px] font-black flex items-center space-x-1 shadow-2xs"
                          >
                            <BookOpen className="w-3 h-3" />
                            <span>Disciplinas</span>
                          </button>
                        )}

                        <button
                          onClick={() => handleOpenModal('VISUALIZAR', item)}
                          title="Visualizar Matriz"
                          className="p-1 rounded bg-slate-100 text-slate-700 hover:bg-sky-100 hover:text-sky-900 transition-all"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => handleOpenModal('EDITAR', item)}
                          title="Alterar Matriz"
                          className="p-1 rounded bg-slate-100 text-slate-700 hover:bg-amber-100 hover:text-amber-900 transition-all"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => handleCopyMatriz(item)}
                          title="Copiar Matriz Curricular"
                          className="p-1 rounded bg-slate-100 text-slate-700 hover:bg-indigo-100 hover:text-indigo-900 transition-all"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => handleExportPDF(item)}
                          title="Exportar PDF"
                          className="p-1 rounded bg-slate-100 text-slate-700 hover:bg-rose-100 hover:text-rose-900 transition-all"
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => handleExportExcel(item)}
                          title="Exportar Excel"
                          className="p-1 rounded bg-slate-100 text-slate-700 hover:bg-emerald-100 hover:text-emerald-900 transition-all"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => setStatusCandidate(item)}
                          title={item.situacao === 'Ativo' ? 'Inativar' : 'Ativar'}
                          className="p-1 rounded bg-slate-100 text-slate-700 hover:bg-sky-100 hover:text-sky-900 transition-all"
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => setDeleteCandidate(item)}
                          title="Excluir Matriz"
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
              <h3 className="text-sm font-black uppercase">Excluir Matriz Curricular</h3>
            </div>
            <p className="text-xs text-slate-700">
              Tem certeza que deseja excluir a Matriz Curricular <strong>"{deleteCandidate.nome}"</strong>?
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
              <Power className="w-6 h-6 shrink-0 text-sky-600" />
              <h3 className="text-sm font-black uppercase">Alterar Status da Matriz</h3>
            </div>
            <p className="text-xs text-slate-700">
              Deseja alterar a situação da matriz <strong>"{statusCandidate.nome}"</strong> para{' '}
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
