import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  BookOpen,
  Calculator,
  CheckCircle2,
  Info,
  Layers,
  RefreshCw,
  Save,
  Target,
} from 'lucide-react';
import { ComponenteCurricular, MatrizCurricular, Parametro } from '../../types/matrizCurricular';
import { School } from '../../types/student';
import {
  aceitaMetaLegada,
  fetchComponentesCurriculares,
  fetchMetasAulasMatriz,
  saveMediasParametro,
  saveMetasAulasMatriz,
} from '../../lib/matrizCurricularApi';

interface Props {
  matrizes: MatrizCurricular[];
  parametros: Parametro[];
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning') => void;
  onRefresh: () => void;
  onGoToComponentes?: (matrizId: string) => void;
  activeSchool?: School;
}

export const MetasAulasMediasMatriz: React.FC<Props> = ({
  matrizes,
  parametros,
  onShowToast,
  onRefresh,
  onGoToComponentes,
  activeSchool,
}) => {
  const [selectedMatrizId, setSelectedMatrizId] = useState<string>(matrizes[0]?.id || '');
  const [componentes, setComponentes] = useState<ComponenteCurricular[]>([]);
  const [metas, setMetas] = useState<Record<string, Record<string, string>>>({});
  const [mediaAnual, setMediaAnual] = useState('');
  const [mediasDivisao, setMediasDivisao] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [schemaError, setSchemaError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedMatrizId && matrizes.length > 0) {
      setSelectedMatrizId(matrizes[0].id);
    } else if (selectedMatrizId && matrizes.length > 0 && !matrizes.some((m) => m.id === selectedMatrizId)) {
      setSelectedMatrizId(matrizes[0].id);
    }
  }, [matrizes, selectedMatrizId]);

  const selectedMatriz = useMemo(
    () => matrizes.find((m) => m.id === selectedMatrizId),
    [matrizes, selectedMatrizId]
  );

  const parametro = useMemo(
    () => parametros.find((p) => p.id === selectedMatriz?.parametroId),
    [parametros, selectedMatriz]
  );

  // Quantidade de divisões vem exclusivamente do parâmetro da matriz (sem valores fixos).
  const divisoes = useMemo(
    () => [...(parametro?.divisoes || [])].sort((a, b) => a.ordemDivisao - b.ordemDivisao),
    [parametro]
  );

  const usaAvaliacaoNumerica = !!parametro && parametro.medida !== 'Conceito';

  const loadComponentesEMetas = useCallback(async () => {
    if (!selectedMatrizId) {
      setComponentes([]);
      setMetas({});
      return;
    }

    setLoading(true);
    setSchemaError(null);

    const compRes = await fetchComponentesCurriculares(selectedMatrizId, activeSchool?.id, false);
    const comps = compRes.data;
    setComponentes(comps);

    if (comps.length === 0) {
      setMetas({});
      setLoading(false);
      return;
    }

    const metasRes = await fetchMetasAulasMatriz(comps.map((c) => c.id));
    if (metasRes.error) {
      setSchemaError(metasRes.error);
      setMetas({});
      setLoading(false);
      return;
    }

    const map: Record<string, Record<string, string>> = {};
    comps.forEach((c) => {
      map[c.id] = {};
    });
    metasRes.data.forEach((meta) => {
      if (!map[meta.componenteCurricularId]) map[meta.componenteCurricularId] = {};
      map[meta.componenteCurricularId][meta.divisaoId] =
        meta.totalAulas === null ? '' : String(meta.totalAulas);
    });

    setMetas(map);
    setLoading(false);
  }, [selectedMatrizId, activeSchool?.id]);

  useEffect(() => {
    loadComponentesEMetas();
  }, [loadComponentesEMetas]);

  useEffect(() => {
    setMediaAnual(
      parametro?.mediaMinimaAnual === null || parametro?.mediaMinimaAnual === undefined
        ? ''
        : String(parametro.mediaMinimaAnual)
    );

    const map: Record<string, string> = {};
    (parametro?.divisoes || []).forEach((div) => {
      map[div.divisaoId] =
        div.mediaMinima === null || div.mediaMinima === undefined ? '' : String(div.mediaMinima);
    });
    setMediasDivisao(map);
  }, [parametro]);

  const handleMetaChange = (componenteId: string, divisaoId: string, value: string) => {
    setMetas((prev) => ({
      ...prev,
      [componenteId]: { ...(prev[componenteId] || {}), [divisaoId]: value },
    }));
  };

  const parseMeta = (componenteId: string, divisaoId: string): number | null => {
    const raw = (metas[componenteId]?.[divisaoId] ?? '').trim();
    if (raw === '') return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : NaN;
  };

  const totalComponente = (componenteId: string): number =>
    divisoes.reduce((acc, div) => {
      const value = parseMeta(componenteId, div.divisaoId);
      return acc + (value !== null && Number.isFinite(value) ? value : 0);
    }, 0);

  const totalDivisao = (divisaoId: string): number =>
    componentes.reduce((acc, comp) => {
      const value = parseMeta(comp.id, divisaoId);
      return acc + (value !== null && Number.isFinite(value) ? value : 0);
    }, 0);

  const handleSave = async () => {
    if (!selectedMatriz) {
      onShowToast('Selecione uma Matriz Curricular.', 'warning');
      return;
    }
    if (!parametro) {
      onShowToast(
        'A matriz selecionada não possui Parâmetro Pedagógico vinculado. Configure o parâmetro antes das metas.',
        'warning'
      );
      return;
    }
    if (divisoes.length === 0) {
      onShowToast(
        'O parâmetro da matriz não possui divisões configuradas. Cadastre as divisões no parâmetro.',
        'warning'
      );
      return;
    }
    if (componentes.length === 0) {
      onShowToast('A matriz não possui componentes curriculares cadastrados.', 'warning');
      return;
    }
    if (schemaError) {
      onShowToast(
        'A estrutura de banco para metas por disciplina/divisão ainda não foi aplicada. Execute o patch SQL pendente.',
        'warning'
      );
      return;
    }

    const metasPayload: {
      componenteCurricularId: string;
      divisaoId: string;
      ordemDivisao: number;
      totalAulas: number | null;
    }[] = [];

    for (const componente of componentes) {
      for (const divisao of divisoes) {
        // `metas_aulas.trimestre` (legado SIDED+) só aceita 1, 2 e 3.
        if (!aceitaMetaLegada(divisao.ordemDivisao)) continue;

        const value = parseMeta(componente.id, divisao.divisaoId);
        if (Number.isNaN(value)) {
          onShowToast(
            `Valor de aulas inválido em "${componente.disciplinaNome}" / ${divisao.divisaoNome}.`,
            'warning'
          );
          return;
        }
        if (value !== null && value < 0) {
          onShowToast(
            `A meta de aulas de "${componente.disciplinaNome}" em ${divisao.divisaoNome} não pode ser negativa.`,
            'warning'
          );
          return;
        }
        metasPayload.push({
          componenteCurricularId: componente.id,
          divisaoId: divisao.divisaoId,
          ordemDivisao: divisao.ordemDivisao,
          totalAulas: value === null ? null : Math.round(value),
        });
      }
    }

    let mediaAnualNumerica: number | null = null;
    const mediasPayload: { divisaoId: string; mediaMinima: number | null }[] = [];

    if (usaAvaliacaoNumerica) {
      const rawAnual = mediaAnual.trim();
      if (rawAnual !== '') {
        mediaAnualNumerica = Number(rawAnual);
        if (!Number.isFinite(mediaAnualNumerica) || mediaAnualNumerica < 0) {
          onShowToast('Informe uma média mínima anual válida.', 'warning');
          return;
        }
      }

      for (const divisao of divisoes) {
        const raw = (mediasDivisao[divisao.divisaoId] ?? '').trim();
        let valor: number | null = null;
        if (raw !== '') {
          valor = Number(raw);
          if (!Number.isFinite(valor) || valor < 0) {
            onShowToast(`Informe uma média mínima válida para ${divisao.divisaoNome}.`, 'warning');
            return;
          }
        }
        mediasPayload.push({ divisaoId: divisao.divisaoId, mediaMinima: valor });
      }
    }

    setSaving(true);

    const metasRes = await saveMetasAulasMatriz(metasPayload, activeSchool?.id);
    if (!metasRes.success) {
      setSaving(false);
      onShowToast(`Erro ao salvar metas de aulas: ${metasRes.error}`, 'warning');
      return;
    }

    if (usaAvaliacaoNumerica) {
      const mediasRes = await saveMediasParametro(parametro.id, mediaAnualNumerica, mediasPayload);
      if (!mediasRes.success) {
        setSaving(false);
        onShowToast(`Erro ao salvar médias mínimas: ${mediasRes.error}`, 'warning');
        return;
      }
    }

    setSaving(false);
    onShowToast('Metas de aulas e médias mínimas salvas com sucesso!', 'success');
    loadComponentesEMetas();
    onRefresh();
  };

  if (matrizes.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-sky-200 p-10 text-center flex flex-col items-center justify-center space-y-3">
        <BookOpen className="w-8 h-8 text-sky-600" />
        <p className="text-sm font-bold text-sky-900">Nenhuma Matriz Curricular cadastrada.</p>
        <p className="text-xs text-slate-600 max-w-md">
          Cadastre a matriz curricular e seus componentes para configurar as metas de aulas e as
          médias mínimas.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Cabeçalho de configuração */}
      <div className="bg-white p-4 rounded-xl border border-sky-200 shadow-2xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center space-x-2">
            <Target className="w-5 h-5 text-sky-700" />
            <div>
              <h2 className="text-sm font-black text-sky-950 uppercase tracking-wider">
                6. Metas de Aulas e Médias Mínimas
              </h2>
              <p className="text-[11px] font-semibold text-slate-500">
                Configuração por componente e divisão do parâmetro pedagógico da matriz.
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => {
                loadComponentesEMetas();
                onRefresh();
              }}
              disabled={loading || saving}
              className="inline-flex items-center space-x-2 px-3.5 py-2 rounded-xl bg-sky-100 text-sky-900 font-extrabold text-xs hover:bg-sky-200 transition-all cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Recarregar</span>
            </button>

            <button
              type="button"
              onClick={handleSave}
              disabled={loading || saving || !!schemaError}
              className="inline-flex items-center space-x-2 px-3.5 py-2 rounded-xl bg-sky-700 text-white font-extrabold text-xs hover:bg-sky-800 transition-all shadow-xs cursor-pointer disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Salvando...' : 'Salvar Configurações'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Matriz Curricular
            </label>
            <select
              value={selectedMatrizId}
              onChange={(e) => setSelectedMatrizId(e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-sky-500 font-bold bg-white"
            >
              {matrizes.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome} ({m.anoAdministrativo})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Parâmetro Pedagógico
            </label>
            <div className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 font-bold text-slate-800 truncate">
              {parametro ? `${parametro.descricao} — ${parametro.medida}` : 'Não vinculado'}
            </div>
          </div>
        </div>

        {selectedMatriz && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-sky-900">
            <span className="px-2.5 py-1 bg-sky-50 rounded-lg border border-sky-200 flex items-center space-x-1.5">
              <Layers className="w-3.5 h-3.5 text-sky-700" />
              <span>{divisoes.length} divisão(ões) no parâmetro</span>
            </span>
            <span className="px-2.5 py-1 bg-sky-50 rounded-lg border border-sky-200 flex items-center space-x-1.5">
              <Award className="w-3.5 h-3.5 text-sky-700" />
              <span>{componentes.length} componente(s) na matriz</span>
            </span>
            <span className="px-2.5 py-1 bg-sky-50 rounded-lg border border-sky-200 flex items-center space-x-1.5">
              <Calculator className="w-3.5 h-3.5 text-sky-700" />
              <span>{usaAvaliacaoNumerica ? 'Avaliação por nota' : 'Modalidade por conceito'}</span>
            </span>
          </div>
        )}
      </div>

      {schemaError && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 flex items-start space-x-2 text-xs text-amber-900">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <div>
            <p className="font-black uppercase tracking-wide">Estrutura de banco pendente</p>
            <p className="font-semibold break-words">
              {schemaError}. Execute o arquivo <code className="font-mono">sql/patch_metas_aulas_medias.sql</code>{' '}
              no banco central SIGEIA e recarregue esta tela.
            </p>
          </div>
        </div>
      )}

      {!parametro && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 flex items-start space-x-2 text-xs text-amber-900">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <p className="font-semibold">
            A matriz selecionada não possui parâmetro pedagógico vinculado. As metas dependem das
            divisões configuradas no parâmetro da matriz.
          </p>
        </div>
      )}

      {/* Metas de aulas por componente x divisão */}
      <div className="bg-white rounded-xl border border-sky-200 shadow-2xs overflow-hidden">
        <div className="px-4 py-3 border-b border-sky-200 bg-sky-50/70 flex flex-col md:flex-row md:items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <BookOpen className="w-4 h-4 text-sky-700" />
            <span className="text-xs font-extrabold uppercase tracking-wider text-sky-950">
              Metas de Aulas por Disciplina e Divisão
            </span>
          </div>
          <span className="text-[11px] font-semibold text-slate-600">
            Em branco = meta não configurada (o SIDED+ não assume valor padrão). Divisões de
            recuperação não recebem aulas previstas.
          </span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center space-x-2 py-16 text-sky-800">
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span className="text-xs font-bold">Carregando metas da matriz...</span>
          </div>
        ) : componentes.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-xs font-bold text-slate-700">
              Nenhum componente curricular cadastrado nesta matriz.
            </p>
            {onGoToComponentes && (
              <button
                type="button"
                onClick={() => onGoToComponentes(selectedMatrizId)}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-sky-700 text-white text-xs font-extrabold hover:bg-sky-800 transition-all cursor-pointer"
              >
                <Award className="w-3.5 h-3.5" />
                <span>Gerenciar Componentes da Grade</span>
              </button>
            )}
          </div>
        ) : divisoes.length === 0 ? (
          <div className="p-8 text-center text-xs font-bold text-slate-700">
            O parâmetro da matriz não possui divisões configuradas.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-sky-900 text-white font-extrabold text-[11px] uppercase tracking-wider">
                  <th className="py-2.5 px-3 sticky left-0 z-10 bg-sky-900 min-w-[220px]">
                    Disciplina / Componente
                  </th>
                  <th className="py-2.5 px-2 text-center min-w-[90px]">Aulas Anuais</th>
                  {divisoes.map((div) => (
                    <th key={div.divisaoId} className="py-2.5 px-2 text-center min-w-[110px]">
                      <div>{div.divisaoNome}</div>
                      <div className="text-[10px] font-bold text-sky-200 normal-case">
                        {aceitaMetaLegada(div.ordemDivisao)
                          ? `Valor: ${div.valorDivisao}`
                          : 'Sem aulas previstas'}
                      </div>
                    </th>
                  ))}
                  <th className="py-2.5 px-2 text-center min-w-[110px]">Total Metas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 font-medium">
                {componentes.map((comp) => {
                  const total = totalComponente(comp.id);
                  const conferido = total === Number(comp.aulasAnuais || 0);
                  return (
                    <tr key={comp.id} className="hover:bg-sky-50/60 transition-all">
                      <td className="py-2 px-3 sticky left-0 z-10 bg-white">
                        <div className="font-black text-sky-950 uppercase">{comp.disciplinaNome}</div>
                        <div className="text-[10px] font-semibold text-slate-500">
                          {comp.codigoDisciplina || 'Sem código'} • {comp.areaConhecimento}
                        </div>
                      </td>
                      <td className="py-2 px-2 text-center font-mono font-bold text-slate-700">
                        {Number(comp.aulasAnuais || 0)}
                      </td>
                      {divisoes.map((div) => {
                        const metaLegada = aceitaMetaLegada(div.ordemDivisao);
                        return (
                          <td key={div.divisaoId} className="py-2 px-2 text-center">
                            <input
                              type="number"
                              min={0}
                              step={1}
                              disabled={saving || !!schemaError || !metaLegada}
                              value={metas[comp.id]?.[div.divisaoId] ?? ''}
                              onChange={(e) =>
                                handleMetaChange(comp.id, div.divisaoId, e.target.value)
                              }
                              placeholder="—"
                              title={
                                metaLegada
                                  ? undefined
                                  : 'Divisão de recuperação: não tem aulas previstas no trimestre legado (1 a 3).'
                              }
                              className="w-20 px-2 py-1 text-xs text-center border border-slate-300 rounded-lg focus:ring-2 focus:ring-sky-500 font-bold bg-white disabled:bg-slate-100"
                            />
                          </td>
                        );
                      })}
                      <td className="py-2 px-2 text-center">
                        <span
                          className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                            conferido
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                              : 'bg-amber-50 text-amber-900 border-amber-300'
                          }`}
                          title={
                            conferido
                              ? 'Total das divisões igual às aulas anuais do componente'
                              : 'Total das divisões diferente das aulas anuais do componente'
                          }
                        >
                          {conferido ? (
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <AlertCircle className="w-3 h-3 text-amber-600" />
                          )}
                          <span>{total}</span>
                        </span>
                      </td>
                    </tr>
                  );
                })}
                <tr className="bg-sky-50 border-t-2 border-sky-200">
                  <td className="py-2.5 px-3 sticky left-0 z-10 bg-sky-50 font-black uppercase text-sky-950">
                    Total por Divisão
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono font-black text-sky-900">
                    {componentes.reduce((acc, c) => acc + Number(c.aulasAnuais || 0), 0)}
                  </td>
                  {divisoes.map((div) => (
                    <td
                      key={div.divisaoId}
                      className="py-2.5 px-2 text-center font-mono font-black text-sky-900"
                    >
                      {totalDivisao(div.divisaoId)}
                    </td>
                  ))}
                  <td className="py-2.5 px-2 text-center font-mono font-black text-sky-900">
                    {componentes.reduce((acc, c) => acc + totalComponente(c.id), 0)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Médias mínimas */}
      <div className="bg-white rounded-xl border border-sky-200 shadow-2xs overflow-hidden">
        <div className="px-4 py-3 border-b border-sky-200 bg-sky-50/70 flex items-center space-x-2">
          <Calculator className="w-4 h-4 text-sky-700" />
          <span className="text-xs font-extrabold uppercase tracking-wider text-sky-950">
            Médias Mínimas de Aprovação
          </span>
        </div>

        {!parametro ? (
          <div className="p-6 text-center text-xs font-bold text-slate-700">
            Vincule um parâmetro pedagógico à matriz para configurar as médias mínimas.
          </div>
        ) : !usaAvaliacaoNumerica ? (
          <div className="p-4 flex items-start space-x-2 text-xs text-sky-900 bg-sky-50/50">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-sky-700" />
            <p className="font-semibold">
              O parâmetro <strong>{parametro.descricao}</strong> utiliza medida por{' '}
              <strong>Conceito</strong> (modalidade sem avaliação numérica, como Educação
              Infantil). As médias mínimas não se aplicam e permanecem sem valor.
            </p>
          </div>
        ) : (
          <div className="p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-3 rounded-xl border border-sky-200 bg-sky-50/40">
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                  Média Mínima Anual
                </label>
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  disabled={saving || !!schemaError}
                  value={mediaAnual}
                  onChange={(e) => setMediaAnual(e.target.value)}
                  placeholder="Não aplicável"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-sky-500 font-bold bg-white disabled:bg-slate-100"
                />
                <p className="mt-1 text-[10px] font-semibold text-slate-500">
                  Em branco = média anual não aplicável a esta modalidade.
                </p>
              </div>

              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 flex items-start space-x-2">
                <Info className="w-4 h-4 shrink-0 mt-0.5 text-sky-700" />
                <p className="text-[11px] font-semibold text-slate-600">
                  As médias são gravadas no parâmetro pedagógico da matriz e ficam disponíveis no
                  banco central SIGEIA para consulta do SIDED+.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {divisoes.map((div) => (
                <div key={div.divisaoId} className="p-3 rounded-xl border border-slate-200">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-extrabold text-slate-700">
                      {div.divisaoNome}
                    </label>
                    <span className="text-[10px] font-bold text-sky-800 bg-sky-100 px-2 py-0.5 rounded-full">
                      Valor: {div.valorDivisao}
                    </span>
                  </div>
                  <input
                    type="number"
                    min={0}
                    step={0.01}
                    disabled={saving || !!schemaError}
                    value={mediasDivisao[div.divisaoId] ?? ''}
                    onChange={(e) =>
                      setMediasDivisao((prev) => ({ ...prev, [div.divisaoId]: e.target.value }))
                    }
                    placeholder="Não aplicável"
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-sky-500 font-bold bg-white disabled:bg-slate-100"
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
