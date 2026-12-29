import React, { useEffect, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import {
  confirmarIdentidade, definirNovaSenha, faltasSenha, iniciarRedefinicao,
  type PerguntaIdentidade,
} from '../lib/redefinirSenhaApi';
import { formatarDocumento, somenteDigitos } from '../lib/servidoresUsuariosApi';
import { CarregandoPadrao } from './ui/CarregandoPadrao';

const campo =
  'min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base font-semibold text-slate-800 outline-none focus:border-[#0C326F]';
const rotulo = 'mb-1 block text-[11px] font-black uppercase tracking-wide text-slate-600';

// Tela pública do link gerado pela secretaria: confirma a identidade
// antes de liberar a criação da nova senha.
export const RedefinirSenhaIdentidade: React.FC<{ token: string }> = ({ token }) => {
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [perguntas, setPerguntas] = useState<PerguntaIdentidade[]>([]);
  const [cpf, setCpf] = useState('');
  const [nome, setNome] = useState('');
  const [dataNascimento, setDataNascimento] = useState('');
  const [respostas, setRespostas] = useState<Record<string, string>>({});
  const [verificacao, setVerificacao] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [processando, setProcessando] = useState(false);
  const [concluido, setConcluido] = useState(false);
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [mostrarConfirmacao, setMostrarConfirmacao] = useState(false);

  useEffect(() => {
    let ativo = true;
    void iniciarRedefinicao(token).then((res) => {
      if (!ativo) return;
      setPerguntas(res.perguntas);
      if (res.error) setErro(res.error);
      setCarregando(false);
    });
    return () => { ativo = false; };
  }, [token]);

  const identidadePreenchida =
    somenteDigitos(cpf).length === 11 && nome.trim().length >= 3 && !!dataNascimento &&
    perguntas.every((p) => !!respostas[p.id]);

  const confirmar = async () => {
    if (!identidadePreenchida || processando) return;
    setProcessando(true);
    setErro('');
    const res = await confirmarIdentidade(token, {
      cpf: somenteDigitos(cpf),
      nome: nome.trim(),
      dataNascimento,
      respostas,
    });
    setProcessando(false);
    if (res.error || !res.verificacao) {
      setErro(res.error || 'Não foi possível confirmar. Confira os dados e tente novamente.');
      return;
    }
    setVerificacao(res.verificacao);
  };

  const salvarSenha = async () => {
    if (processando) return;
    const faltas = faltasSenha(senha);
    if (faltas.length) {
      setErro(`Falta na senha: ${faltas.join(', ')}.`);
      return;
    }
    if (senha !== confirmacao) {
      setErro('A confirmação não é igual à nova senha.');
      return;
    }
    setProcessando(true);
    setErro('');
    const res = await definirNovaSenha(token, verificacao, senha);
    setProcessando(false);
    if (!res.success) {
      setErro(res.error || 'Não foi possível criar a senha agora. Tente novamente.');
      return;
    }
    setSenha('');
    setConfirmacao('');
    setConcluido(true);
  };

  return (
    <div className="flex min-h-screen items-start justify-center bg-[#eef4fb] p-4 font-sans antialiased sm:items-center">
      <main className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
        <div className="flex items-center gap-3">
          <img src="/sipro_logo.svg?v=azul-verde-20261229" alt="SIREDE" className="h-12 w-12 object-contain" />
          <div>
            <h1 className="text-lg font-black tracking-tight text-slate-900">
              Redefinir senha do SIGEIA+ · SIREDE
            </h1>
            <p className="text-xs font-semibold text-slate-600">
              {concluido
                ? 'Senha criada.'
                : verificacao
                  ? 'Identidade confirmada. Crie a nova senha.'
                  : 'Confirme a sua identidade para continuar.'}
            </p>
          </div>
        </div>

        {carregando ? (
          <CarregandoPadrao tela="Redefinir senha" className="my-6 border-0 bg-transparent" />
        ) : concluido ? (
          <div className="mt-6 space-y-4 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-[#12A437]" />
            <p className="text-sm font-bold text-slate-800">
              Nova senha criada. Entre no SIGEIA com o seu CPF e a nova senha.
            </p>
            <a
              href="https://sigeiauth.vercel.app/acesso.html?sent=sirede"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#12A437] px-5 text-sm font-extrabold text-white"
            >
              <KeyRound className="h-4 w-4" /> Acessar o sistema
            </a>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {erro && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-bold text-red-800">
                {erro}
              </p>
            )}

            {!verificacao ? (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label>
                    <span className={rotulo}>CPF</span>
                    <input
                      className={campo}
                      inputMode="numeric"
                      autoComplete="off"
                      data-preserve-case
                      value={formatarDocumento(cpf)}
                      onChange={(e) => setCpf(somenteDigitos(e.target.value).slice(0, 11))}
                    />
                  </label>
                  <label>
                    <span className={rotulo}>Data de nascimento</span>
                    <input
                      className={campo}
                      type="date"
                      value={dataNascimento}
                      onChange={(e) => setDataNascimento(e.target.value)}
                    />
                  </label>
                  <label className="sm:col-span-2">
                    <span className={rotulo}>Nome completo</span>
                    <input
                      className={campo}
                      autoComplete="name"
                      value={nome}
                      onChange={(e) => setNome(e.target.value)}
                    />
                  </label>
                </div>

                {perguntas.map((pergunta) => (
                  <fieldset key={pergunta.id} className="space-y-2">
                    <legend className={rotulo}>{pergunta.enunciado}</legend>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {pergunta.opcoes.map((opcao) => {
                        const marcada = respostas[pergunta.id] === opcao.id;
                        return (
                          <button
                            key={opcao.id}
                            type="button"
                            aria-pressed={marcada}
                            onClick={() => setRespostas((atual) => ({ ...atual, [pergunta.id]: opcao.id }))}
                            className={`min-h-11 rounded-xl px-3 py-2 text-left text-sm font-bold ${
                              marcada
                                ? 'bg-[#0C326F] text-white'
                                : 'border border-slate-300 bg-white text-slate-800'
                            }`}
                          >
                            {opcao.rotulo}
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                ))}

                <p className="flex items-start gap-2 text-xs font-semibold text-slate-600">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#12A437]" />
                  As opções aparecem parcialmente censuradas. O link vale uma única vez,
                  por pouco tempo, e bloqueia após erros. Não compartilhe com ninguém.
                </p>
                <button
                  type="button"
                  disabled={!identidadePreenchida || processando}
                  onClick={() => void confirmar()}
                  className="min-h-11 w-full rounded-xl bg-[#12A437] px-5 text-sm font-extrabold text-white disabled:bg-slate-300"
                >
                  {processando ? 'Processando… Aguarde um momento' : 'Confirmar identidade'}
                </button>
              </>
            ) : (
              <>
                <div>
                  <label className="block" htmlFor="nova-senha">
                    <span className={rotulo}>Nova senha</span>
                  </label>
                  <div className="relative">
                    <input
                      id="nova-senha"
                      className={`${campo} pr-12`}
                      type={mostrarSenha ? 'text' : 'password'}
                      autoComplete="new-password"
                      data-preserve-case
                      value={senha}
                      onChange={(e) => setSenha(e.target.value)}
                    />
                    <button
                      type="button"
                      aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}
                      title={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}
                      onClick={() => setMostrarSenha((v) => !v)}
                      className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-slate-600"
                    >
                      {mostrarSenha ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                    </button>
                  </div>
                  {!!senha && faltasSenha(senha).length > 0 && (
                    <p className="mt-1 text-xs font-bold text-red-700">
                      Falta na senha: {faltasSenha(senha).join(', ')}.
                    </p>
                  )}
                </div>
                <div>
                  <label className="block" htmlFor="confirmar-nova-senha">
                    <span className={rotulo}>Confirmar nova senha</span>
                  </label>
                  <div className="relative">
                    <input
                      id="confirmar-nova-senha"
                      className={`${campo} pr-12`}
                      type={mostrarConfirmacao ? 'text' : 'password'}
                      autoComplete="new-password"
                      data-preserve-case
                      value={confirmacao}
                      onChange={(e) => setConfirmacao(e.target.value)}
                    />
                    <button
                      type="button"
                      aria-label={mostrarConfirmacao ? 'Ocultar senha' : 'Mostrar senha'}
                      title={mostrarConfirmacao ? 'Ocultar senha' : 'Mostrar senha'}
                      onClick={() => setMostrarConfirmacao((v) => !v)}
                      className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-slate-600"
                    >
                      {mostrarConfirmacao ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                    </button>
                  </div>
                  {!!confirmacao && senha !== confirmacao && (
                    <p className="mt-1 text-xs font-bold text-red-700">
                      A confirmação não é igual à nova senha.
                    </p>
                  )}
                </div>
                <p className="text-xs font-semibold text-slate-600">
                  Pelo menos 8 caracteres, com letra maiúscula, minúscula, número e
                  símbolo (# - @ ! &amp; *).
                </p>
                <button
                  type="button"
                  disabled={!senha || !confirmacao || processando}
                  onClick={() => void salvarSenha()}
                  className="min-h-11 w-full rounded-xl bg-[#12A437] px-5 text-sm font-extrabold text-white disabled:bg-slate-300"
                >
                  {processando ? 'Processando… Aguarde um momento' : 'Criar nova senha'}
                </button>
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
