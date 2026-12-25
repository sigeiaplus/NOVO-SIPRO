-- Filtro único de Ano letivo + situação Encerrado ao encerrar o ano.
--
-- Um só ano na tela: a coluna antiga `ano_administrativo` é o próprio
-- ano letivo do período/matriz (mapeada na leitura); nada é apagado.
-- Divisões e parâmetros ganham o vínculo com o ano letivo
-- (`periodo_letivo_id`, como turmas e matrizes já tinham), para o
-- filtro escopar tudo pelo ano escolhido: ano novo começa sem
-- misturar com o anterior e, voltando o filtro ao ano encerrado, os
-- dados dele aparecem para consultar. Registro antigo sem vínculo
-- continua existindo e mantém a trava antiga.
-- Ao encerrar o ano, a situação do período vira 'Encerrado'.

alter table public.divisoes
  add column if not exists periodo_letivo_id text
  references public.periodos_letivos(id);
alter table public.parametros
  add column if not exists periodo_letivo_id text
  references public.periodos_letivos(id);
create index if not exists divisoes_periodo_letivo_idx
  on public.divisoes (periodo_letivo_id);
create index if not exists parametros_periodo_letivo_idx
  on public.parametros (periodo_letivo_id);

-- Vínculo dos registros existentes, sem apagar nada.
-- Divisão: pela matriz/parâmetro que a usa; senão, pelo ano das datas.
update public.divisoes d
   set periodo_letivo_id = vinculo.periodo_letivo_id
  from (
    select distinct on (pd.divisao_id)
           pd.divisao_id, m.periodo_letivo_id
      from public.parametro_divisoes pd
      join public.matrizes_curriculares m
        on m.parametro_id = pd.parametro_id
     where m.periodo_letivo_id is not null
     order by pd.divisao_id, m.ano_administrativo, m.periodo_letivo_id
  ) vinculo
 where vinculo.divisao_id = d.id
   and d.periodo_letivo_id is null;

update public.divisoes d
   set periodo_letivo_id = (
     select p.id from public.periodos_letivos p
      where p.escola_id = d.escola_id
        and p.ano_administrativo =
            extract(year from coalesce(d.data_inicio, d.data_fim))::integer
      order by p.id limit 1)
 where d.periodo_letivo_id is null
   and coalesce(d.data_inicio, d.data_fim) is not null;

-- Parâmetro: pela matriz que o usa (a mais antiga, se houver várias).
update public.parametros par
   set periodo_letivo_id = vinculo.periodo_letivo_id
  from (
    select distinct on (m.parametro_id)
           m.parametro_id, m.periodo_letivo_id
      from public.matrizes_curriculares m
     where m.parametro_id is not null
       and m.periodo_letivo_id is not null
     order by m.parametro_id, m.ano_administrativo, m.periodo_letivo_id
  ) vinculo
 where vinculo.parametro_id = par.id
   and par.periodo_letivo_id is null;

-- Trava nova primeiro (libera só gravar a situação Encerrado),
-- depois a situação dos anos já encerrados.
CREATE OR REPLACE FUNCTION public.bloquear_ano_letivo_encerrado()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else null end;
  v_bloqueado boolean := false;
  v_escola uuid;
  v_ano integer;
