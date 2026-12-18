# Relatório — Integração definitiva de notas SIDED+ × SIPRO (2026-12-18)

## 1. Resultado da arquitetura

- Única fonte oficial de nota final: `public.notas_confirmadas.nota_final`.
- Chave lógica oficial: `(aluno_id, turma_disciplina_id, divisao_id)`.
- `trimestre` continua preenchido com `divisoes.ordem` apenas para compatibilidade.
- O SIDED+ calcula e faz upsert da nota final em toda alteração de avaliação, nota, recuperação, exclusão e confirmação manual.
- O SIPRO apenas consulta `notas_confirmadas`; não grava nota final nem totais e não cria segunda fonte.
- `totais_disciplina_trimestre` permanece como estrutura interna do SIDED+, mas não é lida pelo SIPRO como fonte de integração.
- O trigger de fechamento acadêmico e `trimestres_fechados` continuam preservados. `bloqueado_secretaria` foi limpo e deixou de bloquear o SIDED+.

## 2. Migração do banco executada

Banco Supabase: `biocjxggjjfeqmpuysik` (`https://biocjxggjjfeqmpuysik.supabase.co`).

### 2.1 Backup lógico criado antes das alterações

| Tabela de backup | Linhas |
|---|---:|
| `backup_integracao.notas_confirmadas_20261218` | 4486 |
| `backup_integracao.totais_disciplina_trimestre_20261218` | 4328 |
| `backup_integracao.trimestres_fechados_20261218` | 0 |

### 2.2 Contagens antes/depois

| Indicador | Antes | Depois |
|---|---:|---:|
| `notas_confirmadas` total | 4486 | 4486 |
| Sem `divisao_id` | 87 | 18 (pendências preservadas) |
| Com `divisao_id` | 4399 | 4468 |
| Mapeáveis e migrados | 69 | — |
| Ambíguos | 0 | 0 |
| Duplicados na nova chave | 0 | 0 |
| Duplicados no legado sem divisão | — | 0 |
| `totais_disciplina_trimestre` com `bloqueado_secretaria=true` | 3921 | 0 |

Validações de integridade executadas após a migração:

- Turmas órfãs em `notas_confirmadas`: 0.
- `turma_disciplina_id` órfãos: 0.
- `aluno_id` nulo: 0.
- `divisao_id` inválido (fora de `divisoes`): 0.

### 2.3 Índices e constraints

**Antes:** único `notas_confirmadas_aluno_trimestre_disc_key (aluno_id, trimestre, turma_disciplina_id)`.

**Depois:**

- `notas_confirmadas_aluno_td_divisao_key UNIQUE (aluno_id, turma_disciplina_id, divisao_id)`.
- `notas_confirmadas_legado_sem_divisao_key UNIQUE (aluno_id, turma_disciplina_id, trimestre) WHERE divisao_id IS NULL`.
- `idx_notas_confirmadas_divisao_id (divisao_id)`.

Os 69 registros legados foram associados por `turmas → matrizes_curriculares → parametro_divisoes → divisoes` da mesma escola, somente quando havia **uma única** divisão candidata para o trimestre. Nenhuma equivalência trimestre↔divisão foi presumida.

### 2.4 Pendências preservadas (18 registros sem divisão)

| Escola | Turma | Trimestre | Registros |
|---|---|---:|---:|
| `a83ef16a-1789-4d54-afbf-af8681185595` | `6 A` (`a4783dda-2219-48d4-8332-a88a3dd2906c`) | 1 | 1 |
| `a83ef16a-1789-4d54-afbf-af8681185595` | `6 A` (`a4783dda-2219-48d4-8332-a88a3dd2906c`) | 3 | 17 |

Esses registros não possuem matriz/parâmetro/divisão correspondente no banco. Não foi inventada divisão. Listagem completa: `sql/pendencias_notas_sem_divisao.sql`.

## 3. Arquivos alterados

### SIDED+

| Arquivo | Alteração |
|---|---|
| `avaliacoes.js` | Upsert pela nova chave com `divisao_id`; funções `_divisaoParaNotaFinal`, `_calcularNotaFinalDivisao`, `sincronizarNotasConfirmadasLote`, `sincronizarIntegracaoDivisao`; sincronização em salvar/excluir avaliação, notas, recuperação, notas em lote e nota final manual; remoção da trava `bloqueado_secretaria`; `cnt_salvar`/`cnt_remover` pela chave com `divisao_id`; `cnt_remover` não executa DELETE, recalcula o valor oficial. |
| `relatorios.js` | `trimestresEstaFechado` deixa de usar cache; `invalidarCacheBloqueio` mantido para compatibilidade/limpeza. |
| `fechamento.js` | Limpeza de cache fechamento via `invalidarCacheBloqueio` com fallback. |
| `tests/integracao_notas.test.js` | Novos testes unitários da integração (cálculo, recuperação, upsert e sincronização). |

