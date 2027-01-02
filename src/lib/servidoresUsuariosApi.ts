import { getSupabaseClient, isSupabaseReady } from './supabase';
import { limparMensagemTecnica } from './mensagemLimpa';
import { maiusculasBanco } from './maiusculas';
import { comCacheCarga, invalidarCacheCarga } from './cacheCarga';

// Servidores e Usuários passam pela Edge Function
// `admin-servidores-usuarios`: as tabelas são fechadas (RLS sem
// policy) e o servidor confere sessão, papel e escola. Sem senha
// no cliente, nunca.

export interface EnderecoPessoa {
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  municipio: string;
  uf: string;
}

export const enderecoPessoaVazio = (): EnderecoPessoa => ({
  cep: '', logradouro: '', numero: '', complemento: '', bairro: '', municipio: '', uf: '',
});

export interface SocioAdministrador {
  nome: string;
  dataNascimento: string;
  cpf: string;
  estadoCivil: string;
  naturalidade: string;
  naturalidadeCidade: string;
  naturalidadeUf: string;
  endereco: EnderecoPessoa;
}

export const socioVazio = (): SocioAdministrador => ({
  nome: '', dataNascimento: '', cpf: '', estadoCivil: '', naturalidade: '', naturalidadeCidade: '', naturalidadeUf: '',
  endereco: enderecoPessoaVazio(),
});

export interface Servidor {
  id: string;
  escolaId: string;
  tipoDocumento: 'CPF' | 'CNPJ';
  documento: string;
  nome: string;
  dataNascimento: string;
  naturalidade: string;
  naturalidadeCidade: string;
  naturalidadeUf: string;
  estadoCivil: string;
  nomeFantasia: string;
  dataAbertura: string;
  situacaoCnpj: string;
  socioAdministrador: SocioAdministrador;
  endereco: EnderecoPessoa;
  cargos: string[];
  turnos: string[];
  email: string;
  telefone1: string;
  telefone2: string;
  formacao: string;
  formacaoTipo: string;
  registro: string; // registro profissional, ex.: do diretor nos documentos
  vinculoTipo: string;
  situacao: string;
}

export function servidorVazio(escolaId: string): Servidor {
  return {
    id: '', escolaId, tipoDocumento: 'CPF', documento: '', nome: '',
    dataNascimento: '', naturalidade: '', naturalidadeCidade: '', naturalidadeUf: '', estadoCivil: '', nomeFantasia: '',
    dataAbertura: '', situacaoCnpj: '', socioAdministrador: socioVazio(),
    endereco: enderecoPessoaVazio(), cargos: [], turnos: [], email: '',
    telefone1: '', telefone2: '', formacao: '', formacaoTipo: '', registro: '',
    vinculoTipo: '', situacao: 'Ativo',
  };
}

export interface UsuarioAcesso {
  id: string;
  escolaId: string;
  servidorId: string;
  nome: string;
  documento: string;
  dataNascimento: string;
  sistemas: string[];
  situacao: string;
  cargos: string[];
  email: string;
  cpfPendente?: boolean;
  temPerfil?: boolean;
  temAuth?: boolean;
  convitePendente?: boolean;
  estadoAcesso?: string;
}

export function usuarioVazio(escolaId: string): UsuarioAcesso {
  return {
    id: '', escolaId, servidorId: '', nome: '', documento: '',
    dataNascimento: '', sistemas: [], situacao: 'Ativo', cargos: [], email: '',
  };
}

export const CARGOS_SERVIDOR = [
  'Gestor(a)/Secretário(a)',
  'Supervisor(a)/Coordenador(a)',
  'Professor(a)',
  'Outros',
];
export const TURNOS_SERVIDOR = ['Manhã', 'Tarde', 'Noite', 'Integral', 'Outros'];
export const SITUACOES_PESSOA = ['Ativo', 'Inativo temporariamente', 'Inativo'];
export const VINCULOS_SERVIDOR = ['Contratado', 'Substituto', 'Efetivo'];
export const ESTADOS_CIVIS = ['Solteiro(a)', 'Casado(a)', 'Divorciado(a)', 'Viúvo(a)', 'União estável', 'Outro'];
export const FORMACOES_TIPO = [
  'Ensino fundamental', 'Ensino médio', 'Técnico', 'Graduação',
  'Especialização', 'Mestrado', 'Doutorado', 'Pós-doutorado', 'Outro',
];

