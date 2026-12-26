import { getSupabaseClient, isSupabaseReady } from './supabase';

// Link de redefinição com confirmação de identidade. Quem abre ainda
// não tem sessão: a conferência inteira é no servidor, na Edge
// Function `redefinir-senha-identidade`. Senha nunca é guardada aqui.

export interface PerguntaIdentidade {
  id: string;
  tipo: string;
  enunciado: string;
  opcoes: { id: string; rotulo: string }[];
}

async function chamar(body: Record<string, unknown>) {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { data: null as any, error: 'Sistema indisponível no momento. Tente novamente.' };
  }
  const { data, error } = await client.functions.invoke('redefinir-senha-identidade', { body });
  if (error) {
    let mensagem = '';
    try {
      const contexto = (error as any)?.context;
      if (contexto && typeof contexto.json === 'function') {
        const corpo = await contexto.clone().json().catch(() => null);
        mensagem = String(corpo?.erro ?? '');
      }
    } catch { /* mantém mensagem genérica */ }
    return {
      data: null,
      error: mensagem ||
        'Este link não está mais válido. Procure a secretaria da escola para gerar um novo link.',
    };
  }
  if (data?.erro) return { data: null, error: String(data.erro) };
  return { data, error: null };
}

export async function iniciarRedefinicao(token: string) {
  const { data, error } = await chamar({ acao: 'iniciar', token });
  return {
    perguntas: (data?.perguntas ?? []) as PerguntaIdentidade[],
    expiraEm: (data?.expiraEm ?? '') as string,
    error,
  };
}

export async function confirmarIdentidade(
  token: string,
  dados: { cpf: string; nome: string; dataNascimento: string; respostas: Record<string, string> },
) {
  const { data, error } = await chamar({ acao: 'confirmar_identidade', token, ...dados });
  return { verificacao: (data?.verificacao ?? '') as string, error };
}

export async function definirNovaSenha(token: string, verificacao: string, senha: string) {
  const { error } = await chamar({ acao: 'definir_senha', token, verificacao, senha });
  return { success: !error, error };
}

export function faltasSenha(senha: string): string[] {
  const faltas: string[] = [];
  if (senha.length < 8) faltas.push('pelo menos 8 caracteres');
  if (!/[A-Z]/.test(senha)) faltas.push('uma letra maiúscula');
  if (!/[a-z]/.test(senha)) faltas.push('uma letra minúscula');
  if (!/\d/.test(senha)) faltas.push('um número');
  if (!/[#\-@!&*]/.test(senha)) faltas.push('um símbolo (# - @ ! & *)');
  return faltas;
}

export function senhaForte(senha: string): boolean {
  return faltasSenha(senha).length === 0;
}
