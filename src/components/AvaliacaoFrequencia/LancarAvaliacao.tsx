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
import { AulasDisciplinaModal, FaltaCalendarioModal } from './AulasFaltasManual';
import { aplicarFaltasPendentes, contagemPendente, FaltaPendente, fetchFaltasPendentesServidor, salvarFaltaPendenteServidor } from '../../lib/aulasFaltasManualApi';
import {
  excluirRecuperacaoFinalPorAlteracaoDeNota,
  fetchContextoRecuperacaoFinal,
  registrarRecuperacaoFinalSecretaria,
  type Recuperacao,
} from '../../lib/recuperacoesApi';
import { garantirSessaoAuth, getSupabaseClient, isSupabaseReady } from '../../lib/supabase';
import { enterParaBaixo } from '../../lib/enterParaBaixo';
import { alunoMatriculaEncerrada, rotuloD, rotuloDAnoTodo, tituloRotuloD, classeRotuloD, notaAbaixoMedia, faltaAcimaLimite } from '../../lib/resultadosApi';
import { useDirty } from '../../hooks/useDirty';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';
import { LegendaPlanilha } from './LegendaPlanilha';
import { CardMensagem } from '../ui/ToastPadrao';
import { EditorJustificativa, textoPuroJustificativa } from '../ui/EditorJustificativa';
import { confirmarAcao, iniciarProcessando, mostrarToast, type LinhaTabelaToast } from '../../lib/toastGlobal';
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

// Reclassificação de frequência na recuperação final: em nota vira mini
// lista suspensa, sem lançar nota e sem abonar falta. O registro fica
// nas observações do encerramento (mesma tabela/função do chat do olho),
// com marcador por aluno+disciplina; vale o registro mais recente.
type OpcaoReclassificacao = '' | 'aprovado' | 'reprovado' | 'nao-realizada' | 'outros';
interface DecisaoReclassificacao { opcao: OpcaoReclassificacao; outro: string; }
const ROTULO_RECLASSIFICACAO: Record<Exclude<OpcaoReclassificacao, ''>, string> = {
  aprovado: 'RECLASSIFICAÇÃO DE FREQUÊNCIA - APROVADO',
  reprovado: 'RECLASSIFICAÇÃO DE FREQUÊNCIA - REPROVADO',
  'nao-realizada': 'RECLASSIFICAÇÃO DE FREQUÊNCIA - NÃO REALIZADA',
  outros: 'RECLASSIFICAÇÃO DE FREQUÊNCIA - OUTROS',
};

