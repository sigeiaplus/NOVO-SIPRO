import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft, Award, BadgeCheck, CalendarCheck2, ClipboardList, Eye,
  FileDown, FileText, History, IdCard, Search, Stamp, Users,
} from 'lucide-react';
import type { School } from '../../types/student';
import {
  fetchTurmasPedagogico, type TurmaPedagogico,
} from '../../lib/turmasPedagogicoApi';
import {
  DOCUMENTO_UNIFICADO, blocosDeclaracao, fetchDadosEmissao, fetchEscolaDocumento,
  fetchHistoricoEmissoes, gerarDocxDeclaracoes, gerarPdfDeclaracoes, hojeBr,
  registrarEmissoes, resolverSituacaoDeclaracao,
  type AlunoDocumento, type DeclaracaoDados, type DiretorDocumento,
  type EmissaoDocumento, type EscolaDocumento, type TurmaDocumento,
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

// Tela 3 (Emitir): seleção múltipla de documentos. Só a declaração
// unificada está funcional; os demais ficam Em breve, desabilitados,
// sem simular função.
const DOCUMENTOS = [
  {
    titulo: DOCUMENTO_UNIFICADO,
    descricao: 'Matrícula e escolaridade num documento só, com o texto conforme a situação do aluno.',
    icon: IdCard,
    funcional: true,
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

type Etapa = 'turmas' | 'alunos' | 'emitir';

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
const PreviaDeclaracao: React.FC<{ dados: DeclaracaoDados }> = ({ dados }) => (
  <div className="mx-auto w-full max-w-[794px] overflow-hidden rounded-md border border-slate-300 bg-white shadow-sm">
    <div className="h-2 bg-[#0C326F]" />
    <div className="h-1 bg-[#12A437]" />
    <div className="px-6 py-8 font-serif text-slate-900 sm:px-14 sm:py-12">
      {blocosDeclaracao(dados).map((bloco, indice) => {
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
        if (bloco.tipo === 'autenticidade') {
          return <p key={indice} className="mt-10 break-words text-center text-xs text-slate-600">{bloco.texto}</p>;
        }
        return <p key={indice} className="text-center text-sm">{bloco.texto}</p>;
      })}
    </div>
  </div>
);

export const DocumentosPedagogico: React.FC<Props> = ({
  activeSchool, anoLetivoPeriodoId, anoLetivo, onShowToast,
}) => {
  const [etapa, setEtapa] = useState<Etapa>('turmas');
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [turmas, setTurmas] = useState<TurmaPedagogico[]>([]);
  const [turma, setTurma] = useState<TurmaDocumento | null>(null);
  const [alunos, setAlunos] = useState<AlunoDocumento[]>([]);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [buscaAluno, setBuscaAluno] = useState('');
  const [documentosSelecionados, setDocumentosSelecionados] = useState<Set<string>>(
    new Set([DOCUMENTO_UNIFICADO]),
  );
  const [escola, setEscola] = useState<EscolaDocumento | null>(null);
  const [diretor, setDiretor] = useState<DiretorDocumento>({ nome: '', registro: '', gestores: 0 });
  const [historico, setHistorico] = useState<EmissaoDocumento[]>([]);
  const [emitindo, setEmitindo] = useState(false);
  const [codigos, setCodigos] = useState<Record<string, string>>({});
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

  // Tela 1: seleção de turma, igual Turmas.
  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    setErro('');
    void (async () => {
      const [resultadoTurmas, resultadoEscola] = await Promise.all([
        fetchTurmasPedagogico(activeSchool.id, anoLetivoPeriodoId ?? ''),
        fetchEscolaDocumento(activeSchool.id),
      ]);
      if (!ativo) return;
      setCarregando(false);
      if (resultadoTurmas.error) setErro(resultadoTurmas.error);
      else setTurmas(resultadoTurmas.data);
      if (resultadoEscola.error) setErro(resultadoEscola.error);
      else setEscola(resultadoEscola.data);
    })();
    void carregarHistorico();
    return () => { ativo = false; };
  }, [activeSchool.id, anoLetivoPeriodoId, carregarHistorico]);

  const escolherTurma = async (escolhida: TurmaPedagogico) => {
    if (!anoLetivo) {
      setErro('Selecione o ano letivo no cabeçalho antes de emitir.');
      return;
    }
    setSelecionados(new Set());
    setBuscaAluno('');
    setCodigos({});
    setEtapa('alunos');
    setErro('');
    setCarregando(true);
    const { data, error } = await fetchDadosEmissao(activeSchool.id, escolhida.id, anoLetivo);
    setCarregando(false);
    if (error || !data) {
      setErro(error || 'Erro ao carregar os alunos da turma. Tente novamente.');
      setTurma(null);
      setAlunos([]);
      return;
    }
    setTurma(data.turma);
    setAlunos(data.alunos);
    setDiretor(data.diretor);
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

  const urlValidacao = `${window.location.origin}/validar-documento`;

  const declaracoes = useMemo<DeclaracaoDados[]>(() => {
    if (!escola || !turma || !anoLetivo) return [];
    if (!documentosSelecionados.has(DOCUMENTO_UNIFICADO)) return [];
    return alunosSelecionados.flatMap((aluno) => {
      const resolvida = resolverSituacaoDeclaracao(aluno, turma, anoLetivo);
      if (!resolvida.situacao) return [];
      return [{
        escola,
        alunoId: aluno.id,
        alunoNome: aluno.nome,
        alunoNascimento: aluno.dataNascimento,
        filiacao1: aluno.filiacao1,
        filiacao2: aluno.filiacao2,
        situacao: resolvida.situacao,
        textoSituacao: resolvida.textoSituacao,
        anoLetivo,
        dataEmissao: hojeBr(),
        diretorNome: diretor.nome,
        diretorRegistro: diretor.registro,
        codigoVerificacao: codigos[aluno.id] ?? '',
        urlValidacao,
      }];
    });
  }, [escola, turma, anoLetivo, alunosSelecionados, documentosSelecionados, diretor, codigos, urlValidacao]);

  const pendencias = useMemo(() => {
    const lista: string[] = [];
    if (!anoLetivo) lista.push('ano letivo não selecionado no cabeçalho');
    if (turma && !turma.anoSerie) lista.push('ano/série da turma');
    if (turma && !turma.etapa) lista.push('etapa de ensino da turma');
    if (turma && !turma.turno) lista.push('turno da turma');
    if (diretor.gestores === 0) {
      lista.push('diretor(a) em Servidores (nenhum gestor/diretor ativo cadastrado)');
    } else if (diretor.gestores > 1) {
      lista.push(`diretor(a) único em Servidores (há ${diretor.gestores} gestores/diretores ativos)`);
    } else if (!diretor.registro) {
      lista.push(`registro do(a) diretor(a) ${diretor.nome} em Servidores`);
    }
    if (turma && anoLetivo) {
      for (const aluno of alunosSelecionados) {
        if (!aluno.dataNascimento) lista.push(`data de nascimento de ${aluno.nome}`);
        if (!aluno.filiacao1) lista.push(`filiação de ${aluno.nome}`);
        const resolvida = resolverSituacaoDeclaracao(aluno, turma, anoLetivo);
        if (resolvida.pendencia) lista.push(resolvida.pendencia);
      }
    }
    return lista;
  }, [anoLetivo, turma, diretor, alunosSelecionados]);

  const emitido = declaracoes.length > 0
    && declaracoes.every((d) => Boolean(d.codigoVerificacao));

  // Emitir registra no servidor e gera o código de cada documento;
  // depois disso PDF e DOCX baixam o mesmo documento emitido.
  const emitir = async () => {
    if (!declaracoes.length || pendencias.length || emitido) return;
    setEmitindo(true);
    try {
      const { codigos: gerados, error } = await registrarEmissoes(
        activeSchool.id,
        declaracoes.map((d) => ({ alunoId: d.alunoId, situacao: d.situacao })),
      );
      if (error || gerados.length !== declaracoes.length) {
        onShowToast?.(`Não foi possível emitir: ${error || 'resposta incompleta do servidor.'}`, 'error');
        return;
      }
      const mapa: Record<string, string> = {};
      declaracoes.forEach((d, indice) => { mapa[d.alunoId] = gerados[indice]; });
      setCodigos(mapa);
      onShowToast?.(
        declaracoes.length === 1
          ? 'Documento emitido, com código de autenticidade.'
          : `${declaracoes.length} documentos emitidos, um para cada aluno.`,
        'success',
      );
      void carregarHistorico();
    } finally {
      setEmitindo(false);
    }
  };

  const exportar = (formato: 'pdf' | 'docx') => {
    if (!emitido) return;
    const blob = formato === 'pdf'
      ? gerarPdfDeclaracoes(declaracoes)
      : gerarDocxDeclaracoes(declaracoes);
    const nomeBase = declaracoes.length === 1
      ? `declaracao-matricula-escolaridade-${nomeArquivoAluno(declaracoes[0].alunoNome)}`
      : `declaracoes-matricula-escolaridade-${nomeArquivoAluno(turma?.nomeSimples || turma?.nome || 'turma')}`;
    baixar(blob, `${nomeBase}.${formato}`);
  };

  const alternarAluno = (id: string) => {
    setCodigos({});
    setSelecionados((atual) => {
      const proximo = new Set(atual);
      if (proximo.has(id)) proximo.delete(id);
      else proximo.add(id);
      return proximo;
    });
  };

  const alternarDocumento = (titulo: string) => {
    setCodigos({});
    setDocumentosSelecionados((atual) => {
      const proximo = new Set(atual);
      if (proximo.has(titulo)) proximo.delete(titulo);
      else proximo.add(titulo);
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
          {etapa === 'turmas' && '1. Selecione a turma.'}
          {etapa === 'alunos' && `2. Selecione o(s) aluno(s) da turma ${turma?.nomeSimples || turma?.nome || ''}.`}
          {etapa === 'emitir' && '3. Emitir: escolha o(s) documento(s), confira e emita.'}
        </p>
      </div>

      {erro && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-800">
          {erro}
        </div>
      )}

      {etapa === 'turmas' && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-black text-slate-800">Turmas do ano letivo</span>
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

      {etapa === 'alunos' && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={botaoSecundario} onClick={() => setEtapa('turmas')}>
              <ArrowLeft className="h-4 w-4" /> Turmas
            </button>
            <span className="text-sm font-black text-slate-800">
              {turma?.nomeSimples || turma?.nome}
              {turma?.anoSerie ? ` · ${turma.anoSerie}` : ''}
              {turma?.turno ? ` · ${turma.turno}` : ''}
            </span>
            <button
              type="button"
              className={`${botaoPrincipal} ml-auto`}
              disabled={selecionados.size === 0}
              onClick={() => setEtapa('emitir')}
            >
              <Stamp className="h-4 w-4" />
              Emitir ({selecionados.size})
            </button>
          </div>

          <section className={cartao}>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-sm font-extrabold text-slate-800">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[#12A437]"
                  checked={alunos.length > 0 && selecionados.size === alunos.length}
                  onChange={(e) => {
                    setCodigos({});
                    setSelecionados(
                      e.target.checked ? new Set(alunos.map((a) => a.id)) : new Set(),
                    );
                  }}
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
                          {aluno.situacaoEncerramento
                            || aluno.situacaoMatricula
                            || 'Sem matrícula neste ano'}
                          {aluno.dataNascimento ? ` · Nascimento: ${aluno.dataNascimento}` : ' · Sem data de nascimento'}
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

      {etapa === 'emitir' && turma && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={botaoSecundario} onClick={() => setEtapa('alunos')}>
              <ArrowLeft className="h-4 w-4" /> Alunos
            </button>
            <span className="text-sm font-black text-slate-800">
              {alunosSelecionados.length === 1
                ? '1 aluno selecionado'
                : `${alunosSelecionados.length} alunos, um documento para cada um`}
            </span>
            <div className="ml-auto flex flex-wrap gap-2">
              <button
                type="button"
                className={botaoPrincipal}
                disabled={emitindo || emitido || pendencias.length > 0 || declaracoes.length === 0}
                onClick={() => void emitir()}
              >
                <Stamp className="h-4 w-4" />
                {emitido ? 'Emitido' : 'Emitir documentos'}
              </button>
              <button
                type="button"
                className={botaoSecundario}
                disabled={!emitido}
                onClick={() => exportar('pdf')}
              >
                <FileDown className="h-4 w-4" /> PDF
              </button>
              <button
                type="button"
                className={botaoSecundario}
                disabled={!emitido}
                onClick={() => exportar('docx')}
              >
                <FileDown className="h-4 w-4" /> DOCX
              </button>
            </div>
          </div>

          <section className={cartao}>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-black text-slate-900">
              <Eye className="h-4 w-4 text-[#0C326F]" />
              Documento(s) para emitir
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {DOCUMENTOS.map((documento) => {
                const Icon = documento.icon;
                const marcado = documentosSelecionados.has(documento.titulo);
                return (
                  <label
                    key={documento.titulo}
                    className={`space-y-3 rounded-2xl border bg-white p-4 ${documento.funcional ? 'cursor-pointer' : 'cursor-not-allowed opacity-70'} ${marcado ? 'border-[#12A437]' : 'border-slate-200'}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="sirede-servico-icone p-3">
                        <Icon className="h-6 w-6" />
                      </div>
                      {documento.funcional ? (
                        <input
                          type="checkbox"
                          className="mt-1 h-5 w-5 accent-[#12A437]"
                          checked={marcado}
                          onChange={() => alternarDocumento(documento.titulo)}
                          aria-label={documento.titulo}
                        />
                      ) : (
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-slate-500">
                          Em breve
                        </span>
                      )}
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-black text-slate-900">{documento.titulo}</p>
                      <p className="text-xs font-medium leading-relaxed text-slate-500">{documento.descricao}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          </section>

          {pendencias.length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-bold text-amber-900">
              Falta completar no cadastro antes de emitir: {pendencias.join('; ')}.
            </div>
          )}

          {declaracoes.length === 0 ? (
            <p className={`${cartao} text-sm font-semibold text-slate-500`}>
              Selecione um documento funcional para ver a pré-visualização.
            </p>
          ) : (
            <div className="space-y-6">
              {declaracoes.map((dados) => (
                <PreviaDeclaracao key={dados.alunoId} dados={dados} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};
