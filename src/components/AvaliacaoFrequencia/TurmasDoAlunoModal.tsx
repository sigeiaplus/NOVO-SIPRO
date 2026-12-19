import React from 'react';
import { X, Eye, Edit3, Building2, User, CheckCircle2, AlertCircle } from 'lucide-react';
import { Student } from '../../types/student';
import { Turma } from '../../types/avaliacao';

interface TurmasDoAlunoModalProps {
  isOpen: boolean;
  onClose: () => void;
  student: Student;
  turmas: Turma[];
  onSelectAction: (turma: Turma, mode: 'VISUALIZAR' | 'LANCAR') => void;
}

export const TurmasDoAlunoModal: React.FC<TurmasDoAlunoModalProps> = ({
  isOpen,
  onClose,
  student,
  turmas,
  onSelectAction,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-sky-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white w-full max-w-5xl rounded-2xl shadow-2xl border border-sky-200 overflow-hidden flex flex-col my-8 animate-in fade-in zoom-in-95 duration-200">
        
        {/* Modal Header */}
        <div className="bg-sky-900 text-white px-6 py-4 flex items-center justify-between border-b border-sky-800">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-sky-800/80 rounded-xl border border-sky-700/60">
              <User className="h-5 w-5 text-sky-200" />
            </div>
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
                Turmas do Aluno
              </p>
              <h2 className="text-base font-extrabold tracking-tight text-white flex items-center gap-2">
                <span>Aluno: {student.codigoSimade} - {student.nomeCompleto}</span>
              </h2>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-sky-200 hover:text-white hover:bg-sky-800 rounded-lg transition-colors cursor-pointer"
            title="Fechar Modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
          
          <div className="bg-sky-50 border border-sky-200 rounded-xl p-3 flex items-center justify-between text-xs text-sky-900">
            <div className="flex items-center space-x-2">
              <Building2 className="h-4 w-4 text-sky-700 shrink-0" />
              <span>
                Exibindo turmas vinculadas ao cadastro do aluno na rede SIREDE+. Selecione a ação desejada:
              </span>
            </div>
            <span className="font-extrabold bg-sky-200/80 px-2.5 py-0.5 rounded-full text-sky-900 text-[11px]">
              {turmas.length} {turmas.length === 1 ? 'Turma' : 'Turmas'} Encontrada(s)
            </span>
          </div>

          {turmas.length === 0 ? (
            <div className="py-12 text-center text-slate-500 space-y-2">
              <AlertCircle className="h-8 w-8 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold">Nenhuma turma ativa encontrada para este aluno.</p>
              <p className="text-xs text-slate-400">Verifique se o aluno está devidamente enturmado no ano letivo atual.</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 shadow-2xs">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-sky-100 text-sky-950 font-extrabold border-b border-sky-200">
                    <th className="py-3 px-3">Nome da Turma</th>
                    <th className="py-3 px-3">Ano Adm.</th>
                    <th className="py-3 px-3">Período Letivo</th>
                    <th className="py-3 px-3">Tipo de Ensino</th>
                    <th className="py-3 px-3">Nível</th>
                    <th className="py-3 px-3">Etapa</th>
                    <th className="py-3 px-3">Turno</th>
                    <th className="py-3 px-3">Tipo Turma</th>
                    <th className="py-3 px-3 text-center">Situação</th>
                    <th className="py-3 px-3 text-center">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {turmas.map((turma) => (
                    <tr key={turma.id} className="hover:bg-sky-50/50 transition-colors">
                      <td className="py-3 px-3 font-bold text-slate-900 whitespace-nowrap">
                        {turma.nome}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-700">{turma.anoAdministrativo}</td>
                      <td className="py-3 px-3 text-slate-700">{turma.periodoLetivo}</td>
                      <td className="py-3 px-3 text-slate-700">{turma.tipoEnsino}</td>
                      <td className="py-3 px-3 text-slate-700">{turma.nivel}</td>
                      <td className="py-3 px-3 text-slate-700 font-medium">{turma.etapa}</td>
                      <td className="py-3 px-3 text-slate-700">{turma.turno}</td>
                      <td className="py-3 px-3 text-slate-700">{turma.tipoTurma}</td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        {turma.situacao === 'Ativo' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            Ativo
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-100 text-slate-700 border border-slate-300">
                            Inativo
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center space-x-2">
                          <button
                            onClick={() => onSelectAction(turma, 'VISUALIZAR')}
                            className="p-1.5 text-sky-700 hover:text-sky-900 hover:bg-sky-100 rounded-lg transition-all cursor-pointer border border-sky-300"
                            title="Visualizar Avaliação/Frequência"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => onSelectAction(turma, 'LANCAR')}
                            className="p-1.5 text-emerald-700 hover:text-emerald-900 hover:bg-emerald-100 rounded-lg transition-all cursor-pointer border border-emerald-300"
                            title="Lançar Avaliação/Frequência"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

        </div>

        {/* Modal Footer */}
        <div className="bg-slate-50 px-6 py-3 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 text-xs font-extrabold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-full transition-all shadow-2xs cursor-pointer"
          >
            FECHAR
          </button>
        </div>

      </div>
    </div>
  );
};
