import { getSupabaseClient, isSupabaseReady } from './supabase';
import { limparMensagemTecnica } from './mensagemLimpa';

// Documentos do Pedagógico. Fluxo: tela 1 turma, tela 2 aluno(s),
// tela 3 emitir. Dados sempre reais do cadastro: escola, turma do
// ano letivo escolhido, aluno enturmado com filiação, situação da
// matrícula/encerramento e diretor com registro. Nada é inventado
// quando falta dado; a tela mostra a pendência e não emite.
// Histórico de emissões: tabela fechada, só pela Edge Function
// admin-documentos, mostrando documento, data e horário. O código
// de autenticidade de cada documento é gerado no servidor e pode
// ser conferido na página pública de validação, que devolve só
// documento, situação e data.

export const DOCUMENTO_UNIFICADO = 'Declaração de Matrícula e Escolaridade';

export interface EscolaDocumento {
  nome: string;
  endereco: string;
  municipio: string;
  uf: string;
  codigoInep: string;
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
}

export interface TurmaDocumento {
  id: string;
  nome: string;
  nomeSimples: string;
  etapa: string; // etapa agregada/nivel, ex.: Ensino Fundamental
  anoSerie: string; // ex.: 8º ano
  turno: string;
}

export interface DiretorDocumento {
  nome: string;
  registro: string;
  gestores: number; // quantos gestores/diretores ativos existem
}

export interface EmissaoDocumento {
  documento: string;
  emitidoEm: string;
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
    .select('nome,endereco,numero,bairro,municipio,uf,cep,codigo_inep')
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
  const alunos: AlunoDocumento[] = (data.alunos ?? []).map((a: any) => ({
    id: String(a.id),
    nome: texto(a.nome),
    dataNascimento: dataBr(a.dataNascimento),
    filiacao1: texto(a.filiacao1),
    filiacao2: texto(a.filiacao2),
    situacaoMatricula: texto(a.situacaoMatricula),
    situacaoEncerramento: texto(a.situacaoEncerramento),
  }));
  const diretor: DiretorDocumento = {
    nome: texto(data.diretor?.nome),
    registro: texto(data.diretor?.registro),
    gestores: Number(data.diretor?.gestores) || 0,
  };
  return { data: { turma, alunos, diretor }, error: null };
}

/**
 * Registra a emissão no servidor e recebe o código de
 * autenticidade de cada documento, na mesma ordem dos itens.
 */
export async function registrarEmissoes(
  escolaId: string,
  itens: Array<{ alunoId: string; situacao: SituacaoDeclaracao }>,
) {
  const { data, error } = await chamarFuncao({
    acao: 'registrar_emissao', escolaId, documento: DOCUMENTO_UNIFICADO, itens,
  });
  return { codigos: (data?.codigos ?? []) as string[], error };
}

export interface ResultadoValidacao {
  valido: boolean;
  documento: string;
  situacao: string;
  emitidoEm: string;
}

/** Validação pública: só documento, situação e data, sem login. */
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
  tipo: 'cabecalho-nome' | 'cabecalho-linha' | 'titulo' | 'paragrafo' | 'data'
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

export function gerarPdfDeclaracoes(documentos: DeclaracaoDados[]): Blob {
  const LARGURA = 595.28; // A4
  const ALTURA = 841.89;
  const MARGEM = 70;
  const util = LARGURA - MARGEM * 2;
  const paginas: string[] = [];

  for (const doc of documentos) {
    const comandos: string[] = [];
    // Faixa da identidade da instituição: azul com filete verde.
    comandos.push('0.047 0.196 0.435 rg');
    comandos.push(`0 ${ALTURA - 14} ${LARGURA} 14 re f`);
    comandos.push('0.071 0.643 0.216 rg');
    comandos.push(`0 ${ALTURA - 18} ${LARGURA} 4 re f`);

    let y = ALTURA - 72;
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

    for (const bloco of blocosDeclaracao(doc)) {
      if (bloco.tipo === 'cabecalho-nome') {
        for (const linha of quebrarLinhas(bloco.texto, 15, util)) escrever(linha, 15, true, 'centro', 20);
      } else if (bloco.tipo === 'cabecalho-linha') {
        for (const linha of quebrarLinhas(bloco.texto, 10.5, util)) escrever(linha, 10.5, false, 'centro', 15);
      } else if (bloco.tipo === 'titulo') {
        y -= 42;
        escrever(bloco.texto, 16, true, 'centro', 44);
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

function zipArmazenado(arquivos: Array<{ nome: string; conteudo: string }>): Blob {
  const codificador = new TextEncoder();
  const partes: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let deslocamento = 0;
  for (const arquivo of arquivos) {
    const nomeBytes = codificador.encode(arquivo.nome);
    const dados = codificador.encode(arquivo.conteudo);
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

export function gerarDocxDeclaracoes(documentos: DeclaracaoDados[]): Blob {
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
  documentos.forEach((doc, indice) => {
    if (indice > 0) corpo.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
    for (const bloco of blocosDeclaracao(doc)) {
      if (bloco.tipo === 'cabecalho-nome') corpo.push(paragrafo(bloco.texto, { tamanho: 15, negrito: true, depois: 60 }));
      else if (bloco.tipo === 'cabecalho-linha') corpo.push(paragrafo(bloco.texto, { tamanho: 11, depois: 40 }));
      else if (bloco.tipo === 'titulo') corpo.push(paragrafo(bloco.texto, { tamanho: 16, negrito: true, antes: 720, depois: 560 }));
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
