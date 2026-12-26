import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check, Search, X } from 'lucide-react';

export interface CustomSelectOption {
  value: string;
  label: string;
  description?: string;
  badge?: string;
  badgeColor?: string;
}

export interface CustomSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: (CustomSelectOption | string)[];
  placeholder?: string;
  label?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  searchable?: boolean;
  icon?: React.ReactNode;
}

export const CustomSelect: React.FC<CustomSelectProps> = ({
  value,
  onChange,
  options,
  placeholder = 'Selecione uma opção...',
  label,
  disabled = false,
  required = false,
  className = '',
  size = 'md',
  searchable = false,
  icon,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [abrirParaCima, setAbrirParaCima] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listaRef = useRef<HTMLDivElement>(null);

  // Normalize options array, sem opção repetida (mesmo valor entra uma vez)
  const normalizedOptions: CustomSelectOption[] = [];
  const valoresVistos = new Set<string>();
  for (const opt of options) {
    const normalizada = typeof opt === 'string' ? { value: opt, label: opt } : opt;
    if (valoresVistos.has(normalizada.value)) continue;
    valoresVistos.add(normalizada.value);
    normalizedOptions.push(normalizada);
  }

  // Selected option
  const selectedOption = normalizedOptions.find((opt) => opt.value === value);

  // Filter options if searchable
  const filteredOptions = normalizedOptions.filter((opt) => {
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    return (
      opt.label.toLowerCase().includes(term) ||
      opt.value.toLowerCase().includes(term) ||
      (opt.description && opt.description.toLowerCase().includes(term))
    );
  });

  // Close on click outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const sizeClasses = {
    sm: 'py-1.5 px-2.5 text-xs rounded-lg',
    md: 'py-2 px-3 text-xs sm:text-xs rounded-xl',
    lg: 'py-2.5 px-3.5 text-sm rounded-xl',
  };

  const handleSelect = (val: string) => {
    onChange(val);
    setIsOpen(false);
    setSearchTerm('');
    triggerRef.current?.focus({ preventScroll: true });
  };

  const alternar = () => {
    if (!isOpen && containerRef.current) {
      const r = containerRef.current.getBoundingClientRect();
      const abaixo = window.innerHeight - r.bottom;
      setAbrirParaCima(abaixo < 300 && r.top > abaixo);
    }
    setIsOpen(!isOpen);
  };

  // Item selecionado visível ao abrir, sem rolar a página.
  useEffect(() => {
    if (!isOpen || !listaRef.current) return;
    const ativo = listaRef.current.querySelector<HTMLButtonElement>('[aria-selected="true"]');
    if (ativo) {
      listaRef.current.scrollTop = Math.max(
        0, ativo.offsetTop - listaRef.current.clientHeight / 2,
      );
    }
  }, [isOpen]);

  const aoTeclar = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      setIsOpen(false);
      setSearchTerm('');
      triggerRef.current?.focus({ preventScroll: true });
      return;
    }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !isOpen && !disabled) {
      e.preventDefault();
      alternar();
      return;
    }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && isOpen && listaRef.current) {
      e.preventDefault();
      const itens = Array.from(
        listaRef.current.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
      );
      const atual = itens.indexOf(document.activeElement as HTMLButtonElement);
      const proximo = e.key === 'ArrowDown'
        ? itens[Math.min(atual + 1, itens.length - 1)]
        : itens[Math.max(atual - 1, 0)];
      proximo?.focus();
    }
  };

  return (
    <div className={`relative w-full ${className}`} ref={containerRef} onKeyDown={aoTeclar}>
      {label && (
        <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
          {label} {required && <span className="text-rose-500">*</span>}
        </label>
      )}

      {/* Trigger Button */}
      <button
        type="button"
        ref={triggerRef}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={alternar}
        className={`w-full text-left bg-white border transition-all duration-150 flex items-center justify-between cursor-pointer focus:outline-none ${
          isOpen
            ? 'border-sky-500 ring-2 ring-sky-500/20 shadow-xs'
            : 'border-slate-300 hover:border-slate-400'
        } ${sizeClasses[size]} ${disabled ? 'bg-slate-100 opacity-60 cursor-not-allowed' : ''}`}
      >
        <div className="flex items-center space-x-2 truncate mr-2">
          {icon && <span className="text-slate-400 shrink-0">{icon}</span>}
          {selectedOption ? (
            <span className="font-extrabold text-slate-800 truncate">
              {selectedOption.label}
            </span>
          ) : (
            <span className="text-slate-400 font-medium truncate">
              {placeholder}
            </span>
          )}
          {selectedOption?.badge && (
            <span
              className={`text-[9px] px-1.5 py-0.5 rounded font-black uppercase tracking-wider shrink-0 ${
                selectedOption.badgeColor || 'bg-sky-100 text-sky-800'
              }`}
            >
              {selectedOption.badge}
            </span>
          )}
        </div>

        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
            isOpen ? 'rotate-180 text-sky-600' : ''
          }`}
        />
      </button>

      {/* Dropdown Menu */}
      {isOpen && !disabled && (
        <div style={{ backgroundColor: '#fff', opacity: 1 }} className={`absolute z-[9999] left-0 right-0 bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-100 ${abrirParaCima ? 'bottom-full mb-1' : 'mt-1'}`}>
          {/* Search box if searchable or options > 6 */}
          {(searchable || normalizedOptions.length > 6) && (
            <div style={{ backgroundColor: '#f8fafc', opacity: 1 }} className="p-2 border-b border-slate-100 bg-slate-50 flex items-center space-x-2">
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0 ml-1" />
              <input
                type="text"
                autoFocus
                placeholder="Buscar opção..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full text-xs bg-transparent border-none focus:outline-none text-slate-800 font-medium placeholder-slate-400"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="p-0.5 hover:bg-slate-200 rounded text-slate-400"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}

          {/* Options List */}
          <div ref={listaRef} role="listbox" style={{ backgroundColor: '#fff', opacity: 1 }} className="max-h-60 overflow-y-auto py-1 divide-y divide-slate-50">
            {filteredOptions.length === 0 ? (
              <div className="p-3 text-center text-xs text-slate-400 italic">
                Nenhuma opção encontrada
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelect(opt.value)}
                    className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between hover:bg-sky-50 transition-colors cursor-pointer ${
                      isSelected ? 'bg-sky-50/80 font-black text-sky-900' : 'font-medium text-slate-700'
                    }`}
                  >
                    <div className="truncate mr-2">
                      <div className="flex items-center space-x-2">
                        <span>{opt.label}</span>
                        {opt.badge && (
                          <span
                            className={`text-[9px] px-1.5 py-0.2 rounded font-bold uppercase ${
                              opt.badgeColor || 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {opt.badge}
                          </span>
                        )}
                      </div>
                      {opt.description && (
                        <p className="text-[10px] text-slate-400 font-normal truncate mt-0.5">
                          {opt.description}
                        </p>
                      )}
                    </div>

                    {isSelected && (
                      <Check className="w-4 h-4 text-sky-600 shrink-0 ml-2" />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