export const UFS_NATURALIDADE = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS',
  'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC',
  'SP', 'SE', 'TO',
];

/** Naturalidade antiga "CIDADE/UF" (ou "CIDADE - UF") vira cidade + UF. */
export function separarNaturalidade(valor: string): { cidade: string; uf: string } {
  const texto = String(valor ?? '').trim();
  const m = /^(.*?)[\s]*[/\-,][\s]*([A-Za-z]{2})$/.exec(texto)
    || /^(.*\S)\s+([A-Za-z]{2})$/.exec(texto);
  if (m && UFS_NATURALIDADE.includes(m[2].toUpperCase())) {
    return { cidade: m[1].trim(), uf: m[2].toUpperCase() };
  }
  return { cidade: texto, uf: '' };
}

/** Cidade + UF salvam combinados uma vez só: "CIDADE/UF". */
export function juntarNaturalidade(cidade: string, uf: string, antigo = ''): string {
  const c = maiusculasBanco(cidade || separarNaturalidade(antigo).cidade);
  const u = (uf || separarNaturalidade(antigo).uf).toUpperCase();
  if (!c) return '';
  return UFS_NATURALIDADE.includes(u) ? `${c}/${u}` : c;
}

const completarNaturalidade = <T extends { naturalidade: string; naturalidadeCidade: string; naturalidadeUf: string }>(p: T): T => {
  const sep = separarNaturalidade(p.naturalidade || '');
  return {
    ...p,
    naturalidadeCidade: p.naturalidadeCidade || sep.cidade,
    naturalidadeUf: p.naturalidadeUf || sep.uf,
  };
};

/** Sistema designado pelo cargo: professor -> SIDEGE; secretaria/gestão -> SIREDE. */
export function sistemasPeloCargo(cargos: string[]): string[] {
  const sistemas: string[] = [];
  if (cargos.some((c) => /gestor|secret|supervisor|coordenador/i.test(c))) sistemas.push('SIREDE');
  if (cargos.some((c) => /professor/i.test(c))) sistemas.push('SIDEGE');
  return sistemas;
}

export function somenteDigitos(valor: string): string {
  return String(valor ?? '').replace(/\D/g, '');
}

export function formatarDocumento(valor: string): string {
  const d = somenteDigitos(valor);
  if (d.length <= 11) {
    return d
      .replace(/^(\d{3})(\d)/, '$1.$2')
      .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/\.(\d{3})(\d)/, '.$1-$2');
  }
  return d
    .slice(0, 14)
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');
}

export function cpfValido(valor: string): boolean {
  const d = somenteDigitos(valor);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const digito = (base: string, peso: number) => {
    let soma = 0;
    for (let i = 0; i < base.length; i++) soma += Number(base[i]) * (peso - i);
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };
  return digito(d.slice(0, 9), 10) === Number(d[9]) && digito(d.slice(0, 10), 11) === Number(d[10]);
}

export function cnpjValido(valor: string): boolean {
  const d = somenteDigitos(valor);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const digito = (base: string) => {
    let soma = 0;
    let peso = base.length - 7;
    for (let i = 0; i < base.length; i++) {
      soma += Number(base[i]) * peso;
      peso = peso === 2 ? 9 : peso - 1;
    }
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  return digito(d.slice(0, 12)) === Number(d[12]) && digito(d.slice(0, 13)) === Number(d[13]);
}

async function chamarFuncao(body: Record<string, unknown>) {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { data: null as any, error: 'Sistema indisponível no momento. Tente novamente.' };
  }
  const { data, error } = await client.functions.invoke('admin-servidores-usuarios', { body });
  if (error) {
    // Erro real da função no servidor, sem mensagem genérica de migration.
    let msg = String((error as any)?.message || '');
    try {
      const corpo = await (error as any)?.context?.json?.();
      if (corpo?.erro) msg = String(corpo.erro);
    } catch { /* mantém a mensagem original */ }
    return { data: null, error: limparMensagemTecnica(msg) || 'Erro ao comunicar com o servidor. Tente novamente.' };
  }
  if (data?.erro) return { data: null, error: String(data.erro) };
  return { data, error: null };
}

