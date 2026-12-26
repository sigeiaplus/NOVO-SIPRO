-- Reverso da migration 20261226_turno_unico. NÃO executado.
-- Restaura só o turno anterior registrado no mapa, sem tocar
-- em dado criado/alterado depois pela tela fora do mapa.

begin;

update public.turmas t
set turno = r.dados_anteriores->>'turno'
from public.migracao_registros r
where r.migracao = '20261226_turno_unico'
  and r.tipo = 'turma_turno'
  and r.origem_id = t.id::text;

update public.matrizes_curriculares m
set turno = r.dados_anteriores->>'turno'
from public.migracao_registros r
where r.migracao = '20261226_turno_unico'
  and r.tipo = 'matriz_turno'
  and r.origem_id = m.id::text;

update public.alunos a
set turno = r.dados_anteriores->>'turno'
from public.migracao_registros r
where r.migracao = '20261226_turno_unico'
  and r.tipo = 'aluno_turno'
  and r.origem_id = a.id::text;

commit;