### SIPRO

| Arquivo | Alteração |
|---|---|
| `src/lib/siproGridApi.ts` | Lê `notas_confirmadas.nota_final`; removida `saveSiproTotaisSecretaria`; fechamento verificado por `divisoes.situacao` e `fetchFechamentoAtivo`; consolidação lê `notas_confirmadas`. |
| `src/lib/notaFinalApi.ts` | Módulo somente leitura (`fetchNotasFinaisConfirmadas`). |
| `src/components/AvaliacaoFrequencia/LancarAvaliacao.tsx` | Salva apenas faltas; nota somente leitura; sem gravação de totals/nota final. |
| `src/components/AvaliacaoFrequencia/LancarNotaFinal.tsx` | Tela somente leitura das notas oficiais. |
| `src/components/AvaliacaoFrequencia/VisualizarAvaliacao.tsx` | Textos e fonte atualizados para `notas_confirmadas`. |

Patches:

- `patches/sided.patch` (aplicar no repositório SIDED+ original).
- `patches/sipro.patch` (aplicar no repositório SIPRO original).

## 4. Estruturas mantidas

| Estrutura | Destino |
|---|---|
| `notas` | Estrutura interna do SIDED+. |
| `avaliacoes` | Estrutura interna do SIDED+. |
| `notas_confirmadas` | Única fonte oficial de integração; histórico preservado. |
| `totais_disciplina_trimestre` | Mantida como estrutura interna; SIPRO não lê mais como fonte de integração; `bloqueado_secretaria` limpo. |
| `trimestres_fechados` | Mantida para fechamento acadêmico legítimo. |
| `divisoes`, `parametro_divisoes`, `matrizes_curriculares`, `turmas` | Mantidas; usadas para mapear divisão. |
| Trigger `trg_bloquear_total_divisao_fechada` | Mantido para fechamento acadêmico. |
| `verificarBloqueio`, `trimestresEstaFechado`, `invalidarCacheBloqueio` | Mantidas/ajustadas. |

Nenhuma tabela foi apagada e nenhum histórico acadêmico foi removido.

## 5. Dependências removidas

- SIPRO: gravação de totais/nota final em `totais_disciplina_trimestre` (`saveSiproTotaisSecretaria` e chamadas em `LancarAvaliacao`, `LancarNotaFinal`, `notaFinalApi`).
- SIPRO: uso de `bloqueado_secretaria` como bloqueio.
- SIPRO: leitura de `totais_disciplina_trimestre` como fonte de nota final.
- SIDED+: respeito a `bloqueado_secretaria` em `sincronizarTotalTrimestre`.
- SIDED+: leitura de `_bloqueioCache` em `trimestresEstaFechado` (o cache continua existindo, mas é invalidado no fechamento/reabertura).
- SIDED+: `DELETE` em `notas_confirmadas` pelo fluxo de remoção de correção manual.
- Banco: constraint antiga `notas_confirmadas_aluno_trimestre_disc_key`.
- Banco: políticas antigas `anon_all` e `auth_all` (ALL) em `notas_confirmadas`; `DELETE` revogado de `anon`, `authenticated` e `PUBLIC`.

## 6. Segurança / RLS — resultado e impedimento técnico

Aplicado em `notas_confirmadas`:

- RLS ativa.
- Políticas atuais: `SELECT`, `INSERT` e `UPDATE` para `anon` e `authenticated`; **sem política de DELETE**.
- `DELETE` revogado de `anon`, `authenticated` e `PUBLIC`.
- `service_role` mantém privilégios administrativos.

**Impedimento técnico real (documentado, não improvisado):** não é possível, com as restrições atuais, impedir que `anon` faça `INSERT`/`UPDATE` em `notas_confirmadas` mantendo o SIDED+ funcionando sem autenticação/back-end.

Motivo exato:

1. SIDED+ e SIPRO são aplicações de navegador e usam a mesma chave pública `anon` do Supabase.
2. O projeto não usa Supabase Auth nem back-end próprio, e a tarefa proíbe introduzir autenticação ou infraestrutura paralela.
3. Sem identidade verificável no servidor, o PostgreSQL/RLS não distingue requisição do SIDED+ de requisição do SIPRO. Qualquer segredo no frontend seria exposto e contraria a restrição de não inserir chaves secretas no frontend.
4. Portanto, a separação real “SIDED grava / SIPRO só consulta / anônimo não altera” exige autenticação ou API intermediária, fora do escopo autorizado.

