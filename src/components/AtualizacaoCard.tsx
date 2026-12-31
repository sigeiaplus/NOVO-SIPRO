import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  VERSAO_ATUAL,
  adiarAtualizacao,
  adiadoAte,
  deveMostrarAtualizacao,
  versaoMaisNova,
} from '../lib/versao';
import { EVENTO_TOAST_SIREDE, type ToastGlobalDetalhe } from '../lib/toastGlobal';

/**
 * Card de atualização igual ao do Buraco Canastra: Moderna em função,
 * com o visual do SIREDE.
 *
 * - Só é montado na área logada, depois que escola e tela carregaram
 *   (quem monta é o App; página pública não vê este card).
 * - Confere a versão publicada alguns segundos depois de entrar, a
 *   cada 10 minutos e ao voltar para a aba. Sem internet ou com a
 *   conferência falhando, silêncio: nenhum card falso.
 * - Não trava a tela: fica fixo embaixo, centralizado, e a pessoa
 *   continua trabalhando se ignorar.
 * - Espera Atenção, Processando, Sucesso/Erro, lista suspensa e
 *   calendário fecharem antes de aparecer. Nada de card sobre card.
 * - "Mais tarde" adia aquela versão por 6 horas; versão ainda mais
 *   nova faz o card voltar na hora.
 * - "Atualizar" recarrega a mesma tela já na versão nova, mantendo
 *   login, escola, ano letivo e rota. Se houver edição não salva ou
 *   formulário aberto, avisa para salvar antes e não recarrega.
 */

const PRIMEIRA_CONFERENCIA_MS = 4000;
const INTERVALO_CONFERENCIA_MS = 10 * 60 * 1000;

/** Cards e seletores que têm prioridade sobre o aviso de atualização. */
const SELETOR_BLOQUEIO =
  '.sirede-modal-fundo, .sirede-select-lista, .sirede-calendario, .sirede-seletor-fundo';

const temBloqueioAberto = () =>
  typeof document !== 'undefined' && Boolean(document.querySelector(SELETOR_BLOQUEIO));

/** Formulário/modal aberto nesta tela: atualizar fecharia a edição. */
const temFormularioAberto = () =>
  typeof document !== 'undefined' &&
  Boolean(
    document.querySelector(
      '[role="dialog"][aria-modal="true"]:not(.sirede-atualizacao-card)',
    ),
  );

interface AtualizacaoCardProps {
  /** Tela atual: trocar de tela limpa a marca de edição não salva. */
  currentView: string;
}

