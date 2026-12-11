import React, { useState, useEffect, useCallback } from 'react';
import { ArrowLeft, BookOpen, Layers, Info, Save, Loader2, Lock, ShieldAlert, X, ShieldCheck, AlertTriangle } from 'lucide-react';
import { Student, SiproUser } from '../../types/student';
import { Turma } from '../../types/avaliacao';
import {
  fetchAlunosDaTurmaGrid,
  fetchDisciplinasDaTurmaGrid,
  fetchParametroAcademico,
  fetchTotaisDaDivisao,
  fetchFaltasEAulasGrid,
  saveSiproTotaisSecretaria,
  DivisaoAcademica,
  ParametroAcademico,
  GridAluno,
  GridDisciplina,
  GridFaltaMap,
  GridAulasInfo,
  TotalLinha,
  SiproTotalSecretariaItem,
} from '../../lib/siproGridApi';
import { salvarFaltasSimplificadas } from '../../lib/registroAulasApi';
import { lancarNotaFinal } from '../../lib/notaFinalApi';
import { isSupabaseReady } from '../../lib/supabase';

interface LancarAvaliacaoProps {
  turma: Turma;
  student?: Student;
  currentUser?: SiproUser | null;
  onShowToast: (message: string, type?: 'success' | 'info' | 'warning') => void;
  onBack: () => void;
}

interface CelulaEdicao {
  nota: number | null;
  falta: number | null;
}

const cellKey = (alunoId: string, turmaDisciplinaId: string) => `${alunoId}_${turmaDisciplinaId}`;

