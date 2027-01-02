import { compararTextoAlfabetico } from './ordenacao';
import { getSupabaseClient, isSupabaseReady } from './supabase';
import { limparMensagemTecnica } from './mensagemLimpa';

// Cadastro Escolar e Renovação: tabelas fechadas no servidor, acessadas
// só pela Edge Function admin-cadastro-escolar. Link público confere o
// token; secretaria confere sessão, papel e escola lá no servidor.
// O envio público exige conta do responsável (e-mail + senha forte),
// reaproveitando responsaveis_sialuno por CPF/e-mail sem duplicar, e
// devolve protocolo único + código secreto do comprovante (no banco
// fica só o hash). Comprovante online só abre com protocolo + código.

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

export const SITUACOES_CADASTRO = [
  'Pendente',
  'Em análise',
  'Aprovada',
  'Rejeitada',
  'Correção solicitada',
  'Comparecer presencialmente',
] as const;

export const UFS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS',
  'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC',
  'SP', 'SE', 'TO',
];

// ---------- Máscaras iguais às do Incluir aluno ----------
export const somenteDigitos = (v: string) => String(v ?? '').replace(/\D/g, '');

export function mascaraCpf(v: string): string {
  const d = somenteDigitos(v).slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

export function mascaraTelefone(v: string): string {
  const d = somenteDigitos(v).slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : '';
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function mascaraData(v: string): string {
  const d = somenteDigitos(v).slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

export function mascaraCep(v: string): string {
  const d = somenteDigitos(v).slice(0, 8);
  if (d.length <= 5) return d;
  return `${d.slice(0, 5)}-${d.slice(5)}`;
}

/** Data guardada (AAAA-MM-DD ou DD/MM/AAAA) exibida em DD/MM/AAAA. */
export function dataParaExibir(v?: string | null): string {
  const s = String(v ?? '').trim();
  if (!s) return '';
  const iso = s.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  return mascaraData(s);
}

/** Erro específico da senha forte; '' quando está boa. */
export function erroSenhaForte(senha: string, confirmacao?: string): string {
  if (senha.length < 8) return 'A senha precisa ter pelo menos 8 caracteres.';
  if (!/[A-ZÀ-ÖØ-Þ]/.test(senha)) return 'A senha precisa ter pelo menos uma letra maiúscula.';
  if (!/[a-zà-öø-ÿ]/.test(senha)) return 'A senha precisa ter pelo menos uma letra minúscula.';
  if (!/\d/.test(senha)) return 'A senha precisa ter pelo menos um número.';
  if (!/[^A-Za-zÀ-ÖØ-öø-ÿ0-9]/.test(senha)) return 'A senha precisa ter pelo menos um símbolo (ex.: ! @ # $ %).';
  if (confirmacao !== undefined && senha !== confirmacao) {
    return 'A confirmação está diferente da senha. Digite a mesma senha nos dois campos.';
  }
  return '';
}

export interface EnderecoEstruturado {
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  municipio: string;
  uf: string;
}

export const enderecoVazio = (): EnderecoEstruturado => ({
  cep: '', logradouro: '', numero: '', complemento: '',
  bairro: '', municipio: '', uf: '',
});

export function formatarEndereco(e?: Partial<EnderecoEstruturado> | null, textoAntigo = ''): string {
  if (!e || (!e.logradouro && !e.cep)) return textoAntigo || '';
  const rua = [e.logradouro, e.numero].filter(Boolean).join(', ');
  const partes = [
    rua,
    e.complemento || '',
    e.bairro || '',
    [e.municipio, e.uf].filter(Boolean).join(' - '),
    e.cep ? `CEP ${mascaraCep(e.cep)}` : '',
  ].filter(Boolean);
  return partes.join(' · ');
}

export interface FiliacaoCadastro {
  nome: string;
  cpf: string;
  dataNascimento: string;
  mesmoEndereco: boolean;
  endereco: string;
  enderecoEstruturado: EnderecoEstruturado;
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
  enderecoEstruturado: EnderecoEstruturado;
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

export interface ContaResponsavel {
  email: string;
  senha: string;
  confirmacaoSenha: string;
}

export interface ComprovanteCadastro {
  protocolo: string;
  codigo: string;
  escolaNome: string;
  anoLetivo: number;
  situacao: string;
  motivoAnalise: string;
  responsavelEmail: string;
  criadoEm: string;
  dados: DadosSolicitacao;
}

export interface SolicitacaoCadastro {
  id: string;
  protocolo: string;
  responsavelId: string;
  responsavelEmail: string;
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

export const enviarCadastroPublico = (
  token: string, dados: DadosSolicitacao, conta: ContaResponsavel,
) => chamar({ acao: 'publico-enviar', token, dados, conta });

/** Comprovante online: só com protocolo + código secreto do QR. */
export const comprovanteCadastroPublico = (protocolo: string, codigo: string) =>
  chamar({ acao: 'publico-comprovante', protocolo, codigo });

export const urlComprovanteCadastro = (protocolo: string, codigo: string) =>
  `${window.location.origin}/cadastro-escolar/comprovante`
  + `?protocolo=${encodeURIComponent(protocolo)}&codigo=${encodeURIComponent(codigo)}`;

export type SituacaoPrazoCadastro = 'sem-prazo' | 'antes' | 'aberto' | 'encerrado';

export interface PrazoCadastro {
  prazoInicio: string | null;
  prazoFim: string | null;
  prazoSituacao: SituacaoPrazoCadastro;
  prazoMensagem: string;
}

export const statusLinkCadastro = (escolaId: string, anoLetivo: number) =>
  chamar({ acao: 'link-status', escolaId, anoLetivo });

/** Salva o prazo (início/fim AAAA-MM-DD) ou remove com os dois vazios. */
export const salvarPrazoCadastro = (
  escolaId: string, anoLetivo: number,
  prazoInicio: string | null, prazoFim: string | null,
) => chamar({ acao: 'prazo-salvar', escolaId, anoLetivo, prazoInicio, prazoFim });

export const gerarLinkCadastro = (escolaId: string, anoLetivo: number) =>
  chamar({ acao: 'link-gerar', escolaId, anoLetivo });

export const desativarLinkCadastro = (escolaId: string, anoLetivo: number) =>
  chamar({ acao: 'link-desativar', escolaId, anoLetivo });

export const listarSolicitacoes = async (escolaId: string, anoLetivo: number, situacao = '') => {
  const res = await chamar({ acao: 'listar', escolaId, anoLetivo, situacao });
  if (Array.isArray(res.data?.solicitacoes)) {
    res.data.solicitacoes = res.data.solicitacoes.slice().sort((a: any, b: any) =>
      compararTextoAlfabetico(a.dados?.nomeCompleto, b.dados?.nomeCompleto) ||
      compararTextoAlfabetico(a.protocolo, b.protocolo));
  }
  return res;
};

export type DecisaoAnalise =
  | 'iniciar-analise' | 'aprovar' | 'rejeitar' | 'correcao' | 'comparecer';

export const analisarSolicitacao = (
  escolaId: string, id: string, decisao: DecisaoAnalise, motivo = '',
) => chamar({ acao: 'analisar', escolaId, id, decisao, motivo });

export const previaRenovacao = async (escolaId: string, anoOrigem: number, anoDestino: number) => {
  const res = await chamar({ acao: 'renovacao-previa', escolaId, anoOrigem, anoDestino });
  const lista = res.data?.itens ?? res.data?.previa ?? res.data?.alunos;
  if (Array.isArray(lista)) {
    lista.sort((a: any, b: any) => compararTextoAlfabetico(a.alunoNome, b.alunoNome) ||
      compararTextoAlfabetico(a.alunoId, b.alunoId));
  }
  return res;
};

export const efetivarRenovacao = (
  escolaId: string, anoOrigem: number, anoDestino: number, alunoIds: string[],
) => chamar({ acao: 'renovacao-efetivar', escolaId, anoOrigem, anoDestino, alunoIds });
