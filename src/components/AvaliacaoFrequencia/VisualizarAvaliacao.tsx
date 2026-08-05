import React, { useState, useEffect } from 'react';
import { ArrowLeft, BookOpen, User, Layers, Info, CheckCircle2, AlertTriangle, Loader2, Lock } from 'lucide-react';
import { Student, SiproUser } from '../../types/student';
import { Turma, DivisaoTrimestral, DIVISOES_TRIMESTRAIS, AvaliacaoFrequenciaItem } from '../../types/avaliacao';
import {
  fetchAlunosDaTurmaGrid,
  fetchDisciplinasDaTurmaGrid,
  fetchNotasAgregadasGrid,
  fetchFaltasEAulasGrid,
  fetchSiproTotaisSecretaria,
  GridAluno,
  GridDisciplina,
  GridNotaMap,
  GridFaltaMap,
  GridAulasInfo,
  SiproTotaisMap,
} from '../../lib/siproGridApi';
import { getSupabaseClient, isSupabaseReady } from '../../lib/supabase';

interface VisualizarAvaliacaoProps {
  turma: Turma;
  student?: Student;
  allStudents: Student[];
  avaliacaoRecords: AvaliacaoFrequenciaItem[];
  currentUser?: SiproUser | null;
  onBack: () => void;
}

