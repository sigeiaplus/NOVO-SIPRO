import React from 'react';
import { HeartPulse, AlertTriangle, CheckSquare, FileText, Sparkles } from 'lucide-react';
import { Student, FormMode, NecessidadesEspeciais } from '../../types/student';
import { DEFICIENCIAS_OPCOES, RECURSOS_AEE_OPCOES } from '../../data/mockData';

interface Step4Props {
  formData: Student;
  onChange: (updated: Partial<Student>) => void;
  mode: FormMode;
}

export const Step4SpecialNeeds: React.FC<Step4Props> = ({
  formData,
  onChange,
  mode,
}) => {
  const isReadOnly = mode === 'VISUALIZAR';

  // Safe fallback normalization to prevent any runtime undefined errors
  const rawNe = (formData.necessidadesEspeciais || {}) as Partial<NecessidadesEspeciais>;
  const ne: NecessidadesEspeciais = {
    possuiNecessidades: rawNe.possuiNecessidades ?? false,
    necessidadeEspecialOpcao: rawNe.necessidadeEspecialOpcao || '',
    transtornoEspectroAutista: rawNe.transtornoEspectroAutista || '',
    altasHabilidadesSuperdotacao: rawNe.altasHabilidadesSuperdotacao || '',
    outrosNecessidades: rawNe.outrosNecessidades || '',
    observacoes: rawNe.observacoes || '',
    deficiencias: Array.isArray(rawNe.deficiencias) ? rawNe.deficiencias : [],
    recursosAcessibilidade: Array.isArray(rawNe.recursosAcessibilidade) ? rawNe.recursosAcessibilidade : [],
    possuiLaudoMedico: rawNe.possuiLaudoMedico ?? false,
    cidMedico: rawNe.cidMedico || '',
    nomeMedicoCrm: rawNe.nomeMedicoCrm || '',
    observacoesAee: rawNe.observacoesAee || '',
    exclusivoSalaRecursos: rawNe.exclusivoSalaRecursos ?? false,
    exclusivoCertificacao: rawNe.exclusivoCertificacao ?? false,
  };

  const updateNe = (fields: Partial<NecessidadesEspeciais>) => {
    const updated = { ...ne, ...fields };
    const hasAny = Boolean(
      (updated.necessidadeEspecialOpcao && updated.necessidadeEspecialOpcao !== 'Não possui') ||
      (updated.transtornoEspectroAutista && updated.transtornoEspectroAutista !== 'Não possui') ||
      (updated.altasHabilidadesSuperdotacao && updated.altasHabilidadesSuperdotacao !== 'Não possui') ||
      (updated.outrosNecessidades && updated.outrosNecessidades !== 'Não possui') ||
      updated.deficiencias.length > 0 ||
      updated.exclusivoSalaRecursos ||
      updated.exclusivoCertificacao
    );
    updated.possuiNecessidades = hasAny;
    onChange({ necessidadesEspeciais: updated });
  };

  const toggleDeficiencia = (def: string) => {
    if (isReadOnly) return;
    const exists = ne.deficiencias.includes(def);
    const updated = exists
      ? ne.deficiencias.filter((item) => item !== def)
      : [...ne.deficiencias, def];
    updateNe({ deficiencias: updated });
  };

  const toggleRecurso = (rec: string) => {
    if (isReadOnly) return;
    const exists = ne.recursosAcessibilidade.includes(rec);
    const updated = exists
      ? ne.recursosAcessibilidade.filter((item) => item !== rec)
      : [...ne.recursosAcessibilidade, rec];
    updateNe({ recursosAcessibilidade: updated });
  };

  const isExclusivoModalidadeEspecial = ne.exclusivoSalaRecursos || ne.exclusivoCertificacao;

  return (
    <div className="space-y-6">
      
      {/* SIMADE Official Section (Matching User's Uploaded Screenshot) */}
      <div className="bg-white p-5 rounded-2xl border border-sky-200 shadow-xs space-y-5">
        <div className="border-b border-sky-100 pb-2 flex items-center justify-between">
          <h3 className="text-xs font-black text-sky-950 uppercase tracking-wider flex items-center space-x-2">
            <Sparkles className="h-4 w-4 text-sky-600" />
            <span>Necessidades Especiais do Aluno (SIMADE)</span>
          </h3>
          <span className="text-[10px] text-slate-500 font-medium hidden sm:inline">
            Caso o aluno não possua necessidades especiais, basta deixar os campos em branco.
          </span>
        </div>

        {/* Form Fields matching the exact layout in screenshot */}
        <div className="space-y-4">
          
          {/* Row 1: Necessidades Especiais */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Necessidades Especiais
            </label>
            <select
              disabled={isReadOnly}
              value={ne.necessidadeEspecialOpcao || ''}
              onChange={(e) => updateNe({ necessidadeEspecialOpcao: e.target.value })}
              className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl bg-white disabled:bg-slate-100 text-slate-800 font-medium focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
            >
              <option value="">-- Selecione --</option>
              <option value="Não possui">Não possui</option>
              <option value="Deficiência Auditiva">Deficiência Auditiva / Surdez</option>
              <option value="Deficiência Visual">Deficiência Visual / Cegueira / Baixa Visão</option>
              <option value="Deficiência Física">Deficiência Física / Motora</option>
              <option value="Deficiência Intelectual">Deficiência Intelectual</option>
              <option value="Deficiência Múltipla">Deficiência Múltipla</option>
              <option value="Surdocegueira">Surdocegueira</option>
              <option value="Outras Necessidades Especiais">Outras Necessidades Especiais</option>
            </select>
          </div>

          {/* Row 2: Transtorno de Espectro Autista & Altas Habilidades / Superdotação */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Transtorno de Espectro Autista
              </label>
              <select
                disabled={isReadOnly}
                value={ne.transtornoEspectroAutista || ''}
                onChange={(e) => updateNe({ transtornoEspectroAutista: e.target.value })}
                className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl bg-white disabled:bg-slate-100 text-slate-800 font-medium focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
              >
                <option value="">-- Selecione --</option>
                <option value="Não possui">Não possui</option>
                <option value="Autismo Infantil">Autismo Infantil</option>
                <option value="Síndrome de Asperger">Síndrome de Asperger</option>
                <option value="Síndrome de Rett">Síndrome de Rett</option>
                <option value="Transtorno Desintegrativo da Infância">Transtorno Desintegrativo da Infância</option>
                <option value="Transtorno do Espectro Autista (Geral)">Transtorno do Espectro Autista (Geral)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Altas Habilidades / Superdotação
              </label>
              <select
                disabled={isReadOnly}
                value={ne.altasHabilidadesSuperdotacao || ''}
                onChange={(e) => updateNe({ altasHabilidadesSuperdotacao: e.target.value })}
                className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl bg-white disabled:bg-slate-100 text-slate-800 font-medium focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
              >
                <option value="">-- Selecione --</option>
                <option value="Não possui">Não possui</option>
                <option value="Dominio Intelectual">Domínio Intelectual</option>
                <option value="Dominio Academico">Domínio Acadêmico</option>
                <option value="Criatividade e Liderança">Criatividade e Liderança</option>
                <option value="Artes e Psicomotricidade">Artes e Psicomotricidade</option>
                <option value="Outro Domínio de Superdotação">Outro Domínio de Superdotação</option>
              </select>
            </div>
          </div>

          {/* Row 3: Outros */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Outros
            </label>
            <select
              disabled={isReadOnly}
              value={ne.outrosNecessidades || ''}
              onChange={(e) => updateNe({ outrosNecessidades: e.target.value })}
              className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl bg-white disabled:bg-slate-100 text-slate-800 font-medium focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
            >
              <option value="">-- Selecione --</option>
              <option value="Não possui">Não possui</option>
              <option value="Transtorno de Oposição Desafiante (TOD)">Transtorno de Oposição Desafiante (TOD)</option>
              <option value="Transtorno do Déficit de Atenção com Hiperatividade (TDAH)">Transtorno do Déficit de Atenção com Hiperatividade (TDAH)</option>
              <option value="Dislexia / Distúrbios Específicos de Aprendizagem">Dislexia / Distúrbios Específicos de Aprendizagem</option>
              <option value="Outros Transtornos / Condições">Outros Transtornos / Condições</option>
            </select>
          </div>

          {/* Row 4: Observações */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Observações
            </label>
            <textarea
              rows={3}
              disabled={isReadOnly}
              value={ne.observacoes || ''}
              onChange={(e) => updateNe({ observacoes: e.target.value })}
              placeholder="Observações..."
              className="w-full p-3 text-xs border border-slate-300 rounded-xl bg-white disabled:bg-slate-100 text-slate-800 font-medium focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
            />
          </div>

        </div>
      </div>

      {/* Condição Exclusiva AEE */}
      <div className="bg-purple-50 p-5 rounded-2xl border border-purple-200 shadow-2xs space-y-4">
        <h3 className="text-xs font-black text-purple-900 uppercase tracking-wider border-b border-purple-200 pb-2 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <HeartPulse className="h-4 w-4 text-purple-600" />
            <span>Condição Exclusiva de Atendimento Especializado (AEE)</span>
          </div>
          <span className="text-[10px] bg-purple-200 text-purple-900 font-bold px-2 py-0.5 rounded">
            Regra Especial
          </span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white p-4 rounded-xl border border-purple-200 flex items-start justify-between">
            <div className="pr-3">
              <span className="text-xs font-bold text-slate-800 block">
                Aluno Exclusivo de Sala de Recursos (AEE)
              </span>
              <span className="text-[11px] text-slate-500 mt-0.5 block">
                O estudante frequenta apenas o atendimento educacional especializado no contraturno nesta escola.
              </span>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                disabled={isReadOnly}
                checked={ne.exclusivoSalaRecursos}
                onChange={(e) => updateNe({ exclusivoSalaRecursos: e.target.checked })}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-purple-600"></div>
            </label>
          </div>

          <div className="bg-white p-4 rounded-xl border border-purple-200 flex items-start justify-between">
            <div className="pr-3">
              <span className="text-xs font-bold text-slate-800 block">
                Aluno Exclusivo de Certificação
              </span>
              <span className="text-[11px] text-slate-500 mt-0.5 block">
                Vínculo exclusivo para realização de exames ou certificação oficial sem enturmação regular.
              </span>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                disabled={isReadOnly}
                checked={ne.exclusivoCertificacao}
                onChange={(e) => updateNe({ exclusivoCertificacao: e.target.checked })}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-purple-600"></div>
            </label>
          </div>
        </div>

        {isExclusivoModalidadeEspecial && (
          <div className="bg-amber-100 border-l-4 border-amber-500 p-3.5 rounded-r-lg text-amber-900 text-xs flex items-start space-x-3">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong className="font-bold block">Aviso Importante (SIREDE+):</strong>
              Alunos assinalados como <strong>Exclusivo de Sala de Recursos</strong> ou <strong>Exclusivo de Certificação</strong> serão associados/cadastrados na escola para acompanhamento e emissão de laudos, <strong>SEM necessidade de matrícula e enturmação em turmas do ensino regular</strong>.
            </div>
          </div>
        )}
      </div>

      {/* Recursos & Laudo Médico */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
        <h3 className="text-xs font-bold text-blue-900 uppercase tracking-wider border-b border-slate-100 pb-2 flex items-center space-x-2">
          <FileText className="h-4 w-4 text-blue-600" />
          <span>Detalhamento Técnico de Acessibilidade & Laudo Médico</span>
        </h3>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-2">
              Selecione as deficiências específicas ou diagnósticos adicionais:
            </label>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
              {DEFICIENCIAS_OPCOES.map((item) => {
                const isChecked = ne.deficiencias.includes(item);
                return (
                  <button
                    type="button"
                    key={item}
                    disabled={isReadOnly}
                    onClick={() => toggleDeficiencia(item)}
                    className={`flex items-center space-x-2 px-3 py-2 rounded-lg text-xs font-medium text-left transition-all border ${
                      isChecked
                        ? 'bg-purple-100 border-purple-400 text-purple-900 font-bold shadow-2xs'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <CheckSquare className={`h-4 w-4 shrink-0 ${isChecked ? 'text-purple-700' : 'text-slate-400'}`} />
                    <span>{item}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100">
            <label className="block text-xs font-bold text-slate-700 mb-2">
              Recursos Pedagógicos e de Acessibilidade Necessários:
            </label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {RECURSOS_AEE_OPCOES.map((rec) => {
                const isChecked = ne.recursosAcessibilidade.includes(rec);
                return (
                  <button
                    type="button"
                    key={rec}
                    disabled={isReadOnly}
                    onClick={() => toggleRecurso(rec)}
                    className={`flex items-center space-x-2 px-3 py-2 rounded-lg text-xs text-left transition-all border ${
                      isChecked
                        ? 'bg-blue-100 border-blue-400 text-blue-900 font-bold'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <CheckSquare className={`h-4 w-4 shrink-0 ${isChecked ? 'text-blue-700' : 'text-slate-400'}`} />
                    <span>{rec}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Possui Laudo Médico Anexado?
              </label>
              <select
                disabled={isReadOnly}
                value={ne.possuiLaudoMedico ? 'Sim' : 'Não'}
                onChange={(e) => updateNe({ possuiLaudoMedico: e.target.value === 'Sim' })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 text-slate-800 font-medium"
              >
                <option value="Sim">Sim</option>
                <option value="Não">Não</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Código CID-10 / CID-11
              </label>
              <input
                type="text"
                disabled={isReadOnly}
                value={ne.cidMedico || ''}
                onChange={(e) => updateNe({ cidMedico: e.target.value })}
                placeholder="Ex: F84.0, H54.1"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Médico Responsável / CRM
              </label>
              <input
                type="text"
                disabled={isReadOnly}
                value={ne.nomeMedicoCrm || ''}
                onChange={(e) => updateNe({ nomeMedicoCrm: e.target.value })}
                placeholder="Ex: Dr. Silva - CRM 12345"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
              />
            </div>
          </div>
        </div>
      </div>

    </div>
  );
};