begin
  -- Única edição permitida no ano já encerrado: gravar a situação
  -- 'Encerrado' no próprio período, sem mudar nenhum outro campo.
  if tg_table_name = 'periodos_letivos' and tg_op = 'UPDATE'
     and v_new ->> 'situacao' = 'Encerrado'
     and (v_old - 'situacao' - 'atualizado_em')
         = (v_new - 'situacao' - 'atualizado_em')
     and exists (
       select 1 from public.anos_letivos_encerrados a
        where a.periodo_letivo_id = v_old ->> 'id'
          and (v_old ->> 'escola_id' is null
               or a.escola_id = nullif(v_old ->> 'escola_id', '')::uuid)) then
    return new;
  end if;

  case tg_table_name
    when 'periodos_letivos' then
      -- Criar o ano seguinte é permitido; recriar/editar o encerrado, não.
      v_bloqueado :=
        public.periodo_letivo_encerrado_escola(
          nullif(v_old ->> 'escola_id', '')::uuid, v_old ->> 'id')
        or (tg_op = 'INSERT' and public.ano_letivo_encerrado_escola(
          nullif(v_new ->> 'escola_id', '')::uuid,
          nullif(v_new ->> 'ano_administrativo', '')::integer));
    when 'matrizes_curriculares' then
      v_bloqueado :=
        public.periodo_letivo_encerrado_escola(
          nullif(v_old ->> 'escola_id', '')::uuid, v_old ->> 'periodo_letivo_id')
        or public.periodo_letivo_encerrado_escola(
          nullif(v_new ->> 'escola_id', '')::uuid, v_new ->> 'periodo_letivo_id')
        or public.ano_letivo_encerrado_escola(
          nullif(v_old ->> 'escola_id', '')::uuid,
          nullif(v_old ->> 'ano_administrativo', '')::integer)
        or public.ano_letivo_encerrado_escola(
          nullif(v_new ->> 'escola_id', '')::uuid,
          nullif(v_new ->> 'ano_administrativo', '')::integer);
    when 'componentes_curriculares' then
      select bool_or(public.periodo_letivo_encerrado_escola(m.escola_id, m.periodo_letivo_id))
        into v_bloqueado
        from public.matrizes_curriculares m
       where m.id in (v_old ->> 'matriz_id', v_new ->> 'matriz_id');
    when 'turmas' then
      v_bloqueado :=
        public.periodo_letivo_encerrado_escola(
          nullif(v_old ->> 'escola_id', '')::uuid, v_old ->> 'periodo_letivo_id')
        or public.periodo_letivo_encerrado_escola(
          nullif(v_new ->> 'escola_id', '')::uuid, v_new ->> 'periodo_letivo_id')
        or (v_old ->> 'periodo_letivo_id' is null
            and public.ano_bloqueado_escola(nullif(v_old ->> 'escola_id', '')::uuid) is not null)
        or (v_new ->> 'periodo_letivo_id' is null
            and public.ano_bloqueado_escola(nullif(v_new ->> 'escola_id', '')::uuid) is not null);
    when 'alunos' then
      -- Rematrícula para ano maior continua permitida; editar/excluir o
      -- aluno dentro do ano encerrado, não.
      v_bloqueado :=
        (tg_op = 'DELETE' and (
          public.turma_ano_encerrado(nullif(v_old ->> 'turma_id', '')::uuid)
          or public.ano_letivo_encerrado_escola(
            nullif(v_old ->> 'escola_id', '')::uuid,
            nullif(v_old ->> 'periodo_letivo', '')::integer)))
        or (tg_op = 'INSERT' and (
          public.turma_ano_encerrado(nullif(v_new ->> 'turma_id', '')::uuid)
          or public.ano_letivo_encerrado_escola(
            nullif(v_new ->> 'escola_id', '')::uuid,
            nullif(v_new ->> 'periodo_letivo', '')::integer)))
        or (tg_op = 'UPDATE'
            and coalesce(nullif(v_new ->> 'periodo_letivo', '')::integer, 0)
                <= coalesce(nullif(v_old ->> 'periodo_letivo', '')::integer, 0)
            and (
              public.turma_ano_encerrado(nullif(v_old ->> 'turma_id', '')::uuid)
              or public.turma_ano_encerrado(nullif(v_new ->> 'turma_id', '')::uuid)
              or public.ano_letivo_encerrado_escola(
                nullif(v_old ->> 'escola_id', '')::uuid,
                nullif(v_old ->> 'periodo_letivo', '')::integer)
              or public.ano_letivo_encerrado_escola(
                nullif(v_new ->> 'escola_id', '')::uuid,
                nullif(v_new ->> 'periodo_letivo', '')::integer)));
    when 'divisoes', 'parametros' then
      -- Pelo ano letivo vinculado; registro antigo sem vínculo mantém
      -- a trava antiga enquanto a escola não tem ano seguinte ativo.
      v_bloqueado :=
        exists (
          select 1 from public.anos_letivos_encerrados a
           where a.periodo_letivo_id in
                   (v_old ->> 'periodo_letivo_id', v_new ->> 'periodo_letivo_id')
             and (a.escola_id = nullif(v_old ->> 'escola_id', '')::uuid
                  or a.escola_id = nullif(v_new ->> 'escola_id', '')::uuid
                  or (v_old ->> 'escola_id' is null
                      and v_new ->> 'escola_id' is null)))
        or (v_old ->> 'periodo_letivo_id' is null
            and public.ano_bloqueado_escola(nullif(v_old ->> 'escola_id', '')::uuid) is not null)
        or (v_new ->> 'periodo_letivo_id' is null
            and public.ano_bloqueado_escola(nullif(v_new ->> 'escola_id', '')::uuid) is not null);
    when 'parametro_divisoes' then
      v_bloqueado :=
        exists (
          select 1 from public.divisoes d
           where d.id in (v_old ->> 'divisao_id', v_new ->> 'divisao_id')
             and (exists (
                    select 1 from public.anos_letivos_encerrados a
                     where a.periodo_letivo_id = d.periodo_letivo_id
                       and (d.escola_id is null or a.escola_id = d.escola_id))
                  or (d.periodo_letivo_id is null
                      and public.ano_bloqueado_escola(d.escola_id) is not null)))
        or exists (
          select 1 from public.parametros p
           where p.id in (v_old ->> 'parametro_id', v_new ->> 'parametro_id')
             and (exists (
                    select 1 from public.anos_letivos_encerrados a
                     where a.periodo_letivo_id = p.periodo_letivo_id
                       and (p.escola_id is null or a.escola_id = p.escola_id))
                  or (p.periodo_letivo_id is null
                      and public.ano_bloqueado_escola(p.escola_id) is not null)));
    when 'calendario_escolar' then
      v_bloqueado :=
        public.ano_letivo_encerrado_escola(
          nullif(v_old ->> 'escola_id', '')::uuid,
          extract(year from nullif(v_old ->> 'data', '')::date)::integer)
        or public.ano_letivo_encerrado_escola(
          nullif(v_new ->> 'escola_id', '')::uuid,
          extract(year from nullif(v_new ->> 'data', '')::date)::integer);
    when 'encerramentos_ano_letivo', 'encerramento_observacoes',
         'recuperacoes', 'faltas_pendentes' then
      v_bloqueado :=
        public.ano_letivo_encerrado_escola(
          nullif(v_old ->> 'escola_id', '')::uuid,
          nullif(v_old ->> 'ano_letivo', '')::integer)
        or public.ano_letivo_encerrado_escola(
          nullif(v_new ->> 'escola_id', '')::uuid,
          nullif(v_new ->> 'ano_letivo', '')::integer)
        or public.turma_ano_encerrado(nullif(v_old ->> 'turma_id', '')::uuid)
        or public.turma_ano_encerrado(nullif(v_new ->> 'turma_id', '')::uuid);
    when 'historico_enturmacoes' then
      select bool_or(public.periodo_letivo_encerrado_escola(a.escola_id, a.periodo_letivo_id))
        into v_bloqueado
        from public.anos_letivos_encerrados a
       where a.escola_id::text in (v_old ->> 'escola_id', v_new ->> 'escola_id')
         and a.periodo_letivo_id in (v_old ->> 'periodo_letivo_id', v_new ->> 'periodo_letivo_id');
      v_bloqueado := coalesce(v_bloqueado, false)
        or public.turma_ano_encerrado(nullif(v_old ->> 'turma_destino_id', '')::uuid)
        or public.turma_ano_encerrado(nullif(v_new ->> 'turma_destino_id', '')::uuid);
    when 'chamadas' then
      select bool_or(public.turma_ano_encerrado(coalesce(a.turma_id, td.turma_id)))
        into v_bloqueado
        from public.aulas a
        left join public.turma_disciplinas td on td.id = a.turma_disciplina_id
       where a.id in (
         nullif(v_old ->> 'aula_id', '')::uuid,
         nullif(v_new ->> 'aula_id', '')::uuid);
    else
      -- Tabelas ligadas à turma ou à turma/disciplina.
      v_bloqueado :=
        public.turma_ano_encerrado(nullif(v_old ->> 'turma_id', '')::uuid)
        or public.turma_ano_encerrado(nullif(v_new ->> 'turma_id', '')::uuid)
        or public.turma_disciplina_ano_encerrado(
          nullif(v_old ->> 'turma_disciplina_id', '')::uuid)
        or public.turma_disciplina_ano_encerrado(
          nullif(v_new ->> 'turma_disciplina_id', '')::uuid);
  end case;

  if coalesce(v_bloqueado, false) then
    raise exception 'Ano letivo encerrado: somente consulta. Não é possível criar ou editar dados deste ano.';
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$function$;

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
    select a.* from public.alunos a join turmas_p t on t.id = a.turma_id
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
       and not exists (select 1 from public.alunos a where a.turma_id = t.id);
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
       and td.professor_id is null;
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
      from public.alunos a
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
    raise exception 'Ainda há pendências na escola. Resolva todas antes de encerrar o ano letivo.';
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

update public.periodos_letivos p
   set situacao = 'Encerrado'
 where p.situacao is distinct from 'Encerrado'
   and exists (
     select 1 from public.anos_letivos_encerrados a
      where a.periodo_letivo_id = p.id
        and (p.escola_id is null or a.escola_id = p.escola_id));

revoke all on function public.bloquear_ano_letivo_encerrado()
  from public, anon, authenticated;
revoke all on function public.resumo_encerramento_ano_letivo(uuid, text)
  from public, anon, authenticated;
revoke all on function public.encerrar_ano_letivo_escola(uuid, text, uuid)
  from public, anon, authenticated;
grant execute on function public.resumo_encerramento_ano_letivo(uuid, text)
  to service_role;
grant execute on function public.encerrar_ano_letivo_escola(uuid, text, uuid)
  to service_role;
