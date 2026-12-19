import React from 'react';
import { GraduationCap, AlertCircle, CheckCircle } from 'lucide-react';
import { Student, FormMode, School } from '../../types/student';

interface Step5Props {
  formData: Student;
  onChange: (updated: Partial<Student>) => void;
  mode: FormMode;
  activeSchool: School;
}

export const Step5Enrollment: React.FC<Step5Props> = ({
  formData,
  onChange,
  mode,
  activeSchool,
}) => {
  const isReadOnly = mode === 'VISUALIZAR';
  const mat = formData.matricula || {
    anoLetivo: '2026',
    etapaModalidade: 'Ensino Fundamental I',
    anoSeriePretendida: '1º Ano',
    turnoPreferencial: 'Matutino',
    situacaoMatricula: 'Ativa',
    escolaOrigem: '',
  };
  const isExclusivoEspecial = Boolean(
    formData.necessidadesEspeciais?.exclusivoSalaRecursos || formData.necessidadesEspeciais?.exclusivoCertificacao
  );

  const updateMat = (fields: Partial<typeof mat>) => {
    onChange({ matricula: { ...mat, ...fields } });
  };

  return (
    <div className="space-y-6">
      
      {/* Exclusivity Notice if applicable */}
      {isExclusivoEspecial ? (
        <div className="bg-purple-50 p-5 rounded-xl border border-purple-200 shadow-2xs space-y-3">
          <div className="flex items-center space-x-2 text-purple-900 font-bold text-sm">
            <CheckCircle className="h-5 w-5 text-purple-600" />
            <span>Associação Direta Sem Matrícula em Turma Regular</span>
          </div>
          <p className="text-xs text-purple-800 leading-relaxed">
            Este aluno está registrado como <strong>Exclusivo de Sala de Recursos (AEE)</strong> ou <strong>Exclusivo de Certificação</strong>.
            Sua ficha será salva e associada diretamente à escola <strong>{activeSchool.name}</strong> para acompanhamento pedagógico e emissão de declarações de atendimento especializado, dispensando enturmação em turmas de ensino regular.
          </p>
        </div>
      ) : null}

      {/* Main Enrollment Fields */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
        <h3 className="text-xs font-bold text-blue-900 uppercase tracking-wider border-b border-slate-100 pb-2 flex items-center space-x-2">
          <GraduationCap className="h-4 w-4 text-blue-600" />
          <span>Vínculo e Intenção de Matrícula - Ano Letivo 2026</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          
          {/* Ano Letivo */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Ano Letivo <span className="text-rose-500">*</span>
            </label>
            <select
              disabled={isReadOnly || isExclusivoEspecial}
              value={mat.anoLetivo || '2026'}
              onChange={(e) => updateMat({ anoLetivo: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-slate-100 text-slate-800 font-bold"
            >
              <option value="2026">2026 (Atual)</option>
              <option value="2025">2025</option>
            </select>
          </div>

          {/* Etapa / Modalidade de Ensino */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Etapa / Modalidade de Ensino <span className="text-rose-500">*</span>
            </label>
            <select
              disabled={isReadOnly || isExclusivoEspecial}
              value={mat.etapaModalidade || 'Ensino Fundamental I'}
              onChange={(e) => updateMat({ etapaModalidade: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-slate-100 text-slate-800 font-medium"
            >
              <option value="Educação Infantil">Educação Infantil</option>
              <option value="Ensino Fundamental I">Ensino Fundamental I (1º ao 5º ano)</option>
              <option value="Ensino Fundamental II">Ensino Fundamental II (6º ao 9º ano)</option>
              <option value="Ensino Médio">Ensino Médio</option>
              <option value="EJA">Educação de Jovens e Adultos (EJA)</option>
            </select>
          </div>

          {/* Ano / Série Pretendida */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Ano / Série Pretendida <span className="text-rose-500">*</span>
            </label>
            <select
              disabled={isReadOnly || isExclusivoEspecial}
              value={mat.anoSeriePretendida || '1º Ano'}
              onChange={(e) => updateMat({ anoSeriePretendida: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-slate-100 text-slate-800 font-medium"
            >
              <option value="1º Ano">1º Ano</option>
              <option value="2º Ano">2º Ano</option>
              <option value="3º Ano">3º Ano</option>
              <option value="4º Ano">4º Ano</option>
              <option value="5º Ano">5º Ano</option>
              <option value="6º Ano">6º Ano</option>
              <option value="7º Ano">7º Ano</option>
              <option value="8º Ano">8º Ano</option>
              <option value="9º Ano">9º Ano</option>
            </select>
          </div>

          {/* Turno Preferencial */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Turno Preferencial <span className="text-rose-500">*</span>
            </label>
            <select
              disabled={isReadOnly || isExclusivoEspecial}
              value={mat.turnoPreferencial || 'Matutino'}
              onChange={(e) => updateMat({ turnoPreferencial: e.target.value as any })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-slate-100 text-slate-800 font-medium"
            >
              <option value="Matutino">Matutino (Manhã)</option>
              <option value="Vespertino">Vespertino (Tarde)</option>
              <option value="Noturno">Noturno (Noite)</option>
              <option value="Integral">Integral</option>
            </select>
          </div>

          {/* Situação da Matrícula */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Status da Matrícula
            </label>
            <select
              disabled={isReadOnly || isExclusivoEspecial}
              value={mat.situacaoMatricula || 'Ativa'}
              onChange={(e) => updateMat({ situacaoMatricula: e.target.value as any })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white disabled:bg-slate-100 text-slate-800 font-bold"
            >
              <option value="Pendente">Pendente de Confirmação</option>
              <option value="Ativa">Ativa / Confirmada</option>
              <option value="Concluída">Concluída</option>
              <option value="Cancelada">Cancelada</option>
            </select>
          </div>

        </div>
      </div>

      {/* Section 2: Origem Escolar */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
        <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider border-b border-slate-100 pb-2">
          Histórico e Escola de Origem
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Escola de Origem (Anterior)
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={mat.escolaOrigem || ''}
              onChange={(e) => updateMat({ escolaOrigem: e.target.value })}
              placeholder="Nome da última escola cursada"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 text-slate-800"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Dependência Administrativa de Origem
            </label>
            <select
              disabled={isReadOnly}
              value={mat.dependenciaOrigem || 'Municipal'}
              onChange={(e) => updateMat({ dependenciaOrigem: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 text-slate-800 font-medium"
            >
              <option value="Municipal">Municipal</option>
              <option value="Estadual">Estadual</option>
              <option value="Federal">Federal</option>
              <option value="Privada">Privada / Particular</option>
            </select>
          </div>

        </div>
      </div>

      {/* Summary Box */}
      <div className="bg-blue-50 p-4 rounded-xl border border-blue-200 text-xs text-blue-900 flex items-start space-x-3">
        <AlertCircle className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" />
        <div>
          <span className="font-bold block">Confirmação de Dados para Cadastro / Associação:</span>
          Ao clicar no botão <strong>"Salvar"</strong> (ícone de disquete no rodapé), os dados serão consolidados no banco de dados do SIREDE+. Caso o aluno venha de outra escola, o vínculo de transferência será computado automaticamente.
        </div>
      </div>

    </div>
  );
};
