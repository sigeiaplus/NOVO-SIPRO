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
  DOCUMENTO_BOLETIM, DOCUMENTO_UNIFICADO, blocosDeclaracao, fetchBoletins,
  fetchDadosEmissao, fetchEscolaDocumento, fetchHistoricoEmissoes,
  formatarFrequenciaBoletim, formatarNotaBoletim, gerarDocxBoletins,
  gerarDocxDeclaracoes, gerarPdfBoletins, gerarPdfDeclaracoes, hojeBr,
  registrarEmissoes, resolverSituacaoDeclaracao, salvarBrasoesEscola,
  type AlunoDocumento, type BoletimDados, type DeclaracaoDados,
  type DecisaoReclassificacaoDocumento, type DiretorDocumento,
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

// Tela 3 (Emitir): seleção múltipla de documentos. Declaração
// unificada e Boletim Escolar funcionais; os demais ficam Em breve,
// desabilitados, sem simular função.
const DOCUMENTOS = [
  {
    titulo: DOCUMENTO_UNIFICADO,
    descricao: 'Matrícula e escolaridade num documento só, com o texto conforme a situação do aluno.',
    icon: IdCard,
    funcional: true,
  },
  {
    titulo: DOCUMENTO_BOLETIM,
    descricao: 'Notas, faltas e frequência por período, com média e situação por disciplina.',
    icon: ClipboardList,
    funcional: true,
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

const CLASSE_SITUACAO_BOLETIM: Record<BoletimDados['linhas'][number]['situacao'], string> = {
  AP: 'text-[#12A437]', RC: 'text-amber-600', RF: 'text-orange-600',
  RP: 'text-red-600', INC: 'text-slate-500',
};

/** Prévia do boletim A4 paisagem, mesmo modelo da tabela do PDF/DOCX. */
const PreviaBoletim: React.FC<{ dados: BoletimDados }> = ({ dados }) => (
  <div className="mx-auto w-full max-w-[1123px] overflow-hidden rounded-md border border-slate-300 bg-white shadow-sm">
    <div className="h-2 bg-[#0C326F]" />
    <div className="h-1 bg-[#12A437]" />
    <div className="px-4 py-6 text-slate-900 sm:px-8">
      <div className="flex items-start justify-between gap-3">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center">
          {dados.escola.brasaoA
            ? <img src={dados.escola.brasaoA} alt="Brasão A da escola" className="max-h-16 max-w-16 object-contain" />
            : <span className="text-center text-[10px] font-bold text-slate-400">Brasão A</span>}
        </div>
        <div className="min-w-0 flex-1 text-center">
          {dados.escola.nome && <p className="text-base font-black leading-snug sm:text-lg">{dados.escola.nome}</p>}
          <p className="text-xs font-semibold text-slate-600">
            {[dados.escola.endereco,
              [dados.escola.municipio, dados.escola.uf].filter(Boolean).join(' - '),
            ].filter(Boolean).join(' · ')}
          </p>
          <p className="text-xs font-semibold text-slate-600">
            {dados.escola.codigoInep ? `Código INEP: ${dados.escola.codigoInep} · ` : ''}
            Ano letivo: {dados.anoLetivo}
          </p>
        </div>
        <div className="flex h-16 w-16 shrink-0 items-center justify-center">
          {dados.escola.brasaoB
            ? <img src={dados.escola.brasaoB} alt="Brasão B da escola" className="max-h-16 max-w-16 object-contain" />
            : <span className="text-center text-[10px] font-bold text-slate-400">Brasão B</span>}
        </div>
      </div>
      <h3 className="my-4 text-center text-lg font-black tracking-wide">BOLETIM ESCOLAR</h3>

      <dl className="mb-4 grid grid-cols-1 gap-x-6 gap-y-1 text-[13px] sm:grid-cols-3">
        {([
          ['Aluno', dados.alunoNome],
          ['Data de nascimento', dados.alunoNascimento || 'Não informado'],
          ['ID matrícula', dados.idMatricula || 'Não informado'],
          ['Turma', dados.turmaNome],
          ['Ano letivo', String(dados.anoLetivo)],
          ['Etapa agregada', dados.etapaAgregada || 'Não informado'],
          ['Turno', dados.turno || 'Não informado'],
          ['Situação letiva', dados.situacaoLetiva],
          ['Situação final', dados.situacaoFinal],
        ] as Array<[string, string]>).map(([rotulo, valor]) => (
          <div key={rotulo} className="flex gap-1.5">
            <dt className="shrink-0 font-black">{rotulo}:</dt>
            <dd className="min-w-0 font-semibold">{valor}</dd>
          </div>
        ))}
      </dl>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-[13px]">
          <thead>
            <tr className="bg-[#0C326F] text-white">
              <th rowSpan={2} className="border border-slate-400 px-2 py-1.5 text-left">Disciplina</th>
              {dados.periodos.map((periodo) => (
                <th key={periodo.nome} colSpan={3} className="border border-slate-400 px-2 py-1.5">
                  {periodo.recuperacaoFinal ? 'Recuperação Final' : periodo.nome}
                </th>
              ))}
              <th colSpan={3} className="border border-slate-400 px-2 py-1.5">Avaliação / Situação</th>
            </tr>
            <tr className="bg-[#0C326F] text-white">
              {dados.periodos.flatMap((periodo) => ['N', 'F', '% Freq'].map((rotulo) => (
                <th key={`${periodo.nome}-${rotulo}`} className="border border-slate-400 px-1 py-1 text-xs">{rotulo}</th>
              )))}
              <th className="border border-slate-400 px-1 py-1 text-xs">Média</th>
              <th className="border border-slate-400 px-1 py-1 text-xs">% Freq Total</th>
              <th className="border border-slate-400 px-1 py-1 text-xs">Situação</th>
            </tr>
          </thead>
          <tbody>
            {dados.linhas.map((linha, indice) => (
              <tr key={linha.disciplina} className={indice % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                <td className="border border-slate-300 px-2 py-1.5 font-semibold">{linha.disciplina}</td>
                {linha.celulas.flatMap((celula, i) => [
                  <td key={`n-${i}`} className={`border border-slate-300 px-1 py-1.5 text-center ${celula.nota === null ? 'font-semibold text-slate-500' : 'font-black'}`}>
                    {formatarNotaBoletim(celula.nota)}
                  </td>,
                  <td key={`f-${i}`} className="border border-slate-300 px-1 py-1.5 text-center">
                    {celula.faltas === null ? '—' : celula.faltas}
                  </td>,
                  <td key={`q-${i}`} className="border border-slate-300 px-1 py-1.5 text-center">
                    {formatarFrequenciaBoletim(celula.frequencia)}
                  </td>,
                ])}
                <td className={`border border-slate-300 px-1 py-1.5 text-center ${linha.media === null ? 'font-semibold text-slate-500' : 'font-black'}`}>
                  {formatarNotaBoletim(linha.media)}
                </td>
                <td className="border border-slate-300 px-1 py-1.5 text-center">
                  {formatarFrequenciaBoletim(linha.frequenciaTotal)}
                </td>
                <td className={`border border-slate-300 px-2 py-1.5 text-center font-black ${CLASSE_SITUACAO_BOLETIM[linha.situacao]}`}>
                  {linha.situacaoTexto}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs font-semibold text-slate-500">
        N: Nota · F: Faltas · INC: período sem nota oficial lançada.
      </p>
      <p className="mt-4 break-words text-center text-xs font-semibold text-slate-500">
        {dados.codigoVerificacao
          ? `Autenticidade: ${dados.codigoVerificacao} | ${dados.urlValidacao}`
          : 'Autenticidade: código gerado ao emitir o documento.'}
      </p>
    </div>
  </div>
);

/** Reduz a imagem enviada para JPEG, para caber no cadastro da escola. */
const imagemParaJpegReduzida = (arquivo: File): Promise<string> => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(arquivo);
  const imagem = new Image();
  imagem.onload = () => {
    URL.revokeObjectURL(url);
    const escala = Math.min(1, 400 / Math.max(imagem.width, imagem.height, 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(imagem.width * escala));
    canvas.height = Math.max(1, Math.round(imagem.height * escala));
    const contexto = canvas.getContext('2d');
    if (!contexto) { reject(new Error('canvas')); return; }
    contexto.fillStyle = '#ffffff';
    contexto.fillRect(0, 0, canvas.width, canvas.height);
    contexto.drawImage(imagem, 0, 0, canvas.width, canvas.height);
    resolve(canvas.toDataURL('image/jpeg', 0.85));
  };
  imagem.onerror = () => { URL.revokeObjectURL(url); reject(new Error('imagem')); };
  imagem.src = url;
});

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
  const [decisoesReclassificacao, setDecisoesReclassificacao] =
    useState<DecisaoReclassificacaoDocumento[]>([]);
  const [boletins, setBoletins] = useState<BoletimDados[]>([]);
  const [carregandoBoletins, setCarregandoBoletins] = useState(false);
  const [erroBoletins, setErroBoletins] = useState('');
  const [salvandoBrasoes, setSalvandoBrasoes] = useState(false);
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
    setDecisoesReclassificacao(data.decisoesReclassificacao);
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
        codigoVerificacao: codigos[`${DOCUMENTO_UNIFICADO}|${aluno.id}`] ?? '',
        urlValidacao,
      }];
    });
  }, [escola, turma, anoLetivo, alunosSelecionados, documentosSelecionados, diretor, codigos, urlValidacao]);

  const querDeclaracao = documentosSelecionados.has(DOCUMENTO_UNIFICADO);
  const querBoletim = documentosSelecionados.has(DOCUMENTO_BOLETIM);

  const pendencias = useMemo(() => {
    const lista: string[] = [];
    if (!anoLetivo) lista.push('ano letivo não selecionado no cabeçalho');
    if (querDeclaracao && turma && !turma.anoSerie) lista.push('ano/série da turma');
    if (querDeclaracao && turma && !turma.etapa) lista.push('etapa de ensino da turma');
    if (turma && !turma.turno) lista.push('turno da turma');
    if (querBoletim && escola && !escola.brasaoA) {
      lista.push('brasão A da escola (cadastre abaixo, em Brasões da escola)');
    }
    if (querBoletim && escola && !escola.brasaoB) {
      lista.push('brasão B da escola (cadastre abaixo, em Brasões da escola)');
    }
    if (querBoletim && erroBoletins) lista.push(`boletim: ${erroBoletins}`);
    if (querDeclaracao && diretor.gestores === 0) {
      lista.push('diretor(a) em Servidores (nenhum gestor/diretor ativo cadastrado)');
    } else if (querDeclaracao && diretor.gestores > 1) {
      lista.push(`diretor(a) único em Servidores (há ${diretor.gestores} gestores/diretores ativos)`);
    } else if (querDeclaracao && !diretor.registro) {
      lista.push(`registro do(a) diretor(a) ${diretor.nome} em Servidores`);
    }
    if (querDeclaracao && turma && anoLetivo) {
      for (const aluno of alunosSelecionados) {
        if (!aluno.dataNascimento) lista.push(`data de nascimento de ${aluno.nome}`);
        if (!aluno.filiacao1) lista.push(`filiação de ${aluno.nome}`);
        const resolvida = resolverSituacaoDeclaracao(aluno, turma, anoLetivo);
        if (resolvida.pendencia) lista.push(resolvida.pendencia);
      }
    }
    return lista;
  }, [anoLetivo, turma, diretor, alunosSelecionados, querDeclaracao, querBoletim, escola, erroBoletins]);

  // Boletim carrega notas/frequência oficiais ao entrar na tela 3.
  useEffect(() => {
    if (etapa !== 'emitir' || !querBoletim || !escola || !turma || !anoLetivo
      || alunosSelecionados.length === 0) {
      setBoletins([]);
      return;
    }
    let ativo = true;
    setCarregandoBoletins(true);
    setErroBoletins('');
    void fetchBoletins({
      escola, escolaId: activeSchool.id, turma, alunos: alunosSelecionados,
      anoLetivo, decisoesReclassificacao, urlValidacao,
    }).then(({ data, error }) => {
      if (!ativo) return;
      setCarregandoBoletins(false);
      if (error) setErroBoletins(error);
      else setBoletins(data);
    });
    return () => { ativo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etapa, querBoletim, escola, turma, anoLetivo, selecionados]);

  const boletinsComCodigo = useMemo(() => boletins.map((boletim) => ({
    ...boletim,
    escola: escola ?? boletim.escola,
    codigoVerificacao: codigos[`${DOCUMENTO_BOLETIM}|${boletim.alunoId}`] ?? '',
  })), [boletins, codigos, escola]);

  const totalDocumentos = declaracoes.length + boletinsComCodigo.length;
  const emitido = totalDocumentos > 0
    && declaracoes.every((d) => Boolean(d.codigoVerificacao))
    && boletinsComCodigo.every((b) => Boolean(b.codigoVerificacao));

  // Emitir registra no servidor e gera o código de cada documento;
  // depois disso PDF e DOCX baixam o mesmo documento emitido.
  const emitir = async () => {
    if (!totalDocumentos || pendencias.length || emitido || carregandoBoletins) return;
    const itens = [
      ...declaracoes.map((d) => ({
        alunoId: d.alunoId, documento: DOCUMENTO_UNIFICADO, situacao: d.situacao as string,
      })),
      ...boletinsComCodigo.map((b) => ({
        alunoId: b.alunoId, documento: DOCUMENTO_BOLETIM, situacao: b.situacaoEmissao,
      })),
    ];
    setEmitindo(true);
    try {
      const { codigos: gerados, error } = await registrarEmissoes(activeSchool.id, itens);
      if (error || gerados.length !== itens.length) {
        onShowToast?.(`Não foi possível emitir: ${error || 'resposta incompleta do servidor.'}`, 'error');
        return;
      }
      const mapa: Record<string, string> = {};
      itens.forEach((item, indice) => {
        mapa[`${item.documento}|${item.alunoId}`] = gerados[indice];
      });
      setCodigos(mapa);
      onShowToast?.(
        itens.length === 1
          ? 'Documento emitido, com código de autenticidade.'
          : `${itens.length} documentos emitidos, um de cada tipo para cada aluno.`,
        'success',
      );
      void carregarHistorico();
    } finally {
      setEmitindo(false);
    }
  };

  const enviarBrasao = async (lado: 'A' | 'B', arquivo: File | null) => {
    if (!arquivo || !escola) return;
    setSalvandoBrasoes(true);
    try {
      const imagem = await imagemParaJpegReduzida(arquivo);
      const brasaoA = lado === 'A' ? imagem : escola.brasaoA;
      const brasaoB = lado === 'B' ? imagem : escola.brasaoB;
      const { error } = await salvarBrasoesEscola(activeSchool.id, brasaoA, brasaoB);
      if (error) {
        onShowToast?.(`Não foi possível salvar o brasão: ${error}`, 'error');
        return;
      }
      setEscola({ ...escola, brasaoA, brasaoB });
      setCodigos({});
      onShowToast?.(`Brasão ${lado} da escola salvo.`, 'success');
    } catch {
      onShowToast?.('Não foi possível ler essa imagem. Envie JPG ou PNG.', 'error');
    } finally {
      setSalvandoBrasoes(false);
    }
  };

  const exportar = (formato: 'pdf' | 'docx') => {
    if (!emitido) return;
    const sufixo = alunosSelecionados.length === 1
      ? nomeArquivoAluno(alunosSelecionados[0].nome)
      : nomeArquivoAluno(turma?.nomeSimples || turma?.nome || 'turma');
    if (declaracoes.length > 0) {
      baixar(
        formato === 'pdf' ? gerarPdfDeclaracoes(declaracoes) : gerarDocxDeclaracoes(declaracoes),
        `declaracao-matricula-escolaridade-${sufixo}.${formato}`,
      );
    }
    if (boletinsComCodigo.length > 0) {
      window.setTimeout(() => baixar(
        formato === 'pdf' ? gerarPdfBoletins(boletinsComCodigo) : gerarDocxBoletins(boletinsComCodigo),
        `boletim-escolar-${sufixo}.${formato}`,
      ), declaracoes.length > 0 ? 600 : 0);
    }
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
                disabled={emitindo || emitido || pendencias.length > 0 || totalDocumentos === 0 || carregandoBoletins}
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

          {querBoletim && (
            <section className={cartao}>
              <h2 className="mb-1 text-sm font-black text-slate-900">Brasões da escola</h2>
              <p className="mb-3 text-xs font-semibold text-slate-500">
                Brasão A e brasão B saem nos lados do cabeçalho do boletim.
                Envie a imagem real de cada um; sem brasão cadastrado, o boletim não emite.
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(['A', 'B'] as const).map((lado) => {
                  const imagem = lado === 'A' ? escola?.brasaoA : escola?.brasaoB;
                  return (
                    <label
                      key={lado}
                      className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-extrabold text-slate-800 hover:border-[#0C326F]"
                    >
                      {imagem
                        ? <img src={imagem} alt={`Brasão ${lado} da escola`} className="h-10 w-10 shrink-0 object-contain" />
                        : <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[10px] font-black text-slate-400">{lado}</span>}
                      <span>{imagem ? `Trocar brasão ${lado}` : `Enviar brasão ${lado}`}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg"
                        className="sr-only"
                        disabled={salvandoBrasoes}
                        onChange={(e) => {
                          void enviarBrasao(lado, e.target.files?.[0] ?? null);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  );
                })}
              </div>
            </section>
          )}

          {carregandoBoletins ? (
            <CarregandoPadrao tela="Boletim" className="my-6" />
          ) : totalDocumentos === 0 ? (
            <p className={`${cartao} text-sm font-semibold text-slate-500`}>
              Selecione um documento funcional para ver a pré-visualização.
            </p>
          ) : (
            <div className="space-y-6">
              {declaracoes.map((dados) => (
                <PreviaDeclaracao key={`declaracao-${dados.alunoId}`} dados={dados} />
              ))}
              {boletinsComCodigo.map((dados) => (
                <PreviaBoletim key={`boletim-${dados.alunoId}`} dados={dados} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};
