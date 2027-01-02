// Edge Function: encerramento geral do ano letivo (Matriz > Encerramento geral).
// A tabela anos_letivos_encerrados é fechada (RLS sem policy). Aqui o
// servidor confere sessão, papel (secretaria/admin/diretor) e escola antes
// de consultar ou encerrar.
//
// Regra corrigida (Henrique, 2026-12-25): divisão aberta É pendência.
// Nada de tratar 135 de 180 como OK porque fecharia junto ao encerrar.
// A conferência lista as pendências UMA POR UMA, no mesmo formato do
// Encerramento de alunos (Componente Curricular | Pendência | Ação), e o
// botão de encerrar só libera com turmas/alunos fechados, TODAS as
// divisões fechadas e zero pendências reais. A ação de encerrar reconfere
// aqui no servidor e recusa havendo qualquer pendência; a operação do
// banco só roda depois dessa conferência zerada. Nenhuma policy nova.
import { createClient } from "jsr:@supabase/supabase-js@2";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: cors });
const PAPEIS = ["secretaria", "admin", "diretor"];

const ativo = (valor: unknown) => {
  const s = String(valor ?? "").trim().toLowerCase();
  return s === "" || s === "ativo" || s === "ativa";
};
const dataBr = (iso: unknown) => {
  const [ano, mes, dia] = String(iso ?? "").slice(0, 10).split("-");
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : String(iso ?? "");
};

interface Pendencia {
  id: string;
  tipo: string;
  componente_curricular: string;
  pendencia: string;
  titulo: string;
  detalhe: string;
  quantidade: number;
  acao_view: string;
  acao_label: string;
  acao_rotulo: string;
  turma_id: string | null;
  turma_nome: string | null;
  aluno_id: string | null;
  aluno_nome: string | null;
  disciplina_id: string | null;
  disciplina_nome: string | null;
  turma_disciplina_id: string | null;
  divisao_id: string | null;
  divisao_nome: string | null;
}

function pendencia(parcial: Partial<Pendencia> & {
  id: string; tipo: string; componente_curricular: string;
  pendencia: string; acao_view: string; acao_label: string;
}): Pendencia {
  return {
    quantidade: 1,
    titulo: parcial.pendencia,
    detalhe: parcial.pendencia,
    acao_rotulo: parcial.acao_label,
    turma_id: null, turma_nome: null,
    aluno_id: null, aluno_nome: null,
    disciplina_id: null, disciplina_nome: null,
    turma_disciplina_id: null,
    divisao_id: null, divisao_nome: null,
    ...parcial,
  };
}

// Páginas em paralelo depois da primeira: notas são milhares de linhas e
// buscar página a página em série deixava a conferência lenta no celular.
async function buscarTodos(montar: (de: number, ate: number) => any): Promise<any[]> {
  const primeira = await montar(0, 999);
  if (primeira.error) throw primeira.error;
  const linhas: any[] = [...(primeira.data ?? [])];
  if (linhas.length < 1000) return linhas;
  for (let de = 1000; ; de += 4000) {
    const paginas = await Promise.all(
      [0, 1, 2, 3].map((i) => montar(de + i * 1000, de + i * 1000 + 999)),
    );
    let acabou = false;
    for (const pagina of paginas) {
      if (pagina.error) throw pagina.error;
      linhas.push(...(pagina.data ?? []));
      if (!pagina.data || pagina.data.length < 1000) acabou = true;
    }
    if (acabou) break;
  }
  return linhas;
}

/** Motivo exato do erro, em português simples, sem esconder a causa. */
function motivoErro(erro: any): string {
  const partes = [erro?.message, erro?.details, erro?.hint]
    .map((parte) => String(parte ?? "").trim())
    .filter(Boolean);
  const motivo = [...new Set(partes)].join(" — ") || String(erro ?? "erro desconhecido");
  return motivo.replace(/https?:\/\/\S+/g, "").slice(0, 300).trim() || "erro desconhecido";
}

function lotes<T>(itens: T[], tamanho = 100): T[][] {
  const saida: T[][] = [];
  for (let i = 0; i < itens.length; i += tamanho) saida.push(itens.slice(i, i + tamanho));
  return saida;
}

async function buscarPorIds(
  admin: any, tabela: string, colunas: string, coluna: string, ids: string[],
  ajustar?: (q: any) => any,
): Promise<any[]> {
  // Lotes em paralelo e curtos: lote de 500 ids estourava o tamanho da
  // URL da consulta (foi o que derrubou a conferência na tela dele).
  const partes = await Promise.all(
    lotes([...new Set(ids.filter(Boolean))]).map((lote) =>
      buscarTodos((de, ate) => {
        let q = admin.from(tabela).select(colunas).in(coluna, lote).order("id").range(de, ate);
        if (ajustar) q = ajustar(q);
        return q;
      })),
  );
  return partes.flat();
}

