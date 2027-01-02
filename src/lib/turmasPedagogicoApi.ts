import { ordenarTurmas } from './ordenacao';
import { getSupabaseClient, isSupabaseReady } from './supabase';
import { limparMensagemTecnica } from './mensagemLimpa';
import { maiusculasBanco } from './maiusculas';
import { comCacheCarga, invalidarCacheCarga } from './cacheCarga';

export interface EnderecoTurma {
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  municipio: string;
  uf: string;
}

export interface HorarioDiaTurma {
  dia: number; // 0 domingo ... 6 sábado
  inicio: string;
  fim: string;
  intervaloInicio?: string;
  intervaloFim?: string;
}

export interface AtividadeComplementarTurma {
  area: string;
  subarea: string;
  codigo: string;
  nome: string;
}

export interface TurmaPedagogico {
  id: string;
  codigo: string;
  nome: string;
  nomeSimples: string;
  coordenadorServidorId: string;
  coordenadorNome: string;
  descricao: string;
  escolaId: string;
  periodoLetivoId: string;
  programaCurricularId: string;
  calendarioLetivoId: string;
  numeroMaximoAlunos: number | null;
  turno: string;
  mediacao: string;
  educacaoEspecial: boolean;
  bilingueSurdos: boolean;
  formacaoAlternancia: boolean;
  enderecoTipo: 'escola' | 'outro';
  endereco: EnderecoTurma;
  localDiferenciado: string;
  mesmoHorario: boolean;
  diasSemana: number[];
  horarios: HorarioDiaTurma[];
  cargaSemanalMinutos: number;
  tipoTurma: string;
  etapaAgregada: string;
  etapaEnsino: string;
  formaOrganizacao: string;
  organizacaoCurricular: string[];
  itinerarioAreas: string[];
  itinerarioTipoCurso: string;
  eixoCodigo: string;
  eixoNome: string;
  cursoTecnicoCodigo: string;
  cursoTecnicoNome: string;
  cargaHorariaTotalCurso: number | null;
  componentesBncc: number[];
  atividadesComplementares: AtividadeComplementarTurma[];
  nivel: string;
  anoSerie: string;
  serieSigla: string;
  etapaSigla: string;
  tipoEnsinoSigla: string;
  ordemTurma: string;
  status: string;
}

export const enderecoVazio = (): EnderecoTurma => ({
  cep: '', logradouro: '', numero: '', complemento: '', bairro: '', municipio: '', uf: '',
});

/**
 * Um turno só (Henrique, 2026-12-26): manhã = matutino,
 * tarde = vespertino, noite = noturno. Valor antigo equivalente
 * é lido e gravado já no nome único, sem duplicar opção.
 */
