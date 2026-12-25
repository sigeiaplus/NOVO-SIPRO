// Edge Function: faltas pendentes da divisão atual no servidor.
// Tabela faltas_pendentes fechada (RLS sem policy): listar, salvar e
// marcar aplicadas só aqui, conferindo sessão, papel e escola.
import { createClient } from "jsr:@supabase/supabase-js@2";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
const PAPEIS = ["secretaria", "admin", "diretor"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const datasValidas = (v: unknown) =>
  Array.isArray(v) ? [...new Set(v.map(String).filter((d) => DATA.test(d)))].sort() : [];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "método não permitido" }, 405);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  if (!token) return json({ erro: "sessão inválida" }, 401);
  const { data: { user }, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !user) return json({ erro: "sessão inválida" }, 401);
  let body: any = {};
  try { body = await req.json(); } catch { /* vazio */ }
  const acao = String(body?.acao ?? "");
  const escolaId = String(body?.escola_id ?? "");
  const turmaId = String(body?.turma_id ?? "");
  const divisaoId = String(body?.divisao_id ?? "");
  if (!UUID.test(escolaId) || !UUID.test(turmaId) || !divisaoId) {
    return json({ erro: "escola, turma e divisão são obrigatórias" }, 400);
  }
  // Vínculos: perfil_usuario + perfil; reserva perfis_usuarios só sem vínculo novo.
  let perfis: { papel: string; escola_id: string | null }[] = [];
  const { data: vinculos, error: errVinculos } = await admin
    .from("perfil_usuario").select("escola_id,perfil(nivel_acesso,ativo)")
    .eq("auth_uid", user.id).eq("ativo", true);
  if (errVinculos) return json({ erro: "não foi possível validar o vínculo" }, 500);
  perfis = (vinculos ?? []).filter((v: any) => v.perfil?.ativo !== false)
    .map((v: any) => ({ papel: String(v.perfil?.nivel_acesso ?? "").toLowerCase(), escola_id: v.escola_id }));
  if (!perfis.length) {
    const { data: antigos, error: errAntigos } = await admin
      .from("perfis_usuarios").select("papel,escola_id").eq("auth_uid", user.id).eq("ativo", true);
    if (errAntigos) return json({ erro: "não foi possível validar o vínculo" }, 500);
    perfis = (antigos ?? []).map((p: any) => ({ papel: String(p.papel ?? "").toLowerCase(), escola_id: p.escola_id }));
  }
  const autorizado = perfis.some((p) => PAPEIS.includes(p.papel) &&
    (String(p.escola_id ?? "") === escolaId || (p.papel === "admin" && !p.escola_id)));
  if (!autorizado) return json({ erro: "Usuário sem acesso autorizado ao SIREDE nesta escola." }, 403);
  const { data: turma } = await admin.from("turmas").select("id,escola_id").eq("id", turmaId).maybeSingle();
  if (!turma || String(turma.escola_id) !== escolaId) return json({ erro: "Turma não encontrada nesta escola." }, 404);

  if (acao === "listar") {
    const { data, error } = await admin.from("faltas_pendentes")
      .select("id,aluno_id,turma_id,turma_disciplina_id,divisao_id,divisao_ordem,datas,datas_remover,digitadas,replica,atualizado_em")
      .eq("escola_id", escolaId).eq("turma_id", turmaId).eq("divisao_id", divisaoId)
      .is("aplicado_em", null).order("atualizado_em");
    if (error) return json({ erro: `Erro ao listar faltas pendentes: ${error.message}` }, 500);
    return json({ ok: true, pendentes: data ?? [] });
  }

  if (acao === "salvar") {
    const pend = body?.pendente ?? {};
    const alunoId = String(pend.aluno_id ?? "");
    const tdId = String(pend.turma_disciplina_id ?? "");
    if (!UUID.test(alunoId) || !UUID.test(tdId)) return json({ erro: "aluno e disciplina são obrigatórios" }, 400);
    const [{ data: td }, { data: aluno }] = await Promise.all([
      admin.from("turma_disciplinas").select("id,turma_id").eq("id", tdId).maybeSingle(),
      admin.from("alunos").select("id,escola_id").eq("id", alunoId).maybeSingle(),
    ]);
    if (!td || String(td.turma_id) !== turmaId) return json({ erro: "Disciplina não encontrada nesta turma." }, 404);
    if (!aluno || (aluno.escola_id && String(aluno.escola_id) !== escolaId)) {
      return json({ erro: "Aluno não encontrado nesta escola." }, 404);
    }
    const datas = datasValidas(pend.datas);
    const datasRemover = datasValidas(pend.datas_remover);
    const digitadas = Math.max(0, Math.floor(Number(pend.digitadas) || 0));
    const { data: existente, error: errBusca } = await admin.from("faltas_pendentes").select("id")
      .eq("aluno_id", alunoId).eq("turma_disciplina_id", tdId).eq("divisao_id", divisaoId)
      .is("aplicado_em", null).maybeSingle();
    if (errBusca) return json({ erro: `Erro ao salvar falta pendente: ${errBusca.message}` }, 500);
    if (!datas.length && !datasRemover.length && digitadas === 0) {
      if (existente) {
        const { error } = await admin.from("faltas_pendentes").delete().eq("id", existente.id);
        if (error) return json({ erro: `Erro ao remover falta pendente: ${error.message}` }, 500);
      }
      return json({ ok: true, removida: true });
    }
    const registro = {
      escola_id: escolaId, turma_id: turmaId, turma_disciplina_id: tdId, aluno_id: alunoId,
      divisao_id: divisaoId, divisao_ordem: Math.floor(Number(pend.divisao_ordem) || 0),
      datas, datas_remover: datasRemover, digitadas, replica: !!pend.replica,
      criado_por: user.id, atualizado_em: new Date().toISOString(),
    };
    const query = existente
      ? admin.from("faltas_pendentes").update(registro).eq("id", existente.id)
      : admin.from("faltas_pendentes").insert(registro);
    const { data, error } = await query.select("id,atualizado_em").single();
    if (error) return json({ erro: `Erro ao salvar falta pendente: ${error.message}` }, 500);
    return json({ ok: true, pendente: data });
  }

  if (acao === "aplicadas") {
    const { data, error } = await admin.from("faltas_pendentes")
      .update({ aplicado_em: new Date().toISOString() })
      .eq("escola_id", escolaId).eq("turma_id", turmaId).eq("divisao_id", divisaoId)
      .is("aplicado_em", null).select("id");
    if (error) return json({ erro: `Erro ao marcar faltas aplicadas: ${error.message}` }, 500);
    return json({ ok: true, aplicadas: data?.length ?? 0 });
  }

  return json({ erro: "ação inválida" }, 400);
});
