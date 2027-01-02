import { ordenarAlunos, ordenarTurmas } from './ordenacao';
import { limparMensagemTecnica } from './mensagemLimpa';
import { periodoAnoLetivoSelecionado } from './anoLetivoFiltro';
import { comCacheCarga, invalidarCacheCarga } from './cacheCarga';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { School, Student, SiproUser } from '../types/student';
import { Turma, Disciplina } from '../types/avaliacao';
import { INITIAL_SCHOOLS, INITIAL_STUDENTS } from '../data/mockData';
import { INITIAL_TURMAS } from '../data/mockAvaliacao';
import { DeclaracaoTransporteEscolar, BairroTransporte, VeiculoTransporte, RotaTransporte } from '../types/transporteEscolar';
import { INITIAL_DECLARACAO, INITIAL_BAIRROS, INITIAL_VEICULOS, INITIAL_ROTAS } from '../data/mockTransporteEscolar';
import { resolveTurmaName } from '../utils/codeAndDateUtils';

const LOCAL_STORAGE_URL_KEY = 'sipro_supabase_url';
const LOCAL_STORAGE_ANON_KEY = 'sipro_supabase_key';

export const DEFAULT_SUPABASE_URL = 'https://biocjxggjjfeqmpuysik.supabase.co';
export const DEFAULT_SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJpb2NqeGdnampmZXFtcHV5c2lrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQxODUwOTQsImV4cCI6MjA4OTc2MTA5NH0.3bL3dKqiWGoHROE6vSzf-7Orp0GLcLpn4mHtUSwC0dU';

export function getStoredSupabaseConfig() {
  const metaEnv = (import.meta as any).env || {};
  const envUrl = metaEnv.VITE_SUPABASE_URL || '';
  const envKey = metaEnv.VITE_SUPABASE_ANON_KEY || '';

  const localUrl = localStorage.getItem(LOCAL_STORAGE_URL_KEY) || '';
  const localKey = localStorage.getItem(LOCAL_STORAGE_ANON_KEY) || '';

  const url = localUrl || (envUrl && !envUrl.includes('your-project') ? envUrl : DEFAULT_SUPABASE_URL);
  const key = localKey || (envKey && !envKey.includes('your-anon-key') ? envKey : DEFAULT_SUPABASE_ANON_KEY);

  return { url, key, isFromEnv: Boolean((envUrl && !envUrl.includes('your-project')) || (!localUrl && DEFAULT_SUPABASE_URL)) };
}

let supabaseInstance: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  const { url, key } = getStoredSupabaseConfig();

  if (!url || !key) {
    return null;
  }

  if (!supabaseInstance) {
    try {
      // Sessão Auth em localStorage: sessionStorage morre ao fechar a aba,
      // abrir em outra aba ou em alguns navegadores de celular ao recarregar,
      // e aí a tela seguia "logada" (sipro_user) sem sessão para salvar.
      // Migra a sessão antiga de sessionStorage, se existir.
      if (typeof window !== 'undefined') {
        try {
          const antiga = window.sessionStorage.getItem('sirede-auth-session');
          if (antiga && !window.localStorage.getItem('sirede-auth-session')) {
            window.localStorage.setItem('sirede-auth-session', antiga);
          }
          if (antiga) window.sessionStorage.removeItem('sirede-auth-session');
        } catch {}
      }
      supabaseInstance = createClient(url, key, {
        auth: { persistSession: true, storage: typeof window !== 'undefined' ? window.localStorage : undefined, storageKey: 'sirede-auth-session', autoRefreshToken: true, detectSessionInUrl: false }
      });
    } catch (e) {
      console.error('Erro ao inicializar cliente Supabase:', e);
      return null;
    }
  }

  return supabaseInstance;
}

/**
 * Sessão Auth válida, esperando a restauração do armazenamento e
 * renovando se o token tiver expirado. Recarregar a página não pode
 * derrubar o login: getSession aguarda a inicialização do cliente e,
 * se a sessão restaurada estiver vencida, refreshSession usa o
 * refresh token guardado. Retorna null só se não há sessão mesmo.
 */
let sessaoEmAndamento: Promise<any | null> | null = null;

async function conferirSessaoAuth(forcarRenovacao: boolean): Promise<any | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  try {
    // getSession aguarda a restauração do localStorage terminar.
    const { data } = await client.auth.getSession();
    const sessao = data?.session ?? null;
    const expira = (sessao?.expires_at ?? 0) * 1000;
    if (sessao && !forcarRenovacao && (!expira || expira > Date.now() + 30_000)) {
      return sessao;
    }
    if (sessao || forcarRenovacao) {
      const { data: renovada } = await client.auth.refreshSession();
      if (renovada?.session) return renovada.session;
      // Sessão vencida sem renovação não é sessão válida: devolver a
      // antiga fazia as buscas voltarem vazias e a tela culpar a escola.
      // Só reaproveita a atual se ela ainda estiver dentro da validade.
      if (sessao && expira > Date.now()) return sessao;
      return null;
    }
  } catch {}
  return null;
}

export function garantirSessaoAuth(): Promise<any | null> {
  // Uma conferência por vez: chamadas paralelas renovando com o mesmo
  // refresh token podem ser lidas como reuso e derrubar a sessão.
  if (!sessaoEmAndamento) {
    sessaoEmAndamento = conferirSessaoAuth(false)
      .finally(() => { sessaoEmAndamento = null; });
  }
  return sessaoEmAndamento;
}

/** Renova a sessão mesmo se ela parecer válida (busca voltou vazia). */
export async function renovarSessaoAuth(): Promise<any | null> {
  if (sessaoEmAndamento) await sessaoEmAndamento.catch(() => null);
  if (!sessaoEmAndamento) {
    sessaoEmAndamento = conferirSessaoAuth(true)
      .finally(() => { sessaoEmAndamento = null; });
  }
  return sessaoEmAndamento;
}
export function saveSupabaseConfig(url: string, key: string) {
  if (url) localStorage.setItem(LOCAL_STORAGE_URL_KEY, url.trim());
  else localStorage.removeItem(LOCAL_STORAGE_URL_KEY);

  if (key) localStorage.setItem(LOCAL_STORAGE_ANON_KEY, key.trim());
  else localStorage.removeItem(LOCAL_STORAGE_ANON_KEY);

  supabaseInstance = null; // reset instance
}

// Check if client is properly configured
export function isSupabaseReady(): boolean {
  return getSupabaseClient() !== null;
}

