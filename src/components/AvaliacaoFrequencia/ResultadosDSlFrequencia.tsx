import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, History } from 'lucide-react';
import type { Turma } from '../../types/avaliacao';
import type { GridAluno, GridDisciplina, DivisaoAcademica } from '../../lib/siproGridApi';
import { fetchConfiguracaoParaEscola, configuracaoValida } from '../../lib/configuracoesApi';
import { consultarResultadosOficiais, pendenciasDeResultados } from '../../lib/resultadosOficiaisApi';
import { fetchRecuperacoes, recuperacoesPendentes, type Recuperacao } from '../../lib/recuperacoesApi';
import { classificarD, situacaoSL } from '../../lib/resultadosApi';
import { fetchFrequenciaTurma, type Frequencia } from '../../lib/frequenciaApi';
import { formatDateToDisplay } from '../../utils/codeAndDateUtils';
import { fetchAnosHistorico, fetchAuditoriaHistorico, type AnoHistorico, type RegistroAuditoriaHistorico } from '../../lib/historicoAcademicoApi';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';

interface Props {
  turma: Turma;
  alunos: GridAluno[];
  disciplinas: GridDisciplina[];
  divisao: DivisaoAcademica | null;
  alunoSelecionadoId?: string;
}

/** D/SL, frequência e histórico (Etapas 5/6/10) na tela existente da turma.
 *  Nota oficial vem de notas_confirmadas; média/mínimo só da configuração
 *  rede+ano — sem configuração, D e situação de frequência ficam pendentes. */
