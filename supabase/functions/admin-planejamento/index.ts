// Edge Function: Planejamento do SIREDE (catálogo de habilidades).
//
// A tabela habilidade_catalogo é fechada (RLS sem policy); aqui o
// servidor confere sessão, papel e escola antes de qualquer
// leitura/escrita. Leitura: secretaria/diretor/admin do SIREDE e
// professor vinculado à escola (perfil portal "sided", o SIDEGE).
// Criar habilidade: só secretaria/diretor/admin, gravada para a
// escola conectada. A origem interna do registro nunca vai na
// resposta: nenhum campo de fonte/origem é selecionado nem mapeado.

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
// Etapa/componente/área são códigos internos (slug minúsculo, ex.:
// ensino_fundamental, lingua_portuguesa): normaliza sem acento.
const slug = (v: unknown) =>
  texto(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR").replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "").slice(0, 80);
const listaTexto = (v: unknown, transformar: (s: string) => string) => {
  const itens = Array.isArray(v) ? v : texto(v) ? texto(v).split(/[;\n]/) : [];
  return [...new Set(itens.map((i) => transformar(texto(i))).filter(Boolean))]
    .slice(0, 50);
};
// Etapa (ano) dentro da etapa agregada: catálogo grava "1".."9" e,
// na Educação Infantil, "01".."03"; habilidade criada na escola pode
// vir "8º ANO". O filtro aceita o número e casa todas as grafias.
const numeroAno = (v: unknown) => {
  const m = texto(v).match(/\d+/);
  return m ? String(Number(m[0])) : "";
};
const variantesAno = (v: unknown) => {
  const n = numeroAno(v);
  if (!n) return [];
  return [...new Set([
    n, n.padStart(2, "0"), `${n}º`, `${n}ª`, `${n}º ANO`, `${n}ª ANO`,
    `${n}º ano`, `${n}ª ano`, `${n} ANO`, `${n} ano`,
  ])];
};

// Colunas públicas da habilidade: nada de origem/fonte aqui.
const COLUNAS =
  "id,codigo,descricao,etapa,anos,area_conhecimento,componente," +
  "unidade_tematica,objetos_conhecimento,competencias_especificas,criado_em,escola_id";

function mapear(row: any) {
  return {
    id: row.id,
    codigo: row.codigo,
    descricao: row.descricao || "",
    etapa: row.etapa || "",
    anos: Array.isArray(row.anos) ? row.anos : [],
    areaConhecimento: row.area_conhecimento || "",
    componente: row.componente || "",
    unidadeTematica: row.unidade_tematica || "",
    objetosConhecimento: Array.isArray(row.objetos_conhecimento)
      ? row.objetos_conhecimento
      : [],
    competenciasEspecificas: Array.isArray(row.competencias_especificas)
      ? row.competencias_especificas
      : [],
    criadaNaEscola: row.escola_id != null,
    criadoEm: row.criado_em,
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

  // Papel nesta escola: escrita (secretaria/diretor/admin do SIREDE)
  // ou só leitura (professor vinculado, portal sided/SIDEGE).
  const { data: vinculos } = await admin
    .from("perfil_usuario")
    .select("escola_id,perfil(portal,nivel_acesso,ativo)")
    .eq("auth_uid", user.id).eq("ativo", true);
  let papel = "";
  let podeCriar = false;
  let autorizado = (vinculos ?? []).some((v: any) => {
    if (!v.perfil?.ativo) return false;
    const escrita = v.perfil.portal === "sirede" &&
      ["secretaria", "diretor", "admin"].includes(v.perfil.nivel_acesso) &&
      (v.perfil.nivel_acesso === "admin" || v.escola_id === escolaId);
    const leituraProfessor =
      ["sided", "sidege", "sirede"].includes(v.perfil.portal) &&
      v.perfil.nivel_acesso === "professor" && v.escola_id === escolaId;
    if (escrita || leituraProfessor) {
      papel = v.perfil.nivel_acesso;
      podeCriar = escrita;
    }
    return escrita || leituraProfessor;
  });
  if (!autorizado && !(vinculos?.length)) {
    const { data: antigos } = await admin
      .from("perfis_usuarios").select("papel,escola_id")
      .eq("auth_uid", user.id).eq("ativo", true);
    autorizado = (antigos ?? []).some((p: any) => {
      const escrita = ["secretaria", "diretor", "admin"].includes(p.papel) &&
        (p.papel === "admin" || p.escola_id === escolaId);
      const leituraProfessor = p.papel === "professor" && p.escola_id === escolaId;
      if (escrita || leituraProfessor) {
        papel = p.papel;
        podeCriar = escrita;
      }
      return escrita || leituraProfessor;
    });
  }
  if (!autorizado) {
    return json({ erro: "Sem permissão para o Planejamento nesta escola." }, 403);
  }

  const erroBanco = (error: any) => {
    const msg = String(error?.message || "");
    console.error("admin-planejamento", acao, msg);
    if (/does not exist|schema cache|relation|column/i.test(msg)) {
      return json({
        erro: "Planejamento ainda depende da migration. Nada foi salvo pela metade.",
      }, 400);
    }
    return json({ erro: "Não foi possível concluir. Tente novamente." }, 400);
  };

  // Escopo visível: catálogo geral (sem escola) + habilidades da escola.
  const visivel = (consulta: any) =>
    consulta.or(`escola_id.is.null,escola_id.eq.${escolaId}`);

  if (acao === "listar") {
    // Etapa agregada (Educação Infantil / Ensino Fundamental /
    // Ensino Médio) e, dentro dela, a etapa (1º, 2º, ...).
    const etapa = slug(body.etapaAgregada ?? body.etapa);
    const componente = slug(body.componente);
    const area = slug(body.areaConhecimento);
    const ano = numeroAno(body.etapaAno ?? body.ano);
    const busca = texto(body.busca).replace(/[%_,()\\]/g, " ").trim().slice(0, 120);
    const porPagina = Math.min(100, Math.max(1,
      Math.round(Number(body.porPagina) || 50)));
    const pagina = Math.max(1, Math.round(Number(body.pagina) || 1));
    const inicio = (pagina - 1) * porPagina;

    let consulta = visivel(
      admin.from("habilidade_catalogo").select(COLUNAS, { count: "exact" }),
    ).order("codigo", { ascending: true });
    if (etapa) consulta = consulta.eq("etapa", etapa);
    if (componente) consulta = consulta.eq("componente", componente);
    if (area) consulta = consulta.eq("area_conhecimento", area);
    if (ano) consulta = consulta.overlaps("anos", variantesAno(ano));
    if (busca) {
      const padrao = `%${busca}%`;
      consulta = consulta.or(
        `codigo.ilike.${padrao},descricao.ilike.${padrao},` +
          `unidade_tematica.ilike.${padrao},componente.ilike.${padrao}`,
      );
    }
    const { data, error, count } = await consulta.range(inicio, inicio + porPagina - 1);
    if (error) return erroBanco(error);
    const total = count ?? 0;
    return json({
      habilidades: (data ?? []).map(mapear),
      total,
      pagina,
      porPagina,
      totalPaginas: Math.max(1, Math.ceil(total / porPagina)),
      podeCriar,
      papel,
    });
  }

  if (acao === "detalhe") {
    const id = uuid(body.id) ? texto(body.id) : "";
    if (!id) return json({ erro: "Habilidade não informada." }, 400);
    const { data, error } = await visivel(
      admin.from("habilidade_catalogo").select(COLUNAS).eq("id", id),
    ).maybeSingle();
    if (error) return erroBanco(error);
    if (!data) return json({ erro: "Habilidade não encontrada nesta escola." }, 404);
    return json({ habilidade: mapear(data), podeCriar, papel });
  }

  if (acao === "filtros") {
    // Distintos do escopo visível, em lotes (catálogo passa de mil).
    const etapas = new Set<string>();
    const componentes = new Set<string>();
    const areas = new Set<string>();
    const anos = new Set<string>();
    // Contagens para o filtro: por etapa agregada e por etapa (ano)
    // dentro dela, chave "etapa|numero".
    const contagensEtapaAgregada: Record<string, number> = {};
    const contagensEtapa: Record<string, number> = {};
    const lote = 1000;
    for (let inicio = 0; ; inicio += lote) {
      const { data, error } = await visivel(
        admin.from("habilidade_catalogo")
          .select("etapa,componente,area_conhecimento,anos"),
      ).order("codigo", { ascending: true }).range(inicio, inicio + lote - 1);
      if (error) return erroBanco(error);
      for (const r of data ?? []) {
        if (r.etapa) {
          etapas.add(r.etapa);
          contagensEtapaAgregada[r.etapa] =
            (contagensEtapaAgregada[r.etapa] ?? 0) + 1;
        }
        if (r.componente) componentes.add(r.componente);
        if (r.area_conhecimento) areas.add(r.area_conhecimento);
        const numeros = new Set<string>();
        for (const a of Array.isArray(r.anos) ? r.anos : []) {
          anos.add(String(a));
          const n = numeroAno(a);
          if (n) numeros.add(n);
        }
        if (r.etapa) {
          for (const n of numeros) {
            const chave = `${r.etapa}|${n}`;
            contagensEtapa[chave] = (contagensEtapa[chave] ?? 0) + 1;
          }
        }
      }
      if (!data || data.length < lote) break;
    }
    const ordenar = (s: Set<string>) => [...s].sort((a, b) => a.localeCompare(b, "pt-BR"));
    return json({
      etapas: ordenar(etapas),
      etapasAgregadas: ordenar(etapas),
      componentes: ordenar(componentes),
      areasConhecimento: ordenar(areas),
      anos: ordenar(anos),
      contagensEtapaAgregada,
      contagensEtapa,
      podeCriar,
      papel,
    });
  }

  if (acao === "criar") {
    if (!podeCriar) {
      return json({
        erro: "Professor só consulta as habilidades. Quem cria é a secretaria ou a direção.",
      }, 403);
    }
    const h = body.habilidade ?? body;
    const codigo = maiusculas(h.codigo).replace(/\s+/g, "").slice(0, 40);
    if (!codigo) return json({ erro: "Informe o código da habilidade." }, 400);
    if (!/^[A-Z0-9][A-Z0-9._-]*$/.test(codigo)) {
      return json({
        erro: "Código inválido: use letras, números, ponto, hífen ou sublinhado, sem espaços.",
      }, 400);
    }
    const descricao = maiusculas(h.descricao).slice(0, 2000);
    if (!descricao) return json({ erro: "Informe a descrição da habilidade." }, 400);

    const { data: existente } = await visivel(
      admin.from("habilidade_catalogo").select("id").eq("codigo", codigo),
    ).limit(1);
    if (existente?.length) {
      return json({ erro: "Já existe uma habilidade com esse código." }, 400);
    }

    const payload: Record<string, unknown> = {
      // Origem interna da habilidade criada pela escola; nunca sai
      // na resposta (mapear não inclui esse campo).
      fonte: "PERSONALIZADO",
      escola_id: escolaId,
      codigo,
      descricao,
      etapa: slug(h.etapa) || null,
      anos: listaTexto(h.anos, (s) => s.slice(0, 10)),
      area_conhecimento: slug(h.areaConhecimento) || null,
      componente: slug(h.componente) || null,
      unidade_tematica: maiusculas(h.unidadeTematica).slice(0, 300) || null,
      objetos_conhecimento: listaTexto(h.objetosConhecimento, maiusculas),
      competencias_especificas: listaTexto(
        h.competenciasEspecificas ?? h.competencias, maiusculas),
    };
    const { data, error } = await admin.from("habilidade_catalogo")
      .insert(payload).select(COLUNAS).single();
    if (error) {
      if (error.code === "23505" || /duplicate|unique/i.test(String(error.message))) {
        return json({ erro: "Já existe uma habilidade com esse código." }, 400);
      }
      return erroBanco(error);
    }
    return json({ habilidade: mapear(data) });
  }

  return json({ erro: "Ação não reconhecida." }, 400);
});