/** Conferência real, item a item. Nada agregado, nada inventado. */
async function conferirPendencias(admin: any, escolaId: string, periodo: any) {
  const ano = Number(periodo.ano_administrativo);
  const [turmasBrutas, divisoesBrutas, matrizesBrutas, alunosSemTurma, recuperacoes] =
    await Promise.all([
      buscarTodos((de, ate) => admin.from("turmas")
        .select("id,nome,sigla,codigo,status").eq("escola_id", escolaId)
        .eq("periodo_letivo_id", periodo.id).order("nome").range(de, ate)),
      buscarTodos((de, ate) => admin.from("divisoes")
        .select("id,nome,ordem,recuperacao_final,situacao,periodo_letivo_id").eq("escola_id", escolaId)
        .or(`periodo_letivo_id.eq.${periodo.id},periodo_letivo_id.is.null`)
        .order("ordem").range(de, ate)),
      buscarTodos((de, ate) => admin.from("matrizes_curriculares")
        .select("id,nome,parametro_id,situacao").eq("escola_id", escolaId)
        .eq("periodo_letivo_id", periodo.id).order("id").range(de, ate)),
      buscarTodos((de, ate) => admin.from("alunos")
        .select("id,nome_completo,situacao_final").eq("escola_id", escolaId)
        .eq("periodo_letivo", ano).is("turma_id", null).order("nome_completo").range(de, ate)),
      buscarTodos((de, ate) => admin.from("recuperacoes")
        .select("id,aluno_id,turma_id,turma_disciplina_id,disciplina_id,divisao_id,situacao")
        .eq("escola_id", escolaId).eq("ano_letivo", ano)
        .not("situacao", "in", "(concluida,cancelada)")
        .order("id").range(de, ate)),
    ]);
  const turmas = turmasBrutas.filter((t: any) => ativo(t.status));
  const divisoes = divisoesBrutas.filter((d: any) => ativo(d.situacao));
  const matrizes = matrizesBrutas.filter((m: any) => ativo(m.situacao));
  const turmaIds = turmas.map((t: any) => String(t.id));
  const turmaPorId = new Map(turmas.map((t: any) => [String(t.id), t]));
  const divisaoPorId = new Map(divisoes.map((d: any) => [String(d.id), d]));

  const [tds, alunosTurmaAtual, matriculasAno, parametroDivisoes] = await Promise.all([
    buscarPorIds(admin, "turma_disciplinas", "id,turma_id,disciplina_id,professor_id,servidor_id", "turma_id", turmaIds),
    buscarPorIds(admin, "alunos", "id,nome_completo,turma_id", "turma_id", turmaIds),
    // Enturmação do ano mora na matrícula: ao concluir/renovar, o
    // alunos.turma_id atual é limpo e a turma do ano fica só aqui.
    // Sem ler a matrícula, turma com 35 enturmados aparecia vazia.
    buscarPorIds(admin, "matriculas", "aluno_id,turma_id,situacao", "turma_id", turmaIds,
      (q: any) => q.eq("escola_id", escolaId).eq("ano_letivo", ano)),
    buscarPorIds(admin, "parametro_divisoes", "id,parametro_id,divisao_id,valor_divisao",
      "parametro_id", matrizes.map((m: any) => String(m.parametro_id ?? ""))),
  ]);
  const tdIds = tds.map((td: any) => String(td.id));
  const tdPorId = new Map(tds.map((td: any) => [String(td.id), td]));
  const [disciplinas, encerramentos, fechamentos, aulasPendentes, aulasSemChamada, notas, faltasPendentes, vinculosProfessor, alunosMatriculas] =
    await Promise.all([
      buscarPorIds(admin, "disciplinas", "id,nome", "id",
        tds.map((td: any) => String(td.disciplina_id ?? ""))),
      buscarTodos((de, ate) => admin.from("encerramentos_ano_letivo")
        .select("turma_id,aluno_id").eq("escola_id", escolaId)
        .eq("ano_letivo", ano).order("id").range(de, ate)),
      buscarPorIds(admin, "trimestres_fechados", "turma_disciplina_id,divisao_id,trimestre",
        "turma_disciplina_id", tdIds, (q: any) => q.is("aberto_em", null)),
      // Só a aula pendente vem do servidor. Antes vinham TODAS as aulas
      // (4.995 nesta escola) e depois lotes de 500 ids para a chamada:
      // URL gigante, conferência lenta e erro na tela.
      buscarPorIds(admin, "aulas", "id,data,nome,status,turma_disciplina_id,divisao_id",
        "turma_disciplina_id", tdIds, (q: any) => {
          let consulta = q.or(
            "status.is.null,and(status.not.ilike.lecionada,status.not.ilike.*cancelad*)",
          );
          if (periodo.data_final) consulta = consulta.lte("data", periodo.data_final);
          return consulta;
        }),
      // Aula dada sem chamada direto no servidor (anti-join chamadas
      // vazia). Recuperação final é filtrada logo abaixo, como antes.
      buscarPorIds(admin, "aulas", "id,data,nome,turma_disciplina_id,divisao_id,chamadas()",
        "turma_disciplina_id", tdIds,
        (q: any) => q.ilike("status", "lecionada").is("chamadas", null)),
      buscarPorIds(admin, "notas_confirmadas",
        "aluno_id,turma_disciplina_id,divisao_id,trimestre,nota_final",
        "turma_disciplina_id", tdIds),
      buscarTodos((de, ate) => admin.from("faltas_pendentes")
        .select("id,turma_id,turma_disciplina_id,aluno_id,divisao_id,divisao_ordem")
        .eq("escola_id", escolaId).is("aplicado_em", null).order("id").range(de, ate)),
      // Professor do ano mora no vínculo histórico: encerrado o vínculo,
      // turma_disciplinas.professor_id volta vazio, mas o professor que
      // deu aula no ano continua registrado aqui.
      buscarPorIds(admin, "vinculos_professor_turma",
        "turma_disciplina_id,professor_id,servidor_id,data_inicio,data_fim",
        "turma_disciplina_id", tdIds, (q: any) => q.eq("escola_id", escolaId)),
      buscarPorIds(admin, "alunos", "id,nome_completo", "id",
        matriculasAno.map((m: any) => String(m.aluno_id ?? ""))),
    ]);
  // Alunos do ano: vínculo atual (alunos.turma_id) + matrícula do ano
  // com turma (ativa ou concluída), sem duplicar quem está nos dois.
  const nomeAlunoMatricula = new Map(alunosMatriculas.map((a: any) => [String(a.id), a.nome_completo]));
  const alunosPorChave = new Map<string, any>();
  for (const aluno of alunosTurmaAtual) {
    alunosPorChave.set(`${aluno.turma_id}|${aluno.id}`, aluno);
  }
  for (const matricula of matriculasAno) {
    const situacao = String(matricula.situacao ?? "").trim().toLowerCase();
    if (situacao.startsWith("pendente") || situacao.startsWith("cancelad")) continue;
    const chave = `${matricula.turma_id}|${matricula.aluno_id}`;
    if (!alunosPorChave.has(chave)) {
      alunosPorChave.set(chave, {
        id: matricula.aluno_id,
        turma_id: matricula.turma_id,
        nome_completo: nomeAlunoMatricula.get(String(matricula.aluno_id)) ?? matricula.aluno_id,
      });
    }
  }
  const alunos = [...alunosPorChave.values()];
  const tdComProfessor = new Set<string>();
  for (const td of tds) {
    if (td.professor_id || td.servidor_id) tdComProfessor.add(String(td.id));
  }
  for (const vinculo of vinculosProfessor) {
    if (vinculo.professor_id || vinculo.servidor_id) {
      tdComProfessor.add(String(vinculo.turma_disciplina_id));
    }
  }
  const disciplinaPorId = new Map(disciplinas.map((d: any) => [String(d.id), d]));
  const alunoPorId = new Map(alunos.map((a: any) => [String(a.id), a]));
  const nomeTurma = (id: unknown) => String(turmaPorId.get(String(id))?.nome ?? id ?? "—");
  const nomeDisciplina = (td: any) =>
    String(disciplinaPorId.get(String(td?.disciplina_id))?.nome ?? "—");
  const componenteTd = (td: any) => `${nomeTurma(td?.turma_id)} · ${nomeDisciplina(td)}`;
  const baseTd = (td: any) => ({
    turma_id: td ? String(td.turma_id) : null,
    turma_nome: td ? nomeTurma(td.turma_id) : null,
    disciplina_id: td?.disciplina_id ? String(td.disciplina_id) : null,
    disciplina_nome: td ? nomeDisciplina(td) : null,
    turma_disciplina_id: td ? String(td.id) : null,
  });

  const pendencias: Pendencia[] = [];

  if (!periodo.data_final) {
    pendencias.push(pendencia({
      id: "periodo-sem-data-final", tipo: "periodo",
      componente_curricular: "— (período)",
      pendencia: "Data final do ano letivo não configurada no período.",
      acao_label: "Configurar período", acao_view: "matriz-periodo",
    }));
  }
  if (turmas.length === 0) {
    pendencias.push(pendencia({
      id: "sem-turmas", tipo: "turmas",
      componente_curricular: "— (turma)",
      pendencia: "Nenhuma turma vinculada ao período letivo.",
      acao_label: "Vincular turmas", acao_view: "enturmar",
    }));
  }
  if (matrizes.length === 0) {
    pendencias.push(pendencia({
      id: "sem-matriz", tipo: "matriz",
      componente_curricular: "— (matriz)",
      pendencia: "Nenhuma matriz curricular cadastrada para o período letivo.",
      acao_label: "Cadastrar matriz", acao_view: "matriz-matriz",
    }));
  }
  if (divisoes.length === 0) {
    pendencias.push(pendencia({
      id: "sem-divisoes", tipo: "divisoes",
      componente_curricular: "— (parâmetro)",
      pendencia: "Nenhuma divisão normal configurada no parâmetro pedagógico.",
      acao_label: "Configurar divisões", acao_view: "matriz-divisao",
    }));
  }
  // Divisão fora do parâmetro da matriz do período, ou sem valor.
  for (const divisao of divisoes) {
    const configurada = parametroDivisoes.some((pd: any) =>
      String(pd.divisao_id) === String(divisao.id) &&
      (divisao.recuperacao_final || Number(pd.valor_divisao ?? 0) > 0));
    if (!configurada) {
      pendencias.push(pendencia({
        id: `valor-divisao|${divisao.id}`, tipo: "divisoes",
        componente_curricular: "— (parâmetro)",
        pendencia: `Valor da divisão ${divisao.nome} não configurado no parâmetro.`,
        acao_label: "Configurar divisão", acao_view: "matriz-parametro",
        divisao_id: String(divisao.id), divisao_nome: String(divisao.nome),
      }));
    }
  }

  const alunosPorTurma = new Map<string, any[]>();
  for (const aluno of alunos) {
    const lista = alunosPorTurma.get(String(aluno.turma_id)) ?? [];
    lista.push(aluno);
    alunosPorTurma.set(String(aluno.turma_id), lista);
  }
  const tdsPorTurma = new Map<string, any[]>();
  for (const td of tds) {
    const lista = tdsPorTurma.get(String(td.turma_id)) ?? [];
    lista.push(td);
    tdsPorTurma.set(String(td.turma_id), lista);
  }
  for (const turma of turmas) {
    if ((alunosPorTurma.get(String(turma.id)) ?? []).length === 0) {
      pendencias.push(pendencia({
        id: `turma-sem-alunos|${turma.id}`, tipo: "turmas",
        componente_curricular: String(turma.nome),
        pendencia: `Turma ${turma.nome} sem alunos enturmados.`,
        acao_label: "Enturmar alunos", acao_view: "enturmar",
        turma_id: String(turma.id), turma_nome: String(turma.nome),
      }));
    }
    if ((tdsPorTurma.get(String(turma.id)) ?? []).length === 0) {
      pendencias.push(pendencia({
        id: `turma-sem-componentes|${turma.id}`, tipo: "turmas",
        componente_curricular: String(turma.nome),
        pendencia: `Turma ${turma.nome} sem componentes curriculares vinculados.`,
        acao_label: "Vincular componentes", acao_view: "matriz-componentes",
        turma_id: String(turma.id), turma_nome: String(turma.nome),
      }));
    }
  }
  for (const td of tds) {
    if (!tdComProfessor.has(String(td.id))) {
      pendencias.push(pendencia({
        id: `professor|${td.id}`, tipo: "professores",
        componente_curricular: componenteTd(td),
        pendencia: "Componente curricular sem professor associado à turma.",
        acao_label: "Associar professor", acao_view: "matriz-componentes",
        ...baseTd(td),
      }));
    }
  }

  const encerradoPorAluno = new Set(
    encerramentos.map((e: any) => `${e.turma_id}|${e.aluno_id}`));
  let alunosEncerrados = 0;
  for (const aluno of alunos) {
    if (encerradoPorAluno.has(`${aluno.turma_id}|${aluno.id}`)) {
      alunosEncerrados++;
    } else {
      pendencias.push(pendencia({
        id: `aluno-sem-encerramento|${aluno.id}`, tipo: "alunos",
        componente_curricular: `${nomeTurma(aluno.turma_id)} · — (matrícula)`,
        pendencia: `Aluno ${aluno.nome_completo} ainda sem o encerramento do ano registrado.`,
        acao_label: "Encerrar aluno", acao_view: "encerramento-ano-letivo",
        turma_id: String(aluno.turma_id), turma_nome: nomeTurma(aluno.turma_id),
        aluno_id: String(aluno.id), aluno_nome: String(aluno.nome_completo),
      }));
    }
  }
  for (const aluno of alunosSemTurma.filter((a: any) => ativo(a.situacao_final))) {
    pendencias.push(pendencia({
      id: `aluno-sem-turma|${aluno.id}`, tipo: "alunos",
      componente_curricular: "— (matrícula)",
      pendencia: `Aluno ${aluno.nome_completo} deste ano letivo sem turma.`,
      acao_label: "Enturmar aluno", acao_view: "enturmar",
      aluno_id: String(aluno.id), aluno_nome: String(aluno.nome_completo),
    }));
  }

  for (const aula of aulasPendentes) {
    const status = String(aula.status ?? "").trim().toLowerCase();
    if (status === "lecionada" || status.includes("cancelad")) continue;
    if (periodo.data_final && String(aula.data) > String(periodo.data_final)) continue;
    const td = tdPorId.get(String(aula.turma_disciplina_id));
    const divisao = divisaoPorId.get(String(aula.divisao_id));
    pendencias.push(pendencia({
      id: `aula-pendente|${aula.id}`, tipo: "aulas",
      componente_curricular: componenteTd(td),
      pendencia: `Aula de ${dataBr(aula.data)}${aula.nome ? ` (${aula.nome})` : ""} ainda não foi marcada como dada.`,
      acao_label: "Marcar aulas dadas", acao_view: "avaliacao-frequencia",
      ...baseTd(td),
      divisao_id: aula.divisao_id ? String(aula.divisao_id) : null,
      divisao_nome: divisao ? String(divisao.nome) : null,
    }));
  }
  // Aula dada sem chamada já veio filtrada do servidor.
  // Recuperação final fora: nela não se lança falta.
  const aulasParaChamada = aulasSemChamada.filter((a: any) =>
    !divisaoPorId.get(String(a.divisao_id))?.recuperacao_final);
  for (const aula of aulasParaChamada) {
    const td = tdPorId.get(String(aula.turma_disciplina_id));
    const divisao = divisaoPorId.get(String(aula.divisao_id));
    pendencias.push(pendencia({
      id: `aula-sem-chamada|${aula.id}`, tipo: "frequencia",
      componente_curricular: componenteTd(td),
      pendencia: `Aula dada de ${dataBr(aula.data)}${aula.nome ? ` (${aula.nome})` : ""} sem chamada registrada.`,
      acao_label: "Lançar chamada", acao_view: "avaliacao-frequencia",
      ...baseTd(td),
      divisao_id: aula.divisao_id ? String(aula.divisao_id) : null,
      divisao_nome: divisao ? String(divisao.nome) : null,
    }));
  }

  const notaPorChave = new Map<string, any>();
  for (const nota of notas) {
    const divisao = nota.divisao_id
      ? divisaoPorId.get(String(nota.divisao_id))
      : divisoes.find((d: any) => Number(d.ordem) === Number(nota.trimestre));
    if (divisao) {
      notaPorChave.set(`${nota.aluno_id}|${nota.turma_disciplina_id}|${divisao.id}`, nota);
    }
  }
  const divisoesNormais = divisoes.filter((d: any) => !d.recuperacao_final);
  for (const td of tds) {
    for (const aluno of alunosPorTurma.get(String(td.turma_id)) ?? []) {
      for (const divisao of divisoesNormais) {
        const nota = notaPorChave.get(`${aluno.id}|${td.id}|${divisao.id}`);
        if (nota && nota.nota_final !== null && nota.nota_final !== undefined) continue;
        pendencias.push(pendencia({
          id: `nota|${td.id}|${divisao.id}|${aluno.id}`, tipo: "notas",
          componente_curricular: componenteTd(td),
          pendencia: nota
            ? `Nota oficial em branco/inválida de ${aluno.nome_completo} em ${divisao.nome}.`
            : `Nota oficial pendente de ${aluno.nome_completo} em ${divisao.nome}.`,
          acao_label: "Lançar notas", acao_view: "avaliacao-frequencia",
          ...baseTd(td),
          aluno_id: String(aluno.id), aluno_nome: String(aluno.nome_completo),
          divisao_id: String(divisao.id), divisao_nome: String(divisao.nome),
        }));
      }
    }
  }

  for (const falta of faltasPendentes) {
    if (!turmaPorId.has(String(falta.turma_id))) continue;
    const td = tdPorId.get(String(falta.turma_disciplina_id));
    const aluno = alunoPorId.get(String(falta.aluno_id));
    const divisao = divisaoPorId.get(String(falta.divisao_id)) ??
      divisoes.find((d: any) => Number(d.ordem) === Number(falta.divisao_ordem));
    pendencias.push(pendencia({
      id: `falta-pendente|${falta.id}`, tipo: "frequencia",
      componente_curricular: componenteTd(td),
      pendencia: `Falta pendente de ${aluno?.nome_completo ?? "aluno"}${divisao ? ` em ${divisao.nome}` : ""} aguardando o fechamento da divisão.`,
      acao_label: "Fechar divisão", acao_view: "fechamento-trimestres",
      ...baseTd(td),
      aluno_id: falta.aluno_id ? String(falta.aluno_id) : null,
      aluno_nome: aluno ? String(aluno.nome_completo) : null,
      divisao_id: divisao ? String(divisao.id) : null,
      divisao_nome: divisao ? String(divisao.nome) : null,
    }));
  }

  for (const recuperacao of recuperacoes) {
    const situacao = String(recuperacao.situacao ?? "").trim().toLowerCase();
    if (situacao === "concluida" || situacao === "cancelada") continue;
    const td = tdPorId.get(String(recuperacao.turma_disciplina_id));
    const aluno = alunoPorId.get(String(recuperacao.aluno_id));
    const divisao = divisaoPorId.get(String(recuperacao.divisao_id));
    pendencias.push(pendencia({
      id: `recuperacao|${recuperacao.id}`, tipo: "recuperacao",
      componente_curricular: td ? componenteTd(td) : nomeDisciplina({ disciplina_id: recuperacao.disciplina_id }),
      pendencia: `Recuperação pendente ou sem nota válida de ${aluno?.nome_completo ?? recuperacao.aluno_id} (situação: ${recuperacao.situacao}).`,
      acao_label: "Lançar recuperação", acao_view: "avaliacao-frequencia",
      ...(td ? baseTd(td) : {
        turma_id: recuperacao.turma_id ? String(recuperacao.turma_id) : null,
        turma_nome: recuperacao.turma_id ? nomeTurma(recuperacao.turma_id) : null,
        disciplina_id: recuperacao.disciplina_id ? String(recuperacao.disciplina_id) : null,
        disciplina_nome: nomeDisciplina({ disciplina_id: recuperacao.disciplina_id }),
        turma_disciplina_id: recuperacao.turma_disciplina_id
          ? String(recuperacao.turma_disciplina_id) : null,
      }),
      aluno_id: recuperacao.aluno_id ? String(recuperacao.aluno_id) : null,
      aluno_nome: aluno ? String(aluno.nome_completo) : null,
      divisao_id: divisao ? String(divisao.id) : null,
      divisao_nome: divisao ? String(divisao.nome) : null,
    }));
  }

  // Divisão aberta É pendência, uma por uma: turma × componente × divisão.
  const fechadoPorPar = new Set<string>();
  for (const fechamento of fechamentos) {
    const divisao = fechamento.divisao_id
      ? divisaoPorId.get(String(fechamento.divisao_id))
      : divisoes.find((d: any) => Number(d.ordem) === Number(fechamento.trimestre));
    if (divisao) fechadoPorPar.add(`${fechamento.turma_disciplina_id}|${divisao.id}`);
  }
  let fechamentosFechados = 0;
  const fechamentosTotal = tds.length * divisoes.length;
  const tdsOrdenados = [...tds].sort((a: any, b: any) =>
    nomeTurma(a.turma_id).localeCompare(nomeTurma(b.turma_id), "pt-BR") ||
    nomeDisciplina(a).localeCompare(nomeDisciplina(b), "pt-BR"));
  for (const td of tdsOrdenados) {
    for (const divisao of divisoes) {
      if (fechadoPorPar.has(`${td.id}|${divisao.id}`)) {
        fechamentosFechados++;
      } else {
        pendencias.push(pendencia({
          id: `fechamento|${td.id}|${divisao.id}`, tipo: "fechamento",
          componente_curricular: componenteTd(td),
          pendencia: `Divisão ${divisao.nome} ainda não foi fechada.`,
          acao_label: "Fechar divisão", acao_view: "fechamento-trimestres",
          ...baseTd(td),
          divisao_id: String(divisao.id), divisao_nome: String(divisao.nome),
        }));
      }
    }
  }

  const turmasFechadas = turmas.filter((turma: any) => {
    const lista = alunosPorTurma.get(String(turma.id)) ?? [];
    return lista.length > 0 &&
      lista.every((a: any) => encerradoPorAluno.has(`${turma.id}|${a.id}`));
  }).length;

  return {
    pendencias,
    resumo: {
      turmas: turmas.length,
      turmas_fechadas: turmasFechadas,
      alunos: alunos.length,
      alunos_encerrados: alunosEncerrados,
      divisoes: divisoes.length,
      fechamentos_total: fechamentosTotal,
      fechamentos_fechados: fechamentosFechados,
      fechamentos_abertos: Math.max(fechamentosTotal - fechamentosFechados, 0),
      pendencias_total: pendencias.length,
    },
  };
}