const maiusculasEndereco = (e: EnderecoPessoa): EnderecoPessoa => ({
  cep: somenteDigitos(e.cep),
  logradouro: maiusculasBanco(e.logradouro),
  numero: maiusculasBanco(e.numero),
  complemento: maiusculasBanco(e.complemento),
  bairro: maiusculasBanco(e.bairro),
  municipio: maiusculasBanco(e.municipio),
  uf: maiusculasBanco(e.uf).slice(0, 2),
});

export async function fetchServidores(escolaId: string, opcoes?: { forcar?: boolean }) {
  return comCacheCarga(
    `servidores:${escolaId}`, 30_000,
    () => buscarServidores(escolaId),
    opcoes?.forcar,
  );
}

async function buscarServidores(escolaId: string) {
  const { data, error } = await chamarFuncao({ acao: 'listar_servidores', escolaId });
  const servidores = ((data?.servidores ?? []) as Servidor[]).map((servidor) => ({
    ...completarNaturalidade(servidor),
    socioAdministrador: completarNaturalidade(servidor.socioAdministrador),
  }));
  return { data: servidores, error };
}

export async function salvarServidor(servidor: Servidor) {
  const payload: Servidor = {
    ...servidor,
    documento: somenteDigitos(servidor.documento),
    nome: maiusculasBanco(servidor.nome.trim()),
    naturalidade: juntarNaturalidade(servidor.naturalidadeCidade, servidor.naturalidadeUf, servidor.naturalidade),
    nomeFantasia: maiusculasBanco(servidor.nomeFantasia),
    situacaoCnpj: maiusculasBanco(servidor.situacaoCnpj),
    endereco: maiusculasEndereco(servidor.endereco),
    socioAdministrador: {
      ...servidor.socioAdministrador,
      nome: maiusculasBanco(servidor.socioAdministrador.nome),
      cpf: somenteDigitos(servidor.socioAdministrador.cpf),
      naturalidade: juntarNaturalidade(servidor.socioAdministrador.naturalidadeCidade, servidor.socioAdministrador.naturalidadeUf, servidor.socioAdministrador.naturalidade),
      endereco: maiusculasEndereco(servidor.socioAdministrador.endereco),
    },
    email: servidor.email.trim().toLowerCase(),
    formacao: maiusculasBanco(servidor.formacao),
    registro: maiusculasBanco(servidor.registro),
  };
  const { data, error } = await chamarFuncao({ acao: 'salvar_servidor', escolaId: servidor.escolaId, servidor: payload });
  if (!error) invalidarCacheCarga('servidores:');
  return { success: !error, error, servidor: (data?.servidor ?? null) as Servidor | null };
}

export async function fetchUsuarios(escolaId: string) {
  const { data, error } = await chamarFuncao({ acao: 'listar_usuarios', escolaId });
  return { data: (data?.usuarios ?? []) as UsuarioAcesso[], error };
}

export async function salvarUsuario(usuario: UsuarioAcesso) {
  const payload: UsuarioAcesso = {
    ...usuario,
    documento: somenteDigitos(usuario.documento),
    nome: maiusculasBanco(usuario.nome.trim()),
    email: usuario.email.trim().toLowerCase(),
  };
  const { data, error } = await chamarFuncao({ acao: 'salvar_usuario', escolaId: usuario.escolaId, usuario: payload });
  return {
    success: !error,
    error,
    usuario: (data?.usuario ?? null) as UsuarioAcesso | null,
    aviso: (data?.aviso ?? null) as string | null,
  };
}

// Senha temporária: gerada no servidor (Edge), devolvida uma única
// vez para a secretaria copiar. A conta Auth nasce/atualiza com
// app_metadata.trocar_senha_primeiro_acesso = true e o SIGEIA-AUTH
// pede a troca no primeiro acesso (com "Mais tarde").
export async function gerarSenhaTemporaria(escolaId: string, usuarioId: string) {
  const { data, error } = await chamarFuncao({ acao: 'gerar_senha_temporaria', escolaId, usuarioId });
  return {
    success: !error,
    error,
    senhaTemporaria: (data?.senhaTemporaria ?? '') as string,
    mensagem: (data?.mensagem ?? '') as string,
  };
}

