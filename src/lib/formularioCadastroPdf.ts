// Formulário de Cadastro Escolar / matrícula para imprimir e
// preencher à mão (Henrique, 2027-01-02), nos mesmos campos da
// criação online. Documento formal preto e branco, gerado no
// aparelho sem biblioteca, no mesmo padrão do comprovante.
// Em branco: linhas para escrever. Preenchido: mesmos campos com
// os dados reais da solicitação, sem inventar dado.

import {
  dataParaExibir, formatarEndereco, mascaraCep, mascaraCpf,
  mascaraTelefone, type DadosSolicitacao,
} from './cadastroEscolarApi';

export interface OpcoesFormularioCadastro {
  escolaNome?: string;
  anoLetivo: number;
  /** Ex.: "Prazo: 05/01/2027 a 30/01/2027". Vazio = não mostra. */
  prazoTexto?: string;
  /** Dados da solicitação; sem dados, formulário em branco. */
  dados?: DadosSolicitacao | null;
  protocolo?: string;
  responsavelEmail?: string;
}

interface CampoForm {
  rotulo: string;
  valor: string;
  /** Fração da largura útil (0,25 a 1). */
  largura: number;
  /** Linhas de escrita (observação/deficiência). */
  linhas?: number;
}
interface SecaoForm { titulo: string; campos: CampoForm[] }

const v = (valor: unknown) => String(valor ?? '').trim();
const simNao = (valor: boolean | undefined, preenchido: boolean) =>
  !preenchido ? '( ) Sim   ( ) Não' : valor ? '(X) Sim   ( ) Não' : '( ) Sim   (X) Não';

