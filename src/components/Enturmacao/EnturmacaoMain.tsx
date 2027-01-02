import { ordenarAlunos } from '../../lib/ordenacao';
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Search,
  ArrowRightLeft,
  XCircle,
  History,
  AlertTriangle,
  ChevronLeft,
  UserPlus,
} from 'lucide-react';
import { Student, School as SchoolType } from '../../types/student';
import { Turma } from '../../types/avaliacao';
import { EnturmacaoRecord, EnturmacaoAuditLog } from '../../types/enturmacao';
import {
  fetchEnturmacoes,
  fetchEnturmacaoHistory,
  remanejarAluno,
  cancelarEnturmacao,
  enturmarAlunosLote,
} from '../../lib/enturmacaoApi';
import { fetchTurmasFromSupabase, saveTurmaToSupabase } from '../../lib/supabase';
import { EnturmarModal } from './EnturmarModal';
import { RemanejarModal } from './RemanejarModal';
import { CancelarModal } from './CancelarModal';
import { HistoricoModal } from './HistoricoModal';
import { FiltroTurmas, TurmaCardQuadrado, TurmasLayoutToggle, classeLayoutTurmas, useFiltroTurmas, useLayoutTurmas } from '../ui/TurmaCardQuadrado';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';
import { formatDateToDisplay } from '../../utils/codeAndDateUtils';
import { fetchAlunosEncerrados } from '../../lib/encerradosApi';
import { anoLetivoSelecionado, periodoAnoLetivoSelecionado } from '../../lib/anoLetivoFiltro';
import { capacidadeDaTurma, textoVagas } from '../../lib/vagasTurma';
import {
  confirmarAcao,
  iniciarProcessando,
  mostrarToast,
  pararProcessando,
} from '../../lib/toastGlobal';

/**
 * Enturmação em cards de forma LISTA, igual ao modo Lista de Aulas e
 * Notas: dentro da turma não há tabela nem rolagem de lado, é um card
 * por estudante, um embaixo do outro, largura toda.
 *
 * Regras: matrícula é pré-enturmação, enturmar e remanejar só mesma
 * etapa de ensino, com vaga real quando a
 * turma tem limite cadastrado, justificativa no remanejar/cancelar e
 * encerrado não reativa. Quem manda continua sendo o servidor.
 */

interface EnturmacaoMainProps {
  activeSchool: SchoolType;
  allStudents: Student[];
  onShowToast: (message: string, type: 'success' | 'error' | 'info') => void;
  onSaveStudentGlobal?: (stud: Student) => Promise<void>;
  currentUser?: { nome: string } | null;
}

