// Edge Function: Matrículas do SIREDE.
//
// A tabela `matriculas` é fechada (RLS sem policy). Aqui o servidor
// confere sessão, papel (secretaria/diretor/admin), escola e ano
// encerrado antes de qualquer leitura/escrita. A lista de
// Matrículas é completa por escola/ano, com filtros no topo;
// Pesquisar Alunos é outra tela e segue a regra LGPD. Nada é
// apagado: movimentação muda a
// situação com justificativa e histórico.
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

const SITUACOES = [
  "Ativa", "Pendente", "Transferida", "Cancelada", "Concluída",
  "Abandono", "Falecido",
];
const situacaoCanonica = (v: unknown) => {
  const s = texto(v);
  if (s === "Transferido") return "Transferida";
  if (s === "Remanejado" || s === "Remanejada") return "Ativa"; // remanejamento é movimentação, não situação
  return SITUACOES.includes(s) ? s : "";
};
// Situações que encerram a matrícula e pedem justificativa.
const ENCERRAM = ["Transferida", "Cancelada", "Concluída", "Abandono", "Falecido"];


const etapaEnsinoCanonica = (v: unknown) => {
  const bruto = texto(v);
  const norm = normalizar(bruto);
  const ano = norm.match(/^([1-9])\s*[ºO°]?\s*(ANO)?$/);
  if (ano) return `${ano[1]}º ano`;
  const serie = norm.match(/^([1-3])\s*[ªAºO°]?\s*(SERIE)$/);
  if (serie) return `${serie[1]}ª série`;
  return bruto;
};
const etapaAgregadaCanonica = (v: unknown, etapaEnsino?: unknown) => {
  const norm = normalizar(v);
  const ensino = etapaEnsinoCanonica(etapaEnsino);
  if (norm.includes("FUNDAMENTAL") || /^[1-9]º ano$/.test(ensino)) return "Ensino Fundamental";
  if (norm.includes("MEDIO") || /^[1-3]ª série$/.test(ensino)) return "Ensino Médio";
  if (norm.includes("INFANTIL")) return "Educação Infantil";
  return texto(v);
};
const tipoEnsinoCanonico = (v: unknown) => {
  const norm = normalizar(v);
  if (norm === "REG" || norm.includes("REGULAR")) return "Regular";
  if (norm === "EJA") return "EJA";
  if (norm.includes("TECNICO")) return "Técnico";
  return texto(v);
};
const turnoCanonico = (v: unknown) => {
  const norm = normalizar(v);
  if (norm === "MANHA") return "Manhã";
  if (norm === "TARDE") return "Tarde";
  if (norm === "NOITE") return "Noite";
  if (norm === "INTEGRAL") return "Integral";
  if (norm === "OUTROS") return "Outros";
  return texto(v);
};