export const ResultadosDSlFrequencia: React.FC<Props> = ({ turma, alunos, disciplinas, divisao, alunoSelecionadoId }) => {
  const [loading, setLoading] = useState(false);
  const [erros, setErros] = useState<string[]>([]);
  const [media, setMedia] = useState<number | null>(null);
  const [minimo, setMinimo] = useState<number | null>(null);
  const [oficiais, setOficiais] = useState<Record<string, number>>({});
  const [recs, setRecs] = useState<Recuperacao[]>([]);
  const [freqs, setFreqs] = useState<Record<string, Frequencia>>({});
  const [anos, setAnos] = useState<AnoHistorico[]>([]);
  const [auditoria, setAuditoria] = useState<RegistroAuditoriaHistorico[]>([]);
  const anoLetivo = Number.parseInt(String(turma.anoAdministrativo || ''), 10) || new Date().getFullYear();
  const tdIds = useMemo(() => disciplinas.map(d => d.turmaDisciplinaId), [disciplinas]);
  const alunosVisiveis = alunoSelecionadoId ? alunos.filter(a => a.id === alunoSelecionadoId) : alunos;

  useEffect(() => {
    let active = true;
    async function load() {
      if (!divisao || !tdIds.length || !alunos.length) return;
      setLoading(true); setErros([]);
      const cfg = await fetchConfiguracaoParaEscola(turma.escolaId, anoLetivo);
      const valida = configuracaoValida(cfg.data);
      const [resOficiais, resRecs, resFreq] = await Promise.all([
        consultarResultadosOficiais({ turmaDisciplinaIds: tdIds, divisaoId: divisao.id, divisaoOrdem: divisao.ordem }),
        fetchRecuperacoes({ turmaDisciplinaIds: tdIds, divisaoId: divisao.id }),
        fetchFrequenciaTurma({ turmaId: turma.id, turmaDisciplinaIds: tdIds, divisaoId: divisao.id, minimo: valida ? cfg.data!.frequenciaMinima : null }),
      ]);
      let histAnos: AnoHistorico[] = []; let histAud: RegistroAuditoriaHistorico[] = [];
      const errosHist: string[] = [];
      if (alunoSelecionadoId) {
        const [h, a] = await Promise.all([fetchAnosHistorico(alunoSelecionadoId), fetchAuditoriaHistorico(alunoSelecionadoId)]);
        histAnos = h.data; histAud = a.data;
        if (h.error) errosHist.push(h.error);
        if (a.error) errosHist.push(a.error);
      }
      if (!active) return;
      setMedia(valida ? cfg.data!.mediaMinima : null);
      setMinimo(valida ? cfg.data!.frequenciaMinima : null);
      const map: Record<string, number> = {};
      resOficiais.data.forEach(o => { map[`${o.alunoId}_${o.turmaDisciplinaId}`] = o.notaFinal; });
      setOficiais(map); setRecs(resRecs.data); setFreqs(resFreq.data);
      setAnos(histAnos); setAuditoria(histAud);
      setErros([cfg.error, resOficiais.error, resRecs.error, resFreq.error, ...errosHist]
        .filter((e): e is string => !!e));
      setLoading(false);
    }
    load();
    return () => { active = false; };
  }, [turma.id, turma.escolaId, anoLetivo, divisao?.id, divisao?.ordem, tdIds.join(','), alunos.length, alunoSelecionadoId]);

  if (!divisao || !disciplinas.length || !alunos.length) return null;
  const pendRec = recuperacoesPendentes(recs).length;
  const pendOficiais = pendenciasDeResultados(
    Object.entries(oficiais).map(([k, notaFinal]) => {
      const [alunoId, turmaDisciplinaId] = k.split('_');
      return { id: k, alunoId, turmaDisciplinaId, divisaoId: divisao.id, trimestre: divisao.ordem, notaFinal, somaOriginal: null, justificativa: null, atualizadoEm: null };
    }),
    alunosVisiveis.flatMap(a => disciplinas.map(d => ({ alunoId: a.id, turmaDisciplinaId: d.turmaDisciplinaId, divisaoId: divisao.id }))),
  ).length;

  return (
    <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
      <h2 className="text-sm font-black text-slate-800">Resultado D / SL e frequência — {divisao.nome}</h2>
      <p className="text-xs text-slate-600">
        Média mínima: {media ?? 'pendente de configuração'} · Frequência mínima: {minimo != null ? `${minimo}%` : 'pendente de configuração'}
        {' '}· Recuperações pendentes: {pendRec} · Notas oficiais pendentes: {pendOficiais}
      </p>
      {loading && <CarregandoPadrao tela="resultados oficiais" compacto />}
      {erros.map((e, i) => (
        <p key={i} className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {e}
        </p>
      ))}
      {!loading && (
        <div className="overflow-x-auto max-h-96 overflow-y-auto">
          <table className="w-full text-xs">
            <thead><tr className="text-left text-slate-500">
              <th className="py-1 pr-2">Aluno</th><th className="py-1 pr-2">Disciplina</th>
              <th className="py-1 pr-2">Nota oficial</th><th className="py-1 pr-2">D</th>
              <th className="py-1 pr-2">SL</th><th className="py-1">Frequência</th>
            </tr></thead>
            <tbody>
              {alunosVisiveis.flatMap(aluno => disciplinas.map(disc => {
                const k = `${aluno.id}_${disc.turmaDisciplinaId}`;
                const nota = oficiais[k] ?? null;
                const rec = recs.find(r => r.alunoId === aluno.id && r.turmaDisciplinaId === disc.turmaDisciplinaId) ?? null;
                const { d, motivo } = classificarD({ notaOficial: nota, mediaMinima: media, recuperacao: rec ? { situacao: rec.situacao, notaRecuperacao: rec.notaRecuperacao } : null });
                const f = freqs[k];
                return (
                  <tr key={k} className="border-t border-slate-100">
                    <td className="py-1 pr-2 font-semibold">{aluno.nome_completo}</td>
                    <td className="py-1 pr-2">{disc.nome}</td>
                    <td className="py-1 pr-2">{nota ?? '—'}</td>
                    <td className="py-1 pr-2 font-extrabold" title={motivo || ''}>{d ?? 'PENDENTE'}</td>
                    <td className="py-1 pr-2">{situacaoSL({ situacao: aluno.situacao_final })}</td>
                    <td className="py-1">{f?.percentual != null ? `${f.percentual}% (${f.presencas}/${f.total}) — ${f.situacao}` : 'sem dados'}</td>
                  </tr>
                );
              }))}
            </tbody>
          </table>
        </div>
      )}
      {alunoSelecionadoId && (
        <div className="space-y-1">
          <h3 className="text-xs font-extrabold text-slate-700 flex items-center gap-1"><History className="w-4 h-4" /> Histórico acadêmico</h3>
          {anos.length ? anos.map((a, i) => (
            <p key={i} className="text-xs text-slate-600">{a.anoLetivo ?? 'ano não informado'} — SL {a.situacaoSL}{a.situacaoFinal ? ` — ${a.situacaoFinal}` : ''}</p>
          )) : <p className="text-xs text-slate-500">Sem registros de histórico para este aluno.</p>}
          {auditoria.slice(0, 20).map(r => (
            <p key={r.id} className="text-[11px] text-slate-500">Auditoria {r.anoLetivo ?? ''} · {r.entidade ?? ''} · {r.campo ?? ''} · {r.criadoEm ? formatDateToDisplay(String(r.criadoEm)) : ''}</p>
          ))}
        </div>
      )}
    </section>
  );
};