const normalizar = (valor?: string | null) =>
  (valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

const combinaBusca = (student: Student, busca: string) => {
  const termo = normalizar(busca);
  if (!termo) return true;
  return [student.nomeCompleto, student.codigoSimade, student.codigoInep]
    .some((campo) => normalizar(campo).includes(termo));
};

export const EnturmacaoMain: React.FC<EnturmacaoMainProps> = ({
  activeSchool,
  allStudents,
  onShowToast,
  onSaveStudentGlobal,
  currentUser,
}) => {
  const [turmas, setTurmas] = useState<Turma[]>([]);
  const [layoutTurmas, setLayoutTurmas] = useLayoutTurmas();
  const [alunosEncerrados, setAlunosEncerrados] = useState<Set<string>>(new Set());
  useEffect(() => { fetchAlunosEncerrados(activeSchool.id, anoLetivoSelecionado(activeSchool.id)).then(setAlunosEncerrados); }, [activeSchool.id]);
  const [enturmacoes, setEnturmacoes] = useState<EnturmacaoRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [erroCarga, setErroCarga] = useState<string>('');

  const [selectedTurma, setSelectedTurma] = useState<Turma | null>(null);
  const selectedTurmaIdRef = useRef<string>('');
  selectedTurmaIdRef.current = selectedTurma?.id || '';

  const [selectedSemEnturmacaoIds, setSelectedSemEnturmacaoIds] = useState<string[]>([]);
  const [buscaSemEnturmacao, setBuscaSemEnturmacao] = useState('');
  const [buscaEnturmados, setBuscaEnturmados] = useState('');

  const [isEnturmarModalOpen, setIsEnturmarModalOpen] = useState<boolean>(false);
  const [selectedStudentsForEnturmar, setSelectedStudentsForEnturmar] = useState<Student[]>([]);

  const [isRemanejarModalOpen, setIsRemanejarModalOpen] = useState<boolean>(false);
  const [selectedStudentForRemanejar, setSelectedStudentForRemanejar] = useState<Student | null>(null);

  const [isCancelarModalOpen, setIsCancelarModalOpen] = useState<boolean>(false);
  const [selectedStudentForCancelar, setSelectedStudentForCancelar] = useState<Student | null>(null);

  const [isHistoricoModalOpen, setIsHistoricoModalOpen] = useState<boolean>(false);
  const [selectedStudentForHistorico, setSelectedStudentForHistorico] = useState<Student | null>(null);
  const [studentHistoryLogs, setStudentHistoryLogs] = useState<EnturmacaoAuditLog[]>([]);

  const userName = currentUser?.nome || 'Secretaria (SIGEIA+)';

  const loadData = useCallback(async (forcar = false) => {
    // Sem forçar, reusa a carga recente (Início já buscou as turmas):
    // abrir o Enturmar não espera o servidor de novo. Depois de
    // enturmar/remanejar/cancelar, força para mostrar o dado novo.
    if (forcar) setLoading(true);
    try {
      const [turmasRes, entRes] = await Promise.all([
        fetchTurmasFromSupabase(activeSchool.id, { forcar }),
        fetchEnturmacoes(activeSchool.id, undefined, undefined, { forcar }),
      ]);
      const erro = turmasRes.error || entRes.error || '';
      setErroCarga(erro);
      if (!erro) {
        setTurmas(turmasRes.data || []);
        setEnturmacoes(entRes.data || []);
        const turmaAberta = (turmasRes.data || []).find(
          (turma) => turma.id === selectedTurmaIdRef.current,
        );
        if (turmaAberta) setSelectedTurma(turmaAberta);
      }
    } catch {
      setErroCarga('Não foi possível carregar a enturmação. Tente novamente.');
    } finally {
      setLoading(false);
    }
  }, [activeSchool.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const schoolStudentsWithTurma = useMemo(() => {
    const studentsInSchool = allStudents.filter(
      (s) => s.escolaAtualId === activeSchool.id || s.escolaOriginalId === activeSchool.id || s.matricula?.escolaOrigem === activeSchool.id
    );
    // Índices prontos: antes cada estudante varria a lista de turmas
    // e cada turma varria os estudantes, a cada desenho da tela.
    const turmaPorIdOuCodigo = new Map<string, Turma>();
    const turmaPorAluno = new Map<string, Turma>();
    turmas.forEach((t) => {
      turmaPorIdOuCodigo.set(t.id, t);
      if (t.codigo) turmaPorIdOuCodigo.set(t.codigo, t);
      (t.alunosIds || []).forEach((alunoId) => turmaPorAluno.set(alunoId, t));
    });

    return studentsInSchool.map((s) => {
      let turmaId = s.matricula?.turmaId;
      let turmaNome = s.matricula?.turma;

      if (!turmaNome && turmaId) {
        const matched = turmaPorIdOuCodigo.get(turmaId);
        if (matched) turmaNome = matched.nome;
      }

      if (!turmaId || !turmaNome) {
        const matchedTurma = turmaPorAluno.get(s.id);
        if (matchedTurma) {
          turmaId = matchedTurma.id;
          turmaNome = matchedTurma.nome;
        }
      }

      return {
        ...s,
        matricula: {
          ...s.matricula,
          turmaId: turmaId || undefined,
          turma: turmaNome || undefined,
        },
      };
    });
  }, [allStudents, activeSchool.id, turmas]);

  const { filtradas: filteredTurmas, filtro: filtroTurmas } = useFiltroTurmas(turmas);

  const enturmadosPorTurma = useMemo(() => {
    const mapa = new Map<string, string[]>();
    schoolStudentsWithTurma.forEach((st) => {
      const turma = turmas.find((t) =>
        st.matricula?.turmaId === t.id || st.matricula?.turmaId === t.codigo
        || st.matricula?.turma === t.nome || t.alunosIds?.includes(st.id));
      if (!turma) return;
      const lista = mapa.get(turma.id) ?? [];
      lista.push(st.nomeCompleto);
      mapa.set(turma.id, lista);
    });
    mapa.forEach((lista) => lista.sort((a, b) => a.localeCompare(b, 'pt-BR')));
    return mapa;
  }, [schoolStudentsWithTurma, turmas]);

  /** Ocupadas reais: enturmações gravadas, não a lista antiga da turma. */
  const ocupadasPorTurma = useMemo(() => {
    const mapa = new Map<string, number>();
    enturmacoes.forEach((registro) => {
      if (registro.turmaId) mapa.set(registro.turmaId, (mapa.get(registro.turmaId) || 0) + 1);
    });
    return mapa;
  }, [enturmacoes]);

  const alunoPorId = useMemo(
    () => new Map(schoolStudentsWithTurma.map((x) => [x.id, x])),
    [schoolStudentsWithTurma],
  );

  const alunosEnturmados = useMemo(() => {
    if (!selectedTurma) return [];
    return ordenarAlunos(enturmacoes.filter((e) => e.turmaId === selectedTurma.id)
      .map((e) => alunoPorId.get(e.alunoId) || ({
        id: e.alunoId, nomeCompleto: e.alunoNome || '', codigoSimade: e.alunoSimade || '',
        matricula: { turmaId: e.turmaId, turma: e.turmaNome },
      } as unknown as Student)));
  }, [selectedTurma, alunoPorId, enturmacoes]);

  const registrosSemEnturmacao = useMemo(() => {
    if (!selectedTurma) return [] as Array<EnturmacaoRecord & Record<string, any>>;
    const etapaTurma = selectedTurma.etapaEnsino || selectedTurma.etapa || '';
    // Sem enturmação é pela etapa de ensino do ano. Turno antigo da
    // matrícula não esconde ninguém: ao enturmar, ela herda o turno
    // da turma (Henrique, 2027-01-02). Encerramento de outro ano
    // também não esconde: quem manda é a situação da matrícula do
    // ano selecionado, Ativa ou Pendente.
    return enturmacoes.filter((e: any) => !e.turmaId
      && ['Ativa', 'Pendente'].includes(e.situacaoMatricula || 'Ativa')
      && (!e.etapaEnsino || !etapaTurma
        || normalizar(e.etapaEnsino) === normalizar(etapaTurma)
        || normalizar(etapaTurma).startsWith(normalizar(e.etapaEnsino)))) as Array<EnturmacaoRecord & Record<string, any>>;
  }, [enturmacoes, selectedTurma]);

  const alunosSemEnturmacao = useMemo(
    () => ordenarAlunos(
      registrosSemEnturmacao
        .map((e) => alunoPorId.get(e.alunoId) || ({
          id: e.alunoId, nomeCompleto: e.alunoNome || '', codigoSimade: e.alunoSimade || '',
          matricula: { turnoPreferencial: e.turno },
        } as unknown as Student)),
    ),
    [registrosSemEnturmacao, alunoPorId],
  );

  const registroSemPorAluno = useMemo(
    () => new Map(registrosSemEnturmacao.map((registro) => [registro.alunoId, registro])),
    [registrosSemEnturmacao],
  );

  // Tag Remanejado é da matrícula do ano selecionado, nunca marca
  // antiga do estudante: renovou, a matrícula nova nasce zerada.
  const registroEnturmadoPorAluno = useMemo(
    () => new Map(
      enturmacoes
        .filter((registro) => selectedTurma && registro.turmaId === selectedTurma.id)
        .map((registro) => [registro.alunoId, registro]),
    ),
    [enturmacoes, selectedTurma],
  );

  const semEnturmacaoVisiveis = useMemo(
    () => alunosSemEnturmacao.filter((student) => combinaBusca(student, buscaSemEnturmacao)),
    [alunosSemEnturmacao, buscaSemEnturmacao],
  );
  const enturmadosVisiveis = useMemo(
    () => alunosEnturmados.filter((student) => combinaBusca(student, buscaEnturmados)),
    [alunosEnturmados, buscaEnturmados],
  );

  const todosVisiveisSelecionados = semEnturmacaoVisiveis.length > 0
    && semEnturmacaoVisiveis.every((student) => selectedSemEnturmacaoIds.includes(student.id));

  const handleToggleSelectAllSemEnturmacao = () => {
    if (todosVisiveisSelecionados) {
      const visiveis = new Set(semEnturmacaoVisiveis.map((student) => student.id));
      setSelectedSemEnturmacaoIds((prev) => prev.filter((id) => !visiveis.has(id)));
    } else {
      setSelectedSemEnturmacaoIds((prev) => Array.from(new Set([
        ...prev,
        ...semEnturmacaoVisiveis.map((student) => student.id),
      ])));
    }
  };

  const handleToggleSelectSemEnturmacao = (id: string) => {
    setSelectedSemEnturmacaoIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const abrirTurma = (turma: Turma) => {
    setSelectedTurma(turma);
    setSelectedSemEnturmacaoIds([]);
    setBuscaSemEnturmacao('');
    setBuscaEnturmados('');
  };

  const handleOpenEnturmarModal = (studentsToEnturmar?: Student[]) => {
    const targetStudents = studentsToEnturmar
      || alunosSemEnturmacao.filter((s) => selectedSemEnturmacaoIds.includes(s.id));

    if (targetStudents.length === 0) {
      onShowToast('Selecione ao menos um estudante na lista de estudantes sem enturmação.', 'info');
      return;
    }

    setSelectedStudentsForEnturmar(targetStudents);
    setIsEnturmarModalOpen(true);
  };

  /**
   * Confirmação no padrão da casa, sem card sobre card: o modal fecha,
   * entra o Atenção, depois o Processando e o Sucesso/Erro. Cancelar
   * no Atenção ou dar erro volta para o modal com tudo preenchido.
   */
  const handleConfirmEnturmarModal = async (turmaDestino: Turma, observacoes: string) => {
    if (selectedStudentsForEnturmar.length === 0) return;
    setIsEnturmarModalOpen(false);

    const nomes = selectedStudentsForEnturmar.map((student) => student.nomeCompleto);
    const resposta = await confirmarAcao({
      mensagem: selectedStudentsForEnturmar.length === 1
        ? `Enturmar ${nomes[0]} na turma ${turmaDestino.nome}?`
        : `Enturmar ${selectedStudentsForEnturmar.length} estudantes na turma ${turmaDestino.nome}?`,
      detalhes: selectedStudentsForEnturmar.length > 1 ? nomes : undefined,
      rotuloConfirmar: 'Confirmar enturmação',
    });
    if (!resposta.confirmado) {
      setIsEnturmarModalOpen(true);
      return;
    }

    iniciarProcessando();
    try {
      const res = await enturmarAlunosLote({
        alunos: selectedStudentsForEnturmar,
        turma: turmaDestino,
        escolaId: activeSchool.id,
        periodoLetivoId: turmaDestino.periodoLetivoId || periodoAnoLetivoSelecionado(activeSchool.id),
        periodoLetivoNome: turmaDestino.periodoLetivo || turmaDestino.anoLetivo || '',
        usuario: userName,
        observacoes: observacoes || 'Enturmação pelo painel de enturmação',
        onSaveStudentCallback: onSaveStudentGlobal,
      });

      if (res.successCount > 0) {
        const newAlunosIds = Array.from(new Set([
          ...(turmaDestino.alunosIds || []),
          ...selectedStudentsForEnturmar.map((s) => s.id),
        ]));
        await saveTurmaToSupabase({ ...turmaDestino, alunosIds: newAlunosIds });
        setSelectedSemEnturmacaoIds([]);
        await loadData(true);
      }
      pararProcessando();

      if (res.successCount > 0 && res.errors.length === 0) {
        onShowToast(
          `${res.successCount} estudante(s) enturmado(s) na turma ${turmaDestino.nome} com sucesso!`,
          'success',
        );
      } else if (res.successCount > 0) {
        mostrarToast(
          `${res.successCount} estudante(s) enturmado(s). Não foi possível enturmar: ${res.errors.join(' · ')}`,
          'warning',
          'Atenção',
        );
      } else {
        mostrarToast(res.errors.join(' · ') || 'Não foi possível enturmar.', 'error', 'Erro');
        setIsEnturmarModalOpen(true);
      }
    } catch (e: any) {
      pararProcessando();
      mostrarToast(e?.message || 'Erro durante a enturmação.', 'error', 'Erro');
      setIsEnturmarModalOpen(true);
    }
  };

  const handleConfirmRemanejar = async (
    turmaOrigem: { id: string; nome: string },
    turmaDestino: Turma,
    motivo: string,
    observacoes?: string,
  ) => {
    if (!selectedStudentForRemanejar) return;
    const student = selectedStudentForRemanejar;
    setIsRemanejarModalOpen(false);

    const resposta = await confirmarAcao({
      mensagem: `Remanejar ${student.nomeCompleto} para a turma ${turmaDestino.nome}?`,
      detalhes: [`Justificativa: ${motivo}`],
      rotuloConfirmar: 'Confirmar remanejamento',
    });
    if (!resposta.confirmado) {
      setIsRemanejarModalOpen(true);
      return;
    }

    iniciarProcessando();
    try {
      const res = await remanejarAluno({
        aluno: student,
        turmaOrigem,
        turmaDestino,
        escolaId: activeSchool.id,
        periodoLetivoId: periodoAnoLetivoSelecionado(activeSchool.id),
        periodoLetivoNome: '',
        motivo,
        observacoes,
        usuario: userName,
        onSaveStudentCallback: onSaveStudentGlobal,
      });

      if (res.success) {
        if (selectedTurma) {
          const newAlunosIds = (selectedTurma.alunosIds || []).filter((id) => id !== student.id);
          await saveTurmaToSupabase({ ...selectedTurma, alunosIds: newAlunosIds });
        }
        await loadData(true);
        pararProcessando();
        onShowToast(
          `Estudante ${student.nomeCompleto} remanejado com sucesso para ${turmaDestino.nome}!`,
          'success',
        );
      } else {
        pararProcessando();
        mostrarToast(res.error || 'Erro ao realizar o remanejamento.', 'error', 'Erro');
        setIsRemanejarModalOpen(true);
      }
    } catch (e: any) {
      pararProcessando();
      mostrarToast(e?.message || 'Erro ao realizar o remanejamento.', 'error', 'Erro');
      setIsRemanejarModalOpen(true);
    }
  };

  const handleConfirmCancelar = async (motivo: string, observacoes?: string) => {
    if (!selectedStudentForCancelar) return;
    const student = selectedStudentForCancelar;
    setIsCancelarModalOpen(false);

    const resposta = await confirmarAcao({
      mensagem: `Cancelar a enturmação de ${student.nomeCompleto}?`,
      detalhes: [`Motivo: ${motivo}`],
      rotuloConfirmar: 'Confirmar cancelamento',
      variante: 'vermelho',
    });
    if (!resposta.confirmado) {
      setIsCancelarModalOpen(true);
      return;
    }

    iniciarProcessando();
    try {
      const res = await cancelarEnturmacao({
        aluno: student,
        escolaId: activeSchool.id,
        periodoLetivoId: periodoAnoLetivoSelecionado(activeSchool.id),
        motivo,
        observacoes,
        usuario: userName,
        onSaveStudentCallback: onSaveStudentGlobal,
      });

      if (res.success) {
        if (selectedTurma) {
          const newAlunosIds = (selectedTurma.alunosIds || []).filter((id) => id !== student.id);
          await saveTurmaToSupabase({ ...selectedTurma, alunosIds: newAlunosIds });
        }
        await loadData(true);
        pararProcessando();
        onShowToast(`Enturmação de ${student.nomeCompleto} cancelada com sucesso.`, 'success');
      } else {
        pararProcessando();
        mostrarToast(res.error || 'Erro ao cancelar a enturmação.', 'error', 'Erro');
        setIsCancelarModalOpen(true);
      }
    } catch (e: any) {
      pararProcessando();
      mostrarToast(e?.message || 'Erro ao cancelar a enturmação.', 'error', 'Erro');
      setIsCancelarModalOpen(true);
    }
  };

  const handleOpenHistorico = async (student: Student) => {
    const { data: logs, error } = await fetchEnturmacaoHistory(student.id, activeSchool.id);
    if (error) {
      mostrarToast(error, 'error', 'Erro');
      return;
    }
    setSelectedStudentForHistorico(student);
    setStudentHistoryLogs(logs || []);
    setIsHistoricoModalOpen(true);
  };

  const erroCard = erroCarga ? (
    <div className="rounded-2xl border border-rose-200 bg-white p-5 text-center space-y-3" role="alert">
      <AlertTriangle className="mx-auto h-6 w-6 text-rose-600" aria-hidden="true" />
      <p className="text-sm font-bold text-slate-800">{erroCarga}</p>
      <button
        type="button"
        onClick={() => void loadData(true)}
        className="min-h-11 rounded-xl bg-[#12a437] px-5 py-2.5 text-xs font-extrabold text-white cursor-pointer"
      >
        Tentar de novo
      </button>
    </div>
  ) : null;

  if (loading && turmas.length === 0 && !selectedTurma) {
    return <CarregandoPadrao tela="enturmação" className="my-6" />;
  }

  const ocupadasSelecionada = selectedTurma
    ? (ocupadasPorTurma.get(selectedTurma.id) ?? alunosEnturmados.length)
    : 0;
  const capacidadeSelecionada = selectedTurma ? capacidadeDaTurma(selectedTurma) : null;

  return (
    <div className="space-y-6">
      {!selectedTurma && (
        <div className="space-y-6">
          <FiltroTurmas filtro={filtroTurmas} />

          {erroCard}

          {!erroCarga && (
            <div className="w-full">
              {filteredTurmas.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500 font-semibold">
                  Nenhuma turma encontrada nesta escola para esse filtro.
                </div>
              ) : (
                <>
                  <div className="flex justify-end mb-3">
                    <TurmasLayoutToggle layout={layoutTurmas} onTrocar={setLayoutTurmas} />
                  </div>
                  <div className={classeLayoutTurmas(layoutTurmas)}>
                    {filteredTurmas.map((turma) => {
                      const ocupadas = ocupadasPorTurma.get(turma.id) ?? 0;
                      return (
                        <TurmaCardQuadrado
                          key={turma.id}
                          nome={turma.nome}
                          codigo={turma.codigo}
                          etapa={turma.etapaEnsino || turma.etapa}
                          turno={turma.turno}
                          detalhe={textoVagas(ocupadas, capacidadeDaTurma(turma))}
                          relatorio={[
                            ['Tipo de ensino', turma.tipoEnsino || '-'],
                            ['Etapa agregada', turma.etapaAgregada || turma.nivel || '-'],
                            ['Etapa de ensino', turma.etapaEnsino || turma.etapa || '-'],
                            ['Estudantes', String(ocupadas)],
                          ]}
                          onEditar={() => abrirTurma(turma)}
                          onEnturmar={() => abrirTurma(turma)}
                          enturmados={enturmadosPorTurma.get(turma.id) ?? []}
                        />
                      );
                    })}
                  </div>
                </>
              )}
              <p className="mt-3 text-xs text-slate-600 font-medium">
                {filteredTurmas.length} turma(s) nesta escola
              </p>
            </div>
          )}
        </div>
      )}

      {selectedTurma && (
        <div className="space-y-6 pb-24">
          <div>
            <button
              type="button"
              onClick={() => setSelectedTurma(null)}
              className="inline-flex min-h-11 items-center space-x-1.5 text-xs font-bold text-[#0c326f] hover:text-blue-900 bg-white hover:bg-sky-50 px-3.5 py-2 rounded-xl border border-slate-300 transition-all cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Voltar para Turmas</span>
            </button>
          </div>

          {erroCard}

          {/* Resumo da turma: card largo, sem tabela. */}
          <section className="rounded-2xl bg-[#0c326f] text-white shadow-md p-5 space-y-4" aria-label="Resumo da turma">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-lg font-black leading-snug break-words">
                  {selectedTurma.nomeSimples ? `${selectedTurma.nomeSimples} - ` : ''}{selectedTurma.nome}
                </h2>
                <p className="mt-1 text-xs font-semibold text-sky-200 break-words">
                  {selectedTurma.enderecoEscola || activeSchool.name}
                </p>
              </div>
              <span className="rounded-full bg-[#12a437] px-3 py-1.5 text-xs font-black text-white">
                {textoVagas(ocupadasSelecionada, capacidadeSelecionada)}
              </span>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3 lg:grid-cols-6">
              {[
                ['Turno', selectedTurma.turno || '—'],
                ['Ano letivo', selectedTurma.anoLetivo || '—'],
                ['Tipo de ensino', selectedTurma.tipoEnsino || '—'],
                ['Etapa agregada', selectedTurma.etapaAgregada || selectedTurma.nivel || '—'],
                ['Etapa de ensino', selectedTurma.etapaEnsino || selectedTurma.etapa || '—'],
                ['Estudantes ativos', String(alunosEnturmados.length)],
                ['Código', selectedTurma.codigo || 'Não informado'],
              ].map(([rotulo, valor]) => (
                <div key={rotulo} className="min-w-0 rounded-xl bg-white/10 px-3 py-2.5">
                  <dt className="text-[10px] font-black uppercase tracking-wider text-sky-200">{rotulo}</dt>
                  <dd className="mt-0.5 font-bold break-words">{valor}</dd>
                </div>
              ))}
            </dl>
          </section>

          {/* Estudantes sem enturmação: cards em lista. */}
          <section className="space-y-3" aria-label="Estudantes sem enturmação">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 className="font-black text-[#0c326f] text-base tracking-tight">
                  Estudantes sem enturmação
                </h3>
                <p className="text-xs font-semibold text-slate-500">
                  {alunosSemEnturmacao.length} estudante(s)
                  {buscaSemEnturmacao.trim()
                    ? ` · ${semEnturmacaoVisiveis.length} na busca`
                    : ''}
                  {' · '}{selectedSemEnturmacaoIds.length} selecionado(s)
                </p>
              </div>
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-extrabold text-[#0c326f]">
                <input
                  type="checkbox"
                  checked={todosVisiveisSelecionados}
                  disabled={semEnturmacaoVisiveis.length === 0}
                  onChange={handleToggleSelectAllSemEnturmacao}
                  className="h-5 w-5 accent-[#12a437] cursor-pointer"
                />
                Selecionar todos
              </label>
            </div>

            <div className="sirede-enturmacao-busca relative">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#0c326f]" />
              <input
                type="search"
                value={buscaSemEnturmacao}
                onChange={(e) => setBuscaSemEnturmacao(e.target.value)}
                placeholder="Buscar por nome ou código"
                aria-label="Buscar estudante sem enturmação por nome ou código"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-[#0c326f]"
              />
            </div>

            {semEnturmacaoVisiveis.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm font-semibold text-slate-500">
                {alunosSemEnturmacao.length === 0
                  ? 'Nenhum estudante aguardando enturmação nesta etapa.'
                  : 'Nenhum estudante encontrado para essa busca.'}
              </div>
            ) : (
              <div className="sirede-enturmacao-lista">
                {semEnturmacaoVisiveis.map((student) => {
                  const isSelected = selectedSemEnturmacaoIds.includes(student.id);
                  const registro = registroSemPorAluno.get(student.id);
                  const etapaPretendida = registro?.etapaEnsino
                    || student.matricula?.anoSeriePretendida
                    || selectedTurma.etapaEnsino
                    || selectedTurma.etapa
                    || '—';
                  return (
                    <article
                      key={student.id}
                      className={`sirede-estudante-lista-card${isSelected ? ' sirede-estudante-lista-card-selecionado' : ''}`}
                    >
                      <label className="sirede-estudante-lista-selecao" aria-label={`Selecionar ${student.nomeCompleto}`}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleSelectSemEnturmacao(student.id)}
                        />
                      </label>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h4 className="font-black text-slate-900 break-words">{student.nomeCompleto}</h4>
                          {registro?.remanejado && (
                            <span className="rounded bg-[#12a437] px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">
                              REMANEJADO
                            </span>
                          )}
                        </div>
                        <div className="sirede-estudante-lista-detalhes">
                          <span>Código <strong>{student.codigoSimade || 'Não informado'}</strong></span>
                          <span>Sexo <strong>{student.sexo || '—'}</strong></span>
                          <span>Turno <strong>{registro?.turno || student.matricula?.turnoPreferencial || selectedTurma.turno || '—'}</strong>{registro?.turno && selectedTurma.turno && normalizar(registro.turno) !== normalizar(selectedTurma.turno) ? ` (ao enturmar vira ${selectedTurma.turno})` : ''}</span>
                          <span>Etapa <strong>{etapaPretendida}</strong></span>
                        </div>
                      </div>
                      <div className="sirede-estudante-lista-acoes">
                        <button
                          type="button"
                          onClick={() => handleOpenEnturmarModal([student])}
                          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#0c326f] px-4 py-2.5 text-xs font-extrabold text-white cursor-pointer hover:bg-[#12a437]"
                        >
                          <UserPlus className="h-4 w-4" aria-hidden="true" />
                          Enturmar
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Estudantes enturmados: cards em lista, ações individuais. */}
          <section className="space-y-3" aria-label="Estudantes enturmados">
            <div>
              <h3 className="font-black text-[#0c326f] text-base tracking-tight">
                Estudantes enturmados
              </h3>
              <p className="text-xs font-semibold text-slate-500">
                {alunosEnturmados.length} estudante(s)
                {buscaEnturmados.trim() ? ` · ${enturmadosVisiveis.length} na busca` : ''}
              </p>
            </div>

            <div className="sirede-enturmacao-busca relative">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#0c326f]" />
              <input
                type="search"
                value={buscaEnturmados}
                onChange={(e) => setBuscaEnturmados(e.target.value)}
                placeholder="Buscar por nome ou código"
                aria-label="Buscar estudante enturmado por nome ou código"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-[#0c326f]"
              />
            </div>

            {enturmadosVisiveis.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm font-semibold text-slate-500">
                {alunosEnturmados.length === 0
                  ? 'Nenhum estudante enturmado nesta turma até o momento.'
                  : 'Nenhum estudante encontrado para essa busca.'}
              </div>
            ) : (
              <div className="sirede-enturmacao-lista">
                {enturmadosVisiveis.map((student) => {
                  const encerrado = alunosEncerrados.has(student.id);
                  const filiacao1 = student.filiacao?.find(
                    (f) => (f.tipo as string) === 'Mãe' || (f.tipo as string) === 'MÃE',
                  )?.nome || student.filiacao?.[0]?.nome || '—';
                  return (
                    <article key={student.id} className="sirede-estudante-lista-card">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h4 className="font-black text-slate-900 break-words">{student.nomeCompleto}</h4>
                          <span className={`rounded px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${encerrado ? 'bg-slate-300 text-slate-700' : 'bg-[#12a437] text-white'}`}>
                            {encerrado ? 'ENCERRADO' : 'Ativo'}
                          </span>
                          {registroEnturmadoPorAluno.get(student.id)?.remanejado && (
                            <span className="rounded bg-[#0c326f] px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">
                              REMANEJADO
                            </span>
                          )}
                        </div>
                        <div className="sirede-estudante-lista-detalhes">
                          <span>Matrícula <strong>{student.codigoSimade || 'Não informado'}</strong></span>
                          <span>INEP <strong>{student.codigoInep || '—'}</strong></span>
                          <span>Nascimento <strong>{student.dataNascimento ? formatDateToDisplay(student.dataNascimento) : '—'}</strong></span>
                          <span>Filiação 1 <strong>{filiacao1}</strong></span>
                        </div>
                      </div>
                      <div className="sirede-estudante-lista-acoes">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedStudentForRemanejar(student);
                            setIsRemanejarModalOpen(true);
                          }}
                          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-[#0c326f]/30 bg-white px-3.5 py-2.5 text-xs font-extrabold text-[#0c326f] cursor-pointer hover:bg-[#eef4fb]"
                        >
                          <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />
                          Remanejar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedStudentForCancelar(student);
                            setIsCancelarModalOpen(true);
                          }}
                          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3.5 py-2.5 text-xs font-extrabold text-rose-700 cursor-pointer hover:bg-rose-50"
                        >
                          <XCircle className="h-4 w-4" aria-hidden="true" />
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleOpenHistorico(student)}
                          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-extrabold text-slate-700 cursor-pointer hover:bg-slate-50"
                        >
                          <History className="h-4 w-4" aria-hidden="true" />
                          Histórico
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Rodapé da ação em lote, só com seleção. */}
          {selectedSemEnturmacaoIds.length > 0 && (
            <div className="sirede-enturmacao-rodape flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#b9d0ea] bg-white p-3.5 shadow-lg">
              <p className="text-xs font-bold text-slate-700">
                {selectedSemEnturmacaoIds.length} estudante(s) selecionado(s)
              </p>
              <button
                type="button"
                onClick={() => handleOpenEnturmarModal()}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#12a437] px-5 py-2.5 text-xs font-black uppercase tracking-wide text-white cursor-pointer hover:bg-[#0e8a2e]"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                Enturmar estudantes
              </button>
            </div>
          )}
        </div>
      )}

      <EnturmarModal
        isOpen={isEnturmarModalOpen}
        onClose={() => setIsEnturmarModalOpen(false)}
        selectedStudents={selectedStudentsForEnturmar}
        availableTurmas={turmas}
        activeSchool={activeSchool}
        periodoLetivo={{ id: periodoAnoLetivoSelecionado(activeSchool.id), nome: '' }}
        currentEnturmacoes={enturmacoes}
        currentUser={userName}
        onConfirm={handleConfirmEnturmarModal}
      />

      <RemanejarModal
        isOpen={isRemanejarModalOpen}
        onClose={() => setIsRemanejarModalOpen(false)}
        student={selectedStudentForRemanejar}
        availableTurmas={turmas}
        activeSchool={activeSchool}
        periodoLetivo={{ id: periodoAnoLetivoSelecionado(activeSchool.id), nome: '' }}
        currentEnturmacoes={enturmacoes}
        currentUser={userName}
        onConfirm={handleConfirmRemanejar}
      />

      <CancelarModal
        isOpen={isCancelarModalOpen}
        onClose={() => setIsCancelarModalOpen(false)}
        student={selectedStudentForCancelar}
        activeSchool={activeSchool}
        periodoLetivo={{ id: periodoAnoLetivoSelecionado(activeSchool.id), nome: '' }}
        currentUser={userName}
        onConfirm={handleConfirmCancelar}
      />

      <HistoricoModal
        isOpen={isHistoricoModalOpen}
        onClose={() => setIsHistoricoModalOpen(false)}
        student={selectedStudentForHistorico}
        logs={studentHistoryLogs}
      />
    </div>
  );
};
