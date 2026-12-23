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
