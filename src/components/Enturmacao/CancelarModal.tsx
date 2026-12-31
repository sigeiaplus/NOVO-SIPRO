import { limparMensagemTecnica } from '../../lib/mensagemLimpa';
import React, { useState } from 'react';
import { X, UserX, AlertOctagon, ShieldAlert, Calendar, User } from 'lucide-react';
import { Student, School as SchoolType } from '../../types/student';

interface CancelarModalProps {
  isOpen: boolean;
  onClose: () => void;
  student: Student | null;
  activeSchool: SchoolType;
  periodoLetivo: { id: string; nome: string };
  currentUser: string;
  onConfirm: (motivo: string, observacoes?: string) => Promise<void>;
}

const MOTIVOS_CANCELAMENTO = [
  'Cancelamento de Matrícula ou Desistência',
  'Transferência para Outra Escola',
  'Erro de Lançamento / Enturmação Indevida',
  'Afastamento Temporário do Estudante',
  'Decisão da Gestão Escolar',
  'Outro Motivo Administrativo',
];

export const CancelarModal: React.FC<CancelarModalProps> = ({
  isOpen,
  onClose,
  student,
  activeSchool,
  periodoLetivo,
  currentUser,
  onConfirm,
}) => {
  const [motivo, setMotivo] = useState<string>(MOTIVOS_CANCELAMENTO[0]);
  const [observacoes, setObservacoes] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen || !student) return null;

  const turmaAtualNome = student.matricula?.turma || 'Turma Cadastrada';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!motivo.trim()) {
      setErrorMsg('Por favor, selecione ou informe o motivo do cancelamento.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      // Quem fecha é o fluxo do pai: modal fecha, entra o Atenção e,
      // se cancelar ou der erro, o modal volta com tudo preenchido.
      await onConfirm(motivo, observacoes);
    } catch (err: any) {
      setErrorMsg(limparMensagemTecnica(err?.message || 'Erro ao cancelar enturmação.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-rose-100 w-full max-w-lg overflow-hidden transform transition-all">
        
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-rose-700 to-rose-900 text-white flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-white/10 rounded-xl backdrop-blur-xs">
              <UserX className="w-6 h-6 text-rose-200" />
            </div>
            <div>
              <h3 className="text-lg font-bold">Cancelar Enturmação do Estudante</h3>
              <p className="text-xs text-rose-200 font-medium">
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

        {/* Content */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5">

          {/* Warning Banner */}
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-start space-x-3 text-amber-900 text-xs font-medium">
            <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong className="block text-amber-950 font-bold">Preservação Histórica Ativa:</strong>
              Nenhum dado será excluído do banco de dados. O registro de enturmação atual será atualizado para "Cancelada" e a movimentação ficará registrada na linha do tempo do estudante.
            </div>
          </div>

          {/* Student Info */}
          <div className="p-4 bg-rose-50/60 rounded-xl border border-rose-100 space-y-2 text-xs">
            <div className="flex justify-between items-center">
              <span className="text-slate-500">Estudante:</span>
              <strong className="text-slate-900 text-sm">{student.nomeCompleto}</strong>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500">Matrícula:</span>
              <strong className="text-slate-800">{student.codigoSimade}</strong>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500">Turma a Cancelar:</span>
              <span className="font-bold px-2.5 py-0.5 bg-rose-100 text-rose-900 rounded-md">
                {turmaAtualNome}
              </span>
            </div>
          </div>

          {/* Motivo Selector */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
              Motivo do Cancelamento *
            </label>
            <select
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              className="w-full text-xs p-2.5 rounded-xl border border-slate-300 bg-white font-medium focus:outline-none focus:ring-2 focus:ring-rose-500"
            >
              {MOTIVOS_CANCELAMENTO.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          {/* Observações */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
              Observações / Justificativa (Opcional)
            </label>
            <textarea
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Informe detalhes ou justificativas adicionais sobre o cancelamento..."
              rows={2}
              className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>

          {/* Audit Trail */}
          <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 p-3 rounded-xl border border-slate-200">
            <div>
              <span className="text-slate-500 block">Usuário Responsável:</span>
              <strong className="text-slate-800">{currentUser || 'Secretaria (SIGEIA+)'}</strong>
            </div>
            <div>
              <span className="text-slate-500 block">Data da Operação:</span>
              <strong className="text-slate-800">{new Date().toLocaleDateString('pt-BR')}</strong>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 bg-rose-100 text-rose-800 rounded-xl text-xs font-bold flex items-center space-x-2">
              <AlertOctagon className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end space-x-3 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
            >
              Manter Enturmação
            </button>
            <button
              type="submit"
              data-sirede-confirmacao-propria="true"
              disabled={loading}
              className="min-h-11 px-5 py-2.5 text-xs font-bold text-white bg-rose-700 hover:bg-rose-800 rounded-xl shadow-xs transition-all flex items-center space-x-2 cursor-pointer disabled:opacity-50"
            >
              <UserX className="w-4 h-4" />
              <span>{loading ? 'Processando...' : 'Confirmar Cancelamento'}</span>
            </button>
          </div>

        </form>
      </div>
    </div>
  );
};
