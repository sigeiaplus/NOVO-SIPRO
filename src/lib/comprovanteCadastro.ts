// Comprovante do Cadastro Escolar gerado no aparelho, sem biblioteca:
// QR Code local (modo byte, correção M, versões 1 a 10) apontando para
// a URL online segura (protocolo + código secreto) e PDF com o QR e
// todos os campos preenchidos. Nada é enviado para serviço externo.
import {
  dataParaExibir, formatarEndereco, mascaraCep, mascaraCpf, mascaraTelefone,
  type ComprovanteCadastro, type EnderecoEstruturado,
} from './cadastroEscolarApi';

// ---------- Campos do comprovante (mesma lista na tela e no PDF) ----------
export interface CampoComprovante { rotulo: string; valor: string }
export interface SecaoComprovante { titulo: string; campos: CampoComprovante[] }

const campo = (rotulo: string, valor: unknown): CampoComprovante | null => {
  const v = valor === true ? 'Sim' : valor === false ? 'Não' : String(valor ?? '').trim();
  return v ? { rotulo, valor: v } : null;
};
const limpar = (lista: (CampoComprovante | null)[]) =>
  lista.filter((c): c is CampoComprovante => Boolean(c));

function camposEndereco(e?: Partial<EnderecoEstruturado> | null, textoAntigo = ''): CampoComprovante[] {
  if (!e || (!e.logradouro && !e.cep)) return limpar([campo('Endereço', textoAntigo)]);
  return limpar([
    campo('CEP', e.cep ? mascaraCep(e.cep) : ''),
    campo('Logradouro', e.logradouro),
    campo('Número', e.numero),
    campo('Complemento', e.complemento),
    campo('Bairro', e.bairro),
    campo('Município', e.municipio),
    campo('UF', e.uf),
    campo('Endereço completo', formatarEndereco(e)),
  ]);
}

export function secoesComprovante(c: ComprovanteCadastro): SecaoComprovante[] {
  const d: any = c.dados ?? {};
  const enviadoEm = c.criadoEm
    ? new Date(c.criadoEm).toLocaleString('pt-BR', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    })
    : '';
  const secoes: SecaoComprovante[] = [
    {
      titulo: 'Solicitação',
      campos: limpar([
        campo('Protocolo', c.protocolo),
        campo('Situação', c.situacao),
        campo('Motivo informado pela secretaria', c.motivoAnalise),
        campo('Escola', c.escolaNome),
        campo('Ano letivo', c.anoLetivo),
        campo('Enviado em', enviadoEm),
        campo('E-mail do responsável', c.responsavelEmail),
      ]),
    },
    {
      titulo: 'Estudante',
      campos: limpar([
        campo('Nome completo', d.nomeCompleto),
        campo('Data de nascimento', dataParaExibir(d.dataNascimento)),
        campo('CPF', d.cpf ? mascaraCpf(d.cpf) : ''),
        campo('Etapa agregada', d.etapaAgregada),
        campo('Etapa de ensino', d.etapaEnsino),
        campo('Turno', d.turno),
        campo('Escola anterior', d.escolaAnterior),
        ...camposEndereco(d.enderecoEstruturado, d.endereco),
      ]),
    },
  ];
  [d.filiacao1, d.filiacao2].forEach((f: any, i: number) => {
    if (!f) return;
    secoes.push({
      titulo: `Filiação ${i + 1}`,
      campos: limpar([
        campo('Nome completo', f.nome),
        campo('CPF', f.cpf ? mascaraCpf(f.cpf) : ''),
        campo('Data de nascimento', dataParaExibir(f.dataNascimento)),
        campo('Grau de parentesco', f.parentesco),
        campo('Telefone para contato', f.telefone ? mascaraTelefone(f.telefone) : ''),
        campo('Reside no mesmo endereço do aluno', f.mesmoEndereco !== false),
        ...(f.mesmoEndereco === false
          ? camposEndereco(f.enderecoEstruturado, f.endereco) : []),
      ]),
    });
  });
  secoes.push({
    titulo: 'Necessidades e família',
    campos: limpar([
      campo('Possui deficiência ou necessidade especial', Boolean(d.possuiDeficiencia)),
      campo('Deficiência/necessidade detalhada', d.possuiDeficiencia ? d.deficienciaDetalhe : ''),
      campo('Possui irmão que estuda', Boolean(d.possuiIrmaoEstuda)),
      ...(d.possuiIrmaoEstuda && d.irmao ? limpar([
        campo('Escola do irmão', d.irmao.escola),
        campo('Data de nascimento do irmão', dataParaExibir(d.irmao.dataNascimento)),
        campo('Série atual do irmão', d.irmao.serieAtual),
        campo('CPF do irmão', d.irmao.cpf ? mascaraCpf(d.irmao.cpf) : ''),
        campo('Necessidade do irmão', d.irmao.necessidade),
      ]) : []),
      campo('Observação', d.observacao),
    ]),
  });
  return secoes.filter((s) => s.campos.length > 0);
}