export const LancarAvaliacao: React.FC<LancarAvaliacaoProps> = ({
  turma,
  student,
  currentUser,
  onShowToast,
  onBack,
}) => {
  // --- DIVISÕES VINDAS DO BANCO ---
  const [parametro, setParametro] = useState<ParametroAcademico | null>(null);
  const [divisoes, setDivisoes] = useState<DivisaoAcademica[]>([]);
  const [selectedDivisaoId, setSelectedDivisaoId] = useState<string>('');
  const [parametroError, setParametroError] = useState<string | null>(null);

  // --- DADOS REAIS (PostgREST) ---
  const [dbStudents, setDbStudents] = useState<GridAluno[]>([]);
  const [dbDisciplinas, setDbDisciplinas] = useState<GridDisciplina[]>([]);
  const [dbAulasInfo, setDbAulasInfo] = useState<GridAulasInfo>({ aulasDadasMap: {}, aulasPrevistasMap: {} });
  const [dbTotais, setDbTotais] = useState<Record<string, TotalLinha>>({});
  const [dbFaltas, setDbFaltas] = useState<GridFaltaMap>({});
  const [gridError, setGridError] = useState<string | null>(null);
  const [isLoadingGrid, setIsLoadingGrid] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [reloadToken, setReloadToken] = useState<number>(0);

  // Modal de confirmação
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState<boolean>(false);

  // Edições locais ainda não gravadas
  const [cells, setCells] = useState<Record<string, CelulaEdicao>>({});
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);

  // Permissão: somente Secretaria/Direção/Admin podem sobrescrever totais.
  const userRole = (currentUser?.role || '').toLowerCase();
  const podeEditarTotais =
    userRole.includes('secretaria') ||
    userRole.includes('diretor') ||
    userRole.includes('admin');

  const divisaoAtual = divisoes.find((d) => d.id === selectedDivisaoId) || null;

  // 1. Carrega o parâmetro pedagógico (divisões + valores) da turma.
  useEffect(() => {
    let active = true;
    async function loadParametro() {
      if (!isSupabaseReady()) {
        setParametroError('Supabase não está configurado.');
        return;
      }
      const res = await fetchParametroAcademico(turma.escolaId, turma.id);
      if (!active) return;
      if (res.error || !res.parametro) {
        setParametro(null);
        setDivisoes([]);
        setParametroError(res.error);
        return;
      }
      setParametro(res.parametro);
      setDivisoes(res.parametro.divisoes);
      setParametroError(null);
      setSelectedDivisaoId((prev) =>
        res.parametro!.divisoes.some((d) => d.id === prev) ? prev : res.parametro!.divisoes[0].id
      );
    }
    loadParametro();
    return () => { active = false; };
  }, [turma.id, turma.escolaId]);

  // 2. Carrega alunos, disciplinas, totais, faltas e aulas da divisão selecionada.
  useEffect(() => {
    let active = true;

    async function loadGridData() {
      if (!divisaoAtual || !isSupabaseReady()) return;
      setIsLoadingGrid(true);
      setGridError(null);

      const [resAlunos, resDisc] = await Promise.all([
        fetchAlunosDaTurmaGrid(turma.id, turma.escolaId),
        fetchDisciplinasDaTurmaGrid(turma.id),
      ]);

      if (!active) return;

      if (resAlunos.error) {
        setGridError(resAlunos.error);
        setIsLoadingGrid(false);
        return;
      }
      if (resDisc.error) {
        setGridError(resDisc.error);
        setIsLoadingGrid(false);
        return;
      }
      if (resDisc.data.length === 0) {
        setGridError(
          'A turma não possui disciplinas vinculadas em "turma_disciplinas". Sem esse vínculo não existe total por disciplina.'
        );
        setIsLoadingGrid(false);
        return;
      }

      const tdIds = resDisc.data.map((d) => d.turmaDisciplinaId);

      const [resTotais, resFaltas] = await Promise.all([
        fetchTotaisDaDivisao(tdIds, divisaoAtual),
        fetchFaltasEAulasGrid(tdIds, turma.id, divisaoAtual),
      ]);

      if (!active) return;

      if (resTotais.error) setGridError(resTotais.error);
      if (resFaltas.error) setGridError((prev) => prev ?? resFaltas.error);

      const totaisMap: Record<string, TotalLinha> = {};
      resTotais.data.forEach((row) => {
        const key = cellKey(row.alunoId, row.turmaDisciplinaId);
        const current = totaisMap[key];
        if (current?.atualizadoEm && row.atualizadoEm && current.atualizadoEm > row.atualizadoEm) return;
        totaisMap[key] = row;
      });

      const aulasInfo = resFaltas.aulasInfo;
      const faltasMap = resFaltas.faltasMap;

      const initialCells: Record<string, CelulaEdicao> = {};
      resAlunos.data.forEach((aluno) => {
        resDisc.data.forEach((disc) => {
          const key = cellKey(aluno.id, disc.turmaDisciplinaId);
          const aulasDadas = aulasInfo.aulasDadasMap[disc.turmaDisciplinaId] ?? 0;
          initialCells[key] = {
            nota: totaisMap[key]?.total ?? null,
            falta: aulasDadas > 0 ? faltasMap[key] ?? 0 : null,
          };
        });
      });

      setDbStudents(resAlunos.data);
      setDbDisciplinas(resDisc.data);
      setDbAulasInfo(aulasInfo);
      setDbTotais(totaisMap);
      setDbFaltas(faltasMap);
      setCells(initialCells);
      setHasUnsavedChanges(false);
      setIsLoadingGrid(false);
    }

    loadGridData();
    return () => { active = false; };
  }, [turma.id, turma.escolaId, divisaoAtual?.id, reloadToken]);

  const displayStudents = student ? dbStudents.filter((s) => s.id === student.id) : dbStudents;

  const getCell = (alunoId: string, tdId: string): CelulaEdicao =>
    cells[cellKey(alunoId, tdId)] ?? { nota: null, falta: null };

  const isDefinedBySecretaria = (alunoId: string, tdId: string) =>
    dbTotais[cellKey(alunoId, tdId)]?.origem === 'manual_secretaria';

  const handleCellChange = (
    alunoId: string,
    turmaDisciplinaId: string,
    field: 'nota' | 'falta',
    rawVal: string,
    aulasDadas: number
  ) => {
    if (!podeEditarTotais || !divisaoAtual) return;
    setHasUnsavedChanges(true);

    let parsedVal: number | null = null;
    if (rawVal.trim() !== '') {
      const parsed = parseFloat(rawVal.replace(',', '.'));
      if (!isNaN(parsed)) parsedVal = parsed;
    }

    if (parsedVal !== null) {
      if (field === 'nota') {
        if (parsedVal < 0) parsedVal = 0;
        // Limite da divisão vem de parametro_divisoes.valor_divisao.
        if (parsedVal > divisaoAtual.valorDivisao) parsedVal = divisaoAtual.valorDivisao;
      } else {
        parsedVal = Math.floor(parsedVal);
        if (parsedVal < 0) parsedVal = 0;
        if (aulasDadas > 0 && parsedVal > aulasDadas) parsedVal = aulasDadas;
      }
    }

    const key = cellKey(alunoId, turmaDisciplinaId);
    setCells((prev) => ({
      ...prev,
      [key]: { ...(prev[key] ?? { nota: null, falta: null }), [field]: parsedVal },
    }));
  };

  const handleRequestSave = () => {
    if (!podeEditarTotais) {
      onShowToast('Somente Secretaria, Direção ou Administração podem sobrescrever totais.', 'warning');
      return;
    }
    setIsConfirmModalOpen(true);
  };

  const executeSave = useCallback(async () => {
    if (!divisaoAtual) return;
    setIsSaving(true);

    const itensTotais: SiproTotalSecretariaItem[] = [];
    // Faltas por disciplina: gravadas em `chamadas` das aulas já existentes.
    const faltasPorDisciplina = new Map<string, Record<string, number>>();

    for (const aluno of displayStudents) {
      for (const disc of dbDisciplinas) {
        const key = cellKey(aluno.id, disc.turmaDisciplinaId);
        const cell = cells[key];
        if (!cell) continue;

        const totalAtual = dbTotais[key]?.total ?? null;
        const faltaAtual = dbFaltas[key] ?? 0;

        if (cell.nota !== null && cell.nota !== totalAtual) {
          itensTotais.push({
            alunoId: aluno.id,
            turmaId: turma.id,
            turmaDisciplinaId: disc.turmaDisciplinaId,
            disciplinaId: disc.id,
            divisaoId: divisaoAtual.id,
            divisaoNome: divisaoAtual.nome,
            divisaoOrdem: divisaoAtual.ordem,
            valorDivisao: divisaoAtual.valorDivisao,
            notaTotal: cell.nota,
            bloqueado: true,
            observacao: 'Total manual definido e travado pela Secretaria (SIPRO)',
          });
        }

        const aulasDadas = dbAulasInfo.aulasDadasMap[disc.turmaDisciplinaId] ?? 0;
        if (cell.falta !== null && aulasDadas > 0 && cell.falta !== faltaAtual) {
          const mapa = faltasPorDisciplina.get(disc.turmaDisciplinaId) ?? {};
          mapa[aluno.id] = cell.falta;
          faltasPorDisciplina.set(disc.turmaDisciplinaId, mapa);
        }
      }
    }

    const mensagens: string[] = [];
    let houveErro = false;

    if (itensTotais.length > 0) {
      const resTotais = await saveSiproTotaisSecretaria(itensTotais);
      if (resTotais.success) {
        mensagens.push(
          `${itensTotais.length} total(is) da divisão "${divisaoAtual.nome}" gravado(s) no banco (${resTotais.atualizados} atualizado(s), ${resTotais.criados} criado(s)).`
        );
      } else {
        houveErro = true;
        mensagens.push(`Falha ao gravar totais: ${resTotais.error}`);
      }
    }

    for (const [tdId, faltasPorAluno] of faltasPorDisciplina) {
      const resFaltas = await salvarFaltasSimplificadas({
        turmaDisciplinaId: tdId,
        divisao: divisaoAtual,
        alunos: displayStudents.map((a) => a.id),
        faltasPorAluno,
      });
      if (!resFaltas.success) {
        houveErro = true;
        mensagens.push(`Faltas: ${resFaltas.error}`);
      } else {
        mensagens.push(
          `Faltas gravadas para ${Object.keys(faltasPorAluno).length} aluno(s) em ${resFaltas.aulasDadas} aula(s) dada(s).`
        );
      }
    }

    if (itensTotais.length === 0 && faltasPorDisciplina.size === 0) {
      mensagens.push('Nenhuma alteração a gravar.');
    }

    setIsSaving(false);
    setIsConfirmModalOpen(false);
    setHasUnsavedChanges(false);

    if (houveErro) {
      onShowToast(mensagens.join(' | '), 'warning');
    } else {
      onShowToast(mensagens.join(' '), 'success');
    }

    setReloadToken((n) => n + 1);
  }, [divisaoAtual, displayStudents, dbDisciplinas, dbTotais, dbFaltas, dbAulasInfo, cells, turma.id, onShowToast]);

  /**
   * Confirma a NOTA FINAL da divisão no contrato do SIDED+:
   * avaliação "__NOTA_FINAL__" (tipo confirmar_nota) + `notas` +
   * `notas_confirmadas`. Usa os totais exibidos na tabela oficial.
   */
  const handleLancarNotaFinal = useCallback(async () => {
    if (!divisaoAtual) return;
    if (!podeEditarTotais) {
      onShowToast('Somente Secretaria, Direção ou Administração podem confirmar a nota final.', 'warning');
      return;
    }

    const itens = displayStudents.flatMap((aluno) =>
      dbDisciplinas.flatMap((disc) => {
        const key = cellKey(aluno.id, disc.turmaDisciplinaId);
        const total = cells[key]?.nota ?? dbTotais[key]?.total ?? null;
        if (total === null) return [];
        return [
          {
            alunoId: aluno.id,
            turmaDisciplinaId: disc.turmaDisciplinaId,
            disciplinaId: disc.id,
            professorId: disc.professorId ?? null,
            total,
          },
        ];
      })
    );

    if (itens.length === 0) {
      onShowToast('Nenhum total lançado nesta divisão para confirmar a nota final.', 'warning');
      return;
    }

    const confirmado = window.confirm(
      `Confirmar a NOTA FINAL de "${divisaoAtual.nome}" para ${itens.length} aluno(s)/disciplina(s)? ` +
        'Os totais exibidos serão gravados em notas e notas_confirmadas.'
    );
    if (!confirmado) return;

    setIsSaving(true);
    const res = await lancarNotaFinal({
      turmaId: turma.id,
      divisao: { id: divisaoAtual.id, ordem: divisaoAtual.ordem },
      itens,
    });
    setIsSaving(false);

    if (!res.success) {
      onShowToast(res.error || 'Falha ao lançar a NOTA FINAL.', 'warning');
      return;
    }

    onShowToast(
      `Nota final confirmada: ${res.notas} nota(s) e ${res.confirmadas} confirmação(ões) gravadas.`,
      'success'
    );
    setReloadToken((n) => n + 1);
  }, [
    divisaoAtual,
    podeEditarTotais,
    displayStudents,
    dbDisciplinas,
    cells,
    dbTotais,
    turma.id,
    onShowToast,
  ]);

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

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleLancarNotaFinal}
            disabled={isSaving || !podeEditarTotais || !!parametroError}
            className="px-5 py-2.5 bg-emerald-800 hover:bg-emerald-900 text-white font-extrabold rounded-full text-xs transition-all shadow-md flex items-center gap-2 cursor-pointer uppercase tracking-wider disabled:opacity-50"
          >
            <span>Lançar NOTA FINAL</span>
          </button>

          <button
            type="button"
            onClick={handleRequestSave}
            disabled={isSaving || !podeEditarTotais || !!parametroError}
            className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-full text-xs transition-all shadow-md flex items-center gap-2 cursor-pointer uppercase tracking-wider disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>Salvar Alterações</span>
          </button>
        </div>
      </div>

      {!podeEditarTotais && (
        <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-4 text-xs text-rose-950 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-black uppercase tracking-wider">Somente leitura para o seu perfil</p>
            <p className="font-semibold mt-0.5">
              O perfil "{currentUser?.role || 'não autenticado'}" não pode sobrescrever totais consolidados.
              A sobrescrita manual é restrita a Secretaria, Direção e Administração.
            </p>
          </div>
        </div>
      )}

      {/* Parâmetro pedagógico ausente/incompatível */}
      {parametroError && (
        <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-4 text-xs text-rose-950 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-black uppercase tracking-wider">Divisões acadêmicas não configuradas</p>
            <p className="font-semibold leading-relaxed">{parametroError}</p>
          </div>
        </div>
      )}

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
              {turma.nome}{turma.enderecoEscola ? ` — ${turma.enderecoEscola}` : ''}
            </span>
          </div>

          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Ano Administrativo</span>
            <span className="font-mono font-bold text-slate-800">{turma.anoAdministrativo || '—'}</span>
          </div>

          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Período Letivo</span>
            <span className="font-bold text-slate-800">{turma.periodoLetivo || '—'}</span>
          </div>

          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Tipo de Ensino</span>
            <span className="font-bold text-slate-800">{turma.tipoEnsino || '—'}</span>
          </div>

          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Nível de Ensino</span>
            <span className="font-bold text-slate-800">{turma.nivel || '—'}</span>
          </div>

          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Ano / Série / Etapa</span>
            <span className="font-bold text-slate-800">{turma.etapa || '—'}</span>
          </div>

          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Turno</span>
            <span className="font-bold text-slate-800">{turma.turno || '—'}</span>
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
              Selecione a Divisão para Definir o Total Manual:
            </label>
            <select
              value={selectedDivisaoId}
              onChange={(e) => setSelectedDivisaoId(e.target.value)}
              disabled={divisoes.length === 0}
              className="w-full px-4 py-2.5 text-xs font-bold border border-sky-300 rounded-xl bg-white text-sky-950 focus:ring-2 focus:ring-sky-500 shadow-2xs disabled:bg-slate-100"
            >
              {divisoes.length === 0 && <option value="">Sem divisões configuradas</option>}
              {divisoes.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nome}{d.recuperacaoFinal ? ' (recuperação)' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Card Informações da Divisão */}
          <div className="bg-sky-50 border border-sky-200 rounded-xl p-3.5 flex items-start space-x-3">
            <Info className="w-5 h-5 text-sky-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-extrabold text-sky-950 text-xs">Informações da Divisão</p>
              {divisaoAtual ? (
                <div className="text-xs font-bold text-sky-800 mt-0.5 space-y-0.5">
                  <p>
                    {divisaoAtual.nome} — {divisaoAtual.formulaCalculo || 'fórmula não informada'} — Nota máxima{' '}
                    {divisaoAtual.valorDivisao.toFixed(2)}
                  </p>
                  <p className="font-medium text-sky-700">
                    Vigência: {divisaoAtual.dataInicio || '—'} a {divisaoAtual.dataFim || '—'}
                  </p>
                </div>
              ) : (
                <p className="text-xs font-bold text-sky-800 mt-0.5">Nenhuma divisão ativa configurada</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* BANNER INFORMATIVO */}
      <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 text-xs text-amber-950 shadow-xs flex items-start space-x-3">
        <Lock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-black text-amber-950 uppercase tracking-wider">
            SIPRO — Regra de Lançamento e Trava Granular do Professor
          </p>
          <p className="font-semibold text-amber-900">
            • O SIPRO lança apenas o <strong>TOTAL da disciplina na divisão</strong> por aluno. Esse total é a
            soma dos componentes lançados no SIDED+ e <strong>não é a média anual nem a nota final</strong>.
          </p>
          <p className="font-semibold text-amber-900">
            • O valor exibido é o total consolidado do banco. Se você alterar e salvar, o total manual{' '}
            <strong>SUBSTITUIRÁ</strong> o total calculado e <strong>BLOQUEARÁ</strong> novos lançamentos do
            professor para aquele aluno, disciplina e divisão.
          </p>
          <p className="font-semibold text-amber-900">
            • Aulas dadas, aulas previstas, faltas e frequência são lidas de <code>aulas</code>,{' '}
            <code>chamadas</code> e <code>metas_aulas</code>. Não há valor padrão de aulas previstas.
          </p>
        </div>
      </div>

      {/* BLOCO 3: Grid de Lançamento Principal */}
      <div className="bg-white rounded-2xl shadow-xs border border-sky-200 overflow-hidden space-y-3">

        <div className="p-4 bg-sky-900 text-white flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider">
              Grid de Totais — {divisaoAtual?.nome ?? 'sem divisão'}
            </h3>
            <p className="text-[11px] text-sky-200">
              Edite os totais de nota (máx: {divisaoAtual ? divisaoAtual.valorDivisao.toFixed(2) : '—'}) e faltas por aluno e disciplina.
            </p>
          </div>
          {hasUnsavedChanges && (
            <span className="text-[11px] font-extrabold bg-amber-400 text-amber-950 px-3 py-1 rounded-full animate-pulse">
              Alterações pendentes — Clique em Salvar
            </span>
          )}
        </div>

        {gridError && (
          <div className="mx-4 mt-2 bg-rose-50 border border-rose-300 rounded-xl p-3 text-xs text-rose-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span className="font-semibold">{gridError}</span>
          </div>
        )}

        {isLoadingGrid ? (
          <div className="p-12 text-center flex flex-col items-center justify-center space-y-3">
            <Loader2 className="w-8 h-8 text-sky-600 animate-spin" />
            <p className="text-sm font-bold text-sky-900">Carregando totais consolidados e frequência...</p>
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

                  {dbDisciplinas.map((disc) => {
                    const previstas = dbAulasInfo.aulasPrevistasMap[disc.turmaDisciplinaId];
                    const dadas = dbAulasInfo.aulasDadasMap[disc.turmaDisciplinaId] ?? 0;
                    return (
                      <th key={disc.turmaDisciplinaId} colSpan={2} className="py-2 px-3 border-r border-b border-sky-300 text-center bg-sky-100/90">
                        <div className="font-extrabold text-sky-950 text-xs whitespace-nowrap">{disc.nome}</div>
                        <div className="text-[10px] font-medium text-sky-800 mt-0.5 flex items-center justify-center gap-1.5 flex-wrap">
                          <span title="Aulas previstas vêm de metas_aulas; sem configuração não há valor">
                            Prev: {previstas === null || previstas === undefined ? '—' : previstas}
                          </span>
                          <span>|</span>
                          <span>Dadas: <strong className="font-bold">{dadas}</strong></span>
                          <Lock className="w-2.5 h-2.5 text-slate-500" />
                        </div>
                      </th>
                    );
                  })}
                </tr>

                {/* Sub-cabeçalho Nota / Falta */}
                <tr className="bg-sky-200/70 text-[10px] uppercase tracking-wider text-sky-950 border-b border-sky-300">
                  <th className="py-1 px-3 border-r border-sky-300 sticky left-0 z-30 bg-sky-200">Aluno</th>
                  <th className="py-1 px-2 border-r border-sky-300 text-center sticky left-[220px] z-30 bg-sky-200">Sit.</th>

                  {dbDisciplinas.map((disc) => (
                    <React.Fragment key={`${disc.turmaDisciplinaId}-sub-edit`}>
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
                    <td colSpan={2 + dbDisciplinas.length * 2} className="py-8 text-center text-slate-500 font-medium">
                      Não há alunos enturmados nesta turma.
                    </td>
                  </tr>
                ) : (
                  displayStudents.map((st) => (
                    <tr key={st.id} className="hover:bg-sky-50/50 transition-colors">

                      {/* Sticky Aluno Info */}
                      <td className="py-2.5 px-3 border-r border-slate-200 font-bold text-slate-900 sticky left-0 bg-white z-10 whitespace-nowrap">
                        <div className="text-[11px] font-mono text-sky-800 font-bold">{st.codigo_simade || 'SIMADE-N/A'}</div>
                        <div className="text-xs font-black text-slate-900">{st.nome_completo}</div>
                        <div className="text-[10px] text-slate-400 font-normal">INEP: {st.codigo_inep || 'N/A'}</div>
                      </td>

                      <td className="py-2.5 px-2 border-r border-slate-200 text-center sticky left-[220px] bg-white z-10 font-bold">
                        <span className="inline-block px-1.5 py-0.5 rounded text-[10px] bg-emerald-100 text-emerald-800 border border-emerald-300">
                          L
                        </span>
                      </td>

                      {/* Editable Cells per discipline */}
                      {dbDisciplinas.map((disc) => {
                        const cell = getCell(st.id, disc.turmaDisciplinaId);
                        const dadas = dbAulasInfo.aulasDadasMap[disc.turmaDisciplinaId] ?? 0;
                        const isSecretaria = isDefinedBySecretaria(st.id, disc.turmaDisciplinaId);

                        return (
                          <React.Fragment key={`${st.id}-${disc.turmaDisciplinaId}`}>
                            {/* Input Nota com Badge de Origem */}
                            <td className="py-2 px-2 border-r border-slate-200 text-center">
                              <div className="flex flex-col items-center justify-center space-y-1">
                                <input
                                  type="number"
                                  step="0.1"
                                  min="0"
                                  max={divisaoAtual?.valorDivisao ?? undefined}
                                  value={cell.nota === null ? '' : String(cell.nota)}
                                  disabled={!podeEditarTotais}
                                  onChange={(e) =>
                                    handleCellChange(st.id, disc.turmaDisciplinaId, 'nota', e.target.value, dadas)
                                  }
                                  placeholder="—"
                                  className={`w-18 px-2 py-1 text-xs text-center border rounded-full font-mono font-extrabold focus:ring-2 focus:ring-sky-500 shadow-2xs disabled:bg-slate-100 ${
                                    isSecretaria
                                      ? 'bg-amber-50 border-amber-400 text-amber-950'
                                      : 'bg-white border-slate-300 text-slate-900'
                                  }`}
                                />
                                {isSecretaria && (
                                  <span
                                    title="Total definido e bloqueado manualmente"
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
                                max={dadas > 0 ? dadas : undefined}
                                value={cell.falta === null ? '' : String(cell.falta)}
                                disabled={!podeEditarTotais || dadas === 0}
                                onChange={(e) =>
                                  handleCellChange(st.id, disc.turmaDisciplinaId, 'falta', e.target.value, dadas)
                                }
                                placeholder="—"
                                className="w-12 px-2 py-1 text-xs text-center border border-slate-300 rounded-full font-mono font-bold bg-white text-slate-800 focus:ring-2 focus:ring-sky-500 shadow-2xs disabled:bg-slate-100"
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
          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-slate-600 font-semibold">
            O contrato atual não possui tabela de componente optativo. Nenhum valor é exibido para não
            apresentar dado fictício.
          </div>

          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex items-center justify-around font-extrabold text-slate-800">
            <span>Nota Optativa: <strong className="text-slate-500 font-mono">—</strong></span>
            <span>Frequência Optativa: <strong className="text-slate-500 font-mono">—</strong></span>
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
          disabled={isSaving || !podeEditarTotais || !!parametroError}
          className="px-8 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-full text-xs transition-all shadow-md flex items-center gap-2 cursor-pointer uppercase tracking-wider disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          <span>SALVAR AVALIAÇÃO E FREQUÊNCIA</span>
        </button>
      </div>

      {/* MODAL DE CONFIRMAÇÃO */}
      {isConfirmModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-sky-200 overflow-hidden space-y-0">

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

            <div className="p-6 space-y-4 text-xs text-slate-700">
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2">
                <p className="font-black text-amber-950 text-xs">
                  Atenção: sobrescrita do total consolidado
                </p>
                <p className="leading-relaxed">
                  O valor exibido originalmente é o total da divisão gravado em{' '}
                  <code className="font-mono">totais_disciplina_trimestre</code> (soma dos componentes
                  lançados no SIDED+), não a média anual.
                </p>
                <p className="font-bold text-amber-900 leading-relaxed">
                  Ao confirmar, o valor manual vai <strong>SUBSTITUIR</strong> o total do aluno nesta
                  disciplina em <strong>{divisaoAtual?.nome}</strong>.
                </p>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
                <p className="font-extrabold text-slate-900 flex items-center gap-1.5">
                  <Lock className="w-4 h-4 text-amber-600" />
                  Efeito de trava granular:
                </p>
                <p className="text-slate-600 leading-relaxed">
                  A combinação <strong>Aluno + Disciplina + Divisão</strong> será marcada como{' '}
                  <strong>BLOQUEADA</strong> (<code className="font-mono">bloqueado_secretaria = true</code>).
                </p>
                <p className="text-slate-600 leading-relaxed flex items-start gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    Registros existentes são atualizados (nunca apagados) e não há criação de linhas
                    duplicadas para o mesmo aluno/disciplina/divisão.
                  </span>
                </p>
              </div>

              <p className="text-[11px] text-slate-500 italic text-center">
                Tem certeza que deseja aplicar e travar esta alteração?
              </p>
            </div>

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
                onClick={executeSave}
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