export const VisualizarAvaliacao: React.FC<VisualizarAvaliacaoProps> = ({
  turma,
  student,
  allStudents,
  avaliacaoRecords,
  currentUser,
  onBack,
}) => {
  const [selectedDivisao, setSelectedDivisao] = useState<DivisaoTrimestral>('1º Trimestre');
  const [viewMode, setViewMode] = useState<'MATRIZ' | 'TRANSPOSTO'>(student ? 'TRANSPOSTO' : 'MATRIZ');
  const [selectedOptativa, setSelectedOptativa] = useState('COMPONENTE OPTATIVO 1');

  // --- POSTGREST REAL DATA STATES ---
  const [dbStudents, setDbStudents] = useState<GridAluno[]>([]);
  const [dbDisciplinas, setDbDisciplinas] = useState<GridDisciplina[]>([]);
  const [dbNotasMap, setDbNotasMap] = useState<GridNotaMap>({});
  const [dbFaltasMap, setDbFaltasMap] = useState<GridFaltaMap>({});
  const [dbSiproTotais, setDbSiproTotais] = useState<SiproTotaisMap>({});
  const [dbAulasInfo, setDbAulasInfo] = useState<GridAulasInfo>({ aulasDadasMap: {}, aulasPrevistasMap: {} });
  const [isLoadingGrid, setIsLoadingGrid] = useState<boolean>(false);
  const [apiError, setApiError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadGridData() {
      if (!isSupabaseReady()) return;
      setIsLoadingGrid(true);
      setApiError(null);

      // TESTE ISOLADO EXATO SOLICITADO
      try {
        const client = getSupabaseClient();
        if (client) {
          const { data, error } = await client
            .from('totais_disciplina_trimestre')
            .select('total')
            .eq('aluno_id', '34e7eb59-5f1a-4b46-944d-aaf92cab8c4a')
            .eq('turma_disciplina_id', 'aefaec42-3e66-4869-b5db-aa93320f5143')
            .eq('trimestre', 1)
            .single();

          console.log('RESULTADO TESTE:', data, error);
        }
      } catch (err) {
        console.log('RESULTADO TESTE ERR:', err);
      }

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

      // REGRA OBRIGATÓRIA 4: avaliacoes + notas
      const resNotas = await fetchNotasAgregadasGrid(tdIds, selectedDivisao);

      // REGRA OBRIGATÓRIA 5: aulas + chamadas + metas_aulas
      const resFaltas = await fetchFaltasEAulasGrid(tdIds, turma.id, selectedDivisao);

      // Totais manuais da Secretaria (SIPRO)
      const resSipro = await fetchSiproTotaisSecretaria(turma.id, selectedDivisao);

      if (active) {
        setDbStudents(resAlunos.data || []);
        setDbDisciplinas(resDisc.data || []);
        setDbNotasMap(resNotas.data || {});
        setDbFaltasMap(resFaltas.faltasMap || {});
        setDbSiproTotais(resSipro.data || {});
        setDbAulasInfo(resFaltas.aulasInfo || { aulasDadasMap: {}, aulasPrevistasMap: {} });
        setIsLoadingGrid(false);

        if (resAlunos.error) setApiError(resAlunos.error);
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

  // Active grid disciplines (using PostgREST turma_disciplinas + disciplinas)
  const displayDisciplinas = dbDisciplinas.length > 0
    ? dbDisciplinas.map((d) => ({
        id: d.id,
        turmaDisciplinaId: d.turmaDisciplinaId,
        nome: d.nome,
        aulasPrevistas: dbAulasInfo.aulasPrevistasMap[d.turmaDisciplinaId] || 40,
        aulasDadas: dbAulasInfo.aulasDadasMap[d.turmaDisciplinaId] || 0,
      }))
    : turma.disciplinas.map((d) => ({
        id: d.id,
        turmaDisciplinaId: d.id,
        nome: d.nome,
        aulasPrevistas: d.aulasPrevistas,
        aulasDadas: d.aulasDadas,
      }));

  // Helper to find record or DB value
  const getRecord = (alunoId: string, disciplinaId: string, divisao: DivisaoTrimestral) => {
    return avaliacaoRecords.find(
      (r) => r.alunoId === alunoId && r.turmaId === turma.id && r.disciplinaId === disciplinaId && r.divisao === divisao
    );
  };

  // Check if grade is below passing score (e.g. < 60% of max grade for that division)
  const isBelowAverage = (nota: number | null | undefined) => {
    if (nota === null || nota === undefined) return false;
    const threshold = currentDivisaoInfo.notaMaxima * 0.6;
    return nota < threshold;
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      
      {/* Header Bar */}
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
            <span>Visualizar Avaliação/Frequência</span>
            <span className="text-xs font-extrabold bg-sky-100 text-sky-900 border border-sky-300 px-2.5 py-0.5 rounded-full uppercase">
              Somente Leitura
            </span>
          </h1>
        </div>

        {/* View mode toggle button */}
        <div className="flex items-center space-x-2 bg-sky-50 p-1 rounded-xl border border-sky-200 text-xs">
          <span className="font-bold text-sky-900 px-2">Visão:</span>
          <button
            onClick={() => setViewMode('MATRIZ')}
            className={`px-3 py-1.5 rounded-lg font-extrabold cursor-pointer transition-all ${
              viewMode === 'MATRIZ' ? 'bg-sky-600 text-white shadow-2xs' : 'text-sky-800 hover:bg-sky-100'
            }`}
          >
            Turma x Disciplinas
          </button>
          <button
            onClick={() => setViewMode('TRANSPOSTO')}
            className={`px-3 py-1.5 rounded-lg font-extrabold cursor-pointer transition-all ${
              viewMode === 'TRANSPOSTO' ? 'bg-sky-600 text-white shadow-2xs' : 'text-sky-800 hover:bg-sky-100'
            }`}
          >
            Aluno x Trimestres
          </button>
        </div>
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

          <div className="md:col-span-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Nome da Matriz Curricular</span>
            <span className="font-mono font-bold text-slate-800">{turma.matrizCurricular}</span>
          </div>
        </div>
      </div>

      {/* BLOCO 2: Divisão da Turma */}
      <div className="bg-white rounded-2xl shadow-xs border border-sky-200 p-5 space-y-4">
        <div className="flex items-center space-x-2 border-b border-sky-100 pb-3">
          <Layers className="w-4 h-4 text-sky-700" />
          <h2 className="text-xs font-extrabold text-sky-950 uppercase tracking-wider">
            Divisão da Turma & Período de Avaliação
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs items-center">
          <div>
            <label className="block text-xs font-extrabold text-sky-900 mb-1.5">
              Selecione a Divisão da Turma:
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

      {/* BLOCO 3: Grid Principal */}
      {isLoadingGrid ? (
        <div className="bg-white rounded-2xl shadow-xs border border-sky-200 p-12 text-center flex flex-col items-center justify-center space-y-3">
          <Loader2 className="w-8 h-8 text-sky-600 animate-spin" />
          <p className="text-sm font-bold text-sky-900">Carregando dados da turma e notas via API PostgREST...</p>
          <p className="text-xs text-sky-600">Consultando tabelas: alunos, turma_disciplinas, disciplinas, avaliacoes, notas, aulas e chamadas.</p>
        </div>
      ) : viewMode === 'MATRIZ' ? (
        /* FORMATO 1: Matriz completa (Alunos nas LINHAS x Disciplinas nas COLUNAS) */
        <div className="bg-white rounded-2xl shadow-xs border border-sky-200 overflow-hidden space-y-3">
          
          <div className="p-4 bg-sky-900 text-white flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider">
                Alunos Enturmados — {selectedDivisao}
              </h3>
              <p className="text-[11px] text-sky-200">
                Total de alunos na turma: <span className="font-extrabold text-white">{displayStudents.length}</span>
              </p>
            </div>
            <div className="flex items-center space-x-3 text-[11px]">
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span> L = Enturmado Ativo
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span> F = Faltoso/Transferido
              </span>
            </div>
          </div>

          <div className="overflow-x-auto overflow-y-auto max-h-[600px] relative border-t border-sky-200">
            <table className="w-full text-left border-collapse text-xs">
              
              {/* Header da Tabela com Disciplinas e Aulas Dadas */}
              <thead className="sticky top-0 bg-sky-100 text-sky-950 font-extrabold z-20 shadow-2xs">
                <tr>
                  {/* Colunas fixas */}
                  <th className="py-2.5 px-3 border-r border-b border-sky-300 min-w-[220px] bg-sky-100 sticky left-0 z-30">
                    Código SIMADE / Nome do Aluno
                  </th>
                  <th className="py-2.5 px-2 border-r border-b border-sky-300 text-center w-12 bg-sky-100 sticky left-[220px] z-30">
                    Sit.
                  </th>
                  <th className="py-2.5 px-2 border-r border-b border-sky-300 text-center w-12 bg-sky-100 sticky left-[268px] z-30">
                    SL
                  </th>

                  {/* Colunas dinâmicas das Disciplinas */}
                  {displayDisciplinas.map((disc) => (
                    <th key={disc.id} colSpan={3} className="py-2 px-3 border-r border-b border-sky-300 text-center bg-sky-100/90">
                      <div className="font-extrabold text-sky-950 text-xs whitespace-nowrap">{disc.nome}</div>
                      <div className="text-[10px] font-normal text-sky-800 mt-0.5">
                        Prev: {disc.aulasPrevistas} | Dadas: {disc.aulasDadas}
                      </div>
                    </th>
                  ))}
                </tr>

                {/* Sub-cabeçalho D / Nota / Falta */}
                <tr className="bg-sky-200/70 text-[10px] uppercase tracking-wider text-sky-950 border-b border-sky-300">
                  <th className="py-1 px-3 border-r border-sky-300 sticky left-0 z-30 bg-sky-200">Aluno</th>
                  <th className="py-1 px-2 border-r border-sky-300 text-center sticky left-[220px] z-30 bg-sky-200">Sit.</th>
                  <th className="py-1 px-2 border-r border-sky-300 text-center sticky left-[268px] z-30 bg-sky-200">SL</th>

                  {displayDisciplinas.map((disc) => (
                    <React.Fragment key={`${disc.id}-sub`}>
                      <th className="py-1 px-1.5 border-r border-sky-300 text-center w-8" title="Dispensa">D</th>
                      <th className="py-1 px-2 border-r border-sky-300 text-center min-w-[50px]">Nota</th>
                      <th className="py-1 px-2 border-r border-sky-300 text-center min-w-[45px]">Falta</th>
                    </React.Fragment>
                  ))}
                </tr>
              </thead>

              {/* Corpo da Tabela */}
              <tbody className="divide-y divide-slate-200 bg-white">
                {displayStudents.length === 0 ? (
                  <tr>
                    <td colSpan={3 + displayDisciplinas.length * 3} className="py-8 text-center text-slate-500 font-medium">
                      Não há alunos enturmados nesta turma. (Consulta: <code className="font-mono text-xs text-sky-800">alunos?turma_id={turma.id}&escola_id={turma.escolaId}</code>)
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

                      <td className="py-2.5 px-2 border-r border-slate-200 text-center sticky left-[268px] bg-white z-10 text-[10px] font-bold text-slate-500">
                        {st.necessidadesEspeciais?.exclusivoSalaRecursos ? 'Sim' : '-'}
                      </td>

                      {/* Disciplinas cells */}
                      {displayDisciplinas.map((disc) => {
                        const key = `${st.id}_${disc.turmaDisciplinaId}`;
                        const altKey = `${st.id}_${disc.id}`;
                        const siproItem = dbSiproTotais[key] || dbSiproTotais[altKey];

                        const notaAgregada = dbNotasMap[key] ?? dbNotasMap[altKey];
                        const faltaContada = dbFaltasMap[key] ?? dbFaltasMap[altKey];
                        const rec = getRecord(st.id, disc.id, selectedDivisao);

                        // Prioritize notaAgregada (totais_disciplina_trimestre.total) directly from DB
                        const isSecretaria = !!siproItem && siproItem.notaTotal !== null;
                        const finalNota = notaAgregada !== undefined && notaAgregada !== null
                          ? notaAgregada
                          : (isSecretaria ? siproItem.notaTotal : rec?.nota);
                        const finalFalta = (siproItem && siproItem.faltaTotal !== null) ? siproItem.faltaTotal : (faltaContada !== undefined ? faltaContada : rec?.falta);

                        if (st.id === '00546a84-a9db-4554-a7fc-21a3d6b33694' || String(st.nome_completo || st.nomeCompleto || '').toUpperCase().includes('DANIEL')) {
                          console.log('[SIGEA+ DEBUG Cell] Daniel cell rendering:', {
                            stId: st.id,
                            discNome: disc.nome,
                            key,
                            altKey,
                            dbNotasMap_key: dbNotasMap[key],
                            dbNotasMap_altKey: dbNotasMap[altKey],
                            notaAgregada,
                            siproItemNotaTotal: siproItem?.notaTotal,
                            finalNota,
                          });
                        }

                        const isLow = isBelowAverage(finalNota);

                        return (
                          <React.Fragment key={`${st.id}-${disc.id}`}>
                            {/* Dispensa */}
                            <td className="py-2 px-1.5 border-r border-slate-200 text-center font-mono text-[10px] text-slate-400">
                              {rec?.dispensa ? 'S' : '-'}
                            </td>

                            {/* Nota */}
                            <td
                              className={`py-2 px-2 border-r border-slate-200 text-center font-mono font-bold text-xs ${
                                isSecretaria
                                  ? 'bg-amber-50 text-amber-950 font-black'
                                  : isLow
                                  ? 'bg-rose-50 text-rose-700 font-black'
                                  : 'text-slate-900'
                              }`}
                            >
                              <div className="flex flex-col items-center justify-center space-y-0.5">
                                <span>{finalNota !== undefined && finalNota !== null ? Number(finalNota).toFixed(2) : '—'}</span>
                                {isSecretaria && (
                                  <span
                                    title="Definido e bloqueado pela Secretaria"
                                    className="inline-flex items-center gap-0.5 px-1 py-0.2 text-[8px] font-black bg-amber-100 text-amber-900 border border-amber-300 rounded-full"
                                  >
                                    <Lock className="w-2.5 h-2.5 text-amber-800" />
                                    <span>Secretaria</span>
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* Falta */}
                            <td className="py-2 px-2 border-r border-slate-200 text-center font-mono text-xs text-slate-700">
                              {finalFalta !== undefined && finalFalta !== null ? finalFalta : '—'}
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
        </div>
      ) : (
        /* FORMATO 2: Visão Transposta (Disciplinas nas LINHAS x Trimestres nas COLUNAS) */
        <div className="bg-white rounded-2xl shadow-xs border border-sky-200 p-5 space-y-4">
          <div className="p-3 bg-sky-900 text-white rounded-xl flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <User className="w-4 h-4 text-sky-200" />
              <span className="font-extrabold text-xs">
                Aluno: {displayStudents[0]?.codigo_simade || displayStudents[0]?.codigoSimade || 'SIMADE-N/A'} - {displayStudents[0]?.nome_completo || displayStudents[0]?.nomeCompleto}
              </span>
            </div>
            <span className="text-[11px] text-sky-200 font-mono">INEP: {displayStudents[0]?.codigo_inep || displayStudents[0]?.codigoInep || 'N/A'}</span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 shadow-2xs">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-sky-100 text-sky-950 font-extrabold border-b border-sky-200 uppercase tracking-wider">
                  <th className="py-3 px-3 border-r border-sky-200 min-w-[180px]">Componente Curricular</th>
                  
                  {DIVISOES_TRIMESTRAIS.map((div) => (
                    <th key={div.divisao} colSpan={4} className="py-2 px-2 border-r border-sky-200 text-center bg-sky-200/60">
                      {div.divisao}
                    </th>
                  ))}
                </tr>

                <tr className="bg-sky-50 text-[10px] font-bold text-sky-900 border-b border-sky-200 uppercase">
                  <th className="py-1.5 px-3 border-r border-sky-200">Disciplina</th>
                  {DIVISOES_TRIMESTRAIS.map((div) => (
                    <React.Fragment key={`${div.divisao}-sub`}>
                      <th className="py-1.5 px-2 border-r border-sky-200 text-center">Nota</th>
                      <th className="py-1.5 px-1 border-r border-sky-200 text-center">Prev.</th>
                      <th className="py-1.5 px-1 border-r border-sky-200 text-center">Dadas</th>
                      <th className="py-1.5 px-2 border-r border-sky-200 text-center">Falta</th>
                    </React.Fragment>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {displayDisciplinas.map((disc) => (
                  <tr key={disc.id} className="hover:bg-sky-50/50 transition-colors">
                    <td className="py-2.5 px-3 border-r border-slate-200 font-bold text-slate-900">
                      {disc.nome}
                    </td>

                    {DIVISOES_TRIMESTRAIS.map((div) => {
                      const stId = displayStudents[0]?.id || '';
                      const key = `${stId}_${disc.turmaDisciplinaId}`;
                      const notaAgregada = dbNotasMap[key];
                      const faltaContada = dbFaltasMap[key];
                      const rec = getRecord(stId, disc.id, div.divisao);

                      const finalNota = notaAgregada !== undefined ? notaAgregada : rec?.nota;
                      const finalFalta = faltaContada !== undefined ? faltaContada : rec?.falta;

                      const isLow = isBelowAverage(finalNota);

                      return (
                        <React.Fragment key={`${disc.id}-${div.divisao}`}>
                          <td className={`py-2 px-2 border-r border-slate-200 text-center font-mono font-bold ${isLow ? 'text-rose-700 bg-rose-50' : 'text-slate-900'}`}>
                            {finalNota !== undefined && finalNota !== null ? Number(finalNota).toFixed(2) : '—'}
                          </td>
                          <td className="py-2 px-1 border-r border-slate-200 text-center font-mono text-[11px] text-slate-500">
                            {disc.aulasPrevistas}
                          </td>
                          <td className="py-2 px-1 border-r border-slate-200 text-center font-mono text-[11px] text-slate-500">
                            {disc.aulasDadas}
                          </td>
                          <td className="py-2 px-2 border-r border-slate-200 text-center font-mono text-slate-800">
                            {finalFalta !== undefined && finalFalta !== null ? finalFalta : '—'}
                          </td>
                        </React.Fragment>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* BLOCO 4: Optativa */}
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
            <span>Nota: <strong className="text-sky-700 font-mono">85%</strong></span>
            <span>Frequência: <strong className="text-emerald-700 font-mono">94%</strong></span>
          </div>
        </div>
      </div>

      {/* Footer Back Button */}
      <div className="flex justify-end pt-2">
        <button
          onClick={onBack}
          className="px-6 py-2.5 text-xs font-extrabold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-full shadow-2xs transition-all cursor-pointer"
        >
          VOLTAR PARA PESQUISA
        </button>
      </div>

    </div>
  );
};