// SQL Script generator for the user to run in Supabase SQL Editor if needed
export const SUPABASE_SCHEMA_SQL = `-- EXECUTE ESTE SCRIPT NO SUPABASE SQL EDITOR (SQL EDITOR -> NEW QUERY)

-- 1. Tabela de Alunos (Ajuste de restrições caso a coluna turma_id seja obrigatória)
ALTER TABLE IF EXISTS public.alunos ALTER COLUMN turma_id DROP NOT NULL;

-- Adição de colunas de Cadastro, Filiação, Acessibilidade, Matrícula e Transporte Escolar
ALTER TABLE IF EXISTS public.alunos ADD COLUMN IF NOT EXISTS sexo TEXT DEFAULT 'Outro';
ALTER TABLE IF EXISTS public.alunos ADD COLUMN IF NOT EXISTS cor_raca TEXT DEFAULT 'Não declarada';
ALTER TABLE IF EXISTS public.alunos ADD COLUMN IF NOT EXISTS filiacao JSONB DEFAULT '[]'::jsonb;
ALTER TABLE IF EXISTS public.alunos ADD COLUMN IF NOT EXISTS irmaos JSONB DEFAULT '[]'::jsonb;
ALTER TABLE IF EXISTS public.alunos ADD COLUMN IF NOT EXISTS documentos JSONB DEFAULT '{}'::jsonb;
ALTER TABLE IF EXISTS public.alunos ADD COLUMN IF NOT EXISTS necessidades_especiais JSONB DEFAULT '{}'::jsonb;
ALTER TABLE IF EXISTS public.alunos ADD COLUMN IF NOT EXISTS matricula JSONB DEFAULT '{}'::jsonb;
ALTER TABLE IF EXISTS public.alunos ADD COLUMN IF NOT EXISTS nivel_ensino TEXT;
ALTER TABLE IF EXISTS public.alunos ADD COLUMN IF NOT EXISTS atendimento_hospitalar_domiciliar TEXT DEFAULT 'Não recebe';
ALTER TABLE IF EXISTS public.alunos ADD COLUMN IF NOT EXISTS transporte_escolar TEXT DEFAULT 'Não utiliza';
ALTER TABLE IF EXISTS public.alunos ADD COLUMN IF NOT EXISTS poder_publico_transporte TEXT DEFAULT 'Municipal';
ALTER TABLE IF EXISTS public.alunos ADD COLUMN IF NOT EXISTS veiculos_transporte_rodoviario JSONB DEFAULT '[]'::jsonb;
ALTER TABLE IF EXISTS public.alunos ADD COLUMN IF NOT EXISTS veiculos_transporte_aquaviario JSONB DEFAULT '[]'::jsonb;
ALTER TABLE IF EXISTS public.alunos ADD COLUMN IF NOT EXISTS opcao_transporte TEXT DEFAULT 'Não informado';
ALTER TABLE IF EXISTS public.alunos ADD COLUMN IF NOT EXISTS necessidade_especial_opcao TEXT;
ALTER TABLE IF EXISTS public.alunos ADD COLUMN IF NOT EXISTS transtorno_espectro_autista TEXT;
ALTER TABLE IF EXISTS public.alunos ADD COLUMN IF NOT EXISTS altas_habilidades_superdotacao TEXT;
ALTER TABLE IF EXISTS public.alunos ADD COLUMN IF NOT EXISTS outros_necessidades TEXT;
ALTER TABLE IF EXISTS public.alunos ADD COLUMN IF NOT EXISTS observacoes_necessidades TEXT;
ALTER TABLE IF EXISTS public.alunos ADD COLUMN IF NOT EXISTS exclusivo_sala_recursos BOOLEAN DEFAULT FALSE;
ALTER TABLE IF EXISTS public.alunos ADD COLUMN IF NOT EXISTS exclusivo_certificacao BOOLEAN DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS public.alunos (
  id TEXT PRIMARY KEY,
  nome_completo TEXT NOT NULL,
  codigo_simade TEXT,
  codigo_inep TEXT,
  data_nascimento DATE,
  sexo TEXT DEFAULT 'Outro',
  cor_raca TEXT DEFAULT 'Não declarada',
  escola_id TEXT,
  turma_id TEXT,
  cpf TEXT,
  nome_mae TEXT,
  nome_pai TEXT,
  naturalidade TEXT,
  uf_naturalidade TEXT,
  situacao_final TEXT DEFAULT 'Ativo',
  etapa TEXT,
  nivel_ensino TEXT,
  turno TEXT,
  endereco TEXT,
  filiacao JSONB DEFAULT '[]'::jsonb,
  irmaos JSONB DEFAULT '[]'::jsonb,
  documentos JSONB DEFAULT '{}'::jsonb,
  necessidades_especiais JSONB DEFAULT '{}'::jsonb,
  matricula JSONB DEFAULT '{}'::jsonb,
  transporte_escolar TEXT DEFAULT 'Não utiliza',
  opcao_transporte TEXT DEFAULT 'Não informado',
  necessidade_especial_opcao TEXT,
  transtorno_espectro_autista TEXT,
  altas_habilidades_superdotacao TEXT,
  outros_necessidades TEXT,
  observacoes_necessidades TEXT,
  exclusivo_sala_recursos BOOLEAN DEFAULT FALSE,
  exclusivo_certificacao BOOLEAN DEFAULT FALSE,
  remanejado BOOLEAN DEFAULT FALSE
);

-- Tabela de Matrículas (Sem escola_id direto; isolamento via alunos.escola_id)
CREATE TABLE IF NOT EXISTS public.matriculas (
  id TEXT PRIMARY KEY,
  aluno_id TEXT NOT NULL REFERENCES public.alunos(id) ON DELETE CASCADE,
  ano_letivo INT NOT NULL DEFAULT 2026,
  turma_id TEXT,
  serie TEXT,
  situacao TEXT NOT NULL DEFAULT 'Ativa',
  data_matricula DATE DEFAULT CURRENT_DATE,
  tipo_matricula TEXT DEFAULT 'Regular',
  status TEXT DEFAULT 'Ativo',
  escola_origem TEXT,
  observacoes TEXT,
  criado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  atualizado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. Tabela de Escolas
CREATE TABLE IF NOT EXISTS public.escolas (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  codigo_inep TEXT,
  codigo_escola TEXT,
  municipio TEXT,
  uf TEXT,
  tipo TEXT
);

-- 3. Tabela Fallback de Students
CREATE TABLE IF NOT EXISTS public.students (
  id TEXT PRIMARY KEY,
  codigo_simade TEXT,
  codigo_inep TEXT,
  nome_completo TEXT NOT NULL,
  nome_social TEXT,
  data_nascimento DATE,
  sexo TEXT,
  cor_raca TEXT,
  nacionalidade TEXT,
  uf_nascimento TEXT,
  municipio_nascimento TEXT,
  pais_origem TEXT,
  situacao_cadastral TEXT,
  escola_atual_id TEXT,
  arquivo_permanente BOOLEAN DEFAULT FALSE,
  averbado_nome BOOLEAN DEFAULT FALSE,
  filiacao JSONB DEFAULT '[]'::jsonb,
  documentos JSONB DEFAULT '{}'::jsonb,
  endereco JSONB DEFAULT '{}'::jsonb,
  necessidades_especiais JSONB DEFAULT '{}'::jsonb,
  matricula JSONB DEFAULT '{}'::jsonb,
  data_criacao TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  ultima_atualizacao TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 4. Tabela de Turmas
CREATE TABLE IF NOT EXISTS public.turmas (
  id TEXT PRIMARY KEY,
  codigo TEXT,
  nome TEXT NOT NULL,
  ano_administrativo TEXT DEFAULT '2026',
  periodo_letivo TEXT DEFAULT '2026 - Anual (Trimestral)',
  tipo_ensino TEXT DEFAULT 'Ensino Regular',
  nivel TEXT DEFAULT 'Ensino Fundamental',
  etapa TEXT,
  turno TEXT,
  tipo_turma TEXT DEFAULT 'Regular',
  situacao TEXT DEFAULT 'Ativo',
  escola_id TEXT,
  endereco_escola TEXT,
  matriz_curricular TEXT,
  disciplinas JSONB DEFAULT '[]'::jsonb,
  alunos_ids JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 5. Tabelas para Avaliação e Frequência (Grid)
CREATE TABLE IF NOT EXISTS public.disciplinas (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  codigo TEXT,
  area_conhecimento TEXT
);

CREATE TABLE IF NOT EXISTS public.turma_disciplinas (
  id TEXT PRIMARY KEY,
  turma_id TEXT NOT NULL,
  disciplina_id TEXT NOT NULL,
  professor_id TEXT,
  aulas_previstas INT DEFAULT 40,
  aulas_dadas INT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.avaliacoes (
  id TEXT PRIMARY KEY,
  turma_disciplina_id TEXT NOT NULL,
  trimestre TEXT NOT NULL,
  titulo TEXT,
  pontos NUMERIC DEFAULT 10,
  data_avaliacao DATE
);

CREATE TABLE IF NOT EXISTS public.notas (
  id TEXT PRIMARY KEY,
  avaliacao_id TEXT NOT NULL,
  aluno_id TEXT NOT NULL,
  nota NUMERIC,
  ausente BOOLEAN DEFAULT FALSE,
  nao_realizado BOOLEAN DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS public.aulas (
  id TEXT PRIMARY KEY,
  turma_disciplina_id TEXT NOT NULL,
  data DATE,
  status TEXT DEFAULT 'Realizada',
  trimestre TEXT,
  conteudo TEXT
);

CREATE TABLE IF NOT EXISTS public.chamadas (
  id TEXT PRIMARY KEY,
  aula_id TEXT NOT NULL,
  aluno_id TEXT NOT NULL,
  presente BOOLEAN DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS public.metas_aulas (
  id TEXT PRIMARY KEY,
  turma_id TEXT,
  trimestre TEXT NOT NULL,
  divisao_id TEXT,
  turma_disciplina_id TEXT,
  componente_curricular_id TEXT,
  escola_id TEXT,
  total_aulas INT DEFAULT 40,
  atualizado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Metas por disciplina/divisão na matriz curricular + médias mínimas (SIPRO → SIDED+)
ALTER TABLE IF EXISTS public.metas_aulas ADD COLUMN IF NOT EXISTS divisao_id TEXT;
ALTER TABLE IF EXISTS public.metas_aulas ADD COLUMN IF NOT EXISTS turma_disciplina_id TEXT;
ALTER TABLE IF EXISTS public.metas_aulas ADD COLUMN IF NOT EXISTS componente_curricular_id TEXT;
ALTER TABLE IF EXISTS public.metas_aulas ADD COLUMN IF NOT EXISTS escola_id TEXT;
ALTER TABLE IF EXISTS public.metas_aulas ALTER COLUMN turma_id DROP NOT NULL;
ALTER TABLE IF EXISTS public.parametro_divisoes ADD COLUMN IF NOT EXISTS media_minima NUMERIC;
ALTER TABLE IF EXISTS public.parametros ADD COLUMN IF NOT EXISTS media_minima_anual NUMERIC;

-- 6. Totais por disciplina e divisão (consolidado do SIDED+ / SIPRO)
-- "trimestre" é o identificador legado (NUMERIC = divisoes.ordem) e "divisao_id" é
-- o identificador oficial da divisão. A chave lógica é
-- (aluno_id, turma_disciplina_id, divisao_id) — o SIPRO atualiza a linha existente
-- em vez de inserir outra.
CREATE TABLE IF NOT EXISTS public.totais_disciplina_trimestre (
  id TEXT PRIMARY KEY,
  aluno_id TEXT NOT NULL,
  turma_disciplina_id TEXT NOT NULL,
  disciplina_id TEXT,
  divisao_id TEXT,
  trimestre NUMERIC NOT NULL,
  total NUMERIC,
  origem TEXT DEFAULT 'automatico',
  bloqueado_secretaria BOOLEAN DEFAULT FALSE,
  atualizado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
-- Recomendado (valide antes de aplicar, pois falha se já existirem duplicatas):
-- CREATE UNIQUE INDEX IF NOT EXISTS uq_totais_aluno_td_divisao
--   ON public.totais_disciplina_trimestre (aluno_id, turma_disciplina_id, divisao_id);

-- 7. Totais manuais da Secretaria (SIPRO) — hoje usada apenas para faltas manuais,
-- pois o total de nota é gravado em totais_disciplina_trimestre.
-- A tabela NÃO existe no banco de produção atual; é uma alteração pendente.
CREATE TABLE IF NOT EXISTS public.sipro_totais_secretaria (
  id TEXT PRIMARY KEY,
  aluno_id TEXT NOT NULL,
  turma_id TEXT NOT NULL,
  turma_disciplina_id TEXT NOT NULL,
  disciplina_id TEXT NOT NULL,
  divisao_id TEXT NOT NULL,
  trimestre NUMERIC NOT NULL,
  nota_total NUMERIC,
  falta_total INT,
  bloqueado BOOLEAN DEFAULT TRUE,
  observacao TEXT,
  criado_por TEXT DEFAULT 'Secretaria (SIPRO)',
  atualizado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 8. Módulo Matriz Curricular (Arquitetura Base)
-- ATENÇÃO: este script NÃO remove tabelas. Versões anteriores executavam
-- DROP TABLE ... CASCADE em periodos_letivos, divisoes, parametros,
-- parametro_divisoes e matrizes_curriculares, apagando dados reais.
-- As tabelas abaixo são criadas apenas quando ainda não existem.
-- Se precisar recriar a estrutura, faça backup e avalie manualmente.
CREATE TABLE public.periodos_letivos (
  id TEXT PRIMARY KEY,
  escola_id TEXT,
  nome TEXT NOT NULL,
  ano_administrativo INT NOT NULL,
  data_inicial DATE,
  data_final DATE,
  situacao TEXT DEFAULT 'Ativo',
  criado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  atualizado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE public.divisoes (
  id TEXT PRIMARY KEY,
  escola_id TEXT,
  nome TEXT NOT NULL,
  tipo TEXT NOT NULL,
  ordem INT DEFAULT 1,
  recuperacao_final BOOLEAN DEFAULT FALSE,
  conceito_final BOOLEAN DEFAULT FALSE,
  considerar_maior_nota BOOLEAN DEFAULT FALSE,
  data_inicio DATE,
  data_fim DATE,
  situacao TEXT DEFAULT 'Ativo',
  criado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  atualizado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE public.parametros (
  id TEXT PRIMARY KEY,
  escola_id TEXT,
  codigo TEXT,
  descricao TEXT NOT NULL,
  medida TEXT DEFAULT 'Nota',
  organizacao_curso TEXT DEFAULT 'Anual',
  tipo_divisao TEXT DEFAULT 'Trimestral',
  quantidade_casas_decimais INT DEFAULT 2,
  media_minima_anual NUMERIC,
  situacao TEXT DEFAULT 'Ativo',
  criado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  atualizado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE public.parametro_divisoes (
  id TEXT PRIMARY KEY,
  parametro_id TEXT NOT NULL REFERENCES public.parametros(id) ON DELETE CASCADE,
  divisao_id TEXT NOT NULL REFERENCES public.divisoes(id) ON DELETE RESTRICT,
  ordem_divisao INT DEFAULT 1,
  tipo_lancamento TEXT DEFAULT 'Avaliação/Frequência',
  formula_calculo TEXT DEFAULT 'Soma',
  valor_divisao NUMERIC DEFAULT 0,
  media_minima NUMERIC,
  data_inicio DATE,
  data_fim DATE,
  criado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE public.matrizes_curriculares (
  id TEXT PRIMARY KEY,
  escola_id TEXT,
  codigo TEXT,
  nome TEXT NOT NULL,
  tipo_ensino TEXT,
  nivel TEXT,
  etapa TEXT,
  curso TEXT,
  turno TEXT,
  especificidade TEXT,
  ano_administrativo INT,
  periodo_letivo_id TEXT REFERENCES public.periodos_letivos(id) ON DELETE RESTRICT,
  parametro_id TEXT REFERENCES public.parametros(id) ON DELETE RESTRICT,
  situacao TEXT DEFAULT 'Ativo',
  criado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  atualizado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.componentes_curriculares (
  id TEXT PRIMARY KEY,
  escola_id TEXT,
  matriz_id TEXT NOT NULL REFERENCES public.matrizes_curriculares(id) ON DELETE CASCADE,
  disciplina_nome TEXT NOT NULL,
  codigo_disciplina TEXT,
  area_conhecimento TEXT DEFAULT 'Linguagens',
  tipo_componente TEXT DEFAULT 'BNCC',
  carga_horaria_semanal INT DEFAULT 4,
  aulas_anuais INT DEFAULT 160,
  carga_horaria_anual TEXT DEFAULT '133:20:00',
  obrigatoria BOOLEAN DEFAULT TRUE,
  ordem_exibicao INT DEFAULT 1,
  situacao TEXT DEFAULT 'Ativo',
  criado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  atualizado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Módulo Enturmação e Histórico de Movimentações (SIGEA+)
CREATE TABLE IF NOT EXISTS public.enturmacoes (
  id TEXT PRIMARY KEY,
  aluno_id TEXT NOT NULL,
  aluno_nome TEXT,
  aluno_simade TEXT,
  matricula_id TEXT,
  escola_id TEXT NOT NULL,
  periodo_letivo_id TEXT,
  turma_id TEXT NOT NULL,
  turma_nome TEXT,
  turma_origem_id TEXT,
  turma_origem_nome TEXT,
  turma_destino_id TEXT,
  turma_destino_nome TEXT,
  tipo_movimentacao TEXT DEFAULT 'ENTURMACAO',
  situacao TEXT DEFAULT 'Ativa',
  data_enturmacao DATE DEFAULT CURRENT_DATE,
  data_encerramento DATE,
  motivo TEXT,
  observacoes TEXT,
  usuario_responsavel TEXT DEFAULT 'Secretaria (SIGEA+)',
  criado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  atualizado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.enturmacao_historico (
  id TEXT PRIMARY KEY,
  enturmacao_id TEXT NOT NULL,
  aluno_id TEXT NOT NULL,
  aluno_nome TEXT NOT NULL,
  matricula_id TEXT,
  escola_id TEXT NOT NULL,
  periodo_letivo_id TEXT,
  periodo_letivo_nome TEXT,
  turma_origem_id TEXT,
  turma_origem_nome TEXT,
  turma_destino_id TEXT,
  turma_destino_nome TEXT,
  tipo_movimentacao TEXT NOT NULL,
  motivo TEXT,
  observacoes TEXT,
  usuario_responsavel TEXT DEFAULT 'Secretaria (SIGEA+)',
  data_movimentacao TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  criado_em TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 9. Permissões RLS (Row Level Security)
-- ATENÇÃO: as políticas abaixo são PERMISSIVAS (FOR ALL USING (true)) e refletem
-- a arquitetura atual do SIPRO+ (acesso direto do navegador com a chave anon).
-- Isso significa que qualquer portador da chave anon pode ler/gravar todas as
-- tabelas. A substituição por políticas por papel (Supabase Auth / API server-side)
-- está documentada como pendência de banco no relatório de revisão e NÃO deve ser
-- aplicada sem planejar a migração do fluxo de autenticação.
ALTER TABLE public.alunos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.escolas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.turmas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disciplinas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.turma_disciplinas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.avaliacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aulas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chamadas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.metas_aulas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.totais_disciplina_trimestre ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sipro_totais_secretaria ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.periodos_letivos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.divisoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.parametros ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.parametro_divisoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matrizes_curriculares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.componentes_curriculares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matriculas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enturmacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enturmacao_historico ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Acesso público alunos" ON public.alunos;
CREATE POLICY "Acesso público alunos" ON public.alunos FOR ALL USING (true);

DROP POLICY IF EXISTS "Acesso público escolas" ON public.escolas;
CREATE POLICY "Acesso público escolas" ON public.escolas FOR ALL USING (true);

DROP POLICY IF EXISTS "Acesso público students" ON public.students;
CREATE POLICY "Acesso público students" ON public.students FOR ALL USING (true);

DROP POLICY IF EXISTS "Acesso público turmas" ON public.turmas;
CREATE POLICY "Acesso público turmas" ON public.turmas FOR ALL USING (true);

DROP POLICY IF EXISTS "Acesso público disciplinas" ON public.disciplinas;
CREATE POLICY "Acesso público disciplinas" ON public.disciplinas FOR ALL USING (true);

DROP POLICY IF EXISTS "Acesso público turma_disciplinas" ON public.turma_disciplinas;
CREATE POLICY "Acesso público turma_disciplinas" ON public.turma_disciplinas FOR ALL USING (true);

DROP POLICY IF EXISTS "Acesso público avaliacoes" ON public.avaliacoes;
CREATE POLICY "Acesso público avaliacoes" ON public.avaliacoes FOR ALL USING (true);

DROP POLICY IF EXISTS "Acesso público notas" ON public.notas;
CREATE POLICY "Acesso público notas" ON public.notas FOR ALL USING (true);

DROP POLICY IF EXISTS "Acesso público aulas" ON public.aulas;
CREATE POLICY "Acesso público aulas" ON public.aulas FOR ALL USING (true);

DROP POLICY IF EXISTS "Acesso público chamadas" ON public.chamadas;
CREATE POLICY "Acesso público chamadas" ON public.chamadas FOR ALL USING (true);

DROP POLICY IF EXISTS "Acesso público metas_aulas" ON public.metas_aulas;
CREATE POLICY "Acesso público metas_aulas" ON public.metas_aulas FOR ALL USING (true);

DROP POLICY IF EXISTS "Acesso público totais_disciplina_trimestre" ON public.totais_disciplina_trimestre;
CREATE POLICY "Acesso público totais_disciplina_trimestre" ON public.totais_disciplina_trimestre FOR ALL USING (true);

DROP POLICY IF EXISTS "Acesso público sipro_totais_secretaria" ON public.sipro_totais_secretaria;
CREATE POLICY "Acesso público sipro_totais_secretaria" ON public.sipro_totais_secretaria FOR ALL USING (true);

DROP POLICY IF EXISTS "Acesso público periodos_letivos" ON public.periodos_letivos;
CREATE POLICY "Acesso público periodos_letivos" ON public.periodos_letivos FOR ALL USING (true);

DROP POLICY IF EXISTS "Acesso público divisoes" ON public.divisoes;
CREATE POLICY "Acesso público divisoes" ON public.divisoes FOR ALL USING (true);

DROP POLICY IF EXISTS "Acesso público parametros" ON public.parametros;
CREATE POLICY "Acesso público parametros" ON public.parametros FOR ALL USING (true);

DROP POLICY IF EXISTS "Acesso público parametro_divisoes" ON public.parametro_divisoes;
CREATE POLICY "Acesso público parametro_divisoes" ON public.parametro_divisoes FOR ALL USING (true);

DROP POLICY IF EXISTS "Acesso público matrizes_curriculares" ON public.matrizes_curriculares;
CREATE POLICY "Acesso público matrizes_curriculares" ON public.matrizes_curriculares FOR ALL USING (true);

DROP POLICY IF EXISTS "Acesso público componentes_curriculares" ON public.componentes_curriculares;
CREATE POLICY "Acesso público componentes_curriculares" ON public.componentes_curriculares FOR ALL USING (true);

DROP POLICY IF EXISTS "Acesso público matriculas" ON public.matriculas;
CREATE POLICY "Acesso público matriculas" ON public.matriculas FOR ALL USING (true);

-- 5. Tabelas do Módulo Transporte Escolar
ALTER TABLE IF EXISTS public.veiculos_transporte ADD COLUMN IF NOT EXISTS nome_veiculo TEXT;
ALTER TABLE IF EXISTS public.veiculos_transporte ADD COLUMN IF NOT EXISTS nome TEXT;

CREATE TABLE IF NOT EXISTS public.sipro_transporte_declaracao (
  id TEXT PRIMARY KEY,
  escola_id TEXT NOT NULL,
  respondido BOOLEAN DEFAULT TRUE,
  data_resposta TEXT,
  possui_transporte TEXT DEFAULT 'Sim',
  orgao_responsavel TEXT DEFAULT 'Município',
  orgao_responsavel_outro TEXT,
  bairros_municipio_atendidos TEXT,
  numero_rotas_aproximado INT DEFAULT 0,
  possui_contrato_ativo TEXT DEFAULT 'Não',
  detalhes_contrato TEXT,
  raio_atendimento_km NUMERIC DEFAULT 0,
  pago_valor_escola_orgao TEXT DEFAULT 'Não',
  detalhes_valor_orgao TEXT,
  controla_quem_usa TEXT DEFAULT 'Sim',
  como_faz_controle TEXT,
  uso_de_acordo_com_endereco TEXT DEFAULT 'Sim',
  quem_pode_utilizar TEXT,
  existe_documento_autorizacao TEXT DEFAULT 'Sim',
  detalhes_autorizacao TEXT,
  rota_atende_mais_de_um_bairro TEXT DEFAULT 'Sim',
  veiculo_possui_mais_de_uma_rota TEXT DEFAULT 'Sim',
  existe_aluno_residente_nao_utiliza TEXT DEFAULT 'Não',
  pais_pagam_valor TEXT DEFAULT 'Não',
  detalhes_pagamento_pais TEXT,
  observacoes_adicionais TEXT,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.bairros_transporte (
  id TEXT PRIMARY KEY,
  escola_id TEXT NOT NULL,
  nome TEXT NOT NULL,
  municipio TEXT NOT NULL,
  uf TEXT DEFAULT 'MG',
  possui_transporte BOOLEAN DEFAULT TRUE,
  ponto_referencia TEXT,
  lat NUMERIC,
  lng NUMERIC,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.veiculos_transporte (
  id TEXT PRIMARY KEY,
  escola_id TEXT NOT NULL,
  tipo TEXT NOT NULL DEFAULT 'Ônibus',
  placa TEXT NOT NULL,
  cor TEXT DEFAULT 'Amarelo',
  marca TEXT,
  modelo TEXT,
  ano INT,
  capacidade_sentados INT DEFAULT 40,
  capacidade_em_pe INT DEFAULT 0,
  capacidade_total INT DEFAULT 40,
  status TEXT DEFAULT 'Ativo',
  motorista_nome TEXT,
  motorista_contato TEXT,
  orgao_responsavel TEXT DEFAULT 'Prefeitura Municipal',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.rotas_transporte (
  id TEXT PRIMARY KEY,
  escola_id TEXT NOT NULL,
  codigo TEXT NOT NULL,
  nome TEXT NOT NULL,
  sentido TEXT DEFAULT 'Ida e Volta',
  status TEXT DEFAULT 'Ativa',
  veiculo_id TEXT REFERENCES public.veiculos_transporte(id) ON DELETE SET NULL,
  bairros_ida_ids JSONB DEFAULT '[]'::jsonb,
  bairros_ida_nomes JSONB DEFAULT '[]'::jsonb,
  bairros_volta_ids JSONB DEFAULT '[]'::jsonb,
  bairros_volta_nomes JSONB DEFAULT '[]'::jsonb,
  bairros_ids JSONB DEFAULT '[]'::jsonb,
  bairros_nomes JSONB DEFAULT '[]'::jsonb,
  horario_ida_turno TEXT,
  horario_ida_inicio TEXT,
  horario_volta_turno TEXT,
  horario_volta_inicio TEXT,
  observacoes TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.sipro_transporte_declaracao ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bairros_transporte ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.veiculos_transporte ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rotas_transporte ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Acesso público sipro_transporte_declaracao" ON public.sipro_transporte_declaracao;
CREATE POLICY "Acesso público sipro_transporte_declaracao" ON public.sipro_transporte_declaracao FOR ALL USING (true);

DROP POLICY IF EXISTS "Acesso público bairros_transporte" ON public.bairros_transporte;
CREATE POLICY "Acesso público bairros_transporte" ON public.bairros_transporte FOR ALL USING (true);

DROP POLICY IF EXISTS "Acesso público veiculos_transporte" ON public.veiculos_transporte;
CREATE POLICY "Acesso público veiculos_transporte" ON public.veiculos_transporte FOR ALL USING (true);

DROP POLICY IF EXISTS "Acesso público rotas_transporte" ON public.rotas_transporte;
CREATE POLICY "Acesso público rotas_transporte" ON public.rotas_transporte FOR ALL USING (true);
`;

