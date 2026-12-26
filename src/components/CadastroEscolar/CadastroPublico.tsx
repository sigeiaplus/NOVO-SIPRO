import React, { useEffect, useState } from 'react';
import { CheckCircle2, Info, Send, XCircle } from 'lucide-react';
import {
  ETAPAS_AGREGADAS, ETAPAS_ENSINO, TURNOS_CADASTRO,
  enviarCadastroPublico, infoCadastroPublico,
  type DadosSolicitacao, type FiliacaoCadastro,
} from '../../lib/cadastroEscolarApi';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';

/**
 * Formulário público do Cadastro Escolar: o responsável preenche pelo
 * link da escola/ano, sem login. Enviar cria solicitação Pendente para
 * a secretaria analisar — não efetiva matrícula. Cada campo tem um
 * "i" que mostra pra que ele serve.
 */

const filiacaoVazia = (): FiliacaoCadastro => ({
  nome: '', cpf: '', dataNascimento: '', mesmoEndereco: true,
  endereco: '', parentesco: '', telefone: '',
});

const Campo: React.FC<{
  rotulo: string;
  ajuda: string;
  children: React.ReactNode;
}> = ({ rotulo, ajuda, children }) => {
  const [aberto, setAberto] = useState(false);
  return (
    <div className="block">
      <span className="mb-1 flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-slate-500">
        {rotulo}
        <button
          type="button"
          aria-label={`Pra que serve: ${rotulo}`}
          onClick={() => setAberto((v) => !v)}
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
      {children}
    </div>
  );
};

const classeInput =
  'min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-[#0C326F]';

