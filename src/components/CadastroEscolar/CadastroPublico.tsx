import React, { useEffect, useId, useState } from 'react';
import { ArrowLeft, ArrowRight, CalendarClock, Eye, EyeOff, FileDown, Info, Search, Send, XCircle } from 'lucide-react';
import {
  ETAPAS_AGREGADAS, ETAPAS_ENSINO, TURNOS_CADASTRO, UFS,
  enderecoVazio, enviarCadastroPublico, erroSenhaForte, formatarEndereco,
  infoCadastroPublico, mascaraCep, mascaraCpf, mascaraData, mascaraTelefone,
  somenteDigitos,
  dataParaExibir,
  type ComprovanteCadastro, type DadosSolicitacao,
  type EnderecoEstruturado, type FiliacaoCadastro, type PrazoCadastro,
} from '../../lib/cadastroEscolarApi';
import { fetchAddressByCep } from '../../utils/codeAndDateUtils';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';
import { ComprovanteView } from './ComprovanteCadastro';
import { baixarFormularioCadastro } from '../../lib/formularioCadastroPdf';

/**
 * Formulário público do Cadastro Escolar: o responsável preenche pelo
 * link da escola/ano, sem login, com as mesmas máscaras e o mesmo
 * endereço estruturado do Incluir aluno (CPF, telefone, data e CEP
 * com ViaCEP). Depois dos dados, cria/usa a conta do responsável
 * (e-mail + senha forte) e só então envia: nasce solicitação Pendente
 * para a secretaria analisar — não efetiva matrícula. O comprovante
 * com protocolo e QR Code aparece logo após o envio.
 */

const filiacaoVazia = (): FiliacaoCadastro => ({
  nome: '', cpf: '', dataNascimento: '', mesmoEndereco: true,
  endereco: '', enderecoEstruturado: enderecoVazio(), parentesco: '', telefone: '',
});

/** O campo tem input/select/textarea dentro (mesmo com botão ao lado)? */
const temControle = (no: React.ReactNode): boolean => {
  if (!React.isValidElement(no)) return false;
  if (no.type === 'input' || no.type === 'select' || no.type === 'textarea') return true;
  const filhos = (no.props as { children?: React.ReactNode }).children;
  return React.Children.toArray(filhos).some(temControle);
};

/** Liga o rótulo ao primeiro campo, gerando o id que o label aponta. */
const injetarId = (no: React.ReactNode, id: string, feito: { valor: boolean }): React.ReactNode => {
  if (feito.valor || !React.isValidElement(no)) return no;
  if (no.type === 'input' || no.type === 'select' || no.type === 'textarea') {
    feito.valor = true;
    return React.cloneElement(no as React.ReactElement<{ id?: string }>, { id });
  }
  const filhos = (no.props as { children?: React.ReactNode }).children;
  if (!filhos) return no;
  return React.cloneElement(
    no as React.ReactElement<{ children?: React.ReactNode }>,
    undefined,
    React.Children.map(filhos, (filho) => injetarId(filho, id, feito)),
  );
};

const Campo: React.FC<{
  rotulo: string;
  ajuda: string;
  children: React.ReactNode;
}> = ({ rotulo, ajuda, children }) => {
  const [aberto, setAberto] = useState(false);
  const campoId = `campo-${useId().replace(/:/g, '')}`;
  const comControle = temControle(children);
  const conteudo = (
    <>
      <span className="mb-1 flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-slate-500">
        {rotulo}
        <button
          type="button"
          aria-label={`Pra que serve: ${rotulo}`}
          aria-expanded={aberto}
          onClick={(e) => { e.preventDefault(); setAberto((v) => !v); }}
          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#eef4fb] text-[#0C326F] cursor-pointer"
        >
          <Info className="h-3.5 w-3.5" />
        </button>
      </span>
      {aberto && (
        <span className="mb-1.5 block rounded-xl bg-[#eef4fb] px-3 py-2 text-xs font-semibold normal-case tracking-normal text-[#0C326F]">
          {ajuda}
        </span>
      )}
      {comControle ? injetarId(children, campoId, { valor: false }) : children}
    </>
  );
  // Com campo: label ligado por htmlFor/id. Sem campo (botões Sim/Não):
  // grupo nomeado, para o leitor de tela anunciar o rótulo.
  return comControle ? (
    <label className="block" htmlFor={campoId}>{conteudo}</label>
  ) : (
    <div className="block" role="group" aria-label={rotulo}>{conteudo}</div>
  );
};

