import React from 'react';

/**
 * Carregamento padrão de TODO o SIREDE (visual do print aprovado):
 * círculo verde/azul girando, "CARREGANDO [TELA]..." e
 * "Aguarde um momento". Nenhuma tela monta spinner próprio: usa este.
 *
 * <CarregandoPadrao tela="aulas" />            -> CARREGANDO AULAS...
 * <CarregandoPadrao tela="aulas" compacto />   -> versão pequena, em linha
 */
export const CarregandoPadrao: React.FC<{
  /** Nome da tela/coisa carregando, ex.: "aulas", "distribuição semanal". */
  tela?: string;
  compacto?: boolean;
  className?: string;
}> = ({ tela, compacto = false, className = '' }) => {
  const rotulo = tela ? `Carregando ${tela}...` : 'Carregando...';
  if (compacto) {
    return (
      <span className={`sirede-carregando-compacto ${className}`} role="status" aria-live="polite">
        <span className="sirede-carregando-circulo sirede-carregando-circulo-pequeno" aria-hidden="true" />
        <span>{rotulo}</span>
      </span>
    );
  }
  return (
    <div className={`sirede-carregando ${className}`} role="status" aria-live="polite">
      <span className="sirede-carregando-circulo" aria-hidden="true" />
      <p className="sirede-carregando-titulo">{rotulo}</p>
      <p className="sirede-carregando-sub">Aguarde um momento</p>
    </div>
  );
};

export default CarregandoPadrao;

/**
 * Skeleton da tela: mostra o formato da página (título, busca e cards)
 * enquanto o código/dados chegam, sem inventar número nem dado falso.
 * Usado como fallback das telas carregadas sob demanda.
 */
export const SkeletonTela: React.FC<{ tela?: string }> = ({ tela }) => (
  <div className="sirede-skeleton" role="status" aria-live="polite" aria-label={tela ? `Carregando ${tela}` : 'Carregando'}>
    <span className="sr-only">{tela ? `Carregando ${tela}...` : 'Carregando...'}</span>
    <div className="sirede-skeleton-titulo" aria-hidden="true" />
    <div className="sirede-skeleton-busca" aria-hidden="true" />
    <div className="sirede-skeleton-grade" aria-hidden="true">
      <div className="sirede-skeleton-card" />
      <div className="sirede-skeleton-card" />
      <div className="sirede-skeleton-card" />
      <div className="sirede-skeleton-card" />
    </div>
    <div className="sirede-skeleton-linha" aria-hidden="true" />
    <div className="sirede-skeleton-linha sirede-skeleton-linha-curta" aria-hidden="true" />
  </div>
);
