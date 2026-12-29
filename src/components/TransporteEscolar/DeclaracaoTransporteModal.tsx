import React, { useState, useEffect } from 'react';
import { School } from '../../types/student';
import { DeclaracaoTransporteEscolar } from '../../types/transporteEscolar';
import {
  FileText,
  X,
  CheckCircle,
  HelpCircle,
  Building2,
  Bus,
  MapPin,
  ShieldAlert,
  Save,
  Check,
} from 'lucide-react';

interface DeclaracaoTransporteModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeSchool: School;
  declaracao: DeclaracaoTransporteEscolar | null;
  onSaveDeclaracao: (decl: DeclaracaoTransporteEscolar) => void;
}

export const DeclaracaoTransporteModal: React.FC<DeclaracaoTransporteModalProps> = ({
  isOpen,
  onClose,
  activeSchool,
  declaracao,
  onSaveDeclaracao,
}) => {
  const [formData, setFormData] = useState<DeclaracaoTransporteEscolar>({
    id: declaracao?.id || 'dec-' + Date.now(),
    escolaId: activeSchool.id,
    respondido: declaracao?.respondido ?? false,
    dataResposta: declaracao?.dataResposta || new Date().toISOString().split('T')[0],
    possuiTransporte: declaracao?.possuiTransporte || 'Sim',
    orgaoResponsavel: declaracao?.orgaoResponsavel || 'Município',
    orgaoResponsavelOutro: declaracao?.orgaoResponsavelOutro || '',
    bairrosEMunicipioAtendidos: declaracao?.bairrosEMunicipioAtendidos || '',
    numeroRotasAproximado: declaracao?.numeroRotasAproximado || 1,
    possuiContratoAtivo: declaracao?.possuiContratoAtivo || 'Não',
    detalhesContrato: declaracao?.detalhesContrato || '',
    raioAtendimentoKm: declaracao?.raioAtendimentoKm || 5,
    pagoValorEscolaOrgao: declaracao?.pagoValorEscolaOrgao || 'Não',
    detalhesValorOrgao: declaracao?.detalhesValorOrgao || '',
    controlaQuemUsa: declaracao?.controlaQuemUsa || 'Sim',
    comoFazControle: declaracao?.comoFazControle || '',
    usoDeAcordoComEndereco: declaracao?.usoDeAcordoComEndereco || 'Sim',
    quemPodeUtilizar: declaracao?.quemPodeUtilizar || '',
    existeDocumentoAutorizacao: declaracao?.existeDocumentoAutorizacao || 'Sim',
    detalhesAutorizacao: declaracao?.detalhesAutorizacao || '',
    rotaAtendeMaisDeUmBairro: declaracao?.rotaAtendeMaisDeUmBairro || 'Sim',
    veiculoPossuiMaisDeUmaRota: declaracao?.veiculoPossuiMaisDeUmaRota || 'Sim',
    existeAlunoResidenteNaoUtiliza: declaracao?.existeAlunoResidenteNaoUtiliza || 'Não',
    paisPagamValor: declaracao?.paisPagamValor || 'Não',
    detalhesPagamentoPais: declaracao?.detalhesPagamentoPais || '',
    observacoesAdicionais: declaracao?.observacoesAdicionais || '',
  });

  useEffect(() => {
    if (declaracao) {
      setFormData(declaracao);
    } else {
      setFormData((prev) => ({
        ...prev,
        escolaId: activeSchool.id,
        bairrosEMunicipioAtendidos: prev.bairrosEMunicipioAtendidos || activeSchool.city || '',
      }));
    }
  }, [declaracao, activeSchool.id]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload: DeclaracaoTransporteEscolar = {
      ...formData,
      escolaId: activeSchool.id,
      respondido: true,
      dataResposta: new Date().toISOString().split('T')[0],
      atualizadoEm: new Date().toISOString(),
    };
    onSaveDeclaracao(payload);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-900/80 backdrop-blur-xs overflow-y-auto">
      <div className="relative w-full max-w-4xl bg-white rounded-2xl shadow-2xl border border-sky-100 flex flex-col max-h-[92vh] my-auto">
        {/* Header */}
        <div className="px-6 py-5 bg-gradient-to-r from-sky-900 via-sky-800 to-indigo-900 text-white rounded-t-2xl flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 bg-sky-500/20 backdrop-blur-md rounded-xl border border-sky-300/30 text-sky-200">
              <FileText className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-black tracking-tight text-white flex items-center gap-2">
                Questionário de Declaração de Transporte Escolar
              </h2>
              <p className="text-xs text-sky-200 font-medium">
                {activeSchool.name} — Declaração Única Obrigatoria (Editável a qualquer momento)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-sky-200 hover:text-white hover:bg-white/10 rounded-xl transition-colors"
            title="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-6 text-slate-800 text-sm">
          {/* Banner orientativo */}
          <div className="p-4 bg-sky-50 rounded-xl border border-sky-200 flex items-start space-x-3 text-sky-900">
            <HelpCircle className="w-5 h-5 text-sky-600 shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed">
              <span className="font-bold block text-sky-950 mb-0.5">Orientações do Sistema SIGEIA+:</span>
              Este formulário compõe a declaração cadastral da unidade escolar referente à operação e regras
              de transporte. Ele precisa ser preenchido para liberação integral dos registros de rotas,
              veículos e bairros.
            </div>
          </div>

          {/* Grupo 1: Informações Gerais do Órgão */}
          <div className="bg-slate-50 p-5 rounded-xl border border-slate-200 space-y-4">
            <h3 className="font-bold text-sky-900 uppercase tracking-wider text-xs flex items-center gap-2 border-b border-slate-200 pb-2">
              <Building2 className="w-4 h-4 text-sky-600" />
              1. Gestão e Órgão Responsável
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  1. A escola possui transporte escolar?
                </label>
                <div className="flex gap-4">
                  {(['Sim', 'Não'] as const).map((opt) => (
                    <label key={opt} className="flex items-center space-x-2 cursor-pointer">
                      <input
                        type="radio"
                        name="possuiTransporte"
                        value={opt}
                        checked={formData.possuiTransporte === opt}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            possuiTransporte: e.target.value as 'Sim' | 'Não',
                          })
                        }
                        className="text-sky-600 focus:ring-sky-500"
                      />
                      <span className="font-semibold text-xs">{opt}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  2. Selecione o órgão responsável pelo transporte:
                </label>
                <select
                  value={formData.orgaoResponsavel}
                  onChange={(e) => setFormData({ ...formData, orgaoResponsavel: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-sky-500 text-xs font-medium"
                >
                  <option value="Município">Município (Prefeitura Municipal)</option>
                  <option value="Estado">Estado (Secretaria Estadual)</option>
                  <option value="Outro">Outro (Especifique abaixo)</option>
                </select>
                {formData.orgaoResponsavel === 'Outro' && (
                  <input
                    type="text"
                    placeholder="Especifique o órgão responsável"
                    value={formData.orgaoResponsavelOutro || ''}
                    onChange={(e) => setFormData({ ...formData, orgaoResponsavelOutro: e.target.value })}
                    className="w-full mt-2 px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                  />
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  3. Indique os bairros atendidos e seu município:
                </label>
                <textarea
                  rows={2}
                  placeholder="Ex: Centro, Bairro Novo, Zona Rural Norte - Belo Horizonte/MG"
                  value={formData.bairrosEMunicipioAtendidos}
                  onChange={(e) => setFormData({ ...formData, bairrosEMunicipioAtendidos: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    4. Nº aproximado de rotas:
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={formData.numeroRotasAproximado}
                    onChange={(e) =>
                      setFormData({ ...formData, numeroRotasAproximado: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    6. Raio aproximado (em KM):
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={formData.raioAtendimentoKm}
                    onChange={(e) =>
                      setFormData({ ...formData, raioAtendimentoKm: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Grupo 2: Contratos e Finanças */}
          <div className="bg-slate-50 p-5 rounded-xl border border-slate-200 space-y-4">
            <h3 className="font-bold text-sky-900 uppercase tracking-wider text-xs flex items-center gap-2 border-b border-slate-200 pb-2">
              <FileText className="w-4 h-4 text-sky-600" />
              2. Convenios, Contratos e Financeiro
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  5. Há algum contrato ativo entre o órgão e a escola?
                </label>
                <div className="flex gap-4 mb-2">
                  {(['Sim', 'Não'] as const).map((opt) => (
                    <label key={opt} className="flex items-center space-x-2 cursor-pointer">
                      <input
                        type="radio"
                        name="possuiContratoAtivo"
                        value={opt}
                        checked={formData.possuiContratoAtivo === opt}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            possuiContratoAtivo: e.target.value as 'Sim' | 'Não',
                          })
                        }
                        className="text-sky-600 focus:ring-sky-500"
                      />
                      <span className="font-semibold text-xs">{opt}</span>
                    </label>
                  ))}
                </div>
                {formData.possuiContratoAtivo === 'Sim' && (
                  <input
                    type="text"
                    placeholder="Indique o nº e ano do contrato ou termo"
                    value={formData.detalhesContrato || ''}
                    onChange={(e) => setFormData({ ...formData, detalhesContrato: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  7. É pago algum valor entre a escola e o órgão?
                </label>
                <div className="flex gap-4 mb-2">
                  {(['Sim', 'Não'] as const).map((opt) => (
                    <label key={opt} className="flex items-center space-x-2 cursor-pointer">
                      <input
                        type="radio"
                        name="pagoValorEscolaOrgao"
                        value={opt}
                        checked={formData.pagoValorEscolaOrgao === opt}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            pagoValorEscolaOrgao: e.target.value as 'Sim' | 'Não',
                          })
                        }
                        className="text-sky-600 focus:ring-sky-500"
                      />
                      <span className="font-semibold text-xs">{opt}</span>
                    </label>
                  ))}
                </div>
                {formData.pagoValorEscolaOrgao === 'Sim' && (
                  <input
                    type="text"
                    placeholder="Indique o valor ou repasse acertado"
                    value={formData.detalhesValorOrgao || ''}
                    onChange={(e) => setFormData({ ...formData, detalhesValorOrgao: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                  />
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  14. Há um valor pago para a escola pelos pais/responsáveis?
                </label>
                <div className="flex gap-4 mb-2">
                  {(['Sim', 'Não'] as const).map((opt) => (
                    <label key={opt} className="flex items-center space-x-2 cursor-pointer">
                      <input
                        type="radio"
                        name="paisPagamValor"
                        value={opt}
                        checked={formData.paisPagamValor === opt}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            paisPagamValor: e.target.value as 'Sim' | 'Não',
                          })
                        }
                        className="text-sky-600 focus:ring-sky-500"
                      />
                      <span className="font-semibold text-xs">{opt}</span>
                    </label>
                  ))}
                </div>
                {formData.paisPagamValor === 'Sim' && (
                  <input
                    type="text"
                    placeholder="Especifique a mensalidade ou taxa cobrada"
                    value={formData.detalhesPagamentoPais || ''}
                    onChange={(e) => setFormData({ ...formData, detalhesPagamentoPais: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  10. Existe algum documento ou autorização para utilizar o transporte?
                </label>
                <div className="flex gap-4 mb-2">
                  {(['Sim', 'Não'] as const).map((opt) => (
                    <label key={opt} className="flex items-center space-x-2 cursor-pointer">
                      <input
                        type="radio"
                        name="existeDocumentoAutorizacao"
                        value={opt}
                        checked={formData.existeDocumentoAutorizacao === opt}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            existeDocumentoAutorizacao: e.target.value as 'Sim' | 'Não',
                          })
                        }
                        className="text-sky-600 focus:ring-sky-500"
                      />
                      <span className="font-semibold text-xs">{opt}</span>
                    </label>
                  ))}
                </div>
                {formData.existeDocumentoAutorizacao === 'Sim' && (
                  <input
                    type="text"
                    placeholder="Ex: Carteirinha, Termo assinado, Ficha de solicitação"
                    value={formData.detalhesAutorizacao || ''}
                    onChange={(e) => setFormData({ ...formData, detalhesAutorizacao: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                  />
                )}
              </div>
            </div>
          </div>

          {/* Grupo 3: Controle e Critérios de Acesso */}
          <div className="bg-slate-50 p-5 rounded-xl border border-slate-200 space-y-4">
            <h3 className="font-bold text-sky-900 uppercase tracking-wider text-xs flex items-center gap-2 border-b border-slate-200 pb-2">
              <Bus className="w-4 h-4 text-sky-600" />
              3. Regras de Atendimento, Rotas e Usuários
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  8. A escola controla quem usa o transporte?
                </label>
                <div className="flex gap-4 mb-2">
                  {(['Sim', 'Não'] as const).map((opt) => (
                    <label key={opt} className="flex items-center space-x-2 cursor-pointer">
                      <input
                        type="radio"
                        name="controlaQuemUsa"
                        value={opt}
                        checked={formData.controlaQuemUsa === opt}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            controlaQuemUsa: e.target.value as 'Sim' | 'Não',
                          })
                        }
                        className="text-sky-600 focus:ring-sky-500"
                      />
                      <span className="font-semibold text-xs">{opt}</span>
                    </label>
                  ))}
                </div>
                {formData.controlaQuemUsa === 'Sim' && (
                  <input
                    type="text"
                    placeholder="Como é feito o controle? (Ex: Chamada no ônibus, crachá, QR Code)"
                    value={formData.comoFazControle || ''}
                    onChange={(e) => setFormData({ ...formData, comoFazControle: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  9. O uso é de acordo com o endereço/bairro? Quem pode utilizar?
                </label>
                <div className="flex gap-4 mb-2">
                  {(['Sim', 'Não'] as const).map((opt) => (
                    <label key={opt} className="flex items-center space-x-2 cursor-pointer">
                      <input
                        type="radio"
                        name="usoDeAcordoComEndereco"
                        value={opt}
                        checked={formData.usoDeAcordoComEndereco === opt}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            usoDeAcordoComEndereco: e.target.value as 'Sim' | 'Não',
                          })
                        }
                        className="text-sky-600 focus:ring-sky-500"
                      />
                      <span className="font-semibold text-xs">{opt}</span>
                    </label>
                  ))}
                </div>
                <input
                  type="text"
                  placeholder="Detalhamento de público (Ex: Estudantes da Zona Rural, estudantes PNE)"
                  value={formData.quemPodeUtilizar || ''}
                  onChange={(e) => setFormData({ ...formData, quemPodeUtilizar: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  11. Uma rota pode atender em mais de um bairro?
                </label>
                <div className="flex gap-4">
                  {(['Sim', 'Não'] as const).map((opt) => (
                    <label key={opt} className="flex items-center space-x-2 cursor-pointer">
                      <input
                        type="radio"
                        name="rotaAtendeMaisDeUmBairro"
                        value={opt}
                        checked={formData.rotaAtendeMaisDeUmBairro === opt}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            rotaAtendeMaisDeUmBairro: e.target.value as 'Sim' | 'Não',
                          })
                        }
                        className="text-sky-600 focus:ring-sky-500"
                      />
                      <span className="font-semibold text-xs">{opt}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  12. Um veículo pode possuir mais de uma rota?
                </label>
                <div className="flex gap-4">
                  {(['Sim', 'Não'] as const).map((opt) => (
                    <label key={opt} className="flex items-center space-x-2 cursor-pointer">
                      <input
                        type="radio"
                        name="veiculoPossuiMaisDeUmaRota"
                        value={opt}
                        checked={formData.veiculoPossuiMaisDeUmaRota === opt}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            veiculoPossuiMaisDeUmaRota: e.target.value as 'Sim' | 'Não',
                          })
                        }
                        className="text-sky-600 focus:ring-sky-500"
                      />
                      <span className="font-semibold text-xs">{opt}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  13. Estudante em bairro atendido que não usa o serviço?
                </label>
                <div className="flex gap-4">
                  {(['Sim', 'Não'] as const).map((opt) => (
                    <label key={opt} className="flex items-center space-x-2 cursor-pointer">
                      <input
                        type="radio"
                        name="existeAlunoResidenteNaoUtiliza"
                        value={opt}
                        checked={formData.existeAlunoResidenteNaoUtiliza === opt}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            existeAlunoResidenteNaoUtiliza: e.target.value as 'Sim' | 'Não',
                          })
                        }
                        className="text-sky-600 focus:ring-sky-500"
                      />
                      <span className="font-semibold text-xs">{opt}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Grupo 4: Observações Gerais */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Observações Adicionais / Notas da Secretaria:
            </label>
            <textarea
              rows={3}
              placeholder="Digite aqui particularidades ou observações importantes sobre o transporte escolar desta unidade..."
              value={formData.observacoesAdicionais || ''}
              onChange={(e) => setFormData({ ...formData, observacoesAdicionais: e.target.value })}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
            />
          </div>

          {/* Action Footer */}
          <div className="pt-4 border-t border-slate-200 flex items-center justify-end space-x-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
            >
              Cancelar / Fechar
            </button>
            <button
              type="submit"
              className="px-6 py-2.5 text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 rounded-xl shadow-md transition-all flex items-center space-x-2"
            >
              <Save className="w-4 h-4" />
              <span>Salvar Declaração de Transporte</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