function secoesFormulario(o: OpcoesFormularioCadastro): SecaoForm[] {
  const d = o.dados ?? null;
  const preenchido = Boolean(d);
  const end = (e: any, textoAntigo = '') => ({
    cep: e?.cep ? mascaraCep(e.cep) : '',
    logradouro: v(e?.logradouro), numero: v(e?.numero),
    complemento: v(e?.complemento), bairro: v(e?.bairro),
    municipio: v(e?.municipio), uf: v(e?.uf),
    completo: formatarEndereco(e, textoAntigo),
  });
  const endEstudante = end(d?.enderecoEstruturado, d?.endereco);
  const camposEndereco = (e: ReturnType<typeof end>): CampoForm[] => [
    { rotulo: 'CEP', valor: e.cep, largura: 0.3 },
    { rotulo: 'Logradouro (rua/avenida)', valor: e.logradouro, largura: 0.7 },
    { rotulo: 'Número', valor: e.numero, largura: 0.25 },
    { rotulo: 'Complemento', valor: e.complemento, largura: 0.35 },
    { rotulo: 'Bairro', valor: e.bairro, largura: 0.4 },
    { rotulo: 'Município', valor: e.municipio, largura: 0.75 },
    { rotulo: 'UF', valor: e.uf, largura: 0.25 },
  ];
  const camposFiliacao = (f: any): CampoForm[] => {
    const e = end(f?.enderecoEstruturado, f?.endereco);
    const mesmo = f ? f.mesmoEndereco !== false : undefined;
    return [
      { rotulo: 'Nome completo', valor: v(f?.nome), largura: 1 },
      { rotulo: 'CPF', valor: f?.cpf ? mascaraCpf(f.cpf) : '', largura: 0.4 },
      { rotulo: 'Data de nascimento', valor: dataParaExibir(f?.dataNascimento), largura: 0.3 },
      { rotulo: 'Grau de parentesco', valor: v(f?.parentesco), largura: 0.3 },
      { rotulo: 'Telefone para contato (com DDD)', valor: f?.telefone ? mascaraTelefone(f.telefone) : '', largura: 0.45 },
      { rotulo: 'Reside no mesmo endereço do estudante?', valor: simNao(mesmo, preenchido && Boolean(f)), largura: 0.55 },
      ...(preenchido && f && mesmo ? [] : camposEndereco(e)),
    ];
  };
  const irmao = d?.irmao;
  return [
    {
      titulo: 'Estudante',
      campos: [
        { rotulo: 'Nome completo', valor: v(d?.nomeCompleto), largura: 1 },
        { rotulo: 'Data de nascimento', valor: dataParaExibir(d?.dataNascimento), largura: 0.3 },
        { rotulo: 'CPF', valor: d?.cpf ? mascaraCpf(d.cpf) : '', largura: 0.4 },
        { rotulo: 'Escola anterior', valor: v(d?.escolaAnterior), largura: 0.3 },
        { rotulo: 'Etapa agregada (Educação Infantil / Ensino Fundamental / Ensino Médio)', valor: v(d?.etapaAgregada), largura: 0.55 },
        { rotulo: 'Etapa de ensino (ano/série)', valor: v(d?.etapaEnsino), largura: 0.25 },
        { rotulo: 'Turno (Manhã / Tarde / Noite / Integral)', valor: v(d?.turno), largura: 0.2 },
        ...camposEndereco(endEstudante),
      ],
    },
    { titulo: 'Filiação 1', campos: camposFiliacao(d?.filiacao1) },
    { titulo: 'Filiação 2 (opcional)', campos: camposFiliacao(d?.filiacao2) },
    {
      titulo: 'Necessidades e família',
      campos: [
        { rotulo: 'Possui alguma deficiência ou necessidade especial?', valor: simNao(d?.possuiDeficiencia, preenchido), largura: 0.55 },
        { rotulo: 'Possui algum irmão que estuda?', valor: simNao(d?.possuiIrmaoEstuda, preenchido), largura: 0.45 },
        { rotulo: 'Deficiência/necessidade detalhada (se sim)', valor: v(d?.deficienciaDetalhe), largura: 1, linhas: 2 },
        { rotulo: 'Escola do irmão', valor: v(irmao?.escola), largura: 0.55 },
        { rotulo: 'Série atual do irmão', valor: v(irmao?.serieAtual), largura: 0.2 },
        { rotulo: 'Data de nascimento do irmão', valor: dataParaExibir(irmao?.dataNascimento), largura: 0.25 },
        { rotulo: 'CPF do irmão', valor: irmao?.cpf ? mascaraCpf(irmao.cpf) : '', largura: 0.4 },
        { rotulo: 'Necessidade do irmão', valor: v(irmao?.necessidade), largura: 0.6 },
        { rotulo: 'Observação', valor: v(d?.observacao), largura: 1, linhas: 3 },
      ],
    },
    {
      titulo: 'Responsável',
      campos: [
        { rotulo: 'E-mail do responsável', valor: v(o.responsavelEmail), largura: 0.65 },
        { rotulo: 'Data do preenchimento', valor: '', largura: 0.35 },
      ],
    },
  ];
}

// ---------- PDF formal preto e branco (sem biblioteca) ----------
const winAnsi = (s: string): number[] => {
  const bytes: number[] = [];
  for (const ch of s) {
    const code = ch.codePointAt(0) ?? 63;
    if (code < 256) bytes.push(code);
    else if (ch === '–' || ch === '—' || ch === '·') bytes.push(45);
    else if (ch === '“' || ch === '”') bytes.push(34);
    else if (ch === '‘' || ch === '’') bytes.push(39);
    else bytes.push(63);
  }
  return bytes;
};
const escaparPdf = (s: string) => winAnsi(s)
  .map((b) => (b === 40 || b === 41 || b === 92 ? `\\${String.fromCharCode(b)}` : String.fromCharCode(b)))
  .join('');
const larguraTexto = (s: string, tamanho: number, negrito: boolean) =>
  s.length * tamanho * (negrito ? 0.52 : 0.47);

function quebrar(texto: string, tamanho: number, larguraMax: number, negrito = false): string[] {
  const linhas: string[] = [];
  let atual = '';
  for (const palavra of texto.split(/\s+/).filter(Boolean)) {
    let resto = palavra;
    while (larguraTexto(resto, tamanho, negrito) > larguraMax) {
      const cabem = Math.max(1, Math.floor(larguraMax / (tamanho * (negrito ? 0.52 : 0.47))));
      if (atual) { linhas.push(atual); atual = ''; }
      linhas.push(resto.slice(0, cabem));
      resto = resto.slice(cabem);
    }
    const tentativa = atual ? `${atual} ${resto}` : resto;
    if (larguraTexto(tentativa, tamanho, negrito) > larguraMax && atual) {
      linhas.push(atual); atual = resto;
    } else atual = tentativa;
  }
  if (atual) linhas.push(atual);
  return linhas.length ? linhas : [''];
}

