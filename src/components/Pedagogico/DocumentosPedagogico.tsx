import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft, Award, BadgeCheck, CalendarCheck2, ClipboardList, Eye,
  FileDown, FileText, GraduationCap, History, IdCard, Search, Users,
} from 'lucide-react';
import type { School } from '../../types/student';
import {
  fetchTurmasPedagogico, type TurmaPedagogico,
} from '../../lib/turmasPedagogicoApi';
import {
  blocosDeclaracaoMatricula, fetchAlunosTurmaDocumento, fetchDiretorDocumento,
  fetchEscolaDocumento, fetchHistoricoEmissoes, gerarDocxDeclaracoes,
  gerarPdfDeclaracoes, hojeBr, registrarEmissoes,
  type AlunoDocumento, type DeclaracaoMatriculaDados, type EmissaoDocumento,
  type EscolaDocumento,
} from '../../lib/documentosApi';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';
import {
  FiltroTurmas, TurmaCardQuadrado, TurmasLayoutToggle,
  classeLayoutTurmas, useFiltroTurmas, useLayoutTurmas,
} from '../ui/TurmaCardQuadrado';

interface Props {
  activeSchool: School;
  anoLetivoPeriodoId?: string;
  anoLetivo?: number;
  anoLetivoSituacao?: string;
  onShowToast?: (m: string, tipo?: string) => void;
}

const DOCUMENTOS = [
  {
    titulo: 'Declaração de Matrícula',
    descricao: 'Comprova a matrícula do aluno no ano letivo, turma e turno.',
    icon: IdCard,
    funcional: true,
  },
  {
    titulo: 'Declaração de Escolaridade',
    descricao: 'Escolaridade do aluno, aguardando planejamento próprio.',
    icon: GraduationCap,
    funcional: false,
  },
  {
    titulo: 'Boletim Escolar',
    descricao: 'Notas e frequência do período, aguardando planejamento próprio.',
    icon: ClipboardList,
    funcional: false,
  },
  {
    titulo: 'Histórico Escolar',
    descricao: 'Trajetória escolar completa, aguardando planejamento próprio.',
    icon: History,
    funcional: false,
  },
  {
    titulo: 'Declaração de Transferência',
    descricao: 'Saída do aluno para outra escola, aguardando planejamento próprio.',
    icon: FileText,
    funcional: false,
  },
  {
    titulo: 'Dados Gerais',
    descricao: 'Dados gerais do aluno, aguardando planejamento próprio.',
    icon: Users,
    funcional: false,
  },
  {
    titulo: 'Certificado de Conclusão / Diploma',
    descricao: 'Conclusão da etapa de ensino, aguardando planejamento próprio.',
    icon: Award,
    funcional: false,
  },
  {
    titulo: 'Declaração de Frequência',
    descricao: 'Frequência do aluno, aguardando planejamento próprio.',
    icon: CalendarCheck2,
    funcional: false,
  },
];

type Etapa = 'catalogo' | 'turmas' | 'alunos' | 'previa';

const cartao = 'rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5';
const botaoPrincipal =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#0C326F] px-4 py-2 text-sm font-extrabold text-white cursor-pointer hover:bg-[#12A437] disabled:cursor-not-allowed disabled:opacity-50';
const botaoSecundario =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-extrabold text-slate-800 cursor-pointer hover:border-[#0C326F] disabled:cursor-not-allowed disabled:opacity-50';

const baixar = (blob: Blob, nomeArquivo: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = nomeArquivo;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
};

const nomeArquivoAluno = (nome: string) => nome
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const dataHoraBr = (iso: string) => {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return iso;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  }).format(data);
};

/** Prévia formal A4, mesmo modelo de texto do PDF e do DOCX. */
const PreviaDeclaracao: React.FC<{ dados: DeclaracaoMatriculaDados }> = ({ dados }) => (
  <div className="mx-auto w-full max-w-[794px] overflow-hidden rounded-md border border-slate-300 bg-white shadow-sm">
    <div className="h-2 bg-[#0C326F]" />
    <div className="h-1 bg-[#12A437]" />
    <div className="px-6 py-8 font-serif text-slate-900 sm:px-14 sm:py-12">
      {blocosDeclaracaoMatricula(dados).map((bloco, indice) => {
        if (bloco.tipo === 'cabecalho-nome') {
          return <p key={indice} className="text-center text-lg font-bold leading-snug">{bloco.texto}</p>;
        }
        if (bloco.tipo === 'cabecalho-linha') {
          return <p key={indice} className="text-center text-[13px] leading-snug">{bloco.texto}</p>;
        }
        if (bloco.tipo === 'titulo') {
          return <h3 key={indice} className="my-10 text-center text-xl font-bold tracking-wide">{bloco.texto}</h3>;
        }
        if (bloco.tipo === 'paragrafo') {
          return <p key={indice} className="mb-5 text-justify text-[15px] leading-7">{bloco.texto}</p>;
        }
        if (bloco.tipo === 'data') {
          return <p key={indice} className="mt-10 text-right text-[15px]">{bloco.texto}</p>;
        }
        if (bloco.tipo === 'assinatura') {
          return (
            <div key={indice} className="mt-20 text-center">
              <div className="mx-auto w-64 max-w-full border-t border-slate-900" />
              {bloco.texto && <p className="mt-1 text-[15px] font-bold">{bloco.texto}</p>}
            </div>
          );
        }
        return <p key={indice} className="text-center text-sm">{bloco.texto}</p>;
      })}
    </div>
  </div>
);