// Fetch Schools from Supabase (trying 'escolas' first, fallback to 'schools')
export async function fetchSchoolsFromSupabase(escolaId?: string | null): Promise<{ data: School[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) {
    return { data: [], error: 'Sistema indisponível no momento. Tente novamente.' };
  }

  try {
    // Try primary table 'escolas'
    if (!escolaId) return { data: [], error: null };
    // Só as colunas que a tela usa; se alguma não existir nesta base,
    // volta para a consulta antiga em vez de quebrar a carga.
    let { data, error } = await client.from('escolas')
      .select('id,nome,codigo_inep,municipio,uf,tipo').eq('id', escolaId);
    if (error) {
      const completa = await client.from('escolas').select('*').eq('id', escolaId);
      if (!completa.error) { data = completa.data; error = null; }
    }

    // Fallback to 'schools' if 'escolas' table doesn't exist or returns error
    if (error) {
      const fallback = await client.from('schools').select('*').eq('id', escolaId);
      if (!fallback.error && fallback.data) {
        data = fallback.data;
        error = null;
      }
    }

    if (error) {
      return { data: [], error: 'Erro ao carregar as escolas. Tente novamente.' };
    }

    if (!data || data.length === 0) {
      return { data: [], error: null };
    }

    const mapped: School[] = data.map((item: any) => ({
      id: item.id,
      name: item.nome || item.name || 'Escola sem Nome',
      codeInep: item.codigo_inep || item.code_inep || item.codeInep || item.codigo_escola || '',
      city: item.municipio || item.city || item.cidade || '',
      uf: item.uf || 'MG',
      network: item.tipo || item.network || item.rede || 'Municipal',
    }));

    return { data: mapped, error: null };
  } catch (e: any) {
    return { data: [], error: 'Falha de conexão. Tente novamente.' };
  }
}

