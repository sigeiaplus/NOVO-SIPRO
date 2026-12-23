import React, { useState, useEffect, useCallback } from 'react';
import { ArrowLeft, BookOpen, Layers, Info, Save, Loader2, Lock, ShieldAlert, X, ShieldCheck, AlertTriangle, Plus, Check } from 'lucide-react';
import { Student, SiproUser } from '../../types/student';
import { Disciplina, Turma } from '../../types/avaliacao';
import {
  fetchAlunosDaTurmaGrid,
  fetchDisciplinasDaTurmaGrid,
  fetchParametroAcademico,
  fetchTotaisDaDivisao,
  fetchFaltasEAulasGrid,
  DivisaoAcademica,
  ParametroAcademico,
  GridAluno,
  GridDisciplina,
  GridFaltaMap,
  GridAulasInfo,
  TotalLinha,
  divisaoEstaFechada,
} from '../../lib/siproGridApi';
import { fetchFechamentosAtivos } from '../../lib/fechamentoDivisaoApi';
import { salvarFaltasSimplificadas } from '../../lib/registroAulasApi';
import {
  excluirRecuperacaoFinalPorAlteracaoDeNota,
  fetchContextoRecuperacaoFinal,
  registrarRecuperacaoFinalSecretaria,
  type Recuperacao,
} from '../../lib/recuperacoesApi';
import { getSupabaseClient, isSupabaseReady } from '../../lib/supabase';
import { enterParaBaixo } from '../../lib/enterParaBaixo';
import { alunoMatriculaEncerrada, rotuloD, classeRotuloD, notaAbaixoMedia, faltaAcimaLimite } from '../../lib/resultadosApi';
import { useDirty } from '../../hooks/useDirty';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';
import { CardMensagem } from '../ui/ToastPadrao';
import { EditorJustificativa, textoPuroJustificativa } from '../ui/EditorJustificativa';
import { formatDateToDisplay } from '../../utils/codeAndDateUtils';

interface LancarAvaliacaoProps {
  turma: Turma;
  student?: Student;
  disciplinaSelecionada?: Disciplina;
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
  disciplinaSelecionada,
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
  const [dbAulasInfo, setDbAulasInfo] = useState<GridAulasInfo>({ aulasDadasMap: {}, aulasPrevistasMap: {}, aulasPendentesMap: {} });
  const [dbTotais, setDbTotais] = useState<Record<string, TotalLinha>>({});
  const [dbFaltas, setDbFaltas] = useState<GridFaltaMap>({});
  const [disciplinasFechadas, setDisciplinasFechadas] = useState<Record<string, string | null>>({});
  const [gridError, setGridError] = useState<string | null>(null);
  const [isLoadingGrid, setIsLoadingGrid] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [reloadToken, setReloadToken] = useState<number>(0);

  // Modal de confirmação
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState<boolean>(false);

  // Edições locais ainda não gravadas
  const [cells, setCells] = useState<Record<string, CelulaEdicao>>({});
  // Linha de base do botão salvar: o que veio do banco. Sem diferença,
  // salvar fica inabilitado; desfazer a alteração inabilita de novo.
  const [cellsIniciais, setCellsIniciais] = useState<Record<string, CelulaEdicao>>({});
  const [justificativasIniciais, setJustificativasIniciais] = useState<Record<string, string>>({});

  // Recuperação final (divisão com recuperacao_final=true): a secretaria
  // também lança a nota, pelas mesmas regras do SIDEGE. Nas demais
  // divisões a nota continua somente leitura.
  const [dbNotasIniciais, setDbNotasIniciais] = useState<Record<string, number | null>>({});
  const [dbRecuperacoes, setDbRecuperacoes] = useState<Record<string, Recuperacao>>({});
  const [dbSomaOriginal, setDbSomaOriginal] = useState<Record<string, number>>({});
  const [mediaMinimaAnual, setMediaMinimaAnual] = useState<number | null>(null);
  const [justificativas, setJustificativas] = useState<Record<string, string>>({});
  // Inclusão manual na recuperação final (fluxo SIDEGE): aluno fora da
  // elegibilidade só entra selecionando abaixo, com justificativa.
  const [incluidosRec, setIncluidosRec] = useState<string[]>([]);
  const [alunoIncluirRec, setAlunoIncluirRec] = useState<string>('');
  const [justificativaInclusao, setJustificativaInclusao] = useState<string>('');
  // Card de inclusão: botão Incluir -> disciplina -> alunos e nota total
  // -> clica no aluno -> seleção -> confirma (com justificativa).
  const [incluirAberto, setIncluirAberto] = useState<boolean>(false);
  const [discIncluirRec, setDiscIncluirRec] = useState<string>('');
  // Incluídos por aluno+disciplina (chave aluno_td), além da lista por aluno.
  const [incluidosRecCelula, setIncluidosRecCelula] = useState<string[]>([]);

  // Permissão: somente Secretaria/Direção/Admin podem editar frequência e,
  // na divisão de recuperação final, a nota da recuperação.
  const userRole = (currentUser?.role || '').toLowerCase();
  const podeEditarTotais =
    userRole.includes('secretaria') ||
    userRole.includes('diretor') ||
    userRole.includes('admin');

