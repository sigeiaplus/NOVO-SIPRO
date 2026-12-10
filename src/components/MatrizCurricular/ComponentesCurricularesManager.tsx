import React, { useState, useEffect, useMemo } from 'react';
import {
  BookOpen,
  Plus,
  Search,
  Eye,
  Edit3,
  Trash2,
  Clock,
  Award,
  Layers,
  Sparkles,
  ArrowLeft,
  Save,
  X,
  XCircle,
  CheckCircle2,
  AlertCircle,
  FileSpreadsheet,
} from 'lucide-react';
import {
  MatrizCurricular,
  ComponenteCurricular,
  AreaConhecimento,
  TipoComponente,
  SituacaoStatus,
} from '../../types/matrizCurricular';
import { School } from '../../types/student';
import {
  fetchComponentesCurriculares,
  saveComponenteCurricular,
  deleteComponenteCurricular,
  generateDefaultBNCCForMatriz,
  fetchDisciplinasCatalogo,
  diagnosticarVinculosDisciplinas,
  DiagnosticoVinculosDisciplinas,
} from '../../lib/matrizCurricularApi';

interface Props {
  matrizes: MatrizCurricular[];
  initialMatrizId?: string;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning') => void;
  onBackToMatrizes?: () => void;
  activeSchool?: School;
}

