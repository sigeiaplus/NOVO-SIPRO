import React, { useState, useEffect } from 'react';
import { ArrowLeft, BookOpen, Layers, Info, Save, AlertTriangle, CheckCircle2, Loader2, Lock, ShieldAlert, X, Edit3, ShieldCheck } from 'lucide-react';
import { Student, SiproUser } from '../../types/student';
import { Turma, DivisaoTrimestral, DIVISOES_TRIMESTRAIS, AvaliacaoFrequenciaItem } from '../../types/avaliacao';
import {
  fetchAlunosDaTurmaGrid,
  fetchDisciplinasDaTurmaGrid,
  fetchNotasAgregadasGrid,
  fetchFaltasEAulasGrid,
  fetchSiproTotaisSecretaria,
  saveSiproTotaisSecretaria,
  GridAluno,
  GridDisciplina,
  GridNotaMap,
  GridFaltaMap,
  GridAulasInfo,
  SiproTotaisMap,
  SiproTotalSecretariaItem,
} from '../../lib/siproGridApi';
import { isSupabaseReady } from '../../lib/supabase';

interface LancarAvaliacaoProps {
  turma: Turma;
  student?: Student;
  allStudents: Student[];
  avaliacaoRecords: AvaliacaoFrequenciaItem[];
  currentUser?: SiproUser | null;
  onSaveRecords: (updatedRecords: AvaliacaoFrequenciaItem[]) => void;
  onShowToast: (message: string, type?: 'success' | 'info' | 'warning') => void;
  onBack: () => void;
}

