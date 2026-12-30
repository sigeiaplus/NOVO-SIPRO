// Edge Function: Pessoas e Acessos do SIREDE (Servidores + Usuários
// numa tela só desde 2026-12-29; as tabelas continuam separadas).
//
// As tabelas `servidores` e `usuarios_acesso` são fechadas (RLS sem
// policy). Aqui o servidor confere sessão, papel e escola antes de
// qualquer leitura/escrita. O acesso ao SIGEIA continua em
// perfil/perfil_usuario. O link de redefinição é devolvido uma única
// vez para a secretaria copiar e enviar. A senha temporária também:
// é gerada aqui no servidor (aleatória forte, nunca logada nem
// gravada em texto puro), a conta Auth nasce/atualiza com
// app_metadata.trocar_senha_primeiro_acesso = true e o SIGEIA-AUTH
// pede a troca no primeiro acesso (com "Mais tarde"); ao trocar, o
// próprio usuário chama confirmar_troca_senha e a flag limpa. A
// consulta INEP lê a base nacional fechada escola_inep_consulta.
//
// Publicada junto da migration 20261226_turmas_servidores_usuarios.sql,
// com autorização de Henrique em 2026-12-26.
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

const digitos = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const texto = (v: unknown) => String(v ?? "").trim();
const maiusculas = (v: unknown) => texto(v).toLocaleUpperCase("pt-BR");
const lista = (v: unknown): string[] =>
  Array.isArray(v) ? v.map((x) => texto(x)).filter(Boolean) : [];

const UFS = new Set(["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"]);
// Naturalidade: cidade e UF separados na tela, combinados uma vez só no
// banco como "CIDADE/UF". Registro antigo nesse formato é lido de volta
// separado; UF fora das 27 não entra.
function separarNaturalidade(valor: unknown) {
  const t = texto(valor);
  const m = /^(.*?)[\s]*[/\-,][\s]*([A-Za-z]{2})$/.exec(t) || /^(.*\S)\s+([A-Za-z]{2})$/.exec(t);
  if (m && UFS.has(m[2].toUpperCase())) return { cidade: m[1].trim(), uf: m[2].toUpperCase() };
  return { cidade: t, uf: "" };
}
function juntarNaturalidade(cidade: unknown, uf: unknown, antigo: unknown) {
  const sep = separarNaturalidade(antigo);
  const c = maiusculas(texto(cidade) || sep.cidade);
  const u = maiusculas(uf) || sep.uf;
  if (!c) return "";
  return UFS.has(u) ? `${c}/${u}` : c;
}

function endereco(v: any) {
  const e = v && typeof v === "object" ? v : {};
  return {
    cep: digitos(e.cep),
    logradouro: maiusculas(e.logradouro),
    numero: maiusculas(e.numero),
    complemento: maiusculas(e.complemento),
    bairro: maiusculas(e.bairro),
    municipio: maiusculas(e.municipio),
    uf: maiusculas(e.uf).slice(0, 2),
  };
}

function mapearServidor(row: any) {
  const socio = row.socio_administrador && typeof row.socio_administrador === "object"
    ? row.socio_administrador
    : {};
  return {
    id: row.id,
    escolaId: row.escola_id,
    tipoDocumento: row.tipo_documento,
    documento: row.documento ?? "",
    nome: row.nome ?? "",
    dataNascimento: row.data_nascimento ?? "",
    naturalidade: row.naturalidade ?? "",
    naturalidadeCidade: separarNaturalidade(row.naturalidade).cidade,
    naturalidadeUf: separarNaturalidade(row.naturalidade).uf,
    estadoCivil: row.estado_civil ?? "",
    nomeFantasia: row.nome_fantasia ?? "",
    dataAbertura: row.data_abertura ?? "",
    situacaoCnpj: row.situacao_cnpj ?? "",
    socioAdministrador: {
      nome: socio.nome ?? "",
      dataNascimento: socio.dataNascimento ?? "",
      cpf: socio.cpf ?? "",
      estadoCivil: socio.estadoCivil ?? "",
      naturalidade: socio.naturalidade ?? "",
      naturalidadeCidade: separarNaturalidade(socio.naturalidade).cidade,
      naturalidadeUf: separarNaturalidade(socio.naturalidade).uf,
      endereco: { ...endereco({}), ...(socio.endereco ?? {}) },
    },
    endereco: { ...endereco({}), ...(row.endereco ?? {}) },
    cargos: row.cargos ?? [],
    turnos: row.turnos ?? [],
    email: row.email ?? "",
    telefone1: row.telefone1 ?? "",
    telefone2: row.telefone2 ?? "",
    formacao: row.formacao ?? "",
    formacaoTipo: row.formacao_tipo ?? "",
    registro: row.registro ?? "",
    vinculoTipo: row.vinculo_tipo ?? "",
    situacao: row.situacao ?? "Ativo",
  };
}

function mapearUsuario(row: any, servidor?: any, acesso: any = {}) {
  const documento = row.documento ?? servidor?.documento ?? "";
  return {
    id: row.id,
    escolaId: row.escola_id,
    servidorId: row.servidor_id ?? "",
    nome: row.nome ?? servidor?.nome ?? "",
    documento,
    dataNascimento: row.data_nascimento ?? servidor?.data_nascimento ?? "",
    sistemas: row.sistemas ?? [],
    situacao: row.situacao ?? "Ativo",
    cargos: servidor?.cargos ?? [],
    email: servidor?.email ?? "",
    // Pessoa -> usuário -> perfil_usuario -> conta Auth (SIGEIA-AUTH).
    cpfPendente: digitos(documento).length !== 11,
    temPerfil: Boolean(acesso.temPerfil),
    temAuth: Boolean(acesso.temAuth),
    convitePendente: Boolean(acesso.convitePendente),
    estadoAcesso: digitos(documento).length !== 11
      ? "Falta CPF"
      : acesso.temAuth ? "Já acessa"
      : acesso.convitePendente ? "Convite pendente"
      : "Falta ativar",
  };
}