// Fetch Students from Supabase (trying 'alunos' first, fallback to 'students')
export async function fetchStudentsFromSupabase(
  escolaId?: string | null,
  opcoes?: { forcar?: boolean },
): Promise<{ data: Student[]; error: string | null }> {
  if (!escolaId) return { data: [], error: null };
  return comCacheCarga(
    `alunos:${escolaId}`, 30_000,
    () => buscarStudentsFromSupabase(escolaId),
    opcoes?.forcar,
  );
}

async function buscarStudentsFromSupabase(escolaId: string): Promise<{ data: Student[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) {
    return { data: [], error: 'Sistema indisponível no momento. Tente novamente.' };
  }

  try {
    // Só as colunas que o mapeamento abaixo usa: a lista de estudantes
    // é a maior carga da abertura e vinha com a linha inteira.
    const colunasAlunos = 'id,codigo_simade,codigo_inep,nome_completo,nome_social,data_nascimento,sexo,cor_raca,nacionalidade,uf_naturalidade,naturalidade,pais_origem,situacao_final,recebe_beneficios_programas_sociais,escola_id,turma_id,turma,remanejado,arquivo_permanente,averbado_nome,filiacao,irmaos,documentos,endereco,necessidades_especiais,matricula,cpf,nome_mae,nome_pai,nivel_ensino,etapa,turno,transporte_escolar,opcao_transporte,atendimento_hospitalar_domiciliar,poder_publico_transporte,veiculos_transporte_rodoviario,veiculos_transporte_aquaviario,necessidade_especial_opcao,transtorno_espectro_autista,altas_habilidades_superdotacao,outros_necessidades,observacoes_necessidades,exclusivo_sala_recursos,exclusivo_certificacao,created_at';
    let { data, error } = await client.from('alunos').select(colunasAlunos).eq('escola_id', escolaId).order('nome_completo', { ascending: true });
    if (error) {
      const completa = await client.from('alunos').select('*').eq('escola_id', escolaId).order('nome_completo', { ascending: true });
      if (!completa.error) { data = completa.data; error = null; }
    }

    // Fallback to 'students' if 'alunos' table error
    if (error) {
      const fallback = await client.from('students').select('*').eq('escola_id', escolaId).order('nome_completo', { ascending: true });
      if (!fallback.error && fallback.data) {
        data = fallback.data;
        error = null;
      }
    }

    if (error) {
      return { data: [], error: 'Erro ao carregar os alunos. Tente novamente.' };
    }

    if (!data) return { data: [], error: null };

    const mapped: Student[] = data.map((item: any) => {
      // Parse filiacao from mae/pai if string/null
      let filiacaoArr = [];
      if (typeof item.filiacao === 'string') {
        try { filiacaoArr = JSON.parse(item.filiacao); } catch { filiacaoArr = []; }
      } else if (Array.isArray(item.filiacao)) {
        filiacaoArr = item.filiacao;
      } else {
        if (item.nome_mae) filiacaoArr.push({ id: '1', nome: item.nome_mae, tipo: 'MÃE', principalResponsavel: true, resideComAluno: true });
        if (item.nome_pai) filiacaoArr.push({ id: '2', nome: item.nome_pai, tipo: 'PAI', principalResponsavel: false, resideComAluno: false });
      }

      // Parse irmaos
      let irmaosArr = [];
      if (typeof item.irmaos === 'string') {
        try { irmaosArr = JSON.parse(item.irmaos); } catch { irmaosArr = []; }
      } else if (Array.isArray(item.irmaos)) {
        irmaosArr = item.irmaos;
      }

      // Parse endereco
      let endObj: any = {};
      if (typeof item.endereco === 'string') {
        try { endObj = JSON.parse(item.endereco); } catch { endObj = { logradouro: item.endereco }; }
      } else if (typeof item.endereco === 'object' && item.endereco !== null) {
        endObj = item.endereco;
      }
      if (item.transporte_escolar) endObj.transporteEscolar = item.transporte_escolar;
      if (item.opcao_transporte) endObj.opcaoTransporte = item.opcao_transporte;
      if (item.atendimento_hospitalar_domiciliar) endObj.atendimentoHospitalarDomiciliar = item.atendimento_hospitalar_domiciliar;
      if (item.poder_publico_transporte) endObj.poderPublicoTransporte = item.poder_publico_transporte;
      if (item.veiculos_transporte_rodoviario) {
        endObj.veiculosTransporteRodoviario = typeof item.veiculos_transporte_rodoviario === 'string'
          ? JSON.parse(item.veiculos_transporte_rodoviario)
          : item.veiculos_transporte_rodoviario;
      }
      if (item.veiculos_transporte_aquaviario) {
        endObj.veiculosTransporteAquaviario = typeof item.veiculos_transporte_aquaviario === 'string'
          ? JSON.parse(item.veiculos_transporte_aquaviario)
          : item.veiculos_transporte_aquaviario;
      }

      // Parse necessidadesEspeciais
      let neObj: any = {};
      if (typeof item.necessidades_especiais === 'string') {
        try { neObj = JSON.parse(item.necessidades_especiais); } catch { neObj = {}; }
      } else if (typeof item.necessidades_especiais === 'object' && item.necessidades_especiais !== null) {
        neObj = item.necessidades_especiais;
      } else if (typeof item.necessidadesEspeciais === 'object' && item.necessidadesEspeciais !== null) {
        neObj = item.necessidadesEspeciais;
      }

      if (item.necessidade_especial_opcao) neObj.necessidadeEspecialOpcao = item.necessidade_especial_opcao;
      if (item.transtorno_espectro_autista) neObj.transtornoEspectroAutista = item.transtorno_espectro_autista;
      if (item.altas_habilidades_superdotacao) neObj.altasHabilidadesSuperdotacao = item.altas_habilidades_superdotacao;
      if (item.outros_necessidades) neObj.outrosNecessidades = item.outros_necessidades;
      if (item.observacoes_necessidades) neObj.observacoes = item.observacoes_necessidades;
      if (item.exclusivo_sala_recursos !== undefined && item.exclusivo_sala_recursos !== null) neObj.exclusivoSalaRecursos = item.exclusivo_sala_recursos;
      if (item.exclusivo_certificacao !== undefined && item.exclusivo_certificacao !== null) neObj.exclusivoCertificacao = item.exclusivo_certificacao;

      // Ensure possuiNecessidades is set
      neObj.possuiNecessidades = Boolean(
        neObj.possuiNecessidades ||
        (neObj.necessidadeEspecialOpcao && neObj.necessidadeEspecialOpcao !== 'Não possui') ||
        (neObj.transtornoEspectroAutista && neObj.transtornoEspectroAutista !== 'Não possui') ||
        (neObj.altasHabilidadesSuperdotacao && neObj.altasHabilidadesSuperdotacao !== 'Não possui') ||
        (neObj.outrosNecessidades && neObj.outrosNecessidades !== 'Não possui') ||
        (Array.isArray(neObj.deficiencias) && neObj.deficiencias.length > 0) ||
        neObj.exclusivoSalaRecursos ||
        neObj.exclusivoCertificacao
      );

      // Parse documentos
      let docObj: any = {};
      if (typeof item.documentos === 'string') {
        try { docObj = JSON.parse(item.documentos); } catch { docObj = {}; }
      } else if (typeof item.documentos === 'object' && item.documentos !== null) {
        docObj = item.documentos;
      }
      if (item.cpf && !docObj.cpf) docObj.cpf = item.cpf;

      // Parse matricula
      let matObj: any = {};
      if (typeof item.matricula === 'string') {
        try { matObj = JSON.parse(item.matricula); } catch { matObj = {}; }
      } else if (typeof item.matricula === 'object' && item.matricula !== null) {
        matObj = { ...item.matricula };
      }
      if (!matObj.etapaModalidade && item.nivel_ensino) matObj.etapaModalidade = item.nivel_ensino;
      if (!matObj.anoSeriePretendida && item.etapa) matObj.anoSeriePretendida = item.etapa;
      if (!matObj.turmaId && (item.turma_id || item.turmaId)) matObj.turmaId = item.turma_id || item.turmaId;
      matObj.turma = resolveTurmaName(matObj.turma || item.turma, matObj.turmaId);
      if (!matObj.turnoPreferencial && item.turno) matObj.turnoPreferencial = item.turno;

      return {
        id: item.id,
        codigoSimade: item.codigo_simade || item.codigoSimade || '',
        codigoInep: item.codigo_inep || item.codigoInep || '',
        nomeCompleto: item.nome_completo || item.nomeCompleto || '',
        nomeSocial: item.nome_social || item.nomeSocial || '',
        dataNascimento: item.data_nascimento || item.dataNascimento || '',
        sexo: item.sexo || 'Outro',
        corRaca: item.cor_raca || item.corRaca || 'Não declarada',
        nacionalidade: item.nacionalidade || 'Brasileira',
        ufNascimento: item.uf_naturalidade || item.uf_nascimento || item.ufNascimento || 'MG',
        municipioNascimento: item.naturalidade || item.municipio_nascimento || item.municipioNascimento || '',
        paisOrigem: item.pais_origem || item.paisOrigem,
        situacaoCadastral: item.situacao_final || item.situacao_cadastral || item.situacaoCadastral || 'Ativo',
        recebeBeneficiosProgramasSociais: Boolean(item.recebe_beneficios_programas_sociais ?? item.recebeBeneficiosProgramasSociais ?? false),
        escolaAtualId: item.escola_id || item.escola_atual_id || item.escolaAtualId || '',
        remanejado: Boolean(item.remanejado ?? item.is_remanejado ?? false),
        arquivoPermanente: item.arquivo_permanente ?? item.arquivoPermanente ?? false,
        averbadoNome: item.averbado_nome ?? item.averbadoNome ?? false,
        filiacao: filiacaoArr,
        irmaos: irmaosArr,
        documentos: docObj,
        endereco: endObj,
        necessidadesEspeciais: neObj,
        matricula: matObj,
        dataCriacao: item.created_at || item.data_criacao || new Date().toISOString().split('T')[0],
        ultimaAtualizacao: item.created_at || item.ultima_atualizacao || new Date().toISOString().split('T')[0],
      };
    });

    return { data: ordenarAlunos(mapped), error: null };
  } catch (e: any) {
    return { data: [], error: 'Falha ao buscar os alunos. Tente novamente.' };
  }
}

