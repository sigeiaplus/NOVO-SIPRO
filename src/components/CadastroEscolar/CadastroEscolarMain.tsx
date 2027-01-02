import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarClock, CheckCircle2, ClipboardList, Copy, Eye, FileDown, Link2,
  Play, RefreshCw, RotateCcw, Search, UserCheck, X, XCircle,
} from 'lucide-react';
import { School } from '../../types/student';
import {
  SITUACOES_CADASTRO,
  analisarSolicitacao, dataParaExibir, desativarLinkCadastro, efetivarRenovacao,
  formatarEndereco, gerarLinkCadastro, listarSolicitacoes, mascaraCpf,
  mascaraTelefone, previaRenovacao, salvarPrazoCadastro, statusLinkCadastro,
  type DecisaoAnalise, type ItemPreviaRenovacao, type PrazoCadastro,
  type SolicitacaoCadastro,
} from '../../lib/cadastroEscolarApi';
import { fetchAnosLetivos } from '../../lib/anoLetivoApi';
import { confirmarAcao, iniciarProcessando } from '../../lib/toastGlobal';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';
import { baixarFormularioCadastro } from '../../lib/formularioCadastroPdf';

/**
 * Cadastro Escolar (Alunos: link público e análise das solicitações)
 * e Renovação (Programa Curricular: origem → destino, prévia,
 * selecionar e efetivar), sem abas duplicadas entre as duas telas.
 * Solicitação aprovada vira matrícula Pendente pré-enturmada;
 * renovação idem no ano de destino.
 */

interface Props {
  activeSchool: School;
  anoLetivo?: number;
  onShowToast: (msg: string, tipo?: 'success' | 'warning' | 'info') => void;
  abaInicial?: 'cadastro' | 'renovacao';
}

const dataBr = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('pt-BR');
};

const seloSituacao = (situacao: string) => {
  const cores: Record<string, string> = {
    Pendente: 'bg-amber-100 text-amber-800',
    'Em análise': 'bg-violet-100 text-violet-800',
    Aprovada: 'bg-green-100 text-green-800',
    Rejeitada: 'bg-red-100 text-red-800',
    'Correção solicitada': 'bg-sky-100 text-sky-800',
    'Comparecer presencialmente': 'bg-orange-100 text-orange-800',
  };
  return (
    <span className={`rounded-md px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${cores[situacao] ?? 'bg-slate-100 text-slate-600'}`}>
      {situacao}
    </span>
  );
};