export const LancarAvaliacao: React.FC<LancarAvaliacaoProps> = ({
  turma,
  student,
  disciplinaSelecionada,
  currentUser,
  onShowToast,
  onBack,
}) => {
  // --- PERÍODOS VINDAS DO BANCO ---
  const [parametro, setParametro] = useState<ParametroAcademico | null>(null);
  const [divisoes, setDivisoes] = useState<DivisaoAcademica[]>([]);
  const [selectedDivisaoId, setSelectedDivisaoId] = useState<string>('');
  const [parametroError, setParametroError] = useState<string | null>(null);

  // --- DADOS REAIS (PostgREST) ---
  const [dbStudents, setDbStudents] = useState<GridAluno[]>([]);
  const [dbDisciplinas, setDbDisciplinas] = useState<GridDisciplina[]>([]);
  const [dbAulasInfo, setDbAulasInfo] = useState<GridAulasInfo>({ aulasDadasMap: {}, aulasPrevistasMap: {}, aulasPendentesMap: {} });
  const [dbTotais, setDbTotais] = useState<Record<string, TotalLinha>>({});
  // Totais de todos os períodos (chave aluno_td|divisaoId) para a coluna
  // TOTAL: nota final do ano inteiro, editável ajustando a nota da
  // período atual pela diferença.
  const [dbTotaisAno, setDbTotaisAno] = useState<Record<string, number | null>>({});
  const [totalEditando, setTotalEditando] = useState<Record<string, string>>({});
  const [dbFaltas, setDbFaltas] = useState<GridFaltaMap>({});
  const [disciplinasFechadas, setDisciplinasFechadas] = useState<Record<string, string | null>>({});
  const [gridError, setGridError] = useState<string | null>(null);
  const [isLoadingGrid, setIsLoadingGrid] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [reloadToken, setReloadToken] = useState<number>(0);

  // Edições locais ainda não gravadas
  const [cells, setCells] = useState<Record<string, CelulaEdicao>>({});
  // Linha de base do botão salvar: o que veio do banco. Sem diferença,
  // salvar fica inabilitado; desfazer a alteração inabilita de novo.
  const [cellsIniciais, setCellsIniciais] = useState<Record<string, CelulaEdicao>>({});
  const [justificativasIniciais, setJustificativasIniciais] = useState<Record<string, string>>({});

  // Recuperação final (período com recuperacao_final=true): a secretaria
  // também lança a nota, pelas mesmas regras do SIDEGE. Nas demais
  // períodos a nota continua somente leitura.
  const [dbNotasIniciais, setDbNotasIniciais] = useState<Record<string, number | null>>({});
  const [dbRecuperacoes, setDbRecuperacoes] = useState<Record<string, Recuperacao>>({});
  const [dbSomaOriginal, setDbSomaOriginal] = useState<Record<string, number>>({});
  // Frequência do ano todo (períodos normais) para o D da recuperação final.
  const [dbFaltasAno, setDbFaltasAno] = useState<Record<string, number>>({});
  const [dbDadasAno, setDbDadasAno] = useState<Record<string, number>>({});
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
  // Incluídos por estudante+disciplina (chave aluno_td), além da lista por estudante.
  const [incluidosRecCelula, setIncluidosRecCelula] = useState<string[]>([]);
  const [decisoesReclass, setDecisoesReclass] = useState<Record<string, DecisaoReclassificacao>>({});
  const [decisoesReclassIniciais, setDecisoesReclassIniciais] = useState<Record<string, DecisaoReclassificacao>>({});
  const [discAulasAberta, setDiscAulasAberta] = useState<GridDisciplina | null>(null);
  const [faltaAberta, setFaltaAberta] = useState<{ aluno: GridAluno; disc: GridDisciplina } | null>(null);
  const [faltasPendentesEdits, setFaltasPendentesEdits] = useState<Record<string, FaltaPendente>>({});
  const [faltasPendentesIniciais, setFaltasPendentesIniciais] = useState<Record<string, FaltaPendente>>({});

  // Permissão: somente Secretaria/Direção/Admin podem editar frequência e,
  // no período de recuperação final, a nota da recuperação.
  const userRole = (currentUser?.role || '').toLowerCase();
  const podeEditarTotais =
    userRole.includes('secretaria') ||
    userRole.includes('diretor') ||
    userRole.includes('admin');

  const divisaoAtual = divisoes.find((d) => d.id === selectedDivisaoId) || null;
  const ehRecuperacaoFinal = divisaoAtual?.recuperacaoFinal === true;
  const podeEditarNotaRecuperacao = podeEditarTotais && ehRecuperacaoFinal;
  const { dirty: hasUnsavedChanges } = useDirty(
    { cells, justificativas, faltasPendentesEdits, decisoesReclass },
    { cells: cellsIniciais, justificativas: justificativasIniciais, faltasPendentesEdits: faltasPendentesIniciais, decisoesReclass: decisoesReclassIniciais }
  );
  // Teto da nota da recuperação: soma dos valores dos períodos normais
  // (escala anual); sem elas, o valor da própria período.
  const somaMaximaAnual = divisoes
    .filter((d) => !d.recuperacaoFinal)
    .reduce((acc, d) => acc + d.valorDivisao, 0);
  const notaMaximaRecuperacao =
    somaMaximaAnual > 0 ? somaMaximaAnual : divisaoAtual?.valorDivisao ?? 100;
  // Justificativa é só da inclusão manual: aluno incluído pelo card
  // nesta sessão ou recuperação já registrada com justificativa.
  // Elegível automática (só abaixo da média) e disciplina sem
  // recuperação não mostram campo de justificativa. Frequência abaixo
  // de 75% é reclassificação no Encerramento, sem nota aqui.
  const precisaJustificativa = (alunoId: string, tdId: string) => {
    if (!ehRecuperacaoFinal) return false;
    const key = cellKey(alunoId, tdId);
    return incluidosRecCelula.includes(key) || !!dbRecuperacoes[key]?.justificativa;
  };
  // Recuperação naquela disciplina: só nota abaixo da média, inclusão
  // manual ou registro manual já existente. RF (frequência) não libera
  // campo de nota: reclassificação é decidida no Encerramento.
  const temRecuperacaoNaDisciplina = (alunoId: string, tdId: string) => {
    if (!ehRecuperacaoFinal) return true;
    const key = cellKey(alunoId, tdId);
    if (incluidosRecCelula.includes(key) || dbRecuperacoes[key]?.justificativa) return true;
    const soma = dbSomaOriginal[key];
    // Mesma média do D: configurada, ou 60% da escala anual quando a
    // configuração não traz média. D RC e campo liberado andam juntos.
    const mediaAnual = mediaMinimaAnual ?? (somaMaximaAnual > 0 ? somaMaximaAnual * 0.6 : null);
    return soma !== undefined && mediaAnual !== null && soma < mediaAnual;
  };
  // Reclassificação na disciplina: frequência do ano abaixo de 75%.
  const temReclassificacaoNaDisciplina = (alunoId: string, tdId: string) =>
    ehRecuperacaoFinal && faltaAcimaLimite(dbFaltasAno[cellKey(alunoId, tdId)], dbDadasAno[tdId]);
  // Nota fechada: soma do ano já na média ou recuperação lançada que
  // fecha a média. Recuperação + reclassificação juntas: primeiro a
  // recuperação pela nota; a lista de reclassificação só aparece depois
  // que a nota fecha.
  const notaFechadaRecuperacao = (alunoId: string, tdId: string) => {
    const key = cellKey(alunoId, tdId);
    const soma = dbSomaOriginal[key];
    const mediaAnual = mediaMinimaAnual ?? (somaMaximaAnual > 0 ? somaMaximaAnual * 0.6 : null);
    if (soma === undefined || mediaAnual === null) return false;
    const notaRec = temRecuperacaoNaDisciplina(alunoId, tdId) ? cells[key]?.nota ?? null : null;
    return Math.max(soma, notaRec ?? soma) >= mediaAnual;
  };
  const mostrarListaReclassificacao = (alunoId: string, tdId: string) =>
    temReclassificacaoNaDisciplina(alunoId, tdId) && notaFechadaRecuperacao(alunoId, tdId);

  // Fechamento é registro administrativo: não bloqueia a edição de notas/faltas.
  const divisaoFechada = divisaoAtual ? divisaoEstaFechada(divisaoAtual) : false;
  const disciplinaFechada = (tdId: string) =>
    divisaoFechada || Object.prototype.hasOwnProperty.call(disciplinasFechadas, tdId);

  // 1. Carrega o parâmetro pedagógico (períodos + valores) da turma.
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

  // 2. Carrega alunos, disciplinas, totais, faltas e aulas do período selecionado.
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

      const divisoesNormais = (parametro?.divisoes ?? divisoes).filter((d) => !d.recuperacaoFinal);
      const [resTotais, resFaltas, resFech, resRecFinal, resFaltasAno, resTotaisAno] = await Promise.all([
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
        divisaoAtual.recuperacaoFinal
          ? Promise.all(divisoesNormais.map((d) => fetchFaltasEAulasGrid(tdIds, turma.id, d)))
          : Promise.resolve([]),
        Promise.all((parametro?.divisoes ?? divisoes).map((d) => fetchTotaisDaDivisao(tdIds, d))),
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

      let aulasInfo = resFaltas.aulasInfo;
      let faltasMap = resFaltas.faltasMap;
      // Professor fechou no SIDEGE: pendência deste aparelho aplica agora,
      // cruzando com as chamadas já gravadas (sem duplicar).
      const buscaPendentes = await fetchFaltasPendentesServidor(turma.escolaId, turma.id, divisaoAtual.id);
      if (!active) return;
      if (buscaPendentes.error) setGridError((prev) => prev ?? `Faltas pendentes: ${buscaPendentes.error}`);
      const pendentesDivisao = buscaPendentes.data;
      if (pendentesDivisao.some((x) => fechMap[x.turmaDisciplinaId] !== undefined)) {
        const aplicou = await aplicarFaltasPendentes({ escolaId: turma.escolaId, turmaId: turma.id, divisao: divisaoAtual, turmaDisciplinaIds: tdIds });
        if (!active) return;
        if (aplicou.success && aplicou.aplicadas > 0) {
          const refeito = await fetchFaltasEAulasGrid(tdIds, turma.id, divisaoAtual);
          if (!active) return;
          aulasInfo = refeito.aulasInfo; faltasMap = refeito.faltasMap;
        }
      }
      const pendentesRestantes = (await fetchFaltasPendentesServidor(turma.escolaId, turma.id, divisaoAtual.id)).data;
      if (!active) return;
      const pendentesMap: Record<string, FaltaPendente> = {};
      pendentesRestantes.forEach((x) => { pendentesMap[cellKey(x.alunoId, x.turmaDisciplinaId)] = x; });
      setFaltasPendentesEdits(pendentesMap);
      setFaltasPendentesIniciais(pendentesMap);

      const initialCells: Record<string, CelulaEdicao> = {};
      const notasIniciais: Record<string, number | null> = {};
      resAlunos.data.forEach((aluno) => {
        resDisc.data.forEach((disc) => {
          const key = cellKey(aluno.id, disc.turmaDisciplinaId);
          const aulasDadas = aulasInfo.aulasDadasMap[disc.turmaDisciplinaId] ?? 0;
          // Na recuperação final o campo é só a nota da recuperação já
          // registrada. Sem registro fica vazio: nunca mandar o total
          // oficial como se fosse nota de recuperação, principalmente
          // em disciplina sem recuperação para aquele aluno.
          const notaInicial = divisaoAtual.recuperacaoFinal
            ? resRecFinal?.registros[key]?.notaRecuperacao ?? null
            : totaisMap[key]?.total ?? null;
          notasIniciais[key] = notaInicial;
          initialCells[key] = {
            nota: notaInicial,
            falta: aulasDadas > 0 || pendentesMap[key] ? (faltasMap[key] ?? 0) + contagemPendente(pendentesMap[key]) : null,
          };
        });
      });

      // Faltas/aulas dadas do ano todo (só períodos normais).
      const faltasAno: Record<string, number> = {};
      const dadasAno: Record<string, number> = {};
      for (const resAno of resFaltasAno) {
        Object.entries(resAno.faltasMap).forEach(([key, qtd]) => {
          faltasAno[key] = (faltasAno[key] ?? 0) + Number(qtd ?? 0);
        });
        Object.entries(resAno.aulasInfo.aulasDadasMap).forEach(([tdId, qtd]) => {
          dadasAno[tdId] = (dadasAno[tdId] ?? 0) + Number(qtd ?? 0);
        });
      }
      // Decisões de reclassificação já registradas (observações do
      // encerramento, marcador por aluno+disciplina; mais recente vale).
      let decisoesCarregadas: Record<string, DecisaoReclassificacao> = {};
      if (divisaoAtual.recuperacaoFinal) {
        try {
          const clientObs = getSupabaseClient();
          const sessaoObs = clientObs ? await garantirSessaoAuth() : null;
          if (clientObs && sessaoObs) {
            const { data: dadosObs } = await clientObs.functions.invoke('encerramento-observacoes', {
              body: { acao: 'listar', escola_id: turma.escolaId, turma_id: turma.id },
            });
            const listaObs = Array.isArray(dadosObs?.observacoes) ? dadosObs.observacoes : [];
            const ordenadas = [...listaObs].sort((a: any, b: any) =>
              String(a.criado_em ?? '').localeCompare(String(b.criado_em ?? '')));
            for (const o of ordenadas) {
              const texto = String(o.texto ?? '');
              const m = texto.match(/\[RECLASSIFICACAO_FREQUENCIA td=([^\]]+)\]\s*(APROVADO|REPROVADO|NAO REALIZADA|OUTROS)(?::\s*([\s\S]*))?/);
              if (!m) continue;
              const chaveObs = cellKey(String(o.aluno_id), m[1]);
              const opcao: OpcaoReclassificacao = m[2] === 'APROVADO' ? 'aprovado'
                : m[2] === 'REPROVADO' ? 'reprovado'
                : m[2] === 'NAO REALIZADA' ? 'nao-realizada' : 'outros';
              decisoesCarregadas[chaveObs] = { opcao, outro: (m[3] ?? '').trim() };
            }
          }
        } catch { /* sem registro anterior: lista nasce vazia */ }
      }
      if (!active) return;
      setDecisoesReclass(decisoesCarregadas);
      setDecisoesReclassIniciais(decisoesCarregadas);
      setDbFaltasAno(faltasAno);
      setDbDadasAno(dadasAno);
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
      const totaisAnoMap: Record<string, number | null> = {};
      (parametro?.divisoes ?? divisoes).forEach((div, i) => {
        resTotaisAno[i]?.data.forEach((row) => {
          totaisAnoMap[`${cellKey(row.alunoId, row.turmaDisciplinaId)}|${div.id}`] = row.total;
        });
      });
      setDbTotaisAno(totaisAnoMap);
      setTotalEditando({});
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
  // abaixo da média anual, quem já tem recuperação manual registrada e
  // quem foi incluído manualmente com justificativa. RF não entra aqui.
  const disciplinasVisiveisRec = disciplinaSelecionada ? dbDisciplinas.filter((d) => d.nome === disciplinaSelecionada.nome) : dbDisciplinas;
  const elegivelRecuperacao = (alunoId: string) =>
    disciplinasVisiveisRec.some((disc) => {
      const key = cellKey(alunoId, disc.turmaDisciplinaId);
      if (dbRecuperacoes[key]?.justificativa) return true;
      const soma = dbSomaOriginal[key];
      const mediaAnual = mediaMinimaAnual ?? (somaMaximaAnual > 0 ? somaMaximaAnual * 0.6 : null);
      return soma !== undefined && mediaAnual !== null && soma < mediaAnual;
    });
  const alunosPlanilha = ehRecuperacaoFinal
    ? displayStudents.filter((st) => elegivelRecuperacao(st.id) || incluidosRec.includes(st.id) ||
        disciplinasVisiveisRec.some((d) => temReclassificacaoNaDisciplina(st.id, d.turmaDisciplinaId)))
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

  // TOTAL: nota final do ano inteiro na disciplina. Período comum: soma
  // dos períodos normais (a atual entra com o valor digitado na tela) e,
  // se já há recuperação final registrada e a nota do período não foi
  // alterada, vale a maior nota. Recuperação final: maior entre a soma
  // original do ano e a nota da recuperação.
  const totalAnoCelula = (alunoId: string, tdId: string): { total: number; somaOutras: number } | null => {
    const key = cellKey(alunoId, tdId);
    const cell = cells[key];
    if (ehRecuperacaoFinal) {
      const soma = dbSomaOriginal[key];
      if (soma === undefined) return null;
      const rec = temRecuperacaoNaDisciplina(alunoId, tdId) ? cell?.nota : null;
      return { total: Math.max(soma, rec ?? soma), somaOutras: soma };
    }
    let somaOutras = 0;
    let algumaLancada = false;
    for (const div of divisoes) {
      if (div.recuperacaoFinal || div.id === divisaoAtual?.id) continue;
      const v = dbTotaisAno[`${key}|${div.id}`];
      if (v !== null && v !== undefined) { somaOutras += v; algumaLancada = true; }
    }
    const notaAtual = cell?.nota ?? null;
    if (notaAtual === null && !algumaLancada) return null;
    let total = somaOutras + (notaAtual ?? 0);
    const divRec = divisoes.find((d) => d.recuperacaoFinal);
    const recNota = divRec ? dbTotaisAno[`${key}|${divRec.id}`] : null;
    // Nota do período alterado exclui a recuperação final ao salvar:
    // a prévia do TOTAL já não conta a recuperação antiga.
    if (recNota !== null && recNota !== undefined && notaAtual === (dbNotasIniciais[key] ?? null)) {
      total = Math.max(total, recNota);
    }
    return { total, somaOutras };
  };

  // Editar o TOTAL ajusta a nota do período atual pela diferença (na
  // recuperação final, ajusta a nota da recuperação). O salvar, a
  // contagem de alunos alterados e a exclusão automática da recuperação
  // final seguem o fluxo que já existe para a nota do período.
  const handleTotalChange = (alunoId: string, tdId: string, rawVal: string) => {
    const key = cellKey(alunoId, tdId);
    setTotalEditando((prev) => ({ ...prev, [key]: rawVal }));
    if (!podeEditarTotais || !divisaoAtual) return;
    const alunoCelula = displayStudents.find((a) => a.id === alunoId);
    if (alunoCelula && alunoMatriculaEncerrada(alunoCelula)) return;
    const parsed = parseFloat(rawVal.replace(',', '.'));
    if (rawVal.trim() === '' || isNaN(parsed)) return;
    const tetoAno = somaMaximaAnual > 0 ? somaMaximaAnual : notaMaximaRecuperacao;
    const totalDesejado = Math.min(Math.max(parsed, 0), tetoAno);
    let novaNota: number;
    if (ehRecuperacaoFinal) {
      if (!temRecuperacaoNaDisciplina(alunoId, tdId)) return;
      novaNota = Math.min(totalDesejado, notaMaximaRecuperacao);
    } else {
      const info = totalAnoCelula(alunoId, tdId);
      const somaOutras = info?.somaOutras ?? 0;
      novaNota = Math.min(Math.max(totalDesejado - somaOutras, 0), divisaoAtual.valorDivisao);
    }
    novaNota = Math.round(novaNota * 100) / 100;
    setCells((prev) => ({
      ...prev,
      [key]: { ...(prev[key] ?? { nota: null, falta: null }), nota: novaNota },
    }));
  };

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
    // Aluno encerrado: nenhuma alteração de nota/frequência.
    const alunoCelula = displayStudents.find((a) => a.id === alunoId);
    if (alunoCelula && alunoMatriculaEncerrada(alunoCelula)) return;
    // Mini tela edita nota e falta. Na recuperação final valem as regras
    // dela; no período comum, alterar nota existente exclui a recuperação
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
        // Sem recuperação naquela disciplina, nada é enviado: campo
        // bloqueado não vira nota de recuperação ao salvar.
        if (!temRecuperacaoNaDisciplina(aluno.id, disc.turmaDisciplinaId)) continue;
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

  const decisoesReclassAlteradas = () => {
    if (!ehRecuperacaoFinal || !podeEditarTotais) return [];
    const alteradas: { alunoId: string; alunoNome: string; disc: GridDisciplina; decisao: DecisaoReclassificacao }[] = [];
    for (const aluno of displayStudents) {
      if (alunoMatriculaEncerrada(aluno)) continue;
      for (const disc of dbDisciplinas) {
        if (!mostrarListaReclassificacao(aluno.id, disc.turmaDisciplinaId)) continue;
        const key = cellKey(aluno.id, disc.turmaDisciplinaId);
        const atual = decisoesReclass[key] ?? { opcao: '' as OpcaoReclassificacao, outro: '' };
        const inicial = decisoesReclassIniciais[key] ?? { opcao: '' as OpcaoReclassificacao, outro: '' };
        if (atual.opcao !== inicial.opcao || atual.outro.trim() !== inicial.outro.trim()) {
          alteradas.push({ alunoId: aluno.id, alunoNome: aluno.nome_completo, disc, decisao: atual });
        }
      }
    }
    return alteradas;
  };

  const handleRequestSave = async () => {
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
    for (const item of decisoesReclassAlteradas()) {
      if (item.decisao.opcao === 'outros' && item.decisao.outro.trim().length < 3) {
        onShowToast(
          `${item.alunoNome} (${item.disc.nome}): em RECLASSIFICAÇÃO DE FREQUÊNCIA - OUTROS, escreva o que foi decidido.`,
          'warning'
        );
        return;
      }
    }
    // Fluxo único: Atenção → Processando → Sucesso/Erro, sem o modal antigo.
    const alunosComNotaAlterada = new Set(
      (ehRecuperacaoFinal ? notasRecuperacaoAlteradas() : notasDivisaoAlteradas()).map((item) => item.alunoId)
    ).size;
    const detalhes = ehRecuperacaoFinal
      ? [
          `Estudantes com nota da recuperação alterada: ${alunosComNotaAlterada}.`,
          `Reclassificações de frequência alteradas: ${decisoesReclassAlteradas().length} (sem lançar nota e sem abonar falta).`,
          'Maior nota valendo, nota original preservada e inclusão manual somente com justificativa.',
        ]
      : [
          `Estudantes com nota alterada: ${alunosComNotaAlterada}.`,
          'Alterar nota já existente exclui automaticamente o registro de recuperação final daquele estudante/disciplina.',
          'Primeiro lançamento não exclui nada.',
        ];
    const resposta = await confirmarAcao({
      mensagem: ehRecuperacaoFinal
        ? `Deseja salvar a recuperação final e a frequência neste período (${divisaoAtual?.nome || ''})?`
        : `Deseja salvar notas e faltas neste período (${divisaoAtual?.nome || ''})?`,
      detalhes,
      rotuloConfirmar: 'Confirmar e salvar',
    });
    if (resposta.confirmado) await executeSave();
  };

  const executeSave = useCallback(async () => {
    if (!divisaoAtual) return;
    iniciarProcessando();
    setIsSaving(true);

    // Faltas: pendentes até o fechamento do período. Período já fechada
    // (aqui ou pelo professor no SIDEGE) aplica às chamadas cruzando com
    // o que já existe, sem duplicar.
    const faltasAlteradas = (Object.entries(faltasPendentesEdits) as [string, FaltaPendente][]).filter(
      ([key, pend]) => JSON.stringify(pend) !== JSON.stringify(faltasPendentesIniciais[key])
    );
    const mensagens: string[] = [];
    let houveErro = false;
    if (faltasAlteradas.length > 0) {
      const resultadosPendentes = await Promise.all(
        faltasAlteradas.map(([, pend]) => salvarFaltaPendenteServidor(turma.escolaId, pend))
      );
      const falhasPendentes = resultadosPendentes.filter((r) => !r.success);
      if (falhasPendentes.length > 0) {
        houveErro = true;
        mensagens.push(`Faltas pendentes não guardadas no servidor (${falhasPendentes[0].error}); ficaram neste aparelho para não perder.`);
      }
      const algumaFechada = faltasAlteradas.some(([, pend]) => disciplinaFechada(pend.turmaDisciplinaId));
      if (algumaFechada) {
        const res = await aplicarFaltasPendentes({ escolaId: turma.escolaId, turmaId: turma.id, divisao: divisaoAtual, turmaDisciplinaIds: dbDisciplinas.map((d) => d.turmaDisciplinaId) });
        if (!res.success) { houveErro = true; mensagens.push(`Faltas: ${res.error}`); }
        else mensagens.push('Faltas aplicadas às chamadas (período fechada), cruzadas com o SIDEGE.');
      } else {
        mensagens.push(`Faltas de ${faltasAlteradas.length} estudante(s)/disciplina(s) guardadas no servidor como pendentes: só vão para as chamadas/SIDEGE no fechamento do período.`);
      }
    }

    // Recuperação final: um aluno por vez; falha num não para os seguintes.
    const alteradas = notasRecuperacaoAlteradas();
    let recuperacoesGravadas = 0;
    const falhasRecuperacao: string[] = [];
    // Tabela do card de resultado: aluno | disciplina | resultado.
    const linhasRecuperacao: LinhaTabelaToast[] = [];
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
        linhasRecuperacao.push({
          aluno: item.alunoNome,
          disciplina: item.disc.nome,
          resultado: 'Não gravada',
          motivo: res.error.includes('não elegível automaticamente')
            ? 'Não elegível automaticamente — inclusão manual com justificativa.'
            : res.error,
          ok: false,
        });
      } else {
        recuperacoesGravadas += 1;
        linhasRecuperacao.push({
          aluno: item.alunoNome,
          disciplina: item.disc.nome,
          resultado: 'Gravada',
          ok: true,
        });
      }
    }
    if (recuperacoesGravadas > 0) {
      mensagens.push(
        `Recuperação final gravada para ${recuperacoesGravadas} estudante(s)/disciplina(s), com a maior nota valendo e a nota original preservada.`
      );
    }
    if (falhasRecuperacao.length > 0) {
      houveErro = true;
      mensagens.push(
        `Recuperação final não gravada para ${falhasRecuperacao.length} estudante(s)/disciplina(s).`
      );
    }

    // Reclassificação de frequência: registra a decisão nas observações
    // do encerramento (autor e data no servidor), sem nota e sem abono.
    const decisoesAlteradas = decisoesReclassAlteradas();
    let reclassificacoesGravadas = 0;
    for (const item of decisoesAlteradas) {
      if (!item.decisao.opcao) continue;
      const clientObs = getSupabaseClient();
      const sessaoObs = clientObs ? await garantirSessaoAuth() : null;
      if (!clientObs || !sessaoObs) {
        houveErro = true;
        mensagens.push(`Reclassificação de ${item.alunoNome} (${item.disc.nome}) não gravada: sessão não estabelecida.`);
        continue;
      }
      const rotulo = ROTULO_RECLASSIFICACAO[item.decisao.opcao];
      const codigo = item.decisao.opcao === 'aprovado' ? 'APROVADO'
        : item.decisao.opcao === 'reprovado' ? 'REPROVADO'
        : item.decisao.opcao === 'nao-realizada' ? 'NAO REALIZADA' : 'OUTROS';
      const texto = `[RECLASSIFICACAO_FREQUENCIA td=${item.disc.turmaDisciplinaId}] ${codigo}` +
        (item.decisao.opcao === 'outros' ? `: ${item.decisao.outro.trim()}` : '') +
        `\n${rotulo} — ${item.disc.nome}. Frequência do ano abaixo de 75%: nota e faltas mantidas como estão, sem abono. Registrado em Avaliações, na recuperação final.`;
      const { data: dadosObs, error: erroObs } = await clientObs.functions.invoke('encerramento-observacoes', {
        body: { acao: 'criar', escola_id: turma.escolaId, turma_id: turma.id, aluno_id: item.alunoId, texto },
      });
      if (erroObs || !dadosObs?.observacao) {
        houveErro = true;
        mensagens.push(`Reclassificação de ${item.alunoNome} (${item.disc.nome}) não gravada. Tente novamente.`);
      } else {
        reclassificacoesGravadas += 1;
      }
    }
    if (reclassificacoesGravadas > 0) {
      mensagens.push(`Reclassificação de frequência registrada para ${reclassificacoesGravadas} estudante(s)/disciplina(s), sem lançar nota e sem abonar falta.`);
    }

    // Nota do período comum alterada na mini tela: grava a oficial e, se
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
    if (notasGravadas > 0) mensagens.push(`Nota gravada para ${notasGravadas} estudante(s)/disciplina(s) neste período.`);
    if (recuperacoesExcluidas > 0) {
      mensagens.push(`Registro de recuperação final excluído automaticamente para ${recuperacoesExcluidas} estudante(s)/disciplina(s), porque a nota do período foi alterada.`);
    }

    if (faltasAlteradas.length === 0 && alteradas.length === 0 && notasDivisao.length === 0 && decisoesAlteradas.length === 0) {
      mensagens.push(
        ehRecuperacaoFinal
          ? 'Nenhuma alteração de frequência ou de nota da recuperação a gravar.'
          : 'Nenhuma alteração de nota ou frequência a gravar.'
      );
    }

    setIsSaving(false);

    if (linhasRecuperacao.length > 0) {
      // Resultado da recuperação em tabela no card (rola dentro,
      // cabe na tela sem reduzir o zoom), resumo curto em cima.
      mostrarToast(mensagens.join(' '), houveErro ? 'warning' : 'success', undefined, linhasRecuperacao);
    } else if (houveErro) {
      onShowToast(mensagens.join(' | '), 'warning');
    } else {
      onShowToast(mensagens.join(' '), 'success');
    }

    // Erro: não recarrega, para não apagar o que foi digitado; o botão
    // continua habilitado (dirty) para tentar salvar de novo.
    if (!houveErro) setReloadToken((n) => n + 1);
  }, [divisaoAtual, displayStudents, dbDisciplinas, dbFaltas, dbAulasInfo, cells, faltasPendentesEdits, faltasPendentesIniciais, disciplinasFechadas, divisaoFechada, onShowToast, turma.id, dbNotasIniciais, dbRecuperacoes, dbSomaOriginal, mediaMinimaAnual, justificativas, incluidosRecCelula, decisoesReclass, decisoesReclassIniciais, dbFaltasAno, dbDadasAno, ehRecuperacaoFinal, podeEditarNotaRecuperacao, podeEditarTotais, notaMaximaRecuperacao, dbTotais]);


  return (
    <div className="space-y-6 sirede-avaliacao">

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
            <span>Lançar Aulas e Notas (SIREDE)</span>
            <span className="text-xs font-extrabold bg-emerald-100 text-emerald-900 border border-emerald-300 px-2.5 py-0.5 rounded-full uppercase">
              {ehRecuperacaoFinal ? 'Recuperação Final + Frequência (SIREDE)' : 'Frequência (SIREDE)'}
            </span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">

          <button
            type="button"
            data-sirede-confirmacao-propria="true" onClick={handleRequestSave}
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
            <p className="font-black uppercase tracking-wider">Período fechada (registro administrativo)</p>
            <p className="font-semibold">
              {divisaoFechada
                ? `A período "${divisaoAtual.nome}" está com situação "${divisaoAtual.situacao || 'não ativa'}".`
                : 'Há disciplinas com fechamento registrado neste período.'}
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
            <p className="font-black uppercase tracking-wider">Períodos acadêmicos não configuradas</p>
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
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Ano Letivo</span>
            <span className="font-mono font-bold text-slate-800">{turma.anoLetivo || '—'}</span>
          </div>

          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Ano Letivo</span>
            <span className="font-bold text-slate-800">{turma.periodoLetivo || '—'}</span>
          </div>

          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Tipo de Ensino</span>
            <span className="font-bold text-slate-800">{turma.tipoEnsino || '—'}</span>
          </div>

          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Etapa agregada</span>
            <span className="font-bold text-slate-800">{turma.nivel || '—'}</span>
          </div>

          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Etapa de ensino</span>
            <span className="font-bold text-slate-800">{turma.etapa || '—'}</span>
          </div>

          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Turno</span>
            <span className="font-bold text-slate-800">{turma.turno || '—'}</span>
          </div>
        </div>
      </div>

      {/* BLOCO 2: Período da Turma */}
      <div className="space-y-4">
        <div className="flex items-center space-x-2 pb-1">
          <Layers className="w-4 h-4 text-sky-700" />
          <h2 className="text-xs font-extrabold text-sky-950 uppercase tracking-wider">
            Período da Turma — Frequência e Nota Final (SIREDE)
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs items-center">
          <div>
            <label className="block text-xs font-extrabold text-sky-900 mb-1.5">
              Selecione o Período:
            </label>
            <select
              value={selectedDivisaoId}
              onChange={(e) => setSelectedDivisaoId(e.target.value)}
              disabled={divisoes.length === 0}
              className="w-full px-4 py-2.5 text-xs font-bold border border-sky-300 rounded-xl bg-white text-sky-950 focus:ring-2 focus:ring-sky-500 shadow-2xs disabled:bg-slate-100"
            >
              {divisoes.length === 0 && <option value="">Sem períodos configuradas</option>}
              {divisoes.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nome}{d.recuperacaoFinal ? ' (recuperação)' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Card Informações do Período */}
          <div className="bg-sky-50 border border-sky-200 rounded-xl p-3.5 flex items-start space-x-3">
            <Info className="w-5 h-5 text-sky-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-extrabold text-sky-950 text-xs">Informações do Período</p>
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
                <p className="text-xs font-bold text-sky-800 mt-0.5">Nenhum período ativa configurada</p>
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
            • O SIREDE lança apenas o <strong>TOTAL da disciplina no período</strong> por estudante. Esse total é a
            soma dos componentes lançados pelo professor e <strong>não é a média anual nem a nota final</strong>.
          </p>
          {ehRecuperacaoFinal ? (
            <p className="font-semibold text-amber-900">
              • Neste período a secretaria também lança a <strong>nota da recuperação final</strong>, pelas
              mesmas regras do SIDEGE: aluno abaixo da média anual configurada
              {mediaMinimaAnual !== null ? ` (${mediaMinimaAnual})` : ''} entra automaticamente; fora disso é
              inclusão manual e exige justificativa no campo abaixo da nota. Vale a{' '}
              <strong>maior nota</strong> entre a nota anual original (preservada) e a da recuperação.
            </p>
          ) : (
            <p className="font-semibold text-amber-900">
              • O valor exibido é o total consolidado e é <strong>somente leitura</strong> neste período.
              Se a nota de um período for alterada, o registro de <strong>recuperação final</strong> já
              lançado daquele estudante e disciplina é <strong>excluído automaticamente</strong>, com aviso,
              porque ele foi calculado sobre a nota antiga.
            </p>
          )}
          <p className="font-semibold text-amber-900">
            • Aulas previstas são as aulas cadastradas da turma no período; aulas dadas são as
            lecionadas, e as pendentes são a diferença entre as duas.
          </p>
        </div>
      </div>

      {/* BLOCO 3: Grid de Lançamento Principal */}
      <div className="bg-white rounded-2xl shadow-xs border border-sky-200 overflow-hidden space-y-3">

        <div className="p-4 bg-sky-900 text-white flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider">
              Notas e faltas — {divisaoAtual?.nome ?? 'sem período'}
            </h3>
            <p className="text-[11px] text-sky-200">
              {ehRecuperacaoFinal
                ? 'SF é só deste período e TOTAL é a nota final do ano inteiro, editável. Nota abaixo da média: recuperação. Frequência abaixo de 75% com a nota fechada: em nota, a lista de reclassificação de frequência, sem lançar nota e sem abonar falta. Recuperação e reclassificação juntas: primeiro a recuperação.'
                : 'SF é só deste período e TOTAL é a nota final do ano inteiro, editável: mudar o TOTAL ajusta a nota deste período. Alterar nota já existente exclui automaticamente o registro de recuperação final.'}
            </p>
            <div className="mt-1.5 text-sky-100"><LegendaPlanilha /></div>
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
          <div className="overflow-x-auto sirede-lista-planilha-wrap" onKeyDown={enterParaBaixo}>
            {alunosPlanilha.length === 0 ? (
              <p className="py-8 text-center text-slate-500 text-sm">{ehRecuperacaoFinal ? 'Nenhum estudante abaixo da média nem em reclassificação de frequência nesta disciplina.' : 'Não há estudantes enturmados nesta turma.'}</p>
            ) : (
              <table className="sirede-lista-planilha text-left text-xs">
                <thead>
                  <tr className="bg-sky-100 text-sky-950">
                    <th rowSpan={2} className="px-3 py-2 border border-sky-200 sticky left-0 bg-sky-100 min-w-[180px]">Estudante</th>
                    <th rowSpan={2} className="px-2 py-2 border border-sky-200 text-center">Sit. L</th>
                    {disciplinasVisiveis.map((disc) => (
                      <th key={disc.turmaDisciplinaId} colSpan={4} className="px-2 py-2 border border-sky-200 text-center">
                        <button type="button" disabled={!podeEditarTotais || ehRecuperacaoFinal}
                          onClick={() => setDiscAulasAberta(disc)} title="Clique na disciplina: total de aulas e aulas dadas"
                          className="font-extrabold text-[#0c326f] underline decoration-dotted underline-offset-2 cursor-pointer disabled:no-underline disabled:cursor-default">
                          {disc.nome}{disciplinaFechada(disc.turmaDisciplinaId) ? ' · fechada' : ''}
                        </button>
                        <span className="block text-[10px] font-semibold text-slate-500">Professor(a): {disc.professorNome || 'sem professor(a) vinculado(a)'}</span>
                        <span className="block text-[10px] font-semibold text-slate-400">Aulas Previstas {dbAulasInfo.aulasPrevistasMap[disc.turmaDisciplinaId] ?? 0} · Aulas Dadas {dbAulasInfo.aulasDadasMap[disc.turmaDisciplinaId] ?? 0}</span>
                      </th>
                    ))}
                  </tr>
                  <tr className="bg-sky-50 text-sky-900">
                    {disciplinasVisiveis.flatMap((disc) => ['SF', ehRecuperacaoFinal ? 'Nota rec.' : 'Nota', 'Falta', 'TOTAL'].map((rotulo) => (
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
                        // Na recuperação final o D é do ano todo, por matéria.
                        const d = ehRecuperacaoFinal
                          ? rotuloDAnoTodo({
                              somaOriginal: dbSomaOriginal[key],
                              notaRecuperacao: temRecuperacaoNaDisciplina(st.id, disc.turmaDisciplinaId) ? cell.nota : null,
                              mediaAnual: mediaMinimaAnual ?? (somaMaximaAnual > 0 ? somaMaximaAnual * 0.6 : null),
                              faltasAno: dbFaltasAno[key],
                              aulasDadasAno: dbDadasAno[disc.turmaDisciplinaId],
                            })
                          : rotuloD({ nota: cell.nota, media: mediaDiv, faltas: cell.falta, aulasDadas: dadas, recuperacaoFinal: ehRecuperacaoFinal });
                        const temRec = temRecuperacaoNaDisciplina(st.id, disc.turmaDisciplinaId);
                        const decisaoReclass = decisoesReclass[key] ?? { opcao: '' as OpcaoReclassificacao, outro: '' };
                        const mostrarReclass = mostrarListaReclassificacao(st.id, disc.turmaDisciplinaId);
                        const dFinal = d === 'RF' && decisaoReclass.opcao === 'aprovado' ? 'AP'
                          : d === 'RF' && decisaoReclass.opcao === 'reprovado' ? 'RP' : d;
                        const tdCls = `px-1.5 py-1.5 border border-slate-200 text-center${isSecretaria ? ' bg-amber-50' : ''}`;
                        const inputCls = 'sirede-campo-numero w-[4.75rem] px-1 py-1 text-center border border-slate-300 rounded-lg bg-white font-extrabold text-[13px] text-slate-900 focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100';
                        return [
                          <td key={`${disc.turmaDisciplinaId}-d`} className={`${tdCls} font-mono font-extrabold text-slate-600`} title={isSecretaria ? 'Total definido pela Secretaria' : undefined}>
                            <span className={classeRotuloD[dFinal]} title={d === 'RF' && decisaoReclass.opcao ? ROTULO_RECLASSIFICACAO[decisaoReclass.opcao] : tituloRotuloD[dFinal]}>{dFinal}</span>{isSecretaria && <span className="block text-[9px] font-black text-amber-900">Secretaria</span>}
                          </td>,
                          <td key={`${disc.turmaDisciplinaId}-n`} className={tdCls}>
                            {ehRecuperacaoFinal && !temRec && mostrarReclass ? (
                              <div className="w-44 mx-auto space-y-1 sirede-reclassificacao-box">
                                <select value={decisaoReclass.opcao}
                                  disabled={!podeEditarTotais || alunoMatriculaEncerrada(st)}
                                  onChange={(e) => setDecisoesReclass((prev) => ({ ...prev, [key]: { opcao: e.target.value as OpcaoReclassificacao, outro: prev[key]?.outro ?? '' } }))}
                                  aria-label={`Reclassificação de frequência ${disc.nome} ${st.nome_completo}`}
                                  title="Frequência do ano abaixo de 75%: decidir a reclassificação, sem lançar nota e sem abonar falta"
                                  className="w-full px-2 py-1.5 text-[10px] font-extrabold border border-orange-300 rounded-lg bg-orange-50 text-orange-950 focus:ring-2 focus:ring-orange-400 disabled:bg-slate-100">
                                  <option value="">RECLASSIFICAÇÃO DE FREQUÊNCIA - decidir</option>
                                  <option value="aprovado">{ROTULO_RECLASSIFICACAO.aprovado}</option>
                                  <option value="reprovado">{ROTULO_RECLASSIFICACAO.reprovado}</option>
                                  <option value="nao-realizada">{ROTULO_RECLASSIFICACAO['nao-realizada']}</option>
                                  <option value="outros">{ROTULO_RECLASSIFICACAO.outros}</option>
                                </select>
                                {decisaoReclass.opcao === 'outros' && (
                                  <input type="text" value={decisaoReclass.outro}
                                    disabled={!podeEditarTotais || alunoMatriculaEncerrada(st)}
                                    onChange={(e) => setDecisoesReclass((prev) => ({ ...prev, [key]: { opcao: 'outros', outro: e.target.value } }))}
                                    placeholder="Escreva a decisão"
                                    aria-label={`Outros reclassificação ${disc.nome} ${st.nome_completo}`}
                                    className="w-full px-2 py-1.5 text-[11px] font-bold border border-orange-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-orange-400 disabled:bg-slate-100" />
                                )}
                              </div>
                            ) : (
                              <input type="number" step="0.1" min="0"
                                max={ehRecuperacaoFinal ? notaMaximaRecuperacao : divisaoAtual?.valorDivisao ?? undefined}
                                value={ehRecuperacaoFinal && !temRec ? '' : cell.nota === null ? '' : String(cell.nota)}
                                disabled={!podeEditarTotais || alunoMatriculaEncerrada(st) || (ehRecuperacaoFinal && !temRec)}
                                title={ehRecuperacaoFinal && !temRec ? 'Sem recuperação nesta disciplina' : ehRecuperacaoFinal ? 'Lançar nota da recuperação final' : undefined}
                                onChange={(e) => handleCellChange(st.id, disc.turmaDisciplinaId, 'nota', e.target.value, dadas)}
                                placeholder={ehRecuperacaoFinal && temRec ? 'Lançar' : '-'} aria-label={`Nota ${disc.nome} ${st.nome_completo}`} className={`${inputCls}${ehRecuperacaoFinal && temRec ? ' sirede-campo-recuperacao-liberado' : ''}`} />
                            )}
                            {ehRecuperacaoFinal && temRec && temReclassificacaoNaDisciplina(st.id, disc.turmaDisciplinaId) && !mostrarReclass && (
                              <span className="block mt-1 text-[9px] font-black text-orange-700">Também em reclassificação: primeiro a recuperação; fechando a nota, aparece a lista.</span>
                            )}
                            {ehRecuperacaoFinal && temRec && mostrarReclass && (
                              <div className="w-44 mx-auto mt-1 space-y-1 sirede-reclassificacao-box">
                                <select value={decisaoReclass.opcao}
                                  disabled={!podeEditarTotais || alunoMatriculaEncerrada(st)}
                                  onChange={(e) => setDecisoesReclass((prev) => ({ ...prev, [key]: { opcao: e.target.value as OpcaoReclassificacao, outro: prev[key]?.outro ?? '' } }))}
                                  aria-label={`Reclassificação de frequência ${disc.nome} ${st.nome_completo}`}
                                  title="Nota fechada e frequência abaixo de 75%: decidir a reclassificação, sem abonar falta"
                                  className="w-full px-2 py-1.5 text-[10px] font-extrabold border border-orange-300 rounded-lg bg-orange-50 text-orange-950 focus:ring-2 focus:ring-orange-400 disabled:bg-slate-100">
                                  <option value="">RECLASSIFICAÇÃO DE FREQUÊNCIA - decidir</option>
                                  <option value="aprovado">{ROTULO_RECLASSIFICACAO.aprovado}</option>
                                  <option value="reprovado">{ROTULO_RECLASSIFICACAO.reprovado}</option>
                                  <option value="nao-realizada">{ROTULO_RECLASSIFICACAO['nao-realizada']}</option>
                                  <option value="outros">{ROTULO_RECLASSIFICACAO.outros}</option>
                                </select>
                                {decisaoReclass.opcao === 'outros' && (
                                  <input type="text" value={decisaoReclass.outro}
                                    disabled={!podeEditarTotais || alunoMatriculaEncerrada(st)}
                                    onChange={(e) => setDecisoesReclass((prev) => ({ ...prev, [key]: { opcao: 'outros', outro: e.target.value } }))}
                                    placeholder="Escreva a decisão"
                                    aria-label={`Outros reclassificação ${disc.nome} ${st.nome_completo}`}
                                    className="w-full px-2 py-1.5 text-[11px] font-bold border border-orange-300 rounded-lg bg-white text-slate-900 focus:ring-2 focus:ring-orange-400 disabled:bg-slate-100" />
                                )}
                              </div>
                            )}
                            {ehRecuperacaoFinal && (
                              <span className="block mt-1 text-[9px] font-bold text-slate-500">Anual original: {dbSomaOriginal[key] !== undefined ? dbSomaOriginal[key].toFixed(2).replace('.', ',') : '-'}</span>
                            )}
                            {podeEditarNotaRecuperacao && !alunoMatriculaEncerrada(st) && temRec && precisaJustificativa(st.id, disc.turmaDisciplinaId) && (
                              <div className="mt-1 w-44 sirede-reclassificacao-box">
                                <EditorJustificativa compacto value={justificativas[key] ?? ''}
                                  onChange={(valor) => setJustificativas((prev) => ({ ...prev, [key]: valor }))}
                                  placeholder="Justificativa (inclusão manual)" />
                              </div>
                            )}
                          </td>,
                          <td key={`${disc.turmaDisciplinaId}-f`} className={tdCls}>
                            <input type="number" step="1" min="0" readOnly
                              value={cell.falta === null ? '' : String(cell.falta)}
                              disabled={!podeEditarTotais || alunoMatriculaEncerrada(st)}
                              onClick={() => setFaltaAberta({ aluno: st, disc })}
                              title="Clique: mini calendário de faltas ou digitar"
                              placeholder="-" aria-label={`Falta ${disc.nome} ${st.nome_completo}`} className={`${inputCls} cursor-pointer${faltaAcimaLimite(cell.falta, dadas) ? ' sirede-numero-vermelho' : ''}`} />
                            {faltasPendentesEdits[key] && contagemPendente(faltasPendentesEdits[key]) > 0 && (
                              <span className="block text-[9px] font-black text-amber-700">pendente</span>
                            )}
                          </td>,
                          <td key={`${disc.turmaDisciplinaId}-total`} className={tdCls}>
                            {(() => {
                              const infoTotal = totalAnoCelula(st.id, disc.turmaDisciplinaId);
                              const mediaAnualTotal = somaMaximaAnual > 0 ? somaMaximaAnual * 0.6 : null;
                              const totalBloqueado = !podeEditarTotais || alunoMatriculaEncerrada(st) || (ehRecuperacaoFinal && !temRec);
                              return (
                                <input type="number" step="0.1" min="0"
                                  max={somaMaximaAnual > 0 ? somaMaximaAnual : notaMaximaRecuperacao}
                                  value={totalEditando[key] ?? (infoTotal ? String(Math.round(infoTotal.total * 100) / 100) : '')}
                                  disabled={totalBloqueado}
                                  onFocus={() => setTotalEditando((prev) => ({ ...prev, [key]: infoTotal ? String(Math.round(infoTotal.total * 100) / 100) : '' }))}
                                  onBlur={() => setTotalEditando((prev) => { const copia = { ...prev }; delete copia[key]; return copia; })}
                                  onChange={(e) => handleTotalChange(st.id, disc.turmaDisciplinaId, e.target.value)}
                                  title={ehRecuperacaoFinal && !temRec ? 'Sem recuperação nesta disciplina: TOTAL é a nota do ano' : 'TOTAL do ano inteiro: editar ajusta a nota deste período'}
                                  placeholder="-" aria-label={`TOTAL do ano ${disc.nome} ${st.nome_completo}`}
                                  className={`${inputCls} bg-sky-50${infoTotal && mediaAnualTotal !== null && infoTotal.total < mediaAnualTotal ? ' sirede-numero-vermelho' : ''}`} />
                              );
                            })()}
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
            <h3 className="text-xs font-extrabold text-sky-950 uppercase tracking-wider">Incluir estudante na recuperação final</h3>
            <p className="text-[11px] text-slate-500">Acima aparecem os estudantes abaixo da média e os de frequência abaixo de 75% (reclassificação, na lista em nota). Para incluir outro na recuperação, clique em Incluir.</p>
          </div>
          <button type="button" disabled={alunosParaIncluirRec.length === 0}
            onClick={() => { setIncluirAberto(true); setDiscIncluirRec(disciplinasVisiveis[0]?.turmaDisciplinaId ?? ''); setAlunoIncluirRec(''); setJustificativaInclusao(''); }}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#0c326f] hover:bg-[#08234d] text-white font-extrabold rounded-full text-xs uppercase tracking-wider disabled:opacity-50 cursor-pointer">
            <Plus className="w-4 h-4" /> Incluir
          </button>
        </div>
      )}

      {discAulasAberta && divisaoAtual && (
        <AulasDisciplinaModal turma={turma} disc={discAulasAberta} divisao={divisaoAtual} divisoes={divisoes}
          alunosIds={displayStudents.filter((a) => !alunoMatriculaEncerrada(a)).map((a) => a.id)}
          onClose={() => setDiscAulasAberta(null)} onChanged={() => setReloadToken((n) => n + 1)} onShowToast={onShowToast} />
      )}
      {faltaAberta && divisaoAtual && (
        <FaltaCalendarioModal turma={turma} aluno={faltaAberta.aluno} disc={faltaAberta.disc} disciplinas={dbDisciplinas}
          divisao={divisaoAtual} pendenteInicial={faltasPendentesEdits[cellKey(faltaAberta.aluno.id, faltaAberta.disc.turmaDisciplinaId)] || null}
          fechada={disciplinaFechada(faltaAberta.disc.turmaDisciplinaId)}
          onClose={() => setFaltaAberta(null)} onShowToast={onShowToast}
          onConfirm={(pend, total) => {
            const key = cellKey(pend.alunoId, pend.turmaDisciplinaId);
            setFaltasPendentesEdits((prev) => ({ ...prev, [key]: pend }));
            setCells((prev) => ({ ...prev, [key]: { ...(prev[key] ?? { nota: null, falta: null }), falta: total } }));
            setFaltaAberta(null);
          }} />
      )}

      {/* Card de inclusão: disciplina -> alunos e nota total -> seleção -> confirma */}
      {incluirAberto && ehRecuperacaoFinal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60" onClick={() => setIncluirAberto(false)} role="dialog" aria-modal="true" aria-label="Incluir estudante na recuperação final">
          <div className="bg-white rounded-3xl shadow-2xl border border-sky-200 max-w-2xl w-full max-h-[calc(100dvh-1.5rem)] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 pb-3 flex items-start justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-sm font-black text-[#0c326f]">Incluir na recuperação final</h3>
                <p className="text-[11px] text-slate-500 font-semibold">Selecione a disciplina, clique no estudante e confirme com a justificativa.</p>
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
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">2. Estudante e nota total</p>
                {alunosCardIncluir.length === 0 ? (
                  <p className="text-xs font-semibold text-slate-500 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">Todos os estudantes já estão na recuperação desta disciplina.</p>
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
                        onShowToast('Estudante incluído na recuperação final desta disciplina. Informe a nota na planilha e salve.', 'success');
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

      <div className="flex items-center justify-between pt-2 sirede-acoes-salvar">
        <button
          type="button"
          onClick={onBack}
          className="px-6 py-2.5 text-xs font-extrabold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-full shadow-2xs transition-all cursor-pointer"
        >
          CANCELAR / VOLTAR
        </button>

        <button
          type="button"
          data-sirede-confirmacao-propria="true" onClick={handleRequestSave}
          disabled={isSaving || !podeEditarTotais || !!parametroError || !hasUnsavedChanges}
          className="px-8 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-full text-xs transition-all shadow-md flex items-center gap-2 cursor-pointer uppercase tracking-wider disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          <span>{ehRecuperacaoFinal ? 'SALVAR RECUPERAÇÃO E FREQUÊNCIA' : 'SALVAR NOTAS E FALTAS'}</span>
        </button>
      </div>

    </div>
  );
};