// Fetch Turmas from Supabase table 'turmas'
//
// Contrato real de `turmas`: id, codigo, nome, ano, nivel, etapa_ensino, ano_serie,
// turno, escola_id, periodo_letivo_id (não existem ano_administrativo,
// periodo_letivo, tipo_ensino, tipo_turma, situacao, disciplinas, alunos_ids).
// Disciplinas vêm de turma_disciplinas + disciplinas e alunos de alunos.turma_id.
// Nenhum valor fictício é usado quando o dado não existe.
export async function fetchTurmasFromSupabase(
  escolaId?: string,
  opcoes?: { forcar?: boolean },
): Promise<{ data: Turma[]; error: string | null }> {
  if (!escolaId) return { data: [], error: null };
  // Início, Enturmar, Aulas e Notas pedem a mesma lista: busca uma
  // vez e reusa por 30s, sempre na chave da escola e do ano letivo.
  return comCacheCarga(
    `turmas:${escolaId}:${periodoAnoLetivoSelecionado(escolaId) || ''}`, 30_000,
    () => buscarTurmasFromSupabase(escolaId),
    opcoes?.forcar,
  );
}

async function buscarTurmasFromSupabase(escolaId: string): Promise<{ data: Turma[]; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) {
    return { data: [], error: 'Sistema indisponível no momento. Tente novamente.' };
  }

  try {
    let query = client
      .from('turmas')
      .select('id,codigo,nome,nome_simples:sigla,ano,nivel,etapa_agregada,etapa_ensino,etapa_ensino_inep,ano_serie,turno,escola_id,periodo_letivo_id,numero_maximo_alunos,limite_vagas,tipo_ensino_sigla')
      .eq('escola_id', escolaId);
    const periodoAnoLetivo = periodoAnoLetivoSelecionado(escolaId);
    if (periodoAnoLetivo) {
      // Filtro global de Ano letivo: turmas só do ano escolhido.
      query = query.eq('periodo_letivo_id', periodoAnoLetivo);
    }

    const { data, error } = await query.order('nome', { ascending: true });

    if (error) {
      return { data: [], error: 'Erro ao carregar as turmas. Tente novamente.' };
    }
    if (!data || data.length === 0) {
      return { data: [], error: null };
    }

    const turmaIds = data.map((t: any) => t.id);
    const periodoIds = [...new Set(data.map((t: any) => t.periodo_letivo_id).filter(Boolean))];
    const escolaIds = [...new Set(data.map((t: any) => t.escola_id).filter(Boolean))];

    const [tdRes, periodosRes, alunosRes, escolasRes] = await Promise.all([
      client.from('turma_disciplinas').select('id,turma_id,disciplina_id,professor_id').in('turma_id', turmaIds),
      periodoIds.length > 0
        ? client.from('periodos_letivos').select('id,nome,ano_administrativo,situacao').in('id', periodoIds)
        : Promise.resolve({ data: [] as any[], error: null as any }),
      client.from('alunos').select('id,turma_id').in('turma_id', turmaIds),
      escolaIds.length > 0
        ? client.from('escolas').select('id,nome,municipio,uf,endereco,numero,bairro').in('id', escolaIds)
        : Promise.resolve({ data: [] as any[], error: null as any }),
    ]);

    if (tdRes.error) {
      return { data: [], error: 'Erro ao consultar as disciplinas das turmas. Tente novamente.' };
    }
    if (alunosRes.error) {
      return { data: [], error: 'Erro ao consultar os alunos das turmas. Tente novamente.' };
    }

    const tdRows = (tdRes.data ?? []) as any[];
    const discIds = [...new Set(tdRows.map((td) => td.disciplina_id).filter(Boolean))];

    const profIds = [...new Set(tdRows.map((td) => td.professor_id).filter(Boolean))];
    // Nomes de disciplina e de professor não dependem um do outro:
    // vão juntos, uma ida a menos esperando o servidor.
    const [discRes, profRes] = await Promise.all([
      discIds.length > 0
        ? client.from('disciplinas').select('id,nome').in('id', discIds)
        : Promise.resolve({ data: [] as any[], error: null as any }),
      profIds.length > 0
        ? client.from('professores').select('id,nome').in('id', profIds)
        : Promise.resolve({ data: [] as any[], error: null as any }),
    ]);
    if (discRes.error) {
      return { data: [], error: 'Erro ao consultar as disciplinas. Tente novamente.' };
    }
    const discNomeMap = new Map(((discRes.data ?? []) as any[]).map((d: any) => [d.id, d.nome]));
    const profNomeMap = new Map<string, string>();
    ((profRes.data ?? []) as any[]).forEach((u: any) => profNomeMap.set(u.id, u.nome || u.id));
    const discPorTurma = new Map<string, Disciplina[]>();
    tdRows.forEach((td) => {
      const list = discPorTurma.get(td.turma_id) ?? [];
      list.push({ id: td.disciplina_id, nome: discNomeMap.get(td.disciplina_id) ?? td.disciplina_id, professorNome: td.professor_id ? profNomeMap.get(td.professor_id) ?? null : null });
      discPorTurma.set(td.turma_id, list);
    });

    const alunosPorTurma = new Map<string, string[]>();
    ((alunosRes.data ?? []) as any[]).forEach((a) => {
      if (!a.turma_id) return;
      const list = alunosPorTurma.get(a.turma_id) ?? [];
      list.push(a.id);
      alunosPorTurma.set(a.turma_id, list);
    });

    const periodoMap = new Map<string, any>(
      ((periodosRes.data ?? []) as any[]).map((p) => [p.id, p])
    );
    const escolaMap = new Map<string, any>(((escolasRes.data ?? []) as any[]).map((e) => [e.id, e]));

    const mapped: Turma[] = data.map((item: any) => {
      const periodo = item.periodo_letivo_id ? periodoMap.get(item.periodo_letivo_id) : undefined;
      const escola = item.escola_id ? escolaMap.get(item.escola_id) : undefined;
      const endereco = escola
        ? [escola.endereco, escola.numero, escola.bairro].filter(Boolean).join(', ') +
          (escola.municipio ? ` - ${escola.municipio}/${escola.uf || ''}` : '')
        : '';

      return {
        id: item.id,
        codigo: item.codigo || '',
        nome: item.nome || 'Turma sem Nome',
        nomeSimples: item.nome_simples || undefined,
        anoLetivo: periodo?.ano_administrativo ? String(periodo.ano_administrativo) : '',
        periodoLetivo: periodo?.nome || '',
        periodoLetivoId: item.periodo_letivo_id || undefined,
        tipoEnsino: item.tipo_ensino_sigla || '',
        nivel: item.nivel || '',
        etapa: item.ano_serie || item.etapa_ensino_inep || item.etapa_ensino || item.ano || '',
        etapaAgregada: item.etapa_agregada || item.nivel || '',
        etapaEnsino: item.etapa_ensino_inep || item.etapa_ensino || item.ano_serie || '',
        capacidade: item.numero_maximo_alunos ?? item.limite_vagas ?? null,
        numeroMaximoAlunos: item.numero_maximo_alunos ?? null,
        limiteVagas: item.limite_vagas ?? null,
        turno: item.turno || '',
        tipoTurma: '',
        situacao: periodo?.situacao === 'Encerrado' ? 'Encerrado' : 'Ativo',
        escolaId: item.escola_id || escolaId || '',
        enderecoEscola: endereco,
        matrizCurricular: '',
        disciplinas: discPorTurma.get(item.id) ?? [],
        alunosIds: alunosPorTurma.get(item.id) ?? [],
      };
    });

    return { data: ordenarTurmas(mapped), error: null };
  } catch (e: any) {
    return { data: [], error: 'Falha ao buscar as turmas. Tente novamente.' };
  }
}

// Save or update Turma in Supabase 'turmas' table
export async function saveTurmaToSupabase(turma: Turma): Promise<{ success: boolean; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, error: 'Sistema indisponível no momento. Tente novamente.' };
  }

  try {
    const row = {
      id: turma.id,
      codigo: turma.codigo || null,
      nome: turma.nome,
      periodo_letivo_id:
        turma.periodoLetivoId || periodoAnoLetivoSelecionado(turma.escolaId) || null,
      tipo_ensino: turma.tipoEnsino,
      nivel: turma.nivel,
      etapa: turma.etapa,
      turno: turma.turno,
      tipo_turma: turma.tipoTurma,
      situacao: turma.situacao,
      escola_id: turma.escolaId,
      endereco_escola: turma.enderecoEscola,
      matriz_curricular: turma.matrizCurricular,
      disciplinas: turma.disciplinas,
      alunos_ids: turma.alunosIds,
    };

    const res = await upsertWithColumnFallback(client, 'turmas', row);
    if (!res.error) {
      invalidarCacheCarga('turmas:');
      invalidarCacheCarga('turmas-pedagogico:');
      invalidarCacheCarga('contagens-turmas:');
      return { success: true, error: null };
    }
    return { success: false, error: limparMensagemTecnica(res.error.message) };
  } catch (e: any) {
    return { success: false, error: 'Erro ao salvar a turma. Tente novamente.' };
  }
}

