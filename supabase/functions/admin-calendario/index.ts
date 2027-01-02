// Edge Function: Calendário Escolar do SIREDE.
//
// O calendário é uma entidade em si (calendarios_escolares): nome,
// ano letivo, programa, parâmetros e meta de dias letivos. Ele é
// vinculado às turmas (calendario_turmas, uma turma segue um
// calendário) e as datas (calendario_escolar) moram dentro dele.
// Todas as tabelas são fechadas (RLS sem policy); aqui o servidor
// confere sessão, papel (secretaria/diretor/admin; professor do
// SIDEGE só na leitura listar_turma da turma dele), escola e ano
// encerrado antes de qualquer leitura/escrita.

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
const maiusculas = (v: unknown) => texto(v).toLocaleUpperCase("pt-BR");
const uuid = (v: unknown) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(texto(v));
const dataISO = (v: unknown) => {
  const s = texto(v).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
};
const hora = (v: unknown) => {
  const s = texto(v).slice(0, 5);
  return /^\d{2}:\d{2}$/.test(s) ? s : "";
};

const TIPOS = [
  "feriado_nacional", "feriado_estadual", "feriado_municipal",
  "recesso", "ferias", "reposicao", "sabado_letivo", "evento",
  "reuniao_pais", "conselho_classe", "jogos_escolares",
  "programacao", "suspensao", "ponto_facultativo", "outro",
];

function mapearCalendario(row: any, turmaIds: string[], totalDatas: number) {
  return {
    id: row.id,
    escolaId: row.escola_id,
    periodoLetivoId: row.periodo_letivo_id,
    nome: row.nome,
    descricao: row.descricao || "",
    programaCurricularId: row.programa_curricular_id || "",
    parametroId: row.parametro_id || "",
    metaDiasLetivos: Number(row.meta_dias_letivos) || 200,
    dataInicio: row.data_inicio ? String(row.data_inicio).slice(0, 10) : "",
    dataFim: row.data_fim ? String(row.data_fim).slice(0, 10) : "",
    situacao: row.situacao || "Ativo",
    turmaIds,
    totalDatas,
    criadoEm: row.criado_em,
    atualizadoEm: row.atualizado_em,
  };
}

