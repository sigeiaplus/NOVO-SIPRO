// Edge Function: Documentos do SIREDE (Pedagógico).
//
// A tabela `documentos_emissoes` é fechada (RLS sem policy). Aqui o
// servidor confere sessão, papel (secretaria/diretor/admin) e escola
// antes de listar ou registrar o histórico de emissões, que guarda
// somente documento, data e horário.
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

const DOCUMENTOS = [
  "Declaração de Matrícula",
  "Declaração de Escolaridade",
  "Boletim Escolar",
  "Histórico Escolar",
  "Declaração de Transferência",
  "Dados Gerais",
  "Certificado de Conclusão / Diploma",
  "Declaração de Frequência",
];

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

  if (acao === "registrar_emissao") {
    const documento = texto(body.documento);
    if (!DOCUMENTOS.includes(documento)) {
      return json({ erro: "Documento não reconhecido." }, 400);
    }
    const quantidade = Math.min(500, Math.max(1, Number(body.quantidade) || 1));
    const linhas = Array.from({ length: quantidade }, () => ({
      escola_id: escolaId,
      documento,
    }));
    const { error } = await admin.from("documentos_emissoes").insert(linhas);
    if (error) return json({ erro: "Erro ao registrar a emissão no histórico." }, 500);
    return json({ ok: true, quantidade });
  }

  return json({ erro: "Ação não reconhecida." }, 400);
});
