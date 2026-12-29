import { limparMensagemTecnica } from '../../lib/mensagemLimpa';
import React, { useState, useMemo } from 'react';
import { X, ArrowRightLeft, AlertTriangle, CheckCircle2, ShieldCheck, Calendar, Check } from 'lucide-react';
import { Student, School as SchoolType } from '../../types/student';
import { Turma } from '../../types/avaliacao';
import { validarRemanejamento } from '../../lib/enturmacaoApi';

interface RemanejarModalProps {
  isOpen: boolean;
  onClose: () => void;
  student: Student | null;
  availableTurmas: Turma[];
  activeSchool: SchoolType;
  periodoLetivo: { id: string; nome: string };
  currentUser: string;
  onConfirm: (
    turmaOrigem: { id: string; nome: string },
    turmaDestino: Turma,
    motivo: string,
    observacoes?: string
  ) => Promise<void>;
}

const DEFAULT_COMPONENTES = [
  'ARTE',
  'BIOLOGIA',
  'CONEXÕES MATEMÁTICAS',
  'EDUCAÇÃO DIGITAL',
  'EDUCAÇÃO FÍSICA',
  'FILOSOFIA',
  'FÍSICA',
  'GEOGRAFIA',
  'HISTÓRIA',
  'LÍNGUA INGLESA',
  'LÍNGUA PORTUGUESA',
  'MATEMÁTICA',
  'QUÍMICA',
  'SOCIOLOGIA',
];

export const RemanejarModal: React.FC<RemanejarModalProps> = ({
  isOpen,
  onClose,
  student,
  availableTurmas,
  activeSchool,
  periodoLetivo,
  currentUser,
  onConfirm,
}) => {
  const [selectedTurno, setSelectedTurno] = useState<string>('TARDE');
  const [selectedTurmaId, setSelectedTurmaId] = useState<string>('');
  const [dataRemanejamento, setDataRemanejamento] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [motivo, setMotivo] = useState<string>('Adequação de Turno / Horário');
  const [observacoes, setObservacoes] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const turmaAtualNome = student?.matricula?.turma || '1º EM REG 9';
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
      onClose();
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
                        {t.nome} - {t.enderecoEscola || activeSchool.name} - Enturmados: {t.alunosIds?.length || 0} - Capacidade: 35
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

            {/* Target Class Parameters Table */}
            {selectedTurma && (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs text-center border-collapse">
                  <thead className="bg-[#0c326f] text-white uppercase text-[10px] font-bold">
                    <tr>
                      <th className="p-2 border-r border-sky-800">Ano Letivo</th>
                      <th className="p-2 border-r border-sky-800">Ano Letivo</th>
                      <th className="p-2 border-r border-sky-800">Tipo de Ensino</th>
                      <th className="p-2 border-r border-sky-800">Nível</th>
                      <th className="p-2 border-r border-sky-800">Etapa</th>
                      <th className="p-2 border-r border-sky-800">Número da Dependência Física</th>
                      <th className="p-2 border-r border-sky-800">Capacidade da Sala</th>
                      <th className="p-2">Número de Estudantes Ativos</th>
                    </tr>
                  </thead>
                  <tbody className="bg-slate-50 text-slate-800 font-medium text-[11px]">
                    <tr>
                      <td className="p-2 border-r border-slate-200">{selectedTurma.anoLetivo || '2026'}</td>
                      <td className="p-2 border-r border-slate-200">2026</td>
                      <td className="p-2 border-r border-slate-200">{selectedTurma.tipoEnsino || 'ENSINO REGULAR'}</td>
                      <td className="p-2 border-r border-slate-200">{selectedTurma.nivel || 'ENSINO MÉDIO'}</td>
                      <td className="p-2 border-r border-slate-200">{selectedTurma.etapa || '1º'}</td>
                      <td className="p-2 border-r border-slate-200">15</td>
                      <td className="p-2 border-r border-slate-200">35</td>
                      <td className="p-2 font-bold text-emerald-700">{selectedTurma.alunosIds?.length || 0}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Notice Banner */}
          <div className="p-3 bg-amber-50 border border-amber-300 rounded-lg text-amber-900 text-xs flex items-start space-x-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong>Atenção!</strong> Os lançamentos de Aulas e Notas dos Componentes Curriculares compatíveis serão automaticamente mantidos e copiados para a turma de destino.
            </div>
          </div>

          {/* Section: Componentes Curriculares do Programa Curricular */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Componentes Curriculares do Programa Curricular:
            </h4>
            <p className="text-xs text-slate-600">
              Lista dos Componentes Curriculares da turma de origem e da turma de destino do estudante.
            </p>

            <div className="border border-slate-200 rounded-lg overflow-hidden max-h-60 overflow-y-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-[#0c326f] text-white uppercase text-[10px] font-bold">
                  <tr>
                    <th className="p-2 border-r border-sky-800 w-2/5">TURMA DE ORIGEM</th>
                    <th className="p-2 border-r border-sky-800 w-2/5">TURMA DE DESTINO</th>
                    <th className="p-2 text-center w-1/5" colSpan={2}>CÓPIA DOS LANÇAMENTOS</th>
                  </tr>
                  <tr className="bg-[#0c326f] text-sky-200 border-t border-sky-800 text-[9px]">
                    <th className="p-1 border-r border-sky-800">
                      {turmaAtualNome}
                    </th>
                    <th className="p-1 border-r border-sky-800">
                      {selectedTurma?.nome || 'Turma Destino'}
                    </th>
                    <th className="p-1 border-r border-sky-800 text-center">Avaliação</th>
                    <th className="p-1 text-center">Frequência</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-medium text-[11px] text-slate-800">
                  {DEFAULT_COMPONENTES.map((comp) => (
                    <tr key={comp} className="hover:bg-slate-50">
                      <td className="p-2 border-r border-slate-200 font-semibold">{comp}</td>
                      <td className="p-2 border-r border-slate-200">{comp}</td>
                      <td className="p-1 border-r border-slate-200 text-center">
                        <span className="inline-flex items-center space-x-1 px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded font-bold text-[10px]">
                          <Check className="w-3 h-3" />
                          <span>Copiado</span>
                        </span>
                      </td>
                      <td className="p-1 text-center">
                        <span className="inline-flex items-center space-x-1 px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded font-bold text-[10px]">
                          <Check className="w-3 h-3" />
                          <span>Copiado</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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
              className="px-4 py-2 border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold rounded-lg transition-all cursor-pointer"
            >
              CANCELAR
            </button>
            <button
              type="submit"
              disabled={loading || !selectedTurma}
              className="px-6 py-2.5 bg-[#0c326f] hover:bg-[#0c326f] text-white text-xs font-bold rounded-lg shadow-md transition-all flex items-center space-x-2 cursor-pointer disabled:opacity-50"
            >
              <ArrowRightLeft className="w-4 h-4" />
              <span>{loading ? 'REMANEJANDO...' : 'REMANEJAR ALUNO'}</span>
            </button>
          </div>

        </form>

      </div>
    </div>
  );
};
