import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Copy, Link2, Pencil, Plus, Search } from 'lucide-react';
import type { School } from '../../types/student';
import {
  SITUACOES_PESSOA, fetchServidores, fetchUsuarios, formatarDocumento,
  gerarLinkRedefinicao, salvarUsuario, sistemasPeloCargo, somenteDigitos,
  usuarioVazio, type Servidor, type UsuarioAcesso,
} from '../../lib/servidoresUsuariosApi';
import { confirmarAcao, iniciarProcessando, mostrarToast, pararProcessando } from '../../lib/toastGlobal';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';

const campo =
  'min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-[#0C326F]';
const rotulo = 'mb-1 block text-[11px] font-black uppercase tracking-wide text-slate-600';
const cartao = 'rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5';

interface Props {
  activeSchool: School;
  onShowToast?: (m: string, tipo?: string) => void;
}

// Caminho confirmado por Henrique: cria a pessoa em Servidores e, em
// Usuários, seleciona a pessoa. Sem usuário solto. Pessoa sem CPF
// fica pendente; com CPF, o link ativa o SIGEIA-AUTH/perfil_usuario.
const UsuariosMainInterno: React.FC<Props> = ({ activeSchool }) => {
  const [carregando, setCarregando] = useState(true);
  const [usuarios, setUsuarios] = useState<UsuarioAcesso[]>([]);
  const [servidores, setServidores] = useState<Servidor[]>([]);
  const [busca, setBusca] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('');
  const [form, setForm] = useState<UsuarioAcesso | null>(null);
  const [inicial, setInicial] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [mensagemLink, setMensagemLink] = useState('');

  const carregar = useCallback(async () => {
    setCarregando(true);
    const [u, s] = await Promise.all([
      fetchUsuarios(activeSchool.id),
      fetchServidores(activeSchool.id),
    ]);
    setUsuarios(u.data);
    setServidores(s.data);
    if (u.error) mostrarToast(u.error, 'error');
    setCarregando(false);
  }, [activeSchool.id]);

  useEffect(() => { void carregar(); }, [carregar]);

  // Lista é de pessoas: quem já tem usuário e quem ainda não tem.
  const pessoas = useMemo(() => servidores.map((servidor) => {
    const usuario = usuarios.find((u) => u.servidorId === servidor.id);
    const estadoAcesso = usuario?.estadoAcesso
      ?? (somenteDigitos(servidor.documento).length === 11 ? 'Falta ativar' : 'Falta CPF');
    return { servidor, usuario, estadoAcesso };
  }), [servidores, usuarios]);

  const contagens = useMemo(() => ({
    faltaCpf: pessoas.filter((p) => p.estadoAcesso === 'Falta CPF').length,
    faltaAtivar: pessoas.filter((p) => p.estadoAcesso === 'Falta ativar').length,
    convite: pessoas.filter((p) => p.estadoAcesso === 'Convite pendente').length,
    acessa: pessoas.filter((p) => p.estadoAcesso === 'Já acessa').length,
  }), [pessoas]);

  const abrir = (servidor?: Servidor, usuario?: UsuarioAcesso) => {
    const base: UsuarioAcesso = usuario
      ? {
          ...usuarioVazio(activeSchool.id),
          ...usuario,
          servidorId: usuario.servidorId || servidor?.id || '',
          nome: usuario.nome || servidor?.nome || '',
          documento: servidor?.documento || usuario.documento || '',
          dataNascimento: servidor?.dataNascimento || usuario.dataNascimento || '',
          cargos: Array.isArray(usuario.cargos) ? usuario.cargos : (servidor?.cargos ?? []),
          email: servidor?.email || usuario.email || '',
          sistemas: Array.isArray(usuario.sistemas) && usuario.sistemas.length
            ? usuario.sistemas
            : sistemasPeloCargo(servidor?.cargos ?? []),
          situacao: usuario.situacao || 'Ativo',
        }
      : {
          ...usuarioVazio(activeSchool.id),
          servidorId: servidor?.id ?? '',
          nome: servidor?.nome ?? '',
          documento: servidor?.documento ?? '',
          dataNascimento: servidor?.dataNascimento ?? '',
          cargos: servidor?.cargos ?? [],
          email: servidor?.email ?? '',
          sistemas: servidor ? sistemasPeloCargo(servidor.cargos) : [],
        };
    setForm(base);
    setInicial(JSON.stringify(base));
    setMensagemLink('');
    requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'auto' }));
  };

  const mudar = (patch: Partial<UsuarioAcesso>) =>
    setForm((atual) => (atual ? { ...atual, ...patch } : atual));

  const pessoaSelecionada = useMemo(
    () => servidores.find((s) => s.id === form?.servidorId) ?? null,
    [form, servidores],
  );

  const selecionarPessoa = (servidorId: string) => {
    const servidor = servidores.find((s) => s.id === servidorId);
    const existente = usuarios.find((u) => u.servidorId === servidorId);
    if (!servidor) { mudar({ servidorId: '' }); return; }
    mudar({
      id: existente?.id ?? '',
      servidorId: servidor.id,
      nome: servidor.nome,
      documento: servidor.documento,
      dataNascimento: servidor.dataNascimento,
      cargos: servidor.cargos,
      email: servidor.email,
      sistemas: existente?.sistemas.length
        ? existente.sistemas : sistemasPeloCargo(servidor.cargos),
      situacao: existente?.situacao ?? 'Ativo',
      estadoAcesso: existente?.estadoAcesso,
    });
  };

  const alterado = !!form && JSON.stringify(form) !== inicial;
  const faltando: string[] = !form ? [] : [
    ...(!form.servidorId ? ['selecionar a pessoa de Servidores'] : []),
    ...(form.sistemas.length === 0 ? ['SIREDE, SIDEGE ou os dois'] : []),
  ];

  const salvar = async () => {
    if (!form || salvando || faltando.length) return;
    const semCpf = somenteDigitos(pessoaSelecionada?.documento ?? '').length !== 11;
    const resposta = await confirmarAcao({
      mensagem: `Salvar o acesso de ${form.nome}?`,
      detalhes: [
        `Pessoa de Servidores: ${form.nome}`,
        `Sistema(s): ${form.sistemas.join(' e ')} · Situação: ${form.situacao}`,
        semCpf
          ? 'Sem CPF: fica pendente, sem login no SIGEIA-AUTH. Complete o CPF em Servidores.'
          : 'Com CPF: perfil vinculado; a senha é criada pela pessoa pelo link de identidade.',
      ],
      rotuloConfirmar: 'Confirmar e salvar',
    });
    if (!resposta.confirmado) return;
    setSalvando(true);
    iniciarProcessando();
    const res = await salvarUsuario(form);
    pararProcessando();
    setSalvando(false);
    if (!res.success) { mostrarToast(res.error || 'Erro ao salvar o usuário.', 'error'); return; }
    mostrarToast(res.aviso || 'Usuário salvo e vinculado à pessoa.', res.aviso ? 'warning' : 'success');
    setForm(null);
    await carregar();
  };

  const gerarLink = async (usuario: UsuarioAcesso) => {
    const pessoa = servidores.find((x) => x.id === usuario.servidorId);
    const pendencias = [
      ...(somenteDigitos(pessoa?.documento || usuario.documento).length !== 11
        ? ['CPF em Servidores'] : []),
      ...(!(pessoa?.dataNascimento || usuario.dataNascimento)
        ? ['data de nascimento em Servidores'] : []),
      ...(!(pessoa?.email || usuario.email) ? ['e-mail em Servidores'] : []),
    ];
    if (pendencias.length) {
      mostrarToast(
        `Falta completar ${pendencias.join(', ')} para gerar o link de ${usuario.nome}.`,
        'error',
      );
      return;
    }
    const resposta = await confirmarAcao({
      mensagem: `Gerar link para ${usuario.nome} criar/redefinir a senha?`,
      detalhes: [
        'O link será copiado numa mensagem pronta para você analisar e enviar.',
        'Vale por 30 minutos, uma única vez. A pessoa confirma CPF, nome, nascimento e perguntas censuradas e cria a senha, ativando o SIGEIA-AUTH.',
        'Gerar um link novo bloqueia o anterior.',
      ],
      rotuloConfirmar: 'Gerar link',
    });
    if (!resposta.confirmado) return;
    iniciarProcessando();
    const res = await gerarLinkRedefinicao(activeSchool.id, usuario.id);
    pararProcessando();
    if (!res.success) { mostrarToast(res.error || 'Não foi possível gerar o link.', 'error'); return; }
    setMensagemLink(res.mensagem);
    try {
      await navigator.clipboard.writeText(res.mensagem);
      mostrarToast('Mensagem com o link copiada. Confira antes de enviar.', 'success');
    } catch {
      mostrarToast('Link gerado. Copie a mensagem abaixo antes de enviar.', 'warning');
    }
    await carregar();
  };

  const filtradas = useMemo(() => pessoas.filter(({ servidor, estadoAcesso }) => {
    const texto = `${servidor.nome} ${servidor.documento} ${(servidor.cargos ?? []).join(' ')}`
      .toLocaleLowerCase('pt-BR');
    return texto.includes(busca.trim().toLocaleLowerCase('pt-BR'))
      && (!filtroEstado || estadoAcesso === filtroEstado);
  }), [pessoas, busca, filtroEstado]);

  if (carregando) return <CarregandoPadrao tela="Usuários" className="my-6" />;

  if (!form) {
    return (
      <div className="space-y-4 pb-24">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-black tracking-tight text-slate-900">Usuários</h1>
            <p className="text-xs font-semibold text-slate-600">
              Pessoa de Servidores → usuário → perfil → SIGEIA-AUTH · {pessoas.length} pessoa(s)
            </p>
          </div>
          <button type="button" onClick={() => abrir()}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#12A437] px-4 text-xs font-extrabold text-white">
            <Plus className="h-4 w-4" /> Novo usuário
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ['Falta CPF', contagens.faltaCpf],
            ['Falta ativar', contagens.faltaAtivar],
            ['Convite pendente', contagens.convite],
            ['Já acessa', contagens.acessa],
          ].map(([rotuloEstado, total]) => (
            <button key={rotuloEstado} type="button"
              onClick={() => setFiltroEstado(filtroEstado === rotuloEstado ? '' : String(rotuloEstado))}
              className={`${cartao} text-left ${filtroEstado === rotuloEstado ? 'border-[#12A437]' : ''}`}>
              <span className="block text-2xl font-black text-[#0C326F]">{total}</span>
              <span className="text-xs font-extrabold text-slate-600">{rotuloEstado}</span>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_220px]">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)}
              placeholder="Pesquisar pessoa, CPF ou cargo" className={`${campo} pl-9`} />
          </label>
          <select className={campo} value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)}>
            <option value="">Todos os estados de acesso</option>
            <option>Falta CPF</option>
            <option>Falta ativar</option>
            <option>Convite pendente</option>
            <option>Já acessa</option>
          </select>
        </div>

        {mensagemLink && (
          <section className={`${cartao} space-y-3`}>
            <p className="text-xs font-black uppercase tracking-wide text-[#0C326F]">
              Mensagem pronta para analisar e enviar
            </p>
            <textarea className={`${campo} min-h-28`} data-preserve-case readOnly value={mensagemLink} />
            <button type="button"
              onClick={() => void navigator.clipboard.writeText(mensagemLink)
                .then(() => mostrarToast('Mensagem copiada.', 'success'))
                .catch(() => mostrarToast('Não foi possível copiar. Selecione o texto e copie.', 'warning'))}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#0C326F] px-4 text-xs font-extrabold text-white">
              <Copy className="h-4 w-4" /> Copiar mensagem
            </button>
          </section>
        )}

        {servidores.length === 0 ? (
          <div className={`${cartao} text-center text-sm font-bold text-slate-700`}>
            Nenhuma pessoa em Servidores. Crie a pessoa em Servidores primeiro;
            depois selecione ela aqui para dar acesso.
          </div>
        ) : filtradas.length === 0 ? (
          <div className={`${cartao} text-center text-sm font-bold text-slate-700`}>
            Nenhuma pessoa encontrada.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filtradas.map(({ servidor, usuario, estadoAcesso }) => (
              <article key={servidor.id} className={cartao}>
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0 truncate text-sm font-black text-slate-900">{servidor.nome}</span>
                  <button type="button" aria-label={`Editar acesso de ${servidor.nome}`}
                    onClick={() => abrir(servidor, usuario)}
                    className="p-1 text-[#0C326F]"><Pencil className="h-4 w-4" /></button>
                </div>
                <p className="mt-1 text-xs font-semibold text-slate-600">
                  {servidor.documento ? formatarDocumento(servidor.documento) : 'CPF pendente'}
                  {' · '}{(servidor.cargos ?? []).join(' · ') || 'Sem cargo'}
                </p>
                <p className="mt-2 flex flex-wrap gap-1 text-[11px] font-black">
                  <span className={`rounded-full px-2 py-0.5 ${
                    estadoAcesso === 'Já acessa' ? 'bg-emerald-100 text-emerald-800'
                    : estadoAcesso === 'Falta CPF' ? 'bg-red-100 text-red-800'
                    : 'bg-amber-100 text-amber-900'}`}>{estadoAcesso}</span>
                  {usuario && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">
                      {(usuario.sistemas ?? []).join(' e ')} · {usuario.situacao}
                    </span>
                  )}
                </p>
                {usuario && estadoAcesso !== 'Falta CPF' ? (
                  <button type="button" disabled={usuario.situacao !== 'Ativo'}
                    onClick={() => void gerarLink(usuario)}
                    className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#0C326F]/30 px-3 text-xs font-extrabold text-[#0C326F] disabled:border-slate-200 disabled:text-slate-400">
                    <Link2 className="h-4 w-4" />
                    {estadoAcesso === 'Já acessa' ? 'Link de redefinir senha' : 'Gerar link e ativar'}
                  </button>
                ) : (
                  <button type="button" onClick={() => abrir(servidor, usuario)}
                    className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#0C326F]/30 px-3 text-xs font-extrabold text-[#0C326F]">
                    <Pencil className="h-4 w-4" />
                    {usuario ? 'Editar usuário' : 'Selecionar e dar acesso'}
                  </button>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    );
  }

  const semCpf = somenteDigitos(pessoaSelecionada?.documento ?? '').length !== 11;
  return (
    <div className="space-y-4 pb-28">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => setForm(null)}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-xs font-extrabold text-[#0C326F]">
          <ArrowLeft className="h-4 w-4" /> Voltar
        </button>
        <h1 className="min-w-0 flex-1 truncate text-xl font-black tracking-tight text-slate-900">
          {form.id ? 'Editar usuário' : 'Novo usuário'}
        </h1>
      </div>

      <section className={`${cartao} space-y-4`}>
        <label className="block">
          <span className={rotulo}>Pessoa de Servidores *</span>
          <select className={campo} value={form.servidorId}
            onChange={(e) => selecionarPessoa(e.target.value)}>
            <option value="">Selecione a pessoa</option>
            {servidores.map((servidor) => (
              <option key={servidor.id} value={servidor.id}>
                {servidor.nome} · {(servidor.cargos ?? []).join(' · ') || 'Sem cargo'}
                {somenteDigitos(servidor.documento).length === 11 ? '' : ' · CPF pendente'}
              </option>
            ))}
          </select>
        </label>
        <p className="rounded-xl bg-[#eef4fb] p-3 text-xs font-bold text-slate-700">
          Primeiro a pessoa em Servidores, depois o usuário aqui selecionando a pessoa.
          Nome, CPF, nascimento e e-mail vêm de Servidores, sem usuário solto.
        </p>

        {pessoaSelecionada && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div><span className={rotulo}>Nome completo</span>
              <p className="text-sm font-extrabold text-slate-900">{pessoaSelecionada.nome}</p></div>
            <div><span className={rotulo}>CPF</span>
              <p className="text-sm font-extrabold text-slate-900">
                {pessoaSelecionada.documento ? formatarDocumento(pessoaSelecionada.documento) : 'CPF pendente'}
              </p></div>
            <div><span className={rotulo}>Estado de acesso</span>
              <p className="text-sm font-extrabold text-slate-900">{form.estadoAcesso ?? (semCpf ? 'Falta CPF' : 'Falta ativar')}</p></div>
          </div>
        )}
        {pessoaSelecionada && (semCpf || !pessoaSelecionada.dataNascimento || !pessoaSelecionada.email) && (
          <p className="rounded-xl bg-amber-50 p-3 text-xs font-bold text-amber-900">
            Para gerar o link e ativar o SIGEIA-AUTH, falta completar em Servidores:{' '}
            {[
              ...(semCpf ? ['CPF'] : []),
              ...(!pessoaSelecionada.dataNascimento ? ['data de nascimento'] : []),
              ...(!pessoaSelecionada.email ? ['e-mail'] : []),
            ].join(', ')}.
          </p>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label><span className={rotulo}>Situação</span>
            <select className={campo} value={form.situacao}
              onChange={(e) => mudar({ situacao: e.target.value })}>
              {SITUACOES_PESSOA.map((situacao) => <option key={situacao}>{situacao}</option>)}
            </select></label>
        </div>

        <div>
          <span className={rotulo}>Sistema designado *</span>
          <div className="flex flex-wrap gap-2">
            {['SIREDE', 'SIDEGE'].map((sistema) => {
              const marcado = form.sistemas.includes(sistema);
              return (
                <button key={sistema} type="button" aria-pressed={marcado}
                  onClick={() => mudar({
                    sistemas: marcado
                      ? form.sistemas.filter((s) => s !== sistema)
                      : [...form.sistemas, sistema],
                  })}
                  className={`min-h-11 rounded-xl px-5 text-xs font-extrabold ${
                    marcado ? 'bg-[#12A437] text-white' : 'border border-slate-300 bg-white text-[#0C326F]'}`}>
                  {sistema}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] font-semibold text-slate-500">
            Professor entra no SIDEGE; gestor, secretário, supervisor e coordenador
            entram no SIREDE. O login é pelo CPF no SIGEIA-AUTH.
          </p>
        </div>
      </section>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 p-3 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <span className="min-w-0 flex-1 text-xs font-extrabold text-slate-700">
            <span className="block truncate">{form.nome || 'Selecione a pessoa'}</span>
            {faltando.length > 0 && <span className="block font-bold text-red-700">Falta: {faltando.join(' · ')}</span>}
          </span>
          <button type="button" disabled={!alterado || salvando || faltando.length > 0} onClick={() => void salvar()}
            className="min-h-11 rounded-xl bg-[#12A437] px-5 text-xs font-extrabold text-white disabled:bg-slate-300">
            Salvar usuário
          </button>
        </div>
      </div>
    </div>
  );
};


// Editar usuário nunca pode virar tela branca: se algo falhar na
// tela, mostra o erro com botão de voltar/recarregar.
class UsuariosErrorBoundary extends React.Component<
  { children: React.ReactNode }, { erro: string }
> {
  declare props: { children: React.ReactNode };
  state = { erro: '' };
  static getDerivedStateFromError(error: Error) {
    return { erro: error?.message || 'Erro ao abrir Usuários.' };
  }
  render() {
    if (!this.state.erro) return this.props.children;
    return (
      <div className="space-y-4 pb-24">
        <section className={cartao}>
          <h1 className="text-xl font-black tracking-tight text-slate-900">Usuários</h1>
          <p className="mt-2 text-sm font-bold text-red-700">
            Não foi possível abrir esta tela: {this.state.erro}
          </p>
          <button type="button" onClick={() => window.location.reload()}
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#0C326F] px-4 text-xs font-extrabold text-white">
            Recarregar a tela
          </button>
        </section>
      </div>
    );
  }
}

export const UsuariosMain: React.FC<Props> = (props) => (
  <UsuariosErrorBoundary>
    <UsuariosMainInterno {...props} />
  </UsuariosErrorBoundary>
);