function mapear(row: any, turmaIds: string[]) {
  return {
    id: row.id,
    calendarioId: row.calendario_id ?? "",
    escolaId: row.escola_id,
    periodoLetivoId: row.periodo_letivo_id ?? "",
    programaCurricularId: row.programa_curricular_id ?? "",
    data: String(row.data).slice(0, 10),
    dataFim: row.data_fim ? String(row.data_fim).slice(0, 10) : "",
    tipo: row.tipo,
    titulo: row.titulo || row.descricao || "",
    descricao: row.descricao || "",
    horaInicio: row.hora_inicio ? String(row.hora_inicio).slice(0, 5) : "",
    horaFim: row.hora_fim ? String(row.hora_fim).slice(0, 5) : "",
    diaLetivo: row.dia_letivo === true,
    aplicaTodasTurmas: row.aplica_todas_turmas !== false,
    turmaIds,
    observacao: row.observacao || "",
    criadoEm: row.criado_em,
    atualizadoEm: row.atualizado_em,
  };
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
  const escolaId = texto(body.escolaId);
  if (!uuid(escolaId)) return json({ erro: "Escola não informada." }, 400);

  const { data: vinculos } = await admin
    .from("perfil_usuario")
    .select("escola_id,professor_id,perfil(portal,nivel_acesso,ativo)")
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
    const { data: antigos } = await admin
      .from("perfis_usuarios").select("papel,escola_id")
      .eq("auth_uid", user.id).eq("ativo", true);
    autorizado = (antigos ?? []).some((p: any) => {
      const ok = ["secretaria", "diretor", "admin"].includes(p.papel) &&
        (p.papel === "admin" || p.escola_id === escolaId);
      if (ok) papel = p.papel;
      return ok;
    });
  }
  // SIDEGE (Henrique, 2027-01-02): professor só lê o calendário
  // vinculado à turma dele, ação listar_turma. Editar continua
  // secretaria/diretor/admin no SIREDE.
  let professorId = "";
  if (!autorizado && acao === "listar_turma") {
    const v = (vinculos ?? []).find((x: any) =>
      x.perfil?.ativo && x.perfil?.portal === "sidege" &&
      ["professor", "admin"].includes(x.perfil?.nivel_acesso) &&
      (x.perfil?.nivel_acesso === "admin" || x.escola_id === escolaId));
    if (v) { autorizado = true; papel = v.perfil.nivel_acesso; professorId = v.professor_id || ""; }
  }
  if (!autorizado) return json({ erro: "Sem permissão para o Calendário Escolar nesta escola." }, 403);
  if (papel === "professor" && acao !== "listar_turma") {
    return json({ erro: "Calendário Escolar no SIDEGE é somente visualização." }, 403);
  }

  const erroBanco = (error: any) => {
    const msg = String(error?.message || "");
    console.error("admin-calendario", acao, msg);
    if (/does not exist|schema cache|relation|column/i.test(msg)) {
      return json({ erro: "Calendário Escolar ainda depende da migration. Nada foi salvo pela metade." }, 400);
    }
    if (/ano encerrado|encerrado/i.test(msg)) {
      return json({ erro: "Ano letivo encerrado: o calendário está somente para consulta." }, 400);
    }
    return json({ erro: "Não foi possível concluir. Tente novamente." }, 400);
  };

  async function anoDoPeriodo(periodoLetivoId: string): Promise<number> {
    if (!periodoLetivoId) return 0;
    const { data } = await admin.from("periodos_letivos")
      .select("ano_administrativo,escola_id").eq("id", periodoLetivoId).maybeSingle();
    if (!data || data.escola_id !== escolaId) return -1;
    return Number(data.ano_administrativo) || 0;
  }
  async function anoEncerrado(ano: number): Promise<boolean> {
    if (!ano) return false;
    const { data } = await admin.rpc("ano_letivo_encerrado_escola", {
      p_escola_id: escolaId, p_ano: ano,
    });
    return data === true;
  }

  async function turmasDoEvento(ids: string[]) {
    const mapa = new Map<string, string[]>();
    if (!ids.length) return mapa;
    const { data } = await admin.from("calendario_escolar_turmas")
      .select("calendario_id,turma_id").in("calendario_id", ids);
    for (const r of data ?? []) {
      const lista = mapa.get(r.calendario_id) ?? [];
      lista.push(r.turma_id);
      mapa.set(r.calendario_id, lista);
    }
    return mapa;
  }

  async function calendariosDoAno(periodoLetivoId: string) {
    let consulta = admin.from("calendarios_escolares").select("*")
      .eq("escola_id", escolaId).order("nome");
    if (periodoLetivoId) consulta = consulta.eq("periodo_letivo_id", periodoLetivoId);
    const { data, error } = await consulta;
    if (error) return { calendarios: null as any, error };
    const rows = data ?? [];
    const ids = rows.map((r: any) => r.id);
    const vinculos = new Map<string, string[]>();
    const contagens = new Map<string, number>();
    if (ids.length) {
      const [vRes, dRes] = await Promise.all([
        admin.from("calendario_turmas").select("calendario_id,turma_id")
          .in("calendario_id", ids),
        admin.from("calendario_escolar").select("calendario_id")
          .in("calendario_id", ids),
      ]);
      for (const r of vRes.data ?? []) {
        const lista = vinculos.get(r.calendario_id) ?? [];
        lista.push(r.turma_id);
        vinculos.set(r.calendario_id, lista);
      }
      for (const r of dRes.data ?? []) {
        contagens.set(r.calendario_id, (contagens.get(r.calendario_id) ?? 0) + 1);
      }
    }
    return {
      calendarios: rows.map((r: any) =>
        mapearCalendario(r, vinculos.get(r.id) ?? [], contagens.get(r.id) ?? 0)),
      error: null,
    };
  }

  async function calendarioDaEscola(id: string) {
    if (!uuid(id)) return null;
    const { data } = await admin.from("calendarios_escolares")
      .select("*").eq("id", id).maybeSingle();
    return data && data.escola_id === escolaId ? data : null;
  }

  // Leitura do SIDEGE: só o calendário vinculado a esta turma em
  // calendario_turmas. Sem vínculo, calendario null e nenhum evento
  // (nada de calendário solto da escola).
  if (acao === "listar_turma") {
    const turmaId = uuid(body.turmaId) ? texto(body.turmaId) : "";
    if (!turmaId) return json({ erro: "Turma não informada." }, 400);
    const { data: turma } = await admin.from("turmas")
      .select("id,escola_id,nome,sigla,turno,periodo_letivo_id")
      .eq("id", turmaId).maybeSingle();
    if (!turma || turma.escola_id !== escolaId) {
      return json({ erro: "Turma de outra escola." }, 400);
    }
    if (papel === "professor") {
      if (!professorId) return json({ erro: "Vínculo de professor não encontrado." }, 403);
      const [v1, v2, v3] = await Promise.all([
        admin.from("vinculos_professor_turma").select("id")
          .eq("professor_id", professorId).eq("turma_id", turmaId).limit(1),
        admin.from("turma_disciplinas").select("id")
          .eq("professor_id", professorId).eq("turma_id", turmaId).limit(1),
        admin.from("professor_turmas").select("id")
          .eq("professor_id", professorId).eq("turma_id", turmaId).limit(1),
      ]);
      const ligado = [v1, v2, v3].some((r: any) => (r.data ?? []).length > 0);
      if (!ligado) return json({ erro: "Turma não vinculada a este professor." }, 403);
    }
    const { data: vinculo } = await admin.from("calendario_turmas")
      .select("calendario_id").eq("turma_id", turmaId).eq("escola_id", escolaId)
      .maybeSingle();
    if (!vinculo?.calendario_id) return json({ calendario: null, eventos: [] });
    const calendario = await calendarioDaEscola(vinculo.calendario_id);
    if (!calendario) return json({ calendario: null, eventos: [] });
    const { data, error } = await admin.from("calendario_escolar").select("*")
      .eq("escola_id", escolaId).eq("calendario_id", calendario.id)
      .order("data", { ascending: true });
    if (error) return erroBanco(error);
    const rows = data ?? [];
    const mapa = await turmasDoEvento(rows.map((r: any) => r.id));
    const eventos = rows.map((r: any) => mapear(r, mapa.get(r.id) ?? []))
      .filter((e: any) => e.aplicaTodasTurmas || e.turmaIds.includes(turmaId));
    return json({
      calendario: mapearCalendario(calendario, [turmaId], eventos.length),
      eventos,
    });
  }

  // Base do calendário: ano, períodos (com datas dos parâmetros),
  // programas, parâmetros e turmas do ano, tudo da escola conectada.
  if (acao === "base") {
    const periodoLetivoId = texto(body.periodoLetivoId);
    const ano = await anoDoPeriodo(periodoLetivoId);
    if (ano < 0) return json({ erro: "Ano letivo de outra escola." }, 400);
    const [anoRes, divRes, parRes, progRes, turmaRes] = await Promise.all([
      periodoLetivoId
        ? admin.from("periodos_letivos")
          .select("id,nome,ano_administrativo,data_inicial,data_final,situacao")
          .eq("id", periodoLetivoId).eq("escola_id", escolaId).maybeSingle()
        : Promise.resolve({ data: null, error: null } as any),
      admin.from("divisoes")
        .select("id,nome,tipo,ordem,data_inicio,data_fim,recuperacao_final,periodo_letivo_id")
        .eq("escola_id", escolaId)
        .eq("periodo_letivo_id", periodoLetivoId)
        .order("ordem"),
      admin.from("parametros")
        .select("id,descricao,tipo_divisao,periodo_letivo_id")
        .eq("escola_id", escolaId).eq("periodo_letivo_id", periodoLetivoId),
      admin.from("matrizes_curriculares")
        .select("id,nome,periodo_letivo_id,parametro_id,situacao")
        .eq("escola_id", escolaId).eq("periodo_letivo_id", periodoLetivoId),
      admin.from("turmas")
        .select("id,nome,sigla,turno,etapa_agregada,etapa_ensino_inep,ano_serie,periodo_letivo_id,programa_curricular_id,dias_semana")
        .eq("escola_id", escolaId).eq("periodo_letivo_id", periodoLetivoId)
        .order("nome"),
    ]);
    for (const r of [divRes, parRes, progRes, turmaRes]) {
      if (r.error) return erroBanco(r.error);
    }
    // Datas do período moram nos Parâmetros; sem elas, vale a do período.
    const parametroIds = (parRes.data ?? []).map((p: any) => p.id);
    let datasParametro: any[] = [];
    if (parametroIds.length) {
      const { data } = await admin.from("parametro_divisoes")
        .select("parametro_id,divisao_id,data_inicio,data_fim,valor_divisao")
        .in("parametro_id", parametroIds);
      datasParametro = data ?? [];
    }
    const periodos = (divRes.data ?? []).map((d: any) => {
      const pd = datasParametro.find((x: any) => x.divisao_id === d.id);
      return {
        id: d.id, nome: d.nome, tipo: d.tipo, ordem: d.ordem,
        dataInicio: (pd?.data_inicio || d.data_inicio || "")?.slice?.(0, 10) || "",
        dataFim: (pd?.data_fim || d.data_fim || "")?.slice?.(0, 10) || "",
        recuperacaoFinal: d.recuperacao_final === true,
      };
    });
    const calRes = await calendariosDoAno(periodoLetivoId);
    if (calRes.error) return erroBanco(calRes.error);
    return json({
      calendarios: calRes.calendarios,
      anoLetivo: anoRes.data ? {
        id: anoRes.data.id, nome: anoRes.data.nome,
        ano: Number(anoRes.data.ano_administrativo),
        dataInicial: anoRes.data.data_inicial?.slice(0, 10) || "",
        dataFinal: anoRes.data.data_final?.slice(0, 10) || "",
        situacao: anoRes.data.situacao || "Ativo",
        encerrado: await anoEncerrado(ano),
      } : null,
      periodos,
      parametros: (parRes.data ?? []).map((p: any) => ({
        id: p.id, descricao: p.descricao, tipoDivisao: p.tipo_divisao,
      })),
      programas: (progRes.data ?? []).map((p: any) => ({
        id: p.id, nome: p.nome, parametroId: p.parametro_id || "",
        situacao: p.situacao || "Ativo",
      })),
      turmas: (turmaRes.data ?? []).map((t: any) => ({
        id: t.id, nome: t.nome, nomeSimples: t.sigla || "",
        turno: t.turno || "", etapaAgregada: t.etapa_agregada || "",
        etapaEnsino: t.etapa_ensino_inep || t.ano_serie || "",
        programaCurricularId: t.programa_curricular_id || "",
        diasSemana: Array.isArray(t.dias_semana) ? t.dias_semana : [],
      })),
    });
  }

  if (acao === "listar" || acao === "listar_bloqueios") {
    const periodoLetivoId = texto(body.periodoLetivoId);
    const turmaId = uuid(body.turmaId) ? texto(body.turmaId) : "";
    let calendarioId = uuid(body.calendarioId) ? texto(body.calendarioId) : "";
    // Turma vinculada segue o calendário dela: geração de aulas e
    // distribuição leem só as datas desse calendário.
    if (!calendarioId && turmaId && acao === "listar_bloqueios") {
      const { data: vinculo } = await admin.from("calendario_turmas")
        .select("calendario_id").eq("turma_id", turmaId).maybeSingle();
      if (vinculo?.calendario_id) calendarioId = vinculo.calendario_id;
    }
    let consulta = admin.from("calendario_escolar").select("*")
      .eq("escola_id", escolaId).order("data", { ascending: true });
    if (calendarioId) consulta = consulta.eq("calendario_id", calendarioId);
    else if (periodoLetivoId) consulta = consulta.eq("periodo_letivo_id", periodoLetivoId);
    const { data, error } = await consulta;
    if (error) return erroBanco(error);
    const rows = data ?? [];
    const mapa = await turmasDoEvento(rows.map((r: any) => r.id));
    let eventos = rows.map((r: any) => mapear(r, mapa.get(r.id) ?? []));
    if (turmaId) {
      eventos = eventos.filter((e: any) =>
        e.aplicaTodasTurmas || e.turmaIds.includes(turmaId));
    }
    if (acao === "listar_bloqueios") {
      // Leitor antigo (geração de aulas/distribuição): só o que
      // suspende aula, no formato que ele já entende.
      const bloqueios = eventos
        .filter((e: any) => !e.diaLetivo)
        .map((e: any) => ({
          data: e.data, dataFim: e.dataFim || null,
          tipo: e.tipo, descricao: e.titulo || e.descricao || null,
        }));
      // Sábado letivo/reposição liberam o dia: vão como exceção.
      const liberacoes = eventos
        .filter((e: any) => e.diaLetivo &&
          ["sabado_letivo", "reposicao"].includes(e.tipo))
        .map((e: any) => ({
          data: e.data, dataFim: e.dataFim || null,
          tipo: e.tipo, descricao: e.titulo || e.descricao || null,
        }));
      return json({ bloqueios, liberacoes });
    }
    return json({ eventos });
  }

  if (acao === "salvar") {
    const e = body.evento ?? {};
    const id = uuid(e.id) ? texto(e.id) : "";
    const calendario = await calendarioDaEscola(texto(e.calendarioId));
    if (!calendario) {
      return json({ erro: "Abra um calendário para incluir a data dentro dele." }, 400);
    }
    const periodoLetivoId = texto(calendario.periodo_letivo_id);
    const ano = await anoDoPeriodo(periodoLetivoId);
    if (!periodoLetivoId || ano <= 0) {
      return json({ erro: "Escolha o ano letivo do calendário." }, 400);
    }
    if (await anoEncerrado(ano)) {
      return json({ erro: "Ano letivo encerrado: o calendário está somente para consulta." }, 400);
    }
    const tipo = texto(e.tipo);
    if (!TIPOS.includes(tipo)) return json({ erro: "Tipo de data inválido." }, 400);
    const titulo = maiusculas(e.titulo);
    if (!titulo) return json({ erro: "Informe o título da data." }, 400);
    const data = dataISO(e.data);
    const dataFim = dataISO(e.dataFim) || data;
    if (!data || dataFim < data) {
      return json({ erro: "Confira a data inicial e a data final." }, 400);
    }
    const horaInicio = hora(e.horaInicio);
    const horaFim = hora(e.horaFim);
    if (horaInicio && horaFim && horaFim < horaInicio) {
      return json({ erro: "Horário final antes do inicial." }, 400);
    }
    const programaId = texto(e.programaCurricularId);
    if (programaId) {
      const { data: prog } = await admin.from("matrizes_curriculares")
        .select("id,escola_id,periodo_letivo_id").eq("id", programaId).maybeSingle();
      if (!prog || prog.escola_id !== escolaId ||
          (prog.periodo_letivo_id && prog.periodo_letivo_id !== periodoLetivoId)) {
        return json({ erro: "Programa Curricular de outra escola ou de outro ano." }, 400);
      }
    }
    const aplicaTodas = e.aplicaTodasTurmas !== false;
    const turmaIds: string[] = Array.isArray(e.turmaIds)
      ? [...new Set(e.turmaIds.filter((t: unknown) => uuid(t)).map(texto))]
      : [];
    if (!aplicaTodas && !turmaIds.length) {
      return json({ erro: "Escolha ao menos uma turma ou aplique para todas." }, 400);
    }
    if (turmaIds.length) {
      const { data: turmas } = await admin.from("turmas")
        .select("id,escola_id,periodo_letivo_id").in("id", turmaIds);
      const ok = (turmas ?? []).length === turmaIds.length &&
        (turmas ?? []).every((t: any) =>
          t.escola_id === escolaId && t.periodo_letivo_id === periodoLetivoId);
      if (!ok) return json({ erro: "Turma de outra escola ou de outro ano letivo." }, 400);
    }

    const payload: Record<string, unknown> = {
      escola_id: escolaId,
      calendario_id: calendario.id,
      periodo_letivo_id: periodoLetivoId,
      programa_curricular_id: programaId || calendario.programa_curricular_id || null,
      data, data_fim: dataFim, tipo,
      titulo, descricao: titulo,
      hora_inicio: horaInicio || null,
      hora_fim: horaFim || null,
      dia_letivo: e.diaLetivo === true,
      aplica_todas_turmas: aplicaTodas,
      observacao: maiusculas(e.observacao) || null,
      atualizado_em: new Date().toISOString(),
    };

    let salvo: any;
    if (id) {
      const { data: atual } = await admin.from("calendario_escolar")
        .select("id,escola_id,periodo_letivo_id").eq("id", id).maybeSingle();
      if (!atual || atual.escola_id !== escolaId) {
        return json({ erro: "Data não encontrada nesta escola." }, 404);
      }
      const anoAtual = await anoDoPeriodo(texto(atual.periodo_letivo_id));
      if (anoAtual > 0 && await anoEncerrado(anoAtual)) {
        return json({ erro: "Ano letivo encerrado: o calendário está somente para consulta." }, 400);
      }
      const { data: upd, error } = await admin.from("calendario_escolar")
        .update(payload).eq("id", id).eq("escola_id", escolaId)
        .select("*").single();
      if (error) return erroBanco(error);
      salvo = upd;
    } else {
      const { data: ins, error } = await admin.from("calendario_escolar")
        .insert({ ...payload, criado_por_auth_uid: user.id })
        .select("*").single();
      if (error) return erroBanco(error);
      salvo = ins;
    }

    // Turmas escolhidas: refaz o vínculo do evento.
    const { error: erroLimpar } = await admin
      .from("calendario_escolar_turmas").delete().eq("calendario_id", salvo.id);
    if (erroLimpar) return erroBanco(erroLimpar);
    if (!aplicaTodas && turmaIds.length) {
      const { error: erroTurmas } = await admin
        .from("calendario_escolar_turmas")
        .insert(turmaIds.map((turma_id) => ({
          calendario_id: salvo.id, turma_id, escola_id: escolaId,
        })));
      if (erroTurmas) return erroBanco(erroTurmas);
    }
    return json({ evento: mapear(salvo, aplicaTodas ? [] : turmaIds) });
  }

  if (acao === "excluir") {
    const id = uuid(body.id) ? texto(body.id) : "";
    if (!id) return json({ erro: "Data não informada." }, 400);
    const { data: atual } = await admin.from("calendario_escolar")
      .select("id,escola_id,periodo_letivo_id,titulo,descricao")
      .eq("id", id).maybeSingle();
    if (!atual || atual.escola_id !== escolaId) {
      return json({ erro: "Data não encontrada nesta escola." }, 404);
    }
    const ano = await anoDoPeriodo(texto(atual.periodo_letivo_id));
    if (ano > 0 && await anoEncerrado(ano)) {
      return json({ erro: "Ano letivo encerrado: o calendário está somente para consulta." }, 400);
    }
    const { error } = await admin.from("calendario_escolar")
      .delete().eq("id", id).eq("escola_id", escolaId);
    if (error) return erroBanco(error);
    return json({ excluido: true, titulo: atual.titulo || atual.descricao || "" });
  }

  if (acao === "salvar_calendario") {
    const c = body.calendario ?? {};
    const id = uuid(c.id) ? texto(c.id) : "";
    const periodoLetivoId = texto(c.periodoLetivoId);
    const ano = await anoDoPeriodo(periodoLetivoId);
    if (!periodoLetivoId || ano <= 0) {
      return json({ erro: "Escolha o ano letivo do calendário." }, 400);
    }
    if (await anoEncerrado(ano)) {
      return json({ erro: "Ano letivo encerrado: o calendário está somente para consulta." }, 400);
    }
    const nome = maiusculas(c.nome);
    if (!nome) return json({ erro: "Informe o nome do calendário." }, 400);
    const meta = Math.round(Number(c.metaDiasLetivos) || 200);
    if (meta < 1 || meta > 366) {
      return json({ erro: "Meta de dias letivos inválida." }, 400);
    }
    const dataInicio = dataISO(c.dataInicio);
    const dataFim = dataISO(c.dataFim);
    if (dataInicio && dataFim && dataFim < dataInicio) {
      return json({ erro: "Confira a data inicial e a data final do calendário." }, 400);
    }
    const programaId = texto(c.programaCurricularId);
    if (programaId) {
      const { data: prog } = await admin.from("matrizes_curriculares")
        .select("id,escola_id,periodo_letivo_id").eq("id", programaId).maybeSingle();
      if (!prog || prog.escola_id !== escolaId ||
          (prog.periodo_letivo_id && prog.periodo_letivo_id !== periodoLetivoId)) {
        return json({ erro: "Programa Curricular de outra escola ou de outro ano." }, 400);
      }
    }
    const parametroId = texto(c.parametroId);
    if (parametroId) {
      const { data: par } = await admin.from("parametros")
        .select("id,escola_id,periodo_letivo_id").eq("id", parametroId).maybeSingle();
      if (!par || par.escola_id !== escolaId ||
          (par.periodo_letivo_id && par.periodo_letivo_id !== periodoLetivoId)) {
        return json({ erro: "Parâmetro de outra escola ou de outro ano." }, 400);
      }
    }
    const turmaIds: string[] = Array.isArray(c.turmaIds)
      ? [...new Set(c.turmaIds.filter((t: unknown) => uuid(t)).map(texto))]
      : [];
    if (turmaIds.length) {
      const { data: turmas } = await admin.from("turmas")
        .select("id,escola_id,periodo_letivo_id").in("id", turmaIds);
      const ok = (turmas ?? []).length === turmaIds.length &&
        (turmas ?? []).every((t: any) =>
          t.escola_id === escolaId && t.periodo_letivo_id === periodoLetivoId);
      if (!ok) return json({ erro: "Turma de outra escola ou de outro ano letivo." }, 400);
    }
    const payload: Record<string, unknown> = {
      escola_id: escolaId,
      periodo_letivo_id: periodoLetivoId,
      nome,
      descricao: maiusculas(c.descricao) || null,
      programa_curricular_id: programaId || null,
      parametro_id: parametroId || null,
      meta_dias_letivos: meta,
      data_inicio: dataInicio || null,
      data_fim: dataFim || null,
      situacao: c.situacao === "Inativo" ? "Inativo" : "Ativo",
      atualizado_em: new Date().toISOString(),
    };
    let salvo: any;
    if (id) {
      const atual = await calendarioDaEscola(id);
      if (!atual) return json({ erro: "Calendário não encontrado nesta escola." }, 404);
      const anoAtual = await anoDoPeriodo(texto(atual.periodo_letivo_id));
      if (anoAtual > 0 && await anoEncerrado(anoAtual)) {
        return json({ erro: "Ano letivo encerrado: o calendário está somente para consulta." }, 400);
      }
      const { data: upd, error } = await admin.from("calendarios_escolares")
        .update(payload).eq("id", id).eq("escola_id", escolaId)
        .select("*").single();
      if (error) {
        if (/nome_unico|duplicate/i.test(String(error.message))) {
          return json({ erro: "Já existe um calendário com esse nome neste ano." }, 400);
        }
        return erroBanco(error);
      }
      salvo = upd;
    } else {
      const { data: ins, error } = await admin.from("calendarios_escolares")
        .insert({ ...payload, criado_por_auth_uid: user.id })
        .select("*").single();
      if (error) {
        if (/nome_unico|duplicate/i.test(String(error.message))) {
          return json({ erro: "Já existe um calendário com esse nome neste ano." }, 400);
        }
        return erroBanco(error);
      }
      salvo = ins;
    }
    // Vínculo com as turmas: turma marcada passa a seguir este
    // calendário (sai do anterior, se tinha); desmarcada sai dele.
    const { error: erroLimpar } = await admin.from("calendario_turmas")
      .delete().eq("calendario_id", salvo.id);
    if (erroLimpar) return erroBanco(erroLimpar);
    if (turmaIds.length) {
      const { error: erroMover } = await admin.from("calendario_turmas")
        .delete().in("turma_id", turmaIds);
      if (erroMover) return erroBanco(erroMover);
      const { error: erroTurmas } = await admin.from("calendario_turmas")
        .insert(turmaIds.map((turma_id) => ({
          calendario_id: salvo.id, turma_id, escola_id: escolaId,
        })));
      if (erroTurmas) return erroBanco(erroTurmas);
    }
    const { count } = await admin.from("calendario_escolar")
      .select("id", { count: "exact", head: true })
      .eq("calendario_id", salvo.id);
    return json({ calendario: mapearCalendario(salvo, turmaIds, count ?? 0) });
  }

  if (acao === "duplicar_calendario") {
    const origem = await calendarioDaEscola(texto(body.id));
    if (!origem) return json({ erro: "Calendário não encontrado nesta escola." }, 404);
    const ano = await anoDoPeriodo(texto(origem.periodo_letivo_id));
    if (ano > 0 && await anoEncerrado(ano)) {
      return json({ erro: "Ano letivo encerrado: o calendário está somente para consulta." }, 400);
    }
    const nomeBase = maiusculas(body.nome) || `${origem.nome} (CÓPIA)`;
    const { data: copia, error } = await admin.from("calendarios_escolares")
      .insert({
        escola_id: escolaId,
        periodo_letivo_id: origem.periodo_letivo_id,
        nome: nomeBase,
        descricao: origem.descricao,
        programa_curricular_id: origem.programa_curricular_id,
        parametro_id: origem.parametro_id,
        meta_dias_letivos: origem.meta_dias_letivos,
        data_inicio: origem.data_inicio,
        data_fim: origem.data_fim,
        situacao: origem.situacao,
        criado_por_auth_uid: user.id,
      }).select("*").single();
    if (error) {
      if (/nome_unico|duplicate/i.test(String(error.message))) {
        return json({ erro: "Já existe um calendário com esse nome neste ano." }, 400);
      }
      return erroBanco(error);
    }
    // Copia as datas; turmas não vão junto (uma turma segue um
    // calendário) — vincule as turmas na cópia depois.
    const { data: datas } = await admin.from("calendario_escolar")
      .select("*").eq("calendario_id", origem.id).order("data");
    let copiadas = 0;
    if (datas?.length) {
      const { error: erroDatas } = await admin.from("calendario_escolar")
        .insert(datas.map((d: any) => ({
          escola_id: escolaId,
          calendario_id: copia.id,
          periodo_letivo_id: d.periodo_letivo_id,
          programa_curricular_id: d.programa_curricular_id,
          data: d.data, data_fim: d.data_fim, tipo: d.tipo,
          titulo: d.titulo, descricao: d.descricao,
          hora_inicio: d.hora_inicio, hora_fim: d.hora_fim,
          dia_letivo: d.dia_letivo,
          aplica_todas_turmas: d.aplica_todas_turmas,
          observacao: d.observacao,
          criado_por_auth_uid: user.id,
        })));
      if (erroDatas) return erroBanco(erroDatas);
      copiadas = datas.length;
    }
    return json({ calendario: mapearCalendario(copia, [], copiadas) });
  }

  if (acao === "excluir_calendario") {
    const atual = await calendarioDaEscola(texto(body.id));
    if (!atual) return json({ erro: "Calendário não encontrado nesta escola." }, 404);
    const ano = await anoDoPeriodo(texto(atual.periodo_letivo_id));
    if (ano > 0 && await anoEncerrado(ano)) {
      return json({ erro: "Ano letivo encerrado: o calendário está somente para consulta." }, 400);
    }
    const { count } = await admin.from("calendario_escolar")
      .select("id", { count: "exact", head: true })
      .eq("calendario_id", atual.id);
    if ((count ?? 0) > 0) {
      return json({
        erro: `Este calendário tem ${count} data(s). Exclua as datas ou duplique o calendário antes de excluir.`,
      }, 400);
    }
    const { error } = await admin.from("calendarios_escolares")
      .delete().eq("id", atual.id).eq("escola_id", escolaId);
    if (error) return erroBanco(error);
    return json({ excluido: true, nome: atual.nome });
  }

  return json({ erro: "Ação não reconhecida." }, 400);
});
