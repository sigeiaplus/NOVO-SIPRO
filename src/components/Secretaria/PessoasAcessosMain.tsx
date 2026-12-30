import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Copy, KeyRound, Link2, Pencil, Plus, Search } from 'lucide-react';
import type { School } from '../../types/student';
import {
  CARGOS_SERVIDOR, ESTADOS_CIVIS, FORMACOES_TIPO, SITUACOES_PESSOA, TURNOS_SERVIDOR,
  UFS_NATURALIDADE, VINCULOS_SERVIDOR, cnpjValido, cpfValido, fetchServidores,
  fetchUsuarios, formatarDocumento, gerarLinkRedefinicao, gerarSenhaTemporaria,
  salvarServidor, salvarUsuario, servidorVazio, sistemasPeloCargo, somenteDigitos,
  type Servidor, type UsuarioAcesso,
} from '../../lib/servidoresUsuariosApi';
import { confirmarAcao, iniciarProcessando, mostrarToast, pararProcessando } from '../../lib/toastGlobal';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';
import { fetchAddressByCep, formatMaskedCep } from '../../utils/codeAndDateUtils';

const campo =
  'min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-[#0C326F]';
const rotulo = 'mb-1 block text-[11px] font-black uppercase tracking-wide text-slate-600';
const campoInvalido = (i: boolean) => (i ? ' border-red-500 ring-2 ring-red-100' : '');
const cartao = 'rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5';
const botaoSecundario =
  'inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#0C326F]/30 px-3 text-xs font-extrabold text-[#0C326F] disabled:border-slate-200 disabled:text-slate-400';

interface Props {
  activeSchool: School;
  onShowToast?: (m: string, tipo?: string) => void;
}

const dataBr = (iso: string) => {
  const [ano, mes, dia] = String(iso ?? '').split('-');
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : '';
};