// --- Link de redefinição com confirmação de identidade ---
// O link não é mais o recovery direto do Auth: é um token próprio,
// de uso único e validade curta. Quem abre confirma CPF, nome,
// nascimento e perguntas censuradas antes de criar a nova senha.
const normalizar = (v: unknown) =>
  texto(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLocaleUpperCase("pt-BR").replace(/\s+/g, " ").trim();

function censurar(valor: unknown): string {
  return texto(valor).split(/\s+/).filter(Boolean).map((palavra) => {
    if (palavra.length <= 2) return palavra;
    return palavra[0] + "•".repeat(Math.min(palavra.length - 1, 7));
  }).join(" ");
}

function embaralhar<T>(itens: T[]): T[] {
  const copia = [...itens];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

async function sha256Hex(valor: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(valor));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function tokenAleatorio(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}


// Senha temporária forte, gerada no servidor com crypto: 14
// caracteres com maiúscula, minúscula, número e símbolo das regras
// do SIGEIA (# - @ ! & *), sem caracteres que confundem (O/0/I/l/1).
// Nunca previsível, nunca logada, nunca gravada em texto puro.
function senhaTemporariaAleatoria(): string {
  const grupos = [
    "ABCDEFGHJKLMNPQRSTUVWXYZ",
    "abcdefghjkmnpqrstuvwxyz",
    "23456789",
    "#!@&*",
  ];
  const todos = grupos.join("");
  const sorteio = (limite: number) => {
    const bytes = new Uint32Array(1);
    crypto.getRandomValues(bytes);
    return bytes[0] % limite;
  };
  const chars = grupos.map((g) => g[sorteio(g.length)]);
  while (chars.length < 14) chars.push(todos[sorteio(todos.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = sorteio(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

// Mesmo identificador interno invisível do redefinir-senha-identidade:
// conta sem e-mail real nasce com ele; nunca mostrado nem usado para
// mensagem. Ao cadastrar e-mail real, troca na mesma conta.
const DOMINIO_INTERNO_BASE = "@interno.sigeia.invalid";
async function identificadorInterno(cpf: string): Promise<string> {
  return `u${(await sha256Hex(`sigeia:${cpf}`)).slice(0, 32)}${DOMINIO_INTERNO_BASE}`;
}

// Consulta INEP na base nacional (Censo Escolar) importada em
// public.escola_inep_consulta: tabela fechada (RLS sem policy), só
// esta leitura no servidor, devolvendo nome/município/UF.
async function consultarInepBase(admin: any, codigo: string) {
  const { data } = await admin.from("escola_inep_consulta")
    .select("codigo_inep,nome_escola,municipio,sigla_uf")
    .eq("codigo_inep", codigo).maybeSingle();
  if (data) return data;
  // Código pode estar gravado como número (sem zero à esquerda).
  const { data: numerico } = await admin.from("escola_inep_consulta")
    .select("codigo_inep,nome_escola,municipio,sigla_uf")
    .eq("codigo_inep", Number(codigo)).maybeSingle();
  return numerico ?? null;
}

// Identificador interno invisível (conta criada sem e-mail real pelo
// link de identidade): nunca mostrado nem usado para mensagem. Ao
// cadastrar e-mail real, ele troca o identificador na mesma conta.
const DOMINIO_INTERNO = "@interno.sigeia.invalid";
const ehIdentificadorInterno = (email: unknown) =>
  texto(email).toLowerCase().endsWith(DOMINIO_INTERNO);

async function trocarIdentificadorPorEmailReal(
  admin: any, userId: string, emailReal: string,
): Promise<void> {
  const { data: pessoa } = await admin
    .from("users").select("email").eq("id", userId).maybeSingle();
  if (!pessoa) return;
  const emailUsers = texto(pessoa.email).toLowerCase();
  // Só mexe quando users.email é o interno ou já é o e-mail real
  // (reparo de divergência); outro e-mail real não é sobrescrito.
  if (!ehIdentificadorInterno(emailUsers) && emailUsers !== emailReal) return;
  const { data: vinculos } = await admin
    .from("perfil_usuario").select("auth_uid")
    .eq("user_id", userId).not("auth_uid", "is", null).limit(1);
  const authUid = vinculos?.[0]?.auth_uid;
  if (!authUid) {
    // Sem conta vinculada ainda: users.email real é o identificador
    // que a ativação vai usar/encontrar.
    if (emailUsers !== emailReal) {
      await admin.from("users").update({ email: emailReal }).eq("id", userId);
    }
    return;
  }
  const { data: contaAtual } = await admin.auth.admin.getUserById(authUid);
  const emailAtual = texto(contaAtual?.user?.email).toLowerCase();
  if (emailAtual === emailReal) {
    if (emailUsers !== emailReal) {
      await admin.from("users").update({ email: emailReal }).eq("id", userId);
    }
    return;
  }
  if (!ehIdentificadorInterno(emailAtual) && emailAtual) return;
  const { error } = await admin.auth.admin.updateUserById(authUid, {
    email: emailReal, email_confirm: true,
  });
  if (error) {
    // E-mail real já em outra conta Auth antiga: mantém o interno e
    // repara users.email para o login por CPF achar a conta vinculada.
    console.error("trocarIdentificadorPorEmailReal falhou",
      (error as any)?.code ?? "", texto((error as any)?.message));
    if (emailAtual && emailUsers !== emailAtual) {
      await admin.from("users").update({ email: emailAtual }).eq("id", userId);
    }
    return;
  }
  await admin.from("users").update({ email: emailReal }).eq("id", userId);
}

interface PerguntaIdentidade {
  id: string;
  tipo: string;
  enunciado: string;
  opcoes: { id: string; rotulo: string }[];
  correta: string;
}

function montarPergunta(
  tipo: string,
  enunciado: string,
  certa: string,
  erradas: string[],
): PerguntaIdentidade | null {
  const certaCensurada = censurar(certa);
  const opcoesErradas = [...new Set(erradas.map(censurar))]
    .filter((o) => o && o !== certaCensurada)
    .slice(0, 3);
  if (!certaCensurada || opcoesErradas.length < 2) return null;
  const opcoes = embaralhar([certaCensurada, ...opcoesErradas])
    .map((rotulo) => ({ id: crypto.randomUUID(), rotulo }));
  return {
    id: crypto.randomUUID(),
    tipo,
    enunciado,
    opcoes,
    correta: opcoes.find((o) => o.rotulo === certaCensurada)!.id,
  };
}


// Vincula a pessoa de Servidores ao perfil de acesso (users +
// perfil_usuario) pelo CPF. Usado ao salvar o usuário e também ao
// gerar o link: pessoa migrada que completou o CPF depois em
// Servidores não precisa salvar o usuário de novo para ativar.
// Erro de vínculo nunca vai cru para a tela: código fica no log do
// servidor e a secretaria lê o motivo em português claro.
function erroVinculo(error: any, contexto: string): string {
  console.error("vincularPerfilPessoa falhou", contexto,
    error?.code ?? "", String(error?.message || error || ""));
  const msg = String(error?.message || "");
  if (error?.code === "23505" || /duplicate key|unique/i.test(msg)) {
    return "Esta pessoa já tem um vínculo de acesso igual nesta escola. Confira em Pessoas e Acessos antes de tentar de novo.";
  }
  return "Não foi possível vincular esta pessoa ao acesso agora. Tente novamente em instantes.";
}
async function vincularPerfilPessoa(
  admin: any, escolaId: string, servidor: any,
  sistemas: string[], situacao: string,
): Promise<{ userId: string | null; erro?: string; aviso?: string }> {
  const documento = digitos(servidor.documento);
  if (documento.length !== 11) return { userId: null };
  const { data: existente } = await admin
    .from("users").select("id,email").eq("cpf", documento).limit(2);
  if (existente && existente.length > 1) {
    return { userId: null, erro: "Há mais de um usuário com este CPF. Conferir antes de dar acesso." };
  }
  let userId: string;
  if (existente?.length === 1) {
    userId = existente[0].id;
    const emailNovo = texto(servidor.email).toLowerCase();
    if (emailNovo && !existente[0].email) {
      await admin.from("users").update({ email: emailNovo }).eq("id", userId);
    } else if (emailNovo && (ehIdentificadorInterno(existente[0].email)
      || texto(existente[0].email).toLowerCase() === emailNovo)) {
      await trocarIdentificadorPorEmailReal(admin, userId, emailNovo);
    }
  } else {
    const { data: criado, error: erroCriar } = await admin
      .from("users")
      .insert({
        nome: servidor.nome,
        cpf: documento,
        login: documento,
        email: texto(servidor.email).toLowerCase() || null,
        role: sistemas.includes("SIREDE") ? "secretaria" : "professor",
        escola_id: escolaId,
      })
      .select("id").single();
    if (erroCriar) return { userId: null, erro: erroVinculo(erroCriar, "criar usuario") };
    userId = criado.id;
  }
  const codigos = sistemas.map((x) => x === "SIREDE" ? "secretaria" : "professor");
  const { data: perfis } = await admin
    .from("perfil").select("id,codigo").in("codigo", codigos).eq("ativo", true);
  for (const perfil of perfis ?? []) {
    const vinculo: Record<string, unknown> = {
        user_id: userId,
        perfil_id: perfil.id,
        escola_id: escolaId,
        ativo: situacao === "Ativo",
        criado_por: "sirede-usuarios",
      };
    // SIDEGE identifica o professor pelo cadastro legado: sem
    // professor_id o login por CPF não encontra o professor.
    if (perfil.codigo === "professor" && servidor.professor_legado_id) {
      vinculo.professor_id = servidor.professor_legado_id;
    }
    const { error } = await admin.from("perfil_usuario").upsert(
      vinculo,
      { onConflict: "user_id,perfil_id,escola_id" },
    );
    if (error) return { userId: null, erro: erroVinculo(error, "vincular perfil") };
  }
  const aviso = (perfis ?? []).length < codigos.length
    ? "Acesso registrado, mas algum perfil padrão não foi encontrado para vincular."
    : undefined;
  return { userId, aviso };
}

function sistemasPeloCargo(cargos: unknown): string[] {
  const listaCargos = lista(cargos);
  const sistemas: string[] = [];
  if (listaCargos.some((c) => /gestor|secret|supervisor|coordenador/i.test(c))) sistemas.push("SIREDE");
  if (listaCargos.some((c) => /professor/i.test(c))) sistemas.push("SIDEGE");
  return sistemas;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "Método não permitido." }, 405);

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: { user } } = await admin.auth.getUser(token);
  if (!user) return json({ erro: "Sessão inválida. Entre novamente." }, 401);

  const body = await req.json().catch(() => ({}));
  const acao = texto(body.acao);

  // Confirmar a troca da senha temporária: ação do PRÓPRIO usuário,
  // depois de trocar a senha no SIGEIA-AUTH. Vale o JWT de quem
  // chama; só limpa a flag da própria conta, sem escola/papel de
  // secretaria (professor do SIDEGE também troca a dele).
  if (acao === "confirmar_troca_senha") {
    const { data: conta } = await admin.auth.admin.getUserById(user.id);
    const appMetadata = { ...(conta?.user?.app_metadata ?? {}) };
    if (appMetadata.trocar_senha_primeiro_acesso !== true) {
      return json({ ok: true, jaEstavaLimpa: true });
    }
    appMetadata.trocar_senha_primeiro_acesso = false;
    const { error } = await admin.auth.admin.updateUserById(user.id, {
      app_metadata: appMetadata,
    } as any);
    if (error) {
      console.error("confirmar_troca_senha falhou",
        (error as any)?.code ?? "", texto((error as any)?.message));
      return json({ erro: "Não foi possível confirmar a troca de senha. Tente novamente." }, 400);
    }
    return json({ ok: true });
  }

  const escolaId = texto(body.escolaId);
  if (!escolaId) return json({ erro: "Escola não informada." }, 400);

  // Papel conferido no servidor: perfil_usuario + perfil (fonte nova),
  // reserva perfis_usuarios só para conta sem vínculo novo.
  const { data: vinculos } = await admin
    .from("perfil_usuario")
    .select("escola_id,perfil(portal,nivel_acesso,ativo)")
    .eq("auth_uid", user.id)
    .eq("ativo", true);
  let autorizado = (vinculos ?? []).some((v: any) =>
    v.perfil?.ativo &&
    v.perfil?.portal === "sirede" &&
    ["secretaria", "diretor", "admin"].includes(v.perfil?.nivel_acesso) &&
    (v.perfil?.nivel_acesso === "admin" || v.escola_id === escolaId)
  );
  if (!autorizado && !(vinculos?.length)) {
    const { data: antigos } = await admin
      .from("perfis_usuarios")
      .select("papel,escola_id")
      .eq("auth_uid", user.id)
      .eq("ativo", true);
    autorizado = (antigos ?? []).some((p: any) =>
      ["secretaria", "diretor", "admin"].includes(p.papel) &&
      (p.papel === "admin" || p.escola_id === escolaId)
    );
  }
  if (!autorizado) {
    return json({ erro: "Sem permissão para Servidores e Usuários nesta escola." }, 403);
  }

  const erroBanco = (error: any) => {
    const msg = String(error?.message || "");
    if (/does not exist|schema cache|relation/i.test(msg)) {
      return json({
        erro: "Servidores e Usuários ainda dependem da migration aprovada. Nada foi salvo pela metade.",
      }, 400);
    }
    if (/duplicate|unique/i.test(msg)) {
      return json({ erro: "Já existe cadastro com este CPF/CNPJ nesta escola." }, 400);
    }
    return json({ erro: "Não foi possível concluir. Tente novamente." }, 400);
  };

  if (acao === "listar_servidores") {
    const { data, error } = await admin
      .from("servidores")
      .select("*")
      .eq("escola_id", escolaId)
      .order("nome");
    if (error) return erroBanco(error);
    return json({ servidores: (data ?? []).map(mapearServidor) });
  }

  if (acao === "salvar_servidor") {
    const s = body.servidor ?? {};
    const documento = digitos(s.documento);
    const tipoDocumento = documento.length === 14 ? "CNPJ" : "CPF";
    // Pessoa pode nascer em Servidores com CPF pendente; sem CPF ela
    // existe e vincula turmas, mas não gera login no SIGEIA-AUTH.
    if ((documento && ![11, 14].includes(documento.length)) || !texto(s.nome)) {
      return json({ erro: "Informe o nome e, se tiver, um CPF/CNPJ válido. Sem CPF, fica pendente." }, 400);
    }
    if (documento.length === 11 && !texto(s.dataNascimento)) {
      return json({ erro: "Com CPF, informe a data de nascimento para confirmar a identidade no link." }, 400);
    }
    // E-mail e telefone opcionais: formato só se preenchido.
    if (texto(s.email) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(texto(s.email))) {
      return json({ erro: "Confira o e-mail informado ou deixe vazio." }, 400);
    }
    if ([s.telefone1, s.telefone2].some((t) => texto(t) && ![10, 11].includes(digitos(t).length))) {
      return json({ erro: "Confira o telefone informado (com DDD) ou deixe vazio." }, 400);
    }
    if (!lista(s.cargos).length) {
      return json({ erro: "Selecione ao menos um cargo." }, 400);
    }
    const socio = s.socioAdministrador ?? {};
    const row: Record<string, unknown> = {
      escola_id: escolaId,
      tipo_documento: tipoDocumento,
      documento: documento || null,
      nome: maiusculas(s.nome),
      data_nascimento: tipoDocumento === "CPF" ? texto(s.dataNascimento) || null : null,
      naturalidade: tipoDocumento === "CPF" ? juntarNaturalidade(s.naturalidadeCidade, s.naturalidadeUf, s.naturalidade) || null : null,
      estado_civil: tipoDocumento === "CPF" ? texto(s.estadoCivil) || null : null,
      nome_fantasia: tipoDocumento === "CNPJ" ? maiusculas(s.nomeFantasia) || null : null,
      data_abertura: tipoDocumento === "CNPJ" ? texto(s.dataAbertura) || null : null,
      situacao_cnpj: tipoDocumento === "CNPJ" ? maiusculas(s.situacaoCnpj) || null : null,
      socio_administrador: tipoDocumento === "CNPJ"
        ? {
          nome: maiusculas(socio.nome),
          dataNascimento: texto(socio.dataNascimento),
          cpf: digitos(socio.cpf),
          estadoCivil: texto(socio.estadoCivil),
          naturalidade: juntarNaturalidade(socio.naturalidadeCidade, socio.naturalidadeUf, socio.naturalidade),
          endereco: endereco(socio.endereco),
        }
        : {},
      endereco: endereco(s.endereco),
      cargos: lista(s.cargos),
      turnos: lista(s.turnos),
      email: texto(s.email).toLowerCase() || null,
      telefone1: texto(s.telefone1) || null,
      telefone2: texto(s.telefone2) || null,
      formacao: maiusculas(s.formacao) || null,
      formacao_tipo: texto(s.formacaoTipo) || null,
      registro: maiusculas(s.registro) || null,
      vinculo_tipo: texto(s.vinculoTipo) || null,
      situacao: texto(s.situacao) || "Ativo",
    };
    const query = texto(s.id)
      ? admin.from("servidores").update(row).eq("id", texto(s.id)).eq("escola_id", escolaId)
      : admin.from("servidores").insert(row);
    const { data, error } = await query.select("*").single();
    if (error) return erroBanco(error);
    // Usuário da pessoa acompanha nome/CPF/nascimento de Servidores.
    await admin.from("usuarios_acesso").update({
      nome: data.nome,
      documento: data.documento,
      data_nascimento: data.data_nascimento,
    }).eq("servidor_id", data.id).eq("escola_id", escolaId);
    const emailRealServidor = texto(data.email).toLowerCase();
    if (emailRealServidor) {
      const { data: acessosPessoa } = await admin
        .from("usuarios_acesso").select("user_id")
        .eq("servidor_id", data.id).not("user_id", "is", null);
      for (const acessoPessoa of acessosPessoa ?? []) {
        await trocarIdentificadorPorEmailReal(admin, acessoPessoa.user_id, emailRealServidor);
      }
    }
    return json({ servidor: mapearServidor(data) });
  }

  if (acao === "listar_usuarios") {
    const { data, error } = await admin
      .from("usuarios_acesso")
      .select("*")
      .eq("escola_id", escolaId)
      .order("nome");
    if (error) return erroBanco(error);
    const servidorIds = [...new Set((data ?? []).map((u: any) => u.servidor_id).filter(Boolean))];
    const { data: servidores } = servidorIds.length
      ? await admin.from("servidores").select("id,nome,documento,data_nascimento,cargos,email").in("id", servidorIds).eq("escola_id", escolaId)
      : { data: [] as any[] };
    const porId = new Map((servidores ?? []).map((s: any) => [s.id, s]));
    const userIds = [...new Set((data ?? []).map((u: any) => u.user_id).filter(Boolean))];
    const { data: perfisUsuario } = userIds.length
      ? await admin.from("perfil_usuario").select("user_id,auth_uid,ativo").in("user_id", userIds).eq("escola_id", escolaId)
      : { data: [] as any[] };
    const usuarioIds = (data ?? []).map((u: any) => u.id);
    const { data: convites } = usuarioIds.length
      ? await admin.from("redefinicoes_senha_identidade")
        .select("usuario_acesso_id,expira_em")
        .in("usuario_acesso_id", usuarioIds)
        .is("usado_em", null).is("bloqueado_em", null)
        .gt("expira_em", new Date().toISOString())
      : { data: [] as any[] };
    const comConvite = new Set((convites ?? []).map((c: any) => c.usuario_acesso_id));
    return json({
      usuarios: (data ?? []).map((u: any) => mapearUsuario(u, porId.get(u.servidor_id), {
        temPerfil: (perfisUsuario ?? []).some((p: any) => p.user_id === u.user_id && p.ativo),
        temAuth: (perfisUsuario ?? []).some((p: any) => p.user_id === u.user_id && p.auth_uid),
        convitePendente: comConvite.has(u.id),
      })),
    });
  }

  if (acao === "salvar_usuario") {
    // Caminho confirmado por Henrique: cria a pessoa em Servidores e,
    // em Usuários, seleciona a pessoa. Sem usuário solto.
    const u = body.usuario ?? {};
    const servidorId = texto(u.servidorId);
    const sistemas = lista(u.sistemas).filter((x) => ["SIREDE", "SIDEGE"].includes(x));
    if (!servidorId) {
      return json({ erro: "Selecione a pessoa de Servidores. Usuário solto não entra: primeiro crie a pessoa em Servidores." }, 400);
    }
    if (sistemas.length === 0) {
      return json({ erro: "Selecione SIREDE, SIDEGE ou os dois." }, 400);
    }
    const { data: servidor } = await admin
      .from("servidores").select("*")
      .eq("id", servidorId).eq("escola_id", escolaId).maybeSingle();
    if (!servidor) return json({ erro: "Pessoa não encontrada em Servidores nesta escola." }, 404);
    const documento = digitos(servidor.documento);
    const situacao = texto(u.situacao) || "Ativo";

    let userId: string | null = null;
    let aviso: string | null = null;
    if (documento.length === 11) {
      const vinculo = await vincularPerfilPessoa(admin, escolaId, servidor, sistemas, situacao);
      if (vinculo.erro) return json({ erro: vinculo.erro }, 400);
      userId = vinculo.userId;
      aviso = vinculo.aviso ?? null;
    } else if (documento.length === 14) {
      aviso = "CNPJ registrado sem login: o acesso ao SIGEIA é por CPF da pessoa responsável.";
    } else {
      aviso = "Pessoa sem CPF: usuário fica pendente, sem login no SIGEIA-AUTH. Complete o CPF em Servidores e gere o link.";
    }

    const row: Record<string, unknown> = {
      escola_id: escolaId,
      servidor_id: servidor.id,
      user_id: userId,
      nome: servidor.nome,
      documento: documento || null,
      data_nascimento: servidor.data_nascimento || null,
      sistemas,
      situacao,
    };
    // Um usuário por pessoa nesta escola: editar ou criar pelo vínculo.
    const { data: existenteAcesso } = await admin
      .from("usuarios_acesso").select("id")
      .eq("escola_id", escolaId).eq("servidor_id", servidor.id).maybeSingle();
    const query = existenteAcesso?.id
      ? admin.from("usuarios_acesso").update(row).eq("id", existenteAcesso.id).eq("escola_id", escolaId)
      : admin.from("usuarios_acesso").insert(row);
    const { data, error } = await query.select("*").single();
    if (error) return erroBanco(error);
    return json({ usuario: mapearUsuario(data, servidor), aviso });
  }

  if (acao === "consultar_escola_inep") {
    const codigo = digitos(body.codigoInep);
    if (!/^\d{8}$/.test(codigo)) {
      return json({ erro: "Informe o código INEP com 8 dígitos." }, 400);
    }
    const achada = await consultarInepBase(admin, codigo);
    if (!achada) {
      return json({
        encontrada: false, codigoInep: codigo,
        aviso: "Escola não encontrada na base do INEP. Confira o código ou complete os dados.",
      });
    }
    return json({
      encontrada: true,
      escola: {
        nome: maiusculas(achada.nome_escola),
        codigoInep: digitos(achada.codigo_inep).padStart(8, "0"),
        municipio: maiusculas(achada.municipio),
        uf: maiusculas(achada.sigla_uf).slice(0, 2),
      },
    });
  }

  if (acao === "gerar_senha_temporaria") {
    const usuarioId = texto(body.usuarioId);
    const { data: acesso, error } = await admin
      .from("usuarios_acesso")
      .select("*")
      .eq("id", usuarioId)
      .eq("escola_id", escolaId)
      .maybeSingle();
    if (error) return erroBanco(error);
    if (!acesso) return json({ erro: "Usuário não encontrado nesta escola." }, 404);
    if (acesso.situacao !== "Ativo") {
      return json({ erro: "Usuário não está ativo. Ative antes de gerar a senha temporária." }, 400);
    }
    const { data: servidor } = acesso.servidor_id
      ? await admin.from("servidores").select("*").eq("id", acesso.servidor_id).eq("escola_id", escolaId).maybeSingle()
      : { data: null as any };
    if (!servidor) {
      return json({ erro: "Pessoa não encontrada em Pessoas e Acessos nesta escola. Confira o cadastro." }, 404);
    }
    const documentoPessoa = digitos(servidor.documento || acesso.documento);
    if (documentoPessoa.length !== 11) {
      return json({ erro: "Falta o CPF da pessoa. Complete o CPF em Pessoas e Acessos e gere a senha de novo. Sem CPF não há login no SIGEIA-AUTH." }, 400);
    }
    const sistemasAcesso = lista(acesso.sistemas).filter((x) => ["SIREDE", "SIDEGE"].includes(x));
    const sistemas = sistemasAcesso.length ? sistemasAcesso : sistemasPeloCargo(servidor.cargos);
    if (sistemas.length === 0) {
      return json({ erro: "Falta o sistema de acesso (SIREDE, SIDEGE ou os dois). Edite a pessoa, marque o sistema e gere a senha de novo." }, 400);
    }
    const vinculo = await vincularPerfilPessoa(admin, escolaId, servidor, sistemas, acesso.situacao);
    if (vinculo.erro) return json({ erro: vinculo.erro }, 400);
    if (!vinculo.userId) {
      return json({ erro: "Não foi possível vincular o perfil da pessoa. Confira CPF e sistema em Pessoas e Acessos." }, 400);
    }
    if (acesso.user_id !== vinculo.userId || digitos(acesso.documento) !== documentoPessoa) {
      await admin.from("usuarios_acesso").update({
        user_id: vinculo.userId,
        nome: servidor.nome,
        documento: documentoPessoa,
        data_nascimento: servidor.data_nascimento || acesso.data_nascimento,
        sistemas,
      }).eq("id", acesso.id).eq("escola_id", escolaId);
      acesso.user_id = vinculo.userId;
    }

    const { data: pessoa } = await admin
      .from("users").select("nome,email,cpf").eq("id", acesso.user_id).maybeSingle();
    const emailCadastrado = texto(pessoa?.email).toLowerCase();
    const emailReal = ehIdentificadorInterno(emailCadastrado)
      ? texto(servidor.email).toLowerCase()
      : texto(emailCadastrado || servidor.email).toLowerCase();
    const interno = await identificadorInterno(documentoPessoa);
    const emailLogin = emailReal || interno;
    const telefoneDigitos = digitos(servidor.telefone1);
    const telefone = [10, 11].includes(telefoneDigitos.length)
      ? `+55${telefoneDigitos}` : "";

    // Conta Auth: vínculo existente, ou conta pelo identificador
    // (real/interno/telefone), ou primeira ativação agora.
    let authUid: string | null = null;
    const { data: vinculosPessoa } = await admin
      .from("perfil_usuario").select("id,auth_uid")
      .eq("user_id", acesso.user_id).eq("ativo", true);
    authUid = (vinculosPessoa ?? []).find((v: any) => v.auth_uid)?.auth_uid ?? null;
    if (!authUid) {
      const { data: listaContas } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      authUid = (listaContas?.users ?? []).find(
        (u: any) => [emailLogin, interno].includes(texto(u.email).toLowerCase())
          || (telefone && digitos(u.phone) === digitos(telefone)),
      )?.id ?? null;
    }

    const senhaTemporaria = senhaTemporariaAleatoria();
    let emailFinalConta = emailLogin;
    if (authUid) {
      const { data: contaAtual } = await admin.auth.admin.getUserById(authUid);
      const emailAtual = texto(contaAtual?.user?.email).toLowerCase();
      emailFinalConta = emailAtual || interno;
      const appMetadata = {
        ...(contaAtual?.user?.app_metadata ?? {}),
        trocar_senha_primeiro_acesso: true,
      };
      const { error: erroUpdate } = await admin.auth.admin.updateUserById(authUid, {
        password: senhaTemporaria,
        app_metadata: appMetadata,
      } as any);
      if (erroUpdate) {
        console.error("gerar_senha_temporaria: updateUserById falhou",
          (erroUpdate as any)?.code ?? "", texto((erroUpdate as any)?.message));
        return json({ erro: "Não foi possível gerar a senha temporária. Tente novamente." }, 400);
      }
    } else {
      let { data: criado, error: erroCriar } = await admin.auth.admin.createUser({
        email: emailLogin,
        email_confirm: true,
        ...(telefone ? { phone: telefone, phone_confirm: true } : {}),
        password: senhaTemporaria,
        user_metadata: { nome: texto(pessoa?.nome || acesso.nome) },
        app_metadata: {
          identificador_interno: !emailReal,
          trocar_senha_primeiro_acesso: true,
        },
      } as any);
      if ((erroCriar || !criado?.user) && emailLogin !== interno) {
        // E-mail real já em outra conta: cria com o identificador
        // interno invisível em vez de travar a ativação.
        const retry = await admin.auth.admin.createUser({
          email: interno,
          email_confirm: true,
          password: senhaTemporaria,
          user_metadata: { nome: texto(pessoa?.nome || acesso.nome) },
          app_metadata: {
            identificador_interno: true,
            trocar_senha_primeiro_acesso: true,
          },
        } as any);
        criado = retry.data;
        erroCriar = retry.error;
        if (!erroCriar && criado?.user) emailFinalConta = interno;
      }
      if (erroCriar || !criado?.user) {
        console.error("gerar_senha_temporaria: createUser falhou",
          (erroCriar as any)?.code ?? "", texto((erroCriar as any)?.message));
        return json({ erro: "Não foi possível criar a conta de acesso com a senha temporária. Confira o cadastro e tente novamente." }, 400);
      }
      authUid = criado.user.id;
    }

    if (emailCadastrado !== emailFinalConta) {
      await admin.from("users").update({ email: emailFinalConta }).eq("id", acesso.user_id);
    }
    await admin.from("perfil_usuario")
      .update({ auth_uid: authUid })
      .eq("user_id", acesso.user_id)
      .is("auth_uid", null);
    // Senha nova destrava bloqueio do questionário/login, como no link.
    await admin.from("tentativas_login").delete()
      .eq("cpf_hash", await sha256Hex(documentoPessoa));
    await admin.from("recuperacao_senha_questionario").update({
      tentativas: 0, bloqueado_ate: null, desafio_hash: null, desafio_expira_em: null,
    }).eq("user_id", acesso.user_id);

    const nome = texto(pessoa?.nome || acesso.nome);
    return json({
      senhaTemporaria,
      mensagem:
        `Olá, ${nome}. Sua senha temporária do SIGEIA é: ${senhaTemporaria}\n` +
        "Entre pelo seu CPF no SIGEIA-AUTH. No primeiro acesso, o sistema pede " +
        "para você trocar essa senha por uma sua (dá para adiar com \"Mais tarde\"). " +
        "Não compartilhe com ninguém. Se não foi você que pediu, procure a secretaria da escola.",
    });
  }

  if (acao === "gerar_link_redefinicao") {
    const usuarioId = texto(body.usuarioId);
    const { data: acesso, error } = await admin
      .from("usuarios_acesso")
      .select("*")
      .eq("id", usuarioId)
      .eq("escola_id", escolaId)
      .maybeSingle();
    if (error) return erroBanco(error);
    if (!acesso) return json({ erro: "Usuário não encontrado nesta escola." }, 404);
    if (acesso.situacao !== "Ativo") {
      return json({ erro: "Usuário não está ativo. Ative antes de gerar o link." }, 400);
    }
    const { data: servidor } = acesso.servidor_id
      ? await admin.from("servidores").select("*").eq("id", acesso.servidor_id).eq("escola_id", escolaId).maybeSingle()
      : { data: null as any };
    if (!servidor) {
      return json({ erro: "Pessoa não encontrada em Servidores nesta escola. Confira o cadastro em Servidores." }, 404);
    }
    // Pendência real, dita com clareza: CPF e nascimento vêm de
    // Servidores. E-mail e telefone são opcionais e não travam o link.
    // Sem inventar dado e sem exigir salvar de novo.
    const documentoPessoa = digitos(servidor.documento || acesso.documento);
    if (documentoPessoa.length !== 11) {
      return json({ erro: "Falta o CPF da pessoa. Complete o CPF em Servidores e gere o link de novo. Sem CPF não há login no SIGEIA-AUTH." }, 400);
    }
    const nascimento = texto(servidor.data_nascimento || acesso.data_nascimento);
    if (!nascimento) {
      return json({
        erro: "Falta a data de nascimento da pessoa. Complete em Servidores e gere o link de novo: sem nascimento não dá para confirmar a identidade.",
      }, 400);
    }
    const sistemasAcesso = lista(acesso.sistemas).filter((x) => ["SIREDE", "SIDEGE"].includes(x));
    const sistemas = sistemasAcesso.length ? sistemasAcesso : sistemasPeloCargo(servidor.cargos);
    if (sistemas.length === 0) {
      return json({ erro: "Falta o sistema de acesso (SIREDE, SIDEGE ou os dois). Edite o usuário, marque o sistema e gere o link de novo." }, 400);
    }

    // Pessoa migrada que completou o CPF depois: o vínculo com o
    // perfil é feito aqui, na hora de gerar o link, sem precisar
    // salvar o usuário de novo selecionando a pessoa.
    const vinculo = await vincularPerfilPessoa(admin, escolaId, servidor, sistemas, acesso.situacao);
    if (vinculo.erro) return json({ erro: vinculo.erro }, 400);
    if (!vinculo.userId) {
      return json({ erro: "Não foi possível vincular o perfil da pessoa. Confira CPF e sistema em Usuários." }, 400);
    }
    if (acesso.user_id !== vinculo.userId || digitos(acesso.documento) !== documentoPessoa) {
      await admin.from("usuarios_acesso").update({
        user_id: vinculo.userId,
        nome: servidor.nome,
        documento: documentoPessoa,
        data_nascimento: nascimento,
        sistemas,
      }).eq("id", acesso.id).eq("escola_id", escolaId);
      acesso.user_id = vinculo.userId;
      acesso.documento = documentoPessoa;
      acesso.data_nascimento = nascimento;
      acesso.sistemas = sistemas;
    }

    const { data: pessoa } = await admin
      .from("users")
      .select("nome,email,cpf")
      .eq("id", acesso.user_id)
      .maybeSingle();

    // Perguntas censuradas a partir dos vínculos reais da pessoa.
    // Sem dado real, a pergunta simplesmente não entra (nada inventado).
    const perguntas: PerguntaIdentidade[] = [];

    const { data: vinculosPessoa } = await admin
      .from("perfil_usuario")
      .select("escola_id")
      .eq("user_id", acesso.user_id)
      .eq("ativo", true);
    const escolaIdsPessoa = [...new Set([
      escolaId,
      ...(vinculosPessoa ?? []).map((v: any) => v.escola_id).filter(Boolean),
    ])];
    const { data: escolasPessoa } = await admin
      .from("escolas")
      .select("id,nome,endereco,numero,bairro,municipio,uf")
      .in("id", escolaIdsPessoa);
    const { data: outrasEscolas } = await admin
      .from("escolas")
      .select("id,nome,endereco,bairro,municipio")
      .not("id", "in", `(${escolaIdsPessoa.join(",")})`)
      .limit(30);

    const escolaPrincipal = (escolasPessoa ?? []).find((e: any) => e.id === escolaId)
      ?? (escolasPessoa ?? [])[0];
    if (escolaPrincipal?.nome) {
      const pergunta = montarPergunta(
        "escola",
        "Em qual escola você tem vínculo?",
        escolaPrincipal.nome,
        embaralhar((outrasEscolas ?? []).map((e: any) => e.nome).filter(Boolean)),
      );
      if (pergunta) perguntas.push(pergunta);
    }

    const enderecoServidor = servidor?.endereco && typeof servidor.endereco === "object"
      ? servidor.endereco
      : {};
    const enderecoCerto = [enderecoServidor.logradouro, enderecoServidor.bairro, enderecoServidor.municipio]
      .map(texto).filter(Boolean).join(", ");
    if (enderecoCerto) {
      const { data: outrosServidores } = await admin
        .from("servidores")
        .select("endereco")
        .eq("escola_id", escolaId)
        .neq("id", servidor.id)
        .limit(30);
      const erradas = embaralhar((outrosServidores ?? []).map((o: any) => {
        const e = o.endereco ?? {};
        return [e.logradouro, e.bairro, e.municipio].map(texto).filter(Boolean).join(", ");
      }).filter(Boolean));
      const pergunta = montarPergunta(
        "endereco",
        "Qual é o seu endereço cadastrado?",
        enderecoCerto,
        erradas,
      );
      if (pergunta) perguntas.push(pergunta);
    } else if (escolaPrincipal?.endereco) {
      const certo = [escolaPrincipal.endereco, escolaPrincipal.bairro, escolaPrincipal.municipio]
        .map(texto).filter(Boolean).join(", ");
      const erradas = embaralhar((outrasEscolas ?? []).map((e: any) =>
        [e.endereco, e.bairro, e.municipio].map(texto).filter(Boolean).join(", ")
      ).filter(Boolean));
      const pergunta = montarPergunta(
        "endereco_escola",
        "Qual é o endereço da escola do seu vínculo?",
        certo,
        erradas,
      );
      if (pergunta) perguntas.push(pergunta);
    }

    // Turma e disciplina que ministra: professores é ligado por nome
    // (sem CPF na tabela conhecida), então casa nome + escola e só
    // usa se houver vínculo real em turma_disciplinas.
    const nomePessoa = normalizar(pessoa?.nome || acesso.nome);
    const { data: professores } = await admin
      .from("professores")
      .select("id,nome,disciplina,escola_id")
      .eq("escola_id", escolaId);
    const professor = (professores ?? []).find((pr: any) => normalizar(pr.nome) === nomePessoa);
    if (professor) {
      const { data: vinculosTurma } = await admin
        .from("turma_disciplinas")
        .select("turma_id,disciplina_id")
        .eq("professor_id", professor.id);
      const turmaIds = [...new Set((vinculosTurma ?? []).map((v: any) => v.turma_id).filter(Boolean))];
      const disciplinaIds = [...new Set((vinculosTurma ?? []).map((v: any) => v.disciplina_id).filter(Boolean))];
      if (turmaIds.length) {
        const { data: turmasPessoa } = await admin
          .from("turmas").select("id,nome").in("id", turmaIds);
        const { data: outrasTurmas } = await admin
          .from("turmas").select("id,nome").eq("escola_id", escolaId)
          .not("id", "in", `(${turmaIds.join(",")})`).limit(30);
        const certa = embaralhar((turmasPessoa ?? []).map((t: any) => t.nome).filter(Boolean))[0];
        if (certa) {
          const pergunta = montarPergunta(
            "turma",
            "Em qual turma você ministra aulas?",
            certa,
            embaralhar((outrasTurmas ?? []).map((t: any) => t.nome).filter(Boolean)),
          );
          if (pergunta) perguntas.push(pergunta);
        }
      }
      const disciplinaCerta = texto(professor.disciplina);
      if (disciplinaCerta || disciplinaIds.length) {
        let certa = disciplinaCerta;
        if (!certa && disciplinaIds.length) {
          const { data: disciplinasPessoa } = await admin
            .from("disciplinas").select("id,nome").in("id", disciplinaIds);
          certa = embaralhar((disciplinasPessoa ?? []).map((d: any) => d.nome).filter(Boolean))[0] ?? "";
        }
        if (certa) {
          const { data: outrasDisciplinas } = await admin
            .from("disciplinas").select("nome").limit(40);
          const pergunta = montarPergunta(
            "disciplina",
            "Qual disciplina você ministra?",
            certa,
            embaralhar((outrasDisciplinas ?? []).map((d: any) => d.nome)
              .filter((n: string) => n && normalizar(n) !== normalizar(certa))),
          );
          if (pergunta) perguntas.push(pergunta);
        }
      }
    }

    // Link anterior ainda válido é bloqueado: vale só o mais novo.
    await admin
      .from("redefinicoes_senha_identidade")
      .update({ bloqueado_em: new Date().toISOString() })
      .eq("usuario_acesso_id", acesso.id)
      .is("usado_em", null)
      .is("bloqueado_em", null);

    const tokenLink = tokenAleatorio();
    const expiraEm = new Date(Date.now() + 30 * 60 * 1000);
    const { error: erroInsert } = await admin
      .from("redefinicoes_senha_identidade")
      .insert({
        token_hash: await sha256Hex(tokenLink),
        usuario_acesso_id: acesso.id,
        escola_id: escolaId,
        user_id: acesso.user_id,
        servidor_id: acesso.servidor_id,
        perguntas,
        expira_em: expiraEm.toISOString(),
        criado_por: user.id,
      });
    if (erroInsert) return erroBanco(erroInsert);

    const link = `https://sirede.vercel.app/?redefinir=${tokenLink}`;
    const nome = texto(pessoa?.nome || acesso.nome);
    return json({
      link,
      expiraEm: expiraEm.toISOString(),
      perguntas: perguntas.map((p) => p.tipo),
      mensagem:
        `Olá, ${nome}. Segue o link para redefinir a sua senha do SIGEIA: ${link}\n` +
        "O link vale por 30 minutos, uma única vez. Ao abrir, confirme seu CPF, " +
        "nome completo, data de nascimento e as perguntas de segurança para criar a nova senha. " +
        "Não compartilhe com ninguém. Se não foi você que pediu, procure a secretaria da escola.",
    });
  }

  // --- Atribuir Professores ---
  // Pessoa de Servidores com cargo Professor(a) + turma + componente
  // + início/fim. O histórico fica em vinculos_professor_turma
  // (fechada); turma_disciplinas.professor_id é o espelho vigente
  // lido pelo restante do sistema. Fora do período o espelho é
  // retirado: a turma some para o professor, sem apagar histórico.
  const hojeSaoPaulo = () =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" })
      .format(new Date());
  const dataValida = (v: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(texto(v));
  const vigenteEm = (v: any, dia: string) =>
    !v.encerrado_em && texto(v.data_inicio) <= dia &&
    (!v.data_fim || texto(v.data_fim) >= dia);
  const situacaoVinculo = (v: any, dia: string) =>
    v.encerrado_em ? "Encerrado"
    : texto(v.data_inicio) > dia ? "Futuro"
    : v.data_fim && texto(v.data_fim) < dia ? "Terminado"
    : "Ativo";

  async function sincronizarVinculosProfessores() {
    const dia = hojeSaoPaulo();
    const { data: vinculos, error } = await admin
      .from("vinculos_professor_turma")
      .select("*")
      .eq("escola_id", escolaId);
    if (error) return { vinculos: [] as any[], error };
    for (const v of vinculos ?? []) {
      if (!v.turma_disciplina_id) continue;
      const { data: td } = await admin
        .from("turma_disciplinas")
        .select("id,professor_id,servidor_id")
        .eq("id", v.turma_disciplina_id)
        .maybeSingle();
      if (!td) continue;
      if (vigenteEm(v, dia)) {
        if (td.professor_id !== v.professor_id || td.servidor_id !== v.servidor_id) {
          await admin.from("turma_disciplinas").update({
            professor_id: v.professor_id,
            servidor_id: v.servidor_id,
            professor_vinculo_inicio: v.data_inicio,
            professor_vinculo_fim: v.data_fim,
            ...(v.componente_id ? { componente_id: v.componente_id } : {}),
          }).eq("id", td.id);
        }
      } else if (
        td.servidor_id === v.servidor_id &&
        (!v.professor_id || td.professor_id === v.professor_id)
      ) {
        // Terminado, encerrado ou ainda futuro: não opera para ele.
        await admin.from("turma_disciplinas").update({
          professor_id: null,
          servidor_id: null,
          professor_vinculo_inicio: null,
          professor_vinculo_fim: null,
        }).eq("id", td.id);
      }
    }
    return { vinculos: vinculos ?? [], error: null };
  }


  if (acao === "listar_contagens_turmas") {
    // Contagens calculadas dos enturmados, só agregado: nenhum
    // aluno é exposto. AEE vem das necessidades especiais da
    // ficha; beneficiário, do campo da ficha do aluno.
    const periodoLetivoId = texto(body.periodoLetivoId);
    let turmasQuery = admin.from("turmas").select("id")
      .eq("escola_id", escolaId);
    if (periodoLetivoId) {
      turmasQuery = turmasQuery.eq("periodo_letivo_id", periodoLetivoId);
    }
    const { data: turmas, error: erroTurmas } = await turmasQuery;
    if (erroTurmas) return erroBanco(erroTurmas);
    const turmaIds = (turmas ?? []).map((t: any) => String(t.id));
    const contagens = new Map(turmaIds.map((id) => [id, {
      turmaId: id, total: 0, meninos: 0, meninas: 0,
      aee: 0, transporte: 0, beneficiarios: 0,
    }]));
    if (turmaIds.length) {
      const { data: alunos, error: erroAlunos } = await admin
        .from("alunos")
        .select("turma_id,sexo,transporte_escolar,necessidades_especiais,necessidade_especial_opcao,transtorno_espectro_autista,altas_habilidades_superdotacao,outros_necessidades,exclusivo_sala_recursos,exclusivo_certificacao,recebe_beneficios_programas_sociais")
        .eq("escola_id", escolaId)
        .in("turma_id", turmaIds);
      if (erroAlunos) return erroBanco(erroAlunos);
      const possui = (v: unknown) => {
        const t = normalizar(v);
        return !!t && t !== "NAO POSSUI" && t !== "NAO";
      };
      for (const aluno of alunos ?? []) {
        const c = contagens.get(String(aluno.turma_id));
        if (!c) continue;
        c.total += 1;
        const sexo = normalizar(aluno.sexo);
        if (sexo === "M" || sexo.startsWith("MASC")) c.meninos += 1;
        if (sexo === "F" || sexo.startsWith("FEM")) c.meninas += 1;
        let ne: any = aluno.necessidades_especiais;
        if (typeof ne === "string") {
          try { ne = JSON.parse(ne); } catch { ne = {}; }
        }
        const aee = Boolean(
          ne?.possuiNecessidades ||
          (Array.isArray(ne?.deficiencias) && ne.deficiencias.length) ||
          possui(aluno.necessidade_especial_opcao) ||
          possui(aluno.transtorno_espectro_autista) ||
          possui(aluno.altas_habilidades_superdotacao) ||
          possui(aluno.outros_necessidades) ||
          aluno.exclusivo_sala_recursos ||
          aluno.exclusivo_certificacao,
        );
        if (aee) c.aee += 1;
        const transporte = normalizar(aluno.transporte_escolar);
        if (transporte && transporte !== "NAO UTILIZA") c.transporte += 1;
        if (aluno.recebe_beneficios_programas_sociais) c.beneficiarios += 1;
      }
    }
    return json({ contagens: [...contagens.values()] });
  }

  if (
    acao === "listar_vinculos_professores" ||
    acao === "salvar_vinculo_professor" ||
    acao === "encerrar_vinculo_professor"
  ) {
    const periodoLetivoId = texto(body.periodoLetivoId);
    const { data: periodo } = periodoLetivoId
      ? await admin.from("periodos_letivos")
        .select("id,nome,ano_administrativo,situacao")
        .eq("id", periodoLetivoId).maybeSingle()
      : { data: null as any };
    const anoEncerrado = periodo?.situacao === "Encerrado";

    if (acao !== "listar_vinculos_professores" && anoEncerrado) {
      return json({
        erro: "Ano letivo encerrado: somente consulta. Não é possível criar, editar ou encerrar vínculo neste ano.",
      }, 400);
    }

    if (acao === "listar_vinculos_professores") {
      const sincronizado = await sincronizarVinculosProfessores();
      if (sincronizado.error) return erroBanco(sincronizado.error);

      let turmasQuery = admin.from("turmas")
        .select("id,codigo,nome,sigla,turno,periodo_letivo_id,programa_curricular_id,endereco_tipo,endereco,tipo_turma_inep,etapa_agregada,etapa_ensino_inep,etapa_ensino,nivel,ano_serie,serie_sigla,etapa_sigla,tipo_ensino_sigla")
        .eq("escola_id", escolaId).order("nome");
      if (periodoLetivoId) {
        turmasQuery = turmasQuery.eq("periodo_letivo_id", periodoLetivoId);
      }
      const [
        { data: turmas, error: erroTurmas },
        { data: servidores, error: erroServidores },
      ] = await Promise.all([
        turmasQuery,
        admin.from("servidores").select("id,nome,cargos,situacao,documento")
          .eq("escola_id", escolaId).order("nome"),
      ]);
      if (erroTurmas) return erroBanco(erroTurmas);
      if (erroServidores) return erroBanco(erroServidores);

      const turmaIds = (turmas ?? []).map((t: any) => String(t.id));
      const programaIds = [...new Set(
        (turmas ?? []).map((t: any) => t.programa_curricular_id).filter(Boolean),
      )];
      const [{ data: componentes }, { data: tdRows }] = await Promise.all([
        programaIds.length
          ? admin.from("componentes_curriculares")
            .select("id,matriz_id,disciplina_id,disciplina_nome,codigo_disciplina,ordem_exibicao,situacao")
            .in("matriz_id", programaIds).order("ordem_exibicao")
          : Promise.resolve({ data: [] as any[] }),
        turmaIds.length
          ? admin.from("turma_disciplinas")
            .select("id,turma_id,disciplina_id,componente_id,professor_id,servidor_id")
            .in("turma_id", turmaIds)
          : Promise.resolve({ data: [] as any[] }),
      ]);
      const disciplinaIds = [...new Set([
        ...(componentes ?? []).map((c: any) => c.disciplina_id),
        ...(tdRows ?? []).map((td: any) => td.disciplina_id),
      ].filter(Boolean))];
      const { data: disciplinas } = disciplinaIds.length
        ? await admin.from("disciplinas").select("id,nome").in("id", disciplinaIds)
        : { data: [] as any[] };
      const disciplinaNome = new Map(
        (disciplinas ?? []).map((d: any) => [String(d.id), d.nome]),
      );

      // Opções de componente por turma: Programa Curricular da turma;
      // sem programa, os componentes já vinculados à turma.
      const opcoesComponentes: any[] = [];
      for (const turma of turmas ?? []) {
        const doPrograma = (componentes ?? []).filter((c: any) =>
          c.matriz_id === turma.programa_curricular_id &&
          (!c.situacao || c.situacao === "Ativo")
        );
        if (doPrograma.length) {
          for (const c of doPrograma) {
            opcoesComponentes.push({
              turmaId: String(turma.id),
              componenteId: String(c.id),
              disciplinaId: c.disciplina_id ? String(c.disciplina_id) : "",
              nome: c.disciplina_nome || disciplinaNome.get(String(c.disciplina_id)) || "Componente sem nome",
              codigo: c.codigo_disciplina ?? "",
            });
          }
        } else {
          for (const td of (tdRows ?? []).filter((r: any) => String(r.turma_id) === String(turma.id))) {
            opcoesComponentes.push({
              turmaId: String(turma.id),
              componenteId: td.componente_id ? String(td.componente_id) : "",
              disciplinaId: td.disciplina_id ? String(td.disciplina_id) : "",
              nome: disciplinaNome.get(String(td.disciplina_id)) || "Componente sem nome",
              codigo: "",
            });
          }
        }
      }

      const turmaNome = new Map((turmas ?? []).map((t: any) => [String(t.id), t.nome]));
      const servidorNome = new Map((servidores ?? []).map((s: any) => [s.id, s.nome]));
      const componenteNome = new Map(
        (componentes ?? []).map((c: any) => [String(c.id), c.disciplina_nome]),
      );
      const dia = hojeSaoPaulo();
      const vinculos = sincronizado.vinculos
        .filter((v: any) =>
          !periodoLetivoId || !v.periodo_letivo_id ||
          v.periodo_letivo_id === periodoLetivoId
        )
        .map((v: any) => ({
          id: v.id,
          escolaId: v.escola_id,
          periodoLetivoId: v.periodo_letivo_id ?? "",
          turmaId: String(v.turma_id),
          turmaNome: turmaNome.get(String(v.turma_id)) ?? "Turma de outro ano letivo",
          turmaDisciplinaId: v.turma_disciplina_id ?? "",
          componenteId: v.componente_id ?? "",
          componenteNome: componenteNome.get(String(v.componente_id)) ??
            disciplinaNome.get(String(v.disciplina_id)) ?? "Componente",
          disciplinaId: String(v.disciplina_id),
          servidorId: v.servidor_id,
          professorNome: servidorNome.get(v.servidor_id) ?? "Professor(a)",
          dataInicio: v.data_inicio,
          dataFim: v.data_fim ?? "",
          situacao: situacaoVinculo(v, dia),
          criadoEm: v.criado_em ?? "",
          atualizadoEm: v.atualizado_em ?? "",
          encerradoEm: v.encerrado_em ?? "",
          justificativaEncerramento: v.justificativa_encerramento ?? "",
          encerradoPorNome: v.encerrado_por_nome ?? "",
        }))
        .sort((a: any, b: any) =>
          `${a.professorNome}|${a.turmaNome}|${a.dataInicio}`
            .localeCompare(`${b.professorNome}|${b.turmaNome}|${b.dataInicio}`, "pt-BR")
        );

      const { data: escola } = await admin.from("escolas")
        .select("endereco,numero,complemento,bairro,municipio,uf,cep")
        .eq("id", escolaId).maybeSingle();
      const formatarEndereco = (e: any) => {
        if (!e || typeof e !== "object") return "";
        return [
          [e.logradouro ?? e.endereco, e.numero].filter(Boolean).join(", "),
          e.complemento, e.bairro,
          [e.municipio, e.uf].filter(Boolean).join("/"),
          e.cep ? `CEP ${e.cep}` : "",
        ].filter(Boolean).join(" · ");
      };
      const enderecoEscola = formatarEndereco(escola);
      const tipoEnsinoNome = (sigla: string) =>
        ({ REG: "Regular", EJA: "Educação de Jovens e Adultos" } as Record<string, string>)[sigla] ?? sigla;

      return json({
        vinculos,
        turmas: (turmas ?? []).map((t: any) => ({
          id: String(t.id),
          codigo: t.codigo ?? "",
          nome: t.nome,
          nomeSimples: t.sigla ?? "",
          endereco: t.endereco_tipo === "outro"
            ? formatarEndereco(t.endereco)
            : enderecoEscola,
          tipoTurma: t.tipo_turma_inep ?? "",
          anoLetivo: periodo?.ano_administrativo
            ? String(periodo.ano_administrativo)
            : (periodo?.nome ?? ""),
          tipoEnsino: tipoEnsinoNome(texto(t.tipo_ensino_sigla)),
          nivel: t.nivel ?? t.etapa_agregada ?? "",
          anoSerieEtapa: t.etapa_ensino_inep ?? t.etapa_ensino ?? t.ano_serie ?? "",
          turno: t.turno ?? "",
          programaCurricularId: t.programa_curricular_id ?? "",
        })),
        componentes: opcoesComponentes,
        professores: (servidores ?? [])
          .filter((s: any) => (s.cargos ?? []).some((c: string) => /professor/i.test(c)))
          .map((s: any) => ({
            id: s.id, nome: s.nome, situacao: s.situacao,
            documento: s.documento,
          })),
        anoEncerrado,
      });
    }

    if (acao === "encerrar_vinculo_professor") {
      const vinculoId = texto(body.vinculoId);
      // Justificativa obrigatória, com formatação simples preservada.
      const limparJustificativa = (valor: unknown) =>
        texto(valor)
          .replace(/<(?!\/?(b|strong|i|em|u|ul|ol|li|br|p|div|span)\b)[^>]*>/gi, "")
          .replace(/<(b|strong|i|em|u|ul|ol|li|br|p|div|span)\b[^>]*>/gi, "<$1>");
      const justificativa = limparJustificativa(body.justificativa);
      const justificativaPura = justificativa
        .replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, "")
        .replace(/&nbsp;/gi, " ").trim();
      if (justificativaPura.length < 3) {
        return json({
          erro: "Informe a justificativa para remover/encerrar o vínculo. Sem justificativa, ele não é removido.",
        }, 400);
      }
      const { data: atual, error } = await admin
        .from("vinculos_professor_turma").select("*")
        .eq("id", vinculoId).eq("escola_id", escolaId).maybeSingle();
      if (error) return erroBanco(error);
      if (!atual) return json({ erro: "Vínculo não encontrado nesta escola." }, 404);
      if (!atual.encerrado_em) {
        // Autor no histórico: nome da conta, sem expor e-mail.
        let autorNome = texto(
          user.user_metadata?.nome ?? user.user_metadata?.full_name,
        );
        if (!autorNome) {
          const { data: vinculoAutor } = await admin
            .from("perfil_usuario").select("usuario_legado_id")
            .eq("auth_uid", user.id).eq("ativo", true)
            .not("usuario_legado_id", "is", null).limit(1).maybeSingle();
          if (vinculoAutor?.usuario_legado_id) {
            const { data: usuarioLegado } = await admin
              .from("users").select("nome")
              .eq("id", vinculoAutor.usuario_legado_id).maybeSingle();
            autorNome = texto(usuarioLegado?.nome);
          }
        }
        const { error: erroEncerrar } = await admin
          .from("vinculos_professor_turma")
          .update({
            encerrado_em: new Date().toISOString(),
            justificativa_encerramento: justificativa,
            encerrado_por_auth_uid: user.id,
            encerrado_por_nome: autorNome || "Secretaria",
          })
          .eq("id", vinculoId).eq("escola_id", escolaId);
        if (erroEncerrar) return erroBanco(erroEncerrar);
      }
      const sincronizado = await sincronizarVinculosProfessores();
      if (sincronizado.error) return erroBanco(sincronizado.error);
      return json({ ok: true });
    }

    // salvar_vinculo_professor
    const v = body.vinculo ?? {};
    const turmaId = texto(v.turmaId);
    const componenteId = texto(v.componenteId);
    const disciplinaId = texto(v.disciplinaId);
    const servidorId = texto(v.servidorId);
    const dataInicio = texto(v.dataInicio);
    const dataFim = texto(v.dataFim);
    if (!turmaId || !disciplinaId || !servidorId || !dataValida(dataInicio)) {
      return json({ erro: "Selecione turma, componente, professor(a) e data de início." }, 400);
    }
    if (dataFim && (!dataValida(dataFim) || dataFim < dataInicio)) {
      return json({ erro: "A data de fim não pode ser antes da data de início." }, 400);
    }

    const [{ data: turma }, { data: servidor }] = await Promise.all([
      admin.from("turmas")
        .select("id,nome,escola_id,periodo_letivo_id,programa_curricular_id")
        .eq("id", turmaId).eq("escola_id", escolaId).maybeSingle(),
      admin.from("servidores").select("id,nome,cargos,situacao,escola_id")
        .eq("id", servidorId).eq("escola_id", escolaId).maybeSingle(),
    ]);
    if (!turma) return json({ erro: "Turma não encontrada nesta escola." }, 404);
    if (
      periodoLetivoId && turma.periodo_letivo_id &&
      turma.periodo_letivo_id !== periodoLetivoId
    ) {
      return json({ erro: "A turma não é do ano letivo escolhido." }, 400);
    }
    if (!servidor || !(servidor.cargos ?? []).some((c: string) => /professor/i.test(c))) {
      return json({
        erro: "Selecione uma pessoa de Servidores com cargo Professor(a).",
      }, 400);
    }
    if (servidor.situacao !== "Ativo" && !texto(v.id)) {
      return json({ erro: "Professor(a) não está ativo(a) em Servidores." }, 400);
    }
    if (componenteId) {
      const { data: componente } = await admin
        .from("componentes_curriculares")
        .select("id,matriz_id,disciplina_id,disciplina_nome,escola_id")
        .eq("id", componenteId).eq("escola_id", escolaId).maybeSingle();
      if (!componente) return json({ erro: "Componente não encontrado." }, 404);
      if (
        turma.programa_curricular_id &&
        componente.matriz_id !== turma.programa_curricular_id
      ) {
        return json({ erro: "O componente não é do Programa Curricular da turma." }, 400);
      }
      if (!componente.disciplina_id) {
        return json({
          erro: "Este componente ainda não está ligado a uma disciplina. Vincule o componente antes de ligar o professor.",
        }, 400);
      }
      if (String(componente.disciplina_id) !== disciplinaId) {
        return json({ erro: "Componente e disciplina não conferem. Selecione novamente." }, 400);
      }
    }

    // Sem duplicidade no período: mesmo professor + turma +
    // componente, e também outro professor no mesmo componente da
    // turma ao mesmo tempo (o espelho atual comporta um por vez).
    const { data: existentes, error: erroExistentes } = await admin
      .from("vinculos_professor_turma").select("*")
      .eq("escola_id", escolaId).eq("turma_id", turmaId)
      .eq("disciplina_id", disciplinaId).is("encerrado_em", null);
    if (erroExistentes) return erroBanco(erroExistentes);
    const sobrepoe = (existentes ?? []).some((o: any) =>
      o.id !== texto(v.id) &&
      texto(o.data_inicio) <= (dataFim || "9999-12-31") &&
      (!o.data_fim || texto(o.data_fim) >= dataInicio)
    );
    if (sobrepoe) {
      return json({
        erro: "Já existe vínculo ativo deste componente da turma neste período. Encerre ou ajuste as datas do vínculo existente.",
      }, 400);
    }

    // Professor legado lido pelo restante do sistema: casa por
    // nome + escola; sem correspondência, cria o registro mínimo.
    const { data: professoresLegados } = await admin
      .from("professores").select("id,nome,disciplina,escola_id")
      .eq("escola_id", escolaId);
    const correspondentes = (professoresLegados ?? []).filter((p: any) =>
      normalizar(p.nome) === normalizar(servidor.nome)
    );
    if (correspondentes.length > 1) {
      return json({
        erro: "Há mais de um professor com este nome nesta escola. Conferir o cadastro antes de vincular.",
      }, 400);
    }
    let professorId = correspondentes[0]?.id ? String(correspondentes[0].id) : "";
    if (!professorId) {
      const { data: disciplina } = await admin
        .from("disciplinas").select("nome").eq("id", disciplinaId).maybeSingle();
      const { data: criado, error: erroProfessor } = await admin
        .from("professores")
        .insert({
          nome: maiusculas(servidor.nome),
          disciplina: disciplina?.nome ?? null,
          escola_id: escolaId,
        })
        .select("id").single();
      if (erroProfessor) return erroBanco(erroProfessor);
      professorId = String(criado.id);
    }

    // Vínculo real turma + disciplina, reaproveitado quando existe.
    const { data: tdExistentes } = await admin
      .from("turma_disciplinas")
      .select("id,turma_id,disciplina_id,componente_id,professor_id,servidor_id")
      .eq("turma_id", turmaId).eq("disciplina_id", disciplinaId);
    let turmaDisciplinaId = tdExistentes?.[0]?.id
      ? String(tdExistentes[0].id) : "";
    if (!turmaDisciplinaId) {
      const { data: tdCriado, error: erroTd } = await admin
        .from("turma_disciplinas")
        .insert({
          turma_id: turmaId,
          disciplina_id: disciplinaId,
          componente_id: componenteId || null,
          professor_id: null,
          servidor_id: null,
        })
        .select("id").single();
      if (erroTd) return erroBanco(erroTd);
      turmaDisciplinaId = String(tdCriado.id);
    }

    // Editar para outra turma/componente retira o espelho antigo,
    // sem apagar o histórico do vínculo.
    if (texto(v.id)) {
      const { data: anterior } = await admin
        .from("vinculos_professor_turma").select("*")
        .eq("id", texto(v.id)).eq("escola_id", escolaId).maybeSingle();
      if (
        anterior?.turma_disciplina_id &&
        anterior.turma_disciplina_id !== turmaDisciplinaId
      ) {
        await admin.from("turma_disciplinas").update({
          professor_id: null,
          servidor_id: null,
          professor_vinculo_inicio: null,
          professor_vinculo_fim: null,
        }).eq("id", anterior.turma_disciplina_id)
          .eq("servidor_id", anterior.servidor_id);
      }
    }

    const row: Record<string, unknown> = {
      escola_id: escolaId,
      periodo_letivo_id: turma.periodo_letivo_id ?? periodoLetivoId ?? null,
      turma_id: turmaId,
      turma_disciplina_id: turmaDisciplinaId,
      componente_id: componenteId || null,
      disciplina_id: disciplinaId,
      servidor_id: servidorId,
      professor_id: professorId,
      data_inicio: dataInicio,
      data_fim: dataFim || null,
    };
    const query = texto(v.id)
      ? admin.from("vinculos_professor_turma").update(row)
        .eq("id", texto(v.id)).eq("escola_id", escolaId)
      : admin.from("vinculos_professor_turma").insert(row);
    const { data: salvo, error: erroSalvar } = await query.select("*").single();
    if (erroSalvar) return erroBanco(erroSalvar);

    const sincronizado = await sincronizarVinculosProfessores();
    if (sincronizado.error) return erroBanco(sincronizado.error);
    return json({
      vinculo: { id: salvo.id, situacao: situacaoVinculo(salvo, hojeSaoPaulo()) },
    });
  }

  return json({ erro: "Ação não reconhecida." }, 400);
});