// Consulta INEP na base nacional (escola_inep_consulta, tabela
// fechada): leitura só pelo servidor, com sessão/papel/escola.
export async function consultarEscolaInepConsulta(escolaId: string, codigoInep: string) {
  const { data, error } = await chamarFuncao({
    acao: 'consultar_escola_inep', escolaId, codigoInep: somenteDigitos(codigoInep),
  });
  return {
    encontrada: Boolean(data?.encontrada),
    escola: (data?.escola ?? null) as
      { nome: string; codigoInep: string; municipio: string; uf: string } | null,
    aviso: (data?.aviso ?? null) as string | null,
    error,
  };
}

export async function gerarLinkRedefinicao(escolaId: string, usuarioId: string) {
  const { data, error } = await chamarFuncao({ acao: 'gerar_link_redefinicao', escolaId, usuarioId });
  return {
    success: !error,
    error,
    link: (data?.link ?? '') as string,
    mensagem: (data?.mensagem ?? '') as string,
  };
}

// --- Atribuir Professores ---
// Professor é a pessoa de Servidores com cargo Professor(a). O
// histórico com início/fim fica no servidor; fora do período a
// turma deixa de aparecer/operar para ele, sem apagar o vínculo.

export interface VinculoProfessorTurma {
  id: string;
  escolaId: string;
  periodoLetivoId: string;
  turmaId: string;
  turmaNome: string;
  turmaDisciplinaId: string;
  componenteId: string;
  componenteNome: string;
  disciplinaId: string;
  servidorId: string;
  professorNome: string;
  dataInicio: string;
  dataFim: string;
  situacao: 'Ativo' | 'Futuro' | 'Terminado' | 'Encerrado';
  criadoEm: string;
  atualizadoEm: string;
  encerradoEm: string;
  justificativaEncerramento: string;
  encerradoPorNome: string;
}

export interface OpcaoTurmaVinculo {
  id: string;
  codigo: string;
  nome: string;
  nomeSimples: string;
  endereco: string;
  tipoTurma: string;
  anoLetivo: string;
  tipoEnsino: string;
  nivel: string;
  anoSerieEtapa: string;
  turno: string;
  programaCurricularId: string;
}

export interface OpcaoComponenteVinculo {
  turmaId: string;
  componenteId: string;
  disciplinaId: string;
  nome: string;
  codigo: string;
}

export interface OpcaoProfessorVinculo {
  id: string;
  nome: string;
  situacao: string;
  documento: string;
}

export function vinculoProfessorVazio(): VinculoProfessorTurma {
  return {
    id: '', escolaId: '', periodoLetivoId: '', turmaId: '', turmaNome: '',
    turmaDisciplinaId: '', componenteId: '', componenteNome: '',
    disciplinaId: '', servidorId: '', professorNome: '',
    dataInicio: '', dataFim: '', situacao: 'Ativo',
    criadoEm: '', atualizadoEm: '', encerradoEm: '',
    justificativaEncerramento: '', encerradoPorNome: '',
  };
}

export async function fetchVinculosProfessores(
  escolaId: string,
  periodoLetivoId: string,
) {
  const { data, error } = await chamarFuncao({
    acao: 'listar_vinculos_professores', escolaId, periodoLetivoId,
  });
  return {
    vinculos: (data?.vinculos ?? []) as VinculoProfessorTurma[],
    turmas: (data?.turmas ?? []) as OpcaoTurmaVinculo[],
    componentes: (data?.componentes ?? []) as OpcaoComponenteVinculo[],
    professores: (data?.professores ?? []) as OpcaoProfessorVinculo[],
    anoEncerrado: Boolean(data?.anoEncerrado),
    error: error && /migration/i.test(error)
      ? 'Vínculos de professores ainda dependem da migration aprovada. Nada foi salvo pela metade.'
      : error,
  };
}

export async function salvarVinculoProfessor(
  escolaId: string,
  periodoLetivoId: string,
  vinculo: VinculoProfessorTurma,
) {
  const { data, error } = await chamarFuncao({
    acao: 'salvar_vinculo_professor', escolaId, periodoLetivoId, vinculo,
  });
  return { success: !error, error, vinculo: data?.vinculo ?? null };
}

export async function encerrarVinculoProfessor(
  escolaId: string,
  periodoLetivoId: string,
  vinculoId: string,
  justificativa: string,
) {
  const { error } = await chamarFuncao({
    acao: 'encerrar_vinculo_professor', escolaId, periodoLetivoId, vinculoId,
    justificativa,
  });
  return { success: !error, error };
}
