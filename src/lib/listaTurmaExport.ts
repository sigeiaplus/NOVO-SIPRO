// Exportar lista da turma (Henrique, 2027-01-02), válido também
// para ano letivo fechado/encerrado somente consulta. A lista vem
// da matrícula do ano selecionado, em ordem alfabética. PDF formal
// preto e branco para imprimir, gerado no aparelho sem biblioteca,
// no mesmo padrão dos documentos; planilha .xlsx pela biblioteca
// que o sistema já usa na importação de matrículas.

export interface EstudanteListaTurma {
  nome: string;
  codigoMatricula: string;
  situacao: string;
}

export interface OpcoesListaTurma {
  escolaNome: string;
  turmaNomeSimples?: string;
  turmaNomeOficial: string;
  anoLetivo: number;
  turno?: string;
  estudantes: EstudanteListaTurma[];
}

const nomeArquivo = (o: OpcoesListaTurma, extensao: string) => {
  const base = (o.turmaNomeSimples || o.turmaNomeOficial || 'turma')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase();
  return `lista-turma-${base}-${o.anoLetivo}.${extensao}`;
};

const tituloTurma = (o: OpcoesListaTurma) =>
  [o.turmaNomeSimples, o.turmaNomeOficial].filter(Boolean).join(' - ');

// ---------- PDF formal preto e branco (sem biblioteca) ----------
const winAnsi = (s: string): number[] => {
  const bytes: number[] = [];
  for (const ch of s) {
    const code = ch.codePointAt(0) ?? 63;
    if (code < 256) bytes.push(code);
    else if (ch === '–' || ch === '—' || ch === '·') bytes.push(45);
    else if (ch === '“' || ch === '”') bytes.push(34);
    else if (ch === '‘' || ch === '’') bytes.push(39);
    else if (ch === 'º') bytes.push(186);
    else if (ch === 'ª') bytes.push(170);
    else bytes.push(63);
  }
  return bytes;
};
const escaparPdf = (s: string) => winAnsi(s)
  .map((b) => (b === 40 || b === 41 || b === 92 ? `\\${String.fromCharCode(b)}` : String.fromCharCode(b)))
  .join('');
const larguraTexto = (s: string, tamanho: number, negrito: boolean) =>
  s.length * tamanho * (negrito ? 0.52 : 0.47);

function cortar(texto: string, tamanho: number, larguraMax: number, negrito = false): string {
  if (larguraTexto(texto, tamanho, negrito) <= larguraMax) return texto;
  let fim = texto.length;
  while (fim > 1 && larguraTexto(`${texto.slice(0, fim)}...`, tamanho, negrito) > larguraMax) fim -= 1;
  return `${texto.slice(0, fim)}...`;
}