// Pessoas e Acessos: Servidores + Usuários numa tela só (decisão de
// Henrique em 2026-12-29). A lista é de pessoas da escola conectada;
// o cadastro anda em 3 etapas: 1) pessoa/dados pessoais, 2) vínculo
// profissional e sistema designado, 3) habilitar login (link de
// ativação existente ou senha temporária gerada no servidor). As
// tabelas continuam separadas e fechadas; sem usuário solto e CNPJ
// sem login.
const PessoasAcessosInterno: React.FC<Props> = ({ activeSchool }) => {
  const [carregando, setCarregando] = useState(true);
  const [servidores, setServidores] = useState<Servidor[]>([]);
  const [usuarios, setUsuarios] = useState<UsuarioAcesso[]>([]);
  const [busca, setBusca] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('');
  const [filtroCargo, setFiltroCargo] = useState('');
  const [form, setForm] = useState<Servidor | null>(null);
  const [etapa, setEtapa] = useState<1 | 2 | 3>(1);
  const [sistemas, setSistemas] = useState<string[]>([]);
  const [sistemasManual, setSistemasManual] = useState(false);
  const [usuarioId, setUsuarioId] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [mensagemLink, setMensagemLink] = useState('');
  const [senhaTemporaria, setSenhaTemporaria] = useState('');
  const [mensagemSenha, setMensagemSenha] = useState('');

  const carregar = useCallback(async (silencioso = false) => {
    if (!silencioso) setCarregando(true);
    const [s, u] = await Promise.all([
      fetchServidores(activeSchool.id),
      fetchUsuarios(activeSchool.id),
    ]);
    setServidores(s.data);
    setUsuarios(u.data);
    if (s.error) mostrarToast(s.error, 'error');
    else if (u.error) mostrarToast(u.error, 'error');
    if (!silencioso) setCarregando(false);
  }, [activeSchool.id]);

  useEffect(() => { void carregar(); }, [carregar]);

  const pessoas = useMemo(() => servidores.map((servidor) => {
    const usuario = usuarios.find((u) => u.servidorId === servidor.id);
    const estadoAcesso = servidor.tipoDocumento === 'CNPJ'
      ? 'CNPJ sem login'
      : usuario?.estadoAcesso
        ?? (somenteDigitos(servidor.documento).length === 11 ? 'Falta ativar' : 'Falta CPF');
    return { servidor, usuario, estadoAcesso };
  }), [servidores, usuarios]);

  const contagens = useMemo(() => ({
    faltaCpf: pessoas.filter((p) => p.estadoAcesso === 'Falta CPF').length,
    faltaAtivar: pessoas.filter((p) => p.estadoAcesso === 'Falta ativar').length,
    convite: pessoas.filter((p) => p.estadoAcesso === 'Convite pendente').length,
    acessa: pessoas.filter((p) => p.estadoAcesso === 'Já acessa').length,
  }), [pessoas]);

  const filtradas = useMemo(() => pessoas.filter(({ servidor, estadoAcesso }) => {
    const texto = `${servidor.nome} ${servidor.nomeFantasia} ${servidor.documento} ${(servidor.cargos ?? []).join(' ')}`
      .toLocaleLowerCase('pt-BR');
    const termo = busca.trim().toLocaleLowerCase('pt-BR');
    const termoDigitos = somenteDigitos(busca);
    return (texto.includes(termo)
      || (termoDigitos.length >= 3 && somenteDigitos(servidor.documento).includes(termoDigitos)))
      && (!filtroEstado || estadoAcesso === filtroEstado)
      && (!filtroCargo || (servidor.cargos ?? []).includes(filtroCargo));
  }), [pessoas, busca, filtroEstado, filtroCargo]);

  const abrir = (servidor?: Servidor, usuario?: UsuarioAcesso) => {
    const base = servidor
      ? (JSON.parse(JSON.stringify(servidor)) as Servidor)
      : servidorVazio(activeSchool.id);
    setForm(base);
    setEtapa(1);
    setUsuarioId(usuario?.id ?? '');
    const sistemasExistentes = usuario?.sistemas?.length ? usuario.sistemas : null;
    setSistemas(sistemasExistentes ?? sistemasPeloCargo(base.cargos));
    setSistemasManual(Boolean(sistemasExistentes));
    setMensagemLink('');
    setSenhaTemporaria('');
    setMensagemSenha('');
    requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'auto' }));
  };

  const mudar = (patch: Partial<Servidor>) =>
    setForm((atual) => (atual ? { ...atual, ...patch } : atual));

  const alternarLista = (chave: 'cargos' | 'turnos', valor: string) => {
    if (!form) return;
    const nova = form[chave].includes(valor)
      ? form[chave].filter((v) => v !== valor)
      : [...form[chave], valor];
    mudar({ [chave]: nova } as Partial<Servidor>);
    // Sistema designado acompanha o cargo até a secretaria mexer nele.
    if (chave === 'cargos' && !sistemasManual) setSistemas(sistemasPeloCargo(nova));
  };

  const alternarSistema = (sistema: string) => {
    setSistemasManual(true);
    setSistemas((atual) => (atual.includes(sistema)
      ? atual.filter((s) => s !== sistema)
      : [...atual, sistema]));
  };

  const faltandoEtapa1: string[] = !form ? [] : [
    ...(!form.nome.trim() ? [form.tipoDocumento === 'CPF' ? 'nome completo' : 'razão social'] : []),
    ...(form.documento && !(form.tipoDocumento === 'CPF' ? cpfValido(form.documento) : cnpjValido(form.documento))
      ? [`${form.tipoDocumento} válido`] : []),
    ...(form.tipoDocumento === 'CPF' && form.documento && !form.dataNascimento
      ? ['data de nascimento'] : []),
    ...(form.tipoDocumento === 'CNPJ' && form.socioAdministrador.cpf
      && !cpfValido(form.socioAdministrador.cpf) ? ['CPF válido do sócio/administrador'] : []),
    ...(form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())
      ? ['e-mail válido'] : []),
    ...([form.telefone1, form.telefone2].some((t) => t.trim()
      && ![10, 11].includes(somenteDigitos(t).length)) ? ['telefone válido com DDD'] : []),
  ];
  const faltandoEtapa2: string[] = !form ? [] : [
    ...(form.cargos.length === 0 ? ['ao menos um cargo'] : []),
  ];

  const continuar = () => {
    const faltando = etapa === 1 ? faltandoEtapa1 : faltandoEtapa2;
    if (faltando.length) {
      mostrarToast(`Falta: ${faltando.join(' · ')}.`, 'warning');
      return;
    }
    setEtapa(etapa === 1 ? 2 : 3);
    requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'auto' }));
  };

  const temCpf = !!form && form.tipoDocumento === 'CPF'
    && somenteDigitos(form.documento).length === 11;
  const usuarioAtual = usuarios.find((u) => u.id === usuarioId);
  const estadoAtual = !form ? ''
    : form.tipoDocumento === 'CNPJ' ? 'CNPJ sem login'
    : usuarioAtual?.estadoAcesso ?? (temCpf ? 'Falta ativar' : 'Falta CPF');

  const salvar = async () => {
    if (!form || salvando) return;
    const faltando = [...faltandoEtapa1, ...faltandoEtapa2];
    if (faltando.length) {
      mostrarToast(`Falta: ${faltando.join(' · ')}.`, 'warning');
      setEtapa(faltandoEtapa1.length ? 1 : 2);
      return;
    }
    const comLogin = form.tipoDocumento === 'CPF' && sistemas.length > 0;
    const resposta = await confirmarAcao({
      mensagem: form.id ? `Salvar as alterações de ${form.nome}?` : `Cadastrar ${form.nome}?`,
      detalhes: [
        form.documento
          ? `${form.tipoDocumento}: ${formatarDocumento(form.documento)}`
          : 'CPF pendente: sem login no SIGEIA-AUTH até completar.',
        `Cargo(s): ${form.cargos.join(', ')} · Situação: ${form.situacao}`,
        form.tipoDocumento === 'CNPJ'
          ? 'CNPJ sem login: o acesso ao SIGEIA é por CPF da pessoa responsável.'
          : comLogin
            ? `Sistema(s): ${sistemas.join(' e ')}. O login é pelo CPF no SIGEIA-AUTH.`
            : 'Sem sistema designado: a pessoa fica salva sem login.',
      ],
      rotuloConfirmar: 'Confirmar e salvar',
    });
    if (!resposta.confirmado) return;
    setSalvando(true);
    iniciarProcessando();
    const resPessoa = await salvarServidor(form);
    if (!resPessoa.success || !resPessoa.servidor) {
      pararProcessando();
      setSalvando(false);
      mostrarToast(resPessoa.error || 'Erro ao salvar a pessoa.', 'error');
      return;
    }
    const pessoaSalva = resPessoa.servidor;
    setForm(pessoaSalva);
    if (comLogin) {
      const resUsuario = await salvarUsuario({
        id: usuarioId,
        escolaId: activeSchool.id,
        servidorId: pessoaSalva.id,
        nome: pessoaSalva.nome,
        documento: pessoaSalva.documento,
        dataNascimento: pessoaSalva.dataNascimento,
        sistemas,
        situacao: pessoaSalva.situacao,
        cargos: pessoaSalva.cargos,
        email: pessoaSalva.email,
      });
      pararProcessando();
      setSalvando(false);
      if (!resUsuario.success) {
        mostrarToast(
          `Pessoa salva, mas o acesso não: ${resUsuario.error || 'tente salvar de novo.'}`,
          'error',
        );
        await carregar(true);
        return;
      }
      if (resUsuario.usuario?.id) setUsuarioId(resUsuario.usuario.id);
      mostrarToast(
        resUsuario.aviso || 'Pessoa e acesso salvos. Agora gere o link ou a senha temporária.',
        resUsuario.aviso ? 'warning' : 'success',
      );
    } else {
      pararProcessando();
      setSalvando(false);
      mostrarToast('Pessoa salva sem login.', 'success');
    }
    await carregar(true);
  };

  const copiar = async (texto: string, aviso: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      mostrarToast(aviso, 'success');
    } catch {
      mostrarToast('Não foi possível copiar. Selecione o texto e copie.', 'warning');
    }
  };

  const gerarLink = async () => {
    if (!form || !usuarioId) return;
    if (!temCpf || !form.dataNascimento) {
      mostrarToast('Falta completar CPF e data de nascimento na etapa 1 para gerar o link.', 'error');
      return;
    }
    const resposta = await confirmarAcao({
      mensagem: `Gerar link para ${form.nome} criar/redefinir a senha?`,
      detalhes: [
        'O link será copiado numa mensagem pronta para você analisar e enviar.',
        'Vale por 30 minutos, uma única vez. A pessoa confirma CPF, nome, nascimento e perguntas censuradas e cria a senha, ativando o SIGEIA-AUTH.',
        'Gerar um link novo bloqueia o anterior.',
      ],
      rotuloConfirmar: 'Gerar link',
    });
    if (!resposta.confirmado) return;
    iniciarProcessando();
    const res = await gerarLinkRedefinicao(activeSchool.id, usuarioId);
    pararProcessando();
    if (!res.success) {
      mostrarToast(res.error || 'Não foi possível gerar o link.', 'error');
      return;
    }
    setMensagemLink(res.mensagem);
    await copiar(res.mensagem, 'Mensagem com o link copiada. Confira antes de enviar.');
    await carregar(true);
  };

  const gerarSenha = async () => {
    if (!form || !usuarioId) return;
    if (!temCpf) {
      mostrarToast('Falta o CPF na etapa 1: sem CPF não há login no SIGEIA-AUTH.', 'error');
      return;
    }
    const resposta = await confirmarAcao({
      mensagem: `Gerar senha temporária para ${form.nome}?`,
      detalhes: [
        'A senha é gerada no servidor e aparece uma única vez nesta tela, para você copiar e entregar à pessoa.',
        estadoAtual === 'Já acessa'
          ? 'Atenção: a senha atual da pessoa deixa de valer e vale só a temporária.'
          : 'A conta de acesso é criada/ativada com essa senha.',
        'No primeiro acesso, o SIGEIA-AUTH pede para a pessoa trocar a senha (ela pode adiar com "Mais tarde").',
      ],
      rotuloConfirmar: 'Gerar senha temporária',
    });
    if (!resposta.confirmado) return;
    iniciarProcessando();
    const res = await gerarSenhaTemporaria(activeSchool.id, usuarioId);
    pararProcessando();
    if (!res.success || !res.senhaTemporaria) {
      mostrarToast(res.error || 'Não foi possível gerar a senha temporária.', 'error');
      return;
    }
    setSenhaTemporaria(res.senhaTemporaria);
    setMensagemSenha(res.mensagem);
    await copiar(res.mensagem, 'Mensagem com a senha temporária copiada. Confira antes de enviar.');
    await carregar(true);
  };

  if (carregando) return <CarregandoPadrao tela="Pessoas e Acessos" className="my-6" />;

  if (!form) {
    return (
      <div className="space-y-4 pb-24">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-black tracking-tight text-slate-900">Pessoas e Acessos</h1>
            <p className="text-xs font-semibold text-slate-600">
              Servidores e acesso ao SIGEIA numa lista só · {pessoas.length} pessoa(s) nesta escola
            </p>
          </div>
          <button type="button" onClick={() => abrir()}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#12A437] px-4 text-xs font-extrabold text-white">
            <Plus className="h-4 w-4" /> Nova pessoa
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {([
            ['Falta CPF', contagens.faltaCpf],
            ['Falta ativar', contagens.faltaAtivar],
            ['Convite pendente', contagens.convite],
            ['Já acessa', contagens.acessa],
          ] as const).map(([rotuloEstado, total]) => (
            <button key={rotuloEstado} type="button"
              onClick={() => setFiltroEstado(filtroEstado === rotuloEstado ? '' : rotuloEstado)}
              className={`${cartao} text-left ${filtroEstado === rotuloEstado ? 'border-[#12A437]' : ''}`}>
              <span className="block text-2xl font-black text-[#0C326F]">{total}</span>
              <span className="text-xs font-extrabold text-slate-600">{rotuloEstado}</span>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_220px_260px]">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)}
              placeholder="Pesquisar nome, CPF ou cargo" className={`${campo} pl-9`} />
          </label>
          <select className={campo} value={filtroEstado}
            onChange={(e) => setFiltroEstado(e.target.value)}>
            <option value="">Todos os estados de acesso</option>
            <option>Falta CPF</option>
            <option>Falta ativar</option>
            <option>Convite pendente</option>
            <option>Já acessa</option>
            <option>CNPJ sem login</option>
          </select>
          <select className={campo} value={filtroCargo}
            onChange={(e) => setFiltroCargo(e.target.value)}>
            <option value="">Todos os cargos</option>
            {CARGOS_SERVIDOR.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>

        {filtradas.length === 0 ? (
          <div className={`${cartao} text-center text-sm font-bold text-slate-700`}>
            Nenhuma pessoa encontrada.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filtradas.map(({ servidor, usuario, estadoAcesso }) => (
              <article key={servidor.id} className={cartao}>
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0 truncate text-sm font-black text-slate-900">
                    {servidor.nome}
                  </span>
                  <button type="button" aria-label={`Editar ${servidor.nome}`}
                    onClick={() => abrir(servidor, usuario)}
                    className="p-1 text-[#0C326F]"><Pencil className="h-4 w-4" /></button>
                </div>
                <p className="mt-1 text-xs font-semibold text-slate-600">
                  {servidor.documento
                    ? `${servidor.tipoDocumento} ${formatarDocumento(servidor.documento)}`
                    : 'CPF pendente'}
                  {' · '}{(servidor.cargos ?? []).join(' · ') || 'Sem cargo'}
                  {' · '}{servidor.situacao}
                </p>
                {(servidor.formacao || servidor.formacaoTipo || servidor.registro) && (
                  <p className="mt-1 text-[11px] font-semibold text-slate-500">
                    {[servidor.formacaoTipo, servidor.formacao,
                      servidor.registro ? `Registro ${servidor.registro}` : '']
                      .filter(Boolean).join(' · ')}
                  </p>
                )}
                <p className="mt-2 flex flex-wrap gap-1 text-[11px] font-black">
                  <span className={`rounded-full px-2 py-0.5 ${
                    estadoAcesso === 'Já acessa' ? 'bg-emerald-100 text-emerald-800'
                    : estadoAcesso === 'Falta CPF' ? 'bg-red-100 text-red-800'
                    : estadoAcesso === 'CNPJ sem login' ? 'bg-slate-100 text-slate-700'
                    : 'bg-amber-100 text-amber-900'}`}>{estadoAcesso}</span>
                  {usuario && (usuario.sistemas ?? []).length > 0 && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">
                      {(usuario.sistemas ?? []).join(' e ')}
                    </span>
                  )}
                </p>
                <button type="button" onClick={() => abrir(servidor, usuario)}
                  className={`mt-3 ${botaoSecundario}`}>
                  <Pencil className="h-4 w-4" /> Abrir pessoa e acesso
                </button>
              </article>
            ))}
          </div>
        )}
      </div>
    );
  }

  const enderecoCampos = (
    valor: Servidor['endereco'],
    aoMudar: (endereco: Servidor['endereco']) => void,
  ) => {
    const mudarCampo = (chave: keyof Servidor['endereco'], texto: string) => {
      if (chave !== 'cep') { aoMudar({ ...valor, [chave]: texto }); return; }
      const cep = formatMaskedCep(texto);
      aoMudar({ ...valor, cep });
      if (cep.replace(/\D/g, '').length === 8) {
        void fetchAddressByCep(cep).then((achado) => {
          if (!achado) {
            mostrarToast('CEP não encontrado. Digite o endereço manualmente.', 'error');
            return;
          }
          aoMudar({ ...valor, cep, logradouro: achado.logradouro, bairro: achado.bairro,
            municipio: achado.municipio, uf: achado.uf });
        });
      }
    };
    return (
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {([
          ['cep', 'CEP'], ['logradouro', 'Logradouro'], ['numero', 'Número'],
          ['complemento', 'Complemento'], ['bairro', 'Bairro'], ['municipio', 'Município'],
          ['uf', 'UF'],
        ] as const).map(([chave, nome]) => (
          <label key={chave} className={chave === 'logradouro' ? 'col-span-2' : ''}>
            <span className={rotulo}>{nome}</span>
            <input className={campo} value={valor[chave]}
              inputMode={chave === 'cep' ? 'numeric' : undefined}
              placeholder={chave === 'cep' ? '00000-000' : undefined}
              onChange={(e) => mudarCampo(chave, e.target.value)} />
          </label>
        ))}
      </div>
    );
  };

  const botoesLista = (
    opcoes: string[], marcados: string[], aoAlternar: (valor: string) => void,
  ) => (
    <div className="flex flex-wrap gap-2">
      {opcoes.map((opcao) => (
        <button key={opcao} type="button" aria-pressed={marcados.includes(opcao)}
          onClick={() => aoAlternar(opcao)}
          className={`min-h-11 rounded-xl px-3 text-xs font-extrabold ${
            marcados.includes(opcao)
              ? 'bg-[#12A437] text-white'
              : 'border border-slate-300 bg-white text-[#0C326F]'}`}>
          {opcao}
        </button>
      ))}
    </div>
  );

  const salvo = Boolean(form.id);
  const podeHabilitar = salvo && Boolean(usuarioId) && temCpf && form.situacao === 'Ativo';

  return (
    <div className="space-y-4 pb-28">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => setForm(null)}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-xs font-extrabold text-[#0C326F]">
          <ArrowLeft className="h-4 w-4" /> Voltar
        </button>
        <h1 className="min-w-0 flex-1 truncate text-xl font-black tracking-tight text-slate-900">
          {form.id ? form.nome : 'Nova pessoa'}
        </h1>
        <span className="rounded-full bg-[#eef4fb] px-3 py-1 text-[11px] font-black text-[#0C326F]">
          {estadoAtual}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {([
          [1, '1 · Pessoa'],
          [2, '2 · Vínculo e sistema'],
          [3, '3 · Habilitar login'],
        ] as const).map(([numero, titulo]) => (
          <button key={numero} type="button" onClick={() => setEtapa(numero)}
            className={`min-h-11 rounded-xl px-2 text-xs font-extrabold ${
              etapa === numero
                ? 'bg-[#0C326F] text-white'
                : 'border border-slate-300 bg-white text-[#0C326F]'}`}>
            {titulo}
          </button>
        ))}
      </div>

      {etapa === 1 && (
        <section className={`${cartao} space-y-4`}>
          <div className="flex flex-wrap gap-2">
            {(['CPF', 'CNPJ'] as const).map((tipo) => (
              <button key={tipo} type="button"
                onClick={() => mudar({ tipoDocumento: tipo, documento: '' })}
                className={`min-h-11 rounded-xl px-5 text-xs font-extrabold ${
                  form.tipoDocumento === tipo
                    ? 'bg-[#0C326F] text-white'
                    : 'border border-slate-300 bg-white text-[#0C326F]'}`}>
                {tipo}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label><span className={rotulo}>{form.tipoDocumento} (vazio = pendente)</span>
              <input
                className={`${campo}${campoInvalido(!!form.documento && !(form.tipoDocumento === 'CPF' ? cpfValido(form.documento) : cnpjValido(form.documento)))}`}
                placeholder="CPF pendente" inputMode="numeric" data-preserve-case
                value={formatarDocumento(form.documento)}
                onChange={(e) => mudar({ documento: somenteDigitos(e.target.value) })} /></label>
            <label className="sm:col-span-2"><span className={rotulo}>
              {form.tipoDocumento === 'CPF' ? 'Nome completo *' : 'Razão social *'}
            </span>
              <input className={`${campo}${campoInvalido(!form.nome.trim())}`}
                aria-invalid={!form.nome.trim()} value={form.nome}
                onChange={(e) => mudar({ nome: e.target.value })} /></label>
            {form.tipoDocumento === 'CPF' ? (
              <>
                <label><span className={rotulo}>
                  Data de nascimento{form.documento ? ' *' : ''}
                </span>
                  <input
                    className={`${campo}${campoInvalido(!!form.documento && !form.dataNascimento)}`}
                    aria-invalid={!!form.documento && !form.dataNascimento}
                    type="date" value={form.dataNascimento}
                    onChange={(e) => mudar({ dataNascimento: e.target.value })} /></label>
                <label><span className={rotulo}>Naturalidade (cidade)</span>
                  <input className={campo} value={form.naturalidadeCidade}
                    placeholder="Cidade onde nasceu"
                    onChange={(e) => mudar({ naturalidadeCidade: e.target.value })} /></label>
                <label><span className={rotulo}>UF da naturalidade</span>
                  <select className={campo} value={form.naturalidadeUf}
                    onChange={(e) => mudar({ naturalidadeUf: e.target.value })}>
                    <option value="">Selecione a UF</option>
                    {UFS_NATURALIDADE.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
                  </select></label>
                <label><span className={rotulo}>Estado civil</span>
                  <select className={campo} value={form.estadoCivil}
                    onChange={(e) => mudar({ estadoCivil: e.target.value })}>
                    <option value="">Selecione</option>
                    {ESTADOS_CIVIS.map((estado) => <option key={estado}>{estado}</option>)}
                  </select></label>
              </>
            ) : (
              <>
                <label><span className={rotulo}>Nome fantasia</span>
                  <input className={campo} value={form.nomeFantasia}
                    onChange={(e) => mudar({ nomeFantasia: e.target.value })} /></label>
                <label><span className={rotulo}>Data de abertura</span>
                  <input className={campo} type="date" value={form.dataAbertura}
                    onChange={(e) => mudar({ dataAbertura: e.target.value })} /></label>
                <label><span className={rotulo}>Situação do CNPJ</span>
                  <input className={campo} value={form.situacaoCnpj}
                    onChange={(e) => mudar({ situacaoCnpj: e.target.value })}
                    placeholder="Ativa" /></label>
              </>
            )}
            <label><span className={rotulo}>E-mail</span>
              <input className={campo} type="email" data-preserve-case autoComplete="email"
                value={form.email} onChange={(e) => mudar({ email: e.target.value })} /></label>
            <label><span className={rotulo}>Telefone 1</span>
              <input className={campo} type="tel" value={form.telefone1}
                onChange={(e) => mudar({ telefone1: e.target.value })} /></label>
            <label><span className={rotulo}>Telefone 2</span>
              <input className={campo} type="tel" value={form.telefone2}
                onChange={(e) => mudar({ telefone2: e.target.value })} /></label>
          </div>

          {form.tipoDocumento === 'CNPJ' && (
            <div className="space-y-3 rounded-2xl bg-[#eef4fb] p-4">
              <p className="text-xs font-black uppercase tracking-wide text-[#0C326F]">
                Sócio/administrador
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <label className="sm:col-span-2"><span className={rotulo}>Nome</span>
                  <input className={campo} value={form.socioAdministrador.nome}
                    onChange={(e) => mudar({
                      socioAdministrador: { ...form.socioAdministrador, nome: e.target.value },
                    })} /></label>
                <label><span className={rotulo}>CPF</span>
                  <input className={campo} inputMode="numeric" data-preserve-case
                    value={formatarDocumento(form.socioAdministrador.cpf)}
                    onChange={(e) => mudar({
                      socioAdministrador: {
                        ...form.socioAdministrador, cpf: somenteDigitos(e.target.value),
                      },
                    })} /></label>
                <label><span className={rotulo}>Data de nascimento</span>
                  <input className={campo} type="date"
                    value={form.socioAdministrador.dataNascimento}
                    onChange={(e) => mudar({
                      socioAdministrador: {
                        ...form.socioAdministrador, dataNascimento: e.target.value,
                      },
                    })} /></label>
                <label><span className={rotulo}>Estado civil</span>
                  <select className={campo} value={form.socioAdministrador.estadoCivil}
                    onChange={(e) => mudar({
                      socioAdministrador: {
                        ...form.socioAdministrador, estadoCivil: e.target.value,
                      },
                    })}>
                    <option value="">Selecione</option>
                    {ESTADOS_CIVIS.map((estado) => <option key={estado}>{estado}</option>)}
                  </select></label>
                <label><span className={rotulo}>Naturalidade (cidade)</span>
                  <input className={campo} value={form.socioAdministrador.naturalidadeCidade}
                    placeholder="Cidade onde nasceu"
                    onChange={(e) => mudar({
                      socioAdministrador: {
                        ...form.socioAdministrador, naturalidadeCidade: e.target.value,
                      },
                    })} /></label>
                <label><span className={rotulo}>UF da naturalidade</span>
                  <select className={campo} value={form.socioAdministrador.naturalidadeUf}
                    onChange={(e) => mudar({
                      socioAdministrador: {
                        ...form.socioAdministrador, naturalidadeUf: e.target.value,
                      },
                    })}>
                    <option value="">Selecione a UF</option>
                    {UFS_NATURALIDADE.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
                  </select></label>
              </div>
              <span className={rotulo}>Endereço do sócio/administrador</span>
              {enderecoCampos(form.socioAdministrador.endereco, (endereco) =>
                mudar({ socioAdministrador: { ...form.socioAdministrador, endereco } }))}
            </div>
          )}

          <div>
            <span className={rotulo}>
              Endereço {form.tipoDocumento === 'CPF' ? 'residencial' : 'comercial'}
            </span>
            {enderecoCampos(form.endereco, (endereco) => mudar({ endereco }))}
          </div>
        </section>
      )}

      {etapa === 2 && (
        <section className={`${cartao} space-y-4`}>
          <div>
            <span className={rotulo}>Cargo *</span>
            {botoesLista(CARGOS_SERVIDOR, form.cargos, (v) => alternarLista('cargos', v))}
          </div>
          <div>
            <span className={rotulo}>Turno(s)</span>
            {botoesLista(TURNOS_SERVIDOR, form.turnos, (v) => alternarLista('turnos', v))}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label><span className={rotulo}>Tipo de vínculo</span>
              <select className={campo} value={form.vinculoTipo}
                onChange={(e) => mudar({ vinculoTipo: e.target.value })}>
                <option value="">Selecione</option>
                {VINCULOS_SERVIDOR.map((tipo) => <option key={tipo}>{tipo}</option>)}
              </select></label>
            <label><span className={rotulo}>Situação</span>
              <select className={campo} value={form.situacao}
                onChange={(e) => mudar({ situacao: e.target.value })}>
                {SITUACOES_PESSOA.map((situacao) => <option key={situacao}>{situacao}</option>)}
              </select></label>
            <label><span className={rotulo}>Formação (curso ou área)</span>
              <input className={campo} value={form.formacao}
                onChange={(e) => mudar({ formacao: e.target.value })}
                placeholder="Ex.: Pedagogia, História" /></label>
            <label><span className={rotulo}>Tipo de formação</span>
              <select className={campo} value={form.formacaoTipo}
                onChange={(e) => mudar({ formacaoTipo: e.target.value })}>
                <option value="">Selecione</option>
                {FORMACOES_TIPO.map((tipo) => <option key={tipo}>{tipo}</option>)}
              </select></label>
            <label><span className={rotulo}>Registro profissional (REG/AUT)</span>
              <input className={campo} value={form.registro}
                onChange={(e) => mudar({ registro: e.target.value })}
                placeholder="Nº do registro ou autorização" />
              <span className="mt-1 block text-[11px] font-semibold text-slate-500">
                Sai na assinatura dos documentos de diretor(a) e secretário(a).
              </span></label>
          </div>
          <div>
            <span className={rotulo}>Sistema designado</span>
            {form.tipoDocumento === 'CNPJ' ? (
              <p className="rounded-xl bg-[#eef4fb] p-3 text-xs font-bold text-slate-700">
                CNPJ sem login: o acesso ao SIGEIA é por CPF da pessoa responsável,
                cadastrada como pessoa física.
              </p>
            ) : (
              <>
                {botoesLista(['SIREDE', 'SIDEGE'], sistemas, alternarSistema)}
                <p className="mt-2 text-[11px] font-semibold text-slate-500">
                  Professor entra no SIDEGE; gestor, secretário, supervisor e coordenador
                  entram no SIREDE. Sem nenhum marcado, a pessoa fica salva sem login.
                  O login é pelo CPF no SIGEIA-AUTH.
                </p>
              </>
            )}
          </div>
        </section>
      )}

      {etapa === 3 && (
        <section className={`${cartao} space-y-4`}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div><span className={rotulo}>Pessoa</span>
              <p className="text-sm font-extrabold text-slate-900">{form.nome || '—'}</p></div>
            <div><span className={rotulo}>{form.tipoDocumento}</span>
              <p className="text-sm font-extrabold text-slate-900">
                {form.documento ? formatarDocumento(form.documento) : 'Pendente'}
              </p></div>
            <div><span className={rotulo}>Nascimento</span>
              <p className="text-sm font-extrabold text-slate-900">
                {dataBr(form.dataNascimento) || '—'}
              </p></div>
            <div><span className={rotulo}>Estado de acesso</span>
              <p className="text-sm font-extrabold text-slate-900">{estadoAtual}</p></div>
            <div><span className={rotulo}>Cargo(s)</span>
              <p className="text-sm font-extrabold text-slate-900">
                {form.cargos.join(' · ') || '—'}
              </p></div>
            <div><span className={rotulo}>Sistema(s)</span>
              <p className="text-sm font-extrabold text-slate-900">
                {form.tipoDocumento === 'CNPJ' ? 'Sem login (CNPJ)' : sistemas.join(' e ') || 'Nenhum'}
              </p></div>
          </div>

          {form.tipoDocumento === 'CNPJ' ? (
            <p className="rounded-xl bg-[#eef4fb] p-3 text-xs font-bold text-slate-700">
              CNPJ não tem login. Para a pessoa responsável acessar, cadastre ela como
              pessoa física (CPF) com o cargo e o sistema dela.
            </p>
          ) : !temCpf ? (
            <p className="rounded-xl bg-amber-50 p-3 text-xs font-bold text-amber-900">
              Falta o CPF: a pessoa pode ficar salva, mas sem CPF não há login no
              SIGEIA-AUTH. Complete o CPF e o nascimento na etapa 1.
            </p>
          ) : sistemas.length === 0 ? (
            <p className="rounded-xl bg-amber-50 p-3 text-xs font-bold text-amber-900">
              Nenhum sistema designado: marque SIREDE, SIDEGE ou os dois na etapa 2
              para habilitar o login, ou salve a pessoa sem login.
            </p>
          ) : !salvo || !usuarioId ? (
            <p className="rounded-xl bg-[#eef4fb] p-3 text-xs font-bold text-slate-700">
              Salve a pessoa e o acesso no botão abaixo. Depois de salvar, aqui liberam
              o link de ativação e a senha temporária.
            </p>
          ) : (
            <div className="space-y-3">
              <p className="text-xs font-semibold text-slate-600">
                Escolha como a pessoa entra pela primeira vez: pelo link de ativação
                (ela confirma a identidade e cria a senha) ou com uma senha temporária
                gerada no servidor (no primeiro acesso o SIGEIA-AUTH pede a troca,
                com opção de adiar em "Mais tarde").
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={!podeHabilitar}
                  onClick={() => void gerarLink()} className={botaoSecundario}>
                  <Link2 className="h-4 w-4" />
                  {estadoAtual === 'Já acessa' ? 'Link de redefinir senha' : 'Gerar link e ativar'}
                </button>
                <button type="button" disabled={!podeHabilitar}
                  onClick={() => void gerarSenha()} className={botaoSecundario}>
                  <KeyRound className="h-4 w-4" /> Gerar senha temporária
                </button>
              </div>
              {form.situacao !== 'Ativo' && (
                <p className="text-xs font-bold text-amber-900">
                  Pessoa não está ativa: ative a situação na etapa 2 e salve antes de
                  gerar link ou senha.
                </p>
              )}
            </div>
          )}

          {senhaTemporaria && (
            <div className="space-y-3 rounded-2xl border border-[#12A437]/40 bg-emerald-50 p-4">
              <p className="text-xs font-black uppercase tracking-wide text-[#0C326F]">
                Senha temporária — aparece uma única vez
              </p>
              <p className="break-all font-mono text-2xl font-black tracking-wide text-slate-900"
                data-preserve-case>{senhaTemporaria}</p>
              <textarea className={`${campo} min-h-28`} data-preserve-case readOnly
                value={mensagemSenha} />
              <button type="button"
                onClick={() => void copiar(mensagemSenha, 'Mensagem copiada.')}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#0C326F] px-4 text-xs font-extrabold text-white">
                <Copy className="h-4 w-4" /> Copiar mensagem
              </button>
            </div>
          )}

          {mensagemLink && (
            <div className="space-y-3">
              <p className="text-xs font-black uppercase tracking-wide text-[#0C326F]">
                Mensagem pronta para analisar e enviar
              </p>
              <textarea className={`${campo} min-h-28`} data-preserve-case readOnly
                value={mensagemLink} />
              <button type="button"
                onClick={() => void copiar(mensagemLink, 'Mensagem copiada.')}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#0C326F] px-4 text-xs font-extrabold text-white">
                <Copy className="h-4 w-4" /> Copiar mensagem
              </button>
            </div>
          )}
        </section>
      )}

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 p-3 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <span className="min-w-0 flex-1 text-xs font-extrabold text-slate-700">
            <span className="block truncate">{form.nome || 'Nova pessoa'}</span>
            {etapa === 1 && faltandoEtapa1.length > 0 && (
              <span className="block font-bold text-red-700">
                Falta: {faltandoEtapa1.join(' · ')}
              </span>
            )}
            {etapa === 2 && faltandoEtapa2.length > 0 && (
              <span className="block font-bold text-red-700">
                Falta: {faltandoEtapa2.join(' · ')}
              </span>
            )}
          </span>
          {etapa > 1 && (
            <button type="button" onClick={() => setEtapa(etapa === 3 ? 2 : 1)}
              className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-xs font-extrabold text-[#0C326F]">
              Voltar etapa
            </button>
          )}
          {etapa < 3 ? (
            <button type="button" onClick={continuar}
              className="min-h-11 rounded-xl bg-[#0C326F] px-5 text-xs font-extrabold text-white">
              Continuar
            </button>
          ) : (
            <button type="button" disabled={salvando} onClick={() => void salvar()}
              className="min-h-11 rounded-xl bg-[#12A437] px-5 text-xs font-extrabold text-white disabled:bg-slate-300">
              Salvar pessoa e acesso
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

class PessoasAcessosErrorBoundary extends React.Component<
  { children: React.ReactNode }, { erro: string }
> {
  declare props: { children: React.ReactNode };
  state = { erro: '' };
  static getDerivedStateFromError(error: Error) {
    return { erro: error?.message || 'Erro ao abrir Pessoas e Acessos.' };
  }
  render() {
    if (!this.state.erro) return this.props.children;
    return (
      <div className="space-y-4 pb-24">
        <section className={cartao}>
          <h1 className="text-xl font-black tracking-tight text-slate-900">Pessoas e Acessos</h1>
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

export const PessoasAcessosMain: React.FC<Props> = (props) => (
  <PessoasAcessosErrorBoundary>
    <PessoasAcessosInterno {...props} />
  </PessoasAcessosErrorBoundary>
);