export const LancarAvaliacao: React.FC<LancarAvaliacaoProps> = ({
  turma,
  student,
  allStudents,
  avaliacaoRecords,
  currentUser,
  onSaveRecords,
  onShowToast,
  onBack,
}) => {
  const [selectedDivisao, setSelectedDivisao] = useState<DivisaoTrimestral>('1º Trimestre');
  const [selectedOptativa, setSelectedOptativa] = useState('COMPONENTE OPTATIVO 1');

  // Role permissions
  const userRole = (currentUser?.role || 'secretaria').toLowerCase();
  const isProfessor = userRole.includes('professor');
  const canEditAulasDadas = userRole.includes('diretor') || userRole.includes('secretaria') || userRole.includes('admin') || userRole.includes('administrador') || !isProfessor;

  // Aulas Dadas manual overrides map: { [tdId]: overrideValue }
  const [aulasDadasOverrides, setAulasDadasOverrides] = useState<Record<string, number>>({});
  const [editingAulasDiscId, setEditingAulasDiscId] = useState<string | null>(null);
  const [editingAulasVal, setEditingAulasVal] = useState<string>('');

  // --- POSTGREST REAL DATA STATES ---
  const [dbStudents, setDbStudents] = useState<GridAluno[]>([]);
  const [dbDisciplinas, setDbDisciplinas] = useState<GridDisciplina[]>([]);
  const [dbAulasInfo, setDbAulasInfo] = useState<GridAulasInfo>({ aulasDadasMap: {}, aulasPrevistasMap: {} });
  const [dbSiproTotais, setDbSiproTotais] = useState<SiproTotaisMap>({});
  const [dbNotasAgregadas, setDbNotasAgregadas] = useState<GridNotaMap>({});
  const [isLoadingGrid, setIsLoadingGrid] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Modal de Confirmação
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState<boolean>(false);

  // Working local state of records so edits don't corrupt until user clicks Save
  const [localRecords, setLocalRecords] = useState<AvaliacaoFrequenciaItem[]>(() => [...avaliacaoRecords]);
  const [editedTrimesterStudents, setEditedTrimesterStudents] = useState<Set<string>>(new Set());
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    async function loadGridData() {
      if (!isSupabaseReady()) return;
      setIsLoadingGrid(true);

      // REGRA OBRIGATÓRIA 1: alunos?turma_id=eq.<TURMA_ID>&escola_id=eq.<ESCOLA_ID>...
      const resAlunos = await fetchAlunosDaTurmaGrid(turma.id, turma.escolaId);

      // REGRA OBRIGATÓRIA 3: turma_disciplinas?turma_id=eq.<TURMA_ID> + disciplinas?id=in.(<ids>)
      const resDisc = await fetchDisciplinasDaTurmaGrid(turma.id);

      let tdIds: string[] = [];
      if (resDisc.data && resDisc.data.length > 0) {
        tdIds = resDisc.data.map((d) => d.turmaDisciplinaId);
      } else {
        tdIds = turma.disciplinas.map((d) => d.id);
      }

      // REGRA OBRIGATÓRIA 4 & 5
      const resNotas = await fetchNotasAgregadasGrid(tdIds, selectedDivisao);
      const resFaltas = await fetchFaltasEAulasGrid(tdIds, turma.id, selectedDivisao);

      // Tabela independente SIPRO (totais manuais da Secretaria)
      const resSiproTotais = await fetchSiproTotaisSecretaria(turma.id, selectedDivisao);

      if (active) {
        if (resAlunos.data) setDbStudents(resAlunos.data);
        if (resDisc.data) setDbDisciplinas(resDisc.data);
        if (resFaltas.aulasInfo) setDbAulasInfo(resFaltas.aulasInfo);
        if (resNotas.data) setDbNotasAgregadas(resNotas.data);
        if (resSiproTotais.data) setDbSiproTotais(resSiproTotais.data);

        // Pre-populate local records: Prioritize sipro_totais_secretaria if defined, else calculate from SIDED+
        if (resAlunos.data && resDisc.data) {
          const loadedRecords: AvaliacaoFrequenciaItem[] = [];
          for (const st of resAlunos.data) {
            for (const disc of resDisc.data) {
              const key = `${st.id}_${disc.turmaDisciplinaId}`;
              const siproItem = resSiproTotais.data?.[key] || resSiproTotais.data?.[`${st.id}_${disc.id}`];

              const calculatedNota = resNotas.data?.[key] ?? resNotas.data?.[`${st.id}_${disc.id}`];
              const calculatedFalta = resFaltas.faltasMap?.[key] ?? resFaltas.faltasMap?.[`${st.id}_${disc.id}`];

              // Valor final inicial: Prioriza totais_disciplina_trimestre.total diretamente do banco
              const notaVal = calculatedNota !== undefined && calculatedNota !== null
                ? calculatedNota
                : (siproItem && siproItem.notaTotal !== null ? siproItem.notaTotal : null);
              const faltaVal = calculatedFalta !== undefined && calculatedFalta !== null
                ? calculatedFalta
                : (siproItem && siproItem.faltaTotal !== null ? siproItem.faltaTotal : null);

              if (notaVal !== null || faltaVal !== null || siproItem) {
                loadedRecords.push({
                  id: siproItem?.id || `db-${st.id}-${disc.id}-${selectedDivisao.replace(/\s+/g, '')}`,
                  alunoId: st.id,
                  turmaId: turma.id,
                  divisao: selectedDivisao,
                  disciplinaId: disc.id,
                  nota: notaVal,
                  falta: faltaVal,
                });
              }
            }
          }
          if (loadedRecords.length > 0) {
            setLocalRecords((prev) => {
              const existingIds = new Set(loadedRecords.map((r) => `${r.alunoId}_${r.disciplinaId}_${r.divisao}`));
              const unmerged = prev.filter((p) => !existingIds.has(`${p.alunoId}_${p.disciplinaId}_${p.divisao}`));
              return [...unmerged, ...loadedRecords];
            });
          }
        }

        setIsLoadingGrid(false);
      }
    }

    loadGridData();
    return () => { active = false; };
  }, [turma.id, turma.escolaId, selectedDivisao]);

  const currentDivisaoInfo = DIVISOES_TRIMESTRAIS.find((d) => d.divisao === selectedDivisao) || DIVISOES_TRIMESTRAIS[0];

  // Active student list determination
  const turmaStudents = allStudents.filter((s) => turma.alunosIds.includes(s.id));
  const activeStudentList = student ? [student] : turmaStudents.length > 0 ? turmaStudents : allStudents.slice(0, 4);

  // Active grid students (using PostgREST data when available)
  const displayStudents = dbStudents.length > 0
    ? (student ? dbStudents.filter((s) => s.id === student.id) : dbStudents)
    : activeStudentList;

  // Active grid disciplines
  const displayDisciplinas = dbDisciplinas.length > 0
    ? dbDisciplinas.map((d) => {
        const rawDadas = dbAulasInfo.aulasDadasMap[d.turmaDisciplinaId] || 0;
        const overrideDadas = aulasDadasOverrides[d.turmaDisciplinaId];
        return {
          id: d.id,
          turmaDisciplinaId: d.turmaDisciplinaId,
          nome: d.nome,
          aulasPrevistas: dbAulasInfo.aulasPrevistasMap[d.turmaDisciplinaId] || 40,
          aulasDadas: overrideDadas !== undefined ? overrideDadas : rawDadas,
          isOverridden: overrideDadas !== undefined && overrideDadas !== rawDadas,
          rawDadas,
        };
      })
    : turma.disciplinas.map((d) => {
        const overrideDadas = aulasDadasOverrides[d.id];
        return {
          id: d.id,
          turmaDisciplinaId: d.id,
          nome: d.nome,
          aulasPrevistas: d.aulasPrevistas,
          aulasDadas: overrideDadas !== undefined ? overrideDadas : d.aulasDadas,
          isOverridden: overrideDadas !== undefined && overrideDadas !== d.aulasDadas,
          rawDadas: d.aulasDadas,
        };
      });

  // Helper to find or build a record
  const getRecordValue = (alunoId: string, disciplinaId: string, field: 'nota' | 'falta') => {
    const rec = localRecords.find(
      (r) => r.alunoId === alunoId && r.turmaId === turma.id && r.disciplinaId === disciplinaId && r.divisao === selectedDivisao
    );
    if (!rec) return '';
    const val = rec[field];
    return val !== null && val !== undefined ? String(val) : '';
  };

  // Check if a cell is manually defined by Secretaria
  const isDefinedBySecretaria = (alunoId: string, disciplinaId: string, tdId: string) => {
    const key = `${alunoId}_${tdId}`;
    const altKey = `${alunoId}_${disciplinaId}`;
    return !!(dbSiproTotais[key] || dbSiproTotais[altKey]);
  };

  // Helper to update local state for a cell
  const handleCellChange = (
    alunoId: string,
    disciplinaId: string,
    field: 'nota' | 'falta',
    rawVal: string,
    aulasDadas: number
  ) => {
    setHasUnsavedChanges(true);

    if (['1º Trimestre', '2º Trimestre', '3º Trimestre'].includes(selectedDivisao)) {
      setEditedTrimesterStudents((prev) => new Set(prev).add(alunoId));
    }

    setLocalRecords((prev) => {
      const idx = prev.findIndex(
        (r) => r.alunoId === alunoId && r.turmaId === turma.id && r.disciplinaId === disciplinaId && r.divisao === selectedDivisao
      );

      let parsedVal: number | null = null;
      if (rawVal.trim() !== '') {
        parsedVal = parseFloat(rawVal.replace(',', '.'));
        if (isNaN(parsedVal)) parsedVal = null;
      }

      if (parsedVal !== null) {
        if (field === 'nota') {
          if (parsedVal < 0) parsedVal = 0;
          if (parsedVal > currentDivisaoInfo.notaMaxima) parsedVal = currentDivisaoInfo.notaMaxima;
        } else if (field === 'falta') {
          parsedVal = Math.floor(parsedVal);
          if (parsedVal < 0) parsedVal = 0;
          if (parsedVal > aulasDadas) parsedVal = aulasDadas;
        }
      }

      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], [field]: parsedVal };
        return copy;
      } else {
        const newRec: AvaliacaoFrequenciaItem = {
          id: `rec-${alunoId}-${disciplinaId}-${selectedDivisao.replace(/\s+/g, '')}`,
          alunoId,
          turmaId: turma.id,
          divisao: selectedDivisao,
          disciplinaId,
          nota: field === 'nota' ? parsedVal : null,
          falta: field === 'falta' ? parsedVal : null,
        };
        return [...prev, newRec];
      }
    });
  };

  // Trigger Confirmation Modal on Save
  const handleRequestSave = () => {
    setIsConfirmModalOpen(true);
  };

  // CONFIRM AND PERSIST TO sipro_totais_secretaria
  const executeSaveWithLock = async () => {
    setIsSaving(true);

    // Build items to insert into sipro_totais_secretaria
    const itemsToPersist: SiproTotalSecretariaItem[] = [];

    for (const st of displayStudents) {
      for (const disc of displayDisciplinas) {
        const rec = localRecords.find(
          (r) => r.alunoId === st.id && r.turmaId === turma.id && r.disciplinaId === disc.id && r.divisao === selectedDivisao
        );

        if (rec && (rec.nota !== null || rec.falta !== null)) {
          itemsToPersist.push({
            id: crypto.randomUUID(),
            alunoId: st.id,
            turmaId: turma.id,
            turmaDisciplinaId: disc.turmaDisciplinaId,
            disciplinaId: disc.id,
            trimestre: selectedDivisao,
            notaTotal: rec.nota,
            faltaTotal: rec.falta,
            aulasDadas: override !== undefined ? override : disc.rawDadas,
            bloqueado: true, // REGRA OBRIGATÓRIA 3b: Marcar como BLOQUEADA
            observacao: 'Total manual definido e travado pela Secretaria (SIPRO)',
          });
        }
      }
    }

    // Persist to sipro_totais_secretaria table
    const saveRes = await saveSiproTotaisSecretaria(itemsToPersist);

    let finalRecords = [...localRecords];

    // REGRA DE NEGÓCIO: Exclusão de Estudos Independentes de Recuperação
    if (editedTrimesterStudents.size > 0) {
      finalRecords = finalRecords.filter((r) => {
        const wasEditedInTrimester = editedTrimesterStudents.has(r.alunoId);
        const isEstudosIndependentes = r.divisao === 'Estudos Independentes de Recuperação';
        return !(wasEditedInTrimester && isEstudosIndependentes);
      });
    }

    onSaveRecords(finalRecords);

    // Update local state map of Secretaria totals so lock badges appear immediately
    const newMap: SiproTotaisMap = { ...dbSiproTotais };
    itemsToPersist.forEach((item) => {
      newMap[`${item.alunoId}_${item.turmaDisciplinaId}`] = item;
      newMap[`${item.alunoId}_${item.disciplinaId}`] = item;
    });
    setDbSiproTotais(newMap);

    setIsSaving(false);
    setIsConfirmModalOpen(false);
    setHasUnsavedChanges(false);

    if (saveRes.success) {
      onShowToast(
        'Totais definidos manualmente pela Secretaria salvos com sucesso e bloqueados para o professor no SIDED+.',
        'success'
      );
    } else {
      onShowToast(`Salvo localmente, mas aviso do banco: ${saveRes.error}`, 'warning');
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-4 rounded-2xl border border-sky-200 shadow-xs">
        <div>
          <button
            onClick={onBack}
            className="inline-flex items-center text-xs font-extrabold text-sky-800 hover:text-sky-950 mb-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 mr-1" />
            Voltar para Pesquisa
          </button>
          <h1 className="text-xl font-black text-sky-950 tracking-tight flex items-center gap-2">
            <span>Lançar Avaliação/Frequência (SIPRO)</span>
            <span className="text-xs font-extrabold bg-emerald-100 text-emerald-900 border border-emerald-300 px-2.5 py-0.5 rounded-full uppercase">
              Modo Secretaria
            </span>
          </h1>
        </div>

        <button
          type="button"
          onClick={handleRequestSave}
          disabled={isSaving}
          className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-full text-xs transition-all shadow-md flex items-center gap-2 cursor-pointer uppercase tracking-wider disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          <span>Salvar Alterações</span>
        </button>
      </div>

      {/* BLOCO 1: Dados da Turma */}
      <div className="bg-white rounded-2xl shadow-xs border border-sky-200 p-5 space-y-4">
        <div className="flex items-center space-x-2 border-b border-sky-100 pb-3">
          <BookOpen className="w-4 h-4 text-sky-700" />
          <h2 className="text-xs font-extrabold text-sky-950 uppercase tracking-wider">
            Dados da Turma
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="md:col-span-3 bg-sky-50/80 p-3 rounded-xl border border-sky-200">
            <span className="text-[11px] font-extrabold text-sky-800 uppercase block mb-0.5">
              Nome da Turma - Endereço
            </span>
            <span className="font-extrabold text-sky-950 text-sm">
              {turma.nome} — {turma.enderecoEscola}
            </span>
          </div>

          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Ano Administrativo</span>
            <span className="font-mono font-bold text-slate-800">{turma.anoAdministrativo}</span>
          </div>

          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Período Letivo</span>
            <span className="font-bold text-slate-800">{turma.periodoLetivo}</span>
          </div>

          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Tipo de Ensino</span>
            <span className="font-bold text-slate-800">{turma.tipoEnsino}</span>
          </div>

          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Nível de Ensino</span>
            <span className="font-bold text-slate-800">{turma.nivel}</span>
          </div>

          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Ano / Série / Etapa</span>
            <span className="font-bold text-slate-800">{turma.etapa}</span>
          </div>

          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Turno</span>
            <span className="font-bold text-slate-800">{turma.turno}</span>
          </div>
        </div>
      </div>

      {/* BLOCO 2: Divisão da Turma */}
      <div className="bg-white rounded-2xl shadow-xs border border-sky-200 p-5 space-y-4">
        <div className="flex items-center space-x-2 border-b border-sky-100 pb-3">
          <Layers className="w-4 h-4 text-sky-700" />
          <h2 className="text-xs font-extrabold text-sky-950 uppercase tracking-wider">
            Divisão da Turma para Lançamento de Totais (SIPRO)
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs items-center">
          <div>
            <label className="block text-xs font-extrabold text-sky-900 mb-1.5">
              Selecione a Divisão para Definir o Total Manual do Trimestre:
            </label>
            <select
              value={selectedDivisao}
              onChange={(e) => setSelectedDivisao(e.target.value as DivisaoTrimestral)}
              className="w-full px-4 py-2.5 text-xs font-bold border border-sky-300 rounded-xl bg-white text-sky-950 focus:ring-2 focus:ring-sky-500 shadow-2xs"
            >
              {DIVISOES_TRIMESTRAIS.map((d) => (
                <option key={d.divisao} value={d.divisao}>
                  {d.divisao}
                </option>
              ))}
            </select>
          </div>

          {/* Card Informações da Divisão */}
          <div className="bg-sky-50 border border-sky-200 rounded-xl p-3.5 flex items-start space-x-3">
            <Info className="w-5 h-5 text-sky-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-extrabold text-sky-950 text-xs">Informações da Divisão</p>
              <p className="text-xs font-bold text-sky-800 mt-0.5">{currentDivisaoInfo.descricao}</p>
            </div>
          </div>
        </div>
      </div>

      {/* BANNER INFORMATIVO DAS REGRAS SIPRO */}
      <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 text-xs text-amber-950 shadow-xs flex items-start space-x-3">
        <Lock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-black text-amber-950 uppercase tracking-wider">
            SIPRO — Regra de Lançamento e Trava Granular do Professor
          </p>
          <p className="font-semibold text-amber-900">
            • O SIPRO lança apenas o <strong>TOTAL da disciplina no trimestre</strong> por aluno.
          </p>
          <p className="font-semibold text-amber-900">
            • O valor padrão exibido é o total calculado a partir das avaliações do SIDED+. Se você alterar e salvar, o total manual <strong>SUBSTITUIRÁ</strong> o total calculado e <strong>BLOQUEARÁ</strong> novos lançamentos do professor para aquele aluno, disciplina e trimestre específico.
          </p>
        </div>
      </div>

      {/* BLOCO 3: Grid de Lançamento Principal */}
      <div className="bg-white rounded-2xl shadow-xs border border-sky-200 overflow-hidden space-y-3">
        
        <div className="p-4 bg-sky-900 text-white flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider">
              Grid de Totais — {selectedDivisao}
            </h3>
            <p className="text-[11px] text-sky-200">
              Edite os totais de nota (máx: {currentDivisaoInfo.notaMaxima.toFixed(2)}) e faltas por aluno e disciplina.
            </p>
          </div>
          {hasUnsavedChanges && (
            <span className="text-[11px] font-extrabold bg-amber-400 text-amber-950 px-3 py-1 rounded-full animate-pulse">
              Alterações pendentes — Clique em Salvar
            </span>
          )}
        </div>

        {isLoadingGrid ? (
          <div className="p-12 text-center flex flex-col items-center justify-center space-y-3">
            <Loader2 className="w-8 h-8 text-sky-600 animate-spin" />
            <p className="text-sm font-bold text-sky-900">Carregando totais calculados e definições manuais da Secretaria...</p>
          </div>
        ) : (
          <div className="overflow-x-auto overflow-y-auto max-h-[600px] relative border-t border-sky-200">
            <table className="w-full text-left border-collapse text-xs">
              
              {/* Header da Tabela com Disciplinas */}
              <thead className="sticky top-0 bg-sky-100 text-sky-950 font-extrabold z-20 shadow-2xs">
                <tr>
                  <th className="py-2.5 px-3 border-r border-b border-sky-300 min-w-[220px] bg-sky-100 sticky left-0 z-30">
                    Código SIMADE / Nome do Aluno
                  </th>
                  <th className="py-2.5 px-2 border-r border-b border-sky-300 text-center w-12 bg-sky-100 sticky left-[220px] z-30">
                    Sit.
                  </th>

                  {displayDisciplinas.map((disc) => (
                    <th key={disc.id} colSpan={2} className="py-2 px-3 border-r border-b border-sky-300 text-center bg-sky-100/90">
                      <div className="font-extrabold text-sky-950 text-xs whitespace-nowrap">{disc.nome}</div>
                      <div className="text-[10px] font-medium text-sky-800 mt-0.5 flex items-center justify-center gap-1.5 flex-wrap">
                        <span>Prev: {disc.aulasPrevistas}</span>
                        <span>|</span>
                        <span className="flex items-center gap-1">
                          <span>Dadas: <strong className="font-bold">{disc.aulasDadas}</strong></span>
                          {disc.isOverridden && (
                            <span className="bg-amber-200 text-amber-900 text-[9px] font-black px-1.5 py-0.2 rounded-full border border-amber-400" title="Aulas dadas ajustadas manualmente pela Secretaria">
                              Ajuste Sec.
                            </span>
                          )}
                          {canEditAulasDadas ? (
                            <button
                              type="button"
                              onClick={() => {
                                const current = disc.aulasDadas;
                                const valStr = prompt(`Ajustar Aulas Dadas em ${disc.nome} (${selectedDivisao}):`, String(current));
                                if (valStr !== null) {
                                  const parsed = parseInt(valStr.trim(), 10);
                                  if (!isNaN(parsed) && parsed >= 0) {
                                    setAulasDadasOverrides((prev) => ({ ...prev, [disc.turmaDisciplinaId]: parsed }));
                                    setHasUnsavedChanges(true);
                                    onShowToast(`Aulas dadas de ${disc.nome} alteradas para ${parsed} (Ajuste da Secretaria)`, 'info');
                                  }
                                }
                              }}
                              className="p-0.5 text-sky-700 hover:text-sky-950 hover:bg-sky-200 rounded cursor-pointer transition-colors"
                              title="Editar Aulas Dadas (Exclusivo Secretaria/Direção)"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                          ) : (
                            <span title="Aulas dadas controladas pela Secretaria/Direção (Somente leitura para professores)">
                              <Lock className="w-2.5 h-2.5 text-slate-500 inline ml-0.5" />
                            </span>
                          )}
                        </span>
                      </div>
                    </th>
                  ))}
                </tr>

                {/* Sub-cabeçalho Nota / Falta */}
                <tr className="bg-sky-200/70 text-[10px] uppercase tracking-wider text-sky-950 border-b border-sky-300">
                  <th className="py-1 px-3 border-r border-sky-300 sticky left-0 z-30 bg-sky-200">Aluno</th>
                  <th className="py-1 px-2 border-r border-sky-300 text-center sticky left-[220px] z-30 bg-sky-200">Sit.</th>

                  {displayDisciplinas.map((disc) => (
                    <React.Fragment key={`${disc.id}-sub-edit`}>
                      <th className="py-1 px-2 border-r border-sky-300 text-center min-w-[100px]">Nota Total</th>
                      <th className="py-1 px-2 border-r border-sky-300 text-center min-w-[65px]">Falta Total</th>
                    </React.Fragment>
                  ))}
                </tr>
              </thead>

              {/* Corpo da Tabela com Inputs Editáveis */}
              <tbody className="divide-y divide-slate-200 bg-white">
                {displayStudents.length === 0 ? (
                  <tr>
                    <td colSpan={2 + displayDisciplinas.length * 2} className="py-8 text-center text-slate-500 font-medium">
                      Não há alunos cadastrados nesta turma.
                    </td>
                  </tr>
                ) : (
                  displayStudents.map((st: any) => (
                    <tr key={st.id} className="hover:bg-sky-50/50 transition-colors">
                      
                      {/* Sticky Aluno Info */}
                      <td className="py-2.5 px-3 border-r border-slate-200 font-bold text-slate-900 sticky left-0 bg-white z-10 whitespace-nowrap">
                        <div className="text-[11px] font-mono text-sky-800 font-bold">{st.codigo_simade || st.codigoSimade || 'SIMADE-N/A'}</div>
                        <div className="text-xs font-black text-slate-900">{st.nome_completo || st.nomeCompleto}</div>
                        <div className="text-[10px] text-slate-400 font-normal">INEP: {st.codigo_inep || st.codigoInep || 'N/A'}</div>
                      </td>

                      <td className="py-2.5 px-2 border-r border-slate-200 text-center sticky left-[220px] bg-white z-10 font-bold">
                        <span className="inline-block px-1.5 py-0.5 rounded text-[10px] bg-emerald-100 text-emerald-800 border border-emerald-300">
                          L
                        </span>
                      </td>

                      {/* Editable Cells per discipline */}
                      {displayDisciplinas.map((disc) => {
                        const notaVal = getRecordValue(st.id, disc.id, 'nota');
                        const faltaVal = getRecordValue(st.id, disc.id, 'falta');
                        const isSecretaria = isDefinedBySecretaria(st.id, disc.id, disc.turmaDisciplinaId);

                        return (
                          <React.Fragment key={`${st.id}-${disc.id}`}>
                            {/* Input Nota com Badge de Trava */}
                            <td className="py-2 px-2 border-r border-slate-200 text-center">
                              <div className="flex flex-col items-center justify-center space-y-1">
                                <input
                                  type="number"
                                  step="0.1"
                                  min="0"
                                  max={currentDivisaoInfo.notaMaxima}
                                  value={notaVal}
                                  onChange={(e) =>
                                    handleCellChange(st.id, disc.id, 'nota', e.target.value, disc.aulasDadas)
                                  }
                                  placeholder="—"
                                  className={`w-18 px-2 py-1 text-xs text-center border rounded-full font-mono font-extrabold focus:ring-2 focus:ring-sky-500 shadow-2xs ${
                                    isSecretaria
                                      ? 'bg-amber-50 border-amber-400 text-amber-950'
                                      : 'bg-white border-slate-300 text-slate-900'
                                  }`}
                                />
                                {isSecretaria && (
                                  <span
                                    title="Definido e bloqueado pela Secretaria"
                                    className="inline-flex items-center gap-0.5 px-1.5 py-0.2 text-[9px] font-black bg-amber-100 text-amber-900 border border-amber-300 rounded-full"
                                  >
                                    <Lock className="w-2.5 h-2.5 text-amber-800" />
                                    <span>Secretaria</span>
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* Input Falta */}
                            <td className="py-2 px-2 border-r border-slate-200 text-center">
                              <input
                                type="number"
                                step="1"
                                min="0"
                                max={disc.aulasDadas}
                                value={faltaVal}
                                onChange={(e) =>
                                  handleCellChange(st.id, disc.id, 'falta', e.target.value, disc.aulasDadas)
                                }
                                placeholder="—"
                                className="w-12 px-2 py-1 text-xs text-center border border-slate-300 rounded-full font-mono font-bold bg-white text-slate-800 focus:ring-2 focus:ring-sky-500 shadow-2xs"
                              />
                            </td>
                          </React.Fragment>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* BLOCO 4: Componente Optativo */}
      <div className="bg-white rounded-2xl shadow-xs border border-sky-200 p-5 space-y-3">
        <h2 className="text-xs font-extrabold text-sky-950 uppercase tracking-wider">
          Componente Curricular Optativo
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs items-center">
          <div>
            <select
              value={selectedOptativa}
              onChange={(e) => setSelectedOptativa(e.target.value)}
              className="w-full px-3 py-2 text-xs font-bold border border-slate-300 rounded-xl bg-white text-slate-800"
            >
              <option value="COMPONENTE OPTATIVO 1">COMPONENTE OPTATIVO 1 - Robótica Escolar</option>
              <option value="COMPONENTE OPTATIVO 2">COMPONENTE OPTATIVO 2 - Espanhol</option>
            </select>
          </div>

          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex items-center justify-around font-extrabold text-slate-800">
            <span>Nota Optativa: <strong className="text-sky-700 font-mono">85%</strong></span>
            <span>Frequência Optativa: <strong className="text-emerald-700 font-mono">94%</strong></span>
          </div>
        </div>
      </div>

      {/* Action Buttons Footer */}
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
          onClick={handleRequestSave}
          disabled={isSaving}
          className="px-8 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-full text-xs transition-all shadow-md flex items-center gap-2 cursor-pointer uppercase tracking-wider disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          <span>SALVAR AVALIAÇÃO E FREQUÊNCIA</span>
        </button>
      </div>

      {/* MODAL DE CONFIRMAÇÃO OBRIGATÓRIO DA SECRETARIA */}
      {isConfirmModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-sky-200 overflow-hidden space-y-0">
            
            {/* Modal Header */}
            <div className="p-5 bg-gradient-to-r from-amber-600 to-amber-700 text-white flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <ShieldAlert className="w-6 h-6 text-amber-200" />
                <h3 className="font-extrabold text-sm uppercase tracking-wide">
                  Confirmar Sobrescrita de Total
                </h3>
              </div>
              <button
                onClick={() => setIsConfirmModalOpen(false)}
                className="text-amber-200 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-6 space-y-4 text-xs text-slate-700">
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2">
                <p className="font-black text-amber-950 text-xs">
                  Atenção: Sobrescrita de notas calculadas pelo SIDED+
                </p>
                <p className="leading-relaxed">
                  O valor exibido originalmente nesta tela é calculado a partir das avaliações que o professor lançou no SIDED+.
                </p>
                <p className="font-bold text-amber-900 leading-relaxed">
                  Ao confirmar, o valor manual digitado pela Secretaria vai <strong>SUBSTITUIR</strong> a exibição do total calculado para o aluno nesta disciplina no <strong>{selectedDivisao}</strong>.
                </p>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
                <p className="font-extrabold text-slate-900 flex items-center gap-1.5">
                  <Lock className="w-4 h-4 text-amber-600" />
                  Efeito de Trava Granular ao Professor:
                </p>
                <p className="text-slate-600 leading-relaxed">
                  Esta combinação específica (<strong>Aluno + Disciplina + Trimestre</strong>) será marcada como <strong>BLOQUEADA</strong> no SIDED+. O professor não poderá lançar ou alterar avaliações para este aluno nesta disciplina neste trimestre.
                </p>
              </div>

              <p className="text-[11px] text-slate-500 italic text-center">
                Tem certeza que deseja aplicar e travar esta alteração?
              </p>
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-slate-100 border-t border-slate-200 flex items-center justify-end space-x-3">
              <button
                type="button"
                onClick={() => setIsConfirmModalOpen(false)}
                disabled={isSaving}
                className="px-5 py-2.5 text-xs font-bold text-slate-700 bg-white hover:bg-slate-200 border border-slate-300 rounded-full transition-all cursor-pointer"
              >
                Cancelar
              </button>

              <button
                type="button"
                onClick={executeSaveWithLock}
                disabled={isSaving}
                className="px-6 py-2.5 text-xs font-black text-white bg-amber-600 hover:bg-amber-700 rounded-full shadow-md transition-all flex items-center gap-2 cursor-pointer uppercase tracking-wider disabled:opacity-50"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Salvando...</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" />
                    <span>Confirmar e Sobrescrever</span>
                  </>
                )}
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
};