export const DocumentosPedagogico: React.FC<Props> = ({
  activeSchool, anoLetivoPeriodoId, anoLetivo, onShowToast,
}) => {
  const [etapa, setEtapa] = useState<Etapa>('catalogo');
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [turmas, setTurmas] = useState<TurmaPedagogico[]>([]);
  const [turma, setTurma] = useState<TurmaPedagogico | null>(null);
  const [alunos, setAlunos] = useState<AlunoDocumento[]>([]);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [buscaAluno, setBuscaAluno] = useState('');
  const [escola, setEscola] = useState<EscolaDocumento | null>(null);
  const [diretorNome, setDiretorNome] = useState('');
  const [historico, setHistorico] = useState<EmissaoDocumento[]>([]);
  const [exportando, setExportando] = useState(false);
  const [layout, setLayout] = useLayoutTurmas();

  const turmasFiltraveis = useMemo(() => turmas.map((t) => ({
    ...t,
    etapa: t.etapaEnsino || t.anoSerie || null,
    nivel: t.nivel || t.etapaAgregada || null,
  })), [turmas]);
  const filtroTurmas = useFiltroTurmas(turmasFiltraveis);

  const carregarHistorico = useCallback(async () => {
    const { data } = await fetchHistoricoEmissoes(activeSchool.id);
    setHistorico(data);
  }, [activeSchool.id]);

  useEffect(() => { void carregarHistorico(); }, [carregarHistorico]);

  const abrirDeclaracaoMatricula = async () => {
    setEtapa('turmas');
    setErro('');
    setCarregando(true);
    const [resultadoTurmas, resultadoEscola, diretor] = await Promise.all([
      fetchTurmasPedagogico(activeSchool.id, anoLetivoPeriodoId ?? ''),
      fetchEscolaDocumento(activeSchool.id),
      fetchDiretorDocumento(activeSchool.id),
    ]);
    setCarregando(false);
    if (resultadoTurmas.error) setErro(resultadoTurmas.error);
    else setTurmas(resultadoTurmas.data);
    if (resultadoEscola.error) setErro(resultadoEscola.error);
    else setEscola(resultadoEscola.data);
    setDiretorNome(diretor);
  };

  const escolherTurma = async (escolhida: TurmaPedagogico) => {
    setTurma(escolhida);
    setSelecionados(new Set());
    setBuscaAluno('');
    setEtapa('alunos');
    setErro('');
    setCarregando(true);
    const { data, error } = await fetchAlunosTurmaDocumento(activeSchool.id, escolhida.id);
    setCarregando(false);
    if (error) setErro(error);
    else setAlunos(data);
  };

  const alunosVisiveis = useMemo(() => {
    const termo = buscaAluno.trim().toLocaleUpperCase('pt-BR');
    if (!termo) return alunos;
    return alunos.filter((a) => a.nome.toLocaleUpperCase('pt-BR').includes(termo));
  }, [alunos, buscaAluno]);

  const alunosSelecionados = useMemo(
    () => alunos.filter((a) => selecionados.has(a.id)),
    [alunos, selecionados],
  );

  const pendencias = useMemo(() => {
    const lista: string[] = [];
    if (!anoLetivo) lista.push('ano letivo não selecionado no cabeçalho');
    if (turma && !turma.etapaEnsino && !turma.anoSerie) lista.push('etapa/ano/série da turma');
    if (turma && !turma.turno) lista.push('turno da turma');
    for (const aluno of alunosSelecionados) {
      if (!aluno.dataNascimento) lista.push(`data de nascimento de ${aluno.nome}`);
    }
    return lista;
  }, [anoLetivo, turma, alunosSelecionados]);

  const declaracoes = useMemo<DeclaracaoMatriculaDados[]>(() => {
    if (!escola || !turma || !anoLetivo) return [];
    return alunosSelecionados.map((aluno) => ({
      escola,
      alunoNome: aluno.nome,
      alunoNascimento: aluno.dataNascimento,
      anoLetivo,
      etapa: turma.etapaEnsino || turma.anoSerie,
      turma: turma.nomeSimples || turma.nome,
      turno: turma.turno,
      dataEmissao: hojeBr(),
      diretorNome,
    }));
  }, [escola, turma, anoLetivo, alunosSelecionados, diretorNome]);

  const exportar = async (formato: 'pdf' | 'docx') => {
    if (!declaracoes.length || pendencias.length) return;
    setExportando(true);
    try {
      const blob = formato === 'pdf'
        ? gerarPdfDeclaracoes(declaracoes)
        : gerarDocxDeclaracoes(declaracoes);
      const nomeBase = declaracoes.length === 1
        ? `declaracao-matricula-${nomeArquivoAluno(declaracoes[0].alunoNome)}`
        : `declaracoes-matricula-${nomeArquivoAluno(turma?.nomeSimples || turma?.nome || 'turma')}`;
      baixar(blob, `${nomeBase}.${formato}`);
      const { error } = await registrarEmissoes(
        activeSchool.id, 'Declaração de Matrícula', declaracoes.length,
      );
      if (error) {
        onShowToast?.(`Arquivo gerado, mas o histórico não gravou: ${error}`, 'error');
      } else {
        onShowToast?.(
          declaracoes.length === 1
            ? 'Declaração de Matrícula gerada.'
            : `${declaracoes.length} declarações geradas, uma para cada aluno.`,
          'success',
        );
        void carregarHistorico();
      }
    } finally {
      setExportando(false);
    }
  };

  const alternarAluno = (id: string) => {
    setSelecionados((atual) => {
      const proximo = new Set(atual);
      if (proximo.has(id)) proximo.delete(id);
      else proximo.add(id);
      return proximo;
    });
  };

  return (
    <div className="space-y-5 pb-12">
      <div className="space-y-1">
        <h1 className="flex items-center gap-2 text-xl font-black tracking-tight text-slate-900 sm:text-2xl">
          <FileText className="h-6 w-6 shrink-0 text-[#12a437]" />
          <span>Documentos</span>
        </h1>
        <p className="text-sm font-semibold text-slate-600">
          {etapa === 'catalogo' && 'Escolha o documento para emitir.'}
          {etapa === 'turmas' && 'Declaração de Matrícula: selecione a turma.'}
          {etapa === 'alunos' && `Declaração de Matrícula: selecione os alunos da turma ${turma?.nomeSimples || turma?.nome || ''}.`}
          {etapa === 'previa' && 'Confira a pré-visualização antes de exportar.'}
        </p>
      </div>

      {erro && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-800">
          {erro}
        </div>
      )}

      {etapa === 'catalogo' && (
        <>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {DOCUMENTOS.map((documento) => {
              const Icon = documento.icon;
              return (
                <button
                  key={documento.titulo}
                  type="button"
                  disabled={!documento.funcional}
                  onClick={documento.funcional ? abrirDeclaracaoMatricula : undefined}
                  className={`sirede-servico-card space-y-3 bg-white p-5 text-left ${documento.funcional ? 'cursor-pointer' : 'cursor-not-allowed opacity-70'}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="sirede-servico-icone p-3">
                      <Icon className="h-6 w-6" />
                    </div>
                    {!documento.funcional && (
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-slate-500">
                        Em breve
                      </span>
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-black text-slate-900">{documento.titulo}</p>
                    <p className="text-xs font-medium leading-relaxed text-slate-500">{documento.descricao}</p>
                  </div>
                </button>
              );
            })}
          </div>

          <section className={cartao}>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-black text-slate-900">
              <History className="h-4 w-4 text-[#0C326F]" />
              Histórico de emissões
            </h2>
            {historico.length === 0 ? (
              <p className="text-sm font-semibold text-slate-500">
                Nenhuma emissão registrada ainda.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {historico.map((emissao, indice) => (
                  <li key={`${emissao.emitidoEm}-${indice}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <span className="text-sm font-bold text-slate-800">{emissao.documento}</span>
                    <span className="text-sm font-semibold text-slate-500">{dataHoraBr(emissao.emitidoEm)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {etapa === 'turmas' && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={botaoSecundario} onClick={() => setEtapa('catalogo')}>
              <ArrowLeft className="h-4 w-4" /> Documentos
            </button>
            <div className="ml-auto flex items-center gap-2">
              <FiltroTurmas filtro={filtroTurmas.filtro} />
              <TurmasLayoutToggle layout={layout} onTrocar={setLayout} />
            </div>
          </div>
          {carregando ? (
            <CarregandoPadrao tela="Turmas" className="my-6" />
          ) : filtroTurmas.filtradas.length === 0 ? (
            <p className={`${cartao} text-sm font-semibold text-slate-500`}>
              Nenhuma turma neste ano letivo.
            </p>
          ) : (
            <div className={classeLayoutTurmas(layout)}>
              {filtroTurmas.filtradas.map((t) => (
                <TurmaCardQuadrado
                  key={t.id}
                  nome={t.nomeSimples || t.nome}
                  codigo={t.codigo || null}
                  etapa={t.etapaEnsino || t.anoSerie || null}
                  turno={t.turno || null}
                  detalhe={t.nomeSimples && t.nome !== t.nomeSimples ? t.nome : undefined}
                  apenasCard
                  onEditar={() => void escolherTurma(t)}
                  onSelecionar={() => void escolherTurma(t)}
                />
              ))}
            </div>
          )}
        </>
      )}

      {etapa === 'alunos' && turma && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={botaoSecundario} onClick={() => setEtapa('turmas')}>
              <ArrowLeft className="h-4 w-4" /> Turmas
            </button>
            <span className="text-sm font-black text-slate-800">
              {turma.nomeSimples || turma.nome}
              {turma.etapaEnsino ? ` · ${turma.etapaEnsino}` : ''}
              {turma.turno ? ` · ${turma.turno}` : ''}
            </span>
            <button
              type="button"
              className={`${botaoPrincipal} ml-auto`}
              disabled={selecionados.size === 0}
              onClick={() => setEtapa('previa')}
            >
              <Eye className="h-4 w-4" />
              Pré-visualizar ({selecionados.size})
            </button>
          </div>

          <section className={cartao}>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-sm font-extrabold text-slate-800">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[#12A437]"
                  checked={alunos.length > 0 && selecionados.size === alunos.length}
                  onChange={(e) => setSelecionados(
                    e.target.checked ? new Set(alunos.map((a) => a.id)) : new Set(),
                  )}
                />
                Todos
              </label>
              <span className="text-sm font-semibold text-slate-500">
                {selecionados.size} de {alunos.length} selecionado(s)
              </span>
              <label className="relative ml-auto w-full sm:w-72">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={buscaAluno}
                  onChange={(e) => setBuscaAluno(e.target.value)}
                  placeholder="Buscar aluno"
                  aria-label="Buscar aluno"
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white py-2 pl-10 pr-3 text-sm font-semibold text-slate-800 outline-none focus:border-[#0C326F]"
                />
              </label>
            </div>

            {carregando ? (
              <CarregandoPadrao tela="Alunos" className="my-6" />
            ) : alunosVisiveis.length === 0 ? (
              <p className="text-sm font-semibold text-slate-500">
                Nenhum aluno enturmado nesta turma.
              </p>
            ) : (
              <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
                {alunosVisiveis.map((aluno) => (
                  <li key={aluno.id}>
                    <label className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 ${selecionados.has(aluno.id) ? 'border-[#12A437] bg-emerald-50' : 'border-slate-200 bg-white'}`}>
                      <input
                        type="checkbox"
                        className="h-4 w-4 shrink-0 accent-[#12A437]"
                        checked={selecionados.has(aluno.id)}
                        onChange={() => alternarAluno(aluno.id)}
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold text-slate-900">{aluno.nome}</span>
                        <span className="block text-xs font-semibold text-slate-500">
                          {aluno.dataNascimento
                            ? `Nascimento: ${aluno.dataNascimento}`
                            : 'Sem data de nascimento na ficha'}
                        </span>
                      </span>
                      {selecionados.has(aluno.id) && (
                        <BadgeCheck className="ml-auto h-5 w-5 shrink-0 text-[#12A437]" />
                      )}
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {etapa === 'previa' && turma && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={botaoSecundario} onClick={() => setEtapa('alunos')}>
              <ArrowLeft className="h-4 w-4" /> Alunos
            </button>
            <span className="text-sm font-black text-slate-800">
              {declaracoes.length === 1
                ? '1 declaração individual'
                : `${declaracoes.length} declarações, uma para cada aluno`}
            </span>
            <div className="ml-auto flex flex-wrap gap-2">
              <button
                type="button"
                className={botaoPrincipal}
                disabled={exportando || pendencias.length > 0 || declaracoes.length === 0}
                onClick={() => void exportar('pdf')}
              >
                <FileDown className="h-4 w-4" /> Exportar PDF
              </button>
              <button
                type="button"
                className={botaoSecundario}
                disabled={exportando || pendencias.length > 0 || declaracoes.length === 0}
                onClick={() => void exportar('docx')}
              >
                <FileDown className="h-4 w-4" /> Exportar DOCX
              </button>
            </div>
          </div>

          {pendencias.length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-bold text-amber-900">
              Falta completar no cadastro antes de exportar: {pendencias.join('; ')}.
            </div>
          )}

          <div className="space-y-6">
            {declaracoes.map((dados) => (
              <PreviaDeclaracao key={dados.alunoNome} dados={dados} />
            ))}
          </div>
        </>
      )}
    </div>
  );
};
