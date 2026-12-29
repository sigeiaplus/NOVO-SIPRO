import React from 'react';
import { X, History, ArrowRight, UserCheck, ArrowRightLeft, UserX, Calendar, Clock, User, Printer, FileText, CheckCircle2 } from 'lucide-react';
import { Student, School as SchoolType } from '../../types/student';
import { EnturmacaoAuditLog } from '../../types/enturmacao';
import { resolveTurmaName } from '../../utils/codeAndDateUtils';

interface HistoricoModalProps {
  isOpen: boolean;
  onClose: () => void;
  student: Student | null;
  historyLogs: EnturmacaoAuditLog[];
  activeSchool: SchoolType;
}

export const HistoricoModal: React.FC<HistoricoModalProps> = ({
  isOpen,
  onClose,
  student,
  historyLogs,
  activeSchool,
}) => {
  if (!isOpen || !student) return null;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden transform transition-all flex flex-col max-h-[90vh]">
        
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-slate-800 to-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-white/10 rounded-xl backdrop-blur-xs">
              <History className="w-6 h-6 text-sky-300" />
            </div>
            <div>
              <h3 className="text-lg font-bold">Histórico de Enturmações e Movimentações</h3>
              <p className="text-xs text-slate-300 font-medium">
                Linha do tempo oficial de vinculação escolar do estudante
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-2">
            <button
              onClick={handlePrint}
              className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer flex items-center space-x-1 text-xs font-semibold px-2"
              title="Imprimir Relatório de Histórico"
            >
              <Printer className="w-4 h-4" />
              <span className="hidden sm:inline">Imprimir</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Student Identification Bar */}
        <div className="p-4 bg-slate-100 border-b border-slate-200 shrink-0 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <span className="text-slate-500 block">Estudante:</span>
            <strong className="text-slate-900 text-sm font-bold block">{student.nomeCompleto}</strong>
            <span className="text-slate-600">Matrícula: {student.codigoSimade}</span>
          </div>
          <div>
            <span className="text-slate-500 block">Unidade Escolar:</span>
            <strong className="text-slate-800 font-bold block">{activeSchool.name}</strong>
            <span className="text-slate-600">INEP: {activeSchool.codeInep}</span>
          </div>
          <div>
            <span className="text-slate-500 block">Turma Atual:</span>
            <span className="inline-flex items-center font-bold px-2.5 py-1 bg-sky-100 text-sky-900 rounded-lg mt-0.5">
              {resolveTurmaName(student.matricula?.turma, student.matricula?.turmaId) || 'Não Enturmado'}
            </span>
          </div>
        </div>

        {/* Timeline Scroll Area */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          {historyLogs.length === 0 ? (
            <div className="py-12 text-center text-slate-500 space-y-2">
              <History className="w-12 h-12 text-slate-300 mx-auto" />
              <p className="font-semibold text-slate-700 text-sm">Nenhuma movimentação registrada no histórico.</p>
              <p className="text-xs">O histórico de enturmações será alimentado automaticamente conforme novas movimentações forem realizadas.</p>
            </div>
          ) : (
            <div className="relative border-l-2 border-sky-200 ml-4 space-y-6">
              {historyLogs.map((log, index) => {
                const isEnturmacao = log.tipoMovimentacao === 'ENTURMACAO';
                const isRemanejamento = log.tipoMovimentacao === 'REMANEJAMENTO';
                const isCancelamento = log.tipoMovimentacao === 'CANCELAMENTO';

                const formattedDate = new Date(log.dataMovimentacao).toLocaleDateString('pt-BR', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                });

                return (
                  <div key={log.id || index} className="relative pl-6 group">
                    {/* Timeline Node Icon */}
                    <div className={`absolute -left-3.5 top-0 w-7 h-7 rounded-full flex items-center justify-center border-2 shadow-xs transition-transform group-hover:scale-110 ${
                      isEnturmacao
                        ? 'bg-emerald-600 border-emerald-100 text-white'
                        : isRemanejamento
                        ? 'bg-blue-600 border-blue-100 text-white'
                        : 'bg-rose-600 border-rose-100 text-white'
                    }`}>
                      {isEnturmacao && <UserCheck className="w-3.5 h-3.5" />}
                      {isRemanejamento && <ArrowRightLeft className="w-3.5 h-3.5" />}
                      {isCancelamento && <UserX className="w-3.5 h-3.5" />}
                    </div>

                    {/* Timeline Card */}
                    <div className="bg-slate-50 border border-slate-200 hover:border-sky-300 rounded-2xl p-4 space-y-3 shadow-xs transition-all">
                      
                      {/* Top Header of Card */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2">
                        <div className="flex items-center space-x-2">
                          <span className={`px-2.5 py-0.5 rounded-full text-xs font-black uppercase tracking-wider ${
                            isEnturmacao
                              ? 'bg-emerald-100 text-emerald-800'
                              : isRemanejamento
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}>
                            {isEnturmacao ? 'Enturmação' : isRemanejamento ? 'Remanejamento' : 'Cancelamento'}
                          </span>
                          <span className="text-xs text-slate-500 font-medium flex items-center space-x-1">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            <span>{formattedDate}</span>
                          </span>
                        </div>

                        <span className="text-[11px] font-semibold text-slate-600 bg-white px-2 py-0.5 rounded-md border border-slate-200 flex items-center space-x-1">
                          <User className="w-3 h-3 text-slate-400" />
                          <span>Resp: {log.usuarioResponsavel}</span>
                        </span>
                      </div>

                      {/* Movement Details */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        {log.turmaOrigemNome && (
                          <div className="p-2.5 bg-white rounded-xl border border-slate-200">
                            <span className="text-slate-400 block text-[10px] font-bold uppercase">Turma de Origem</span>
                            <span className="font-bold text-slate-800">{resolveTurmaName(log.turmaOrigemNome, log.turmaOrigemId)}</span>
                          </div>
                        )}

                        {log.turmaDestinoNome && (
                          <div className="p-2.5 bg-sky-50/80 rounded-xl border border-sky-100">
                            <span className="text-sky-600 block text-[10px] font-bold uppercase">Turma de Destino</span>
                            <span className="font-bold text-sky-950 flex items-center space-x-1">
                              <span>{resolveTurmaName(log.turmaDestinoNome, log.turmaDestinoId)}</span>
                              <CheckCircle2 className="w-3.5 h-3.5 text-sky-600 ml-1" />
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Motivo & Observações */}
                      {log.motivo && (
                        <div className="text-xs">
                          <span className="text-slate-500 font-semibold">Motivo: </span>
                          <span className="text-slate-800 font-bold">{log.motivo}</span>
                        </div>
                      )}

                      {log.observacoes && (
                        <div className="text-xs bg-white p-2.5 rounded-xl border border-slate-200 text-slate-600 italic">
                          "{log.observacoes}"
                        </div>
                      )}

                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
          <p className="text-xs text-slate-500">
            * Registros mantidos permanentemente em conformidade com a LDB e diretrizes acadêmicas SIREDE.
          </p>
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-bold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 rounded-xl border border-slate-300 transition-colors cursor-pointer"
          >
            Fechar
          </button>
        </div>

      </div>
    </div>
  );
};
