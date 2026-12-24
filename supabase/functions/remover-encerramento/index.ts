// Edge Function: remover encerramento do ano letivo (lixeira do Encerramento).
// A tabela encerramentos_ano_letivo não aceita DELETE direto do cliente
// (403 do RLS), então a remoção é feita aqui, no servidor, com service_role,
// depois de conferir sessão, papel (secretaria/admin/diretor) e escola.
// A justificativa mora na própria linha: remover a linha remove os dois.
// Nenhuma policy nova é criada e o RLS continua como está.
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
  const encerramentoId = String(body?.encerramento_id ?? "");
  if (!escolaId || !encerramentoId) {
    return json({ erro: "escola e encerramento são obrigatórios" }, 400);
  }

  // Vínculos da conta: fonte nova perfil_usuario + perfil; reserva antiga
  // perfis_usuarios só se a conta ainda não tem vínculo novo (mesma regra
  // da função meus-vinculos, nunca mistura as duas fontes).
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

  const { data, error } = await admin
    .from("encerramentos_ano_letivo")
    .delete()
    .eq("id", encerramentoId)
    .eq("escola_id", escolaId)
    .select("id");
  if (error) return json({ erro: `Erro ao remover o encerramento: ${error.message}` }, 500);
  if (!data || data.length === 0) {
    return json({ erro: "Encerramento não encontrado nesta escola. Nada foi apagado." }, 404);
  }
  return json({ ok: true, removido: data[0].id });
});
