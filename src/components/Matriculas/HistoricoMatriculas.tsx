import React, { useEffect, useState } from 'react';
import {
  History,
  Search,
  User,
  GraduationCap,
  Building,
  Calendar,
  CheckCircle2,
  Clock,
  ArrowRight,
  FileText
} from 'lucide-react';
import { Matricula } from '../../types/matricula';
import { Student, School } from '../../types/student';
import { formatDateToDisplay, resolveTurmaName } from '../../utils/codeAndDateUtils';
import { fetchHistoricoMatriculas } from '../../lib/matriculasApi';

interface HistoricoMatriculasProps {
  escolaId?: string;
  allMatriculas: Matricula[];
  allStudents: Student[];
  schools: School[];
}

export const HistoricoMatriculas: React.FC<HistoricoMatriculasProps> = ({
  escolaId,
  allMatriculas,
  allStudents,
  schools,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    allStudents[0]?.id || ''
  );

  // Filter students dropdown
  const filteredStudents = allStudents.filter((s) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      s.nomeCompleto.toLowerCase().includes(q) ||
      (s.documentos?.cpf || '').includes(q) ||
      (s.codigoInep || '').includes(q)
    );
  });

  const selectedStudent = allStudents.find((s) => s.id === selectedStudentId);

  // Histórico da tabela de matrículas, buscado por estudante no servidor.
  const [doServidor, setDoServidor] = useState<Matricula[]>([]);
  useEffect(() => {
    if (!escolaId || !selectedStudentId) { setDoServidor([]); return; }
    let ativo = true;
    fetchHistoricoMatriculas(escolaId, selectedStudentId).then(({ data }) => {
      if (ativo) setDoServidor(data);
    });
    return () => { ativo = false; };
  }, [escolaId, selectedStudentId]);
  const studentMatriculas = (doServidor.length ? doServidor : allMatriculas
    .filter((m) => m.alunoId === selectedStudentId))
    .slice()
    .sort((a, b) => Number(b.anoLetivo) - Number(a.anoLetivo));

  // Fallback to student's historicoVinculos if any
  const historicoVinculos = selectedStudent?.historicoVinculos || [];

  return (
    <div className="space-y-6 animate-fade-in">
      
      {/* Search Bar */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex items-center space-x-2 text-xs font-black text-slate-800 uppercase tracking-wider">
          <History className="w-4 h-4 text-sky-600" />
          <span>Consulta de Histórico e Trajetória Escolar do Estudante</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
              Filtrar Estudante na Lista
            </label>
            <div className="relative">
              <input
                type="text"
                placeholder="Buscar por nome, CPF ou INEP..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-medium bg-slate-50/50"
              />
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
              Selecione o Estudante
            </label>
            <select
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-bold bg-slate-50/50"
            >
              {filteredStudents.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nomeCompleto} (CPF: {s.documentos?.cpf || 'N/I'})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Selected Student Timeline Card */}
      {selectedStudent ? (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
          
          <div className="p-6 bg-gradient-to-r from-sky-900 to-indigo-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center space-x-3">
              <div className="p-3 bg-white/10 rounded-2xl backdrop-blur-md">
                <User className="w-6 h-6 text-sky-300" />
              </div>
              <div>
                <p className="text-[10px] font-black text-sky-300 uppercase tracking-wider">
                  Histórico de Vínculos do Estudante
                </p>
                <h3 className="text-lg font-extrabold text-white">
                  {selectedStudent.nomeCompleto}
                </h3>
                <p className="text-xs text-sky-200 font-mono">
                  INEP: {selectedStudent.codigoInep || 'N/I'} | CPF: {selectedStudent.documentos?.cpf || 'N/I'}
                </p>
              </div>
            </div>

            <div className="text-right text-xs text-sky-200 font-medium">
              <span>Situação Cadastral: </span>
              <span className="font-extrabold text-emerald-300 bg-emerald-950/60 px-2.5 py-0.5 rounded-full border border-emerald-700">
                {selectedStudent.situacaoCadastral || 'Ativo'}
              </span>
            </div>
          </div>

          {/* Timeline List */}
          <div className="p-6 sm:p-8 space-y-6">
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center space-x-2 border-b border-slate-100 pb-2">
              <GraduationCap className="w-4 h-4 text-sky-600" />
              <span>Cronologia de Matrículas e Vínculos Registrados</span>
            </h4>

            {studentMatriculas.length === 0 && historicoVinculos.length === 0 ? (
              <p className="text-xs text-slate-500 italic text-center py-6">
                Nenhum histórico de matrícula encontrado para este estudante.
              </p>
            ) : (
              <div className="relative border-l-2 border-sky-200 ml-4 space-y-6 pl-6">
                {studentMatriculas.map((m) => (
                  <div key={m.id} className="relative group">
                    {/* Circle Node */}
                    <div className="absolute -left-[31px] top-1 w-4 h-4 rounded-full bg-sky-600 border-2 border-white ring-4 ring-sky-100" />

                    <div className="bg-slate-50 hover:bg-sky-50/60 p-4 rounded-2xl border border-slate-200 transition-all space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-black text-sky-900 bg-sky-100 px-3 py-0.5 rounded-lg border border-sky-200">
                          Ano Letivo {m.anoLetivo}
                        </span>

                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                          m.situacao === 'Ativa'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : m.situacao === 'Concluída'
                            ? 'bg-sky-100 text-sky-800 border border-sky-300'
                            : 'bg-slate-200 text-slate-700'
                        }`}>
                          {m.situacao}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs pt-1">
                        <div>
                          <span className="text-[10px] font-extrabold text-slate-400 uppercase block">Etapa de ensino</span>
                          <span className="font-extrabold text-slate-800">{m.serie}</span>
                        </div>

                        <div>
                          <span className="text-[10px] font-extrabold text-slate-400 uppercase block">Turma</span>
                          <span className="font-extrabold text-slate-800">{resolveTurmaName(m.turmaNome, m.turmaId) || 'Não enturmado'}</span>
                        </div>

                        <div>
                          <span className="text-[10px] font-extrabold text-slate-400 uppercase block">Data da Matrícula</span>
                          <span className="font-medium text-slate-700">{formatDateToDisplay(m.dataMatricula)}</span>
                        </div>
                      </div>

                      {m.escolaOrigem && (
                        <p className="text-[11px] text-slate-500 font-medium pt-1 border-t border-slate-200/60">
                          Escola de Origem: <strong>{m.escolaOrigem}</strong>
                        </p>
                      )}
                    </div>
                  </div>
                ))}

                {/* Additional Legacy Vinculos if present */}
                {historicoVinculos.map((h) => (
                  <div key={h.id} className="relative group">
                    <div className="absolute -left-[31px] top-1 w-4 h-4 rounded-full bg-indigo-500 border-2 border-white ring-4 ring-indigo-100" />

                    <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-black text-indigo-900 bg-indigo-100 px-3 py-0.5 rounded-lg">
                          Ano Letivo {h.anoLetivo}
                        </span>
                        <span className="text-[10px] font-bold text-slate-600 bg-slate-200 px-2 py-0.5 rounded-full">
                          {h.situacao}
                        </span>
                      </div>

                      <div className="text-xs space-y-1">
                        <p className="font-extrabold text-slate-800">{h.nomeEscola}</p>
                        <p className="text-slate-600">{h.etapaTurma} ({h.turno})</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>
      ) : (
        <p className="text-xs text-slate-500 italic text-center py-8">
          Selecione um estudante acima para visualizar o histórico de matrículas.
        </p>
      )}

    </div>
  );
};
