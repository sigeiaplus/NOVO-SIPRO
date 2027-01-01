-- Turma nova criada na tela não tem código do Censo ainda.
-- Sem isso, salvar mandava código vazio e o servidor recusava sem
-- dizer o campo. Código continua único quando informado; vazio
-- fica vazio, sem inventar código falso. Reverso guardado ao lado.
alter table public.turmas alter column codigo drop not null;
alter table public.turmas alter column codigo drop default;
