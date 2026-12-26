import { limparMensagemTecnica } from '../../lib/mensagemLimpa';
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
import { CustomSelect } from '../ui/CustomSelect';
import { anoLetivoSelecionado } from '../../lib/anoLetivoFiltro';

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
  const [buscaAluno, setBuscaAluno] = useState({ nome: '', matricula: '', inep: '', nascimento: '', filiacao: '' });
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(() => {
    if (initialEditMatricula) {
      return allStudents.find((s) => s.id === initialEditMatricula.alunoId) || null;
    }
    return null;
  });

  // Form state for New Student
  const [newStudentForm, setNewStudentForm] = useState(() => {
    try {
      const saved = localStorage.getItem('sipro_draft_nova_matricula');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.newStudentForm) return parsed.newStudentForm;
      }
    } catch {}
    return {
      nomeCompleto: '',
      cpf: '',
      dataNascimento: '',
      codigoInep: '',
      nomeMae: '',
      nomePai: '',
      logradouro: '',
      bairro: '',
    };
  });

  // Form state for Matrícula
  const [matriculaForm, setMatriculaForm] = useState(() => {
    try {
      const saved = localStorage.getItem('sipro_draft_nova_matricula');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.matriculaForm) return parsed.matriculaForm;
      }
    } catch {}
    return {
      anoLetivo: initialEditMatricula ? String(initialEditMatricula.anoLetivo) : String(anoLetivoSelecionado(activeSchool.id) || new Date().getFullYear()),
      serie: initialEditMatricula?.serie || '',
      turmaId: initialEditMatricula?.turmaId || '',
      turmaNome: initialEditMatricula?.turmaNome || '',
      tipoMatricula: (initialEditMatricula?.tipoMatricula as TipoMatricula) || 'Regular',
      situacao: (initialEditMatricula?.situacao as SituacaoMatricula) || 'Ativa',
      dataMatricula: initialEditMatricula?.dataMatricula || new Date().toISOString().split('T')[0],
      escolaOrigem: initialEditMatricula?.escolaOrigem || '',
      observacoes: initialEditMatricula?.observacoes || '',
    };
  });

  // Auto-save draft locally
  React.useEffect(() => {
    try {
      localStorage.setItem(
        'sipro_draft_nova_matricula',
        JSON.stringify({ newStudentForm, matriculaForm, isNewStudentMode })
      );
    } catch (e) {
      console.warn('Erro ao salvar rascunho de matrícula:', e);
    }
  }, [newStudentForm, matriculaForm, isNewStudentMode]);

  const clearDraft = () => {
    try {
      localStorage.removeItem('sipro_draft_nova_matricula');
    } catch {}
  };

  const [saving, setSaving] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [schoolTurmas, setSchoolTurmas] = useState<SchoolTurmaOption[]>([]);

  React.useEffect(() => {
    fetchTurmasDaEscola(activeSchool.id, allStudents).then(({ data, error }) => {
      setSchoolTurmas(data);
      if (error) setFormError(error);
    });
  }, [activeSchool.id, allStudents]);

  // LGPD: filtro complexo obrigatório. Só INEP/matrícula sozinho, ou 2+ campos.
  const camposBusca = [buscaAluno.nome.trim().length >= 2, buscaAluno.nascimento.trim() !== '', buscaAluno.filiacao.trim().length >= 2].filter(Boolean).length;
  const podeBuscarAluno = buscaAluno.matricula.trim() !== '' || buscaAluno.inep.trim() !== '' || camposBusca >= 2;
  const filteredSearchStudents = !podeBuscarAluno ? [] : allStudents.filter((s) => s.escolaAtualId === activeSchool.id).filter((s) => {
    const norm = (v?: string) => (v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    if (buscaAluno.nome.trim() && !norm(s.nomeCompleto).includes(norm(buscaAluno.nome))) return false;
    if (buscaAluno.matricula.trim() && !norm(s.codigoSimade).includes(norm(buscaAluno.matricula))) return false;
    if (buscaAluno.inep.trim() && !norm(s.codigoInep).includes(norm(buscaAluno.inep))) return false;
    if (buscaAluno.nascimento.trim()) {
      const nasc = (s.dataNascimento || '').replace(/\D/g, '');
      const busca = buscaAluno.nascimento.replace(/\D/g, '');
      const invertida = busca.length === 8 ? busca.slice(4) + busca.slice(2, 4) + busca.slice(0, 2) : busca;
      if (!nasc.includes(busca) && !nasc.includes(invertida)) return false;
    }
    if (buscaAluno.filiacao.trim() && !(s.filiacao || []).some((f) => norm(f.nome).includes(norm(buscaAluno.filiacao)))) return false;
    return true;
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

    const anoLetivoNum = Number(matriculaForm.anoLetivo) || anoLetivoSelecionado(activeSchool.id) || new Date().getFullYear();
    const targetStudentId = isNewStudentMode
      ? crypto.randomUUID()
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
        id: initialEditMatricula?.id || crypto.randomUUID(),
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
      clearDraft();
    } catch (err: any) {
      setFormError(limparMensagemTecnica(err.message || 'Erro ao processar matrícula.'));
    } finally {
      setSaving(false);
    }
  };

  const handleCancelClick = () => {
    clearDraft();
    onCancel();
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
          onClick={handleCancelClick}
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
                  Pesquisar aluno
                </label>
                <p className="text-[11px] font-semibold text-slate-500">Preencha mais de um campo (ex.: nome + nascimento). Só INEP ou matrícula busca sozinho.</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {([
                    ['nome', 'Nome completo'], ['matricula', 'Código de matrícula'], ['inep', 'INEP'],
                    ['nascimento', 'Nascimento DD/MM/AAAA'], ['filiacao', 'Filiação'],
                  ] as const).map(([campo, rotulo]) => (
                    <input key={campo} type="text" placeholder={rotulo} aria-label={rotulo}
                      value={buscaAluno[campo]}
                      onChange={(e) => setBuscaAluno({ ...buscaAluno, [campo]: e.target.value })}
                      className="w-full px-3 py-2.5 text-xs border border-slate-300 rounded-xl font-medium" />
                  ))}
                </div>

                {/* Dropdown Live Results */}
                {podeBuscarAluno && filteredSearchStudents.length > 0 && (
                  <div className="border border-slate-200 rounded-2xl bg-white shadow-lg divide-y divide-slate-100 overflow-hidden max-h-48 overflow-y-auto">
                    {filteredSearchStudents.map((s) => (
                      <div
                        key={s.id}
                        onClick={() => {
                          setSelectedStudent(s);
                          setBuscaAluno({ nome: '', matricula: '', inep: '', nascimento: '', filiacao: '' });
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
            <CustomSelect
              label="Ano Letivo *"
              value={matriculaForm.anoLetivo}
              onChange={(val) => setMatriculaForm({ ...matriculaForm, anoLetivo: val })}
              options={Array.from(new Set([
                matriculaForm.anoLetivo,
                ...existingMatriculas.map((m) => String(m.anoLetivo)),
                String(anoLetivoSelecionado(activeSchool.id) || new Date().getFullYear()),
              ])).filter(Boolean).sort().reverse().map((a) => ({ value: a, label: a }))}
            />

            {/* Série / Etapa */}
            <CustomSelect
              label="Série / Etapa de Ensino *"
              value={matriculaForm.serie}
              onChange={(val) => setMatriculaForm({ ...matriculaForm, serie: val })}
              searchable
              options={[
                { value: '1º Ano - Ensino Fundamental I', label: '1º Ano - Ensino Fundamental I' },
                { value: '2º Ano - Ensino Fundamental I', label: '2º Ano - Ensino Fundamental I' },
                { value: '3º Ano - Ensino Fundamental I', label: '3º Ano - Ensino Fundamental I' },
                { value: '4º Ano - Ensino Fundamental I', label: '4º Ano - Ensino Fundamental I' },
                { value: '5º Ano - Ensino Fundamental I', label: '5º Ano - Ensino Fundamental I' },
                { value: '6º Ano - Ensino Fundamental II', label: '6º Ano - Ensino Fundamental II' },
                { value: '7º Ano - Ensino Fundamental II', label: '7º Ano - Ensino Fundamental II' },
                { value: '8º Ano - Ensino Fundamental II', label: '8º Ano - Ensino Fundamental II' },
                { value: '9º Ano - Ensino Fundamental II', label: '9º Ano - Ensino Fundamental II' },
                { value: '1º Ano - Ensino Médio', label: '1º Ano - Ensino Médio' },
                { value: '2º Ano - Ensino Médio', label: '2º Ano - Ensino Médio' },
                { value: '3º Ano - Ensino Médio', label: '3º Ano - Ensino Médio' },
              ]}
            />

            {/* Turma */}
            <CustomSelect
              label="Turma de Enturmação"
              value={matriculaForm.turmaId}
              onChange={(val) => {
                const matchedTurma = schoolTurmas.find((t) => t.id === val);
                setMatriculaForm({
                  ...matriculaForm,
                  turmaNome: matchedTurma?.nome || '',
                  turmaId: matchedTurma?.id || '',
                  serie: matchedTurma?.serie || matriculaForm.serie,
                });
              }}
              searchable
              placeholder={schoolTurmas.length ? "-- Aguardando Enturmação --" : "Sem turmas reais nesta escola"}
              options={[
                { value: '', label: '-- Aguardando Enturmação --' },
                ...schoolTurmas.map((t) => ({ value: t.id, label: t.nome, description: t.serie })),
              ]}
            />

            {/* Tipo de Matrícula */}
            <CustomSelect
              label="Tipo de Matrícula *"
              value={matriculaForm.tipoMatricula}
              onChange={(val) => setMatriculaForm({ ...matriculaForm, tipoMatricula: val as TipoMatricula })}
              options={[
                { value: 'Regular', label: 'Regular' },
                { value: 'Renovação', label: 'Renovação' },
                { value: 'Transferência', label: 'Transferência' },
                { value: 'Nova', label: 'Nova Matrícula' },
              ]}
            />

            {/* Situação */}
            <CustomSelect
              label="Situação da Matrícula *"
              value={matriculaForm.situacao}
              onChange={(val) => setMatriculaForm({ ...matriculaForm, situacao: val as SituacaoMatricula })}
              options={[
                { value: 'Ativa', label: 'Ativa (Início do ano / Em curso)' },
                { value: 'Pendente', label: 'Pendente (Ag. documentos)' },
                { value: 'Concluída', label: 'Concluída (Aprovado / Fim ano)' },
                { value: 'Transferida', label: 'Transferida' },
                { value: 'Cancelada', label: 'Cancelada' },
                { value: 'Abandono', label: 'Abandono' },
                { value: 'Remanejada', label: 'Remanejada' },
                { value: 'Falecido', label: 'Falecido' },
              ]}
            />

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
