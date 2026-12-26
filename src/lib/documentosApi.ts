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
  };
  const decisoesReclassificacao: DecisaoReclassificacaoDocumento[] =
    (data.decisoesReclassificacao ?? []).map((d: any) => ({
      alunoId: String(d.alunoId),
      turmaDisciplinaId: texto(d.disciplina),
      decisao: texto(d.decisao),
    }));
  return { data: { turma, alunos, diretor, decisoesReclassificacao }, error: null };
}

/**
 * Registra a emissão no servidor e recebe o código de
 * autenticidade de cada documento, na mesma ordem dos itens.
 */
export async function registrarEmissoes(
  escolaId: string,
  anoLetivo: number,
  itens: Array<{ alunoId: string; documento: string; situacao: string }>,
) {
  const { data, error } = await chamarFuncao({
    acao: 'registrar_emissao', escolaId, anoLetivo, itens,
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
  periodos: Array<{ nome: string; recuperacaoFinal: boolean }>;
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
    params.turma.id, params.escolaId,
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
    + '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>'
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
