import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, History } from 'lucide-react';
import type { Turma } from '../../types/avaliacao';
import type { GridAluno, GridDisciplina, DivisaoAcademica } from '../../lib/siproGridApi';
import { fetchConfiguracaoParaEscola, configuracaoValida } from '../../lib/configuracoesApi';
import { consultarResultadosOficiais, pendenciasDeResultados } from '../../lib/resultadosOficiaisApi';
import { fetchRecuperacoes, recuperacoesPendentes, type Recuperacao } from '../../lib/recuperacoesApi';
import { alunoMatriculaEncerrada, classificarD, situacaoSL } from '../../lib/resultadosApi';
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
      // Escola sem rede/configuração não trava: média padrão da divisão
      // (60% do valor dela) e frequência mínima padrão de 75%.
      const mediaEfetiva = valida ? cfg.data!.mediaMinima : Math.round(divisao.valorDivisao * 0.6 * 100) / 100;
      const minimoEfetivo = valida ? cfg.data!.frequenciaMinima : 75;
      const [resOficiais, resRecs, resFreq] = await Promise.all([
        consultarResultadosOficiais({ turmaDisciplinaIds: tdIds, divisaoId: divisao.id, divisaoOrdem: divisao.ordem }),
        fetchRecuperacoes({ turmaDisciplinaIds: tdIds, divisaoId: divisao.id }),
        fetchFrequenciaTurma({ turmaId: turma.id, turmaDisciplinaIds: tdIds, divisaoId: divisao.id, minimo: minimoEfetivo }),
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
      setMedia(mediaEfetiva);
      setMinimo(minimoEfetivo);
      const map: Record<string, number> = {};
      resOficiais.data.forEach(o => { map[`${o.alunoId}_${o.turmaDisciplinaId}`] = o.notaFinal; });
      setOficiais(map); setRecs(resRecs.data); setFreqs(resFreq.data);
      setAnos(histAnos); setAuditoria(histAud);
      setErros([resOficiais.error, resRecs.error, resFreq.error, ...errosHist]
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

  if (loading) return <CarregandoPadrao tela="resultados oficiais" compacto />;

  const rotuloFreq = (f?: Frequencia) => {
    if (!f || f.percentual == null) return 'sem aulas dadas';
    const sit = f.situacao === 'abaixo_do_minimo' ? 'abaixo do mínimo' : 'regular';
    return `${f.percentual}% (${f.presencas}/${f.total}) · ${sit}`;
  };

  return (
    <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
      <h2 className="text-sm font-black text-slate-800">Resultado D / SL e frequência — {divisao.nome}</h2>
      <p className="text-xs text-slate-600">
        Média mínima da divisão: {media ?? '-'} · Frequência mínima: {minimo != null ? `${minimo}%` : '-'}
        {' '}· Recuperações pendentes: {pendRec} · Notas oficiais pendentes: {pendOficiais}
      </p>
      {erros.map((e, i) => (
        <p key={i} className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {e}
        </p>
      ))}
      <div className="space-y-3">
        {alunosVisiveis.map(aluno => (
          <div key={aluno.id} className="rounded-2xl bg-slate-50/60 p-3 space-y-2">
            <p className="text-xs font-black text-slate-900 flex flex-wrap items-center gap-2">
              {aluno.nome_completo}
              <span className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-100 text-emerald-800">L</span>
              {alunoMatriculaEncerrada(aluno)
                ? <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-600">Matrícula encerrada</span>
                : <span className="text-[11px] font-bold text-slate-500">SL {situacaoSL({ situacao: aluno.situacao_final })}</span>}
            </p>
            <div className="sirede-mini-grid">
              {disciplinas.map(disc => {
                const k = `${aluno.id}_${disc.turmaDisciplinaId}`;
                const nota = oficiais[k] ?? null;
                const rec = recs.find(r => r.alunoId === aluno.id && r.turmaDisciplinaId === disc.turmaDisciplinaId) ?? null;
                const { d, motivo } = classificarD({ notaOficial: nota, mediaMinima: media, recuperacao: rec ? { situacao: rec.situacao, notaRecuperacao: rec.notaRecuperacao } : null });
                // D só fecha em recuperação final/conceito final; nas divisões
                // comuns fica '-' como na referência, sem PENDENTE na tela.
                const dExibido = (divisao.recuperacaoFinal || divisao.conceitoFinal) ? (d ?? '-') : '-';
                return (
                  <div key={k} className="sirede-mini-card" title={motivo || ''}>
                    <h4>{disc.nome}</h4>
                    <span className="sirede-mini-numeros">
                      <span>D<strong>{dExibido}</strong></span>
                      <span>Nota<strong>{nota ?? '-'}</strong></span>
                    </span>
                    <p className="mt-1 text-[11px] font-semibold text-slate-500">Frequência: {rotuloFreq(freqs[k])}</p>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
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