const classeInput =
  'min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-[#0C326F]';

const SimNao: React.FC<{
  valor: boolean;
  onChange: (v: boolean) => void;
}> = ({ valor, onChange }) => (
  <div className="flex gap-2">
    {[{ v: true, r: 'Sim' }, { v: false, r: 'Não' }].map((op) => (
      <button
        key={op.r}
        type="button"
        aria-pressed={valor === op.v}
        onClick={() => onChange(op.v)}
        className={`min-h-11 flex-1 rounded-xl border px-3 py-2.5 text-sm font-extrabold cursor-pointer ${
          valor === op.v
            ? 'border-[#0C326F] bg-[#0C326F] text-white'
            : 'border-slate-300 bg-white text-slate-700'
        }`}
      >
        {op.r}
      </button>
    ))}
  </div>
);

/** Endereço estruturado igual ao Incluir estudante, com busca ViaCEP. */
const BlocoEndereco: React.FC<{
  valor: EnderecoEstruturado;
  onChange: (e: EnderecoEstruturado) => void;
  ajuda: string;
}> = ({ valor, onChange, ajuda }) => {
  const [buscando, setBuscando] = useState(false);
  const [cepNaoAchado, setCepNaoAchado] = useState(false);

  const buscarCep = async (cep: string) => {
    if (somenteDigitos(cep).length !== 8) return;
    setBuscando(true);
    setCepNaoAchado(false);
    const achado = await fetchAddressByCep(cep);
    setBuscando(false);
    if (!achado) { setCepNaoAchado(true); return; }
    onChange({
      ...valor,
      cep: mascaraCep(cep),
      logradouro: achado.logradouro || valor.logradouro,
      bairro: achado.bairro || valor.bairro,
      municipio: achado.municipio || valor.municipio,
      uf: achado.uf || valor.uf,
    });
  };

  const campoTexto = (
    rotulo: string, chave: keyof EnderecoEstruturado, placeholder = '',
  ) => (
    <Campo rotulo={rotulo} ajuda={ajuda}>
      <input
        className={classeInput}
        value={valor[chave]}
        placeholder={placeholder}
        onChange={(e) => onChange({ ...valor, [chave]: e.target.value })}
      />
    </Campo>
  );

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Campo rotulo="CEP *" ajuda="CEP do endereço, no formato 00000-000. Ao completar, rua, bairro, município e UF são preenchidos pelo ViaCEP.">
        <div className="flex gap-2">
          <input
            className={classeInput}
            value={valor.cep}
            placeholder="00000-000"
            inputMode="numeric"
            autoComplete="postal-code"
            onChange={(e) => {
              const cep = mascaraCep(e.target.value);
              onChange({ ...valor, cep });
              setCepNaoAchado(false);
              if (somenteDigitos(cep).length === 8) void buscarCep(cep);
            }}
          />
          <button
            type="button"
            aria-label="Buscar endereço pelo CEP"
            disabled={buscando || somenteDigitos(valor.cep).length !== 8}
            onClick={() => void buscarCep(valor.cep)}
            className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-[#0C326F] cursor-pointer disabled:opacity-50"
          >
            <Search className="h-4 w-4" />
          </button>
        </div>
        {buscando && <span className="mt-1 block text-xs font-semibold text-slate-500">Consultando CEP no ViaCEP…</span>}
        {cepNaoAchado && (
          <span className="mt-1 block text-xs font-bold text-red-700">
            CEP não encontrado no ViaCEP. Confira o CEP ou digite o endereço manualmente.
          </span>
        )}
      </Campo>
      {campoTexto('Logradouro *', 'logradouro', 'Nome da rua ou avenida')}
      {campoTexto('Número *', 'numero', 'Ex: 100, S/N')}
      {campoTexto('Complemento', 'complemento', 'Opcional')}
      {campoTexto('Bairro *', 'bairro', 'Nome do bairro')}
      {campoTexto('Município *', 'municipio', 'Ex: Belo Horizonte')}
      <Campo rotulo="UF *" ajuda="Estado do endereço, por exemplo MG.">
        <select
          className={classeInput}
          value={valor.uf}
          onChange={(e) => onChange({ ...valor, uf: e.target.value })}
        >
          <option value="">Selecione</option>
          {UFS.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
        </select>
      </Campo>
    </div>
  );
};

const CampoSenha: React.FC<{
  rotulo: string;
  ajuda: string;
  valor: string;
  onChange: (v: string) => void;
  autoComplete: string;
}> = ({ rotulo, ajuda, valor, onChange, autoComplete }) => {
  const [mostrar, setMostrar] = useState(false);
  return (
    <Campo rotulo={rotulo} ajuda={ajuda}>
      <div className="relative">
        <input
          type={mostrar ? 'text' : 'password'}
          className={`${classeInput} pr-12`}
          value={valor}
          autoComplete={autoComplete}
          data-preserve-case
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          aria-label={mostrar ? 'Ocultar senha' : 'Mostrar senha'}
          onClick={() => setMostrar((v) => !v)}
          className="absolute right-1 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-xl text-slate-500 cursor-pointer"
        >
          {mostrar ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
        </button>
      </div>
    </Campo>
  );
};

export const CadastroPublico: React.FC<{ token: string }> = ({ token }) => {
  const [carregando, setCarregando] = useState(true);
  const [info, setInfo] = useState<({ escolaNome: string; anoLetivo: number } & PrazoCadastro) | null>(null);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [etapa, setEtapa] = useState<'dados' | 'conta'>('dados');
  const [comprovante, setComprovante] = useState<ComprovanteCadastro | null>(null);

  const [nome, setNome] = useState('');
  const [nascimento, setNascimento] = useState('');
  const [cpf, setCpf] = useState('');
  const [etapaAgregada, setEtapaAgregada] = useState('');
  const [etapaEnsino, setEtapaEnsino] = useState('');
  const [turno, setTurno] = useState('');
  const [f1, setF1] = useState<FiliacaoCadastro>(filiacaoVazia());
  const [temF2, setTemF2] = useState(false);
  const [f2, setF2] = useState<FiliacaoCadastro>(filiacaoVazia());
  const [endereco, setEndereco] = useState<EnderecoEstruturado>(enderecoVazio());
  const [escolaAnterior, setEscolaAnterior] = useState('');
  const [deficiencia, setDeficiencia] = useState(false);
  const [deficienciaDetalhe, setDeficienciaDetalhe] = useState('');
  const [irmaoEstuda, setIrmaoEstuda] = useState(false);
  const [irmao, setIrmao] = useState({ escola: '', dataNascimento: '', serieAtual: '', cpf: '', necessidade: '' });
  const [observacao, setObservacao] = useState('');

  const [ciencia, setCiencia] = useState(false);
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmacaoSenha, setConfirmacaoSenha] = useState('');
  const [erroConta, setErroConta] = useState('');

  useEffect(() => {
    let cancelado = false;
    infoCadastroPublico(token).then(({ data, error }) => {
      if (cancelado) return;
      setCarregando(false);
      if (error || !data) setErro(error || 'Link de cadastro não encontrado.');
      else setInfo({
        escolaNome: data.escolaNome, anoLetivo: data.anoLetivo,
        prazoInicio: data.prazoInicio ?? null, prazoFim: data.prazoFim ?? null,
        prazoSituacao: data.prazoSituacao ?? 'sem-prazo',
        prazoMensagem: data.prazoMensagem ?? '',
      });
    });
    return () => { cancelado = true; };
  }, [token]);

  const montarDados = (): DadosSolicitacao => ({
    nomeCompleto: nome, dataNascimento: nascimento, cpf,
    etapaAgregada, etapaEnsino, turno,
    filiacao1: { ...f1, endereco: f1.mesmoEndereco ? '' : formatarEndereco(f1.enderecoEstruturado) },
    filiacao2: temF2
      ? { ...f2, endereco: f2.mesmoEndereco ? '' : formatarEndereco(f2.enderecoEstruturado) }
      : null,
    endereco: formatarEndereco(endereco),
    enderecoEstruturado: endereco,
    escolaAnterior,
    possuiDeficiencia: deficiencia, deficienciaDetalhe,
    possuiIrmaoEstuda: irmaoEstuda,
    irmao: irmaoEstuda ? irmao : null,
    observacao,
  });

  const enviar = async () => {
    if (enviando) return;
    if (!ciencia) {
      setErroConta('Marque a caixa de ciência para enviar a solicitação.');
      return;
    }
    const emailLimpo = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailLimpo)) {
      setErroConta('Informe um e-mail válido do responsável (ex.: nome@exemplo.com).');
      return;
    }
    const erroSenha = erroSenhaForte(senha, confirmacaoSenha);
    if (erroSenha) { setErroConta(erroSenha); return; }
    setErroConta('');
    setEnviando(true);
    setErro('');
    const { data, error } = await enviarCadastroPublico(
      token, montarDados(),
      { email: emailLimpo, senha, confirmacaoSenha },
    );
    setEnviando(false);
    if (error || !data) {
      setErro(error || 'Não foi possível enviar agora.');
      // Erro de campo do cadastro volta para a etapa dos dados.
      if (error && !/senha|e-mail|conta/i.test(error)) setEtapa('dados');
    } else {
      setComprovante(data as ComprovanteCadastro);
      window.scrollTo({ top: 0 });
    }
  };

  const blocoFiliacao = (
    titulo: string,
    valor: FiliacaoCadastro,
    setValor: (f: FiliacaoCadastro) => void,
  ) => (
    <fieldset className="space-y-3 rounded-2xl border border-slate-200 p-4">
      <legend className="px-1 text-sm font-black text-slate-900">{titulo}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo rotulo="Nome completo *" ajuda="Nome completo da filiação, igual ao documento. A escola usa para identificar o responsável.">
          <input className={classeInput} value={valor.nome} onChange={(e) => setValor({ ...valor, nome: e.target.value })} autoComplete="name" />
        </Campo>
        <Campo rotulo="CPF *" ajuda="CPF da filiação, no formato 000.000.000-00. Evita cadastro duplicado e confirma quem é o responsável.">
          <input className={classeInput} value={valor.cpf} placeholder="000.000.000-00" onChange={(e) => setValor({ ...valor, cpf: mascaraCpf(e.target.value) })} inputMode="numeric" autoComplete="off" />
        </Campo>
        <Campo rotulo="Data de nascimento *" ajuda="Data de nascimento da filiação, no formato DD/MM/AAAA, para conferência de identidade.">
          <input className={classeInput} value={valor.dataNascimento} placeholder="DD/MM/AAAA" onChange={(e) => setValor({ ...valor, dataNascimento: mascaraData(e.target.value) })} inputMode="numeric" autoComplete="bday" />
        </Campo>
        <Campo rotulo="Grau de parentesco *" ajuda="Relação com o estudante: mãe, pai, avó, tio, responsável legal etc.">
          <input className={classeInput} value={valor.parentesco} onChange={(e) => setValor({ ...valor, parentesco: e.target.value })} />
        </Campo>
        <Campo rotulo="Telefone para contato *" ajuda="Telefone com DDD, no formato (00) 00000-0000, para a escola falar com a filiação sobre o cadastro.">
          <input className={classeInput} value={valor.telefone} placeholder="(00) 00000-0000" onChange={(e) => setValor({ ...valor, telefone: mascaraTelefone(e.target.value) })} inputMode="tel" autoComplete="tel" />
        </Campo>
        <Campo rotulo="Reside no mesmo endereço do estudante? *" ajuda="Se sim, vale o endereço do estudante. Se não, informe o endereço desta filiação.">
          <SimNao valor={valor.mesmoEndereco} onChange={(v) => setValor({ ...valor, mesmoEndereco: v })} />
        </Campo>
      </div>
      {!valor.mesmoEndereco && (
        <BlocoEndereco
          valor={valor.enderecoEstruturado}
          onChange={(e) => setValor({ ...valor, enderecoEstruturado: e })}
          ajuda="Endereço onde esta filiação mora."
        />
      )}
    </fieldset>
  );

  const caixaErro = (mensagem: string) => (
    <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-800">
      <XCircle className="mt-0.5 h-5 w-5 shrink-0" />
      <span>{mensagem}</span>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#eef4fb] px-3 py-6 font-sans antialiased sm:px-4 sm:py-10">
      <div className="mx-auto w-full max-w-3xl space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
        <div className="space-y-2 text-center">
          <img src="/sipro_logo.svg?v=azul-verde-20261229" alt="SIREDE" className="mx-auto h-16 w-16 object-contain" />
          <h1 className="text-xl font-black tracking-tight text-slate-900">Cadastro Escolar</h1>
          {info && !comprovante && (
            <p className="text-sm font-semibold text-slate-600">
              {info.escolaNome} · Ano letivo {info.anoLetivo}
              <br />
              Preencha os dados do estudante. A secretaria confere e aprova;
              o envio não efetiva a matrícula.
            </p>
          )}
        </div>

        {info && !comprovante && (
          <div className={`space-y-3 rounded-2xl border p-4 ${
            info.prazoSituacao === 'aberto'
              ? 'border-green-200 bg-green-50'
              : 'border-amber-200 bg-amber-50'
          }`}>
            <p className="flex items-start gap-2 text-sm font-bold text-slate-800">
              <CalendarClock className="mt-0.5 h-5 w-5 shrink-0 text-[#0C326F]" />
              <span>{info.prazoMensagem}</span>
            </p>
            <button
              type="button"
              onClick={() => baixarFormularioCadastro({
                escolaNome: info.escolaNome,
                anoLetivo: info.anoLetivo,
                prazoTexto: info.prazoInicio && info.prazoFim
                  ? `Prazo: ${dataParaExibir(info.prazoInicio)} a ${dataParaExibir(info.prazoFim)}`
                  : '',
              })}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#0C326F] bg-white px-4 py-2.5 text-sm font-extrabold text-[#0C326F] cursor-pointer"
            >
              <FileDown className="h-4 w-4" /> Baixar formulário para imprimir e preencher à mão (PDF)
            </button>
          </div>
        )}

        {carregando && <CarregandoPadrao tela="Cadastro Escolar" className="border-0 bg-transparent" />}

        {!carregando && erro && !info && caixaErro(erro)}

        {comprovante ? (
          <ComprovanteView comprovante={comprovante} />
        ) : info && info.prazoSituacao !== 'aberto' ? (
          <p className="text-center text-sm font-semibold text-slate-600">
            {info.prazoSituacao === 'antes'
              ? 'Volte dentro do prazo para preencher online, ou baixe o formulário acima, preencha à mão e entregue na secretaria dentro do prazo.'
              : 'O preenchimento online está fechado. Baixe o formulário acima para preencher à mão e procure a secretaria da escola.'}
          </p>
        ) : info && etapa === 'dados' ? (
          <div className="space-y-5">
            <fieldset className="space-y-3 rounded-2xl border border-slate-200 p-4">
              <legend className="px-1 text-sm font-black text-slate-900">Estudante</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Campo rotulo="Nome completo *" ajuda="Nome completo do estudante, igual à certidão ou documento.">
                    <input className={classeInput} value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" />
                  </Campo>
                </div>
                <Campo rotulo="Data de nascimento *" ajuda="Data em que o estudante nasceu, no formato DD/MM/AAAA. Ajuda a conferir a etapa de ensino.">
                  <input className={classeInput} value={nascimento} placeholder="DD/MM/AAAA" onChange={(e) => setNascimento(mascaraData(e.target.value))} inputMode="numeric" autoComplete="bday" />
                </Campo>
                <Campo rotulo="CPF *" ajuda="CPF do estudante, no formato 000.000.000-00. Evita duplicar o cadastro.">
                  <input className={classeInput} value={cpf} placeholder="000.000.000-00" onChange={(e) => setCpf(mascaraCpf(e.target.value))} inputMode="numeric" autoComplete="off" />
                </Campo>
                <Campo rotulo="Etapa agregada *" ajuda="Nível geral de ensino: Educação Infantil, Ensino Fundamental ou Ensino Médio.">
                  <select className={classeInput} value={etapaAgregada} onChange={(e) => { setEtapaAgregada(e.target.value); setEtapaEnsino(''); }}>
                    <option value="">Selecione</option>
                    {ETAPAS_AGREGADAS.map((e) => <option key={e} value={e}>{e}</option>)}
                  </select>
                </Campo>
                <Campo rotulo="Etapa de ensino *" ajuda="Ano ou série que o estudante vai cursar, por exemplo 9º ano.">
                  <select className={classeInput} value={etapaEnsino} onChange={(e) => setEtapaEnsino(e.target.value)} disabled={!etapaAgregada}>
                    <option value="">Selecione</option>
                    {(ETAPAS_ENSINO[etapaAgregada] ?? []).map((e) => <option key={e} value={e}>{e}</option>)}
                  </select>
                </Campo>
                <Campo rotulo="Turno *" ajuda="Horário em que o estudante vai estudar: manhã, tarde, noite ou integral.">
                  <select className={classeInput} value={turno} onChange={(e) => setTurno(e.target.value)}>
                    <option value="">Selecione</option>
                    {TURNOS_CADASTRO.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </Campo>
                <Campo rotulo="Escola anterior" ajuda="Escola onde o estudante estudava antes, se houver. Ajuda a pedir o histórico.">
                  <input className={classeInput} value={escolaAnterior} onChange={(e) => setEscolaAnterior(e.target.value)} />
                </Campo>
              </div>
              <p className="text-xs font-black uppercase tracking-wider text-slate-500">
                Endereço do estudante *
              </p>
              <BlocoEndereco
                valor={endereco}
                onChange={setEndereco}
                ajuda="Endereço onde o estudante mora."
              />
            </fieldset>

            {blocoFiliacao('Filiação 1', f1, setF1)}

            <Campo rotulo="Tem Filiação 2?" ajuda="Segunda filiação do estudante, se houver. É opcional.">
              <SimNao valor={temF2} onChange={setTemF2} />
            </Campo>
            {temF2 && blocoFiliacao('Filiação 2 (opcional)', f2, setF2)}

            <fieldset className="space-y-3 rounded-2xl border border-slate-200 p-4">
              <legend className="px-1 text-sm font-black text-slate-900">Necessidades e família</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo rotulo="Possui alguma deficiência ou necessidade especial? *" ajuda="Informe para a escola preparar o atendimento e o apoio ao estudante.">
                  <SimNao valor={deficiencia} onChange={setDeficiencia} />
                </Campo>
                {deficiencia && (
                  <Campo rotulo="Cite detalhadamente *" ajuda="Descreva a deficiência ou necessidade e o apoio que o estudante usa.">
                    <textarea className={classeInput} rows={3} value={deficienciaDetalhe} onChange={(e) => setDeficienciaDetalhe(e.target.value)} />
                  </Campo>
                )}
                <Campo rotulo="Possui algum irmão que estuda? *" ajuda="Irmão que já estuda ajuda a escola a organizar turmas e transporte da família.">
                  <SimNao valor={irmaoEstuda} onChange={setIrmaoEstuda} />
                </Campo>
              </div>
              {irmaoEstuda && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Campo rotulo="Escola do irmão *" ajuda="Escola onde o irmão estuda atualmente.">
                    <input className={classeInput} value={irmao.escola} onChange={(e) => setIrmao({ ...irmao, escola: e.target.value })} />
                  </Campo>
                  <Campo rotulo="Data de nascimento do irmão *" ajuda="Data de nascimento do irmão, no formato DD/MM/AAAA, para identificação.">
                    <input className={classeInput} value={irmao.dataNascimento} placeholder="DD/MM/AAAA" onChange={(e) => setIrmao({ ...irmao, dataNascimento: mascaraData(e.target.value) })} inputMode="numeric" />
                  </Campo>
                  <Campo rotulo="Série atual do irmão *" ajuda="Ano ou série que o irmão está cursando.">
                    <input className={classeInput} value={irmao.serieAtual} onChange={(e) => setIrmao({ ...irmao, serieAtual: e.target.value })} />
                  </Campo>
                  <Campo rotulo="CPF do irmão *" ajuda="CPF do irmão, no formato 000.000.000-00. Evita duplicar cadastros da família.">
                    <input className={classeInput} value={irmao.cpf} placeholder="000.000.000-00" onChange={(e) => setIrmao({ ...irmao, cpf: mascaraCpf(e.target.value) })} inputMode="numeric" autoComplete="off" />
                  </Campo>
                  <div className="sm:col-span-2">
                    <Campo rotulo="Necessidade do irmão" ajuda="Deficiência ou necessidade especial do irmão, se houver.">
                      <input className={classeInput} value={irmao.necessidade} onChange={(e) => setIrmao({ ...irmao, necessidade: e.target.value })} />
                    </Campo>
                  </div>
                </div>
              )}
              <Campo rotulo="Observação" ajuda="Qualquer informação importante para a secretaria sobre este cadastro.">
                <textarea className={classeInput} rows={3} value={observacao} onChange={(e) => setObservacao(e.target.value)} />
              </Campo>
            </fieldset>

            {erro && caixaErro(erro)}

            <button
              type="button"
              onClick={() => { setErro(''); setEtapa('conta'); window.scrollTo({ top: 0 }); }}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#0C326F] px-4 py-3 text-sm font-extrabold text-white cursor-pointer hover:bg-[#12A437]"
            >
              Continuar para a conta do responsável <ArrowRight className="h-5 w-5" />
            </button>
          </div>
        ) : info && (
          <div className="space-y-5">
            <fieldset className="space-y-3 rounded-2xl border border-slate-200 p-4">
              <legend className="px-1 text-sm font-black text-slate-900">Conta do responsável</legend>
              <p className="text-sm font-semibold text-slate-600">
                Para enviar, informe o e-mail e crie uma senha da Filiação 1
                {f1.nome ? <> (<strong>{f1.nome}</strong>{f1.cpf ? <>, CPF {f1.cpf}</> : null})</> : null}.
                Se já tiver conta com este CPF, use a mesma senha de sempre:
                a conta não é duplicada.
              </p>
              <Campo rotulo="E-mail do responsável *" ajuda="E-mail para a escola falar sobre o cadastro e para identificar a conta do responsável.">
                <input
                  type="email"
                  className={classeInput}
                  value={email}
                  placeholder="nome@exemplo.com"
                  autoComplete="email"
                  data-preserve-case
                  onChange={(e) => setEmail(e.target.value)}
                />
              </Campo>
              <CampoSenha
                rotulo="Senha *"
                ajuda="Senha com pelo menos 8 caracteres, uma letra maiúscula, uma minúscula, um número e um símbolo."
                valor={senha}
                onChange={setSenha}
                autoComplete="new-password"
              />
              <CampoSenha
                rotulo="Confirmar senha *"
                ajuda="Digite a mesma senha de novo, para conferir que não houve erro de digitação."
                valor={confirmacaoSenha}
                onChange={setConfirmacaoSenha}
                autoComplete="new-password"
              />
              <p className="text-xs font-semibold text-slate-500">
                A senha precisa ter pelo menos 8 caracteres, uma letra
                maiúscula, uma minúscula, um número e um símbolo (ex.: ! @ # $ %).
              </p>
              {erroConta && caixaErro(erroConta)}
            </fieldset>

            {erro && caixaErro(erro)}

            <div className="rounded-2xl border border-slate-200 p-4">
              <label htmlFor="cadastro-ciencia" className="flex cursor-pointer items-start gap-3 text-sm font-semibold text-slate-700">
                <input
                  id="cadastro-ciencia"
                  type="checkbox"
                  checked={ciencia}
                  onChange={(e) => setCiencia(e.target.checked)}
                  className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-[#0C326F]"
                />
                <span>
                  Declaro ciência de que os dados informados serão usados pela
                  escola para analisar esta solicitação de cadastro escolar,
                  conforme os{' '}
                  <a href="/termos.html" target="_blank" rel="noopener noreferrer" className="font-bold text-[#0C326F] underline">
                    Termos de Serviço e Uso
                  </a>{' '}
                  e a{' '}
                  <a href="/coleta-de-dados.html" target="_blank" rel="noopener noreferrer" className="font-bold text-[#0C326F] underline">
                    Declaração de Coleta de Dados
                  </a>
                  , e que sou responsável pelas informações prestadas, inclusive
                  as do estudante menor de idade. *
                </span>
              </label>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                disabled={enviando}
                onClick={() => { setErro(''); setEtapa('dados'); }}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-extrabold text-[#0C326F] cursor-pointer disabled:opacity-50"
              >
                <ArrowLeft className="h-5 w-5" /> Voltar aos dados
              </button>
              <button
                type="button"
                disabled={enviando || !ciencia}
                onClick={() => void enviar()}
                className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#0C326F] px-4 py-3 text-sm font-extrabold text-white cursor-pointer hover:bg-[#12A437] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-5 w-5" />
                {enviando ? 'Enviando…' : 'Enviar solicitação'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
