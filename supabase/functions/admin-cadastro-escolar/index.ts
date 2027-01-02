// Edge Function: Cadastro Escolar e Renovação do SIREDE (módulo 4).
//
// Tabelas fechadas (RLS sem policy). Ações públicas (link do
// responsável) conferem só o token do link da escola/ano e gravam
// solicitação Pendente — nunca matrícula. O prazo do Cadastro
// Escolar (cadastro_escolar_config, por escola/ano) é configurado
// na tela da secretaria: sem prazo, antes do início ou depois do
// fim, o link mostra o aviso e não aceita solicitação. O envio exige conta do
// responsável (e-mail + senha forte), reaproveitando
// responsaveis_sialuno por CPF/e-mail sem duplicar: quem já tem senha
// confirma a mesma; conta nova grava PBKDF2 igual ao SIALUNO. Cada
// solicitação ganha protocolo único e código secreto de comprovante
// (no banco só o hash); publico-comprovante só expõe com os dois.
// Ações da secretaria conferem sessão, papel (secretaria/diretor/
// admin) e escola no servidor.
// Aprovação cria/reaproveita aluno sem duplicar e matrícula Pendente
// pré-enturmada, que vira Ativa no início do ano letivo (rotina diária
// ativar_matriculas_pendentes). Renovação cria matrícula Pendente no
// ano de destino sem sobrescrever o ano de origem.
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...cors },
  });