// ---------- QR Code local (byte, correção M, versões 1-10) ----------
// Tabela M: [versão, codewords de dados, EC por bloco, blocos grupo1,
// dados por bloco grupo1, blocos grupo2, dados por bloco grupo2,
// centros de alinhamento, bits restantes]
const TABELA_M: [number, number, number, number, number, number, number, number[], number][] = [
  [1, 16, 10, 1, 16, 0, 0, [], 0],
  [2, 28, 16, 1, 28, 0, 0, [6, 18], 7],
  [3, 44, 26, 1, 44, 0, 0, [6, 22], 7],
  [4, 64, 18, 2, 32, 0, 0, [6, 26], 7],
  [5, 86, 24, 2, 43, 0, 0, [6, 30], 7],
  [6, 108, 16, 4, 27, 0, 0, [6, 34], 7],
  [7, 124, 18, 4, 31, 0, 0, [6, 22, 38], 0],
  [8, 154, 22, 2, 38, 2, 39, [6, 24, 42], 0],
  [9, 182, 22, 3, 36, 2, 37, [6, 26, 46], 0],
  [10, 216, 26, 4, 43, 1, 44, [6, 28, 50], 0],
];

const GF_EXP = new Array<number>(512).fill(0);
const GF_LOG = new Array<number>(256).fill(0);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x; GF_LOG[x] = i;
    x <<= 1; if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
}
const gfMul = (a: number, b: number) =>
  (a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]]);

function restoReedSolomon(dados: number[], grau: number): number[] {
  const gerador = new Array<number>(grau).fill(0);
  gerador[grau - 1] = 1;
  let raiz = 1;
  for (let i = 0; i < grau; i++) {
    for (let j = 0; j < gerador.length; j++) {
      gerador[j] = gfMul(gerador[j], raiz);
      if (j + 1 < gerador.length) gerador[j] ^= gerador[j + 1];
    }
    raiz = gfMul(raiz, 0x02);
  }
  const resto = new Array<number>(grau).fill(0);
  for (const b of dados) {
    const fator = b ^ resto.shift()!;
    resto.push(0);
    gerador.forEach((coef, i) => { resto[i] ^= gfMul(coef, fator); });
  }
  return resto;
}

