-- Encerramento geral: conferência do banco alinhada com a lista da tela.
--
-- A v0.7 corrigiu a lista de pendências (Edge encerrar-ano-letivo),
-- mas a ação Encerrar chama encerrar_ano_letivo_escola, que reconfere
-- por resumo_encerramento_ano_letivo no banco. Essa conferência ainda
-- era a antiga: só alunos.turma_id atual (limpo ao concluir/renovar)
-- e só turma_disciplinas.professor_id atual (vazio ao encerrar o
-- vínculo). Resultado: lista zerada na tela e recusa genérica
-- "Ainda há pendências na escola" ao tocar Encerrar (50 falsas:
-- 5 turmas sem alunos + 45 componentes sem professor).
--
-- Agora o banco lê a mesma fonte da lista: matrícula do ano ativa ou
-- concluída, vínculo histórico de professor, nota oficial preenchida
-- pelos alunos do ano, e divisão aberta como pendência (nada fecha
-- sozinho). Recusa passa a dizer qual, quantas e onde resolver.
-- Nada apagado, nenhum ano encerrado por esta migration.
-- Reverso: reverso_20270102_encerramento_conferencia_banco_alinhada.sql

CREATE OR REPLACE FUNCTION public.resumo_encerramento_ano_letivo(p_escola_id uuid, p_periodo_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_periodo public.periodos_letivos%rowtype;
  v_encerrado public.anos_letivos_encerrados%rowtype;
  v_pendencias jsonb := '[]'::jsonb;
  v_turmas integer := 0;
  v_turmas_fechadas integer := 0;
  v_alunos integer := 0;
  v_alunos_encerrados integer := 0;
  v_divisoes integer := 0;
  v_fech_total integer := 0;
  v_fech_fechados integer := 0;
  v_n integer := 0;
  v_detalhe text;
begin
  select * into v_periodo from public.periodos_letivos
   where id = p_periodo_id and escola_id = p_escola_id;
  if not found then
    return jsonb_build_object(
      'erro', 'Período letivo não encontrado nesta escola.',
      'pode_encerrar', false,
      'pendencias', jsonb_build_array(jsonb_build_object(
        'tipo', 'periodo', 'titulo', 'Período letivo não encontrado',
        'detalhe', 'Cadastre ou selecione o período letivo da escola.',
        'quantidade', 1, 'acao_view', 'matriz-periodo', 'acao_rotulo', 'Abrir Período Letivo')),
      'resumo', jsonb_build_object('pendencias_total', 1));
  end if;

  select * into v_encerrado from public.anos_letivos_encerrados
   where escola_id = p_escola_id and periodo_letivo_id = p_periodo_id;

  with turmas_p as (
    select * from public.turmas
     where escola_id = p_escola_id and periodo_letivo_id = p_periodo_id
       and coalesce(lower(status), 'ativo') in ('ativo', 'ativa')
  ), alunos_p as (
    -- Enturmação do ano mora na matrícula: ao concluir/renovar, o
    -- alunos.turma_id atual é limpo e a turma do ano fica só na
    -- matrícula (ativa ou concluída). Sem ler a matrícula, turma com
    -- 35 enturmados aparecia vazia e o banco recusava encerrar com
    -- pendência falsa, mesmo com a lista da tela zerada (v0.7).
    select a.id, a.turma_id from public.alunos a
      join turmas_p t on t.id = a.turma_id
    union
    select m.aluno_id, m.turma_id from public.matriculas m
      join turmas_p t on t.id = m.turma_id
     where m.escola_id = p_escola_id
       and m.ano_letivo = v_periodo.ano_administrativo
       and lower(coalesce(m.situacao, '')) not like 'pendente%'
       and lower(coalesce(m.situacao, '')) not like 'cancelad%'
  ), encerrados_p as (
    select a.id, a.turma_id from alunos_p a
     where exists (
       select 1 from public.encerramentos_ano_letivo e
        where e.escola_id = p_escola_id
          and e.ano_letivo = v_periodo.ano_administrativo
          and e.turma_id = a.turma_id and e.aluno_id = a.id)
  )
  select
    (select count(*) from turmas_p),
    (select count(*) from turmas_p t
      where exists (select 1 from alunos_p a where a.turma_id = t.id)
        and not exists (
          select 1 from alunos_p a where a.turma_id = t.id
            and not exists (select 1 from encerrados_p e where e.id = a.id))),
    (select count(*) from alunos_p),
    (select count(*) from encerrados_p)
  into v_turmas, v_turmas_fechadas, v_alunos, v_alunos_encerrados;

  select count(*) into v_divisoes from public.divisoes
   where escola_id = p_escola_id
     and (periodo_letivo_id = p_periodo_id or periodo_letivo_id is null)
     and coalesce(lower(situacao), 'ativo') in ('ativo', 'ativa');

  select count(*) into v_fech_total
    from public.turma_disciplinas td
    join public.turmas t on t.id = td.turma_id
   cross join public.divisoes d
   where t.escola_id = p_escola_id and t.periodo_letivo_id = p_periodo_id
     and coalesce(lower(t.status), 'ativo') in ('ativo', 'ativa')
     and d.escola_id = p_escola_id
     and (d.periodo_letivo_id = p_periodo_id or d.periodo_letivo_id is null)
     and coalesce(lower(d.situacao), 'ativo') in ('ativo', 'ativa');

  select count(*) into v_fech_fechados from (
    select distinct td.id, d.id
      from public.turma_disciplinas td
      join public.turmas t on t.id = td.turma_id
      join public.divisoes d
        on d.escola_id = p_escola_id
       and (d.periodo_letivo_id = p_periodo_id or d.periodo_letivo_id is null)
       and coalesce(lower(d.situacao), 'ativo') in ('ativo', 'ativa')
      join public.trimestres_fechados f
        on f.turma_disciplina_id = td.id and f.aberto_em is null
       and (f.divisao_id = d.id or (f.divisao_id is null and f.trimestre = d.ordem))
     where t.escola_id = p_escola_id and t.periodo_letivo_id = p_periodo_id
       and coalesce(lower(t.status), 'ativo') in ('ativo', 'ativa')
  ) pares;

  if v_encerrado.id is null then
    if v_periodo.data_final is null then
      v_pendencias := v_pendencias || jsonb_build_object(
        'tipo', 'periodo', 'titulo', 'Data final do ano não configurada',
        'detalhe', 'Informe a data final do período letivo.',
        'quantidade', 1, 'acao_view', 'matriz-periodo', 'acao_rotulo', 'Abrir Período Letivo');
    end if;

    if v_turmas = 0 then
      v_pendencias := v_pendencias || jsonb_build_object(
        'tipo', 'turmas', 'titulo', 'Nenhuma turma vinculada ao período',
        'detalhe', 'Vincule as turmas da escola a este período letivo.',
        'quantidade', 1, 'acao_view', 'enturmar', 'acao_rotulo', 'Abrir Enturmar');
    end if;

    select count(*) into v_n from public.matrizes_curriculares
     where escola_id = p_escola_id and periodo_letivo_id = p_periodo_id
       and coalesce(lower(situacao), 'ativo') in ('ativo', 'ativa');
    if v_n = 0 then
      v_pendencias := v_pendencias || jsonb_build_object(
        'tipo', 'matriz', 'titulo', 'Nenhuma matriz curricular do período',
        'detalhe', 'Cadastre a matriz curricular deste ano letivo.',
        'quantidade', 1, 'acao_view', 'matriz-matriz', 'acao_rotulo', 'Abrir Matriz Curricular');
    end if;

    if v_divisoes = 0 then
      v_pendencias := v_pendencias || jsonb_build_object(
        'tipo', 'divisoes', 'titulo', 'Nenhuma divisão do ano cadastrada',
        'detalhe', 'Cadastre as divisões do ano letivo.',
        'quantidade', 1, 'acao_view', 'matriz-divisao', 'acao_rotulo', 'Abrir Divisões');
    end if;

    -- Divisão ativa fora do parâmetro da matriz do período, ou sem valor.
    select count(*) into v_n
      from public.divisoes d
     where d.escola_id = p_escola_id
       and (d.periodo_letivo_id = p_periodo_id or d.periodo_letivo_id is null)
       and coalesce(lower(d.situacao), 'ativo') in ('ativo', 'ativa')
       and not exists (
         select 1
           from public.matrizes_curriculares m
           join public.parametro_divisoes pd
             on pd.parametro_id = m.parametro_id and pd.divisao_id = d.id
          where m.escola_id = p_escola_id and m.periodo_letivo_id = p_periodo_id
            and (d.recuperacao_final or coalesce(pd.valor_divisao, 0) > 0));
    if v_n > 0 then
      v_pendencias := v_pendencias || jsonb_build_object(
        'tipo', 'divisoes', 'titulo', 'Divisão sem parâmetro ou sem valor',
        'detalhe', v_n || ' divisão(ões) fora do parâmetro da matriz ou sem valor configurado.',
        'quantidade', v_n, 'acao_view', 'matriz-parametro', 'acao_rotulo', 'Abrir Parâmetros');
    end if;

    select count(*), string_agg(t.nome, ', ' order by t.nome) into v_n, v_detalhe
      from public.turmas t
     where t.escola_id = p_escola_id and t.periodo_letivo_id = p_periodo_id
       and coalesce(lower(t.status), 'ativo') in ('ativo', 'ativa')
       and not exists (select 1 from public.alunos a where a.turma_id = t.id)
       and not exists (
         select 1 from public.matriculas m
          where m.turma_id = t.id and m.escola_id = p_escola_id
            and m.ano_letivo = v_periodo.ano_administrativo
            and lower(coalesce(m.situacao, '')) not like 'pendente%'
            and lower(coalesce(m.situacao, '')) not like 'cancelad%');
    if v_n > 0 then
      v_pendencias := v_pendencias || jsonb_build_object(
        'tipo', 'turmas', 'titulo', 'Turma sem alunos',
        'detalhe', v_n || ' turma(s) sem alunos: ' || coalesce(v_detalhe, ''),
        'quantidade', v_n, 'acao_view', 'enturmar', 'acao_rotulo', 'Abrir Enturmar');
    end if;

    select count(*), string_agg(t.nome, ', ' order by t.nome) into v_n, v_detalhe
      from public.turmas t
     where t.escola_id = p_escola_id and t.periodo_letivo_id = p_periodo_id
       and coalesce(lower(t.status), 'ativo') in ('ativo', 'ativa')
       and not exists (select 1 from public.turma_disciplinas td where td.turma_id = t.id);
    if v_n > 0 then
      v_pendencias := v_pendencias || jsonb_build_object(
        'tipo', 'turmas', 'titulo', 'Turma sem disciplinas',
        'detalhe', v_n || ' turma(s) sem disciplinas vinculadas: ' || coalesce(v_detalhe, ''),
        'quantidade', v_n, 'acao_view', 'enturmar', 'acao_rotulo', 'Abrir Enturmar');
    end if;

    select count(*) into v_n
      from public.turma_disciplinas td
      join public.turmas t on t.id = td.turma_id
     where t.escola_id = p_escola_id and t.periodo_letivo_id = p_periodo_id
       -- Professor do ano mora no vínculo histórico: encerrado o
       -- vínculo, turma_disciplinas.professor_id volta vazio, mas o
       -- professor que deu aula no ano continua registrado aqui.
       and td.professor_id is null and td.servidor_id is null
       and not exists (
         select 1 from public.vinculos_professor_turma v
          where v.turma_disciplina_id = td.id::text
            and v.escola_id = p_escola_id
            and (v.professor_id is not null or v.servidor_id is not null));
    if v_n > 0 then
      v_pendencias := v_pendencias || jsonb_build_object(
        'tipo', 'professores', 'titulo', 'Disciplina sem professor(a)',
        'detalhe', v_n || ' disciplina(s) de turma sem professor(a) vinculado(a).',
        'quantidade', v_n, 'acao_view', 'enturmar', 'acao_rotulo', 'Abrir Enturmar');
    end if;

    v_n := greatest(v_alunos - v_alunos_encerrados, 0);
    if v_n > 0 then
      v_pendencias := v_pendencias || jsonb_build_object(
        'tipo', 'alunos', 'titulo', 'Aluno sem encerramento',
        'detalhe', v_n || ' aluno(s) ainda sem o encerramento do ano registrado.',
        'quantidade', v_n, 'acao_view', 'encerramento-ano-letivo', 'acao_rotulo', 'Abrir Encerramento');
    end if;

    select count(*) into v_n from public.alunos a
     where a.escola_id = p_escola_id
       and a.periodo_letivo = v_periodo.ano_administrativo
       and a.turma_id is null
       and coalesce(lower(a.situacao_final), 'ativo') in ('ativo', 'ativa');
    if v_n > 0 then
      v_pendencias := v_pendencias || jsonb_build_object(
        'tipo', 'alunos', 'titulo', 'Aluno sem turma',
        'detalhe', v_n || ' aluno(s) deste ano sem turma.',
        'quantidade', v_n, 'acao_view', 'enturmar', 'acao_rotulo', 'Abrir Enturmar');
    end if;

    select count(*) into v_n
      from public.aulas a
      join public.turma_disciplinas td on td.id = a.turma_disciplina_id
      join public.turmas t on t.id = td.turma_id
     where t.escola_id = p_escola_id and t.periodo_letivo_id = p_periodo_id
       and (v_periodo.data_final is null or a.data <= v_periodo.data_final)
       and coalesce(lower(a.status), '') <> 'lecionada'
       and coalesce(lower(a.status), '') not like '%cancelad%';
    if v_n > 0 then
      v_pendencias := v_pendencias || jsonb_build_object(
        'tipo', 'aulas', 'titulo', 'Aula pendente',
        'detalhe', v_n || ' aula(s) cadastrada(s) ainda não marcada(s) como dada(s).',
        'quantidade', v_n, 'acao_view', 'avaliacao-frequencia', 'acao_rotulo', 'Abrir Avaliação e Frequência');
    end if;

    -- Aula dada sem chamada. Recuperação final fica fora: nela não se
    -- lança falta, conforme a regra já usada no sistema.
    select count(*) into v_n
      from public.aulas a
      join public.turma_disciplinas td on td.id = a.turma_disciplina_id
      join public.turmas t on t.id = td.turma_id
     where t.escola_id = p_escola_id and t.periodo_letivo_id = p_periodo_id
       and lower(coalesce(a.status, '')) = 'lecionada'
       and not exists (
         select 1 from public.divisoes d
          where d.id = a.divisao_id and d.recuperacao_final)
       and not exists (select 1 from public.chamadas c where c.aula_id = a.id);
    if v_n > 0 then
      v_pendencias := v_pendencias || jsonb_build_object(
        'tipo', 'frequencia', 'titulo', 'Aula dada sem chamada',
        'detalhe', v_n || ' aula(s) dada(s) sem chamada registrada.',
        'quantidade', v_n, 'acao_view', 'avaliacao-frequencia', 'acao_rotulo', 'Abrir Avaliação e Frequência');
    end if;

    select count(*) into v_n
      from (
        select a.id, a.turma_id from public.alunos a
          join public.turmas t0 on t0.id = a.turma_id
         where t0.escola_id = p_escola_id and t0.periodo_letivo_id = p_periodo_id
        union
        select m.aluno_id, m.turma_id from public.matriculas m
          join public.turmas t0 on t0.id = m.turma_id
         where t0.escola_id = p_escola_id and t0.periodo_letivo_id = p_periodo_id
           and m.escola_id = p_escola_id
           and m.ano_letivo = v_periodo.ano_administrativo
           and lower(coalesce(m.situacao, '')) not like 'pendente%'
           and lower(coalesce(m.situacao, '')) not like 'cancelad%'
      ) a
      join public.turmas t on t.id = a.turma_id
      join public.turma_disciplinas td on td.turma_id = t.id
      join public.divisoes d
        on d.escola_id = p_escola_id and not d.recuperacao_final
       and (d.periodo_letivo_id = p_periodo_id or d.periodo_letivo_id is null)
       and coalesce(lower(d.situacao), 'ativo') in ('ativo', 'ativa')
     where t.escola_id = p_escola_id and t.periodo_letivo_id = p_periodo_id
       and not exists (
         select 1 from public.notas_confirmadas n
          where n.aluno_id = a.id and n.turma_disciplina_id = td.id
            and n.nota_final is not null
            and (n.divisao_id = d.id
                 or (n.divisao_id is null and n.trimestre = d.ordem)));
    if v_n > 0 then
      v_pendencias := v_pendencias || jsonb_build_object(
        'tipo', 'notas', 'titulo', 'Nota oficial faltando',
        'detalhe', v_n || ' nota(s) de aluno/disciplina/divisão ainda sem lançamento oficial.',
        'quantidade', v_n, 'acao_view', 'avaliacao-frequencia', 'acao_rotulo', 'Abrir Avaliação e Frequência');
    end if;

    select count(*) into v_n
      from public.faltas_pendentes f
      join public.turmas t on t.id = f.turma_id
     where f.escola_id = p_escola_id and f.aplicado_em is null
       and t.periodo_letivo_id = p_periodo_id;
    if v_n > 0 then
      v_pendencias := v_pendencias || jsonb_build_object(
        'tipo', 'frequencia', 'titulo', 'Falta pendente não aplicada',
        'detalhe', v_n || ' falta(s) pendente(s) aguardando o fechamento da divisão.',
        'quantidade', v_n, 'acao_view', 'fechamento-trimestres', 'acao_rotulo', 'Abrir Fechamento de Divisão');
    end if;

    -- Divisão aberta é pendência (regra do Henrique): o banco não
    -- fecha período sozinho para zerar pendência ao encerrar.
    v_n := greatest(v_fech_total - v_fech_fechados, 0);
    if v_n > 0 then
      v_pendencias := v_pendencias || jsonb_build_object(
        'tipo', 'fechamento', 'titulo', 'Divisão ainda não fechada',
        'detalhe', v_n || ' fechamento(s) de turma/componente/divisão ainda aberto(s).',
        'quantidade', v_n, 'acao_view', 'fechamento-trimestres', 'acao_rotulo', 'Abrir Fechamento de Período');
    end if;

    select count(*) into v_n from public.recuperacoes r
     where r.escola_id = p_escola_id
       and r.ano_letivo = v_periodo.ano_administrativo
       and coalesce(lower(r.situacao), '') not in ('concluida', 'cancelada');
    if v_n > 0 then
      v_pendencias := v_pendencias || jsonb_build_object(
        'tipo', 'recuperacao', 'titulo', 'Recuperação pendente',
        'detalhe', v_n || ' recuperação(ões) ainda não concluída(s).',
        'quantidade', v_n, 'acao_view', 'avaliacao-frequencia', 'acao_rotulo', 'Abrir Avaliação e Frequência');
    end if;
  end if;

  return jsonb_build_object(
    'periodo', jsonb_build_object(
      'id', v_periodo.id, 'nome', v_periodo.nome,
      'ano', v_periodo.ano_administrativo,
      'ano_letivo', v_periodo.ano_administrativo,
      'data_inicial', v_periodo.data_inicial,
      'data_final', v_periodo.data_final,
      'situacao', case when v_encerrado.id is not null
                       then 'Encerrado' else v_periodo.situacao end),
    'encerrado', v_encerrado.id is not null,
    'encerrado_em', v_encerrado.encerrado_em,
    'pode_encerrar', v_encerrado.id is null and jsonb_array_length(v_pendencias) = 0,
    'pendencias', v_pendencias,
    'resumo', jsonb_build_object(
      'turmas', v_turmas,
      'turmas_fechadas', v_turmas_fechadas,
      'alunos', v_alunos,
      'alunos_encerrados', v_alunos_encerrados,
      'divisoes', v_divisoes,
      'fechamentos_total', v_fech_total,
      'fechamentos_fechados', v_fech_fechados,
      'fechamentos_abertos', greatest(v_fech_total - v_fech_fechados, 0),
      'pendencias_total', coalesce((
        select sum((p ->> 'quantidade')::integer)
          from jsonb_array_elements(v_pendencias) p), 0)));
end;
$function$;


CREATE OR REPLACE FUNCTION public.encerrar_ano_letivo_escola(p_escola_id uuid, p_periodo_id text, p_usuario_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_resumo jsonb;
  v_periodo public.periodos_letivos%rowtype;
  v_fechadas_agora integer := 0;
begin
  perform pg_advisory_xact_lock(hashtext(p_escola_id::text || '|' || p_periodo_id));

  select * into v_periodo from public.periodos_letivos
   where id = p_periodo_id and escola_id = p_escola_id
   for update;
  if not found then
    raise exception 'Período letivo não encontrado nesta escola.';
  end if;

  if exists (
    select 1 from public.anos_letivos_encerrados
     where escola_id = p_escola_id and periodo_letivo_id = p_periodo_id
  ) then
    update public.periodos_letivos
       set situacao = 'Encerrado'
     where id = p_periodo_id and escola_id = p_escola_id
       and situacao is distinct from 'Encerrado';
    return public.resumo_encerramento_ano_letivo(p_escola_id, p_periodo_id)
      || jsonb_build_object('ja_encerrado', true, 'divisoes_fechadas_agora', 0);
  end if;

  v_resumo := public.resumo_encerramento_ano_letivo(p_escola_id, p_periodo_id);
  if not coalesce((v_resumo ->> 'pode_encerrar')::boolean, false) then
    -- Recusa com nome, quantidade e onde resolver, nunca genérica.
    raise exception 'Ainda há % pendência(s) na escola: %. Resolva todas antes de encerrar o ano letivo.',
      coalesce((v_resumo -> 'resumo' ->> 'pendencias_total')::integer, 0),
      coalesce((
        select string_agg(
                 (p ->> 'titulo') || ' (' || (p ->> 'quantidade') || ') — '
                 || (p ->> 'detalhe') || ' Resolver em: ' || (p ->> 'acao_rotulo') || '.',
                 ' ')
          from jsonb_array_elements(v_resumo -> 'pendencias') p),
        'pendência não detalhada');
  end if;

  -- Fecha todas as divisões ainda abertas, turma/disciplina por divisão,
  -- inclusive a recuperação final. Data oficial: fim da divisão.
  insert into public.trimestres_fechados (
    turma_id, turma_disciplina_id, trimestre, divisao_id,
    fechado_em, data_fechamento, aberto_em)
  select
    t.id, td.id, d.ordem, d.id,
    (coalesce(d.data_fim, v_periodo.data_final)::timestamp + interval '12 hours')
      at time zone 'America/Sao_Paulo',
    coalesce(d.data_fim, v_periodo.data_final),
    null
  from public.turmas t
  join public.turma_disciplinas td on td.turma_id = t.id
  join public.divisoes d
    on d.escola_id = p_escola_id
   and (d.periodo_letivo_id = p_periodo_id or d.periodo_letivo_id is null)
   and coalesce(lower(d.situacao), 'ativo') in ('ativo', 'ativa')
  where t.escola_id = p_escola_id
    and t.periodo_letivo_id = p_periodo_id
    and coalesce(lower(t.status), 'ativo') in ('ativo', 'ativa')
    and not exists (
      select 1 from public.trimestres_fechados f
       where f.turma_disciplina_id = td.id and f.aberto_em is null
         and (f.divisao_id = d.id
              or (f.divisao_id is null and f.trimestre = d.ordem)));
  get diagnostics v_fechadas_agora = row_count;

  insert into public.anos_letivos_encerrados (
    escola_id, periodo_letivo_id, ano_letivo, encerrado_por, resumo)
  values (
    p_escola_id, p_periodo_id, v_periodo.ano_administrativo,
    p_usuario_id, v_resumo -> 'resumo');

  -- Ao encerrar, a situação do ano vira Encerrado.
  update public.periodos_letivos
     set situacao = 'Encerrado'
   where id = p_periodo_id and escola_id = p_escola_id;

  return public.resumo_encerramento_ano_letivo(p_escola_id, p_periodo_id)
    || jsonb_build_object('ja_encerrado', false,
                          'divisoes_fechadas_agora', v_fechadas_agora);
end;
$function$;


revoke all on function public.resumo_encerramento_ano_letivo(uuid, text)
  from public, anon, authenticated;
revoke all on function public.encerrar_ano_letivo_escola(uuid, text, uuid)
  from public, anon, authenticated;
grant execute on function public.resumo_encerramento_ano_letivo(uuid, text)
  to service_role;
grant execute on function public.encerrar_ano_letivo_escola(uuid, text, uuid)
  to service_role;
