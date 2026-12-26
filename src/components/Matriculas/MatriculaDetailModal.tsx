import React from 'react';
import {
  X,
  User,
  GraduationCap,
  Calendar,
  FileText,
  Building,
  MapPin,
  Phone,
  ShieldCheck,
  Printer,
  Edit2
} from 'lucide-react';
import { Matricula } from '../../types/matricula';
import { Student } from '../../types/student';
import { formatDateToDisplay, resolveTurmaName } from '../../utils/codeAndDateUtils';

interface MatriculaDetailModalProps {
  matricula: Matricula;
  student?: Student;
  onClose: () => void;
  onEdit?: (matricula: Matricula) => void;
  onPrint?: (matricula: Matricula) => void;
}

export const MatriculaDetailModal: React.FC<MatriculaDetailModalProps> = ({
  matricula,
  student,
  onClose,
  onEdit,
  onPrint,
}) => {
  // Extract student attributes
  const nomeAluno = student?.nomeCompleto || matricula.alunoNome || 'Não informado';
  const dataNascRaw = student?.dataNascimento || matricula.alunoDataNascimento || '';
  const dataNasc = dataNascRaw ? formatDateToDisplay(dataNascRaw) : 'Não informada';
  const cpf = student?.documentos?.cpf || matricula.alunoCpf || 'Não informado';
  const inep = student?.codigoInep || matricula.alunoInep || 'Não informado';
  const simade = student?.codigoSimade || 'Não informado';
  
  const mae = student?.filiacao?.[0]?.nome || matricula.alunoFiliacao1 || matricula.alunoFiliacaoMae || 'Não informada';
  const pai = student?.filiacao?.[1]?.nome || matricula.alunoFiliacao2 || matricula.alunoFiliacaoPai || 'Não informado';
  
  const maeTel = student?.filiacao?.find((f) => f.tipo === 'Mãe')?.telefone || matricula.alunoTelefone || 'Não informado';
  
  const enderecoFormatado = student?.endereco?.logradouro
    ? `${student.endereco.logradouro}, ${student.endereco.numero} ${student.endereco.complemento || ''} - Bairro ${student.endereco.bairro}, ${student.endereco.municipio}/${student.endereco.uf}`
    : matricula.alunoEndereco || 'Endereço não cadastrado';

  const doc = student?.documentos?.rgNumero
    ? `RG ${student.documentos.rgNumero} (${student.documentos.rgOrgaoEmissor || 'SSP'}/${student.documentos.rgUfEmissao || 'MG'})`
    : student?.documentos?.certidaoMatricula
    ? `Certidão: ${student.documentos.certidaoMatricula}`
    : matricula.alunoRgDocumento || 'Sem documento registrado';

  return (
    <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto animate-fade-in">
      <div className="bg-white rounded-3xl max-w-3xl w-full shadow-2xl border border-slate-200 overflow-hidden my-8">
        
        {/* Header */}
        <div className="bg-gradient-to-r from-sky-900 to-indigo-900 text-white p-6 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="p-3 bg-white/10 rounded-2xl backdrop-blur-md border border-white/20">
              <GraduationCap className="w-6 h-6 text-sky-300" />
            </div>
            <div>
              <span className="text-[10px] font-black uppercase tracking-wider text-sky-300 bg-sky-950/60 px-2.5 py-0.5 rounded-full border border-sky-700">
                Ficha Individual de Matrícula
              </span>
              <h2 className="text-xl font-extrabold text-white mt-1">
                {nomeAluno}
              </h2>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-sky-200 hover:text-white hover:bg-white/10 rounded-xl transition-all cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 sm:p-8 space-y-6 max-h-[75vh] overflow-y-auto">
          
          {/* Status Badge & Key Identifiers */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
            <div className="flex items-center space-x-2">
              <span className="text-xs font-extrabold text-slate-500 uppercase">Situação Atual:</span>
              <span className={`px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider ${
                matricula.situacao === 'Ativa'
                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                  : matricula.situacao === 'Pendente'
                  ? 'bg-amber-100 text-amber-800 border border-amber-300'
                  : 'bg-slate-200 text-slate-700'
              }`}>
                {matricula.situacao}
              </span>
            </div>

            <div className="flex items-center space-x-4 text-xs font-mono font-bold text-slate-700">
              <span>INEP: <strong className="text-slate-900">{inep}</strong></span>
              <span>Matrícula: <strong className="text-slate-900">{simade}</strong></span>
              <span>Ano Letivo: <strong className="text-sky-700">{matricula.anoLetivo}</strong></span>
            </div>
          </div>

          {/* DADOS DO ALUNO */}
          <div className="space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-sky-900 flex items-center space-x-2 border-b border-sky-100 pb-2">
              <User className="w-4 h-4 text-sky-600" />
              <span>DADOS CADASTRAIS DO ALUNO</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase block">Nome Completo</span>
                <span className="font-extrabold text-slate-800">{nomeAluno}</span>
              </div>

              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase block">Data de Nascimento</span>
                <span className="font-bold text-slate-800">{dataNasc}</span>
              </div>

              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase block">CPF</span>
                <span className="font-bold text-slate-800 font-mono">{cpf}</span>
              </div>

              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase block">Documento de Identificação</span>
                <span className="font-bold text-slate-800">{doc}</span>
              </div>

              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase block">Filiação 1</span>
                <span className="font-bold text-slate-800">{mae}</span>
              </div>

              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase block">Filiação 2</span>
                <span className="font-bold text-slate-800">{pai}</span>
              </div>

              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80 sm:col-span-2">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase block">Endereço Residencial</span>
                <span className="font-medium text-slate-800 flex items-center space-x-1 mt-0.5">
                  <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0 inline" />
                  <span>{enderecoFormatado}</span>
                </span>
              </div>

              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase block">Contato do Responsável</span>
                <span className="font-bold text-slate-800 flex items-center space-x-1 mt-0.5">
                  <Phone className="w-3.5 h-3.5 text-emerald-600 shrink-0 inline" />
                  <span>{maeTel}</span>
                </span>
              </div>

            </div>
          </div>


          {/* DADOS DA MATRÍCULA */}
          <div className="space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-sky-900 flex items-center space-x-2 border-b border-sky-100 pb-2">
              <GraduationCap className="w-4 h-4 text-sky-600" />
              <span>DADOS TÉCNICOS DA MATRÍCULA</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">

              <div className="bg-sky-50/60 p-3 rounded-xl border border-sky-200">
                <span className="text-[10px] font-extrabold text-sky-800 uppercase block">Ano Letivo</span>
                <span className="font-black text-sky-950 text-sm">{matricula.anoLetivo}</span>
              </div>

              <div className="bg-sky-50/60 p-3 rounded-xl border border-sky-200">
                <span className="text-[10px] font-extrabold text-sky-800 uppercase block">Etapa / Série</span>
                <span className="font-extrabold text-sky-950">{matricula.serie}</span>
              </div>

              <div className="bg-sky-50/60 p-3 rounded-xl border border-sky-200">
                <span className="text-[10px] font-extrabold text-sky-800 uppercase block">Turma (enturmação)</span>
                <span className="font-extrabold text-sky-950">{resolveTurmaName(matricula.turmaNome, matricula.turmaId) || 'Aguardando Enturmação'}</span>
              </div>

              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase block">Data da Matrícula</span>
                <span className="font-bold text-slate-800 flex items-center space-x-1 mt-0.5">
                  <Calendar className="w-3.5 h-3.5 text-sky-600 inline" />
                  <span>{formatDateToDisplay(matricula.dataMatricula)}</span>
                </span>
              </div>

              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase block">Tipo de Matrícula</span>
                <span className="font-bold text-slate-800">{matricula.tipoMatricula}</span>
              </div>

              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase block">Escola de Origem</span>
                <span className="font-bold text-slate-800 flex items-center space-x-1 mt-0.5">
                  <Building className="w-3.5 h-3.5 text-slate-500 inline" />
                  <span>{matricula.escolaOrigem || 'Não informada'}</span>
                </span>
              </div>

              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 sm:col-span-3">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase block mb-1">Observações da Vida Escolar</span>
                <p className="font-medium text-slate-700 italic bg-white p-2.5 rounded-lg border border-slate-200">
                  {matricula.observacoes || 'Nenhuma observação registrada para esta matrícula.'}
                </p>
              </div>

            </div>
          </div>

        </div>

        {/* Modal Footer Actions */}
        <div className="p-4 sm:p-6 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="text-[11px] text-slate-500 font-mono">
            ID Matrícula: <span className="font-bold text-slate-700">{matricula.alunoSimade && !matricula.alunoSimade.startsWith('{') ? matricula.alunoSimade : 'Não informado'}</span>
          </div>

          <div className="flex items-center space-x-2">
            {onPrint && (
              <button
                onClick={() => onPrint(matricula)}
                className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs rounded-xl border border-slate-300 shadow-xs transition-all flex items-center space-x-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4 text-slate-600" />
                <span>Imprimir Comprovante</span>
              </button>
            )}

            {onEdit && (
              <button
                onClick={() => onEdit(matricula)}
                className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center space-x-1.5 cursor-pointer"
              >
                <Edit2 className="w-4 h-4" />
                <span>Editar Matrícula</span>
              </button>
            )}

            <button
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs rounded-xl transition-all cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