export function normalizarTurno(turno?: string | null): string {
  const t = String(turno ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .trim().toUpperCase();
  if (!t) return '';
  if (t.startsWith('MANHA') || t.startsWith('MATUTINO')) return 'Manhã';
  if (t.startsWith('TARDE') || t.startsWith('VESPERTINO')) return 'Tarde';
  if (t.startsWith('NOITE') || t.startsWith('NOTURNO')) return 'Noite';
  if (t.startsWith('INTEGRAL')) return 'Integral';
  if (t.startsWith('OUTRO')) return 'Outros';
  return String(turno).trim();
}

// Etapa agregada e de ensino voltam do banco em maiúsculas; a tela
// compara com os nomes do Censo, então a leitura devolve o nome
// canônico de cada campo separado.
const ETAPAS_AGREGADAS = [
  'Educação Infantil', 'Ensino Fundamental',
  'Multi e correção de fluxo (Ensino Fundamental)', 'Ensino Médio',
  'Ensino Médio – Normal/Magistério', 'Educação de Jovens e Adultos',
  'Curso Técnico e Qualificação Profissional',
];
const ETAPAS_ENSINO = [
  'Creche (0 a 3 anos)', 'Pré-escola (4 e 5 anos)', 'Unificada (0 a 5 anos)',
  '1º ano', '2º ano', '3º ano', '4º ano', '5º ano', '6º ano', '7º ano',
  '8º ano', '9º ano', 'Educação Infantil e Ensino Fundamental – multietapa',
  'Ensino Fundamental – multi', 'Ensino Fundamental – correção de fluxo',
  '1ª série', '2ª série', '3ª série', '4ª série', 'Não seriada',
  'Ensino Fundamental – anos iniciais (1º segmento)',
  'Ensino Fundamental – anos finais (2º segmento)',
  'Ensino Fundamental – anos iniciais e anos finais (EJA Multietapas)',
  'Ensino Médio (3º segmento)',
  'Curso FIC integrado na modalidade EJA – nível fundamental',
  'Curso FIC integrado na modalidade EJA – nível médio',
  'Curso técnico integrado na modalidade EJA', 'Curso técnico – concomitante',
  'Curso técnico – subsequente', 'Curso técnico – misto',
  'Qualificação profissional (Curso FIC) – concomitante',
  'Qualificação profissional (Curso FIC) – não vinculada',
];
const canonico = (valor: unknown, lista: string[]): string => {
  const bruto = String(valor ?? '').trim();
  if (!bruto) return '';
  return lista.find((item) =>
    item.toLocaleUpperCase('pt-BR') === bruto.toLocaleUpperCase('pt-BR')) ?? bruto;
};

export function turmaVazia(escolaId: string, periodoLetivoId: string): TurmaPedagogico {
  return {
    id: '', codigo: '', nome: '', nomeSimples: '', coordenadorServidorId: '', coordenadorNome: '', descricao: '', escolaId, periodoLetivoId,
    programaCurricularId: '', calendarioLetivoId: '', numeroMaximoAlunos: null,
    turno: '', mediacao: 'Presencial', educacaoEspecial: false, bilingueSurdos: false,
    formacaoAlternancia: false, enderecoTipo: 'escola', endereco: enderecoVazio(),
    localDiferenciado: 'A turma não está em local de funcionamento diferenciado',
    mesmoHorario: true, diasSemana: [], horarios: [], cargaSemanalMinutos: 0,
    tipoTurma: 'Curricular (etapa de ensino)', etapaAgregada: '', etapaEnsino: '',
    formaOrganizacao: '', organizacaoCurricular: [], itinerarioAreas: [],
    itinerarioTipoCurso: '', eixoCodigo: '', eixoNome: '', cursoTecnicoCodigo: '',
    cursoTecnicoNome: '', cargaHorariaTotalCurso: null, componentesBncc: [],
    atividadesComplementares: [], nivel: '', anoSerie: '', serieSigla: '', etapaSigla: '', tipoEnsinoSigla: '', ordemTurma: '', status: 'Ativo',
  };
}

const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

function mapear(row: any): TurmaPedagogico {
  const base = turmaVazia(String(row.escola_id ?? ''), String(row.periodo_letivo_id ?? ''));
  const endereco = { ...enderecoVazio(), ...(obj(row.endereco) as Partial<EnderecoTurma>) };
  return {
    ...base,
    id: String(row.id),
    codigo: row.codigo ?? '',
    nome: row.nome ?? '',
    nomeSimples: row.sigla ?? '',
    coordenadorServidorId: row.coordenador_servidor_id ?? '',
    coordenadorNome: row.coordenador_nome ?? '',
    descricao: row.descricao ?? '',
    programaCurricularId: row.programa_curricular_id ?? '',
    calendarioLetivoId: row.calendario_letivo_id ?? '',
    numeroMaximoAlunos: row.numero_maximo_alunos ?? null,
    turno: normalizarTurno(row.turno),
    mediacao: row.mediacao_didatico_pedagogica ?? base.mediacao,
    educacaoEspecial: Boolean(row.educacao_especial),
    bilingueSurdos: Boolean(row.educacao_bilingue_surdos),
    formacaoAlternancia: Boolean(row.formacao_alternancia),
    enderecoTipo: row.endereco_tipo === 'outro' ? 'outro' : 'escola',
    endereco,
    localDiferenciado: row.local_funcionamento_diferenciado ?? base.localDiferenciado,
    mesmoHorario: row.mesmo_horario_todos_dias ?? true,
    // A coluna antiga dias_semana é texto[] no banco ("1".."5"); a
    // tela trabalha com número, então a leitura converte de volta.
    diasSemana: arr<unknown>(row.dias_semana)
      .map((dia) => Number(dia))
      .filter((dia) => Number.isInteger(dia) && dia >= 0 && dia <= 6),
    horarios: arr<HorarioDiaTurma>(row.horarios_funcionamento)
      .map((h) => ({ ...h, dia: Number(h.dia) })),
    cargaSemanalMinutos: Number(row.carga_horaria_semanal_minutos) || 0,
    tipoTurma: row.tipo_turma_inep ?? base.tipoTurma,
    etapaAgregada: canonico(row.etapa_agregada, ETAPAS_AGREGADAS),
    etapaEnsino: canonico(row.etapa_ensino_inep ?? row.etapa_ensino, ETAPAS_ENSINO),
    formaOrganizacao: row.forma_organizacao ?? '',
    organizacaoCurricular: arr<string>(row.organizacao_curricular),
    itinerarioAreas: arr<string>(row.itinerario_areas),
    itinerarioTipoCurso: row.itinerario_tipo_curso ?? '',
    eixoCodigo: row.eixo_tecnologico_codigo ?? '',
    eixoNome: row.eixo_tecnologico_nome ?? '',
    cursoTecnicoCodigo: row.curso_tecnico_codigo ?? '',
    cursoTecnicoNome: row.curso_tecnico_nome ?? '',
    cargaHorariaTotalCurso: row.carga_horaria_total_curso ?? null,
    componentesBncc: arr<number>(row.componentes_bncc),
    atividadesComplementares: arr<AtividadeComplementarTurma>(row.atividades_complementares),
    nivel: row.nivel ?? '',
    anoSerie: row.ano_serie ?? '',
    serieSigla: row.serie_sigla ?? '',
    etapaSigla: row.etapa_sigla ?? '',
    tipoEnsinoSigla: row.tipo_ensino_sigla ?? '',
    ordemTurma: row.ordem_turma == null ? '' : String(row.ordem_turma),
    status: row.status ?? 'Ativo',
  };
}

export async function fetchTurmasPedagogico(
  escolaId: string,
  periodoLetivoId: string,
  opcoes?: { forcar?: boolean },
) {
  return comCacheCarga(
    `turmas-pedagogico:${escolaId}:${periodoLetivoId || ''}`, 30_000,
    () => buscarTurmasPedagogico(escolaId, periodoLetivoId),
    opcoes?.forcar,
  );
}

async function buscarTurmasPedagogico(escolaId: string, periodoLetivoId: string) {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: [] as TurmaPedagogico[], error: 'Sistema indisponível no momento. Tente novamente.' };
  // Só as colunas que a tela de Turmas usa, não a linha inteira.
  const montar = (colunas: string) => {
    let query = client.from('turmas').select(colunas).eq('escola_id', escolaId).order('nome');
    if (periodoLetivoId) query = query.eq('periodo_letivo_id', periodoLetivoId);
    return query;
  };
  let { data, error } = await montar('id,codigo,nome,sigla,coordenador_servidor_id,coordenador_nome,descricao,escola_id,periodo_letivo_id,programa_curricular_id,calendario_letivo_id,numero_maximo_alunos,turno,mediacao_didatico_pedagogica,educacao_especial,educacao_bilingue_surdos,formacao_alternancia,endereco_tipo,endereco,local_funcionamento_diferenciado,mesmo_horario_todos_dias,dias_semana,horarios_funcionamento,carga_horaria_semanal_minutos,tipo_turma_inep,etapa_agregada,etapa_ensino_inep,etapa_ensino,forma_organizacao,organizacao_curricular,itinerario_areas,itinerario_tipo_curso,eixo_tecnologico_codigo,eixo_tecnologico_nome,curso_tecnico_codigo,curso_tecnico_nome,carga_horaria_total_curso,componentes_bncc,atividades_complementares,nivel,ano_serie,serie_sigla,etapa_sigla,tipo_ensino_sigla,ordem_turma,status');
  if (error) ({ data, error } = await montar('*'));
  if (error) return { data: [] as TurmaPedagogico[], error: 'Erro ao carregar as turmas. Tente novamente.' };
  return { data: ordenarTurmas((data ?? []).map(mapear)), error: null };
}