  const divisaoAtual = divisoes.find((d) => d.id === selectedDivisaoId) || null;
  const ehRecuperacaoFinal = divisaoAtual?.recuperacaoFinal === true;
  const podeEditarNotaRecuperacao = podeEditarTotais && ehRecuperacaoFinal;
  const { dirty: hasUnsavedChanges } = useDirty(
    { cells, justificativas },
    { cells: cellsIniciais, justificativas: justificativasIniciais }
  );
  // Teto da nota da recuperação: soma dos valores das divisões normais
  // (escala anual); sem elas, o valor da própria divisão.
  const somaMaximaAnual = divisoes
    .filter((d) => !d.recuperacaoFinal)
    .reduce((acc, d) => acc + d.valorDivisao, 0);
  const notaMaximaRecuperacao =
    somaMaximaAnual > 0 ? somaMaximaAnual : divisaoAtual?.valorDivisao ?? 100;
  // Elegível automática: nota anual oficial abaixo da média anual
  // configurada. Fora disso é inclusão manual, com justificativa.
  const precisaJustificativa = (alunoId: string, tdId: string) => {
    if (!ehRecuperacaoFinal) return false;
    const soma = dbSomaOriginal[cellKey(alunoId, tdId)];
    return !(soma !== undefined && mediaMinimaAnual !== null && soma < mediaMinimaAnual);
  };
  // Recuperação naquela disciplina: abaixo da média, frequência estourada,
  // já registrada ou incluído manualmente. Sem isso, sem campo de
  // justificativa e nota bloqueada naquela disciplina.
  const temRecuperacaoNaDisciplina = (alunoId: string, tdId: string) => {
    if (!ehRecuperacaoFinal) return true;
    const key = cellKey(alunoId, tdId);
    if (dbRecuperacoes[key] || incluidosRecCelula.includes(key)) return true;
    const soma = dbSomaOriginal[key];
    if (soma !== undefined && mediaMinimaAnual !== null && soma < mediaMinimaAnual) return true;
    const dadas = dbAulasInfo.aulasDadasMap[tdId] ?? 0;
    return faltaAcimaLimite(cells[key]?.falta ?? dbFaltas[key], dadas);
  };
  // Fechamento é registro administrativo: não bloqueia a edição de notas/faltas.
  const divisaoFechada = divisaoAtual ? divisaoEstaFechada(divisaoAtual) : false;
  const disciplinaFechada = (tdId: string) =>
    divisaoFechada || Object.prototype.hasOwnProperty.call(disciplinasFechadas, tdId);

