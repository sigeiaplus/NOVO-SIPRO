import React from 'react';
import { Student, FormMode } from '../../types/student';
import { ESTADOS_BRASIL } from '../../data/mockData';
import {
  generateSimadeCode,
  generateInepCode,
  formatDateToDisplay,
} from '../../utils/codeAndDateUtils';
import { Sparkles, Info } from 'lucide-react';

interface Step1Props {
  formData: Student;
  onChange: (updated: Partial<Student>) => void;
  mode: FormMode;
}

export const Step1Identification: React.FC<Step1Props> = ({
  formData,
  onChange,
  mode,
}) => {
  const isReadOnly = mode === 'VISUALIZAR';

  // Um campo só: o input de data vira DD/MM/AAAA + calendário próprio
  // azul/verde pelo CalendarioProprioGlobal, sem seletor nativo por baixo.
  const nascimentoIso = (() => {
    const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(formData.dataNascimento || '');
    if (br) return `${br[3]}-${br[2]}-${br[1]}`;
    return /^\d{4}-\d{2}-\d{2}/.test(formData.dataNascimento || '')
      ? (formData.dataNascimento || '').slice(0, 10) : '';
  })();
  const handleNascimentoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onChange({ dataNascimento: e.target.value ? formatDateToDisplay(e.target.value) : '' });
  };

  const handleGenerateSimade = () => {
    const newSimade = generateSimadeCode(formData.dataNascimento);
    onChange({ codigoSimade: newSimade });
  };

  const handleGenerateInep = () => {
    const newInep = generateInepCode();
    onChange({ codigoInep: newInep });
  };

  return (
    <div className="space-y-6">
      
      {/* Section 1: Dados Pessoais Basicos */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
        <h3 className="text-xs font-bold text-blue-900 uppercase tracking-wider border-b border-slate-100 pb-2 flex items-center justify-between">
          <span>Dados Pessoais Principais</span>
          <span className="text-[10px] text-slate-400 font-normal">* Campos obrigatórios</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          
          {/* Nome Completo */}
          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Nome Completo do Aluno <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              disabled={isReadOnly}
              value={formData.nomeCompleto || ''}
              onChange={(e) => onChange({ nomeCompleto: e.target.value })}
              placeholder="Digite o nome civil completo"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white disabled:bg-slate-100 text-slate-800 font-semibold"
            />
          </div>

          {/* Nome Social */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Nome Social / Preferencial
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={formData.nomeSocial || ''}
              onChange={(e) => onChange({ nomeSocial: e.target.value })}
              placeholder="Opcional"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white disabled:bg-slate-100 text-slate-800"
            />
          </div>

          {/* Data de Nascimento: um campo só DD/MM/AAAA, calendário próprio */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Data de Nascimento <span className="text-rose-500">*</span>
            </label>
            <input
              type="date"
              required
              disabled={isReadOnly}
              value={nascimentoIso}
              onChange={handleNascimentoChange}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white disabled:bg-slate-100 text-slate-800 font-semibold"
            />
          </div>

          {/* Sexo */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Sexo <span className="text-rose-500">*</span>
            </label>
            <select
              disabled={isReadOnly}
              value={formData.sexo || 'Masculino'}
              onChange={(e) => onChange({ sexo: e.target.value as any })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white disabled:bg-slate-100 text-slate-800 font-medium"
            >
              <option value="Masculino">Masculino</option>
              <option value="Feminino">Feminino</option>
              <option value="Outro">Outro</option>
            </select>
          </div>

          {/* Cor / Raça */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Cor / Raça <span className="text-rose-500">*</span>
            </label>
            <select
              disabled={isReadOnly}
              value={formData.corRaca || 'Não declarada'}
              onChange={(e) => onChange({ corRaca: e.target.value as any })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white disabled:bg-slate-100 text-slate-800 font-medium"
            >
              <option value="Branca">Branca</option>
              <option value="Preta">Preta</option>
              <option value="Parda">Parda</option>
              <option value="Amarela">Amarela</option>
              <option value="Indígena">Indígena</option>
              <option value="Não declarada">Não declarada</option>
            </select>
          </div>

          {/* Benefícios de programas sociais */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Recebe benefícios de programas sociais?
            </label>
            <select
              disabled={isReadOnly}
              value={formData.recebeBeneficiosProgramasSociais ? 'SIM' : 'NÃO'}
              onChange={(e) => onChange({ recebeBeneficiosProgramasSociais: e.target.value === 'SIM' })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white disabled:bg-slate-100 text-slate-800 font-medium"
            >
              <option value="NÃO">NÃO</option>
              <option value="SIM">SIM</option>
            </select>
          </div>

        </div>
      </div>

      {/* Section 2: Nacionalidade e Naturalidade */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
        <h3 className="text-xs font-bold text-blue-900 uppercase tracking-wider border-b border-slate-100 pb-2">
          Nacionalidade e Naturalidade
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          
          {/* Nacionalidade */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Nacionalidade <span className="text-rose-500">*</span>
            </label>
            <select
              disabled={isReadOnly}
              value={formData.nacionalidade || 'Brasileira'}
              onChange={(e) => onChange({ nacionalidade: e.target.value as any })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white disabled:bg-slate-100 text-slate-800 font-medium"
            >
              <option value="Brasileira">Brasileira</option>
              <option value="Naturalizado">Naturalizado(a)</option>
              <option value="Estrangeiro">Estrangeiro(a)</option>
            </select>
          </div>

          {/* UF de Nascimento */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              UF de Nascimento <span className="text-rose-500">*</span>
            </label>
            <select
              disabled={isReadOnly}
              value={formData.ufNascimento || 'MG'}
              onChange={(e) => onChange({ ufNascimento: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white disabled:bg-slate-100 text-slate-800 font-medium"
            >
              {ESTADOS_BRASIL.map((uf) => (
                <option key={uf} value={uf}>
                  {uf}
                </option>
              ))}
            </select>
          </div>

          {/* Município de Nascimento */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Município de Nascimento <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={formData.municipioNascimento || ''}
              onChange={(e) => onChange({ municipioNascimento: e.target.value })}
              placeholder="Ex: Belo Horizonte"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white disabled:bg-slate-100 text-slate-800 font-medium"
            />
          </div>

          {/* Condicional Estrangeiro */}
          {formData.nacionalidade === 'Estrangeiro' && (
            <>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  País de Origem <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={formData.paisOrigem || ''}
                  onChange={(e) => onChange({ paisOrigem: e.target.value })}
                  placeholder="Ex: Venezuela, Bolívia..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white disabled:bg-slate-100 text-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Data de Entrada no Brasil
                </label>
                <input
                  type="text"
                  maxLength={10}
                  disabled={isReadOnly}
                  value={formData.dataEntradaPais || ''}
                  onChange={(e) => onChange({ dataEntradaPais: formatMaskedDate(e.target.value) })}
                  placeholder="DD/MM/AAAA"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white disabled:bg-slate-100 text-slate-800 font-mono"
                />
              </div>
            </>
          )}

        </div>
      </div>

      {/* Section 3: Identificadores no Sistema com Regras SIREDE */}
      <div className="bg-slate-50 p-5 rounded-xl border border-slate-200 space-y-4">
        <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider border-b border-slate-200 pb-2 flex items-center justify-between">
          <span>Identificadores de Rede (Regras Automáticas SIREDE)</span>
          <span className="text-[10px] text-blue-700 font-semibold flex items-center gap-1">
            <Info className="w-3.5 h-3.5" />
            Padrão Interno SIREDE
          </span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          
          {/* SIMADE */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-bold text-slate-600">
                Código SIMADE
              </label>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={handleGenerateSimade}
                  className="text-[10px] font-bold text-blue-700 hover:text-blue-900 bg-blue-100 hover:bg-blue-200 border border-blue-300 px-2.5 py-1 rounded-lg transition-all flex items-center gap-1 cursor-pointer shadow-2xs"
                >
                  <Sparkles className="w-3 h-3 text-amber-500" />
                  Gerar Código SIMADE
                </button>
              )}
            </div>
            <input
              type="text"
              disabled={isReadOnly}
              value={formData.codigoSimade || ''}
              onChange={(e) => onChange({ codigoSimade: e.target.value })}
              placeholder="Ex: 10123456"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 text-slate-800 font-mono font-bold tracking-wide"
            />
            <p className="text-[10px] text-slate-500 mt-1">
              • Regra SIREDE: Prefixo conforme ano de nascimento (Ex: 2014 → 10, total 8 dígitos).
            </p>
          </div>

          {/* INEP */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-bold text-slate-600">
                Código INEP
              </label>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={handleGenerateInep}
                  className="text-[10px] font-bold text-blue-700 hover:text-blue-900 bg-blue-100 hover:bg-blue-200 border border-blue-300 px-2.5 py-1 rounded-lg transition-all flex items-center gap-1 cursor-pointer shadow-2xs"
                >
                  <Sparkles className="w-3 h-3 text-amber-500" />
                  Gerar ID INEP
                </button>
              )}
            </div>
            <input
              type="text"
              disabled={isReadOnly}
              value={formData.codigoInep || ''}
              onChange={(e) => onChange({ codigoInep: e.target.value })}
              placeholder="Ex: 123456789012"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 text-slate-800 font-mono font-bold tracking-wide"
            />
            <p className="text-[10px] text-slate-500 mt-1">
              • Regra SIREDE: 12 dígitos iniciando com 1. 5 primeiros dígitos = Grupo Familiar.
            </p>
          </div>

          {/* Situação Cadastral */}
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Situação Cadastral na Rede
            </label>
            <select
              disabled={isReadOnly}
              value={formData.situacaoCadastral}
              onChange={(e) => onChange({ situacaoCadastral: e.target.value as any })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 text-slate-800 font-bold"
            >
              <option value="Ativo">Ativo</option>
              <option value="Transferido">Transferido</option>
              <option value="Inativo">Inativo / Desistente</option>
              <option value="Pendente">Pendente de Documentação</option>
            </select>
          </div>

        </div>
      </div>

    </div>
  );
};

