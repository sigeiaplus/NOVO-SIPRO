import React, { useState } from 'react';
import { AlertTriangle, Trash2, CheckCircle2, Info, X } from 'lucide-react';
import { Student } from '../types/student';

interface DeleteModalProps {
  student: Student;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}

export const DeleteConfirmModal: React.FC<DeleteModalProps> = ({
  student,
  onConfirm,
  onCancel,
}) => {
  const [reason, setReason] = useState('Transferência Ex-Officio');

  return (
    <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
        
        <div className="flex items-center space-x-3 text-rose-600">
          <div className="p-3 bg-rose-100 rounded-full">
            <Trash2 className="h-6 w-6 text-rose-600" />
          </div>
          <div>
            <h3 className="font-bold text-base text-slate-900">Excluir / Inativar Aluno</h3>
            <p className="text-xs text-slate-500 font-mono">{student.codigoSimade}</p>
          </div>
        </div>

        <div className="text-xs text-slate-700 bg-rose-50 p-3.5 rounded-xl border border-rose-200">
          Você está prestes a remover a vinculação de <strong>{student.nomeCompleto}</strong> do cadastro da escola.
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            Motivo da Exclusão / Inativação <span className="text-rose-500">*</span>
          </label>
          <select
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-rose-500 bg-white text-slate-800 font-medium"
          >
            <option value="Transferência Ex-Officio">Transferência Ex-Officio</option>
            <option value="Duplicidade de Cadastro">Duplicidade de Cadastro na Base</option>
            <option value="Erro de Digitação / Cadastro Indevido">Erro de Digitação / Cadastro Indevido</option>
            <option value="Desistência / Evasão Escolar">Desistência / Evasão Escolar</option>
          </select>
        </div>

        <div className="flex justify-end space-x-2 pt-2">
          <button
            onClick={onCancel}
            className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
          >
            Cancelar
          </button>
          <button
            onClick={() => onConfirm(reason)}
            className="px-4 py-2 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white rounded-lg flex items-center space-x-1.5"
          >
            <Trash2 className="h-4 w-4" />
            <span>Confirmar Exclusão</span>
          </button>
        </div>

      </div>
    </div>
  );
};

interface AlertModalProps {
  title: string;
  message: string;
  onClose: () => void;
}

export const AlertAttentionModal: React.FC<AlertModalProps> = ({
  title,
  message,
  onClose,
}) => {
  return (
    <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 text-center">
        
        <div className="w-14 h-14 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center mx-auto">
          <AlertTriangle className="h-8 w-8" />
        </div>

        <h3 className="text-lg font-bold text-slate-900">{title || 'Atenção!'}</h3>
        <p className="text-xs text-slate-600 leading-relaxed">{message}</p>

        <div className="pt-2">
          <button
            onClick={onClose}
            className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-md transition-all uppercase tracking-wider"
          >
            CIENTE
          </button>
        </div>

      </div>
    </div>
  );
};

interface ToastNotificationProps {
  message: string;
  type?: 'success' | 'info' | 'warning';
  onClose: () => void;
}

export const ToastNotification: React.FC<ToastNotificationProps> = ({
  message,
  type = 'success',
  onClose,
}) => {
  return (
    <div className="fixed bottom-6 right-6 z-50 max-w-sm w-full animate-bounce-short">
      <div
        className={`p-4 rounded-xl shadow-2xl border flex items-start space-x-3 ${
          type === 'success'
            ? 'bg-emerald-950 text-emerald-100 border-emerald-700'
            : type === 'warning'
            ? 'bg-amber-950 text-amber-100 border-amber-700'
            : 'bg-slate-900 text-slate-100 border-slate-700'
        }`}
      >
        <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
        <div className="flex-1 text-xs font-medium leading-snug">{message}</div>
        <button onClick={onClose} className="text-slate-400 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
