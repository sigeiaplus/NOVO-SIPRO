// Edge Function: encerramento do ano letivo da escola (Matriz > Ano Letivo).
// A tabela anos_letivos_encerrados é fechada (RLS sem policy). Aqui o
// servidor confere sessão, papel (secretaria/admin/diretor) e escola antes
// de consultar o resumo ou encerrar. O encerramento em si é atômico na
// função do banco: reconfere pendências, fecha todas as divisões abertas
// e registra o ano. Nenhuma policy nova é criada.
import { createClient } from "jsr:@supabase/supabase-js@2";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: cors });
const PAPEIS = ["secretaria", "admin", "diretor"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "método não permitido" }, 405);
  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  if (!token) return json({ erro: "sessão inválida" }, 401);
  const { data: { user }, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !user) return json({ erro: "sessão inválida" }, 401);

  let body: any = {};
  try { body = await req.json(); } catch { /* corpo vazio */ }
  const escolaId = String(body?.escola_id ?? "");
  const acao = String(body?.acao ?? "status");
  let periodoId = String(body?.periodo_letivo_id ?? "");
  if (!escolaId) return json({ erro: "escola é obrigatória" }, 400);
  if (!["status", "situacao", "encerrar"].includes(acao)) {
    return json({ erro: "ação inválida" }, 400);
  }

  // Vínculos: fonte nova perfil_usuario + perfil; reserva antiga
  // perfis_usuarios só sem vínculo novo, sem misturar as fontes.
  let perfis: { papel: string; escola_id: string | null }[] = [];
  const { data: vinculos, error: errVinculos } = await admin
    .from("perfil_usuario")
    .select("escola_id,perfil(nivel_acesso,ativo)")
    .eq("auth_uid", user.id)
    .eq("ativo", true);
  if (errVinculos) return json({ erro: "não foi possível validar o vínculo" }, 500);
  perfis = (vinculos ?? [])
    .filter((v: any) => v.perfil?.ativo !== false)
    .map((v: any) => ({
      papel: String(v.perfil?.nivel_acesso ?? "").toLowerCase(),
      escola_id: v.escola_id,
    }));
  if (!perfis.length) {
    const { data: antigos, error: errAntigos } = await admin
      .from("perfis_usuarios")
      .select("papel,escola_id")
      .eq("auth_uid", user.id)
      .eq("ativo", true);
    if (errAntigos) return json({ erro: "não foi possível validar o vínculo" }, 500);
    perfis = (antigos ?? []).map((p: any) => ({
      papel: String(p.papel ?? "").toLowerCase(),
      escola_id: p.escola_id,
    }));
  }
  const autorizado = perfis.some((p) =>
    PAPEIS.includes(p.papel) &&
    (String(p.escola_id ?? "") === escolaId || (p.papel === "admin" && !p.escola_id))
  );
  if (!autorizado) {
    return json({ erro: "Usuário sem acesso autorizado ao SIREDE nesta escola." }, 403);
  }

  const [periodosRes, encerradosRes, bloqueadoRes] = await Promise.all([
    admin.from("periodos_letivos")
      .select("id,nome,ano_administrativo,data_inicial,data_final,situacao")
      .eq("escola_id", escolaId)
      .order("ano_administrativo", { ascending: false }),
    admin.from("anos_letivos_encerrados")
      .select("periodo_letivo_id,ano_letivo,encerrado_em")
      .eq("escola_id", escolaId)
      .order("ano_letivo", { ascending: false }),
    admin.rpc("ano_bloqueado_escola", { p_escola_id: escolaId }),
  ]);
  if (periodosRes.error || encerradosRes.error || bloqueadoRes.error) {
    return json({ erro: "Não foi possível conferir o ano letivo agora." }, 500);
  }
  const periodos = periodosRes.data ?? [];
  const encerrados = encerradosRes.data ?? [];
  const encerradosIds = new Set(encerrados.map((e: any) => String(e.periodo_letivo_id)));
  const situacao = {
    periodos,
    encerrados,
    ano_bloqueado: bloqueadoRes.data ?? null,
  };
  if (acao === "situacao") return json({ ok: true, ...situacao });

  if (!periodoId) {
    const aberto = periodos.find((p: any) => !encerradosIds.has(String(p.id)));
    periodoId = String((aberto ?? periodos[0])?.id ?? "");
  }
  if (!periodoId) {
    return json({
      ok: true,
      ...situacao,
      periodo: null,
      encerrado: false,
      pode_encerrar: false,
      pendencias: [{
        tipo: "periodo",
        titulo: "Nenhum período letivo cadastrado",
        detalhe: "Cadastre o período letivo da escola antes de encerrar o ano.",
        quantidade: 1,
        acao_view: "matriz-periodo",
        acao_rotulo: "Abrir Período Letivo",
      }],
      resumo: {
        turmas: 0, turmas_fechadas: 0, alunos: 0, alunos_encerrados: 0,
        divisoes: 0, fechamentos_total: 0, fechamentos_fechados: 0,
        fechamentos_abertos: 0, pendencias_total: 1,
      },
    });
  }

  if (acao === "encerrar") {
    const { data, error } = await admin.rpc("encerrar_ano_letivo_escola", {
      p_escola_id: escolaId,
      p_periodo_id: periodoId,
      p_usuario_id: user.id,
    });
    if (error) {
      const mensagem = /pendências/i.test(error.message)
        ? "Ainda há pendências na escola. Resolva todas antes de encerrar o ano letivo."
        : "Não foi possível encerrar o ano letivo agora.";
      return json({ erro: mensagem }, 409);
    }
    const { data: bloqueado } = await admin.rpc("ano_bloqueado_escola", {
      p_escola_id: escolaId,
    });
    return json({ ok: true, ...situacao, ano_bloqueado: bloqueado ?? null, ...data });
  }

  const { data, error } = await admin.rpc("resumo_encerramento_ano_letivo", {
    p_escola_id: escolaId,
    p_periodo_id: periodoId,
  });
  if (error) return json({ erro: "Não foi possível conferir as pendências agora." }, 500);
  return json({ ok: true, ...situacao, ...data });
});
