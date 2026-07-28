import React, { useState } from 'react';
import {
  GraduationCap,
  User,
  Search,
  UserPlus,
  CheckCircle2,
  AlertCircle,
  Calendar,
  Building,
  FileText,
  ArrowLeft,
  Save,
  Info
} from 'lucide-react';
import { Matricula, SituacaoMatricula, TipoMatricula } from '../../types/matricula';
import { Student, School } from '../../types/student';
import { checkActiveEnrollmentRule, fetchTurmasDaEscola, SchoolTurmaOption } from '../../lib/matriculasApi';
import { formatDateToDisplay } from '../../utils/codeAndDateUtils';

interface NovaMatriculaFormProps {
  allStudents: Student[];
  activeSchool: School;
  existingMatriculas: Matricula[];
  initialEditMatricula?: Matricula | null;
  onSaveMatriculaAndStudent: (
    matriculaData: Partial<Matricula>,
    newStudentData?: Partial<Student>
  ) => Promise<void>;
  onCancel: () => void;
  onShowToast: (msg: string, type?: 'success' | 'warning' | 'info') => void;
}

export const NovaMatriculaForm: React.FC<NovaMatriculaFormProps> = ({
  allStudents,
  activeSchool,
  existingMatriculas,
  initialEditMatricula,
  onSaveMatriculaAndStudent,
  onCancel,
  onShowToast,
}) => {
  // Toggle between selecting existing student or creating new
  const [isNewStudentMode, setIsNewStudentMode] = useState<boolean>(!initialEditMatricula && false);
  const [studentSearchQuery, setStudentSearchQuery] = useState<string>('');
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(() => {
    if (initialEditMatricula) {
      return allStudents.find((s) => s.id === initialEditMatricula.alunoId) || null;
    }
    return null;
  });

  // Form state for New Student
  const [newStudentForm, setNewStudentForm] = useState({
    nomeCompleto: '',
    cpf: '',
    dataNascimento: '',
    codigoInep: '',
    nomeMae: '',
    nomePai: '',
    logradouro: '',
    bairro: '',
  });

  // Form state for Matrícula
  const [matriculaForm, setMatriculaForm] = useState({
    anoLetivo: initialEditMatricula ? String(initialEditMatricula.anoLetivo) : '2026',
    serie: initialEditMatricula?.serie || '5º Ano - Ensino Fundamental I',
    turmaId: initialEditMatricula?.turmaId || '',
    turmaNome: initialEditMatricula?.turmaNome || '',
    tipoMatricula: (initialEditMatricula?.tipoMatricula as TipoMatricula) || 'Regular',
    situacao: (initialEditMatricula?.situacao as SituacaoMatricula) || 'Ativa',
    dataMatricula: initialEditMatricula?.dataMatricula || new Date().toISOString().split('T')[0],
    escolaOrigem: initialEditMatricula?.escolaOrigem || '',
    observacoes: initialEditMatricula?.observacoes || '',
  });

  const [saving, setSaving] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [schoolTurmas, setSchoolTurmas] = useState<SchoolTurmaOption[]>([]);

  React.useEffect(() => {
    fetchTurmasDaEscola(activeSchool.id).then((turmas) => {
      setSchoolTurmas(turmas);
    });
  }, [activeSchool.id]);

  // Filter students for live search
  const filteredSearchStudents = allStudents.filter((s) => {
    if (!studentSearchQuery.trim()) return false;
    const q = studentSearchQuery.toLowerCase();
    const nome = s.nomeCompleto.toLowerCase();
    const simade = (s.codigoSimade || '').trim().toLowerCase();
    const cpf = (s.documentos?.cpf || '').replace(/\D/g, '');
    const inep = (s.codigoInep || '').trim();
    return nome.includes(q) || simade.includes(q) || cpf.includes(q.replace(/\D/g, '')) || inep.includes(q);
  }).slice(0, 5);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    // Validation 1: Student Selection
    if (!isNewStudentMode && !selectedStudent && !initialEditMatricula) {
      setFormError('Selecione um aluno existente ou opte por cadastrar um novo aluno.');
      return;
    }

    if (isNewStudentMode) {
      if (!newStudentForm.nomeCompleto.trim() || !newStudentForm.dataNascimento) {
        setFormError('Nome Completo e Data de Nascimento do aluno são campos obrigatórios.');
        return;
      }
    }

    const anoLetivoNum = Number(matriculaForm.anoLetivo) || 2026;
    const targetStudentId = isNewStudentMode
      ? `temp-std-${Date.now()}`
      : selectedStudent?.id || initialEditMatricula?.alunoId;

    if (!targetStudentId) {
      setFormError('ID do aluno inválido.');
      return;
    }

    // Check active enrollment rule if saving as 'Ativa'
    if (matriculaForm.situacao === 'Ativa') {
      const activeRule = checkActiveEnrollmentRule(
        targetStudentId,
        anoLetivoNum,
        initialEditMatricula?.id,
        existingMatriculas
      );

      if (!activeRule.isValid) {
        setFormError(activeRule.conflictMessage || 'O aluno já possui uma matrícula ativa para este ano letivo.');
        return;
      }
    }

    setSaving(true);
    try {
      const matriculaPayload: Partial<Matricula> = {
        id: initialEditMatricula?.id || `mat-${anoLetivoNum}-${Date.now()}`,
        alunoId: targetStudentId,
        anoLetivo: anoLetivoNum,
        serie: matriculaForm.serie,
        turmaId: matriculaForm.turmaId,
        turmaNome: matriculaForm.turmaNome,
        tipoMatricula: matriculaForm.tipoMatricula,
        situacao: matriculaForm.situacao,
        dataMatricula: matriculaForm.dataMatricula,
        escolaOrigem: matriculaForm.escolaOrigem,
        observacoes: matriculaForm.observacoes,
        status: 'Ativo',

        // Joined cached student info
        alunoNome: isNewStudentMode ? newStudentForm.nomeCompleto : selectedStudent?.nomeCompleto,
        alunoCpf: isNewStudentMode ? newStudentForm.cpf : selectedStudent?.documentos?.cpf,
        alunoInep: isNewStudentMode ? newStudentForm.codigoInep : selectedStudent?.codigoInep,
        alunoDataNascimento: isNewStudentMode ? newStudentForm.dataNascimento : selectedStudent?.dataNascimento,
        alunoEscolaId: activeSchool.id,
        alunoFiliacaoMae: isNewStudentMode ? newStudentForm.nomeMae : selectedStudent?.filiacao?.find(f => f.tipo === 'Mãe')?.nome,
      };

      let newStudentPayload: Partial<Student> | undefined = undefined;
      if (isNewStudentMode) {
        newStudentPayload = {
          nomeCompleto: newStudentForm.nomeCompleto.trim(),
          dataNascimento: newStudentForm.dataNascimento,
          codigoInep: newStudentForm.codigoInep.trim(),
          escolaAtualId: activeSchool.id, // Mandatory assignment to logged-in school
          situacaoCadastral: 'Ativo',
          documentos: { cpf: newStudentForm.cpf.trim() },
          filiacao: [
            { nome: newStudentForm.nomeMae.trim(), tipo: 'Mãe', resideComAluno: true },
            { nome: newStudentForm.nomePai.trim(), tipo: 'Pai', resideComAluno: true },
          ],
          endereco: {
            logradouro: newStudentForm.logradouro.trim(),
            bairro: newStudentForm.bairro.trim(),
            municipio: activeSchool.city,
            uf: activeSchool.uf,
          },
        };
      }

      await onSaveMatriculaAndStudent(matriculaPayload, newStudentPayload);
    } catch (err: any) {
      setFormError(err.message || 'Erro ao processar matrícula.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto bg-white rounded-3xl border border-slate-200 shadow-xl overflow-hidden animate-fade-in">
      
      {/* Header */}
      <div className="bg-gradient-to-r from-sky-900 via-sky-850 to-indigo-900 text-white p-6 sm:p-8 flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="p-3 bg-white/10 rounded-2xl backdrop-blur-md border border-white/20">
            <GraduationCap className="w-7 h-7 text-sky-300" />
          </div>
          <div>
            <span className="text-[10px] font-black uppercase tracking-wider text-sky-300 bg-sky-950/60 px-2.5 py-0.5 rounded-full border border-sky-700">
              Escola: {activeSchool.name}
            </span>
            <h2 className="text-xl font-extrabold text-white mt-1">
              {initialEditMatricula ? 'Editar Registro de Matrícula' : 'Nova Matrícula Escolar'}
            </h2>
          </div>
        </div>

        <button
          onClick={onCancel}
          className="px-3.5 py-2 bg-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-xl border border-white/20 transition-all flex items-center space-x-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Voltar</span>
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-6 sm:p-8 space-y-8">
        
        {/* Error Alert Box */}
        {formError && (
          <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-start space-x-3 text-xs text-rose-800 animate-shake">
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-extrabold text-rose-900">Não foi possível prosseguir:</p>
              <p className="mt-0.5 font-medium">{formError}</p>
            </div>
          </div>
        )}

        {/* SECTION 1: SELEÇÃO OU CADASTRO DO ALUNO */}
        {!initialEditMatricula && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider flex items-center space-x-2">
                  <User className="w-4 h-4 text-sky-600" />
                  <span>PASSO 1: IDENTIFICAÇÃO DO ALUNO</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Localize um aluno cadastrado no sistema ou efetue o registro de um novo
                </p>
              </div>

              {/* Toggle Buttons */}
              <div className="flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setIsNewStudentMode(false);
                    setFormError(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-extrabold rounded-lg transition-all cursor-pointer ${
                    !isNewStudentMode
                      ? 'bg-white text-sky-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Aluno Existente
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsNewStudentMode(true);
                    setSelectedStudent(null);
                    setFormError(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-extrabold rounded-lg transition-all cursor-pointer flex items-center space-x-1 ${
                    isNewStudentMode
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5 inline" />
                  <span>Cadastrar Novo Aluno</span>
                </button>
              </div>
            </div>

            {/* CASE A: Select existing student */}
            {!isNewStudentMode ? (
              <div className="space-y-3">
                <label className="block text-xs font-extrabold text-slate-700">
                  Pesquisar Aluno Cadastrado (Nome, CPF ou INEP)
                </label>

                <div className="relative">
                  <input
                    type="text"
                    placeholder="Digite o nome, SIMADE, INEP ou CPF do aluno..."
                    value={studentSearchQuery}
                    onChange={(e) => setStudentSearchQuery(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-medium"
                  />
                  <Search className="w-4.5 h-4.5 text-slate-400 absolute left-3.5 top-3" />
                </div>

                {/* Dropdown Live Results */}
                {studentSearchQuery.trim() && filteredSearchStudents.length > 0 && (
                  <div className="border border-slate-200 rounded-2xl bg-white shadow-lg divide-y divide-slate-100 overflow-hidden max-h-48 overflow-y-auto">
                    {filteredSearchStudents.map((s) => (
                      <div
                        key={s.id}
                        onClick={() => {
                          setSelectedStudent(s);
                          setStudentSearchQuery('');
                        }}
                        className="p-3 hover:bg-sky-50 cursor-pointer transition-all flex items-center justify-between text-xs"
                      >
                        <div>
                          <p className="font-extrabold text-slate-900">{s.nomeCompleto}</p>
                          <p className="text-[10px] text-slate-500 font-mono">
                            SIMADE: <strong className="text-sky-800">{s.codigoSimade || 'N/I'}</strong> | INEP: {s.codigoInep || 'N/I'} | CPF: {s.documentos?.cpf || 'N/I'}
                          </p>
                        </div>
                        <span className="text-[10px] font-bold text-sky-700 bg-sky-100 px-2 py-0.5 rounded-md">
                          Selecionar
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Selected Student Card */}
                {selectedStudent ? (
                  <div className="p-4 bg-sky-50 border border-sky-200 rounded-2xl flex items-center justify-between">
                    <div className="flex items-center space-x-3">
                      <div className="p-2.5 rounded-xl bg-sky-600 text-white font-black text-sm">
                        {selectedStudent.nomeCompleto.charAt(0)}
                      </div>
                      <div>
                        <div className="flex items-center space-x-2">
                          <p className="font-extrabold text-slate-900 text-sm">
                            {selectedStudent.nomeCompleto}
                          </p>
                          <span className="text-[10px] font-extrabold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-300">
                            Selecionado
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 font-mono mt-0.5">
                          SIMADE: <strong className="text-sky-900">{selectedStudent.codigoSimade || 'N/I'}</strong> | INEP: {selectedStudent.codigoInep || 'N/I'} | Data Nasc: {formatDateToDisplay(selectedStudent.dataNascimento)} | CPF: {selectedStudent.documentos?.cpf || 'N/I'}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSelectedStudent(null)}
                      className="text-xs font-bold text-rose-600 hover:text-rose-800 cursor-pointer"
                    >
                      Trocar Aluno
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 italic">
                    Nenhum aluno selecionado ainda. Digite a busca acima ou clique em "Cadastrar Novo Aluno".
                  </p>
                )}
              </div>
            ) : (
              /* CASE B: Form to create new student */
              <div className="p-5 bg-sky-50/50 border border-sky-200 rounded-2xl space-y-4">
                <div className="flex items-center space-x-2 text-xs font-bold text-sky-800">
                  <Info className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>
                    O novo aluno será vinculado automaticamente à escola logada: <strong>{activeSchool.name}</strong>
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                  
                  <div className="sm:col-span-2">
                    <label className="block font-extrabold text-slate-700 mb-1">
                      Nome Completo do Aluno *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Nome completo sem abreviações"
                      value={newStudentForm.nomeCompleto}
                      onChange={(e) => setNewStudentForm({ ...newStudentForm, nomeCompleto: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-medium bg-white"
                    />
                  </div>

                  <div>
                    <label className="block font-extrabold text-slate-700 mb-1">
                      Data de Nascimento *
                    </label>
                    <input
                      type="date"
                      required
                      value={newStudentForm.dataNascimento}
                      onChange={(e) => setNewStudentForm({ ...newStudentForm, dataNascimento: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-medium bg-white"
                    />
                  </div>

                  <div>
                    <label className="block font-extrabold text-slate-700 mb-1">
                      CPF do Aluno
                    </label>
                    <input
                      type="text"
                      placeholder="000.000.000-00"
                      value={newStudentForm.cpf}
                      onChange={(e) => setNewStudentForm({ ...newStudentForm, cpf: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-medium bg-white font-mono"
                    />
                  </div>

                  <div>
                    <label className="block font-extrabold text-slate-700 mb-1">
                      Código INEP do Aluno
                    </label>
                    <input
                      type="text"
                      placeholder="12 dígitos"
                      value={newStudentForm.codigoInep}
                      onChange={(e) => setNewStudentForm({ ...newStudentForm, codigoInep: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-medium bg-white font-mono"
                    />
                  </div>

                  <div>
                    <label className="block font-extrabold text-slate-700 mb-1">
                      Nome da Mãe
                    </label>
                    <input
                      type="text"
                      placeholder="Nome completo da mãe"
                      value={newStudentForm.nomeMae}
                      onChange={(e) => setNewStudentForm({ ...newStudentForm, nomeMae: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-medium bg-white"
                    />
                  </div>

                  <div>
                    <label className="block font-extrabold text-slate-700 mb-1">
                      Nome do Pai
                    </label>
                    <input
                      type="text"
                      placeholder="Nome completo do pai"
                      value={newStudentForm.nomePai}
                      onChange={(e) => setNewStudentForm({ ...newStudentForm, nomePai: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-medium bg-white"
                    />
                  </div>

                  <div>
                    <label className="block font-extrabold text-slate-700 mb-1">
                      Endereço (Rua e Número)
                    </label>
                    <input
                      type="text"
                      placeholder="Rua, número"
                      value={newStudentForm.logradouro}
                      onChange={(e) => setNewStudentForm({ ...newStudentForm, logradouro: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-medium bg-white"
                    />
                  </div>

                  <div>
                    <label className="block font-extrabold text-slate-700 mb-1">
                      Bairro
                    </label>
                    <input
                      type="text"
                      placeholder="Nome do bairro"
                      value={newStudentForm.bairro}
                      onChange={(e) => setNewStudentForm({ ...newStudentForm, bairro: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-sky-500 font-medium bg-white"
                    />
                  </div>

                </div>
              </div>
            )}
          </div>
        )}


        {/* SECTION 2: PARÂMETROS DA MATRÍCULA */}
        <div className="space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider flex items-center space-x-2">
              <GraduationCap className="w-4 h-4 text-sky-600" />
              <span>PASSO 2: PARÂMETROS DA MATRÍCULA</span>
            </h3>
            <p className="text-xs text-slate-500">
              Defina a série, ano letivo, tipo de matrícula e situação
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            
            {/* Ano Letivo */}
            <div>
              <label className="block font-extrabold text-slate-700 mb-1">
                Ano Letivo *
              </label>
              <select
                required
                value={matriculaForm.anoLetivo}
                onChange={(e) => setMatriculaForm({ ...matriculaForm, anoLetivo: e.target.value })}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-xl font-extrabold focus:ring-2 focus:ring-sky-500 bg-slate-50/50"
              >
                <option value="2026">2026 (Ano Corrente)</option>
                <option value="2025">2025</option>
                <option value="2027">2027</option>
              </select>
            </div>

            {/* Série / Etapa */}
            <div>
              <label className="block font-extrabold text-slate-700 mb-1">
                Série / Etapa de Ensino *
              </label>
              <select
                required
                value={matriculaForm.serie}
                onChange={(e) => setMatriculaForm({ ...matriculaForm, serie: e.target.value })}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-xl font-extrabold focus:ring-2 focus:ring-sky-500 bg-slate-50/50"
              >
                <option value="1º Ano - Ensino Fundamental I">1º Ano - Ensino Fundamental I</option>
                <option value="2º Ano - Ensino Fundamental I">2º Ano - Ensino Fundamental I</option>
                <option value="3º Ano - Ensino Fundamental I">3º Ano - Ensino Fundamental I</option>
                <option value="4º Ano - Ensino Fundamental I">4º Ano - Ensino Fundamental I</option>
                <option value="5º Ano - Ensino Fundamental I">5º Ano - Ensino Fundamental I</option>
                <option value="6º Ano - Ensino Fundamental II">6º Ano - Ensino Fundamental II</option>
                <option value="7º Ano - Ensino Fundamental II">7º Ano - Ensino Fundamental II</option>
                <option value="8º Ano - Ensino Fundamental II">8º Ano - Ensino Fundamental II</option>
                <option value="9º Ano - Ensino Fundamental II">9º Ano - Ensino Fundamental II</option>
              </select>
            </div>

            {/* Turma */}
            <div>
              <label className="block font-extrabold text-slate-700 mb-1">
                Turma de Enturmação
              </label>
              <select
                value={matriculaForm.turmaNome}
                onChange={(e) => {
                  const val = e.target.value;
                  const matchedTurma = schoolTurmas.find((t) => t.nome === val);
                  setMatriculaForm({
                    ...matriculaForm,
                    turmaNome: val,
                    turmaId: matchedTurma?.id || (val ? `TURMA-${val.substring(0, 3)}` : '')
                  });
                }}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-xl font-medium focus:ring-2 focus:ring-sky-500 bg-slate-50/50"
              >
                <option value="">-- Aguardando Enturmação --</option>
                {schoolTurmas.map((t) => (
                  <option key={t.id} value={t.nome}>{t.nome}</option>
                ))}
                {/* Fallback standard options if schoolTurmas is empty */}
                {schoolTurmas.length === 0 && (
                  <>
                    <option value="5º Ano A - Matutino">5º Ano A - Matutino</option>
                    <option value="5º Ano B - Vespertino">5º Ano B - Vespertino</option>
                    <option value="6º Ano A - Matutino">6º Ano A - Matutino</option>
                    <option value="7º Ano A - Vespertino">7º Ano A - Vespertino</option>
                  </>
                )}
              </select>
            </div>

            {/* Tipo de Matrícula */}
            <div>
              <label className="block font-extrabold text-slate-700 mb-1">
                Tipo de Matrícula *
              </label>
              <select
                required
                value={matriculaForm.tipoMatricula}
                onChange={(e) => setMatriculaForm({ ...matriculaForm, tipoMatricula: e.target.value as TipoMatricula })}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-xl font-extrabold focus:ring-2 focus:ring-sky-500 bg-slate-50/50"
              >
                <option value="Regular">Regular</option>
                <option value="Renovação">Renovação</option>
                <option value="Transferência">Transferência</option>
                <option value="Nova">Nova Matrícula</option>
              </select>
            </div>

            {/* Situação */}
            <div>
              <label className="block font-extrabold text-slate-700 mb-1">
                Situação da Matrícula *
              </label>
              <select
                required
                value={matriculaForm.situacao}
                onChange={(e) => setMatriculaForm({ ...matriculaForm, situacao: e.target.value as SituacaoMatricula })}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-xl font-extrabold focus:ring-2 focus:ring-sky-500 bg-slate-50/50"
              >
                <option value="Ativa">Ativa (Início do ano / Em curso)</option>
                <option value="Pendente">Pendente (Ag. documentos)</option>
                <option value="Concluída">Concluída (Aprovado / Fim ano)</option>
                <option value="Transferido">Transferido</option>
                <option value="Cancelada">Cancelada</option>
              </select>
            </div>

            {/* Data de Matrícula */}
            <div>
              <label className="block font-extrabold text-slate-700 mb-1">
                Data da Matrícula *
              </label>
              <input
                type="date"
                required
                value={matriculaForm.dataMatricula}
                onChange={(e) => setMatriculaForm({ ...matriculaForm, dataMatricula: e.target.value })}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-xl font-medium focus:ring-2 focus:ring-sky-500 bg-slate-50/50"
              />
            </div>

            {/* Escola de Origem */}
            <div className="sm:col-span-2">
              <label className="block font-extrabold text-slate-700 mb-1">
                Escola de Origem
              </label>
              <input
                type="text"
                placeholder="Nome da escola anterior do aluno"
                value={matriculaForm.escolaOrigem}
                onChange={(e) => setMatriculaForm({ ...matriculaForm, escolaOrigem: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl font-medium focus:ring-2 focus:ring-sky-500 bg-slate-50/50"
              />
            </div>

            {/* Observações */}
            <div className="sm:col-span-3">
              <label className="block font-extrabold text-slate-700 mb-1">
                Observações / Informações Relevantes
              </label>
              <textarea
                rows={3}
                placeholder="Anotações adicionais sobre o histórico escolar do aluno ou documentos pendentes..."
                value={matriculaForm.observacoes}
                onChange={(e) => setMatriculaForm({ ...matriculaForm, observacoes: e.target.value })}
                className="w-full p-3 border border-slate-300 rounded-xl font-medium focus:ring-2 focus:ring-sky-500 bg-slate-50/50"
              />
            </div>

          </div>
        </div>

        {/* Submit Actions */}
        <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
          <button
            type="button"
            onClick={onCancel}
            className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl cursor-pointer transition-all"
          >
            Cancelar
          </button>

          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 bg-sky-600 hover:bg-sky-700 text-white font-extrabold text-xs rounded-xl shadow-lg transition-all flex items-center space-x-2 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Processando Matrícula...' : 'Confirmar e Salvar Matrícula'}</span>
          </button>
        </div>

      </form>

    </div>
  );
};
