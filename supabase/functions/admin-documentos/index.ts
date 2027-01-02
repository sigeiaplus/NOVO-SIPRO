// Edge Function: Documentos do SIREDE (Pedagógico).
//
// A tabela `documentos_emissoes` é fechada (RLS sem policy). Aqui o
// servidor confere sessão, papel (secretaria/diretor/admin) e escola
// antes de listar histórico, buscar os dados reais da emissão
// (alunos, filiação, matrícula, encerramento e diretor) e registrar
// a emissão gerando o código de autenticidade de cada documento.
//
// A validação pública é a única ação sem login: recebe só o código
// e, se ele for válido, devolve somente documento, aluno, ano
// letivo, situação e data/hora da emissão. Nenhum outro dado sai.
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
const uuid = (v: unknown) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(texto(v));

const DOCUMENTO_UNIFICADO = "Declaração de Matrícula e Escolaridade";
const DOCUMENTO_BOLETIM = "Boletim Escolar";
const DOCUMENTO_HISTORICO = "Ficha Anual do Aluno";
const DOCUMENTO_HISTORICO_ESCOLAR = "Histórico Escolar";
const DOCUMENTO_TRANSFERENCIA = "Declaração de Transferência";
const DOCUMENTO_DADOS_GERAIS = "Dados Gerais";
const DOCUMENTO_CERTIFICADO = "Certificado de Conclusão / Diploma";
const DOCUMENTO_FREQUENCIA = "Declaração de Frequência";
const SITUACOES_TRANSFERENCIA = [
  "Cursando", "Aprovado(a)", "Reprovado(a)", "Resultado final pendente",
];
const SITUACOES = ["Cursando", "Aprovado/Transferido", "Concluinte"];
// Situação que sai na validação pública do boletim: situação letiva
// e final do aluno no ano, sem dado de nota ou frequência.
const DOCUMENTOS_PROCESSO = [
  DOCUMENTO_UNIFICADO, DOCUMENTO_BOLETIM, DOCUMENTO_HISTORICO,
  DOCUMENTO_HISTORICO_ESCOLAR, DOCUMENTO_TRANSFERENCIA, DOCUMENTO_DADOS_GERAIS,
  DOCUMENTO_CERTIFICADO, DOCUMENTO_FREQUENCIA,
];
const STATUS_PROCESSO_ATIVO = ["pendente_inicio", "em_andamento", "aprovado"];
const SITUACOES_BOLETIM = [
  "Ativa · Cursando", "Encerrada · Aprovado", "Encerrada · Reprovado",
  "Encerrada · Concluída", "Encerrada · Transferida", "Encerrada",
  "Ativa", "Sem matrícula no ano",
];

// Código legível, sem caracteres que confundem (0/O, 1/I/L).
function gerarCodigo(): string {
  const alfabeto = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const bruto = [...bytes].map((b) => alfabeto[b % alfabeto.length]).join("");
  return `${bruto.slice(0, 4)}-${bruto.slice(4, 8)}-${bruto.slice(8, 12)}`;
}

const normalizarCodigo = (v: unknown) =>
  texto(v).toUpperCase().replace(/[^A-Z0-9]/g, "");

// ID de matrícula do documento: código curto real da ficha
// (codigo_simade ou código simples gravado). A coluna `matricula`
// guarda JSON com etapaModalidade/turmaId/turnoPreferencial em
// parte dos alunos; esse JSON e qualquer UUID técnico nunca saem
// como ID. Sem código real, vazio e a tela mostra "Não informado".
function idMatriculaDocumento(matricula: unknown, codigoSimade: unknown): string {
  const limpo = (v: unknown) => {
    const t = texto(v);
    if (!t || t.length > 40) return "";
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t)) return "";
    if (/[{}\[\]"]/.test(t)) return "";
    if (/etapaModalidade|anoSeriePretendida|turmaId|turnoPreferencial/i.test(t)) return "";
    return t;
  };
  let candidato: unknown = matricula;
  if (candidato && typeof candidato === "object") {
    const obj = candidato as Record<string, unknown>;
    candidato = obj.idMatricula ?? obj.codigoMatricula ?? obj.matriculaCodigo ??
      obj.numeroMatricula ?? obj.codigo_simade ?? obj.codigoSimade ?? obj.simade;
  } else if (typeof candidato === "string" && candidato.trim().startsWith("{")) {
    try {
      const obj = JSON.parse(candidato) as Record<string, unknown>;
      candidato = obj.idMatricula ?? obj.codigoMatricula ?? obj.matriculaCodigo ??
        obj.numeroMatricula ?? obj.codigo_simade ?? obj.codigoSimade ?? obj.simade;
    } catch { candidato = ""; }
  }
  return limpo(candidato) || limpo(codigoSimade);
}

async function processoAtivo(admin: any, escolaId: string, alunoId: string,
  anoLetivo: number, documento: string) {
  const { data } = await admin.from("documentos_processos")
    .select("*").eq("escola_id", escolaId).eq("aluno_id", alunoId)
    .eq("ano_letivo", anoLetivo).eq("documento", documento)
    .in("status", STATUS_PROCESSO_ATIVO)
    .order("atualizado_em", { ascending: false }).limit(1).maybeSingle();
  return data ?? null;
}

