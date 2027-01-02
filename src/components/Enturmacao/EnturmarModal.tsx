import { limparMensagemTecnica } from '../../lib/mensagemLimpa';
import React, { useState, useMemo } from 'react';
import { X, School, CheckCircle2, AlertTriangle, User } from 'lucide-react';
import { Student, School as SchoolType } from '../../types/student';
import { Turma } from '../../types/avaliacao';
import { EnturmacaoRecord } from '../../types/enturmacao';
import { validarEnturmacao } from '../../lib/enturmacaoApi';
import { capacidadeDaTurma, textoVagas } from '../../lib/vagasTurma';

interface EnturmarModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedStudents: Student[];
  availableTurmas: Turma[];
  activeSchool: SchoolType;
  periodoLetivo: { id: string; nome: string };
  currentEnturmacoes: EnturmacaoRecord[];
  currentUser: string;
  onConfirm: (turma: Turma, observacoes: string) => Promise<void>;
}

export const EnturmarModal: React.FC<EnturmarModalProps> = ({
  isOpen,
  onClose,
  selectedStudents,
  availableTurmas,
  activeSchool,
  periodoLetivo,
  currentEnturmacoes,
  currentUser,
  onConfirm,
}) => {
  const [selectedTurmaId, setSelectedTurmaId] = useState<string>('');
  const [observacoes, setObservacoes] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const selectedTurma = useMemo(() => {
    return availableTurmas.find((t) => t.id === selectedTurmaId);
  }, [availableTurmas, selectedTurmaId]);

  if (!isOpen || selectedStudents.length === 0) return null;

  const isBatch = selectedStudents.length > 1;
  const singleStudent = selectedStudents[0];

  const handleSelectTurma = (turmaId: string) => {
    setSelectedTurmaId(turmaId);
    setValidationError(null);

    const t = availableTurmas.find((item) => item.id === turmaId);
    if (!t) return;

    if (!isBatch && singleStudent) {
      const val = validarEnturmacao(singleStudent, t, activeSchool.id, periodoLetivo.id, currentEnturmacoes);
      if (!val.valido) {
        setValidationError(val.mensagem || 'Turma não permitida.');
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTurma) {
      setValidationError('Selecione uma turma de destino.');
      return;
    }

    if (!isBatch && singleStudent) {
      const val = validarEnturmacao(singleStudent, selectedTurma, activeSchool.id, periodoLetivo.id, currentEnturmacoes);
      if (!val.valido) {
        setValidationError(val.mensagem || 'Turma não permitida.');
        return;
      }
    }

    setLoading(true);
    try {
      // Quem fecha é o fluxo do pai: modal fecha, entra o Atenção e,
      // se cancelar ou der erro, o modal volta com tudo preenchido.
      await onConfirm(selectedTurma, observacoes);
    } catch (err: any) {
      setValidationError(limparMensagemTecnica(err?.message || 'Erro ao efetuar enturmação.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden transform transition-all my-6">
        
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-[#0c326f] to-sky-800 text-white flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-white/10 rounded-xl backdrop-blur-xs">
              <School className="w-6 h-6 text-sky-200" />
            </div>
            <div>
              <h3 className="text-lg font-bold">
                {isBatch ? `Enturmar ${selectedStudents.length} Estudantes em Lote` : 'Enturmar Estudante'}
              </h3>
              <p className="text-xs text-sky-200 font-medium">
                {activeSchool.name} • {periodoLetivo.nome}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-white/80 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          
          {/* Estudante(s) */}
          <div className="p-4 bg-sky-50/80 rounded-xl border border-sky-100 flex items-start space-x-3">
            <div className="p-2 bg-sky-100 rounded-lg text-sky-700 mt-0.5">
              <User className="w-5 h-5" />
            </div>
            <div className="flex-1 text-sm">
              {isBatch ? (
                <div>
                  <span className="font-bold text-slate-800 block">
                    Estudantes selecionados ({selectedStudents.length}):
                  </span>
                  <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                    {selectedStudents.map((s) => s.nomeCompleto).join(', ')}
                  </p>
                </div>
              ) : (
                <div>
                  <span className="font-bold text-slate-900 block text-base">
                    {singleStudent.nomeCompleto}
                  </span>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 mt-1">
                    <span>Matrícula: <strong className="text-slate-800">{singleStudent.codigoSimade || 'N/A'}</strong></span>
                    <span>Série: <strong className="text-slate-800">{singleStudent.matricula?.anoSeriePretendida || 'Não inf.'}</strong></span>
                    <span>Turma atual: <strong className="text-slate-800">{singleStudent.matricula?.turma || 'Sem turma'}</strong></span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Turma Destino Selector */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-extrabold uppercase tracking-wider text-[#0c326f]">
                Selecione a Turma de Destino *
              </label>
              <span className="text-[11px] font-semibold text-slate-500">
                {availableTurmas.length} turma(s) disponível(is)
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 max-h-64 overflow-y-auto pr-1">
              {availableTurmas.length === 0 ? (
                <p className="text-sm text-amber-700 bg-amber-50 p-3 rounded-lg border border-amber-200 text-center font-medium">
                  Nenhuma turma cadastrada para esta escola.
                </p>
              ) : (
                availableTurmas.map((t) => {
                  const occupied = currentEnturmacoes.filter((e) => e.turmaId === t.id).length;
                  const capacity = capacidadeDaTurma(t);
                  const vagas = capacity ? Math.max(0, capacity - occupied) : null;
                  const isSelected = selectedTurmaId === t.id;

                  return (
                    <div
                      key={t.id}
                      onClick={() => handleSelectTurma(t.id)}
                      className={`p-3.5 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
                        isSelected
                          ? 'border-sky-600 bg-sky-50/90 shadow-xs ring-2 ring-sky-500/20'
                          : 'border-slate-200 hover:border-slate-300 bg-slate-50/50 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center space-x-3">
                        <div className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                          isSelected ? 'border-sky-600 bg-sky-600 text-white' : 'border-slate-400'
                        }`}>
                          {isSelected && <CheckCircle2 className="w-3 h-3 text-white" />}
                        </div>
                        <div>
                          <p className="font-bold text-sm text-slate-800">{t.nomeSimples ? `${t.nomeSimples} - ` : ''}{t.nome}</p>
                          <p className="text-xs text-slate-500">
                            Etapa: {t.etapa || 'Geral'} • Turno: <strong className="text-slate-700">{t.turno}</strong>
                          </p>
                        </div>
                      </div>

                      <div className="text-right">
                        <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold ${
                          vagas === null
                            ? 'bg-slate-100 text-slate-700'
                            : vagas > 5
                            ? 'bg-emerald-100 text-emerald-800'
                            : vagas > 0
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}>
                          {vagas === null
                            ? `${textoVagas(occupied, capacity)} · sem limite cadastrado`
                            : `${textoVagas(occupied, capacity)}`}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Validation Banner */}
          {validationError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-center space-x-2 text-rose-800 text-xs font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Details & Audit info */}
          <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 p-3 rounded-xl border border-slate-200/80">
            <div>
              <span className="text-slate-500 block">Usuário Responsável:</span>
              <strong className="text-slate-800">{currentUser || 'Secretaria (SIGEIA+)'}</strong>
            </div>
            <div>
              <span className="text-slate-500 block">Data da Enturmação:</span>
              <strong className="text-slate-800">{new Date().toLocaleDateString('pt-BR')}</strong>
            </div>
          </div>

          {/* Observações */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
              Observações (Opcional)
            </label>
            <textarea
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Digite observações sobre o processo de enturmação..."
              rows={2}
              className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          {/* Buttons */}
          <div className="flex items-center justify-end space-x-3 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              data-sirede-confirmacao-propria="true"
              disabled={loading || !selectedTurmaId || !!validationError}
              className="min-h-11 px-5 py-2.5 text-xs font-bold text-white bg-[#0c326f] hover:bg-[#12a437] rounded-xl shadow-xs transition-all flex items-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{loading ? 'Enturmando...' : isBatch ? `Confirmar ${selectedStudents.length} Enturmações` : 'Confirmar Enturmação'}</span>
            </button>
          </div>

        </form>
      </div>
    </div>
  );
};