export async function fetchEnderecoEscola(escolaId: string): Promise<EnderecoTurma> {
  return comCacheCarga(`endereco-escola:${escolaId}`, 60_000, () => buscarEnderecoEscola(escolaId));
}

async function buscarEnderecoEscola(escolaId: string): Promise<EnderecoTurma> {
  const client = getSupabaseClient();
  if (!client) return enderecoVazio();
  const { data } = await client
    .from('escolas')
    .select('endereco,numero,complemento,bairro,municipio,uf,cep')
    .eq('id', escolaId)
    .maybeSingle();
  if (!data) return enderecoVazio();
  return {
    ...enderecoVazio(),
    cep: (data as any).cep ?? '',
    logradouro: (data as any).endereco ?? '',
    numero: (data as any).numero ?? '',
    complemento: (data as any).complemento ?? '',
    bairro: (data as any).bairro ?? '',
    municipio: (data as any).municipio ?? '',
    uf: (data as any).uf ?? '',
  };
}


// Mesma regra condicional da tela, na camada que grava: campo que não
// se aplica ao tipo/etapa é limpo, nunca salvo como lixo oculto.
export function normalizarTurmaCondicional(t: TurmaPedagogico): TurmaPedagogico {
  const curricular = t.tipoTurma.startsWith('Curricular');
  const comComplementar = t.tipoTurma === 'Atividade Complementar'
    || t.tipoTurma === 'Curricular (etapa de ensino) com Atividade Complementar';
  const em = curricular && t.etapaAgregada === 'Ensino Médio';
  const ifa = em && t.organizacaoCurricular.includes('Itinerário Formativo de Aprofundamento (IFA)');
  const iftp = em && t.organizacaoCurricular.includes('Itinerário de Formação Técnica e Profissional (IFTP)');
  const eixo = (curricular && (/FIC integrado/i.test(t.etapaEnsino) || /Qualificação profissional/i.test(t.etapaEnsino)))
    || (iftp && t.itinerarioTipoCurso === 'Qualificação profissional técnica');
  const curso = (curricular && /Curso técnico/i.test(t.etapaEnsino))
    || (iftp && t.itinerarioTipoCurso === 'Curso técnico');
  const carga = (curricular && (/Curso técnico – (concomitante|subsequente)/i.test(t.etapaEnsino)
    || /Qualificação profissional/i.test(t.etapaEnsino) || /FIC integrado/i.test(t.etapaEnsino)
    || /Curso técnico integrado/i.test(t.etapaEnsino))) || iftp;
  const bncc = false; // componentes vêm do Programa Curricular, não da turma
  return {
    ...t,
    turno: normalizarTurno(t.turno),
    etapaAgregada: curricular ? t.etapaAgregada : '',
    etapaEnsino: curricular ? t.etapaEnsino : '',
    nivel: curricular ? t.nivel : '', anoSerie: curricular ? t.anoSerie : '',
    etapaSigla: curricular ? t.etapaSigla : '', serieSigla: curricular ? t.serieSigla : '',
    formaOrganizacao: curricular && t.etapaAgregada !== 'Educação Infantil' ? t.formaOrganizacao : '',
    organizacaoCurricular: em ? t.organizacaoCurricular : [],
    itinerarioAreas: ifa ? t.itinerarioAreas : [],
    itinerarioTipoCurso: iftp ? t.itinerarioTipoCurso : '',
    eixoCodigo: eixo ? t.eixoCodigo : '', eixoNome: eixo ? t.eixoNome : '',
    cursoTecnicoCodigo: curso ? t.cursoTecnicoCodigo : '',
    cursoTecnicoNome: curso ? t.cursoTecnicoNome : '',
    cargaHorariaTotalCurso: carga ? t.cargaHorariaTotalCurso : null,
    componentesBncc: bncc ? t.componentesBncc : [],
    atividadesComplementares: comComplementar ? t.atividadesComplementares : [],
  };
}

