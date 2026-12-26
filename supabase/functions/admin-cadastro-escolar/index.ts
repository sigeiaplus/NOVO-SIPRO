// Edge Function: Cadastro Escolar e Renovação do SIREDE (módulo 4).
//
// Tabelas fechadas (RLS sem policy). Ações públicas (link do
// responsável) conferem só o token do link da escola/ano e gravam
// solicitação Pendente — nunca matrícula. Ações da secretaria conferem
// sessão, papel (secretaria/diretor/admin) e escola no servidor.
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
  async function anoEncerrado(escolaId: string, ano: number): Promise<boolean> {
    const { data } = await admin.rpc("ano_letivo_encerrado_escola", {
      p_escola_id: escolaId, p_ano: ano,
    });
    return data === true;
  }

  // ---------- Público: link do responsável ----------
  if (acao === "publico-info" || acao === "publico-enviar") {
    const link = await linkPorToken(texto(body.token));
    if (!link) return json({ erro: "Link de cadastro não encontrado ou desativado. Procure a secretaria da escola." }, 404);
    const { data: escola } = await admin.from("escolas")
      .select("nome,municipio,uf").eq("id", link.escola_id).maybeSingle();
    if (acao === "publico-info") {
      return json({
        escolaNome: escola?.nome ?? "",
        municipio: escola?.municipio ?? "",
        uf: escola?.uf ?? "",
        anoLetivo: Number(link.ano_letivo),
      });
    }
    if (await anoEncerrado(link.escola_id, Number(link.ano_letivo))) {
      return json({ erro: "Este ano letivo já foi encerrado. Procure a secretaria da escola." }, 409);
    }
    const d = body.dados ?? {};
    const filiacao = (f: any, obrigatoria: boolean, rotulo: string) => {
      const nome = maiusculas(f?.nome);
      if (!nome && !obrigatoria) return null;
      if (nome.length < 3) throw new Error(`Informe o nome completo da ${rotulo}.`);
      if (digitos(f?.cpf).length !== 11) throw new Error(`Informe o CPF da ${rotulo} com 11 dígitos.`);
      if (!dataValida(f?.dataNascimento)) throw new Error(`Informe a data de nascimento da ${rotulo}.`);
      if (!texto(f?.parentesco)) throw new Error(`Informe o grau de parentesco da ${rotulo}.`);
      if (digitos(f?.telefone).length < 10) throw new Error(`Informe o telefone para contato da ${rotulo}.`);
      const mesmoEndereco = f?.mesmoEndereco !== false;
      if (!mesmoEndereco && texto(f?.endereco).length < 5) {
        throw new Error(`Informe o endereço da ${rotulo}.`);
      }
      return {
        nome, cpf: digitos(f.cpf), dataNascimento: texto(f.dataNascimento),
        mesmoEndereco, endereco: mesmoEndereco ? "" : maiusculas(f.endereco),
        parentesco: maiusculas(f.parentesco), telefone: digitos(f.telefone),
      };
    };
    let dados: any;
    try {
      const nome = maiusculas(d.nomeCompleto);
      if (nome.length < 3) throw new Error("Informe o nome completo do estudante.");
      if (!dataValida(d.dataNascimento)) throw new Error("Informe a data de nascimento do estudante.");
      if (digitos(d.cpf).length !== 11) throw new Error("Informe o CPF do estudante com 11 dígitos.");
      const etapaAgregada = texto(d.etapaAgregada);
      const etapaEnsino = texto(d.etapaEnsino);
      if (!ETAPAS[etapaAgregada]?.some((e) => normalizar(e) === normalizar(etapaEnsino))) {
        throw new Error("Selecione a etapa agregada e a etapa de ensino.");
      }
      if (!TURNOS.includes(texto(d.turno))) throw new Error("Selecione o turno.");
      if (texto(d.endereco).length < 5) throw new Error("Informe o endereço do estudante.");
      const deficiencia = d.possuiDeficiencia === true;
      if (deficiencia && texto(d.deficienciaDetalhe).length < 3) {
        throw new Error("Cite detalhadamente a deficiência ou necessidade especial.");
      }
      let irmao: any = null;
      if (d.possuiIrmaoEstuda === true) {
        const i = d.irmao ?? {};
        if (texto(i.escola).length < 2) throw new Error("Informe a escola do irmão.");
        if (!dataValida(i.dataNascimento)) throw new Error("Informe a data de nascimento do irmão.");
        if (!texto(i.serieAtual)) throw new Error("Informe a série atual do irmão.");
        if (digitos(i.cpf).length !== 11) throw new Error("Informe o CPF do irmão com 11 dígitos.");
        irmao = {
          escola: maiusculas(i.escola), dataNascimento: texto(i.dataNascimento),
          serieAtual: maiusculas(i.serieAtual), cpf: digitos(i.cpf),
          necessidade: maiusculas(i.necessidade),
        };
      }
      dados = {
        nomeCompleto: nome,
        dataNascimento: texto(d.dataNascimento),
        cpf: digitos(d.cpf),
        etapaAgregada, etapaEnsino, turno: texto(d.turno),
        filiacao1: filiacao(d.filiacao1, true, "Filiação 1"),
        filiacao2: filiacao(d.filiacao2, false, "Filiação 2"),
        endereco: maiusculas(d.endereco),
        escolaAnterior: maiusculas(d.escolaAnterior),
        possuiDeficiencia: deficiencia,
        deficienciaDetalhe: deficiencia ? maiusculas(d.deficienciaDetalhe) : "",
        possuiIrmaoEstuda: Boolean(irmao),
        irmao,
        observacao: maiusculas(d.observacao),
      };
    } catch (e) {
      return json({ erro: e instanceof Error ? e.message : "Confira os campos do formulário." }, 400);
    }
    // Sem duplicar solicitação pendente do mesmo estudante/ano/escola.
    const { data: pendentes } = await admin.from("cadastro_escolar_solicitacoes")
      .select("id,dados").eq("escola_id", link.escola_id)
      .eq("ano_letivo", link.ano_letivo).in("situacao", ["Pendente", "Correção solicitada"]);
    const duplicada = (pendentes ?? []).some((s: any) =>
      digitos(s.dados?.cpf) === dados.cpf ||
      (normalizar(s.dados?.nomeCompleto) === normalizar(dados.nomeCompleto) &&
        texto(s.dados?.dataNascimento) === dados.dataNascimento));
    if (duplicada) {
      return json({ erro: "Já existe uma solicitação em análise para este estudante neste ano letivo. Aguarde a secretaria." }, 409);
    }
    const { data: salva, error } = await admin.from("cadastro_escolar_solicitacoes")
      .insert({
        escola_id: link.escola_id, ano_letivo: link.ano_letivo, link_id: link.id,
        dados, situacao: "Pendente",
        historico: [{ acao: "solicitacao_publica", em: new Date().toISOString() }],
      })
      .select("id,criado_em").single();
    if (error) return json({ erro: "Não foi possível enviar agora. Tente novamente." }, 400);
    return json({
      protocolo: String(salva.id).slice(0, 8).toLocaleUpperCase("pt-BR"),
      escolaNome: escola?.nome ?? "",
      anoLetivo: Number(link.ano_letivo),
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
    return json({ existe: Boolean(data), ativo: Boolean(data?.ativo), criadoEm: data?.criado_em ?? null });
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
        id: s.id, anoLetivo: Number(s.ano_letivo), dados: s.dados ?? {},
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
    const decisao = texto(body.decisao); // aprovar | rejeitar | correcao
    const motivo = texto(body.motivo);
    if (!uuid(id) || !["aprovar", "rejeitar", "correcao"].includes(decisao)) {
      return json({ erro: "Análise inválida." }, 400);
    }
    if (decisao !== "aprovar" && motivo.length < 3) {
      return json({ erro: "Informe o motivo da rejeição/correção." }, 400);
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
    const historico = Array.isArray(solic.historico) ? [...solic.historico] : [];
    historico.push({
      acao: decisao, motivo: motivo || null,
      autor: autorNome || null, papel, em: new Date().toISOString(),
    });
    if (decisao !== "aprovar") {
      const situacao = decisao === "rejeitar" ? "Rejeitada" : "Correção solicitada";
      const { error } = await admin.from("cadastro_escolar_solicitacoes").update({
        situacao, motivo_analise: motivo, historico,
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
    const { data: matricula, error: erroMatricula } = await admin.from("matriculas").insert({
      aluno_id: aluno.id, escola_id: escolaId, ano_letivo: ano, turma_id: null,
      serie: texto(d.etapaEnsino) || null, tipo_ensino: "Regular",
      etapa_agregada: texto(d.etapaAgregada) || null,
      etapa_ensino: texto(d.etapaEnsino) || null,
      turno: texto(d.turno) || null,
      situacao: "Pendente", tipo_matricula: "Cadastro Escolar",
      data_matricula: new Date().toISOString().slice(0, 10),
      escola_origem: maiusculas(d.escolaAnterior) || null,
      observacoes: maiusculas(d.observacao) || null,
      ativar_em: ativarEm,
      historico: [{
        acao: "cadastro_escolar_aprovado", situacao: "Pendente",
        justificativa: "Solicitação pública aprovada pela secretaria; pré-enturmada, ativa no início do ano letivo.",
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
    let renovados = 0;
    const naoRenovados: { alunoNome: string; motivo: string }[] = [];
    for (const item of previa) {
      if (!selecionados.has(item.alunoId)) continue;
      if (!item.elegivel) {
        naoRenovados.push({ alunoNome: item.alunoNome, motivo: item.motivo });
        continue;
      }
      const { error } = await admin.from("matriculas").insert({
        aluno_id: item.alunoId, escola_id: escolaId, ano_letivo: anoDestino,
        turma_id: null, serie: item.etapaEnsinoDestino || null,
        tipo_ensino: item.tipoEnsino,
        etapa_agregada: item.etapaAgregadaDestino || null,
        etapa_ensino: item.etapaEnsinoDestino || null,
        turno: item.turno || null,
        situacao: "Pendente", tipo_matricula: "Renovação",
        data_matricula: new Date().toISOString().slice(0, 10),
        ativar_em: ativarEm,
        historico: [{
          acao: "renovacao", situacao: "Pendente",
          justificativa: `Renovação de ${anoOrigem} para ${anoDestino}: ${item.resultado}, pré-enturmado em ${item.etapaEnsinoDestino}.`,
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