const SimNao: React.FC<{
  valor: boolean;
  onChange: (v: boolean) => void;
  rotuloSim?: string;
  rotuloNao?: string;
}> = ({ valor, onChange, rotuloSim = 'Sim', rotuloNao = 'Não' }) => (
  <div className="flex gap-2">
    {[{ v: true, r: rotuloSim }, { v: false, r: rotuloNao }].map((op) => (
      <button
        key={op.r}
        type="button"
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

export const CadastroPublico: React.FC<{ token: string }> = ({ token }) => {
  const [carregando, setCarregando] = useState(true);
  const [info, setInfo] = useState<{ escolaNome: string; anoLetivo: number } | null>(null);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [protocolo, setProtocolo] = useState('');

  const [nome, setNome] = useState('');
  const [nascimento, setNascimento] = useState('');
  const [cpf, setCpf] = useState('');
  const [etapaAgregada, setEtapaAgregada] = useState('');
  const [etapaEnsino, setEtapaEnsino] = useState('');
  const [turno, setTurno] = useState('');
  const [f1, setF1] = useState<FiliacaoCadastro>(filiacaoVazia());
  const [temF2, setTemF2] = useState(false);
  const [f2, setF2] = useState<FiliacaoCadastro>(filiacaoVazia());
  const [endereco, setEndereco] = useState('');
  const [escolaAnterior, setEscolaAnterior] = useState('');
  const [deficiencia, setDeficiencia] = useState(false);
  const [deficienciaDetalhe, setDeficienciaDetalhe] = useState('');
  const [irmaoEstuda, setIrmaoEstuda] = useState(false);
  const [irmao, setIrmao] = useState({ escola: '', dataNascimento: '', serieAtual: '', cpf: '', necessidade: '' });
  const [observacao, setObservacao] = useState('');

  useEffect(() => {
    let cancelado = false;
    infoCadastroPublico(token).then(({ data, error }) => {
      if (cancelado) return;
      setCarregando(false);
      if (error || !data) setErro(error || 'Link de cadastro não encontrado.');
      else setInfo({ escolaNome: data.escolaNome, anoLetivo: data.anoLetivo });
    });
    return () => { cancelado = true; };
  }, [token]);

  const enviar = async () => {
    if (enviando) return;
    setEnviando(true);
    setErro('');
    const dados: DadosSolicitacao = {
      nomeCompleto: nome, dataNascimento: nascimento, cpf,
      etapaAgregada, etapaEnsino, turno,
      filiacao1: f1, filiacao2: temF2 ? f2 : null,
      endereco, escolaAnterior,
      possuiDeficiencia: deficiencia, deficienciaDetalhe,
      possuiIrmaoEstuda: irmaoEstuda,
      irmao: irmaoEstuda ? irmao : null,
      observacao,
    };
    const { data, error } = await enviarCadastroPublico(token, dados);
    setEnviando(false);
    if (error || !data) setErro(error || 'Não foi possível enviar agora.');
    else setProtocolo(data.protocolo);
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
        <Campo rotulo="CPF *" ajuda="CPF da filiação, só números. Evita cadastro duplicado e confirma quem é o responsável.">
          <input className={classeInput} value={valor.cpf} onChange={(e) => setValor({ ...valor, cpf: e.target.value })} inputMode="numeric" autoComplete="off" />
        </Campo>
        <Campo rotulo="Data de nascimento *" ajuda="Data de nascimento da filiação, para conferência de identidade.">
          <input type="date" className={classeInput} value={valor.dataNascimento} onChange={(e) => setValor({ ...valor, dataNascimento: e.target.value })} />
        </Campo>
        <Campo rotulo="Grau de parentesco *" ajuda="Relação com o estudante: mãe, pai, avó, tio, responsável legal etc.">
          <input className={classeInput} value={valor.parentesco} onChange={(e) => setValor({ ...valor, parentesco: e.target.value })} />
        </Campo>
        <Campo rotulo="Telefone para contato *" ajuda="Telefone com DDD para a escola falar com a filiação sobre o cadastro.">
          <input className={classeInput} value={valor.telefone} onChange={(e) => setValor({ ...valor, telefone: e.target.value })} inputMode="tel" autoComplete="tel" />
        </Campo>
        <Campo rotulo="Reside no mesmo endereço do aluno? *" ajuda="Se sim, vale o endereço do estudante. Se não, informe o endereço desta filiação.">
          <SimNao valor={valor.mesmoEndereco} onChange={(v) => setValor({ ...valor, mesmoEndereco: v })} />
        </Campo>
        {!valor.mesmoEndereco && (
          <div className="sm:col-span-2">
            <Campo rotulo="Endereço da filiação *" ajuda="Endereço completo onde esta filiação mora: rua, número, bairro, cidade e UF.">
              <input className={classeInput} value={valor.endereco} onChange={(e) => setValor({ ...valor, endereco: e.target.value })} />
            </Campo>
          </div>
        )}
      </div>
    </fieldset>
  );

  return (
    <div className="min-h-screen bg-[#eef4fb] px-3 py-6 font-sans antialiased sm:px-4 sm:py-10">
      <div className="mx-auto w-full max-w-3xl space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
        <div className="space-y-2 text-center">
          <img src="/sipro_logo.svg" alt="SIREDE" className="mx-auto h-16 w-16 object-contain" />
          <h1 className="text-xl font-black tracking-tight text-slate-900">Cadastro Escolar</h1>
          {info && (
            <p className="text-sm font-semibold text-slate-600">
              {info.escolaNome} · Ano letivo {info.anoLetivo}
              <br />
              Preencha os dados do estudante. A secretaria confere e aprova;
              o envio não efetiva a matrícula.
            </p>
          )}
        </div>

        {carregando && <CarregandoPadrao tela="Cadastro Escolar" className="border-0 bg-transparent" />}

        {!carregando && erro && !info && (
          <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-800">
            <XCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <span>{erro}</span>
          </div>
        )}

        {protocolo ? (
          <div className="space-y-2 rounded-2xl border border-green-200 bg-green-50 p-5 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-[#12A437]" />
            <p className="text-base font-black text-slate-900">Solicitação enviada!</p>
            <p className="text-sm font-semibold text-slate-600">
              Protocolo <strong>{protocolo}</strong>. A secretaria da escola vai
              conferir os dados. Guarde este número.
            </p>
          </div>
        ) : info && (
          <div className="space-y-5">
            <fieldset className="space-y-3 rounded-2xl border border-slate-200 p-4">
              <legend className="px-1 text-sm font-black text-slate-900">Estudante</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Campo rotulo="Nome completo *" ajuda="Nome completo do estudante, igual à certidão ou documento.">
                    <input className={classeInput} value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" />
                  </Campo>
                </div>
                <Campo rotulo="Data de nascimento *" ajuda="Data em que o estudante nasceu. Ajuda a conferir a etapa de ensino.">
                  <input type="date" className={classeInput} value={nascimento} onChange={(e) => setNascimento(e.target.value)} />
                </Campo>
                <Campo rotulo="CPF *" ajuda="CPF do estudante, só números. Evita duplicar o cadastro.">
                  <input className={classeInput} value={cpf} onChange={(e) => setCpf(e.target.value)} inputMode="numeric" autoComplete="off" />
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
                <div className="sm:col-span-2">
                  <Campo rotulo="Endereço *" ajuda="Endereço completo onde o estudante mora: rua, número, bairro, cidade e UF.">
                    <input className={classeInput} value={endereco} onChange={(e) => setEndereco(e.target.value)} autoComplete="street-address" />
                  </Campo>
                </div>
              </div>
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
                  <Campo rotulo="Data de nascimento do irmão *" ajuda="Data de nascimento do irmão, para identificação.">
                    <input type="date" className={classeInput} value={irmao.dataNascimento} onChange={(e) => setIrmao({ ...irmao, dataNascimento: e.target.value })} />
                  </Campo>
                  <Campo rotulo="Série atual do irmão *" ajuda="Ano ou série que o irmão está cursando.">
                    <input className={classeInput} value={irmao.serieAtual} onChange={(e) => setIrmao({ ...irmao, serieAtual: e.target.value })} />
                  </Campo>
                  <Campo rotulo="CPF do irmão *" ajuda="CPF do irmão, só números. Evita duplicar cadastros da família.">
                    <input className={classeInput} value={irmao.cpf} onChange={(e) => setIrmao({ ...irmao, cpf: e.target.value })} inputMode="numeric" autoComplete="off" />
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

            {erro && (
              <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-800">
                <XCircle className="mt-0.5 h-5 w-5 shrink-0" />
                <span>{erro}</span>
              </div>
            )}

            <button
              type="button"
              disabled={enviando}
              onClick={() => void enviar()}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#0C326F] px-4 py-3 text-sm font-extrabold text-white cursor-pointer hover:bg-[#12A437] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-5 w-5" />
              {enviando ? 'Enviando…' : 'Enviar solicitação'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