Mitigação aplicada sem quebrar o SIDED+: remoção de `DELETE` e das políticas amplas `ALL`; o SIPRO foi reescrito para não gravar notas finais/totais. Enquanto o impedimento persistir, um portador da chave `anon` ainda consegue tecnicamente inserir/atualizar por REST direto. Para fechar essa brecha é necessário decidir por uma destas opções (nenhuma aplicada): Supabase Auth com papéis, Edge Function/API com service role, ou credencial de escrita restrita ao SIDED+.

## 7. Testes executados e resultados

| Teste | Situação | Evidência |
|---|---|---|
| A — Lançamento inicial | Parcial (unitário + banco) | `tests/integracao_notas.test.js`: cálculo e upsert pela chave oficial passaram; build SIPRO passou. Não houve execução ponta a ponta pela UI. |
| B — Alteração após registro no SIPRO | Parcial | Código SIPRO somente leitura; SIDED não lê `bloqueado_secretaria`; upsert/recalculo testado por unitário. UI não executada. |
| C — Recuperação | Parcial | Teste unitário de recuperação pela regra única passou. UI não executada. |
| D — Exclusão | Parcial | `excluirAvaliacao` chama sincronização; `cnt_remover` não usa mais DELETE. UI não executada. |
| E — Divisões diferentes | Banco validado | Chave única por `(aluno, turma_disciplina, divisao)`; 0 duplicados em 4486 registros. |
| F — Turmas polivalentes | Parcial | Chave lógica inclui `turma_disciplina_id`; código revisado; UI não executada. |
| G — Fechamento/reabertura | Parcial | Cache removido da leitura em `trimestresEstaFechado`; `invalidarCacheBloqueio` usado no fechamento; testes `divisoes.test.js` 9/9. UI não executada. |
| H — Integridade | Validado no banco | 4486 total, 4468 com divisão, 18 pendências preservadas, 0 duplicados, 0 órfãos, 0 flags bloqueadas; backup com 4486/4328/0 linhas. |
| I — Segurança | Parcial / impedimento | `DELETE` anon/authenticated revogado e sem política; `INSERT`/`UPDATE` anon continuam permitidos pelo impedimento documentado na seção 6. |

Checagens de código:

- SIDED+: `node --check` em todos os `.js` OK.
- SIDED+: `node tests/divisoes.test.js` — 9/9.
- SIDED+: `node tests/integracao_notas.test.js` — 4/4.
- SIPRO: `npm run build` — concluído com sucesso (Vite, 1775 módulos).
- SIPRO: `npm run lint` — sem erros nos arquivos alterados; erros preexistentes fora do escopo em `MetasAulasMediasMatriz.tsx` e `MultiStepForm/FormContainer.tsx`.

Não foi realizado teste E2E visual dos dois sistemas em navegador. As telas alteradas do SIPRO não foram inspecionadas visualmente; recomenda-se abrir `Lançar Avaliação`, `Lançar Nota Final` e `Visualizar Avaliação` após o deploy.

## 8. Instruções de implantação

1. **Banco:** executar `sql/migracao_integracao_notas_20261218.sql` no SQL Editor do Supabase (idempotente; cria backup se ainda não existir). Status atual: **já executado** neste banco em 2026-12-18.
2. **Conferir banco:** rodar as consultas de conferência no fim do script e `sql/pendencias_notas_sem_divisao.sql`.
3. **SIDED+:** aplicar `patches/sided.patch` na raiz do repositório SIDED+:
   ```bash
   git apply patches/sided.patch
   ```
   Publicar os arquivos alterados (`avaliacoes.js`, `relatorios.js`, `fechamento.js`) e limpar cache do navegador/service worker.
4. **SIPRO:** aplicar `patches/sipro.patch`:
   ```bash
   git apply patches/sipro.patch
   npm install
   npm run build
   ```
   Publicar o build conforme o processo atual do SIPRO.
5. **Validar em produção:**
   - Lançar uma nota no SIDED+ e conferir o valor em `notas_confirmadas.nota_final`.
   - Abrir a nota no SIPRO e confirmar o mesmo valor.
   - Alterar a nota no SIDED+ e recarregar o SIPRO.
   - Fechar/reabrir uma divisão pelo SIPRO e testar edição no SIDED+.
6. **Reversão:** executar `sql/reversao_integracao_notas_20261218.sql` e reverter os patches com `git apply -R`.