export const AtualizacaoCard: React.FC<AtualizacaoCardProps> = ({ currentView }) => {
  const [versaoNova, setVersaoNova] = useState('');
  const [bloqueado, setBloqueado] = useState(false);
  const [editando, setEditando] = useState(false);
  const [avisoSalvar, setAvisoSalvar] = useState(false);
  const timerAdiamentoRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const conferir = useCallback(async () => {
    try {
      const resposta = await fetch(`/versao.json?conferir=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (!resposta.ok) return;
      const dados = (await resposta.json()) as { versao?: unknown };
      const publicada = typeof dados?.versao === 'string' ? dados.versao.trim() : '';
      if (!publicada || !versaoMaisNova(publicada)) return;

      if (deveMostrarAtualizacao(publicada)) {
        setVersaoNova(publicada);
        return;
      }

      // Adiada: agenda a volta para quando as 6 horas acabarem, se a
      // pessoa continuar com o sistema aberto.
      const restante = adiadoAte(publicada) - Date.now();
      if (restante > 0) {
        if (timerAdiamentoRef.current) clearTimeout(timerAdiamentoRef.current);
        timerAdiamentoRef.current = setTimeout(() => {
          setVersaoNova((atual) => atual || publicada);
        }, Math.min(restante + 250, 2_147_000_000));
      }
    } catch {
      // Offline ou conferência falhou: silêncio, sem card falso.
    }
  }, []);

  useEffect(() => {
    const primeira = setTimeout(() => void conferir(), PRIMEIRA_CONFERENCIA_MS);
    const intervalo = setInterval(() => void conferir(), INTERVALO_CONFERENCIA_MS);
    const aoVoltar = () => {
      if (document.visibilityState === 'visible') void conferir();
    };
    document.addEventListener('visibilitychange', aoVoltar);
    window.addEventListener('focus', aoVoltar);
    return () => {
      clearTimeout(primeira);
      clearInterval(intervalo);
      if (timerAdiamentoRef.current) clearTimeout(timerAdiamentoRef.current);
      document.removeEventListener('visibilitychange', aoVoltar);
      window.removeEventListener('focus', aoVoltar);
    };
  }, [conferir]);

  // O card espera Atenção/Processando/Sucesso/Erro, lista suspensa e
  // calendário fecharem. Observa a tela e também confere de tempos em
  // tempos, para nenhum bloqueio passar despercebido.
  useEffect(() => {
    if (!versaoNova) return;
    const atualizarBloqueio = () => setBloqueado(temBloqueioAberto());
    atualizarBloqueio();
    const observador = new MutationObserver(atualizarBloqueio);
    observador.observe(document.body, { childList: true, subtree: true });
    const intervalo = setInterval(atualizarBloqueio, 600);
    return () => {
      observador.disconnect();
      clearInterval(intervalo);
    };
  }, [versaoNova]);

  // Marca conservadora de edição não salva: digitou ou alterou campo
  // nesta tela, marca; salvou com sucesso ou trocou de tela, limpa.
  useEffect(() => {
    setEditando(false);
    setAvisoSalvar(false);
  }, [currentView]);

  useEffect(() => {
    const aoEditar = (evento: Event) => {
      const alvo = evento.target as HTMLElement | null;
      if (!alvo || alvo.closest('.sirede-atualizacao-card')) return;
      if (alvo.matches('input, select, textarea, [contenteditable="true"]')) {
        setEditando(true);
      }
    };
    const aoSalvar = (evento: Event) => {
      const detalhe = (evento as CustomEvent<ToastGlobalDetalhe>).detail;
      if (detalhe?.tipo === 'success') {
        setEditando(false);
        setAvisoSalvar(false);
      }
    };
    document.addEventListener('input', aoEditar, true);
    document.addEventListener('change', aoEditar, true);
    window.addEventListener(EVENTO_TOAST_SIREDE, aoSalvar);
    return () => {
      document.removeEventListener('input', aoEditar, true);
      document.removeEventListener('change', aoEditar, true);
      window.removeEventListener(EVENTO_TOAST_SIREDE, aoSalvar);
    };
  }, []);

  if (!versaoNova || bloqueado) return null;

  const atualizar = () => {
    if (editando || temFormularioAberto()) {
      setAvisoSalvar(true);
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set('atualizar', String(Date.now()));
    window.location.replace(url.toString());
  };

  const maisTarde = () => {
    adiarAtualizacao(versaoNova);
    setVersaoNova('');
    setAvisoSalvar(false);
  };

  return (
    <div
      className="sirede-atualizacao-card"
      role="status"
      aria-live="polite"
      aria-label="Atualização do SIREDE disponível"
    >
      <div className="sirede-atualizacao-texto">
        <p className="sirede-atualizacao-titulo">
          <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Tem uma atualização do SIREDE.</span>
        </p>
        <p className="sirede-atualizacao-mensagem">
          Você está na <strong>{VERSAO_ATUAL}</strong>. A <strong>{versaoNova}</strong> já
          está disponível. Atualizar não perde seu login, sua escola nem o ano letivo
          escolhido.
          {avisoSalvar && (
            <span className="sirede-atualizacao-aviso">
              {' '}Salve o que está editando antes de atualizar.
            </span>
          )}
        </p>
      </div>
      <div className="sirede-atualizacao-botoes">
        <button type="button" className="sirede-atualizacao-atualizar" onClick={atualizar}>
          Atualizar
        </button>
        <button type="button" className="sirede-atualizacao-depois" onClick={maisTarde}>
          Mais tarde
        </button>
      </div>
    </div>
  );
};

export default AtualizacaoCard;
