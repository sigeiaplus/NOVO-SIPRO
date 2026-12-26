// Edge Function: Servidores e Usuários do SIREDE.
//
// As tabelas `servidores` e `usuarios_acesso` são fechadas (RLS sem
// policy). Aqui o servidor confere sessão, papel e escola antes de
// qualquer leitura/escrita. O acesso ao SIGEIA continua em
// perfil/perfil_usuario; senha nunca passa por aqui, e o link de
// redefinição é gerado pelo Auth e devolvido uma única vez para a
// secretaria copiar e enviar.
//
// Publicada junto da migration 20261226_turmas_servidores_usuarios.sql,
// com autorização de Henrique em 2026-12-26.
import { createClient } from "jsr:@supabase/supabase-js@2";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const digitos = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const texto = (v: unknown) => String(v ?? "").trim();
const maiusculas = (v: unknown) => texto(v).toLocaleUpperCase("pt-BR");
const lista = (v: unknown): string[] =>
  Array.isArray(v) ? v.map((x) => texto(x)).filter(Boolean) : [];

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
    documento: row.documento,
    nome: row.nome ?? "",
    dataNascimento: row.data_nascimento ?? "",
    naturalidade: row.naturalidade ?? "",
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
    vinculoTipo: row.vinculo_tipo ?? "",
    situacao: row.situacao ?? "Ativo",
  };
}

function mapearUsuario(row: any, servidor?: any) {
  return {
    id: row.id,
    escolaId: row.escola_id,
    servidorId: row.servidor_id ?? "",
    nome: row.nome ?? "",
    documento: row.documento,
    dataNascimento: row.data_nascimento ?? "",
    sistemas: row.sistemas ?? [],
    situacao: row.situacao ?? "Ativo",
    cargos: servidor?.cargos ?? [],
    email: servidor?.email ?? "",
  };
}