export async function salvarTurmaPedagogico(turmaBruta: TurmaPedagogico) {
  const turma = normalizarTurmaCondicional(turmaBruta);
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { success: false, error: 'Sistema indisponível no momento. Tente novamente.' };
  const row: Record<string, unknown> = {
    // Coluna antiga obrigatória no servidor: ano/série da turma vem
    // da etapa de ensino escolhida. Sem mandar, criar turma nova era
    // recusado sem a tela saber dizer o campo.
    ano: (turma.etapaEnsino || turma.anoSerie || turma.tipoTurma).trim(),
    nome: maiusculasBanco(turma.nome.trim()),
    sigla: turma.nomeSimples.trim() ? maiusculasBanco(turma.nomeSimples.trim()) : null,
    coordenador_servidor_id: turma.coordenadorServidorId || null,
    coordenador_nome: turma.coordenadorServidorId && turma.coordenadorNome.trim()
      ? maiusculasBanco(turma.coordenadorNome.trim()) : null,
    descricao: turma.descricao ? maiusculasBanco(turma.descricao) : null,
    escola_id: turma.escolaId,
    periodo_letivo_id: turma.periodoLetivoId || null,
    programa_curricular_id: turma.programaCurricularId || null,
    calendario_letivo_id: turma.calendarioLetivoId || null,
    numero_maximo_alunos: turma.numeroMaximoAlunos,
    turno: turma.turno || null,
    mediacao_didatico_pedagogica: turma.mediacao,
    educacao_especial: turma.educacaoEspecial,
    educacao_bilingue_surdos: turma.bilingueSurdos,
    formacao_alternancia: turma.formacaoAlternancia,
    endereco_tipo: turma.enderecoTipo,
    // Endereço da escola vem da tabela escolas, sem duplicar na
    // turma; só o endereço manual diferente fica gravado aqui.
    endereco: turma.enderecoTipo === 'outro'
      ? Object.fromEntries(Object.entries(turma.endereco).map(([k, v]) => [k, maiusculasBanco(v)]))
      : {},
    local_funcionamento_diferenciado: turma.localDiferenciado,
    mesmo_horario_todos_dias: turma.mesmoHorario,
    // Coluna antiga é texto[]: grava "1".."5", igual ao que já está
    // gravado, sem depender de conversão do servidor.
    dias_semana: turma.diasSemana.map((dia) => String(dia)),
    horarios_funcionamento: turma.horarios,
    carga_horaria_semanal_minutos: turma.cargaSemanalMinutos,
    tipo_turma_inep: turma.tipoTurma,
    etapa_agregada: turma.etapaAgregada ? maiusculasBanco(turma.etapaAgregada) : null,
    etapa_ensino_inep: turma.etapaEnsino ? maiusculasBanco(turma.etapaEnsino) : null,
    etapa_ensino: turma.etapaEnsino ? maiusculasBanco(turma.etapaEnsino) : null,
    forma_organizacao: turma.formaOrganizacao || null,
    organizacao_curricular: turma.organizacaoCurricular,
    itinerario_areas: turma.itinerarioAreas,
    itinerario_tipo_curso: turma.itinerarioTipoCurso || null,
    eixo_tecnologico_codigo: turma.eixoCodigo || null,
    eixo_tecnologico_nome: turma.eixoNome || null,
    curso_tecnico_codigo: turma.cursoTecnicoCodigo || null,
    curso_tecnico_nome: turma.cursoTecnicoNome || null,
    carga_horaria_total_curso: turma.cargaHorariaTotalCurso,
    componentes_bncc: turma.componentesBncc,
    atividades_complementares: turma.atividadesComplementares,
    nivel: turma.nivel ? maiusculasBanco(turma.nivel) : null,
    ano_serie: turma.anoSerie ? maiusculasBanco(turma.anoSerie) : null,
    serie_sigla: turma.serieSigla || null,
    etapa_sigla: turma.etapaSigla || null,
    tipo_ensino_sigla: turma.tipoEnsinoSigla || null,
    ordem_turma: turma.ordemTurma.trim() ? maiusculasBanco(turma.ordemTurma.trim()) : null,
    status: turma.status || 'Ativo',
  };
  // Código do Censo só entra quando existe. Turma nova ainda sem
  // código fica com o campo vazio, sem inventar código falso e sem
  // apagar o código de turma existente ao editar.
  if (turma.codigo.trim()) row.codigo = turma.codigo.trim();
  const query = turma.id
    ? client.from('turmas').update(row).eq('id', turma.id).eq('escola_id', turma.escolaId)
    : client.from('turmas').insert(row);
  const { error } = await query;
  if (error) {
    // Erro específico por campo/motivo, sem despejar nome técnico na
    // tela e sem cair no genérico "Algo deu errado".
    const bruto = [error.message, (error as any).details, (error as any).hint, (error as any).code]
      .filter(Boolean).join(' ');
    const especifico = (texto: string) => ({ success: false, error: texto });
    if (/permission denied for table servidores|validar_coordenador_turma/i.test(bruto)) {
      return especifico('Não foi possível conferir o Coordenador(a)/Supervisor(a) em Servidores. Nada foi salvo; tente de novo ou salve sem coordenador e avise a secretaria.');
    }
    if (/coordenador.*precisa ser de Servidores/i.test(bruto)) {
      return especifico('Coordenador(a)/Supervisor(a) precisa ser de Servidores, da mesma escola e com esse cargo. Confira esse campo na Identificação.');
    }
    if (/turmas_nome_unico|duplicate key.*nome/i.test(bruto)) {
      return especifico(`Já existe a turma ${turma.nome} neste ano letivo. Confira etapa, tipo de ensino e turno.`);
    }
    if (/turmas_nome_simples_unico/i.test(bruto)) {
      return especifico(`Já existe turma com nome simples ${turma.nomeSimples} neste ano letivo. Troque o nome simples na Estrutura.`);
    }
    if (/turmas_codigo_key/i.test(bruto)) {
      return especifico('Já existe turma com esse código. Confira o código da turma.');
    }
    if (/turmas_turno_check/i.test(bruto)) {
      return especifico('Turno não aceito pelo servidor. Selecione Manhã, Tarde, Noite, Integral ou Outros na Identificação.');
    }
    if (/mediacao_didatico_pedagogica_check/i.test(bruto)) {
      return especifico('Tipo de mediação não aceito pelo servidor. Confira esse campo na Identificação.');
    }
    if (/numero_maximo_alunos_check/i.test(bruto)) {
      return especifico('Número máximo de alunos precisa ser maior que zero, ou ficar vazio.');
    }
    if (/ordem_turma_check/i.test(bruto)) {
      return especifico('O número final do nome da turma ficou inválido. Confira etapa, tipo de ensino e turno.');
    }
    if (/endereco_tipo_check/i.test(bruto)) {
      return especifico('Endereço da turma inválido. Use o endereço da escola ou informe outro endereço completo.');
    }
    if (/programa_curricular_id.*foreign key|foreign key.*programa_curricular/i.test(bruto)) {
      return especifico('Programa Curricular não encontrado para esta escola/ano. Selecione o programa de novo na Identificação.');
    }
    if (/periodo_letivo_id.*foreign key|foreign key.*periodo_letivo/i.test(bruto)) {
      return especifico('Ano letivo não encontrado. Escolha o ano letivo no cabeçalho e tente de novo.');
    }
    if (/coordenador_servidor_id.*foreign key|foreign key.*coordenador/i.test(bruto)) {
      return especifico('Coordenador(a)/Supervisor(a) não encontrado em Servidores. Selecione de novo na Identificação.');
    }
    if (/ano letivo encerrado/i.test(bruto)) {
      return especifico('Ano letivo encerrado: somente consulta. Reabra temporariamente para editar esta turma.');
    }
    if (/42703|PGRST204|column .* does not exist|schema cache/i.test(bruto)) {
      return especifico('Os campos novos da turma ainda dependem da migration aprovada. Nada foi salvo pela metade.');
    }
    if (/invalid input syntax|invalid.*uuid|22P02/i.test(bruto)) {
      return especifico('Algum campo foi recusado pelo servidor pelo formato. Confira dias da semana, horários, número máximo de alunos e coordenador(a).');
    }
    if (/permission denied|42501|row-level security/i.test(bruto)) {
      return especifico('Sem permissão para salvar esta turma com o seu acesso. Nada foi salvo.');
    }
    if (/Programa Curricular de outra escola/i.test(bruto)) {
      return especifico('Programa Curricular é de outra escola. Selecione o programa desta escola na Identificação. Nada foi salvo.');
    }
    if (/Ano letivo de outra escola/i.test(bruto)) {
      return especifico('Ano letivo é de outra escola. Escolha o ano letivo desta escola no cabeçalho. Nada foi salvo.');
    }
    if (/Coordenador\(a\) de outra escola/i.test(bruto)) {
      return especifico('Coordenador(a)/Supervisor(a) é de outra escola. Selecione alguém de Servidores desta escola na Identificação. Nada foi salvo.');
    }
    if (/carga_horaria_semanal_minutos_check/i.test(bruto)) {
      return especifico('Horários de funcionamento inválidos: confira dias, início, fim e intervalo. Nada foi salvo.');
    }
    if (/carga_horaria_total_curso_check/i.test(bruto)) {
      return especifico('Carga horária total do curso inválida. Informe um número maior que zero na Estrutura. Nada foi salvo.');
    }
    // Campo obrigatório recusado: dizer qual campo, em português
    // simples, nunca o nome técnico da coluna.
    const obrigatorio = bruto.match(/null value in column "([a-z_]+)"/i)?.[1];
    if (obrigatorio) {
      const campos: Record<string, string> = {
        ano: 'etapa de ensino', nome: 'nome da turma', codigo: 'código da turma',
        escola_id: 'escola', turno: 'turno', sigla: 'nome simples',
        periodo_letivo_id: 'ano letivo', programa_curricular_id: 'Programa Curricular',
        coordenador_servidor_id: 'Coordenador(a)/Supervisor(a)',
      };
      const campo = campos[obrigatorio];
      return especifico(campo
        ? `Falta preencher: ${campo}. Nada foi salvo; confira esse campo e salve de novo.`
        : 'Falta preencher um campo obrigatório da turma. Nada foi salvo; confira a Identificação, o Funcionamento e a Estrutura.');
    }
    const repetido = bruto.match(/duplicate key value violates unique constraint "([a-z_]+)"/i)?.[1];
    if (repetido) {
      if (/nome_simples|sigla/i.test(repetido)) {
        return especifico(`Já existe turma com nome simples ${turma.nomeSimples} neste ano letivo. Troque o nome simples na Estrutura.`);
      }
      if (/codigo/i.test(repetido)) {
        return especifico('Já existe turma com esse código. Confira o código da turma.');
      }
      return especifico(`Já existe a turma ${turma.nome} neste ano letivo. Confira etapa, tipo de ensino e turno.`);
    }
    const limpa = limparMensagemTecnica(String(error.message || ''));
    return especifico(limpa && limpa !== 'Algo deu errado. Tente novamente.'
      ? limpa
      : 'O servidor recusou salvar a turma e não informou o campo. Nada foi salvo; confira Coordenador(a), Programa Curricular, turno e horários.');
  }
  invalidarCacheCarga('turmas-pedagogico:');
  invalidarCacheCarga('turmas:');
  invalidarCacheCarga('contagens-turmas:');
  return { success: true, error: null };
}


