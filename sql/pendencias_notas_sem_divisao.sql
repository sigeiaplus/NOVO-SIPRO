-- Relação das notas confirmadas mantidas sem divisao_id (pendências).
-- Executar somente leitura no SQL Editor do Supabase.
select nc.id,
       nc.turma_id,
       tu.nome as turma_nome,
       tu.escola_id,
       nc.turma_disciplina_id,
       nc.aluno_id,
       nc.trimestre,
       nc.nota_final,
       nc.justificativa,
       nc.created_at
from public.notas_confirmadas nc
left join public.turmas tu on tu.id = nc.turma_id
where nc.divisao_id is null
order by tu.escola_id, tu.nome, nc.trimestre, nc.id;
