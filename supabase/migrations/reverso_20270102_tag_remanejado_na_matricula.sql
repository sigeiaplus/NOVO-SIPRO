-- Reverso de 20270102_tag_remanejado_na_matricula.sql: tira do
-- histórico só a entrada migrada da marca antiga. Não executar sem
-- ordem expressa.
update public.matriculas m
set historico = coalesce((
      select jsonb_agg(h)
      from jsonb_array_elements(coalesce(m.historico, '[]'::jsonb)) h
      where coalesce(h->>'migrado_da_marca_antiga', 'false') <> 'true'
    ), '[]'::jsonb)
where exists (
  select 1 from jsonb_array_elements(coalesce(m.historico, '[]'::jsonb)) h
  where h->>'migrado_da_marca_antiga' = 'true'
);