/** Inicial do turno que entra grudada na sigla do tipo de ensino. */
export function inicialTurno(turno: string): string {
  const t = turno.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  if (t.startsWith('MANHA')) return 'M';
  if (t.startsWith('TARDE')) return 'T';
  if (t.startsWith('NOITE') || t.startsWith('NOTURNO')) return 'N';
  if (t.startsWith('INTEGRAL')) return 'I';
  if (t.startsWith('VESPERTINO')) return 'T';
  if (t.startsWith('MATUTINO')) return 'M';
  return t.slice(0, 1);
}

/**
 * Modelo aprovado por Henrique: série + etapa + tipo de ensino
 * misturado com a inicial do turno + ordem. Ex.: "8º EF AF REGN 1".
 */
export function prefixoNomeTurma(t: Pick<TurmaPedagogico, 'serieSigla' | 'etapaSigla' | 'tipoEnsinoSigla' | 'turno'>): string {
  return [t.serieSigla.trim(), t.etapaSigla.trim(), t.tipoEnsinoSigla.trim() ? `${t.tipoEnsinoSigla.trim()}${inicialTurno(t.turno)}` : '']
    .filter(Boolean)
    .join(' ')
    .toLocaleUpperCase('pt-BR');
}

export function nomeGeradoTurma(t: TurmaPedagogico, ordem: string = t.ordemTurma): string {
  const prefixo = prefixoNomeTurma(t);
  const final = ordem.trim().toLocaleUpperCase('pt-BR');
  return [prefixo, final].filter(Boolean).join(' ');
}