/** Matriz do QR (true = módulo escuro), sem a margem branca. */
export function matrizQrCode(texto: string): boolean[][] {
  const bytes = [...new TextEncoder().encode(texto)];
  const linha = TABELA_M.find((t) => {
    const bitsCabecalho = 4 + (t[0] >= 10 ? 16 : 8);
    return bitsCabecalho + bytes.length * 8 <= t[1] * 8;
  });
  if (!linha) throw new Error('Endereço do comprovante longo demais para o QR.');
  const [versao, totalDados, ecPorBloco, blocos1, dados1, blocos2, dados2, alinhamentos, bitsRestantes] = linha;

  // Fluxo de bits: modo byte (0100) + tamanho + bytes + terminador + enchimento.
  const bits: number[] = [];
  const empurrar = (valor: number, qtd: number) => {
    for (let i = qtd - 1; i >= 0; i--) bits.push((valor >>> i) & 1);
  };
  empurrar(0b0100, 4);
  empurrar(bytes.length, versao >= 10 ? 16 : 8);
  bytes.forEach((b) => empurrar(b, 8));
  empurrar(0, Math.min(4, totalDados * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const dados: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    dados.push(bits.slice(i, i + 8).reduce((acc, b) => (acc << 1) | b, 0));
  }
  for (let enchimento = 0xec; dados.length < totalDados; enchimento ^= 0xec ^ 0x11) {
    dados.push(enchimento);
  }

  // Blocos + correção, intercalados.
  const blocos: number[][] = [];
  const correcoes: number[][] = [];
  let pos = 0;
  [[blocos1, dados1], [blocos2, dados2]].forEach(([qtd, tam]) => {
    for (let i = 0; i < qtd; i++) {
      const bloco = dados.slice(pos, pos + tam); pos += tam;
      blocos.push(bloco);
      correcoes.push(restoReedSolomon(bloco, ecPorBloco));
    }
  });
  const finais: number[] = [];
  const maior = Math.max(dados1, dados2);
  for (let i = 0; i < maior; i++) blocos.forEach((b) => { if (i < b.length) finais.push(b[i]); });
  for (let i = 0; i < ecPorBloco; i++) correcoes.forEach((c) => finais.push(c[i]));
  const bitsFinais: number[] = [];
  finais.forEach((b) => { for (let i = 7; i >= 0; i--) bitsFinais.push((b >>> i) & 1); });
  for (let i = 0; i < bitsRestantes; i++) bitsFinais.push(0);

  // Desenho das funções fixas.
  const tamanho = versao * 4 + 17;
  const modulos: (boolean | null)[][] = Array.from(
    { length: tamanho }, () => new Array<boolean | null>(tamanho).fill(null));
  const por = (x: number, y: number, escuro: boolean) => {
    if (x >= 0 && x < tamanho && y >= 0 && y < tamanho) modulos[y][x] = escuro;
  };
  for (let i = 0; i < tamanho; i++) {
    por(6, i, i % 2 === 0); por(i, 6, i % 2 === 0);
  }
  const buscador = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const dist = Math.max(Math.abs(dx), Math.abs(dy));
      por(cx + dx, cy + dy, dist !== 2 && dist !== 4);
    }
  };
  buscador(3, 3); buscador(tamanho - 4, 3); buscador(3, tamanho - 4);
  for (const cy of alinhamentos) for (const cx of alinhamentos) {
    const canto = (cx === alinhamentos[0] && cy === alinhamentos[0])
      || (cx === alinhamentos[0] && cy === alinhamentos[alinhamentos.length - 1])
      || (cx === alinhamentos[alinhamentos.length - 1] && cy === alinhamentos[0]);
    if (canto && alinhamentos.length > 1) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      por(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }
  // Reserva formato (preenchido no fim) e versão.
  for (let i = 0; i < 9; i++) {
    if (modulos[8][i] === null) por(i, 8, false);
    if (modulos[i][8] === null) por(8, i, false);
  }
  for (let i = 0; i < 8; i++) { por(tamanho - 1 - i, 8, false); por(8, tamanho - 1 - i, false); }
  por(8, tamanho - 8, true); // módulo escuro fixo
  if (versao >= 7) {
    for (let i = 0; i < 18; i++) {
      const bit = false;
      por(tamanho - 11 + (i % 3), Math.floor(i / 3), bit);
      por(Math.floor(i / 3), tamanho - 11 + (i % 3), bit);
    }
  }

  // Dados em zigue-zague, da direita para a esquerda, pulando a coluna 6.
  const mascara = 4; // (linha/2 + coluna/3) par; qualquer máscara válida é lida
  const aplicaMascara = (x: number, y: number) =>
    (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
  let indice = 0;
  for (let direita = tamanho - 1; direita >= 1; direita -= 2) {
    if (direita === 6) direita = 5;
    for (let vertical = 0; vertical < tamanho; vertical++) {
      for (let j = 0; j < 2; j++) {
        const x = direita - j;
        const paraCima = ((direita + 1) & 2) === 0;
        const y = paraCima ? tamanho - 1 - vertical : vertical;
        if (modulos[y][x] === null) {
          let bit = indice < bitsFinais.length ? bitsFinais[indice] === 1 : false;
          indice++;
          if (aplicaMascara(x, y)) bit = !bit;
          modulos[y][x] = bit;
        }
      }
    }
  }

  // Informação de formato: correção M (00) + máscara, BCH + máscara fixa.
  const dadosFormato = mascara; // (00 << 3) | máscara
  let restoFormato = dadosFormato;
  for (let i = 0; i < 10; i++) restoFormato = (restoFormato << 1) ^ (((restoFormato >>> 9) & 1) * 0x537);
  const formato = ((dadosFormato << 10) | restoFormato) ^ 0x5412;
  const bitFormato = (i: number) => ((formato >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) por(8, i, bitFormato(i));
  por(8, 7, bitFormato(6)); por(8, 8, bitFormato(7)); por(7, 8, bitFormato(8));
  for (let i = 9; i < 15; i++) por(14 - i, 8, bitFormato(i));
  for (let i = 0; i < 8; i++) por(tamanho - 1 - i, 8, bitFormato(i));
  for (let i = 8; i < 15; i++) por(8, tamanho - 15 + i, bitFormato(i));
  por(8, tamanho - 8, true);

  // Informação de versão (7+).
  if (versao >= 7) {
    let restoVersao = versao;
    for (let i = 0; i < 12; i++) restoVersao = (restoVersao << 1) ^ (((restoVersao >>> 11) & 1) * 0x1f25);
    const infoVersao = (versao << 12) | restoVersao;
    for (let i = 0; i < 18; i++) {
      const bit = ((infoVersao >>> i) & 1) === 1;
      por(tamanho - 11 + (i % 3), Math.floor(i / 3), bit);
      por(Math.floor(i / 3), tamanho - 11 + (i % 3), bit);
    }
  }
  return modulos.map((linhaModulos) => linhaModulos.map((m) => m === true));
}

/** SVG do QR com margem branca, pronto para a tela. */
export function svgQrCode(texto: string, tamanhoPx = 220): string {
  const matriz = matrizQrCode(texto);
  const margem = 4;
  const total = matriz.length + margem * 2;
  let caminho = '';
  matriz.forEach((linha, y) => {
    let inicio = -1;
    linha.forEach((escuro, x) => {
      if (escuro && inicio < 0) inicio = x;
      if ((!escuro || x === linha.length - 1) && inicio >= 0) {
        const fim = escuro && x === linha.length - 1 ? x + 1 : x;
        caminho += `M${inicio + margem} ${y + margem}h${fim - inicio}v1h${inicio - fim}z`;
        inicio = -1;
      }
    });
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${tamanhoPx}" height="${tamanhoPx}" `
    + `viewBox="0 0 ${total} ${total}" role="img" aria-label="QR Code do comprovante">`
    + `<rect width="${total}" height="${total}" fill="#ffffff"/>`
    + `<path d="${caminho}" fill="#0f172a"/></svg>`;
}

// ---------- PDF do comprovante (sem biblioteca, mesmo padrão dos documentos) ----------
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
  s.length * tamanho * (negrito ? 0.56 : 0.5);

function quebrar(texto: string, tamanho: number, larguraMax: number, negrito = false): string[] {
  const linhas: string[] = [];
  let atual = '';
  for (const palavra of texto.split(/\s+/).filter(Boolean)) {
    // Palavra maior que a linha (URL do QR): corta em pedaços.
    let resto = palavra;
    while (larguraTexto(resto, tamanho, negrito) > larguraMax) {
      const cabem = Math.max(1, Math.floor(larguraMax / (tamanho * (negrito ? 0.56 : 0.5))));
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

export function gerarPdfComprovante(c: ComprovanteCadastro, urlComprovante: string): Blob {
  const LARGURA = 595.28; const ALTURA = 841.89; const MARGEM = 48;
  const util = LARGURA - MARGEM * 2;
  const paginas: string[][] = [];
  let comandos: string[] = [];
  let y = 0;
  const novaPagina = () => {
    comandos = [
      '0.047 0.196 0.435 rg', `0 ${ALTURA - 14} ${LARGURA} 14 re f`,
      '0.071 0.643 0.216 rg', `0 ${ALTURA - 18} ${LARGURA} 4 re f`,
    ];
    paginas.push(comandos);
    y = ALTURA - 58;
  };
  const garantir = (altura: number) => { if (y - altura < MARGEM) novaPagina(); };
  const escrever = (texto: string, tamanho: number, negrito: boolean,
    alinhamento: 'centro' | 'esquerda', espacoDepois: number, cor = '0.08 0.1 0.16') => {
    for (const linha of quebrar(texto, tamanho, util, negrito)) {
      garantir(tamanho + 4);
      const largura = larguraTexto(linha, tamanho, negrito);
      const x = alinhamento === 'centro' ? (LARGURA - largura) / 2 : MARGEM;
      comandos.push(`BT ${negrito ? '/F2' : '/F1'} ${tamanho} Tf ${cor} rg `
        + `${x.toFixed(1)} ${y.toFixed(1)} Td (${escaparPdf(linha)}) Tj ET`);
      y -= espacoDepois;
    }
  };

  novaPagina();
  escrever('COMPROVANTE DE CADASTRO ESCOLAR', 16, true, 'centro', 24);
  if (c.escolaNome) escrever(c.escolaNome, 12, true, 'centro', 18);
  escrever(`Ano letivo ${c.anoLetivo} · Situação: ${c.situacao}`, 11, false, 'centro', 22);
  escrever(`Protocolo: ${c.protocolo}`, 15, true, 'centro', 26, '0.047 0.196 0.435');

  // QR centralizado com margem branca.
  const matriz = matrizQrCode(urlComprovante);
  const margemQr = 4;
  const ladoModulo = 150 / (matriz.length + margemQr * 2);
  const ladoQr = ladoModulo * (matriz.length + margemQr * 2);
  garantir(ladoQr + 54);
  const xQr = (LARGURA - ladoQr) / 2;
  const topoQr = y;
  comandos.push('1 1 1 rg', `${xQr.toFixed(2)} ${(topoQr - ladoQr).toFixed(2)} ${ladoQr.toFixed(2)} ${ladoQr.toFixed(2)} re f`);
  comandos.push('0.06 0.09 0.16 rg');
  matriz.forEach((linha, ly) => {
    let inicio = -1;
    linha.forEach((escuro, lx) => {
      if (escuro && inicio < 0) inicio = lx;
      if ((!escuro || lx === linha.length - 1) && inicio >= 0) {
        const fim = escuro && lx === linha.length - 1 ? lx + 1 : lx;
        const rx = xQr + (inicio + margemQr) * ladoModulo;
        const ry = topoQr - (ly + margemQr + 1) * ladoModulo;
        comandos.push(`${rx.toFixed(2)} ${ry.toFixed(2)} ${((fim - inicio) * ladoModulo).toFixed(2)} ${ladoModulo.toFixed(2)} re f`);
        inicio = -1;
      }
    });
  });
  y -= ladoQr + 18;
  escrever('Aponte a câmera para o QR Code para ver este comprovante online.', 10, false, 'centro', 14);
  escrever(urlComprovante, 8.5, false, 'centro', 14, '0.3 0.35 0.42');
  escrever('Guarde este comprovante: sem o código do QR Code ninguém vê os dados online.', 10, true, 'centro', 24);

  for (const secao of secoesComprovante(c)) {
    garantir(30);
    y -= 6;
    escrever(secao.titulo.toLocaleUpperCase('pt-BR'), 12, true, 'esquerda', 18, '0.047 0.196 0.435');
    for (const item of secao.campos) {
      escrever(`${item.rotulo}: ${item.valor}`, 10.5, false, 'esquerda', 15);
    }
  }
  y -= 12;
  escrever('O envio não efetiva a matrícula. A secretaria confere os dados e atualiza a situação neste comprovante online.', 10, false, 'centro', 14);

  const objetos: string[] = [];
  const adicionar = (conteudo: string) => { objetos.push(conteudo); return objetos.length; };
  const fonteNormal = adicionar('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const fonteNegrito = adicionar('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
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

export function baixarPdfComprovante(c: ComprovanteCadastro, urlComprovante: string) {
  const blob = gerarPdfComprovante(c, urlComprovante);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `comprovante-cadastro-escolar-${c.protocolo}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
