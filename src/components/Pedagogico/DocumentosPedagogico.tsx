import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, ArrowLeft, Award, BadgeCheck, CalendarCheck2, CheckCircle2, ClipboardList, Clock, Eye, Info,
  FileDown, FileText, History, IdCard, Plus, Search, SlidersHorizontal, Stamp, Users, X, XCircle,
} from 'lucide-react';
import type { School } from '../../types/student';
import {
  fetchTurmasPedagogico, type TurmaPedagogico,
} from '../../lib/turmasPedagogicoApi';
import {
  DOCUMENTO_BOLETIM, DOCUMENTO_CERTIFICADO, DOCUMENTO_DADOS_GERAIS, DOCUMENTO_FREQUENCIA, DOCUMENTO_HISTORICO, DOCUMENTO_HISTORICO_ESCOLAR, DOCUMENTO_TRANSFERENCIA,
  DOCUMENTO_UNIFICADO,
  ROTULO_SITUACAO_TRANSFERENCIA, agruparLinhasHistorico, anosDoHistorico, blocosCertificado, blocosDadosGerais, blocosDeclaracao, blocosTransferencia, dataBr,
  consultarEscolaInep, fetchBoletins, fetchDadosGerais, fetchFrequencias, fetchHistoricos, lancarAnoHistorico, iniciarProcessoHistorico, cancelarProcessoHistorico, fetchProcessosHistoricoPendentes,
  TEXTO_FALTA_ANOS_ANTERIORES_MESMA, TEXTO_FALTA_ANOS_ANTERIORES_OUTRAS,
  atualizarStatusDocumento, fetchDadosEmissao, fetchEscolaDocumento, fetchProcessosDocumentos,
  iniciarProcessosDocumentos,
  formatarCargaHorariaHHMM, formatarFrequenciaBoletim, formatarNotaBoletim, gerarDocxBoletins,
  gerarDocxCertificados, gerarDocxDadosGerais, gerarDocxDeclaracoes, gerarDocxFrequencias, gerarDocxHistoricoEscolar, gerarDocxHistoricos, gerarDocxTransferencias,
  gerarPdfBoletins, gerarPdfCertificados, gerarPdfDadosGerais,
  gerarPdfDeclaracoes, gerarPdfFrequencias, gerarPdfHistoricoEscolar, gerarPdfHistoricos, gerarPdfTransferencias, hojeBr,
  pendenciaCertificado, pendenciaSituacaoTransferencia, registrarEmissoes, resolverSituacaoDeclaracao,
  type AlunoDocumento, type BlocoDocumento, type BoletimDados, type CamposTransferencia,
  type CertificadoDados, type DadosGeraisDados, type DeclaracaoDados, type FrequenciaDados, type HistoricoDados,
  type SituacaoTransferencia, type TransferenciaDados,
  type DecisaoReclassificacaoDocumento, type DiretorDocumento,
  type EscolaDocumento, type ProcessoDocumento, type StatusDocumento, type TurmaDocumento,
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
// unificada, Boletim, Histórico, Transferência e Dados Gerais
// funcionais; os
// demais ficam Em breve, desabilitados, sem simular função.
const DOCUMENTOS = [
  {
    titulo: DOCUMENTO_UNIFICADO,
    descricao: 'Matrícula e escolaridade num documento só, com o texto conforme a situação do estudante.',
    icon: IdCard,
    funcional: true,
  },
  {
    titulo: DOCUMENTO_BOLETIM,
    descricao: 'Notas, faltas e frequência por período, com total, faltas e situação por disciplina.',
    icon: ClipboardList,
    funcional: true,
  },
  {
    titulo: DOCUMENTO_HISTORICO,
    descricao: 'Trajetória escolar, componentes, pontos, faltas, resultado e assinaturas.',
    icon: History,
    funcional: true,
  },
  {
    titulo: DOCUMENTO_HISTORICO_ESCOLAR,
    descricao: 'Processo próprio, um estudante e um documento por emissão, com tela de preenchimento dos anos em branco.',
    icon: History,
    funcional: true,
  },
  {
    titulo: DOCUMENTO_TRANSFERENCIA,
    descricao: 'Transferência para outra escola, com requerente, destino e situação do estudante.',
    icon: FileText,
    funcional: true,
  },
  {
    titulo: DOCUMENTO_DADOS_GERAIS,
    descricao: 'Dados pessoais, matrículas e turma do estudante, direto do cadastro.',
    icon: Users,
    funcional: true,
  },
  {
    titulo: DOCUMENTO_CERTIFICADO,
    descricao: 'Conclusão da etapa final, só para concluinte aprovado.',
    icon: Award,
    funcional: true,
  },
  {
    titulo: DOCUMENTO_FREQUENCIA,
    descricao: 'Frequência por componente e período, com a quantidade geral de dias.',
    icon: CalendarCheck2,
    funcional: true,
  },
];

type Etapa = 'documentos' | 'turmas' | 'estudantes' | 'emitir' | 'historico';

interface LinhaGradeHistorico {
  disciplina: string; notas: string[]; faltasPeriodos: string[]; carga: string;
  aulasSemana: string;
}
interface AnoGradeHistorico {
  anoAdministrativo: string; situacaoFinal: string; observacao: string;
  diasLetivos: string; tipoEnsino: string; etapaAgregada: string;
  linhas: LinhaGradeHistorico[];
}
interface PeriodoHistorico { nome: string; valor: string; media: string }
// Normas do sistema (mesmas de Pedagógico › Turmas): tipo de ensino,
// etapa agregada e etapa de ensino são coisas separadas.
const TIPOS_ENSINO_HISTORICO = [
  'Regular', 'EJA', 'Educação Especial', 'Bilíngue de Surdos',
  'Formação por Alternância', 'Curso Técnico', 'Qualificação Profissional',
  'Atividade Complementar', 'AEE',
];
const ETAPAS_AGREGADAS_HISTORICO = [
  'Educação Infantil', 'Ensino Fundamental',
  'Multi e correção de fluxo (Ensino Fundamental)', 'Ensino Médio',
  'Ensino Médio – Normal/Magistério', 'Educação de Jovens e Adultos',
  'Curso Técnico e Qualificação Profissional',
];
// Carga igual à de Componentes Curriculares: aulas por semana × 40
// semanas = aulas no ano; cada aula tem 50 minutos (1 falta = 00:50).
const cargaDaLinhaHistorico = (linha: LinhaGradeHistorico) => {
  const semana = Number(linha.aulasSemana.replace(',', '.')) || 0;
  const aulasAno = Math.round(semana * 40);
  return { semana, aulasAno, minutos: aulasAno * 50 };
};
const periodosPadraoHistorico = (quantidade: number): PeriodoHistorico[] => {
  const modelos: Record<number, PeriodoHistorico[]> = {
    1: [{ nome: 'Anual', valor: '100', media: '60' }],
    2: [{ nome: '1º Semestre', valor: '50', media: '30' }, { nome: '2º Semestre', valor: '50', media: '30' }],
    3: [{ nome: '1º Trimestre', valor: '30', media: '18' }, { nome: '2º Trimestre', valor: '30', media: '18' }, { nome: '3º Trimestre', valor: '40', media: '24' }],
    4: [1, 2, 3, 4].map((n) => ({ nome: `${n}º Bimestre`, valor: '25', media: '15' })),
  };
  return modelos[quantidade] ?? Array.from({ length: quantidade }, (_, i) => ({
    nome: `${i + 1}º Período`, valor: '', media: '',
  }));
};
const COMPONENTES_PADRAO_HISTORICO = [
  'LÍNGUA PORTUGUESA', 'MATEMÁTICA', 'CIÊNCIAS', 'GEOGRAFIA', 'HISTÓRIA',
  'LÍNGUA INGLESA', 'EDUCAÇÃO FÍSICA', 'ENSINO RELIGIOSO', 'ARTE',
];

const cartao = 'bg-white p-4 sm:p-5 rounded-xl border border-sky-200 shadow-2xs';
const botaoPrincipal =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#0C326F] px-4 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-sky-950 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50';
const botaoSecundario =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-extrabold text-[#0C326F] transition hover:border-[#12A437] hover:bg-sky-50 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50';

const STATUS_DOCUMENTO: Record<StatusDocumento, {
  rotulo: string; selo: string; barra: string; progresso: string; detalhe: string;
}> = {
  em_andamento: { rotulo: 'Em andamento', selo: 'bg-sky-100 text-sky-900', barra: 'bg-sky-600', progresso: 'w-3/5', detalhe: 'Emissão em andamento' },
  pendente_inicio: { rotulo: 'Pendente de início', selo: 'bg-amber-100 text-amber-900', barra: 'bg-amber-500', progresso: 'w-1/5', detalhe: 'Aguardando início' },
  concluido: { rotulo: 'Concluído', selo: 'bg-emerald-100 text-emerald-900', barra: 'bg-[#12A437]', progresso: 'w-full', detalhe: 'Documento emitido' },
  aprovado: { rotulo: 'Aprovado', selo: 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-300', barra: 'bg-emerald-500', progresso: 'w-2/5', detalhe: 'Pedido aprovado, aguardando emissão' },
  negado: { rotulo: 'Negado', selo: 'bg-red-100 text-red-900', barra: 'bg-red-500', progresso: 'w-full', detalhe: 'Pedido negado manualmente' },
  cancelado: { rotulo: 'Cancelado', selo: 'bg-slate-100 text-slate-600', barra: 'bg-slate-400', progresso: 'w-full', detalhe: 'Cancelado manualmente' },
};
const CORES_AVATAR = ['bg-[#0C326F]', 'bg-[#12A437]', 'bg-sky-700', 'bg-sky-900'];
const iniciaisNome = (nome: string) => nome.trim().split(/\s+/).slice(0, 2)
  .map((parte) => parte.charAt(0)).join('').toLocaleUpperCase('pt-BR') || 'E';
const corAvatar = (nome: string) => CORES_AVATAR[
  [...nome].reduce((soma, letra) => soma + letra.charCodeAt(0), 0) % CORES_AVATAR.length
];

interface ArquivoEmitido {
  titulo: string;
  nomePdf: string;
  pdf: Blob;
  nomeDocx: string;
  docx: Blob;
}

const escaparHtml = (texto: string) => texto
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

/**
 * Visualizador próprio do SIREDE em nova aba, como abrir um PDF por
 * link: cada documento emitido aparece na tela, com baixar PDF/DOCX
 * dentro do visualizador. Emitir não baixa direto.
 */
const escreverVisualizador = (janela: Window, corpo: string) => {
  janela.document.open();
  janela.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">`
    + `<meta name="viewport" content="width=device-width, initial-scale=1">`
    + `<title>Documentos emitidos · SIREDE</title><style>`
    + `*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#e8edf3;color:#0f172a}`
    + `header{background:#0C326F;color:#fff;padding:14px 20px;border-bottom:4px solid #12A437}`
    + `header h1{margin:0;font-size:18px}header p{margin:2px 0 0;font-size:13px;opacity:.85}`
    + `main{max-width:1100px;margin:0 auto;padding:18px 14px 32px}`
    + `section{background:#fff;border-radius:14px;padding:16px;margin-bottom:22px;box-shadow:0 1px 4px rgba(15,23,42,.12)}`
    + `h2{margin:0 0 10px;font-size:16px;color:#0C326F}`
    + `.acoes{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}`
    + `.acoes a{display:inline-flex;align-items:center;min-height:40px;padding:8px 16px;border-radius:10px;background:#0C326F;color:#fff;font-weight:700;font-size:14px;text-decoration:none}`
    + `.acoes a:hover{background:#12A437}`
    + `iframe{width:100%;height:82vh;border:1px solid #cbd5e1;border-radius:10px;background:#fff}`
    + `.aviso{background:#fff;border-radius:14px;padding:28px 20px;text-align:center;font-weight:700}`
    + `</style></head><body><header><h1>SIREDE · Documentos emitidos</h1>`
    + `<p>Visualizador de documentos. Confira na tela e baixe PDF ou DOCX quando precisar.</p></header>`
    + `<main>${corpo}</main></body></html>`);
  janela.document.close();
};

const abrirVisualizador = (arquivos: ArquivoEmitido[], janela?: Window | null): boolean => {
  const aba = janela ?? window.open('', '_blank');
  if (!aba) return false;
  const corpo = arquivos.map((arquivo) => {
    const urlPdf = URL.createObjectURL(arquivo.pdf);
    const urlDocx = URL.createObjectURL(arquivo.docx);
    return `<section><h2>${escaparHtml(arquivo.titulo)}</h2>`
      + `<div class="acoes"><a href="${urlPdf}" download="${escaparHtml(arquivo.nomePdf)}">Baixar PDF</a>`
      + `<a href="${urlDocx}" download="${escaparHtml(arquivo.nomeDocx)}">Baixar DOCX</a></div>`
      + `<iframe src="${urlPdf}" title="${escaparHtml(arquivo.titulo)}"></iframe></section>`;
  }).join('');
  escreverVisualizador(aba, corpo);
  aba.focus();
  return true;
};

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
const PreviaBlocos: React.FC<{ blocos: BlocoDocumento[] }> = ({ blocos }) => (
  <div className="mx-auto w-full max-w-[794px] overflow-hidden rounded-md border border-slate-300 bg-white shadow-sm">
    <div className="border-t-4 border-double border-slate-800" />
    <div className="px-6 py-8 text-[12pt] text-slate-900 sm:px-14 sm:py-12" style={{ fontFamily: "'Times New Roman', Times, serif" }}>
      {blocos.map((bloco, indice) => {
        if (bloco.tipo === 'cabecalho-nome') {
          return <p key={indice} className="text-center text-lg font-bold leading-snug">{bloco.texto}</p>;
        }
        if (bloco.tipo === 'cabecalho-linha') {
          return <p key={indice} className="text-center text-[13px] leading-snug">{bloco.texto}</p>;
        }
        if (bloco.tipo === 'titulo') {
          return <h3 key={indice} className="my-10 text-center text-xl font-bold tracking-wide">{bloco.texto}</h3>;
        }
        if (bloco.tipo === 'secao') {
          return <h4 key={indice} className="mb-2 mt-7 text-[15px] font-bold uppercase tracking-wide">{bloco.texto}</h4>;
        }
        if (bloco.tipo === 'campo') {
          return <p key={indice} className="mb-1.5 text-[14px] leading-6">{bloco.texto}</p>;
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

const PreviaDeclaracao: React.FC<{ dados: DeclaracaoDados }> = ({ dados }) => (
  <PreviaBlocos blocos={blocosDeclaracao(dados)} />
);

const PreviaTransferencia: React.FC<{ dados: TransferenciaDados }> = ({ dados }) => (
  <PreviaBlocos blocos={blocosTransferencia(dados)} />
);

const PreviaDadosGerais: React.FC<{ dados: DadosGeraisDados }> = ({ dados }) => (
  <PreviaBlocos blocos={blocosDadosGerais(dados)} />
);

const PreviaCertificado: React.FC<{ dados: CertificadoDados }> = ({ dados }) => (
  <PreviaBlocos blocos={blocosCertificado(dados)} />
);

/** Prévia da frequência A4 retrato, mesmo formulário do PDF/DOCX. */
const CelulaRotulo: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <td className="border border-slate-400 bg-[#E8EEF6] px-2 py-1.5 font-black">{children}</td>
);
const CelulaValor: React.FC<{ children: React.ReactNode; colSpan?: number; centro?: boolean; forte?: boolean }> =
  ({ children, colSpan, centro, forte }) => (
    <td colSpan={colSpan}
      className={`border border-slate-400 px-2 py-1.5 ${centro ? 'text-center' : ''} ${forte ? 'font-black' : 'font-semibold'}`}>
      {children}
    </td>
  );
const CabecalhoTabela: React.FC<{ children: React.ReactNode; colSpan?: number }> = ({ children, colSpan }) => (
  <th colSpan={colSpan} className="border border-slate-400 bg-[#0C326F] px-2 py-1.5 text-white">{children}</th>
);

const PreviaFrequencia: React.FC<{ dados: FrequenciaDados }> = ({ dados }) => (
  <div className="mx-auto w-full max-w-[794px] overflow-hidden rounded-md border border-slate-300 bg-white shadow-sm">
    <div className="border-t-4 border-double border-slate-800" />
    <div className="px-4 py-6 text-slate-900 sm:px-10">
      <p className="text-center text-base font-black">{dados.escola.nome}</p>
      <p className="text-center text-xs font-semibold text-slate-600">
        {[dados.escola.endereco,
          [dados.escola.municipio, dados.escola.uf].filter(Boolean).join(' - '),
          dados.escola.codigoInep ? `Código INEP: ${dados.escola.codigoInep}` : '',
        ].filter(Boolean).join(' · ')}
      </p>
      <h3 className="my-5 text-center text-xl font-black tracking-wide">DECLARAÇÃO DE FREQUÊNCIA</h3>
      <div className="overflow-x-auto"><table className="w-full min-w-[560px] border-collapse text-[13px]">
        <tbody>
          <tr><CelulaRotulo>Estudante</CelulaRotulo><CelulaValor colSpan={3} forte>{dados.alunoNome}</CelulaValor></tr>
          <tr><CelulaRotulo>Filiação 1</CelulaRotulo><CelulaValor>{dados.filiacao1 || 'Não informado'}</CelulaValor>
            <CelulaRotulo>Filiação 2</CelulaRotulo><CelulaValor>{dados.filiacao2 || 'Não informado'}</CelulaValor></tr>
          <tr><CelulaRotulo>Data de Nascimento</CelulaRotulo><CelulaValor>{dados.alunoNascimento || 'Não informado'}</CelulaValor>
            <CelulaRotulo>ID matrícula</CelulaRotulo><CelulaValor>{dados.idMatricula || 'Não informado'}</CelulaValor></tr>
          <tr><CelulaRotulo>Etapa agregada</CelulaRotulo><CelulaValor>{dados.etapaAgregada || 'Não informado'}</CelulaValor>
            <CelulaRotulo>Etapa de ensino</CelulaRotulo><CelulaValor>{dados.etapaEnsino || 'Não informado'}</CelulaValor></tr>
          <tr><CelulaRotulo>Turma / Turno</CelulaRotulo>
            <CelulaValor>{dados.turmaNome}{dados.turno ? ` · ${dados.turno}` : ''}</CelulaValor>
            <CelulaRotulo>Ano letivo</CelulaRotulo><CelulaValor>{dados.anoLetivo}</CelulaValor></tr>
        </tbody></table></div>
      <p className="my-5 text-[14px] leading-6">
        Declaramos que o(a) estudante acima apresentou a frequência abaixo, por componente
        curricular e período, conforme os registros de aulas dadas e chamadas desta
        instituição de ensino.
      </p>
      <h4 className="mb-2 text-center text-sm font-black">FREQUÊNCIA POR COMPONENTE E PERÍODO</h4>
      <div className="overflow-x-auto"><table className="w-full min-w-[620px] border-collapse text-[13px]">
        <thead>
          <tr><CabecalhoTabela>Componente Curricular</CabecalhoTabela>
            {dados.periodos.map((p) => <CabecalhoTabela key={p.nome} colSpan={2}>{p.nome}</CabecalhoTabela>)}
            <CabecalhoTabela colSpan={2}>Total do Ano</CabecalhoTabela></tr>
          <tr><CabecalhoTabela>{''}</CabecalhoTabela>
            {dados.periodos.flatMap((p) => [
              <CabecalhoTabela key={`${p.nome}-f`}>Faltas</CabecalhoTabela>,
              <CabecalhoTabela key={`${p.nome}-q`}>% Freq</CabecalhoTabela>,
            ])}
            <CabecalhoTabela>Faltas</CabecalhoTabela><CabecalhoTabela>% Freq</CabecalhoTabela></tr>
        </thead>
        <tbody>{dados.linhas.map((l) => (
          <tr key={l.disciplina}>
            <CelulaValor>{l.disciplina}</CelulaValor>
            {l.celulas.flatMap((c, i) => [
              <CelulaValor key={`f-${i}`} centro>{c.faltas ?? '—'}</CelulaValor>,
              <CelulaValor key={`q-${i}`} centro>{formatarFrequenciaBoletim(c.frequencia)}</CelulaValor>,
            ])}
            <CelulaValor centro forte>{l.faltasTotal ?? '—'}</CelulaValor>
            <CelulaValor centro forte>{formatarFrequenciaBoletim(l.frequenciaTotal)}</CelulaValor>
          </tr>))}
        </tbody></table></div>
      <h4 className="mb-2 mt-6 text-center text-sm font-black">QUANTIDADE GERAL DE DIAS</h4>
      <div className="overflow-x-auto"><table className="w-full min-w-[560px] border-collapse text-center text-[13px]">
        <thead><tr>
          <CabecalhoTabela>Dias com aula dada</CabecalhoTabela>
          <CabecalhoTabela>Dias com frequência</CabecalhoTabela>
          <CabecalhoTabela>Dias com falta</CabecalhoTabela>
          <CabecalhoTabela>Frequência geral</CabecalhoTabela>
        </tr></thead>
        <tbody><tr>
          {[dados.diasLetivos, dados.diasPresenca, dados.diasFalta].map((v, i) => (
            <td key={i} className="border border-slate-400 px-2 py-2 text-xl font-black">{v}</td>
          ))}
          <td className="border border-slate-400 px-2 py-2 text-xl font-black">
            {formatarFrequenciaBoletim(dados.percentualGeral)}
          </td>
        </tr></tbody></table></div>
      {dados.diasPorPeriodo.length > 0 && (
        <>
          <h4 className="mb-2 mt-6 text-center text-sm font-black">DIAS POR PERÍODO</h4>
          <div className="overflow-x-auto"><table className="w-full min-w-[560px] border-collapse text-[13px]">
            <thead><tr>
              <CabecalhoTabela>Período</CabecalhoTabela>
              <CabecalhoTabela>Dias com aula dada</CabecalhoTabela>
              <CabecalhoTabela>Dias com presença</CabecalhoTabela>
              <CabecalhoTabela>Dias com falta</CabecalhoTabela>
            </tr></thead>
            <tbody>{dados.diasPorPeriodo.map((p) => (
              <tr key={p.periodo}>
                <CelulaValor>{p.periodo}</CelulaValor>
                <CelulaValor centro>{p.diasLetivos}</CelulaValor>
                <CelulaValor centro>{p.diasPresenca}</CelulaValor>
                <CelulaValor centro>{p.diasFalta}</CelulaValor>
              </tr>))}
            </tbody></table></div>
        </>
      )}
      <div className="mt-14 text-center text-[13px]">
        <div className="mx-auto w-72 max-w-full border-t border-slate-900" />
        <p className="mt-1 font-bold">{dados.diretorNome}</p>
        <p>Diretor(a) Escolar{dados.diretorRegistro ? ` - Reg. nº ${dados.diretorRegistro}` : ''}</p>
      </div>
      <p className="mt-8 break-words text-center text-xs font-semibold text-slate-500">
        {dados.codigoVerificacao ? `Autenticidade: ${dados.codigoVerificacao} | ${dados.urlValidacao}` : 'Autenticidade: código gerado ao emitir o documento.'}
      </p>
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
    <div className="border-t-4 border-double border-slate-800" />
    <div className="px-4 py-6 text-slate-900 sm:px-8">
      <div className="flex items-start justify-between gap-3">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center">
          {dados.escola.brasaoA
            ? <img src={dados.escola.brasaoA} alt="Brasão A da escola" className="max-h-16 max-w-16 object-contain" />
            : null}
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
            : null}
        </div>
      </div>
      <h3 className="my-4 text-center text-lg font-black tracking-wide">BOLETIM ESCOLAR</h3>

      <dl className="mb-4 grid grid-cols-1 gap-x-6 gap-y-1 text-[13px] sm:grid-cols-3">
        {([
          ['Estudante', dados.alunoNome],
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
                <th key={periodo.nome} colSpan={periodo.recuperacaoFinal ? 1 : 3} className="border border-slate-400 px-2 py-1.5">
                  {periodo.recuperacaoFinal ? 'Recuperação Final' : periodo.nome}
                </th>
              ))}
              <th colSpan={4} className="border border-slate-400 px-2 py-1.5">Avaliação / Situação</th>
            </tr>
            <tr className="bg-[#0C326F] text-white">
              {dados.periodos.flatMap((periodo) => (periodo.recuperacaoFinal ? ['N'] : ['N', 'F', '% Freq']).map((rotulo) => (
                <th key={`${periodo.nome}-${rotulo}`} className="border border-slate-400 px-1 py-1 text-xs">{rotulo}</th>
              )))}
              <th className="border border-slate-400 px-1 py-1 text-xs">Total</th>
              <th className="border border-slate-400 px-1 py-1 text-xs">Faltas</th>
              <th className="border border-slate-400 px-1 py-1 text-xs">% Freq</th>
              <th className="border border-slate-400 px-1 py-1 text-xs">Situação</th>
            </tr>
          </thead>
          <tbody>
            {dados.linhas.map((linha, indice) => (
              <tr key={linha.disciplina} className={indice % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                <td className="border border-slate-300 px-2 py-1.5 font-semibold">{linha.disciplina}</td>
                {linha.celulas.flatMap((celula, i) => {
                  const nota = (
                    <td key={`n-${i}`} className={`border border-slate-300 px-1 py-1.5 text-center ${celula.nota === null ? 'font-semibold text-slate-500' : 'font-black'}`}>
                      {formatarNotaBoletim(celula.nota)}
                    </td>
                  );
                  if (dados.periodos[i]?.recuperacaoFinal) return [nota];
                  return [
                    nota,
                    <td key={`f-${i}`} className="border border-slate-300 px-1 py-1.5 text-center">
                      {celula.faltas === null ? '—' : celula.faltas}
                    </td>,
                    <td key={`q-${i}`} className="border border-slate-300 px-1 py-1.5 text-center">
                      {formatarFrequenciaBoletim(celula.frequencia)}
                    </td>,
                  ];
                })}
                <td className={`border border-slate-300 px-1 py-1.5 text-center ${linha.total === null ? 'font-semibold text-slate-500' : 'font-black'}`}>
                  {formatarNotaBoletim(linha.total)}
                </td>
                <td className="border border-slate-300 px-1 py-1.5 text-center">
                  {linha.faltasTotal === null ? '—' : linha.faltasTotal}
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


/** Prévia da Ficha Anual A4 paisagem, frente SEDU-ES: caixas de
 * identificação, detalhamento por área/ano, trajetória e assinaturas. */
const PreviaHistorico: React.FC<{ dados: HistoricoDados }> = ({ dados }) => {
  const anos = anosDoHistorico(dados);
  const municipioUf = [dados.escola.municipio, dados.escola.uf].filter(Boolean).join(' - ');
  const totalLinha = (rotulo: string, valorAtual: React.ReactNode, resultadoPorAno = false) => (
    <tr key={rotulo}>
      <td colSpan={2} className="border border-slate-400 bg-[#E8EEF6] px-2 py-1.5 font-black">{rotulo}</td>
      {anos.map((a) => (
        <td key={a.anoLetivo} colSpan={4}
          className="border border-slate-400 px-2 py-1.5 text-center font-black">
          {a.anoLetivo === dados.anoLetivo ? valorAtual : (resultadoPorAno ? (a.resultado || '—') : '—')}
        </td>
      ))}
    </tr>
  );
  return (
    <div className="mx-auto w-full max-w-[1123px] overflow-hidden rounded-md border border-slate-300 bg-white shadow-sm">
      <div className="border-t-4 border-double border-slate-800" />
      <div className="px-4 py-6 text-slate-900 sm:px-8">
        <p className="text-center text-base font-black">{dados.escola.nome}</p>
        <h3 className="my-3 text-center text-xl font-black tracking-wide">
          FICHA ANUAL DO ALUNO{dados.etapaAgregada ? ` - ${dados.etapaAgregada.toLocaleUpperCase('pt-BR')}` : ''}
        </h3>
        <div className="overflow-x-auto"><table className="w-full min-w-[720px] border-collapse text-[13px]">
          <tbody>
            <tr><CelulaRotulo>Unidade Escolar</CelulaRotulo>
              <CelulaValor colSpan={3}>{dados.escola.nome || 'Não informado'}</CelulaValor></tr>
            <tr><CelulaRotulo>Endereço</CelulaRotulo>
              <CelulaValor colSpan={3}>{dados.escola.endereco || 'Não informado'}</CelulaValor></tr>
            <tr><CelulaRotulo>Município/UF</CelulaRotulo><CelulaValor>{municipioUf || 'Não informado'}</CelulaValor>
              <CelulaRotulo>Código INEP</CelulaRotulo><CelulaValor>{dados.escola.codigoInep || 'Não informado'}</CelulaValor></tr>
          </tbody></table></div>
        <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[720px] border-collapse text-[13px]">
          <tbody>
            <tr><CelulaRotulo>Estudante</CelulaRotulo><CelulaValor colSpan={3} forte>{dados.alunoNome}</CelulaValor></tr>
            <tr><CelulaRotulo>Filiação 1</CelulaRotulo><CelulaValor>{dados.filiacao1 || 'Não informado'}</CelulaValor>
              <CelulaRotulo>Filiação 2</CelulaRotulo><CelulaValor>{dados.filiacao2 || 'Não informado'}</CelulaValor></tr>
            <tr><CelulaRotulo>CPF</CelulaRotulo><CelulaValor>{dados.cpf || 'Não informado'}</CelulaValor>
              <CelulaRotulo>Data de Nascimento</CelulaRotulo><CelulaValor>{dados.alunoNascimento || 'Não informado'}</CelulaValor></tr>
            <tr><CelulaRotulo>Naturalidade</CelulaRotulo><CelulaValor>{dados.naturalidade || 'Não informado'}</CelulaValor>
              <CelulaRotulo>Nacionalidade</CelulaRotulo><CelulaValor>{dados.nacionalidade || 'Não informado'}</CelulaValor></tr>
            <tr><CelulaRotulo>ID matrícula</CelulaRotulo><CelulaValor>{dados.idMatricula || 'Não informado'}</CelulaValor>
              <CelulaRotulo>Turma / Turno</CelulaRotulo>
              <CelulaValor>{dados.turmaNome}{dados.turno ? ` · ${dados.turno}` : ''}</CelulaValor></tr>
          </tbody></table></div>
        <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[720px] border-collapse text-[13px]">
          <tbody>
            <tr><CelulaRotulo>Tipo de ensino</CelulaRotulo><CelulaValor>{dados.tipoEnsino || 'Não informado'}</CelulaValor>
              <CelulaRotulo>Etapa agregada</CelulaRotulo><CelulaValor>{dados.etapaAgregada || 'Não informado'}</CelulaValor></tr>
            <tr><CelulaRotulo>Etapa de ensino</CelulaRotulo><CelulaValor>{dados.etapaEnsino || 'Não informado'}</CelulaValor>
              <CelulaRotulo>Ano letivo</CelulaRotulo><CelulaValor>{dados.anoLetivo}</CelulaValor></tr>
          </tbody></table></div>
        <h4 className="mb-2 mt-5 text-center text-sm font-black">DETALHAMENTO DO CURSO</h4>
        <div className="overflow-x-auto"><table className="w-full min-w-[760px] border-collapse text-[12.5px]">
          <thead>
            <tr><CabecalhoTabela>Área de Conhecimento</CabecalhoTabela>
              <CabecalhoTabela>Componente Curricular</CabecalhoTabela>
              {anos.map((a) => (
                <CabecalhoTabela key={a.anoLetivo} colSpan={4}>
                  {a.etapaEnsino || 'Etapa'} · {a.anoLetivo}{a.turno ? ` · ${a.turno}` : ''}
                </CabecalhoTabela>
              ))}</tr>
            <tr><CabecalhoTabela>{''}</CabecalhoTabela><CabecalhoTabela>{''}</CabecalhoTabela>
              {anos.flatMap((a) => [
                <CabecalhoTabela key={`${a.anoLetivo}-p`}>Pontos</CabecalhoTabela>,
                <CabecalhoTabela key={`${a.anoLetivo}-c`}>Carga Horária (HH:MM)</CabecalhoTabela>,
                <CabecalhoTabela key={`${a.anoLetivo}-f`}>Nº de Faltas</CabecalhoTabela>,
                <CabecalhoTabela key={`${a.anoLetivo}-q`}>% Freq.</CabecalhoTabela>,
              ])}</tr>
          </thead>
          <tbody>
            {agruparLinhasHistorico(dados).flatMap((grupo) => grupo.linhas.map((l, i) => (
              <tr key={l.disciplina} className={i % 2 === 1 ? 'bg-[#F4F7FB]' : 'bg-white'}>
                {i === 0 && (
                  <td rowSpan={grupo.linhas.length}
                    className="border border-slate-400 bg-[#E8EEF6] px-2 py-1.5 align-middle font-black">
                    {grupo.area}
                  </td>
                )}
                <CelulaValor forte>{l.disciplina}</CelulaValor>
                {anos.flatMap((a) => (a.anoLetivo === dados.anoLetivo ? [
                  <CelulaValor key={`${a.anoLetivo}-p`} centro forte>
                    {formatarNotaBoletim(l.total).replace(/,00$/, '')}
                  </CelulaValor>,
                  <CelulaValor key={`${a.anoLetivo}-c`} centro>
                    {formatarCargaHorariaHHMM(l.cargaHorariaMinutos)}
                  </CelulaValor>,
                  <CelulaValor key={`${a.anoLetivo}-f`} centro>{l.faltasTotal ?? '—'}</CelulaValor>,
                  <CelulaValor key={`${a.anoLetivo}-q`} centro>
                    {formatarFrequenciaBoletim(l.frequenciaTotal)}
                  </CelulaValor>,
                ] : [
                  <CelulaValor key={`${a.anoLetivo}-p`} centro>—</CelulaValor>,
                  <CelulaValor key={`${a.anoLetivo}-c`} centro>—</CelulaValor>,
                  <CelulaValor key={`${a.anoLetivo}-f`} centro>—</CelulaValor>,
                  <CelulaValor key={`${a.anoLetivo}-q`} centro>—</CelulaValor>,
                ]))}
              </tr>
            )))}
            {totalLinha('Total de Carga Horária Anual (HH:MM)',
              formatarCargaHorariaHHMM(dados.totalCargaHorariaMinutos))}
            {totalLinha('Total de Dias Letivos', dados.diasLetivos || '—')}
            {totalLinha('Dias com Frequência', dados.diasPresenca || '—')}
            {totalLinha('Dias com Falta', dados.diasFalta || '—')}
            {totalLinha('Total de Faltas', dados.totalFaltas ?? '—')}
            {totalLinha('% de Frequência', formatarFrequenciaBoletim(dados.frequenciaTotal))}
            {totalLinha('Resultado Final', dados.resultadoFinal || '—', true)}
          </tbody></table></div>
        <h4 className="mb-2 mt-5 text-center text-sm font-black">TRAJETÓRIA ESCOLAR</h4>
        <div className="overflow-x-auto"><table className="w-full min-w-[760px] border-collapse text-[12.5px]">
          <thead><tr>
            {['Etapa de ensino', 'Ano letivo', 'Turma', 'Turno', 'Situação', 'Resultado', 'Unidade Escolar']
              .map((c) => <CabecalhoTabela key={c}>{c}</CabecalhoTabela>)}
          </tr></thead>
          <tbody>{dados.trajetoria.map((t, i) => (
            <tr key={i}>
              {[t.etapaEnsino, String(t.anoLetivo), t.turma, t.turno, t.situacao, t.resultado,
                `${t.escola}${t.municipioUf ? ` · ${t.municipioUf}` : ''}`]
                .map((v, j) => <CelulaValor key={j} centro>{v || '—'}</CelulaValor>)}
            </tr>))}
          </tbody></table></div>
        <p className="mt-4 text-xs font-semibold text-slate-700">
          Critérios de avaliação: ano letivo em 3 trimestres (30 + 30 + 40 pontos); escala de
          0 a 100, mínimo de 60 pontos por componente e 75% de frequência para aprovação.
        </p>
        <p className="text-xs font-semibold text-slate-700">
          Legenda: AP = Aprovado · RC = Recuperação · RF = Reclassificação (frequência) ·
          RP = Reprovado · INC = Incompleto (período sem nota oficial).
        </p>
        {dados.observacoes.map((o) => (
          <p key={o} className="text-xs font-semibold text-slate-700">Observações: {o}</p>
        ))}
        <p className="mt-5 text-right text-[13px] font-semibold">
          {municipioUf ? `${municipioUf}, ` : ''}{dados.dataEmissao}.
        </p>
        <div className="mt-12 grid grid-cols-2 gap-8 text-center text-[13px]">
          <div><div className="mx-auto w-64 max-w-full border-t border-slate-900" />
            <p className="mt-1 font-bold">{dados.secretarioNome}</p>
            <p>Secretário(a) Escolar{dados.secretarioRegistro ? ` - Reg. nº ${dados.secretarioRegistro}` : ''}</p></div>
          <div><div className="mx-auto w-64 max-w-full border-t border-slate-900" />
            <p className="mt-1 font-bold">{dados.diretorNome}</p>
            <p>Diretor(a) Escolar{dados.diretorRegistro ? ` - Reg. nº ${dados.diretorRegistro}` : ''}</p></div>
        </div>
        <p className="mt-8 break-words text-center text-xs font-semibold text-slate-500">
          {dados.codigoVerificacao ? `Autenticidade: ${dados.codigoVerificacao} | ${dados.urlValidacao}` : 'Autenticidade: código gerado ao emitir o documento.'}
        </p>
      </div>
    </div>
  );
};



/** Prévia do Histórico Escolar ano a ano, disciplinas em colunas. */
const PreviaHistoricoEscolar: React.FC<{ dados: HistoricoDados }> = ({ dados }) => {
  const municipioUf = [dados.escola.municipio, dados.escola.uf].filter(Boolean).join(' - ');
  const fmt = (v: number | null) => (v === null ? '—'
    : v.toFixed(2).replace('.', ',').replace(/,00$/, ''));
  return (
    <div className="mx-auto w-full max-w-[1123px] overflow-hidden rounded-md border border-slate-300 bg-white shadow-sm">
      
      <div className="px-4 py-6 text-slate-900 sm:px-8" style={{ fontFamily: "'Times New Roman', Times, serif" }}>
        <p className="text-center text-base font-black">{dados.escola.nome}</p>
        <h3 className="my-3 text-center text-xl font-black tracking-wide">
          HISTÓRICO ESCOLAR{dados.etapaAgregada ? ` - ${dados.etapaAgregada.toLocaleUpperCase('pt-BR')}` : ''}
        </h3>
        <div className="overflow-x-auto"><table className="w-full min-w-[720px] border-collapse text-[13px]">
          <tbody>
            <tr><CelulaRotulo>Escola emitente</CelulaRotulo>
              <CelulaValor colSpan={3}>{dados.escola.nome || 'Não informado'}</CelulaValor></tr>
            <tr><CelulaRotulo>Endereço</CelulaRotulo>
              <CelulaValor colSpan={3}>{dados.escola.endereco || 'Não informado'}</CelulaValor></tr>
            <tr><CelulaRotulo>Município/UF</CelulaRotulo><CelulaValor>{municipioUf || 'Não informado'}</CelulaValor>
              <CelulaRotulo>Código INEP</CelulaRotulo><CelulaValor>{dados.escola.codigoInep || 'Não informado'}</CelulaValor></tr>
          </tbody></table></div>
        <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[720px] border-collapse text-[13px]">
          <tbody>
            <tr><CelulaRotulo>Estudante</CelulaRotulo><CelulaValor colSpan={3} forte>{dados.alunoNome}</CelulaValor></tr>
            <tr><CelulaRotulo>Filiação 1</CelulaRotulo><CelulaValor>{dados.filiacao1 || 'Não informado'}</CelulaValor>
              <CelulaRotulo>Filiação 2</CelulaRotulo><CelulaValor>{dados.filiacao2 || 'Não informado'}</CelulaValor></tr>
            <tr><CelulaRotulo>Nascimento</CelulaRotulo><CelulaValor>{dados.alunoNascimento || 'Não informado'}</CelulaValor>
              <CelulaRotulo>Naturalidade</CelulaRotulo><CelulaValor>{dados.naturalidade || 'Não informado'}</CelulaValor></tr>
            <tr><CelulaRotulo>Nacionalidade</CelulaRotulo><CelulaValor>{dados.nacionalidade || 'Não informado'}</CelulaValor>
              <CelulaRotulo>CPF</CelulaRotulo><CelulaValor>{dados.cpf || 'Não informado'}</CelulaValor></tr>
          </tbody></table></div>
        {dados.anosDetalhe.map((ano) => (
          <div key={`${ano.anoLetivo}-${ano.turma}`} className="mt-6">
            <h4 className="mb-2 text-sm font-black">
              {ano.etapaEnsino || 'Etapa'}{ano.anoLetivo ? ` - Ano ${ano.anoAdministrativo ? 'administrativo' : 'letivo'} de ${ano.anoLetivo}` : ''}
              {ano.turma ? ` · Turma ${ano.turma}` : ''}{ano.turno ? ` · ${ano.turno}` : ''}
            </h4>
            <div className="overflow-x-auto"><table className="w-full min-w-[720px] border-collapse text-[13px]">
              <tbody>
                <tr><CelulaRotulo>Estabelecimento</CelulaRotulo><CelulaValor>{ano.escola || 'Não informado'}</CelulaValor>
                  <CelulaRotulo>Município/Estado</CelulaRotulo><CelulaValor>{ano.municipioUf || 'Não informado'}</CelulaValor></tr>
                <tr><CelulaRotulo>Tipo de ensino</CelulaRotulo><CelulaValor>{ano.tipoEnsino || 'Não informado'}</CelulaValor>
                  <CelulaRotulo>Etapa agregada</CelulaRotulo><CelulaValor>{ano.etapaAgregada || 'Não informado'}</CelulaValor></tr>
                <tr><CelulaRotulo>Etapa de ensino</CelulaRotulo><CelulaValor>{ano.etapaEnsino || 'Não informado'}</CelulaValor>
                  <CelulaRotulo>{ano.anoAdministrativo ? 'Ano administrativo' : 'Ano letivo'}</CelulaRotulo><CelulaValor>{ano.anoLetivo || '—'}</CelulaValor></tr>
                <tr><CelulaRotulo>Mínimo para promoção</CelulaRotulo>
                  <CelulaValor>{ano.minimoPromocao === null ? 'Não informado'
                    : `${fmt(ano.minimoPromocao)} pontos · frequência mínima de ${ano.frequenciaMinima}%`}</CelulaValor>
                  <CelulaRotulo>Dias letivos anuais</CelulaRotulo>
                  <CelulaValor>{ano.diasLetivos || '—'}</CelulaValor></tr>
                <tr><CelulaRotulo>Carga horária anual</CelulaRotulo>
                  <CelulaValor>{formatarCargaHorariaHHMM(ano.totalCargaMinutos)}</CelulaValor>
                  <CelulaRotulo>Situação final</CelulaRotulo>
                  <CelulaValor forte>{ano.resultado || ano.situacao || '—'}</CelulaValor></tr>
              </tbody></table></div>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-[12.5px]"
                style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}>
                <thead><tr>
                  <CabecalhoTabela>APROVEITAMENTO</CabecalhoTabela>
                  {ano.disciplinas.map((d) => (
                    <th key={d.disciplina}
                      className="border border-slate-400 bg-white px-1 py-2 text-center text-[11px] font-black text-slate-900">
                      <span style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}>
                        {d.disciplina.toLocaleUpperCase('pt-BR')}
                      </span>
                    </th>
                  ))}
                  <CabecalhoTabela>CARGA HORÁRIA TOTAL (HH:MM)</CabecalhoTabela>
                </tr></thead>
                <tbody>
                  {ano.periodos.map((per, i) => (
                    <tr key={per.nome}>
                      <CelulaRotulo>{per.nome.toLocaleUpperCase('pt-BR')}</CelulaRotulo>
                      {ano.disciplinas.map((d) => (
                        <CelulaValor key={d.disciplina} centro>{fmt(d.notas[i] ?? null)}</CelulaValor>
                      ))}
                      <CelulaValor centro forte>
                        {i === 0 ? formatarCargaHorariaHHMM(ano.totalCargaMinutos) : ''}
                      </CelulaValor>
                    </tr>
                  ))}
                  <tr><CelulaRotulo>TOTAL ANUAL</CelulaRotulo>
                    {ano.disciplinas.map((d) => (
                      <CelulaValor key={d.disciplina} centro forte>{fmt(d.total)}</CelulaValor>
                    ))}<CelulaValor centro>{''}</CelulaValor></tr>
                  <tr><CelulaRotulo>CARGA HORÁRIA (HH:MM)</CelulaRotulo>
                    {ano.disciplinas.map((d) => (
                      <CelulaValor key={d.disciplina} centro>{formatarCargaHorariaHHMM(d.cargaMinutos)}</CelulaValor>
                    ))}
                    <CelulaValor centro forte>{formatarCargaHorariaHHMM(ano.totalCargaMinutos)}</CelulaValor></tr>
                  <tr><CelulaRotulo>FALTAS (HORAS)</CelulaRotulo>
                    {ano.disciplinas.map((d) => (
                      <CelulaValor key={d.disciplina} centro>
                        {d.faltas === null ? '—' : `${formatarCargaHorariaHHMM(d.faltasMinutos)} (${d.faltas})`}
                      </CelulaValor>
                    ))}
                    <CelulaValor centro forte>{formatarCargaHorariaHHMM(ano.totalFaltasMinutos)}</CelulaValor></tr>
                  <tr><CelulaRotulo>SITUAÇÃO</CelulaRotulo>
                    {ano.disciplinas.map((d) => (
                      <CelulaValor key={d.disciplina} centro forte>
                        {d.total === null ? 'INC'
                          : ano.minimoPromocao !== null && d.total < ano.minimoPromocao ? 'RP' : 'AP'}
                      </CelulaValor>
                    ))}
                    <CelulaValor centro forte>{ano.resultado || ano.situacao || '—'}</CelulaValor></tr>
                </tbody>
              </table>
            </div>
            {!ano.disciplinas.length && (
              <p className="mt-2 text-[13px] font-semibold">{ano.observacao || 'FALTA DE DADOS REFERENTE A ANOS ANTERIORES.'}</p>
            )}
            <p className="mt-2 text-[13px]"><strong>OBS.:</strong> {ano.observacao || '—'}</p>
          </div>
        ))}
        {!dados.anosDetalhe.length && (
          <p className="mt-4 text-[13px] font-semibold">Sem matrícula registrada nesta escola.</p>
        )}
        <p className="mt-4 text-xs font-semibold text-slate-700">
          Observações: AP = Aprovado · RP = Reprovado.
          Faltas em horas (HH:MM) e, entre parênteses, a quantidade de faltas.
        </p>
        {dados.observacoes.map((o) => (
          <p key={o} className="text-xs font-semibold text-slate-700">{o}</p>
        ))}
        <p className="mt-5 text-right text-[13px] font-semibold">
          {municipioUf ? `${municipioUf}, ` : ''}{dados.dataEmissao}.
        </p>
        <div className="mt-12 grid grid-cols-2 gap-8 text-center text-[13px]">
          <div><div className="mx-auto w-64 max-w-full border-t border-slate-900" />
            <p className="mt-1 font-bold">{dados.secretarioNome}</p>
            <p>Assinatura do(a) Secretário(a) - Nº REG ou AUT{dados.secretarioRegistro ? `: ${dados.secretarioRegistro}` : ''}</p></div>
          <div><div className="mx-auto w-64 max-w-full border-t border-slate-900" />
            <p className="mt-1 font-bold">{dados.diretorNome}</p>
            <p>Assinatura do(a) Diretor(a) - Nº REG ou AUT{dados.diretorRegistro ? `: ${dados.diretorRegistro}` : ''}</p></div>
        </div>
        <p className="mt-8 break-words text-center text-xs font-semibold text-slate-500">
          {dados.codigoVerificacao ? `Código de verificação: ${dados.codigoVerificacao} | ${dados.urlValidacao}` : 'Código de verificação gerado na emissão.'}
        </p>
      </div>
    </div>
  );
};

export const DocumentosPedagogico: React.FC<Props> = ({
  activeSchool, anoLetivoPeriodoId, anoLetivo: anoLetivoSelecionado,
  anoLetivoSituacao: situacaoAnoSelecionado, onShowToast,
}) => {
  // Documentos é independente do ano letivo: processo em andamento
  // de outro ano continua no ano de origem dele, mesmo com o
  // cabeçalho em outro ano ou o ano de origem já encerrado.
  const [anoProcesso, setAnoProcesso] = useState<number | null>(null);
  const [situacaoAnoProcesso, setSituacaoAnoProcesso] = useState('');
  const anoLetivo = anoProcesso ?? anoLetivoSelecionado;
  const anoLetivoSituacao = anoProcesso ? situacaoAnoProcesso : situacaoAnoSelecionado;
  useEffect(() => { setAnoProcesso(null); }, [anoLetivoSelecionado]);
  const [etapa, setEtapa] = useState<Etapa>('documentos');
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [turmas, setTurmas] = useState<TurmaPedagogico[]>([]);
  const [turma, setTurma] = useState<TurmaDocumento | null>(null);
  const [estudantes, setAlunos] = useState<AlunoDocumento[]>([]);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [buscaAluno, setBuscaAluno] = useState('');
  const [documentosSelecionados, setDocumentosSelecionados] = useState<Set<string>>(
    new Set([DOCUMENTO_UNIFICADO]),
  );
  const [escola, setEscola] = useState<EscolaDocumento | null>(null);
  const [diretor, setDiretor] = useState<DiretorDocumento>({ nome: '', registro: '', gestores: 0 });
  const [processos, setProcessos] = useState<ProcessoDocumento[]>([]);
  const [carregandoProcessos, setCarregandoProcessos] = useState(true);
  const [buscaProcessos, setBuscaProcessos] = useState('');
  const [filtroStatus, setFiltroStatus] = useState<'todos' | StatusDocumento>('todos');
  const [filtroTurmaProcessos, setFiltroTurmaProcessos] = useState('todas');
  const [ordemProcessos, setOrdemProcessos] = useState('recentes');
  const [acaoManual, setAcaoManual] = useState<{
    processo: ProcessoDocumento; status: 'cancelado' | 'negado'; justificativa: string;
  } | null>(null);
  const [salvandoStatus, setSalvandoStatus] = useState(false);
  const [emitindo, setEmitindo] = useState(false);
  const [codigos, setCodigos] = useState<Record<string, string>>({});
  const [decisoesReclassificacao, setDecisoesReclassificacao] =
    useState<DecisaoReclassificacaoDocumento[]>([]);
  const [boletins, setBoletins] = useState<BoletimDados[]>([]);
  const [carregandoBoletins, setCarregandoBoletins] = useState(false);
  const [erroBoletins, setErroBoletins] = useState('');
  const [historicos, setHistoricos] = useState<HistoricoDados[]>([]);
  const [carregandoHistoricos, setCarregandoHistoricos] = useState(false);
  const [erroHistoricos, setErroHistoricos] = useState('');
  const [secretario, setSecretario] = useState<DiretorDocumento>({ nome: '', registro: '', gestores: 0 });
  const [ignorarPendenciaHistorico, setIgnorarPendenciaHistorico] = useState(false);
  const [origemAnosAnteriores, setOrigemAnosAnteriores] = useState<'outras' | 'mesma'>('outras');
  const [lancamento, setLancamento] = useState({
    alunoId: '', etapaEnsino: '', anoAdministrativo: '', tipoEnsino: 'Regular',
    etapaAgregada: 'Ensino Fundamental', turno: '', escolaNome: '', codigoInep: '',
    municipio: '', uf: '', minimoPromocao: '60', frequenciaMinima: '75',
    situacaoFinal: 'Aprovado', observacao: '',
    disciplinas: '',
  });
  const [periodosHistorico, setPeriodosHistorico] = useState<PeriodoHistorico[]>(
    () => periodosPadraoHistorico(3));
  const [salvandoLancamento, setSalvandoLancamento] = useState(false);
  const [gradesHistorico, setGradesHistorico] = useState<Record<string, AnoGradeHistorico>>({});
  const [etapasMesmaEscola, setEtapasMesmaEscola] = useState<Set<string>>(new Set());
  const [etapaGradeAtual, setEtapaGradeAtual] = useState('');
  const [novoComponenteHistorico, setNovoComponenteHistorico] = useState('');
  const [buscandoInep, setBuscandoInep] = useState(false);
  const [ultimoInepBuscado, setUltimoInepBuscado] = useState('');
  const [processosPendentes, setProcessosPendentes] = useState<Set<string>>(new Set());
  const [iniciandoHistorico, setIniciandoHistorico] = useState(false);
  const [avisoInep, setAvisoInep] = useState('');
  const [catalogoInepUrl, setCatalogoInepUrl] = useState('');
  const [frequencias, setFrequencias] = useState<FrequenciaDados[]>([]);
  const [carregandoFrequencias, setCarregandoFrequencias] = useState(false);
  const [erroFrequencias, setErroFrequencias] = useState('');
  const [dadosGerais, setDadosGerais] = useState<DadosGeraisDados[]>([]);
  const [carregandoDadosGerais, setCarregandoDadosGerais] = useState(false);
  const [erroDadosGerais, setErroDadosGerais] = useState('');
  const hojeIso = (() => { const a = new Date(); return `${a.getFullYear()}-${String(a.getMonth() + 1).padStart(2, '0')}-${String(a.getDate()).padStart(2, '0')}`; })();
  const [camposTransf, setCamposTransf] = useState({
    requerenteNome: '', requerenteParentesco: '', dataPedido: hojeIso,
    escolaDestino: '', situacao: '' as SituacaoTransferencia | '',
    dataFrequencia: hojeIso, pendenciaTipo: '', documentosAnexos: '',
    dataHistorico: '', fundamento: '',
  });
  const [layout, setLayout] = useLayoutTurmas();
  const [mostrarNovo, setMostrarNovo] = useState(false);
  const [modoInicio, setModoInicio] = useState<'turma' | 'estudante'>('turma');
  const [buscaGlobal, setBuscaGlobal] = useState('');
  const [buscandoGlobal, setBuscandoGlobal] = useState(false);
  const [resultadosGlobal, setResultadosGlobal] = useState<Array<{
    estudante: AlunoDocumento; turma: TurmaPedagogico;
  }>>([]);
  const [buscaGlobalFeita, setBuscaGlobalFeita] = useState(false);

  const turmasFiltraveis = useMemo(() => turmas.map((t) => ({
    ...t,
    etapa: t.etapaEnsino || t.anoSerie || null,
    nivel: t.nivel || t.etapaAgregada || null,
  })), [turmas]);
  const filtroTurmas = useFiltroTurmas(turmasFiltraveis);

  const carregarProcessos = useCallback(async () => {
    setCarregandoProcessos(true);
    const { data, error } = await fetchProcessosDocumentos(
      activeSchool.id, anoLetivoSelecionado);
    setCarregandoProcessos(false);
    if (error) setErro(error);
    else setProcessos(data);
  }, [activeSchool.id, anoLetivoSelecionado]);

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
    void carregarProcessos();
    return () => { ativo = false; };
  }, [activeSchool.id, anoLetivoPeriodoId, carregarProcessos]);

  const escolherTurma = async (
    escolhida: TurmaPedagogico, estudanteId?: string, destino: Etapa = 'estudantes',
    anoDestino: number | undefined = anoLetivoSelecionado,
  ) => {
    if (!anoDestino) {
      setErro('Selecione o ano letivo no cabeçalho antes de emitir.');
      return;
    }
    setAnoProcesso(anoDestino !== anoLetivoSelecionado ? anoDestino : null);
    setSelecionados(new Set());
    setBuscaAluno('');
    setCodigos({});
    setEtapa(destino);
    setErro('');
    setCarregando(true);
    const { data, error } = await fetchDadosEmissao(activeSchool.id, escolhida.id, anoDestino);
    setCarregando(false);
    if (error || !data) {
      setErro(error || 'Erro ao carregar os estudantes da turma. Tente novamente.');
      setTurma(null);
      setAlunos([]);
      return;
    }
    setTurma(data.turma);
    setAlunos(data.alunos ?? []);
    if (estudanteId) setSelecionados(new Set([estudanteId]));
    setDiretor(data.diretor);
    setSituacaoAnoProcesso(data.anoLetivoSituacao || '');
    setDecisoesReclassificacao(data.decisoesReclassificacao);
    const proc = await fetchProcessosHistoricoPendentes(activeSchool.id, anoDestino);
    if (!proc.error) setProcessosPendentes(new Set(proc.data));
  };

  const pesquisarEstudanteGlobal = async () => {
    const termo = buscaGlobal.trim().toLocaleUpperCase('pt-BR');
    if (termo.length < 2) {
      setErro('Digite pelo menos 2 letras do nome ou da matrícula do estudante.');
      return;
    }
    if (!anoLetivoSelecionado) {
      setErro('Selecione o ano letivo no cabeçalho antes de emitir.');
      return;
    }
    setAnoProcesso(null);
    setErro('');
    setBuscandoGlobal(true);
    setBuscaGlobalFeita(false);
    try {
      const respostas = await Promise.all(turmas.map(async (t) => {
        const { data } = await fetchDadosEmissao(activeSchool.id, t.id, anoLetivoSelecionado);
        return (data?.alunos ?? [])
          .filter((a) => a.nome.toLocaleUpperCase('pt-BR').includes(termo)
            || (a.idMatricula || '').toLocaleUpperCase('pt-BR').includes(termo))
          .map((estudante) => ({ estudante, turma: t }));
      }));
      setResultadosGlobal(respostas.flat()
        .sort((a, b) => a.estudante.nome.localeCompare(b.estudante.nome, 'pt-BR')));
    } finally {
      setBuscandoGlobal(false);
      setBuscaGlobalFeita(true);
    }
  };

  const alunosVisiveis = useMemo(() => {
    const termo = buscaAluno.trim().toLocaleUpperCase('pt-BR');
    if (!termo) return estudantes;
    return estudantes.filter((a) => a.nome.toLocaleUpperCase('pt-BR').includes(termo));
  }, [estudantes, buscaAluno]);

  const alunosSelecionados = useMemo(
    () => estudantes.filter((a) => selecionados.has(a.id)),
    [estudantes, selecionados],
  );

  const mudarCampoTransf = (campo: string, valor: string) => {
    setCodigos({});
    setCamposTransf((atual) => {
      const proximo = { ...atual, [campo]: valor };
      // Parentesco Filiação 1/2 preenche o requerente com a filiação
      // do primeiro estudante selecionado, editável depois.
      if (campo === 'requerenteParentesco' && alunosSelecionados.length > 0) {
        if (valor === 'Filiação 1') proximo.requerenteNome = alunosSelecionados[0].filiacao1;
        if (valor === 'Filiação 2') proximo.requerenteNome = alunosSelecionados[0].filiacao2;
        if (valor === 'próprio(a) estudante') proximo.requerenteNome = alunosSelecionados[0].nome;
      }
      return proximo;
    });
  };

  const urlValidacao = `${window.location.origin}/validar-documento`;

  const declaracoes = useMemo<DeclaracaoDados[]>(() => {
    if (!escola || !turma || !anoLetivo) return [];
    if (!documentosSelecionados.has(DOCUMENTO_UNIFICADO)) return [];
    return alunosSelecionados.flatMap((estudante) => {
      const resolvida = resolverSituacaoDeclaracao(estudante, turma, anoLetivo);
      if (!resolvida.situacao) return [];
      return [{
        escola,
        alunoId: estudante.id,
        alunoNome: estudante.nome,
        alunoNascimento: estudante.dataNascimento,
        filiacao1: estudante.filiacao1,
        filiacao2: estudante.filiacao2,
        situacao: resolvida.situacao,
        textoSituacao: resolvida.textoSituacao,
        anoLetivo,
        dataEmissao: hojeBr(),
        diretorNome: diretor.nome,
        diretorRegistro: diretor.registro,
        codigoVerificacao: codigos[`${DOCUMENTO_UNIFICADO}|${estudante.id}`] ?? '',
        urlValidacao,
      }];
    });
  }, [escola, turma, anoLetivo, alunosSelecionados, documentosSelecionados, diretor, codigos, urlValidacao]);

  const querTransferencia = documentosSelecionados.has(DOCUMENTO_TRANSFERENCIA);

  const transferencias = useMemo<TransferenciaDados[]>(() => {
    if (!escola || !turma || !anoLetivo || !querTransferencia) return [];
    const campos: CamposTransferencia = {
      requerenteNome: camposTransf.requerenteNome.trim(),
      requerenteParentesco: camposTransf.requerenteParentesco,
      dataPedido: dataBr(camposTransf.dataPedido),
      escolaDestino: camposTransf.escolaDestino.trim(),
      situacao: camposTransf.situacao,
      dataFrequencia: dataBr(camposTransf.dataFrequencia),
      pendenciaTipo: camposTransf.pendenciaTipo,
      documentosAnexos: camposTransf.documentosAnexos.trim(),
      dataHistorico: dataBr(camposTransf.dataHistorico),
      fundamento: camposTransf.fundamento,
    };
    return alunosSelecionados.map((estudante) => ({
      escola,
      alunoId: estudante.id,
      alunoNome: estudante.nome,
      alunoNascimento: estudante.dataNascimento,
      filiacao1: estudante.filiacao1,
      filiacao2: estudante.filiacao2,
      anoSerie: turma.anoSerie,
      etapaAgregada: turma.etapa,
      turmaNome: turma.nomeSimples || turma.nome,
      turno: turma.turno,
      anoLetivo,
      campos,
      dataEmissao: hojeBr(),
      diretorNome: diretor.nome,
      diretorRegistro: diretor.registro,
      codigoVerificacao: codigos[`${DOCUMENTO_TRANSFERENCIA}|${estudante.id}`] ?? '',
      urlValidacao,
    }));
  }, [escola, turma, anoLetivo, querTransferencia, camposTransf, alunosSelecionados, diretor, codigos, urlValidacao]);

  const querDeclaracao = documentosSelecionados.has(DOCUMENTO_UNIFICADO);
  const querBoletim = documentosSelecionados.has(DOCUMENTO_BOLETIM);
  const querHistorico = documentosSelecionados.has(DOCUMENTO_HISTORICO);
  const querHistoricoEscolar = documentosSelecionados.has(DOCUMENTO_HISTORICO_ESCOLAR);
  const querDadosHistorico = querHistorico || querHistoricoEscolar;
  const querDadosGerais = documentosSelecionados.has(DOCUMENTO_DADOS_GERAIS);
  const querCertificado = documentosSelecionados.has(DOCUMENTO_CERTIFICADO);
  const querFrequencia = documentosSelecionados.has(DOCUMENTO_FREQUENCIA);

  const certificados = useMemo<CertificadoDados[]>(() => {
    if (!escola || !turma || !anoLetivo || !querCertificado) return [];
    return alunosSelecionados.map((estudante) => ({
      escola, alunoId: estudante.id, alunoNome: estudante.nome,
      alunoNascimento: estudante.dataNascimento, filiacao1: estudante.filiacao1, filiacao2: estudante.filiacao2,
      anoSerie: turma.anoSerie, etapaAgregada: turma.etapa,
      turmaNome: turma.nomeSimples || turma.nome, turno: turma.turno, anoLetivo,
      dataEmissao: hojeBr(), diretorNome: diretor.nome, diretorRegistro: diretor.registro,
      codigoVerificacao: codigos[`${DOCUMENTO_CERTIFICADO}|${estudante.id}`] ?? '', urlValidacao,
    }));
  }, [escola, turma, anoLetivo, querCertificado, alunosSelecionados, diretor, codigos, urlValidacao]);

  const pendencias = useMemo(() => {
    const lista: string[] = [];
    if (!anoLetivo) lista.push('ano letivo não selecionado no cabeçalho');
    if ((querDeclaracao || querTransferencia || querDadosGerais || querCertificado) && turma && !turma.anoSerie) lista.push('ano/série da turma');
    if ((querDeclaracao || querTransferencia || querDadosGerais || querCertificado) && turma && !turma.etapa) lista.push('etapa de ensino da turma');
    if (turma && !turma.turno) lista.push('turno da turma');
    // Brasão é opcional: entra ao criar a escola; sem brasão emite sem imagem.
    if (querBoletim && erroBoletins) lista.push(`boletim: ${erroBoletins}`);
    if (querDadosHistorico && erroHistoricos) lista.push(`histórico: ${erroHistoricos}`);
    if (querHistoricoEscolar && alunosSelecionados.length !== 1) lista.push('Histórico Escolar é um estudante por emissão');
    if (querHistoricoEscolar && documentosSelecionados.size !== 1) lista.push('Histórico Escolar não combina com outro documento na mesma emissão');
    if (querDadosGerais && erroDadosGerais) lista.push(`dados gerais: ${erroDadosGerais}`);
    if (querFrequencia && erroFrequencias) lista.push(`frequência: ${erroFrequencias}`);
    if (querDadosHistorico && !carregandoHistoricos && historicos.length > 0) {
      // Sem diretor não trava o Histórico: fluxo provisório do antigo
      // SIPRO, assinatura sai em branco até cadastrar em Servidores.
      // Diretor/secretário cadastrados entram normalmente.
      for (const estudante of alunosSelecionados) {
        if (!estudante.dataNascimento) lista.push(`data de nascimento de ${estudante.nome}`);
        if (!estudante.filiacao1) lista.push(`filiação de ${estudante.nome}`);
      }
      if (querHistoricoEscolar && !ignorarPendenciaHistorico) {
        for (const h of historicos) {
          for (const ano of h.anosDetalhe.filter((a) => a.pendente)) {
            lista.push(`${ano.etapaEnsino} de ${h.alunoNome} sem dados no Histórico Escolar`);
          }
        }
      }
    }
    if ((querDeclaracao || querTransferencia || querDadosGerais || querCertificado || querFrequencia) && diretor.gestores === 0) {
      lista.push('diretor(a) em Servidores (nenhum gestor/diretor ativo cadastrado)');
    } else if ((querDeclaracao || querTransferencia || querDadosGerais || querCertificado || querFrequencia)
      && diretor.gestores > 1 && !diretor.nome) {
      lista.push(`selecionar o(a) diretor(a) que assina (há ${diretor.gestores} ativos em Servidores)`);
    } else if ((querDeclaracao || querTransferencia || querDadosGerais) && diretor.nome && !diretor.registro) {
      lista.push(`registro do(a) diretor(a) ${diretor.nome} em Servidores`);
    }
    if (querDeclaracao && turma && anoLetivo) {
      for (const estudante of alunosSelecionados) {
        if (!estudante.dataNascimento) lista.push(`data de nascimento de ${estudante.nome}`);
        if (!estudante.filiacao1) lista.push(`filiação de ${estudante.nome}`);
        const resolvida = resolverSituacaoDeclaracao(estudante, turma, anoLetivo);
        if (resolvida.pendencia) lista.push(resolvida.pendencia);
      }
    }
    if (querTransferencia) {
      if (!camposTransf.requerenteNome.trim()) lista.push('nome do requerente da transferência');
      if (!camposTransf.escolaDestino.trim()) lista.push('escola de destino da transferência');
      if (!camposTransf.requerenteParentesco) lista.push('parentesco do requerente da transferência');
      if (!camposTransf.dataPedido) lista.push('data do pedido de transferência');
      if (!camposTransf.situacao) lista.push('situação do estudante na transferência (escolha uma)');
      if (camposTransf.situacao === 'cursando' && !camposTransf.dataFrequencia) {
        lista.push('data da frequência registrada (situação cursando)');
      }
      if (camposTransf.situacao === 'pendente' && !camposTransf.pendenciaTipo) {
        lista.push('resultado pendente de conselho de classe ou recuperação');
      }
      if (!camposTransf.documentosAnexos.trim()) lista.push('documentos que seguem com a declaração');
      if (!camposTransf.dataHistorico) lista.push('data de entrega do histórico escolar');
      if (!camposTransf.fundamento) lista.push('fundamento da entrega do histórico');
      for (const estudante of alunosSelecionados) {
        if (!estudante.dataNascimento) lista.push(`data de nascimento de ${estudante.nome}`);
        if (!estudante.filiacao1) lista.push(`filiação de ${estudante.nome}`);
        const pendencia = pendenciaSituacaoTransferencia(estudante, camposTransf.situacao);
        if (pendencia) lista.push(pendencia);
      }
    }
    if (querCertificado && turma) {
      for (const estudante of alunosSelecionados) {
        if (!estudante.dataNascimento) lista.push(`data de nascimento de ${estudante.nome}`);
        if (!estudante.filiacao1) lista.push(`filiação de ${estudante.nome}`);
        const pendencia = pendenciaCertificado(estudante, turma, anoLetivoSituacao);
        if (pendencia) lista.push(pendencia);
      }
    }
    if (querFrequencia) {
      for (const estudante of alunosSelecionados) {
        if (!estudante.dataNascimento) lista.push(`data de nascimento de ${estudante.nome}`);
        if (!estudante.filiacao1) lista.push(`filiação de ${estudante.nome}`);
      }
    }
    if (querDadosGerais && anoLetivo) {
      for (const estudante of alunosSelecionados) {
        if (!estudante.dataNascimento) lista.push(`data de nascimento de ${estudante.nome}`);
        if (!estudante.filiacao1) lista.push(`filiação de ${estudante.nome}`);
        if (!estudante.situacaoMatricula && !estudante.situacaoEncerramento) {
          lista.push(`matrícula de ${estudante.nome} no ano letivo de ${anoLetivo} não encontrada`);
        }
      }
    }
    return lista;
  }, [anoLetivo, turma, diretor, secretario, alunosSelecionados, querDeclaracao, querBoletim, querHistorico, querHistoricoEscolar, querDadosHistorico, querTransferencia, querDadosGerais, querCertificado, querFrequencia, camposTransf, escola, erroBoletins, erroHistoricos, erroDadosGerais, erroFrequencias, carregandoHistoricos, historicos, ignorarPendenciaHistorico, anoLetivoSituacao]);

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

  useEffect(() => {
    if ((etapa !== 'emitir' && etapa !== 'historico') || !querDadosHistorico || !escola || !turma || !anoLetivo
      || alunosSelecionados.length === 0) {
      setHistoricos([]);
      return;
    }
    let ativo = true;
    setCarregandoHistoricos(true);
    setErroHistoricos('');
    void fetchHistoricos({
      escola, escolaId: activeSchool.id, turma, alunos: alunosSelecionados,
      anoLetivo, decisoesReclassificacao, diretor, urlValidacao,
    }).then(({ data, error, secretario: sec }) => {
      if (!ativo) return;
      setCarregandoHistoricos(false);
      setSecretario(sec);
      if (error) setErroHistoricos(error);
      else setHistoricos(data);
    });
    return () => { ativo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etapa, querDadosHistorico, escola, turma, anoLetivo, selecionados]);

  useEffect(() => {
    if (etapa !== 'emitir' || !querDadosGerais || !escola || !turma || !anoLetivo
      || alunosSelecionados.length === 0) {
      setDadosGerais([]);
      return;
    }
    let ativo = true;
    setCarregandoDadosGerais(true);
    setErroDadosGerais('');
    void fetchDadosGerais({
      escola, escolaId: activeSchool.id, turma, alunos: alunosSelecionados,
      anoLetivo, diretor, urlValidacao,
    }).then(({ data, error }) => {
      if (!ativo) return;
      setCarregandoDadosGerais(false);
      if (error) setErroDadosGerais(error);
      else setDadosGerais(data);
    });
    return () => { ativo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etapa, querDadosGerais, escola, turma, anoLetivo, selecionados]);

  useEffect(() => {
    if (etapa !== 'emitir' || !querFrequencia || !escola || !turma || !anoLetivo
      || alunosSelecionados.length === 0) {
      setFrequencias([]);
      return;
    }
    let ativo = true;
    setCarregandoFrequencias(true);
    setErroFrequencias('');
    void fetchFrequencias({
      escola, escolaId: activeSchool.id, turma, alunos: alunosSelecionados,
      anoLetivo, decisoesReclassificacao, diretor, urlValidacao,
    }).then(({ data, error }) => {
      if (!ativo) return;
      setCarregandoFrequencias(false);
      if (error) setErroFrequencias(error);
      else setFrequencias(data);
    });
    return () => { ativo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etapa, querFrequencia, escola, turma, anoLetivo, selecionados]);

  const frequenciasComCodigo = useMemo(() => frequencias.map((f) => ({
    ...f, escola: escola ?? f.escola,
    diretorNome: diretor.nome, diretorRegistro: diretor.registro,
    codigoVerificacao: codigos[`${DOCUMENTO_FREQUENCIA}|${f.alunoId}`] ?? '',
  })), [frequencias, codigos, escola, diretor]);

  const dadosGeraisComCodigo = useMemo(() => dadosGerais.map((d) => ({
    ...d,
    escola: escola ?? d.escola,
    diretorNome: diretor.nome, diretorRegistro: diretor.registro,
    codigoVerificacao: codigos[`${DOCUMENTO_DADOS_GERAIS}|${d.alunoId}`] ?? '',
  })), [dadosGerais, codigos, escola, diretor]);

  const historicosComCodigo = useMemo(() => (querHistorico ? historicos : []).map((h) => ({
    ...h,
    escola: escola ?? h.escola,
    diretorNome: diretor.nome, diretorRegistro: diretor.registro,
    secretarioNome: secretario.nome, secretarioRegistro: secretario.registro,
    codigoVerificacao: codigos[`${DOCUMENTO_HISTORICO}|${h.alunoId}`] ?? '',
  })), [historicos, codigos, escola, diretor, secretario, querHistorico]);

  const historicoEscolarComCodigo = useMemo(() => (querHistoricoEscolar ? historicos : []).map((h) => ({
    ...h,
    escola: escola ?? h.escola,
    diretorNome: diretor.nome, diretorRegistro: diretor.registro,
    secretarioNome: secretario.nome, secretarioRegistro: secretario.registro,
    anosDetalhe: h.anosDetalhe.map((ano) => ano.pendente && ignorarPendenciaHistorico ? {
      ...ano, situacao: '', resultado: '',
      observacao: origemAnosAnteriores === 'mesma'
        ? TEXTO_FALTA_ANOS_ANTERIORES_MESMA : TEXTO_FALTA_ANOS_ANTERIORES_OUTRAS,
    } : ano),
    codigoVerificacao: codigos[`${DOCUMENTO_HISTORICO_ESCOLAR}|${h.alunoId}`] ?? '',
  })), [historicos, codigos, escola, diretor, secretario, querHistoricoEscolar,
    ignorarPendenciaHistorico, origemAnosAnteriores]);

  const boletinsComCodigo = useMemo(() => boletins.map((boletim) => ({
    ...boletim,
    escola: escola ?? boletim.escola,
    codigoVerificacao: codigos[`${DOCUMENTO_BOLETIM}|${boletim.alunoId}`] ?? '',
  })), [boletins, codigos, escola]);

  const totalDocumentos = declaracoes.length + boletinsComCodigo.length + historicosComCodigo.length + historicoEscolarComCodigo.length
    + transferencias.length + dadosGeraisComCodigo.length + certificados.length
    + frequenciasComCodigo.length;
  const emitido = totalDocumentos > 0
    && declaracoes.every((d) => Boolean(d.codigoVerificacao))
    && boletinsComCodigo.every((b) => Boolean(b.codigoVerificacao))
    && historicosComCodigo.every((h) => Boolean(h.codigoVerificacao))
    && historicoEscolarComCodigo.every((h) => Boolean(h.codigoVerificacao))
    && transferencias.every((t) => Boolean(t.codigoVerificacao))
    && dadosGeraisComCodigo.every((d) => Boolean(d.codigoVerificacao))
    && certificados.every((c) => Boolean(c.codigoVerificacao))
    && frequenciasComCodigo.every((f) => Boolean(f.codigoVerificacao));


  const pendenciasHistorico = historicos.flatMap((h) =>
    h.anosDetalhe.filter((a) => a.pendente).map((ano) => ({ estudante: h, ano })));
  const mudarLancamento = (campo: string, valor: string) =>
    setLancamento((atual) => ({ ...atual, [campo]: valor }));
  const consultarInepLancamento = async (termoBruto?: string) => {
    const termo = (termoBruto ?? lancamento.codigoInep).trim();
    if (!termo) { setAvisoInep('Digite o código INEP ou o nome da escola.'); return; }
    setBuscandoInep(true);
    setAvisoInep('Pesquisando escola...'); setCatalogoInepUrl('');
    const { data, error } = await consultarEscolaInep(activeSchool.id, termo);
    setBuscandoInep(false);
    if (error || !data) { setAvisoInep(error || 'Erro ao consultar a escola.'); return; }
    setCatalogoInepUrl(data.catalogoUrl);
    if (data.encontrada && data.escola) {
      setUltimoInepBuscado(data.escola.codigoInep.replace(/\D/g, ''));
      setLancamento((atual) => ({
        ...atual, codigoInep: data.escola!.codigoInep || atual.codigoInep,
        escolaNome: data.escola!.nome,
        municipio: data.escola!.municipio, uf: data.escola!.uf,
      }));
      setAvisoInep(`Escola encontrada: ${data.escola.nome}.`);
    } else {
      setAvisoInep(data.aviso || 'Escola não encontrada pelo INEP. Confira o código ou complete os dados.');
    }
  };
  // Pesquisa automática ao completar os 8 dígitos do INEP.
  useEffect(() => {
    const codigo = lancamento.codigoInep.replace(/\D/g, '');
    if (etapa !== 'historico' || codigo.length !== 8 || codigo === ultimoInepBuscado) return;
    const timer = window.setTimeout(() => void consultarInepLancamento(codigo), 400);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etapa, lancamento.codigoInep, ultimoInepBuscado]);

  const numeroEtapaHistorico = (valor: string) => Number(valor.match(/\d+/)?.[0] || 0);
  const linhasPadraoHistorico = (): LinhaGradeHistorico[] => {
    const atuais = historicos[0]?.linhas ?? [];
    const base = atuais.length ? atuais.map((l) => ({
      disciplina: l.disciplina.toLocaleUpperCase('pt-BR'),
      carga: l.cargaHorariaMinutos ? formatarCargaHorariaHHMM(l.cargaHorariaMinutos) : '',
      aulasSemana: l.cargaHorariaMinutos
        ? String(Math.round((l.cargaHorariaMinutos / (40 * 50)) * 10) / 10).replace('.', ',') : '',
    })) : COMPONENTES_PADRAO_HISTORICO.map((disciplina) => ({ disciplina, carga: '', aulasSemana: '' }));
    return base.map((l) => ({ ...l, notas: ['', '', ''], faltasPeriodos: ['', '', ''] }));
  };
  // Grade de cada ano pendente, igual à nossa Avaliação/Frequência,
  // mas no contexto do Histórico Escolar daquele ano.
  useEffect(() => {
    if (etapa !== 'historico' || pendenciasHistorico.length === 0) return;
    setGradesHistorico((atual) => {
      let mudou = false;
      const proximo = { ...atual };
      for (const { ano } of pendenciasHistorico) {
        if (proximo[ano.etapaEnsino]) continue;
        mudou = true;
        const atualNumero = numeroEtapaHistorico(historicos[0]?.etapaEnsino || turma?.anoSerie || '');
        const etapaNumero = numeroEtapaHistorico(ano.etapaEnsino);
        const anoEstimado = anoLetivo && atualNumero && etapaNumero
          ? anoLetivo - (atualNumero - etapaNumero) : '';
        proximo[ano.etapaEnsino] = {
          anoAdministrativo: anoEstimado ? String(anoEstimado) : '',
          situacaoFinal: 'Aprovado', observacao: '', diasLetivos: '200',
          tipoEnsino: ano.tipoEnsino || 'Regular',
          etapaAgregada: ano.etapaAgregada || 'Ensino Fundamental',
          linhas: linhasPadraoHistorico(),
        };
      }
      return mudou ? proximo : atual;
    });
    if (!etapaGradeAtual || !pendenciasHistorico.some(({ ano }) => ano.etapaEnsino === etapaGradeAtual)) {
      setEtapaGradeAtual(pendenciasHistorico[0].ano.etapaEnsino);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etapa, historicos, anoLetivo]);

  const mudarGradeHistorico = (etapaEnsino: string, campo: keyof AnoGradeHistorico, valor: string) =>
    setGradesHistorico((atual) => ({
      ...atual,
      [etapaEnsino]: { ...atual[etapaEnsino], [campo]: valor },
    }));
  const mudarLinhaGradeHistorico = (
    etapaEnsino: string, indice: number,
    campo: 'disciplina' | 'carga' | 'aulasSemana' | 'nota' | 'falta', valor: string, periodo = 0,
  ) => setGradesHistorico((atual) => {
    const grade = atual[etapaEnsino];
    if (!grade) return atual;
    const linhas = grade.linhas.map((linha, i) => {
      if (i !== indice) return linha;
      if (campo === 'disciplina' || campo === 'carga' || campo === 'aulasSemana') return { ...linha, [campo]: valor };
      const lista = [...(campo === 'nota' ? linha.notas : linha.faltasPeriodos)];
      while (lista.length <= periodo) lista.push('');
      lista[periodo] = valor;
      return campo === 'nota' ? { ...linha, notas: lista } : { ...linha, faltasPeriodos: lista };
    });
    return { ...atual, [etapaEnsino]: { ...grade, linhas } };
  });
  const alternarEtapaMesmaEscola = (etapaEnsino: string) =>
    setEtapasMesmaEscola((atual) => {
      const proximo = new Set(atual);
      if (proximo.has(etapaEnsino)) proximo.delete(etapaEnsino);
      else proximo.add(etapaEnsino);
      return proximo;
    });

  // Pendências que precisam ser resolvidas ANTES de inserir notas e
  // faltas da série: carga por componente, escola, município/UF, ano
  // administrativo/letivo, dias letivos, situação, períodos criados
  // (nome, pontuação e média), mínimo para promoção e frequência.
  const pendenciasLancamento = (etapaEnsino: string): string[] => {
    const grade = gradesHistorico[etapaEnsino];
    const lista: string[] = [];
    if (!lancamento.escolaNome.trim()) lista.push('escola');
    if (!lancamento.municipio.trim() || lancamento.uf.trim().length !== 2) lista.push('município/UF');
    if (!grade) return [...lista, 'série'];
    if (!grade.tipoEnsino.trim()) lista.push('tipo de ensino');
    if (!grade.etapaAgregada.trim()) lista.push('etapa agregada');
    const ano = Number(grade.anoAdministrativo) || 0;
    if (ano < 1950 || ano > 2100) lista.push('ano administrativo/letivo');
    if (!(Number(grade.diasLetivos) > 0)) lista.push('dias letivos');
    if (!grade.situacaoFinal.trim()) lista.push('situação');
    if (!periodosHistorico.length || periodosHistorico.some((per) =>
      !per.nome.trim() || !(Number(per.valor.replace(',', '.')) > 0)
      || !(Number(per.media.replace(',', '.')) > 0))) {
      lista.push('períodos (nome, pontuação e média)');
    }
    if (!(Number(lancamento.minimoPromocao.replace(',', '.')) > 0)) lista.push('mínimo para promoção');
    if (!(Number(lancamento.frequenciaMinima.replace(',', '.')) > 0)) lista.push('frequência mínima');
    const comNome = grade.linhas.filter((l) => l.disciplina.trim());
    if (!comNome.length || comNome.some((l) => !(cargaDaLinhaHistorico(l).semana > 0))) {
      lista.push('carga horária por componente (aulas por semana)');
    }
    return lista;
  };

  const salvarLancamentoHistorico = async () => {
    const alunoId = pendenciasHistorico[0]?.estudante.alunoId || alunosSelecionados[0]?.id || '';
    const quantidade = periodosHistorico.length;
    const valores = periodosHistorico.map((per) => Number(per.valor.replace(',', '.')) || 0);
    const organizacao = quantidade === 4 ? 'Bimestral' : quantidade === 2 ? 'Semestral'
      : quantidade === 1 ? 'Anual' : 'Trimestral';
    const etapasParaSalvar = pendenciasHistorico
      .map(({ ano }) => ano.etapaEnsino)
      .filter((etapaEnsino) => etapasMesmaEscola.size
        ? etapasMesmaEscola.has(etapaEnsino) : etapaEnsino === etapaGradeAtual);
    if (!alunoId || !etapasParaSalvar.length) {
      onShowToast?.('Selecione ao menos uma série para salvar.', 'erro');
      return;
    }
    for (const etapaEnsino of etapasParaSalvar) {
      const faltando = pendenciasLancamento(etapaEnsino);
      if (faltando.length) {
        setEtapaGradeAtual(etapaEnsino);
        onShowToast?.(`${etapaEnsino}: resolva as pendências antes de inserir notas e faltas: ${faltando.join(', ')}.`, 'erro');
        return;
      }
    }
    setSalvandoLancamento(true);
    const salvas: string[] = [];
    for (const etapaEnsino of etapasParaSalvar) {
      const grade = gradesHistorico[etapaEnsino];
      if (!grade) continue;
      const disciplinas = grade.linhas.filter((l) => l.disciplina.trim()).map((linha) => {
        const carga = cargaDaLinhaHistorico(linha);
        const faltas = linha.faltasPeriodos.slice(0, quantidade)
          .reduce((soma, v) => soma + (Number(v) || 0), 0);
        return {
          disciplina: linha.disciplina.trim(),
          notas: Array.from({ length: quantidade }, (_, i) => {
            const v = linha.notas[i] ?? '';
            return v === '' || v === '-' ? null : Number(v.replace(',', '.'));
          }),
          faltas,
          // 1 falta = 00:50.
          faltasMinutos: faltas * 50,
          aulasSemana: carga.semana,
          cargaMinutos: carga.minutos || null,
          cargaAulas: carga.aulasAno,
        };
      });
      const { error } = await lancarAnoHistorico(activeSchool.id, {
        alunoId, etapaEnsino,
        anoAdministrativo: Number(grade.anoAdministrativo) || 0,
        organizacao, quantidadePeriodos: quantidade,
        valoresPeriodos: valores,
        periodos: periodosHistorico.map((per) => ({
          nome: per.nome.trim(),
          valor: Number(per.valor.replace(',', '.')) || 0,
          media: Number(per.media.replace(',', '.')) || 0,
        })),
        tipoEnsino: grade.tipoEnsino, etapaAgregada: grade.etapaAgregada,
        turno: lancamento.turno,
        escolaNome: lancamento.escolaNome, codigoInep: lancamento.codigoInep.replace(/\D/g, ''),
        municipio: lancamento.municipio, uf: lancamento.uf,
        minimoPromocao: Number(lancamento.minimoPromocao.replace(',', '.')) || null,
        frequenciaMinima: Number(lancamento.frequenciaMinima.replace(',', '.')) || 75,
        diasLetivos: Number(grade.diasLetivos) || 0,
        totalAulas: disciplinas.reduce((soma, d) => soma + d.cargaAulas, 0),
        aulasPorDia: 0,
        situacaoFinal: grade.situacaoFinal, observacao: grade.observacao,
        disciplinas,
      });
      if (error) {
        setSalvandoLancamento(false);
        onShowToast?.(`${etapaEnsino}: ${error}`, 'erro');
        return;
      }
      salvas.push(etapaEnsino);
    }
    setSalvandoLancamento(false);
    setEtapasMesmaEscola(new Set());
    onShowToast?.(salvas.length === 1
      ? `${salvas[0]} lançado no Histórico Escolar.`
      : `${salvas.length} séries vinculadas à mesma escola no Histórico Escolar.`, 'sucesso');
    if (escola && turma && anoLetivo) {
      const { data, error: erroRecarregar, secretario: sec } = await fetchHistoricos({
        escola, escolaId: activeSchool.id, turma, alunos: alunosSelecionados,
        anoLetivo, decisoesReclassificacao, diretor, urlValidacao,
      });
      setSecretario(sec);
      if (!erroRecarregar) setHistoricos(data);
    }
  };

  // Arquivos de cada tipo emitido, já com o código de autenticidade,
  // para o visualizador em nova aba e para baixar PDF/DOCX.
  const arquivosEmitidos = (mapa?: Record<string, string>): ArquivoEmitido[] => {
    const sufixo = alunosSelecionados.length === 1
      ? nomeArquivoAluno(alunosSelecionados[0].nome)
      : nomeArquivoAluno(turma?.nomeSimples || turma?.nome || 'turma');
    const comCodigo = <T extends { alunoId: string; codigoVerificacao: string }>(
      lista: T[], documento: string,
    ): T[] => lista.map((item) => ({
      ...item,
      codigoVerificacao: mapa?.[`${documento}|${item.alunoId}`] ?? item.codigoVerificacao,
    }));
    const arquivos: ArquivoEmitido[] = [];
    if (declaracoes.length > 0) {
      const lista = comCodigo(declaracoes, DOCUMENTO_UNIFICADO);
      arquivos.push({
        titulo: DOCUMENTO_UNIFICADO,
        nomePdf: `declaracao-matricula-escolaridade-${sufixo}.pdf`,
        pdf: gerarPdfDeclaracoes(lista),
        nomeDocx: `declaracao-matricula-escolaridade-${sufixo}.docx`,
        docx: gerarDocxDeclaracoes(lista),
      });
    }
    if (boletinsComCodigo.length > 0) {
      const lista = comCodigo(boletinsComCodigo, DOCUMENTO_BOLETIM);
      arquivos.push({
        titulo: DOCUMENTO_BOLETIM,
        nomePdf: `boletim-escolar-${sufixo}.pdf`,
        pdf: gerarPdfBoletins(lista),
        nomeDocx: `boletim-escolar-${sufixo}.docx`,
        docx: gerarDocxBoletins(lista),
      });
    }
    if (historicosComCodigo.length > 0) {
      const lista = comCodigo(historicosComCodigo, DOCUMENTO_HISTORICO);
      arquivos.push({
        titulo: DOCUMENTO_HISTORICO,
        nomePdf: `ficha-anual-estudante-${sufixo}.pdf`,
        pdf: gerarPdfHistoricos(lista),
        nomeDocx: `ficha-anual-estudante-${sufixo}.docx`,
        docx: gerarDocxHistoricos(lista),
      });
    }
    if (historicoEscolarComCodigo.length > 0) {
      const lista = comCodigo(historicoEscolarComCodigo, DOCUMENTO_HISTORICO_ESCOLAR);
      arquivos.push({
        titulo: DOCUMENTO_HISTORICO_ESCOLAR,
        nomePdf: `historico-escolar-${sufixo}.pdf`,
        pdf: gerarPdfHistoricoEscolar(lista),
        nomeDocx: `historico-escolar-${sufixo}.docx`,
        docx: gerarDocxHistoricoEscolar(lista),
      });
    }
    if (transferencias.length > 0) {
      const lista = comCodigo(transferencias, DOCUMENTO_TRANSFERENCIA);
      arquivos.push({
        titulo: DOCUMENTO_TRANSFERENCIA,
        nomePdf: `declaracao-transferencia-${sufixo}.pdf`,
        pdf: gerarPdfTransferencias(lista),
        nomeDocx: `declaracao-transferencia-${sufixo}.docx`,
        docx: gerarDocxTransferencias(lista),
      });
    }
    if (dadosGeraisComCodigo.length > 0) {
      const lista = comCodigo(dadosGeraisComCodigo, DOCUMENTO_DADOS_GERAIS);
      arquivos.push({
        titulo: DOCUMENTO_DADOS_GERAIS,
        nomePdf: `dados-gerais-${sufixo}.pdf`,
        pdf: gerarPdfDadosGerais(lista),
        nomeDocx: `dados-gerais-${sufixo}.docx`,
        docx: gerarDocxDadosGerais(lista),
      });
    }
    if (certificados.length > 0) {
      const lista = comCodigo(certificados, DOCUMENTO_CERTIFICADO);
      arquivos.push({
        titulo: DOCUMENTO_CERTIFICADO,
        nomePdf: `certificado-conclusao-${sufixo}.pdf`,
        pdf: gerarPdfCertificados(lista),
        nomeDocx: `certificado-conclusao-${sufixo}.docx`,
        docx: gerarDocxCertificados(lista),
      });
    }
    if (frequenciasComCodigo.length > 0) {
      const lista = comCodigo(frequenciasComCodigo, DOCUMENTO_FREQUENCIA);
      arquivos.push({
        titulo: DOCUMENTO_FREQUENCIA,
        nomePdf: `declaracao-frequencia-${sufixo}.pdf`,
        pdf: gerarPdfFrequencias(lista),
        nomeDocx: `declaracao-frequencia-${sufixo}.docx`,
        docx: gerarDocxFrequencias(lista),
      });
    }
    return arquivos;
  };

  // Emitir registra no servidor, gera o código de cada documento e
  // abre o visualizador próprio em nova aba, sem baixar direto.
  // A aba abre no clique, antes de falar com o servidor, para o
  // navegador não bloquear a nova aba.
  const emitir = async () => {
    if (emitido) {
      if (!abrirVisualizador(arquivosEmitidos())) {
        onShowToast?.('O navegador bloqueou a nova aba. Libere as janelas para este site e clique em Abrir visualizador.', 'error');
      }
      return;
    }
    if (!anoLetivo || !totalDocumentos || pendencias.length || carregandoBoletins || carregandoHistoricos || carregandoDadosGerais || carregandoFrequencias) return;
    const janela = window.open('', '_blank');
    if (janela) {
      escreverVisualizador(janela, '<div class="aviso">Processando…<br>Aguarde um momento.</div>');
    }
    const itens = [
      ...declaracoes.map((d) => ({
        alunoId: d.alunoId, documento: DOCUMENTO_UNIFICADO, situacao: d.situacao as string,
      })),
      ...boletinsComCodigo.map((b) => ({
        alunoId: b.alunoId, documento: DOCUMENTO_BOLETIM, situacao: b.situacaoEmissao,
      })),
      ...historicosComCodigo.map((h) => ({
        alunoId: h.alunoId, documento: DOCUMENTO_HISTORICO, situacao: h.situacaoEmissao,
      })),
      ...historicoEscolarComCodigo.map((h) => ({
        alunoId: h.alunoId, documento: DOCUMENTO_HISTORICO_ESCOLAR, situacao: h.situacaoEmissao,
      })),
      ...transferencias.map((t) => ({
        alunoId: t.alunoId, documento: DOCUMENTO_TRANSFERENCIA,
        situacao: t.campos.situacao ? ROTULO_SITUACAO_TRANSFERENCIA[t.campos.situacao] : '',
      })),
      ...dadosGeraisComCodigo.map((d) => ({
        alunoId: d.alunoId, documento: DOCUMENTO_DADOS_GERAIS, situacao: d.situacaoEmissao,
      })),
      ...certificados.map((c) => ({
        alunoId: c.alunoId, documento: DOCUMENTO_CERTIFICADO, situacao: 'Concluinte',
      })),
      ...frequenciasComCodigo.map((f) => ({
        alunoId: f.alunoId, documento: DOCUMENTO_FREQUENCIA, situacao: f.situacaoEmissao,
      })),
    ];
    setEmitindo(true);
    try {
      const { codigos: gerados, error } = await registrarEmissoes(activeSchool.id, anoLetivo, itens, turma?.id);
      if (error || gerados.length !== itens.length) {
        const motivo = error || 'resposta incompleta do servidor.';
        if (janela) {
          escreverVisualizador(janela, `<div class="aviso">Não foi possível emitir: ${escaparHtml(motivo)}<br>Volte à aba do SIREDE e tente novamente.</div>`);
        }
        onShowToast?.(`Não foi possível emitir: ${motivo}`, 'error');
        return;
      }
      const mapa: Record<string, string> = {};
      itens.forEach((item, indice) => {
        mapa[`${item.documento}|${item.alunoId}`] = gerados[indice];
      });
      setCodigos(mapa);
      if (itens.some((i) => i.documento === DOCUMENTO_HISTORICO_ESCOLAR)) {
        setProcessosPendentes((atual) => {
          const proximo = new Set(atual);
          itens.forEach((i) => proximo.delete(i.alunoId));
          return proximo;
        });
      }
      const abriu = abrirVisualizador(arquivosEmitidos(mapa), janela);
      onShowToast?.(
        abriu
          ? (itens.length === 1
            ? 'Documento emitido e aberto no visualizador, com código de autenticidade.'
            : `${itens.length} documentos emitidos e abertos no visualizador, um de cada tipo para cada estudante.`)
          : 'Documento emitido, mas o navegador bloqueou a nova aba. Clique em Abrir visualizador.',
        abriu ? 'success' : 'error',
      );
      void carregarProcessos();
    } finally {
      setEmitindo(false);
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
    if (historicosComCodigo.length > 0) {
      window.setTimeout(() => baixar(
        formato === 'pdf' ? gerarPdfHistoricos(historicosComCodigo) : gerarDocxHistoricos(historicosComCodigo),
        `ficha-anual-estudante-${sufixo}.${formato}`,
      ), declaracoes.length + boletinsComCodigo.length > 0 ? 1200 : 0);
    }
    if (historicoEscolarComCodigo.length > 0) {
      window.setTimeout(() => baixar(
        formato === 'pdf' ? gerarPdfHistoricoEscolar(historicoEscolarComCodigo) : gerarDocxHistoricoEscolar(historicoEscolarComCodigo),
        `historico-escolar-${sufixo}.${formato}`,
      ), 1500);
    }
    if (transferencias.length > 0) {
      window.setTimeout(() => baixar(
        formato === 'pdf' ? gerarPdfTransferencias(transferencias) : gerarDocxTransferencias(transferencias),
        `declaracao-transferencia-${sufixo}.${formato}`,
      ), declaracoes.length + boletinsComCodigo.length + historicosComCodigo.length > 0 ? 1800 : 0);
    }
    if (dadosGeraisComCodigo.length > 0) {
      window.setTimeout(() => baixar(
        formato === 'pdf' ? gerarPdfDadosGerais(dadosGeraisComCodigo) : gerarDocxDadosGerais(dadosGeraisComCodigo),
        `dados-gerais-${sufixo}.${formato}`,
      ), declaracoes.length + boletinsComCodigo.length + historicosComCodigo.length + transferencias.length > 0 ? 2400 : 0);
    }
    if (certificados.length > 0) {
      window.setTimeout(() => baixar(
        formato === 'pdf' ? gerarPdfCertificados(certificados) : gerarDocxCertificados(certificados),
        `certificado-conclusao-${sufixo}.${formato}`,
      ), 3000);
    }
    if (frequenciasComCodigo.length > 0) {
      window.setTimeout(() => baixar(
        formato === 'pdf' ? gerarPdfFrequencias(frequenciasComCodigo) : gerarDocxFrequencias(frequenciasComCodigo),
        `declaracao-frequencia-${sufixo}.${formato}`,
      ), 3600);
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

  const criarProcessosSelecionados = async (
    documentos: string[] = [...documentosSelecionados],
  ) => {
    if (!anoLetivo || !turma || alunosSelecionados.length === 0 || documentos.length === 0) return true;
    const itens = alunosSelecionados.flatMap((estudante) => documentos.map((documento) => ({
      alunoId: estudante.id, turmaId: turma.id, documento,
    })));
    const { error } = await iniciarProcessosDocumentos(activeSchool.id, anoLetivo, itens);
    if (error) {
      onShowToast?.(error, 'erro');
      return false;
    }
    void carregarProcessos();
    return true;
  };

  const irParaEmitir = async () => {
    if (await criarProcessosSelecionados()) setEtapa('emitir');
  };

  const continuarProcesso = async (processo: ProcessoDocumento) => {
    if (!processo.turmaId) {
      onShowToast?.('Turma do documento não encontrada.', 'erro');
      return;
    }
    // A turma pode ser de outro ano letivo: quem manda é o ano de
    // origem do processo, não a lista de turmas do cabeçalho.
    const escolhida = turmas.find((t) => t.id === processo.turmaId)
      ?? ({ id: processo.turmaId } as TurmaPedagogico);
    setDocumentosSelecionados(new Set([processo.documento]));
    setMostrarNovo(false);
    await escolherTurma(
      escolhida, processo.alunoId, 'emitir', processo.anoLetivo || anoLetivoSelecionado);
  };

  const confirmarAcaoManual = async () => {
    if (!acaoManual) return;
    if (acaoManual.status === 'negado' && acaoManual.justificativa.trim().length < 3) {
      onShowToast?.('Informe a justificativa para negar o documento.', 'erro');
      return;
    }
    setSalvandoStatus(true);
    const { error } = await atualizarStatusDocumento(
      activeSchool.id, acaoManual.processo.id, acaoManual.status,
      acaoManual.justificativa.trim(),
    );
    setSalvandoStatus(false);
    if (error) { onShowToast?.(error, 'erro'); return; }
    setAcaoManual(null);
    onShowToast?.(acaoManual.status === 'negado' ? 'Documento negado.' : 'Documento cancelado.', 'success');
    void carregarProcessos();
  };

  const aprovarProcesso = async (processo: ProcessoDocumento) => {
    const { error } = await atualizarStatusDocumento(activeSchool.id, processo.id, 'aprovado');
    if (error) { onShowToast?.(error, 'erro'); return; }
    onShowToast?.('Pedido aprovado. Agora é só continuar a emissão.', 'success');
    void carregarProcessos();
  };

  const alternarDocumento = (titulo: string) => {
    setCodigos({});
    if (!documentosSelecionados.has(titulo)) void criarProcessosSelecionados([titulo]);
    setDocumentosSelecionados((atual) => {
      // Histórico Escolar é processo complexo: um documento só na
      // emissão, nunca junto de outro. Marcar outro documento
      // desmarca o Histórico, e vice-versa.
      if (titulo === DOCUMENTO_HISTORICO_ESCOLAR) {
        return atual.has(titulo) ? new Set<string>() : new Set([titulo]);
      }
      const proximo = new Set(atual);
      proximo.delete(DOCUMENTO_HISTORICO_ESCOLAR);
      if (proximo.has(titulo)) proximo.delete(titulo);
      else proximo.add(titulo);
      return proximo;
    });
  };

  // Iniciar a emissão do Histórico cria (ou retoma) o processo
  // pendente do estudante e abre a tela própria de preenchimento dos
  // anos em branco. Essa tela só existe dentro deste fluxo.
  const iniciarHistorico = async () => {
    if (!anoLetivo || alunosSelecionados.length !== 1) {
      onShowToast?.('Histórico Escolar é um estudante por emissão. Selecione um estudante só.', 'erro');
      return;
    }
    setIniciandoHistorico(true);
    const { error } = await iniciarProcessoHistorico(
      activeSchool.id, alunosSelecionados[0].id, anoLetivo);
    setIniciandoHistorico(false);
    if (error) { onShowToast?.(error, 'erro'); return; }
    setProcessosPendentes((atual) => new Set(atual).add(alunosSelecionados[0].id));
    void carregarProcessos();
    setEtapa('historico');
  };
  const cancelarHistorico = async () => {
    if (!anoLetivo || alunosSelecionados.length !== 1) return;
    const { error } = await cancelarProcessoHistorico(
      activeSchool.id, alunosSelecionados[0].id, anoLetivo);
    if (error) { onShowToast?.(error, 'erro'); return; }
    setProcessosPendentes((atual) => {
      const proximo = new Set(atual); proximo.delete(alunosSelecionados[0].id); return proximo;
    });
    void carregarProcessos();
    setEtapa('emitir');
  };

  const contagemStatus = (status: StatusDocumento) =>
    processos.filter((processo) => processo.status === status).length;
  const processosVisiveis = processos
    .filter((processo) => filtroStatus === 'todos' || processo.status === filtroStatus)
    .filter((processo) => filtroTurmaProcessos === 'todas' || processo.turmaId === filtroTurmaProcessos)
    .filter((processo) => {
      const termo = buscaProcessos.trim().toLocaleUpperCase('pt-BR');
      if (!termo) return true;
      return [processo.estudante, processo.matricula, processo.turma, processo.turmaNome,
        processo.documento, STATUS_DOCUMENTO[processo.status].rotulo, processo.situacao]
        .join(' ').toLocaleUpperCase('pt-BR').includes(termo);
    })
    // Ordem padrão: data do documento, do atual para o antigo.
    // Usa a data de início (criadoEm), não a de atualização: os
    // documentos antigos migrados têm a mesma data de atualização.
    .sort((a, b) => ordemProcessos === 'nome'
      ? a.estudante.localeCompare(b.estudante, 'pt-BR')
      : ordemProcessos === 'antigos'
        ? (a.criadoEm || a.atualizadoEm).localeCompare(b.criadoEm || b.atualizadoEm)
        : (b.criadoEm || b.atualizadoEm).localeCompare(a.criadoEm || a.atualizadoEm));

  const avisosDocumentos = (
    <>
      <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm font-bold leading-relaxed text-amber-950 shadow-sm">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        <p>Para impressão da <strong>Declaração de Transferência</strong> considera-se apenas estudantes com matrícula <strong>ENCERRADA</strong>.</p>
      </div>
      <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm font-bold leading-relaxed text-amber-950 shadow-sm">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        <p>Para impressão da <strong>Declaração de Conclusão</strong> considera-se apenas estudantes com matrícula <strong>ENCERRADA</strong> e <strong>APROVADA</strong>, após a conclusão do ano letivo.</p>
      </div>
      <div className="flex gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm font-bold leading-relaxed text-sky-950 shadow-sm">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-[#0C326F]" />
        <p>Para assinatura de documentos considera-se apenas a <strong>Declaração de Escolaridade</strong>, a <strong>Declaração de Conclusão</strong>, a <strong>Declaração de Transferência</strong> e a <strong>Ficha Individual do estudante</strong>.</p>
      </div>
    </>
  );

  const novoPainel = (
      <section className={cartao}>
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-black text-slate-900">Nova emissão</h2>
            <p className="text-sm font-semibold text-slate-500">Pesquise o estudante direto ou vá pela turma.</p>
          </div>
          <button type="button" className={botaoPrincipal}
            aria-expanded={mostrarNovo}
            onClick={() => setMostrarNovo((atual) => !atual)}>
            <Plus className="h-5 w-5" /> Novo
          </button>
        </div>
        {mostrarNovo && (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button type="button"
              className={`rounded-xl border p-4 text-left transition cursor-pointer ${modoInicio === 'estudante' ? 'border-[#12A437] bg-emerald-50 ring-1 ring-[#12A437]/40' : 'border-sky-200 bg-white hover:bg-sky-50/60'}`}
              onClick={() => setModoInicio('estudante')}>
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0C326F] text-white">
                <Search className="h-5 w-5" />
              </span>
              <span className="mt-3 block text-[15px] font-black text-slate-900">Pesquisar estudante</span>
              <span className="mt-1 block text-xs font-semibold leading-relaxed text-slate-500">Busque pelo nome ou matrícula em todas as turmas da escola conectada.</span>
            </button>
            <button type="button"
              className={`rounded-xl border p-4 text-left transition cursor-pointer ${modoInicio === 'turma' ? 'border-[#12A437] bg-emerald-50 ring-1 ring-[#12A437]/40' : 'border-sky-200 bg-white hover:bg-sky-50/60'}`}
              onClick={() => { setModoInicio('turma'); setEtapa('turmas'); }}>
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0C326F] text-white">
                <Users className="h-5 w-5" />
              </span>
              <span className="mt-3 block text-[15px] font-black text-slate-900">Ir por turma</span>
              <span className="mt-1 block text-xs font-semibold leading-relaxed text-slate-500">Escolha a turma e depois o(s) estudante(s), como antes.</span>
            </button>
          </div>
        )}
        {mostrarNovo && modoInicio === 'estudante' && (
          <div className="mt-4 space-y-3">
            <form className="flex flex-col gap-2 sm:flex-row"
              onSubmit={(e) => { e.preventDefault(); void pesquisarEstudanteGlobal(); }}>
              <label className="relative flex-1">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#0C326F]" />
                <input type="search" value={buscaGlobal}
                  onChange={(e) => setBuscaGlobal(e.target.value)}
                  placeholder="Nome ou matrícula do estudante"
                  aria-label="Pesquisar estudante pelo nome ou matrícula"
                  className="min-h-11 w-full rounded-xl border border-sky-300 bg-sky-50/40 py-2.5 pl-11 pr-3 text-base font-semibold text-sky-950 outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/30 sm:text-sm" />
              </label>
              <button type="submit" className={botaoPrincipal} disabled={buscandoGlobal}>
                <Search className="h-4 w-4" /> {buscandoGlobal ? 'Pesquisando...' : 'Pesquisar'}
              </button>
            </form>
            {buscandoGlobal ? (
              <CarregandoPadrao tela="Estudantes" className="my-4" />
            ) : buscaGlobalFeita && resultadosGlobal.length === 0 ? (
              <p className="rounded-xl border border-sky-100 bg-sky-50 px-4 py-3 text-sm font-bold text-slate-600">
                Nenhum estudante encontrado nas turmas deste ano letivo.
              </p>
            ) : resultadosGlobal.length > 0 && (
              <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {resultadosGlobal.map(({ estudante, turma: turmaResultado }) => (
                  <li key={`${turmaResultado.id}-${estudante.id}`}>
                    <button type="button"
                      className="relative h-full w-full overflow-hidden rounded-xl border border-sky-200 bg-white p-4 text-left shadow-2xs transition hover:border-[#12A437] hover:bg-sky-50/50 cursor-pointer"
                      onClick={() => void escolherTurma(turmaResultado, estudante.id)}>
                      <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-[#12A437]" />
                      <span className="block break-words text-[15px] font-black leading-snug text-slate-900">{estudante.nome}</span>
                      <span className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                        <span>
                          <span className="block text-[10px] font-black uppercase tracking-wider text-slate-400">Matrícula</span>
                          <span className="block break-words font-extrabold text-slate-800">{estudante.idMatricula || 'Não informada'}</span>
                        </span>
                        <span>
                          <span className="block text-[10px] font-black uppercase tracking-wider text-slate-400">Turma</span>
                          <span className="block break-words font-extrabold text-slate-800">
                            {turmaResultado.nomeSimples || turmaResultado.nome}
                            {turmaResultado.turno ? ` · ${turmaResultado.turno}` : ''}
                          </span>
                        </span>
                        <span>
                          <span className="block text-[10px] font-black uppercase tracking-wider text-slate-400">Situação</span>
                          <span className="block break-words font-extrabold text-slate-800">
                            {estudante.situacaoEncerramento || estudante.situacaoMatricula || 'Sem matrícula neste ano'}
                          </span>
                        </span>
                        <span>
                          <span className="block text-[10px] font-black uppercase tracking-wider text-slate-400">Documento</span>
                          <span className="block font-extrabold text-[#12A437]">Toque para selecionar</span>
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
  );


  // Mais de um diretor/secretário ativo: selecionar quem assina,
  // mostrando formação, tipo de formação e registro de cada um.
  const seletorAssinatura = (
    rotulo: string,
    atual: DiretorDocumento,
    aoSelecionar: (opcao: { nome: string; registro: string }) => void,
  ) => (atual.opcoes && atual.opcoes.length > 1 ? (
    <label className="block space-y-1 text-sm font-extrabold text-slate-800">
      {rotulo} que assina
      <select
        className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-[#0C326F]"
        value={atual.nome}
        onChange={(e) => {
          const opcao = atual.opcoes?.find((o) => o.nome === e.target.value);
          aoSelecionar(opcao ?? { nome: '', registro: '' });
        }}>
        <option value="">Selecione</option>
        {atual.opcoes.map((opcao) => (
          <option key={`${opcao.nome}-${opcao.registro}`} value={opcao.nome}>
            {[opcao.nome, opcao.formacaoTipo, opcao.formacao,
              opcao.registro ? `Registro ${opcao.registro}` : 'sem registro']
              .filter(Boolean).join(' · ')}
          </option>
        ))}
      </select>
    </label>
  ) : null);
  const seletoresAssinatura = (
    (diretor.opcoes && diretor.opcoes.length > 1)
    || (secretario.opcoes && secretario.opcoes.length > 1)
  ) ? (
    <section className={cartao}>
      <h2 className="mb-1 text-sm font-black text-slate-900">Assinatura do documento</h2>
      <p className="mb-3 text-xs font-semibold text-slate-500">
        Há mais de um diretor/secretário ativo em Servidores. Selecione quem assina esta emissão.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {seletorAssinatura('Diretor(a)', diretor, (opcao) =>
          setDiretor((atual) => ({ ...atual, nome: opcao.nome, registro: opcao.registro })))}
        {seletorAssinatura('Secretário(a)', secretario, (opcao) =>
          setSecretario((atual) => ({ ...atual, nome: opcao.nome, registro: opcao.registro })))}
      </div>
    </section>
  ) : null;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 pb-16">
      {etapa === 'documentos' ? (
        <section aria-label="Documentos" className="bg-white rounded-xl border border-sky-200 shadow-xs overflow-hidden">
          <div className="flex flex-wrap items-start gap-4 bg-sky-900 p-4 text-white md:p-6">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-black uppercase tracking-wider text-sky-200">Pedagógico</p>
              <h1 className="text-2xl font-black tracking-tight">Documentos</h1>
              <p className="mt-1 text-sm font-semibold text-sky-100">
                Acompanhe, crie e gerencie os documentos dos estudantes.
              </p>
            </div>
            <span className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-black text-white ring-1 ring-white/25">
              {processos.length} documento(s){anoLetivoSelecionado ? ` · ${anoLetivoSelecionado}` : ''}
              {processos.some((processo) => processo.anoLetivo !== anoLetivoSelecionado)
                ? ' · em andamento de outros anos incluídos' : ''}
            </span>
          </div>
          <div className="grid min-w-0 grid-cols-1 gap-2 p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-[minmax(0,1fr)_13rem_11rem_auto]">
            <label className="relative min-w-0 sm:col-span-2 xl:col-span-1">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#0C326F]" />
              <input type="search" value={buscaProcessos}
                onChange={(e) => setBuscaProcessos(e.target.value)}
                placeholder="Pesquisar estudante ou ir por turma..."
                aria-label="Pesquisar estudante, matrícula, turma ou documento"
                className="min-h-11 w-full rounded-xl border border-sky-300 bg-sky-50/40 py-2.5 pl-11 pr-3 text-base font-semibold text-sky-950 outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/30 sm:text-sm" />
            </label>
            <select value={filtroTurmaProcessos} aria-label="Filtrar por turma"
              onChange={(e) => setFiltroTurmaProcessos(e.target.value)}
              className="min-h-11 w-full min-w-0 rounded-xl border border-sky-300 bg-white px-3 py-2.5 text-xs font-extrabold text-sky-950 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30">
              <option value="todas">Todas as turmas</option>
              {turmas.map((t) => (
                <option key={t.id} value={t.id}>{t.nomeSimples || t.nome}{t.turno ? ` · ${t.turno}` : ''}</option>
              ))}
            </select>
            <select value={ordemProcessos} aria-label="Ordenar documentos"
              onChange={(e) => setOrdemProcessos(e.target.value)}
              className="min-h-11 w-full min-w-0 rounded-xl border border-sky-300 bg-white px-3 py-2.5 text-xs font-extrabold text-sky-950 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/30">
              <option value="recentes">Mais recentes</option>
              <option value="antigos">Mais antigos</option>
              <option value="nome">Nome do estudante</option>
            </select>
            <button type="button" className={`${botaoPrincipal} w-full shrink-0 whitespace-nowrap px-5 sm:col-span-2 xl:col-span-1 xl:w-auto`} aria-expanded={mostrarNovo}
              onClick={() => setMostrarNovo((atual) => !atual)}>
              <Plus className="h-5 w-5" /> Novo documento
            </button>
          </div>
        </section>
      ) : (
      <section aria-label="Emissão de documentos" className="bg-sky-900 text-white p-4 md:p-6 rounded-xl border border-sky-800 shadow-xs overflow-hidden">
        <div className="flex flex-wrap items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/25">
            <FileText className="h-7 w-7" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-black uppercase tracking-wider text-sky-200">Pedagógico</p>
            <h1 className="text-2xl font-black tracking-tight sm:text-3xl">Documentos</h1>
            <p className="mt-1 max-w-2xl text-sm font-semibold text-sky-100">
              {etapa === 'turmas' && 'Selecione a turma para começar a emissão.'}
              {etapa === 'estudantes' && `Selecione o(s) estudante(s) da turma ${turma?.nomeSimples || turma?.nome || ''}.`}
              {etapa === 'emitir' && 'Escolha o(s) documento(s), confira a prévia e emita.'}
              {etapa === 'historico' && 'Histórico Escolar: preencha os anos em branco, confira e emita.'}
            </p>
          </div>
          {turma && (
            <div className="rounded-xl bg-white/10 px-4 py-3 ring-1 ring-white/25">
              <p className="text-[10px] font-black uppercase tracking-wider text-sky-200">Turma</p>
              <p className="text-lg font-black leading-tight">{turma.nomeSimples || turma.nome}</p>
              <p className="text-xs font-bold text-white/80">{[turma.anoSerie, turma.turno].filter(Boolean).join(' · ')}</p>
            </div>
          )}
        </div>
        <ol className="mt-5 grid grid-cols-3 gap-2" aria-label="Etapas da emissão">
          {([['turmas', '1', 'Turma'], ['estudantes', '2', 'Estudantes'], ['emitir', '3', 'Emitir']] as const).map(([valor, numero, rotulo]) => {
            const ordem = ['turmas', 'estudantes', 'emitir'];
            const atual = etapa === 'historico' ? 'emitir' : etapa;
            const ativa = atual === valor;
            const feita = ordem.indexOf(atual) > ordem.indexOf(valor);
            return (
              <li key={valor} aria-current={ativa ? 'step' : undefined}
                className={`flex min-h-11 items-center justify-center gap-2 rounded-xl px-2 py-2 text-center text-xs font-black ring-1 transition sm:text-sm ${ativa ? 'bg-white text-[#0C326F] ring-white' : feita ? 'bg-[#12A437] text-white ring-[#12A437]' : 'bg-white/10 text-white/75 ring-white/20'}`}>
                <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] ${ativa ? 'bg-[#12A437] text-white' : 'bg-white/20 text-white'}`}>
                  {feita ? <CheckCircle2 className="h-4 w-4" /> : numero}
                </span>
                <span className="truncate">{rotulo}</span>
              </li>
            );
          })}
        </ol>
      </section>
      )}

      {etapa !== 'documentos' && (
        <section aria-label="Avisos de emissão" className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {avisosDocumentos}
        </section>
      )}

      {erro && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-800">
          {erro}
        </div>
      )}

      {etapa === 'documentos' && (
        <>
          {mostrarNovo && novoPainel}

          <section aria-label="Resumo dos documentos" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {([
              ['Total de documentos', processos.length, FileText, 'text-[#0C326F] bg-sky-50'],
              ['Em andamento', contagemStatus('em_andamento'), Clock, 'text-sky-700 bg-sky-50'],
              ['Concluídos', contagemStatus('concluido'), CheckCircle2, 'text-[#12A437] bg-emerald-50'],
              ['Pendentes de início', contagemStatus('pendente_inicio'), AlertTriangle, 'text-amber-700 bg-amber-50'],
              ['Aprovados', contagemStatus('aprovado'), BadgeCheck, 'text-emerald-700 bg-emerald-50'],
            ] as const).map(([rotulo, total, Icon, cor]) => (
              <div key={rotulo} className="bg-white p-4 rounded-xl border border-sky-200 shadow-2xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-extrabold text-slate-500">{rotulo}</p>
                    <p className="mt-1 text-2xl font-black tracking-tight text-sky-900">{total}</p>
                  </div>
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${cor}`}>
                    <Icon className="h-5 w-5" />
                  </span>
                </div>
              </div>
            ))}
          </section>

          <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Filtrar por status">
            <button type="button" onClick={() => setFiltroStatus('todos')}
              className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-xs font-extrabold transition cursor-pointer ${filtroStatus === 'todos' ? 'bg-[#0C326F] text-white shadow-sm' : 'bg-white text-sky-900 border border-sky-200 hover:bg-sky-50'}`}>
              <SlidersHorizontal className="h-4 w-4" /> Todos
              <span className="rounded-lg bg-white/20 px-2 py-0.5 text-xs">{processos.length}</span>
            </button>
            {(Object.keys(STATUS_DOCUMENTO) as StatusDocumento[]).map((status) => (
              <button key={status} type="button" onClick={() => setFiltroStatus(status)}
                className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-xs font-extrabold transition cursor-pointer ${filtroStatus === status ? 'bg-[#0C326F] text-white shadow-sm' : 'bg-white text-sky-900 border border-sky-200 hover:bg-sky-50'}`}>
                {STATUS_DOCUMENTO[status].rotulo}
                <span className={`rounded-lg px-2 py-0.5 text-xs ${filtroStatus === status ? 'bg-white/20' : 'bg-sky-50'}`}>
                  {contagemStatus(status)}
                </span>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
            <section aria-label="Lista de documentos" className="space-y-3">
              {carregandoProcessos ? (
                <div className={cartao}><CarregandoPadrao tela="Documentos" className="my-6" /></div>
              ) : processosVisiveis.length === 0 ? (
                <div className={`${cartao} text-center`}>
                  <FileText className="mx-auto h-10 w-10 text-[#0C326F]" />
                  <p className="mt-3 text-base font-black text-slate-900">Nenhum documento aqui ainda.</p>
                  <p className="mx-auto mt-1 max-w-md text-sm font-semibold text-slate-500">
                    Toque em Novo documento, pesquise o estudante ou vá por turma para começar.
                  </p>
                  <button type="button" className={`${botaoPrincipal} mt-4`}
                    onClick={() => setMostrarNovo(true)}>
                    <Plus className="h-5 w-5" /> Novo documento
                  </button>
                </div>
              ) : processosVisiveis.map((processo) => {
                const status = STATUS_DOCUMENTO[processo.status];
                const ativo = ['pendente_inicio', 'em_andamento', 'aprovado'].includes(processo.status);
                const encerradoManual = ['cancelado', 'negado'].includes(processo.status);
                return (
                  <article key={processo.id}
                    className="bg-white p-4 sm:p-5 rounded-xl border border-sky-200 shadow-2xs transition hover:border-sky-300">
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)_110px_minmax(0,1fr)] md:items-center">
                      <div className="flex min-w-0 items-start gap-3">
                        <span aria-hidden className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-sm font-black text-white ${corAvatar(processo.estudante)}`}>
                          {iniciaisNome(processo.estudante)}
                        </span>
                        <div className="min-w-0">
                          <h2 className="break-words text-[15px] font-black leading-snug text-slate-900">{processo.estudante}</h2>
                          <p className="mt-1 text-xs font-bold text-slate-500">
                            Matrícula {processo.matricula || 'não informada'}
                          </p>
                          <p className="text-xs font-bold text-slate-500">
                            Turma {processo.turma || 'não informada'}
                            {processo.anoSerie ? ` · ${processo.anoSerie}` : ''}
                            {processo.turno ? ` · ${processo.turno}` : ''}
                          </p>
                          <p className="mt-1 text-xs font-extrabold text-[#0C326F]">{processo.situacao}</p>
                          {processo.anoLetivo !== anoLetivoSelecionado && (
                            <p className="mt-1 inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-black text-amber-900">
                              Ano letivo {processo.anoLetivo} · em andamento
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="min-w-0 rounded-xl border border-sky-100 bg-sky-50/60 p-3">
                        <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Documento</p>
                        <p className="mt-1 break-words text-sm font-black leading-snug text-slate-900">{processo.documento}</p>
                        {processo.origem !== 'secretaria' && (
                          <p className="mt-1 text-xs font-bold text-slate-500">
                            Pedido via {processo.origem === 'sialuno' ? 'SIALUNO' : 'outra origem'}
                          </p>
                        )}
                      </div>
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Início</p>
                        <p className="mt-1 text-sm font-extrabold text-slate-800">{dataBr(processo.criadoEm) || '—'}</p>
                      </div>
                      <div className="min-w-0">
                        <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-black ${status.selo}`}>
                          {processo.status === 'concluido' || processo.status === 'aprovado'
                            ? <CheckCircle2 className="h-3.5 w-3.5" />
                            : processo.status === 'negado' || processo.status === 'cancelado'
                              ? <XCircle className="h-3.5 w-3.5" />
                              : <Clock className="h-3.5 w-3.5" />}
                          {status.rotulo}
                        </span>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                          <div className={`h-full rounded-full ${status.barra} ${status.progresso}`} />
                        </div>
                        <p className="mt-1.5 text-xs font-bold text-slate-500">
                          {processo.status === 'concluido' && processo.concluidoEm
                            ? `Concluído em ${dataHoraBr(processo.concluidoEm)}`
                            : status.detalhe}
                        </p>
                        {encerradoManual && processo.justificativa && (
                          <p className="mt-1 break-words text-xs font-bold text-red-700">
                            Motivo: {processo.justificativa}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                      {ativo && (
                        <button type="button" className={botaoPrincipal}
                          onClick={() => void continuarProcesso(processo)}>
                          <Eye className="h-4 w-4" /> Continuar
                        </button>
                      )}
                      {processo.status === 'concluido' && (
                        <button type="button" className={botaoSecundario}
                          onClick={() => void continuarProcesso(processo)}>
                          <Plus className="h-4 w-4" /> Nova emissão
                        </button>
                      )}
                      {processo.status === 'pendente_inicio' && processo.origem !== 'secretaria' && (
                        <button type="button" className={botaoSecundario}
                          onClick={() => void aprovarProcesso(processo)}>
                          <BadgeCheck className="h-4 w-4" /> Aprovar pedido
                        </button>
                      )}
                      {ativo && (
                        <>
                          <button type="button" className={botaoSecundario}
                            onClick={() => setAcaoManual({ processo, status: 'cancelado', justificativa: '' })}>
                            Cancelar
                          </button>
                          <button type="button"
                            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-2.5 text-xs font-extrabold text-red-700 transition hover:bg-red-50 cursor-pointer"
                            onClick={() => setAcaoManual({ processo, status: 'negado', justificativa: '' })}>
                            Negar
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </section>

            <aside className="space-y-4">
              <section className={cartao} aria-label="Avisos">
                <h2 className="mb-3 flex items-center gap-2 border-b border-sky-200/80 pb-2 text-xs font-black uppercase tracking-wider text-sky-900">
                  <AlertTriangle className="h-4 w-4 text-amber-600" /> Avisos
                </h2>
                <div className="space-y-3">{avisosDocumentos}</div>
              </section>
              <section className={cartao} aria-label="Acesso rápido">
                <h2 className="mb-3 border-b border-sky-200/80 pb-2 text-xs font-black uppercase tracking-wider text-sky-900">Acesso rápido</h2>
                <div className="space-y-2">
                  <button type="button" className={`${botaoSecundario} w-full justify-start`}
                    onClick={() => { setMostrarNovo(true); setModoInicio('estudante'); }}>
                    <Search className="h-4 w-4" /> Pesquisar estudante
                  </button>
                  <button type="button" className={`${botaoSecundario} w-full justify-start`}
                    onClick={() => { setMostrarNovo(true); setModoInicio('turma'); setEtapa('turmas'); }}>
                    <Users className="h-4 w-4" /> Ir por turma
                  </button>
                </div>
                <div className="mt-4 border-t border-slate-100 pt-3">
                  <p className="text-xs font-black uppercase tracking-wider text-slate-400">Status</p>
                  <ul className="mt-2 grid grid-cols-2 gap-2 text-xs font-bold text-slate-600">
                    {(Object.keys(STATUS_DOCUMENTO) as StatusDocumento[]).map((status) => (
                      <li key={status} className="flex items-center gap-2">
                        <span className={`h-2.5 w-2.5 rounded-full ${STATUS_DOCUMENTO[status].barra}`} />
                        {STATUS_DOCUMENTO[status].rotulo}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-3 text-xs font-semibold leading-relaxed text-slate-500">
                    Pendente, em andamento, aprovado e concluído mudam automaticamente.
                    Cancelado e negado são manuais; negar exige justificativa.
                  </p>
                </div>
              </section>
            </aside>
          </div>
        </>
      )}

      {etapa === 'turmas' && (
        <>
          {novoPainel}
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

        </>
      )}

      {etapa === 'estudantes' && (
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
              onClick={() => void irParaEmitir()}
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
                  checked={estudantes.length > 0 && selecionados.size === estudantes.length}
                  onChange={(e) => {
                    setCodigos({});
                    setSelecionados(
                      e.target.checked ? new Set(estudantes.map((a) => a.id)) : new Set(),
                    );
                  }}
                />
                Todos
              </label>
              <span className="text-sm font-semibold text-slate-500">
                {selecionados.size} de {estudantes.length} selecionado(s)
              </span>
              <label className="relative ml-auto w-full sm:w-72">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#0C326F]" />
                <input
                  type="search"
                  value={buscaAluno}
                  onChange={(e) => setBuscaAluno(e.target.value)}
                  placeholder="Buscar estudante"
                  aria-label="Buscar estudante"
                  className="min-h-11 w-full rounded-xl border border-sky-300 bg-sky-50/40 py-2.5 pl-11 pr-3 text-base font-semibold text-sky-950 outline-none transition focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/30 sm:text-sm"
                />
              </label>
            </div>

            {carregando ? (
              <CarregandoPadrao tela="Estudantes" className="my-6" />
            ) : alunosVisiveis.length === 0 ? (
              <p className="text-sm font-semibold text-slate-500">
                Nenhum estudante enturmado nesta turma.
              </p>
            ) : (
              <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {alunosVisiveis.map((estudante) => {
                  const selecionado = selecionados.has(estudante.id);
                  const historicoPendente = processosPendentes.has(estudante.id);
                  const situacao = estudante.situacaoEncerramento
                    || estudante.situacaoMatricula || 'Sem matrícula neste ano';
                  const iniciais = estudante.nome.trim().split(/\s+/).slice(0, 2)
                    .map((parte) => parte.charAt(0)).join('').toLocaleUpperCase('pt-BR');
                  return (
                  <li key={estudante.id}>
                    <label className={`group relative flex h-full cursor-pointer gap-3 overflow-hidden rounded-xl border p-4 shadow-2xs transition ${selecionado ? 'border-[#12A437] bg-emerald-50/70 ring-1 ring-[#12A437]/40' : 'border-sky-200 bg-white hover:bg-sky-50/50'}`}>
                      <span aria-hidden className={`absolute inset-y-0 left-0 w-1 ${selecionado ? 'bg-[#12A437]' : 'bg-[#0C326F] opacity-70'}`} />
                      <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#0C326F] text-sm font-black text-white">
                        {iniciais || 'E'}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-start gap-2">
                          <span className="min-w-0 flex-1 break-words text-[15px] font-black leading-snug text-slate-900">{estudante.nome}</span>
                          <input
                            type="checkbox"
                            aria-label={`Selecionar ${estudante.nome}`}
                            className="mt-0.5 h-6 w-6 shrink-0 cursor-pointer accent-[#12A437]"
                            checked={selecionado}
                            onChange={() => alternarAluno(estudante.id)}
                          />
                        </span>
                        <span className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                          <span>
                            <span className="block text-[10px] font-black uppercase tracking-wider text-slate-400">Matrícula</span>
                            <span className="block break-words font-extrabold text-slate-800">{estudante.idMatricula || 'Não informada'}</span>
                          </span>
                          <span>
                            <span className="block text-[10px] font-black uppercase tracking-wider text-slate-400">Turma</span>
                            <span className="block break-words font-extrabold text-slate-800">
                              {turma?.nomeSimples || turma?.nome || '—'}
                              {turma?.anoSerie ? ` · ${turma.anoSerie}` : ''}
                              {turma?.turno ? ` · ${turma.turno}` : ''}
                            </span>
                          </span>
                          <span>
                            <span className="block text-[10px] font-black uppercase tracking-wider text-slate-400">Situação</span>
                            <span className="block break-words font-extrabold text-slate-800">{situacao}</span>
                          </span>
                          <span>
                            <span className="block text-[10px] font-black uppercase tracking-wider text-slate-400">Nascimento</span>
                            <span className="block font-extrabold text-slate-800">{estudante.dataNascimento || 'Não informado'}</span>
                          </span>
                        </span>
                        <span className="mt-3 flex flex-wrap gap-1.5">
                          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-black ${historicoPendente ? 'bg-amber-100 text-amber-900' : selecionado ? 'bg-[#12A437] text-white' : 'bg-slate-100 text-slate-600'}`}>
                            {selecionado && !historicoPendente && <BadgeCheck className="h-3.5 w-3.5" />}
                            {historicoPendente ? 'Documento: Histórico pendente' : selecionado ? 'Documento: selecionado para emitir' : 'Documento: aguardando seleção'}
                          </span>
                        </span>
                      </span>
                    </label>
                  </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}

      {etapa === 'historico' && turma && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={botaoSecundario} onClick={() => setEtapa('emitir')}>
              <ArrowLeft className="h-4 w-4" /> Documentos
            </button>
            <span className="text-sm font-black text-slate-800">
              Histórico Escolar · {alunosSelecionados[0]?.nome} · pendente
            </span>
            <div className="ml-auto flex flex-wrap gap-2">
              <button type="button" className={botaoSecundario} onClick={() => void cancelarHistorico()}>
                Cancelar processo
              </button>
              <button type="button" className={botaoPrincipal}
                disabled={emitindo || (!emitido && (pendencias.length > 0 || totalDocumentos === 0 || carregandoHistoricos))}
                onClick={() => void emitir()}>
                <Stamp className="h-4 w-4" />
                {emitido ? 'Abrir visualizador' : 'Emitir Histórico Escolar'}
              </button>
            </div>
          </div>
          {seletoresAssinatura}
          <p className="text-xs font-semibold text-slate-500">
            Tela de preenchimento do Histórico: avaliações e frequência dos anos em branco
            só são lançadas aqui, dentro da emissão iniciada. Escola emitente: {escola?.nome || ''}.
          </p>
          <section className={cartao}>
            <div className="flex flex-wrap items-center gap-2 text-xs font-black">
              <span className="rounded-full bg-[#0C326F] px-3 py-1 text-white">1 · Anos e escola</span>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">2 · Aulas e Notas</span>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">3 · Conferir e emitir</span>
              <span className="ml-auto text-slate-500">
                {pendenciasHistorico.length
                  ? `${pendenciasHistorico.length} ano(s) em branco`
                  : 'Todos os anos com dados'}
              </span>
            </div>
            <p className="mt-3 text-xs font-semibold text-slate-500">
              Escola emitente: <strong>{escola?.nome || ''}</strong>. Cada card é uma
              série/etapa: preencha a escola e a série, resolva as pendências e só
              depois insira notas e faltas. Séries da mesma escola podem ser marcadas
              e salvas de uma vez.
            </p>
            {pendenciasHistorico.length > 0 && (
              <>
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {pendenciasHistorico.map(({ ano }) => {
                    const marcada = etapasMesmaEscola.has(ano.etapaEnsino);
                    const atual = etapaGradeAtual === ano.etapaEnsino;
                    const gradeCard = gradesHistorico[ano.etapaEnsino];
                    const faltandoCard = pendenciasLancamento(ano.etapaEnsino);
                    return (
                      <article key={ano.etapaEnsino}
                        className={`relative overflow-hidden rounded-xl border bg-white p-4 shadow-2xs ${atual ? 'border-[#12A437] ring-1 ring-[#12A437]/40' : 'border-sky-200'}`}>
                        <span aria-hidden className={`absolute inset-y-0 left-0 w-1 ${atual ? 'bg-[#12A437]' : 'bg-[#0C326F]'}`} />
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-base font-black text-slate-900">{ano.etapaEnsino}</h3>
                          <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-black text-amber-900">Em branco</span>
                        </div>
                        <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                          <div>
                            <dt className="text-[10px] font-black uppercase tracking-wider text-slate-400">Tipo de ensino</dt>
                            <dd className="font-extrabold text-slate-800">{gradeCard?.tipoEnsino || ano.tipoEnsino || 'Regular'}</dd>
                          </div>
                          <div>
                            <dt className="text-[10px] font-black uppercase tracking-wider text-slate-400">Etapa agregada</dt>
                            <dd className="font-extrabold text-slate-800">{gradeCard?.etapaAgregada || ano.etapaAgregada || 'Ensino Fundamental'}</dd>
                          </div>
                          <div>
                            <dt className="text-[10px] font-black uppercase tracking-wider text-slate-400">Escola</dt>
                            <dd className="break-words font-extrabold text-slate-800">{marcada && lancamento.escolaNome ? lancamento.escolaNome : 'A preencher'}</dd>
                          </div>
                          <div>
                            <dt className="text-[10px] font-black uppercase tracking-wider text-slate-400">Pendências</dt>
                            <dd className={`font-extrabold ${faltandoCard.length ? 'text-amber-700' : 'text-[#12A437]'}`}>
                              {faltandoCard.length ? `${faltandoCard.length} para resolver` : 'Resolvidas'}
                            </dd>
                          </div>
                        </dl>
                        <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-800">
                          <input type="checkbox" className="h-5 w-5 accent-[#12A437]"
                            checked={marcada}
                            aria-label={`Vincular ${ano.etapaEnsino} à mesma escola`}
                            onChange={() => alternarEtapaMesmaEscola(ano.etapaEnsino)} />
                          Mesma escola das outras séries marcadas
                        </label>
                        <button type="button"
                          className={`${atual ? botaoPrincipal : botaoSecundario} mt-3 w-full`}
                          onClick={() => setEtapaGradeAtual(ano.etapaEnsino)}>
                          {atual ? 'Preenchendo esta série' : 'Preencher escola e série'}
                        </button>
                      </article>
                    );
                  })}
                </div>
                <button type="button" className={`${botaoSecundario} mt-3`}
                  onClick={() => setEtapasMesmaEscola(new Set(
                    pendenciasHistorico.map(({ ano }) => ano.etapaEnsino)))}>
                  Marcar todas da mesma escola
                </button>
                <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-800">
                  <input type="checkbox" className="h-4 w-4 accent-[#12A437]"
                    checked={ignorarPendenciaHistorico}
                    onChange={(e) => setIgnorarPendenciaHistorico(e.target.checked)} />
                  Ignorar pendência e emitir em branco
                </label>
                {ignorarPendenciaHistorico && (
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {([['outras', 'Escolas anteriores'], ['mesma', 'Mesma escola']] as const).map(([valor, rotulo]) => (
                      <label key={valor} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-800">
                        <input type="radio" name="origem-anos-anteriores" className="h-4 w-4 accent-[#12A437]"
                          checked={origemAnosAnteriores === valor}
                          onChange={() => setOrigemAnosAnteriores(valor)} />
                        {rotulo}
                      </label>
                    ))}
                    <p className="text-xs font-semibold text-slate-600 sm:col-span-2">
                      {origemAnosAnteriores === 'mesma'
                        ? TEXTO_FALTA_ANOS_ANTERIORES_MESMA
                        : TEXTO_FALTA_ANOS_ANTERIORES_OUTRAS}
                    </p>
                  </div>
                )}
              </>
            )}
          </section>

          {pendenciasHistorico.length > 0 && !ignorarPendenciaHistorico && (() => {
            const quantidade = Math.max(1, periodosHistorico.length);
            const valores = periodosHistorico
              .map((per) => Number(per.valor.replace(',', '.')) || 0);
            const faltandoSerie = pendenciasLancamento(etapaGradeAtual);
            const notasBloqueadas = faltandoSerie.length > 0;
            const grade = gradesHistorico[etapaGradeAtual];
            const campo = 'min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-[#0C326F]';
            const campoGrade = 'sirede-campo-numero h-10 w-20 rounded-lg border border-slate-300 bg-white px-2 text-center text-sm font-bold outline-none focus:border-[#0C326F]';
            return (
              <>
                <section className={cartao}>
                  <h2 className="text-sm font-black text-slate-900">
                    Escola e série · {etapaGradeAtual}
                    {etapasMesmaEscola.size > 0 && ` · mesma escola: ${[...etapasMesmaEscola].join(', ')}`}
                  </h2>
                  <p className="mb-3 text-xs font-semibold text-slate-500">
                    Resolva estas pendências primeiro; notas e faltas só liberam depois.
                    Escola, município/UF, mínimo e frequência valem para as séries marcadas.
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <label className="space-y-1 text-sm font-extrabold text-slate-800 lg:col-span-2">
                      Pesquisar escola pelo INEP ou nome
                      <span className="flex gap-2">
                        <input type="text" placeholder="Código INEP (8 dígitos) ou nome"
                          className={campo} value={lancamento.codigoInep}
                          onChange={(e) => {
                            setUltimoInepBuscado('');
                            mudarLancamento('codigoInep', e.target.value);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') { e.preventDefault(); void consultarInepLancamento(); }
                          }} />
                        <button type="button" className={botaoSecundario} disabled={buscandoInep}
                          onClick={() => void consultarInepLancamento()}>
                          <Search className="h-4 w-4" /> {buscandoInep ? 'Pesquisando...' : 'Pesquisar'}
                        </button>
                      </span>
                    </label>
                    <label className="space-y-1 text-sm font-extrabold text-slate-800 lg:col-span-2">
                      Escola
                      <input type="text" className={campo} value={lancamento.escolaNome}
                        onChange={(e) => mudarLancamento('escolaNome', e.target.value)} />
                    </label>
                    <label className="space-y-1 text-sm font-extrabold text-slate-800">
                      Município
                      <input type="text" className={campo} value={lancamento.municipio}
                        onChange={(e) => mudarLancamento('municipio', e.target.value)} />
                    </label>
                    <label className="space-y-1 text-sm font-extrabold text-slate-800">
                      UF
                      <input type="text" maxLength={2} className={campo} value={lancamento.uf}
                        onChange={(e) => mudarLancamento('uf', e.target.value.toLocaleUpperCase('pt-BR'))} />
                    </label>
                    <label className="space-y-1 text-sm font-extrabold text-slate-800">
                      Tipo de ensino
                      <select className={campo} value={grade?.tipoEnsino || 'Regular'}
                        onChange={(e) => mudarGradeHistorico(etapaGradeAtual, 'tipoEnsino', e.target.value)}>
                        {TIPOS_ENSINO_HISTORICO.map((tipo) => <option key={tipo}>{tipo}</option>)}
                      </select>
                    </label>
                    <label className="space-y-1 text-sm font-extrabold text-slate-800">
                      Etapa agregada
                      <select className={campo} value={grade?.etapaAgregada || 'Ensino Fundamental'}
                        onChange={(e) => mudarGradeHistorico(etapaGradeAtual, 'etapaAgregada', e.target.value)}>
                        {ETAPAS_AGREGADAS_HISTORICO.map((etapa) => <option key={etapa}>{etapa}</option>)}
                      </select>
                    </label>
                    <label className="space-y-1 text-sm font-extrabold text-slate-800">
                      Etapa de ensino
                      <input type="text" className={`${campo} bg-slate-50`} value={etapaGradeAtual} readOnly />
                    </label>
                    <label className="space-y-1 text-sm font-extrabold text-slate-800">
                      Turno
                      <select className={campo} value={lancamento.turno}
                        onChange={(e) => mudarLancamento('turno', e.target.value)}>
                        <option value="">Selecione</option><option>Manhã</option>
                        <option>Tarde</option><option>Noite</option><option>Integral</option>
                      </select>
                    </label>
                    <label className="space-y-1 text-sm font-extrabold text-slate-800">
                      Mínimo para promoção
                      <input type="number" className={campo} value={lancamento.minimoPromocao}
                        onChange={(e) => mudarLancamento('minimoPromocao', e.target.value)} />
                    </label>
                    <label className="space-y-1 text-sm font-extrabold text-slate-800">
                      Frequência mínima (%)
                      <input type="number" className={campo} value={lancamento.frequenciaMinima}
                        onChange={(e) => mudarLancamento('frequenciaMinima', e.target.value)} />
                    </label>
                  </div>
                  {avisoInep && (
                    <p className="mt-3 rounded-xl bg-sky-50 px-3 py-2 text-xs font-bold text-slate-700">
                      {avisoInep}{' '}
                      {catalogoInepUrl && (
                        <a className="font-black text-[#0C326F] underline"
                          href={catalogoInepUrl} target="_blank" rel="noreferrer">
                          Abrir Catálogo de Escolas do INEP
                        </a>
                      )}
                    </p>
                  )}
                </section>

                <section className={cartao}>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="mr-auto">
                      <h2 className="text-sm font-black text-slate-900">Períodos do ano</h2>
                      <p className="text-xs font-semibold text-slate-500">
                        Crie os períodos só com nome, pontuação e média.
                      </p>
                    </div>
                    {([[4, 'Bimestral'], [3, 'Trimestral'], [2, 'Semestral'], [1, 'Anual']] as const).map(([n, rotulo]) => (
                      <button key={rotulo} type="button" className={botaoSecundario}
                        onClick={() => setPeriodosHistorico(periodosPadraoHistorico(n))}>
                        {rotulo}
                      </button>
                    ))}
                  </div>
                  <div className="mt-3 space-y-2">
                    {periodosHistorico.map((per, i) => (
                      <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_8rem_8rem_auto]">
                        <label className="space-y-1 text-xs font-extrabold text-slate-800">
                          Nome do período
                          <input type="text" className={campo} value={per.nome}
                            onChange={(e) => setPeriodosHistorico((atual) => atual.map((x, j) =>
                              j === i ? { ...x, nome: e.target.value } : x))} />
                        </label>
                        <label className="space-y-1 text-xs font-extrabold text-slate-800">
                          Pontuação
                          <input type="text" inputMode="decimal" className={campo} value={per.valor}
                            onChange={(e) => setPeriodosHistorico((atual) => atual.map((x, j) =>
                              j === i ? { ...x, valor: e.target.value } : x))} />
                        </label>
                        <label className="space-y-1 text-xs font-extrabold text-slate-800">
                          Média
                          <input type="text" inputMode="decimal" className={campo} value={per.media}
                            onChange={(e) => setPeriodosHistorico((atual) => atual.map((x, j) =>
                              j === i ? { ...x, media: e.target.value } : x))} />
                        </label>
                        <button type="button" className={`${botaoSecundario} self-end`}
                          disabled={periodosHistorico.length <= 1}
                          onClick={() => setPeriodosHistorico((atual) => atual.filter((_, j) => j !== i))}>
                          Remover
                        </button>
                      </div>
                    ))}
                  </div>
                  <button type="button" className={`${botaoSecundario} mt-3`}
                    disabled={periodosHistorico.length >= 12}
                    onClick={() => setPeriodosHistorico((atual) => [...atual, {
                      nome: `${atual.length + 1}º Período`, valor: '', media: '',
                    }])}>
                    <Plus className="h-4 w-4" /> Adicionar período
                  </button>
                </section>

                {grade && (
                  <section className={cartao}>
                    <div className="flex flex-wrap items-end gap-3">
                      <div className="mr-auto">
                        <h2 className="text-base font-black text-slate-900">
                          Aulas e Notas · Histórico Escolar
                        </h2>
                        <p className="text-xs font-bold text-slate-500">
                          {alunosSelecionados[0]?.nome} · {etapaGradeAtual}
                          {lancamento.escolaNome ? ` · ${lancamento.escolaNome}` : ''}
                        </p>
                      </div>
                      <label className="space-y-1 text-xs font-extrabold text-slate-800">
                        Ano administrativo/letivo
                        <input type="number" inputMode="numeric" placeholder="Ex.: 2022"
                          className={`${campo} w-36`} value={grade.anoAdministrativo}
                          onChange={(e) => mudarGradeHistorico(etapaGradeAtual, 'anoAdministrativo', e.target.value)} />
                      </label>
                      <label className="space-y-1 text-xs font-extrabold text-slate-800">
                        Dias letivos
                        <input type="number" min={1} className={`${campo} w-28`} value={grade.diasLetivos}
                          onChange={(e) => mudarGradeHistorico(etapaGradeAtual, 'diasLetivos', e.target.value)} />
                      </label>
                      <label className="space-y-1 text-xs font-extrabold text-slate-800">
                        Situação final
                        <select className={`${campo} w-36`} value={grade.situacaoFinal}
                          onChange={(e) => mudarGradeHistorico(etapaGradeAtual, 'situacaoFinal', e.target.value)}>
                          <option>Aprovado</option><option>Reprovado</option>
                          <option>Transferido</option><option>Cursando</option>
                        </select>
                      </label>
                    </div>
                    <div className="mt-4 rounded-xl border border-sky-200 bg-sky-50/50 p-3">
                      <h3 className="text-xs font-black uppercase tracking-wider text-[#0C326F]">
                        Carga horária por componente
                      </h3>
                      <p className="mt-1 text-xs font-semibold text-slate-500">
                        Igual a Componentes Curriculares: aulas por semana × 40 semanas,
                        aula de 50 minutos. Faltas em horas: 1 falta = 00:50.
                      </p>
                      <div className="mt-2 overflow-x-auto">
                        <table className="w-full min-w-[30rem] text-left text-sm">
                          <thead>
                            <tr className="text-[#0C326F]">
                              <th className="border border-sky-200 bg-sky-100 px-3 py-2">Componente</th>
                              <th className="border border-sky-200 bg-sky-100 px-3 py-2 text-center">Aulas por semana</th>
                              <th className="border border-sky-200 bg-sky-100 px-3 py-2 text-center">Aulas no ano</th>
                              <th className="border border-sky-200 bg-sky-100 px-3 py-2 text-center">Carga HH:MM</th>
                            </tr>
                          </thead>
                          <tbody>
                            {grade.linhas.map((linha, indice) => {
                              const carga = cargaDaLinhaHistorico(linha);
                              return (
                                <tr key={`carga-${linha.disciplina}-${indice}`} className="bg-white">
                                  <td className="border border-slate-200 px-3 py-2 font-black text-slate-900">{linha.disciplina}</td>
                                  <td className="border border-slate-200 px-2 py-2 text-center">
                                    <input type="text" inputMode="decimal" placeholder="Ex.: 5"
                                      value={linha.aulasSemana}
                                      aria-label={`Aulas por semana de ${linha.disciplina}`}
                                      className={campoGrade}
                                      onChange={(e) => mudarLinhaGradeHistorico(
                                        etapaGradeAtual, indice, 'aulasSemana', e.target.value)} />
                                  </td>
                                  <td className="border border-slate-200 px-3 py-2 text-center font-black">{carga.aulasAno || '-'}</td>
                                  <td className="border border-slate-200 px-3 py-2 text-center font-black">
                                    {carga.minutos ? formatarCargaHorariaHHMM(carga.minutos) : '-'}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                          <tfoot>
                            <tr className="bg-sky-50 font-black text-[#0C326F]">
                              <td className="border border-sky-200 px-3 py-2">Total</td>
                              <td className="border border-sky-200 px-3 py-2 text-center">
                                {grade.linhas.reduce((soma, l) => soma + cargaDaLinhaHistorico(l).semana, 0).toLocaleString('pt-BR')}
                              </td>
                              <td className="border border-sky-200 px-3 py-2 text-center">
                                {grade.linhas.reduce((soma, l) => soma + cargaDaLinhaHistorico(l).aulasAno, 0).toLocaleString('pt-BR')}
                              </td>
                              <td className="border border-sky-200 px-3 py-2 text-center">
                                {formatarCargaHorariaHHMM(grade.linhas.reduce(
                                  (soma, l) => soma + cargaDaLinhaHistorico(l).minutos, 0))}
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </div>
                    {notasBloqueadas ? (
                      <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-bold text-amber-900">
                        Para inserir notas e faltas, resolva primeiro: {faltandoSerie.join(', ')}.
                      </div>
                    ) : (
                      <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-bold text-emerald-900">
                        Pendências resolvidas: pode inserir notas e faltas de {etapaGradeAtual}.
                      </div>
                    )}
                    <p className="mt-2 text-xs font-semibold text-slate-500">
                      Grade igual à nossa: Nota e Falta por período, TOTAL e SF calculados.
                      Enter desce para o próximo campo.
                    </p>
                    <fieldset disabled={notasBloqueadas} className={notasBloqueadas ? 'opacity-60' : ''}>
                    <div className="mt-3 overflow-x-auto sirede-lista-planilha-wrap"
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter') return;
                        const alvo = e.target as HTMLElement;
                        if (alvo.tagName !== 'INPUT') return;
                        e.preventDefault();
                        const campos = [...e.currentTarget.querySelectorAll<HTMLInputElement>('input[data-grade-historico]')];
                        const indice = campos.indexOf(alvo as HTMLInputElement);
                        campos[indice + 1]?.focus();
                        campos[indice + 1]?.select();
                      }}>
                      <table className="sirede-lista-planilha sirede-grade-historico text-left text-sm">
                        <thead>
                          <tr className="bg-sky-100 text-[#0C326F]">
                            <th rowSpan={2} className="sticky left-0 grade-col-componente border border-sky-200 bg-sky-100 px-3 py-2 text-left">
                              {alunosSelecionados[0]?.nome}
                            </th>
                            {Array.from({ length: quantidade }, (_, i) => (
                              <th key={i} colSpan={2} className="border border-sky-200 px-3 py-2">
                                {periodosHistorico[i]?.nome || `${i + 1}º período`}{valores[i] ? ` · ${valores[i]}` : ''}
                              </th>
                            ))}
                            <th rowSpan={2} className="border border-sky-200 px-3 py-2">SF</th>
                            <th rowSpan={2} className="border border-sky-200 px-3 py-2">TOTAL</th>
                            <th rowSpan={2} className="border border-sky-200 px-3 py-2">Faltas</th>
                            <th rowSpan={2} className="border border-sky-200 px-3 py-2">Faltas (horas)</th>
                            <th rowSpan={2} className="border border-sky-200 px-3 py-2">Carga HH:MM</th>
                            <th rowSpan={2} className="border border-sky-200 px-3 py-2" />
                          </tr>
                          <tr className="bg-sky-50 text-[#0C326F]">
                            {Array.from({ length: quantidade }, (_, i) => (
                              <React.Fragment key={i}>
                                <th className="border border-sky-200 px-2 py-1">Nota</th>
                                <th className="border border-sky-200 px-2 py-1">Falta</th>
                              </React.Fragment>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {grade.linhas.map((linha, indice) => {
                            const notas = linha.notas.slice(0, quantidade)
                              .map((v) => v === '' ? null : Number(v.replace(',', '.')));
                            const total = notas.every((v) => v !== null)
                              ? notas.reduce((soma, v) => soma + (v || 0), 0) : null;
                            const faltas = linha.faltasPeriodos.slice(0, quantidade)
                              .reduce((soma, v) => soma + (Number(v) || 0), 0);
                            const minimo = Number(lancamento.minimoPromocao) || 60;
                            const sf = total === null ? 'INC' : total >= minimo ? 'AP' : 'RP';
                            return (
                              <tr key={`${linha.disciplina}-${indice}`} className="bg-white">
                                <td className="sticky left-0 grade-col-componente border border-slate-200 bg-white px-2 py-2">
                                  <input data-grade-historico type="text" value={linha.disciplina}
                                    aria-label="Componente curricular"
                                    className="grade-input-componente h-10 w-48 rounded-lg border border-transparent px-2 text-sm font-black text-slate-900 outline-none focus:border-[#0C326F]"
                                    onChange={(e) => mudarLinhaGradeHistorico(
                                      etapaGradeAtual, indice, 'disciplina', e.target.value)} />
                                </td>
                                {Array.from({ length: quantidade }, (_, periodo) => (
                                  <React.Fragment key={periodo}>
                                    <td className="border border-slate-200 px-2 py-2 text-center">
                                      <input data-grade-historico type="text" inputMode="decimal"
                                        value={linha.notas[periodo] ?? ''} placeholder="-"
                                        aria-label={`Nota ${linha.disciplina} período ${periodo + 1}`}
                                        className={`${campoGrade} ${notas[periodo] !== null && valores[periodo]
                                          && (notas[periodo] || 0) < valores[periodo] * 0.6
                                          ? 'text-red-600' : ''}`}
                                        onChange={(e) => mudarLinhaGradeHistorico(
                                          etapaGradeAtual, indice, 'nota', e.target.value, periodo)} />
                                    </td>
                                    <td className="border border-slate-200 px-2 py-2 text-center">
                                      <input data-grade-historico type="number" min={0}
                                        value={linha.faltasPeriodos[periodo] ?? ''} placeholder="-"
                                        aria-label={`Faltas ${linha.disciplina} período ${periodo + 1}`}
                                        className={campoGrade}
                                        onChange={(e) => mudarLinhaGradeHistorico(
                                          etapaGradeAtual, indice, 'falta', e.target.value, periodo)} />
                                    </td>
                                  </React.Fragment>
                                ))}
                                <td className="border border-slate-200 px-2 py-2 text-center">
                                  <span className={`rounded-md px-2 py-1 text-xs font-black ${
                                    sf === 'AP' ? 'bg-green-100 text-green-800'
                                      : sf === 'RP' ? 'bg-red-100 text-red-800'
                                      : 'bg-amber-100 text-amber-800'}`}>{sf}</span>
                                </td>
                                <td className="border border-slate-200 px-2 py-2 text-center font-black">
                                  {total === null ? '-' : total.toLocaleString('pt-BR')}
                                </td>
                                <td className="border border-slate-200 px-2 py-2 text-center font-black">{faltas}</td>
                                <td className="border border-slate-200 px-2 py-2 text-center font-black">
                                  {formatarCargaHorariaHHMM(faltas * 50)}
                                </td>
                                <td className="border border-slate-200 px-2 py-2 text-center font-black">
                                  {cargaDaLinhaHistorico(linha).minutos
                                    ? formatarCargaHorariaHHMM(cargaDaLinhaHistorico(linha).minutos) : '-'}
                                </td>
                                <td className="border border-slate-200 px-2 py-2 text-center">
                                  <button type="button" className="text-xs font-black text-red-700 cursor-pointer"
                                    onClick={() => setGradesHistorico((atual) => ({
                                      ...atual,
                                      [etapaGradeAtual]: {
                                        ...atual[etapaGradeAtual],
                                        linhas: atual[etapaGradeAtual].linhas.filter((_, i) => i !== indice),
                                      },
                                    }))}>Remover</button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <input type="text" placeholder="Novo componente" className={`${campo} max-w-xs`}
                        value={novoComponenteHistorico}
                        onChange={(e) => setNovoComponenteHistorico(e.target.value)} />
                      <button type="button" className={botaoSecundario}
                        onClick={() => {
                          const nome = novoComponenteHistorico.trim().toLocaleUpperCase('pt-BR');
                          if (!nome) return;
                          setGradesHistorico((atual) => ({
                            ...atual,
                            [etapaGradeAtual]: {
                              ...atual[etapaGradeAtual],
                              linhas: [...atual[etapaGradeAtual].linhas, {
                                disciplina: nome, notas: [], faltasPeriodos: [], carga: '', aulasSemana: '',
                              }],
                            },
                          }));
                          setNovoComponenteHistorico('');
                        }}>Adicionar componente</button>
                    </div>
                    </fieldset>
                    <label className="mt-3 block space-y-1 text-sm font-extrabold text-slate-800">
                      Observação de {etapaGradeAtual}
                      <input type="text" className={campo} value={grade.observacao}
                        onChange={(e) => mudarGradeHistorico(etapaGradeAtual, 'observacao', e.target.value)} />
                    </label>
                    <div className="mt-4 flex flex-wrap items-center gap-3">
                      <button type="button" className={botaoPrincipal}
                        disabled={salvandoLancamento}
                        onClick={() => void salvarLancamentoHistorico()}>
                        {salvandoLancamento ? 'Salvando...'
                          : etapasMesmaEscola.size > 1
                            ? `Vincular ${etapasMesmaEscola.size} séries à mesma escola e salvar`
                            : `Salvar ${etapaGradeAtual} no Histórico`}
                      </button>
                      <span className="text-xs font-bold text-slate-500">
                        {etapasMesmaEscola.size
                          ? `Séries marcadas: ${[...etapasMesmaEscola].join(', ')}`
                          : 'Sem série marcada, salva só a grade aberta.'}
                      </span>
                    </div>
                  </section>
                )}
              </>
            );
          })()}

          {pendencias.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm font-bold text-amber-900">
              <p className="mb-1 font-black">Falta completar antes de emitir:</p>
              <ul className="list-inside list-disc space-y-0.5">
                {pendencias.map((pendencia) => <li key={pendencia}>{pendencia}</li>)}
              </ul>
            </div>
          )}
          <details open className={cartao}>
            <summary className="cursor-pointer text-sm font-black uppercase tracking-wide text-[#0C326F]">
              Conferir prévia do Histórico Escolar
            </summary>
            <div className="mt-4">
              {carregandoHistoricos ? (
                <CarregandoPadrao tela="Histórico Escolar" className="my-6" />
              ) : historicoEscolarComCodigo.map((dados) => (
                <PreviaHistoricoEscolar key={`historico-escolar-${dados.alunoId}`} dados={dados} />
              ))}
            </div>
          </details>
          <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-slate-300 bg-white/95 p-3 shadow-md backdrop-blur">
            <span className="text-sm font-black text-slate-800">
              {pendencias.length
                ? `${pendencias.length} pendência(s) para emitir — veja a lista acima.`
                : emitido
                  ? 'Histórico emitido. Abra o visualizador.'
                  : 'Confira a prévia acima e emita o Histórico.'}
            </span>
            <div className="ml-auto flex flex-wrap gap-2">
              <button type="button" className={botaoSecundario} onClick={() => void cancelarHistorico()}>
                Cancelar processo
              </button>
              <button type="button" className={botaoPrincipal}
                disabled={emitindo || (!emitido && (pendencias.length > 0 || totalDocumentos === 0 || carregandoHistoricos))}
                onClick={() => void emitir()}>
                <Stamp className="h-4 w-4" />
                {emitido ? 'Abrir visualizador' : 'Emitir Histórico Escolar'}
              </button>
            </div>
          </div>
        </>
      )}

      {etapa === 'emitir' && turma && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={botaoSecundario} onClick={() => setEtapa('estudantes')}>
              <ArrowLeft className="h-4 w-4" /> Estudantes
            </button>
            <span className="text-sm font-black text-slate-800">
              {alunosSelecionados.length === 1
                ? '1 estudante selecionado'
                : `${alunosSelecionados.length} estudantes, um documento para cada um`}
            </span>
            <div className="ml-auto flex flex-wrap gap-2">
              <button
                type="button"
                className={botaoPrincipal}
                disabled={querHistoricoEscolar || emitindo || (!emitido && (pendencias.length > 0 || totalDocumentos === 0 || carregandoBoletins || carregandoHistoricos || carregandoDadosGerais || carregandoFrequencias))}
                onClick={() => void emitir()}
              >
                <Stamp className="h-4 w-4" />
                {emitido ? 'Abrir visualizador' : 'Emitir documentos'}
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

          <section aria-label="Conferência da emissão" className="rounded-xl border border-slate-300 bg-white px-4 py-3 shadow-2xs">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
              <span className="font-black uppercase tracking-wide text-[#0C326F]">Conferência</span>
              <span className="font-semibold text-slate-700">
                Estudante(s): <strong className="text-slate-900">{alunosSelecionados.length}</strong>
              </span>
              <span className="font-semibold text-slate-700">
                Documento(s): <strong className="text-slate-900">{documentosSelecionados.size}</strong>
              </span>
              <span className={`ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black ${pendencias.length ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-900'}`}>
                {pendencias.length
                  ? <><AlertTriangle className="h-3.5 w-3.5" /> {pendencias.length} pendência(s)</>
                  : <><CheckCircle2 className="h-3.5 w-3.5" /> Pronto para emitir</>}
              </span>
            </div>
            {alunosSelecionados.length > 0 && (
              <p className="mt-2 break-words border-t border-slate-200 pt-2 text-xs font-semibold text-slate-500">
                {alunosSelecionados.map((a) => a.nome).join(' · ')}
              </p>
            )}
          </section>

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
                    className={`group relative space-y-3 overflow-hidden rounded-xl border p-4 shadow-2xs transition ${documento.funcional ? 'cursor-pointer' : 'cursor-not-allowed opacity-70'} ${marcado ? 'border-[#12A437] bg-emerald-50/70 ring-1 ring-[#12A437]/40' : 'border-sky-200 bg-white hover:bg-sky-50/50'}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className={`flex h-12 w-12 items-center justify-center rounded-xl text-white ${marcado ? 'bg-[#12A437]' : 'bg-[#0C326F]'}`}>
                        <Icon className="h-6 w-6" />
                      </div>
                      {documento.funcional ? (
                        <input
                          type="checkbox"
                          className="mt-1 h-6 w-6 shrink-0 cursor-pointer accent-[#12A437]"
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
                      <p className="text-[15px] font-black leading-snug text-slate-900">{documento.titulo}</p>
                      <p className="text-xs font-medium leading-relaxed text-slate-500">{documento.descricao}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          </section>

          {querTransferencia && (
            <section className={cartao}>
              <h2 className="mb-1 flex items-center gap-2 text-sm font-black text-slate-900">
                <FileText className="h-4 w-4 text-[#0C326F]" />
                Dados da transferência
              </h2>
              <p className="mb-4 text-xs font-semibold text-slate-500">
                Vale para o(s) estudante(s) selecionado(s), um documento para cada um.
                Nome do requerente e escola de destino são obrigatórios.
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-sm font-extrabold text-slate-800">
                  Nome do requerente *
                  <input type="text" required aria-required="true" value={camposTransf.requerenteNome}
                    onChange={(e) => mudarCampoTransf('requerenteNome', e.target.value)}
                    placeholder="Nome de quem solicitou a transferência"
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-[#0C326F]" />
                </label>
                <label className="space-y-1 text-sm font-extrabold text-slate-800">
                  Parentesco do requerente
                  <select value={camposTransf.requerenteParentesco}
                    onChange={(e) => mudarCampoTransf('requerenteParentesco', e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-[#0C326F]">
                    <option value="">Selecione</option>
                    <option value="Filiação 1">Filiação 1</option>
                    <option value="Filiação 2">Filiação 2</option>
                    <option value="mãe">mãe</option>
                    <option value="pai">pai</option>
                    <option value="responsável legal">responsável legal</option>
                    <option value="próprio(a) estudante">próprio(a) estudante</option>
                  </select>
                </label>
                <label className="space-y-1 text-sm font-extrabold text-slate-800">
                  Data do pedido
                  <input type="date" value={camposTransf.dataPedido}
                    onChange={(e) => mudarCampoTransf('dataPedido', e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-[#0C326F]" />
                </label>
                <label className="space-y-1 text-sm font-extrabold text-slate-800">
                  Escola de destino *
                  <input type="text" required aria-required="true" value={camposTransf.escolaDestino}
                    onChange={(e) => mudarCampoTransf('escolaDestino', e.target.value)}
                    placeholder="Nome da escola de destino"
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-[#0C326F]" />
                </label>
              </div>
              <fieldset className="mt-4 space-y-2">
                <legend className="text-sm font-extrabold text-slate-800">
                  Situação do(a) estudante na data do pedido
                </legend>
                {([
                  ['cursando', 'Cursando o ano letivo, com frequência registrada'],
                  ['aprovado', 'Aprovado(a), apto(a) a cursar o ano seguinte'],
                  ['reprovado', 'Reprovado(a), devendo cursar novamente'],
                  ['pendente', 'Ano letivo encerrado, resultado final pendente'],
                ] as Array<[SituacaoTransferencia, string]>).map(([valor, rotulo]) => (
                  <label key={valor} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-800">
                    <input type="radio" name="situacao-transferencia" value={valor}
                      checked={camposTransf.situacao === valor}
                      onChange={() => mudarCampoTransf('situacao', valor)}
                      className="h-4 w-4 accent-[#12A437]" />
                    {rotulo}
                  </label>
                ))}
              </fieldset>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {camposTransf.situacao === 'cursando' && (
                  <label className="space-y-1 text-sm font-extrabold text-slate-800">
                    Frequência registrada até
                    <input type="date" value={camposTransf.dataFrequencia}
                      onChange={(e) => mudarCampoTransf('dataFrequencia', e.target.value)}
                      className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-[#0C326F]" />
                  </label>
                )}
                {camposTransf.situacao === 'pendente' && (
                  <label className="space-y-1 text-sm font-extrabold text-slate-800">
                    Resultado pendente de
                    <select value={camposTransf.pendenciaTipo}
                      onChange={(e) => mudarCampoTransf('pendenciaTipo', e.target.value)}
                      className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-[#0C326F]">
                      <option value="">Selecione</option>
                      <option value="conselho de classe">conselho de classe</option>
                      <option value="recuperação">recuperação</option>
                    </select>
                  </label>
                )}
                <label className="space-y-1 text-sm font-extrabold text-slate-800 sm:col-span-2">
                  Documentos que seguem com esta declaração
                  <input type="text" value={camposTransf.documentosAnexos}
                    onChange={(e) => mudarCampoTransf('documentosAnexos', e.target.value)}
                    placeholder="Ex.: ficha individual do ano em curso, com notas e frequência"
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-[#0C326F]" />
                </label>
                <label className="space-y-1 text-sm font-extrabold text-slate-800">
                  Histórico escolar será entregue em
                  <input type="date" value={camposTransf.dataHistorico}
                    onChange={(e) => mudarCampoTransf('dataHistorico', e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-[#0C326F]" />
                </label>
                <label className="space-y-1 text-sm font-extrabold text-slate-800">
                  Conforme
                  <select value={camposTransf.fundamento}
                    onChange={(e) => mudarCampoTransf('fundamento', e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-[#0C326F]">
                    <option value="">Selecione</option>
                    <option value="regimento escolar">regimento escolar</option>
                    <option value="norma do sistema de ensino">norma do sistema de ensino</option>
                  </select>
                </label>
              </div>
            </section>
          )}


          {seletoresAssinatura}
          {querHistoricoEscolar && (
            <section className={cartao}>
              <h2 className="mb-1 flex items-center gap-2 text-sm font-black text-slate-900"><History className="h-4 w-4 text-[#0C326F]" /> Processo do Histórico Escolar</h2>
              <p className="mb-3 text-xs font-semibold text-slate-500">Um estudante e um documento por emissão. Ao iniciar, o estudante fica com o Histórico pendente e abre a tela de preenchimento das informações em branco (avaliações e frequência dos anos anteriores).</p>
              <button type="button" className={botaoPrincipal} disabled={iniciandoHistorico || alunosSelecionados.length !== 1} onClick={() => void iniciarHistorico()}>{iniciandoHistorico ? 'Iniciando...' : processosPendentes.has(alunosSelecionados[0]?.id) ? 'Continuar emissão do Histórico' : 'Iniciar emissão do Histórico'}</button>
              {alunosSelecionados.length !== 1 && <p className="mt-2 text-xs font-bold text-amber-800">Selecione um estudante só para o Histórico Escolar.</p>}
            </section>
          )}
          {pendencias.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm font-bold text-amber-900">
              <p className="mb-1 font-black">Falta completar no cadastro antes de emitir:</p>
              <ul className="list-inside list-disc space-y-0.5">
                {pendencias.map((pendencia) => <li key={pendencia}>{pendencia}</li>)}
              </ul>
            </div>
          )}

          {carregandoBoletins || carregandoHistoricos || carregandoDadosGerais || carregandoFrequencias ? (
            <CarregandoPadrao tela="Documentos" className="my-6" />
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
              {historicosComCodigo.map((dados) => (
                <PreviaHistorico key={`historico-${dados.alunoId}`} dados={dados} />
              ))}
              {!querHistoricoEscolar && historicoEscolarComCodigo.map((dados) => (
                <PreviaHistoricoEscolar key={`historico-escolar-${dados.alunoId}`} dados={dados} />
              ))}
              {transferencias.map((dados) => (
                <PreviaTransferencia key={`transferencia-${dados.alunoId}`} dados={dados} />
              ))}
              {dadosGeraisComCodigo.map((dados) => (
                <PreviaDadosGerais key={`dados-gerais-${dados.alunoId}`} dados={dados} />
              ))}
              {certificados.map((dados) => (
                <PreviaCertificado key={`certificado-${dados.alunoId}`} dados={dados} />
              ))}
              {frequenciasComCodigo.map((dados) => (
                <PreviaFrequencia key={`frequencia-${dados.alunoId}`} dados={dados} />
              ))}
            </div>
          )}

          <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-slate-300 bg-white/95 p-3 shadow-md backdrop-blur">
            <span className="text-sm font-black text-slate-800">
              {pendencias.length
                ? `${pendencias.length} pendência(s) para emitir — veja a lista acima.`
                : emitido
                  ? 'Documento(s) emitido(s). Abra o visualizador ou baixe PDF/DOCX.'
                  : 'Confira a prévia acima e emita.'}
            </span>
            <div className="ml-auto flex flex-wrap gap-2">
              <button
                type="button"
                className={botaoPrincipal}
                disabled={querHistoricoEscolar || emitindo || (!emitido && (pendencias.length > 0 || totalDocumentos === 0 || carregandoBoletins || carregandoHistoricos || carregandoDadosGerais || carregandoFrequencias))}
                onClick={() => void emitir()}
              >
                <Stamp className="h-4 w-4" />
                {emitido ? 'Abrir visualizador' : 'Emitir documentos'}
              </button>
              <button type="button" className={botaoSecundario} disabled={!emitido}
                onClick={() => exportar('pdf')}>
                <FileDown className="h-4 w-4" /> PDF
              </button>
              <button type="button" className={botaoSecundario} disabled={!emitido}
                onClick={() => exportar('docx')}>
                <FileDown className="h-4 w-4" /> DOCX
              </button>
            </div>
          </div>
        </>
      )}
      {acaoManual && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
          role="dialog" aria-modal="true"
          aria-label={acaoManual.status === 'negado' ? 'Negar documento' : 'Cancelar documento'}>
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-sky-200 bg-white p-5 shadow-xl sm:p-6">
            <div className="flex items-start gap-3">
              <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${acaoManual.status === 'negado' ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-700'}`}>
                <XCircle className="h-6 w-6" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-black text-slate-900">
                  {acaoManual.status === 'negado' ? 'Negar documento' : 'Cancelar documento'}
                </h2>
                <p className="mt-1 text-sm font-semibold text-slate-500">
                  {acaoManual.processo.documento} · {acaoManual.processo.estudante}
                </p>
              </div>
              <button type="button" aria-label="Fechar" className="rounded-full p-2 text-slate-500 hover:bg-slate-100 cursor-pointer"
                onClick={() => setAcaoManual(null)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <label className="mt-5 block text-sm font-extrabold text-slate-800">
              Justificativa{acaoManual.status === 'negado' ? ' (obrigatória)' : ' (opcional)'}
              <textarea value={acaoManual.justificativa} rows={4} autoFocus
                onChange={(e) => setAcaoManual({ ...acaoManual, justificativa: e.target.value })}
                placeholder={acaoManual.status === 'negado'
                  ? 'Escreva o motivo da negativa'
                  : 'Escreva o motivo, se quiser'}
                className="mt-2 w-full rounded-xl border border-sky-300 bg-sky-50/40 px-3 py-3 text-base font-semibold text-sky-950 outline-none focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-500/30 sm:text-sm" />
            </label>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" className={botaoSecundario} disabled={salvandoStatus}
                onClick={() => setAcaoManual(null)}>
                Voltar
              </button>
              <button type="button" disabled={salvandoStatus
                || (acaoManual.status === 'negado' && acaoManual.justificativa.trim().length < 3)}
                className={acaoManual.status === 'negado'
                  ? 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-red-700 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50'
                  : botaoPrincipal}
                onClick={() => void confirmarAcaoManual()}>
                {salvandoStatus ? 'Salvando...' : acaoManual.status === 'negado' ? 'Confirmar negativa' : 'Confirmar cancelamento'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