/**
 * Ordem automática (Henrique, 2026-12-26): sem campo na tela. Turma
 * existente mantém a ordem quando o nome não colide; turma nova ou
 * nome que colidiria pega o próximo número livre do mesmo prefixo.
 */
export function proximaOrdemTurma(turmas: TurmaPedagogico[], atual: TurmaPedagogico): string {
  const prefixo = prefixoNomeTurma(atual);
  const usadas = new Set<number>();
  for (const outra of turmas) {
    if (outra.id && outra.id === atual.id) continue;
    const nome = outra.nome.trim().toLocaleUpperCase('pt-BR');
    if (prefixo && nome.startsWith(`${prefixo} `)) {
      const numero = Number(nome.slice(prefixo.length + 1));
      if (Number.isInteger(numero) && numero > 0) usadas.add(numero);
    }
    if (prefixoNomeTurma(outra) === prefixo) {
      const numero = Number(outra.ordemTurma);
      if (Number.isInteger(numero) && numero > 0) usadas.add(numero);
    }
  }
  let ordem = 1;
  while (usadas.has(ordem)) ordem += 1;
  return String(ordem);
}

export function ordemAutomaticaTurma(turmas: TurmaPedagogico[], atual: TurmaPedagogico): string {
  const atualOrdem = atual.ordemTurma.trim().toLocaleUpperCase('pt-BR');
  if (atual.id && atualOrdem) {
    const nome = nomeGeradoTurma(atual, atualOrdem);
    const colide = turmas.some((t) => t.id !== atual.id &&
      t.nome.trim().toLocaleUpperCase('pt-BR') === nome);
    if (!colide) return atualOrdem;
  }
  return proximaOrdemTurma(turmas, atual);
}