export const ComponentesCurricularesManager: React.FC<Props> = ({
  matrizes,
  initialMatrizId,
  onShowToast,
  onBackToMatrizes,
  activeSchool,
}) => {
  const [selectedMatrizId, setSelectedMatrizId] = useState<string>(
    initialMatrizId || (matrizes.length > 0 ? matrizes[0].id : '')
  );

  useEffect(() => {
    if (initialMatrizId) {
      setSelectedMatrizId(initialMatrizId);
    } else if (matrizes.length > 0 && !selectedMatrizId) {
      setSelectedMatrizId(matrizes[0].id);
    }
  }, [initialMatrizId, matrizes]);

  const selectedMatriz = useMemo(
    () => matrizes.find((m) => m.id === selectedMatrizId),
    [matrizes, selectedMatrizId]
  );

  const [loading, setLoading] = useState(false);
  const [componentes, setComponentes] = useState<ComponenteCurricular[]>([]);
  const [catalogoDisciplinas, setCatalogoDisciplinas] = useState<Record<string, string>>({});
  const [diagnosticoVinculos, setDiagnosticoVinculos] = useState<DiagnosticoVinculosDisciplinas | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [areaFilter, setAreaFilter] = useState<string>('TODAS');

  // Modal State
  const [modalMode, setModalMode] = useState<'INCLUIR' | 'EDITAR' | 'VISUALIZAR' | null>(null);
  const [selectedComponente, setSelectedComponente] = useState<ComponenteCurricular | null>(null);

  // Delete State
  const [deleteCandidate, setDeleteCandidate] = useState<ComponenteCurricular | null>(null);

  // Form Fields
  const [formDisciplina, setFormDisciplina] = useState('');
  const [formCodigo, setFormCodigo] = useState('');
  const [formArea, setFormArea] = useState<AreaConhecimento>('Linguagens');
  const [formTipo, setFormTipo] = useState<TipoComponente>('BNCC');
  const [formCargaSemanal, setFormCargaSemanal] = useState(4);
  const [formAulasAnuais, setFormAulasAnuais] = useState(160);
  const [formCargaAnual, setFormCargaAnual] = useState('133:20:00');
  const [formObrigatoria, setFormObrigatoria] = useState(true);
  const [formOrdem, setFormOrdem] = useState(1);
  const [formSituacao, setFormSituacao] = useState<SituacaoStatus>('Ativo');

  const loadComponentes = async () => {
    if (!selectedMatrizId) return;
    setLoading(true);
    const res = await fetchComponentesCurriculares(selectedMatrizId, activeSchool?.id);
    setComponentes(res.data);
    setLoading(false);
  };

  useEffect(() => {
    loadComponentes();
  }, [selectedMatrizId]);

  useEffect(() => {
    let ativo = true;
    async function carregarVinculos() {
      const [catRes, diagRes] = await Promise.all([
        fetchDisciplinasCatalogo(),
        activeSchool?.id
          ? diagnosticarVinculosDisciplinas(activeSchool.id)
          : Promise.resolve({ data: null, error: null } as any),
      ]);
      if (!ativo) return;
      if (!catRes.error) {
        const mapa: Record<string, string> = {};
        catRes.data.forEach((d) => {
          mapa[d.id] = d.nivel ? `${d.nome} (${d.nivel})` : d.nome;
        });
        setCatalogoDisciplinas(mapa);
      }
      setDiagnosticoVinculos(diagRes.data ?? null);
    }
    carregarVinculos();
    return () => {
      ativo = false;
    };
  }, [activeSchool?.id]);

  const handleOpenModal = (
    mode: 'INCLUIR' | 'EDITAR' | 'VISUALIZAR',
    comp?: ComponenteCurricular
  ) => {
    setModalMode(mode);
    setSelectedComponente(comp || null);

    if (comp && (mode === 'EDITAR' || mode === 'VISUALIZAR')) {
      setFormDisciplina(comp.disciplinaNome);
      setFormCodigo(comp.codigoDisciplina || '');
      setFormArea(comp.areaConhecimento);
      setFormTipo(comp.tipoComponente);
      setFormCargaSemanal(comp.cargaHorariaSemanal);
      setFormAulasAnuais(comp.aulasAnuais || 160);
      setFormCargaAnual(comp.cargaHorariaAnual || '133:20:00');
      setFormObrigatoria(comp.obrigatoria);
      setFormOrdem(comp.ordemExibicao);
      setFormSituacao(comp.situacao);
    } else {
      setFormDisciplina('');
      setFormCodigo('');
      setFormArea('Linguagens');
      setFormTipo('BNCC');
      setFormCargaSemanal(4);
      setFormAulasAnuais(160);
      setFormCargaAnual('133:20:00');
      setFormObrigatoria(true);
      setFormOrdem(componentes.length + 1);
      setFormSituacao('Ativo');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMatrizId) {
      onShowToast('Selecione uma Matriz Curricular válida.', 'warning');
      return;
    }

    if (!formDisciplina.trim()) {
      onShowToast('O nome da disciplina é obrigatório.', 'warning');
      return;
    }

    const item: ComponenteCurricular = {
      id: selectedComponente ? selectedComponente.id : `comp-${Date.now()}`,
      escolaId: selectedComponente?.escolaId || activeSchool?.id,
      matrizId: selectedMatrizId,
      disciplinaNome: formDisciplina.toUpperCase().trim(),
      codigoDisciplina: formCodigo.toUpperCase().trim() || undefined,
      areaConhecimento: formArea,
      tipoComponente: formTipo,
      cargaHorariaSemanal: Number(formCargaSemanal),
      aulasAnuais: Number(formAulasAnuais),
      cargaHorariaAnual: formCargaAnual.trim() || '00:00:00',
      obrigatoria: formObrigatoria,
      ordemExibicao: Number(formOrdem),
      situacao: formSituacao,
    };

    const res = await saveComponenteCurricular(item, activeSchool?.id);
    if (res.success) {
      onShowToast(
        selectedComponente
          ? 'Componente Curricular alterado com sucesso!'
          : 'Componente Curricular cadastrado na Matriz!',
        'success'
      );
      setModalMode(null);
      loadComponentes();
      if (activeSchool?.id) {
        const diag = await diagnosticarVinculosDisciplinas(activeSchool.id);
        setDiagnosticoVinculos(diag.data ?? null);
      }
    } else {
      onShowToast(`Erro ao salvar componente: ${res.error}`, 'warning');
    }
  };

  const handleDelete = async () => {
    if (!deleteCandidate) return;
    const res = await deleteComponenteCurricular(deleteCandidate.id);
    if (res.success) {
      onShowToast(`Disciplina "${deleteCandidate.disciplinaNome}" removida da Matriz.`, 'info');
      setDeleteCandidate(null);
      loadComponentes();
    } else {
      onShowToast(`Erro ao remover: ${res.error}`, 'warning');
    }
  };

  const handleAutoGenerateBNCC = async () => {
    if (!selectedMatrizId) return;
    setLoading(true);
    const res = await generateDefaultBNCCForMatriz(selectedMatrizId, activeSchool?.id);
    if (res.success) {
      onShowToast(
        `Grade Padrão BNCC gerada com sucesso! (${res.count} disciplinas vinculadas).`,
        'success'
      );
      loadComponentes();
    } else {
      onShowToast('Erro ao auto-gerar grade BNCC.', 'warning');
    }
    setLoading(false);
  };

  // Helper HH:MM:SS calculations
  const calcCargaFormatada = (aulasAnuais: number, duracaoMinutos = 50) => {
    const totalMinutos = aulasAnuais * duracaoMinutos;
    const h = Math.floor(totalMinutos / 60);
    const m = Math.floor(totalMinutos % 60);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${h}:${pad(m)}:00`;
  };

  // Metrics Calculations
  const totalAulasSemanais = useMemo(
    () => componentes.reduce((acc, c) => acc + (c.situacao === 'Ativo' ? c.cargaHorariaSemanal : 0), 0),
    [componentes]
  );

  const totalAulasAnuais = useMemo(
    () => componentes.reduce((acc, c) => acc + (c.situacao === 'Ativo' ? (c.aulasAnuais || 0) : 0), 0),
    [componentes]
  );

  const totalCargaAnualFormatada = useMemo(() => {
    let totalSec = 0;
    componentes.forEach((c) => {
      if (c.situacao !== 'Ativo') return;
      const str = c.cargaHorariaAnual || '0:00:00';
      const parts = str.split(':').map((p) => parseInt(p, 10) || 0);
      if (parts.length === 3) {
        totalSec += parts[0] * 3600 + parts[1] * 60 + parts[2];
      } else if (parts.length === 2) {
        totalSec += parts[0] * 3600 + parts[1] * 60;
      } else {
        totalSec += (parseInt(str, 10) || 0) * 3600;
      }
    });
    const hours = Math.floor(totalSec / 3600);
    const remSec = totalSec % 3600;
    const minutes = Math.floor(remSec / 60);
    const seconds = remSec % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }, [componentes]);

  const bnccCount = useMemo(
    () => componentes.filter((c) => c.tipoComponente === 'BNCC' && c.situacao === 'Ativo').length,
    [componentes]
  );

  const diversificadaCount = useMemo(
    () => componentes.filter((c) => c.tipoComponente === 'Parte Diversificada' && c.situacao === 'Ativo').length,
    [componentes]
  );

  const filteredComponentes = useMemo(() => {
    return componentes.filter((c) => {
      const matchesSearch =
        c.disciplinaNome.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (c.codigoDisciplina && c.codigoDisciplina.toLowerCase().includes(searchTerm.toLowerCase()));
      const matchesArea = areaFilter === 'TODAS' || c.areaConhecimento === areaFilter;
      return matchesSearch && matchesArea;
    });
  }, [componentes, searchTerm, areaFilter]);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const toggleSelectAll = () => {
    if (selectedIds.length === filteredComponentes.length && filteredComponentes.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredComponentes.map((item) => item.id));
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
    for (const id of selectedIds) {
      const res = await deleteComponenteCurricular(id);
      if (res.success) {
        successCount++;
      }
    }
    setSelectedIds([]);
    loadComponentes();
    onShowToast(`${successCount} disciplina(s) excluída(s) com sucesso.`, 'success');
  };

  const handleBatchStatus = async (newStatus: 'Ativo' | 'Inativo') => {
    if (selectedIds.length === 0) return;
    for (const id of selectedIds) {
      const c = componentes.find((item) => item.id === id);
      if (c) {
        await saveComponenteCurricular({ ...c, situacao: newStatus }, activeSchool?.id);
      }
    }
    setSelectedIds([]);
    loadComponentes();
    onShowToast(`${selectedIds.length} disciplina(s) alterada(s) para ${newStatus}.`, 'success');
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
              <span>Voltar para Grade</span>
            </button>
            <div>
              <span className="text-[10px] font-black uppercase text-sky-300 tracking-wider">
                {modalMode === 'INCLUIR' && 'Novo Componente Curricular'}
                {modalMode === 'EDITAR' && 'Edição de Disciplina'}
                {modalMode === 'VISUALIZAR' && 'Visualização de Disciplina'}
              </span>
              <h2 className="text-base md:text-lg font-black text-white uppercase tracking-wide flex items-center space-x-2">
                <BookOpen className="w-5 h-5 text-sky-300" />
                <span>
                  {modalMode === 'INCLUIR' && 'Vincular Nova Disciplina à Matriz'}
                  {modalMode === 'EDITAR' && `Alterar: ${selectedComponente?.disciplinaNome}`}
                  {modalMode === 'VISUALIZAR' && `Detalhes: ${selectedComponente?.disciplinaNome}`}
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
                <span>Salvar Disciplina</span>
              </button>
            )}
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSave} className="p-6 md:p-8 space-y-6 text-xs max-w-4xl mx-auto">
          <div className="bg-sky-50/50 p-5 rounded-2xl border border-sky-100 space-y-4">
            <h3 className="text-xs font-black uppercase tracking-wider text-sky-900 border-b border-sky-200/80 pb-2 flex items-center space-x-2">
              <Award className="w-4 h-4 text-sky-700" />
              <span>Dados Principais do Componente</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                  Nome da Disciplina / Componente <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formDisciplina}
                  onChange={(e) => setFormDisciplina(e.target.value)}
                  placeholder="Ex: LÍNGUA PORTUGUESA, MATEMÁTICA, ROBÓTICA..."
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold uppercase bg-white disabled:bg-slate-100"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                  Código Interno / SIMADE
                </label>
                <input
                  type="text"
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formCodigo}
                  onChange={(e) => setFormCodigo(e.target.value)}
                  placeholder="Ex: LP01, MAT01..."
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold uppercase bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                  Área de Conhecimento <span className="text-rose-600">*</span>
                </label>
                <select
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formArea}
                  onChange={(e) => setFormArea(e.target.value as AreaConhecimento)}
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-white"
                >
                  <option value="Linguagens">Linguagens</option>
                  <option value="Matemática">Matemática</option>
                  <option value="Ciências da Natureza">Ciências da Natureza</option>
                  <option value="Ciências Humanas">Ciências Humanas</option>
                  <option value="Ensino Religioso">Ensino Religioso</option>
                  <option value="Parte Diversificada">Parte Diversificada</option>
                  <option value="Eletivas / Itinerários">Eletivas / Itinerários</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                  Tipo de Componente <span className="text-rose-600">*</span>
                </label>
                <select
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formTipo}
                  onChange={(e) => setFormTipo(e.target.value as TipoComponente)}
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-white"
                >
                  <option value="BNCC">Base Nacional Comum Curricular (BNCC)</option>
                  <option value="Parte Diversificada">Parte Diversificada</option>
                  <option value="Atividade Complementar">Atividade Complementar</option>
                  <option value="Eletiva">Eletiva / Itinerário Formativo</option>
                </select>
              </div>
            </div>
          </div>

          <div className="bg-slate-50/80 p-5 rounded-2xl border border-slate-200 space-y-4">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-2 flex items-center space-x-2">
              <Clock className="w-4 h-4 text-sky-700" />
              <span>Carga Horária e Diretrizes de Ensino</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                  Aulas Semanais <span className="text-rose-600">*</span>
                </label>
                <input
                  type="number"
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formCargaSemanal}
                  onChange={(e) => {
                    const sem = Number(e.target.value);
                    const anuais = sem * 40; // Padrão 40 semanas
                    setFormCargaSemanal(sem);
                    setFormAulasAnuais(anuais);
                    setFormCargaAnual(calcCargaFormatada(anuais));
                  }}
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-white"
                  min={1}
                  max={30}
                  required
                />
                <span className="text-[10px] text-slate-500 mt-1 block">Aulas por semana</span>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                  Aulas Anuais (Total/ano) <span className="text-rose-600">*</span>
                </label>
                <input
                  type="number"
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formAulasAnuais}
                  onChange={(e) => {
                    const anuais = Number(e.target.value);
                    setFormAulasAnuais(anuais);
                    setFormCargaAnual(calcCargaFormatada(anuais));
                  }}
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-white"
                  min={10}
                  max={1200}
                  required
                />
                <span className="text-[10px] text-slate-500 mt-1 block">Total de aulas no ano</span>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                  Carga Horária Anual (HH:MM:SS) <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formCargaAnual}
                  onChange={(e) => setFormCargaAnual(e.target.value)}
                  placeholder="166:40:00"
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-extrabold font-mono bg-white"
                  required
                />
                <span className="text-[10px] text-slate-500 mt-1 block">Formato Horas:Minutos:Segundos</span>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">Ordem no Diário</label>
                <input
                  type="number"
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formOrdem}
                  onChange={(e) => setFormOrdem(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-white"
                  min={1}
                />
                <span className="text-[10px] text-slate-500 mt-1 block">Posição na lista</span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <label className="flex items-center space-x-3 cursor-pointer p-3 bg-white border border-slate-200 rounded-xl">
                <input
                  type="checkbox"
                  disabled={modalMode === 'VISUALIZAR'}
                  checked={formObrigatoria}
                  onChange={(e) => setFormObrigatoria(e.target.checked)}
                  className="w-4.5 h-4.5 text-sky-600 rounded"
                />
                <div>
                  <span className="font-extrabold text-slate-900 block text-xs">Disciplina Obrigatória</span>
                  <span className="text-[10px] text-slate-500">
                    Compõe o cálculo da promoção de série do aluno
                  </span>
                </div>
              </label>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">Situação no Sistema</label>
                <select
                  disabled={modalMode === 'VISUALIZAR'}
                  value={formSituacao}
                  onChange={(e) => setFormSituacao(e.target.value as SituacaoStatus)}
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-white"
                >
                  <option value="Ativo">Ativo</option>
                  <option value="Inativo">Inativo</option>
                </select>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setModalMode(null)}
              className="px-5 py-2.5 rounded-xl bg-slate-100 text-slate-700 font-bold hover:bg-slate-200 transition-all cursor-pointer flex items-center space-x-2"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{modalMode === 'VISUALIZAR' ? 'Voltar para a Grade' : 'Cancelar Alterações'}</span>
            </button>

            {modalMode !== 'VISUALIZAR' && (
              <button
                type="submit"
                className="px-6 py-2.5 rounded-xl bg-sky-900 hover:bg-sky-950 text-white font-black text-xs transition-all shadow-md cursor-pointer flex items-center space-x-2"
              >
                <Save className="w-4 h-4 text-sky-300" />
                <span>CONFIRMAR E SALVAR DISCIPLINA</span>
              </button>
            )}
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Matriz Selector Top Header */}
      <div className="bg-white p-5 rounded-2xl border border-sky-200 shadow-2xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <span className="text-[10px] font-black uppercase text-sky-800 tracking-wider">
              📌 Seleção da Matriz Curricular Ativa
            </span>
            <h2 className="text-base font-black text-sky-950 uppercase flex items-center space-x-2">
              <BookOpen className="w-5 h-5 text-sky-700" />
              <span>Gerenciador de Componentes Curriculares & Carga Horária</span>
            </h2>
          </div>

          {onBackToMatrizes && (
            <button
              type="button"
              onClick={onBackToMatrizes}
              className="px-3.5 py-2 rounded-xl bg-sky-50 text-sky-900 border border-sky-300 font-extrabold text-xs hover:bg-sky-100 transition-all cursor-pointer flex items-center space-x-1.5 self-start md:self-auto"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Ver Lista de Matrizes</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-sky-50/70 p-4 rounded-xl border border-sky-100">
          <div className="md:col-span-2">
            <label className="block text-[11px] font-extrabold text-sky-900 mb-1">
              Matriz Curricular Ativa no Sistema:
            </label>
            <select
              value={selectedMatrizId}
              onChange={(e) => setSelectedMatrizId(e.target.value)}
              className="w-full px-3.5 py-2.5 text-xs font-black uppercase border border-sky-300 rounded-xl bg-white text-sky-950 focus:ring-2 focus:ring-sky-600"
            >
              {matrizes.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome} — {m.tipoEnsino} ({m.etapa})
                </option>
              ))}
            </select>
          </div>

          {selectedMatriz && (
            <div className="space-y-1 text-xs justify-center flex flex-col border-l border-sky-200 pl-4">
              <p className="font-bold text-sky-950">
                <span className="text-sky-700">Período:</span> {selectedMatriz.periodoLetivoNome}
              </p>
              <p className="font-bold text-sky-950">
                <span className="text-sky-700">Parâmetro:</span> {selectedMatriz.parametroDescricao}
              </p>
              <p className="text-[11px] font-semibold text-slate-600">
                {selectedMatriz.nivel} | {selectedMatriz.turno}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Diagnóstico dos vínculos reais de disciplina */}
      {diagnosticoVinculos && (
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-2">
          <div className="flex items-center space-x-2">
            <Layers className="w-4 h-4 text-sky-700" />
            <h3 className="text-[11px] font-black uppercase tracking-wider text-sky-950">
              Vínculos reais entre componentes, disciplinas, horários e aulas
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-2 text-[11px] font-semibold text-slate-700">
            <p>
              <strong className="text-sky-950">Componentes:</strong> {diagnosticoVinculos.componentes.vinculados} de{' '}
              {diagnosticoVinculos.componentes.total} com disciplina real
              {diagnosticoVinculos.componentes.semVinculo > 0 &&
                ` · ${diagnosticoVinculos.componentes.semVinculo} sem vínculo (${diagnosticoVinculos.componentes.ambiguos} com nome repetido)`}
            </p>
            <p>
              <strong className="text-sky-950">Horários:</strong> {diagnosticoVinculos.horarios.vinculados} de{' '}
              {diagnosticoVinculos.horarios.total} vinculados à turma
              {diagnosticoVinculos.horarios.semVinculo > 0 && ` · ${diagnosticoVinculos.horarios.semVinculo} só com texto`}
              {diagnosticoVinculos.horarios.invalidos > 0 && ` · ${diagnosticoVinculos.horarios.invalidos} inválidos`}
            </p>
            <p>
              <strong className="text-sky-950">Aulas sem vínculo:</strong> {diagnosticoVinculos.aulas.semVinculo}
              {diagnosticoVinculos.aulas.semVinculo > 0 &&
                ` · ${diagnosticoVinculos.aulas.seguras} com correspondência segura`}
              {diagnosticoVinculos.aulas.pendentes > 0 && ` · ${diagnosticoVinculos.aulas.pendentes} para conferência`}
            </p>
            <p>
              <strong className="text-sky-950">Turma_disciplinas:</strong> {diagnosticoVinculos.turmaDisciplinas.total}
              {diagnosticoVinculos.turmaDisciplinas.semComponente > 0 &&
                ` · ${diagnosticoVinculos.turmaDisciplinas.semComponente} sem componente`}
              {diagnosticoVinculos.turmaDisciplinas.nomesDivergentes > 0 &&
                ` · ${diagnosticoVinculos.turmaDisciplinas.nomesDivergentes} com nome divergente`}
            </p>
          </div>

          {(!diagnosticoVinculos.colunas.componenteDisciplinaId ||
            !diagnosticoVinculos.colunas.horarioTurmaDisciplinaId) && (
            <p className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Falta aplicar o SQL das colunas de vínculo:
              {!diagnosticoVinculos.colunas.componenteDisciplinaId && ' componentes_curriculares.disciplina_id'}
              {!diagnosticoVinculos.colunas.componenteDisciplinaId &&
                !diagnosticoVinculos.colunas.horarioTurmaDisciplinaId &&
                ' e'}
              {!diagnosticoVinculos.colunas.horarioTurmaDisciplinaId && ' horarios.turma_disciplina_id'}.
            </p>
          )}
        </div>
      )}

      {/* Summary KPI Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-xl border border-sky-200 shadow-2xs flex items-center space-x-3">
          <div className="p-3 rounded-xl bg-sky-100 text-sky-800">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[10px] font-extrabold uppercase text-slate-500 tracking-wider">
              Total Disciplinas
            </p>
            <p className="text-lg font-black text-sky-950">{componentes.length}</p>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-sky-200 shadow-2xs flex items-center space-x-3">
          <div className="p-3 rounded-xl bg-emerald-100 text-emerald-800">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[10px] font-extrabold uppercase text-slate-500 tracking-wider">
              Aulas Semanais
            </p>
            <p className="text-lg font-black text-emerald-950">{totalAulasSemanais} Aulas/sem</p>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-sky-200 shadow-2xs flex items-center space-x-3">
          <div className="p-3 rounded-xl bg-indigo-100 text-indigo-800">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[10px] font-extrabold uppercase text-slate-500 tracking-wider">
              Aulas Anuais (Total)
            </p>
            <p className="text-lg font-black text-indigo-950">{totalAulasAnuais} Aulas/ano</p>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-sky-200 shadow-2xs flex items-center space-x-3">
          <div className="p-3 rounded-xl bg-amber-100 text-amber-800">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[10px] font-extrabold uppercase text-slate-500 tracking-wider">
              Carga Anual (HH:MM:SS)
            </p>
            <p className="text-base font-black font-mono text-amber-950">{totalCargaAnualFormatada}</p>
          </div>
        </div>
      </div>

      {/* Action Header & Filters */}
      <div className="bg-white p-4 rounded-xl border border-sky-200 shadow-2xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex-1 flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Pesquisar disciplina por nome ou código..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold"
              />
            </div>

            <select
              value={areaFilter}
              onChange={(e) => setAreaFilter(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-white"
            >
              <option value="TODAS">Todas as Áreas</option>
              <option value="Linguagens">Linguagens</option>
              <option value="Matemática">Matemática</option>
              <option value="Ciências da Natureza">Ciências da Natureza</option>
              <option value="Ciências Humanas">Ciências Humanas</option>
              <option value="Ensino Religioso">Ensino Religioso</option>
              <option value="Parte Diversificada">Parte Diversificada</option>
            </select>
          </div>

          <div className="flex items-center space-x-2">
            {componentes.length === 0 && (
              <button
                type="button"
                onClick={handleAutoGenerateBNCC}
                disabled={loading}
                className="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-extrabold text-xs transition-all shadow-sm cursor-pointer flex items-center space-x-2"
              >
                <Sparkles className="w-4 h-4" />
                <span>Carregar Matriz Padrão BNCC</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleOpenModal('INCLUIR')}
              className="px-4 py-2 rounded-xl bg-sky-900 hover:bg-sky-950 text-white font-extrabold text-xs transition-all shadow-sm cursor-pointer flex items-center space-x-2"
            >
              <Plus className="w-4 h-4" />
              <span>Incluir Disciplina</span>
            </button>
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

      {/* Componentes List Table */}
      <div className="bg-white rounded-xl border border-sky-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-slate-500 font-bold text-xs">
            Carregando componentes curriculares...
          </div>
        ) : filteredComponentes.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <FileSpreadsheet className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-xs font-black text-slate-700 uppercase">
              Nenhuma disciplina cadastrada nesta Matriz
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Clique em <strong className="text-purple-800">"Carregar Matriz Padrão BNCC"</strong> para preencher com as 10 disciplinas oficiais (Língua Portuguesa, Matemática, Ciências, etc.) ou inclua disciplinas manualmente.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-sky-900 text-white text-[11px] font-black uppercase tracking-wider">
                  <th className="py-3 px-3 text-center w-10">
                    <input
                      type="checkbox"
                      checked={selectedIds.length === filteredComponentes.length && filteredComponentes.length > 0}
                      onChange={toggleSelectAll}
                      className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer"
                    />
                  </th>
                  <th className="py-3 px-3 text-center w-12">#</th>
                  <th className="py-3 px-4">Disciplina / Componente</th>
                  <th className="py-3 px-4">Vínculo real (disciplinas)</th>
                  <th className="py-3 px-4">Área de Conhecimento</th>
                  <th className="py-3 px-4">Tipo</th>
                  <th className="py-3 px-3 text-center">Aulas / Sem</th>
                  <th className="py-3 px-3 text-center">Aulas / Ano</th>
                  <th className="py-3 px-3 text-center">Carga Horária (HH:MM:SS)</th>
                  <th className="py-3 px-3 text-center">Obrig.</th>
                  <th className="py-3 px-3 text-center">Situação</th>
                  <th className="py-3 px-4 text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs font-semibold">
                {filteredComponentes.map((comp) => {
                  const isSelected = selectedIds.includes(comp.id);
                  return (
                    <tr
                      key={comp.id}
                      className={`transition-all ${
                        isSelected ? 'bg-sky-100/70 hover:bg-sky-100' : 'hover:bg-sky-50/50'
                      }`}
                    >
                      <td className="py-3 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectRow(comp.id)}
                          className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer"
                        />
                      </td>
                      <td className="py-3 px-3 text-center font-extrabold text-slate-500">
                        {comp.ordemExibicao}
                      </td>

                    <td className="py-3 px-4">
                      <div className="font-extrabold text-slate-900">{comp.disciplinaNome}</div>
                      {comp.codigoDisciplina && (
                        <span className="text-[10px] text-slate-500 font-mono font-bold">
                          Cód: {comp.codigoDisciplina}
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-4">
                      {comp.disciplinaId && catalogoDisciplinas[comp.disciplinaId] ? (
                        <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                          {catalogoDisciplinas[comp.disciplinaId]}
                        </span>
                      ) : (
                        <span
                          className="text-[10px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200"
                          title="Sem correspondência segura em disciplinas. O componente não será usado por horários/aulas até ser vinculado."
                        >
                          Sem vínculo
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-slate-700">{comp.areaConhecimento}</td>

                    <td className="py-3 px-4">
                      <span
                        className={`inline-block text-[10px] px-2 py-0.5 rounded-full font-bold ${
                          comp.tipoComponente === 'BNCC'
                            ? 'bg-sky-100 text-sky-900 border border-sky-200'
                            : 'bg-purple-100 text-purple-900 border border-purple-200'
                        }`}
                      >
                        {comp.tipoComponente}
                      </span>
                    </td>

                    <td className="py-3 px-3 text-center font-black text-slate-800">
                      {comp.cargaHorariaSemanal}a
                    </td>

                    <td className="py-3 px-3 text-center font-black text-indigo-900">
                      {comp.aulasAnuais || 0}a
                    </td>

                    <td className="py-3 px-3 text-center font-black font-mono text-emerald-900">
                      {comp.cargaHorariaAnual}
                    </td>

                    <td className="py-3 px-3 text-center">
                      {comp.obrigatoria ? (
                        <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                          Sim
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                          Optativa
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-3 text-center">
                      <span
                        className={`inline-block text-[10px] px-2.5 py-0.5 rounded-full font-bold ${
                          comp.situacao === 'Ativo'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {comp.situacao}
                      </span>
                    </td>

                    <td className="py-3 px-4 text-center">
                      <div className="flex items-center justify-center space-x-1">
                        <button
                          onClick={() => handleOpenModal('VISUALIZAR', comp)}
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-sky-900 transition-all cursor-pointer"
                          title="Visualizar"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleOpenModal('EDITAR', comp)}
                          className="p-1.5 rounded-lg text-sky-700 hover:bg-sky-100 transition-all cursor-pointer"
                          title="Editar"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setDeleteCandidate(comp)}
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition-all cursor-pointer"
                          title="Excluir"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {deleteCandidate && (
        <div className="fixed inset-0 bg-sky-950/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full border border-sky-200 shadow-2xl p-6 space-y-4 animate-in fade-in zoom-in duration-150">
            <div className="flex items-center space-x-3 text-rose-600">
              <AlertCircle className="w-6 h-6" />
              <h3 className="text-sm font-black uppercase">Confirmar Exclusão</h3>
            </div>
            <p className="text-xs text-slate-700 font-semibold">
              Deseja realmente remover a disciplina{' '}
              <strong className="text-slate-900 uppercase">
                "{deleteCandidate.disciplinaNome}"
              </strong>{' '}
              desta Matriz Curricular?
            </p>
            <div className="pt-2 flex items-center justify-end space-x-2">
              <button
                type="button"
                onClick={() => setDeleteCandidate(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold hover:bg-slate-200 transition-all cursor-pointer text-xs"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white font-extrabold hover:bg-rose-700 transition-all cursor-pointer text-xs shadow-sm"
              >
                Confirmar Exclusão
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
