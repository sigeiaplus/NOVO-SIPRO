// Autorização da secretaria pelo vínculo real, não só pelo ID legado salvo.
//
// O login guardado no navegador (sipro_user) pode carregar um ID antigo
// (de professor ou da conta Auth) que não existe em public.users; era isso
// que fazia o Encerramento responder "Usuário sem acesso autorizado"
// mesmo com a sessão válida e o vínculo de secretaria correto.
// A conferência certa é no servidor: a Edge Function meus-vinculos lê
// perfis_usuarios com o auth_uid da sessão e devolve só os vínculos do
// próprio usuário. Aqui aceitamos secretaria/admin/diretor vinculado à
// escola da operação. Nenhuma policy nova, RLS continua como está.
import { garantirSessaoAuth, getSupabaseClient, isSupabaseReady } from './supabase';

export interface AcessoSecretaria {
  ok: boolean;
  papel: string | null;
  nome: string | null;
  authUid: string | null;
  erro: string | null;
}

const PAPEIS = ['secretaria', 'admin', 'diretor'];

/**
 * Escola do vínculo real no servidor, para quando o login salvo no
 * navegador está sem escola ou com uma escola que não existe mais.
 * Sem escolher escola de outra pessoa: se há mais de uma escola
 * vinculada e a preferida não está entre elas, devolve null em vez
 * de abrir a primeira da lista.
 */
export async function resolverEscolaDoVinculo(escolaPreferida?: string | null): Promise<string | null> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return null;
  const sessao = await garantirSessaoAuth();
  if (!sessao) return null;
  try {
    const { data, error } = await client.functions.invoke('meus-vinculos', { body: {} });
    if (error || !Array.isArray(data?.perfis)) return null;
    const escolaIds = [...new Set(
      data.perfis
        .filter((p: any) => {
          const papel = String(p?.papel ?? '').toLowerCase();
          if (!PAPEIS.includes(papel)) return false;
          const portal = String(p?.portal ?? p?.sistema ?? p?.portal_acesso ?? '').toLowerCase();
          return !portal || portal.includes('sirede') || portal.includes('sipro');
        })
        .map((p: any) => (p?.escola_id ? String(p.escola_id) : ''))
        .filter(Boolean),
    )];
    if (escolaPreferida && escolaIds.includes(String(escolaPreferida))) {
      return String(escolaPreferida);
    }
    return escolaIds.length === 1 ? escolaIds[0] : null;
  } catch {
    return null;
  }
}

export async function validarAcessoSecretaria(escolaId?: string | null): Promise<AcessoSecretaria> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { ok: false, papel: null, nome: null, authUid: null, erro: 'Sistema indisponível no momento.' };
  }
  const sessao = await garantirSessaoAuth();
  if (!sessao) {
    return {
      ok: false, papel: null, nome: null, authUid: null,
      erro: 'Sessão não estabelecida. Entre de novo pelo SIGEIA-AUTH e tente outra vez.',
    };
  }
  const { data, error } = await client.functions.invoke('meus-vinculos', { body: {} });
  if (error || !Array.isArray(data?.perfis)) {
    return { ok: false, papel: null, nome: null, authUid: sessao.user?.id ?? null, erro: 'Não foi possível validar o seu vínculo. Tente novamente.' };
  }
  const perfil = data.perfis.find((p: any) => {
    const papel = String(p?.papel ?? '').toLowerCase();
    if (!PAPEIS.includes(papel)) return false;
    if (!escolaId) return true;
    if (papel === 'admin' && !p?.escola_id) return true;
    return String(p?.escola_id ?? '') === String(escolaId);
  });
  if (!perfil) {
    return { ok: false, papel: null, nome: data?.nome ?? null, authUid: sessao.user?.id ?? null, erro: 'Usuário sem acesso autorizado ao SIREDE nesta escola.' };
  }
  return {
    ok: true,
    papel: String(perfil.papel).toLowerCase(),
    nome: data?.nome ?? null,
    authUid: sessao.user?.id ?? null,
    erro: null,
  };
}