function mapear(row: any, aluno?: any, turma?: any) {
  const etapaEnsino = etapaEnsinoCanonica(row.etapa_ensino ?? row.serie ?? turma?.ano_serie ?? turma?.etapa_ensino_inep ?? turma?.etapa_ensino ?? turma?.ano);
  const etapaAgregada = etapaAgregadaCanonica(row.etapa_agregada ?? turma?.etapa_agregada ?? turma?.nivel, etapaEnsino);
  return {
    id: row.id,
    alunoId: row.aluno_id,
    escolaId: row.escola_id,
    anoLetivo: Number(row.ano_letivo),
    turmaId: row.turma_id ?? "",
    turmaNome: turma?.nome ?? "",
    serie: etapaEnsino, tipoEnsino: tipoEnsinoCanonico(row.tipo_ensino ?? turma?.tipo_ensino_sigla), etapaAgregada, etapaEnsino, turno: turnoCanonico(row.turno ?? turma?.turno), motivoEncerramento: row.motivo_encerramento ?? "",
    situacao: row.situacao,
    tipoMatricula: row.tipo_matricula ?? "Regular",
    dataMatricula: row.data_matricula ?? "",
    dataEncerramento: row.data_encerramento ?? "",
    escolaOrigem: row.escola_origem ?? "",
    observacoes: row.observacoes ?? "",
    justificativa: row.justificativa_movimentacao ?? "",
    historico: Array.isArray(row.historico) ? row.historico : [],
    criadoEm: row.criado_em,
    atualizadoEm: row.atualizado_em,
    alunoNome: aluno?.nome_completo ?? "",
    alunoSimade: aluno?.codigo_simade ?? "",
    alunoCpf: aluno?.cpf ?? "",
    alunoInep: aluno?.codigo_inep ?? "",
    alunoDataNascimento: aluno?.data_nascimento ?? "",
    alunoEscolaId: row.escola_id,
    alunoFiliacao1: aluno?.filiacao?.[0]?.nome ?? aluno?.nome_mae ?? "", alunoFiliacaoMae: aluno?.filiacao?.[0]?.nome ?? aluno?.nome_mae ?? "",
    alunoFiliacao2: aluno?.filiacao?.[1]?.nome ?? aluno?.nome_pai ?? "", alunoFiliacaoPai: aluno?.filiacao?.[1]?.nome ?? aluno?.nome_pai ?? "",
    alunoEndereco: aluno?.endereco ?? "",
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

  // Papel conferido no servidor, mesmo padrão de Servidores/Usuários.
  const { data: vinculos } = await admin
    .from("perfil_usuario")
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
  if (!autorizado) return json({ erro: "Sem permissão para Matrículas nesta escola." }, 403);
  const autorNome = texto(user.user_metadata?.nome || user.user_metadata?.name || user.email);

  const erroBanco = (error: any) => {
    const msg = String(error?.message || "");
    if (/does not exist|schema cache|relation/i.test(msg)) {
      return json({ erro: "Matrículas ainda dependem da migration aprovada. Nada foi salvo pela metade." }, 400);
    }
    if (/matriculas_uma_ativa|duplicate|unique/i.test(msg)) {
      return json({ erro: "O aluno já possui matrícula ativa neste ano letivo." }, 409);
    }
    return json({ erro: "Não foi possível concluir. Tente novamente." }, 400);
  };

  async function anoEncerrado(ano: number): Promise<boolean> {
    const { data } = await admin.rpc("ano_letivo_encerrado_escola", {
      p_escola_id: escolaId, p_ano: ano,
    });
    return data === true;
  }

  async function juntar(rows: any[]) {
    const alunoIds = [...new Set(rows.map((r) => r.aluno_id))];
    const turmaIds = [...new Set(rows.map((r) => r.turma_id).filter(Boolean))];
    const [alunosRes, turmasRes] = await Promise.all([
      alunoIds.length
        ? admin.from("alunos")
          .select("id,nome_completo,codigo_simade,cpf,codigo_inep,data_nascimento,nome_mae,nome_pai,endereco,filiacao")
          .in("id", alunoIds)
        : Promise.resolve({ data: [] as any[] }),
      turmaIds.length
        ? admin.from("turmas").select("id,nome,ano,ano_serie,etapa_ensino,etapa_ensino_inep,etapa_agregada,nivel,tipo_ensino_sigla,turno").in("id", turmaIds)
        : Promise.resolve({ data: [] as any[] }),
    ]);
    const alunos = new Map((alunosRes.data ?? []).map((a: any) => [a.id, a]));
    const turmas = new Map((turmasRes.data ?? []).map((t: any) => [t.id, t]));
    return rows.map((r) => mapear(r, alunos.get(r.aluno_id), turmas.get(r.turma_id)));
  }

  // Resumo do ano: mesma conta no Início e em Matrículas, da tabela.
  if (acao === "resumo") {
    const ano = Number(body.anoLetivo) || 0;
    let consulta = admin.from("matriculas")
      .select("aluno_id,situacao,turma_id").eq("escola_id", escolaId);
    if (ano) consulta = consulta.eq("ano_letivo", ano);
    const { data, error } = await consulta;
    if (error) return erroBanco(error);
    const rows = data ?? [];
    // Matrícula central (etapa 1): contagem por estudante, sem dobrar
    // quem tem matrícula em dois anos; turma conta só quem está nela
    // no ano (Ativa/Pendente/Concluída), nunca transferido/cancelado.
    const porTurma: Record<string, number> = {};
    for (const r of rows) {
      if (r.turma_id && ["Ativa", "Pendente", "Concluída"].includes(r.situacao)) {
        porTurma[r.turma_id] = (porTurma[r.turma_id] ?? 0) + 1;
      }
    }
    return json({
      totalAlunos: new Set(rows.map((r: any) => r.aluno_id)).size,
      matriculasAtivas: new Set(
        rows.filter((r: any) => r.situacao === "Ativa").map((r: any) => r.aluno_id),
      ).size,
      totalMatriculas: rows.length,
      porTurma,
    });
  }

  // Lista completa de Matrículas da escola/ano; campos do topo filtram.
  if (acao === "listar") {
    const f = body.filtros ?? {};
    const turmaId = uuid(f.turmaId) ? texto(f.turmaId) : "";
    const inep = digitos(f.inep);
    const codigoMatricula = texto(f.codigoMatricula || f.simade);
    const ano = Number(f.anoLetivo) || 0;
    const situacao = situacaoCanonica(f.situacao);
    const rows: any[] = [];
    for (let inicio = 0; ; inicio += 1000) {
      let consulta = admin.from("matriculas").select("*").eq("escola_id", escolaId);
      if (ano) consulta = consulta.eq("ano_letivo", ano);
      if (turmaId) consulta = consulta.eq("turma_id", turmaId);
      if (situacao) consulta = consulta.eq("situacao", situacao);
      const { data, error } = await consulta
        .order("ano_letivo", { ascending: false })
        .range(inicio, inicio + 999);
      if (error) return erroBanco(error);
      rows.push(...(data ?? []));
      if (!data || data.length < 1000) break;
    }
    let lista = await juntar(rows);
    const igual = (a: unknown, b: unknown) => normalizar(a) === normalizar(b);
    if (texto(f.tipoEnsino)) lista = lista.filter((m) => tipoEnsinoCanonico(m.tipoEnsino) === tipoEnsinoCanonico(f.tipoEnsino));
    if (texto(f.etapaAgregada)) lista = lista.filter((m) => etapaAgregadaCanonica(m.etapaAgregada, m.etapaEnsino) === etapaAgregadaCanonica(f.etapaAgregada, f.etapaEnsino || f.serie));
    const etapaEnsino = texto(f.etapaEnsino || f.serie);
    if (etapaEnsino) lista = lista.filter((m) => etapaEnsinoCanonica(m.etapaEnsino || m.serie) === etapaEnsinoCanonica(etapaEnsino));
    if (texto(f.turno)) lista = lista.filter((m) => turnoCanonico(m.turno) === turnoCanonico(f.turno));
    const nome = normalizar(f.nomeAluno);
    if (nome) lista = lista.filter((m) => normalizar(m.alunoNome).includes(nome));
    if (inep) lista = lista.filter((m) => digitos(m.alunoInep).includes(inep));
    if (codigoMatricula) {
      lista = lista.filter((m) =>
        texto(m.alunoSimade).toLocaleLowerCase("pt-BR")
          .includes(codigoMatricula.toLocaleLowerCase("pt-BR")));
    }
    const cpf = digitos(f.cpf);
    if (cpf) lista = lista.filter((m) => digitos(m.alunoCpf).includes(cpf));
    const nasc = digitos(f.nascimento);
    if (nasc) {
      const invertida = nasc.length === 8
        ? nasc.slice(4) + nasc.slice(2, 4) + nasc.slice(0, 2) : nasc;
      lista = lista.filter((m) => {
        const d = digitos(m.alunoDataNascimento);
        return d.includes(nasc) || d.includes(invertida);
      });
    }
    const filiacao = normalizar(f.filiacao);
    if (filiacao) {
      lista = lista.filter((m) =>
        normalizar(m.alunoFiliacao1).includes(filiacao) || normalizar(m.alunoFiliacao2).includes(filiacao));
    }
    lista.sort((a, b) => texto(a.alunoNome).localeCompare(texto(b.alunoNome), "pt-BR"));
    return json({ matriculas: lista, total: lista.length });
  }

  if (acao === "enturmacao-dados") {
    const ano = Number(body.anoLetivo) || 0;
    if (!ano) return json({ erro: "Selecione o ano letivo." }, 400);
    const { data, error } = await admin.from("matriculas").select("*")
      .eq("escola_id", escolaId).eq("ano_letivo", ano).in("situacao", ["Ativa", "Pendente", "Concluída"]);
    if (error) return erroBanco(error);
    return json({ matriculas: await juntar(data ?? []) });
  }

  if (acao === "historico") {
    const alunoId = texto(body.alunoId);
    if (!uuid(alunoId)) return json({ erro: "Aluno não informado." }, 400);
    const { data, error } = await admin.from("matriculas").select("*")
      .eq("escola_id", escolaId).eq("aluno_id", alunoId)
      .order("ano_letivo", { ascending: false });
    if (error) return erroBanco(error);
    return json({ matriculas: await juntar(data ?? []) });
  }

  async function salvarUma(entrada: any): Promise<{ matricula?: any; erro?: string; status?: number }> {
    const alunoId = texto(entrada.alunoId);
    const ano = Number(entrada.anoLetivo) || 0;
    const situacao = situacaoCanonica(entrada.situacao || "Ativa");
    if (!uuid(alunoId)) return { erro: "Aluno ainda não foi salvo no banco. Matrícula não foi salva.", status: 400 };
    if (!ano) return { erro: "Informe o ano letivo da matrícula.", status: 400 };
    if (!situacao) return { erro: "Situação da matrícula inválida.", status: 400 };
    if (await anoEncerrado(ano)) {
      return { erro: `Ano letivo ${ano} encerrado: somente consulta.`, status: 409 };
    }
    const { data: aluno } = await admin.from("alunos")
      .select("id,escola_id,turma_id").eq("id", alunoId).maybeSingle();
    if (!aluno) return { erro: "Aluno não encontrado. Matrícula não foi salva.", status: 404 };
    if (aluno.escola_id && aluno.escola_id !== escolaId && situacao === "Ativa") {
      // Transferência de entrada: a matrícula nova é desta escola e o
      // aluno passa a pertencer a ela ao sincronizar abaixo.
    }

    // Turma: por id ou pelo nome (importador), sempre desta escola/ano.
    let turma: any = null;
    if (uuid(entrada.turmaId) || texto(entrada.turmaNome)) {
      let q = admin.from("turmas")
        .select("id,nome,ano,ano_serie,etapa_ensino,etapa_ensino_inep,etapa_agregada,nivel,tipo_ensino_sigla,turno,periodo_letivo_id,numero_maximo_alunos,limite_vagas")
        .eq("escola_id", escolaId);
      q = uuid(entrada.turmaId) ? q.eq("id", texto(entrada.turmaId)) : q.ilike("nome", texto(entrada.turmaNome));
      const { data: turmas } = await q;
      const candidatas = turmas ?? [];
      if (candidatas.length > 1) {
        // Mesmo nome em anos diferentes: fica a do ano da matrícula.
        const { data: periodos } = await admin.from("periodos_letivos")
          .select("id").eq("escola_id", escolaId).eq("ano_administrativo", ano);
        const idsAno = new Set((periodos ?? []).map((p: any) => p.id));
        turma = candidatas.find((t: any) => idsAno.has(t.periodo_letivo_id)) ?? null;
        if (!turma) return { erro: "Turma ambígua para este ano letivo. Selecione a turma na tela.", status: 409 };
      } else {
        turma = candidatas[0] ?? null;
      }
      if (!turma) return { erro: "Turma não pertence a esta escola. Matrícula não foi salva.", status: 400 };
      if (turma.periodo_letivo_id) {
        const { data: periodo } = await admin.from("periodos_letivos")
          .select("ano_administrativo").eq("id", turma.periodo_letivo_id).maybeSingle();
        if (periodo && Number(periodo.ano_administrativo) !== ano) {
          return { erro: "Turma é de outro ano letivo. Matrícula não foi salva.", status: 409 };
        }
      }
    }

    const idEntrada = uuid(entrada.id) ? texto(entrada.id) : "";
    let existente: any = null;
    if (idEntrada) {
      const { data } = await admin.from("matriculas").select("*")
        .eq("id", idEntrada).eq("escola_id", escolaId).maybeSingle();
      existente = data;
      if (!existente) return { erro: "Matrícula não encontrada nesta escola.", status: 404 };
      if (existente.aluno_id !== alunoId) {
        return { erro: "Matrícula pertence a outro aluno.", status: 409 };
      }
    }

    // Matrícula central (etapa 1): ao enturmar/remanejar, a turma
    // manda — a matrícula herda turno, etapa de ensino, etapa
    // agregada e tipo de ensino da turma, sem depender de campo
    // solto digitado antes. Ano letivo já conferido com a turma.
    const herdaDaTurma = Boolean(turma && existente);
    const etapaEnsino = herdaDaTurma
      ? etapaEnsinoCanonica(turma.ano_serie || turma.etapa_ensino_inep || turma.etapa_ensino || turma.ano)
      : etapaEnsinoCanonica(texto(entrada.etapaEnsino) || texto(entrada.serie) || existente?.etapa_ensino || existente?.serie || turma?.ano_serie || turma?.etapa_ensino_inep || turma?.etapa_ensino || turma?.ano);
    const tipoEnsino = herdaDaTurma
      ? tipoEnsinoCanonico(turma.tipo_ensino_sigla) || tipoEnsinoCanonico(existente?.tipo_ensino)
      : tipoEnsinoCanonico(texto(entrada.tipoEnsino) || existente?.tipo_ensino || turma?.tipo_ensino_sigla);
    const etapaAgregada = herdaDaTurma
      ? etapaAgregadaCanonica(turma.etapa_agregada || turma.nivel, etapaEnsino)
      : etapaAgregadaCanonica(texto(entrada.etapaAgregada) || existente?.etapa_agregada || turma?.etapa_agregada || turma?.nivel, etapaEnsino);
    const turno = herdaDaTurma
      ? turnoCanonico(turma.turno) || turnoCanonico(existente?.turno)
      : turnoCanonico(texto(entrada.turno) || existente?.turno || turma?.turno);
    const camposAlinhados: string[] = [];
    if (herdaDaTurma) {
      if (turnoCanonico(existente.turno) !== turno) camposAlinhados.push("turno");
      if (etapaEnsinoCanonica(existente.etapa_ensino || existente.serie) !== etapaEnsino) camposAlinhados.push("etapa_ensino");
      if (etapaAgregadaCanonica(existente.etapa_agregada, etapaEnsino) !== etapaAgregada) camposAlinhados.push("etapa_agregada");
      if (tipoEnsinoCanonico(existente.tipo_ensino) !== tipoEnsino) camposAlinhados.push("tipo_ensino");
    }
    if (!existente && (!tipoEnsino || !etapaAgregada || !etapaEnsino || !turno)) {
      return { erro: "Falta: tipo de ensino, etapa agregada, etapa de ensino e turno da pré-enturmação.", status: 400 };
    }
    if (!existente && turma) {
      return { erro: "Matrícula é pré-enturmação: não escolha turma de destino aqui. Entume depois em Enturmar.", status: 400 };
    }
    if (!existente && !["Ativa", "Pendente"].includes(situacao)) {
      return { erro: "Nova matrícula nasce Ativa ou Pendente.", status: 400 };
    }
    // Enturmar/remanejar: divergência de turno/etapa não bloqueia,
    // a turma manda e a matrícula é alinhada acima. Vaga continua real.
    if (turma && existente && (existente.turma_id ?? "") !== turma.id) {
      const capacidade = Number(turma.numero_maximo_alunos ?? turma.limite_vagas ?? 0);
      if (capacidade > 0) {
        const { count } = await admin.from("matriculas").select("id", { count: "exact", head: true })
          .eq("escola_id", escolaId).eq("ano_letivo", ano).eq("turma_id", turma.id)
          .in("situacao", ["Ativa", "Pendente"]).neq("id", existente.id);
        if ((count ?? 0) >= capacidade) return { erro: `Turma sem vaga: ${count}/${capacidade}.`, status: 409 };
      }
    }
    const justificativa = texto(entrada.justificativa) || texto(entrada.motivoEncerramento);
    const mudouSituacao = existente && existente.situacao !== situacao;
    const remanejou = existente && (existente.turma_id ?? "") !== (turma?.id ?? "") &&
      existente.turma_id && turma?.id;
    if ((mudouSituacao && ENCERRAM.includes(situacao)) || remanejou) {
      if (justificativa.length < 3) {
        return { erro: "Informe a justificativa da movimentação.", status: 400 };
      }
    }
    // Aluno encerrado no ano não reativa pela matrícula.
    if (["Ativa", "Pendente"].includes(situacao)) {
      const { data: encerrado } = await admin.from("encerramentos_ano_letivo")
        .select("id").eq("escola_id", escolaId).eq("aluno_id", alunoId)
        .eq("ano_letivo", ano).maybeSingle();
      if (encerrado) {
        return { erro: "Aluno encerrado neste ano letivo: matrícula somente consulta, sem enturmar/remanejar/reativar.", status: 409 };
      }
    }

    if (ENCERRAM.includes(situacao) && mudouSituacao) {
      if (!texto(entrada.dataEncerramento) || justificativa.length < 3) {
        return { erro: "Informe data e motivo do encerramento da matrícula.", status: 400 };
      }
    }
    const hoje = new Date().toISOString().slice(0, 10);
    const historico = Array.isArray(existente?.historico) ? [...existente.historico] : [];
    historico.push({
      acao: existente ? (remanejou ? "remanejamento" : mudouSituacao ? "situacao" : "edicao") : "criacao",
      situacao, turma_id: turma?.id ?? null,
      turma_origem_id: remanejou ? existente.turma_id : null,
      campos_alinhados_turma: camposAlinhados.length ? camposAlinhados : null,
      justificativa: justificativa || null,
      autor: autorNome || null, papel, em: new Date().toISOString(),
    });
    const row: Record<string, unknown> = {
      aluno_id: alunoId,
      escola_id: escolaId,
      ano_letivo: ano,
      turma_id: turma?.id ?? null,
      serie: etapaEnsino || null, tipo_ensino: tipoEnsino || null, etapa_agregada: etapaAgregada || null, etapa_ensino: etapaEnsino || null, turno: turno || null, motivo_encerramento: ENCERRAM.includes(situacao) ? (texto(entrada.motivoEncerramento) || justificativa || existente?.motivo_encerramento || null) : null,
      situacao,
      tipo_matricula: texto(entrada.tipoMatricula) || "Regular",
      data_matricula: texto(entrada.dataMatricula) || existente?.data_matricula || hoje,
      data_encerramento: ENCERRAM.includes(situacao)
        ? texto(entrada.dataEncerramento) || existente?.data_encerramento || null
        : null,
      escola_origem: maiusculas(entrada.escolaOrigem) || null,
      observacoes: texto(entrada.observacoes) || null,
      justificativa_movimentacao: justificativa || existente?.justificativa_movimentacao || null,
      historico,
      atualizado_em: new Date().toISOString(),
    };
    let salva: any;
    if (existente) {
      const { data, error } = await admin.from("matriculas")
        .update(row).eq("id", existente.id).select("*").single();
      if (error) return { erro: erroBanco(error).status === 409
        ? "O aluno já possui matrícula ativa neste ano letivo."
        : "Não foi possível salvar a matrícula. Tente novamente.", status: 409 };
      salva = data;
    } else {
      row.criado_por_auth_uid = user.id;
      row.criado_por_nome = autorNome || null;
      const { data, error } = await admin.from("matriculas")
        .insert(row).select("*").single();
      if (error) return { erro: /uma_ativa|duplicate|unique/i.test(String(error.message))
        ? "O aluno já possui matrícula ativa neste ano letivo."
        : "Não foi possível salvar a matrícula. Tente novamente.", status: 409 };
      salva = data;
    }

    // Turma atual do aluno sincronizada, sem apagar histórico/notas.
    const alunoUpdate: Record<string, unknown> = {};
    if (["Ativa", "Pendente"].includes(situacao)) {
      alunoUpdate.escola_id = escolaId;
      alunoUpdate.turma_id = turma?.id ?? null;
      alunoUpdate.periodo_letivo = ano;
      if (turno) alunoUpdate.turno = turno;
      if (etapaEnsino) alunoUpdate.etapa = etapaEnsino;
      if (etapaAgregada) alunoUpdate.nivel_ensino = etapaAgregada;
      if (tipoEnsino) alunoUpdate.tipo_ensino = tipoEnsino;
      if (remanejou) {
        // Tag Remanejado mora no histórico desta matrícula, não é
        // marca global do estudante: renovação cria matrícula nova
        // zerada, sem tag herdada (Henrique, 2027-01-02).
        alunoUpdate.turma_origem_id = existente.turma_id;
      }
    } else if (["Transferida", "Cancelada", "Abandono", "Falecido"].includes(situacao)) {
      if (aluno.turma_id === (existente?.turma_id ?? turma?.id)) alunoUpdate.turma_id = null;
    }
    if (Object.keys(alunoUpdate).length) {
      await admin.from("alunos").update(alunoUpdate).eq("id", alunoId);
    }
    const [mapeada] = await juntar([salva]);
    return { matricula: mapeada };
  }

  if (acao === "salvar") {
    const res = await salvarUma(body.matricula ?? {});
    if (res.erro) return json({ erro: res.erro }, res.status ?? 400);
    return json({ matricula: res.matricula });
  }

  if (acao === "lote") {
    if (texto(body.justificativa).length < 3) return json({ erro: "Informe a justificativa da alteração em lote." }, 400);
    if ((body.updates ?? {}).anoLetivo !== undefined || (body.updates ?? {}).serie !== undefined) {
      return json({ erro: "Ano letivo e etapa de ensino não são alterados em lote." }, 400);
    }
    const ids: string[] = Array.isArray(body.ids) ? body.ids.map(texto).filter(uuid) : [];
    const updates = body.updates ?? {};
    if (!ids.length) return json({ erro: "Nenhuma matrícula selecionada." }, 400);
    const { data: atuais, error } = await admin.from("matriculas").select("*")
      .eq("escola_id", escolaId).in("id", ids);
    if (error) return erroBanco(error);
    let atualizadas = 0;
    const falhas: string[] = [];
    for (const atual of atuais ?? []) {
      const res = await salvarUma({
        id: atual.id, alunoId: atual.aluno_id,
        anoLetivo: atual.ano_letivo, tipoEnsino: atual.tipo_ensino, etapaAgregada: atual.etapa_agregada, etapaEnsino: atual.etapa_ensino || atual.serie, turno: atual.turno,
        turmaId: updates.turmaId !== undefined ? updates.turmaId : atual.turma_id,
        turmaNome: updates.turmaNome,
        serie: atual.serie,
        situacao: updates.situacao ?? atual.situacao,
        tipoMatricula: atual.tipo_matricula,
        dataMatricula: atual.data_matricula,
        escolaOrigem: atual.escola_origem,
        observacoes: atual.observacoes,
        justificativa: texto(body.justificativa), dataEncerramento: texto(updates.dataEncerramento), motivoEncerramento: texto(body.justificativa),
      });
      if (res.erro) falhas.push(`${atual.id}: ${res.erro}`);
      else atualizadas += 1;
    }
    if (!atualizadas && falhas.length) return json({ erro: falhas[0] }, 409);
    return json({ atualizadas, falhas: falhas.length, detalhesFalhas: falhas });
  }

  return json({ erro: "Ação não reconhecida." }, 400);
});