// Format Student object to Supabase database row format for 'alunos' or 'students'
function studentToAlunosRow(student: Student) {
  const mae = student.filiacao?.find((f) => (f.tipo as string) === 'Mãe' || (f.tipo as string) === 'MÃE')?.nome || student.filiacao?.[0]?.nome || '';
  const pai = student.filiacao?.find((f) => (f.tipo as string) === 'Pai' || (f.tipo as string) === 'PAI')?.nome || '';

  // Extract or default turma_id
  const mat = (student.matricula || {}) as any;
  const turmaId = mat?.turmaId || mat?.turma || null;

  const end = typeof student.endereco === 'object' ? (student.endereco as any) : {};
  const ne = (student.necessidadesEspeciais || {}) as any;

  return {
    id: student.id,
    nome_completo: student.nomeCompleto,
    codigo_simade: student.codigoSimade || null,
    codigo_inep: student.codigoInep || null,
    data_nascimento: student.dataNascimento || null,
    sexo: student.sexo || 'Outro',
    cor_raca: student.corRaca || 'Não declarada',
    escola_id: student.escolaAtualId || null,
    turma_id: turmaId,
    cpf: student.documentos?.cpf || null,
    nome_mae: mae || null,
    nome_pai: pai || null,
    naturalidade: student.municipioNascimento || null,
    uf_naturalidade: student.ufNascimento || null,
    situacao_final: student.situacaoCadastral || 'Ativo',
    recebe_beneficios_programas_sociais: Boolean(student.recebeBeneficiosProgramasSociais),
    etapa: student.matricula?.anoSeriePretendida || student.matricula?.etapaModalidade || null,
    nivel_ensino: student.matricula?.etapaModalidade || null,
    turno: student.matricula?.turnoPreferencial || null,
    filiacao: typeof student.filiacao === 'object' ? JSON.stringify(student.filiacao || []) : student.filiacao,
    irmaos: typeof student.irmaos === 'object' ? JSON.stringify(student.irmaos || []) : student.irmaos,
    documentos: typeof student.documentos === 'object' ? JSON.stringify(student.documentos || {}) : student.documentos,
    endereco: typeof student.endereco === 'object' ? JSON.stringify(student.endereco || {}) : student.endereco,
    necessidades_especiais: typeof student.necessidadesEspeciais === 'object' ? JSON.stringify(student.necessidadesEspeciais || {}) : student.necessidadesEspeciais,
    matricula: typeof student.matricula === 'object' ? JSON.stringify(student.matricula || {}) : student.matricula,
    atendimento_hospitalar_domiciliar: end?.atendimentoHospitalarDomiciliar || 'Não recebe',
    transporte_escolar: end?.transporteEscolar || 'Não utiliza',
    poder_publico_transporte: end?.poderPublicoTransporte || 'Municipal',
    veiculos_transporte_rodoviario: end?.veiculosTransporteRodoviario || [],
    veiculos_transporte_aquaviario: end?.veiculosTransporteAquaviario || [],
    opcao_transporte: end?.opcaoTransporte || 'Não informado',
    necessidade_especial_opcao: ne.necessidadeEspecialOpcao || null,
    transtorno_espectro_autista: ne.transtornoEspectroAutista || null,
    altas_habilidades_superdotacao: ne.altasHabilidadesSuperdotacao || null,
    outros_necessidades: ne.outrosNecessidades || null,
    observacoes_necessidades: ne.observacoes || null,
    exclusivo_sala_recursos: ne.exclusivoSalaRecursos || false,
    exclusivo_certificacao: ne.exclusivoCertificacao || false,
    remanejado: student.remanejado ?? false,
  };
}

function studentToStudentsRow(student: Student) {
  return {
    id: student.id,
    codigo_simade: student.codigoSimade,
    codigo_inep: student.codigoInep,
    nome_completo: student.nomeCompleto,
    nome_social: student.nomeSocial || null,
    data_nascimento: student.dataNascimento || null,
    sexo: student.sexo,
    cor_raca: student.corRaca,
    nacionalidade: student.nacionalidade,
    uf_nascimento: student.ufNascimento,
    municipio_nascimento: student.municipioNascimento,
    pais_origem: student.paisOrigem || null,
    situacao_cadastral: student.situacaoCadastral,
    recebe_beneficios_programas_sociais: Boolean(student.recebeBeneficiosProgramasSociais),
    escola_atual_id: student.escolaAtualId,
    arquivo_permanente: student.arquivoPermanente,
    averbado_nome: student.averbadoNome,
    filiacao: student.filiacao,
    documentos: student.documentos,
    endereco: student.endereco,
    necessidades_especiais: student.necessidadesEspeciais,
    matricula: student.matricula,
    data_criacao: student.dataCriacao || new Date().toISOString(),
    ultima_atualizacao: new Date().toISOString(),
  };
}

// Helper to handle upsert with dynamic fallback for missing columns or constraints in Supabase
export async function upsertWithColumnFallback(
  client: any,
  table: string,
  dataOrList: Record<string, any> | Record<string, any>[]
): Promise<{ data?: any; error: any; droppedColumns?: string[] }> {
  const isArray = Array.isArray(dataOrList);
  let currentPayload: Record<string, any>[] = isArray
    ? (dataOrList as Record<string, any>[])
    : [(dataOrList as Record<string, any>)];

  if (!currentPayload || currentPayload.length === 0) return { error: null };

  const droppedColumns: string[] = [];

  for (let attempt = 0; attempt < 15; attempt++) {
    const { data, error } = await client.from(table).upsert(isArray ? currentPayload : currentPayload[0]);
    if (!error) {
      if (droppedColumns.length > 0) {
        console.error(
          `⛔ INCOMPATIBILIDADE DE SCHEMA em '${table}': gravação concluída sem as colunas ${droppedColumns.join(', ')}.`
        );
      }
      return { data, error: null, droppedColumns };
    }

    const msg = error.message || '';

    // Foreign Key constraint handling
    if (error.code === '23503' || msg.includes('foreign key')) {
      let hasFk = false;
      currentPayload = currentPayload.map((item) => {
        if ('veiculo_id' in item && item.veiculo_id !== null) {
          hasFk = true;
          return { ...item, veiculo_id: null };
        }
        return item;
      });
      if (hasFk) {
        console.warn(`⚠️ Chave estrangeira falhou na tabela '${table}'. Zerando veiculo_id e tentando novamente...`);
        continue;
      }
    }

    // Extract missing column name from Supabase error message
    const match =
      msg.match(/Could not find the '([^']+)' column/i) ||
      msg.match(/column "([^"]+)" of relation/i) ||
      msg.match(/column "([^"]+)"/i) ||
      msg.match(/column '([^']+)'/i);

    if (match && match[1]) {
      const missingCol = match[1];
      let removedAny = false;
      currentPayload = currentPayload.map((item) => {
        if (missingCol in item) {
          removedAny = true;
          const clone = { ...item };
          delete clone[missingCol];
          return clone;
        }
        return item;
      });

      if (removedAny) {
        const aviso = `INCOMPATIBILIDADE DE SCHEMA na tabela '${table}': a coluna '${missingCol}' não existe e o valor correspondente NÃO foi gravado.`;
        console.error(`⛔ ${aviso}`);
        droppedColumns.push(missingCol);
        continue;
      }
    }

    return { data: null, error };
  }

  return { data: null, error: { message: 'Não foi possível salvar. Tente novamente.' } };
}

// Verifica se uma tabela existe no schema exposto pelo PostgREST.
export async function tableExists(client: any, table: string): Promise<boolean> {
  const { error } = await client.from(table).select('*').limit(0);
  return !error;
}

// Insert / Update Student to Supabase
export async function saveStudentToSupabase(student: Student): Promise<{ success: boolean; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, error: 'Sistema indisponível no momento. Tente novamente.' };
  }

  try {
    // 1. Try primary table 'alunos' with dynamic column fallback
    const alunosRow = studentToAlunosRow(student);
    const alunosRes = await upsertWithColumnFallback(client, 'alunos', alunosRow);

    if (!alunosRes.error) {
      invalidarCacheCarga('alunos:');
      return { success: true, error: null };
    }

    // 2. Fallback to 'students' table with dynamic column fallback
    const studentsRow = studentToStudentsRow(student);
    const studentsRes = await upsertWithColumnFallback(client, 'students', studentsRow);

    if (!studentsRes.error) {
      invalidarCacheCarga('alunos:');
      return { success: true, error: null };
    }

    return { success: false, error: 'Erro ao salvar o aluno. Tente novamente.' };
  } catch (e: any) {
    return { success: false, error: 'Erro de conexão. Tente novamente.' };
  }
}

// Delete Student from Supabase
export async function deleteStudentFromSupabase(studentId: string): Promise<{ success: boolean; error: string | null }> {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, error: 'Sistema indisponível no momento. Tente novamente.' };
  }

  try {
    const { error: err1 } = await client.from('alunos').delete().eq('id', studentId);
    if (!err1) { invalidarCacheCarga('alunos:'); return { success: true, error: null }; }

    const { error: err2 } = await client.from('students').delete().eq('id', studentId);
    if (!err2) return { success: true, error: null };

    return { success: false, error: limparMensagemTecnica(err1.message) || err2.message };
  } catch (e: any) {
    return { success: false, error: 'Erro ao excluir o aluno. Tente novamente.' };
  }
}

// Seed initial schools and students to Supabase if database is empty
export async function seedSupabaseInitialData(): Promise<{ success: boolean; message: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, message: 'Sistema indisponível no momento. Tente novamente.' };
  }

  try {
    // 1. Seed schools into 'escolas' or 'schools'
    const escolasRows = INITIAL_SCHOOLS.map((s) => ({
      id: s.id,
      nome: s.name,
      codigo_inep: s.codeInep,
      codigo_escola: s.id,
      municipio: s.city,
      uf: s.uf,
      tipo: s.network,
    }));

    let { error: schoolError } = await client.from('escolas').upsert(escolasRows);
    if (schoolError) {
      const fallbackSchool = INITIAL_SCHOOLS.map((s) => ({
        id: s.id,
        name: s.name,
        code_inep: s.codeInep,
        city: s.city,
        uf: s.uf,
        network: s.network,
      }));
      const { error: err2 } = await client.from('schools').upsert(fallbackSchool);
      if (err2) {
        return { success: false, message: 'Erro ao enviar as escolas iniciais. Tente novamente.' };
      }
    }

    // 2. Seed students into 'alunos' or 'students'
    const alunosRows = INITIAL_STUDENTS.map(studentToAlunosRow);
    let { error: studentError } = await client.from('alunos').upsert(alunosRows);

    if (studentError) {
      const fallbackStudent = INITIAL_STUDENTS.map(studentToStudentsRow);
      const { error: err2 } = await client.from('students').upsert(fallbackStudent);
      if (err2) {
        return { success: false, message: 'Erro ao enviar os alunos iniciais. Tente novamente.' };
      }
    }

    // 3. Seed turmas into 'turmas'
    const turmasRows = INITIAL_TURMAS.map((t) => ({
      id: t.id,
      codigo: t.codigo,
      nome: t.nome,
      periodo_letivo_id:
        t.periodoLetivoId || periodoAnoLetivoSelecionado(t.escolaId) || null,
      tipo_ensino: t.tipoEnsino,
      nivel: t.nivel,
      etapa: t.etapa,
      turno: t.turno,
      tipo_turma: t.tipoTurma,
      situacao: t.situacao,
      escola_id: t.escolaId,
      endereco_escola: t.enderecoEscola,
      matriz_curricular: t.matrizCurricular,
      disciplinas: t.disciplinas,
      alunos_ids: t.alunosIds,
    }));
    await client.from('turmas').upsert(turmasRows);

    return { success: true, message: 'Dados iniciais enviados com sucesso!' };
  } catch (e: any) {
    return { success: false, message: 'Falha ao enviar os dados iniciais. Tente novamente.' };
  }
}

// Default Demo Users for local testing / fallback
export const DEFAULT_DEMO_USERS: SiproUser[] = [
  {
    id: 'usr-sec-01',
    login: 'secretaria.joaoxxiii',
    nome: 'Maria Silva (Secretária)',
    role: 'secretaria',
    escolaId: 'sch-01', // Escola Municipal João XXIII
    tipoSecretaria: 'Escolar',
    email: 'maria.joaoxxiii@educacao.gov.br',
  },
  {
    id: 'usr-dir-02',
    login: 'diretor.paulofreire',
    nome: 'Carlos Eduardo (Diretor)',
    role: 'diretor',
    escolaId: 'sch-02', // Escola Municipal Paulo Freire
    tipoSecretaria: 'Direção',
    email: 'carlos.paulofreire@educacao.gov.br',
  },
  {
    id: 'usr-gest-03',
    login: 'gestor.multiescolas',
    nome: 'Ana Paula (Supervisora)',
    role: 'supervisor',
    escolaId: 'sch-01',
    escolasIds: ['sch-01', 'sch-02'], // Multi-escolas
    tipoSecretaria: 'Regional',
    email: 'ana.supervisao@educacao.gov.br',
  },
  {
    id: 'usr-adm-00',
    login: 'admin.sipro',
    nome: 'Administrador Geral SIPRO',
    role: 'admin',
    tipoSecretaria: 'Municipal/Geral',
    email: 'admin.sipro@educacao.gov.br',
  },
];

