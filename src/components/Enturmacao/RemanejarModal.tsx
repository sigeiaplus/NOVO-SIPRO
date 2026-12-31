import { limparMensagemTecnica } from '../../lib/mensagemLimpa';
import React, { useState, useMemo } from 'react';
import { X, ArrowRightLeft, AlertTriangle, CheckCircle2, ShieldCheck, Calendar, Check } from 'lucide-react';
import { Student, School as SchoolType } from '../../types/student';
import { Turma } from '../../types/avaliacao';
import { validarRemanejamento } from '../../lib/enturmacaoApi';
import { EnturmacaoRecord } from '../../types/enturmacao';
import { capacidadeDaTurma, textoVagas } from '../../lib/vagasTurma';

interface RemanejarModalProps {
  isOpen: boolean;
  onClose: () => void;
  student: Student | null;
  availableTurmas: Turma[];
  activeSchool: SchoolType;
  periodoLetivo: { id: string; nome: string };
  currentEnturmacoes: EnturmacaoRecord[];
  currentUser: string;
  onConfirm: (
    turmaOrigem: { id: string; nome: string },
    turmaDestino: Turma,
    motivo: string,
    observacoes?: string
  ) => Promise<void>;
}



export const RemanejarModal: React.FC<RemanejarModalProps> = ({
  isOpen,
  onClose,
  student,
  availableTurmas,
  activeSchool,
  periodoLetivo,
  currentEnturmacoes,
  currentUser,
  onConfirm,
}) => {
  const [selectedTurno, setSelectedTurno] = useState<string>('TARDE');
  const [selectedTurmaId, setSelectedTurmaId] = useState<string>('');
  const [dataRemanejamento, setDataRemanejamento] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [motivo, setMotivo] = useState<string>('');
  const [observacoes, setObservacoes] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const turmaAtualNome = student?.matricula?.turma || 'Turma atual';
  const turmaAtualId = student?.matricula?.turmaId || '';

  // Filter available turmas for destination
  const turmasDestinoFiltradas = useMemo(() => {
    return availableTurmas.filter(
      (t) => t.id !== turmaAtualId && t.nome !== turmaAtualNome
    );
  }, [availableTurmas, turmaAtualId, turmaAtualNome]);

  const selectedTurma = useMemo(() => {
    return availableTurmas.find((t) => t.id === selectedTurmaId) || turmasDestinoFiltradas[0];
  }, [availableTurmas, selectedTurmaId, turmasDestinoFiltradas]);

  if (!isOpen || !student) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTurma) {
      setValidationError('Selecione uma turma de destino válida.');
      return;
    }

    if (!motivo.trim()) {
      setValidationError('Informe a justificativa do remanejamento.');
      return;
    }
    const val = validarRemanejamento(student, selectedTurma, activeSchool.id, periodoLetivo.id);
    if (!val.valido) {
      setValidationError(val.mensagem || 'Validação falhou.');
      return;
    }

    setLoading(true);
    try {
      await onConfirm(
        { id: turmaAtualId, nome: turmaAtualNome },
        selectedTurma,
        motivo,
        observacoes
      );
      // Quem fecha é o fluxo do pai: modal fecha, entra o Atenção e,
      // se cancelar ou der erro, o modal volta com tudo preenchido.
    } catch (err: any) {
      setValidationError(limparMensagemTecnica(err?.message || 'Erro ao realizar remanejamento.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-300 w-full max-w-4xl overflow-hidden my-8">
        
        {/* Header */}
        <div className="px-6 py-3.5 bg-[#0c326f] text-white flex items-center justify-between">
          <h3 className="text-base font-bold tracking-tight">
            Remanejar Estudante: Escolarização
          </h3>
          <button
            onClick={onClose}
            className="p-1 text-white/80 hover:text-white rounded-md hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
          
          {/* Section: Remanejamento da Escolarização */}
          <div className="space-y-4">
            <h4 className="text-sm font-bold text-[#0c326f] border-b border-slate-200 pb-2">
              Remanejamento da Escolarização
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Turno de Destino */}
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Turno de Destino
                </label>
                <select
                  value={selectedTurno}
                  onChange={(e) => setSelectedTurno(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:outline-none focus:ring-2 focus:ring-[#0c326f]"
                >
                  <option value="TARDE">TARDE</option>
                  <option value="MANHÃ">MANHÃ</option>
                  <option value="NOITE">NOITE</option>
                  <option value="OUTROS">OUTROS</option>
                  <option value="INTEGRAL">INTEGRAL</option>
                </select>
              </div>

              {/* Turma de Destino */}
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Turma de Destino
                </label>
                <select
                  value={selectedTurmaId || selectedTurma?.id || ''}
                  onChange={(e) => {
                    setSelectedTurmaId(e.target.value);
                    setValidationError(null);
                  }}
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:outline-none focus:ring-2 focus:ring-[#0c326f]"
                >
                  {turmasDestinoFiltradas.length === 0 ? (
                    <option value="">Nenhuma outra turma disponível</option>
                  ) : (
                    turmasDestinoFiltradas.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.nome} - {textoVagas(currentEnturmacoes.filter((e) => e.turmaId === t.id).length, capacidadeDaTurma(t))}{capacidadeDaTurma(t) ? '' : ' · sem limite cadastrado'}
                      </option>
                    ))
                  )}
                </select>
              </div>

              {/* Data do Remanejamento */}
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Data do Remanejamento
                </label>
                <input
                  type="date"
                  value={dataRemanejamento}
                  onChange={(e) => setDataRemanejamento(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:outline-none focus:ring-2 focus:ring-[#0c326f]"
                />
              </div>
            </div>

            {/* Resumo real da turma de destino, sem tabela nem número fixo. */}
            {selectedTurma && (
              <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                {[
                  ['Ano letivo', selectedTurma.anoLetivo || '—'],
                  ['Tipo de ensino', selectedTurma.tipoEnsino || '—'],
                  ['Etapa agregada', selectedTurma.etapaAgregada || selectedTurma.nivel || '—'],
                  ['Etapa de ensino', selectedTurma.etapaEnsino || selectedTurma.etapa || '—'],
                  ['Turno', selectedTurma.turno || '—'],
                  ['Estudantes', textoVagas(
                    currentEnturmacoes.filter((e) => e.turmaId === selectedTurma.id).length,
                    capacidadeDaTurma(selectedTurma),
                  )],
                ].map(([rotulo, valor]) => (
                  <div key={rotulo} className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                    <dt className="text-[10px] font-black uppercase tracking-wider text-slate-500">{rotulo}</dt>
                    <dd className="mt-0.5 font-bold text-slate-800 break-words">{valor}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>

          {/* Notice Banner */}
          <div className="p-3 bg-amber-50 border border-amber-300 rounded-lg text-amber-900 text-xs flex items-start space-x-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong>Atenção!</strong> Os lançamentos de Aulas e Notas dos Componentes Curriculares compatíveis serão automaticamente mantidos e copiados para a turma de destino.
            </div>
          </div>

          {/* Componentes reais da turma de destino. */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Componentes Curriculares da turma de destino:
            </h4>
            {selectedTurma?.disciplinas?.length ? (
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {selectedTurma.disciplinas.map((disciplina) => (
                  <li key={disciplina.id || disciplina.nome} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-800 break-words">
                    {disciplina.nome}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-600">
                Nenhum componente carregado para esta turma.
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1" htmlFor="remanejar-justificativa">
              Justificativa *
            </label>
            <textarea
              id="remanejar-justificativa"
              value={motivo}
              onChange={(e) => { setMotivo(e.target.value); setValidationError(null); }}
              placeholder="Informe o motivo do remanejamento"
              rows={2}
              className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#0c326f]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1" htmlFor="remanejar-observacoes">
              Observações (opcional)
            </label>
            <textarea
              id="remanejar-observacoes"
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              rows={2}
              className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#0c326f]"
            />
          </div>

          {/* Validation Error */}
          {validationError && (
            <div className="p-3 bg-rose-50 border border-rose-300 rounded-lg text-rose-800 text-xs font-semibold flex items-center space-x-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Submit Button Bar */}
          <div className="pt-4 border-t border-slate-200 flex items-center justify-end space-x-3">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 px-4 py-2 border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold rounded-lg transition-all cursor-pointer"
            >
              CANCELAR
            </button>
            <button
              type="submit"
              data-sirede-confirmacao-propria="true"
              disabled={loading || !selectedTurma || !motivo.trim()}
              className="min-h-11 px-6 py-2.5 bg-[#0c326f] hover:bg-[#12a437] text-white text-xs font-bold rounded-lg shadow-md transition-all flex items-center space-x-2 cursor-pointer disabled:opacity-50"
            >
              <ArrowRightLeft className="w-4 h-4" />
              <span>{loading ? 'REMANEJANDO...' : 'REMANEJAR ESTUDANTE'}</span>
            </button>
          </div>

        </form>

      </div>
    </div>
  );
};