/** Recusa com nome, quantidade e onde resolver, nunca genérica. */
function mensagemPendencias(pendencias: Pendencia[], verbo: string): string {
  const porTipo = new Map<string, { quantidade: number; exemplo: string; acao: string }>();
  for (const item of pendencias) {
    const atual = porTipo.get(item.tipo) ??
      { quantidade: 0, exemplo: item.pendencia, acao: item.acao_label };
    atual.quantidade += item.quantidade || 1;
    porTipo.set(item.tipo, atual);
  }
  const partes = [...porTipo.values()].map((grupo) =>
    `${grupo.exemplo} (${grupo.quantidade}) Resolver em: ${grupo.acao}.`);
  return `Ainda há ${pendencias.length} pendência(s) na escola: ${partes.join(" ")} ` +
    `Resolva todas antes de ${verbo} o ano letivo.`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "método não permitido" }, 405);
  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  if (!token) return json({ erro: "sessão inválida" }, 401);
  const { data: { user }, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !user) return json({ erro: "sessão inválida" }, 401);

  let body: any = {};
  try { body = await req.json(); } catch { /* corpo vazio */ }
  const escolaId = String(body?.escola_id ?? "");
  const acao = String(body?.acao ?? "status");
  let periodoId = String(body?.periodo_letivo_id ?? "");
  if (!escolaId) return json({ erro: "escola é obrigatória" }, 400);
  if (!["status", "situacao", "encerrar", "reabrir_temporariamente", "fechar_novamente"].includes(acao)) {
    return json({ erro: "ação inválida" }, 400);
  }

  // Vínculos: fonte nova perfil_usuario + perfil; reserva antiga
  // perfis_usuarios só sem vínculo novo, sem misturar as fontes.
  let perfis: { papel: string; escola_id: string | null; user_id?: string | null }[] = [];
  const { data: vinculos, error: errVinculos } = await admin
    .from("perfil_usuario")
    .select("user_id,escola_id,perfil(nivel_acesso,ativo)")
    .eq("auth_uid", user.id)
    .eq("ativo", true);
  if (errVinculos) {
    return json({ erro: `Não foi possível validar o vínculo: ${motivoErro(errVinculos)}` }, 500);
  }
  perfis = (vinculos ?? [])
    .filter((v: any) => v.perfil?.ativo !== false)
    .map((v: any) => ({
      papel: String(v.perfil?.nivel_acesso ?? "").toLowerCase(),
      escola_id: v.escola_id,
      user_id: v.user_id ?? null,
    }));
  if (!perfis.length) {
    const { data: antigos, error: errAntigos } = await admin
      .from("perfis_usuarios")
      .select("papel,escola_id")
      .eq("auth_uid", user.id)
      .eq("ativo", true);
    if (errAntigos) {
      return json({ erro: `Não foi possível validar o vínculo: ${motivoErro(errAntigos)}` }, 500);
    }
    perfis = (antigos ?? []).map((p: any) => ({
      papel: String(p.papel ?? "").toLowerCase(),
      escola_id: p.escola_id,
    }));
  }
  const autorizado = perfis.some((p) =>
    PAPEIS.includes(p.papel) &&
    (String(p.escola_id ?? "") === escolaId || (p.papel === "admin" && !p.escola_id))
  );
  if (!autorizado) {
    return json({ erro: "Usuário sem acesso autorizado ao SIREDE nesta escola." }, 403);
  }

  const papelAtual = perfis.find((p) => PAPEIS.includes(p.papel) &&
    (String(p.escola_id ?? "") === escolaId || (p.papel === "admin" && !p.escola_id)))?.papel ?? "";
  const userIds = [...new Set(perfis.map((p) => p.user_id).filter(Boolean))];
  const { data: usuariosNome } = userIds.length
    ? await admin.from("users").select("id,nome").in("id", userIds)
    : { data: [] as any[] };
  const nomeAtual = String(usuariosNome?.[0]?.nome ??
    user.user_metadata?.nome ?? user.user_metadata?.name ?? "").trim() || null;

  const [periodosRes, encerradosRes, bloqueadoRes, reaberturasRes] = await Promise.all([
    admin.from("periodos_letivos")
      .select("id,nome,ano_administrativo,data_inicial,data_final,situacao")
      .eq("escola_id", escolaId)
      .order("ano_administrativo", { ascending: false }),
    admin.from("anos_letivos_encerrados")
      .select("id,periodo_letivo_id,ano_letivo,encerrado_em")
      .eq("escola_id", escolaId)
      .order("ano_letivo", { ascending: false }),
    admin.rpc("ano_bloqueado_escola", { p_escola_id: escolaId }),
    admin.from("reaberturas_ano_letivo")
      .select("*").eq("escola_id", escolaId)
      .order("aberto_em", { ascending: false }),
  ]);
  if (periodosRes.error || encerradosRes.error || bloqueadoRes.error || reaberturasRes.error) {
    const causa = periodosRes.error ?? encerradosRes.error ?? bloqueadoRes.error ?? reaberturasRes.error;
    return json({ erro: `Não foi possível conferir o ano letivo: ${motivoErro(causa)}` }, 500);
  }
  const reaberturas = reaberturasRes.data ?? [];
  const reaberturaAbertaPorPeriodo = new Map(
    reaberturas.filter((r: any) => !r.fechado_em)
      .map((r: any) => [String(r.periodo_letivo_id), r]));
  const encerrados = (encerradosRes.data ?? []).map((e: any) => ({
    ...e,
    temporariamente_aberto: reaberturaAbertaPorPeriodo.has(String(e.periodo_letivo_id)),
  }));
  const encerradosIds = new Set(encerrados
    .filter((e: any) => !e.temporariamente_aberto)
    .map((e: any) => String(e.periodo_letivo_id)));
  // Um só ano: ano_letivo é o ano do período; encerrado mostra Encerrado.
  const periodos = (periodosRes.data ?? []).map((p: any) => ({
    ...p,
    ano_letivo: p.ano_administrativo,
    situacao: reaberturaAbertaPorPeriodo.has(String(p.id)) ? "Temporariamente aberto" : encerradosIds.has(String(p.id)) ? "Encerrado" : p.situacao,
  }));
  const situacao = {
    periodos,
    encerrados,
    ano_bloqueado: bloqueadoRes.data ?? null,
  };
  if (acao === "situacao") return json({ ok: true, ...situacao });

  if (!periodoId) {
    const aberto = periodos.find((p: any) => !encerradosIds.has(String(p.id)));
    periodoId = String((aberto ?? periodos[0])?.id ?? "");
  }
  const periodo = periodos.find((p: any) => String(p.id) === periodoId);
  if (!periodo) {
    const pendencias = [pendencia({
      id: "sem-periodo", tipo: "periodo",
      componente_curricular: "— (período)",
      pendencia: "Nenhum período letivo cadastrado nesta escola.",
      acao_label: "Cadastrar período", acao_view: "matriz-periodo",
    })];
    return json({
      ok: true,
      ...situacao,
      periodo: null,
      encerrado: false,
      encerrado_em: null,
      pode_encerrar: false,
      pendencias,
      resumo: {
        turmas: 0, turmas_fechadas: 0, alunos: 0, alunos_encerrados: 0,
        divisoes: 0, fechamentos_total: 0, fechamentos_fechados: 0,
        fechamentos_abertos: 0, pendencias_total: pendencias.length,
      },
    });
  }

  const registroEncerrado = encerrados.find(
    (e: any) => String(e.periodo_letivo_id) === periodoId);
  let reaberturaAtual = reaberturaAbertaPorPeriodo.get(periodoId) ?? null;
  const historicoReaberturas = reaberturas
    .filter((r: any) => String(r.periodo_letivo_id) === periodoId);

  if (acao === "reabrir_temporariamente") {
    const justificativa = String(body?.justificativa ?? "").trim();
    if (!registroEncerrado) return json({ erro: "Este ano letivo não está encerrado." }, 409);
    if (reaberturaAtual) return json({ erro: "Este ano já está temporariamente aberto." }, 409);
    if (justificativa.length < 3) {
      return json({ erro: "Informe a justificativa para reabrir temporariamente." }, 400);
    }
    const { data: nova, error } = await admin.from("reaberturas_ano_letivo")
      .insert({
        escola_id: escolaId,
        periodo_letivo_id: periodoId,
        ano_letivo: periodo.ano_administrativo,
        encerramento_id: registroEncerrado.id,
        justificativa,
        aberto_por_auth_uid: user.id,
        aberto_por_nome: nomeAtual,
        aberto_por_papel: papelAtual,
      }).select("*").single();
    if (error) return json({ erro: `Não foi possível reabrir: ${motivoErro(error)}` }, 409);
    const { error: erroSituacao } = await admin.from("periodos_letivos")
      .update({ situacao: "Temporariamente aberto" })
      .eq("id", periodoId).eq("escola_id", escolaId);
    if (erroSituacao) {
      await admin.from("reaberturas_ano_letivo").delete().eq("id", nova.id);
      return json({ erro: `Não foi possível reabrir: ${motivoErro(erroSituacao)}` }, 409);
    }
    reaberturaAtual = nova;
    historicoReaberturas.unshift(nova);
    periodo.situacao = "Temporariamente aberto";
    registroEncerrado.temporariamente_aberto = true;
  }
  let conferencia;
  try {
    conferencia = await conferirPendencias(admin, escolaId, periodo);
  } catch (e) {
    // Erro exato e período real junto: a tela mostra o período da escola
    // e o motivo, em vez de "Nenhum período cadastrado" escondendo tudo.
    return json({
      erro: `Não foi possível conferir as pendências: ${motivoErro(e)}`,
      ...situacao,
      periodo: {
        id: periodo.id, nome: periodo.nome, ano: periodo.ano_administrativo,
        ano_letivo: periodo.ano_administrativo,
        data_inicial: periodo.data_inicial, data_final: periodo.data_final,
        situacao: periodo.situacao,
      },
    }, 500);
  }
  const encerrado = !!registroEncerrado && !reaberturaAtual;
  const pendencias = encerrado ? [] : conferencia.pendencias;
  const podeEncerrar = !registroEncerrado && pendencias.length === 0;
  const podeFecharNovamente = !!reaberturaAtual &&
    (String(reaberturaAtual.aberto_por_auth_uid) === user.id ||
     ["admin", "diretor"].includes(papelAtual));
  const status = {
    periodo: {
      id: periodo.id, nome: periodo.nome, ano: periodo.ano_administrativo,
      ano_letivo: periodo.ano_administrativo,
      data_inicial: periodo.data_inicial, data_final: periodo.data_final,
      situacao: periodo.situacao,
    },
    encerrado,
    encerrado_em: registroEncerrado?.encerrado_em ?? null,
    temporariamente_aberto: !!reaberturaAtual,
    reabertura_atual: reaberturaAtual,
    historico_reaberturas: historicoReaberturas,
    pode_fechar_novamente: podeFecharNovamente,
    pode_encerrar: podeEncerrar,
    pendencias,
    resumo: { ...conferencia.resumo, pendencias_total: pendencias.length },
  };

  if (acao === "fechar_novamente") {
    if (!reaberturaAtual) return json({ erro: "Este ano não está temporariamente aberto." }, 409);
    if (!podeFecharNovamente) {
      return json({ erro: "Só quem reabriu, admin ou diretor pode fechar novamente." }, 403);
    }
    if (pendencias.length) {
      return json({
        erro: mensagemPendencias(pendencias, "fechar novamente"),
        pendencias, resumo: status.resumo,
      }, 409);
    }
    const fechadoEm = new Date().toISOString();
    const { data: fechada, error } = await admin.from("reaberturas_ano_letivo")
      .update({
        fechado_por_auth_uid: user.id,
        fechado_por_nome: nomeAtual,
        fechado_por_papel: papelAtual,
        fechado_em: fechadoEm,
      }).eq("id", reaberturaAtual.id).is("fechado_em", null)
      .select("*").single();
    if (error) return json({ erro: `Não foi possível fechar novamente: ${motivoErro(error)}` }, 409);
    const { error: erroSituacao } = await admin.from("periodos_letivos")
      .update({ situacao: "Encerrado" })
      .eq("id", periodoId).eq("escola_id", escolaId);
    if (erroSituacao) return json({ erro: `Não foi possível fechar novamente: ${motivoErro(erroSituacao)}` }, 409);
    const historico = historicoReaberturas.map((r: any) =>
      r.id === fechada.id ? fechada : r);
    return json({
      ok: true, ...situacao, ...status,
      periodo: { ...status.periodo, situacao: "Encerrado" },
      encerrado: true,
      temporariamente_aberto: false,
      reabertura_atual: null,
      historico_reaberturas: historico,
      pode_fechar_novamente: false,
      pode_encerrar: false,
      pendencias: [],
      resumo: { ...status.resumo, pendencias_total: 0 },
    });
  }

  if (acao === "encerrar") {
    if (encerrado) {
      return json({ ok: true, ...situacao, ...status, ja_encerrado: true, divisoes_fechadas_agora: 0 });
    }
    // Trava no servidor: pendência aberta bloqueia, inclusive divisão
    // aberta. Nada é fechado automaticamente para zerar pendência.
    if (!podeEncerrar) {
      return json({
        erro: mensagemPendencias(pendencias, "encerrar"),
        pendencias,
        resumo: status.resumo,
      }, 409);
    }
    const { data, error } = await admin.rpc("encerrar_ano_letivo_escola", {
      p_escola_id: escolaId,
      p_periodo_id: periodoId,
      p_usuario_id: user.id,
    });
    if (error) {
      // A recusa do banco já vem detalhada (qual, quantas e onde
      // resolver): mostrar ela, nunca trocar pela genérica.
      const mensagem = /pendência/i.test(error.message)
        ? motivoErro(error)
        : `Não foi possível encerrar o ano letivo: ${motivoErro(error)}`;
      return json({ erro: mensagem }, 409);
    }
    const { data: bloqueado } = await admin.rpc("ano_bloqueado_escola", {
      p_escola_id: escolaId,
    });
    // Resposta final com a conferência item a item, não com o resumo
    // agregado antigo do banco.
    return json({
      ok: true, ...situacao, ano_bloqueado: bloqueado ?? null,
      ...status,
      periodo: { ...status.periodo, situacao: "Encerrado" },
      encerrado: true,
      encerrado_em: data?.encerrado_em ?? new Date().toISOString(),
      pode_encerrar: false,
      pendencias: [],
      resumo: { ...status.resumo, pendencias_total: 0 },
      ja_encerrado: data?.ja_encerrado ?? false,
      divisoes_fechadas_agora: data?.divisoes_fechadas_agora ?? 0,
    });
  }

  return json({ ok: true, ...situacao, ...status });
});