Deno.serve(async (req) => {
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
    if (![11, 14].includes(documento.length) || !texto(s.nome)) {
      return json({ erro: "Informe nome e CPF/CNPJ válido." }, 400);
    }
    const socio = s.socioAdministrador ?? {};
    const row: Record<string, unknown> = {
      escola_id: escolaId,
      tipo_documento: tipoDocumento,
      documento,
      nome: maiusculas(s.nome),
      data_nascimento: tipoDocumento === "CPF" ? texto(s.dataNascimento) || null : null,
      naturalidade: tipoDocumento === "CPF" ? maiusculas(s.naturalidade) || null : null,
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
          naturalidade: maiusculas(socio.naturalidade),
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
      vinculo_tipo: texto(s.vinculoTipo) || null,
      situacao: texto(s.situacao) || "Ativo",
    };
    const query = texto(s.id)
      ? admin.from("servidores").update(row).eq("id", texto(s.id)).eq("escola_id", escolaId)
      : admin.from("servidores").insert(row);
    const { data, error } = await query.select("*").single();
    if (error) return erroBanco(error);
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
      ? await admin.from("servidores").select("id,cargos,email").in("id", servidorIds)
      : { data: [] as any[] };
    const porId = new Map((servidores ?? []).map((s: any) => [s.id, s]));
    return json({
      usuarios: (data ?? []).map((u: any) => mapearUsuario(u, porId.get(u.servidor_id))),
    });
  }

  if (acao === "salvar_usuario") {
    const u = body.usuario ?? {};
    const documento = digitos(u.documento);
    const sistemas = lista(u.sistemas).filter((s) => ["SIREDE", "SIDEGE"].includes(s));
    if (![11, 14].includes(documento.length) || !texto(u.nome) || sistemas.length === 0) {
      return json({ erro: "Informe pessoa, CPF/CNPJ e ao menos um sistema (SIREDE ou SIDEGE)." }, 400);
    }
    const situacao = texto(u.situacao) || "Ativo";

    // Pessoa em Servidores, quando o documento já está cadastrado.
    const { data: servidor } = await admin
      .from("servidores")
      .select("*")
      .eq("escola_id", escolaId)
      .eq("documento", documento)
      .maybeSingle();

    // Login do SIGEIA é por CPF: CNPJ fica registrado sem vínculo de
    // acesso até a pessoa física responsável ser cadastrada.
    let userId: string | null = null;
    let aviso: string | null = null;
    if (documento.length === 11) {
      const { data: existente } = await admin
        .from("users")
        .select("id,email")
        .eq("cpf", documento)
        .limit(2);
      if (existente && existente.length > 1) {
        return json({ erro: "Há mais de um usuário com este CPF. Conferir antes de dar acesso." }, 400);
      }
      if (existente?.length === 1) {
        userId = existente[0].id;
        const emailNovo = texto(u.email || servidor?.email).toLowerCase();
        if (emailNovo && !existente[0].email) {
          await admin.from("users").update({ email: emailNovo }).eq("id", userId);
        }
      } else {
        const { data: criado, error: erroCriar } = await admin
          .from("users")
          .insert({
            nome: maiusculas(u.nome),
            cpf: documento,
            login: documento,
            email: texto(u.email || servidor?.email).toLowerCase() || null,
            role: sistemas.includes("SIREDE") ? "secretaria" : "professor",
            escola_id: escolaId,
          })
          .select("id")
          .single();
        if (erroCriar) return erroBanco(erroCriar);
        userId = criado.id;
      }

      // Vínculo de acesso em perfil/perfil_usuario, sem senha.
      const codigos = sistemas.map((s) => s === "SIREDE" ? "secretaria" : "professor");
      const { data: perfis } = await admin
        .from("perfil")
        .select("id,codigo")
        .in("codigo", codigos)
        .eq("ativo", true);
      for (const perfil of perfis ?? []) {
        const { error } = await admin.from("perfil_usuario").upsert(
          {
            user_id: userId,
            perfil_id: perfil.id,
            escola_id: escolaId,
            ativo: situacao === "Ativo",
            criado_por: "sirede-usuarios",
          },
          { onConflict: "user_id,perfil_id,escola_id" },
        );
        if (error) return erroBanco(error);
      }
      if ((perfis ?? []).length < codigos.length) {
        aviso = "Acesso registrado, mas algum perfil padrão não foi encontrado para vincular.";
      }
    } else {
      aviso = "CNPJ registrado sem login: o acesso ao SIGEIA é por CPF da pessoa responsável.";
    }

    const row: Record<string, unknown> = {
      escola_id: escolaId,
      servidor_id: servidor?.id ?? (texto(u.servidorId) || null),
      user_id: userId,
      nome: maiusculas(u.nome),
      documento,
      data_nascimento: texto(u.dataNascimento || servidor?.data_nascimento) || null,
      sistemas,
      situacao,
    };
    const query = texto(u.id)
      ? admin.from("usuarios_acesso").update(row).eq("id", texto(u.id)).eq("escola_id", escolaId)
      : admin.from("usuarios_acesso").insert(row);
    const { data, error } = await query.select("*").single();
    if (error) return erroBanco(error);
    return json({ usuario: mapearUsuario(data, servidor), aviso });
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
    if (!acesso.user_id) {
      return json({ erro: "Este cadastro ainda não tem login por CPF para redefinir a senha." }, 400);
    }
    const { data: pessoa } = await admin
      .from("users")
      .select("nome,email")
      .eq("id", acesso.user_id)
      .maybeSingle();
    let email = texto(pessoa?.email).toLowerCase();
    if (!email && acesso.servidor_id) {
      const { data: servidor } = await admin
        .from("servidores")
        .select("email")
        .eq("id", acesso.servidor_id)
        .maybeSingle();
      email = texto(servidor?.email).toLowerCase();
    }
    if (!email) {
      return json({ erro: "Usuário sem e-mail cadastrado. Preencha o e-mail em Servidores antes de gerar o link." }, 400);
    }
    const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
      type: "recovery",
      email,
    });
    const link = linkData?.properties?.action_link;
    if (linkError || !link) {
      return json({ erro: "Não foi possível gerar o link agora. Tente novamente." }, 400);
    }
    const nome = texto(pessoa?.nome || acesso.nome);
    return json({
      link,
      mensagem:
        `Olá, ${nome}. Segue o link para redefinir a sua senha do SIGEIA: ${link}\n` +
        "Use o link apenas uma vez e não compartilhe com ninguém. " +
        "Se não foi você que pediu, procure a secretaria da escola.",
    });
  }

  return json({ erro: "Ação não reconhecida." }, 400);
});
