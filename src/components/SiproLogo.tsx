import React from 'react';

interface SiproLogoProps {
  variant?: 'full' | 'icon' | 'text';
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  theme?: 'light' | 'dark' | 'colored' | 'white';
  className?: string;
  showTextSubtitle?: boolean;
}

export const SiproLogo: React.FC<SiproLogoProps> = ({
  variant = 'full',
  size = 'md',
  theme = 'light',
  className = '',
  showTextSubtitle = false,
}) => {
  // Size mappings
  const iconSizes = {
    xs: 'w-6 h-6',
    sm: 'w-8 h-8',
    md: 'w-10 h-10',
    lg: 'w-12 h-12',
    xl: 'w-16 h-16',
    '2xl': 'w-24 h-24',
  };

  const textSizes = {
    xs: 'text-sm',
    sm: 'text-base',
    md: 'text-xl',
    lg: 'text-2xl',
    xl: 'text-3xl',
    '2xl': 'text-5xl',
  };

  // Color mappings
  const textColor = {
    light: 'text-slate-800',
    dark: 'text-white',
    colored: 'text-slate-800',
    white: 'text-white',
  }[theme];

  const plusColor = {
    light: 'text-[#F07824]',
    dark: 'text-[#F07824]',
    colored: 'text-[#F07824]',
    white: 'text-[#FDBA8A]',
  }[theme];

  return (
    <div className={`inline-flex items-center gap-2.5 font-sans select-none ${className}`}>
      {variant !== 'text' && (
        <div className="relative shrink-0 flex items-center justify-center">
          <img
            src="/sipro_logo.svg"
            alt="SIREDE+ Logo"
            className={`${iconSizes[size]} object-contain drop-shadow-xs transition-transform hover:scale-105`}
            onError={(e) => {
              // Fallback if SVG fails to load
              (e.currentTarget as HTMLElement).style.display = 'none';
            }}
          />
        </div>
      )}

      {variant !== 'icon' && (
        <div className="flex flex-col">
          <div className={`font-black tracking-tight leading-none ${textSizes[size]} ${textColor} flex items-center`}>
            <span>SIREDE</span>
            <span className={plusColor}>+</span>
          </div>
          {showTextSubtitle && (
            <span className="text-[9px] uppercase tracking-widest font-extrabold opacity-75 mt-0.5">
              Sistema de Gestão Escolar
            </span>
          )}
        </div>
      )}
    </div>
  );
};
