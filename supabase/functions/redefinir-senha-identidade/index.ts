// Edge Function pública: confirmação de identidade antes de criar
// a nova senha pelo link gerado pela secretaria em Usuários.
//
// Publicar com verify_jwt DESLIGADO (quem abre o link ainda não tem
// sessão); a segurança é o token de uso único, validade curta,
// limite de tentativas e conferência completa no servidor.
// PREPARADA para aprovação específica de Henrique; não publicar
// nem aplicar a migration sem ele aprovar.
import { createClient } from "jsr:@supabase/supabase-js@2";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    },
  });

const digitos = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const texto = (v: unknown) => String(v ?? "").trim();
const normalizar = (v: unknown) =>
  texto(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLocaleUpperCase("pt-BR").replace(/\s+/g, " ").trim();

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

const ERRO_GENERICO =
  "Não foi possível confirmar. Confira os dados e tente novamente. " +
  "Se o problema continuar, procure a secretaria da escola para gerar um novo link.";
const ERRO_LINK =
  "Este link não está mais válido. Procure a secretaria da escola para gerar um novo link.";

function faltasSenha(senha: string): string[] {
  const faltas: string[] = [];
  if (senha.length < 8) faltas.push("pelo menos 8 caracteres");
  if (!/[A-Z]/.test(senha)) faltas.push("uma letra maiúscula");
  if (!/[a-z]/.test(senha)) faltas.push("uma letra minúscula");
  if (!/\d/.test(senha)) faltas.push("um número");
  if (!/[#\-@!&*]/.test(senha)) faltas.push("um símbolo (# - @ ! & *)");
  return faltas;
}

// Identificador interno invisível: o Supabase Auth exige e-mail ou
// telefone para criar a conta, mas e-mail/telefone são opcionais no
// SIGEIA e o login continua sendo por CPF. Sem e-mail real, a conta
// nasce com este identificador derivado do CPF (hash, sem expor o
// CPF), guardado só em users.email para o resolver-cpf encontrar a
// conta. Nunca é mostrado na tela nem usado para enviar mensagem
// (domínio .invalid não recebe e-mail). Quando um e-mail real for
// cadastrado, admin-servidores-usuarios troca o identificador pelo
// e-mail real na mesma conta, sem duplicar.
const DOMINIO_INTERNO = "@interno.sigeia.invalid";
const ehIdentificadorInterno = (email: unknown) =>
  texto(email).toLowerCase().endsWith(DOMINIO_INTERNO);
async function identificadorInterno(cpf: string): Promise<string> {
  return `u${(await sha256Hex(`sigeia:${cpf}`)).slice(0, 32)}${DOMINIO_INTERNO}`;
}

function erroSenhaEspecifico(error: any): string {
  const msg = texto(error?.message).toLowerCase();
  if (/already.*regist|already.*exist|duplicate|users_email_partial_key|23505/.test(msg)) {
    return "O e-mail cadastrado já está em outra conta de acesso. A senha não foi alterada; procure a secretaria para conferir o cadastro.";
  }
  if (/weak|password.*(short|length|character)/.test(msg)) {
    return "A senha não atende às regras: pelo menos 8 caracteres, com letra maiúscula, minúscula, número e símbolo (# - @ ! & *).";
  }
  if (/rate|too many/.test(msg)) {
    return "Muitas tentativas agora. Aguarde um minuto e tente novamente.";
  }
  if (/invalid.*(email|phone)/.test(msg)) {
    return "O identificador de acesso não foi aceito. Procure a secretaria para conferir o cadastro.";
  }
  return "Não foi possível criar a senha agora. Tente novamente; se continuar, procure a secretaria.";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return json({ ok: true });
  if (req.method !== "POST") return json({ erro: "Método não permitido." }, 405);

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const body = await req.json().catch(() => ({}));
  const acao = texto(body.acao);
  const token = texto(body.token);
  if (!token || token.length < 20) return json({ erro: ERRO_LINK }, 400);

  const { data: registro } = await admin
    .from("redefinicoes_senha_identidade")
    .select("*")
    .eq("token_hash", await sha256Hex(token))
    .maybeSingle();
  if (!registro || registro.usado_em || registro.bloqueado_em ||
      new Date(registro.expira_em).getTime() < Date.now()) {
    return json({ erro: ERRO_LINK }, 400);
  }

  if (acao === "iniciar") {
    const perguntas = (Array.isArray(registro.perguntas) ? registro.perguntas : [])
      .map((p: any) => ({
        id: p.id,
        tipo: p.tipo,
        enunciado: p.enunciado,
        opcoes: (p.opcoes ?? []).map((o: any) => ({ id: o.id, rotulo: o.rotulo })),
      }));
    return json({ perguntas, expiraEm: registro.expira_em });
  }

  if (acao === "confirmar_identidade") {
    if (registro.tentativas >= registro.max_tentativas) {
      await admin.from("redefinicoes_senha_identidade")
        .update({ bloqueado_em: new Date().toISOString() })
        .eq("id", registro.id);
      return json({ erro: ERRO_LINK }, 400);
    }

    const { data: acesso } = await admin
      .from("usuarios_acesso").select("*").eq("id", registro.usuario_acesso_id).maybeSingle();
    const { data: servidor } = registro.servidor_id
      ? await admin.from("servidores").select("*").eq("id", registro.servidor_id).maybeSingle()
      : { data: null as any };

    const cpfOk = digitos(body.cpf) === digitos(acesso?.documento);
    const nomeOk = normalizar(body.nome) === normalizar(acesso?.nome) ||
      normalizar(body.nome) === normalizar(servidor?.nome);
    const nascimentoEsperado = texto(acesso?.data_nascimento || servidor?.data_nascimento);
    const nascimentoOk = !!nascimentoEsperado && texto(body.dataNascimento) === nascimentoEsperado;

    const respostas = body.respostas && typeof body.respostas === "object" ? body.respostas : {};
    const perguntas = Array.isArray(registro.perguntas) ? registro.perguntas : [];
    const perguntasOk = perguntas.every((p: any) => texto(respostas[p.id]) === p.correta);

    if (!acesso || acesso.situacao !== "Ativo" || !cpfOk || !nomeOk || !nascimentoOk || !perguntasOk) {
      const tentativas = registro.tentativas + 1;
      await admin.from("redefinicoes_senha_identidade")
        .update({
          tentativas,
          bloqueado_em: tentativas >= registro.max_tentativas
            ? new Date().toISOString()
            : null,
        })
        .eq("id", registro.id);
      // Não diz qual campo errou.
      return json({ erro: ERRO_GENERICO }, 400);
    }

    const verificacao = tokenAleatorio();
    const verificacaoExpira = new Date(Date.now() + 10 * 60 * 1000);
    await admin.from("redefinicoes_senha_identidade")
      .update({
        identidade_confirmada_em: new Date().toISOString(),
        verificacao_hash: await sha256Hex(verificacao),
        verificacao_expira_em: verificacaoExpira.toISOString(),
      })
      .eq("id", registro.id);
    return json({ verificacao, expiraEm: verificacaoExpira.toISOString() });
  }

  if (acao === "definir_senha") {
    const verificacao = texto(body.verificacao);
    const senha = String(body.senha ?? "");
    if (!registro.identidade_confirmada_em || !verificacao ||
        registro.verificacao_hash !== await sha256Hex(verificacao) ||
        !registro.verificacao_expira_em ||
        new Date(registro.verificacao_expira_em).getTime() < Date.now()) {
      return json({ erro: ERRO_LINK }, 400);
    }
    const faltas = faltasSenha(senha);
    if (faltas.length) {
      return json({ erro: `Falta na senha: ${faltas.join(", ")}.` }, 400);
    }

    const { data: acesso } = await admin
      .from("usuarios_acesso").select("*").eq("id", registro.usuario_acesso_id).maybeSingle();
    if (!acesso || acesso.situacao !== "Ativo" || !acesso.user_id) {
      return json({ erro: ERRO_LINK }, 400);
    }
    const { data: pessoa } = await admin
      .from("users").select("nome,email,cpf").eq("id", acesso.user_id).maybeSingle();
    const { data: servidor } = registro.servidor_id
      ? await admin.from("servidores").select("email,telefone1").eq("id", registro.servidor_id).maybeSingle()
      : { data: null as any };
    // E-mail e telefone opcionais: a identidade já foi confirmada por
    // CPF, nome, nascimento e perguntas; falta deles não trava.
    const cpf = digitos(pessoa?.cpf || acesso.documento);
    if (cpf.length !== 11) {
      return json({ erro: "CPF não encontrado no cadastro. Procure a secretaria para conferir o cadastro." }, 400);
    }
    const emailCadastrado = texto(pessoa?.email).toLowerCase();
    const emailReal = ehIdentificadorInterno(emailCadastrado)
      ? texto(servidor?.email).toLowerCase()
      : texto(emailCadastrado || servidor?.email).toLowerCase();
    const interno = await identificadorInterno(cpf);
    // Identificador de login da conta: e-mail real, ou o interno
    // invisível. Telefone sozinho não serve ao login por CPF.
    const emailLogin = emailReal || interno;
    const telefoneDigitos = texto(servidor?.telefone1).replace(/\D/g, "");
    const telefone = [10, 11].includes(telefoneDigitos.length)
      ? `+55${telefoneDigitos}` : "";

    // Conta Auth: vínculo existente, ou conta pelo identificador
    // (real, interno ou telefone), ou primeira ativação agora que a
    // identidade foi confirmada.
    let authUid: string | null = null;
    const { data: vinculos } = await admin
      .from("perfil_usuario").select("id,auth_uid")
      .eq("user_id", acesso.user_id).eq("ativo", true);
    authUid = (vinculos ?? []).find((v: any) => v.auth_uid)?.auth_uid ?? null;

    if (!authUid) {
      const { data: lista } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      authUid = (lista?.users ?? []).find(
        (u: any) => [emailLogin, interno].includes(texto(u.email).toLowerCase())
          || (telefone && texto(u.phone).replace(/\D/g, "") === telefone.replace(/\D/g, "")),
      )?.id ?? null;
    }

    // E-mail que a conta vinculada realmente tem ao final: é ele que
    // users.email precisa guardar para o login por CPF achar a conta.
    let emailFinalConta = emailLogin;
    if (authUid) {
      // Troca identificador interno por e-mail real na mesma conta,
      // quando o e-mail real apareceu depois da ativação. Se o e-mail
      // real já estiver em OUTRA conta Auth (cadastro antigo), a troca
      // é impossível e NÃO pode derrubar a criação da senha: mantém o
      // identificador interno e troca só a senha.
      const { data: contaAtual } = await admin.auth.admin.getUserById(authUid);
      const emailAtual = texto(contaAtual?.user?.email).toLowerCase();
      emailFinalConta = emailAtual || interno;
      let trocarEmail = !!(emailReal && emailAtual !== emailReal
        && (ehIdentificadorInterno(emailAtual) || !emailAtual));
      if (trocarEmail) {
        const { data: lista } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
        const donoEmail = (lista?.users ?? []).find(
          (u: any) => texto(u.email).toLowerCase() === emailReal && u.id !== authUid,
        );
        if (donoEmail) trocarEmail = false;
      }
      let { error } = await admin.auth.admin.updateUserById(authUid, {
        password: senha,
        ...(trocarEmail ? { email: emailReal, email_confirm: true } : {}),
      } as any);
      if (!error && trocarEmail) emailFinalConta = emailReal;
      if (error && trocarEmail) {
        // Corrida/conflito não visto na conferência: tenta só a senha,
        // sem trocar o identificador da conta.
        console.error("definir_senha: troca de e-mail falhou, tentando só senha",
          (error as any)?.code ?? "", texto((error as any)?.message));
        const retry = await admin.auth.admin.updateUserById(authUid, { password: senha });
        error = retry.error;
      }
      if (error) {
        console.error("definir_senha: updateUserById falhou",
          (error as any)?.code ?? "", texto((error as any)?.message));
        return json({ erro: erroSenhaEspecifico(error) }, 400);
      }
    } else {
      let { data: criado, error } = await admin.auth.admin.createUser({
        email: emailLogin,
        email_confirm: true,
        ...(telefone ? { phone: telefone, phone_confirm: true } : {}),
        password: senha,
        user_metadata: { nome: texto(pessoa?.nome || acesso.nome) },
        app_metadata: { identificador_interno: !emailReal },
      } as any);
      if ((error || !criado?.user) && emailLogin !== interno) {
        // E-mail real já em outra conta: cria com o identificador
        // interno invisível em vez de travar a ativação.
        console.error("definir_senha: createUser com e-mail real falhou, tentando interno",
          (error as any)?.code ?? "", texto((error as any)?.message));
        const retry = await admin.auth.admin.createUser({
          email: interno,
          email_confirm: true,
          password: senha,
          user_metadata: { nome: texto(pessoa?.nome || acesso.nome) },
          app_metadata: { identificador_interno: true },
        } as any);
        criado = retry.data;
        error = retry.error;
        if (!error && criado?.user) emailFinalConta = interno;
      }
      if (error || !criado?.user) {
        console.error("definir_senha: createUser falhou",
          (error as any)?.code ?? "", texto((error as any)?.message));
        return json({ erro: erroSenhaEspecifico(error) }, 400);
      }
      authUid = criado.user.id;
    }

    // users.email guarda o identificador de login para o resolver-cpf
    // (login por CPF) encontrar a conta. Identificador interno nunca
    // aparece na tela: Usuários mostra só o e-mail de Servidores.
    // Grava o e-mail REAL da conta vinculada (pode ser o interno,
    // quando o e-mail de Servidores está em outra conta antiga).
    if (emailCadastrado !== emailFinalConta) {
      await admin.from("users").update({ email: emailFinalConta }).eq("id", acesso.user_id);
    }

    // Completa o vínculo Auth onde ainda faltava, sem apagar nada.
    await admin.from("perfil_usuario")
      .update({ auth_uid: authUid })
      .eq("user_id", acesso.user_id)
      .is("auth_uid", null);

    // Link da secretaria também destrava bloqueio do questionário/login.
    await admin.from("tentativas_login").delete().eq("cpf_hash", await sha256Hex(cpf));
    await admin.from("recuperacao_senha_questionario").update({
      tentativas: 0, bloqueado_ate: null, desafio_hash: null, desafio_expira_em: null,
    }).eq("user_id", acesso.user_id);

    await admin.from("redefinicoes_senha_identidade")
      .update({ usado_em: new Date().toISOString(), verificacao_hash: null })
      .eq("id", registro.id);
    return json({ ok: true });
  }

  return json({ erro: "Ação não reconhecida." }, 400);
});
