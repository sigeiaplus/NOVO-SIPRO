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
  onIncluirAluno?: () => void;
  initialAlunoId?: string;
  onShowToast: (msg: string, type?: 'success' | 'warning' | 'info') => void;
}

export const NovaMatriculaForm: React.FC<NovaMatriculaFormProps> = ({
  allStudents,
  activeSchool,
  existingMatriculas,
  initialEditMatricula,
  onSaveMatriculaAndStudent,
  onCancel,
  onIncluirAluno,
  initialAlunoId,
  onShowToast,
}) => {
  const isNewStudentMode = false;
  const [buscaAluno, setBuscaAluno] = useState({ nome: '', matricula: '', inep: '', nascimento: '', filiacao: '' });
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(() => allStudents.find((x) => x.id === (initialAlunoId || initialEditMatricula?.alunoId)) || null);
  React.useEffect(()=>{ if(initialAlunoId){ const a=allStudents.find(x=>x.id===initialAlunoId); if(a) setSelectedStudent(a); } },[initialAlunoId,allStudents]);
  // Form state for Matrícula
  const [matriculaForm, setMatriculaForm] = useState({
      anoLetivo: initialEditMatricula ? String(initialEditMatricula.anoLetivo) : String(anoLetivoSelecionado(activeSchool.id) || ''),
      tipoEnsino: initialEditMatricula?.tipoEnsino || 'Regular',
      etapaAgregada: initialEditMatricula?.etapaAgregada || '',
      etapaEnsino: initialEditMatricula?.etapaEnsino || initialEditMatricula?.serie || '',
      serie: initialEditMatricula?.serie || '',
      turno: initialEditMatricula?.turno || '',
      turmaId: initialEditMatricula?.turmaId || '',
      turmaNome: initialEditMatricula?.turmaNome || '',
      tipoMatricula: (initialEditMatricula?.tipoMatricula as TipoMatricula) || 'Nova',
      situacao: (initialEditMatricula?.situacao as SituacaoMatricula) || 'Ativa',
      dataMatricula: initialEditMatricula?.dataMatricula || new Date().toISOString().split('T')[0],
      dataEncerramento: initialEditMatricula?.dataEncerramento || '',
      motivoEncerramento: initialEditMatricula?.motivoEncerramento || '',
      escolaOrigem: initialEditMatricula?.escolaOrigem || '',
      observacoes: initialEditMatricula?.observacoes || '',
    });

  const clearDraft = () => { try { localStorage.removeItem('sipro_draft_nova_matricula'); } catch {} };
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
    if (!selectedStudent && !initialEditMatricula) {
      setFormError('Selecione um estudante existente ou inclua o estudante em Buscar estudante.');
      return;
    }

    if (!matriculaForm.tipoEnsino || !matriculaForm.etapaAgregada || !matriculaForm.etapaEnsino || !matriculaForm.turno) { setFormError('Falta: tipo de ensino, etapa agregada, etapa de ensino e turno da pré-enturmação.'); return; }
    if (['Transferida','Cancelada','Concluída','Abandono','Falecido'].includes(matriculaForm.situacao) && (!matriculaForm.dataEncerramento || matriculaForm.motivoEncerramento.trim().length < 3)) { setFormError('Falta: data e motivo do encerramento.'); return; }

    const anoLetivoNum = Number(matriculaForm.anoLetivo) || anoLetivoSelecionado(activeSchool.id) || new Date().getFullYear();
    const targetStudentId = selectedStudent?.id || initialEditMatricula?.alunoId;

    if (!targetStudentId) {
      setFormError('ID do estudante inválido.');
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
        setFormError(activeRule.conflictMessage || 'O estudante já possui uma matrícula ativa para este ano letivo.');
        return;
      }
    }

    setSaving(true);
    try {
      const matriculaPayload: Partial<Matricula> = {
        id: initialEditMatricula?.id || crypto.randomUUID(),
        alunoId: targetStudentId,
        anoLetivo: anoLetivoNum,
        serie: matriculaForm.etapaEnsino, tipoEnsino: matriculaForm.tipoEnsino, etapaAgregada: matriculaForm.etapaAgregada, etapaEnsino: matriculaForm.etapaEnsino, turno: matriculaForm.turno,
        turmaId: initialEditMatricula?.turmaId || '', turmaNome: initialEditMatricula?.turmaNome || '',
        tipoMatricula: matriculaForm.tipoMatricula,
        situacao: matriculaForm.situacao,
        dataMatricula: matriculaForm.dataMatricula, dataEncerramento: matriculaForm.dataEncerramento, motivoEncerramento: matriculaForm.motivoEncerramento, justificativa: matriculaForm.motivoEncerramento,
        escolaOrigem: matriculaForm.escolaOrigem,
        observacoes: matriculaForm.observacoes,
        status: 'Ativo',

        // Joined cached student info
        alunoNome: selectedStudent?.nomeCompleto, alunoCpf: selectedStudent?.documentos?.cpf, alunoInep: selectedStudent?.codigoInep, alunoDataNascimento: selectedStudent?.dataNascimento, alunoEscolaId: activeSchool.id, alunoFiliacao1: selectedStudent?.filiacao?.[0]?.nome, alunoFiliacao2: selectedStudent?.filiacao?.[1]?.nome,
      };

      await onSaveMatriculaAndStudent(matriculaPayload);
      clearDraft();
    } catch (err: any) {
      setFormError(limparMensagemTecnica(err.message || 'Erro ao processar matrícula.'));
    } finally { setSaving(false); }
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
                  Localize um estudante cadastrado ou inclua em Buscar estudante e volte selecionado
                </p>
              </div>

              {/* Toggle Buttons */}
              <div className="flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setFormError(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-extrabold rounded-lg transition-all cursor-pointer ${
                    !isNewStudentMode
                      ? 'bg-white text-sky-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Estudante Existente
                </button>
                <button type="button" onClick={() => onIncluirAluno?.()} className="px-3 py-1.5 text-xs font-extrabold rounded-lg transition-all cursor-pointer flex items-center space-x-1 text-slate-600 hover:text-slate-900"><UserPlus className="w-3.5 h-3.5 inline" /><span>Incluir estudante</span></button>
              </div>
            </div>

            {/* CASE A: Select existing student */}
            {true ? (
              <div className="space-y-3">
                <label className="block text-xs font-extrabold text-slate-700">
                  Buscar estudante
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
                            Matrícula: <strong className="text-sky-800">{s.codigoSimade || 'N/I'}</strong> | INEP: {s.codigoInep || 'N/I'} | CPF: {s.documentos?.cpf || 'N/I'}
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
                          Matrícula: <strong className="text-sky-900">{selectedStudent.codigoSimade || 'N/I'}</strong> | INEP: {selectedStudent.codigoInep || 'N/I'} | Data Nasc: {formatDateToDisplay(selectedStudent.dataNascimento)} | CPF: {selectedStudent.documentos?.cpf || 'N/I'}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSelectedStudent(null)}
                      className="text-xs font-bold text-rose-600 hover:text-rose-800 cursor-pointer"
                    >
                      Trocar Estudante
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 italic">
                    Nenhum estudante selecionado ainda. Digite a busca acima ou clique em "Incluir estudante".
                  </p>
                )}
              </div>
            ) : null}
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
              Defina a pré-enturmação: tipo de ensino, etapa agregada, etapa de ensino e turno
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

            <CustomSelect label="Tipo de ensino *" value={matriculaForm.tipoEnsino} onChange={(val)=>setMatriculaForm({...matriculaForm,tipoEnsino:val})} options={['Regular','EJA','Educação Especial','Educação Profissional'].map(v=>({value:v,label:v}))} />
            <CustomSelect label="Etapa agregada *" value={matriculaForm.etapaAgregada} onChange={(val)=>setMatriculaForm({...matriculaForm,etapaAgregada:val,etapaEnsino:''})} options={['Educação Infantil','Ensino Fundamental','Ensino Médio','Multi e correção de fluxo'].map(v=>({value:v,label:v}))} />
            <CustomSelect label="Etapa de ensino *" value={matriculaForm.etapaEnsino} onChange={(val)=>setMatriculaForm({...matriculaForm,etapaEnsino:val,serie:val})} searchable options={(matriculaForm.etapaAgregada==='Educação Infantil'?['Creche','Pré-escola','Unificada']:matriculaForm.etapaAgregada==='Ensino Médio'?['1ª série','2ª série','3ª série','4ª série']:matriculaForm.etapaAgregada==='Multi e correção de fluxo'?['Multietapa','Multi','Correção de fluxo']:['1º ano','2º ano','3º ano','4º ano','5º ano','6º ano','7º ano','8º ano','9º ano']).map(v=>({value:v,label:v}))} />
            <CustomSelect label="Turno *" value={matriculaForm.turno} onChange={(val)=>setMatriculaForm({...matriculaForm,turno:val})} options={['Manhã','Tarde','Noite','Integral','Outros'].map(v=>({value:v,label:v}))} />
            <p className="sm:col-span-3 text-[11px] font-bold text-sky-800">Pré-enturmação: nenhuma turma de destino é escolhida aqui. Em Enturmar, só aparecem turmas da mesma etapa de ensino e turno, com vaga.</p>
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
              options={initialEditMatricula ? [
                { value: 'Ativa', label: 'Ativa' }, { value: 'Pendente', label: 'Pendente' },
                { value: 'Concluída', label: 'Concluída' }, { value: 'Transferida', label: 'Transferida' },
                { value: 'Cancelada', label: 'Cancelada' }, { value: 'Abandono', label: 'Abandono' },
                { value: 'Falecido', label: 'Falecido' },
              ] : [
                { value: 'Ativa', label: 'Ativa (pré-enturmada)' },
                { value: 'Pendente', label: 'Pendente (aguardando documentos)' },
              ]}
            />
            {['Transferida','Cancelada','Concluída','Abandono','Falecido'].includes(matriculaForm.situacao) && (<>
              <div><label className="block font-extrabold text-slate-700 mb-1">Data do encerramento *</label><input type="date" value={matriculaForm.dataEncerramento} onChange={(e)=>setMatriculaForm({...matriculaForm,dataEncerramento:e.target.value})} className="w-full px-3 py-2.5 border border-slate-300 rounded-xl font-medium bg-slate-50/50" /></div>
              <div className="sm:col-span-2"><label className="block font-extrabold text-slate-700 mb-1">Motivo do encerramento *</label><input type="text" value={matriculaForm.motivoEncerramento} onChange={(e)=>setMatriculaForm({...matriculaForm,motivoEncerramento:e.target.value})} className="w-full px-3 py-2 border border-slate-300 rounded-xl font-medium bg-slate-50/50" /></div>
            </>)}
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
                placeholder="Nome da escola anterior do estudante"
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
                placeholder="Anotações adicionais sobre o histórico escolar do estudante ou documentos pendentes..."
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