export function gerarPdfFormularioCadastro(o: OpcoesFormularioCadastro): Blob {
  const LARGURA = 595.28; const ALTURA = 841.89; const MARGEM = 42;
  const util = LARGURA - MARGEM * 2;
  const paginas: string[][] = [];
  let comandos: string[] = [];
  let y = 0;
  const novaPagina = () => {
    comandos = [];
    paginas.push(comandos);
    y = ALTURA - MARGEM - 6;
  };
  const garantir = (altura: number) => { if (y - altura < MARGEM + 18) novaPagina(); };
  const texto = (s: string, tamanho: number, negrito: boolean, x: number,
    alinhamento: 'centro' | 'esquerda' = 'esquerda') => {
    const largura = larguraTexto(s, tamanho, negrito);
    const px = alinhamento === 'centro' ? (LARGURA - largura) / 2 : x;
    comandos.push(`BT ${negrito ? '/F2' : '/F1'} ${tamanho} Tf 0 0 0 rg `
      + `${px.toFixed(1)} ${y.toFixed(1)} Td (${escaparPdf(s)}) Tj ET`);
  };
  const linhaEscrita = (x: number, largura: number, baseY: number) => {
    comandos.push(`0.45 0.45 0.45 RG 0.6 w ${x.toFixed(1)} ${baseY.toFixed(1)} m `
      + `${(x + largura).toFixed(1)} ${baseY.toFixed(1)} l S`);
  };

  novaPagina();
  texto('FORMULÁRIO DE CADASTRO ESCOLAR', 15, true, MARGEM, 'centro');
  y -= 19;
  if (o.escolaNome) { texto(o.escolaNome, 11.5, true, MARGEM, 'centro'); y -= 16; }
  texto(`Ano letivo ${o.anoLetivo}${o.protocolo ? ` · Protocolo ${o.protocolo}` : ''}`, 10.5, false, MARGEM, 'centro');
  y -= 15;
  if (o.prazoTexto) { texto(o.prazoTexto, 10.5, true, MARGEM, 'centro'); y -= 15; }
  for (const linha of quebrar(
    o.dados
      ? 'Confira os dados, assine e entregue na secretaria. O envio não efetiva a matrícula: a secretaria confere e aprova.'
      : 'Preencha à mão, com letra legível, assine e entregue na secretaria dentro do prazo. O preenchimento não efetiva a matrícula: a secretaria confere e aprova.',
    9.5, util)) {
    texto(linha, 9.5, false, MARGEM, 'centro');
    y -= 13;
  }
  y -= 4;

  for (const secao of secoesFormulario(o)) {
    garantir(46);
    y -= 8;
    comandos.push(`0.88 0.88 0.88 rg ${MARGEM} ${(y - 4).toFixed(1)} ${util} 17 re f`);
    y += 1;
    texto(secao.titulo.toLocaleUpperCase('pt-BR'), 10.5, true, MARGEM + 6);
    y -= 24;

    // Campos lado a lado conforme a largura; quebra de linha fecha a fileira.
    let x = MARGEM;
    let alturaFileira = 0;
    const fecharFileira = () => {
      if (alturaFileira > 0) { y -= alturaFileira; x = MARGEM; alturaFileira = 0; }
    };
    for (const campo of secao.campos) {
      const larguraCampo = util * campo.largura - 8;
      if (x + larguraCampo > MARGEM + util + 1) fecharFileira();
      const linhasValor = campo.valor
        ? quebrar(campo.valor, 10.5, larguraCampo)
        : Array.from({ length: campo.linhas ?? 1 }, () => '');
      const alturaCampo = 15 + Math.max(campo.linhas ?? 1, linhasValor.length) * 17 + 7;
      if (y - alturaCampo < MARGEM + 18) { fecharFileira(); novaPagina(); }
      // Rótulo pequeno acima da linha de escrita.
      const rotuloLinhas = quebrar(campo.rotulo, 8, larguraCampo, true);
      let ry = y;
      for (const rl of rotuloLinhas.slice(0, 2)) {
        comandos.push(`BT /F2 8 Tf 0.25 0.25 0.25 rg ${x.toFixed(1)} ${ry.toFixed(1)} Td (${escaparPdf(rl)}) Tj ET`);
        ry -= 9.5;
      }
      let vy = y - 15 - 12;
      const totalLinhas = Math.max(campo.linhas ?? 1, linhasValor.length);
      for (let i = 0; i < totalLinhas; i += 1) {
        if (linhasValor[i]) {
          comandos.push(`BT /F1 10.5 Tf 0 0 0 rg ${x.toFixed(1)} ${vy.toFixed(1)} Td (${escaparPdf(linhasValor[i])}) Tj ET`);
        }
        linhaEscrita(x, larguraCampo, vy - 3.5);
        vy -= 17;
      }
      alturaFileira = Math.max(alturaFileira, alturaCampo + (rotuloLinhas.length > 1 ? 9.5 : 0));
      x += util * campo.largura;
    }
    fecharFileira();
  }

  garantir(86);
  y -= 14;
  for (const linha of quebrar(
    'Declaro que as informações acima são verdadeiras e que sou responsável '
    + 'pelas informações prestadas, inclusive as do estudante menor de idade.',
    9.5, util)) {
    texto(linha, 9.5, false, MARGEM);
    y -= 13;
  }
  y -= 30;
  linhaEscrita(MARGEM, util * 0.62, y);
  linhaEscrita(MARGEM + util * 0.68, util * 0.32, y);
  y -= 13;
  texto('Assinatura do responsável (Filiação 1)', 8.5, false, MARGEM);
  texto('Data', 8.5, false, MARGEM + util * 0.68);
  y -= 22;
  texto('Uso da secretaria: ( ) Recebido   ( ) Conferido   ( ) Aprovado   ( ) Correção solicitada', 9, false, MARGEM);

  // Rodapé com página em cada folha.
  paginas.forEach((pagina, i) => {
    pagina.push(`BT /F1 8 Tf 0.35 0.35 0.35 rg ${(LARGURA / 2 - 30).toFixed(1)} 26 Td `
      + `(${escaparPdf(`Página ${i + 1} de ${paginas.length}`)}) Tj ET`);
  });

  const objetos: string[] = [];
  const adicionar = (conteudo: string) => { objetos.push(conteudo); return objetos.length; };
  const fonteNormal = adicionar('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>');
  const fonteNegrito = adicionar('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>');
  const idsPaginas: number[] = [];
  for (const pagina of paginas) {
    const conteudo = pagina.join('\n');
    const bytes = winAnsi(conteudo);
    const fluxo = bytes.map((b) => String.fromCharCode(b)).join('');
    const idConteudo = adicionar(`<< /Length ${bytes.length} >>\nstream\n${fluxo}\nendstream`);
    idsPaginas.push(adicionar(
      `<< /Type /Page /Parent PAGINAS 0 R /MediaBox [0 0 ${LARGURA} ${ALTURA}] `
      + `/Resources << /Font << /F1 ${fonteNormal} 0 R /F2 ${fonteNegrito} 0 R >> >> `
      + `/Contents ${idConteudo} 0 R >>`));
  }
  const idPaginas = adicionar(
    `<< /Type /Pages /Kids [${idsPaginas.map((id) => `${id} 0 R`).join(' ')}] /Count ${idsPaginas.length} >>`);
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

export function baixarFormularioCadastro(o: OpcoesFormularioCadastro) {
  const blob = gerarPdfFormularioCadastro(o);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = o.protocolo
    ? `formulario-cadastro-escolar-${o.protocolo}.pdf`
    : `formulario-cadastro-escolar-${o.anoLetivo}-em-branco.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