export function gerarPdfListaTurma(o: OpcoesListaTurma): Blob {
  const LARGURA = 595.28; const ALTURA = 841.89; const MARGEM = 42;
  const util = LARGURA - MARGEM * 2;
  // Colunas: Nº | Nome | Código de matrícula | Situação
  const colunas = [34, util - 34 - 118 - 92, 118, 92];
  // Posição de cada coluna: margem + soma das larguras anteriores.
  const xs: number[] = [];
  for (let i = 0; i < colunas.length; i += 1) {
    xs.push(i === 0 ? MARGEM : xs[i - 1] + colunas[i - 1]);
  }
  const paginas: string[][] = [];
  let comandos: string[] = [];
  let y = 0;

  const texto = (s: string, tamanho: number, negrito: boolean, x: number,
    alinhamento: 'centro' | 'esquerda' | 'direita' = 'esquerda', larguraCelula = 0) => {
    const largura = larguraTexto(s, tamanho, negrito);
    const px = alinhamento === 'centro' && larguraCelula
      ? x + (larguraCelula - largura) / 2
      : alinhamento === 'centro' ? (LARGURA - largura) / 2
        : alinhamento === 'direita' ? x + larguraCelula - largura : x;
    comandos.push(`BT ${negrito ? '/F2' : '/F1'} ${tamanho} Tf 0 0 0 rg `
      + `${px.toFixed(1)} ${y.toFixed(1)} Td (${escaparPdf(s)}) Tj ET`);
  };

  const cabecalhoTabela = () => {
    comandos.push(`0.88 0.88 0.88 rg ${MARGEM} ${(y - 5).toFixed(1)} ${util} 19 re f`);
    comandos.push(`0.45 0.45 0.45 RG 0.6 w ${MARGEM} ${(y - 5).toFixed(1)} ${util} 19 re S`);
    const rotulos = ['Nº', 'Nome do estudante', 'Código de matrícula', 'Situação'];
    rotulos.forEach((rotulo, i) => {
      texto(rotulo, 9.5, true, xs[i] + 5, i === 0 ? 'centro' : 'esquerda', colunas[i] - 10);
    });
    y -= 24;
  };

  const novaPagina = (primeira = false) => {
    comandos = [];
    paginas.push(comandos);
    y = ALTURA - MARGEM - 6;
    if (primeira) {
      texto('LISTA DA TURMA', 15, true, MARGEM, 'centro');
      y -= 20;
      if (o.escolaNome) { texto(cortar(o.escolaNome, 11.5, util, true), 11.5, true, MARGEM, 'centro'); y -= 17; }
      texto(cortar(`Turma ${tituloTurma(o)}`, 11, util, true), 11, true, MARGEM, 'centro');
      y -= 16;
      texto(`Ano letivo ${o.anoLetivo}${o.turno ? ` · Turno ${o.turno}` : ''}`
        + ` · ${o.estudantes.length} estudante(s)`, 10.5, false, MARGEM, 'centro');
      y -= 22;
    } else {
      texto(cortar(`Lista da turma ${tituloTurma(o)} · Ano letivo ${o.anoLetivo} (continuação)`, 10, util, true),
        10, true, MARGEM, 'centro');
      y -= 22;
    }
    cabecalhoTabela();
  };

  novaPagina(true);
  if (o.estudantes.length === 0) {
    texto('Nenhum estudante enturmado nesta turma neste ano letivo.', 10.5, false, MARGEM, 'centro');
    y -= 18;
  }
  o.estudantes.forEach((estudante, indice) => {
    if (y - 19 < MARGEM + 18) novaPagina();
    if (indice % 2 === 1) {
      comandos.push(`0.96 0.96 0.96 rg ${MARGEM} ${(y - 5).toFixed(1)} ${util} 19 re f`);
    }
    comandos.push(`0.75 0.75 0.75 RG 0.4 w ${MARGEM} ${(y - 5).toFixed(1)} ${util} 19 re S`);
    texto(String(indice + 1), 10, false, xs[0] + 5, 'centro', colunas[0] - 10);
    texto(cortar(estudante.nome, 10, colunas[1] - 10), 10, false, xs[1] + 5);
    texto(cortar(estudante.codigoMatricula || '-', 10, colunas[2] - 10), 10, false, xs[2] + 5);
    texto(cortar(estudante.situacao || '-', 10, colunas[3] - 10), 10, false, xs[3] + 5);
    y -= 19;
  });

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

export function baixarPdfListaTurma(o: OpcoesListaTurma) {
  const blob = gerarPdfListaTurma(o);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeArquivo(o, 'pdf');
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function baixarPlanilhaListaTurma(o: OpcoesListaTurma) {
  const XLSX = await import('xlsx');
  const linhas: (string | number)[][] = [
    ['LISTA DA TURMA'],
    [o.escolaNome],
    [`Turma ${tituloTurma(o)}`],
    [`Ano letivo ${o.anoLetivo}${o.turno ? ` - Turno ${o.turno}` : ''} - ${o.estudantes.length} estudante(s)`],
    [],
    ['Nº', 'Nome do estudante', 'Código de matrícula', 'Situação'],
    ...o.estudantes.map((e, i) => [i + 1, e.nome, e.codigoMatricula, e.situacao]),
  ];
  const planilha = XLSX.utils.aoa_to_sheet(linhas);
  planilha['!cols'] = [{ wch: 6 }, { wch: 52 }, { wch: 20 }, { wch: 16 }];
  planilha['!merges'] = [0, 1, 2, 3].map((linha) => ({
    s: { r: linha, c: 0 }, e: { r: linha, c: 3 },
  }));
  const livro = XLSX.utils.book_new();
  const nomeAba = (o.turmaNomeSimples || 'Turma').slice(0, 31);
  XLSX.utils.book_append_sheet(livro, planilha, nomeAba);
  XLSX.writeFile(livro, nomeArquivo(o, 'xlsx'));
}
