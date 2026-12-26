import { getSupabaseClient, isSupabaseReady } from './supabase';
import { limparMensagemTecnica } from './mensagemLimpa';

// Cadastro Escolar e Renovação: tabelas fechadas no servidor, acessadas
// só pela Edge Function admin-cadastro-escolar. Link público confere o
// token; secretaria confere sessão, papel e escola lá no servidor.

export const ETAPAS_AGREGADAS = [
  'Educação Infantil',
  'Ensino Fundamental',
  'Ensino Médio',
  'Multi e correção de fluxo',
] as const;

export const ETAPAS_ENSINO: Record<string, string[]> = {
  'Educação Infantil': ['Creche', 'Pré-escola', 'Unificada'],
  'Ensino Fundamental': ['1º ano', '2º ano', '3º ano', '4º ano', '5º ano', '6º ano', '7º ano', '8º ano', '9º ano'],
  'Ensino Médio': ['1ª série', '2ª série', '3ª série', '4ª série'],
  'Multi e correção de fluxo': ['Multietapa', 'Multi', 'Correção de fluxo'],
};

export const TURNOS_CADASTRO = ['Manhã', 'Tarde', 'Noite', 'Integral', 'Outros'];

export interface FiliacaoCadastro {
  nome: string;
  cpf: string;
  dataNascimento: string;
  mesmoEndereco: boolean;
  endereco: string;
  parentesco: string;
  telefone: string;
}

export interface DadosSolicitacao {
  nomeCompleto: string;
  dataNascimento: string;
  cpf: string;
  etapaAgregada: string;
  etapaEnsino: string;
  turno: string;
  filiacao1: FiliacaoCadastro;
  filiacao2: FiliacaoCadastro | null;
  endereco: string;
  escolaAnterior: string;
  possuiDeficiencia: boolean;
  deficienciaDetalhe: string;
  possuiIrmaoEstuda: boolean;
  irmao: {
    escola: string;
    dataNascimento: string;
    serieAtual: string;
    cpf: string;
    necessidade: string;
  } | null;
  observacao: string;
}

export interface SolicitacaoCadastro {
  id: string;
  anoLetivo: number;
  dados: DadosSolicitacao;
  situacao: string;
  motivoAnalise: string;
  alunoId: string;
  matriculaId: string;
  historico: any[];
  analisadoPorNome: string;
  analisadoEm: string;
  criadoEm: string;
}

export interface ItemPreviaRenovacao {
  matriculaOrigemId: string;
  alunoId: string;
  alunoNome: string;
  situacaoOrigem: string;
  resultado: string;
  tipoEnsino: string;
  etapaAgregadaOrigem: string;
  etapaEnsinoOrigem: string;
  turno: string;
  etapaAgregadaDestino: string;
  etapaEnsinoDestino: string;
  elegivel: boolean;
  motivo: string;
}

async function chamar(body: Record<string, unknown>) {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { data: null as any, error: 'Sistema indisponível no momento. Tente novamente.' };
  }
  const { data, error } = await client.functions.invoke('admin-cadastro-escolar', { body });
  if (error) {
    let msg = String((error as any)?.message || '');
    try {
      const corpo = await (error as any)?.context?.json?.();
      if (corpo?.erro) msg = String(corpo.erro);
    } catch {}
    return { data: null, error: limparMensagemTecnica(msg) || 'Erro ao comunicar com o servidor. Tente novamente.' };
  }
  if (data?.erro) return { data: null, error: String(data.erro) };
  return { data, error: null as string | null };
}

export const infoCadastroPublico = (token: string) =>
  chamar({ acao: 'publico-info', token });

export const enviarCadastroPublico = (token: string, dados: DadosSolicitacao) =>
  chamar({ acao: 'publico-enviar', token, dados });

export const statusLinkCadastro = (escolaId: string, anoLetivo: number) =>
  chamar({ acao: 'link-status', escolaId, anoLetivo });

export const gerarLinkCadastro = (escolaId: string, anoLetivo: number) =>
  chamar({ acao: 'link-gerar', escolaId, anoLetivo });

export const desativarLinkCadastro = (escolaId: string, anoLetivo: number) =>
  chamar({ acao: 'link-desativar', escolaId, anoLetivo });

export const listarSolicitacoes = (escolaId: string, anoLetivo: number, situacao = '') =>
  chamar({ acao: 'listar', escolaId, anoLetivo, situacao });

export const analisarSolicitacao = (
  escolaId: string, id: string, decisao: 'aprovar' | 'rejeitar' | 'correcao', motivo = '',
) => chamar({ acao: 'analisar', escolaId, id, decisao, motivo });

export const previaRenovacao = (escolaId: string, anoOrigem: number, anoDestino: number) =>
  chamar({ acao: 'renovacao-previa', escolaId, anoOrigem, anoDestino });

export const efetivarRenovacao = (
  escolaId: string, anoOrigem: number, anoDestino: number, alunoIds: string[],
) => chamar({ acao: 'renovacao-efetivar', escolaId, anoOrigem, anoDestino, alunoIds });
