import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Save,
  Award,
  X,
  UserCheck,
  Building2,
  FileCheck2,
  CheckCircle2,
  FileText
} from 'lucide-react';
import { Student, FormMode, School } from '../../types/student';
import { Step1Identification } from './Step1Identification';
import { Step2FamilyGroup } from './Step2FamilyGroup';
import { Step3DocsAddress } from './Step3DocsAddress';
import { Step4SpecialNeeds } from './Step4SpecialNeeds';
import { Step5Enrollment } from './Step5Enrollment';
import { formatDateToDisplay } from '../../utils/codeAndDateUtils';

interface FormContainerProps {
  mode: FormMode;
  initialStudent?: Student;
  allStudents?: Student[];
  activeSchool: School;
  onClose: () => void;
  onSaveStudent: (student: Student, mode: FormMode) => void;
  onShowToast: (message: string, type?: 'success' | 'info' | 'warning') => void;
}

const STEP_TITLES = [
  'Identificação do Estudante',
  'Grupo Familiar',
  'Documentos e Endereço',
  'Necessidades Especiais',
  'Matrícula',
];

interface ErrorBoundaryState {
  hasError: boolean;
  error?: Error;
}

class StepErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('Erro ao renderizar etapa do formulário:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="bg-rose-50 border border-rose-300 p-6 rounded-2xl text-rose-900 space-y-3 shadow-xs">
          <h3 className="font-extrabold text-sm text-rose-950 flex items-center space-x-2">
            <span>Atenção: Não foi possível exibir todos os campos desta etapa.</span>
          </h3>
          <p className="text-xs text-rose-800">
            {this.state.error?.message || 'Ocorreu um erro interno de interface nesta etapa.'}
          </p>
          <button
            onClick={() => this.setState({ hasError: false })}
            className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-2xs transition-colors"
          >
            Recarregar Etapa
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

export const FormContainer: React.FC<FormContainerProps> = ({
  mode,
  initialStudent,
  allStudents = [],
  activeSchool,
  onClose,
  onSaveStudent,
  onShowToast,
}) => {
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [showAverbarModal, setShowAverbarModal] = useState<boolean>(false);

  // Default blank student constructor with guaranteed non-null sub-objects
  const createDefaultStudent = (): Student => {
    const newSimadeCode = `SIM-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
    return {
      id: `std-${Date.now()}`,
      codigoSimade: newSimadeCode,
      codigoInep: '',
      nomeCompleto: '',
      nomeSocial: '',
      dataNascimento: '',
      sexo: 'Masculino',
      corRaca: 'Parda',
      nacionalidade: 'Brasileira',
      ufNascimento: 'MG',
      municipioNascimento: activeSchool.city || 'Belo Horizonte',
      situacaoCadastral: 'Ativo',
      recebeBeneficiosProgramasSociais: false,
      escolaAtualId: activeSchool.id,
      arquivoPermanente: false,
      averbadoNome: false,
      filiacao: [
        {
          nome: '',
          tipo: 'Mãe',
          cpf: '',
          telefone: '',
          resideComAluno: true,
        },
        {
          nome: '',
          tipo: 'Pai',
          cpf: '',
          telefone: '',
          resideComAluno: false,
        },
      ],
      documentos: {
        certidaoTipo: 'Nova',
        certidaoMatricula: '',
        cpf: '',
        rgNumero: '',
        rgOrgaoEmissor: 'PCMG',
        rgUfEmissao: 'MG',
        cartaoSus: '',
      },
      endereco: {
        cep: '',
        logradouro: '',
        numero: '',
        bairro: '',
        municipio: activeSchool.city || 'Belo Horizonte',
        uf: activeSchool.uf || 'MG',
        zona: 'Urbana',
        atendimentoHospitalarDomiciliar: 'Não recebe',
        transporteEscolar: 'Não utiliza',
        poderPublicoTransporte: 'Municipal',
        veiculosTransporteRodoviario: [],
        veiculosTransporteAquaviario: [],
        opcaoTransporte: 'Não informado',
      },
      necessidadesEspeciais: {
        possuiNecessidades: false,
        necessidadeEspecialOpcao: '',
        transtornoEspectroAutista: '',
        altasHabilidadesSuperdotacao: '',
        outrosNecessidades: '',
        observacoes: '',
        deficiencias: [],
        recursosAcessibilidade: [],
        possuiLaudoMedico: false,
        exclusivoSalaRecursos: false,
        exclusivoCertificacao: false,
      },
      matricula: {
        anoLetivo: '2026',
        etapaModalidade: 'Ensino Fundamental I',
        anoSeriePretendida: '1º Ano',
        turnoPreferencial: 'Matutino',
        situacaoMatricula: 'Ativa',
        escolaOrigem: mode === 'ASSOCIAR' ? initialStudent?.escolaAtualId || '' : '',
      },
      dataCriacao: new Date().toISOString().split('T')[0],
      ultimaAtualizacao: new Date().toISOString().split('T')[0],
    };
  };

  const normalizeStudent = (raw: Partial<Student> | null | undefined): Student => {
    const defaults = createDefaultStudent();
    if (!raw) return defaults;

    return {
      ...defaults,
      ...raw,
      dataNascimento: formatDateToDisplay(raw.dataNascimento || defaults.dataNascimento),
      dataEntradaPais: raw.dataEntradaPais ? formatDateToDisplay(raw.dataEntradaPais) : raw.dataEntradaPais,
      filiacao: Array.isArray(raw.filiacao) && raw.filiacao.length >= 2
        ? raw.filiacao
        : [
            raw.filiacao?.[0] || defaults.filiacao![0],
            raw.filiacao?.[1] || defaults.filiacao![1],
          ],
      documentos: {
        ...defaults.documentos,
        ...(raw.documentos || {}),
      },
      endereco: {
        ...defaults.endereco,
        ...(raw.endereco || {}),
      },
      necessidadesEspeciais: {
        ...defaults.necessidadesEspeciais,
        ...(raw.necessidadesEspeciais || {}),
      },
      matricula: {
        ...defaults.matricula,
        ...(raw.matricula || {}),
      },
    };
  };

  // Initialize Form State safely with normalization
  const [formData, setFormData] = useState<Student>(() => {
    try {
      const savedDraft = localStorage.getItem('sipro_draft_student_form');
      if (savedDraft) {
        const parsed = JSON.parse(savedDraft);
        if (!initialStudent || parsed.id === initialStudent.id) {
          return normalizeStudent(parsed);
        }
      }
    } catch (e) {
      console.warn('Erro ao carregar rascunho:', e);
    }

    if (initialStudent) {
      return normalizeStudent({
        ...initialStudent,
        // In ASSOCIAR mode, update target school to active school
        escolaAtualId: mode === 'ASSOCIAR' ? activeSchool.id : initialStudent.escolaAtualId,
      });
    }

    return createDefaultStudent();
  });

  // Auto-save draft locally while editing
  React.useEffect(() => {
    if (formData && (formData.nomeCompleto.trim() || formData.codigoSimade)) {
      try {
        localStorage.setItem('sipro_draft_student_form', JSON.stringify(formData));
      } catch (e) {
        console.warn('Erro ao salvar rascunho:', e);
      }
    }
  }, [formData]);

  const handleUpdateFormData = (updatedFields: Partial<Student>) => {
    setFormData((prev) => ({ ...prev, ...updatedFields }));
  };

  const getHeaderTitle = () => {
    switch (mode) {
      case 'INCLUIR':
        return 'Incluir Novo Estudante';
      case 'ASSOCIAR':
        return 'Associar Estudante à Unidade Escolar';
      case 'EDITAR':
        return 'Alterar Cadastro do Estudante';
      case 'VISUALIZAR':
        return 'Visualizar Ficha do Estudante (Somente Leitura)';
      default:
        return 'Formulário do Estudante';
    }
  };

  const faltandoAluno = [
    ...(!formData.nomeCompleto.trim() ? ['nome completo'] : []),
    ...(!formData.dataNascimento ? ['data de nascimento'] : []),
  ];
  const handleSave = () => {
    // Validation
    if (!formData.nomeCompleto.trim()) {
      onShowToast('Por favor, informe o Nome Completo do Estudante na Etapa 1.', 'warning');
      setCurrentStep(1);
      return;
    }
    if (!formData.dataNascimento) {
      onShowToast('Por favor, informe a Data de Nascimento na Etapa 1.', 'warning');
      setCurrentStep(1);
      return;
    }

    // Clear local storage draft upon saving
    try {
      localStorage.removeItem('sipro_draft_student_form');
    } catch (e) {
      console.warn('Erro ao limpar rascunho:', e);
    }

    onSaveStudent(formData, mode);
  };

  const handleConfirmAverbar = () => {
    handleUpdateFormData({ averbadoNome: true });
    setShowAverbarModal(false);
    onShowToast('Nome averbado e vida escolar vinculada com sucesso ao histórico do estudante.', 'success');
  };

  return (
    <div className="space-y-6 pb-24">
      
      {/* Header Container */}
      <div className="bg-sky-100 text-sky-950 p-5 rounded-2xl shadow-xs border border-sky-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 text-sky-800 text-xs font-extrabold uppercase tracking-wider mb-1">
            <Building2 className="h-4 w-4 text-sky-700" />
            <span>Escola Ativa: {activeSchool.name}</span>
          </div>
          <h1 className="text-xl font-black tracking-tight text-sky-950 flex items-center space-x-2">
            <span>{getHeaderTitle()}</span>
            {formData.codigoSimade && (
              <span className="text-xs bg-white text-sky-900 font-mono font-bold px-2.5 py-1 rounded-lg border border-sky-300 shadow-2xs">
                {formData.codigoSimade}
              </span>
            )}
          </h1>
        </div>

        {/* Action Header Controls */}
        <div className="flex flex-wrap items-center gap-3">
          
          {/* Top Button ONLY in ASSOCIAR mode: Averbar Nome / Vincular Vida Escolar */}
          {mode === 'ASSOCIAR' && (
            <button
              onClick={() => setShowAverbarModal(true)}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                formData.averbadoNome
                  ? 'bg-emerald-700 text-white border border-emerald-800 shadow-2xs'
                  : 'bg-sky-600 hover:bg-sky-700 text-white shadow-2xs'
              }`}
            >
              <Award className="h-4 w-4" />
              <span>
                {formData.averbadoNome
                  ? 'Nome Averbado & Vida Vinculada'
                  : 'Averbar Nome do Estudante / Vincular Vida Escolar'}
              </span>
            </button>
          )}

          {/* Toggle Arquivo Permanente (Aparece em Associar/Editar/Visualizar) */}
          {mode !== 'INCLUIR' && (
            <div className="flex items-center space-x-2 bg-white border border-sky-300 px-3 py-1.5 rounded-xl text-xs shadow-2xs">
              <span className="text-sky-900 font-bold">Arquivo Permanente:</span>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  disabled={mode === 'VISUALIZAR'}
                  checked={formData.arquivoPermanente}
                  onChange={(e) => handleUpdateFormData({ arquivoPermanente: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-sky-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-sky-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-sky-600"></div>
              </label>
            </div>
          )}

          {/* Close / Return Button */}
          <button
            onClick={onClose}
            className="p-1.5 bg-white hover:bg-sky-200/80 text-sky-800 hover:text-sky-950 rounded-xl transition-colors border border-sky-300 shadow-2xs"
            title="Fechar e voltar para a pesquisa"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Steps Visual Indicator Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
        <div className="grid grid-cols-5 gap-2 relative">
          
          {STEP_TITLES.map((title, idx) => {
            const stepNum = idx + 1;
            const isActive = currentStep === stepNum;
            const isCompleted = currentStep > stepNum;

            return (
              <button
                key={stepNum}
                onClick={() => setCurrentStep(stepNum)}
                className={`flex flex-col items-center text-center group cursor-pointer transition-all ${
                  isActive ? 'scale-105' : ''
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs transition-all shadow-xs ${
                    isActive
                      ? 'bg-blue-600 text-white ring-4 ring-blue-100'
                      : isCompleted
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-500 border border-slate-300'
                  }`}
                >
                  {isCompleted ? <CheckCircle2 className="h-4 w-4" /> : stepNum}
                </div>
                <span
                  className={`text-[11px] font-bold mt-1.5 truncate max-w-full ${
                    isActive ? 'text-blue-700' : isCompleted ? 'text-slate-800' : 'text-slate-400'
                  }`}
                >
                  {title}
                </span>
              </button>
            );
          })}

        </div>
      </div>

      {/* Current Step Component */}
      <div className="transition-all">
        <StepErrorBoundary key={currentStep}>
          {currentStep === 1 && (
            <Step1Identification
              formData={formData}
              onChange={handleUpdateFormData}
              mode={mode}
            />
          )}
          {currentStep === 2 && (
            <Step2FamilyGroup
              formData={formData}
              onChange={handleUpdateFormData}
              mode={mode}
              allStudents={allStudents}
            />
          )}
          {currentStep === 3 && (
            <Step3DocsAddress
              formData={formData}
              onChange={handleUpdateFormData}
              mode={mode}
            />
          )}
          {currentStep === 4 && (
            <Step4SpecialNeeds
              formData={formData}
              onChange={handleUpdateFormData}
              mode={mode}
            />
          )}
          {currentStep === 5 && (
            <Step5Enrollment
              formData={formData}
              onChange={handleUpdateFormData}
              mode={mode}
              activeSchool={activeSchool}
            />
          )}
        </StepErrorBoundary>
      </div>

      {/* Fixed Sticky Navigation & Save Bar */}
      <div className="fixed bottom-0 left-0 right-0 bg-slate-900 border-t border-slate-800 p-3 z-40 shadow-2xl">
        <div className="max-w-7xl mx-auto flex items-center justify-between px-4">
          
          {/* Back Button */}
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-slate-300 hover:text-white font-semibold flex items-center space-x-1"
          >
            <X className="h-4 w-4" />
            <span className="hidden sm:inline">Cancelar / Sair</span>
          </button>

          {/* Central Arrow Navigation */}
          <div className="flex items-center space-x-3 bg-slate-800 border border-slate-700 px-3 py-1.5 rounded-xl">
            <button
              onClick={() => setCurrentStep((prev) => Math.max(prev - 1, 1))}
              disabled={currentStep === 1}
              className="p-1.5 text-slate-300 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed hover:bg-slate-700 rounded-lg transition-colors"
              title="Etapa Anterior"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>

            <span className="text-xs font-bold text-slate-100">
              Etapa {currentStep} de 5: <span className="text-blue-400">{STEP_TITLES[currentStep - 1]}</span>
            </span>

            <button
              onClick={() => setCurrentStep((prev) => Math.min(prev + 1, 5))}
              disabled={currentStep === 5}
              className="p-1.5 text-slate-300 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed hover:bg-slate-700 rounded-lg transition-colors"
              title="Próxima Etapa"
            >
              <ArrowRight className="h-5 w-5" />
            </button>
          </div>

          {/* Floating Save Button with Floppy Disk Icon 💾 */}
          {mode !== 'VISUALIZAR' ? (
            <button
              onClick={handleSave}
              disabled={faltandoAluno.length > 0}
              id="btn-salvar-estudante"
              className="flex items-center space-x-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-5 py-2.5 rounded-xl shadow-lg shadow-emerald-900/40 transition-all transform hover:scale-105 cursor-pointer ring-2 ring-emerald-400/30 disabled:cursor-not-allowed disabled:bg-slate-600 disabled:opacity-60 disabled:hover:scale-100"
              title={faltandoAluno.length > 0 ? `Falta: ${faltandoAluno.join(' · ')}` : 'Salvar alterações do estudante no SIREDE'}
            >
              <Save className="h-4 w-4" />
              <span>{faltandoAluno.length > 0 ? `Falta: ${faltandoAluno.join(' · ')}` : 'Salvar Estudante'}</span>
            </button>
          ) : (
            <button
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 text-slate-200 text-xs font-bold rounded-lg"
            >
              Fechar Visualização
            </button>
          )}

        </div>
      </div>

      {/* Modal: Averbar Nome / Vincular Vida Escolar */}
      {showAverbarModal && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center space-x-3 text-blue-900">
              <div className="p-3 bg-blue-100 rounded-full text-blue-600">
                <Award className="h-6 w-6" />
              </div>
              <div>
                <h3 className="font-bold text-base">Averbar Nome do Estudante / Vincular Vida Escolar</h3>
                <p className="text-xs text-slate-500">Módulo de Registros Acadêmicos SIREDE</p>
              </div>
            </div>

            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs space-y-2 text-slate-700">
              <p className="font-semibold text-slate-800">Esta ação realiza a homologação formal dos dados:</p>
              <ul className="list-disc pl-4 space-y-1 text-slate-600">
                <li>Validação do nome civil averbado com documentos de cartório.</li>
                <li>Vincular histórico escolar prévio ao boletim unificado da rede.</li>
                <li>Habilitar emissão de Certificado de Transferência/Conclusão.</li>
              </ul>
            </div>

            <div className="flex justify-end space-x-2 pt-2">
              <button
                onClick={() => setShowAverbarModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmAverbar}
                className="px-4 py-2 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white rounded-lg flex items-center space-x-1.5"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>Confirmar Averbação</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