const texto = (v: unknown) => String(v ?? "").trim();
const digitos = (v: unknown) => texto(v).replace(/\D/g, "");
const maiusculas = (v: unknown) => texto(v).toLocaleUpperCase("pt-BR");
const normalizar = (v: unknown) =>
  texto(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLocaleUpperCase("pt-BR").replace(/\s+/g, " ").trim();
const uuid = (v: unknown) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(texto(v));
const dataValida = (v: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(texto(v)) &&
  !Number.isNaN(new Date(`${texto(v)}T12:00:00`).getTime());

// Data do formulário vem DD/MM/AAAA (máscara do Incluir aluno); ISO
// antigo também é aceito. Devolve AAAA-MM-DD ou '' se inválida.
function dataIso(v: unknown): string {
  const s = texto(v);
  let ano = 0, mes = 0, dia = 0;
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (br) { dia = Number(br[1]); mes = Number(br[2]); ano = Number(br[3]); }
  else if (iso) { ano = Number(iso[1]); mes = Number(iso[2]); dia = Number(iso[3]); }
  else return "";
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return "";
  if (ano < 1900 || ano > new Date().getFullYear()) return "";
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

function cpfValido(v: unknown): boolean {
  const d = digitos(v);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  for (const pos of [9, 10]) {
    let soma = 0;
    for (let i = 0; i < pos; i++) soma += Number(d[i]) * (pos + 1 - i);
    const digito = (soma * 10) % 11 % 10;
    if (digito !== Number(d[pos])) return false;
  }
  return true;
}

function telefoneValido(v: unknown): boolean {
  const d = digitos(v);
  if (d.length !== 10 && d.length !== 11) return false;
  const ddd = Number(d.slice(0, 2));
  if (ddd < 11 || ddd > 99) return false;
  if (d.length === 11) return d[2] === "9";
  return ["2", "3", "4", "5"].includes(d[2]);
}

const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG",
  "PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];

// Endereço estruturado igual ao Incluir aluno. Lança erro específico.
function enderecoEstruturado(e: any, rotulo: string) {
  const cep = digitos(e?.cep);
  if (cep.length !== 8 || cep === "00000000") {
    throw new Error(`Informe o CEP ${rotulo} no formato 00000-000.`);
  }
  const logradouro = maiusculas(e?.logradouro);
  if (logradouro.length < 2) throw new Error(`Informe o logradouro ${rotulo}.`);
  const numero = maiusculas(e?.numero);
  if (!numero) throw new Error(`Informe o número ${rotulo} (ou S/N).`);
  const bairro = maiusculas(e?.bairro);
  if (bairro.length < 2) throw new Error(`Informe o bairro ${rotulo}.`);
  const municipio = maiusculas(e?.municipio);
  if (municipio.length < 2) throw new Error(`Informe o município ${rotulo}.`);
  const uf = maiusculas(e?.uf);
  if (!UFS.includes(uf)) throw new Error(`Selecione a UF ${rotulo}.`);
  const estruturado = {
    cep, logradouro, numero, complemento: maiusculas(e?.complemento),
    bairro, municipio, uf,
  };
  const formatado = [
    `${logradouro}, ${numero}`, estruturado.complemento, bairro,
    `${municipio} - ${uf}`,
    `CEP ${cep.slice(0, 5)}-${cep.slice(5)}`,
  ].filter(Boolean).join(" · ");
  return { estruturado, formatado };
}

function erroSenhaForte(senha: string, confirmacao: string): string {
  if (senha.length < 8) return "A senha precisa ter pelo menos 8 caracteres.";
  if (!/[A-ZÀ-ÖØ-Þ]/.test(senha)) return "A senha precisa ter pelo menos uma letra maiúscula.";
  if (!/[a-zà-öø-ÿ]/.test(senha)) return "A senha precisa ter pelo menos uma letra minúscula.";
  if (!/\d/.test(senha)) return "A senha precisa ter pelo menos um número.";
  if (!/[^A-Za-zÀ-ÖØ-öø-ÿ0-9]/.test(senha)) {
    return "A senha precisa ter pelo menos um símbolo (ex.: ! @ # $ %).";
  }
  if (senha !== confirmacao) {
    return "A confirmação está diferente da senha. Digite a mesma senha nos dois campos.";
  }
  return "";
}

// PBKDF2-SHA256 no mesmo formato do SIALUNO: pbkdf2$iter$salt$hash.
async function hashSenha(senha: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(senha), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 210000, hash: "SHA-256" }, key, 256);
  const b64 = (a: Uint8Array) => btoa(String.fromCharCode(...a));
  return `pbkdf2$210000$${b64(salt)}$${b64(new Uint8Array(bits))}`;
}
async function confereSenha(senha: string, gravado: string | null): Promise<boolean> {
  if (!gravado) return false;
  const [, iter, saltB64, hashB64] = gravado.split("$");
  if (!iter || !saltB64 || !hashB64) return false;
  try {
    const salt = Uint8Array.from(atob(saltB64), (c) => c.charCodeAt(0));
    const key = await crypto.subtle.importKey(
      "raw", new TextEncoder().encode(senha), "PBKDF2", false, ["deriveBits"]);
    const bits = new Uint8Array(await crypto.subtle.deriveBits(
      { name: "PBKDF2", salt, iterations: Number(iter), hash: "SHA-256" }, key, 256));
    const esperado = Uint8Array.from(atob(hashB64), (c) => c.charCodeAt(0));
    if (bits.length !== esperado.length) return false;
    let diff = 0;
    for (let i = 0; i < bits.length; i++) diff |= bits[i] ^ esperado[i];
    return diff === 0;
  } catch { return false; }
}

function novoProtocolo(ano: number): string {
  const alfabeto = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const sufixo = [...bytes].map((b) => alfabeto[b % alfabeto.length]).join("");
  return `CE-${ano}-${sufixo}`;
}

const ETAPAS: Record<string, string[]> = {
  "Educação Infantil": ["Creche", "Pré-escola", "Unificada"],
  "Ensino Fundamental": ["1º ano", "2º ano", "3º ano", "4º ano", "5º ano", "6º ano", "7º ano", "8º ano", "9º ano"],
  "Ensino Médio": ["1ª série", "2ª série", "3ª série", "4ª série"],
  "Multi e correção de fluxo": ["Multietapa", "Multi", "Correção de fluxo"],
};
const TURNOS = ["Manhã", "Tarde", "Noite", "Integral", "Outros"];

// Etapa seguinte de quem foi aprovado. null = concluiu a etapa final
// (concluinte, fora da renovação) ou etapa desconhecida.
function etapaSeguinte(agregada: string, ensino: string): { agregada: string; ensino: string } | null {
  const lista = ETAPAS[agregada];
  if (!lista) return null;
  const idx = lista.findIndex((e) => normalizar(e) === normalizar(ensino));
  if (idx < 0) return null;
  if (idx < lista.length - 1) return { agregada, ensino: lista[idx + 1] };
  if (agregada === "Educação Infantil") return { agregada: "Ensino Fundamental", ensino: "1º ano" };
  if (agregada === "Ensino Fundamental") return { agregada: "Ensino Médio", ensino: "1ª série" };
  return null; // Ensino Médio final / Multi: concluinte ou conferência manual
}

async function sha256(valor: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(valor));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function novoToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "Método não permitido." }, 405);
  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const body = await req.json().catch(() => ({}));
  const acao = texto(body.acao);

  async function linkPorToken(token: string) {
    if (token.length < 20) return null;
    const { data } = await admin.from("cadastro_escolar_links")
      .select("*").eq("token_hash", await sha256(token)).eq("ativo", true).maybeSingle();
    return data ?? null;
  }
  async function inicioAno(escolaId: string, ano: number): Promise<string | null> {
    const { data } = await admin.from("periodos_letivos")
      .select("data_inicial").eq("escola_id", escolaId)
      .eq("ano_administrativo", ano).maybeSingle();
    return data?.data_inicial ?? null;
  }
  // Prazo do Cadastro Escolar da escola/ano. Sem configuração =
  // "sem-prazo": o link não aceita solicitação (Henrique: para
  // funcionar, tem que colocar prazo dentro da tela).
  function hojeSaoPaulo(): string {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
    }).format(new Date());
  }
  const dataBr = (iso: string) => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "";
  async function prazoCadastro(escolaId: string, ano: number) {
    const { data } = await admin.from("cadastro_escolar_config")
      .select("prazo_inicio,prazo_fim").eq("escola_id", escolaId)
      .eq("ano_letivo", ano).maybeSingle();
    const inicio = data?.prazo_inicio ?? null;
    const fim = data?.prazo_fim ?? null;
    const hoje = hojeSaoPaulo();
    let situacao = "sem-prazo";
    let mensagem = "O prazo do Cadastro Escolar ainda não foi configurado pela secretaria. Procure a secretaria da escola.";
    if (inicio && fim) {
      if (hoje < inicio) {
        situacao = "antes";
        mensagem = `O Cadastro Escolar abre em ${dataBr(inicio)} e vai até ${dataBr(fim)}. Volte dentro do prazo para enviar a solicitação.`;
      } else if (hoje > fim) {
        situacao = "encerrado";
        mensagem = `O prazo do Cadastro Escolar terminou em ${dataBr(fim)} (era de ${dataBr(inicio)} a ${dataBr(fim)}). Procure a secretaria da escola.`;
      } else {
        situacao = "aberto";
        mensagem = `Prazo do Cadastro Escolar: de ${dataBr(inicio)} a ${dataBr(fim)}.`;
      }
    }
    return { prazoInicio: inicio, prazoFim: fim, prazoSituacao: situacao, prazoMensagem: mensagem };
  }
  async function anoEncerrado(escolaId: string, ano: number): Promise<boolean> {
    const { data } = await admin.rpc("ano_letivo_encerrado_escola", {
      p_escola_id: escolaId, p_ano: ano,
    });
    return data === true;
  }

  // ---------- Público: comprovante (protocolo + código secreto) ----------
  if (acao === "publico-comprovante") {
    const protocolo = texto(body.protocolo).toLocaleUpperCase("pt-BR");
    const codigo = texto(body.codigo);
    // Sem código (ou com código errado) nada é exposto: mesma resposta.
    const naoAchado = () => json({
      erro: "Comprovante não encontrado. Confira o QR Code ou o link recebido.",
    }, 404);
    if (!/^CE-\d{4}-[A-Z0-9]{8}$/.test(protocolo) || codigo.length < 20) return naoAchado();
    const { data: solic } = await admin.from("cadastro_escolar_solicitacoes")
      .select("*").eq("protocolo", protocolo).maybeSingle();
    if (!solic?.comprovante_token_hash) return naoAchado();
    const hash = await sha256(codigo);
    let diff = hash.length ^ String(solic.comprovante_token_hash).length;
    for (let i = 0; i < hash.length; i++) {
      diff |= hash.charCodeAt(i) ^ String(solic.comprovante_token_hash).charCodeAt(i);
    }
    if (diff !== 0) return naoAchado();
    const { data: escola } = await admin.from("escolas")
      .select("nome").eq("id", solic.escola_id).maybeSingle();
    return json({
      protocolo: solic.protocolo,
      escolaNome: escola?.nome ?? "",
      anoLetivo: Number(solic.ano_letivo),
      situacao: solic.situacao,
      motivoAnalise: solic.motivo_analise ?? "",
      responsavelEmail: solic.responsavel_email ?? "",
      criadoEm: solic.criado_em,
      dados: solic.dados ?? {},
    });
  }

  // ---------- Público: link do responsável ----------
  if (acao === "publico-info" || acao === "publico-enviar") {
    const link = await linkPorToken(texto(body.token));
    if (!link) return json({ erro: "Link de cadastro não encontrado ou desativado. Procure a secretaria da escola." }, 404);
    const { data: escola } = await admin.from("escolas")
      .select("nome,municipio,uf").eq("id", link.escola_id).maybeSingle();
    const prazo = await prazoCadastro(link.escola_id, Number(link.ano_letivo));
    if (acao === "publico-info") {
      return json({
        escolaNome: escola?.nome ?? "",
        municipio: escola?.municipio ?? "",
        uf: escola?.uf ?? "",
        anoLetivo: Number(link.ano_letivo),
        ...prazo,
      });
    }
    if (prazo.prazoSituacao !== "aberto") {
      return json({ erro: prazo.prazoMensagem, ...prazo }, 409);
    }
    if (await anoEncerrado(link.escola_id, Number(link.ano_letivo))) {
      return json({ erro: "Este ano letivo já foi encerrado. Procure a secretaria da escola." }, 409);
    }
    const d = body.dados ?? {};
    const filiacao = (f: any, obrigatoria: boolean, rotulo: string) => {
      const nome = maiusculas(f?.nome);
      if (!nome && !obrigatoria) return null;
      if (nome.length < 3) throw new Error(`Informe o nome completo da ${rotulo}.`);
      if (!cpfValido(f?.cpf)) throw new Error(`CPF da ${rotulo} inválido. Confira os números digitados.`);
      const nascimento = dataIso(f?.dataNascimento);
      if (!nascimento) throw new Error(`Informe a data de nascimento da ${rotulo} no formato DD/MM/AAAA.`);
      if (!texto(f?.parentesco)) throw new Error(`Informe o grau de parentesco da ${rotulo}.`);
      if (!telefoneValido(f?.telefone)) {
        throw new Error(`Telefone da ${rotulo} inválido. Use DDD + número, no formato (00) 00000-0000.`);
      }
      const mesmoEndereco = f?.mesmoEndereco !== false;
      const endereco = mesmoEndereco
        ? null
        : enderecoEstruturado(f?.enderecoEstruturado, `da ${rotulo}`);
      return {
        nome, cpf: digitos(f.cpf), dataNascimento: nascimento,
        mesmoEndereco,
        endereco: endereco?.formatado ?? "",
        enderecoEstruturado: endereco?.estruturado ?? null,
        parentesco: maiusculas(f.parentesco), telefone: digitos(f.telefone),
      };
    };
    let dados: any;
    let conta: { email: string; senha: string };
    try {
      const nome = maiusculas(d.nomeCompleto);
      if (nome.length < 3) throw new Error("Informe o nome completo do estudante.");
      const nascimento = dataIso(d.dataNascimento);
      if (!nascimento) throw new Error("Informe a data de nascimento do estudante no formato DD/MM/AAAA.");
      if (!cpfValido(d.cpf)) throw new Error("CPF do estudante inválido. Confira os números digitados.");
      const etapaAgregada = texto(d.etapaAgregada);
      const etapaEnsino = texto(d.etapaEnsino);
      if (!ETAPAS[etapaAgregada]?.some((e) => normalizar(e) === normalizar(etapaEnsino))) {
        throw new Error("Selecione a etapa agregada e a etapa de ensino.");
      }
      if (!TURNOS.includes(texto(d.turno))) throw new Error("Selecione o turno.");
      const enderecoAluno = enderecoEstruturado(d.enderecoEstruturado, "do estudante");
      const deficiencia = d.possuiDeficiencia === true;
      if (deficiencia && texto(d.deficienciaDetalhe).length < 3) {
        throw new Error("Cite detalhadamente a deficiência ou necessidade especial.");
      }
      let irmao: any = null;
      if (d.possuiIrmaoEstuda === true) {
        const i = d.irmao ?? {};
        if (texto(i.escola).length < 2) throw new Error("Informe a escola do irmão.");
        const nascimentoIrmao = dataIso(i.dataNascimento);
        if (!nascimentoIrmao) throw new Error("Informe a data de nascimento do irmão no formato DD/MM/AAAA.");
        if (!texto(i.serieAtual)) throw new Error("Informe a série atual do irmão.");
        if (!cpfValido(i.cpf)) throw new Error("CPF do irmão inválido. Confira os números digitados.");
        irmao = {
          escola: maiusculas(i.escola), dataNascimento: nascimentoIrmao,
          serieAtual: maiusculas(i.serieAtual), cpf: digitos(i.cpf),
          necessidade: maiusculas(i.necessidade),
        };
      }
      dados = {
        nomeCompleto: nome,
        dataNascimento: nascimento,
        cpf: digitos(d.cpf),
        etapaAgregada, etapaEnsino, turno: texto(d.turno),
        filiacao1: filiacao(d.filiacao1, true, "Filiação 1"),
        filiacao2: filiacao(d.filiacao2, false, "Filiação 2"),
        endereco: enderecoAluno.formatado,
        enderecoEstruturado: enderecoAluno.estruturado,
        escolaAnterior: maiusculas(d.escolaAnterior),
        possuiDeficiencia: deficiencia,
        deficienciaDetalhe: deficiencia ? maiusculas(d.deficienciaDetalhe) : "",
        possuiIrmaoEstuda: Boolean(irmao),
        irmao,
        observacao: maiusculas(d.observacao),
      };
      // Conta do responsável (Filiação 1): e-mail + senha forte.
      const email = texto(body.conta?.email).toLocaleLowerCase("pt-BR");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
        throw new Error("Informe um e-mail válido do responsável (ex.: nome@exemplo.com).");
      }
      const senha = String(body.conta?.senha ?? "");
      const erroSenha = erroSenhaForte(senha, String(body.conta?.confirmacaoSenha ?? ""));
      if (erroSenha) throw new Error(erroSenha);
      conta = { email, senha };
    } catch (e) {
      return json({ erro: e instanceof Error ? e.message : "Confira os campos do formulário." }, 400);
    }
    // Sem duplicar solicitação em aberto do mesmo estudante/ano/escola.
    const { data: pendentes } = await admin.from("cadastro_escolar_solicitacoes")
      .select("id,dados").eq("escola_id", link.escola_id)
      .eq("ano_letivo", link.ano_letivo)
      .in("situacao", ["Pendente", "Em análise", "Correção solicitada", "Comparecer presencialmente"]);
    const duplicada = (pendentes ?? []).some((s: any) =>
      digitos(s.dados?.cpf) === dados.cpf ||
      (normalizar(s.dados?.nomeCompleto) === normalizar(dados.nomeCompleto) &&
        texto(s.dados?.dataNascimento) === dados.dataNascimento));
    if (duplicada) {
      return json({ erro: "Já existe uma solicitação em análise para este estudante neste ano letivo. Aguarde a secretaria." }, 409);
    }

    // Conta do responsável sem duplicar: reaproveita por CPF/e-mail.
    const cpfResponsavel = dados.filiacao1.cpf;
    const [{ data: porCpf }, { data: porEmail }] = await Promise.all([
      admin.from("responsaveis_sialuno")
        .select("id,cpf,nome,email,senha_hash,recadastro_pendente")
        .eq("cpf", cpfResponsavel).maybeSingle(),
      admin.from("responsaveis_sialuno")
        .select("id,cpf,nome,email,senha_hash,recadastro_pendente")
        .ilike("email", conta.email).maybeSingle(),
    ]);
    if (porCpf && porEmail && porCpf.id !== porEmail.id) {
      return json({
        erro: "Este e-mail já está na conta de outro responsável. Use o e-mail da sua conta ou procure a secretaria.",
      }, 409);
    }
    if (!porCpf && porEmail) {
      return json({
        erro: "Este e-mail já está cadastrado para outro CPF. Confira o CPF da Filiação 1 ou use outro e-mail.",
      }, 409);
    }
    let responsavelId: string;
    if (porCpf) {
      const jaTemSenha = Boolean(porCpf.senha_hash) && !porCpf.recadastro_pendente;
      if (jaTemSenha) {
        // Já tem conta: exige a mesma senha, não troca nem duplica.
        if (!(await confereSenha(conta.senha, porCpf.senha_hash))) {
          return json({
            erro: "Este CPF já tem conta e a senha não confere. Digite a mesma senha da sua conta ou procure a secretaria.",
          }, 401);
        }
        if (porCpf.email && texto(porCpf.email).toLocaleLowerCase("pt-BR") !== conta.email) {
          return json({
            erro: "Este CPF já tem conta com outro e-mail. Use o e-mail da sua conta ou procure a secretaria.",
          }, 409);
        }
        if (!porCpf.email || !porCpf.nome) {
          await admin.from("responsaveis_sialuno").update({
            email: porCpf.email ?? conta.email,
            nome: porCpf.nome ?? dados.filiacao1.nome,
            atualizado_em: new Date().toISOString(),
          }).eq("id", porCpf.id);
        }
      } else {
        // Conta sem senha (ou recadastro pendente): grava a senha nova.
        const { error } = await admin.from("responsaveis_sialuno").update({
          nome: dados.filiacao1.nome,
          email: conta.email,
          senha_hash: await hashSenha(conta.senha),
          recadastro_pendente: false,
          atualizado_em: new Date().toISOString(),
        }).eq("id", porCpf.id);
        if (error) return json({ erro: "Não foi possível salvar a conta do responsável. Tente novamente." }, 400);
      }
      responsavelId = porCpf.id;
    } else {
      const { data: criado, error } = await admin.from("responsaveis_sialuno").insert({
        cpf: cpfResponsavel,
        nome: dados.filiacao1.nome,
        email: conta.email,
        senha_hash: await hashSenha(conta.senha),
        recadastro_pendente: false,
      }).select("id").single();
      if (error || !criado) {
        return json({ erro: "Não foi possível criar a conta do responsável. Confira CPF e e-mail e tente novamente." }, 409);
      }
      responsavelId = criado.id;
    }

    // Protocolo único + código secreto (só o hash vai ao banco).
    const codigoComprovante = novoToken() + novoToken();
    const comprovanteTokenHash = await sha256(codigoComprovante);
    let salva: any = null;
    for (let tentativa = 0; tentativa < 5 && !salva; tentativa++) {
      const protocolo = novoProtocolo(Number(link.ano_letivo));
      const { data, error } = await admin.from("cadastro_escolar_solicitacoes")
        .insert({
          escola_id: link.escola_id, ano_letivo: link.ano_letivo, link_id: link.id,
          dados, situacao: "Pendente",
          responsavel_id: responsavelId,
          responsavel_email: conta.email,
          protocolo,
          comprovante_token_hash: comprovanteTokenHash,
          historico: [{ acao: "solicitacao_publica", situacao: "Pendente", em: new Date().toISOString() }],
        })
        .select("id,protocolo,criado_em").single();
      if (!error) salva = data;
      else if (error.code !== "23505") {
        return json({ erro: "Não foi possível enviar agora. Tente novamente." }, 400);
      }
    }
    if (!salva) return json({ erro: "Não foi possível enviar agora. Tente novamente." }, 400);
    return json({
      protocolo: salva.protocolo,
      codigo: codigoComprovante,
      escolaNome: escola?.nome ?? "",
      anoLetivo: Number(link.ano_letivo),
      situacao: "Pendente",
      motivoAnalise: "",
      responsavelEmail: conta.email,
      criadoEm: salva.criado_em,
      dados,
    });
  }

  // ---------- Secretaria: sessão, papel e escola ----------
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: { user } } = await admin.auth.getUser(token);
  if (!user) return json({ erro: "Sessão inválida. Entre novamente." }, 401);
  const escolaId = texto(body.escolaId);
  if (!uuid(escolaId)) return json({ erro: "Escola não informada." }, 400);
  const { data: vinculos } = await admin.from("perfil_usuario")
    .select("escola_id,perfil(portal,nivel_acesso,ativo)")
    .eq("auth_uid", user.id).eq("ativo", true);
  let papel = "";
  let autorizado = (vinculos ?? []).some((v: any) => {
    const ok = v.perfil?.ativo && v.perfil?.portal === "sirede" &&
      ["secretaria", "diretor", "admin"].includes(v.perfil?.nivel_acesso) &&
      (v.perfil?.nivel_acesso === "admin" || v.escola_id === escolaId);
    if (ok) papel = v.perfil.nivel_acesso;
    return ok;
  });
  if (!autorizado && !(vinculos?.length)) {
    const { data: antigos } = await admin.from("perfis_usuarios")
      .select("papel,escola_id").eq("auth_uid", user.id).eq("ativo", true);
    autorizado = (antigos ?? []).some((p: any) => {
      const ok = ["secretaria", "diretor", "admin"].includes(p.papel) &&
        (p.papel === "admin" || p.escola_id === escolaId);
      if (ok) papel = p.papel;
      return ok;
    });
  }
  if (!autorizado) return json({ erro: "Sem permissão para Cadastro Escolar nesta escola." }, 403);
  const autorNome = texto(user.user_metadata?.nome || user.user_metadata?.name || user.email);

  if (acao === "link-status") {
    const ano = Number(body.anoLetivo) || 0;
    const { data } = await admin.from("cadastro_escolar_links")
      .select("id,ativo,criado_em").eq("escola_id", escolaId).eq("ano_letivo", ano)
      .order("criado_em", { ascending: false }).limit(1).maybeSingle();
    const prazo = ano ? await prazoCadastro(escolaId, ano) : null;
    return json({
      existe: Boolean(data), ativo: Boolean(data?.ativo),
      criadoEm: data?.criado_em ?? null, ...(prazo ?? {}),
    });
  }

  if (acao === "prazo-salvar") {
    const ano = Number(body.anoLetivo) || 0;
    if (!ano) return json({ erro: "Selecione o ano letivo." }, 400);
    if (await anoEncerrado(escolaId, ano)) {
      return json({ erro: `Ano letivo ${ano} encerrado: somente consulta.` }, 409);
    }
    const inicio = texto(body.prazoInicio) || null;
    const fim = texto(body.prazoFim) || null;
    if (Boolean(inicio) !== Boolean(fim)) {
      return json({ erro: inicio
        ? "Falta preencher: data final do prazo."
        : "Falta preencher: data inicial do prazo." }, 400);
    }
    if (inicio && !dataValida(inicio)) {
      return json({ erro: "Data inicial do prazo inválida. Confira o dia, o mês e o ano." }, 400);
    }
    if (fim && !dataValida(fim)) {
      return json({ erro: "Data final do prazo inválida. Confira o dia, o mês e o ano." }, 400);
    }
    if (inicio && fim && fim < inicio) {
      return json({ erro: "A data final do prazo é anterior à data inicial. Confira as duas datas." }, 400);
    }
    const { error } = await admin.from("cadastro_escolar_config").upsert({
      escola_id: escolaId, ano_letivo: ano,
      prazo_inicio: inicio, prazo_fim: fim,
      atualizado_por_auth_uid: user.id,
      atualizado_por_nome: autorNome || null,
      atualizado_em: new Date().toISOString(),
    }, { onConflict: "escola_id,ano_letivo" });
    if (error) return json({ erro: "Não foi possível salvar o prazo agora." }, 400);
    return json(await prazoCadastro(escolaId, ano));
  }

  if (acao === "link-gerar" || acao === "link-desativar") {
    const ano = Number(body.anoLetivo) || 0;
    if (!ano) return json({ erro: "Selecione o ano letivo." }, 400);
    if (await anoEncerrado(escolaId, ano)) {
      return json({ erro: `Ano letivo ${ano} encerrado: somente consulta.` }, 409);
    }
    await admin.from("cadastro_escolar_links")
      .update({ ativo: false, atualizado_em: new Date().toISOString() })
      .eq("escola_id", escolaId).eq("ano_letivo", ano).eq("ativo", true);
    if (acao === "link-desativar") return json({ desativado: true });
    const tokenLink = novoToken();
    const { error } = await admin.from("cadastro_escolar_links").insert({
      escola_id: escolaId, ano_letivo: ano,
      token_hash: await sha256(tokenLink), ativo: true,
      criado_por_auth_uid: user.id, criado_por_nome: autorNome || null,
    });
    if (error) return json({ erro: "Não foi possível gerar o link agora." }, 400);
    // O token só aparece nesta resposta; no banco fica só o hash.
    return json({ token: tokenLink, anoLetivo: ano });
  }

  if (acao === "listar") {
    const ano = Number(body.anoLetivo) || 0;
    let consulta = admin.from("cadastro_escolar_solicitacoes")
      .select("*").eq("escola_id", escolaId);
    if (ano) consulta = consulta.eq("ano_letivo", ano);
    if (texto(body.situacao)) consulta = consulta.eq("situacao", texto(body.situacao));
    const { data, error } = await consulta
      .order("criado_em", { ascending: false }).limit(500);
    if (error) return json({ erro: "Não foi possível listar as solicitações." }, 400);
    return json({
      solicitacoes: (data ?? []).map((s: any) => ({
        id: s.id, protocolo: s.protocolo ?? "",
        responsavelId: s.responsavel_id ?? "",
        responsavelEmail: s.responsavel_email ?? "",
        anoLetivo: Number(s.ano_letivo), dados: s.dados ?? {},
        situacao: s.situacao, motivoAnalise: s.motivo_analise ?? "",
        alunoId: s.aluno_id ?? "", matriculaId: s.matricula_id ?? "",
        historico: Array.isArray(s.historico) ? s.historico : [],
        analisadoPorNome: s.analisado_por_nome ?? "", analisadoEm: s.analisado_em ?? "",
        criadoEm: s.criado_em,
      })),
    });
  }

  if (acao === "analisar") {
    const id = texto(body.id);
    // iniciar-analise | aprovar | rejeitar | correcao | comparecer
    const decisao = texto(body.decisao);
    const motivo = texto(body.motivo);
    const decisoes = ["iniciar-analise", "aprovar", "rejeitar", "correcao", "comparecer"];
    if (!uuid(id) || !decisoes.includes(decisao)) {
      return json({ erro: "Análise inválida." }, 400);
    }
    if (["rejeitar", "correcao", "comparecer"].includes(decisao) && motivo.length < 3) {
      return json({
        erro: decisao === "comparecer"
          ? "Informe o motivo para o responsável comparecer presencialmente."
          : "Informe o motivo da rejeição/correção.",
      }, 400);
    }
    const { data: solic } = await admin.from("cadastro_escolar_solicitacoes")
      .select("*").eq("id", id).eq("escola_id", escolaId).maybeSingle();
    if (!solic) return json({ erro: "Solicitação não encontrada nesta escola." }, 404);
    if (solic.situacao === "Aprovada") {
      return json({ erro: "Solicitação já aprovada; matrícula já foi criada." }, 409);
    }
    const ano = Number(solic.ano_letivo);
    if (await anoEncerrado(escolaId, ano)) {
      return json({ erro: `Ano letivo ${ano} encerrado: somente consulta.` }, 409);
    }
    const situacaoPorDecisao: Record<string, string> = {
      "iniciar-analise": "Em análise",
      aprovar: "Aprovada",
      rejeitar: "Rejeitada",
      correcao: "Correção solicitada",
      comparecer: "Comparecer presencialmente",
    };
    const historico = Array.isArray(solic.historico) ? [...solic.historico] : [];
    historico.push({
      acao: decisao, situacao: situacaoPorDecisao[decisao],
      situacaoAnterior: solic.situacao,
      motivo: motivo || null,
      autor: autorNome || null, papel, em: new Date().toISOString(),
    });
    if (decisao !== "aprovar") {
      const situacao = situacaoPorDecisao[decisao];
      const { error } = await admin.from("cadastro_escolar_solicitacoes").update({
        situacao, motivo_analise: motivo || solic.motivo_analise || null, historico,
        analisado_por_auth_uid: user.id, analisado_por_nome: autorNome || null,
        analisado_em: new Date().toISOString(), atualizado_em: new Date().toISOString(),
      }).eq("id", id);
      if (error) return json({ erro: "Não foi possível salvar a análise." }, 400);
      return json({ situacao });
    }
    // Aprovar: reaproveita aluno por CPF ou nome+nascimento, sem duplicar.
    const d = solic.dados ?? {};
    const cpf = digitos(d.cpf);
    let aluno: any = null;
    if (cpf) {
      const { data } = await admin.from("alunos").select("id,escola_id,cpf,nome_completo,data_nascimento")
        .eq("cpf", cpf).limit(2);
      if ((data ?? []).length > 1) {
        return json({ erro: "Mais de um aluno com este CPF no sistema. Confira o cadastro antes de aprovar." }, 409);
      }
      aluno = data?.[0] ?? null;
    }
    if (!aluno) {
      const { data } = await admin.from("alunos").select("id,escola_id,cpf,nome_completo,data_nascimento")
        .eq("escola_id", escolaId).eq("data_nascimento", texto(d.dataNascimento)).limit(50);
      aluno = (data ?? []).find((a: any) =>
        normalizar(a.nome_completo) === normalizar(d.nomeCompleto)) ?? null;
    }
    if (aluno) {
      const { data: vigente } = await admin.from("matriculas").select("id,escola_id,situacao")
        .eq("aluno_id", aluno.id).eq("ano_letivo", ano)
        .in("situacao", ["Ativa", "Pendente"]).maybeSingle();
      if (vigente) {
        return json({
          erro: vigente.escola_id === escolaId
            ? "Aluno já tem matrícula vigente neste ano letivo nesta escola."
            : "Aluno já tem matrícula vigente neste ano letivo em outra escola.",
        }, 409);
      }
    } else {
      const filiacao = [d.filiacao1, d.filiacao2].filter(Boolean).map((f: any, i: number) => ({
        id: String(i + 1), nome: f.nome, cpf: f.cpf, dataNascimento: f.dataNascimento,
        parentesco: f.parentesco, telefone: f.telefone,
        resideComAluno: f.mesmoEndereco !== false,
        endereco: f.mesmoEndereco === false ? f.endereco : "",
        enderecoEstruturado: f.mesmoEndereco === false
          ? (f.enderecoEstruturado ?? null) : null,
        principalResponsavel: i === 0,
      }));
      const { data: criado, error } = await admin.from("alunos").insert({
        nome_completo: maiusculas(d.nomeCompleto),
        data_nascimento: texto(d.dataNascimento) || null,
        cpf: cpf || null,
        escola_id: escolaId,
        turma_id: null,
        periodo_letivo: ano,
        tipo_ensino: "Regular",
        etapa: texto(d.etapaEnsino) || null,
        nivel_ensino: texto(d.etapaAgregada) || null,
        turno: texto(d.turno) || null,
        endereco: maiusculas(d.endereco) || null,
        email_responsavel: solic.responsavel_email ?? null,
        nome_mae: d.filiacao1?.nome ?? null,
        nome_pai: d.filiacao2?.nome ?? null,
        telefone: digitos(d.filiacao1?.telefone) || null,
        escola_anterior: maiusculas(d.escolaAnterior) || null,
        filiacao,
        necessidade_especial_opcao: d.possuiDeficiencia ? "Sim" : "Não",
        observacoes_necessidades: d.possuiDeficiencia ? maiusculas(d.deficienciaDetalhe) : null,
        necessidades_especiais: d.possuiDeficiencia
          ? { possui: true, detalhe: maiusculas(d.deficienciaDetalhe) } : {},
      }).select("id,escola_id").single();
      if (error) return json({ erro: "Não foi possível criar o aluno. Nada foi aprovado." }, 400);
      aluno = criado;
    }
    const ativarEm = await inicioAno(escolaId, ano);
    // Matrícula central (etapa 1): ano seguinte nasce Ativa quando o
    // ano anterior já está concluído; sem ano anterior concluído, o
    // Cadastro Escolar segue Pendente até o início do ano letivo.
    const { data: anteriorConcluida } = await admin.from("matriculas")
      .select("id").eq("aluno_id", aluno.id).eq("escola_id", escolaId)
      .eq("ano_letivo", ano - 1).eq("situacao", "Concluída").maybeSingle();
    const situacaoCadastro = anteriorConcluida ? "Ativa" : "Pendente";
    const { data: matricula, error: erroMatricula } = await admin.from("matriculas").insert({
      aluno_id: aluno.id, escola_id: escolaId, ano_letivo: ano, turma_id: null,
      serie: texto(d.etapaEnsino) || null, tipo_ensino: "Regular",
      etapa_agregada: texto(d.etapaAgregada) || null,
      etapa_ensino: texto(d.etapaEnsino) || null,
      turno: texto(d.turno) || null,
      situacao: situacaoCadastro, tipo_matricula: "Cadastro Escolar",
      data_matricula: new Date().toISOString().slice(0, 10),
      escola_origem: maiusculas(d.escolaAnterior) || null,
      observacoes: maiusculas(d.observacao) || null,
      ativar_em: situacaoCadastro === "Ativa" ? null : ativarEm,
      historico: [{
        acao: "cadastro_escolar_aprovado", situacao: situacaoCadastro,
        justificativa: situacaoCadastro === "Ativa"
          ? "Solicitação pública aprovada pela secretaria; ano anterior concluído, matrícula já Ativa e pré-enturmada."
          : "Solicitação pública aprovada pela secretaria; pré-enturmada, ativa no início do ano letivo.",
        autor: autorNome || null, papel, em: new Date().toISOString(),
      }],
      criado_por_auth_uid: user.id, criado_por_nome: autorNome || null,
    }).select("id").single();
    if (erroMatricula) {
      return json({ erro: "Aluno conferido, mas a matrícula não foi criada. Tente aprovar novamente." }, 409);
    }
    await admin.from("alunos").update({
      escola_id: escolaId, turma_id: null, periodo_letivo: ano,
    }).eq("id", aluno.id);
    await admin.from("cadastro_escolar_solicitacoes").update({
      situacao: "Aprovada", motivo_analise: motivo || null, historico,
      aluno_id: aluno.id, matricula_id: matricula.id,
      analisado_por_auth_uid: user.id, analisado_por_nome: autorNome || null,
      analisado_em: new Date().toISOString(), atualizado_em: new Date().toISOString(),
    }).eq("id", id);
    // Se o ano já começou, a rotina ativa na hora; senão, no dia certo.
    await admin.rpc("ativar_matriculas_pendentes");
    return json({ situacao: "Aprovada", alunoId: aluno.id, matriculaId: matricula.id, ativarEm });
  }

  // ---------- Renovação ----------
  async function previaRenovacao(anoOrigem: number, anoDestino: number) {
    const [{ data: origens }, { data: encerramentos }, { data: destinos }] = await Promise.all([
      admin.from("matriculas").select("*").eq("escola_id", escolaId).eq("ano_letivo", anoOrigem),
      admin.from("encerramentos_ano_letivo")
        .select("aluno_id,situacao_final,resultado_final_alterado")
        .eq("escola_id", escolaId).eq("ano_letivo", anoOrigem),
      admin.from("matriculas").select("aluno_id,situacao")
        .eq("ano_letivo", anoDestino).in("situacao", ["Ativa", "Pendente"]),
    ]);
    const resultadoPorAluno = new Map((encerramentos ?? []).map((e: any) => [e.aluno_id, e]));
    const jaNoDestino = new Set((destinos ?? []).map((m: any) => m.aluno_id));
    const alunoIds = [...new Set((origens ?? []).map((m: any) => m.aluno_id))];
    const { data: alunos } = alunoIds.length
      ? await admin.from("alunos").select("id,nome_completo,data_nascimento")
        .in("id", alunoIds)
      : { data: [] as any[] };
    const nomePorAluno = new Map((alunos ?? []).map((a: any) => [a.id, a]));
    return (origens ?? []).map((m: any) => {
      const enc = resultadoPorAluno.get(m.aluno_id);
      const alterado = texto(enc?.resultado_final_alterado);
      const resultado = alterado.startsWith("Aprovado") ? "Aprovado"
        : alterado.startsWith("Reprovado") ? "Reprovado"
        : texto(enc?.situacao_final);
      const agregada = texto(m.etapa_agregada);
      const ensino = texto(m.etapa_ensino || m.serie);
      let elegivel = true;
      let motivo = "";
      let destino = { agregada, ensino };
      if (["Transferida", "Cancelada", "Abandono", "Falecido"].includes(m.situacao)) {
        elegivel = false; motivo = `Matrícula ${m.situacao.toLocaleLowerCase("pt-BR")} no ano de origem.`;
      } else if (jaNoDestino.has(m.aluno_id)) {
        elegivel = false; motivo = "Já tem matrícula vigente no ano de destino.";
      } else if (!resultado) {
        elegivel = false; motivo = "Sem resultado final no ano de origem (encerramento pendente).";
      } else if (resultado === "Aprovado" || resultado === "Reclassificação") {
        const seguinte = etapaSeguinte(agregada, ensino);
        if (!seguinte) {
          elegivel = false; motivo = "Concluiu a etapa final: concluinte, fora da renovação.";
        } else destino = seguinte;
      } else if (resultado !== "Reprovado") {
        elegivel = false; motivo = `Resultado ${resultado} não renova automaticamente.`;
      }
      return {
        matriculaOrigemId: m.id, alunoId: m.aluno_id,
        alunoNome: nomePorAluno.get(m.aluno_id)?.nome_completo ?? "",
        situacaoOrigem: m.situacao, resultado: resultado || "",
        tipoEnsino: texto(m.tipo_ensino) || "Regular",
        etapaAgregadaOrigem: agregada, etapaEnsinoOrigem: ensino,
        turno: texto(m.turno),
        etapaAgregadaDestino: destino.agregada, etapaEnsinoDestino: destino.ensino,
        elegivel, motivo,
      };
    }).sort((a: any, b: any) => a.alunoNome.localeCompare(b.alunoNome, "pt-BR"));
  }

  if (acao === "renovacao-previa" || acao === "renovacao-efetivar") {
    const anoOrigem = Number(body.anoOrigem) || 0;
    const anoDestino = Number(body.anoDestino) || 0;
    if (!anoOrigem || !anoDestino || anoDestino <= anoOrigem) {
      return json({ erro: "Selecione ano de origem e ano de destino posterior." }, 400);
    }
    const previa = await previaRenovacao(anoOrigem, anoDestino);
    if (acao === "renovacao-previa") return json({ previa });
    if (await anoEncerrado(escolaId, anoDestino)) {
      return json({ erro: `Ano letivo ${anoDestino} encerrado: somente consulta.` }, 409);
    }
    const selecionados = new Set(
      (Array.isArray(body.alunoIds) ? body.alunoIds : []).map(texto).filter(uuid));
    if (!selecionados.size) return json({ erro: "Selecione ao menos um estudante." }, 400);
    const ativarEm = await inicioAno(escolaId, anoDestino);
    const anoOrigemEncerrado = await anoEncerrado(escolaId, anoOrigem);
    let renovados = 0;
    const naoRenovados: { alunoNome: string; motivo: string }[] = [];
    for (const item of previa) {
      if (!selecionados.has(item.alunoId)) continue;
      if (!item.elegivel) {
        naoRenovados.push({ alunoNome: item.alunoNome, motivo: item.motivo });
        continue;
      }
      // Matrícula central (etapa 1): ano seguinte nasce Ativa quando
      // o ano anterior já está concluído/encerrado, sem esperar o
      // início do ano; renovando antes, Pendente até o encerramento
      // (a rotina de início de ano ativa quem ainda estiver Pendente).
      const situacaoRenovacao =
        item.situacaoOrigem === "Concluída" || anoOrigemEncerrado ? "Ativa" : "Pendente";
      const { error } = await admin.from("matriculas").insert({
        aluno_id: item.alunoId, escola_id: escolaId, ano_letivo: anoDestino,
        turma_id: null, serie: item.etapaEnsinoDestino || null,
        tipo_ensino: item.tipoEnsino,
        etapa_agregada: item.etapaAgregadaDestino || null,
        etapa_ensino: item.etapaEnsinoDestino || null,
        turno: item.turno || null,
        situacao: situacaoRenovacao, tipo_matricula: "Renovação",
        data_matricula: new Date().toISOString().slice(0, 10),
        ativar_em: situacaoRenovacao === "Ativa" ? null : ativarEm,
        historico: [{
          acao: "renovacao", situacao: situacaoRenovacao,
          justificativa: `Renovação de ${anoOrigem} para ${anoDestino}: ${item.resultado}, pré-enturmado em ${item.etapaEnsinoDestino}${situacaoRenovacao === "Ativa" ? ", já Ativa porque o ano anterior está concluído" : ", Pendente até o encerramento do ano de origem"}.`,
          autor: autorNome || null, papel, em: new Date().toISOString(),
        }],
        criado_por_auth_uid: user.id, criado_por_nome: autorNome || null,
      });
      if (error) {
        naoRenovados.push({ alunoNome: item.alunoNome, motivo: "Já tem matrícula vigente no ano de destino." });
      } else {
        renovados += 1;
        await admin.from("alunos").update({
          escola_id: escolaId, turma_id: null, periodo_letivo: anoDestino,
        }).eq("id", item.alunoId);
      }
    }
    const resumo = {
      selecionados: selecionados.size, renovados,
      naoRenovados: naoRenovados.length, detalhesNaoRenovados: naoRenovados,
      ativarEm,
    };
    await admin.from("renovacao_lotes").insert({
      escola_id: escolaId, ano_origem: anoOrigem, ano_destino: anoDestino,
      resumo, criado_por_auth_uid: user.id, criado_por_nome: autorNome || null,
    });
    await admin.rpc("ativar_matriculas_pendentes");
    return json({ resumo });
  }

  if (acao === "ativar-pendentes") {
    const { data, error } = await admin.rpc("ativar_matriculas_pendentes");
    if (error) return json({ erro: "Não foi possível ativar as pendentes agora." }, 400);
    return json({ ativadas: Number(data ?? 0) });
  }

  return json({ erro: "Ação não reconhecida." }, 400);
});
