import React, { useState } from 'react';
import { Search, MapPin, FileCheck, Loader2 } from 'lucide-react';
import { Student, FormMode } from '../../types/student';
import { ESTADOS_BRASIL } from '../../data/mockData';
import { formatMaskedCep, fetchAddressByCep } from '../../utils/codeAndDateUtils';

interface Step3Props {
  formData: Student;
  onChange: (updated: Partial<Student>) => void;
  mode: FormMode;
}

export const Step3DocsAddress: React.FC<Step3Props> = ({
  formData,
  onChange,
  mode,
}) => {
  const isReadOnly = mode === 'VISUALIZAR';
  const [isSearchingCep, setIsSearchingCep] = useState(false);
  const [cepNotFound, setCepNotFound] = useState(false);

  const docs = formData.documentos || {
    certidaoTipo: 'Nova',
    certidaoMatricula: '',
    cpf: '',
    rgNumero: '',
    rgOrgaoEmissor: 'PCMG',
    rgUfEmissao: 'MG',
    cartaoSus: '',
  };
  const address = formData.endereco || {
    cep: '',
    logradouro: '',
    numero: '',
    bairro: '',
    municipio: 'Belo Horizonte',
    uf: 'MG',
    zona: 'Urbana',
    atendimentoHospitalarDomiciliar: 'Não recebe',
    transporteEscolar: 'Não utiliza',
    poderPublicoTransporte: 'Municipal',
    veiculosTransporteRodoviario: [],
    veiculosTransporteAquaviario: [],
    opcaoTransporte: 'Não informado',
  };

  const updateDocs = (fields: Partial<typeof docs>) => {
    onChange({ documentos: { ...docs, ...fields } });
  };

  const updateAddress = (fields: Partial<typeof address>) => {
    onChange({ endereco: { ...address, ...fields } });
  };

  const performCepLookup = async (cepValue: string) => {
    const cleanDigits = cepValue.replace(/\D/g, '');
    if (cleanDigits.length !== 8) return;

    setIsSearchingCep(true);
    setCepNotFound(false);

    const result = await fetchAddressByCep(cepValue);
    setIsSearchingCep(false);

    if (result) {
      updateAddress({
        cep: formatMaskedCep(cepValue),
        logradouro: result.logradouro || address.logradouro,
        bairro: result.bairro || address.bairro,
        municipio: result.municipio || address.municipio,
        uf: result.uf || address.uf,
      });
    } else {
      setCepNotFound(true);
    }
  };

  const handleCepChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const masked = formatMaskedCep(e.target.value);
    updateAddress({ cep: masked });
    setCepNotFound(false);

    const rawDigits = masked.replace(/\D/g, '');
    if (rawDigits.length === 8) {
      performCepLookup(masked);
    }
  };

  return (
    <div className="space-y-6">
      
      {/* Section 1: Certidão de Nascimento & Documentos Pessoais */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
        <h3 className="text-xs font-bold text-blue-900 uppercase tracking-wider border-b border-slate-100 pb-2 flex items-center space-x-2">
          <FileCheck className="h-4 w-4 text-blue-600" />
          <span>Certidão de Nascimento & Registro Geral</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          
          {/* Tipo de Certidão */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Modelo da Certidão de Nascimento
            </label>
            <select
              disabled={isReadOnly}
              value={docs.certidaoTipo}
              onChange={(e) => updateDocs({ certidaoTipo: e.target.value as any })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-slate-100 text-slate-800 font-medium"
            >
              <option value="Nova">Nova (Com Matrícula de 32 dígitos)</option>
              <option value="Antiga">Antiga (Termo, Folha, Livro)</option>
            </select>
          </div>

          {/* Matrícula 32 dígitos se Nova */}
          {docs.certidaoTipo === 'Nova' ? (
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Número de Matrícula (32 dígitos)
              </label>
              <input
                type="text"
                disabled={isReadOnly}
                maxLength={32}
                value={docs.certidaoMatricula || ''}
                onChange={(e) => updateDocs({ certidaoMatricula: e.target.value })}
                placeholder="Ex: 01234567890123456789012345678901"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-slate-100 text-slate-800 font-mono"
              />
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Termo / Folha / Livro
                </label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={docs.certidaoTermo || ''}
                  onChange={(e) => updateDocs({ certidaoTermo: e.target.value })}
                  placeholder="Ex: Termo 123, Fls 45, Livro A-12"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 text-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Cartório Emissor
                </label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={docs.cartorioEmissor || ''}
                  onChange={(e) => updateDocs({ cartorioEmissor: e.target.value })}
                  placeholder="Nome do Cartório / Ofício"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 text-slate-800"
                />
              </div>
            </>
          )}

          {/* CPF do Aluno */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              CPF do Estudante
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={docs.cpf || ''}
              onChange={(e) => updateDocs({ cpf: e.target.value })}
              placeholder="000.000.000-00"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-slate-100 text-slate-800 font-mono font-semibold"
            />
          </div>

          {/* Cartão do SUS */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Cartão Nacional de Saúde (SUS)
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              maxLength={15}
              value={docs.cartaoSus || ''}
              onChange={(e) => updateDocs({ cartaoSus: e.target.value })}
              placeholder="15 dígitos"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-slate-100 text-slate-800 font-mono"
            />
          </div>

          {/* RG Número */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              RG / Carteira de Identidade
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={docs.rgNumero || ''}
              onChange={(e) => updateDocs({ rgNumero: e.target.value })}
              placeholder="Número do RG"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 text-slate-800 font-mono"
            />
          </div>

        </div>
      </div>

      {/* Section 2: Endereço Residencial e Transporte */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
        <h3 className="text-xs font-bold text-blue-900 uppercase tracking-wider border-b border-slate-100 pb-2 flex items-center space-x-2">
          <MapPin className="h-4 w-4 text-blue-600" />
          <span>Endereço Residencial e Transporte Escolar</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          
          {/* CEP com Busca Automática ViaCEP */}
          <div className="md:col-span-1">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              CEP (Busca Automática)
            </label>
            <div className="flex space-x-1 relative">
              <input
                type="text"
                disabled={isReadOnly || isSearchingCep}
                maxLength={9}
                value={address.cep || ''}
                onChange={handleCepChange}
                placeholder="00000-000"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-sky-500 bg-white disabled:bg-slate-100 font-mono font-bold text-slate-800"
              />
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={() => performCepLookup(address.cep || '')}
                  disabled={isSearchingCep || !address.cep || address.cep.length < 8}
                  className="px-2.5 bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 text-white rounded-lg text-xs font-semibold flex items-center shrink-0 transition-colors"
                  title="Buscar Endereço pelo CEP"
                >
                  {isSearchingCep ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Search className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
            </div>
            {isSearchingCep && (
              <p className="text-[10px] text-sky-600 font-bold mt-1 animate-pulse">
                Consultando CEP no ViaCEP...
              </p>
            )}
            {cepNotFound && (
              <p className="text-[10px] text-rose-600 font-bold mt-1">
                CEP não encontrado no ViaCEP. Digite o endereço manualmente.
              </p>
            )}
          </div>

          {/* Logradouro */}
          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Logradouro (Rua, Avenida, Alameda...)
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={address.logradouro || ''}
              onChange={(e) => updateAddress({ logradouro: e.target.value })}
              placeholder="Nome da rua ou avenida"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 text-slate-800 font-medium"
            />
          </div>

          {/* Número */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Número
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={address.numero || ''}
              onChange={(e) => updateAddress({ numero: e.target.value })}
              placeholder="Ex: 100, S/N"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 text-slate-800 font-medium"
            />
          </div>

          {/* Bairro */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Bairro
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={address.bairro || ''}
              onChange={(e) => updateAddress({ bairro: e.target.value })}
              placeholder="Nome do bairro"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 text-slate-800"
            />
          </div>

          {/* Município */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Município
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={address.municipio || ''}
              onChange={(e) => updateAddress({ municipio: e.target.value })}
              placeholder="Ex: Belo Horizonte"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 text-slate-800"
            />
          </div>

          {/* UF */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              UF
            </label>
            <select
              disabled={isReadOnly}
              value={address.uf || 'MG'}
              onChange={(e) => updateAddress({ uf: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 text-slate-800 font-medium"
            >
              {ESTADOS_BRASIL.map((uf) => (
                <option key={uf} value={uf}>
                  {uf}
                </option>
              ))}
            </select>
          </div>

          {/* Zona de Residência */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Zona de Residência
            </label>
            <select
              disabled={isReadOnly}
              value={address.zona || 'Urbana'}
              onChange={(e) => updateAddress({ zona: e.target.value as any })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 text-slate-800 font-medium"
            >
              <option value="Urbana">Urbana</option>
              <option value="Rural">Rural</option>
            </select>
          </div>

        </div>
      </div>

      {/* Seção 5: Recebe atendimento educacional em regime hospitalar ou domiciliar */}
      <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
        <div className="bg-slate-200/80 -mx-4 -mt-4 p-2.5 px-4 rounded-t-xl border-b border-slate-300 font-bold text-xs text-slate-800 uppercase tracking-wide">
          5 – Recebe atendimento educacional em regime hospitalar ou domiciliar
        </div>
        <div className="flex flex-wrap items-center gap-6 pt-1">
          {['Não recebe', 'Em domicílio', 'Em hospital'].map((op) => {
            const isChecked = (address.atendimentoHospitalarDomiciliar || 'Não recebe') === op;
            return (
              <label key={op} className="inline-flex items-center space-x-2 cursor-pointer text-xs font-semibold text-slate-700">
                <input
                  type="radio"
                  name="atendimentoHospitalar"
                  disabled={isReadOnly}
                  checked={isChecked}
                  onChange={() => updateAddress({ atendimentoHospitalarDomiciliar: op })}
                  className="h-4 w-4 text-sky-600 border-slate-300 focus:ring-sky-500"
                />
                <span>{op}</span>
              </label>
            );
          })}
        </div>
      </div>

      {/* Seção 6: Transporte Escolar Público completo (INEP / SIMADE) */}
      <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-4">
        {/* Header 6 */}
        <div className="bg-slate-200/80 -mx-4 -mt-4 p-2.5 px-4 rounded-t-xl border-b border-slate-300 font-bold text-xs text-slate-800 uppercase tracking-wide">
          6 – Transporte escolar público
        </div>

        <div className="flex flex-wrap items-center gap-6 pt-1">
          {['Utiliza', 'Não utiliza'].map((op) => {
            const isUtiliza = address.transporteEscolar === 'Utiliza' || (address.transporteEscolar && address.transporteEscolar !== 'Não utiliza');
            const isChecked = op === 'Utiliza' ? isUtiliza : !isUtiliza;
            return (
              <label key={op} className="inline-flex items-center space-x-2 cursor-pointer text-xs font-semibold text-slate-700">
                <input
                  type="radio"
                  name="transporteEscolarRadio"
                  disabled={isReadOnly}
                  checked={isChecked}
                  onChange={() => updateAddress({ transporteEscolar: op })}
                  className="h-4 w-4 text-sky-600 border-slate-300 focus:ring-sky-500"
                />
                <span>{op}</span>
              </label>
            );
          })}
        </div>

        {/* Detalhamento de Transporte caso utilize */}
        {(address.transporteEscolar === 'Utiliza' || (address.transporteEscolar && address.transporteEscolar !== 'Não utiliza')) && (
          <div className="space-y-4 pt-2 border-t border-slate-200">
            
            {/* 6a - Poder público responsável */}
            <div>
              <div className="bg-slate-200/60 -mx-4 p-2 px-4 border-y border-slate-300/80 font-bold text-[11px] text-slate-800 uppercase tracking-wide mb-2">
                6a – Poder público responsável pelo transporte escolar
              </div>
              <div className="flex flex-wrap items-center gap-6">
                {['Municipal', 'Estadual'].map((pod) => {
                  const isChecked = (address.poderPublicoTransporte || 'Municipal') === pod;
                  return (
                    <label key={pod} className="inline-flex items-center space-x-2 cursor-pointer text-xs font-semibold text-slate-700">
                      <input
                        type="radio"
                        name="poderPublicoRadio"
                        disabled={isReadOnly}
                        checked={isChecked}
                        onChange={() => updateAddress({ poderPublicoTransporte: pod })}
                        className="h-4 w-4 text-sky-600 border-slate-300 focus:ring-sky-500"
                      />
                      <span>{pod}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* 6b - Tipo de veículo utilizado */}
            <div>
              <div className="bg-slate-200/60 -mx-4 p-2 px-4 border-y border-slate-300/80 font-bold text-[11px] text-slate-800 uppercase tracking-wide mb-3">
                6b – Tipo de veículo utilizado no transporte escolar público
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Column 1: Rodoviário */}
                <div className="space-y-2">
                  <span className="text-xs font-bold text-slate-800 underline block mb-2">
                    Rodoviário
                  </span>
                  {[
                    'Vans/Kombis',
                    'Micro-ônibus',
                    'Ônibus',
                    'Bicicleta',
                    'Tração animal',
                    'Outro tipo de veículo rodoviário',
                  ].map((veic) => {
                    const list = Array.isArray(address.veiculosTransporteRodoviario) ? address.veiculosTransporteRodoviario : [];
                    const isChecked = list.includes(veic) || address.opcaoTransporte === veic;
                    return (
                      <label key={veic} className="flex items-center space-x-2 cursor-pointer text-xs text-slate-700 font-medium hover:text-slate-900">
                        <input
                          type="checkbox"
                          disabled={isReadOnly}
                          checked={isChecked}
                          onChange={(e) => {
                            if (isReadOnly) return;
                            const newList = e.target.checked
                              ? [...list, veic]
                              : list.filter((i) => i !== veic);
                            updateAddress({
                              veiculosTransporteRodoviario: newList,
                              opcaoTransporte: veic,
                            });
                          }}
                          className="h-4 w-4 text-sky-600 rounded border-slate-300 focus:ring-sky-500"
                        />
                        <span>{veic}</span>
                      </label>
                    );
                  })}
                </div>

                {/* Column 2: Aquaviário / Embarcação */}
                <div className="space-y-2">
                  <span className="text-xs font-bold text-slate-800 underline block mb-2">
                    Aquaviário/Embarcação
                  </span>
                  {[
                    'Capacidade de até 5 estudantes',
                    'Capacidade entre 5 e 15 estudantes',
                    'Capacidade entre 15 e 35 estudantes',
                    'Capacidade acima de 35 estudantes',
                  ].map((veic) => {
                    const list = Array.isArray(address.veiculosTransporteAquaviario) ? address.veiculosTransporteAquaviario : [];
                    const isChecked = list.includes(veic);
                    return (
                      <label key={veic} className="flex items-center space-x-2 cursor-pointer text-xs text-slate-700 font-medium hover:text-slate-900">
                        <input
                          type="checkbox"
                          disabled={isReadOnly}
                          checked={isChecked}
                          onChange={(e) => {
                            if (isReadOnly) return;
                            const newList = e.target.checked
                              ? [...list, veic]
                              : list.filter((i) => i !== veic);
                            updateAddress({ veiculosTransporteAquaviario: newList });
                          }}
                          className="h-4 w-4 text-sky-600 rounded border-slate-300 focus:ring-sky-500"
                        />
                        <span>{veic}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

          </div>
        )}
      </div>

    </div>
  );
};