async function garantirProcesso(admin: any, escolaId: string, alunoId: string,
  turmaId: string | null, anoLetivo: number, documento: string,
  statusInicial: string, authUid: string) {
  const existente = await processoAtivo(admin, escolaId, alunoId, anoLetivo, documento);
  if (existente) {
    // Aprovado (pedido futuro) e pendente viram em andamento ao iniciar;
    // pendente de início só avança quando a emissão realmente começa.
    if (statusInicial === "em_andamento" && existente.status !== "em_andamento") {
      const { data, error } = await admin.from("documentos_processos")
        .update({ status: "em_andamento", turma_id: turmaId ?? existente.turma_id,
          atualizado_por_auth_uid: authUid })
        .eq("id", existente.id).select("*").maybeSingle();
      if (error) throw new Error("processo");
      return data;
    }
    if (turmaId && existente.turma_id !== turmaId) {
      await admin.from("documentos_processos").update({ turma_id: turmaId })
        .eq("id", existente.id);
    }
    return existente;
  }
  const { data, error } = await admin.from("documentos_processos").insert({
    escola_id: escolaId, aluno_id: alunoId, turma_id: turmaId,
    ano_letivo: anoLetivo, documento, status: statusInicial,
    origem: "secretaria", criado_por_auth_uid: authUid,
    atualizado_por_auth_uid: authUid,
  }).select("*").maybeSingle();
  if (error) {
    // Corrida com outro clique: o índice de ativo devolve o existente.
    const retomado = await processoAtivo(admin, escolaId, alunoId, anoLetivo, documento);
    if (retomado) return retomado;
    throw new Error("processo");
  }
  return data;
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

  // Validação pública do código impresso no documento.
  if (acao === "validar_publico") {
    const codigo = normalizarCodigo(body.codigo);
    if (codigo.length !== 12) {
      return json({ valido: false, erro: "Código não encontrado." }, 404);
    }
    const formatado = `${codigo.slice(0, 4)}-${codigo.slice(4, 8)}-${codigo.slice(8, 12)}`;
    const { data, error } = await admin
      .from("documentos_emissoes")
      .select("documento,situacao,emitido_em,aluno_id,ano_letivo")
      .eq("codigo_verificacao", formatado)
      .maybeSingle();
    if (error) return json({ erro: "Erro ao conferir o código. Tente novamente." }, 500);
    if (!data) return json({ valido: false, erro: "Código não encontrado." }, 404);
    let aluno = "";
    if (data.aluno_id) {
      const { data: alunoDados, error: erroAluno } = await admin
        .from("alunos")
        .select("nome_completo")
        .eq("id", data.aluno_id)
        .maybeSingle();
      if (erroAluno) return json({ erro: "Erro ao conferir o código. Tente novamente." }, 500);
      aluno = texto(alunoDados?.nome_completo);
    }
    return json({
      valido: true,
      documento: data.documento,
      aluno,
      anoLetivo: Number(data.ano_letivo) || null,
      situacao: data.situacao ?? "",
      emitidoEm: data.emitido_em,
    });
  }

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: { user } } = await admin.auth.getUser(token);
  if (!user) return json({ erro: "Sessão inválida. Entre novamente." }, 401);

  const escolaId = texto(body.escolaId);
  if (!uuid(escolaId)) return json({ erro: "Escola não informada." }, 400);

  // Papel conferido no servidor, mesmo padrão de Matrículas.
  const { data: vinculos } = await admin
    .from("perfil_usuario")
    .select("escola_id,perfil(portal,nivel_acesso,ativo)")
    .eq("auth_uid", user.id).eq("ativo", true);
  let autorizado = (vinculos ?? []).some((v: any) =>
    v.perfil?.ativo && v.perfil?.portal === "sirede" &&
    ["secretaria", "diretor", "admin"].includes(v.perfil?.nivel_acesso) &&
    (v.perfil?.nivel_acesso === "admin" || v.escola_id === escolaId));
  if (!autorizado && !(vinculos?.length)) {
    const { data: antigos } = await admin
      .from("perfis_usuarios").select("papel,escola_id")
      .eq("auth_uid", user.id).eq("ativo", true);
    autorizado = (antigos ?? []).some((p: any) =>
      ["secretaria", "diretor", "admin"].includes(p.papel) &&
      (p.papel === "admin" || p.escola_id === escolaId));
  }
  if (!autorizado) return json({ erro: "Sem permissão para Documentos nesta escola." }, 403);


  // Processo do Histórico Escolar: iniciar marca o aluno como
  // pendente (um processo por escola/aluno/ano); a tela de
  // preenchimento dos anos em branco só existe dentro dele.
  if (acao === "iniciar_historico" || acao === "cancelar_historico" ||
      acao === "listar_processos_historico") {
    const anoLetivo = Number(body.anoLetivo) || 0;
    if (!Number.isInteger(anoLetivo) || anoLetivo < 2000 || anoLetivo > 2100) {
      return json({ erro: "Ano letivo não informado." }, 400);
    }
    if (acao === "listar_processos_historico") {
      const { data, error } = await admin.from("historico_escolar_processos")
        .select("aluno_id").eq("escola_id", escolaId)
        .eq("ano_letivo", anoLetivo).eq("situacao", "Pendente");
      if (error) return json({ erro: "Erro ao listar históricos pendentes." }, 500);
      return json({ alunoIds: (data ?? []).map((x: any) => x.aluno_id) });
    }
    const alunoId = texto(body.alunoId);
    if (!uuid(alunoId)) return json({ erro: "Aluno não informado." }, 400);
    const { data: aluno } = await admin.from("alunos")
      .select("id").eq("id", alunoId).eq("escola_id", escolaId).maybeSingle();
    if (!aluno) return json({ erro: "Aluno não encontrado nesta escola." }, 404);
    if (acao === "cancelar_historico") {
      const { error } = await admin.from("historico_escolar_processos")
        .update({ situacao: "Cancelado", atualizado_em: new Date().toISOString() })
        .eq("escola_id", escolaId).eq("aluno_id", alunoId)
        .eq("ano_letivo", anoLetivo).eq("situacao", "Pendente");
      if (error) return json({ erro: "Erro ao cancelar o processo do histórico." }, 500);
      await admin.from("documentos_processos")
        .update({ status: "cancelado", atualizado_por_auth_uid: user.id })
        .eq("escola_id", escolaId).eq("aluno_id", alunoId)
        .eq("ano_letivo", anoLetivo).eq("documento", DOCUMENTO_HISTORICO_ESCOLAR)
        .in("status", STATUS_PROCESSO_ATIVO);
      return json({ ok: true });
    }
    const { data: existente } = await admin.from("historico_escolar_processos")
      .select("id").eq("escola_id", escolaId).eq("aluno_id", alunoId)
      .eq("ano_letivo", anoLetivo).eq("situacao", "Pendente").maybeSingle();
    if (existente) {
      try {
        await garantirProcesso(admin, escolaId, alunoId, null, anoLetivo,
          DOCUMENTO_HISTORICO_ESCOLAR, "em_andamento", user.id);
      } catch { return json({ erro: "Erro ao iniciar o processo do documento." }, 500); }
      return json({ ok: true, id: existente.id, retomado: true });
    }
    const { data: criado, error } = await admin.from("historico_escolar_processos")
      .insert({ escola_id: escolaId, aluno_id: alunoId, ano_letivo: anoLetivo,
        iniciado_por_auth_uid: user.id }).select("id").maybeSingle();
    if (error) return json({ erro: "Erro ao iniciar o processo do histórico." }, 500);
    try {
      const processo = await garantirProcesso(admin, escolaId, alunoId, null, anoLetivo,
        DOCUMENTO_HISTORICO_ESCOLAR, "em_andamento", user.id);
      if (criado?.id && processo?.id) {
        await admin.from("documentos_processos")
          .update({ historico_processo_id: criado.id }).eq("id", processo.id);
      }
    } catch { return json({ erro: "Erro ao iniciar o processo do documento." }, 500); }
    return json({ ok: true, id: criado?.id ?? null });
  }

  // Painel de Documentos: cards com estudante, matrícula, turma,
  // situação, documento e status. Só escola conectada; nada de
  // outra escola. Documentos é independente do ano letivo:
  // processo em andamento (pendente de início, em andamento ou
  // aprovado) de qualquer ano continua aparecendo no ano seguinte;
  // concluído, cancelado e negado seguem o ano do cabeçalho.
  if (acao === "listar_processos_documentos") {
    const anoLetivo = Number(body.anoLetivo) || 0;
    let consulta = admin.from("documentos_processos").select("*")
      .eq("escola_id", escolaId)
      .order("atualizado_em", { ascending: false }).limit(500);
    if (anoLetivo) {
      consulta = consulta.or(
        `ano_letivo.eq.${anoLetivo},status.in.(${STATUS_PROCESSO_ATIVO.join(",")})`);
    }
    const { data: processos, error } = await consulta;
    if (error) return json({ erro: "Erro ao carregar os documentos." }, 500);
    const alunoIds = [...new Set((processos ?? []).map((x: any) => texto(x.aluno_id)))];
    const alunosPor = new Map<string, any>();
    const turmasPor = new Map<string, any>();
    // Situação e turma pelo ano de origem de cada processo, para o
    // em andamento de outro ano não ler matrícula do ano errado.
    const situacaoPor = new Map<string, string>();
    const turmaMatriculaPor = new Map<string, string>();
    if (alunoIds.length) {
      const { data: alunos } = await admin.from("alunos")
        .select("id,nome_completo,matricula,codigo_simade,turma_id")
        .eq("escola_id", escolaId).in("id", alunoIds);
      for (const a of alunos ?? []) alunosPor.set(String(a.id), a);
      const { data: linhasMat } = await admin.from("matriculas")
        .select("aluno_id,ano_letivo,situacao,turma_id,atualizado_em")
        .eq("escola_id", escolaId).in("aluno_id", alunoIds)
        .order("atualizado_em", { ascending: false });
      for (const m of linhasMat ?? []) {
        const chave = `${m.aluno_id}|${Number(m.ano_letivo) || 0}`;
        if (!situacaoPor.has(chave)) situacaoPor.set(chave, texto(m.situacao));
        if (!turmaMatriculaPor.has(chave) && uuid(m.turma_id)) {
          turmaMatriculaPor.set(chave, texto(m.turma_id));
        }
      }
      const { data: linhasEnc } = await admin.from("encerramentos_ano_letivo")
        .select("aluno_id,ano_letivo,situacao_final,resultado_final_alterado,encerrado_em")
        .eq("escola_id", escolaId).in("aluno_id", alunoIds)
        .order("encerrado_em", { ascending: false });
      const vistosEnc = new Set<string>();
      for (const e of linhasEnc ?? []) {
        const chave = `${e.aluno_id}|${Number(e.ano_letivo) || 0}`;
        if (vistosEnc.has(chave)) continue;
        vistosEnc.add(chave);
        const alterado = texto(e.resultado_final_alterado);
        situacaoPor.set(chave, /aprovado/i.test(alterado) ? "Encerrada · Aprovado"
          : /reprovado/i.test(alterado) ? "Encerrada · Reprovado"
          : texto(e.situacao_final) || situacaoPor.get(chave) || "");
      }
    }
    const turmaIdDoProcesso = (x: any) => uuid(x.turma_id) ? texto(x.turma_id)
      : turmaMatriculaPor.get(`${x.aluno_id}|${Number(x.ano_letivo) || 0}`) ?? "";
    const turmaIds = [...new Set((processos ?? []).map(turmaIdDoProcesso).filter(uuid))];
    if (turmaIds.length) {
      const { data: turmas } = await admin.from("turmas")
        .select("id,nome,sigla,ano_serie,etapa_ensino,turno")
        .eq("escola_id", escolaId).in("id", turmaIds);
      for (const t of turmas ?? []) turmasPor.set(String(t.id), t);
    }
    return json({
      processos: (processos ?? []).map((x: any) => {
        const aluno = alunosPor.get(String(x.aluno_id)) ?? {};
        const turmaId = turmaIdDoProcesso(x);
        const turma = turmasPor.get(turmaId) ?? {};
        return {
          id: String(x.id), alunoId: String(x.aluno_id),
          estudante: texto(aluno.nome_completo),
          matricula: idMatriculaDocumento(aluno.matricula, aluno.codigo_simade),
          turmaId,
          turma: texto(turma.sigla) || texto(turma.nome),
          turmaNome: texto(turma.nome),
          anoSerie: texto(turma.ano_serie) || texto(turma.etapa_ensino),
          turno: texto(turma.turno),
          situacao: situacaoPor.get(`${x.aluno_id}|${Number(x.ano_letivo) || 0}`)
            || "Sem matrícula neste ano",
          documento: texto(x.documento), status: texto(x.status),
          origem: texto(x.origem), justificativa: texto(x.justificativa),
          anoLetivo: Number(x.ano_letivo) || 0,
          criadoEm: x.criado_em, atualizadoEm: x.atualizado_em,
          concluidoEm: x.concluido_em,
        };
      }),
    });
  }

  // Criar/retomar processo é automático ao selecionar estudante e
  // documento: nasce pendente de início; Histórico nasce em andamento.
  if (acao === "iniciar_processos_documentos") {
    const anoLetivo = Number(body.anoLetivo) || 0;
    const itens = Array.isArray(body.itens) ? body.itens.slice(0, 500) : [];
    if (!anoLetivo || !itens.length) {
      return json({ erro: "Estudante, documento ou ano letivo não informado." }, 400);
    }
    const alunoIds = [...new Set(itens.map((i: any) => texto(i?.alunoId)).filter(uuid))];
    const turmaIds = [...new Set(itens.map((i: any) => texto(i?.turmaId)).filter(uuid))];
    const { data: alunos } = await admin.from("alunos").select("id")
      .eq("escola_id", escolaId).in("id", alunoIds);
    if ((alunos ?? []).length !== alunoIds.length) {
      return json({ erro: "Estudante não encontrado nesta escola." }, 404);
    }
    if (turmaIds.length) {
      const { data: turmas } = await admin.from("turmas").select("id")
        .eq("escola_id", escolaId).in("id", turmaIds);
      if ((turmas ?? []).length !== turmaIds.length) {
        return json({ erro: "Turma não encontrada nesta escola." }, 404);
      }
    }
    const processos: any[] = [];
    for (const item of itens) {
      const documento = texto(item?.documento);
      if (!uuid(item?.alunoId) || !DOCUMENTOS_PROCESSO.includes(documento)) {
        return json({ erro: "Documento não reconhecido." }, 400);
      }
      try {
        processos.push(await garantirProcesso(admin, escolaId, texto(item.alunoId),
          uuid(item.turmaId) ? texto(item.turmaId) : null, anoLetivo, documento,
          documento === DOCUMENTO_HISTORICO_ESCOLAR ? "em_andamento" : "pendente_inicio",
          user.id));
      } catch {
        return json({ erro: "Erro ao iniciar o processo do documento." }, 500);
      }
    }
    return json({ ok: true, processos: processos.map((x: any) => ({
      id: String(x.id), alunoId: String(x.aluno_id), documento: texto(x.documento),
      status: texto(x.status),
    })) });
  }

  // Manual só cancelar e negar. Negar exige justificativa.
  // Aprovar é para pedido futuro (SIALUNO/outros) ainda pendente.
  if (acao === "atualizar_status_documento") {
    const processoId = texto(body.processoId);
    const status = texto(body.status);
    const justificativa = texto(body.justificativa);
    if (!uuid(processoId) || !["cancelado", "negado", "aprovado"].includes(status)) {
      return json({ erro: "Status não permitido manualmente." }, 400);
    }
    if (status === "negado" && justificativa.length < 3) {
      return json({ erro: "Informe a justificativa para negar o documento." }, 400);
    }
    const { data: processo } = await admin.from("documentos_processos")
      .select("*").eq("id", processoId).eq("escola_id", escolaId).maybeSingle();
    if (!processo) return json({ erro: "Documento não encontrado nesta escola." }, 404);
    if (processo.status === "concluido") {
      return json({ erro: "Documento concluído não pode ser cancelado nem negado." }, 400);
    }
    if (["cancelado", "negado"].includes(processo.status)) {
      return json({ erro: "Este documento já está encerrado." }, 400);
    }
    if (status === "aprovado" &&
        (processo.origem === "secretaria" || processo.status !== "pendente_inicio")) {
      return json({ erro: "Só pedido pendente do SIALUNO ou de outra origem pode ser aprovado." }, 400);
    }
    const { data: atualizado, error } = await admin.from("documentos_processos")
      .update({ status, justificativa: justificativa || processo.justificativa,
        atualizado_por_auth_uid: user.id })
      .eq("id", processoId).eq("escola_id", escolaId).select("*").maybeSingle();
    if (error) return json({ erro: "Erro ao atualizar o status do documento." }, 500);
    if (status === "cancelado" &&
        processo.documento === DOCUMENTO_HISTORICO_ESCOLAR) {
      await admin.from("historico_escolar_processos")
        .update({ situacao: "Cancelado", atualizado_em: new Date().toISOString() })
        .eq("escola_id", escolaId).eq("aluno_id", processo.aluno_id)
        .eq("ano_letivo", processo.ano_letivo).eq("situacao", "Pendente");
    }
    return json({ ok: true, processo: atualizado });
  }

  if (acao === "listar_historico") {
    const { data, error } = await admin
      .from("documentos_emissoes")
      .select("documento,emitido_em")
      .eq("escola_id", escolaId)
      .order("emitido_em", { ascending: false })
      .limit(100);
    if (error) return json({ erro: "Erro ao carregar o histórico de emissões." }, 500);
    return json({
      emissoes: (data ?? []).map((e: any) => ({
        documento: e.documento,
        emitidoEm: e.emitido_em,
      })),
    });
  }


  // Consulta de escola pelo código INEP: primeiro nas escolas já
  // cadastradas. O INEP não oferece API pública de consulta por
  // código (o Catálogo de Escolas é painel de BI do Censo Escolar);
  // sem cadastro local, devolve o endereço oficial do Catálogo
  // para conferência manual, sem inventar dado.
  if (acao === "consultar_escola_inep") {
    const codigo = texto(body.codigoInep).replace(/\D/g, "");
    if (!/^\d{8}$/.test(codigo)) {
      return json({ erro: "Informe o código INEP com 8 dígitos." }, 400);
    }
    const { data: encontrada } = await admin.from("escolas")
      .select("nome,codigo_inep,municipio,uf,endereco,numero,bairro")
      .eq("codigo_inep", codigo).maybeSingle();
    const catalogoUrl = "https://anonymousdata.inep.gov.br/analytics/saw.dll?Dashboard&PortalPath=" +
      encodeURIComponent("/shared/Censo da Educação Básica/_portal/Catálogo de Escolas") +
      "&Page=" + encodeURIComponent("Detalhamento Escola") +
      "&Action=Navigate&P0=1&P1=eq&P2=" +
      encodeURIComponent('"F - Catalogo Escola"."Código Entidade"') +
      `&P3="${codigo}"`;
    if (encontrada) {
      return json({ encontrada: true, catalogoUrl, escola: {
        nome: texto(encontrada.nome), codigoInep: texto(encontrada.codigo_inep),
        municipio: texto(encontrada.municipio), uf: texto(encontrada.uf),
        endereco: [texto(encontrada.endereco), texto(encontrada.numero), texto(encontrada.bairro)]
          .filter(Boolean).join(", "),
      }});
    }
    // Base nacional do Censo Escolar (escola_inep_consulta, tabela
    // fechada): preenche nome/município/UF da escola anterior no
    // Histórico mesmo quando ela não está cadastrada no SIGEIA.
    // Leitura só aqui no servidor, com sessão/papel/escola já
    // conferidos acima; nada de leitura pública.
    const maiusculasInep = (v: unknown) => texto(v).toLocaleUpperCase("pt-BR");
    let { data: baseNacional } = await admin.from("escola_inep_consulta")
      .select("codigo_inep,nome_escola,municipio,sigla_uf")
      .eq("codigo_inep", codigo).maybeSingle();
    if (!baseNacional) {
      const numerico = await admin.from("escola_inep_consulta")
        .select("codigo_inep,nome_escola,municipio,sigla_uf")
        .eq("codigo_inep", Number(codigo)).maybeSingle();
      baseNacional = numerico.data;
    }
    if (!baseNacional) {
      return json({ encontrada: false, codigoInep: codigo, catalogoUrl,
        aviso: "Escola não encontrada na base do INEP. Confira o código no Catálogo de Escolas do INEP e complete os dados." });
    }
    return json({ encontrada: true, catalogoUrl, escola: {
      nome: maiusculasInep(baseNacional.nome_escola),
      codigoInep: texto(baseNacional.codigo_inep).replace(/\D/g, "").padStart(8, "0"),
      municipio: maiusculasInep(baseNacional.municipio),
      uf: maiusculasInep(baseNacional.sigla_uf).slice(0, 2),
      endereco: "",
    }});
  }

  // Lançamento de ano anterior do Histórico Escolar (avaliações e
  // frequência), feito na tela Emitir depois de selecionar o aluno.
  // Pede apenas o ano administrativo e a organização do ano
  // (bimestral/trimestral/semestral, quantidade e valor de cada
  // período), com tipo de ensino, etapa agregada, etapa de ensino
  // e escola (código INEP opcional). Tabela fechada, só por aqui.
  if (acao === "lancar_ano_historico") {
    const alunoId = texto(body.alunoId);
    if (!uuid(alunoId)) return json({ erro: "Aluno não informado." }, 400);
    const { data: aluno } = await admin.from("alunos")
      .select("id").eq("id", alunoId).eq("escola_id", escolaId).maybeSingle();
    if (!aluno) return json({ erro: "Aluno não encontrado nesta escola." }, 404);
    const { data: processo } = await admin.from("historico_escolar_processos")
      .select("id").eq("escola_id", escolaId).eq("aluno_id", alunoId)
      .eq("situacao", "Pendente").maybeSingle();
    if (!processo) {
      return json({ erro: "Inicie a emissão do Histórico Escolar para preencher os anos em branco." }, 400);
    }
    const anoAdministrativo = Number(body.anoAdministrativo) || 0;
    // Períodos criados na tela (nome, pontuação e média). Sem eles,
    // cai nos valores antigos por compatibilidade.
    const periodosBrutos = Array.isArray(body.periodos) ? body.periodos.slice(0, 12) : [];
    const periodos = periodosBrutos.map((per: any) => ({
      nome: texto(per?.nome),
      valor: Number(per?.valor) || 0,
      media: Number(per?.media) || 0,
    }));
    const quantidade = Math.min(12, Math.max(1,
      periodos.length || Number(body.quantidadePeriodos) || 0));
    const valores = periodos.length
      ? periodos.map((per: any) => per.valor)
      : (Array.isArray(body.valoresPeriodos) ? body.valoresPeriodos : [])
        .map((v: unknown) => Number(v) || 0).slice(0, quantidade);
    const organizacao = ["Bimestral", "Trimestral", "Semestral", "Anual"].includes(texto(body.organizacao))
      ? texto(body.organizacao)
      : quantidade === 4 ? "Bimestral" : quantidade === 2 ? "Semestral"
      : quantidade === 1 ? "Anual" : "Trimestral";
    const disciplinasBrutas = Array.isArray(body.disciplinas) ? body.disciplinas : [];
    const diasLetivos = Number(body.diasLetivos) > 0 ? Math.round(Number(body.diasLetivos)) : 0;
    // Pendências resolvidas antes de inserir notas e faltas.
    const obrigatorios: Array<[unknown, string]> = [
      [anoAdministrativo >= 1950 && anoAdministrativo <= 2100, "ano administrativo/letivo"],
      [valores.length === quantidade && valores.every((v: number) => v > 0)
        && (!periodos.length || periodos.every((per: any) => per.nome && per.media > 0)),
        "períodos (nome, pontuação e média)"],
      [texto(body.tipoEnsino), "tipo de ensino"],
      [texto(body.etapaAgregada), "etapa agregada"],
      [texto(body.etapaEnsino), "etapa de ensino"],
      [texto(body.escolaNome), "escola"],
      [texto(body.municipio) && texto(body.uf).length === 2, "município/UF"],
      [diasLetivos > 0, "dias letivos"],
      [texto(body.situacaoFinal), "situação"],
      [Number(body.minimoPromocao) > 0, "mínimo para promoção"],
      [Number(body.frequenciaMinima) > 0, "frequência mínima"],
      [disciplinasBrutas.length > 0
        && disciplinasBrutas.every((d: any) => !texto(d.disciplina)
          || Number(d.aulasSemana) > 0 || Number(d.cargaMinutos) > 0),
        "carga horária por componente (aulas por semana)"],
    ];
    const faltando = obrigatorios.filter(([ok]) => !ok).map(([, nome]) => nome);
    if (faltando.length) {
      return json({ erro: `Falta completar: ${faltando.join(", ")}.` }, 400);
    }
    const codigoInep = texto(body.codigoInep).replace(/\D/g, "");
    if (codigoInep && !/^\d{8}$/.test(codigoInep)) {
      return json({ erro: "Código INEP deve ter 8 dígitos." }, 400);
    }
    const disciplinas = disciplinasBrutas.slice(0, 40).map((d: any) => {
      // Carga igual a Componentes Curriculares: aulas/semana × 40
      // semanas, aula de 50 minutos. 1 falta = 00:50.
      const aulasSemana = Number(d.aulasSemana) > 0 ? Number(d.aulasSemana) : 0;
      const cargaAulas = aulasSemana ? Math.round(aulasSemana * 40)
        : Number(d.cargaAulas) > 0 ? Math.round(Number(d.cargaAulas)) : 0;
      const faltas = d.faltas === null || d.faltas === "" || d.faltas === undefined
        ? null : Math.max(0, Math.round(Number(d.faltas) || 0));
      return {
        disciplina: texto(d.disciplina).toLocaleUpperCase("pt-BR"),
        notas: (Array.isArray(d.notas) ? d.notas : []).slice(0, quantidade)
          .map((v: unknown) => v === null || v === "" || v === undefined ? null : Number(v)),
        faltas,
        faltasMinutos: faltas === null ? null : faltas * 50,
        aulasSemana,
        cargaMinutos: cargaAulas ? cargaAulas * 50
          : Number(d.cargaMinutos) > 0 ? Math.round(Number(d.cargaMinutos)) : null,
        cargaAulas,
      };
    }).filter((d: any) => d.disciplina);
    if (!disciplinas.length) return json({ erro: "Informe ao menos um componente." }, 400);
    for (const d of disciplinas) {
      for (let i = 0; i < d.notas.length; i++) {
        const nota = d.notas[i];
        if (nota !== null && (nota < 0 || nota > (valores[i] ?? 0))) {
          return json({ erro: `Nota de ${d.disciplina} acima do valor do período.` }, 400);
        }
      }
    }
    const totalAulas = disciplinas.reduce((soma: number, d: any) => soma + d.cargaAulas, 0);
    const registro = {
      escola_id: escolaId, aluno_id: alunoId,
      ano_administrativo: anoAdministrativo,
      tipo_ensino: texto(body.tipoEnsino), etapa_agregada: texto(body.etapaAgregada),
      etapa_ensino: texto(body.etapaEnsino), turno: texto(body.turno),
      escola_nome: texto(body.escolaNome), codigo_inep: codigoInep || null,
      municipio: texto(body.municipio), uf: texto(body.uf).toLocaleUpperCase("pt-BR"),
      organizacao, quantidade_periodos: quantidade, valores_periodos: valores,
      periodos,
      minimo_promocao: Number(body.minimoPromocao) > 0 ? Number(body.minimoPromocao) : null,
      frequencia_minima: Number(body.frequenciaMinima) > 0 ? Number(body.frequenciaMinima) : 75,
      total_aulas: totalAulas || null, aulas_por_dia: null,
      dias_letivos: diasLetivos || null,
      situacao_final: texto(body.situacaoFinal), observacao: texto(body.observacao),
      disciplinas, criado_por_auth_uid: user.id, atualizado_em: new Date().toISOString(),
    };
    const { data: salvo, error: erroSalvar } = await admin
      .from("historico_escolar_anos").upsert(registro, {
        onConflict: "escola_id,aluno_id,etapa_agregada,etapa_ensino,ano_administrativo",
      }).select("id").maybeSingle();
    if (erroSalvar) return json({ erro: "Erro ao lançar o ano do histórico." }, 500);
    return json({ ok: true, id: salvo?.id ?? null });
  }

  // Dados reais para montar a declaração: alunos da turma com
  // filiação, situação da matrícula do ano e encerramento, e o
  // diretor único com registro. Nada é inventado aqui.
  if (acao === "dados_emissao") {
    const turmaId = texto(body.turmaId);
    const anoLetivo = Number(body.anoLetivo) || 0;
    if (!uuid(turmaId) || !anoLetivo) {
      return json({ erro: "Turma ou ano letivo não informado." }, 400);
    }
    const { data: turma, error: erroTurma } = await admin
      .from("turmas")
      .select("id,nome,sigla,etapa_agregada,etapa_ensino,etapa_ensino_inep,ano_serie,nivel,turno")
      .eq("id", turmaId).eq("escola_id", escolaId)
      .maybeSingle();
    if (erroTurma) return json({ erro: "Erro ao carregar a turma." }, 500);
    if (!turma) return json({ erro: "Turma não encontrada nesta escola." }, 404);

    // Estudantes da turma no ano da emissão: matrícula do ano
    // apontando para a turma, junto do vínculo atual. Processo em
    // andamento de ano anterior continua emitindo depois da
    // renovação, quando o vínculo atual já foi limpo.
    const { data: matsTurma } = await admin.from("matriculas")
      .select("aluno_id").eq("escola_id", escolaId)
      .eq("ano_letivo", anoLetivo).eq("turma_id", turmaId).limit(500);
    const idsMatriculaAno = [...new Set((matsTurma ?? [])
      .map((m: any) => texto(m.aluno_id)).filter(uuid))];
    const colunasAluno =
      "id,nome_completo,data_nascimento,nome_mae,nome_pai,filiacao,matricula,codigo_simade";
    const [vinculoAtual, matriculaAno] = await Promise.all([
      admin.from("alunos").select(colunasAluno)
        .eq("escola_id", escolaId).eq("turma_id", turmaId)
        .order("nome_completo").limit(500),
      idsMatriculaAno.length
        ? admin.from("alunos").select(colunasAluno)
          .eq("escola_id", escolaId).in("id", idsMatriculaAno)
          .order("nome_completo").limit(500)
        : Promise.resolve({ data: [] as any[], error: null }),
    ]);
    if (vinculoAtual.error || matriculaAno.error) {
      return json({ erro: "Erro ao carregar os alunos da turma." }, 500);
    }
    const alunosPorId = new Map<string, any>();
    for (const a of [...(matriculaAno.data ?? []), ...(vinculoAtual.data ?? [])]) {
      alunosPorId.set(String(a.id), a);
    }
    const alunos = [...alunosPorId.values()]
      .sort((a: any, b: any) => texto(a.nome_completo)
        .localeCompare(texto(b.nome_completo), "pt-BR"));
    const alunoIds = (alunos ?? []).map((a: any) => a.id);

    const matriculas = new Map<string, string>();
    const encerramentos = new Map<string, string>();
    if (alunoIds.length) {
      const { data: mats, error: erroMats } = await admin
        .from("matriculas")
        .select("aluno_id,situacao,atualizado_em")
        .eq("escola_id", escolaId).eq("ano_letivo", anoLetivo)
        .in("aluno_id", alunoIds)
        .order("atualizado_em", { ascending: false });
      if (erroMats) return json({ erro: "Erro ao carregar as matrículas do ano." }, 500);
      for (const m of mats ?? []) {
        if (!matriculas.has(m.aluno_id)) matriculas.set(m.aluno_id, texto(m.situacao));
      }
      const { data: encs, error: erroEncs } = await admin
        .from("encerramentos_ano_letivo")
        .select("aluno_id,situacao_final,resultado_final_alterado,encerrado_em")
        .eq("escola_id", escolaId).eq("ano_letivo", anoLetivo)
        .in("aluno_id", alunoIds)
        .order("encerrado_em", { ascending: false });
      if (erroEncs) return json({ erro: "Erro ao carregar os encerramentos do ano." }, 500);
      for (const e of encs ?? []) {
        if (encerramentos.has(e.aluno_id)) continue;
        const alterado = texto(e.resultado_final_alterado);
        encerramentos.set(
          e.aluno_id,
          /aprovado/i.test(alterado)
            ? "Aprovado"
            : /reprovado/i.test(alterado)
            ? "Reprovado"
            : texto(e.situacao_final),
        );
      }
    }

    // Decisões de reclassificação de frequência registradas nas
    // observações do encerramento, por aluno e disciplina, para o
    // boletim refletir a mesma situação final da grade (RF decidido
    // vira Aprovado/Reprovado). Vale a mais recente.
    const decisoesReclassificacao: Array<{
      alunoId: string; disciplina: string; decisao: string;
    }> = [];
    if (alunoIds.length) {
      const { data: observacoes } = await admin
        .from("encerramento_observacoes")
        .select("aluno_id,texto,criado_em")
        .eq("escola_id", escolaId).eq("ano_letivo", anoLetivo)
        .in("aluno_id", alunoIds)
        .order("criado_em", { ascending: true });
      // Formato gravado pela grade:
      // "[RECLASSIFICACAO_FREQUENCIA td=<turma_disciplina_id>] APROVADO"
      const padrao = /\[RECLASSIFICACAO_FREQUENCIA td=([0-9a-f-]{36})\]\s*(APROVADO|REPROVADO|NAO REALIZADA|OUTROS)/gi;
      for (const obs of observacoes ?? []) {
        const textoObs = texto(obs.texto);
        let m: RegExpExecArray | null;
        padrao.lastIndex = 0;
        while ((m = padrao.exec(textoObs)) !== null) {
          decisoesReclassificacao.push({
            alunoId: String(obs.aluno_id),
            disciplina: m[1],
            decisao: m[2].toUpperCase(),
          });
        }
      }
    }

    const filiacaoDe = (a: any): string[] => {
      const nomes: string[] = [];
      const empurrar = (nome: unknown) => {
        const limpo = texto(nome);
        if (limpo && !nomes.some((n) => n.toUpperCase() === limpo.toUpperCase())) {
          nomes.push(limpo);
        }
      };
      // Filiação 1/2, sem rótulo de mãe/pai: primeiro as colunas da
      // ficha, depois a lista de filiação quando existir.
      empurrar(a.nome_mae);
      empurrar(a.nome_pai);
      let lista: any = a.filiacao;
      if (typeof lista === "string") {
        try { lista = JSON.parse(lista); } catch { lista = []; }
      }
      if (Array.isArray(lista)) {
        for (const item of lista) empurrar(item?.nome);
      }
      return nomes.slice(0, 2);
    };

    const { data: servidores, error: erroServidores } = await admin
      .from("servidores")
      .select("nome,registro,cargos,situacao,formacao,formacao_tipo")
      .eq("escola_id", escolaId).eq("situacao", "Ativo");
    if (erroServidores) return json({ erro: "Erro ao carregar o diretor em Servidores." }, 500);
    const gestores = (servidores ?? []).filter((s: any) =>
      Array.isArray(s.cargos) &&
      s.cargos.some((c: string) => /diretor|gestor/i.test(c)) &&
      texto(s.nome));
    const opcoesDiretor = gestores.map((s: any) => ({
      nome: texto(s.nome), registro: texto(s.registro),
      formacao: texto(s.formacao), formacaoTipo: texto(s.formacao_tipo),
    }));
    const diretor = gestores.length === 1
      ? { nome: texto(gestores[0].nome), registro: texto(gestores[0].registro), gestores: 1, opcoes: opcoesDiretor }
      : { nome: "", registro: "", gestores: gestores.length, opcoes: opcoesDiretor };

    const { data: periodoAno } = await admin.from("periodos_letivos")
      .select("situacao").eq("escola_id", escolaId)
      .eq("ano_administrativo", anoLetivo).maybeSingle();
    return json({
      anoLetivoSituacao: texto(periodoAno?.situacao),
      turma: {
        id: turma.id,
        nome: texto(turma.nome),
        nomeSimples: texto(turma.sigla),
        etapaAgregada: texto(turma.etapa_agregada) || texto(turma.nivel),
        anoSerie: texto(turma.ano_serie) || texto(turma.etapa_ensino_inep) ||
          texto(turma.etapa_ensino),
        turno: texto(turma.turno),
      },
      alunos: (alunos ?? []).map((a: any) => {
        const filiacao = filiacaoDe(a);
        return {
          id: String(a.id),
          nome: texto(a.nome_completo),
          dataNascimento: texto(a.data_nascimento),
          filiacao1: filiacao[0] ?? "",
          filiacao2: filiacao[1] ?? "",
          situacaoMatricula: matriculas.get(a.id) ?? "",
          situacaoEncerramento: encerramentos.get(a.id) ?? "",
          idMatricula: idMatriculaDocumento(a.matricula, a.codigo_simade),
        };
      }),
      diretor,
      decisoesReclassificacao,
    });
  }


  // Trajetória do Histórico Escolar: matrículas de todos os anos do
  // aluno nesta escola, turma/turno/etapa, encerramento, dados da
  // ficha (CPF, naturalidade, nacionalidade) e secretário(a) único.
  if (acao === "dados_historico") {
    const alunoIds = Array.isArray(body.alunoIds)
      ? body.alunoIds.map(texto).filter(uuid).slice(0, 500) : [];
    if (!alunoIds.length) return json({ erro: "Nenhum aluno informado." }, 400);
    const { data: escola } = await admin.from("escolas")
      .select("nome,municipio,uf").eq("id", escolaId).maybeSingle();
    const { data: alunos, error: erroAlunos } = await admin.from("alunos")
      .select("*").eq("escola_id", escolaId).in("id", alunoIds);
    if (erroAlunos) return json({ erro: "Erro ao carregar os alunos do histórico." }, 500);
    if ((alunos ?? []).length !== alunoIds.length) {
      return json({ erro: "Aluno não encontrado nesta escola." }, 404);
    }
    // Histórico ano a ano inclui matrículas do aluno em outras
    // escolas já existentes no sistema, sem inventar notas.
    const { data: mats, error: erroMats } = await admin.from("matriculas")
      .select("*").in("aluno_id", alunoIds)
      .order("ano_letivo", { ascending: true });
    if (erroMats) return json({ erro: "Erro ao carregar as matrículas do histórico." }, 500);
    const escolaIdsMats = [...new Set((mats ?? []).map((m: any) => texto(m.escola_id)).filter(uuid))];
    const escolasMats = new Map<string, any>();
    if (escolaIdsMats.length) {
      const { data: escolasLinhas } = await admin.from("escolas")
        .select("id,nome,municipio,uf").in("id", escolaIdsMats);
      for (const e of escolasLinhas ?? []) escolasMats.set(String(e.id), e);
    }
    const escolaDaMatricula = (m: any) => escolasMats.get(texto(m.escola_id)) ?? escola;
    const municipioUfDe = (m: any) => {
      const e = escolaDaMatricula(m);
      return [texto(e?.municipio), texto(e?.uf)].filter(Boolean).join(" - ");
    };
    const turmaIds = [...new Set((mats ?? []).map((m: any) => texto(m.turma_id)).filter(uuid))];
    const turmas = new Map<string, any>();
    if (turmaIds.length) {
      const { data: linhas } = await admin.from("turmas").select("*").in("id", turmaIds);
      for (const t of linhas ?? []) turmas.set(String(t.id), t);
    }
    const { data: encs } = await admin.from("encerramentos_ano_letivo")
      .select("aluno_id,ano_letivo,situacao_final,resultado_final_alterado")
      .in("aluno_id", alunoIds);
    const resultadoPor = new Map<string, string>();
    for (const e of encs ?? []) {
      const alterado = texto(e.resultado_final_alterado);
      resultadoPor.set(`${e.aluno_id}|${e.ano_letivo}`,
        /aprovado/i.test(alterado) ? "Aprovado"
        : /reprovado/i.test(alterado) ? "Reprovado" : texto(e.situacao_final));
    }
    const { data: servidores } = await admin.from("servidores")
      .select("nome,registro,cargos,situacao,formacao,formacao_tipo")
      .eq("escola_id", escolaId).eq("situacao", "Ativo");
    const secretarios = (servidores ?? []).filter((sv: any) =>
      Array.isArray(sv.cargos) &&
      sv.cargos.some((c: string) => /secret[aá]ri/i.test(c) && !/diretor|gestor/i.test(c)) &&
      texto(sv.nome));
    const opcoesSecretario = secretarios.map((sv: any) => ({
      nome: texto(sv.nome), registro: texto(sv.registro),
      formacao: texto(sv.formacao), formacaoTipo: texto(sv.formacao_tipo),
    }));
    const secretario = secretarios.length === 1
      ? { nome: texto(secretarios[0].nome), registro: texto(secretarios[0].registro), gestores: 1, opcoes: opcoesSecretario }
      : { nome: "", registro: "", gestores: secretarios.length, opcoes: opcoesSecretario };
    const municipioUf = [texto(escola?.municipio), texto(escola?.uf)].filter(Boolean).join(" - ");
    // Histórico Escolar ano a ano: notas por período, carga e faltas
    // de cada ano com matrícula, só do que existe consolidado
    // (notas_confirmadas, aulas lecionadas e chamadas). Ano sem
    // consolidação volta sem disciplinas, sem inventar nota.
    const { data: obsEnc } = await admin.from("encerramento_observacoes")
      .select("aluno_id,ano_letivo,texto,criado_em").eq("escola_id", escolaId)
      .in("aluno_id", alunoIds).order("criado_em", { ascending: true });
    const observacaoPor = new Map<string, string>();
    for (const o of obsEnc ?? []) {
      const limpo = texto(o.texto).replace(/\[[^\]]*\][^\n]*/g, "").trim();
      if (limpo) observacaoPor.set(`${o.aluno_id}|${o.ano_letivo}`,
        [observacaoPor.get(`${o.aluno_id}|${o.ano_letivo}`), limpo].filter(Boolean).join(" "));
    }
    const tdPorTurma = new Map<string, any[]>();
    const tdInfo = new Map<string, any>();
    if (turmaIds.length) {
      const { data: tds } = await admin.from("turma_disciplinas")
        .select("id,turma_id,disciplina_id,componente_id").in("turma_id", turmaIds);
      const discIds = [...new Set((tds ?? []).map((t: any) => texto(t.disciplina_id)).filter(uuid))];
      const nomeDisc = new Map<string, string>();
      if (discIds.length) {
        const { data: discs } = await admin.from("disciplinas").select("id,nome").in("id", discIds);
        for (const d of discs ?? []) nomeDisc.set(String(d.id), texto(d.nome));
      }
      const compIds = [...new Set((tds ?? []).map((t: any) => texto(t.componente_id)).filter(uuid))];
      const nomeComp = new Map<string, string>();
      if (compIds.length) {
        const { data: comps } = await admin.from("componentes_curriculares")
          .select("id,disciplina_nome").in("id", compIds);
        for (const c of comps ?? []) nomeComp.set(String(c.id), texto(c.disciplina_nome));
      }
      for (const td of tds ?? []) {
        const nome = nomeDisc.get(texto(td.disciplina_id)) ||
          nomeComp.get(texto(td.componente_id)) || "";
        if (!nome) continue;
        const info = { id: String(td.id), turmaId: texto(td.turma_id), nome };
        tdInfo.set(info.id, info);
        tdPorTurma.set(info.turmaId, [...(tdPorTurma.get(info.turmaId) ?? []), info]);
      }
    }
    const tdIds = [...tdInfo.keys()];
    const notasPor = new Map<string, any>();
    const divisaoIdsSet = new Set<string>();
    if (tdIds.length) {
      for (let i = 0; i < tdIds.length; i += 200) {
        const { data: notas } = await admin.from("notas_confirmadas")
          .select("aluno_id,turma_disciplina_id,divisao_id,trimestre,nota_final")
          .in("turma_disciplina_id", tdIds.slice(i, i + 200)).in("aluno_id", alunoIds);
        for (const n of notas ?? []) {
          if (uuid(n.divisao_id)) divisaoIdsSet.add(texto(n.divisao_id));
          notasPor.set(`${n.aluno_id}|${n.turma_disciplina_id}|${texto(n.divisao_id) || `t${n.trimestre}`}`, n);
        }
      }
    }
    const aulasHist: any[] = [];
    if (tdIds.length) {
      for (let i = 0; i < tdIds.length; i += 200) {
        for (let de = 0; ; de += 1000) {
          const { data: aulas } = await admin.from("aulas")
            .select("id,turma_disciplina_id,data,divisao_id")
            .in("turma_disciplina_id", tdIds.slice(i, i + 200))
            .eq("status", "lecionada").order("id").range(de, de + 999);
          aulasHist.push(...(aulas ?? []));
          if (!aulas || aulas.length < 1000) break;
        }
      }
    }
    for (const a of aulasHist) if (uuid(a.divisao_id)) divisaoIdsSet.add(texto(a.divisao_id));
    const divisaoInfo = new Map<string, any>();
    if (divisaoIdsSet.size) {
      const { data: divs } = await admin.from("divisoes")
        .select("id,nome,ordem,recuperacao_final").in("id", [...divisaoIdsSet]);
      for (const d of divs ?? []) divisaoInfo.set(String(d.id), d);
    }
    const faltasPor = new Map<string, number>();
    const aulaPorId = new Map(aulasHist.map((a: any) => [String(a.id), a]));
    const aulaIdsHist = [...aulaPorId.keys()];
    for (let i = 0; i < aulaIdsHist.length; i += 200) {
      const { data: chamadas } = await admin.from("chamadas")
        .select("aula_id,aluno_id,presente,falta_abonada")
        .in("aula_id", aulaIdsHist.slice(i, i + 200)).in("aluno_id", alunoIds);
      for (const c of chamadas ?? []) {
        if (c.presente !== false || c.falta_abonada === true) continue;
        const aula = aulaPorId.get(String(c.aula_id));
        if (!aula) continue;
        const chave = `${c.aluno_id}|${aula.turma_disciplina_id}`;
        faltasPor.set(chave, (faltasPor.get(chave) ?? 0) + 1);
      }
    }
    const minutosTurma = async (turma: any): Promise<number> => {
      const minutosHora = (v: unknown) => {
        const m = texto(v).match(/^(\d{1,2}):(\d{2})/);
        return m ? Number(m[1]) * 60 + Number(m[2]) : null;
      };
      let minutosSemana = Number(turma?.carga_horaria_semanal_minutos) || 0;
      if (!minutosSemana && Array.isArray(turma?.horarios_funcionamento)) {
        for (const h of turma.horarios_funcionamento) {
          const ini = minutosHora(h?.inicio); const fim = minutosHora(h?.fim);
          if (ini === null || fim === null || fim <= ini) continue;
          const iIni = minutosHora(h?.intervaloInicio); const iFim = minutosHora(h?.intervaloFim);
          minutosSemana += (fim - ini) - (iIni !== null && iFim !== null && iFim > iIni ? iFim - iIni : 0);
        }
      }
      if (!minutosSemana) {
        const ini = minutosHora(turma?.hora_inicial); const fim = minutosHora(turma?.hora_final);
        const dias = Array.isArray(turma?.dias_semana) ? turma.dias_semana.length : 0;
        if (ini !== null && fim !== null && fim > ini && dias) minutosSemana = (fim - ini) * dias;
      }
      let aulasSemanais = 0;
      if (uuid(turma?.programa_curricular_id)) {
        const { data: comps } = await admin.from("componentes_curriculares")
          .select("disciplina_id,disciplina_nome,carga_horaria_semanal")
          .eq("matriz_id", turma.programa_curricular_id);
        const por = new Map<string, number>();
        for (const c of comps ?? []) {
          const chave = texto(c.disciplina_id) || texto(c.disciplina_nome).toLocaleUpperCase("pt-BR");
          por.set(chave, Math.max(por.get(chave) ?? 0, Number(c.carga_horaria_semanal) || 0));
        }
        aulasSemanais = [...por.values()].reduce((a, b) => a + b, 0);
      }
      if (minutosSemana > 0 && aulasSemanais > 0) {
        const calc = Math.round(minutosSemana / aulasSemanais);
        if (calc >= 20 && calc <= 120) return calc;
      }
      return 0;
    };
    const minutosPorTurma = new Map<string, number>();
    for (const [tid, turma] of turmas) minutosPorTurma.set(tid, await minutosTurma(turma));
    const { data: paramDivs } = divisaoIdsSet.size
      ? await admin.from("parametro_divisoes").select("divisao_id,valor_divisao")
        .in("divisao_id", [...divisaoIdsSet]) : { data: [] as any[] };
    const valorDivisao = new Map<string, number>();
    for (const pd of paramDivs ?? []) {
      const v = Number(pd.valor_divisao) || 0;
      if (v > (valorDivisao.get(texto(pd.divisao_id)) ?? 0)) valorDivisao.set(texto(pd.divisao_id), v);
    }
    const { data: configs } = await admin.from("configuracoes_rede")
      .select("ano_letivo,media_minima,frequencia_minima");
    const configAno = new Map<number, any>();
    for (const c of configs ?? []) configAno.set(Number(c.ano_letivo), c);

    // Carga horária anual vem dos componentes do Programa
    // Curricular (matriz) da turma: aulas anuais e carga anual
    // HH:MM cadastradas, não das aulas dadas.
    const componentesPorTurma = new Map<string, Map<string, any>>();
    const aulasDiaPorTurma = new Map<string, number>();
    for (const [tid, turma] of turmas) {
      const mapa = new Map<string, any>();
      let semanal = 0;
      if (texto(turma.programa_curricular_id)) {
        const { data: comps } = await admin.from("componentes_curriculares")
          .select("disciplina_nome,carga_horaria_semanal,aulas_anuais,carga_horaria_anual")
          .eq("matriz_id", texto(turma.programa_curricular_id));
        for (const c of comps ?? []) {
          const chave = texto(c.disciplina_nome).toLocaleUpperCase("pt-BR");
          const cargaTexto = texto(c.carga_horaria_anual);
          const mCarga = cargaTexto.match(/^(\d+):(\d{2})(?::(\d{2}))?$/);
          const cargaMinutos = mCarga
            ? Number(mCarga[1]) * 60 + Number(mCarga[2]) + Math.round((Number(mCarga[3]) || 0) / 60)
            : Number(cargaTexto) > 0 ? Math.round(Number(cargaTexto) * 60) : null;
          const atual = mapa.get(chave);
          const linha = {
            semanal: Number(c.carga_horaria_semanal) || 0,
            aulasAnuais: Number(c.aulas_anuais) || 0, cargaMinutos,
          };
          if (!atual || linha.aulasAnuais > atual.aulasAnuais) mapa.set(chave, linha);
        }
        semanal = [...mapa.values()].reduce((a, c) => a + c.semanal, 0);
      }
      componentesPorTurma.set(tid, mapa);
      const diasSemana = Array.isArray(turma.dias_semana) && turma.dias_semana.length
        ? turma.dias_semana.length
        : Array.isArray(turma.horarios_funcionamento) && turma.horarios_funcionamento.length
        ? turma.horarios_funcionamento.length : 5;
      if (semanal > 0 && diasSemana > 0) aulasDiaPorTurma.set(tid, semanal / diasSemana);
    }
    const { data: anosLancados } = await admin.from("historico_escolar_anos")
      .select("*").eq("escola_id", escolaId).in("aluno_id", alunoIds)
      .order("ano_administrativo", { ascending: true });
    const anosMatriculaDe = (alunoId: string) => (mats ?? [])
      .filter((m: any) => m.aluno_id === alunoId).map((m: any) => {
        const turma = turmas.get(texto(m.turma_id)) ?? {};
        const tds = tdPorTurma.get(texto(m.turma_id)) ?? [];
        const minutos = minutosPorTurma.get(texto(m.turma_id)) ?? 0;
        const divIds = [...new Set([
          ...aulasHist.filter((a: any) => tds.some((t: any) => t.id === String(a.turma_disciplina_id)))
            .map((a: any) => texto(a.divisao_id)),
          ...[...notasPor.values()].filter((n: any) => String(n.aluno_id) === alunoId &&
            tds.some((t: any) => t.id === String(n.turma_disciplina_id))).map((n: any) => texto(n.divisao_id)),
        ].filter(uuid))].sort((a, b) =>
          (Number(divisaoInfo.get(a)?.ordem) || 99) - (Number(divisaoInfo.get(b)?.ordem) || 99));
        const periodos = divIds.map((id) => ({
          id, nome: texto(divisaoInfo.get(id)?.nome) || "Período",
          recuperacaoFinal: Boolean(divisaoInfo.get(id)?.recuperacao_final),
        }));
        const porNome = new Map<string, any>();
        for (const td of tds) {
          const chave = td.nome.toLocaleUpperCase("pt-BR");
          const aulasTd = aulasHist.filter((a: any) => String(a.turma_disciplina_id) === td.id &&
            !divisaoInfo.get(texto(a.divisao_id))?.recuperacao_final);
          const notas = periodos.map((per) => {
            const n = notasPor.get(`${alunoId}|${td.id}|${per.id}`);
            return n?.nota_final === null || n?.nota_final === undefined ? null : Number(n.nota_final);
          });
          const regulares = notas.filter((_, i) => !periodos[i].recuperacaoFinal);
          const soma = regulares.length && regulares.every((v) => v !== null)
            ? regulares.reduce((a: number, b: any) => a + b, 0) : null;
          const rec = notas.find((_, i) => periodos[i].recuperacaoFinal) ?? null;
          const candidatos = [soma, rec].filter((v) => v !== null) as number[];
          const componente = componentesPorTurma.get(texto(m.turma_id))
            ?.get(td.nome.toLocaleUpperCase("pt-BR"));
          const linha = {
            disciplina: td.nome, notas,
            total: candidatos.length ? Math.round(Math.max(...candidatos) * 100) / 100 : null,
            cargaAulas: componente?.aulasAnuais || aulasTd.length,
            cargaMinutos: componente?.cargaMinutos
              || (minutos && aulasTd.length ? aulasTd.length * minutos : null),
            faltas: faltasPor.get(`${alunoId}|${td.id}`) ?? (aulasTd.length ? 0 : null),
            faltasMinutos: minutos ? (faltasPor.get(`${alunoId}|${td.id}`) ?? 0) * minutos : null,
            lancadas: notas.filter((v) => v !== null).length,
          };
          const atual = porNome.get(chave);
          if (!atual || linha.lancadas > atual.lancadas) porNome.set(chave, linha);
        }
        const disciplinas = [...porNome.values()]
          .sort((a, b) => a.disciplina.localeCompare(b.disciplina, "pt-BR"));
        // Dias letivos = total de aulas do ano dividido pelas
        // aulas ao dia (carga semanal da matriz / dias da semana).
        const totalAulasAno = disciplinas.reduce((soma: number, d: any) =>
          soma + (Number(d.cargaAulas) || 0), 0);
        const aulasPorDia = aulasDiaPorTurma.get(texto(m.turma_id)) ?? 0;
        const diasLetivos = totalAulasAno && aulasPorDia
          ? Math.round(totalAulasAno / aulasPorDia) : 0;
        const config = configAno.get(Number(m.ano_letivo));
        const somaValores = periodos.filter((per) => !per.recuperacaoFinal)
          .reduce((soma, per) => soma + (valorDivisao.get(per.id) ?? 0), 0);
        return {
          anoLetivo: Number(m.ano_letivo) || 0,
          tipoEnsino: texto(m.tipo_ensino) || texto(turma.tipo_ensino) || "Regular",
          etapaAgregada: texto(m.etapa_agregada) || texto(turma.etapa_agregada) || texto(turma.nivel),
          etapaEnsino: texto(m.etapa_ensino) || texto(m.ano_serie) || texto(m.serie) ||
            texto(turma.ano_serie) || texto(turma.etapa_ensino_inep) || texto(turma.etapa_ensino),
          turma: texto(turma.sigla) || texto(turma.nome), turno: texto(m.turno) || texto(turma.turno),
          situacao: texto(m.situacao),
          resultado: resultadoPor.get(`${alunoId}|${m.ano_letivo}`) ?? "",
          escola: texto(escolaDaMatricula(m)?.nome), municipioUf: municipioUfDe(m),
          observacao: observacaoPor.get(`${alunoId}|${m.ano_letivo}`) ?? "",
          periodos: periodos.map((per) => ({
            nome: per.nome, recuperacaoFinal: per.recuperacaoFinal,
            valor: valorDivisao.get(per.id) ?? null,
          })),
          disciplinas, diasLetivos, totalAulas: totalAulasAno, aulasPorDia,
          minimoPromocao: Number(config?.media_minima) > 0
            ? Number(config.media_minima)
            : somaValores > 0 ? Math.round(somaValores * 0.6 * 100) / 100 : null,
          frequenciaMinima: Number(config?.frequencia_minima) > 0
            ? Number(config.frequencia_minima) : 75,
          pendente: false, anoAdministrativo: null, organizacao: "",
          totalCargaMinutos: disciplinas.some((d: any) => d.cargaMinutos)
            ? disciplinas.reduce((s: number, d: any) => s + (d.cargaMinutos ?? 0), 0) : null,
          totalFaltasMinutos: disciplinas.some((d: any) => d.faltasMinutos)
            ? disciplinas.reduce((s: number, d: any) => s + (d.faltasMinutos ?? 0), 0) : null,
        };
      });

    // Todos os anos/etapas do 1º ao atual: ano com matrícula ou
    // lançamento entra com os dados; etapa sem dados entra como
    // pendência, para lançar avaliações/frequência na tela Emitir.
    const numeroEtapa = (v: unknown) => {
      const m = texto(v).match(/(\d{1,2})/); return m ? Number(m[1]) : 0;
    };
    const rotuloEtapa = (agregada: string, n: number) =>
      /médio|medio/i.test(agregada) ? `${n}ª série` : `${n}º ano`;
    const anosDetalheDe = (alunoId: string) => {
      const daMatricula = anosMatriculaDe(alunoId);
      const lancados = (anosLancados ?? [])
        .filter((a: any) => String(a.aluno_id) === alunoId).map((a: any) => {
          const periodosSalvos = Array.isArray(a.periodos) ? a.periodos : [];
          const valores: number[] = periodosSalvos.length
            ? periodosSalvos.map((per: any) => Number(per?.valor) || 0)
            : Array.isArray(a.valores_periodos)
            ? a.valores_periodos.map((v: unknown) => Number(v) || 0) : [];
          const nomePeriodo = (i: number) => a.organizacao === "Bimestral" ? `${i + 1}º Bimestre`
            : a.organizacao === "Semestral" ? `${i + 1}º Semestre`
            : a.organizacao === "Anual" ? "Anual" : `${i + 1}º Trimestre`;
          const disciplinas = (Array.isArray(a.disciplinas) ? a.disciplinas : []).map((d: any) => {
            const notas = (Array.isArray(d.notas) ? d.notas : [])
              .map((v: unknown) => v === null || v === undefined ? null : Number(v));
            const soma = notas.length && notas.every((v: any) => v !== null)
              ? notas.reduce((x: number, y: any) => x + y, 0) : null;
            return {
              disciplina: texto(d.disciplina), notas,
              total: soma === null ? null : Math.round(soma * 100) / 100,
              cargaAulas: Number(d.cargaAulas) || 0,
              cargaMinutos: Number(d.cargaMinutos) > 0 ? Number(d.cargaMinutos) : null,
              faltas: d.faltas === null || d.faltas === undefined ? null : Number(d.faltas),
              // 1 falta = 00:50.
              faltasMinutos: d.faltas === null || d.faltas === undefined
                ? null : Number(d.faltas) * 50,
            };
          });
          const totalAulas = Number(a.total_aulas) ||
            disciplinas.reduce((x: number, d: any) => x + d.cargaAulas, 0);
          const aulasPorDia = Number(a.aulas_por_dia) || 0;
          return {
            anoLetivo: Number(a.ano_administrativo) || 0,
            anoAdministrativo: Number(a.ano_administrativo) || null,
            organizacao: texto(a.organizacao),
            tipoEnsino: texto(a.tipo_ensino) || "Regular",
            etapaAgregada: texto(a.etapa_agregada), etapaEnsino: texto(a.etapa_ensino),
            turma: "", turno: texto(a.turno), situacao: texto(a.situacao_final),
            resultado: texto(a.situacao_final), escola: texto(a.escola_nome),
            municipioUf: [texto(a.municipio), texto(a.uf)].filter(Boolean).join(" - "),
            observacao: texto(a.observacao),
            periodos: valores.map((valor, i) => ({
              nome: texto(periodosSalvos[i]?.nome) || nomePeriodo(i),
              recuperacaoFinal: false, valor,
              media: Number(periodosSalvos[i]?.media) || null,
            })),
            disciplinas,
            diasLetivos: Number(a.dias_letivos) ||
              (totalAulas && aulasPorDia ? Math.round(totalAulas / aulasPorDia) : 0),
            totalAulas, aulasPorDia,
            minimoPromocao: Number(a.minimo_promocao) > 0 ? Number(a.minimo_promocao)
              : valores.length ? Math.round(valores.reduce((x, y) => x + y, 0) * 0.6 * 100) / 100 : null,
            frequenciaMinima: Number(a.frequencia_minima) || 75,
            totalCargaMinutos: disciplinas.some((d: any) => d.cargaMinutos)
              ? disciplinas.reduce((x: number, d: any) => x + (d.cargaMinutos ?? 0), 0) : null,
            totalFaltasMinutos: disciplinas.some((d: any) => d.faltasMinutos)
              ? disciplinas.reduce((x: number, d: any) => x + (d.faltasMinutos ?? 0), 0) : null,
            pendente: false,
          };
        });
      const todos = [...lancados, ...daMatricula];
      const atual = [...daMatricula].sort((a: any, b: any) =>
        b.anoLetivo - a.anoLetivo)[0] ?? [...lancados].sort((a: any, b: any) =>
        b.anoLetivo - a.anoLetivo)[0];
      if (!atual) return todos;
      const agregadaAtual = texto(atual.etapaAgregada) || "Ensino Fundamental";
      const numeroAtual = numeroEtapa(atual.etapaEnsino);
      if (!numeroAtual) return todos.sort((a: any, b: any) => a.anoLetivo - b.anoLetivo);
      const presentes = new Set(todos
        .filter((a: any) => texto(a.etapaAgregada).toLocaleLowerCase("pt-BR") ===
          agregadaAtual.toLocaleLowerCase("pt-BR"))
        .map((a: any) => numeroEtapa(a.etapaEnsino)));
      const pendentes = [];
      for (let n = 1; n <= numeroAtual; n++) {
        if (presentes.has(n)) continue;
        pendentes.push({
          anoLetivo: 0, anoAdministrativo: null, organizacao: "",
          tipoEnsino: texto(atual.tipoEnsino) || "Regular",
          etapaAgregada: agregadaAtual, etapaEnsino: rotuloEtapa(agregadaAtual, n),
          turma: "", turno: "", situacao: "Pendente de lançamento", resultado: "",
          escola: "", municipioUf: "", observacao: "Registro pendente de lançamento.",
          periodos: [], disciplinas: [], diasLetivos: 0, totalAulas: 0, aulasPorDia: 0,
          minimoPromocao: null, frequenciaMinima: 75,
          totalCargaMinutos: null, totalFaltasMinutos: null, pendente: true,
        });
      }
      const ordem = (a: any) => a.pendente ? numeroEtapa(a.etapaEnsino) - 100
        : a.anoLetivo;
      return [...pendentes, ...todos].sort((a: any, b: any) =>
        (numeroEtapa(a.etapaEnsino) || 99) - (numeroEtapa(b.etapaEnsino) || 99) ||
        ordem(a) - ordem(b));
    };
    // Minutos por aula para a carga horária em HH:MM: carga semanal
    // da turma (horário de funcionamento sem intervalo) dividida
    // pelas aulas semanais do Programa Curricular. Sem cadastro,
    // volta 0 e a tela mostra observação, sem inventar duração.
    let minutosPorAula = 0;
    const turmaIdHist = texto(body.turmaId);
    if (uuid(turmaIdHist)) {
      const { data: turmaHist } = await admin.from("turmas")
        .select("carga_horaria_semanal_minutos,horarios_funcionamento,hora_inicial,hora_final,dias_semana,programa_curricular_id")
        .eq("id", turmaIdHist).eq("escola_id", escolaId).maybeSingle();
      if (turmaHist) {
        const minutosHora = (v: unknown) => {
          const m = texto(v).match(/^(\d{1,2}):(\d{2})/);
          return m ? Number(m[1]) * 60 + Number(m[2]) : null;
        };
        let minutosSemana = Number(turmaHist.carga_horaria_semanal_minutos) || 0;
        if (!minutosSemana && Array.isArray(turmaHist.horarios_funcionamento)) {
          for (const h of turmaHist.horarios_funcionamento) {
            const ini = minutosHora(h?.inicio); const fim = minutosHora(h?.fim);
            if (ini === null || fim === null || fim <= ini) continue;
            const iIni = minutosHora(h?.intervaloInicio);
            const iFim = minutosHora(h?.intervaloFim);
            minutosSemana += (fim - ini) -
              (iIni !== null && iFim !== null && iFim > iIni ? iFim - iIni : 0);
          }
        }
        if (!minutosSemana) {
          const ini = minutosHora(turmaHist.hora_inicial);
          const fim = minutosHora(turmaHist.hora_final);
          const dias = Array.isArray(turmaHist.dias_semana) ? turmaHist.dias_semana.length : 0;
          if (ini !== null && fim !== null && fim > ini && dias) minutosSemana = (fim - ini) * dias;
        }
        let aulasSemanais = 0;
        if (uuid(turmaHist.programa_curricular_id)) {
          const { data: comps } = await admin.from("componentes_curriculares")
            .select("disciplina_id,disciplina_nome,carga_horaria_semanal")
            .eq("matriz_id", turmaHist.programa_curricular_id);
          const porComponente = new Map<string, number>();
          for (const c of comps ?? []) {
            const chave = texto(c.disciplina_id) ||
              texto(c.disciplina_nome).toLocaleUpperCase("pt-BR");
            const carga = Number(c.carga_horaria_semanal) || 0;
            if (!porComponente.has(chave) || porComponente.get(chave) !== carga) {
              porComponente.set(chave, (porComponente.get(chave) ?? 0) + carga);
            }
          }
          aulasSemanais = [...porComponente.values()].reduce((a, b) => a + b, 0);
        }
        if (minutosSemana > 0 && aulasSemanais > 0) {
          const calculado = Math.round(minutosSemana / aulasSemanais);
          if (calculado >= 20 && calculado <= 120) minutosPorAula = calculado;
        }
      }
    }
    return json({
      secretario,
      minutosPorAula,
      alunos: (alunos ?? []).map((a: any) => ({
        id: String(a.id),
        cpf: texto(a.cpf),
        naturalidade: [texto(a.municipio_nascimento ?? a.naturalidade_cidade ?? a.naturalidade),
          texto(a.uf_nascimento ?? a.naturalidade_uf)].filter(Boolean).join(" - "),
        nacionalidade: texto(a.nacionalidade),
        tipoEnsino: texto(a.tipo_ensino) || "Regular",
        trajetoria: (mats ?? []).filter((m: any) => m.aluno_id === a.id).map((m: any) => {
          const turma = turmas.get(texto(m.turma_id)) ?? {};
          return {
            etapaEnsino: texto(m.etapa_ensino) || texto(m.ano_serie) || texto(m.serie) ||
              texto(turma.ano_serie) || texto(turma.etapa_ensino_inep) || texto(turma.etapa_ensino),
            anoLetivo: Number(m.ano_letivo) || 0,
            turma: texto(turma.sigla) || texto(turma.nome),
            turmaNome: texto(turma.nome),
            turno: texto(m.turno) || texto(turma.turno),
            situacao: texto(m.situacao),
            resultado: resultadoPor.get(`${a.id}|${m.ano_letivo}`) ?? "",
            escola: texto(escolaDaMatricula(m)?.nome),
            municipioUf: municipioUfDe(m),
            tipoEnsino: texto(m.tipo_ensino) || texto(turma.tipo_ensino) || "Regular",
            etapaAgregada: texto(m.etapa_agregada) || texto(turma.etapa_agregada) || texto(turma.nivel),
            observacao: observacaoPor.get(`${a.id}|${m.ano_letivo}`) ?? "",
          };
        }),
        anosDetalhe: anosDetalheDe(String(a.id)),
      })),
    });
  }

  // Dados Gerais: dados pessoais da ficha, matrículas de todos os
  // anos nesta escola e dados da turma do ano letivo. Só campos da
  // ficha do aluno, nada inventado; vazio volta vazio e a tela
  // mostra "Não informado".
  if (acao === "dados_gerais") {
    const alunoIds = Array.isArray(body.alunoIds)
      ? body.alunoIds.map(texto).filter(uuid).slice(0, 500) : [];
    const turmaId = texto(body.turmaId);
    if (!alunoIds.length || !uuid(turmaId)) {
      return json({ erro: "Aluno ou turma não informado." }, 400);
    }
    const { data: turma, error: erroTurma } = await admin.from("turmas")
      .select("*").eq("id", turmaId).eq("escola_id", escolaId).maybeSingle();
    if (erroTurma) return json({ erro: "Erro ao carregar a turma." }, 500);
    if (!turma) return json({ erro: "Turma não encontrada nesta escola." }, 404);
    const { data: alunos, error: erroAlunos } = await admin.from("alunos")
      .select("*").eq("escola_id", escolaId).in("id", alunoIds);
    if (erroAlunos) return json({ erro: "Erro ao carregar os dados pessoais." }, 500);
    if ((alunos ?? []).length !== alunoIds.length) {
      return json({ erro: "Aluno não encontrado nesta escola." }, 404);
    }
    const { data: mats, error: erroMats } = await admin.from("matriculas")
      .select("*").eq("escola_id", escolaId).in("aluno_id", alunoIds)
      .order("ano_letivo", { ascending: true });
    if (erroMats) return json({ erro: "Erro ao carregar as matrículas." }, 500);
    const turmaIds = [...new Set((mats ?? []).map((m: any) => texto(m.turma_id)).filter(uuid))];
    const turmas = new Map<string, any>();
    if (turmaIds.length) {
      const { data: linhas } = await admin.from("turmas").select("id,nome,sigla").in("id", turmaIds);
      for (const t of linhas ?? []) turmas.set(String(t.id), t);
    }
    const { data: encs } = await admin.from("encerramentos_ano_letivo")
      .select("aluno_id,ano_letivo,situacao_final,resultado_final_alterado")
      .eq("escola_id", escolaId).in("aluno_id", alunoIds);
    const resultadoPor = new Map<string, string>();
    for (const e of encs ?? []) {
      const alterado = texto(e.resultado_final_alterado);
      resultadoPor.set(`${e.aluno_id}|${e.ano_letivo}`,
        /aprovado/i.test(alterado) ? "Aprovado"
        : /reprovado/i.test(alterado) ? "Reprovado" : texto(e.situacao_final));
    }
    const dias = Array.isArray(turma.dias_semana)
      ? turma.dias_semana.map(texto).filter(Boolean).join(", ")
      : texto(turma.dias_semana);
    const horario = [texto(turma.hora_inicial).slice(0, 5), texto(turma.hora_final).slice(0, 5)]
      .filter(Boolean).join(" às ");
    const minutos = Number(turma.carga_horaria_semanal_minutos) || 0;
    const cargaSemanal = minutos
      ? `${Math.floor(minutos / 60)}h${minutos % 60 ? ` ${minutos % 60}min` : ""}` : "";
    return json({
      turmaDetalhes: {
        codigo: texto(turma.codigo),
        tipoTurma: texto(turma.tipo_turma_inep) || texto(turma.tipo_turma),
        mediacao: texto(turma.mediacao_didatico_pedagogica) || texto(turma.mediacao),
        diasSemana: dias,
        horario,
        cargaSemanal,
        numeroMaximo: texto(turma.numero_maximo_alunos ?? turma.limite_vagas),
        localFuncionamento: texto(turma.local_funcionamento_diferenciado),
        coordenador: texto(turma.coordenador_nome),
      },
      alunos: (alunos ?? []).map((a: any) => ({
        id: String(a.id),
        cpf: texto(a.cpf),
        codigoInep: texto(a.codigo_inep),
        sexo: texto(a.sexo),
        corRaca: texto(a.cor_raca),
        nacionalidade: texto(a.nacionalidade),
        paisOrigem: texto(a.pais_origem),
        naturalidade: [texto(a.municipio_nascimento ?? a.naturalidade),
          texto(a.uf_nascimento ?? a.uf_naturalidade)].filter(Boolean).join(" - "),
        endereco: texto(a.endereco),
        telefone: texto(a.telefone),
        emailResponsavel: texto(a.email_responsavel),
        escolaAnterior: texto(a.escola_anterior),
        transporteEscolar: texto(a.transporte_escolar) || texto(a.opcao_transporte),
        beneficios: typeof a.recebe_beneficios_programas_sociais === "boolean"
          ? a.recebe_beneficios_programas_sociais : null,
        necessidadeEspecial: [texto(a.necessidade_especial_opcao),
          texto(a.observacoes_necessidades)].filter(Boolean).join(" - "),
        matriculas: (mats ?? []).filter((m: any) => m.aluno_id === a.id).map((m: any) => {
          const t = turmas.get(texto(m.turma_id)) ?? {};
          return {
            anoLetivo: Number(m.ano_letivo) || 0,
            situacao: texto(m.situacao),
            tipoMatricula: texto(m.tipo_matricula),
            dataMatricula: texto(m.data_matricula),
            dataEncerramento: texto(m.data_encerramento),
            motivoEncerramento: texto(m.motivo_encerramento),
            tipoEnsino: texto(m.tipo_ensino),
            etapaAgregada: texto(m.etapa_agregada),
            etapaEnsino: texto(m.etapa_ensino) || texto(m.serie),
            turno: texto(m.turno),
            turma: texto(t.sigla) || texto(t.nome),
            turmaNome: texto(t.nome),
            escolaOrigem: texto(m.escola_origem),
            resultado: resultadoPor.get(`${a.id}|${m.ano_letivo}`) ?? "",
          };
        }),
      })),
    });
  }


  // Dias de frequência: aulas lecionadas da turma e chamadas reais.
  // Dia com presença = data com ao menos uma presença do aluno;
  // dia com falta = data com ao menos uma falta não abonada.
  if (acao === "dados_frequencia") {
    const alunoIds = Array.isArray(body.alunoIds)
      ? body.alunoIds.map(texto).filter(uuid).slice(0, 500) : [];
    const turmaId = texto(body.turmaId);
    if (!alunoIds.length || !uuid(turmaId)) {
      return json({ erro: "Aluno ou turma não informado." }, 400);
    }
    const { data: turma } = await admin.from("turmas").select("id")
      .eq("id", turmaId).eq("escola_id", escolaId).maybeSingle();
    if (!turma) return json({ erro: "Turma não encontrada nesta escola." }, 404);
    const aulas: any[] = [];
    for (let de = 0; ; de += 1000) {
      const { data, error } = await admin.from("aulas")
        .select("id,data,divisao_id").eq("turma_id", turmaId)
        .eq("status", "lecionada").order("id").range(de, de + 999);
      if (error) return json({ erro: "Erro ao carregar as aulas dadas." }, 500);
      aulas.push(...(data ?? []));
      if (!data || data.length < 1000) break;
    }
    const divisaoIds = [...new Set(aulas.map((a) => texto(a.divisao_id)).filter(uuid))];
    const nomeDivisao = new Map<string, string>();
    if (divisaoIds.length) {
      const { data: divs } = await admin.from("divisoes")
        .select("id,nome,recuperacao_final").in("id", divisaoIds);
      for (const dv of divs ?? []) {
        if (!dv.recuperacao_final) nomeDivisao.set(String(dv.id), texto(dv.nome));
      }
    }
    const aulasValidas = aulas.filter((a) =>
      texto(a.data) && (!texto(a.divisao_id) || nomeDivisao.has(texto(a.divisao_id))));
    const aulaPor = new Map(aulasValidas.map((a) => [String(a.id), a]));
    const chamadas: any[] = [];
    const aulaIds = aulasValidas.map((a) => String(a.id));
    for (let i = 0; i < aulaIds.length; i += 200) {
      const { data, error } = await admin.from("chamadas")
        .select("aula_id,aluno_id,presente,falta_abonada")
        .in("aula_id", aulaIds.slice(i, i + 200)).in("aluno_id", alunoIds);
      if (error) return json({ erro: "Erro ao carregar as chamadas." }, 500);
      chamadas.push(...(data ?? []));
    }
    const dataDe = (a: any) => texto(a?.data).slice(0, 10);
    const diasLetivos = new Set(aulasValidas.map(dataDe).filter(Boolean));
    const periodos = [...new Set(aulasValidas.map((a) =>
      nomeDivisao.get(texto(a.divisao_id)) ?? "").filter(Boolean))];
    return json({
      alunos: alunoIds.map((alunoId) => {
        const minhas = chamadas.filter((c) => String(c.aluno_id) === alunoId);
        const presenca = new Set<string>(); const falta = new Set<string>();
        for (const c of minhas) {
          const dia = dataDe(aulaPor.get(String(c.aula_id)));
          if (!dia) continue;
          if (c.presente === true) presenca.add(dia);
          else if (c.presente === false && c.falta_abonada !== true) falta.add(dia);
        }
        return {
          id: alunoId,
          diasLetivos: diasLetivos.size,
          diasPresenca: presenca.size,
          diasFalta: falta.size,
          diasPorPeriodo: periodos.map((periodo) => {
            const doPeriodo = aulasValidas.filter((a) =>
              nomeDivisao.get(texto(a.divisao_id)) === periodo);
            const idsPeriodo = new Set(doPeriodo.map((a) => String(a.id)));
            const p = new Set<string>(); const f = new Set<string>();
            for (const c of minhas) {
              if (!idsPeriodo.has(String(c.aula_id))) continue;
              const dia = dataDe(aulaPor.get(String(c.aula_id)));
              if (!dia) continue;
              if (c.presente === true) p.add(dia);
              else if (c.presente === false && c.falta_abonada !== true) f.add(dia);
            }
            return {
              periodo,
              diasLetivos: new Set(doPeriodo.map(dataDe).filter(Boolean)).size,
              diasPresenca: p.size, diasFalta: f.size,
            };
          }),
        };
      }),
    });
  }

  // Registra a emissão e gera o código de autenticidade de cada
  // documento. Um registro por aluno/documento; o histórico da
  // tela continua mostrando só documento, data e horário.
  if (acao === "registrar_emissao") {
    const anoLetivo = Number(body.anoLetivo) || 0;
    if (!Number.isInteger(anoLetivo) || anoLetivo < 2000 || anoLetivo > 2100) {
      return json({ erro: "Ano letivo não informado na emissão." }, 400);
    }
    const itens = Array.isArray(body.itens) ? body.itens.slice(0, 500) : [];
    if (!itens.length) return json({ erro: "Nenhum aluno informado para emitir." }, 400);
    if (itens.some((i: any) => texto(i?.documento) === DOCUMENTO_HISTORICO_ESCOLAR) &&
        itens.length !== 1) {
      return json({ erro: "Histórico Escolar é um documento por emissão, um aluno só." }, 400);
    }
    for (const item of itens) {
      const documentoItem = texto(item?.documento) || texto(body.documento);
      const situacoesValidas = documentoItem === DOCUMENTO_BOLETIM || documentoItem === DOCUMENTO_HISTORICO || documentoItem === DOCUMENTO_HISTORICO_ESCOLAR ||
          documentoItem === DOCUMENTO_DADOS_GERAIS || documentoItem === DOCUMENTO_FREQUENCIA
        ? SITUACOES_BOLETIM
        : documentoItem === DOCUMENTO_CERTIFICADO
        ? ["Concluinte"]
        : documentoItem === DOCUMENTO_TRANSFERENCIA
        ? SITUACOES_TRANSFERENCIA
        : documentoItem === DOCUMENTO_UNIFICADO
        ? SITUACOES
        : null;
      if (!situacoesValidas) {
        return json({ erro: "Documento não reconhecido." }, 400);
      }
      if (!uuid(item?.alunoId) || !situacoesValidas.includes(texto(item?.situacao))) {
        return json({ erro: "Aluno ou situação não reconhecido na emissão." }, 400);
      }
      item.documento = documentoItem;
    }
    const alunoIds = [...new Set(itens.map((i: any) => texto(i.alunoId)))];
    const { data: alunos, error: erroAlunos } = await admin
      .from("alunos").select("id")
      .eq("escola_id", escolaId).in("id", alunoIds);
    if (erroAlunos) return json({ erro: "Erro ao conferir os alunos da emissão." }, 500);
    if ((alunos ?? []).length !== alunoIds.length) {
      return json({ erro: "Aluno não encontrado nesta escola." }, 404);
    }

    // Encerrado (matrícula) não é concluído (documento):
    // transferência só com matrícula encerrada; conclusão só com
    // matrícula encerrada, aprovada e ano letivo encerrado.
    if (itens.some((i: any) => [DOCUMENTO_TRANSFERENCIA, DOCUMENTO_CERTIFICADO]
        .includes(texto(i.documento)))) {
      const { data: mats } = await admin.from("matriculas")
        .select("aluno_id,situacao,atualizado_em").eq("escola_id", escolaId)
        .eq("ano_letivo", anoLetivo).in("aluno_id", alunoIds)
        .order("atualizado_em", { ascending: false });
      const matriculaPor = new Map<string, string>();
      for (const m of mats ?? []) {
        if (!matriculaPor.has(String(m.aluno_id))) {
          matriculaPor.set(String(m.aluno_id), texto(m.situacao));
        }
      }
      const { data: encs } = await admin.from("encerramentos_ano_letivo")
        .select("aluno_id,situacao_final,resultado_final_alterado")
        .eq("escola_id", escolaId).eq("ano_letivo", anoLetivo)
        .in("aluno_id", alunoIds);
      const encerramentoPor = new Map<string, string>();
      for (const e of encs ?? []) {
        encerramentoPor.set(String(e.aluno_id),
          texto(e.resultado_final_alterado) || texto(e.situacao_final));
      }
      const matriculaEncerrada = (alunoId: string) =>
        Boolean(encerramentoPor.get(alunoId)) ||
        /^(encerrada|conclu[ií]da|transferida|cancelada|abandono|falecido)$/i
          .test(matriculaPor.get(alunoId) ?? "");
      for (const item of itens) {
        if (texto(item.documento) === DOCUMENTO_TRANSFERENCIA &&
            !matriculaEncerrada(texto(item.alunoId))) {
          return json({ erro: "Declaração de Transferência só com matrícula ENCERRADA." }, 400);
        }
        if (texto(item.documento) === DOCUMENTO_CERTIFICADO) {
          if (!matriculaEncerrada(texto(item.alunoId)) ||
              !/aprovado/i.test(encerramentoPor.get(texto(item.alunoId)) ?? "")) {
            return json({ erro: "Conclusão só com matrícula ENCERRADA e APROVADA." }, 400);
          }
          const { data: periodos } = await admin.from("periodos_letivos")
            .select("id,situacao,ano_administrativo")
            .eq("escola_id", escolaId);
          const periodoAno = (periodos ?? []).find((x: any) =>
            Number(x.ano_administrativo) === anoLetivo);
          let anoEncerrado = periodoAno?.situacao === "Encerrado";
          if (!anoEncerrado && periodoAno?.id) {
            const { data: encerrado } = await admin.from("anos_letivos_encerrados")
              .select("id").eq("escola_id", escolaId)
              .eq("periodo_letivo_id", periodoAno.id).maybeSingle();
            const { data: reabertura } = encerrado
              ? await admin.from("reaberturas_ano_letivo").select("id")
                .eq("escola_id", escolaId).eq("periodo_letivo_id", periodoAno.id)
                .is("fechado_em", null).maybeSingle()
              : { data: null };
            anoEncerrado = Boolean(encerrado && !reabertura);
          }
          if (!anoEncerrado) {
            return json({ erro: "Conclusão só após a conclusão/encerramento do ano letivo." }, 400);
          }
        }
      }
    }
    const turmaIdEmissao = uuid(body.turmaId) ? texto(body.turmaId) : null;
    if (turmaIdEmissao) {
      const { data: turmaEmissao } = await admin.from("turmas").select("id")
        .eq("id", turmaIdEmissao).eq("escola_id", escolaId).maybeSingle();
      if (!turmaEmissao) return json({ erro: "Turma não encontrada nesta escola." }, 404);
    }
    const codigos: string[] = [];
    for (const item of itens) {
      let processo: any = null;
      try {
        processo = await garantirProcesso(admin, escolaId, texto(item.alunoId),
          turmaIdEmissao, anoLetivo, texto(item.documento), "em_andamento", user.id);
      } catch {
        return json({ erro: "Erro ao iniciar o processo do documento." }, 500);
      }
      let gravado = false;
      for (let tentativa = 0; tentativa < 5 && !gravado; tentativa += 1) {
        const codigo = gerarCodigo();
        const { data: emissao, error } = await admin.from("documentos_emissoes").insert({
          escola_id: escolaId,
          documento: texto(item.documento),
          situacao: texto(item.situacao),
          aluno_id: texto(item.alunoId),
          ano_letivo: anoLetivo,
          codigo_verificacao: codigo,
        }).select("id").maybeSingle();
        if (!error) {
          codigos.push(codigo);
          gravado = true;
          if (processo?.id) {
            await admin.from("documentos_processos").update({
              status: "concluido", emissao_id: emissao?.id ?? null,
              concluido_em: new Date().toISOString(),
              atualizado_por_auth_uid: user.id,
            }).eq("id", processo.id).eq("escola_id", escolaId);
          }
        } else if (!/duplicate|unique/i.test(String(error.message ?? ""))) {
          return json({ erro: "Erro ao registrar a emissão no histórico." }, 500);
        }
      }
      if (!gravado) return json({ erro: "Erro ao gerar o código de autenticidade." }, 500);
    }
    if (itens.length === 1 &&
        texto(itens[0].documento) === DOCUMENTO_HISTORICO_ESCOLAR) {
      await admin.from("historico_escolar_processos")
        .update({ situacao: "Concluído", concluido_em: new Date().toISOString(),
          atualizado_em: new Date().toISOString() })
        .eq("escola_id", escolaId).eq("aluno_id", texto(itens[0].alunoId))
        .eq("ano_letivo", anoLetivo).eq("situacao", "Pendente");
    }
    return json({ ok: true, quantidade: codigos.length, codigos });
  }

  return json({ erro: "Ação não reconhecida." }, 400);
});
