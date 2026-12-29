import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Pencil, Plus, Search } from 'lucide-react';
import type { School } from '../../types/student';
import {
  CARGOS_SERVIDOR, ESTADOS_CIVIS, FORMACOES_TIPO, SITUACOES_PESSOA, TURNOS_SERVIDOR, UFS_NATURALIDADE,
  VINCULOS_SERVIDOR, cnpjValido, cpfValido, fetchServidores, formatarDocumento,
  salvarServidor, servidorVazio, somenteDigitos, type Servidor,
} from '../../lib/servidoresUsuariosApi';
import { confirmarAcao, iniciarProcessando, mostrarToast, pararProcessando } from '../../lib/toastGlobal';
import { CarregandoPadrao } from '../ui/CarregandoPadrao';
import { fetchAddressByCep, formatMaskedCep } from '../../utils/codeAndDateUtils';

const campo =
  'min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-[#0C326F]';
const rotulo = 'mb-1 block text-[11px] font-black uppercase tracking-wide text-slate-600';
const campoInvalido = (i: boolean) => i ? ' border-red-500 ring-2 ring-red-100' : '';
const cartao = 'rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5';

interface Props {
  activeSchool: School;
  onShowToast?: (m: string, tipo?: string) => void;
}

export const ServidoresMain: React.FC<Props> = ({ activeSchool }) => {
  const [carregando, setCarregando] = useState(true);
  const [servidores, setServidores] = useState<Servidor[]>([]);
  const [busca, setBusca] = useState('');
  const [filtroSituacao, setFiltroSituacao] = useState('');
  const [filtroCargo, setFiltroCargo] = useState('');
  const [form, setForm] = useState<Servidor | null>(null);
  const [inicial, setInicial] = useState('');
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    setCarregando(true);
    const res = await fetchServidores(activeSchool.id);
    setServidores(res.data);
    if (res.error) mostrarToast(res.error, 'error');
    setCarregando(false);
  }, [activeSchool.id]);

  useEffect(() => { void carregar(); }, [carregar]);

  const abrir = (servidor?: Servidor) => {
    const base = servidor
      ? JSON.parse(JSON.stringify(servidor)) as Servidor
      : servidorVazio(activeSchool.id);
    setForm(base);
    setInicial(JSON.stringify(base));
  };

  const mudar = (patch: Partial<Servidor>) =>
    setForm((atual) => (atual ? { ...atual, ...patch } : atual));

  const alternarLista = (chave: 'cargos' | 'turnos', valor: string) => {
    if (!form) return;
    mudar({
      [chave]: form[chave].includes(valor)
        ? form[chave].filter((v) => v !== valor)
        : [...form[chave], valor],
    } as Partial<Servidor>);
  };

  const alterado = !!form && JSON.stringify(form) !== inicial;
  const faltando: string[] = !form ? [] : [
    ...(!form.nome.trim() ? [form.tipoDocumento === 'CPF' ? 'nome completo' : 'razão social'] : []),
    ...(form.documento && !(form.tipoDocumento === 'CPF' ? cpfValido(form.documento) : cnpjValido(form.documento))
      ? [`${form.tipoDocumento} válido`] : []),
    ...(form.tipoDocumento === 'CPF' && form.documento && !form.dataNascimento ? ['data de nascimento'] : []),
    ...(form.tipoDocumento === 'CNPJ' && form.socioAdministrador.cpf && !cpfValido(form.socioAdministrador.cpf)
      ? ['CPF válido do sócio/administrador'] : []),
    ...(form.cargos.length === 0 ? ['ao menos um cargo'] : []),
    ...(form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()) ? ['e-mail válido'] : []),
    // Telefone opcional: formato só é conferido se preenchido.
    ...([form.telefone1, form.telefone2].some((t) => t.trim()
      && ![10, 11].includes(somenteDigitos(t).length)) ? ['telefone válido com DDD'] : []),
  ];

  const salvar = async () => {
    if (!form || salvando) return;
    const documento = somenteDigitos(form.documento);
    const valido = !documento || (form.tipoDocumento === 'CPF' ? cpfValido(documento) : cnpjValido(documento));
    if (!form.nome.trim()) { mostrarToast('Informe o nome completo ou a razão social.', 'warning'); return; }
    if (!valido) { mostrarToast(`Informe um ${form.tipoDocumento} válido ou deixe vazio como pendente.`, 'warning'); return; }
    if (form.tipoDocumento === 'CPF' && documento && !form.dataNascimento) {
      mostrarToast('Com CPF, informe a data de nascimento.', 'warning'); return;
    }
    if (form.tipoDocumento === 'CNPJ' && form.socioAdministrador.cpf
      && !cpfValido(form.socioAdministrador.cpf)) {
      mostrarToast('Informe um CPF válido para o sócio/administrador.', 'warning'); return;
    }
    if (form.cargos.length === 0) { mostrarToast('Selecione ao menos um cargo.', 'warning'); return; }
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      mostrarToast('Confira o e-mail informado.', 'warning'); return;
    }
    if ([form.telefone1, form.telefone2].some((t) => t.trim()
      && ![10, 11].includes(somenteDigitos(t).length))) {
      mostrarToast('Confira o telefone informado (com DDD) ou deixe vazio.', 'warning'); return;
    }
    const resposta = await confirmarAcao({
      mensagem: form.id ? `Salvar as alterações de ${form.nome}?` : `Cadastrar ${form.nome} como servidor?`,
      detalhes: [documento ? `${form.tipoDocumento}: ${formatarDocumento(documento)}` : 'CPF pendente: sem login no SIGEIA-AUTH até completar.', `Cargo(s): ${form.cargos.join(', ')}`],
      rotuloConfirmar: 'Confirmar e salvar',
    });
    if (!resposta.confirmado) return;
    setSalvando(true);
    iniciarProcessando();
    const res = await salvarServidor(form);
    pararProcessando();
    setSalvando(false);
    if (!res.success) { mostrarToast(res.error || 'Erro ao salvar o servidor.', 'error'); return; }
    mostrarToast(form.id ? 'Servidor atualizado.' : 'Servidor cadastrado.', 'success');
    setForm(null);
    await carregar();
  };

  const filtrados = useMemo(() => servidores.filter((s) => {
    const texto = `${s.nome} ${s.nomeFantasia} ${s.documento} ${s.cargos.join(' ')}`
      .toLocaleLowerCase('pt-BR');
    return texto.includes(busca.trim().toLocaleLowerCase('pt-BR'))
      && (!filtroSituacao || s.situacao === filtroSituacao)
      && (!filtroCargo || s.cargos.includes(filtroCargo));
  }), [servidores, busca, filtroSituacao, filtroCargo]);

  if (carregando) return <CarregandoPadrao tela="Servidores" className="my-6" />;

  if (!form) {
    return (
      <div className="space-y-4 pb-24">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-black tracking-tight text-slate-900">Servidores</h1>
            <p className="text-xs font-semibold text-slate-600">
              Secretários, professores e demais servidores · {servidores.length} cadastro(s)
            </p>
          </div>
          <button type="button" onClick={() => abrir()}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#12A437] px-4 text-xs font-extrabold text-white">
            <Plus className="h-4 w-4" /> Novo servidor
          </button>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_220px_260px]">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)}
              placeholder="Pesquisar nome, CPF ou CNPJ" className={`${campo} pl-9`} />
          </label>
          <select className={campo} value={filtroSituacao} onChange={(e) => setFiltroSituacao(e.target.value)}>
            <option value="">Todas as situações</option>
            {SITUACOES_PESSOA.map((s) => <option key={s}>{s}</option>)}
          </select>
          <select className={campo} value={filtroCargo} onChange={(e) => setFiltroCargo(e.target.value)}>
            <option value="">Todos os cargos</option>
            {CARGOS_SERVIDOR.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        {filtrados.length === 0 ? (
          <div className={`${cartao} text-center text-sm font-bold text-slate-700`}>
            Nenhum servidor encontrado.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filtrados.map((servidor) => (
              <button key={servidor.id} type="button" onClick={() => abrir(servidor)}
                className={`${cartao} text-left transition-colors hover:border-[#0C326F]/40`}>
                <span className="flex items-start justify-between gap-2">
                  <span className="min-w-0 truncate text-sm font-black text-slate-900">{servidor.nome}</span>
                  <Pencil className="h-4 w-4 shrink-0 text-[#0C326F]" />
                </span>
                <span className="mt-1 block text-xs font-semibold text-slate-600">
                  {servidor.documento ? `${servidor.tipoDocumento} ${formatarDocumento(servidor.documento)}` : 'CPF pendente'}
                </span>
                <span className="mt-2 block text-[11px] font-bold text-slate-500">
                  {servidor.cargos.join(' · ') || 'Sem cargo'} · {servidor.situacao}
                </span>
                {(servidor.formacao || servidor.formacaoTipo || servidor.registro) && (
                  <span className="mt-1 block text-[11px] font-semibold text-slate-500">
                    {[servidor.formacaoTipo, servidor.formacao,
                      servidor.registro ? `Registro ${servidor.registro}` : '']
                      .filter(Boolean).join(' · ')}
                  </span>
                )}
              </button>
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
          if (!achado) { mostrarToast('CEP não encontrado. Digite o endereço manualmente.', 'error'); return; }
          aoMudar({ ...valor, cep, logradouro: achado.logradouro, bairro: achado.bairro,
            municipio: achado.municipio, uf: achado.uf });
        });
      }
    };
    return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {([
        ['cep', 'CEP'], ['logradouro', 'Logradouro'], ['numero', 'Número'], ['complemento', 'Complemento'],
        ['bairro', 'Bairro'], ['municipio', 'Município'], ['uf', 'UF'],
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

  return (
    <div className="space-y-4 pb-28">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => setForm(null)}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-xs font-extrabold text-[#0C326F]">
          <ArrowLeft className="h-4 w-4" /> Voltar
        </button>
        <h1 className="min-w-0 flex-1 truncate text-xl font-black tracking-tight text-slate-900">
          {form.id ? 'Editar servidor' : 'Novo servidor'}
        </h1>
      </div>

      <section className={`${cartao} space-y-4`}>
        <div className="flex flex-wrap gap-2">
          {(['CPF', 'CNPJ'] as const).map((tipo) => (
            <button key={tipo} type="button"
              onClick={() => mudar({ tipoDocumento: tipo, documento: '' })}
              className={`min-h-11 rounded-xl px-5 text-xs font-extrabold ${
                form.tipoDocumento === tipo ? 'bg-[#0C326F] text-white' : 'border border-slate-300 bg-white text-[#0C326F]'}`}>
              {tipo}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label><span className={rotulo}>{form.tipoDocumento} (vazio = pendente)</span>
            <input className={`${campo}${campoInvalido(!!form.documento && !(form.tipoDocumento === 'CPF' ? cpfValido(form.documento) : cnpjValido(form.documento)))}`}
              placeholder="CPF pendente"
              inputMode="numeric" data-preserve-case
              value={formatarDocumento(form.documento)}
              onChange={(e) => mudar({ documento: somenteDigitos(e.target.value) })} /></label>
          <label className="sm:col-span-2"><span className={rotulo}>
            {form.tipoDocumento === 'CPF' ? 'Nome completo *' : 'Razão social *'}
          </span>
            <input className={`${campo}${campoInvalido(!form.nome.trim())}`} aria-invalid={!form.nome.trim()} value={form.nome} onChange={(e) => mudar({ nome: e.target.value })} /></label>
          {form.tipoDocumento === 'CPF' ? (
            <>
              <label><span className={rotulo}>Data de nascimento{form.documento ? ' *' : ''}</span>
                <input className={`${campo}${campoInvalido(!!form.documento && !form.dataNascimento)}`} aria-invalid={!!form.documento && !form.dataNascimento} type="date" value={form.dataNascimento}
                  onChange={(e) => mudar({ dataNascimento: e.target.value })} /></label>
              <label><span className={rotulo}>Naturalidade (cidade)</span>
                <input className={campo} value={form.naturalidadeCidade} placeholder="Cidade onde nasceu"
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
                  onChange={(e) => mudar({ situacaoCnpj: e.target.value })} placeholder="Ativa" /></label>
            </>
          )}
        </div>

        {form.tipoDocumento === 'CNPJ' && (
          <div className="space-y-3 rounded-2xl bg-[#eef4fb] p-4">
            <p className="text-xs font-black uppercase tracking-wide text-[#0C326F]">Sócio/administrador</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="sm:col-span-2"><span className={rotulo}>Nome</span>
                <input className={campo} value={form.socioAdministrador.nome}
                  onChange={(e) => mudar({ socioAdministrador: { ...form.socioAdministrador, nome: e.target.value } })} /></label>
              <label><span className={rotulo}>CPF</span>
                <input className={campo} inputMode="numeric" data-preserve-case
                  value={formatarDocumento(form.socioAdministrador.cpf)}
                  onChange={(e) => mudar({
                    socioAdministrador: { ...form.socioAdministrador, cpf: somenteDigitos(e.target.value) },
                  })} /></label>
              <label><span className={rotulo}>Data de nascimento</span>
                <input className={campo} type="date" value={form.socioAdministrador.dataNascimento}
                  onChange={(e) => mudar({
                    socioAdministrador: { ...form.socioAdministrador, dataNascimento: e.target.value },
                  })} /></label>
              <label><span className={rotulo}>Estado civil</span>
                <select className={campo} value={form.socioAdministrador.estadoCivil}
                  onChange={(e) => mudar({
                    socioAdministrador: { ...form.socioAdministrador, estadoCivil: e.target.value },
                  })}>
                  <option value="">Selecione</option>
                  {ESTADOS_CIVIS.map((estado) => <option key={estado}>{estado}</option>)}
                </select></label>
              <label><span className={rotulo}>Naturalidade (cidade)</span>
                <input className={campo} value={form.socioAdministrador.naturalidadeCidade} placeholder="Cidade onde nasceu"
                  onChange={(e) => mudar({
                    socioAdministrador: { ...form.socioAdministrador, naturalidadeCidade: e.target.value },
                  })} /></label>
              <label><span className={rotulo}>UF da naturalidade</span>
                <select className={campo} value={form.socioAdministrador.naturalidadeUf}
                  onChange={(e) => mudar({
                    socioAdministrador: { ...form.socioAdministrador, naturalidadeUf: e.target.value },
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

        <div>
          <span className={rotulo}>Cargo *</span>
          <div className="flex flex-wrap gap-2">
            {CARGOS_SERVIDOR.map((cargo) => (
              <button key={cargo} type="button" aria-pressed={form.cargos.includes(cargo)}
                onClick={() => alternarLista('cargos', cargo)}
                className={`min-h-11 rounded-xl px-3 text-xs font-extrabold ${
                  form.cargos.includes(cargo) ? 'bg-[#12A437] text-white' : 'border border-slate-300 bg-white text-[#0C326F]'}`}>
                {cargo}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className={rotulo}>Turno(s)</span>
          <div className="flex flex-wrap gap-2">
            {TURNOS_SERVIDOR.map((turno) => (
              <button key={turno} type="button" aria-pressed={form.turnos.includes(turno)}
                onClick={() => alternarLista('turnos', turno)}
                className={`min-h-11 rounded-xl px-3 text-xs font-extrabold ${
                  form.turnos.includes(turno) ? 'bg-[#12A437] text-white' : 'border border-slate-300 bg-white text-[#0C326F]'}`}>
                {turno}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label><span className={rotulo}>E-mail</span>
            <input className={campo} type="email" data-preserve-case autoComplete="email"
              value={form.email} onChange={(e) => mudar({ email: e.target.value })} /></label>
          <label><span className={rotulo}>Telefone 1</span>
            <input className={campo} type="tel" value={form.telefone1}
              onChange={(e) => mudar({ telefone1: e.target.value })} /></label>
          <label><span className={rotulo}>Telefone 2</span>
            <input className={campo} type="tel" value={form.telefone2}
              onChange={(e) => mudar({ telefone2: e.target.value })} /></label>
          <label><span className={rotulo}>Formação (curso ou área)</span>
            <input className={campo} value={form.formacao}
              onChange={(e) => mudar({ formacao: e.target.value })} placeholder="Ex.: Pedagogia, História" /></label>
          <label><span className={rotulo}>Tipo de formação</span>
            <select className={campo} value={form.formacaoTipo}
              onChange={(e) => mudar({ formacaoTipo: e.target.value })}>
              <option value="">Selecione</option>
              {FORMACOES_TIPO.map((tipo) => <option key={tipo}>{tipo}</option>)}
            </select></label>
          <label><span className={rotulo}>Registro profissional (REG/AUT)</span>
            <input className={campo} value={form.registro}
              onChange={(e) => mudar({ registro: e.target.value })} placeholder="Nº do registro ou autorização" />
            <span className="mt-1 block text-[11px] font-semibold text-slate-500">
              Sai na assinatura dos documentos de diretor(a) e secretário(a).
            </span></label>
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
        </div>
      </section>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 p-3 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <span className="min-w-0 flex-1 text-xs font-extrabold text-slate-700">
            <span className="block truncate">{form.nome || 'Novo servidor'}</span>
            {faltando.length > 0 && <span className="block font-bold text-red-700">Falta: {faltando.join(' · ')}</span>}
          </span>
          <button type="button" disabled={!alterado || salvando || faltando.length > 0} onClick={() => void salvar()}
            className="min-h-11 rounded-xl bg-[#12A437] px-5 text-xs font-extrabold text-white disabled:bg-slate-300">
            Salvar servidor
          </button>
        </div>
      </div>
    </div>
  );
};