export interface ProgramaCurricularDetalhes {
  parametroDescricao: string;
  periodos: { nome: string; dataInicio?: string; dataFim?: string; valor: number }[];
  componentes: { nome: string; cargaSemanal: number; aulasAnuais: number }[];
  cargaSemanalTotal: number;
  aulasAnuaisTotal: number;
}

/**
 * Ao selecionar o Programa Curricular, a turma recebe automaticamente
 * parâmetros, períodos, componentes e carga horária dele (só leitura;
 * nada é criado nem alterado ao selecionar).
 */
export async function fetchProgramaCurricularDetalhes(
  programaId: string,
  parametroId: string,
): Promise<{ data: ProgramaCurricularDetalhes | null; error: string | null }> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) return { data: null, error: 'Sistema indisponível no momento. Tente novamente.' };
  const [compRes, parRes] = await Promise.all([
    client.from('componentes_curriculares')
      .select('disciplina_id,disciplina_nome,carga_horaria_semanal,aulas_anuais,criado_em')
      .eq('matriz_id', programaId)
      .order('criado_em', { ascending: true }),
    parametroId
      ? client.from('parametros')
          .select('descricao,parametro_divisoes(ordem_divisao,valor_divisao,data_inicio,data_fim,divisoes(nome))')
          .eq('id', parametroId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null } as { data: any; error: any }),
  ]);
  if (compRes.error || parRes.error) {
    return { data: null, error: 'Erro ao carregar os dados do Programa Curricular. Tente novamente.' };
  }
  // Componente uma vez por programa: cadastro repetido idêntico não
  // duplica o resumo nem soma de novo; bloco separado com carga
  // diferente soma no mesmo componente, mostrado uma vez só.
  const porComponente = new Map<string, { nome: string; cargaSemanal: number; aulasAnuais: number }>();
  for (const c of ((compRes.data ?? []) as any[])) {
    const nome = c.disciplina_nome ?? '';
    const chave = c.disciplina_id
      ? `id:${c.disciplina_id}`
      : `nome:${nome.trim().toLocaleUpperCase('pt-BR')}`;
    const cargaSemanal = Number(c.carga_horaria_semanal) || 0;
    const aulasAnuais = Number(c.aulas_anuais) || 0;
    const atual = porComponente.get(chave);
    if (!atual) {
      porComponente.set(chave, { nome, cargaSemanal, aulasAnuais });
    } else if (atual.cargaSemanal !== cargaSemanal || atual.aulasAnuais !== aulasAnuais) {
      atual.cargaSemanal += cargaSemanal;
      atual.aulasAnuais += aulasAnuais;
    }
  }
  const componentes = [...porComponente.values()];
  const periodos = (((parRes.data as any)?.parametro_divisoes ?? []) as any[])
    .slice()
    .sort((a, b) => (a.ordem_divisao || 0) - (b.ordem_divisao || 0))
    .map((pd) => ({
      nome: pd.divisoes?.nome || 'Período',
      dataInicio: pd.data_inicio || undefined,
      dataFim: pd.data_fim || undefined,
      valor: Number(pd.valor_divisao) || 0,
    }));
  return {
    data: {
      parametroDescricao: (parRes.data as any)?.descricao || '',
      periodos,
      componentes,
      cargaSemanalTotal: componentes.reduce((soma, c) => soma + c.cargaSemanal, 0),
      aulasAnuaisTotal: componentes.reduce((soma, c) => soma + c.aulasAnuais, 0),
    },
    error: null,
  };
}