export const CadastroEscolarMain: React.FC<Props> = ({ activeSchool, anoLetivo, onShowToast, abaInicial = 'cadastro' }) => {
  const aba = abaInicial;
  const ano = anoLetivo ?? new Date().getFullYear();

  // Cadastro Escolar
  const [linkAtivo, setLinkAtivo] = useState<boolean | null>(null);
  const [linkGerado, setLinkGerado] = useState('');
  const [solicitacoes, setSolicitacoes] = useState<SolicitacaoCadastro[]>([]);
  const [filtroSituacao, setFiltroSituacao] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [detalhe, setDetalhe] = useState<SolicitacaoCadastro | null>(null);
  const [motivo, setMotivo] = useState('');
  const [busca, setBusca] = useState('');
  // Prazo do Cadastro Escolar (início/fim), salvo por escola/ano.
  const [prazoInicio, setPrazoInicio] = useState('');
  const [prazoFim, setPrazoFim] = useState('');
  const [prazoSalvo, setPrazoSalvo] = useState<PrazoCadastro | null>(null);

  const carregarCadastro = useCallback(async () => {
    setCarregando(true);
    const [status, lista] = await Promise.all([
      statusLinkCadastro(activeSchool.id, ano),
      listarSolicitacoes(activeSchool.id, ano, filtroSituacao),
    ]);
    setCarregando(false);
    if (status.data) {
      setLinkAtivo(Boolean(status.data.ativo));
      setPrazoSalvo({
        prazoInicio: status.data.prazoInicio ?? null,
        prazoFim: status.data.prazoFim ?? null,
        prazoSituacao: status.data.prazoSituacao ?? 'sem-prazo',
        prazoMensagem: status.data.prazoMensagem ?? '',
      });
      setPrazoInicio(status.data.prazoInicio ?? '');
      setPrazoFim(status.data.prazoFim ?? '');
    }
    if (lista.error) onShowToast(lista.error, 'warning');
    else setSolicitacoes(lista.data?.solicitacoes ?? []);
  }, [activeSchool.id, ano, filtroSituacao, onShowToast]);

  useEffect(() => { if (aba === 'cadastro') void carregarCadastro(); }, [aba, carregarCadastro]);

  const gerarLink = async () => {
    const resposta = await confirmarAcao({
      mensagem: linkAtivo
        ? 'Gerar um link novo desativa o link atual do Cadastro Escolar. Continuar?'
        : 'Gerar o link público do Cadastro Escolar deste ano letivo?',
      rotuloConfirmar: 'Gerar link',
    });
    if (!resposta.confirmado) return;
    iniciarProcessando();
    const { data, error } = await gerarLinkCadastro(activeSchool.id, ano);
    if (error || !data) { onShowToast(error || 'Não foi possível gerar o link.', 'warning'); return; }
    setLinkGerado(`${window.location.origin}/cadastro-escolar?token=${data.token}`);
    setLinkAtivo(true);
    onShowToast('Link do Cadastro Escolar gerado. Copie e compartilhe com os responsáveis.', 'success');
  };

  const desativarLink = async () => {
    const resposta = await confirmarAcao({
      mensagem: 'Desativar o link público do Cadastro Escolar? Responsáveis não conseguem mais enviar.',
      variante: 'vermelho',
      rotuloConfirmar: 'Desativar link',
    });
    if (!resposta.confirmado) return;
    iniciarProcessando();
    const { error } = await desativarLinkCadastro(activeSchool.id, ano);
    if (error) { onShowToast(error, 'warning'); return; }
    setLinkAtivo(false);
    setLinkGerado('');
    onShowToast('Link desativado.', 'success');
  };

  const prazoTexto = prazoSalvo?.prazoInicio && prazoSalvo?.prazoFim
    ? `Prazo: ${dataParaExibir(prazoSalvo.prazoInicio)} a ${dataParaExibir(prazoSalvo.prazoFim)}`
    : '';
  const prazoAlterado = prazoInicio !== (prazoSalvo?.prazoInicio ?? '')
    || prazoFim !== (prazoSalvo?.prazoFim ?? '');

  const salvarPrazo = async (remover = false) => {
    const inicio = remover ? '' : prazoInicio;
    const fim = remover ? '' : prazoFim;
    if (Boolean(inicio) !== Boolean(fim)) {
      onShowToast(inicio
        ? 'Falta preencher: data final do prazo.'
        : 'Falta preencher: data inicial do prazo.', 'warning');
      return;
    }
    if (inicio && fim && fim < inicio) {
      onShowToast('A data final do prazo é anterior à data inicial. Confira as duas datas.', 'warning');
      return;
    }
    const resposta = await confirmarAcao({
      mensagem: remover
        ? 'Remover o prazo? Sem prazo configurado, o link público não aceita solicitação.'
        : `Salvar o prazo do Cadastro Escolar de ${dataParaExibir(inicio)} a ${dataParaExibir(fim)}? O link público só aceita solicitação dentro desse prazo.`,
      variante: remover ? 'vermelho' : undefined,
      rotuloConfirmar: remover ? 'Remover prazo' : 'Salvar prazo',
    });
    if (!resposta.confirmado) return;
    iniciarProcessando();
    const { data, error } = await salvarPrazoCadastro(
      activeSchool.id, ano, inicio || null, fim || null);
    if (error || !data) { onShowToast(error || 'Não foi possível salvar o prazo.', 'warning'); return; }
    setPrazoSalvo(data as PrazoCadastro);
    setPrazoInicio(data.prazoInicio ?? '');
    setPrazoFim(data.prazoFim ?? '');
    onShowToast(remover
      ? 'Prazo removido. O link público não aceita solicitação até configurar um novo prazo.'
      : 'Prazo salvo. O link público só aceita solicitação dentro do prazo.', 'success');
  };

  const baixarFormularioBranco = () => baixarFormularioCadastro({
    escolaNome: activeSchool.name, anoLetivo: ano, prazoTexto,
  });

  const copiar = async (texto: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      onShowToast('Link copiado.', 'success');
    } catch {
      onShowToast('Não foi possível copiar automaticamente. Selecione o link e copie.', 'warning');
    }
  };

  const analisar = async (decisao: DecisaoAnalise) => {
    if (!detalhe) return;
    if (['rejeitar', 'correcao', 'comparecer'].includes(decisao) && motivo.trim().length < 3) {
      onShowToast(
        decisao === 'comparecer'
          ? 'Informe o motivo para o responsável comparecer presencialmente.'
          : 'Informe o motivo da rejeição/correção.',
        'warning',
      );
      return;
    }
    const rotulos: Record<DecisaoAnalise, string> = {
      'iniciar-analise': 'Iniciar análise',
      aprovar: 'Aprovar',
      rejeitar: 'Rejeitar',
      correcao: 'Solicitar correção',
      comparecer: 'Comparecer presencialmente',
    };
    const resposta = await confirmarAcao({
      mensagem: decisao === 'aprovar'
        ? `Aprovar ${detalhe.dados.nomeCompleto}? Cria/reaproveita o estudante e a matrícula nasce Pendente, pré-enturmada em ${detalhe.dados.etapaEnsino}, ativa no início do ano letivo.`
        : decisao === 'iniciar-analise'
          ? `Iniciar a análise da solicitação de ${detalhe.dados.nomeCompleto}? A situação muda para Em análise.`
          : decisao === 'comparecer'
            ? `Pedir para o responsável de ${detalhe.dados.nomeCompleto} comparecer presencialmente? O motivo fica no comprovante dele.`
            : `${rotulos[decisao]} a solicitação de ${detalhe.dados.nomeCompleto}?`,
      variante: decisao === 'rejeitar' ? 'vermelho' : undefined,
      rotuloConfirmar: rotulos[decisao],
    });
    if (!resposta.confirmado) return;
    iniciarProcessando();
    const { error } = await analisarSolicitacao(activeSchool.id, detalhe.id, decisao, motivo.trim());
    if (error) { onShowToast(error, 'warning'); return; }
    onShowToast(
      decisao === 'aprovar'
        ? 'Aprovado: matrícula Pendente criada, ativa no início do ano letivo.'
        : decisao === 'iniciar-analise'
          ? 'Análise iniciada: situação Em análise.'
          : decisao === 'comparecer'
            ? 'Registrado: responsável deve comparecer presencialmente.'
            : 'Análise registrada.',
      'success',
    );
    setDetalhe(null);
    setMotivo('');
    void carregarCadastro();
  };

  // Renovação
  const [anos, setAnos] = useState<number[]>([]);
  const [anoOrigem, setAnoOrigem] = useState(0);
  const [anoDestino, setAnoDestino] = useState(0);
  const [previa, setPrevia] = useState<ItemPreviaRenovacao[] | null>(null);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [resumo, setResumo] = useState<any>(null);
  const [carregandoPrevia, setCarregandoPrevia] = useState(false);

  useEffect(() => {
    fetchAnosLetivos(activeSchool.id).then((res) => {
      const lista = [...new Set(res.periodos.map((p) => Number(p.ano_letivo ?? p.ano_administrativo)))]
        .filter(Boolean).sort((a, b) => b - a);
      setAnos(lista);
      setAnoOrigem((atual) => atual || lista[1] || lista[0] || 0);
      setAnoDestino((atual) => atual || lista[0] || 0);
    }).catch(() => {});
  }, [activeSchool.id]);

  const elegiveis = useMemo(() => (previa ?? []).filter((i) => i.elegivel), [previa]);
  const selecionadosElegiveis = elegiveis.filter((i) => selecionados.has(i.alunoId));

  const carregarPrevia = async () => {
    if (!anoOrigem || !anoDestino || anoDestino <= anoOrigem) {
      onShowToast('Selecione ano de origem e ano de destino posterior.', 'warning');
      return;
    }
    setCarregandoPrevia(true);
    setResumo(null);
    const { data, error } = await previaRenovacao(activeSchool.id, anoOrigem, anoDestino);
    setCarregandoPrevia(false);
    if (error || !data) { onShowToast(error || 'Não foi possível montar a prévia.', 'warning'); return; }
    const lista: ItemPreviaRenovacao[] = data.previa ?? [];
    setPrevia(lista);
    setSelecionados(new Set(lista.filter((i) => i.elegivel).map((i) => i.alunoId)));
  };

  const efetivar = async () => {
    if (!selecionadosElegiveis.length) return;
    const resposta = await confirmarAcao({
      mensagem: `Renovar ${selecionadosElegiveis.length} estudante(s) de ${anoOrigem} para ${anoDestino}? Aprovados pré-enturmados na etapa seguinte, reprovados na mesma etapa, matrícula Pendente ativa no início do ano letivo.`,
      rotuloConfirmar: 'Efetivar renovação',
    });
    if (!resposta.confirmado) return;
    iniciarProcessando();
    const { data, error } = await efetivarRenovacao(
      activeSchool.id, anoOrigem, anoDestino,
      selecionadosElegiveis.map((i) => i.alunoId),
    );
    if (error || !data) { onShowToast(error || 'Não foi possível renovar.', 'warning'); return; }
    setResumo(data.resumo);
    onShowToast(`Renovação concluída: ${data.resumo.renovados} renovado(s).`, 'success');
    void carregarPrevia();
  };

  const linhaDado = (rotulo: string, valor?: string | boolean | null) => (
    <div className="flex flex-wrap gap-x-2 text-sm">
      <span className="font-black text-slate-500">{rotulo}:</span>
      <span className="font-semibold text-slate-800">
        {valor === true ? 'Sim' : valor === false ? 'Não' : valor || '—'}
      </span>
    </div>
  );

  return (
    <div className="space-y-5 pb-12">
      {aba === 'cadastro' && (
        <div className="space-y-5">
          <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="flex items-center gap-2 text-base font-black text-slate-900">
              <Link2 className="h-5 w-5 text-[#12A437]" />
              Link público · Ano letivo {ano}
            </h2>
            <p className="text-sm font-semibold text-slate-600">
              Compartilhe com os responsáveis. O envio cria uma solicitação para
              análise; não efetiva a matrícula.
              {linkAtivo === true && ' Link atual: ativo.'}
              {linkAtivo === false && ' Nenhum link ativo.'}
            </p>
            {linkGerado && (
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  readOnly
                  value={linkGerado}
                  data-preserve-case
                  className="min-h-11 flex-1 rounded-xl border border-slate-300 bg-[#eef4fb] px-3.5 py-2.5 text-xs font-bold text-slate-800"
                />
                <button
                  type="button"
                  onClick={() => void copiar(linkGerado)}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#12A437] px-4 py-2.5 text-sm font-extrabold text-white cursor-pointer"
                >
                  <Copy className="h-4 w-4" /> Copiar link
                </button>
              </div>
            )}
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-[#f7fafd] p-4">
              <p className="flex flex-wrap items-center gap-2 text-sm font-black text-slate-900">
                <CalendarClock className="h-5 w-5 text-[#12A437]" />
                Prazo do Cadastro Escolar
                {prazoSalvo && (
                  <span className={`rounded-md px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${
                    prazoSalvo.prazoSituacao === 'aberto'
                      ? 'bg-green-100 text-green-800'
                      : prazoSalvo.prazoSituacao === 'antes'
                        ? 'bg-sky-100 text-sky-800'
                        : prazoSalvo.prazoSituacao === 'encerrado'
                          ? 'bg-red-100 text-red-800'
                          : 'bg-amber-100 text-amber-800'
                  }`}>
                    {prazoSalvo.prazoSituacao === 'aberto' ? 'Aberto'
                      : prazoSalvo.prazoSituacao === 'antes' ? 'Ainda não abriu'
                        : prazoSalvo.prazoSituacao === 'encerrado' ? 'Prazo encerrado'
                          : 'Sem prazo configurado'}
                  </span>
                )}
              </p>
              <p className="text-sm font-semibold text-slate-600">
                {prazoSalvo?.prazoSituacao === 'sem-prazo'
                  ? 'Falta configurar o prazo: sem prazo, o link público mostra o aviso e não aceita solicitação. Informe a data inicial e a data final e salve.'
                  : prazoSalvo?.prazoMensagem}
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-xs font-black uppercase tracking-wider text-slate-500">Data inicial *</span>
                  <input
                    type="date"
                    value={prazoInicio}
                    onChange={(e) => setPrazoInicio(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-bold text-slate-900 outline-none focus:border-[#0C326F]"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-black uppercase tracking-wider text-slate-500">Data final *</span>
                  <input
                    type="date"
                    value={prazoFim}
                    onChange={(e) => setPrazoFim(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-bold text-slate-900 outline-none focus:border-[#0C326F]"
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!prazoAlterado || !prazoInicio || !prazoFim}
                  onClick={() => void salvarPrazo()}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#12A437] px-4 py-2.5 text-sm font-extrabold text-white cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <CalendarClock className="h-4 w-4" /> Salvar prazo
                </button>
                {prazoSalvo?.prazoInicio && (
                  <button
                    type="button"
                    onClick={() => void salvarPrazo(true)}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-red-300 bg-white px-4 py-2.5 text-sm font-extrabold text-red-700 cursor-pointer"
                  >
                    <XCircle className="h-4 w-4" /> Remover prazo
                  </button>
                )}
                <button
                  type="button"
                  onClick={baixarFormularioBranco}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#0C326F] bg-white px-4 py-2.5 text-sm font-extrabold text-[#0C326F] cursor-pointer"
                >
                  <FileDown className="h-4 w-4" /> Formulário em branco para imprimir (PDF)
                </button>
              </div>
              <p className="text-xs font-semibold text-slate-500">
                Formulário em PDF com os mesmos campos da criação, para
                imprimir e preencher à mão. No detalhe de uma solicitação
                dá para baixar o mesmo formulário já preenchido.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void gerarLink()}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#0C326F] px-4 py-2.5 text-sm font-extrabold text-white cursor-pointer hover:bg-[#12A437]"
              >
                <Link2 className="h-4 w-4" />
                {linkAtivo ? 'Gerar novo link' : 'Gerar link'}
              </button>
              {linkAtivo && (
                <button
                  type="button"
                  onClick={() => void desativarLink()}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-red-300 bg-white px-4 py-2.5 text-sm font-extrabold text-red-700 cursor-pointer"
                >
                  <XCircle className="h-4 w-4" /> Desativar link
                </button>
              )}
            </div>
            {linkAtivo && !linkGerado && (
              <p className="text-xs font-semibold text-slate-500">
                Por segurança o endereço do link só aparece ao gerar. Para
                compartilhar de novo, gere um novo link.
              </p>
            )}
          </section>

          <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="flex flex-1 items-center gap-2 text-base font-black text-slate-900">
                <ClipboardList className="h-5 w-5 text-[#12A437]" />
                Solicitações ({solicitacoes.length})
              </h2>
              <div className="relative min-w-52 flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Buscar por nome ou protocolo"
                  aria-label="Buscar solicitação por nome ou protocolo"
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white py-2 pl-10 pr-3 text-sm font-bold text-slate-800 outline-none focus:border-[#0C326F]"
                />
              </div>
              <select
                value={filtroSituacao}
                onChange={(e) => setFiltroSituacao(e.target.value)}
                className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-800"
                aria-label="Filtrar por situação"
              >
                <option value="">Todas as situações</option>
                {SITUACOES_CADASTRO.map((situacao) => (
                  <option key={situacao} value={situacao}>{situacao}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void carregarCadastro()}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-extrabold text-slate-700 cursor-pointer"
              >
                <RefreshCw className="h-4 w-4" /> Atualizar
              </button>
            </div>
            {carregando ? (
              <CarregandoPadrao tela="Cadastro Escolar" className="border-0 bg-transparent" />
            ) : solicitacoes.length === 0 ? (
              <p className="text-sm font-semibold text-slate-500">
                Nenhuma solicitação neste ano letivo.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {solicitacoes
                  .filter((s) => {
                    const termo = busca.trim().toLocaleLowerCase('pt-BR');
                    return !termo
                      || s.dados.nomeCompleto.toLocaleLowerCase('pt-BR').includes(termo)
                      || (s.protocolo ?? '').toLocaleLowerCase('pt-BR').includes(termo);
                  })
                  .map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-2 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-black text-slate-900">{s.dados.nomeCompleto}</p>
                      <p className="text-xs font-semibold text-slate-500">
                        {s.dados.etapaAgregada} · {s.dados.etapaEnsino} · {s.dados.turno} ·
                        enviado em {dataBr(s.criadoEm)}
                        {s.protocolo ? ` · Protocolo ${s.protocolo}` : ''}
                        {s.responsavelEmail ? ` · ${s.responsavelEmail}` : ''}
                      </p>
                    </div>
                    {seloSituacao(s.situacao)}
                    <button
                      type="button"
                      onClick={() => { setDetalhe(s); setMotivo(''); }}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-extrabold text-[#0C326F] cursor-pointer"
                    >
                      <Eye className="h-4 w-4" /> Analisar
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {aba === 'renovacao' && (
        <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="flex items-center gap-2 text-base font-black text-slate-900">
            <RotateCcw className="h-5 w-5 text-[#12A437]" />
            Renovação de matrículas
          </h2>
          <p className="text-sm font-semibold text-slate-600">
            Aprovados ficam pré-enturmados na etapa seguinte e reprovados na
            mesma etapa, com matrícula Pendente ativa no início do ano letivo
            de destino. Transferido, cancelado, abandono, falecido e
            concluinte ficam fora.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-xs font-black uppercase tracking-wider text-slate-500">Ano de origem</span>
              <select value={anoOrigem} onChange={(e) => { setAnoOrigem(Number(e.target.value)); setPrevia(null); }} className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold">
                {anos.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-black uppercase tracking-wider text-slate-500">Ano de destino</span>
              <select value={anoDestino} onChange={(e) => { setAnoDestino(Number(e.target.value)); setPrevia(null); }} className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold">
                {anos.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </label>
            <div className="flex items-end">
              <button
                type="button"
                onClick={() => void carregarPrevia()}
                disabled={carregandoPrevia}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0C326F] px-4 py-2.5 text-sm font-extrabold text-white cursor-pointer hover:bg-[#12A437] disabled:opacity-50"
              >
                <Eye className="h-4 w-4" />
                {carregandoPrevia ? 'Montando prévia…' : 'Ver prévia'}
              </button>
            </div>
          </div>

          {resumo && (
            <div className="space-y-1 rounded-2xl border border-green-200 bg-green-50 p-4 text-sm font-semibold text-slate-700">
              <p className="flex items-center gap-2 font-black text-slate-900">
                <CheckCircle2 className="h-5 w-5 text-[#12A437]" /> Resumo da renovação
              </p>
              <p>Selecionados: {resumo.selecionados} · Renovados: {resumo.renovados} · Não renovados: {resumo.naoRenovados}</p>
              {(resumo.detalhesNaoRenovados ?? []).map((n: any, i: number) => (
                <p key={i} className="text-xs">{n.alunoNome}: {n.motivo}</p>
              ))}
            </div>
          )}

          {previa && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-700">
                <span className="flex-1">
                  {previa.length} estudante(s) · {elegiveis.length} podem renovar ·{' '}
                  {selecionadosElegiveis.length} selecionado(s)
                </span>
                <button
                  type="button"
                  onClick={() => setSelecionados(new Set(elegiveis.map((i) => i.alunoId)))}
                  className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-extrabold text-[#0C326F] cursor-pointer"
                >
                  Selecionar todos
                </button>
                <button
                  type="button"
                  onClick={() => setSelecionados(new Set())}
                  className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-extrabold text-slate-700 cursor-pointer"
                >
                  Limpar seleção
                </button>
              </div>
              <div className="sirede-lista-cards max-h-[55vh] overflow-auto pr-1">
                {previa.map((item) => (
                  <article key={item.matriculaOrigemId} className={`sirede-item-lista-card ${selecionados.has(item.alunoId) ? 'sirede-item-lista-card-selecionado' : ''} ${item.elegivel ? '' : 'opacity-60'}`}>
                    <label className="sirede-item-lista-selecao" aria-label={`Renovar ${item.alunoNome}`}>
                      <input
                        type="checkbox"
                        disabled={!item.elegivel}
                        checked={selecionados.has(item.alunoId)}
                        onChange={(e) => {
                          const novo = new Set(selecionados);
                          if (e.target.checked) novo.add(item.alunoId);
                          else novo.delete(item.alunoId);
                          setSelecionados(novo);
                        }}
                      />
                    </label>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="sirede-item-lista-titulo">{item.alunoNome}</span>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-sky-100 text-sky-900 border border-sky-200">
                          {item.resultado || item.situacaoOrigem}
                        </span>
                      </div>
                      <div className="sirede-item-lista-detalhes">
                        <span>Etapa {anoOrigem} <strong>{item.etapaEnsinoOrigem || '—'}{item.turno ? ` · ${item.turno}` : ''}</strong></span>
                        <span>Pré-enturmação {anoDestino} <strong>{item.elegivel ? `${item.etapaEnsinoDestino}${item.turno ? ` · ${item.turno}` : ''}` : '—'}</strong></span>
                        {!item.elegivel && item.motivo && <span>{item.motivo}</span>}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
              <button
                type="button"
                disabled={!selecionadosElegiveis.length}
                onClick={() => void efetivar()}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#12A437] px-4 py-3 text-sm font-extrabold text-white cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
              >
                <RotateCcw className="h-5 w-5" />
                Efetivar renovação ({selecionadosElegiveis.length})
              </button>
            </div>
          )}
        </section>
      )}

      {detalhe && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3">
          <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-3xl bg-white shadow-xl">
            <div className="flex items-center gap-2 border-b border-slate-100 p-5">
              <h3 className="flex-1 text-base font-black text-slate-900">
                {detalhe.dados.nomeCompleto}
              </h3>
              {seloSituacao(detalhe.situacao)}
              <button
                type="button"
                onClick={() => baixarFormularioCadastro({
                  escolaNome: activeSchool.name,
                  anoLetivo: detalhe.anoLetivo,
                  prazoTexto,
                  dados: detalhe.dados,
                  protocolo: detalhe.protocolo,
                  responsavelEmail: detalhe.responsavelEmail,
                })}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#0C326F] bg-white px-3 py-2 text-xs font-extrabold text-[#0C326F] cursor-pointer"
              >
                <FileDown className="h-4 w-4" /> Formulário preenchido (PDF)
              </button>
              <button
                type="button"
                onClick={() => setDetalhe(null)}
                aria-label="Fechar"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              <div className="space-y-1.5">
                {linhaDado('Protocolo', detalhe.protocolo)}
                {linhaDado('E-mail do responsável', detalhe.responsavelEmail)}
                {linhaDado('Nascimento', dataParaExibir(detalhe.dados.dataNascimento))}
                {linhaDado('CPF', detalhe.dados.cpf ? mascaraCpf(detalhe.dados.cpf) : '')}
                {linhaDado('Etapa agregada', detalhe.dados.etapaAgregada)}
                {linhaDado('Etapa de ensino', detalhe.dados.etapaEnsino)}
                {linhaDado('Turno', detalhe.dados.turno)}
                {linhaDado('Endereço', formatarEndereco(
                  detalhe.dados.enderecoEstruturado, detalhe.dados.endereco))}
                {linhaDado('Escola anterior', detalhe.dados.escolaAnterior)}
                {linhaDado('Deficiência/necessidade', detalhe.dados.possuiDeficiencia
                  ? detalhe.dados.deficienciaDetalhe : 'Não')}
                {linhaDado('Irmão que estuda', detalhe.dados.possuiIrmaoEstuda && detalhe.dados.irmao
                  ? `${detalhe.dados.irmao.escola} · ${detalhe.dados.irmao.serieAtual} · nasc. ${dataBr(detalhe.dados.irmao.dataNascimento)} · CPF ${detalhe.dados.irmao.cpf}${detalhe.dados.irmao.necessidade ? ` · ${detalhe.dados.irmao.necessidade}` : ''}`
                  : 'Não')}
                {linhaDado('Observação', detalhe.dados.observacao)}
              </div>
              {[detalhe.dados.filiacao1, detalhe.dados.filiacao2].map((f, i) => f && (
                <div key={i} className="space-y-1.5 rounded-2xl border border-slate-200 p-4">
                  <p className="text-sm font-black text-slate-900">Filiação {i + 1}</p>
                  {linhaDado('Nome', f.nome)}
                  {linhaDado('CPF', f.cpf ? mascaraCpf(f.cpf) : '')}
                  {linhaDado('Nascimento', dataParaExibir(f.dataNascimento))}
                  {linhaDado('Parentesco', f.parentesco)}
                  {linhaDado('Telefone', f.telefone ? mascaraTelefone(f.telefone) : '')}
                  {linhaDado('Mesmo endereço do estudante', f.mesmoEndereco)}
                  {!f.mesmoEndereco && linhaDado('Endereço', formatarEndereco(
                    f.enderecoEstruturado, f.endereco))}
                </div>
              ))}
              {detalhe.motivoAnalise && linhaDado('Motivo da análise', detalhe.motivoAnalise)}
              {detalhe.historico.length > 0 && (
                <div className="space-y-1.5 rounded-2xl border border-slate-200 p-4">
                  <p className="text-sm font-black text-slate-900">Histórico</p>
                  {detalhe.historico.map((h: any, i: number) => (
                    <p key={i} className="text-xs font-semibold text-slate-600">
                      {h.em ? new Date(h.em).toLocaleString('pt-BR') : ''}
                      {' · '}{h.situacao || h.acao}
                      {h.autor ? ` · ${h.autor}` : ''}
                      {h.motivo ? ` · Motivo: ${h.motivo}` : ''}
                    </p>
                  ))}
                </div>
              )}
              {detalhe.situacao !== 'Aprovada' && (
                <label className="block">
                  <span className="mb-1 block text-xs font-black uppercase tracking-wider text-slate-500">
                    Motivo (obrigatório para rejeitar, correção e comparecer)
                  </span>
                  <textarea
                    rows={2}
                    value={motivo}
                    onChange={(e) => setMotivo(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-[#0C326F]"
                  />
                </label>
              )}
            </div>
            {detalhe.situacao !== 'Aprovada' && (
              <div className="flex flex-wrap gap-2 border-t border-slate-100 p-5">
                {detalhe.situacao !== 'Em análise' && (
                  <button
                    type="button"
                    onClick={() => void analisar('iniciar-analise')}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#0C326F] px-4 py-2.5 text-sm font-extrabold text-white cursor-pointer"
                  >
                    <Play className="h-4 w-4" /> Iniciar análise
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void analisar('aprovar')}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#12A437] px-4 py-2.5 text-sm font-extrabold text-white cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" /> Aprovar
                </button>
                <button
                  type="button"
                  onClick={() => void analisar('correcao')}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-sky-300 bg-white px-4 py-2.5 text-sm font-extrabold text-sky-800 cursor-pointer"
                >
                  Solicitar correção
                </button>
                <button
                  type="button"
                  onClick={() => void analisar('comparecer')}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-orange-300 bg-white px-4 py-2.5 text-sm font-extrabold text-orange-800 cursor-pointer"
                >
                  <UserCheck className="h-4 w-4" /> Comparecer presencialmente
                </button>
                <button
                  type="button"
                  onClick={() => void analisar('rejeitar')}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-red-300 bg-white px-4 py-2.5 text-sm font-extrabold text-red-700 cursor-pointer"
                >
                  <XCircle className="h-4 w-4" /> Rejeitar
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
