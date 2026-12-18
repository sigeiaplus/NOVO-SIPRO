# Relatório — Fechamento e Reabertura de Trimestres no SIPRO (2026-12-18)

## 1. Auditoria do mecanismo existente

- No SIDED+, o fechamento oficial fica em `public.trimestres_fechados`.
- Fechar cria uma linha com `turma_disciplina_id`, `turma_id`, `trimestre` (= `divisoes.ordem`), `divisao_id`, `fechado_em` e `aberto_em = NULL`.
- Reabrir atualiza `aberto_em`; o histórico não é apagado.
- A trava do SIDED+ (`verificarBloqueio` / `trimestresEstaFechado` em `relatorios.js`) consulta exatamente:
  `trimestres_fechados?turma_disciplina_id=eq.<td>&trimestre=eq.<ordem>&aberto_em=is.null`.
- No SIDED+, o fechamento bloqueia lançamento/edição/exclusão de avaliações, notas, recuperação, chamadas e aulas daquela `turma_disciplina` + `trimestre`. A consulta continua liberada.
- A reabertura restaura as permissões porque a linha deixa de atender `aberto_em IS NOT NULL`; o cache local do SIDED+ é invalidado no fechamento/reabertura.
- `bloqueado_secretaria` não participa do mecanismo de fechamento.
- No SIPRO, `src/lib/fechamentoDivisaoApi.ts` já usava `trimestres_fechados`, mas a ação antiga em `DivisaoList` fechava todas as turmas/disciplinas da escola de uma vez. Isso foi substituído pelo fechamento por combinação exata.

Estruturas existentes reutilizadas (nenhuma tabela nova):

- `trimestres_fechados` (já contém `turma_disciplina_id`, `trimestre`, `divisao_id`, `fechado_em`, `aberto_em`).
- `divisoes`, `parametro_divisoes`, `turmas`, `turma_disciplinas`, `disciplinas`, `aulas`, `chamadas`, `avaliacoes`, `notas`.
- Nenhum SQL de schema foi necessário nesta etapa.

## 2. Implementação

### 2.1 API (`src/lib/fechamentoDivisaoApi.ts`)

- `fetchTurmasDisciplinas` passou a retornar `disciplinaId` e `disciplinaNome`.
- `fetchFechamentosAtivosDetalhados` lista os fechamentos ativos por turma/disciplina.
- `fecharDivisaoTurmaDisciplina(divisao, turmaDisciplinaId, escolaId)`:
  - fecha somente uma combinação `turma + disciplina + divisão`;
  - valida `formula_calculo` como no SIDED+ (`Soma`/`Somatório`; recuperação final não exige fórmula);
  - valida pendências somente daquela `turma_disciplina`:
    - todas as aulas não canceladas com chamada;
    - notas lançadas até `parametro_divisoes.valor_divisao` quando o tipo de lançamento exige nota;
  - removeu a exigência de `metas_aulas`, que não existe no fechamento do SIDED+;
  - grava `fechado_em`, `divisao_id`, `aberto_em = NULL`; se já houver fechamento ativo, não cria duplicata.
- `reabrirDivisaoTurmaDisciplina(divisao, turmaDisciplinaId)`:
  - atualiza `aberto_em` somente na linha ativa daquela combinação;
  - preserva histórico;
  - devolve quantas linhas foram reabertas.
- As funções antigas `fecharDivisaoAcademica`/`reabrirDivisaoAcademica` foram mantidas no módulo por compatibilidade, mas a interface não as chama mais.

### 2.2 Tela de gerenciamento (`src/components/Fechamento/FechamentoTrimestres.tsx`)

- Nova tela em **Secretaria → Fechamento de Trimestres** (`#/secretaria/fechamento-trimestres`).
- Seleção de **Turma**, **Disciplina** e **Trimestre/Divisão**.
- Exibe:
  - situação da combinação selecionada (ABERTA/FECHADA);
  - data/hora do fechamento;
  - cartões com a situação de cada divisão da turma/disciplina;
  - tabela de fechamentos ativos da escola.
- Fechar e reabrir exigem confirmação em modal.
- Reabertura restrita ao perfil **Administrador**, como no SIDED+.
- Mensagens de pendência exibem os motivos que impediram o fechamento.
- Visual segue o padrão atual do SIPRO (sky/slate, cards, botões e badges).
- Navegação adicionada em `Sidebar.tsx`, `App.tsx` e `LocationBreadcrumbBar.tsx`.

### 2.3 Bloqueio acadêmico na interface

- `LancarAvaliacao.tsx`:
  - carrega `fetchFechamentosAtivos` para as disciplinas da turma na divisão;
  - bloqueia a edição de faltas e mostra badge **FECHADA** apenas na disciplina fechada;
  - mostra aviso claro com as disciplinas bloqueadas;
  - a nota final continua somente leitura e sincronizada pelo SIDED+.
- `RegistrarAulasFaltas.tsx`:
  - consulta `fetchFechamentoAtivo(turmaDisciplinaId, ordem)` para a combinação exata;
  - bloqueia marcação de aulas e faltas na tela e informa a data do fechamento;
  - o back-end (`salvarFaltasSimplificadas`, `marcarAulasDadas`, `chamadaAulasApi`, `geracaoAulasSemanalApi`) já relia `trimestres_fechados` antes de gravar.
- `DivisaoList.tsx`:
  - removidos os botões de fechar/reabrir em massa;
  - a tela agora só mostra o resumo e orienta usar **Secretaria → Fechamento de Trimestres**, evitando fechar outras disciplinas sem seleção explícita.

## 3. Compatibilidade com a integração de notas

