import React, { useState } from 'react';
import { Student, FormMode, FamilyMember, SiblingLink } from '../../types/student';
import {
  UserPlus,
  Users,
  Search,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  X,
  Sparkles,
} from 'lucide-react';
import { mostrarAtencao } from '../../lib/toastGlobal';

interface Step2Props {
  formData: Student;
  onChange: (updated: Partial<Student>) => void;
  mode: FormMode;
  allStudents?: Student[];
}

export const Step2FamilyGroup: React.FC<Step2Props> = ({
  formData,
  onChange,
  mode,
  allStudents = [],
}) => {
  const isReadOnly = mode === 'VISUALIZAR';

  // Sibling Search Inline State
  const [isSiblingFormOpen, setIsSiblingFormOpen] = useState<boolean>(false);
  const [siblingSimadeSearch, setSiblingSimadeSearch] = useState<string>('');
  const [siblingInepSearch, setSiblingInepSearch] = useState<string>('');
  const [siblingCpfSearch, setSiblingCpfSearch] = useState<string>('');

  const [siblingSearchResult, setSiblingSearchResult] = useState<{
    searched: boolean;
    candidate: Student | null;
    errorMsg: string | null;
  }>({
    searched: false,
    candidate: null,
    errorMsg: null,
  });

  const filiacaoList = formData.filiacao || [];

  const filiacao1 = filiacaoList[0] || {
    nome: '',
    tipo: 'Mãe',
    cpf: '',
    telefone: '',
    resideComAluno: true,
  };

  const filiacao2 = filiacaoList[1] || {
    nome: '',
    tipo: 'Pai',
    cpf: '',
    telefone: '',
    resideComAluno: false,
  };

  const updateFiliacao = (index: number, updatedFields: Partial<FamilyMember>) => {
    const newFiliacao = [...filiacaoList];
    if (!newFiliacao[0]) {
      newFiliacao[0] = {
        nome: '',
        tipo: 'Mãe',
        cpf: '',
        telefone: '',
        resideComAluno: true,
      };
    }
    if (!newFiliacao[1]) {
      newFiliacao[1] = {
        nome: '',
        tipo: 'Pai',
        cpf: '',
        telefone: '',
        resideComAluno: false,
      };
    }
    newFiliacao[index] = { ...newFiliacao[index], ...updatedFields };
    onChange({ filiacao: newFiliacao });
  };

  // Search Sibling in Real Database (allStudents)
  const handleSearchSibling = (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    const simadeClean = siblingSimadeSearch.trim().toLowerCase();
    const inepClean = siblingInepSearch.trim().toLowerCase();
    const cpfClean = siblingCpfSearch.trim().replace(/\D/g, '');

    if (!simadeClean && !inepClean && !cpfClean) {
      setSiblingSearchResult({
        searched: true,
        candidate: null,
        errorMsg: 'Por favor, informe pelo menos a Matrícula, INEP ou CPF para pesquisar o irmão na rede.',
      });
      return;
    }

    // Search in allStudents
    const found = allStudents.find((student) => {
      // Exclude self
      if (student.id === formData.id) return false;

      const sSimade = (student.codigoSimade || '').toLowerCase();
      const sInep = (student.codigoInep || '').toLowerCase();
      const sCpf = (student.documentos?.cpf || '').replace(/\D/g, '');

      if (simadeClean && sSimade.includes(simadeClean)) return true;
      if (inepClean && sInep.includes(inepClean)) return true;
      if (cpfClean && sCpf.length > 3 && sCpf.includes(cpfClean)) return true;

      return false;
    });

    if (found) {
      setSiblingSearchResult({
        searched: true,
        candidate: found,
        errorMsg: null,
      });
    } else {
      setSiblingSearchResult({
        searched: true,
        candidate: null,
        errorMsg: 'Atenção: Nenhum estudante foi localizado na rede escolar com os dados informados. Para vincular um irmão, ele precisa estar previamente cadastrado no sistema SIREDE.',
      });
    }
  };

  // Confirm Linking Sibling
  const handleConfirmAddSibling = (candidate: Student) => {
    const existingIrmaos = formData.irmaos || [];

    // Check if already linked
    if (existingIrmaos.some((i) => i.id === candidate.id)) {
      mostrarAtencao('Este irmão já está vinculado ao estudante.');
      return;
    }

    const newLink: SiblingLink = {
      id: candidate.id,
      nome: candidate.nomeCompleto,
      codigoSimade: candidate.codigoSimade,
      codigoInep: candidate.codigoInep,
      cpf: candidate.documentos?.cpf || '',
      escolaNome: candidate.escolaAtualId || 'Escola da Rede SIREDE',
    };

    const updatedIrmaos = [...existingIrmaos, newLink];
    onChange({ irmaos: updatedIrmaos });

    // Reset search form
    setIsSiblingFormOpen(false);
    setSiblingSimadeSearch('');
    setSiblingInepSearch('');
    setSiblingCpfSearch('');
    setSiblingSearchResult({ searched: false, candidate: null, errorMsg: null });
  };

  // Remove Sibling Link
  const handleRemoveSibling = (siblingId: string) => {
    const updated = (formData.irmaos || []).filter((i) => i.id !== siblingId);
    onChange({ irmaos: updated });
  };

  // Equalize INEP Family Group
  const handleEqualizeInepGroup = (candidateInep: string) => {
    if (!candidateInep || candidateInep.length < 5) return;
    const siblingPrefix = candidateInep.slice(0, 5);

    // Update current student's INEP prefix to match sibling's family group
    let currentInep = formData.codigoInep || '';
    if (currentInep.length >= 5) {
      currentInep = `${siblingPrefix}${currentInep.slice(5)}`;
    } else {
      currentInep = `${siblingPrefix}${Math.floor(1000000 + Math.random() * 9000000)}`;
    }

    onChange({ codigoInep: currentInep });
  };

  return (
    <div className="space-y-6">
      
      {/* Filiação 1 */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
        <h3 className="text-xs font-bold text-blue-900 uppercase tracking-wider border-b border-slate-100 pb-2 flex items-center justify-between">
          <span>Filiação 1 (Mãe / Responsável Principal)</span>
          <span className="text-[10px] bg-blue-100 text-blue-800 font-bold px-2 py-0.5 rounded">
            Principal
          </span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          
          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Nome Completo da Filiação 1 <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={filiacao1.nome || ''}
              onChange={(e) => updateFiliacao(0, { nome: e.target.value })}
              placeholder="Nome completo da mãe ou responsável"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-slate-100 text-slate-800 font-semibold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Grau de Parentesco / Vinculo <span className="text-rose-500">*</span>
            </label>
            <select
              disabled={isReadOnly}
              value={filiacao1.tipo || 'Mãe'}
              onChange={(e) => updateFiliacao(0, { tipo: e.target.value as any })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-slate-100 text-slate-800 font-medium"
            >
              <option value="Mãe">Mãe</option>
              <option value="Pai">Pai</option>
              <option value="Responsável Legal">Responsável Legal</option>
              <option value="Outro">Outro Responsável</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              CPF
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={filiacao1.cpf || ''}
              onChange={(e) => updateFiliacao(0, { cpf: e.target.value })}
              placeholder="000.000.000-00"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-slate-100 text-slate-800 font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Telefone de Contato / WhatsApp
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={filiacao1.telefone || ''}
              onChange={(e) => updateFiliacao(0, { telefone: e.target.value })}
              placeholder="(00) 00000-0000"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-slate-100 text-slate-800 font-medium"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Profissão
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={filiacao1.profissao || ''}
              onChange={(e) => updateFiliacao(0, { profissao: e.target.value })}
              placeholder="Ex: Professora, Autônomo..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-slate-100 text-slate-800"
            />
          </div>

        </div>

        {/* Reside com aluno Toggle */}
        <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-700">Reside com o estudante no mesmo endereço?</span>
          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              disabled={isReadOnly}
              checked={!!filiacao1.resideComAluno}
              onChange={(e) => updateFiliacao(0, { resideComAluno: e.target.checked })}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
          </label>
        </div>
      </div>

      {/* Filiação 2 */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
        <h3 className="text-xs font-bold text-blue-900 uppercase tracking-wider border-b border-slate-100 pb-2">
          Filiação 2 (Pai / Segundo Responsável)
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          
          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Nome Completo da Filiação 2
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={filiacao2.nome || ''}
              onChange={(e) => updateFiliacao(1, { nome: e.target.value })}
              placeholder="Nome completo do pai ou segundo responsável (se houver)"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-slate-100 text-slate-800 font-semibold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Grau de Parentesco / Vinculo
            </label>
            <select
              disabled={isReadOnly}
              value={filiacao2.tipo || 'Pai'}
              onChange={(e) => updateFiliacao(1, { tipo: e.target.value as any })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-slate-100 text-slate-800 font-medium"
            >
              <option value="Pai">Pai</option>
              <option value="Mãe">Mãe</option>
              <option value="Responsável Legal">Responsável Legal</option>
              <option value="Outro">Outro Responsável</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              CPF
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={filiacao2.cpf || ''}
              onChange={(e) => updateFiliacao(1, { cpf: e.target.value })}
              placeholder="000.000.000-00"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-slate-100 text-slate-800 font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Telefone de Contato
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={filiacao2.telefone || ''}
              onChange={(e) => updateFiliacao(1, { telefone: e.target.value })}
              placeholder="(00) 00000-0000"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-slate-100 text-slate-800 font-medium"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Profissão
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={filiacao2.profissao || ''}
              onChange={(e) => updateFiliacao(1, { profissao: e.target.value })}
              placeholder="Ex: Motorista..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-slate-100 text-slate-800"
            />
          </div>

        </div>
      </div>

      {/* BLOCO ESPECÍFICO: Irmãos do Aluno (Multi-Escolas SIREDE) */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
        
        {/* Yellow Warning Alert Banner */}
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 flex items-start gap-2 text-xs text-amber-900 shadow-2xs">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <strong className="font-bold">Aviso de Regra de Negócio:</strong> Registre somente irmãos que também estão em escolarização na rede pública municipal ou estadual de ensino!
          </div>
        </div>

        {/* Top Header & Expand Button */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-xs font-bold text-blue-900 uppercase tracking-wider flex items-center gap-1.5">
              <Users className="w-4 h-4 text-blue-600" />
              <span>Irmãos do Estudante (Cadastrados na Rede)</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Mapeamento de parentesco para transporte escolar, prioridade de lotação e grupo familiar INEP.
            </p>
          </div>

          {!isReadOnly && (
            <button
              type="button"
              onClick={() => {
                setIsSiblingFormOpen(!isSiblingFormOpen);
                setSiblingSearchResult({ searched: false, candidate: null, errorMsg: null });
              }}
              className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs px-3.5 py-2 rounded-lg transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer self-start sm:self-auto"
            >
              <UserPlus className="w-4 h-4" />
              <span>{isSiblingFormOpen ? 'Fechar Busca' : 'Incluir Registro de Irmão(ã)'}</span>
            </button>
          )}
        </div>

        {/* Inline Search Expansion Form */}
        {isSiblingFormOpen && !isReadOnly && (
          <div className="bg-slate-50 border border-blue-200 rounded-xl p-4 space-y-4 animate-fadeIn">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <span className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                <Search className="w-3.5 h-3.5 text-blue-600" />
                Pesquisar Irmão no Banco da Rede SIREDE
              </span>
              <button
                type="button"
                onClick={() => setIsSiblingFormOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSearchSibling} className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Matrícula do irmão
                </label>
                <input
                  type="text"
                  value={siblingSimadeSearch}
                  onChange={(e) => setSiblingSimadeSearch(e.target.value)}
                  placeholder="Ex: 10123456"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Código INEP do Irmão
                </label>
                <input
                  type="text"
                  value={siblingInepSearch}
                  onChange={(e) => setSiblingInepSearch(e.target.value)}
                  placeholder="Ex: 123456789012"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  CPF do Irmão
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={siblingCpfSearch}
                    onChange={(e) => setSiblingCpfSearch(e.target.value)}
                    placeholder="000.000.000-00"
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono"
                  />
                  <button
                    type="submit"
                    className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-3 py-1.5 rounded-lg shrink-0 flex items-center gap-1 cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5" />
                    Buscar
                  </button>
                </div>
              </div>
            </form>

            {/* Validation & Search Results Result */}
            {siblingSearchResult.searched && (
              <div className="pt-2">
                
                {/* NO MATCH FOUND ERROR */}
                {siblingSearchResult.errorMsg && (
                  <div className="bg-rose-50 border border-rose-200 rounded-lg p-3 text-xs text-rose-800 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{siblingSearchResult.errorMsg}</span>
                  </div>
                )}

                {/* CANDIDATE FOUND */}
                {siblingSearchResult.candidate && (
                  <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-emerald-200 pb-2">
                      <div>
                        <span className="text-[10px] bg-emerald-200 text-emerald-900 font-bold px-2 py-0.5 rounded">
                          Estudante Localizado na Rede
                        </span>
                        <h4 className="text-sm font-extrabold text-emerald-950 mt-1">
                          {siblingSearchResult.candidate.nomeCompleto}
                        </h4>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleConfirmAddSibling(siblingSearchResult.candidate!)}
                        className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs px-4 py-2 rounded-lg transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Confirmar Vinculação</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-emerald-900 font-medium">
                      <div>
                        <span className="text-slate-500 block text-[10px]">Matrícula:</span>
                        <span className="font-mono font-bold">{siblingSearchResult.candidate.codigoSimade || 'Não cadastrado'}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px]">INEP:</span>
                        <span className="font-mono font-bold">{siblingSearchResult.candidate.codigoInep || 'Não cadastrado'}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px]">CPF:</span>
                        <span className="font-mono">{siblingSearchResult.candidate.documentos?.cpf || 'Não cadastrado'}</span>
                      </div>
                    </div>

                    {/* INEP Family Group Prefix Divergence Check */}
                    {formData.codigoInep &&
                      siblingSearchResult.candidate.codigoInep &&
                      formData.codigoInep.slice(0, 5) !== siblingSearchResult.candidate.codigoInep.slice(0, 5) && (
                        <div className="bg-amber-100/80 border border-amber-300 p-3 rounded-lg text-xs text-amber-950 space-y-2">
                          <div className="flex items-start gap-1.5 font-semibold">
                            <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                            <span>
                              Divergência de Grupo Familiar INEP: O código INEP do estudante ({formData.codigoInep.slice(0, 5)}...) difere do grupo familiar do irmão ({siblingSearchResult.candidate.codigoInep.slice(0, 5)}...).
                            </span>
                          </div>

                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handleEqualizeInepGroup(siblingSearchResult.candidate!.codigoInep)}
                              className="bg-amber-700 hover:bg-amber-800 text-white font-bold text-[11px] px-3 py-1 rounded transition-colors cursor-pointer"
                            >
                              Igualar Prefixo Familiar para {siblingSearchResult.candidate.codigoInep.slice(0, 5)}
                            </button>
                          </div>
                        </div>
                      )}
                  </div>
                )}

              </div>
            )}
          </div>
        )}

        {/* Linked Siblings Table */}
        {formData.irmaos && formData.irmaos.length > 0 ? (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs text-slate-800">
              <thead className="bg-slate-50 text-slate-700 uppercase font-bold text-[10px] tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5">Nome Completo do Irmão(ã)</th>
                  <th className="px-3 py-2.5">Matrícula</th>
                  <th className="px-3 py-2.5">Código INEP</th>
                  <th className="px-3 py-2.5">CPF</th>
                  {!isReadOnly && <th className="px-3 py-2.5 text-right">Ação</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {formData.irmaos.map((irm) => (
                  <tr key={irm.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-3 py-2.5 font-bold text-blue-950">{irm.nome}</td>
                    <td className="px-3 py-2.5 font-mono text-slate-700">{irm.codigoSimade || '-'}</td>
                    <td className="px-3 py-2.5 font-mono text-slate-700">{irm.codigoInep || '-'}</td>
                    <td className="px-3 py-2.5 font-mono text-slate-700">{irm.cpf || '-'}</td>
                    {!isReadOnly && (
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveSibling(irm.id)}
                          className="text-rose-600 hover:text-rose-800 font-bold p-1 rounded hover:bg-rose-50 transition-colors inline-flex items-center gap-1"
                          title="Remover vínculo deste irmão"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline text-[10px]">Remover Vínculo</span>
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          !isSiblingFormOpen && (
            <div className="p-4 bg-slate-50 rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-500">
              Nenhum irmão registrado para este estudante na rede SIREDE. O preenchimento deste bloco é opcional.
            </div>
          )
        )}

      </div>

    </div>
  );
};