// Authenticate user against Supabase 'users' or 'admins' table
//
// Importante: não existe login de demonstração nem aceitação de qualquer senha.
// A senha informada precisa coincidir com `users.senha` / `admins.senha_hash`.
// (A coluna `users.senha` guarda texto puro no contrato atual — a migração para
// hash é uma pendência de banco documentada no relatório de revisão.)
export async function loginUserWithSupabase(
  loginInput: string,
  passwordInput: string
): Promise<{ user: SiproUser | null; error: string | null }> {
  const client = getSupabaseClient();

  if (!client) {
    return {
      user: null,
      error: 'Sistema indisponível no momento. Tente novamente.',
    };
  }

  const login = String(loginInput ?? '').trim();
  const password = String(passwordInput ?? '');

  if (!login || !password) {
    return { user: null, error: 'Informe login/e-mail e senha.' };
  }

  try {
    // Consultas separadas evitam injeção no filtro PostgREST (.or).
    let row: any = null;

    const byLogin = await client.from('users').select('*').eq('login', login).limit(1);
    if (byLogin.error) {
      return { user: null, error: 'Não foi possível validar o acesso. Tente novamente.' };
    }
    row = byLogin.data?.[0] ?? null;

    if (!row) {
      const byEmail = await client.from('users').select('*').eq('email', login).limit(1);
      if (byEmail.error) {
        return { user: null, error: 'Não foi possível validar o acesso. Tente novamente.' };
      }
      row = byEmail.data?.[0] ?? null;
    }

    if (!row) {
      // Tabela administrativa (senha_hash) — comparação exata, sem bypass.
      const adminRes = await client.from('admins').select('*').eq('login', login).limit(1);
      if (adminRes.error) {
        return { user: null, error: 'Não foi possível validar o acesso. Tente novamente.' };
      }
      const admRow = adminRes.data?.[0];
      if (!admRow) {
        return { user: null, error: 'Usuário não encontrado.' };
      }
      if (!admRow.senha_hash || String(admRow.senha_hash) !== password) {
        return { user: null, error: 'Senha incorreta. Verifique suas credenciais.' };
      }
      return {
        user: { id: admRow.id, login: admRow.login, nome: `Admin ${admRow.login}`, role: 'admin' },
        error: null,
      };
    }

    const storedPass = row.senha ?? row.senha_hash;
    if (!storedPass) {
      return { user: null, error: 'Usuário sem senha cadastrada. Procure a Secretaria.' };
    }
    if (String(storedPass) !== password) {
      return { user: null, error: 'Senha incorreta. Verifique suas credenciais.' };
    }

    // Parse escolas_ids if text or array
    let parsedEscolasIds: string[] | undefined = undefined;
    if (Array.isArray(row.escolas_ids)) {
      parsedEscolasIds = row.escolas_ids;
    } else if (typeof row.escolas_ids === 'string') {
      try {
        parsedEscolasIds = JSON.parse(row.escolas_ids);
      } catch {
        parsedEscolasIds = [row.escolas_ids];
      }
    }

    const siproUser: SiproUser = {
      id: row.id,
      login: row.login || row.email,
      nome: row.nome || row.login || 'Usuário SIPRO',
      role: row.role || 'secretaria',
      escolaId: row.escola_id || undefined,
      escolasIds: parsedEscolasIds,
      tipoSecretaria: row.tipo_secretaria || undefined,
      email: row.email || undefined,
    };

    return { user: siproUser, error: null };
  } catch (e: any) {
    return {
      user: null,
      error: 'Não foi possível autenticar. Tente novamente.',
    };
  }
}

// Find user by Google Email in Supabase 'users' table
export async function findUserByGoogleEmail(
  googleEmail: string
): Promise<{ user: SiproUser | null; error: string | null }> {
  const client = getSupabaseClient();
  const cleanEmail = googleEmail.trim().toLowerCase();

  if (!client) {
    const demo = DEFAULT_DEMO_USERS.find(
      (u) => u.email?.toLowerCase() === cleanEmail || u.login.toLowerCase() === cleanEmail
    );
    if (demo) {
      return { user: demo, error: null };
    }
    return { user: null, error: 'E-mail não cadastrado na base de usuários.' };
  }

  try {
    // Consultas exatas e separadas (evita injeção no filtro PostgREST).
    const byEmail = await client.from('users').select('*').eq('email', cleanEmail).limit(1);
    if (byEmail.error) {
      return { user: null, error: 'Não foi possível validar o acesso. Tente novamente.' };
    }
    let row = byEmail.data?.[0] ?? null;

    if (!row) {
      const byLogin = await client.from('users').select('*').eq('login', cleanEmail).limit(1);
      if (byLogin.error) {
        return { user: null, error: 'Não foi possível validar o acesso. Tente novamente.' };
      }
      row = byLogin.data?.[0] ?? null;
    }

    if (!row) {
      return { user: null, error: 'E-mail não cadastrado no sistema.' };
    }
    let parsedEscolasIds: string[] | undefined = undefined;
    if (Array.isArray(row.escolas_ids)) {
      parsedEscolasIds = row.escolas_ids;
    } else if (typeof row.escolas_ids === 'string') {
      try {
        parsedEscolasIds = JSON.parse(row.escolas_ids);
      } catch {
        parsedEscolasIds = [row.escolas_ids];
      }
    }

    const siproUser: SiproUser = {
      id: row.id,
      login: row.login || row.email,
      nome: row.nome || row.login || 'Usuário SIPRO',
      role: row.role || 'secretaria',
      escolaId: row.escola_id || undefined,
      escolasIds: parsedEscolasIds,
      tipoSecretaria: row.tipo_secretaria || undefined,
      email: row.email || cleanEmail,
    };

    return { user: siproUser, error: null };
  } catch (e: any) {
    return { user: null, error: 'Não foi possível validar o acesso. Tente novamente.' };
  }
}

// Link/update Google Email to user profile in Supabase 'users' table
export async function updateUserEmailInSupabase(
  userId: string,
  email: string
): Promise<{ success: boolean; error: string | null }> {
  const client = getSupabaseClient();
  const cleanEmail = email.trim().toLowerCase();

  if (!client) {
    return { success: true, error: null };
  }

  try {
    const { error } = await client
      .from('users')
      .update({ email: cleanEmail })
      .or(`id.eq.${userId},login.eq.${userId}`);

    if (error) {
      return { success: false, error: limparMensagemTecnica(error.message) };
    }
    return { success: true, error: null };
  } catch (e: any) {
    return { success: false, error: limparMensagemTecnica(e?.message || 'Erro ao atualizar e-mail.') };
  }
}

// ==========================================
// MÓDULO DE TRANSPORTE ESCOLAR - PERSISTÊNCIA
// ==========================================

const LOCAL_KEY_DECLARACAO = 'sipro_transporte_declaracao_';
const LOCAL_KEY_BAIRROS = 'sipro_transporte_bairros_';
const LOCAL_KEY_VEICULOS = 'sipro_transporte_veiculos_';
const LOCAL_KEY_ROTAS = 'sipro_transporte_rotas_';

export async function fetchTransporteData(escolaId: string): Promise<{
  declaracao: DeclaracaoTransporteEscolar | null;
  bairros: BairroTransporte[];
  veiculos: VeiculoTransporte[];
  rotas: RotaTransporte[];
}> {
  const client = getSupabaseClient();

  // Clear local storage keys so we depend 100% on Supabase
  try {
    localStorage.removeItem(LOCAL_KEY_DECLARACAO + escolaId);
    localStorage.removeItem(LOCAL_KEY_BAIRROS + escolaId);
    localStorage.removeItem(LOCAL_KEY_VEICULOS + escolaId);
    localStorage.removeItem(LOCAL_KEY_ROTAS + escolaId);
  } catch (e) {
    console.warn(e);
  }

  // Initial defaults
  let declaracao: DeclaracaoTransporteEscolar | null = escolaId === 'sch-001' ? INITIAL_DECLARACAO : null;
  let bairros: BairroTransporte[] = INITIAL_BAIRROS.filter((b) => b.escolaId === escolaId || !b.escolaId);
  let veiculos: VeiculoTransporte[] = INITIAL_VEICULOS.filter((v) => v.escolaId === escolaId || !v.escolaId);
  let rotas: RotaTransporte[] = INITIAL_ROTAS.filter((r) => r.escolaId === escolaId || !r.escolaId);

  // Fetch directly from Supabase (parallelized queries)
  if (client) {
    try {
      const [decRes, baiRes, veiRes, rotRes] = await Promise.all([
        client.from('sipro_transporte_declaracao').select('*').eq('escola_id', escolaId).maybeSingle(),
        client.from('bairros_transporte').select('*').eq('escola_id', escolaId),
        client.from('veiculos_transporte').select('*').eq('escola_id', escolaId),
        client.from('rotas_transporte').select('*').eq('escola_id', escolaId),
      ]);

      const decData = decRes.data;
      const decErr = decRes.error;

      if (!decErr && decData) {
        declaracao = {
          id: decData.id,
          escolaId: decData.escola_id,
          respondido: decData.respondido ?? true,
          dataResposta: decData.data_resposta,
          possuiTransporte: decData.possui_transporte || 'Sim',
          orgaoResponsavel: decData.orgao_responsavel || 'Município',
          orgaoResponsavelOutro: decData.orgao_responsavel_outro || '',
          bairrosEMunicipioAtendidos: decData.bairros_municipio_atendidos || '',
          numeroRotasAproximado: decData.numero_rotas_aproximado || 0,
          possuiContratoAtivo: decData.possui_contrato_ativo || 'Não',
          detalhesContrato: decData.detalhes_contrato || '',
          raioAtendimentoKm: decData.raio_atendimento_km || 0,
          pagoValorEscolaOrgao: decData.pago_valor_escola_orgao || 'Não',
          detalhesValorOrgao: decData.detalhes_valor_orgao || '',
          controlaQuemUsa: decData.controla_quem_usa || 'Sim',
          comoFazControle: decData.como_faz_controle || '',
          usoDeAcordoComEndereco: decData.uso_de_acordo_com_endereco || 'Sim',
          quemPodeUtilizar: decData.quem_pode_utilizar || '',
          existeDocumentoAutorizacao: decData.existe_documento_autorizacao || 'Sim',
          detalhesAutorizacao: decData.detalhes_autorizacao || '',
          rotaAtendeMaisDeUmBairro: decData.rota_atende_mais_de_um_bairro || 'Sim',
          veiculoPossuiMaisDeUmaRota: decData.veiculo_possui_mais_de_uma_rota || 'Sim',
          existeAlunoResidenteNaoUtiliza: decData.existe_aluno_residente_nao_utiliza || 'Não',
          paisPagamValor: decData.pais_pagam_valor || 'Não',
          detalhesPagamentoPais: decData.detalhes_pagamento_pais || '',
          observacoesAdicionais: decData.observacoes_adicionais || '',
          atualizadoEm: decData.updated_at,
        };
        localStorage.removeItem(LOCAL_KEY_DECLARACAO + escolaId);
      }

      const baiData = baiRes.data;
      const baiErr = baiRes.error;

      if (!baiErr && baiData && baiData.length > 0) {
        bairros = baiData.map((b) => ({
          id: b.id,
          escolaId: b.escola_id,
          nome: b.nome,
          municipio: b.municipio,
          uf: b.uf || 'MG',
          possuiTransporte: b.possui_transporte ?? true,
          pontoReferencia: b.ponto_referencia || '',
          lat: b.lat ? Number(b.lat) : undefined,
          lng: b.lng ? Number(b.lng) : undefined,
        }));
        localStorage.removeItem(LOCAL_KEY_BAIRROS + escolaId);
      }

      const veiData = veiRes.data;
      const veiErr = veiRes.error;

      if (!veiErr && veiData && veiData.length > 0) {
        veiculos = veiData.map((v) => ({
          id: v.id,
          escolaId: v.escola_id,
          nomeVeiculo: v.nome_veiculo || v.nome || '',
          tipo: v.tipo || 'Ônibus',
          placa: v.placa,
          cor: v.cor || '',
          marca: v.marca || '',
          modelo: v.modelo || '',
          ano: v.ano || new Date().getFullYear(),
          capacidadeSentados: v.capacidade_sentados ?? (v.capacidade || 40),
          capacidadeEmPe: v.capacidade_em_pe ?? 0,
          capacidadeTotal: v.capacidade_total ?? (v.capacidade || 40),
          status: (v.status as 'Ativo' | 'Inativo') || 'Ativo',
          motoristaNome: v.motorista_nome || '',
          motoristaContato: v.motorista_contato || '',
          orgaoResponsavel: v.orgao_responsavel || 'Prefeitura Municipal',
        }));
        localStorage.removeItem(LOCAL_KEY_VEICULOS + escolaId);
      }

      const rotData = rotRes.data;
      const rotErr = rotRes.error;

      if (!rotErr && rotData && rotData.length > 0) {
        rotas = rotData.map((r) => {
          const matchingVeiculo = veiculos.find((v) => v.id === r.veiculo_id);
          return {
            id: r.id,
            escolaId: r.escola_id,
            codigo: r.codigo,
            nome: r.nome,
            sentido: r.sentido || 'Ida e Volta',
            status: r.status || 'Ativa',
            veiculoId: r.veiculo_id,
            veiculo: matchingVeiculo,
            bairrosIdaIds: r.bairros_ida_ids || [],
            bairrosIdaNomes: r.bairros_ida_nomes || [],
            bairrosVoltaIds: r.bairros_volta_ids || [],
            bairrosVoltaNomes: r.bairros_volta_nomes || [],
            bairrosIds: r.bairros_ids || [],
            bairrosNomes: r.bairros_nomes || [],
            horarioIdaTurno: r.horario_ida_turno || 'Manhã',
            horarioIdaInicio: r.horario_ida_inicio || '',
            horarioVoltaTurno: r.horario_volta_turno || 'Manhã',
            horarioVoltaInicio: r.horario_volta_inicio || '',
            observacoes: r.observacoes || '',
          };
        });
        localStorage.removeItem(LOCAL_KEY_ROTAS + escolaId);
      }
    } catch (e) {
      console.warn('Erro ao consultar/sincronizar transporte no Supabase:', e);
    }
  }

  return { declaracao, bairros, veiculos, rotas };
}