export interface ContagensTurma {
  turmaId: string;
  total: number;
  meninos: number;
  meninas: number;
  aee: number;
  transporte: number;
  beneficiarios: number;
}

/**
 * Contagens calculadas dos enturmados no servidor, só agregado:
 * total, meninos, meninas, AEE, transporte e beneficiários.
 * Nada é digitado nem expõe aluno; papel/escola conferidos lá.
 */
export async function fetchContagensTurmas(
  escolaId: string,
  periodoLetivoId: string,
  opcoes?: { forcar?: boolean },
) {
  return comCacheCarga(
    `contagens-turmas:${escolaId}:${periodoLetivoId || ''}`, 30_000,
    () => buscarContagensTurmas(escolaId, periodoLetivoId),
    opcoes?.forcar,
  );
}

async function buscarContagensTurmas(escolaId: string, periodoLetivoId: string) {
  const client = getSupabaseClient();
  if (!client || !isSupabaseReady()) {
    return { data: [] as ContagensTurma[], error: 'Sistema indisponível no momento. Tente novamente.' };
  }
  const { data, error } = await client.functions.invoke('admin-servidores-usuarios', {
    body: { acao: 'listar_contagens_turmas', escolaId, periodoLetivoId },
  });
  if (error || data?.erro) {
    return {
      data: [] as ContagensTurma[],
      error: limparMensagemTecnica(String(data?.erro || (error as any)?.message || ''))
        || 'Erro ao carregar as contagens das turmas. Tente novamente.',
    };
  }
  return { data: (data?.contagens ?? []) as ContagensTurma[], error: null };
}