- `notas_confirmadas.nota_final` continua sendo a única fonte oficial de integração.
- O SIPRO continua sem gravar notas finais e sem ler/gravar `totais_disciplina_trimestre`.
- `bloqueado_secretaria` não foi usado como mecanismo de fechamento.
- O fechamento bloqueia operações acadêmicas (aulas/chamadas/faltas), mas não impede a sincronização técnica da nota final pelo SIDED+.
- Nenhuma regra pedagógica foi alterada.

## 4. Arquivos modificados

| Arquivo | Alteração |
|---|---|
| `src/lib/fechamentoDivisaoApi.ts` | Fechamento/reabertura por turma + disciplina + divisão, listagem detalhada, validação de fórmula e pendências por combinação. |
| `src/components/Fechamento/FechamentoTrimestres.tsx` | Nova tela de gerenciamento de fechamento/reabertura. |
| `src/components/AvaliacaoFrequencia/LancarAvaliacao.tsx` | Bloqueio visual/edição por disciplina fechada e aviso da divisão. |
| `src/components/AvaliacaoFrequencia/RegistrarAulasFaltas.tsx` | Leitura do fechamento oficial para a combinação e bloqueio na tela. |
| `src/components/MatrizCurricular/DivisaoList.tsx` | Remoção das ações globais de fechar/reabrir; apenas resumo. |
| `src/App.tsx` | Rota e renderização da nova tela. |
| `src/components/Sidebar.tsx` | Item **Fechamento de Trimestres** em Secretaria. |
| `src/components/LocationBreadcrumbBar.tsx` | Breadcrumb da nova rota. |

Patches gerados:

- `patches/sipro_fechamento_trimestres.patch` — alterações desta etapa (aplicar sobre o SIPRO que já tem a integração de notas).
- `patches/sipro_completo_ate_fechamento.patch` — patch cumulativo desde o commit `308f871` até o estado atual.
- `patches/sipro.patch` — patch anterior da integração de notas, preservado.

## 5. Testes executados

Testes reais contra o banco Supabase (combinação: `8 ANO EF AF REG 1` / `História` / `1º TRIMESTRE`), com limpeza dos registros de teste ao final:

| # | Teste | Resultado |
|---:|---|---|
| 1 | Fechar uma disciplina em uma turma | Passou. Inseriu 1 linha em `trimestres_fechados` com `fechado_em` e `divisao_id`. |
| 2 | Outras disciplinas continuam abertas | Passou. `fetchFechamentoAtivo` retornou `fechada=false` para outra disciplina da mesma turma/divisão. |
| 3 | Outras turmas continuam abertas | Passou. Outra turma de História na mesma divisão ficou aberta. |
| 4 | Outras divisões continuam abertas | Passou. A mesma turma/disciplina no 2º trimestre ficou aberta. |
| 5 | Bloqueio de edição na combinação fechada | Passou. `salvarFaltasSimplificadas` retornou erro: `A divisão "1º TRIMESTRE" foi fechada ... Não é permitido alterar faltas nesta divisão.` |
| 6 | Reabrir a divisão | Passou. Atualizou `aberto_em` em 1 linha. |
| 7 | Edição liberada após reabertura | Verificado que `fetchFechamentoAtivo` voltou a `fechada=false` e não restou registro ativo. Não foi feita gravação de faltas após a reabertura. |
| 8 | Sem bloqueio residual | Passou. Lista de fechamentos ativos ficou vazia após reabrir. |
| 9 | Notas continuam sincronizadas | Nenhuma linha de `notas_confirmadas` foi criada/removida pelo teste; o mecanismo de fechamento não toca a tabela de notas. |
| 10 | Sem registros duplicados | Passou. Segunda tentativa de fechamento retornou `turmas = 0` e não criou outra linha. |

Outras verificações:

- `npm run build` — passou (Vite, 1776 módulos).
- `npm run lint` — sem erros novos nos arquivos alterados; permanecem os erros preexistentes em `MetasAulasMediasMatriz.tsx` e `MultiStepForm/FormContainer.tsx`.
- `patches/sipro_fechamento_trimestres.patch` e `patches/sipro_completo_ate_fechamento.patch` passaram em `git apply --check`.
- `trimestres_fechados` foi limpo dos registros de teste (0 linhas ao final).
- **Não foi executado teste visual/E2E em navegador.** A nova tela e os bloqueios visuais não foram inspecionados visualmente.

## 6. Instruções de implantação

1. Aplicar o patch no repositório SIPRO:
   - se a integração de notas já estiver aplicada:
     ```bash
     git apply patches/sipro_fechamento_trimestres.patch
     ```
   - se partir do commit `308f871` sem a integração de notas:
     ```bash
     git apply patches/sipro_completo_ate_fechamento.patch
     ```
2. Não há script SQL para executar nesta etapa. A tabela `trimestres_fechados` já possui as colunas necessárias.
3. Instalar dependências e gerar o build:
   ```bash
   npm install
   npm run build
   ```
4. Publicar o build conforme o processo atual do SIPRO.
5. Validar no sistema:
   - abrir **Secretaria → Fechamento de Trimestres**;
   - selecionar turma, disciplina e divisão;
   - fechar uma combinação apta e confirmar que somente ela aparece como fechada;
   - abrir **Avaliação/Frequência** e confirmar o bloqueio visual apenas na disciplina fechada;
   - reabrir como Administrador e confirmar que o bloqueio desaparece;
   - confirmar que `notas_confirmadas.nota_final` continua sendo exibida normalmente.
6. Reversão: aplicar o patch em sentido inverso:
   ```bash
   git apply -R patches/sipro_fechamento_trimestres.patch
   ```
   Não há dados de schema para reverter.