export async function saveDeclaracaoTransporte(declaracao: DeclaracaoTransporteEscolar): Promise<{ success: boolean; error?: string }> {
  const client = getSupabaseClient();

  if (!client) {
    return { success: false, error: 'Sistema indisponível no momento. Tente novamente.' };
  }

  try {
    const payload = {
      id: declaracao.id,
      escola_id: declaracao.escolaId,
      respondido: declaracao.respondido,
      data_resposta: declaracao.dataResposta || new Date().toISOString().split('T')[0],
      possui_transporte: declaracao.possuiTransporte,
      orgao_responsavel: declaracao.orgaoResponsavel,
      orgao_responsavel_outro: declaracao.orgaoResponsavelOutro,
      bairros_municipio_atendidos: declaracao.bairrosEMunicipioAtendidos,
      numero_rotas_aproximado: declaracao.numeroRotasAproximado,
      possui_contrato_ativo: declaracao.possuiContratoAtivo,
      detalhes_contrato: declaracao.detalhesContrato,
      raio_atendimento_km: declaracao.raioAtendimentoKm,
      pago_valor_escola_orgao: declaracao.pagoValorEscolaOrgao,
      detalhes_valor_orgao: declaracao.detalhesValorOrgao,
      controla_quem_usa: declaracao.controlaQuemUsa,
      como_faz_controle: declaracao.comoFazControle,
      uso_de_acordo_com_endereco: declaracao.usoDeAcordoComEndereco,
      quem_pode_utilizar: declaracao.quemPodeUtilizar,
      existe_documento_autorizacao: declaracao.existeDocumentoAutorizacao,
      detalhes_autorizacao: declaracao.detalhesAutorizacao,
      rota_atende_mais_de_um_bairro: declaracao.rotaAtendeMaisDeUmBairro,
      veiculo_possui_mais_de_uma_rota: declaracao.veiculoPossuiMaisDeUmaRota,
      existe_aluno_residente_nao_utiliza: declaracao.existeAlunoResidenteNaoUtiliza,
      pais_pagam_valor: declaracao.paisPagamValor,
      detalhes_pagamento_pais: declaracao.detalhesPagamentoPais,
      observacoes_adicionais: declaracao.observacoesAdicionais,
      updated_at: new Date().toISOString(),
    };

    const { error } = await upsertWithColumnFallback(client, 'sipro_transporte_declaracao', [payload]);

    if (error) {
      console.error('❌ Erro Supabase sipro_transporte_declaracao:', error);
      return { success: false, error: limparMensagemTecnica(error.message) };
    } else {
      localStorage.removeItem(LOCAL_KEY_DECLARACAO + declaracao.escolaId);
      console.log('✅ Declaração salva com sucesso no Supabase!');
      return { success: true };
    }
  } catch (e: any) {
    console.error('Erro ao salvar declaracao:', e);
    return { success: false, error: limparMensagemTecnica(e?.message || 'Erro de conexão') };
  }
}

export async function saveBairrosTransporteList(escolaId: string, list: BairroTransporte[]): Promise<{ success: boolean; error?: string }> {
  const client = getSupabaseClient();

  if (!client) {
    return { success: false, error: 'Sistema indisponível no momento. Tente novamente.' };
  }

  try {
    const payload = list.map((b) => ({
      id: b.id,
      escola_id: b.escolaId,
      nome: b.nome,
      municipio: b.municipio,
      uf: b.uf || 'MG',
      possui_transporte: b.possuiTransporte,
      ponto_referencia: b.pontoReferencia || '',
      lat: b.lat ?? null,
      lng: b.lng ?? null,
    }));

    const { error } = await upsertWithColumnFallback(client, 'bairros_transporte', payload);

    if (error) {
      console.error('❌ Erro Supabase bairros_transporte:', error);
      return { success: false, error: limparMensagemTecnica(error.message) };
    } else {
      localStorage.removeItem(LOCAL_KEY_BAIRROS + escolaId);
      console.log('✅ Bairros salvos com sucesso no Supabase!');
      return { success: true };
    }
  } catch (e: any) {
    console.error('Erro ao salvar bairros:', e);
    return { success: false, error: limparMensagemTecnica(e?.message || 'Erro de conexão') };
  }
}

export async function saveVeiculosTransporteList(escolaId: string, list: VeiculoTransporte[]): Promise<{ success: boolean; error?: string }> {
  const client = getSupabaseClient();

  if (!client) {
    return { success: false, error: 'Sistema indisponível no momento. Tente novamente.' };
  }

  try {
    const payload = list.map((v) => ({
      id: v.id,
      escola_id: v.escolaId,
      nome_veiculo: v.nomeVeiculo || '',
      nome: v.nomeVeiculo || '',
      tipo: v.tipo,
      placa: v.placa,
      cor: v.cor || '',
      marca: v.marca || '',
      modelo: v.modelo || '',
      ano: v.ano || new Date().getFullYear(),
      capacidade_sentados: v.capacidadeSentados,
      capacidade_em_pe: v.capacidadeEmPe,
      capacidade_total: v.capacidadeTotal,
      status: v.status,
      motorista_nome: v.motoristaNome || '',
      motorista_contato: v.motoristaContato || '',
      orgao_responsavel: v.orgaoResponsavel,
    }));

    const { error } = await upsertWithColumnFallback(client, 'veiculos_transporte', payload);

    if (error) {
      console.error('❌ Erro Supabase veiculos_transporte:', error);
      return { success: false, error: limparMensagemTecnica(error.message) };
    } else {
      localStorage.removeItem(LOCAL_KEY_VEICULOS + escolaId);
      console.log('✅ Veículos salvos com sucesso no Supabase!');
      return { success: true };
    }
  } catch (e: any) {
    console.error('Erro ao salvar veículos:', e);
    return { success: false, error: limparMensagemTecnica(e?.message || 'Erro de conexão') };
  }
}

export async function saveRotasTransporteList(escolaId: string, list: RotaTransporte[]): Promise<{ success: boolean; error?: string }> {
  const client = getSupabaseClient();

  if (!client) {
    return { success: false, error: 'Sistema indisponível no momento. Tente novamente.' };
  }

  try {
    const payload = list.map((r) => {
      const vId = r.veiculoId || r.veiculo?.id;
      return {
        id: r.id,
        escola_id: r.escolaId,
        codigo: r.codigo,
        nome: r.nome,
        sentido: r.sentido,
        status: r.status,
        veiculo_id: vId && vId.trim() !== '' ? vId : null,
        bairros_ida_ids: r.bairrosIdaIds || [],
        bairros_ida_nomes: r.bairrosIdaNomes || [],
        bairros_volta_ids: r.bairrosVoltaIds || [],
        bairros_volta_nomes: r.bairrosVoltaNomes || [],
        bairros_ids: r.bairrosIds || [],
        bairros_nomes: r.bairrosNomes || [],
        horario_ida_turno: r.horarioIdaTurno || 'Manhã',
        horario_ida_inicio: r.horarioIdaInicio || '',
        horario_volta_turno: r.horarioVoltaTurno || 'Manhã',
        horario_volta_inicio: r.horarioVoltaInicio || '',
        observacoes: r.observacoes || '',
      };
    });

    const { error } = await upsertWithColumnFallback(client, 'rotas_transporte', payload);

    if (error) {
      console.error('❌ Erro Supabase rotas_transporte:', error);
      return { success: false, error: limparMensagemTecnica(error.message) };
    } else {
      localStorage.removeItem(LOCAL_KEY_ROTAS + escolaId);
      console.log('✅ Rotas salvas com sucesso no Supabase!');
      return { success: true };
    }
  } catch (e: any) {
    console.error('Erro ao salvar rotas:', e);
    return { success: false, error: limparMensagemTecnica(e?.message || 'Erro de conexão') };
  }
}

export async function deleteBairroTransporteFromSupabase(id: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (client) {
    try {
      await client.from('bairros_transporte').delete().eq('id', id);
    } catch (e) {
      console.error(e);
    }
  }
  return true;
}

export async function deleteVeiculoTransporteFromSupabase(id: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (client) {
    try {
      await client.from('veiculos_transporte').delete().eq('id', id);
    } catch (e) {
      console.error(e);
    }
  }
  return true;
}

export async function deleteRotaTransporteFromSupabase(id: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (client) {
    try {
      await client.from('rotas_transporte').delete().eq('id', id);
    } catch (e) {
      console.error(e);
    }
  }
  return true;
}



