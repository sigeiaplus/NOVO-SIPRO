import { ordenarAlunos } from './ordenacao';
import { getSupabaseClient, isSupabaseReady } from './supabase';
import { limparMensagemTecnica } from './mensagemLimpa';
import { fetchConsolidacaoAcademica } from './siproGridApi';
import { rotuloDAnoTodo } from './resultadosApi';

// Documentos do Pedagógico. Fluxo: tela 1 turma, tela 2 aluno(s),
// tela 3 emitir. Dados sempre reais do cadastro: escola, turma do
// ano letivo escolhido, aluno enturmado com filiação, situação da
// matrícula/encerramento e diretor com registro. Nada é inventado
// quando falta dado; a tela mostra a pendência e não emite.
// Histórico de emissões: tabela fechada, só pela Edge Function
// admin-documentos, mostrando documento, data e horário. O código
// de autenticidade de cada documento é gerado no servidor e pode
// ser conferido na página pública de validação, que devolve só
// documento, aluno, ano letivo, situação e data/hora.

export const DOCUMENTO_UNIFICADO = 'Declaração de Matrícula e Escolaridade';
export const DOCUMENTO_BOLETIM = 'Boletim Escolar';
export const DOCUMENTO_TRANSFERENCIA = 'Declaração de Transferência';
export const DOCUMENTO_DADOS_GERAIS = 'Dados Gerais';
export const DOCUMENTO_CERTIFICADO = 'Certificado de Conclusão / Diploma';
export const DOCUMENTO_FREQUENCIA = 'Declaração de Frequência';

export interface EscolaDocumento {
  nome: string;
  endereco: string;
  municipio: string;
  uf: string;
  codigoInep: string;
  brasaoA: string; // imagem real cadastrada (data URL) ou vazio
  brasaoB: string;
}

export type SituacaoDeclaracao = 'Cursando' | 'Aprovado/Transferido' | 'Concluinte';

export interface AlunoDocumento {
  id: string;
  nome: string;
  dataNascimento: string; // DD/MM/AAAA ou vazio
  filiacao1: string;
  filiacao2: string;
  situacaoMatricula: string; // situação real da matrícula do ano
  situacaoEncerramento: string; // Aprovado/Reprovado do encerramento, se houver
  idMatricula: string; // matrícula/código real da ficha, ou vazio
}

export interface TurmaDocumento {
  id: string;
  nome: string;
  nomeSimples: string;
  etapa: string; // etapa agregada/nivel, ex.: Ensino Fundamental
  anoSerie: string; // ex.: 8º ano
  turno: string;
}

export interface OpcaoAssinaturaDocumento {
  nome: string; registro: string; formacao: string; formacaoTipo: string;
}
export interface DiretorDocumento {
  nome: string;
  registro: string;
  gestores: number; // quantos gestores/diretores ativos existem
  // Mais de um diretor/secretário ativo: a secretaria seleciona quem
  // assina, em vez de travar a emissão.
  opcoes?: OpcaoAssinaturaDocumento[];
}
const opcoesAssinatura = (valor: unknown): OpcaoAssinaturaDocumento[] =>
  (Array.isArray(valor) ? valor : []).map((o: any) => ({
    nome: texto(o?.nome), registro: texto(o?.registro),
    formacao: texto(o?.formacao), formacaoTipo: texto(o?.formacaoTipo),
  })).filter((o) => o.nome);

export interface EmissaoDocumento {
  documento: string;
  emitidoEm: string;
}

export type StatusDocumento =
  | 'pendente_inicio' | 'em_andamento' | 'concluido'
  | 'cancelado' | 'aprovado' | 'negado';

export interface ProcessoDocumento {
  id: string;
  alunoId: string;
  estudante: string;
  matricula: string;
  turmaId: string;
  turma: string;
  turmaNome: string;
  anoSerie: string;
  turno: string;
  situacao: string;
  documento: string;
  status: StatusDocumento;
  origem: 'secretaria' | 'sialuno' | 'outros';
  justificativa: string;
  anoLetivo: number;
  criadoEm: string;
  atualizadoEm: string;
  concluidoEm: string;
}

export interface DeclaracaoDados {
  escola: EscolaDocumento;
  alunoId: string;
  alunoNome: string;
  alunoNascimento: string;
  filiacao1: string;
  filiacao2: string;
  situacao: SituacaoDeclaracao;
  textoSituacao: string;
  anoLetivo: number;
  dataEmissao: string; // DD/MM/AAAA
  diretorNome: string;
  diretorRegistro: string;
  codigoVerificacao: string; // gerado pelo servidor ao emitir
  urlValidacao: string;
}

const texto = (v: unknown) => String(v ?? '').trim();

/**
 * ID de matrícula que pode sair no documento: código curto real da
 * ficha. JSON da matrícula (etapaModalidade, turmaId etc.) e UUID
 * técnico nunca viram ID; sem código real, fica vazio e a tela
 * mostra "Não informado".
 */
export function idMatriculaDocumento(valor: unknown): string {
  let candidato: unknown = valor;
  if (candidato && typeof candidato === 'object') {
    const obj = candidato as Record<string, unknown>;
    candidato = obj.idMatricula ?? obj.codigoMatricula ?? obj.matriculaCodigo
      ?? obj.numeroMatricula ?? obj.codigo_simade ?? obj.codigoSimade ?? obj.simade;
  }
  const limpo = texto(candidato);
  if (!limpo || limpo.length > 40) return '';
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(limpo)) return '';
  if (/[{}\[\]"]/.test(limpo)) return '';
  if (/etapaModalidade|anoSeriePretendida|turmaId|turnoPreferencial/i.test(limpo)) return '';
  return limpo;
}

export function dataBr(iso?: string | null): string {
  const bruto = texto(iso);
  if (!bruto) return '';
  const m = bruto.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(bruto)) return bruto;
  return '';
}