  // 1. Carrega o parâmetro pedagógico (divisões + valores) da turma.
  useEffect(() => {
    let active = true;
    async function loadParametro() {
      if (!isSupabaseReady()) {
        setParametroError('Sistema indisponível no momento. Tente novamente.');
        setIsLoadingGrid(false);
        return;
      }
      const res = await fetchParametroAcademico(turma.escolaId, turma.id);
      if (!active) return;
      if (res.error || !res.parametro) {
        setParametro(null);
        setDivisoes([]);
        setParametroError(res.error);
        setIsLoadingGrid(false);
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
          'A turma ainda não possui disciplinas vinculadas. Sem esse vínculo não existe total por disciplina.'
        );
        setIsLoadingGrid(false);
        return;
      }

      const tdIds = resDisc.data.map((d) => d.turmaDisciplinaId);

      const [resTotais, resFaltas, resFech, resRecFinal] = await Promise.all([
        fetchTotaisDaDivisao(tdIds, divisaoAtual),
        fetchFaltasEAulasGrid(tdIds, turma.id, divisaoAtual),
        fetchFechamentosAtivos(tdIds, [divisaoAtual.ordem]),
        divisaoAtual.recuperacaoFinal
          ? fetchContextoRecuperacaoFinal({
              turmaDisciplinaIds: tdIds,
              divisaoFinalId: divisaoAtual.id,
              ordemFinal: divisaoAtual.ordem,
              parametroId: divisaoAtual.parametroId,
            })
          : Promise.resolve(null),
      ]);

      if (!active) return;

      if (resTotais.error) setGridError(resTotais.error);
      if (resFaltas.error) setGridError((prev) => prev ?? resFaltas.error);
      if (resFech.error) setGridError((prev) => prev ?? resFech.error);
      if (resRecFinal?.error) setGridError((prev) => prev ?? resRecFinal.error);
      const fechMap: Record<string, string | null> = {};
      resFech.data.forEach((r) => {
        fechMap[r.turma_disciplina_id] = r.fechado_em;
      });
      setDisciplinasFechadas(fechMap);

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
      const notasIniciais: Record<string, number | null> = {};
      resAlunos.data.forEach((aluno) => {
        resDisc.data.forEach((disc) => {
          const key = cellKey(aluno.id, disc.turmaDisciplinaId);
          const aulasDadas = aulasInfo.aulasDadasMap[disc.turmaDisciplinaId] ?? 0;
          // Na recuperação final o campo é a nota da recuperação já
          // registrada (não a nota considerada); sem registro, mostra o
          // total oficial existente, se houver.
          const notaInicial = divisaoAtual.recuperacaoFinal
            ? resRecFinal?.registros[key]?.notaRecuperacao ?? totaisMap[key]?.total ?? null
            : totaisMap[key]?.total ?? null;
          notasIniciais[key] = notaInicial;
          initialCells[key] = {
            nota: notaInicial,
            falta: aulasDadas > 0 ? faltasMap[key] ?? 0 : null,
          };
        });
      });

      setDbNotasIniciais(notasIniciais);
      setDbRecuperacoes(resRecFinal?.registros ?? {});
      setDbSomaOriginal(resRecFinal?.somaOriginal ?? {});
      setMediaMinimaAnual(resRecFinal?.mediaMinimaAnual ?? null);
      const justIniciais: Record<string, string> = {};
      Object.entries(resRecFinal?.registros ?? {}).forEach(([key, rec]) => {
        if (rec.justificativa) justIniciais[key] = rec.justificativa;
      });
      setJustificativas(justIniciais);
      setJustificativasIniciais(justIniciais);
      setDbStudents(resAlunos.data);
      setDbDisciplinas(resDisc.data);
      setDbAulasInfo(aulasInfo);
      setDbTotais(totaisMap);
      setDbFaltas(faltasMap);
      setCells(initialCells);
      setCellsIniciais(initialCells);
      setIsLoadingGrid(false);
    }

    loadGridData();
    return () => { active = false; };
  }, [turma.id, turma.escolaId, divisaoAtual?.id, reloadToken]);

  const displayStudents = student ? dbStudents.filter((s) => s.id === student.id) : dbStudents;
  // Recuperação final (fluxo SIDEGE): a planilha mostra só quem está
  // abaixo da média anual ou da frequência, quem já tem recuperação
  // registrada e quem foi incluído manualmente com justificativa.
  const disciplinasVisiveisRec = disciplinaSelecionada ? dbDisciplinas.filter((d) => d.nome === disciplinaSelecionada.nome) : dbDisciplinas;
  const elegivelRecuperacao = (alunoId: string) =>
    disciplinasVisiveisRec.some((disc) => {
      const key = cellKey(alunoId, disc.turmaDisciplinaId);
      if (dbRecuperacoes[key]) return true;
      const soma = dbSomaOriginal[key];
      if (soma !== undefined && mediaMinimaAnual !== null && soma < mediaMinimaAnual) return true;
      const dadas = dbAulasInfo.aulasDadasMap[disc.turmaDisciplinaId] ?? 0;
      const falta = cells[key]?.falta ?? dbFaltas[key];
      return faltaAcimaLimite(falta, dadas);
    });
  const alunosPlanilha = ehRecuperacaoFinal
    ? displayStudents.filter((st) => elegivelRecuperacao(st.id) || incluidosRec.includes(st.id))
    : displayStudents;
  const alunosParaIncluirRec = ehRecuperacaoFinal
    ? displayStudents.filter((st) => !alunoMatriculaEncerrada(st) && disciplinasVisiveisRec.some((d) => !temRecuperacaoNaDisciplina(st.id, d.turmaDisciplinaId)))
    : [];
  const normNome = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const disciplinasVisiveis = disciplinaSelecionada
    ? dbDisciplinas.filter((d) => d.id === disciplinaSelecionada.id || d.turmaDisciplinaId === disciplinaSelecionada.id || normNome(d.nome) === normNome(disciplinaSelecionada.nome))
    : dbDisciplinas;
  const disciplinaIncluir = disciplinasVisiveis.find((d) => d.turmaDisciplinaId === discIncluirRec) || null;
  const alunosCardIncluir = disciplinaIncluir
    ? displayStudents.filter((st) => !alunoMatriculaEncerrada(st) && !temRecuperacaoNaDisciplina(st.id, disciplinaIncluir.turmaDisciplinaId))
    : [];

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
    // Mini tela edita nota e falta. Na recuperação final valem as regras
    // dela; na divisão comum, alterar nota existente exclui a recuperação
    // final registrada ao salvar (aviso na confirmação e no resultado).

    let parsedVal: number | null = null;
    if (rawVal.trim() !== '') {
      const parsed = parseFloat(rawVal.replace(',', '.'));
      if (!isNaN(parsed)) parsedVal = parsed;
    }

    if (parsedVal !== null && field === 'falta') {
      parsedVal = Math.floor(parsedVal);
      if (parsedVal < 0) parsedVal = 0;
      if (aulasDadas > 0 && parsedVal > aulasDadas) parsedVal = aulasDadas;
    }
    if (parsedVal !== null && field === 'nota') {
      const teto = ehRecuperacaoFinal ? notaMaximaRecuperacao : divisaoAtual.valorDivisao;
      if (parsedVal < 0) parsedVal = 0;
      if (teto > 0 && parsedVal > teto) parsedVal = teto;
    }

    const key = cellKey(alunoId, turmaDisciplinaId);
    setCells((prev) => ({
      ...prev,
      [key]: { ...(prev[key] ?? { nota: null, falta: null }), [field]: parsedVal },
    }));
  };

  // Notas da recuperação final alteradas na tela (ainda não gravadas).
  const notasRecuperacaoAlteradas = () => {
    if (!podeEditarNotaRecuperacao) return [];
    const alteradas: { alunoId: string; alunoNome: string; disc: GridDisciplina; nota: number | null }[] = [];
    for (const aluno of displayStudents) {
      if (alunoMatriculaEncerrada(aluno)) continue;
      for (const disc of dbDisciplinas) {
        const key = cellKey(aluno.id, disc.turmaDisciplinaId);
        const nota = cells[key]?.nota ?? null;
        if (nota !== (dbNotasIniciais[key] ?? null)) {
          alteradas.push({ alunoId: aluno.id, alunoNome: aluno.nome_completo, disc, nota });
        }
      }
    }
    return alteradas;
  };

  const notasDivisaoAlteradas = () => {
    if (ehRecuperacaoFinal || !podeEditarTotais) return [];
    const alteradas: { alunoId: string; alunoNome: string; disc: GridDisciplina; nota: number | null; anterior: number | null }[] = [];
    for (const aluno of displayStudents) {
      if (alunoMatriculaEncerrada(aluno)) continue;
      for (const disc of dbDisciplinas) {
        const key = cellKey(aluno.id, disc.turmaDisciplinaId);
        const nota = cells[key]?.nota ?? null;
        const anterior = dbNotasIniciais[key] ?? null;
        if (nota !== anterior) alteradas.push({ alunoId: aluno.id, alunoNome: aluno.nome_completo, disc, nota, anterior });
      }
    }
    return alteradas;
  };

  const handleRequestSave = () => {
    if (!podeEditarTotais) {
      onShowToast('Somente Secretaria, Direção ou Administração podem editar a frequência.', 'warning');
      return;
    }
    for (const item of notasRecuperacaoAlteradas()) {
      if (item.nota === null) {
        onShowToast(
          `Apagar a nota da recuperação de ${item.alunoNome} (${item.disc.nome}) não é permitido nesta tela. Informe a nova nota ou volte ao valor anterior.`,
          'warning'
        );
        return;
      }
      if (precisaJustificativa(item.alunoId, item.disc.turmaDisciplinaId)) {
        const key = cellKey(item.alunoId, item.disc.turmaDisciplinaId);
        const justificativa =
          textoPuroJustificativa(justificativas[key] || '') || textoPuroJustificativa(dbRecuperacoes[key]?.justificativa || '');
        if (justificativa.length < 5) {
          onShowToast(
            `${item.alunoNome} (${item.disc.nome}) não está abaixo da média anual configurada: a inclusão é manual e exige justificativa (mínimo 5 caracteres) no campo abaixo da nota.`,
            'warning'
          );
          return;
        }
      }
    }
    setIsConfirmModalOpen(true);
  };

  const executeSave = useCallback(async () => {
    if (!divisaoAtual) return;
    setIsSaving(true);

    // O SIREDE grava frequência (chamadas) e, somente na divisão de
    // recuperação final, a nota da recuperação pela Edge Function
    // registrar-recuperacao-final (mesmas regras do SIDEGE).
    const faltasPorDisciplina = new Map<string, Record<string, number>>();

    for (const aluno of displayStudents) {
      if (alunoMatriculaEncerrada(aluno)) continue;
      for (const disc of dbDisciplinas) {
        const key = cellKey(aluno.id, disc.turmaDisciplinaId);
        const cell = cells[key];
        if (!cell) continue;
        const faltaAtual = dbFaltas[key] ?? 0;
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

    // Recuperação final: um aluno por vez; falha num não para os seguintes.
    const alteradas = notasRecuperacaoAlteradas();
    let recuperacoesGravadas = 0;
    const falhasRecuperacao: string[] = [];
    for (const item of alteradas) {
      if (item.nota === null) continue;
      const key = cellKey(item.alunoId, item.disc.turmaDisciplinaId);
      const manual = precisaJustificativa(item.alunoId, item.disc.turmaDisciplinaId);
      const justificativa =
        (justificativas[key] || dbRecuperacoes[key]?.justificativa || null);
      const res = await registrarRecuperacaoFinalSecretaria({
        alunoId: item.alunoId,
        turmaId: turma.id,
        turmaDisciplinaId: item.disc.turmaDisciplinaId,
        disciplinaNome: item.disc.nome,
        professorId: item.disc.professorId,
        divisaoFinalId: divisaoAtual.id,
        ordemFinal: divisaoAtual.ordem,
        valorDivisao: notaMaximaRecuperacao,
        notaRecuperacao: item.nota,
        origem: manual ? 'manual' : 'automatica',
        justificativa,
      });
      if (res.error) {
        falhasRecuperacao.push(`${item.alunoNome} (${item.disc.nome}): ${res.error}`);
      } else {
        recuperacoesGravadas += 1;
      }
    }
    if (recuperacoesGravadas > 0) {
      mensagens.push(
        `Recuperação final gravada para ${recuperacoesGravadas} aluno(s)/disciplina(s), com a maior nota valendo e a nota original preservada.`
      );
    }
    if (falhasRecuperacao.length > 0) {
      houveErro = true;
      mensagens.push(`Recuperação final não gravada para: ${falhasRecuperacao.join(' | ')}`);
    }

    // Nota da divisão comum alterada na mini tela: grava a oficial e, se
    // já havia nota, exclui automaticamente a recuperação final registrada.
    const notasDivisao = notasDivisaoAlteradas();
    let notasGravadas = 0;
    let recuperacoesExcluidas = 0;
    for (const item of notasDivisao) {
      const client = getSupabaseClient();
      if (!client || item.nota === null) {
        houveErro = true;
        mensagens.push(`Nota de ${item.alunoNome} (${item.disc.nome}) não gravada: informe a nota ou volte ao valor anterior.`);
        continue;
      }
      const key = cellKey(item.alunoId, item.disc.turmaDisciplinaId);
      const existente = dbTotais[key];
      const { error } = existente?.id
        ? await client.from('notas_confirmadas').update({ nota_final: item.nota }).eq('id', existente.id)
        : await client.from('notas_confirmadas').insert({
            aluno_id: item.alunoId,
            turma_disciplina_id: item.disc.turmaDisciplinaId,
            divisao_id: divisaoAtual.id,
            trimestre: divisaoAtual.ordem,
            nota_final: item.nota,
          });
      if (error) {
        houveErro = true;
        mensagens.push(`Nota de ${item.alunoNome} (${item.disc.nome}) não gravada. Tente novamente.`);
        continue;
      }
      notasGravadas += 1;
      const exclusao = await excluirRecuperacaoFinalPorAlteracaoDeNota({
        alunoId: item.alunoId,
        turmaDisciplinaId: item.disc.turmaDisciplinaId,
        divisaoId: divisaoAtual.id,
        notaAnterior: item.anterior,
        notaNova: item.nota,
      });
      if (exclusao.error) {
        houveErro = true;
        mensagens.push(exclusao.error);
      } else if (exclusao.excluida) {
        recuperacoesExcluidas += exclusao.quantidade || 1;
      }
    }
    if (notasGravadas > 0) mensagens.push(`Nota gravada para ${notasGravadas} aluno(s)/disciplina(s) nesta divisão.`);
    if (recuperacoesExcluidas > 0) {
      mensagens.push(`Registro de recuperação final excluído automaticamente para ${recuperacoesExcluidas} aluno(s)/disciplina(s), porque a nota da divisão foi alterada.`);
    }

    if (faltasPorDisciplina.size === 0 && alteradas.length === 0 && notasDivisao.length === 0) {
      mensagens.push(
        ehRecuperacaoFinal
          ? 'Nenhuma alteração de frequência ou de nota da recuperação a gravar.'
          : 'Nenhuma alteração de nota ou frequência a gravar.'
      );
    }

    setIsSaving(false);
    setIsConfirmModalOpen(false);

    if (houveErro) {
      onShowToast(mensagens.join(' | '), 'warning');
    } else {
      onShowToast(mensagens.join(' '), 'success');
    }

    // Erro: não recarrega, para não apagar o que foi digitado; o botão
    // continua habilitado (dirty) para tentar salvar de novo.
    if (!houveErro) setReloadToken((n) => n + 1);
  }, [divisaoAtual, displayStudents, dbDisciplinas, dbFaltas, dbAulasInfo, cells, onShowToast, turma.id, dbNotasIniciais, dbRecuperacoes, dbSomaOriginal, mediaMinimaAnual, justificativas, ehRecuperacaoFinal, podeEditarNotaRecuperacao, podeEditarTotais, notaMaximaRecuperacao, dbTotais]);


  return (
    <div className="space-y-6">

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
            <span>Lançar Avaliação/Frequência (SIREDE)</span>
            <span className="text-xs font-extrabold bg-emerald-100 text-emerald-900 border border-emerald-300 px-2.5 py-0.5 rounded-full uppercase">
              {ehRecuperacaoFinal ? 'Recuperação Final + Frequência (SIREDE)' : 'Frequência (SIREDE)'}
            </span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">

          <button
            type="button"
            onClick={handleRequestSave}
            disabled={isSaving || !podeEditarTotais || !!parametroError || !hasUnsavedChanges}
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
              O perfil "{currentUser?.role || 'não autenticado'}" não pode editar a frequência nem a
              nota da recuperação final. A edição é restrita a Secretaria, Direção e Administração.
            </p>
          </div>
        </div>
      )}

      {/* Fechamento é registro administrativo: a edição continua liberada */}
      {divisaoAtual && (divisaoFechada || Object.keys(disciplinasFechadas).length > 0) && (
        <div className="bg-sky-50 border-2 border-sky-300 rounded-2xl p-4 text-xs text-sky-950 flex items-start gap-3">
          <Lock className="w-5 h-5 text-sky-700 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-black uppercase tracking-wider">Divisão fechada (registro administrativo)</p>
            <p className="font-semibold">
              {divisaoFechada
                ? `A divisão "${divisaoAtual.nome}" está com situação "${divisaoAtual.situacao || 'não ativa'}".`
                : 'Há disciplinas com fechamento registrado nesta divisão.'}
              {' '}O fechamento não bloqueia a edição: notas e faltas podem ser registradas normalmente.
            </p>
            {!divisaoFechada && (
              <p className="font-bold text-sky-900">
                Disciplinas fechadas:{' '}
                {dbDisciplinas
                  .filter((d) => disciplinaFechada(d.turmaDisciplinaId))
                  .map((d) => d.nome)
                  .join(', ')}
              </p>
            )}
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
      <div className="space-y-4">
        <div className="flex items-center space-x-2 pb-1">
          <Layers className="w-4 h-4 text-sky-700" />
          <h2 className="text-xs font-extrabold text-sky-950 uppercase tracking-wider">
            Divisão da Turma — Frequência e Nota Final (SIREDE)
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs items-center">
          <div>
            <label className="block text-xs font-extrabold text-sky-900 mb-1.5">
              Selecione a Divisão:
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
                    Vigência: {formatDateToDisplay(divisaoAtual.dataInicio) || '—'} a {formatDateToDisplay(divisaoAtual.dataFim) || '—'}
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
            SIREDE — Regra de Lançamento e Trava Granular do Professor
          </p>
          <p className="font-semibold text-amber-900">
            • O SIREDE lança apenas o <strong>TOTAL da disciplina na divisão</strong> por aluno. Esse total é a
            soma dos componentes lançados pelo professor e <strong>não é a média anual nem a nota final</strong>.
          </p>
          {ehRecuperacaoFinal ? (
            <p className="font-semibold text-amber-900">
              • Nesta divisão a secretaria também lança a <strong>nota da recuperação final</strong>, pelas
              mesmas regras do SIDEGE: aluno abaixo da média anual configurada
              {mediaMinimaAnual !== null ? ` (${mediaMinimaAnual})` : ''} entra automaticamente; fora disso é
              inclusão manual e exige justificativa no campo abaixo da nota. Vale a{' '}
              <strong>maior nota</strong> entre a nota anual original (preservada) e a da recuperação.
            </p>
          ) : (
            <p className="font-semibold text-amber-900">
              • O valor exibido é o total consolidado e é <strong>somente leitura</strong> nesta divisão.
              Se a nota de uma divisão for alterada, o registro de <strong>recuperação final</strong> já
              lançado daquele aluno e disciplina é <strong>excluído automaticamente</strong>, com aviso,
              porque ele foi calculado sobre a nota antiga.
            </p>
          )}
          <p className="font-semibold text-amber-900">
            • Aulas previstas são as aulas cadastradas da turma na divisão; aulas dadas são as
            lecionadas, e as pendentes são a diferença entre as duas.
          </p>
        </div>
      </div>

      {/* BLOCO 3: Grid de Lançamento Principal */}
      <div className="bg-white rounded-2xl shadow-xs border border-sky-200 overflow-hidden space-y-3">

        <div className="p-4 bg-sky-900 text-white flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider">
              Notas e faltas — {divisaoAtual?.nome ?? 'sem divisão'}
            </h3>
            <p className="text-[11px] text-sky-200">
              {ehRecuperacaoFinal
                ? 'Edite a nota da recuperação final e as faltas por aluno e disciplina. Ao salvar, vale a maior nota e a original fica preservada.'
                : 'Edite nota e falta na planilha. Alterar nota já existente exclui automaticamente o registro de recuperação final.'}
            </p>
          </div>
          {hasUnsavedChanges && (
            <span className="text-[11px] font-extrabold bg-amber-400 text-amber-950 px-3 py-1 rounded-full animate-pulse">
              Alterações pendentes — Clique em Salvar
            </span>
          )}
        </div>

        {gridError && <CardMensagem tipo="error" mensagem={gridError} className="mx-0" />}

        {isLoadingGrid ? (
          <CarregandoPadrao tela="totais e frequência" className="my-6" />
        ) : (
          <div className="overflow-x-auto" onKeyDown={enterParaBaixo}>
            {alunosPlanilha.length === 0 ? (
              <p className="py-8 text-center text-slate-500 text-sm">{ehRecuperacaoFinal ? 'Nenhum aluno abaixo da média ou da frequência nesta disciplina.' : 'Não há alunos enturmados nesta turma.'}</p>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-sky-100 text-sky-950">
                    <th rowSpan={2} className="px-3 py-2 border border-sky-200 sticky left-0 bg-sky-100 min-w-[180px]">Aluno</th>
                    <th rowSpan={2} className="px-2 py-2 border border-sky-200 text-center">Sit. L</th>
                    {disciplinasVisiveis.map((disc) => (
                      <th key={disc.turmaDisciplinaId} colSpan={3} className="px-2 py-2 border border-sky-200 text-center">
                        {disc.nome}{disciplinaFechada(disc.turmaDisciplinaId) ? ' · fechada' : ''}
                        <span className="block text-[10px] font-semibold text-slate-500">Professor(a): {disc.professorNome || 'sem professor(a) vinculado(a)'}</span>
                        <span className="block text-[10px] font-semibold text-slate-400">Prev: {dbAulasInfo.aulasPrevistasMap[disc.turmaDisciplinaId] ?? 0} · Dadas: {dbAulasInfo.aulasDadasMap[disc.turmaDisciplinaId] ?? 0} · Pend: {dbAulasInfo.aulasPendentesMap[disc.turmaDisciplinaId] ?? 0}</span>
                      </th>
                    ))}
                  </tr>
                  <tr className="bg-sky-50 text-sky-900">
                    {disciplinasVisiveis.flatMap((disc) => ['D', ehRecuperacaoFinal ? 'Nota rec.' : 'Nota', 'Falta'].map((rotulo) => (
                      <th key={`${disc.turmaDisciplinaId}-${rotulo}`} className="px-2 py-1.5 border border-sky-200 text-center">{rotulo}</th>
                    )))}
                  </tr>
                </thead>
                <tbody>
                  {alunosPlanilha.map((st) => (
                    <tr key={st.id} className={alunoMatriculaEncerrada(st) ? 'bg-slate-100 text-slate-500' : 'hover:bg-sky-50/50'}>
                      <td className="px-3 py-2 border border-slate-200 sticky left-0 bg-white">
                        <span className="font-mono text-[11px] text-sky-800 font-bold">{st.codigo_simade || '-'}</span>{' '}
                        <span className="font-black text-slate-900">{st.nome_completo}</span>
                        <span className="block text-[10px] text-slate-400">INEP: {st.codigo_inep || '-'}</span>
                      </td>
                      <td className="px-2 py-2 border border-slate-200 text-center">{alunoMatriculaEncerrada(st)
                        ? <span title="Matrícula encerrada" className="px-2 py-0.5 rounded text-[11px] font-black bg-slate-300 text-slate-700">E</span>
                        : <span title="Ativa" className="px-2 py-0.5 rounded text-[11px] font-black bg-emerald-100 text-emerald-800">A</span>}</td>
                      {disciplinasVisiveis.flatMap((disc) => {
                        const cell = getCell(st.id, disc.turmaDisciplinaId);
                        const dadas = dbAulasInfo.aulasDadasMap[disc.turmaDisciplinaId] ?? 0;
                        const isSecretaria = isDefinedBySecretaria(st.id, disc.turmaDisciplinaId);
                        const key = cellKey(st.id, disc.turmaDisciplinaId);
                        const mediaDiv = divisaoAtual ? divisaoAtual.valorDivisao * 0.6 : null;
                        const d = rotuloD({ nota: cell.nota, media: mediaDiv, faltas: cell.falta, aulasDadas: dadas, recuperacaoFinal: ehRecuperacaoFinal });
                        const tdCls = `px-1.5 py-1.5 border border-slate-200 text-center${isSecretaria ? ' bg-amber-50' : ''}`;
                        const inputCls = 'sirede-campo-numero w-[4.75rem] px-1 py-1 text-center border border-slate-300 rounded-lg bg-white font-extrabold text-[13px] text-slate-900 focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100';
                        return [
                          <td key={`${disc.turmaDisciplinaId}-d`} className={`${tdCls} font-mono font-extrabold text-slate-600`} title={isSecretaria ? 'Total definido pela Secretaria' : undefined}>
                            <span className={classeRotuloD[d]}>{d}</span>{isSecretaria && <span className="block text-[9px] font-black text-amber-900">Secretaria</span>}
                          </td>,
                          <td key={`${disc.turmaDisciplinaId}-n`} className={tdCls}>
                            <input type="number" step="0.1" min="0"
                              max={ehRecuperacaoFinal ? notaMaximaRecuperacao : divisaoAtual?.valorDivisao ?? undefined}
                              value={ehRecuperacaoFinal && !temRecuperacaoNaDisciplina(st.id, disc.turmaDisciplinaId) ? '' : cell.nota === null ? '' : String(cell.nota)}
                              disabled={!podeEditarTotais || alunoMatriculaEncerrada(st) || (ehRecuperacaoFinal && !temRecuperacaoNaDisciplina(st.id, disc.turmaDisciplinaId))}
                              title={ehRecuperacaoFinal && !temRecuperacaoNaDisciplina(st.id, disc.turmaDisciplinaId) ? 'Sem recuperação nesta disciplina' : undefined}
                              onChange={(e) => handleCellChange(st.id, disc.turmaDisciplinaId, 'nota', e.target.value, dadas)}
                              placeholder="-" aria-label={`Nota ${disc.nome} ${st.nome_completo}`} className={`${inputCls}${notaAbaixoMedia(cell.nota, mediaDiv) ? ' sirede-numero-vermelho' : ''}`} />
                            {ehRecuperacaoFinal && (
                              <span className="block mt-1 text-[9px] font-bold text-slate-500">Anual original: {dbSomaOriginal[key] !== undefined ? dbSomaOriginal[key].toFixed(2).replace('.', ',') : '-'}</span>
                            )}
                            {podeEditarNotaRecuperacao && temRecuperacaoNaDisciplina(st.id, disc.turmaDisciplinaId) && precisaJustificativa(st.id, disc.turmaDisciplinaId) && (
                              <div className="mt-1 w-44">
                                <EditorJustificativa compacto value={justificativas[key] ?? ''}
                                  onChange={(valor) => setJustificativas((prev) => ({ ...prev, [key]: valor }))}
                                  placeholder="Justificativa (inclusão manual)" />
                              </div>
                            )}
                          </td>,
                          <td key={`${disc.turmaDisciplinaId}-f`} className={tdCls}>
                            <input type="number" step="1" min="0" max={dadas > 0 ? dadas : undefined}
                              value={cell.falta === null ? '' : String(cell.falta)}
                              disabled={!podeEditarTotais || dadas === 0 || alunoMatriculaEncerrada(st)}
                              onChange={(e) => handleCellChange(st.id, disc.turmaDisciplinaId, 'falta', e.target.value, dadas)}
                              placeholder="-" aria-label={`Falta ${disc.nome} ${st.nome_completo}`} className={`${inputCls}${faltaAcimaLimite(cell.falta, dadas) ? ' sirede-numero-vermelho' : ''}`} />
                          </td>,
                        ];
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {ehRecuperacaoFinal && podeEditarNotaRecuperacao && (
        <div className="bg-white rounded-2xl border border-sky-200 p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-extrabold text-sky-950 uppercase tracking-wider">Incluir aluno na recuperação final</h3>
            <p className="text-[11px] text-slate-500">Acima aparecem só os alunos abaixo da média ou da frequência. Para incluir outro, clique em Incluir.</p>
          </div>
          <button type="button" disabled={alunosParaIncluirRec.length === 0}
            onClick={() => { setIncluirAberto(true); setDiscIncluirRec(disciplinasVisiveis[0]?.turmaDisciplinaId ?? ''); setAlunoIncluirRec(''); setJustificativaInclusao(''); }}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#0c326f] hover:bg-[#08234d] text-white font-extrabold rounded-full text-xs uppercase tracking-wider disabled:opacity-50 cursor-pointer">
            <Plus className="w-4 h-4" /> Incluir
          </button>
        </div>
      )}

      {/* Card de inclusão: disciplina -> alunos e nota total -> seleção -> confirma */}
      {incluirAberto && ehRecuperacaoFinal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60" onClick={() => setIncluirAberto(false)} role="dialog" aria-modal="true" aria-label="Incluir aluno na recuperação final">
          <div className="bg-white rounded-3xl shadow-2xl border border-sky-200 max-w-2xl w-full max-h-[calc(100dvh-1.5rem)] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 pb-3 flex items-start justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-sm font-black text-[#0c326f]">Incluir na recuperação final</h3>
                <p className="text-[11px] text-slate-500 font-semibold">Selecione a disciplina, clique no aluno e confirme com a justificativa.</p>
              </div>
              <button type="button" onClick={() => setIncluirAberto(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer" aria-label="Fechar"><X className="w-5 h-5" /></button>
            </div>
            <div className="px-5 pb-5 space-y-4 overflow-y-auto">
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">1. Disciplina</p>
                <div className="flex flex-wrap gap-1.5">
                  {disciplinasVisiveis.map((disc) => (
                    <button key={disc.turmaDisciplinaId} type="button"
                      onClick={() => { setDiscIncluirRec(disc.turmaDisciplinaId); setAlunoIncluirRec(''); }}
                      className={`px-3 py-2 rounded-full text-[11px] font-extrabold cursor-pointer border ${discIncluirRec === disc.turmaDisciplinaId ? 'bg-[#0c326f] text-white border-[#0c326f]' : 'bg-white text-[#0c326f] border-sky-300 hover:bg-sky-50'}`}>
                      {disc.nome}
                    </button>
                  ))}
                </div>
                {disciplinaIncluir && <p className="text-[10px] font-semibold text-slate-500 mt-1">Professor(a): {disciplinaIncluir.professorNome || 'sem professor(a) vinculado(a)'}</p>}
              </div>
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">2. Aluno e nota total</p>
                {alunosCardIncluir.length === 0 ? (
                  <p className="text-xs font-semibold text-slate-500 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">Todos os alunos já estão na recuperação desta disciplina.</p>
                ) : (
                  <div className="border border-slate-200 rounded-2xl overflow-hidden divide-y divide-slate-100 max-h-64 overflow-y-auto">
                    {alunosCardIncluir.map((st) => {
                      const total = disciplinaIncluir ? dbSomaOriginal[cellKey(st.id, disciplinaIncluir.turmaDisciplinaId)] : undefined;
                      const selecionado = alunoIncluirRec === st.id;
                      return (
                        <button key={st.id} type="button" onClick={() => setAlunoIncluirRec(selecionado ? '' : st.id)}
                          className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 text-left cursor-pointer ${selecionado ? 'bg-emerald-50' : 'bg-white hover:bg-sky-50'}`}>
                          <span className="min-w-0">
                            <span className="block text-xs font-extrabold text-slate-800 truncate">{st.nome_completo}</span>
                            <span className="block text-[10px] font-semibold text-slate-400">{st.codigo_simade || '-'} · INEP {st.codigo_inep || '-'}</span>
                          </span>
                          <span className="flex items-center gap-2 shrink-0">
                            <span className="text-right">
                              <span className="block text-[9px] font-extrabold uppercase text-slate-400">Nota total</span>
                              <span className="sirede-numero text-sm text-[#0c326f]">{total !== undefined ? total.toFixed(2).replace('.', ',') : '-'}</span>
                            </span>
                            {selecionado && <Check className="w-4 h-4 text-[#12a437]" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              {alunoIncluirRec && disciplinaIncluir && (
                <div className="space-y-2">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">3. Justificativa da inclusão</p>
                  <EditorJustificativa value={justificativaInclusao} onChange={setJustificativaInclusao}
                    placeholder="Justificativa da inclusão (obrigatória)" />
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button type="button" onClick={() => setIncluirAberto(false)} className="px-4 py-2 rounded-full text-xs font-extrabold bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 cursor-pointer">Cancelar</button>
                    <button type="button" disabled={textoPuroJustificativa(justificativaInclusao).length < 5}
                      onClick={() => {
                        const key = cellKey(alunoIncluirRec, disciplinaIncluir.turmaDisciplinaId);
                        setIncluidosRec((prev) => prev.includes(alunoIncluirRec) ? prev : [...prev, alunoIncluirRec]);
                        setIncluidosRecCelula((prev) => prev.includes(key) ? prev : [...prev, key]);
                        setJustificativas((prev) => ({ ...prev, [key]: justificativaInclusao }));
                        setIncluirAberto(false); setAlunoIncluirRec(''); setJustificativaInclusao('');
                        onShowToast('Aluno incluído na recuperação final desta disciplina. Informe a nota na planilha e salve.', 'success');
                      }}
                      className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-xs font-extrabold bg-[#12a437] hover:bg-[#0e8a2e] text-white disabled:opacity-50 cursor-pointer">
                      <Check className="w-4 h-4" /> Confirmar inclusão
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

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
          disabled={isSaving || !podeEditarTotais || !!parametroError || !hasUnsavedChanges}
          className="px-8 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-full text-xs transition-all shadow-md flex items-center gap-2 cursor-pointer uppercase tracking-wider disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          <span>{ehRecuperacaoFinal ? 'SALVAR RECUPERAÇÃO E FREQUÊNCIA' : 'SALVAR NOTAS E FALTAS'}</span>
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
                  {ehRecuperacaoFinal
                    ? 'Confirmar Recuperação Final e Frequência'
                    : 'Confirmar notas e faltas'}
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
              {ehRecuperacaoFinal ? (
                <>
                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2">
                    <p className="font-black text-amber-950 text-xs">
                      Atenção: recuperação final pela secretaria
                    </p>
                    <p className="leading-relaxed">
                      As notas da recuperação alteradas ({notasRecuperacaoAlteradas().length}) serão
                      registradas pelas mesmas regras do SIDEGE: média anual configurada
                      {mediaMinimaAnual !== null ? ` (${mediaMinimaAnual})` : ''}, maior nota valendo,
                      nota original preservada e inclusão manual somente com justificativa.
                    </p>
                    <p className="font-bold text-amber-900 leading-relaxed">
                      Ao confirmar, as faltas e as notas da recuperação serão gravadas nesta divisão
                      (<strong>{divisaoAtual?.nome}</strong>). Se um aluno falhar, os demais continuam e
                      quem falhou é listado.
                    </p>
                  </div>
                  <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-1">
                    <p className="font-extrabold text-emerald-900">NOTA FINAL</p>
                    <p className="text-emerald-900 leading-relaxed">
                      O registro oficial e a consolidação da nota final são feitos no servidor,
                      respeitando registros bloqueados pela secretaria.
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2">
                    <p className="font-black text-amber-950 text-xs">
                      Atenção: gravação de frequência
                    </p>
                    <p className="leading-relaxed">
                      Notas e faltas alteradas nos mini cards serão gravadas nesta divisão.
                    </p>
                    <p className="font-bold text-amber-900 leading-relaxed">
                      Ao confirmar, notas e faltas serão gravadas nesta divisão
                      (<strong>{divisaoAtual?.nome}</strong>). Alterar nota já existente exclui
                      automaticamente o registro de recuperação final daquele aluno/disciplina.
                    </p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
                    <p className="font-extrabold text-slate-900 flex items-center gap-1.5">
                      <Lock className="w-4 h-4 text-amber-600" />
                      Nota da divisão:
                    </p>
                    <p className="text-slate-600 leading-relaxed">
                      Primeiro lançamento não exclui nada. Só alteração de nota já existente
                      exclui a recuperação final registrada.
                    </p>
                    <p className="text-slate-600 leading-relaxed flex items-start gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        Registros de frequência existentes são atualizados sem apagar histórico acadêmico.
                      </span>
                    </p>
                  </div>
                </>
              )}

              <p className="text-[11px] text-slate-500 italic text-center">
                {ehRecuperacaoFinal
                  ? 'Tem certeza que deseja salvar a recuperação e as faltas?'
                  : 'Tem certeza que deseja salvar notas e faltas?'}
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
