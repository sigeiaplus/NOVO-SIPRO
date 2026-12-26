import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Copy, Link2, Pencil, Plus, Search } from 'lucide-react';
import type { School } from '../../types/student';
import {
  SITUACOES_PESSOA, cnpjValido, cpfValido, fetchServidores, fetchUsuarios,
  formatarDocumento, gerarLinkRedefinicao, salvarUsuario, sistemasPeloCargo,
  somenteDigitos, usuarioVazio, type Servidor, type UsuarioAcesso,
} from '../../lib/servidoresUsuariosApi';
import { confirmarAcao, iniciarProcessando, mostrarToast, pararProcessando } from '../../lib/toastGlobal';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';

const campo =
  'min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-[#0C326F]';
const rotulo = 'mb-1 block text-[11px] font-black uppercase tracking-wide text-slate-600';
const campoInvalido = (i: boolean) => i ? ' border-red-500 ring-2 ring-red-100' : '';
const cartao = 'rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5';

interface Props {
  activeSchool: School;
  onShowToast?: (m: string, tipo?: string) => void;
}

export const UsuariosMain: React.FC<Props> = ({ activeSchool }) => {
  const [carregando, setCarregando] = useState(true);
  const [usuarios, setUsuarios] = useState<UsuarioAcesso[]>([]);
  const [servidores, setServidores] = useState<Servidor[]>([]);
  const [busca, setBusca] = useState('');
  const [filtroSituacao, setFiltroSituacao] = useState('');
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

  const abrir = (usuario?: UsuarioAcesso) => {
    const base = usuario ? { ...usuario } : usuarioVazio(activeSchool.id);
    setForm(base);
    setInicial(JSON.stringify(base));
    setMensagemLink('');
  };

  const mudar = (patch: Partial<UsuarioAcesso>) =>
    setForm((atual) => (atual ? { ...atual, ...patch } : atual));

  const servidorDoDocumento = useMemo(() => {
    if (!form) return null;
    const documento = somenteDigitos(form.documento);
    return servidores.find((s) => s.documento === documento) ?? null;
  }, [form, servidores]);

  const aplicarDocumento = (documentoDigitado: string) => {
    const documento = somenteDigitos(documentoDigitado);
    const servidor = servidores.find((s) => s.documento === documento);
    if (servidor) {
      mudar({
        documento,
        servidorId: servidor.id,
        nome: servidor.nome,
        dataNascimento: servidor.dataNascimento || '',
        cargos: servidor.cargos,
        email: servidor.email,
        sistemas: form?.sistemas.length ? form.sistemas : sistemasPeloCargo(servidor.cargos),
      });
    } else {
      mudar({ documento, servidorId: '', cargos: [] });
    }
  };

  const alterado = !!form && JSON.stringify(form) !== inicial;
  const documentoValido = !!form && (somenteDigitos(form.documento).length === 11
    ? cpfValido(form.documento) : somenteDigitos(form.documento).length === 14
      ? cnpjValido(form.documento) : false);
  const faltando: string[] = !form ? [] : [
    ...(!documentoValido ? ['CPF ou CNPJ válido'] : []),
    ...(!form.nome.trim() ? ['nome completo'] : []),
    ...(!servidorDoDocumento && !form.dataNascimento ? ['data de nascimento'] : []),
    ...(form.sistemas.length === 0 ? ['SIREDE, SIDEGE ou os dois'] : []),
  ];

  const salvar = async () => {
    if (!form || salvando) return;
    const documento = somenteDigitos(form.documento);
    const valido = documento.length === 11 ? cpfValido(documento)
      : documento.length === 14 ? cnpjValido(documento) : false;
    if (!valido) { mostrarToast('Informe um CPF ou CNPJ válido.', 'warning'); return; }
    if (!form.nome.trim()) { mostrarToast('Informe o nome da pessoa.', 'warning'); return; }
    if (!servidorDoDocumento && !form.dataNascimento) {
      mostrarToast('Pessoa não encontrada em Servidores: informe nome e data de nascimento.', 'warning');
      return;
    }
    if (form.sistemas.length === 0) {
      mostrarToast('Selecione SIREDE, SIDEGE ou os dois.', 'warning');
      return;
    }
    const resposta = await confirmarAcao({
      mensagem: form.id ? `Salvar o acesso de ${form.nome}?` : `Dar acesso ao SIGEIA para ${form.nome}?`,
      detalhes: [
        `Sistema(s): ${form.sistemas.join(' e ')}`,
        `Situação: ${form.situacao}`,
        documento.length === 14
          ? 'CNPJ fica registrado sem login: o acesso é por CPF da pessoa responsável.'
          : 'O login é pelo CPF; a senha é definida pela própria pessoa pelo link.',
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
    mostrarToast(res.aviso || (form.id ? 'Usuário atualizado.' : 'Acesso registrado.'), res.aviso ? 'warning' : 'success');
    setForm(null);
    await carregar();
  };

  const gerarLink = async (usuario: UsuarioAcesso) => {
    const resposta = await confirmarAcao({
      mensagem: `Gerar link de redefinição de senha para ${usuario.nome}?`,
      detalhes: [
        'O link será copiado numa mensagem pronta para você analisar e enviar.',
        'Vale por 30 minutos, uma única vez. Ao abrir, a pessoa confirma CPF, nome, nascimento e perguntas censuradas antes de criar a nova senha.',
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
  };

  const filtrados = useMemo(() => usuarios.filter((u) => {
    const texto = `${u.nome} ${u.documento} ${u.sistemas.join(' ')}`.toLocaleLowerCase('pt-BR');
    return texto.includes(busca.trim().toLocaleLowerCase('pt-BR'))
      && (!filtroSituacao || u.situacao === filtroSituacao);
  }), [usuarios, busca, filtroSituacao]);

  if (carregando) return <CarregandoPadrao tela="Usuários" className="my-6" />;

  if (!form) {
    return (
      <div className="space-y-4 pb-24">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-black tracking-tight text-slate-900">Usuários</h1>
            <p className="text-xs font-semibold text-slate-600">
              Acesso ao SIGEIA, só SIREDE e SIDEGE · {usuarios.length} usuário(s)
            </p>
          </div>
          <button type="button" onClick={() => abrir()}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#12A437] px-4 text-xs font-extrabold text-white">
            <Plus className="h-4 w-4" /> Novo usuário
          </button>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_220px]">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)}
              placeholder="Pesquisar nome, CPF ou CNPJ" className={`${campo} pl-9`} />
          </label>
          <select className={campo} value={filtroSituacao} onChange={(e) => setFiltroSituacao(e.target.value)}>
            <option value="">Todas as situações</option>
            {SITUACOES_PESSOA.map((s) => <option key={s}>{s}</option>)}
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

        {filtrados.length === 0 ? (
          <div className={`${cartao} text-center text-sm font-bold text-slate-700`}>
            Nenhum usuário encontrado.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filtrados.map((usuario) => (
              <article key={usuario.id} className={cartao}>
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0 truncate text-sm font-black text-slate-900">{usuario.nome}</span>
                  <button type="button" aria-label={`Editar ${usuario.nome}`} onClick={() => abrir(usuario)}
                    className="p-1 text-[#0C326F]"><Pencil className="h-4 w-4" /></button>
                </div>
                <p className="mt-1 text-xs font-semibold text-slate-600">
                  {formatarDocumento(usuario.documento)} · {usuario.sistemas.join(' e ')}
                </p>
                <p className="mt-2 text-[11px] font-bold text-slate-500">{usuario.situacao}</p>
                <button type="button" disabled={usuario.situacao !== 'Ativo'}
                  onClick={() => void gerarLink(usuario)}
                  className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#0C326F]/30 px-3 text-xs font-extrabold text-[#0C326F] disabled:border-slate-200 disabled:text-slate-400">
                  <Link2 className="h-4 w-4" /> Link de redefinir senha
                </button>
              </article>
            ))}
          </div>
        )}
      </div>
    );
  }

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
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label><span className={rotulo}>CPF/CNPJ cadastrado em Servidores *</span>
            <input className={`${campo}${campoInvalido(!documentoValido)}`} aria-invalid={!documentoValido}
              inputMode="numeric" data-preserve-case
              value={formatarDocumento(form.documento)}
              onChange={(e) => aplicarDocumento(e.target.value)} /></label>
          <label className="sm:col-span-2"><span className={rotulo}>Nome completo *</span>
            <input className={`${campo}${campoInvalido(!form.nome.trim())}`} aria-invalid={!form.nome.trim()} value={form.nome} onChange={(e) => mudar({ nome: e.target.value })} /></label>
          <label><span className={rotulo}>Data de nascimento{servidorDoDocumento ? '' : ' *'}</span>
            <input className={campo} type="date" value={form.dataNascimento}
              onChange={(e) => mudar({ dataNascimento: e.target.value })} /></label>
          <label><span className={rotulo}>E-mail</span>
            <input className={campo} type="email" data-preserve-case autoComplete="email"
              value={form.email} onChange={(e) => mudar({ email: e.target.value })} /></label>
          <label><span className={rotulo}>Situação</span>
            <select className={campo} value={form.situacao}
              onChange={(e) => mudar({ situacao: e.target.value })}>
              {SITUACOES_PESSOA.map((situacao) => <option key={situacao}>{situacao}</option>)}
            </select></label>
        </div>

        {servidorDoDocumento ? (
          <p className="rounded-xl bg-[#eef4fb] p-3 text-xs font-bold text-slate-700">
            Pessoa encontrada em Servidores: {servidorDoDocumento.cargos.join(' · ') || 'sem cargo'}.
            Sistema sugerido pelo cargo; você pode ajustar abaixo.
          </p>
        ) : somenteDigitos(form.documento).length >= 11 ? (
          <p className="rounded-xl bg-amber-50 p-3 text-xs font-bold text-amber-900">
            Pessoa não encontrada em Servidores. Confira nome e data de nascimento.
          </p>
        ) : null}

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
            Professor entra no SIDEGE; gestor, secretário, supervisor e coordenador entram no
            SIREDE. O ajuste manual vale só para SIREDE e SIDEGE.
          </p>
        </div>
      </section>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 p-3 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <span className="min-w-0 flex-1 text-xs font-extrabold text-slate-700">
            <span className="block truncate">{form.nome || 'Novo usuário'}</span>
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