export function hojeBr(): string {
  const agora = new Date();
  const dd = String(agora.getDate()).padStart(2, '0');
  const mm = String(agora.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${agora.getFullYear()}`;
}

const MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho',
  'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

export function dataExtenso(br: string): string {
  const m = br.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return br;
  return `${Number(m[1])} de ${MESES[Number(m[2]) - 1]} de ${m[3]}`;
}

export async function fetchEscolaDocumento(escolaId: string) {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { data: null as EscolaDocumento | null, error: 'Sistema indisponível no momento. Tente novamente.' };
  }
  const { data, error } = await client
    .from('escolas')
    .select('nome,endereco,numero,bairro,municipio,uf,cep,codigo_inep,brasao_a,brasao_b')
    .eq('id', escolaId)
    .maybeSingle();
  if (error || !data) {
    return { data: null, error: 'Erro ao carregar os dados da escola. Tente novamente.' };
  }
  const linha = [texto(data.endereco), texto(data.numero)].filter(Boolean).join(', ');
  const endereco = [linha, texto(data.bairro), texto(data.cep) ? `CEP ${texto(data.cep)}` : '']
    .filter(Boolean).join(' - ');
  return {
    data: {
      nome: texto(data.nome),
      endereco,
      municipio: texto(data.municipio),
      uf: texto(data.uf),
      codigoInep: texto(data.codigo_inep),
      brasaoA: texto((data as any).brasao_a),
      brasaoB: texto((data as any).brasao_b),
    } as EscolaDocumento,
    error: null,
  };
}

async function chamarFuncao(body: Record<string, unknown>) {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { data: null as any, error: 'Sistema indisponível no momento. Tente novamente.' };
  }
  const { data, error } = await client.functions.invoke('admin-documentos', { body });
  if (error) {
    let msg = String((error as any)?.message || '');
    try {
      const corpo = await (error as any)?.context?.json?.();
      if (corpo?.erro) msg = String(corpo.erro);
    } catch {}
    return { data: null, error: limparMensagemTecnica(msg) || 'Erro ao comunicar com o servidor. Tente novamente.' };
  }
  if (data?.erro) return { data: null, error: String(data.erro) };
  return { data, error: null };
}

export async function fetchHistoricoEmissoes(escolaId: string) {
  const { data, error } = await chamarFuncao({ acao: 'listar_historico', escolaId });
  return { data: (data?.emissoes ?? []) as EmissaoDocumento[], error };
}

export async function fetchProcessosDocumentos(escolaId: string, anoLetivo?: number) {
  const { data, error } = await chamarFuncao({
    acao: 'listar_processos_documentos', escolaId, anoLetivo,
  });
  return { data: (data?.processos ?? []) as ProcessoDocumento[], error };
}

export async function iniciarProcessosDocumentos(
  escolaId: string,
  anoLetivo: number,
  itens: Array<{ alunoId: string; turmaId?: string; documento: string }>,
) {
  const { data, error } = await chamarFuncao({
    acao: 'iniciar_processos_documentos', escolaId, anoLetivo, itens,
  });
  return { data, error };
}

export async function atualizarStatusDocumento(
  escolaId: string,
  processoId: string,
  status: 'cancelado' | 'negado' | 'aprovado',
  justificativa = '',
) {
  const { data, error } = await chamarFuncao({
    acao: 'atualizar_status_documento', escolaId, processoId, status, justificativa,
  });
  return { data, error };
}

/**
 * Dados reais da emissão, conferidos no servidor: turma, alunos com
 * filiação e situação da matrícula/encerramento, e diretor único.
 */
export async function fetchDadosEmissao(escolaId: string, turmaId: string, anoLetivo: number) {
  const { data, error } = await chamarFuncao({
    acao: 'dados_emissao', escolaId, turmaId, anoLetivo,
  });
  if (error || !data) {
    return {
      data: null as {
        turma: TurmaDocumento; alunos: AlunoDocumento[]; diretor: DiretorDocumento;
        decisoesReclassificacao: DecisaoReclassificacaoDocumento[];
        anoLetivoSituacao: string;
      } | null,
      error: error || 'Erro ao carregar os dados da emissão. Tente novamente.',
    };
  }
  const turmaBruta = data.turma ?? {};
  const turma: TurmaDocumento = {
    id: texto(turmaBruta.id),
    nome: texto(turmaBruta.nome),
    nomeSimples: texto(turmaBruta.nomeSimples),
    etapa: tituloEtapa(texto(turmaBruta.etapaAgregada)),
    anoSerie: normalizarAnoSerie(texto(turmaBruta.anoSerie), texto(turmaBruta.nome)),
    turno: texto(turmaBruta.turno),
  };
  const alunos: AlunoDocumento[] = ordenarAlunos((data.alunos ?? []).map((a: any) => ({
    id: String(a.id),
    nome: texto(a.nome),
    dataNascimento: dataBr(a.dataNascimento),
    filiacao1: texto(a.filiacao1),
    filiacao2: texto(a.filiacao2),
    situacaoMatricula: texto(a.situacaoMatricula),
    situacaoEncerramento: texto(a.situacaoEncerramento),
    idMatricula: idMatriculaDocumento(a.idMatricula),
  })));
  const diretor: DiretorDocumento = {
    nome: texto(data.diretor?.nome),
    registro: texto(data.diretor?.registro),
    gestores: Number(data.diretor?.gestores) || 0,
    opcoes: opcoesAssinatura(data.diretor?.opcoes),
  };
  const decisoesReclassificacao: DecisaoReclassificacaoDocumento[] =
    (data.decisoesReclassificacao ?? []).map((d: any) => ({
      alunoId: String(d.alunoId),
      turmaDisciplinaId: texto(d.disciplina),
      decisao: texto(d.decisao),
    }));
  return {
    data: {
      turma, alunos, diretor, decisoesReclassificacao,
      anoLetivoSituacao: texto(data.anoLetivoSituacao),
    },
    error: null,
  };
}

/**
 * Registra a emissão no servidor e recebe o código de
 * autenticidade de cada documento, na mesma ordem dos itens.
 */
export async function iniciarProcessoHistorico(escolaId: string, alunoId: string, anoLetivo: number) {
  const { data, error } = await chamarFuncao({ acao: 'iniciar_historico', escolaId, alunoId, anoLetivo });
  return { data, error };
}
export async function cancelarProcessoHistorico(escolaId: string, alunoId: string, anoLetivo: number) {
  const { data, error } = await chamarFuncao({ acao: 'cancelar_historico', escolaId, alunoId, anoLetivo });
  return { data, error };
}
export async function fetchProcessosHistoricoPendentes(escolaId: string, anoLetivo: number) {
  const { data, error } = await chamarFuncao({ acao: 'listar_processos_historico', escolaId, anoLetivo });
  return { data: (data?.alunoIds ?? []) as string[], error };
}
export async function registrarEmissoes(
  escolaId: string,
  anoLetivo: number,
  itens: Array<{ alunoId: string; documento: string; situacao: string }>,
  turmaId?: string,
) {
  const { data, error } = await chamarFuncao({
    acao: 'registrar_emissao', escolaId, anoLetivo, itens, turmaId,
  });
  return { codigos: (data?.codigos ?? []) as string[], error };
}

// Brasão A/B entra no cadastro ao criar a escola (fluxo futuro).
// Aqui ele é só leitura e opcional: sem brasão, o documento emite
// sem imagem e sem pendência; com brasão cadastrado, sai nos lados.

export interface ResultadoValidacao {
  valido: boolean;
  documento: string;
  aluno: string;
  anoLetivo: number | null;
  situacao: string;
  emitidoEm: string;
}

/**
 * Validação pública só pelo código, sem login: documento, aluno,
 * ano letivo, situação e data/hora da emissão. Nada além disso.
 */
export async function validarCodigoDocumento(codigo: string) {
  const { data, error } = await chamarFuncao({ acao: 'validar_publico', codigo });
  if (error || !data) {
    return {
      data: null as ResultadoValidacao | null,
      error: error || 'Código não encontrado.',
    };
  }
  return {
    data: {
      valido: Boolean(data.valido),
      documento: texto(data.documento),
      aluno: texto(data.aluno),
      anoLetivo: Number(data.anoLetivo) || null,
      situacao: texto(data.situacao),
      emitidoEm: texto(data.emitidoEm),
    } as ResultadoValidacao,
    error: null,
  };
}

// ------------------------------------------------------------------
// Situação do aluno e texto automático da declaração unificada.
// ------------------------------------------------------------------

const tituloEtapa = (etapa: string): string => {
  const limpa = etapa.trim();
  if (!limpa) return '';
  if (limpa !== limpa.toUpperCase()) return limpa;
  return limpa.toLocaleLowerCase('pt-BR')
    .replace(/(^|\s)(\S)/g, (_m, espaco, letra) => espaco + letra.toUpperCase());
};

/**
 * Ano/série como sai no documento, ex.: "8º ano". Vem do cadastro da
 * turma; quando o campo está vazio, lê do nome oficial da turma
 * (ex.: "8 ANO EF AF REG 2"). Sem nenhum dos dois, fica vazio e a
 * tela mostra pendência, sem inventar.
 */
export function normalizarAnoSerie(bruto: string, nomeTurma = ''): string {
  const limpo = bruto.trim();
  const numero = limpo.match(/^(\d+)\s*[ºª]?\s*(ano|série|serie)?$/i);
  if (numero) {
    const tipo = /s[ée]rie/i.test(numero[2] ?? '') ? 'série' : 'ano';
    const ordinal = tipo === 'série' ? 'ª' : 'º';
    return `${numero[1]}${ordinal} ${tipo}`;
  }
  if (limpo) return tituloEtapa(limpo);
  const doNome = nomeTurma.trim().match(/^(\d+)\s*[ºª]?\s*(ano|s[ée]rie)\b/i);
  if (doNome) {
    const tipo = /s[ée]rie/i.test(doNome[2]) ? 'série' : 'ano';
    const ordinal = tipo === 'série' ? 'ª' : 'º';
    return `${doNome[1]}${ordinal} ${tipo}`;
  }
  return '';
}

const numeroAnoSerie = (anoSerie: string): number => {
  const m = anoSerie.match(/^(\d+)/);
  return m ? Number(m[1]) : 0;
};

/** Último ano/série da etapa: 9º ano do EF, 3ª/4ª série do EM. */
const ehUltimoDaEtapa = (anoSerie: string, etapa: string): boolean => {
  const numero = numeroAnoSerie(anoSerie);
  if (/fundamental/i.test(etapa)) return numero >= 9;
  if (/m[ée]dio/i.test(etapa)) return numero >= 3;
  return false;
};

const proximaSerie = (anoSerie: string): string => {
  const numero = numeroAnoSerie(anoSerie);
  if (!numero) return '';
  return /s[ée]rie/i.test(anoSerie) ? `${numero + 1}ª série` : `${numero + 1}º ano`;
};

export interface SituacaoResolvida {
  situacao: SituacaoDeclaracao | '';
  textoSituacao: string;
  pendencia: string;
}

/**
 * Decide o caso da declaração pela situação real: matrícula do ano
 * e encerramento. Reprovado, cancelada, abandono e afins não têm
 * texto nesta declaração: vira pendência, sem forçar o documento.
 */
export function resolverSituacaoDeclaracao(
  aluno: AlunoDocumento,
  turma: TurmaDocumento,
  anoLetivo: number,
): SituacaoResolvida {
  const matricula = aluno.situacaoMatricula;
  const encerramento = aluno.situacaoEncerramento;
  const aprovado = /aprovado/i.test(encerramento);
  const reprovado = /reprovado/i.test(encerramento);
  const serie = turma.anoSerie;
  const etapa = turma.etapa;

  if (aprovado) {
    if (ehUltimoDaEtapa(serie, etapa)) {
      return {
        situacao: 'Concluinte',
        textoSituacao: `concluiu com aproveitamento o ${serie}, encerrando a etapa `
          + `do ${etapa}, no ano letivo de ${anoLetivo}, nesta instituição de ensino, `
          + 'encontrando-se o respectivo certificado/histórico em fase de expedição.',
        pendencia: '',
      };
    }
    const proxima = proximaSerie(serie);
    if (!proxima) {
      return {
        situacao: '', textoSituacao: '',
        pendencia: `próxima série de ${aluno.nome} (ano/série da turma não identificado)`,
      };
    }
    return {
      situacao: 'Aprovado/Transferido',
      textoSituacao: `cursou e foi aprovado(a) no ${serie} do ${etapa}, `
        + `no ano letivo de ${anoLetivo}, nesta instituição de ensino, `
        + `estando apto(a) a prosseguir seus estudos no(a) ${proxima}.`,
      pendencia: '',
    };
  }
  if (reprovado) {
    return {
      situacao: '', textoSituacao: '',
      pendencia: `situação de ${aluno.nome}: reprovado(a), esta declaração não se aplica`,
    };
  }
  if (/^ativa$/i.test(matricula)) {
    return {
      situacao: 'Cursando',
      textoSituacao: `encontra-se regularmente matriculado(a) e frequentando o ${serie} `
        + `do ${etapa}, turma ${turma.nomeSimples || turma.nome}, no turno ${turma.turno}, `
        + `durante o ano letivo de ${anoLetivo}, nesta instituição de ensino.`,
      pendencia: '',
    };
  }
  if (/transferida/i.test(matricula)) {
    return {
      situacao: '', textoSituacao: '',
      pendencia: `situação de ${aluno.nome}: transferido(a) sem aprovação registrada no ano`,
    };
  }
  if (!matricula && !encerramento) {
    return {
      situacao: '', textoSituacao: '',
      pendencia: `matrícula de ${aluno.nome} no ano letivo de ${anoLetivo} não encontrada`,
    };
  }
  return {
    situacao: '', textoSituacao: '',
    pendencia: `situação de ${aluno.nome} (${matricula || encerramento}), esta declaração não se aplica`,
  };
}

// ------------------------------------------------------------------
// Modelo único do documento: prévia, PDF e DOCX saem do mesmo texto,
// para a exportação preservar a aparência da pré-visualização.
// ------------------------------------------------------------------

export interface BlocoDocumento {
  tipo: 'cabecalho-nome' | 'cabecalho-linha' | 'titulo' | 'secao' | 'campo' | 'paragrafo' | 'data'
    | 'assinatura' | 'cargo' | 'autenticidade';
  texto: string;
}

export function blocosDeclaracao(d: DeclaracaoDados): BlocoDocumento[] {
  const blocos: BlocoDocumento[] = [];
  if (d.escola.nome) blocos.push({ tipo: 'cabecalho-nome', texto: d.escola.nome });
  if (d.escola.endereco) blocos.push({ tipo: 'cabecalho-linha', texto: d.escola.endereco });
  const municipioUf = [d.escola.municipio, d.escola.uf].filter(Boolean).join(' - ');
  if (municipioUf) blocos.push({ tipo: 'cabecalho-linha', texto: municipioUf });
  if (d.escola.codigoInep) {
    blocos.push({ tipo: 'cabecalho-linha', texto: `Código INEP: ${d.escola.codigoInep}` });
  }
  blocos.push({ tipo: 'titulo', texto: 'DECLARAÇÃO DE MATRÍCULA E ESCOLARIDADE' });
  const filiacao = d.filiacao2
    ? `filho(a) de ${d.filiacao1} e ${d.filiacao2}`
    : `filho(a) de ${d.filiacao1}`;
  blocos.push({
    tipo: 'paragrafo',
    texto: `Declaramos, para os devidos fins, que o(a) estudante ${d.alunoNome}, `
      + `nascido(a) em ${d.alunoNascimento}, ${filiacao}, ${d.textoSituacao}`,
  });
  blocos.push({
    tipo: 'paragrafo',
    texto: 'Por ser verdade, firmamos a presente declaração.',
  });
  const local = municipioUf ? `${municipioUf}, ` : '';
  blocos.push({ tipo: 'data', texto: `${local}${dataExtenso(d.dataEmissao)}.` });
  blocos.push({ tipo: 'assinatura', texto: d.diretorNome });
  blocos.push({
    tipo: 'cargo',
    texto: `Diretor(a) Escolar – Reg. nº ${d.diretorRegistro}`,
  });
  blocos.push({
    tipo: 'autenticidade',
    texto: d.codigoVerificacao
      ? `Autenticidade: ${d.codigoVerificacao} | ${d.urlValidacao}`
      : 'Autenticidade: código gerado ao emitir o documento.',
  });
  return blocos;
}

const escaparXml = (s: string) => s
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

// ---------------- PDF (gerado no aparelho, sem biblioteca) ----------------

const winAnsi = (s: string): number[] => {
  const bytes: number[] = [];
  for (const ch of s) {
    const code = ch.codePointAt(0) ?? 63;
    if (code < 256) bytes.push(code);
    else if (ch === '–' || ch === '—') bytes.push(45);
    else if (ch === '“' || ch === '”') bytes.push(34);
    else if (ch === '‘' || ch === '’') bytes.push(39);
    else bytes.push(63);
  }
  return bytes;
};

const larguraTexto = (s: string, tamanho: number, negrito: boolean) =>
  s.length * tamanho * (negrito ? 0.56 : 0.5);

function quebrarLinhas(textoParagrafo: string, tamanho: number, larguraMax: number): string[] {
  const palavras = textoParagrafo.split(/\s+/).filter(Boolean);
  const linhas: string[] = [];
  let atual = '';
  for (const palavra of palavras) {
    const tentativa = atual ? `${atual} ${palavra}` : palavra;
    if (larguraTexto(tentativa, tamanho, false) > larguraMax && atual) {
      linhas.push(atual);
      atual = palavra;
    } else {
      atual = tentativa;
    }
  }
  if (atual) linhas.push(atual);
  return linhas;
}

function gerarPdfBlocos(documentos: BlocoDocumento[][]): Blob {
  const LARGURA = 595.28; // A4
  const ALTURA = 841.89;
  const MARGEM = 70;
  const util = LARGURA - MARGEM * 2;
  const paginas: string[] = [];

  for (const blocos of documentos) {
    let comandos: string[] = [];
    let y = ALTURA - 72;
    // Faixa da identidade da instituição: azul com filete verde.
    const faixa = () => {
      comandos.push('0.047 0.196 0.435 rg');
      comandos.push(`0 ${ALTURA - 14} ${LARGURA} 14 re f`);
      comandos.push('0.071 0.643 0.216 rg');
      comandos.push(`0 ${ALTURA - 18} ${LARGURA} 4 re f`);
    };
    faixa();
    // Documento longo (Dados Gerais) continua na página seguinte,
    // sem cortar campo nem assinatura.
    const novaPagina = () => {
      paginas.push(comandos.join('\n'));
      comandos = [];
      faixa();
      y = ALTURA - 72;
    };
    const escrever = (
      textoLinha: string, tamanho: number, negrito: boolean,
      alinhamento: 'centro' | 'esquerda' | 'direita', espacoDepois: number,
    ) => {
      const fonte = negrito ? '/F2' : '/F1';
      const largura = larguraTexto(textoLinha, tamanho, negrito);
      const x = alinhamento === 'centro'
        ? (LARGURA - largura) / 2
        : alinhamento === 'direita' ? LARGURA - MARGEM - largura : MARGEM;
      const escapado = winAnsi(textoLinha)
        .map((b) => (b === 40 || b === 41 || b === 92 ? `\\${String.fromCharCode(b)}` : String.fromCharCode(b)))
        .join('');
      comandos.push(`BT ${fonte} ${tamanho} Tf 0.08 0.1 0.16 rg ${x.toFixed(1)} ${y.toFixed(1)} Td (${escapado}) Tj ET`);
      y -= espacoDepois;
    };

    for (const bloco of blocos) {
      if ((bloco.tipo === 'secao' || bloco.tipo === 'campo' || bloco.tipo === 'paragrafo') && y < 110) {
        novaPagina();
      }
      if (bloco.tipo === 'data' && y < 250) novaPagina();
      if (bloco.tipo === 'cabecalho-nome') {
        for (const linha of quebrarLinhas(bloco.texto, 15, util)) escrever(linha, 15, true, 'centro', 20);
      } else if (bloco.tipo === 'cabecalho-linha') {
        for (const linha of quebrarLinhas(bloco.texto, 10.5, util)) escrever(linha, 10.5, false, 'centro', 15);
      } else if (bloco.tipo === 'titulo') {
        y -= 42;
        escrever(bloco.texto, 16, true, 'centro', 44);
      } else if (bloco.tipo === 'secao') {
        y -= 18;
        escrever(bloco.texto, 13, true, 'esquerda', 24);
      } else if (bloco.tipo === 'campo') {
        for (const linha of quebrarLinhas(bloco.texto, 11.5, util)) escrever(linha, 11.5, false, 'esquerda', 17);
        y -= 3;
      } else if (bloco.tipo === 'paragrafo') {
        for (const linha of quebrarLinhas(bloco.texto, 12.5, util)) escrever(linha, 12.5, false, 'esquerda', 21);
        y -= 14;
      } else if (bloco.tipo === 'data') {
        y -= 26;
        escrever(bloco.texto, 12.5, false, 'direita', 74);
      } else if (bloco.tipo === 'assinatura') {
        const larguraLinha = 260;
        const x = (LARGURA - larguraLinha) / 2;
        comandos.push(`0.08 0.1 0.16 RG 0.8 w ${x.toFixed(1)} ${(y + 16).toFixed(1)} m ${(x + larguraLinha).toFixed(1)} ${(y + 16).toFixed(1)} l S`);
        if (bloco.texto) escrever(bloco.texto, 12, true, 'centro', 17);
        else y -= 17;
      } else if (bloco.tipo === 'cargo') {
        escrever(bloco.texto, 11, false, 'centro', 16);
      } else if (bloco.tipo === 'autenticidade') {
        y -= 30;
        for (const linha of quebrarLinhas(bloco.texto, 9.5, util)) {
          escrever(linha, 9.5, false, 'centro', 13);
        }
      }
    }
    paginas.push(comandos.join('\n'));
  }

  const objetos: string[] = [];
  const adicionar = (conteudo: string) => { objetos.push(conteudo); return objetos.length; };
  const fonteNormal = adicionar('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>');
  const fonteNegrito = adicionar('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>');
  const idsPaginas: number[] = [];
  for (const conteudo of paginas) {
    const bytes = winAnsi(conteudo);
    const fluxo = bytes.map((b) => String.fromCharCode(b)).join('');
    const idConteudo = adicionar(`<< /Length ${bytes.length} >>\nstream\n${fluxo}\nendstream`);
    idsPaginas.push(adicionar(
      `<< /Type /Page /Parent PAGINAS 0 R /MediaBox [0 0 ${LARGURA} ${ALTURA}] `
      + `/Resources << /Font << /F1 ${fonteNormal} 0 R /F2 ${fonteNegrito} 0 R >> >> `
      + `/Contents ${idConteudo} 0 R >>`,
    ));
  }
  const idPaginas = adicionar(
    `<< /Type /Pages /Kids [${idsPaginas.map((id) => `${id} 0 R`).join(' ')}] /Count ${idsPaginas.length} >>`,
  );
  const idCatalogo = adicionar(`<< /Type /Catalog /Pages ${idPaginas} 0 R >>`);

  let pdf = '%PDF-1.4\n';
  const deslocamentos: number[] = [];
  objetos.forEach((objeto, indice) => {
    deslocamentos.push(winAnsi(pdf).length);
    pdf += `${indice + 1} 0 obj\n${objeto.replace('PAGINAS', String(idPaginas))}\nendobj\n`;
  });
  const inicioXref = winAnsi(pdf).length;
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  for (const deslocamento of deslocamentos) {
    pdf += `${String(deslocamento).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root ${idCatalogo} 0 R >>\nstartxref\n${inicioXref}\n%%EOF`;
  return new Blob([new Uint8Array(winAnsi(pdf))], { type: 'application/pdf' });
}

// ---------------- DOCX (gerado no aparelho, sem biblioteca) ----------------

const TABELA_CRC = (() => {
  const tabela = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tabela[n] = c >>> 0;
  }
  return tabela;
})();

const crc32 = (bytes: Uint8Array) => {
  let crc = 0xffffffff;
  for (const b of bytes) crc = TABELA_CRC[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};

function zipArmazenado(arquivos: Array<{ nome: string; conteudo: string | Uint8Array }>): Blob {
  const codificador = new TextEncoder();
  const partes: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let deslocamento = 0;
  for (const arquivo of arquivos) {
    const nomeBytes = codificador.encode(arquivo.nome);
    const dados = typeof arquivo.conteudo === 'string'
      ? codificador.encode(arquivo.conteudo) : arquivo.conteudo;
    const crc = crc32(dados);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8
    local.setUint32(14, crc, true);
    local.setUint32(18, dados.length, true);
    local.setUint32(22, dados.length, true);
    local.setUint16(26, nomeBytes.length, true);
    partes.push(new Uint8Array(local.buffer), nomeBytes, dados);

    const registro = new DataView(new ArrayBuffer(46));
    registro.setUint32(0, 0x02014b50, true);
    registro.setUint16(4, 20, true);
    registro.setUint16(6, 20, true);
    registro.setUint16(8, 0x0800, true);
    registro.setUint32(16, crc, true);
    registro.setUint32(20, dados.length, true);
    registro.setUint32(24, dados.length, true);
    registro.setUint16(28, nomeBytes.length, true);
    registro.setUint32(42, deslocamento, true);
    central.push(new Uint8Array(registro.buffer), nomeBytes);
    deslocamento += 30 + nomeBytes.length + dados.length;
  }
  const tamanhoCentral = central.reduce((soma, p) => soma + p.length, 0);
  const fim = new DataView(new ArrayBuffer(22));
  fim.setUint32(0, 0x06054b50, true);
  fim.setUint16(8, arquivos.length, true);
  fim.setUint16(10, arquivos.length, true);
  fim.setUint32(12, tamanhoCentral, true);
  fim.setUint32(16, deslocamento, true);
  return new Blob(
    [...partes, ...central, new Uint8Array(fim.buffer)] as BlobPart[],
    { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  );
}

function gerarDocxBlocos(documentos: BlocoDocumento[][]): Blob {
  const paragrafo = (
    textoParagrafo: string,
    opcoes: { tamanho: number; negrito?: boolean; alinhamento?: string; antes?: number; depois?: number },
  ) => {
    const alinhamento = opcoes.alinhamento ?? 'center';
    return '<w:p><w:pPr>'
      + `<w:jc w:val="${alinhamento}"/>`
      + `<w:spacing w:before="${opcoes.antes ?? 0}" w:after="${opcoes.depois ?? 120}" w:line="360" w:lineRule="auto"/>`
      + '</w:pPr><w:r><w:rPr>'
      + '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/>'
      + (opcoes.negrito ? '<w:b/>' : '')
      + `<w:sz w:val="${opcoes.tamanho * 2}"/>`
      + '</w:rPr>'
      + `<w:t xml:space="preserve">${escaparXml(textoParagrafo)}</w:t>`
      + '</w:r></w:p>';
  };

  const corpo: string[] = [];
  documentos.forEach((blocos, indice) => {
    if (indice > 0) corpo.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
    for (const bloco of blocos) {
      if (bloco.tipo === 'cabecalho-nome') corpo.push(paragrafo(bloco.texto, { tamanho: 15, negrito: true, depois: 60 }));
      else if (bloco.tipo === 'cabecalho-linha') corpo.push(paragrafo(bloco.texto, { tamanho: 11, depois: 40 }));
      else if (bloco.tipo === 'titulo') corpo.push(paragrafo(bloco.texto, { tamanho: 16, negrito: true, antes: 720, depois: 560 }));
      else if (bloco.tipo === 'secao') corpo.push(paragrafo(bloco.texto, { tamanho: 13, negrito: true, alinhamento: 'left', antes: 360, depois: 160 }));
      else if (bloco.tipo === 'campo') corpo.push(paragrafo(bloco.texto, { tamanho: 12, alinhamento: 'left', depois: 80 }));
      else if (bloco.tipo === 'paragrafo') corpo.push(paragrafo(bloco.texto, { tamanho: 13, alinhamento: 'both', depois: 240 }));
      else if (bloco.tipo === 'data') corpo.push(paragrafo(bloco.texto, { tamanho: 13, alinhamento: 'right', antes: 480, depois: 1440 }));
      else if (bloco.tipo === 'assinatura') {
        corpo.push(paragrafo('________________________________________', { tamanho: 12, depois: 80 }));
        if (bloco.texto) corpo.push(paragrafo(bloco.texto, { tamanho: 12, negrito: true, depois: 40 }));
      } else if (bloco.tipo === 'cargo') corpo.push(paragrafo(bloco.texto, { tamanho: 11, depois: 40 }));
      else if (bloco.tipo === 'autenticidade') corpo.push(paragrafo(bloco.texto, { tamanho: 9, antes: 720, depois: 40 }));
    }
  });

  const documentoXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
    + corpo.join('')
    + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>'
    + '<w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417"/></w:sectPr>'
    + '</w:body></w:document>';
  const tiposXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    + '<Default Extension="xml" ContentType="application/xml"/>'
    + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
    + '</Types>';
  const relsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
    + '</Relationships>';
  return zipArmazenado([
    { nome: '[Content_Types].xml', conteudo: tiposXml },
    { nome: '_rels/.rels', conteudo: relsXml },
    { nome: 'word/document.xml', conteudo: documentoXml },
  ]);
}

// ------------------------------------------------------------------
// Boletim Escolar: identificação da escola no mesmo estilo da
// declaração (nome, INEP, endereço, ano letivo, brasão A e B nos
// lados do cabeçalho) e identificação do aluno. Tabela nos períodos
// reais configurados, disciplinas do Programa sem duplicar, N/F/
// %Freq por período, recuperação final só com a nota e
// Avaliação/Situação com Total (maior entre soma e recuperação),
// faltas totais, %Freq e situação AP/RC/RF/RP em texto e cor. Nota oficial
// de notas_confirmadas via consolidação; período sem nota é INC,
// nunca zero inventado.
// ------------------------------------------------------------------

export interface DecisaoReclassificacaoDocumento {
  alunoId: string;
  turmaDisciplinaId: string;
  decisao: string; // APROVADO | REPROVADO | NAO REALIZADA | OUTROS
}

export interface CelulaBoletim {
  nota: number | null;
  faltas: number | null;
  frequencia: number | null;
}

export interface LinhaBoletim {
  disciplina: string;
  cargaHoraria: number | null; // aulas dadas do ano no componente
  cargaHorariaMinutos?: number | null; // aulas dadas x minutos por aula da turma
  celulas: CelulaBoletim[];
  total: number | null; // maior entre soma dos períodos e recuperação final
  faltasTotal: number | null;
  frequenciaTotal: number | null;
  situacao: 'AP' | 'RC' | 'RF' | 'RP' | 'INC';
  situacaoTexto: string;
}

export interface BoletimDados {
  escola: EscolaDocumento;
  alunoId: string;
  alunoNome: string;
  alunoNascimento: string;
  idMatricula: string;
  turmaNome: string;
  anoLetivo: number;
  etapaAgregada: string;
  turno: string;
  situacaoLetiva: string; // Ativa | Encerrada | Sem matrícula no ano
  situacaoFinal: string; // Aprovado | Reprovado | Cursando | situação real
  situacaoEmissao: string; // texto da validação pública
  periodos: Array<{ nome: string; recuperacaoFinal: boolean; valor?: number | null }>;
  pendente?: boolean;
  anoAdministrativo?: number | null;
  organizacao?: string;
  totalAulas?: number;
  aulasPorDia?: number;
  linhas: LinhaBoletim[];
  dataEmissao: string;
  codigoVerificacao: string;
  urlValidacao: string;
}

export const TEXTO_SITUACAO_BOLETIM: Record<LinhaBoletim['situacao'], string> = {
  AP: 'Aprovado',
  RC: 'Recuperação',
  RF: 'Reclassificação',
  RP: 'Reprovado',
  INC: 'Incompleto',
};

/** Situação letiva/final do aluno no ano, pela matrícula e encerramento reais. */
export function situacaoLetivaFinal(aluno: AlunoDocumento): {
  letiva: string; final: string; emissao: string;
} {
  const encerramento = aluno.situacaoEncerramento;
  if (/aprovado/i.test(encerramento)) {
    return { letiva: 'Encerrada', final: 'Aprovado', emissao: 'Encerrada · Aprovado' };
  }
  if (/reprovado/i.test(encerramento)) {
    return { letiva: 'Encerrada', final: 'Reprovado', emissao: 'Encerrada · Reprovado' };
  }
  const matricula = aluno.situacaoMatricula;
  if (/^ativa$/i.test(matricula)) {
    return { letiva: 'Ativa', final: 'Cursando', emissao: 'Ativa · Cursando' };
  }
  if (/conclu/i.test(matricula)) {
    return { letiva: 'Encerrada', final: 'Concluída', emissao: 'Encerrada · Concluída' };
  }
  if (/transferida/i.test(matricula)) {
    return { letiva: 'Encerrada', final: 'Transferida', emissao: 'Encerrada · Transferida' };
  }
  if (!matricula && !encerramento) {
    return { letiva: 'Sem matrícula no ano', final: '—', emissao: 'Sem matrícula no ano' };
  }
  const encerrada = /(encerr|cancel|abandon|falec)/i.test(matricula);
  return encerrada
    ? { letiva: 'Encerrada', final: matricula, emissao: 'Encerrada' }
    : { letiva: 'Ativa', final: matricula, emissao: 'Ativa' };
}

const normalizarNomeDisciplina = (nome: string) => nome
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLocaleUpperCase('pt-BR').replace(/\s+/g, ' ').trim();

/**
 * Monta os boletins dos alunos selecionados a partir da consolidação
 * oficial da turma. Disciplina repetida no vínculo aparece uma vez
 * só (a com mais notas lançadas); período sem nota oficial é INC.
 */
export async function fetchBoletins(params: {
  escola: EscolaDocumento;
  escolaId: string;
  turma: TurmaDocumento;
  alunos: AlunoDocumento[];
  anoLetivo: number;
  decisoesReclassificacao: DecisaoReclassificacaoDocumento[];
  urlValidacao: string;
}): Promise<{ data: BoletimDados[]; error: string | null }> {
  const { data: consolidacao, error } = await fetchConsolidacaoAcademica(
    params.turma.id, params.escolaId, params.alunos.map((a) => a.id),
  );
  if (error || !consolidacao) {
    return { data: [], error: error || 'Erro ao carregar notas e frequência do boletim.' };
  }
  const divisoes = consolidacao.parametro.divisoes;
  const periodos = divisoes.map((d) => ({
    nome: d.nome, recuperacaoFinal: d.recuperacaoFinal,
  }));
  const regulares = divisoes.filter((d) => !d.recuperacaoFinal);
  const mediaAnualMinima = regulares.reduce((soma, d) => soma + d.valorDivisao, 0) * 0.6;

  // Decisão de reclassificação mais recente por aluno/disciplina.
  const decisaoPorChave = new Map<string, string>();
  for (const d of params.decisoesReclassificacao) {
    decisaoPorChave.set(`${d.alunoId}|${d.turmaDisciplinaId}`, d.decisao);
  }

  const boletins: BoletimDados[] = ordenarAlunos(params.alunos).map((aluno) => {
    const doAluno = consolidacao.disciplinas.filter((d) => d.alunoId === aluno.id);
    // Sem duplicar disciplina: fica o vínculo com mais notas lançadas.
    const porDisciplina = new Map<string, (typeof doAluno)[number]>();
    for (const disc of doAluno) {
      const chave = normalizarNomeDisciplina(disc.disciplinaNome);
      const atual = porDisciplina.get(chave);
      const lancadas = (x: (typeof doAluno)[number]) =>
        x.divisoes.filter((d) => d.notaTotal !== null).length;
      if (!atual || lancadas(disc) > lancadas(atual)) porDisciplina.set(chave, disc);
    }

    const linhas: LinhaBoletim[] = [...porDisciplina.values()].map((disc) => {
      const celulas: CelulaBoletim[] = divisoes.map((div) => {
        const celula = disc.divisoes.find((d) => d.divisaoId === div.id);
        return {
          nota: celula?.notaTotal ?? null,
          // Recuperação final não tem falta: sai —, sem inventar zero.
          faltas: div.recuperacaoFinal ? null : celula?.faltas ?? null,
          frequencia: div.recuperacaoFinal ? null : celula?.frequenciaPercentual ?? null,
        };
      });
      const celulasRegulares = celulas.filter((_, i) => !divisoes[i].recuperacaoFinal);
      const todasLancadas = celulasRegulares.length > 0
        && celulasRegulares.every((c) => c.nota !== null);
      const somaOriginal = todasLancadas
        ? celulasRegulares.reduce((soma, c) => soma + (c.nota ?? 0), 0)
        : null;
      const notaRecuperacao = celulas.find((_, i) => divisoes[i].recuperacaoFinal)?.nota ?? null;
      const aulasDadasAno = disc.divisoes
        .filter((d) => !divisoes.find((x) => x.id === d.divisaoId)?.recuperacaoFinal)
        .reduce((soma, d) => soma + d.aulasDadas, 0);
      const faltasAno = disc.divisoes
        .filter((d) => !divisoes.find((x) => x.id === d.divisaoId)?.recuperacaoFinal)
        .reduce((soma, d) => soma + (d.faltas ?? 0), 0);
      const frequenciaTotal = aulasDadasAno > 0
        ? Math.round(((aulasDadasAno - faltasAno) / aulasDadasAno) * 1000) / 10
        : null;
      // Total é a maior nota entre a soma dos períodos regulares e
      // a recuperação final oficial. Não depende da configuração de
      // composição da consolidação, que podia devolver notaFinal
      // nula e deixar o total abaixo da recuperação (ex.: soma 55,
      // recuperação 60, total tem que ser 60).
      const candidatosTotal = [somaOriginal, notaRecuperacao]
        .filter((v): v is number => v !== null && Number.isFinite(v));
      const total = candidatosTotal.length
        ? Math.round(Math.max(...candidatosTotal) * 100) / 100
        : null;
      const faltasTotal = aulasDadasAno > 0 ? faltasAno : null;

      let situacao: LinhaBoletim['situacao'];
      if (!todasLancadas || somaOriginal === null) {
        situacao = 'INC';
      } else {
        const rotulo = rotuloDAnoTodo({
          somaOriginal,
          notaRecuperacao,
          mediaAnual: mediaAnualMinima || null,
          faltasAno: aulasDadasAno > 0 ? faltasAno : null,
          aulasDadasAno: aulasDadasAno > 0 ? aulasDadasAno : null,
        });
        situacao = rotulo === '-' ? 'INC' : rotulo;
        // RF decidido no Encerramento/Avaliações vira o resultado da decisão.
        if (situacao === 'RF') {
          const decisao = decisaoPorChave.get(`${aluno.id}|${disc.turmaDisciplinaId}`);
          if (decisao === 'APROVADO') situacao = 'AP';
          else if (decisao === 'REPROVADO') situacao = 'RP';
        }
      }
      return {
        disciplina: disc.disciplinaNome,
        cargaHoraria: aulasDadasAno > 0 ? aulasDadasAno : null,
        celulas,
        total,
        faltasTotal,
        frequenciaTotal,
        situacao,
        situacaoTexto: TEXTO_SITUACAO_BOLETIM[situacao],
      };
    }).sort((a, b) => a.disciplina.localeCompare(b.disciplina, 'pt-BR'));

    const situacao = situacaoLetivaFinal(aluno);
    return {
      escola: params.escola,
      alunoId: aluno.id,
      alunoNome: aluno.nome,
      alunoNascimento: aluno.dataNascimento,
      idMatricula: idMatriculaDocumento(aluno.idMatricula),
      turmaNome: params.turma.nomeSimples || params.turma.nome,
      anoLetivo: params.anoLetivo,
      etapaAgregada: params.turma.etapa,
      turno: params.turma.turno,
      situacaoLetiva: situacao.letiva,
      situacaoFinal: situacao.final,
      situacaoEmissao: situacao.emissao,
      periodos,
      linhas,
      dataEmissao: hojeBr(),
      codigoVerificacao: '',
      urlValidacao: params.urlValidacao,
    };
  });
  return { data: ordenarAlunos(boletins), error: null };
}

export const formatarNotaBoletim = (nota: number | null): string =>
  nota === null || !Number.isFinite(nota) ? 'INC' : nota.toFixed(2).replace('.', ',');

export const formatarFrequenciaBoletim = (freq: number | null): string =>
  freq === null || !Number.isFinite(freq) ? '—' : `${Math.round(freq)}%`;

/** Carga horária em HH:MM (ex.: 120 aulas de 50 min = 100:00). */
export const formatarCargaHorariaHHMM = (minutos: number | null | undefined): string => {
  if (minutos === null || minutos === undefined || !Number.isFinite(minutos) || minutos <= 0) return '—';
  const total = Math.round(minutos);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

// ---- Imagem do brasão (JPEG real cadastrado) para PDF/DOCX ----

interface ImagemJpeg { bytes: Uint8Array; largura: number; altura: number }

function decodificarJpeg(dataUrl: string): ImagemJpeg | null {
  const m = dataUrl.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return null;
  try {
    const binario = atob(m[1]);
    const bytes = new Uint8Array(binario.length);
    for (let i = 0; i < binario.length; i += 1) bytes[i] = binario.charCodeAt(i);
    // Dimensões no marcador SOF0/SOF2 do JPEG.
    for (let i = 2; i + 9 < bytes.length; i += 1) {
      if (bytes[i] !== 0xff) continue;
      const marcador = bytes[i + 1];
      if (marcador === 0xc0 || marcador === 0xc2) {
        const altura = (bytes[i + 5] << 8) + bytes[i + 6];
        const largura = (bytes[i + 7] << 8) + bytes[i + 8];
        if (largura > 0 && altura > 0) return { bytes, largura, altura };
      }
      if (marcador === 0xd8 || marcador === 0x01 || (marcador >= 0xd0 && marcador <= 0xd7)) continue;
      const tamanho = (bytes[i + 2] << 8) + bytes[i + 3];
      i += tamanho + 1;
    }
  } catch { return null; }
  return null;
}

// ---------------- PDF do boletim (A4 paisagem, tabela) ----------------

export function gerarPdfBoletins(boletins: BoletimDados[]): Blob {
  const LARGURA = 841.89;
  const ALTURA = 595.28;
  const MARGEM = 36;
  const util = LARGURA - MARGEM * 2;
  const paginas: Array<{ comandos: string; imagens: Array<{ nome: string; imagem: ImagemJpeg }> }> = [];

  for (const boletim of boletins) {
    const comandos: string[] = [];
    const imagens: Array<{ nome: string; imagem: ImagemJpeg }> = [];
    comandos.push('0.047 0.196 0.435 rg');
    comandos.push(`0 ${ALTURA - 12} ${LARGURA} 12 re f`);
    comandos.push('0.071 0.643 0.216 rg');
    comandos.push(`0 ${ALTURA - 15} ${LARGURA} 3 re f`);

    const escrever = (
      textoLinha: string, x: number, y: number, tamanho: number,
      negrito: boolean, cor = '0.08 0.1 0.16', alinhamento: 'esquerda' | 'centro' = 'esquerda',
      larguraCelula = 0,
    ) => {
      const fonte = negrito ? '/F2' : '/F1';
      const largura = larguraTexto(textoLinha, tamanho, negrito);
      const posX = alinhamento === 'centro' ? x + (larguraCelula - largura) / 2 : x;
      const escapado = winAnsi(textoLinha)
        .map((b) => (b === 40 || b === 41 || b === 92 ? `\\${String.fromCharCode(b)}` : String.fromCharCode(b)))
        .join('');
      comandos.push(`BT ${fonte} ${tamanho} Tf ${cor} rg ${posX.toFixed(1)} ${y.toFixed(1)} Td (${escapado}) Tj ET`);
    };
    const retangulo = (x: number, y: number, largura: number, altura: number, cor: string) => {
      comandos.push(`${cor} rg ${x.toFixed(1)} ${y.toFixed(1)} ${largura.toFixed(1)} ${altura.toFixed(1)} re f`);
    };
    const borda = (x: number, y: number, largura: number, altura: number) => {
      comandos.push(`0.62 0.68 0.76 RG 0.6 w ${x.toFixed(1)} ${y.toFixed(1)} ${largura.toFixed(1)} ${altura.toFixed(1)} re S`);
    };

    // Cabeçalho da escola com brasão A e B nos lados.
    const topo = ALTURA - 28;
    const desenharBrasao = (dataUrl: string, nome: string, x: number) => {
      const imagem = decodificarJpeg(dataUrl);
      if (!imagem) return;
      imagens.push({ nome, imagem });
      const altura = 54;
      const largura = Math.min(64, altura * (imagem.largura / imagem.altura));
      comandos.push(`q ${largura.toFixed(1)} 0 0 ${altura} ${x.toFixed(1)} ${(topo - altura).toFixed(1)} cm /${nome} Do Q`);
    };
    desenharBrasao(boletim.escola.brasaoA, 'BrasaoA', MARGEM);
    desenharBrasao(boletim.escola.brasaoB, 'BrasaoB', LARGURA - MARGEM - 64);

    let y = topo - 14;
    const centro = (textoLinha: string, tamanho: number, negrito: boolean, espaco: number) => {
      escrever(textoLinha, MARGEM, y, tamanho, negrito, '0.08 0.1 0.16', 'centro', util);
      y -= espaco;
    };
    if (boletim.escola.nome) centro(boletim.escola.nome, 14, true, 17);
    const linhaEndereco = [
      boletim.escola.endereco,
      [boletim.escola.municipio, boletim.escola.uf].filter(Boolean).join(' - '),
    ].filter(Boolean).join(' · ');
    if (linhaEndereco) centro(linhaEndereco, 9.5, false, 13);
    const linhaInep = [
      boletim.escola.codigoInep ? `Código INEP: ${boletim.escola.codigoInep}` : '',
      `Ano letivo: ${boletim.anoLetivo}`,
    ].filter(Boolean).join(' · ');
    centro(linhaInep, 9.5, false, 13);
    y -= 4;
    centro('BOLETIM ESCOLAR', 15, true, 22);

    // Identificação do aluno.
    const identificacao: Array<[string, string]> = [
      ['Aluno', boletim.alunoNome],
      ['Data de nascimento', boletim.alunoNascimento || 'Não informado'],
      ['ID matrícula', boletim.idMatricula || 'Não informado'],
      ['Turma', boletim.turmaNome],
      ['Ano letivo', String(boletim.anoLetivo)],
      ['Etapa agregada', boletim.etapaAgregada || 'Não informado'],
      ['Turno', boletim.turno || 'Não informado'],
      ['Situação letiva', boletim.situacaoLetiva],
      ['Situação final', boletim.situacaoFinal],
    ];
    const colunasId = 3;
    const larguraId = util / colunasId;
    identificacao.forEach(([rotulo, valor], indice) => {
      const x = MARGEM + (indice % colunasId) * larguraId;
      const linhaY = y - Math.floor(indice / colunasId) * 15;
      escrever(`${rotulo}: `, x, linhaY, 9, true);
      escrever(valor, x + larguraTexto(`${rotulo}: `, 9, true), linhaY, 9, false);
    });
    y -= Math.ceil(identificacao.length / colunasId) * 15 + 10;

    // Tabela: disciplina, períodos regulares N/F/%Freq, recuperação
    // final só com a nota, Avaliação/Situação com Total, Faltas,
    // %Freq e Situação.
    const larguraDisciplina = 118;
    const larguraSituacao = 92;
    const larguraTotal = 52;
    const larguraFaltasTotal = 46;
    const larguraFreqTotal = 58;
    const subcolunasPeriodos = boletim.periodos.reduce(
      (soma, periodo) => soma + (periodo.recuperacaoFinal ? 1 : 3), 0);
    const sub = (util - larguraDisciplina - larguraSituacao
      - larguraTotal - larguraFaltasTotal - larguraFreqTotal)
      / Math.max(subcolunasPeriodos, 1);
    const larguraPeriodo = (periodo: BoletimDados['periodos'][number]) =>
      sub * (periodo.recuperacaoFinal ? 1 : 3);
    const alturaCabecalho = 30;
    const alturaLinha = 16;

    retangulo(MARGEM, y - alturaCabecalho, util, alturaCabecalho, '0.047 0.196 0.435');
    escrever('Disciplina', MARGEM + 4, y - 19, 9, true, '1 1 1');
    let xPeriodo = MARGEM + larguraDisciplina;
    boletim.periodos.forEach((periodo) => {
      const largura = larguraPeriodo(periodo);
      const nome = periodo.recuperacaoFinal ? 'Recuperação Final' : periodo.nome;
      escrever(nome, xPeriodo, y - 12, periodo.recuperacaoFinal ? 6.5 : 8,
        true, '1 1 1', 'centro', largura);
      (periodo.recuperacaoFinal ? ['N'] : ['N', 'F', '% Freq'])
        .forEach((rotulo, j) => {
          escrever(rotulo, xPeriodo + j * sub, y - 24, 7.5, true, '1 1 1', 'centro', sub);
        });
      xPeriodo += largura;
    });
    const xAvaliacao = xPeriodo;
    escrever('Avaliação / Situação', xAvaliacao, y - 12, 8, true, '1 1 1', 'centro',
      larguraTotal + larguraFaltasTotal + larguraFreqTotal + larguraSituacao);
    escrever('Total', xAvaliacao, y - 24, 7.5, true, '1 1 1', 'centro', larguraTotal);
    escrever('Faltas', xAvaliacao + larguraTotal, y - 24, 7.5, true, '1 1 1', 'centro', larguraFaltasTotal);
    escrever('% Freq', xAvaliacao + larguraTotal + larguraFaltasTotal, y - 24, 7.5, true, '1 1 1', 'centro', larguraFreqTotal);
    escrever('Situação', xAvaliacao + larguraTotal + larguraFaltasTotal + larguraFreqTotal, y - 24, 7.5, true, '1 1 1', 'centro', larguraSituacao);
    borda(MARGEM, y - alturaCabecalho, util, alturaCabecalho);
    y -= alturaCabecalho;

    const corSituacao: Record<LinhaBoletim['situacao'], string> = {
      AP: '0.071 0.643 0.216', RC: '0.72 0.53 0.04', RF: '0.85 0.42 0.05',
      RP: '0.8 0.1 0.1', INC: '0.42 0.45 0.5',
    };
    boletim.linhas.forEach((linha, indice) => {
      const topoLinha = y;
      if (indice % 2 === 1) retangulo(MARGEM, topoLinha - alturaLinha, util, alturaLinha, '0.94 0.96 0.98');
      borda(MARGEM, topoLinha - alturaLinha, util, alturaLinha);
      const textoY = topoLinha - 11.5;
      escrever(linha.disciplina, MARGEM + 4, textoY, 8.5, false);
      let xCelula = MARGEM + larguraDisciplina;
      linha.celulas.forEach((celula, i) => {
        const recuperacaoFinal = boletim.periodos[i]?.recuperacaoFinal;
        escrever(formatarNotaBoletim(celula.nota), xCelula, textoY, 8.5, celula.nota !== null,
          celula.nota === null ? '0.42 0.45 0.5' : '0.08 0.1 0.16', 'centro', sub);
        if (!recuperacaoFinal) {
          escrever(celula.faltas === null ? '—' : String(celula.faltas), xCelula + sub, textoY, 8.5, false,
            '0.08 0.1 0.16', 'centro', sub);
          escrever(formatarFrequenciaBoletim(celula.frequencia), xCelula + 2 * sub, textoY, 8.5, false,
            '0.08 0.1 0.16', 'centro', sub);
        }
        xCelula += sub * (recuperacaoFinal ? 1 : 3);
      });
      escrever(formatarNotaBoletim(linha.total), xAvaliacao, textoY, 8.5, linha.total !== null,
        linha.total === null ? '0.42 0.45 0.5' : '0.08 0.1 0.16', 'centro', larguraTotal);
      escrever(linha.faltasTotal === null ? '—' : String(linha.faltasTotal),
        xAvaliacao + larguraTotal, textoY, 8.5, false, '0.08 0.1 0.16', 'centro', larguraFaltasTotal);
      escrever(formatarFrequenciaBoletim(linha.frequenciaTotal),
        xAvaliacao + larguraTotal + larguraFaltasTotal,
        textoY, 8.5, false, '0.08 0.1 0.16', 'centro', larguraFreqTotal);
      escrever(linha.situacaoTexto,
        xAvaliacao + larguraTotal + larguraFaltasTotal + larguraFreqTotal, textoY,
        8.5, true, corSituacao[linha.situacao], 'centro', larguraSituacao);
      y -= alturaLinha;
    });

    y -= 16;
    escrever('N: Nota · F: Faltas · INC: período sem nota oficial lançada.',
      MARGEM, y, 8.5, false, '0.35 0.38 0.44');
    y -= 22;
    const localData = [
      [boletim.escola.municipio, boletim.escola.uf].filter(Boolean).join(' - '),
      dataExtenso(boletim.dataEmissao),
    ].filter(Boolean).join(', ');
    escrever(`${localData}.`, MARGEM, y, 9.5, false, '0.08 0.1 0.16', 'centro', util);
    y -= 18;
    escrever(boletim.codigoVerificacao
      ? `Autenticidade: ${boletim.codigoVerificacao} | ${boletim.urlValidacao}`
      : 'Autenticidade: código gerado ao emitir o documento.',
    MARGEM, y, 8.5, false, '0.35 0.38 0.44', 'centro', util);

    paginas.push({ comandos: comandos.join('\n'), imagens });
  }

  const objetos: Array<string | Uint8Array> = [];
  const adicionar = (conteudo: string | Uint8Array) => { objetos.push(conteudo); return objetos.length; };
  const fonteNormal = adicionar('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const fonteNegrito = adicionar('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const idsPaginas: number[] = [];
  for (const pagina of paginas) {
    const recursosImagens: string[] = [];
    for (const { nome, imagem } of pagina.imagens) {
      const cabecalho = `<< /Type /XObject /Subtype /Image /Width ${imagem.largura} `
        + `/Height ${imagem.altura} /ColorSpace /DeviceRGB /BitsPerComponent 8 `
        + `/Filter /DCTDecode /Length ${imagem.bytes.length} >>\nstream\n`;
      const rodape = '\nendstream';
      const corpo = new Uint8Array(cabecalho.length + imagem.bytes.length + rodape.length);
      corpo.set(winAnsi(cabecalho), 0);
      corpo.set(imagem.bytes, cabecalho.length);
      corpo.set(winAnsi(rodape), cabecalho.length + imagem.bytes.length);
      recursosImagens.push(`/${nome} ${adicionar(corpo)} 0 R`);
    }
    const bytes = winAnsi(pagina.comandos);
    const fluxo = bytes.map((b) => String.fromCharCode(b)).join('');
    const idConteudo = adicionar(`<< /Length ${bytes.length} >>\nstream\n${fluxo}\nendstream`);
    idsPaginas.push(adicionar(
      `<< /Type /Page /Parent PAGINAS 0 R /MediaBox [0 0 ${LARGURA} ${ALTURA}] `
      + `/Resources << /Font << /F1 ${fonteNormal} 0 R /F2 ${fonteNegrito} 0 R >> `
      + (recursosImagens.length ? `/XObject << ${recursosImagens.join(' ')} >> ` : '')
      + `>> /Contents ${idConteudo} 0 R >>`,
    ));
  }
  const idPaginas = adicionar(
    `<< /Type /Pages /Kids [${idsPaginas.map((id) => `${id} 0 R`).join(' ')}] /Count ${idsPaginas.length} >>`,
  );
  const idCatalogo = adicionar(`<< /Type /Catalog /Pages ${idPaginas} 0 R >>`);

  const partes: Uint8Array[] = [];
  let tamanho = 0;
  const empurrar = (bytes: Uint8Array) => { partes.push(bytes); tamanho += bytes.length; };
  empurrar(new Uint8Array(winAnsi('%PDF-1.4\n')));
  const deslocamentos: number[] = [];
  objetos.forEach((objeto, indice) => {
    deslocamentos.push(tamanho);
    empurrar(new Uint8Array(winAnsi(`${indice + 1} 0 obj\n`)));
    if (typeof objeto === 'string') {
      empurrar(new Uint8Array(winAnsi(objeto.replace('PAGINAS', String(idPaginas)))));
    } else {
      empurrar(objeto);
    }
    empurrar(new Uint8Array(winAnsi('\nendobj\n')));
  });
  const inicioXref = tamanho;
  let xref = `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  for (const deslocamento of deslocamentos) {
    xref += `${String(deslocamento).padStart(10, '0')} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${objetos.length + 1} /Root ${idCatalogo} 0 R >>\nstartxref\n${inicioXref}\n%%EOF`;
  empurrar(new Uint8Array(winAnsi(xref)));
  return new Blob(partes as BlobPart[], { type: 'application/pdf' });
}

// ---------------- DOCX do boletim (A4 paisagem, tabela) ----------------

export function gerarDocxBoletins(boletins: BoletimDados[]): Blob {
  const paragrafo = (
    textoParagrafo: string,
    opcoes: { tamanho: number; negrito?: boolean; alinhamento?: string; cor?: string; depois?: number },
  ) => '<w:p><w:pPr>'
    + `<w:jc w:val="${opcoes.alinhamento ?? 'center'}"/>`
    + `<w:spacing w:after="${opcoes.depois ?? 60}" w:line="300" w:lineRule="auto"/>`
    + '</w:pPr><w:r><w:rPr>'
    + '<w:rFonts w:ascii="Arial" w:hAnsi="Arial"/>'
    + (opcoes.negrito ? '<w:b/>' : '')
    + (opcoes.cor ? `<w:color w:val="${opcoes.cor}"/>` : '')
    + `<w:sz w:val="${opcoes.tamanho * 2}"/>`
    + '</w:rPr>'
    + `<w:t xml:space="preserve">${escaparXml(textoParagrafo)}</w:t>`
    + '</w:r></w:p>';

  const corDocx: Record<LinhaBoletim['situacao'], string> = {
    AP: '12A437', RC: 'B8860B', RF: 'D96C06', RP: 'CC1A1A', INC: '6B7280',
  };
  const celula = (
    textoCelula: string,
    opcoes: { negrito?: boolean; cor?: string; fundo?: string; alinhamento?: string } = {},
  ) => '<w:tc><w:tcPr>'
    + (opcoes.fundo ? `<w:shd w:fill="${opcoes.fundo}"/>` : '')
    + '<w:tcBorders>'
    + ['top', 'left', 'bottom', 'right'].map((lado) =>
      `<w:${lado} w:val="single" w:sz="4" w:color="9EADBF"/>`).join('')
    + '</w:tcBorders></w:tcPr>'
    + paragrafo(textoCelula, {
      tamanho: 9, negrito: opcoes.negrito, cor: opcoes.cor,
      alinhamento: opcoes.alinhamento ?? 'center', depois: 20,
    })
    + '</w:tc>';

  // Brasões reais como mídia do DOCX, um arquivo por imagem distinta.
  const midias: Array<{ nome: string; bytes: Uint8Array; relId: string }> = [];
  const relPorDataUrl = new Map<string, string>();
  const registrarBrasao = (dataUrl: string): string => {
    if (!dataUrl) return '';
    const existente = relPorDataUrl.get(dataUrl);
    if (existente) return existente;
    const imagem = decodificarJpeg(dataUrl);
    if (!imagem) return '';
    const relId = `rIdBrasao${midias.length + 1}`;
    midias.push({ nome: `word/media/brasao${midias.length + 1}.jpg`, bytes: imagem.bytes, relId });
    relPorDataUrl.set(dataUrl, relId);
    return relId;
  };
  const desenhoBrasao = (relId: string) => '<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing>'
    + '<wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">'
    + '<wp:extent cx="914400" cy="914400"/>'
    + '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'
    + '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
    + '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">'
    + '<pic:nvPicPr><pic:cNvPr id="1" name="brasao"/><pic:cNvPicPr/></pic:nvPicPr>'
    + `<pic:blipFill><a:blip r:embed="${relId}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
    + '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="914400" cy="914400"/></a:xfrm>'
    + '<a:prstGeom prst="rect"/></pic:spPr></pic:pic></a:graphicData></a:graphic>'
    + '</wp:inline></w:drawing></w:r></w:p>';

  const corpo: string[] = [];
  boletins.forEach((boletim, indice) => {
    if (indice > 0) corpo.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
    const relA = registrarBrasao(boletim.escola.brasaoA);
    const relB = registrarBrasao(boletim.escola.brasaoB);
    const cabecalhoCentro = [
      boletim.escola.nome
        ? paragrafo(boletim.escola.nome, { tamanho: 14, negrito: true, depois: 20 }) : '',
      paragrafo([
        boletim.escola.endereco,
        [boletim.escola.municipio, boletim.escola.uf].filter(Boolean).join(' - '),
      ].filter(Boolean).join(' · '), { tamanho: 10, depois: 20 }),
      paragrafo([
        boletim.escola.codigoInep ? `Código INEP: ${boletim.escola.codigoInep}` : '',
        `Ano letivo: ${boletim.anoLetivo}`,
      ].filter(Boolean).join(' · '), { tamanho: 10, depois: 20 }),
    ].join('');
    corpo.push('<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr><w:tr>'
      + `<w:tc>${relA ? desenhoBrasao(relA) : paragrafo('', { tamanho: 10 })}</w:tc>`
      + `<w:tc>${cabecalhoCentro}</w:tc>`
      + `<w:tc>${relB ? desenhoBrasao(relB) : paragrafo('', { tamanho: 10 })}</w:tc>`
      + '</w:tr></w:tbl>');
    corpo.push(paragrafo('BOLETIM ESCOLAR', { tamanho: 15, negrito: true, depois: 120 }));

    const identificacao: Array<[string, string]> = [
      ['Aluno', boletim.alunoNome],
      ['Data de nascimento', boletim.alunoNascimento || 'Não informado'],
      ['ID matrícula', boletim.idMatricula || 'Não informado'],
      ['Turma', boletim.turmaNome],
      ['Ano letivo', String(boletim.anoLetivo)],
      ['Etapa agregada', boletim.etapaAgregada || 'Não informado'],
      ['Turno', boletim.turno || 'Não informado'],
      ['Situação letiva', boletim.situacaoLetiva],
      ['Situação final', boletim.situacaoFinal],
    ];
    corpo.push('<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr>');
    for (let i = 0; i < identificacao.length; i += 3) {
      corpo.push('<w:tr>' + identificacao.slice(i, i + 3).map(([rotulo, valor]) =>
        celula(`${rotulo}: ${valor}`, { alinhamento: 'left' })).join('') + '</w:tr>');
    }
    corpo.push('</w:tbl>');

    const cabecalho = ['Disciplina'];
    for (const periodo of boletim.periodos) {
      if (periodo.recuperacaoFinal) {
        cabecalho.push('Recuperação Final N');
      } else {
        cabecalho.push(
          `${periodo.nome} N`,
          `${periodo.nome} F`,
          `${periodo.nome} % Freq`,
        );
      }
    }
    cabecalho.push('Total', 'Faltas', '% Freq', 'Situação');
    corpo.push('<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr>');
    corpo.push('<w:tr>' + cabecalho.map((titulo) =>
      celula(titulo, { negrito: true, cor: 'FFFFFF', fundo: '0C326F' })).join('') + '</w:tr>');
    for (const linha of boletim.linhas) {
      const celulas = [celula(linha.disciplina, { alinhamento: 'left' })];
      linha.celulas.forEach((celulaPeriodo, i) => {
        celulas.push(celula(formatarNotaBoletim(celulaPeriodo.nota), {
          negrito: celulaPeriodo.nota !== null,
          cor: celulaPeriodo.nota === null ? '6B7280' : undefined,
        }));
        if (!boletim.periodos[i]?.recuperacaoFinal) {
          celulas.push(celula(celulaPeriodo.faltas === null ? '—' : String(celulaPeriodo.faltas)));
          celulas.push(celula(formatarFrequenciaBoletim(celulaPeriodo.frequencia)));
        }
      });
      celulas.push(celula(formatarNotaBoletim(linha.total), {
        negrito: linha.total !== null,
        cor: linha.total === null ? '6B7280' : undefined,
      }));
      celulas.push(celula(linha.faltasTotal === null ? '—' : String(linha.faltasTotal)));
      celulas.push(celula(formatarFrequenciaBoletim(linha.frequenciaTotal)));
      celulas.push(celula(linha.situacaoTexto, { negrito: true, cor: corDocx[linha.situacao] }));
      corpo.push(`<w:tr>${celulas.join('')}</w:tr>`);
    }
    corpo.push('</w:tbl>');
    corpo.push(paragrafo('N: Nota · F: Faltas · INC: período sem nota oficial lançada.',
      { tamanho: 9, alinhamento: 'left', cor: '595959', depois: 120 }));
    const localData = [
      [boletim.escola.municipio, boletim.escola.uf].filter(Boolean).join(' - '),
      dataExtenso(boletim.dataEmissao),
    ].filter(Boolean).join(', ');
    corpo.push(paragrafo(`${localData}.`, { tamanho: 10, depois: 60 }));
    corpo.push(paragrafo(boletim.codigoVerificacao
      ? `Autenticidade: ${boletim.codigoVerificacao} | ${boletim.urlValidacao}`
      : 'Autenticidade: código gerado ao emitir o documento.',
    { tamanho: 9, cor: '595959', depois: 20 }));
  });

  const documentoXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
    + corpo.join('')
    + '<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>'
    + '<w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/></w:sectPr>'
    + '</w:body></w:document>';
  const tiposXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    + '<Default Extension="xml" ContentType="application/xml"/>'
    + '<Default Extension="jpg" ContentType="image/jpeg"/>'
    + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
    + '</Types>';
  const relsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
    + '</Relationships>';
  const relsDocumentoXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + midias.map((m) => `<Relationship Id="${m.relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${m.nome.replace('word/', '')}"/>`).join('')
    + '</Relationships>';
  return zipArmazenado([
    { nome: '[Content_Types].xml', conteudo: tiposXml },
    { nome: '_rels/.rels', conteudo: relsXml },
    { nome: 'word/document.xml', conteudo: documentoXml },
    { nome: 'word/_rels/document.xml.rels', conteudo: relsDocumentoXml },
    ...midias.map((m) => ({ nome: m.nome, conteudo: m.bytes })),
  ]);
}

// ------------------------------------------------------------------
// Fontes: históricos/declarações/atas Arial/Times 12, tabelas/rodapé 10/11;
// digitais Calibri/Aptos/Liberation Sans/Roboto; certificado serifada
// clássica Times/Garamond, caligrafia só em nomes/títulos.
// Ficha Anual (modelo Guia SEDU-ES, Anexo I, adaptado):
// dados da escola, do estudante (Filiação 1/2), do curso
// (tipo de ensino/etapa agregada/etapa de ensino), detalhamento
// por componente com pontos/faltas/resultado do ano, trajetória
// escolar de todos os anos com matrícula no sistema, critérios,
// observações e assinaturas de secretário(a) e diretor(a) com
// registro. Ano sem nota oficial sai INC, nunca zero inventado.
// ------------------------------------------------------------------

export const DOCUMENTO_HISTORICO = 'Ficha Anual do Aluno';
export const DOCUMENTO_HISTORICO_ESCOLAR = 'Histórico Escolar';

export interface TrajetoriaHistorico {
  tipoEnsino?: string;
  etapaAgregada?: string;
  etapaEnsino: string;
  observacao?: string;
  anoLetivo: number;
  turma: string;
  turno: string;
  situacao: string;
  resultado: string;
  escola: string;
  municipioUf: string;
}

export interface DisciplinaAnoHistorico {
  disciplina: string;
  notas: Array<number | null>; // por período daquele ano
  total: number | null;
  cargaAulas: number;
  cargaMinutos: number | null;
  faltas: number | null;
  faltasMinutos: number | null;
}
export interface AnoDetalheHistorico {
  anoLetivo: number;
  tipoEnsino: string;
  etapaAgregada: string;
  etapaEnsino: string;
  turma: string;
  turno: string;
  situacao: string;
  resultado: string;
  escola: string;
  municipioUf: string;
  observacao: string;
  periodos: Array<{ nome: string; recuperacaoFinal: boolean; valor?: number | null }>;
  pendente?: boolean;
  anoAdministrativo?: number | null;
  organizacao?: string;
  totalAulas?: number;
  aulasPorDia?: number;
  disciplinas: DisciplinaAnoHistorico[];
  diasLetivos: number;
  minimoPromocao: number | null; // média anual mínima daquele ano
  frequenciaMinima: number; // % mínima daquele ano
  totalCargaMinutos: number | null;
  totalFaltasMinutos: number | null;
}

export interface HistoricoDados {
  escola: EscolaDocumento;
  alunoId: string;
  alunoNome: string;
  alunoNascimento: string;
  filiacao1: string;
  filiacao2: string;
  cpf: string;
  naturalidade: string;
  nacionalidade: string;
  idMatricula: string;
  tipoEnsino: string;
  etapaAgregada: string;
  etapaEnsino: string;
  turmaNome: string;
  turno: string;
  anoLetivo: number;
  linhas: LinhaBoletim[];
  totalCargaHoraria: number | null;
  totalCargaHorariaMinutos: number | null;
  minutosPorAula: number;
  diasLetivos: number;
  diasPresenca: number;
  diasFalta: number;
  totalFaltas: number | null;
  frequenciaTotal: number | null;
  resultadoFinal: string;
  situacaoEmissao: string;
  trajetoria: TrajetoriaHistorico[];
  anosDetalhe: AnoDetalheHistorico[];
  observacoes: string[];
  diretorNome: string;
  diretorRegistro: string;
  secretarioNome: string;
  secretarioRegistro: string;
  dataEmissao: string;
  codigoVerificacao: string;
  urlValidacao: string;
}

export async function fetchHistoricos(params: {
  escola: EscolaDocumento;
  escolaId: string;
  turma: TurmaDocumento;
  alunos: AlunoDocumento[];
  anoLetivo: number;
  decisoesReclassificacao: DecisaoReclassificacaoDocumento[];
  diretor: DiretorDocumento;
  urlValidacao: string;
}): Promise<{ data: HistoricoDados[]; error: string | null; secretario: DiretorDocumento }> {
  const vazio: DiretorDocumento = { nome: '', registro: '', gestores: 0 };
  const [boletinsRes, extra, freqRes] = await Promise.all([
    fetchBoletins({
      escola: params.escola, escolaId: params.escolaId, turma: params.turma,
      alunos: params.alunos, anoLetivo: params.anoLetivo,
      decisoesReclassificacao: params.decisoesReclassificacao,
      urlValidacao: params.urlValidacao,
    }),
    chamarFuncao({
      acao: 'dados_historico', escolaId: params.escolaId, turmaId: params.turma.id,
      alunoIds: params.alunos.map((a) => a.id),
    }),
    chamarFuncao({
      acao: 'dados_frequencia', escolaId: params.escolaId, turmaId: params.turma.id,
      alunoIds: params.alunos.map((a) => a.id),
    }),
  ]);
  if (boletinsRes.error) return { data: [], error: boletinsRes.error, secretario: vazio };
  if (extra.error || !extra.data) {
    return { data: [], error: extra.error || 'Erro ao carregar a trajetória escolar.', secretario: vazio };
  }
  const secretario: DiretorDocumento = {
    nome: texto(extra.data.secretario?.nome),
    registro: texto(extra.data.secretario?.registro),
    gestores: Number(extra.data.secretario?.gestores) || 0,
    opcoes: opcoesAssinatura(extra.data.secretario?.opcoes),
  };
  const diasPorAluno = new Map<string, any>(
    (freqRes.data?.alunos ?? []).map((a: any) => [String(a.id), a]),
  );
  const extras = new Map<string, any>(
    (extra.data.alunos ?? []).map((a: any) => [String(a.id), a]),
  );
  const minutosPorAula = Number(extra.data.minutosPorAula) || 0;
  const historicos = boletinsRes.data.map((boletim) => {
    const aluno = params.alunos.find((a) => a.id === boletim.alunoId);
    const ex = extras.get(boletim.alunoId) ?? {};
    const faltas = boletim.linhas.map((l) => l.faltasTotal).filter((v): v is number => v !== null);
    const freqs = boletim.linhas.map((l) => l.frequenciaTotal).filter((v): v is number => v !== null);
    const trajetoria: TrajetoriaHistorico[] = (ex.trajetoria ?? []).map((t: any) => ({
      etapaEnsino: normalizarAnoSerie(texto(t.etapaEnsino), texto(t.turmaNome)) || texto(t.etapaEnsino),
      anoLetivo: Number(t.anoLetivo) || 0,
      turma: texto(t.turma),
      turno: texto(t.turno),
      situacao: texto(t.situacao),
      resultado: texto(t.resultado),
      escola: texto(t.escola),
      municipioUf: texto(t.municipioUf),
      tipoEnsino: texto(t.tipoEnsino),
      etapaAgregada: texto(t.etapaAgregada),
      observacao: texto(t.observacao),
    })).sort((a, b) => a.anoLetivo - b.anoLetivo);
    const anosDetalhe: AnoDetalheHistorico[] = (ex.anosDetalhe ?? []).map((a: any) => ({
      anoLetivo: Number(a.anoLetivo) || 0,
      tipoEnsino: texto(a.tipoEnsino) || 'Regular',
      etapaAgregada: texto(a.etapaAgregada),
      etapaEnsino: normalizarAnoSerie(texto(a.etapaEnsino), texto(a.turma)) || texto(a.etapaEnsino),
      turma: texto(a.turma), turno: texto(a.turno), situacao: texto(a.situacao),
      resultado: texto(a.resultado), escola: texto(a.escola), municipioUf: texto(a.municipioUf),
      observacao: texto(a.observacao),
      periodos: (a.periodos ?? []).map((per: any) => ({
        nome: texto(per.nome), recuperacaoFinal: Boolean(per.recuperacaoFinal),
        valor: per.valor === null || per.valor === undefined ? null : Number(per.valor),
      })),
      pendente: Boolean(a.pendente),
      anoAdministrativo: a.anoAdministrativo ? Number(a.anoAdministrativo) : null,
      organizacao: texto(a.organizacao),
      totalAulas: Number(a.totalAulas) || 0,
      aulasPorDia: Number(a.aulasPorDia) || 0,
      disciplinas: (a.disciplinas ?? []).map((d: any) => ({
        disciplina: texto(d.disciplina),
        notas: (d.notas ?? []).map((v: any) => (v === null || v === undefined ? null : Number(v))),
        total: d.total === null || d.total === undefined ? null : Number(d.total),
        cargaAulas: Number(d.cargaAulas) || 0,
        cargaMinutos: d.cargaMinutos ? Number(d.cargaMinutos) : null,
        faltas: d.faltas === null || d.faltas === undefined ? null : Number(d.faltas),
        faltasMinutos: d.faltasMinutos ? Number(d.faltasMinutos) : null,
      })),
      diasLetivos: Number(a.diasLetivos) || 0,
      minimoPromocao: a.minimoPromocao ? Number(a.minimoPromocao) : null,
      frequenciaMinima: Number(a.frequenciaMinima) || 75,
      totalCargaMinutos: a.totalCargaMinutos ? Number(a.totalCargaMinutos) : null,
      totalFaltasMinutos: a.totalFaltasMinutos ? Number(a.totalFaltasMinutos) : null,
    })).sort((a, b) => a.anoLetivo - b.anoLetivo);
    const observacoes: string[] = [];
    // Documento formal: nenhuma observação sobre o sistema sai
    // no Histórico Escolar.
    return {
      escola: params.escola,
      alunoId: boletim.alunoId,
      alunoNome: boletim.alunoNome,
      alunoNascimento: boletim.alunoNascimento,
      filiacao1: aluno?.filiacao1 ?? '',
      filiacao2: aluno?.filiacao2 ?? '',
      cpf: texto(ex.cpf),
      naturalidade: texto(ex.naturalidade),
      nacionalidade: texto(ex.nacionalidade),
      idMatricula: boletim.idMatricula,
      tipoEnsino: texto(ex.tipoEnsino) || 'Regular',
      etapaAgregada: boletim.etapaAgregada,
      etapaEnsino: params.turma.anoSerie,
      turmaNome: boletim.turmaNome,
      turno: boletim.turno,
      anoLetivo: params.anoLetivo,
      linhas: boletim.linhas.map((l) => ({
        ...l,
        cargaHorariaMinutos: l.cargaHoraria !== null && minutosPorAula
          ? Math.round(l.cargaHoraria * minutosPorAula) : null,
      })),
      totalCargaHoraria: boletim.linhas.some((l) => l.cargaHoraria !== null)
        ? boletim.linhas.reduce((soma, l) => soma + (l.cargaHoraria ?? 0), 0) : null,
      totalCargaHorariaMinutos: minutosPorAula && boletim.linhas.some((l) => l.cargaHoraria !== null)
        ? Math.round(boletim.linhas.reduce((soma, l) => soma + (l.cargaHoraria ?? 0), 0) * minutosPorAula)
        : null,
      minutosPorAula,
      diasLetivos: Number(diasPorAluno.get(boletim.alunoId)?.diasLetivos) || 0,
      diasPresenca: Number(diasPorAluno.get(boletim.alunoId)?.diasPresenca) || 0,
      diasFalta: Number(diasPorAluno.get(boletim.alunoId)?.diasFalta) || 0,
      totalFaltas: faltas.length ? Math.max(...faltas) : null,
      frequenciaTotal: freqs.length ? Math.min(...freqs) : null,
      resultadoFinal: boletim.situacaoFinal,
      situacaoEmissao: boletim.situacaoEmissao,
      trajetoria,
      anosDetalhe,
      observacoes,
      diretorNome: params.diretor.nome,
      diretorRegistro: params.diretor.registro,
      secretarioNome: secretario.nome,
      secretarioRegistro: secretario.registro,
      dataEmissao: hojeBr(),
      codigoVerificacao: '',
      urlValidacao: params.urlValidacao,
    } as HistoricoDados;
  });
  return { data: ordenarAlunos(historicos), error: null, secretario };
}


export interface EscolaInepConsulta {
  encontrada: boolean; catalogoUrl: string; aviso?: string;
  escola?: { nome: string; codigoInep: string; municipio: string; uf: string; endereco: string };
}
export async function consultarEscolaInep(escolaId: string, termo: string) {
  const codigo = termo.replace(/\D/g, '');
  const catalogoUrl = 'https://anonymousdata.inep.gov.br/analytics/saw.dll?Dashboard&PortalPath='
    + encodeURIComponent('/shared/Censo da Educação Básica/_portal/Catálogo de Escolas')
    + '&Page=' + encodeURIComponent('Detalhamento Escola')
    + '&Action=Navigate&P0=1&P1=eq&P2='
    + encodeURIComponent('"F - Catalogo Escola"."Código Entidade"')
    + `&P3="${codigo}"`;
  // Busca direta normalizada nas escolas cadastradas: aceita código
  // com pontuação/espaço e também nome da escola. É o caminho que
  // não depende da função de borda para achar escola já cadastrada.
  const client = getSupabaseClient();
  if (client && isSupabaseReady()) {
    const { data: escolas } = await client.from('escolas')
      .select('nome,codigo_inep,municipio,uf,endereco,numero,bairro')
      .limit(1000);
    const termoNome = termo.trim().toLocaleUpperCase('pt-BR');
    const achada = (escolas ?? []).find((e: any) => codigo.length === 8
      ? texto(e.codigo_inep).replace(/\D/g, '').padStart(8, '0') === codigo
      : termoNome.length >= 3
        && texto(e.nome).toLocaleUpperCase('pt-BR').includes(termoNome));
    if (achada) {
      return { data: {
        encontrada: true, catalogoUrl,
        escola: {
          nome: texto(achada.nome), codigoInep: texto(achada.codigo_inep),
          municipio: texto(achada.municipio), uf: texto(achada.uf),
          endereco: [texto(achada.endereco), texto(achada.numero), texto(achada.bairro)]
            .filter(Boolean).join(', '),
        },
      } as EscolaInepConsulta, error: null };
    }
  }
  if (codigo.length !== 8) {
    return { data: {
      encontrada: false, catalogoUrl,
      aviso: 'Escola não encontrada. Digite o código INEP com 8 dígitos ou complete os dados.',
    } as EscolaInepConsulta, error: null };
  }
  const { data, error } = await chamarFuncao({
    acao: 'consultar_escola_inep', escolaId, codigoInep: codigo,
  });
  if (!error && data) return { data: data as EscolaInepConsulta, error: null };
  return { data: {
    encontrada: false, catalogoUrl,
    aviso: 'Escola não encontrada pelo INEP no cadastro. Confira o código no Catálogo de Escolas do INEP e complete os dados.',
  } as EscolaInepConsulta, error: null };
}

export interface LancamentoAnoHistorico {
  alunoId: string; anoAdministrativo: number; organizacao: string;
  quantidadePeriodos: number; valoresPeriodos: number[];
  // Períodos criados na tela: só nome, pontuação e média.
  periodos: Array<{ nome: string; valor: number; media: number }>;
  tipoEnsino: string; etapaAgregada: string; etapaEnsino: string; turno: string;
  escolaNome: string; codigoInep: string; municipio: string; uf: string;
  minimoPromocao: number | null; frequenciaMinima: number;
  diasLetivos: number;
  totalAulas: number; aulasPorDia: number;
  situacaoFinal: string; observacao: string;
  disciplinas: Array<{
    disciplina: string; notas: Array<number | null>; faltas: number | null;
    faltasMinutos: number; aulasSemana: number;
    cargaMinutos: number | null; cargaAulas: number;
  }>;
}
export async function lancarAnoHistorico(escolaId: string, dados: LancamentoAnoHistorico) {
  const { data, error } = await chamarFuncao({
    acao: 'lancar_ano_historico', escolaId, ...dados,
  });
  return { data, error };
}

export const TEXTO_FALTA_ANOS_ANTERIORES_OUTRAS =
  'FALTA DE DADOS REFERENTE A ANOS ANTERIORES, FAVOR CONSULTAR ESCOLAS ANTERIORES.';
export const TEXTO_FALTA_ANOS_ANTERIORES_MESMA =
  'FALTA DE DADOS REFERENTE A ANOS ANTERIORES.';

// ---- Formulário do Histórico (frente SEDU-ES): caixas de
// identificação e detalhamento por área/ano. Prévia, PDF e DOCX
// saem das mesmas tabelas, para parecer histórico de verdade.

export interface AnoHistorico { anoLetivo: number; etapaEnsino: string; turno: string; resultado: string }

export function anosDoHistorico(h: HistoricoDados): AnoHistorico[] {
  const porAno = new Map<number, AnoHistorico>();
  for (const t of h.trajetoria) {
    if (t.anoLetivo > 0) porAno.set(t.anoLetivo, {
      anoLetivo: t.anoLetivo, etapaEnsino: t.etapaEnsino, turno: t.turno, resultado: t.resultado,
    });
  }
  if (!porAno.has(h.anoLetivo)) {
    porAno.set(h.anoLetivo, {
      anoLetivo: h.anoLetivo, etapaEnsino: h.etapaEnsino, turno: h.turno, resultado: h.resultadoFinal,
    });
  } else if (!porAno.get(h.anoLetivo)?.resultado) {
    porAno.get(h.anoLetivo)!.resultado = h.resultadoFinal;
  }
  return [...porAno.values()].sort((a, b) => a.anoLetivo - b.anoLetivo);
}

const AREA_POR_COMPONENTE: Array<[RegExp, string]> = [
  [/portugu|ingl|arte|educa..o f.sica|espanhol|libras/i, 'Linguagens e suas Tecnologias'],
  [/matem/i, 'Matemática e suas Tecnologias'],
  [/ci.ncias|f.sica|qu.mica|biologia/i, 'Ciências da Natureza e suas Tecnologias'],
  [/hist.ria|geografia|filosofia|sociologia/i, 'Ciências Humanas e Sociais Aplicadas'],
  [/religioso/i, 'Ensino Religioso'],
];
export function areaDoComponente(disciplina: string): string {
  for (const [re, area] of AREA_POR_COMPONENTE) if (re.test(disciplina)) return area;
  return 'Base Diversificada';
}
export function agruparLinhasHistorico(h: HistoricoDados): Array<{ area: string; linhas: LinhaBoletim[] }> {
  const ordem = ['Linguagens e suas Tecnologias', 'Matemática e suas Tecnologias',
    'Ciências da Natureza e suas Tecnologias', 'Ciências Humanas e Sociais Aplicadas',
    'Ensino Religioso', 'Base Diversificada'];
  const grupos = new Map<string, LinhaBoletim[]>();
  for (const l of h.linhas) {
    const area = areaDoComponente(l.disciplina);
    grupos.set(area, [...(grupos.get(area) ?? []), l]);
  }
  const ordemComponente = (nome: string) => {
    const padroes = [/portugu/i, /ingl/i, /arte/i, /educa..o f.sica/i, /matem/i,
      /ci.ncias/i, /f.sica/i, /qu.mica/i, /biologia/i, /hist.ria/i, /geografia/i,
      /filosofia/i, /sociologia/i, /religioso/i];
    const i = padroes.findIndex((re) => re.test(nome));
    return i === -1 ? padroes.length : i;
  };
  return ordem.filter((a) => grupos.has(a)).map((area) => ({
    area,
    linhas: [...grupos.get(area)!].sort((a, b) =>
      ordemComponente(a.disciplina) - ordemComponente(b.disciplina)
      || a.disciplina.localeCompare(b.disciplina, 'pt-BR')),
  }));
}

interface CelulaForm {
  texto: string; neg?: boolean; fundo?: string; cor?: string;
  alinhamento?: 'centro' | 'esquerda' | 'direita'; span?: number; tamanho?: number;
}
const cel = (texto: string, op: Partial<CelulaForm> = {}): CelulaForm => ({ texto, ...op });
const cab = (texto: string, span = 1, tamanho = 8): CelulaForm =>
  cel(texto, { neg: true, fundo: '0C326F', cor: 'FFFFFF', alinhamento: 'centro', span, tamanho });
const rot = (texto: string): CelulaForm =>
  cel(texto, { neg: true, fundo: 'FFFFFF', alinhamento: 'esquerda' });

function montarPdfFormulario(paginas: string[][], largura: number, altura: number): Blob {
  const objetos: Array<string | Uint8Array> = [];
  const adicionar = (c: string | Uint8Array) => { objetos.push(c); return objetos.length; };
  const f1 = adicionar('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f2 = adicionar('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const ids: number[] = [];
  for (const pagina of paginas) {
    const conteudo = pagina.join('\n');
    const bytes = winAnsi(conteudo);
    const fluxo = bytes.map((b) => String.fromCharCode(b)).join('');
    const idConteudo = adicionar(`<< /Length ${bytes.length} >>\nstream\n${fluxo}\nendstream`);
    ids.push(adicionar(`<< /Type /Page /Parent PAGINAS 0 R /MediaBox [0 0 ${largura} ${altura}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${idConteudo} 0 R >>`));
  }
  const idPaginas = adicionar(`<< /Type /Pages /Kids [${ids.map((id) => `${id} 0 R`).join(' ')}] /Count ${ids.length} >>`);
  const idCatalogo = adicionar(`<< /Type /Catalog /Pages ${idPaginas} 0 R >>`);
  const partes: Uint8Array[] = []; const offsets: number[] = []; let tamanho = 0;
  const empurrar = (b: Uint8Array) => { partes.push(b); tamanho += b.length; };
  empurrar(new Uint8Array(winAnsi('%PDF-1.4\n')));
  objetos.forEach((obj, i) => {
    offsets.push(tamanho);
    empurrar(new Uint8Array(winAnsi(`${i + 1} 0 obj\n`)));
    empurrar(typeof obj === 'string'
      ? new Uint8Array(winAnsi(obj.replace('PAGINAS', String(idPaginas)))) : obj);
    empurrar(new Uint8Array(winAnsi('\nendobj\n')));
  });
  const xref = tamanho;
  let tabela = `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) tabela += `${String(off).padStart(10, '0')} 00000 n \n`;
  tabela += `trailer\n<< /Size ${objetos.length + 1} /Root ${idCatalogo} 0 R >>\nstartxref\n${xref}\n%%EOF`;
  empurrar(new Uint8Array(winAnsi(tabela)));
  return new Blob(partes as BlobPart[], { type: 'application/pdf' });
}

const corPdf = (hex: string) => [0, 2, 4].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');

/** Desenha tabela quadriculada; devolve o y logo abaixo dela. */
function tabelaPdf(
  comandos: string[], x0: number, yTopo: number, larguras: number[],
  linhas: CelulaForm[][], alturaLinha = 15,
): number {
  let y = yTopo;
  for (const linha of linhas) {
    let x = x0; let coluna = 0;
    for (const c of linha) {
      const span = c.span ?? 1;
      const largura = larguras.slice(coluna, coluna + span).reduce((a, b) => a + b, 0);
      if (c.fundo) comandos.push(`${corPdf(c.fundo)} rg ${x.toFixed(1)} ${(y - alturaLinha).toFixed(1)} ${largura.toFixed(1)} ${alturaLinha} re f`);
      comandos.push(`0.45 0.52 0.62 RG 0.6 w ${x.toFixed(1)} ${(y - alturaLinha).toFixed(1)} ${largura.toFixed(1)} ${alturaLinha} re S`);
      const tam = c.tamanho ?? 8;
      let textoCelula = c.texto;
      while (textoCelula.length > 1 && larguraTexto(textoCelula, tam, Boolean(c.neg)) > largura - 6) {
        textoCelula = textoCelula.slice(0, -1);
      }
      const w = larguraTexto(textoCelula, tam, Boolean(c.neg));
      const px = c.alinhamento === 'centro' ? x + (largura - w) / 2
        : c.alinhamento === 'direita' ? x + largura - w - 4 : x + 4;
      const esc = winAnsi(textoCelula)
        .map((b) => (b === 40 || b === 41 || b === 92 ? `\\${String.fromCharCode(b)}` : String.fromCharCode(b))).join('');
      comandos.push(`BT ${c.neg ? '/F2' : '/F1'} ${tam} Tf ${corPdf(c.cor ?? '141A29')} rg ${px.toFixed(1)} ${(y - alturaLinha + 4.5).toFixed(1)} Td (${esc}) Tj ET`);
      x += largura; coluna += span;
    }
    y -= alturaLinha;
  }
  return y;
}

function textoPdf(comandos: string[], t: string, x: number, y: number, tam: number, neg: boolean,
  alinhamento: 'centro' | 'esquerda' | 'direita' = 'esquerda', largura = 0, cor = '141A29') {
  const w = larguraTexto(t, tam, neg);
  const px = alinhamento === 'centro' ? x + (largura - w) / 2
    : alinhamento === 'direita' ? x + largura - w : x;
  const esc = winAnsi(t)
    .map((b) => (b === 40 || b === 41 || b === 92 ? `\\${String.fromCharCode(b)}` : String.fromCharCode(b))).join('');
  comandos.push(`BT ${neg ? '/F2' : '/F1'} ${tam} Tf ${corPdf(cor)} rg ${px.toFixed(1)} ${y.toFixed(1)} Td (${esc}) Tj ET`);
}

const faixaPdf = (comandos: string[], largura: number, altura: number) => {
  comandos.push('0.047 0.196 0.435 rg', `0 ${altura - 12} ${largura} 12 re f`);
  comandos.push('0.071 0.643 0.216 rg', `0 ${altura - 15} ${largura} 3 re f`);
};

const ni = (v: string) => v || 'Não informado';

/** Linhas do detalhamento: área, componente e, por ano, Pontos,
 * Carga Horária em HH:MM, Nº de Faltas e % de Frequência. */
function linhasDetalhamento(h: HistoricoDados, anos: AnoHistorico[]): CelulaForm[][] {
  const linhas: CelulaForm[][] = [];
  const pontos = (v: number | null) => formatarNotaBoletim(v).replace(/,00$/, '');
  linhas.push([cab('Área de Conhecimento', 1, 7.5), cab('Componente Curricular', 1, 7.5),
    ...anos.map((a) => cab(`${a.etapaEnsino || 'Etapa'} · ${a.anoLetivo}${a.turno ? ` · ${a.turno}` : ''}`, 4, 7.5))]);
  linhas.push([cab('', 1, 7), cab('', 1, 7),
    ...anos.flatMap(() => [cab('Pontos', 1, 7), cab('Carga Horária (HH:MM)', 1, 6.5),
      cab('Nº de Faltas', 1, 7), cab('% Freq.', 1, 7)])]);
  let indiceLinha = 0;
  for (const grupo of agruparLinhasHistorico(h)) {
    grupo.linhas.forEach((l, i) => {
      const fundoLinha = indiceLinha % 2 === 1 ? 'F4F7FB' : undefined;
      indiceLinha += 1;
      linhas.push([
        cel(i === 0 ? grupo.area : '', { neg: true, fundo: 'FFFFFF', tamanho: 7.5 }),
        cel(l.disciplina, { neg: true, fundo: fundoLinha, tamanho: 8.5 }),
        ...anos.flatMap((a) => (a.anoLetivo === h.anoLetivo
          ? [cel(pontos(l.total), { neg: true, alinhamento: 'centro', fundo: fundoLinha, tamanho: 9 }),
             cel(formatarCargaHorariaHHMM(l.cargaHorariaMinutos), { alinhamento: 'centro', fundo: fundoLinha }),
             cel(l.faltasTotal === null ? '—' : String(l.faltasTotal), { alinhamento: 'centro', fundo: fundoLinha }),
             cel(formatarFrequenciaBoletim(l.frequenciaTotal), { alinhamento: 'centro', fundo: fundoLinha })]
          : [cel('—', { alinhamento: 'centro', fundo: fundoLinha }), cel('—', { alinhamento: 'centro', fundo: fundoLinha }),
             cel('—', { alinhamento: 'centro', fundo: fundoLinha }), cel('—', { alinhamento: 'centro', fundo: fundoLinha })])),
      ]);
    });
  }
  const total = (rotuloLinha: string, valorAtual: string, resultadoPorAno = false) => [
    cel(rotuloLinha, { neg: true, fundo: 'FFFFFF', span: 2, tamanho: 8.5 }),
    ...anos.map((a) => cel(
      a.anoLetivo === h.anoLetivo ? valorAtual : (resultadoPorAno ? (a.resultado || '—') : '—'),
      { neg: true, alinhamento: 'centro', span: 4, fundo: 'F4F7FB' })),
  ];
  linhas.push(total('Total de Carga Horária Anual (HH:MM)',
    formatarCargaHorariaHHMM(h.totalCargaHorariaMinutos)));
  linhas.push(total('Total de Dias Letivos', h.diasLetivos ? String(h.diasLetivos) : '—'));
  linhas.push(total('Dias com Frequência', h.diasPresenca ? String(h.diasPresenca) : '—'));
  linhas.push(total('Dias com Falta', h.diasFalta ? String(h.diasFalta) : '—'));
  linhas.push(total('Total de Faltas', h.totalFaltas === null ? '—' : String(h.totalFaltas)));
  linhas.push(total('% de Frequência', formatarFrequenciaBoletim(h.frequenciaTotal)));
  linhas.push(total('Resultado Final', h.resultadoFinal || '—', true));
  return linhas;
}

export function gerarPdfHistoricos(historicos: HistoricoDados[]): Blob {
  const LARGURA = 841.89; const ALTURA = 595.28; const MARGEM = 32;
  const util = LARGURA - MARGEM * 2;
  const paginas: string[][] = [];
  for (const h of historicos) {
    const anos = anosDoHistorico(h);
    let comandos: string[] = [];
    faixaPdf(comandos, LARGURA, ALTURA);
    let y = ALTURA - 30;
    textoPdf(comandos, h.escola.nome, MARGEM, y, 13, true, 'centro', util); y -= 15;
    textoPdf(comandos, `FICHA ANUAL DO ALUNO${h.etapaAgregada ? ` - ${h.etapaAgregada.toLocaleUpperCase('pt-BR')}` : ''}`,
      MARGEM, y, 15, true, 'centro', util); y -= 10;
    const largId = [util * 0.16, util * 0.34, util * 0.16, util * 0.34];
    y = tabelaPdf(comandos, MARGEM, y, largId, [
      [rot('Unidade Escolar'), cel(ni(h.escola.nome), { span: 3 })],
      [rot('Endereço'), cel(ni(h.escola.endereco), { span: 3 })],
      [rot('Município/UF'), cel(ni([h.escola.municipio, h.escola.uf].filter(Boolean).join(' - '))),
       rot('Código INEP'), cel(ni(h.escola.codigoInep))],
    ], 12.5);
    y -= 5;
    y = tabelaPdf(comandos, MARGEM, y, largId, [
      [rot('Estudante'), cel(h.alunoNome, { neg: true, span: 3 })],
      [rot('Filiação 1'), cel(ni(h.filiacao1)), rot('Filiação 2'), cel(ni(h.filiacao2))],
      [rot('CPF'), cel(ni(h.cpf)), rot('Data de Nascimento'), cel(ni(h.alunoNascimento))],
      [rot('Naturalidade'), cel(ni(h.naturalidade)), rot('Nacionalidade'), cel(ni(h.nacionalidade))],
      [rot('ID matrícula'), cel(ni(h.idMatricula)), rot('Turma / Turno'),
       cel(`${h.turmaNome}${h.turno ? ` · ${h.turno}` : ''}`)],
    ], 12.5);
    y -= 5;
    y = tabelaPdf(comandos, MARGEM, y, largId, [
      [rot('Tipo de ensino'), cel(ni(h.tipoEnsino)), rot('Etapa agregada'), cel(ni(h.etapaAgregada))],
      [rot('Etapa de ensino'), cel(ni(h.etapaEnsino)), rot('Ano letivo'), cel(String(h.anoLetivo))],
    ], 12.5);
    y -= 11;
    textoPdf(comandos, 'DETALHAMENTO DO CURSO', MARGEM, y, 10, true, 'centro', util); y -= 6;
    const larguraAno = Math.min(292, (util - 400) / Math.max(anos.length, 1));
    const resto = util - larguraAno * anos.length;
    const largDet = [resto * 0.45, resto * 0.55,
      ...anos.flatMap(() => [larguraAno * 0.22, larguraAno * 0.32, larguraAno * 0.25, larguraAno * 0.21])];
    y = tabelaPdf(comandos, MARGEM, y, largDet, linhasDetalhamento(h, anos), 11.8);
    // Trajetória, critérios e assinaturas: página seguinte se não couber.
    if (y < 148) { paginas.push(comandos); comandos = []; faixaPdf(comandos, LARGURA, ALTURA); y = ALTURA - 40; }
    y -= 12;
    textoPdf(comandos, 'TRAJETÓRIA ESCOLAR', MARGEM, y, 10, true, 'centro', util); y -= 6;
    const largTraj = [0.16, 0.12, 0.12, 0.12, 0.14, 0.14, 0.20].map((f) => util * f);
    y = tabelaPdf(comandos, MARGEM, y, largTraj, [
      ['Etapa de ensino', 'Ano letivo', 'Turma', 'Turno', 'Situação', 'Resultado', 'Unidade Escolar'].map((c) => cab(c)),
      ...h.trajetoria.map((t) => [t.etapaEnsino, String(t.anoLetivo), t.turma, t.turno,
        t.situacao, t.resultado, `${t.escola}${t.municipioUf ? ` · ${t.municipioUf}` : ''}`]
        .map((v) => cel(v || '—', { alinhamento: 'centro' }))),
    ], 12.5);
    y -= 14;
    textoPdf(comandos, 'Critérios de avaliação: ano letivo em 3 trimestres (30 + 30 + 40 pontos); escala de 0 a 100, mínimo de 60 pontos por componente e 75% de frequência para aprovação.',
      MARGEM, y, 8, false); y -= 11;
    textoPdf(comandos, 'Legenda: AP = Aprovado · RC = Recuperação · RF = Reclassificação (frequência) · RP = Reprovado · INC = Incompleto (período sem nota oficial).',
      MARGEM, y, 8, false); y -= 11;
    for (const obs of h.observacoes) { textoPdf(comandos, `Observações: ${obs}`, MARGEM, y, 8, false); y -= 11; }
    y -= 8;
    const localData = [[h.escola.municipio, h.escola.uf].filter(Boolean).join(' - '),
      dataExtenso(h.dataEmissao)].filter(Boolean).join(', ');
    textoPdf(comandos, `${localData}.`, MARGEM, y, 9.5, false, 'direita', util); y -= 34;
    const metade = util / 2;
    textoPdf(comandos, '________________________________________', MARGEM, y, 10, false, 'centro', metade);
    textoPdf(comandos, '________________________________________', MARGEM + metade, y, 10, false, 'centro', metade);
    y -= 13;
    textoPdf(comandos, h.secretarioNome || 'Secretário(a) Escolar', MARGEM, y, 9, true, 'centro', metade);
    textoPdf(comandos, h.diretorNome || 'Diretor(a) Escolar', MARGEM + metade, y, 9, true, 'centro', metade);
    y -= 11;
    textoPdf(comandos, `Secretário(a) Escolar${h.secretarioRegistro ? ` - Reg. nº ${h.secretarioRegistro}` : ''}`,
      MARGEM, y, 8.5, false, 'centro', metade);
    textoPdf(comandos, `Diretor(a) Escolar${h.diretorRegistro ? ` - Reg. nº ${h.diretorRegistro}` : ''}`,
      MARGEM + metade, y, 8.5, false, 'centro', metade);
    y -= 20;
    textoPdf(comandos, h.codigoVerificacao
      ? `Autenticidade: ${h.codigoVerificacao} | ${h.urlValidacao}`
      : 'Autenticidade: código gerado ao emitir o documento.', MARGEM, y, 8, false, 'centro', util, '555F6E');
    paginas.push(comandos);
  }
  return montarPdfFormulario(paginas, LARGURA, ALTURA);
}

// ---- DOCX em tabelas (mesmo formulário da prévia/PDF) ----

function paragrafoDocx(t: string, tam = 10, neg = false, centro = false, cor = ''): string {
  return '<w:p><w:pPr>' + `<w:jc w:val="${centro ? 'center' : 'left'}"/>`
    + '<w:spacing w:after="40" w:line="280" w:lineRule="auto"/></w:pPr><w:r><w:rPr>'
    + '<w:rFonts w:ascii="Arial" w:hAnsi="Arial"/>' + (neg ? '<w:b/>' : '')
    + (cor ? `<w:color w:val="${cor}"/>` : '')
    + `<w:sz w:val="${Math.round(tam * 2)}"/></w:rPr><w:t xml:space="preserve">${escaparXml(t)}</w:t></w:r></w:p>`;
}
function tabelaDocx(linhas: CelulaForm[][]): string {
  const celula = (c: CelulaForm) => '<w:tc><w:tcPr>'
    + (c.span && c.span > 1 ? `<w:gridSpan w:val="${c.span}"/>` : '')
    + (c.fundo ? `<w:shd w:fill="${c.fundo}"/>` : '')
    + '<w:tcBorders>' + ['top', 'left', 'bottom', 'right']
      .map((l) => `<w:${l} w:val="single" w:sz="4" w:color="73859E"/>`).join('')
    + '</w:tcBorders><w:tcMar><w:left w:w="60" w:type="dxa"/><w:right w:w="60" w:type="dxa"/></w:tcMar></w:tcPr>'
    + paragrafoDocx(c.texto, c.tamanho ?? 9, Boolean(c.neg), c.alinhamento === 'centro', c.cor ?? '')
    + '</w:tc>';
  return '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/>'
    + '<w:tblLayout w:type="autofit"/></w:tblPr>'
    + linhas.map((l) => `<w:tr>${l.map(celula).join('')}</w:tr>`).join('') + '</w:tbl>';
}
function docxFormulario(corpo: string[], paisagem: boolean): Blob {
  const documentoXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
    + corpo.join('')
    + (paisagem
      ? '<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>'
      : '<w:sectPr><w:pgSz w:w="11906" w:h="16838" w:orient="portrait"/>')
    + '<w:pgMar w:top="600" w:right="600" w:bottom="600" w:left="600"/></w:sectPr>'
    + '</w:body></w:document>';
  const tiposXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    + '<Default Extension="xml" ContentType="application/xml"/>'
    + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
    + '</Types>';
  const relsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
    + '</Relationships>';
  const relsDocumentoXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';
  return zipArmazenado([
    { nome: '[Content_Types].xml', conteudo: tiposXml },
    { nome: '_rels/.rels', conteudo: relsXml },
    { nome: 'word/document.xml', conteudo: documentoXml },
    { nome: 'word/_rels/document.xml.rels', conteudo: relsDocumentoXml },
  ]);
}

export function gerarDocxHistoricos(historicos: HistoricoDados[]): Blob {
  const corpo: string[] = [];
  historicos.forEach((h, indice) => {
    if (indice > 0) corpo.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
    const anos = anosDoHistorico(h);
    corpo.push(paragrafoDocx(h.escola.nome, 13, true, true));
    corpo.push(paragrafoDocx(
      `FICHA ANUAL DO ALUNO${h.etapaAgregada ? ` - ${h.etapaAgregada.toLocaleUpperCase('pt-BR')}` : ''}`,
      15, true, true));
    corpo.push(tabelaDocx([
      [rot('Unidade Escolar'), cel(ni(h.escola.nome), { span: 3 })],
      [rot('Endereço'), cel(ni(h.escola.endereco), { span: 3 })],
      [rot('Município/UF'), cel(ni([h.escola.municipio, h.escola.uf].filter(Boolean).join(' - '))),
       rot('Código INEP'), cel(ni(h.escola.codigoInep))],
    ]));
    corpo.push(tabelaDocx([
      [rot('Estudante'), cel(h.alunoNome, { neg: true, span: 3 })],
      [rot('Filiação 1'), cel(ni(h.filiacao1)), rot('Filiação 2'), cel(ni(h.filiacao2))],
      [rot('CPF'), cel(ni(h.cpf)), rot('Data de Nascimento'), cel(ni(h.alunoNascimento))],
      [rot('Naturalidade'), cel(ni(h.naturalidade)), rot('Nacionalidade'), cel(ni(h.nacionalidade))],
      [rot('ID matrícula'), cel(ni(h.idMatricula)), rot('Turma / Turno'),
       cel(`${h.turmaNome}${h.turno ? ` · ${h.turno}` : ''}`)],
    ]));
    corpo.push(tabelaDocx([
      [rot('Tipo de ensino'), cel(ni(h.tipoEnsino)), rot('Etapa agregada'), cel(ni(h.etapaAgregada))],
      [rot('Etapa de ensino'), cel(ni(h.etapaEnsino)), rot('Ano letivo'), cel(String(h.anoLetivo))],
    ]));
    corpo.push(paragrafoDocx('DETALHAMENTO DO CURSO', 11, true, true));
    corpo.push(tabelaDocx(linhasDetalhamento(h, anos)));
    corpo.push(paragrafoDocx('TRAJETÓRIA ESCOLAR', 11, true, true));
    corpo.push(tabelaDocx([
      ['Etapa de ensino', 'Ano letivo', 'Turma', 'Turno', 'Situação', 'Resultado', 'Unidade Escolar'].map((c) => cab(c)),
      ...h.trajetoria.map((t) => [t.etapaEnsino, String(t.anoLetivo), t.turma, t.turno,
        t.situacao, t.resultado, `${t.escola}${t.municipioUf ? ` · ${t.municipioUf}` : ''}`]
        .map((v) => cel(v || '—', { alinhamento: 'centro' }))),
    ]));
    corpo.push(paragrafoDocx('Critérios de avaliação: ano letivo em 3 trimestres (30 + 30 + 40 pontos); escala de 0 a 100, mínimo de 60 pontos por componente e 75% de frequência para aprovação.', 9));
    corpo.push(paragrafoDocx('Legenda: AP = Aprovado · RC = Recuperação · RF = Reclassificação (frequência) · RP = Reprovado · INC = Incompleto (período sem nota oficial).', 9));
    for (const obs of h.observacoes) corpo.push(paragrafoDocx(`Observações: ${obs}`, 9));
    const localData = [[h.escola.municipio, h.escola.uf].filter(Boolean).join(' - '),
      dataExtenso(h.dataEmissao)].filter(Boolean).join(', ');
    corpo.push(paragrafoDocx(`${localData}.`, 10, false, true));
    corpo.push(tabelaDocx([[
      cel(`${h.secretarioNome}\nSecretário(a) Escolar${h.secretarioRegistro ? ` - Reg. nº ${h.secretarioRegistro}` : ''}`,
        { alinhamento: 'centro' }),
      cel(`${h.diretorNome}\nDiretor(a) Escolar${h.diretorRegistro ? ` - Reg. nº ${h.diretorRegistro}` : ''}`,
        { alinhamento: 'centro' }),
    ]]));
    corpo.push(paragrafoDocx(h.codigoVerificacao
      ? `Autenticidade: ${h.codigoVerificacao} | ${h.urlValidacao}`
      : 'Autenticidade: código gerado ao emitir o documento.', 8.5, false, true, '555F6E'));
  });
  return docxFormulario(corpo, true);
}



// ------------------------------------------------------------------
// Histórico Escolar (modelo MG da imagem): escola, aluno e, ano a
// ano, bloco com estabelecimento/município/estado, tipo de ensino,
// etapa agregada e etapa de ensino separados, mínimo para promoção
// (média anual daquele ano) e frequência mínima, dias letivos,
// carga horária total, tabela com disciplinas em colunas e linhas
// de aproveitamento por período, carga horária, faltas em horas e
// situação, observação de cada ano e assinaturas. Corpo Times 12,
// tabelas Arial 10/11. Ano sem consolidação sai sem nota inventada.
// ------------------------------------------------------------------

const fmtNotaHist = (v: number | null) =>
  v === null ? '—' : v.toFixed(2).replace('.', ',').replace(/,00$/, '');
const situacaoDisciplinaAno = (d: DisciplinaAnoHistorico, minimo: number | null) =>
  d.total === null ? 'INC' : minimo !== null && d.total < minimo ? 'RP' : 'AP';

function linhasAnoHistorico(ano: AnoDetalheHistorico): CelulaForm[][] {
  const discs = ano.disciplinas;
  if (!discs.length) {
    return [[cel(ano.observacao || 'FALTA DE DADOS REFERENTE A ANOS ANTERIORES.',
      { span: 2, tamanho: 10, alinhamento: 'centro' })]];
  }
  const cabDisc = (nome: string) => cel(nome.toLocaleUpperCase('pt-BR'),
    { neg: true, fundo: 'FFFFFF', cor: '000000', alinhamento: 'centro', tamanho: 7.5 });
  const linhas: CelulaForm[][] = [
    [cab('APROVEITAMENTO', 1, 8), ...discs.map((d) => cabDisc(d.disciplina)),
     cab('CARGA HORÁRIA TOTAL (HH:MM)', 1, 7.5)],
  ];
  ano.periodos.forEach((per, i) => {
    linhas.push([
      cel(per.nome.toLocaleUpperCase('pt-BR'), { neg: true, fundo: 'FFFFFF', tamanho: 9 }),
      ...discs.map((d) => cel(fmtNotaHist(d.notas[i] ?? null),
        { alinhamento: 'centro', tamanho: 10 })),
      cel(i === 0 ? formatarCargaHorariaHHMM(ano.totalCargaMinutos) : '',
        { neg: true, alinhamento: 'centro', tamanho: 10 }),
    ]);
  });
  linhas.push([
    cel('TOTAL ANUAL', { neg: true, fundo: 'FFFFFF', tamanho: 9 }),
    ...discs.map((d) => cel(fmtNotaHist(d.total),
      { neg: true, alinhamento: 'centro', tamanho: 10 })),
    cel('', { tamanho: 10 }),
  ]);
  linhas.push([
    cel('CARGA HORÁRIA (HH:MM)', { neg: true, fundo: 'FFFFFF', tamanho: 9 }),
    ...discs.map((d) => cel(formatarCargaHorariaHHMM(d.cargaMinutos),
      { alinhamento: 'centro', tamanho: 10 })),
    cel(formatarCargaHorariaHHMM(ano.totalCargaMinutos),
      { neg: true, alinhamento: 'centro', tamanho: 10 }),
  ]);
  linhas.push([
    cel('FALTAS (HORAS)', { neg: true, fundo: 'FFFFFF', tamanho: 9 }),
    ...discs.map((d) => cel(d.faltas === null ? '—'
      : `${formatarCargaHorariaHHMM(d.faltasMinutos)} (${d.faltas})`,
      { alinhamento: 'centro', tamanho: 9.5 })),
    cel(formatarCargaHorariaHHMM(ano.totalFaltasMinutos),
      { neg: true, alinhamento: 'centro', tamanho: 10 }),
  ]);
  linhas.push([
    cel('SITUAÇÃO', { neg: true, fundo: 'FFFFFF', tamanho: 9 }),
    ...discs.map((d) => cel(situacaoDisciplinaAno(d, ano.minimoPromocao),
      { neg: true, alinhamento: 'centro', tamanho: 10 })),
    cel(ano.resultado || ano.situacao || '—', { neg: true, alinhamento: 'centro', tamanho: 9.5 }),
  ]);
  return linhas;
}

const rotuloMinimoPromocao = (ano: AnoDetalheHistorico) =>
  ano.minimoPromocao === null ? 'Não informado'
    : `${fmtNotaHist(ano.minimoPromocao)} pontos · frequência mínima de ${ano.frequenciaMinima}%`;

export function gerarPdfHistoricoEscolar(historicos: HistoricoDados[]): Blob {
  const LARGURA = 841.89; const ALTURA = 595.28; const MARGEM = 32;
  const util = LARGURA - MARGEM * 2;
  const paginas: string[][] = [];
  for (const h of historicos) {
    let comandos: string[] = [];
    let y = ALTURA - 30;
    const novaPagina = () => {
      paginas.push(comandos); comandos = []; y = ALTURA - 40;
    };
    textoPdf(comandos, h.escola.nome, MARGEM, y, 13, true, 'centro', util); y -= 16;
    textoPdf(comandos, `HISTÓRICO ESCOLAR${h.etapaAgregada ? ` - ${h.etapaAgregada.toLocaleUpperCase('pt-BR')}` : ''}`,
      MARGEM, y, 15, true, 'centro', util); y -= 11;
    const largId = [util * 0.16, util * 0.34, util * 0.16, util * 0.34];
    y = tabelaPdf(comandos, MARGEM, y, largId, [
      [rot('Escola emitente'), cel(ni(h.escola.nome), { span: 3, tamanho: 10 })],
      [rot('Endereço'), cel(ni(h.escola.endereco), { span: 3, tamanho: 10 })],
      [rot('Município/UF'), cel(ni([h.escola.municipio, h.escola.uf].filter(Boolean).join(' - ')), { tamanho: 10 }),
       rot('Código INEP'), cel(ni(h.escola.codigoInep), { tamanho: 10 })],
    ], 14);
    y -= 5;
    y = tabelaPdf(comandos, MARGEM, y, largId, [
      [rot('Estudante'), cel(h.alunoNome, { neg: true, span: 3, tamanho: 11 })],
      [rot('Filiação 1'), cel(ni(h.filiacao1), { tamanho: 10 }),
       rot('Filiação 2'), cel(ni(h.filiacao2), { tamanho: 10 })],
      [rot('Nascimento'), cel(ni(h.alunoNascimento), { tamanho: 10 }),
       rot('Naturalidade'), cel(ni(h.naturalidade), { tamanho: 10 })],
      [rot('Nacionalidade'), cel(ni(h.nacionalidade), { tamanho: 10 }),
       rot('CPF'), cel(ni(h.cpf), { tamanho: 10 })],
    ], 14);
    const anos = h.anosDetalhe.length ? h.anosDetalhe : [];
    for (const ano of anos) {
      const alturaBloco = 118 + (ano.periodos.length + 5) * 14;
      if (y - alturaBloco < 46) novaPagina();
      y -= 14;
      textoPdf(comandos,
        `${ano.etapaEnsino || 'Etapa'}${ano.anoLetivo ? ` - Ano ${ano.anoAdministrativo ? 'administrativo' : 'letivo'} de ${ano.anoLetivo}` : ''}${ano.turma ? ` · Turma ${ano.turma}` : ''}${ano.turno ? ` · ${ano.turno}` : ''}`,
        MARGEM, y, 11.5, true); y -= 6;
      y = tabelaPdf(comandos, MARGEM, y, largId, [
        [rot('Estabelecimento'), cel(ni(ano.escola), { tamanho: 10 }),
         rot('Município/Estado'), cel(ni(ano.municipioUf), { tamanho: 10 })],
        [rot('Tipo de ensino'), cel(ni(ano.tipoEnsino), { tamanho: 10 }),
         rot('Etapa agregada'), cel(ni(ano.etapaAgregada), { tamanho: 10 })],
        [rot('Etapa de ensino'), cel(ni(ano.etapaEnsino), { tamanho: 10 }),
         rot(ano.anoAdministrativo ? 'Ano administrativo' : 'Ano letivo'), cel(ano.anoLetivo ? String(ano.anoLetivo) : '—', { tamanho: 10 })],
        [rot('Mínimo para promoção'), cel(rotuloMinimoPromocao(ano), { tamanho: 10 }),
         rot('Dias letivos anuais'), cel(ano.diasLetivos ? String(ano.diasLetivos) : '—', { tamanho: 10 })],
        [rot('Carga horária anual'), cel(formatarCargaHorariaHHMM(ano.totalCargaMinutos), { tamanho: 10 }),
         rot('Situação final'), cel(ano.resultado || ano.situacao || '—', { tamanho: 10 })],
      ], 14);
      y -= 5;
      const nDisc = Math.max(ano.disciplinas.length, 1);
      const largRot = util * 0.17; const largTotal = util * 0.11;
      const largDisc = (util - largRot - largTotal) / nDisc;
      const larguras = ano.disciplinas.length
        ? [largRot, ...ano.disciplinas.map(() => largDisc), largTotal]
        : [util * 0.5, util * 0.5];
      y = tabelaPdf(comandos, MARGEM, y, larguras, linhasAnoHistorico(ano), 14);
      y -= 13;
      textoPdf(comandos, `OBS.: ${ano.observacao || '—'}`, MARGEM, y, 9.5, false);
    }
    if (!anos.length) {
      y -= 16;
      textoPdf(comandos, 'Sem matrícula registrada nesta escola.', MARGEM, y, 11, false);
    }
    if (y < 150) novaPagina();
    y -= 16;
    textoPdf(comandos, 'Observações: AP = Aprovado · RP = Reprovado. Faltas em horas (HH:MM) e, entre parênteses, a quantidade de faltas.',
      MARGEM, y, 9, false); y -= 12;
    for (const obs of h.observacoes) { textoPdf(comandos, obs, MARGEM, y, 9, false); y -= 12; }
    y -= 6;
    const localData = [[h.escola.municipio, h.escola.uf].filter(Boolean).join(' - '),
      dataExtenso(h.dataEmissao)].filter(Boolean).join(', ');
    textoPdf(comandos, `${localData}.`, MARGEM, y, 11, false, 'direita', util); y -= 36;
    const metade = util / 2;
    textoPdf(comandos, '________________________________________', MARGEM, y, 11, false, 'centro', metade);
    textoPdf(comandos, '________________________________________', MARGEM + metade, y, 11, false, 'centro', metade);
    y -= 14;
    textoPdf(comandos, h.secretarioNome || 'Secretário(a) Escolar', MARGEM, y, 10.5, true, 'centro', metade);
    textoPdf(comandos, h.diretorNome || 'Diretor(a) Escolar', MARGEM + metade, y, 10.5, true, 'centro', metade);
    y -= 12;
    textoPdf(comandos, `Assinatura do(a) Secretário(a) - Nº REG ou AUT${h.secretarioRegistro ? `: ${h.secretarioRegistro}` : ''}`,
      MARGEM, y, 9.5, false, 'centro', metade);
    textoPdf(comandos, `Assinatura do(a) Diretor(a) - Nº REG ou AUT${h.diretorRegistro ? `: ${h.diretorRegistro}` : ''}`,
      MARGEM + metade, y, 9.5, false, 'centro', metade);
    y -= 20;
    textoPdf(comandos, h.codigoVerificacao
      ? `Código de verificação: ${h.codigoVerificacao} | ${h.urlValidacao}`
      : 'Código de verificação gerado na emissão.', MARGEM, y, 9, false, 'centro', util, '555F6E');
    paginas.push(comandos);
  }
  return montarPdfFormulario(paginas, LARGURA, ALTURA);
}

export function gerarDocxHistoricoEscolar(historicos: HistoricoDados[]): Blob {
  const corpo: string[] = [];
  historicos.forEach((h, indice) => {
    if (indice > 0) corpo.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
    corpo.push(paragrafoDocx(h.escola.nome, 13, true, true));
    corpo.push(paragrafoDocx(
      `HISTÓRICO ESCOLAR${h.etapaAgregada ? ` - ${h.etapaAgregada.toLocaleUpperCase('pt-BR')}` : ''}`,
      15, true, true));
    corpo.push(tabelaDocx([
      [rot('Escola emitente'), cel(ni(h.escola.nome), { span: 3, tamanho: 10 })],
      [rot('Endereço'), cel(ni(h.escola.endereco), { span: 3, tamanho: 10 })],
      [rot('Município/UF'), cel(ni([h.escola.municipio, h.escola.uf].filter(Boolean).join(' - ')), { tamanho: 10 }),
       rot('Código INEP'), cel(ni(h.escola.codigoInep), { tamanho: 10 })],
    ]));
    corpo.push(tabelaDocx([
      [rot('Estudante'), cel(h.alunoNome, { neg: true, span: 3, tamanho: 11 })],
      [rot('Filiação 1'), cel(ni(h.filiacao1), { tamanho: 10 }),
       rot('Filiação 2'), cel(ni(h.filiacao2), { tamanho: 10 })],
      [rot('Nascimento'), cel(ni(h.alunoNascimento), { tamanho: 10 }),
       rot('Naturalidade'), cel(ni(h.naturalidade), { tamanho: 10 })],
      [rot('Nacionalidade'), cel(ni(h.nacionalidade), { tamanho: 10 }),
       rot('CPF'), cel(ni(h.cpf), { tamanho: 10 })],
    ]));
    for (const ano of h.anosDetalhe) {
      corpo.push(paragrafoDocx(
        `${ano.etapaEnsino || 'Etapa'}${ano.anoLetivo ? ` - Ano ${ano.anoAdministrativo ? 'administrativo' : 'letivo'} de ${ano.anoLetivo}` : ''}${ano.turma ? ` · Turma ${ano.turma}` : ''}${ano.turno ? ` · ${ano.turno}` : ''}`,
        12, true));
      corpo.push(tabelaDocx([
        [rot('Estabelecimento'), cel(ni(ano.escola), { tamanho: 10 }),
         rot('Município/Estado'), cel(ni(ano.municipioUf), { tamanho: 10 })],
        [rot('Tipo de ensino'), cel(ni(ano.tipoEnsino), { tamanho: 10 }),
         rot('Etapa agregada'), cel(ni(ano.etapaAgregada), { tamanho: 10 })],
        [rot('Etapa de ensino'), cel(ni(ano.etapaEnsino), { tamanho: 10 }),
         rot(ano.anoAdministrativo ? 'Ano administrativo' : 'Ano letivo'), cel(ano.anoLetivo ? String(ano.anoLetivo) : '—', { tamanho: 10 })],
        [rot('Mínimo para promoção'), cel(rotuloMinimoPromocao(ano), { tamanho: 10 }),
         rot('Dias letivos anuais'), cel(ano.diasLetivos ? String(ano.diasLetivos) : '—', { tamanho: 10 })],
        [rot('Carga horária anual'), cel(formatarCargaHorariaHHMM(ano.totalCargaMinutos), { tamanho: 10 }),
         rot('Situação final'), cel(ano.resultado || ano.situacao || '—', { tamanho: 10 })],
      ]));
      corpo.push(tabelaDocx(linhasAnoHistorico(ano)));
      corpo.push(paragrafoDocx(`OBS.: ${ano.observacao || '—'}`, 10));
    }
    if (!h.anosDetalhe.length) corpo.push(paragrafoDocx('Sem matrícula registrada nesta escola.', 12));
    corpo.push(paragrafoDocx('Observações: AP = Aprovado · RP = Reprovado. Faltas em horas (HH:MM) e, entre parênteses, a quantidade de faltas.', 10));
    for (const obs of h.observacoes) corpo.push(paragrafoDocx(obs, 10));
    const localData = [[h.escola.municipio, h.escola.uf].filter(Boolean).join(' - '),
      dataExtenso(h.dataEmissao)].filter(Boolean).join(', ');
    corpo.push(paragrafoDocx(`${localData}.`, 12, false, true));
    corpo.push(tabelaDocx([[
      cel(`${h.secretarioNome}\nAssinatura do(a) Secretário(a) - Nº REG ou AUT${h.secretarioRegistro ? `: ${h.secretarioRegistro}` : ''}`,
        { alinhamento: 'centro', tamanho: 10 }),
      cel(`${h.diretorNome}\nAssinatura do(a) Diretor(a) - Nº REG ou AUT${h.diretorRegistro ? `: ${h.diretorRegistro}` : ''}`,
        { alinhamento: 'centro', tamanho: 10 }),
    ]]));
    corpo.push(paragrafoDocx(h.codigoVerificacao
      ? `Código de verificação: ${h.codigoVerificacao} | ${h.urlValidacao}`
      : 'Código de verificação gerado na emissão.', 9, false, true, '555F6E'));
  });
  return docxFormulario(corpo, true);
}


// ------------------------------------------------------------------
// Declaração de Transferência (texto especificado pelo Henrique):
// requerente, parentesco e escola de destino obrigatórios,
// situação escolhida entre cursando/aprovado/reprovado/resultado
// pendente, documentos que seguem, data do histórico e fundamento.
// Filiação 1/2 no corpo; mãe/pai só como parentesco escolhido do
// requerente. Situação incompatível com matrícula/encerramento
// real vira pendência na tela, sem forçar o documento.
// ------------------------------------------------------------------

export type SituacaoTransferencia = 'cursando' | 'aprovado' | 'reprovado' | 'pendente';

export const ROTULO_SITUACAO_TRANSFERENCIA: Record<SituacaoTransferencia, string> = {
  cursando: 'Cursando',
  aprovado: 'Aprovado(a)',
  reprovado: 'Reprovado(a)',
  pendente: 'Resultado final pendente',
};

export interface CamposTransferencia {
  requerenteNome: string;
  requerenteParentesco: string; // Filiação 1/2, mãe, pai, responsável legal, próprio(a) estudante
  dataPedido: string; // DD/MM/AAAA
  escolaDestino: string; // obrigatório, pedido na tela 3
  situacao: SituacaoTransferencia | '';
  dataFrequencia: string; // DD/MM/AAAA, situação cursando
  pendenciaTipo: string; // conselho de classe | recuperação, situação pendente
  documentosAnexos: string;
  dataHistorico: string; // DD/MM/AAAA
  fundamento: string; // regimento escolar | norma do sistema de ensino
}

export interface TransferenciaDados {
  escola: EscolaDocumento;
  alunoId: string;
  alunoNome: string;
  alunoNascimento: string;
  filiacao1: string;
  filiacao2: string;
  anoSerie: string;
  etapaAgregada: string;
  turmaNome: string;
  turno: string;
  anoLetivo: number;
  campos: CamposTransferencia;
  dataEmissao: string;
  diretorNome: string;
  diretorRegistro: string;
  codigoVerificacao: string;
  urlValidacao: string;
}

/**
 * Matrícula encerrada é diferente de documento concluído:
 * transferência só imprime depois do encerramento da matrícula;
 * conclusão/certificado só depois da conclusão do ano letivo.
 */
export function matriculaEncerradaDocumento(aluno: AlunoDocumento): boolean {
  return Boolean(aluno.situacaoEncerramento)
    || /^(encerrada|conclu[ií]da|transferida|cancelada|abandono|falecido)$/i
      .test(aluno.situacaoMatricula.trim());
}

/** Situação escolhida confere com a matrícula/encerramento real? */
export function pendenciaSituacaoTransferencia(
  aluno: AlunoDocumento,
  situacao: SituacaoTransferencia | '',
): string {
  if (!situacao) return '';
  const aprovado = /aprovado/i.test(aluno.situacaoEncerramento);
  const reprovado = /reprovado/i.test(aluno.situacaoEncerramento);
  if (!matriculaEncerradaDocumento(aluno)) {
    return `transferência de ${aluno.nome}: impressão só com matrícula ENCERRADA`;
  }
  if (situacao === 'aprovado' && !aprovado) {
    return `situação de ${aluno.nome}: aprovado(a) exige encerramento aprovado no ano`;
  }
  if (situacao === 'reprovado' && !reprovado) {
    return `situação de ${aluno.nome}: reprovado(a) exige encerramento reprovado no ano`;
  }
  if (situacao === 'pendente' && (aprovado || reprovado)) {
    return `situação de ${aluno.nome}: já há resultado final no encerramento`;
  }
  return '';
}

const proximaEtapaTransferencia = (anoSerie: string, etapa: string): string => {
  if (ehUltimoDaEtapa(anoSerie, etapa)) {
    return /fundamental/i.test(etapa) ? '1ª série do Ensino Médio' : 'etapa seguinte';
  }
  return proximaSerie(anoSerie);
};

export function blocosTransferencia(d: TransferenciaDados): BlocoDocumento[] {
  const c = d.campos;
  const lacuna = '________';
  const blocos: BlocoDocumento[] = [];
  if (d.escola.nome) blocos.push({ tipo: 'cabecalho-nome', texto: d.escola.nome });
  if (d.escola.endereco) blocos.push({ tipo: 'cabecalho-linha', texto: d.escola.endereco });
  const municipioUf = [d.escola.municipio, d.escola.uf].filter(Boolean).join(' - ');
  if (municipioUf) blocos.push({ tipo: 'cabecalho-linha', texto: municipioUf });
  if (d.escola.codigoInep) {
    blocos.push({ tipo: 'cabecalho-linha', texto: `Código INEP: ${d.escola.codigoInep}` });
  }
  blocos.push({ tipo: 'titulo', texto: 'DECLARAÇÃO DE TRANSFERÊNCIA' });
  const filiacao = d.filiacao2
    ? `filho(a) de ${d.filiacao1} e ${d.filiacao2}`
    : `filho(a) de ${d.filiacao1}`;
  blocos.push({
    tipo: 'paragrafo',
    texto: `Declaramos que ${d.alunoNome}, nascido(a) em ${d.alunoNascimento || lacuna}, `
      + `${filiacao}, esteve matriculado(a) nesta escola no ${d.anoSerie || lacuna} `
      + `do ${d.etapaAgregada || lacuna}, turma ${d.turmaNome || lacuna}, `
      + `turno ${d.turno || lacuna}, no ano letivo de ${d.anoLetivo}, e que em `
      + `${c.dataPedido || lacuna} ${c.requerenteNome || lacuna}, `
      + `${c.requerenteParentesco || lacuna}, solicitou a transferência para `
      + `${c.escolaDestino || lacuna}.`,
  });
  blocos.push({ tipo: 'paragrafo', texto: 'Situação do(a) estudante na data do pedido:' });
  const marca = (opcao: SituacaoTransferencia) => (c.situacao === opcao ? '(X)' : '( )');
  blocos.push({
    tipo: 'paragrafo',
    texto: `${marca('cursando')} cursando o ano letivo, com frequência registrada até `
      + `${c.dataFrequencia || lacuna};`,
  });
  blocos.push({
    tipo: 'paragrafo',
    texto: `${marca('aprovado')} aprovado(a) no ${d.anoSerie || lacuna}, apto(a) a cursar o `
      + `${proximaEtapaTransferencia(d.anoSerie, d.etapaAgregada) || lacuna};`,
  });
  blocos.push({
    tipo: 'paragrafo',
    texto: `${marca('reprovado')} reprovado(a) no ${d.anoSerie || lacuna}, `
      + 'devendo cursá-lo novamente;',
  });
  blocos.push({
    tipo: 'paragrafo',
    texto: `${marca('pendente')} ano letivo encerrado, resultado final pendente de `
      + `${c.pendenciaTipo || 'conselho de classe ou recuperação'}.`,
  });
  blocos.push({
    tipo: 'paragrafo',
    texto: `Seguem com esta declaração: ${c.documentosAnexos || lacuna}.`,
  });
  blocos.push({
    tipo: 'paragrafo',
    texto: `O histórico escolar será entregue em ${c.dataHistorico || lacuna}, conforme `
      + `${c.fundamento || lacuna}. Esta declaração tem caráter provisório e será `
      + 'substituída pelo histórico escolar.',
  });
  const local = municipioUf ? `${municipioUf}, ` : '';
  blocos.push({ tipo: 'data', texto: `${local}${dataExtenso(d.dataEmissao)}.` });
  blocos.push({ tipo: 'assinatura', texto: d.diretorNome });
  blocos.push({ tipo: 'cargo', texto: `Diretor(a) Escolar – Reg. nº ${d.diretorRegistro}` });
  blocos.push({
    tipo: 'autenticidade',
    texto: d.codigoVerificacao
      ? `Autenticidade: ${d.codigoVerificacao} | ${d.urlValidacao}`
      : 'Autenticidade: código gerado ao emitir o documento.',
  });
  return blocos;
}

export function gerarPdfDeclaracoes(documentos: DeclaracaoDados[]): Blob {
  return gerarPdfBlocos(documentos.map(blocosDeclaracao));
}

export function gerarDocxDeclaracoes(documentos: DeclaracaoDados[]): Blob {
  return gerarDocxBlocos(documentos.map(blocosDeclaracao));
}

export function gerarPdfTransferencias(documentos: TransferenciaDados[]): Blob {
  return gerarPdfBlocos(documentos.map(blocosTransferencia));
}

export function gerarDocxTransferencias(documentos: TransferenciaDados[]): Blob {
  return gerarDocxBlocos(documentos.map(blocosTransferencia));
}

// ------------------------------------------------------------------
// Dados Gerais (pedido do Henrique): dados pessoais da ficha,
// matrículas de todos os anos nesta escola e dados da turma do
// ano letivo. Tudo real do cadastro, conferido no servidor pela
// Edge Function; campo vazio sai "Não informado", nada inventado.
// Filiação 1/2, sem rótulo de mãe/pai. Assinatura do diretor
// único com registro, igual à declaração e à transferência.
// ------------------------------------------------------------------

export interface MatriculaDadosGerais {
  anoLetivo: number;
  situacao: string;
  tipoMatricula: string;
  dataMatricula: string; // DD/MM/AAAA
  dataEncerramento: string; // DD/MM/AAAA
  motivoEncerramento: string;
  tipoEnsino: string;
  etapaAgregada: string;
  etapaEnsino: string;
  turno: string;
  turma: string;
  escolaOrigem: string;
  resultado: string;
}

export interface DadosGeraisDados {
  escola: EscolaDocumento;
  alunoId: string;
  alunoNome: string;
  pessoais: Array<[string, string]>;
  matriculas: MatriculaDadosGerais[];
  turmaAtual: Array<[string, string]>;
  situacaoEmissao: string; // texto da validação pública
  anoLetivo: number;
  dataEmissao: string;
  diretorNome: string;
  diretorRegistro: string;
  codigoVerificacao: string;
  urlValidacao: string;
}

/** Endereço da ficha pode vir texto ou JSON estruturado. */
const valorEndereco = (valor: unknown): string => {
  const bruto = texto(valor);
  if (!bruto.startsWith('{')) return bruto;
  try {
    const obj = JSON.parse(bruto) as Record<string, unknown>;
    return [obj.logradouro ?? obj.endereco ?? obj.rua, obj.numero, obj.bairro,
      obj.municipio ?? obj.cidade, obj.uf, obj.cep ? `CEP ${texto(obj.cep)}` : '']
      .map(texto).filter(Boolean).join(', ');
  } catch { return ''; }
};

export async function fetchDadosGerais(params: {
  escola: EscolaDocumento;
  escolaId: string;
  turma: TurmaDocumento;
  alunos: AlunoDocumento[];
  anoLetivo: number;
  diretor: DiretorDocumento;
  urlValidacao: string;
}): Promise<{ data: DadosGeraisDados[]; error: string | null }> {
  const { data, error } = await chamarFuncao({
    acao: 'dados_gerais', escolaId: params.escolaId,
    turmaId: params.turma.id, anoLetivo: params.anoLetivo,
    alunoIds: params.alunos.map((a) => a.id),
  });
  if (error || !data) {
    return { data: [], error: error || 'Erro ao carregar os dados gerais.' };
  }
  const diasPorAluno = new Map<string, any>(
    (freqRes.data?.alunos ?? []).map((a: any) => [String(a.id), a]),
  );
  const extras = new Map<string, any>(
    (data.alunos ?? []).map((a: any) => [String(a.id), a]),
  );
  const td = data.turmaDetalhes ?? {};
  const turmaAtual: Array<[string, string]> = ([
    ['Turma', params.turma.nomeSimples || params.turma.nome],
    ['Nome oficial', params.turma.nome],
    ['Código da turma', texto(td.codigo)],
    ['Tipo de turma', texto(td.tipoTurma)],
    ['Mediação didático-pedagógica', texto(td.mediacao)],
    ['Etapa agregada', params.turma.etapa],
    ['Etapa de ensino', params.turma.anoSerie],
    ['Turno', params.turma.turno],
    ['Dias de funcionamento', texto(td.diasSemana)],
    ['Horário', texto(td.horario)],
    ['Carga horária semanal', texto(td.cargaSemanal)],
    ['Número máximo de alunos', texto(td.numeroMaximo)],
    ['Local de funcionamento', texto(td.localFuncionamento)],
    ['Coordenador(a)/Supervisor(a)', texto(td.coordenador)],
    ['Ano letivo', String(params.anoLetivo)],
  ] as Array<[string, string]>)
    .map(([rotulo, valor]): [string, string] => [rotulo, valor || 'Não informado']);
  const documentos = params.alunos.map((aluno) => {
    const ex = extras.get(aluno.id) ?? {};
    const pessoais: Array<[string, string]> = ([
      ['Nome completo', aluno.nome],
      ['Data de nascimento', aluno.dataNascimento],
      ['Filiação 1', aluno.filiacao1],
      ['Filiação 2', aluno.filiacao2],
      ['CPF', texto(ex.cpf)],
      ['Código INEP', texto(ex.codigoInep)],
      ['ID matrícula', aluno.idMatricula],
      ['Sexo', texto(ex.sexo)],
      ['Cor/raça', texto(ex.corRaca)],
      ['Nacionalidade', texto(ex.nacionalidade)],
      ['País de origem', texto(ex.paisOrigem)],
      ['Naturalidade', texto(ex.naturalidade)],
      ['Endereço', valorEndereco(ex.endereco)],
      ['Telefone', texto(ex.telefone)],
      ['E-mail do responsável', texto(ex.emailResponsavel)],
      ['Escola anterior', texto(ex.escolaAnterior)],
      ['Transporte escolar', texto(ex.transporteEscolar)],
      ['Recebe benefícios de programas sociais',
        ex.beneficios === true ? 'Sim' : ex.beneficios === false ? 'Não' : ''],
      ['Necessidade especial', texto(ex.necessidadeEspecial)],
    ] as Array<[string, string]>)
      .map(([rotulo, valor]): [string, string] => [rotulo, valor || 'Não informado']);
    const matriculas: MatriculaDadosGerais[] = (ex.matriculas ?? []).map((m: any) => ({
      anoLetivo: Number(m.anoLetivo) || 0,
      situacao: texto(m.situacao),
      tipoMatricula: texto(m.tipoMatricula),
      dataMatricula: dataBr(m.dataMatricula),
      dataEncerramento: dataBr(m.dataEncerramento),
      motivoEncerramento: texto(m.motivoEncerramento),
      tipoEnsino: tituloEtapa(texto(m.tipoEnsino)),
      etapaAgregada: tituloEtapa(texto(m.etapaAgregada)),
      etapaEnsino: normalizarAnoSerie(texto(m.etapaEnsino), texto(m.turmaNome))
        || texto(m.etapaEnsino),
      turno: texto(m.turno),
      turma: texto(m.turma),
      escolaOrigem: texto(m.escolaOrigem),
      resultado: texto(m.resultado),
    })).sort((a, b) => a.anoLetivo - b.anoLetivo);
    return {
      escola: params.escola,
      alunoId: aluno.id,
      alunoNome: aluno.nome,
      pessoais,
      matriculas,
      turmaAtual,
      situacaoEmissao: situacaoLetivaFinal(aluno).emissao,
      anoLetivo: params.anoLetivo,
      dataEmissao: hojeBr(),
      diretorNome: params.diretor.nome,
      diretorRegistro: params.diretor.registro,
      codigoVerificacao: '',
      urlValidacao: params.urlValidacao,
    } as DadosGeraisDados;
  });
  return { data: ordenarAlunos(documentos), error: null };
}

export function blocosDadosGerais(d: DadosGeraisDados): BlocoDocumento[] {
  const blocos: BlocoDocumento[] = [];
  if (d.escola.nome) blocos.push({ tipo: 'cabecalho-nome', texto: d.escola.nome });
  if (d.escola.endereco) blocos.push({ tipo: 'cabecalho-linha', texto: d.escola.endereco });
  const municipioUf = [d.escola.municipio, d.escola.uf].filter(Boolean).join(' - ');
  if (municipioUf) blocos.push({ tipo: 'cabecalho-linha', texto: municipioUf });
  if (d.escola.codigoInep) {
    blocos.push({ tipo: 'cabecalho-linha', texto: `Código INEP: ${d.escola.codigoInep}` });
  }
  blocos.push({ tipo: 'titulo', texto: 'DADOS GERAIS' });
  blocos.push({ tipo: 'secao', texto: 'Dados pessoais' });
  for (const [rotulo, valor] of d.pessoais) {
    blocos.push({ tipo: 'campo', texto: `${rotulo}: ${valor}` });
  }
  blocos.push({ tipo: 'secao', texto: 'Matrículas' });
  if (!d.matriculas.length) {
    blocos.push({ tipo: 'campo', texto: 'Nenhuma matrícula encontrada nesta escola.' });
  }
  for (const m of d.matriculas) {
    blocos.push({
      tipo: 'campo',
      texto: [
        `Ano letivo ${m.anoLetivo}`,
        m.situacao ? `Situação: ${m.situacao}` : '',
        m.tipoMatricula ? `Tipo: ${m.tipoMatricula}` : '',
        m.etapaEnsino ? `Etapa de ensino: ${m.etapaEnsino}` : '',
        m.turma ? `Turma: ${m.turma}` : '',
        m.turno ? `Turno: ${m.turno}` : '',
      ].filter(Boolean).join(' · '),
    });
    const detalhes = [
      m.tipoEnsino ? `Tipo de ensino: ${m.tipoEnsino}` : '',
      m.etapaAgregada ? `Etapa agregada: ${m.etapaAgregada}` : '',
      m.dataMatricula ? `Data da matrícula: ${m.dataMatricula}` : '',
      m.dataEncerramento ? `Data de encerramento: ${m.dataEncerramento}` : '',
      m.motivoEncerramento ? `Motivo do encerramento: ${m.motivoEncerramento}` : '',
      m.resultado ? `Resultado final: ${m.resultado}` : '',
      m.escolaOrigem ? `Escola de origem: ${m.escolaOrigem}` : '',
    ].filter(Boolean).join(' · ');
    if (detalhes) blocos.push({ tipo: 'campo', texto: detalhes });
  }
  blocos.push({ tipo: 'secao', texto: 'Turma' });
  for (const [rotulo, valor] of d.turmaAtual) {
    blocos.push({ tipo: 'campo', texto: `${rotulo}: ${valor}` });
  }
  const local = municipioUf ? `${municipioUf}, ` : '';
  blocos.push({ tipo: 'data', texto: `${local}${dataExtenso(d.dataEmissao)}.` });
  blocos.push({ tipo: 'assinatura', texto: d.diretorNome });
  blocos.push({
    tipo: 'cargo',
    texto: `Diretor(a) Escolar – Reg. nº ${d.diretorRegistro}`,
  });
  blocos.push({
    tipo: 'autenticidade',
    texto: d.codigoVerificacao
      ? `Autenticidade: ${d.codigoVerificacao} | ${d.urlValidacao}`
      : 'Autenticidade: código gerado ao emitir o documento.',
  });
  return blocos;
}

export function gerarPdfDadosGerais(documentos: DadosGeraisDados[]): Blob {
  return gerarPdfBlocos(documentos.map(blocosDadosGerais));
}

export function gerarDocxDadosGerais(documentos: DadosGeraisDados[]): Blob {
  return gerarDocxBlocos(documentos.map(blocosDadosGerais));
}

// ------------------------------------------------------------------
// Certificado de Conclusão / Diploma: só concluinte aprovado na
// etapa final (9º ano EF, 3ª/4ª série EM), encerramento aprovado.
// Filiação 1/2, diretor único com registro, autenticidade.
// ------------------------------------------------------------------
export interface CertificadoDados {
  escola: EscolaDocumento; alunoId: string; alunoNome: string;
  alunoNascimento: string; filiacao1: string; filiacao2: string;
  anoSerie: string; etapaAgregada: string; turmaNome: string; turno: string;
  anoLetivo: number; dataEmissao: string; diretorNome: string;
  diretorRegistro: string; codigoVerificacao: string; urlValidacao: string;
}
export function pendenciaCertificado(
  aluno: AlunoDocumento,
  turma: TurmaDocumento,
  anoLetivoSituacao?: string,
): string {
  if (!matriculaEncerradaDocumento(aluno)) {
    return `conclusão de ${aluno.nome}: impressão só com matrícula ENCERRADA`;
  }
  if (!/aprovado/i.test(aluno.situacaoEncerramento)) {
    return `conclusão de ${aluno.nome}: exige matrícula ENCERRADA e APROVADA`;
  }
  if (anoLetivoSituacao !== 'Encerrado') {
    return `conclusão de ${aluno.nome}: só após a conclusão/encerramento do ano letivo`;
  }
  if (!ehUltimoDaEtapa(turma.anoSerie, turma.etapa)) {
    return `certificado de ${aluno.nome}: ${turma.anoSerie || 'ano/série'} não é a etapa final do ${turma.etapa || 'curso'}`;
  }
  return '';
}
export function blocosCertificado(d: CertificadoDados): BlocoDocumento[] {
  const lacuna='________'; const blocos: BlocoDocumento[]=[];
  if(d.escola.nome) blocos.push({tipo:'cabecalho-nome',texto:d.escola.nome});
  if(d.escola.endereco) blocos.push({tipo:'cabecalho-linha',texto:d.escola.endereco});
  const municipioUf=[d.escola.municipio,d.escola.uf].filter(Boolean).join(' - ');
  if(municipioUf) blocos.push({tipo:'cabecalho-linha',texto:municipioUf});
  if(d.escola.codigoInep) blocos.push({tipo:'cabecalho-linha',texto:`Código INEP: ${d.escola.codigoInep}`});
  blocos.push({tipo:'titulo',texto:'CERTIFICADO DE CONCLUSÃO'});
  const filiacao=d.filiacao2?`filho(a) de ${d.filiacao1} e ${d.filiacao2}`:`filho(a) de ${d.filiacao1}`;
  blocos.push({tipo:'paragrafo',texto:`Certificamos que ${d.alunoNome}, nascido(a) em ${d.alunoNascimento||lacuna}, ${filiacao}, concluiu com aproveitamento o ${d.anoSerie||lacuna} do ${d.etapaAgregada||lacuna}, turma ${d.turmaNome||lacuna}, turno ${d.turno||lacuna}, no ano letivo de ${d.anoLetivo}, nesta instituição de ensino, estando apto(a) a prosseguir seus estudos na etapa seguinte.`});
  blocos.push({tipo:'data',texto:`${municipioUf?`${municipioUf}, `:''}${dataExtenso(d.dataEmissao)}.`});
  blocos.push({tipo:'assinatura',texto:d.alunoNome});
  blocos.push({tipo:'cargo',texto:'Estudante'});
  blocos.push({tipo:'assinatura',texto:d.diretorNome});
  blocos.push({tipo:'cargo',texto:`Diretor(a) Escolar – Reg. nº ${d.diretorRegistro}`});
  blocos.push({tipo:'autenticidade',texto:d.codigoVerificacao?`Autenticidade: ${d.codigoVerificacao} | ${d.urlValidacao}`:'Autenticidade: código gerado ao emitir o documento.'});
  return blocos;
}
export function gerarPdfCertificados(documentos: CertificadoDados[]): Blob { return gerarPdfBlocos(documentos.map(blocosCertificado)); }
export function gerarDocxCertificados(documentos: CertificadoDados[]): Blob { return gerarDocxBlocos(documentos.map(blocosCertificado)); }

// ------------------------------------------------------------------
// Declaração de Frequência: tabela por componente e período com
// faltas e % de frequência (consolidação oficial, mesma do
// boletim), total por componente e quantidade geral de dias:
// dias com aula dada, dias com presença e dias com falta,
// contados das chamadas reais no servidor. Recuperação final
// não tem falta e fica fora da tabela.
// ------------------------------------------------------------------
export interface FrequenciaDados {
  escola: EscolaDocumento; alunoId: string; alunoNome: string;
  alunoNascimento: string; filiacao1: string; filiacao2: string;
  turmaNome: string; anoLetivo: number; etapaAgregada: string; turno: string;
  etapaEnsino: string; idMatricula: string;
  situacaoEmissao: string;
  periodos: Array<{ nome: string }>;
  linhas: Array<{ disciplina: string; celulas: Array<{ faltas: number|null; frequencia: number|null }>; faltasTotal: number|null; frequenciaTotal: number|null }>;
  diasLetivos: number; diasPresenca: number; diasFalta: number;
  percentualGeral: number|null;
  diasPorPeriodo: Array<{ periodo: string; diasLetivos: number; diasPresenca: number; diasFalta: number }>;
  dataEmissao: string; diretorNome: string; diretorRegistro: string;
  codigoVerificacao: string; urlValidacao: string;
}
export async function fetchFrequencias(params:{
  escola: EscolaDocumento; escolaId: string; turma: TurmaDocumento;
  alunos: AlunoDocumento[]; anoLetivo: number;
  decisoesReclassificacao: DecisaoReclassificacaoDocumento[];
  diretor: DiretorDocumento; urlValidacao: string;
}): Promise<{ data: FrequenciaDados[]; error: string|null }> {
  const boletins = await fetchBoletins(params);
  if (boletins.error) return { data: [], error: boletins.error };
  const { data, error } = await chamarFuncao({ acao:'dados_frequencia', escolaId: params.escolaId, turmaId: params.turma.id, alunoIds: params.alunos.map(a=>a.id) });
  if (error || !data) return { data: [], error: error || 'Erro ao carregar os dias de frequência.' };
  const dias = new Map<string,any>((data.alunos??[]).map((a:any)=>[String(a.id),a]));
  const alunoPor = new Map(params.alunos.map(a=>[a.id,a]));
  return { data: boletins.data.map((b)=>{
    const d = dias.get(b.alunoId) ?? {}; const aluno = alunoPor.get(b.alunoId);
    const regulares = b.periodos.map((p,i)=>({p,i})).filter(({p})=>!p.recuperacaoFinal);
    return {
      escola: b.escola, alunoId: b.alunoId, alunoNome: b.alunoNome,
      alunoNascimento: b.alunoNascimento, filiacao1: aluno?.filiacao1 ?? '', filiacao2: aluno?.filiacao2 ?? '',
      turmaNome: b.turmaNome, anoLetivo: b.anoLetivo, etapaAgregada: b.etapaAgregada, turno: b.turno,
      etapaEnsino: params.turma.anoSerie, idMatricula: b.idMatricula,
      situacaoEmissao: b.situacaoEmissao,
      periodos: regulares.map(({p})=>({nome:p.nome})),
      linhas: b.linhas.map(l=>({ disciplina:l.disciplina, celulas: regulares.map(({i})=>({faltas:l.celulas[i]?.faltas ?? null, frequencia:l.celulas[i]?.frequencia ?? null})), faltasTotal:l.faltasTotal, frequenciaTotal:l.frequenciaTotal })),
      diasLetivos: Number(d.diasLetivos)||0, diasPresenca: Number(d.diasPresenca)||0, diasFalta: Number(d.diasFalta)||0,
      percentualGeral: d.diasLetivos ? Math.round((Number(d.diasPresenca)||0)/Number(d.diasLetivos)*1000)/10 : null,
      diasPorPeriodo: (d.diasPorPeriodo??[]).map((x:any)=>({periodo:texto(x.periodo),diasLetivos:Number(x.diasLetivos)||0,diasPresenca:Number(x.diasPresenca)||0,diasFalta:Number(x.diasFalta)||0})),
      dataEmissao: hojeBr(), diretorNome: params.diretor.nome, diretorRegistro: params.diretor.registro,
      codigoVerificacao:'', urlValidacao: params.urlValidacao,
    };
  }), error: null };
}
/** Linhas da tabela de frequência: componente x período (Faltas/%). */
function linhasTabelaFrequencia(d: FrequenciaDados): CelulaForm[][] {
  const linhas: CelulaForm[][] = [];
  linhas.push([cab('Componente Curricular'),
    ...d.periodos.map((p) => cab(p.nome, 2)), cab('Total do Ano', 2)]);
  linhas.push([cab(''),
    ...d.periodos.flatMap(() => [cab('Faltas'), cab('% Freq')]),
    cab('Faltas'), cab('% Freq')]);
  for (const l of d.linhas) {
    linhas.push([
      cel(l.disciplina),
      ...l.celulas.flatMap((c) => [
        cel(c.faltas === null ? '—' : String(c.faltas), { alinhamento: 'centro' }),
        cel(formatarFrequenciaBoletim(c.frequencia), { alinhamento: 'centro' }),
      ]),
      cel(l.faltasTotal === null ? '—' : String(l.faltasTotal), { neg: true, alinhamento: 'centro' }),
      cel(formatarFrequenciaBoletim(l.frequenciaTotal), { neg: true, alinhamento: 'centro' }),
    ]);
  }
  return linhas;
}

export function gerarPdfFrequencias(documentos: FrequenciaDados[]): Blob {
  const LARGURA = 595.28; const ALTURA = 841.89; const MARGEM = 40;
  const util = LARGURA - MARGEM * 2;
  const paginas: string[][] = [];
  for (const d of documentos) {
    const comandos: string[] = [];
    faixaPdf(comandos, LARGURA, ALTURA);
    let y = ALTURA - 46;
    textoPdf(comandos, d.escola.nome, MARGEM, y, 13, true, 'centro', util); y -= 15;
    const linhaEscola = [d.escola.endereco,
      [d.escola.municipio, d.escola.uf].filter(Boolean).join(' - '),
      d.escola.codigoInep ? `Código INEP: ${d.escola.codigoInep}` : ''].filter(Boolean).join(' · ');
    if (linhaEscola) { textoPdf(comandos, linhaEscola, MARGEM, y, 8.5, false, 'centro', util, '3C4658'); y -= 22; }
    textoPdf(comandos, 'DECLARAÇÃO DE FREQUÊNCIA', MARGEM, y, 16, true, 'centro', util); y -= 16;
    const largId = [util * 0.20, util * 0.30, util * 0.20, util * 0.30];
    y = tabelaPdf(comandos, MARGEM, y, largId, [
      [rot('Estudante'), cel(d.alunoNome, { neg: true, span: 3 })],
      [rot('Filiação 1'), cel(ni(d.filiacao1)), rot('Filiação 2'), cel(ni(d.filiacao2))],
      [rot('Data de Nascimento'), cel(ni(d.alunoNascimento)), rot('ID matrícula'), cel(ni(d.idMatricula))],
      [rot('Etapa agregada'), cel(ni(d.etapaAgregada)), rot('Etapa de ensino'), cel(ni(d.etapaEnsino))],
      [rot('Turma / Turno'), cel(`${d.turmaNome}${d.turno ? ` · ${d.turno}` : ''}`),
       rot('Ano letivo'), cel(String(d.anoLetivo))],
    ], 15);
    y -= 18;
    textoPdf(comandos, 'Declaramos que o(a) estudante acima apresentou a frequência abaixo, por componente curricular e período,',
      MARGEM, y, 10, false); y -= 14;
    textoPdf(comandos, 'conforme os registros de aulas dadas e chamadas desta instituição de ensino.',
      MARGEM, y, 10, false); y -= 24;
    textoPdf(comandos, 'FREQUÊNCIA POR COMPONENTE E PERÍODO', MARGEM, y, 10.5, true, 'centro', util); y -= 8;
    const subcols = d.periodos.length * 2 + 2;
    const largComp = util * 0.34;
    const sub = (util - largComp) / Math.max(subcols, 1);
    const largTab = [largComp, ...Array.from({ length: subcols }, () => sub)];
    y = tabelaPdf(comandos, MARGEM, y, largTab, linhasTabelaFrequencia(d), 15);
    y -= 24;
    textoPdf(comandos, 'QUANTIDADE GERAL DE DIAS', MARGEM, y, 10.5, true, 'centro', util); y -= 8;
    const largDias = [util / 4, util / 4, util / 4, util / 4];
    y = tabelaPdf(comandos, MARGEM, y, largDias, [
      [cab('Dias com aula dada'), cab('Dias com frequência'), cab('Dias com falta'), cab('Frequência geral')],
      [cel(String(d.diasLetivos), { neg: true, alinhamento: 'centro', tamanho: 13 }),
       cel(String(d.diasPresenca), { neg: true, alinhamento: 'centro', tamanho: 13 }),
       cel(String(d.diasFalta), { neg: true, alinhamento: 'centro', tamanho: 13 }),
       cel(formatarFrequenciaBoletim(d.percentualGeral), { neg: true, alinhamento: 'centro', tamanho: 13 })],
    ], 20);
    if (d.diasPorPeriodo.length) {
      y -= 18;
      textoPdf(comandos, 'DIAS POR PERÍODO', MARGEM, y, 10.5, true, 'centro', util); y -= 8;
      const largPer = [util * 0.40, util * 0.20, util * 0.20, util * 0.20];
      y = tabelaPdf(comandos, MARGEM, y, largPer, [
        [cab('Período'), cab('Dias com aula dada'), cab('Dias com presença'), cab('Dias com falta')],
        ...d.diasPorPeriodo.map((p) => [
          cel(p.periodo),
          cel(String(p.diasLetivos), { alinhamento: 'centro' }),
          cel(String(p.diasPresenca), { alinhamento: 'centro' }),
          cel(String(p.diasFalta), { alinhamento: 'centro' }),
        ]),
      ], 15);
    }
    y -= 30;
    const municipioUf = [d.escola.municipio, d.escola.uf].filter(Boolean).join(' - ');
    textoPdf(comandos, `${municipioUf ? `${municipioUf}, ` : ''}${dataExtenso(d.dataEmissao)}.`,
      MARGEM, y, 11, false, 'direita', util); y -= 64;
    textoPdf(comandos, '________________________________________', MARGEM, y, 11, false, 'centro', util); y -= 15;
    textoPdf(comandos, d.diretorNome || 'Diretor(a) Escolar', MARGEM, y, 10.5, true, 'centro', util); y -= 13;
    textoPdf(comandos, `Diretor(a) Escolar${d.diretorRegistro ? ` - Reg. nº ${d.diretorRegistro}` : ''}`,
      MARGEM, y, 9.5, false, 'centro', util); y -= 28;
    textoPdf(comandos, d.codigoVerificacao
      ? `Autenticidade: ${d.codigoVerificacao} | ${d.urlValidacao}`
      : 'Autenticidade: código gerado ao emitir o documento.', MARGEM, y, 8.5, false, 'centro', util, '555F6E');
    paginas.push(comandos);
  }
  return montarPdfFormulario(paginas, LARGURA, ALTURA);
}

export function gerarDocxFrequencias(documentos: FrequenciaDados[]): Blob {
  const corpo: string[] = [];
  documentos.forEach((d, indice) => {
    if (indice > 0) corpo.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
    corpo.push(paragrafoDocx(d.escola.nome, 13, true, true));
    const linhaEscola = [d.escola.endereco,
      [d.escola.municipio, d.escola.uf].filter(Boolean).join(' - '),
      d.escola.codigoInep ? `Código INEP: ${d.escola.codigoInep}` : ''].filter(Boolean).join(' · ');
    if (linhaEscola) corpo.push(paragrafoDocx(linhaEscola, 9, false, true, '3C4658'));
    corpo.push(paragrafoDocx('DECLARAÇÃO DE FREQUÊNCIA', 16, true, true));
    corpo.push(tabelaDocx([
      [rot('Estudante'), cel(d.alunoNome, { neg: true, span: 3 })],
      [rot('Filiação 1'), cel(ni(d.filiacao1)), rot('Filiação 2'), cel(ni(d.filiacao2))],
      [rot('Data de Nascimento'), cel(ni(d.alunoNascimento)), rot('ID matrícula'), cel(ni(d.idMatricula))],
      [rot('Etapa agregada'), cel(ni(d.etapaAgregada)), rot('Etapa de ensino'), cel(ni(d.etapaEnsino))],
      [rot('Turma / Turno'), cel(`${d.turmaNome}${d.turno ? ` · ${d.turno}` : ''}`),
       rot('Ano letivo'), cel(String(d.anoLetivo))],
    ]));
    corpo.push(paragrafoDocx(
      'Declaramos que o(a) estudante acima apresentou a frequência abaixo, por componente curricular e período, conforme os registros de aulas dadas e chamadas desta instituição de ensino.', 11));
    corpo.push(paragrafoDocx('FREQUÊNCIA POR COMPONENTE E PERÍODO', 11, true, true));
    corpo.push(tabelaDocx(linhasTabelaFrequencia(d)));
    corpo.push(paragrafoDocx('QUANTIDADE GERAL DE DIAS', 11, true, true));
    corpo.push(tabelaDocx([
      [cab('Dias com aula dada'), cab('Dias com frequência'), cab('Dias com falta'), cab('Frequência geral')],
      [cel(String(d.diasLetivos), { neg: true, alinhamento: 'centro', tamanho: 13 }),
       cel(String(d.diasPresenca), { neg: true, alinhamento: 'centro', tamanho: 13 }),
       cel(String(d.diasFalta), { neg: true, alinhamento: 'centro', tamanho: 13 }),
       cel(formatarFrequenciaBoletim(d.percentualGeral), { neg: true, alinhamento: 'centro', tamanho: 13 })],
    ]));
    if (d.diasPorPeriodo.length) {
      corpo.push(paragrafoDocx('DIAS POR PERÍODO', 11, true, true));
      corpo.push(tabelaDocx([
        [cab('Período'), cab('Dias com aula dada'), cab('Dias com presença'), cab('Dias com falta')],
        ...d.diasPorPeriodo.map((p) => [
          cel(p.periodo),
          cel(String(p.diasLetivos), { alinhamento: 'centro' }),
          cel(String(p.diasPresenca), { alinhamento: 'centro' }),
          cel(String(p.diasFalta), { alinhamento: 'centro' }),
        ]),
      ]));
    }
    const municipioUf = [d.escola.municipio, d.escola.uf].filter(Boolean).join(' - ');
    corpo.push(paragrafoDocx(`${municipioUf ? `${municipioUf}, ` : ''}${dataExtenso(d.dataEmissao)}.`, 11, false, true));
    corpo.push(paragrafoDocx('________________________________________', 11, false, true));
    corpo.push(paragrafoDocx(d.diretorNome || 'Diretor(a) Escolar', 11, true, true));
    corpo.push(paragrafoDocx(
      `Diretor(a) Escolar${d.diretorRegistro ? ` - Reg. nº ${d.diretorRegistro}` : ''}`, 10, false, true));
    corpo.push(paragrafoDocx(d.codigoVerificacao
      ? `Autenticidade: ${d.codigoVerificacao} | ${d.urlValidacao}`
      : 'Autenticidade: código gerado ao emitir o documento.', 8.5, false, true, '555F6E'));
  });
  return docxFormulario(corpo, false);
}
