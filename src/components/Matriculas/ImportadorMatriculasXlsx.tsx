import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import {
  FileSpreadsheet,
  UploadCloud,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  UserCheck,
  UserPlus,
  ArrowRight,
  Download,
  RotateCcw,
  Sparkles,
  Building
} from 'lucide-react';
import {
  ImportMatriculaRow,
  ImportPreviewSummary,
  ImportPreviewItem,
  Matricula
} from '../../types/matricula';
import { Student, School } from '../../types/student';
import { generateImportPreview } from '../../lib/matriculasApi';
import { formatDateToDisplay } from '../../utils/codeAndDateUtils';

interface ImportadorMatriculasXlsxProps {
  allStudents: Student[];
  activeSchool: School;
  existingMatriculas: Matricula[];
  onConfirmBatchImport: (
    summary: ImportPreviewSummary
  ) => Promise<void>;
  onCancel: () => void;
  onShowToast: (msg: string, type?: 'success' | 'warning' | 'info') => void;
}

export const ImportadorMatriculasXlsx: React.FC<ImportadorMatriculasXlsxProps> = ({
  allStudents,
  activeSchool,
  existingMatriculas,
  onConfirmBatchImport,
  onCancel,
  onShowToast,
}) => {
  const [fileName, setFileName] = useState<string>('');
  const [previewSummary, setPreviewSummary] = useState<ImportPreviewSummary | null>(null);
  const [importing, setImporting] = useState<boolean>(false);
  const [parsingError, setParsingError] = useState<string | null>(null);

  // Download Sample Template
  const handleDownloadTemplate = () => {
    const sampleData = [
      {
        'INEP': '1192837401',
        'CPF': '128.930.410-44',
        'Nome Completo': 'Gabriel Oliveira Santos',
        'Data Nascimento': '2014-05-14',
        'Ano Letivo': 2026,
        'Serie': '5º Ano - Ensino Fundamental I',
        'Turma': '5º Ano A - Matutino',
        'Tipo Matricula': 'Regular',
        'Escola Origem': 'Escola Estadual Tiradentes',
        'Nome da Mae': 'Mariana Oliveira Santos',
        'Nome do Pai': 'Carlos Eduardo Santos'
      },
      {
        'INEP': '',
        'CPF': '199.202.303-88',
        'Nome Completo': 'Fernanda Souza Lima',
        'Data Nascimento': '2015-08-20',
        'Ano Letivo': 2026,
        'Serie': '4º Ano - Ensino Fundamental I',
        'Turma': '4º Ano A - Vespertino',
        'Tipo Matricula': 'Nova',
        'Escola Origem': 'E.M. Infantil Pequeno Príncipe',
        'Nome da Mae': 'Patricia Souza Lima',
        'Nome do Pai': 'Marcos Lima'
      }
    ];

    const worksheet = XLSX.utils.json_to_sheet(sampleData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Matriculas_Modelo');
    XLSX.writeFile(workbook, 'Modelo_Importacao_Matriculas_SIGEA.xlsx');
    onShowToast('Modelo XLSX baixado com sucesso!', 'info');
  };

  // Process File Upload
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setParsingError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    const reader = new FileReader();

    reader.onload = (evt) => {
      try {
        const buffer = evt.target?.result;
        const workbook = XLSX.read(buffer, { type: 'binary', cellDates: true });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];

        const rawRows: any[] = XLSX.utils.sheet_to_json(sheet, { defval: '' });

        if (!rawRows || rawRows.length === 0) {
          setParsingError('A planilha fornecida está vazia ou inacessível.');
          return;
        }

        // Map column headers dynamically
        const parsedRows: ImportMatriculaRow[] = rawRows.map((r, index) => {
          // Normalize object keys
          const getVal = (possibleKeys: string[]) => {
            for (const key of Object.keys(r)) {
              const cleanKey = key.toLowerCase().trim().replace(/[^a-z0-9]/g, '');
              for (const pk of possibleKeys) {
                if (cleanKey.includes(pk)) {
                  let val = r[key];
                  if (val instanceof Date) {
                    val = val.toISOString().split('T')[0];
                  }
                  return String(val).trim();
                }
              }
            }
            return '';
          };

          const inep = getVal(['inep', 'codigoinep']);
          const cpf = getVal(['cpf']);
          const nomeCompleto = getVal(['nome', 'aluno', 'nomecompleto']);
          let dataNascimento = getVal(['nascimento', 'datanascimento', 'datanasc']);
          
          // Format date if needed
          if (dataNascimento.length === 10 && dataNascimento.includes('/')) {
            const parts = dataNascimento.split('/');
            if (parts.length === 3 && parts[2].length === 4) {
              dataNascimento = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
            }
          }

          const anoLetivo = Number(getVal(['ano', 'anoletivo'])) || 2026;
          const serie = getVal(['serie', 'etapa']) || '5º Ano - Ensino Fundamental I';
          const turmaNome = getVal(['turma']);
          const tipoMatricula = (getVal(['tipo', 'tipomatricula']) as any) || 'Regular';
          const escolaOrigem = getVal(['escolaorigem', 'origem']);
          const nomeMae = getVal(['mae', 'nomemae', 'filiacaomae']);
          const nomePai = getVal(['pai', 'nomepai']);

          return {
            rowNumber: index + 2,
            inep,
            cpf,
            nomeCompleto,
            dataNascimento,
            anoLetivo,
            serie,
            turmaNome,
            tipoMatricula,
            escolaOrigem,
            nomeMae,
            nomePai,
          };
        });

        // Generate matching & validation preview
        const summary = generateImportPreview(parsedRows, allStudents, existingMatriculas);
        setPreviewSummary(summary);
      } catch (err: any) {
        setParsingError('Erro ao ler o arquivo. Verifique se é uma planilha válida e tente novamente.');
      }
    };

    reader.readAsBinaryString(file);
  };

  const handleConfirmImport = async () => {
    if (!previewSummary) return;
    setImporting(true);
    try {
      await onConfirmBatchImport(previewSummary);
    } catch (e) {
      console.error(e);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6 animate-fade-in">
      
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-sky-900 to-indigo-900 text-white p-6 sm:p-8 rounded-3xl shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-white/10 text-sky-200 text-xs font-bold border border-white/20">
            <FileSpreadsheet className="w-4 h-4 text-sky-300" />
            <span>Módulo de Importação em Lote</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-white">
            Importar Matrículas via Planilha XLSX
          </h2>
          <p className="text-xs text-sky-200 max-w-xl">
            Importe dados de alunos e matrículas com cruzamento automático por INEP, CPF ou Nome e Data de Nascimento.
          </p>
        </div>

        <button
          onClick={handleDownloadTemplate}
          className="px-4 py-2.5 bg-white text-sky-900 hover:bg-sky-50 font-extrabold text-xs rounded-xl shadow-md transition-all flex items-center space-x-2 shrink-0 cursor-pointer active:scale-98"
        >
          <Download className="w-4 h-4" />
          <span>Baixar Modelo XLSX</span>
        </button>
      </div>

      {/* STEP 1: UPLOAD BOX */}
      {!previewSummary && (
        <div className="bg-white p-8 rounded-3xl border-2 border-dashed border-sky-200 shadow-xs text-center space-y-4 hover:border-sky-400 transition-all">
          <div className="w-16 h-16 bg-sky-50 text-sky-600 rounded-3xl flex items-center justify-center mx-auto border border-sky-100">
            <UploadCloud className="w-8 h-8 animate-bounce" />
          </div>

          <div className="space-y-1">
            <h3 className="text-base font-extrabold text-slate-800">
              Selecione o arquivo de planilha com as matrículas
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Formatos aceitos: <strong>.xlsx, .xls, .csv</strong>. Os novos alunos criados serão associados à unidade <strong>{activeSchool.name}</strong>.
            </p>
          </div>

          <div>
            <label className="inline-flex items-center space-x-2 px-6 py-3 bg-sky-600 hover:bg-sky-700 text-white font-extrabold text-xs rounded-2xl shadow-lg cursor-pointer transition-all active:scale-98">
              <FileSpreadsheet className="w-4 h-4" />
              <span>Escolher Arquivo XLSX</span>
              <input
                type="file"
                accept=".xlsx, .xls, .csv"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>

          {parsingError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 font-bold max-w-md mx-auto">
              {parsingError}
            </div>
          )}
        </div>
      )}

      {/* STEP 2: PREVIEW TABLE & SUMMARY BEFORE CONFIRMING */}
      {previewSummary && (
        <div className="space-y-6">
          
          {/* Summary Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            
            {/* Total Processed */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
              <span className="text-[10px] font-extrabold text-slate-400 uppercase block">Total de Linhas</span>
              <p className="text-2xl font-black text-slate-900 mt-1">{previewSummary.totalRows}</p>
              <span className="text-[10px] text-slate-500 font-medium">Registros na planilha</span>
            </div>

            {/* Existing Students Matched */}
            <div className="bg-white p-4 rounded-2xl border border-sky-200 shadow-xs bg-sky-50/30">
              <span className="text-[10px] font-extrabold text-sky-800 uppercase block">Alunos Encontrados</span>
              <p className="text-2xl font-black text-sky-900 mt-1 flex items-center space-x-2">
                <span>{previewSummary.alunosEncontradosCount}</span>
                <UserCheck className="w-5 h-5 text-sky-600 inline" />
              </p>
              <span className="text-[10px] text-sky-700 font-medium">Match por INEP / CPF / Nome+Data</span>
            </div>

            {/* New Students to create */}
            <div className="bg-white p-4 rounded-2xl border border-emerald-200 shadow-xs bg-emerald-50/30">
              <span className="text-[10px] font-extrabold text-emerald-800 uppercase block">Novos Alunos</span>
              <p className="text-2xl font-black text-emerald-900 mt-1 flex items-center space-x-2">
                <span>{previewSummary.novosAlunosCount}</span>
                <UserPlus className="w-5 h-5 text-emerald-600 inline" />
              </p>
              <span className="text-[10px] text-emerald-700 font-medium">Cadastrados na escola selecionada</span>
            </div>

            {/* Blocked or Error rows */}
            <div className="bg-white p-4 rounded-2xl border border-amber-200 shadow-xs bg-amber-50/30">
              <span className="text-[10px] font-extrabold text-amber-800 uppercase block">Alertas / Bloqueios</span>
              <p className="text-2xl font-black text-amber-900 mt-1 flex items-center space-x-2">
                <span>{previewSummary.errosCount}</span>
                <AlertTriangle className="w-5 h-5 text-amber-600 inline" />
              </p>
              <span className="text-[10px] text-amber-700 font-medium">Conflito de matrícula ativa / dados</span>
            </div>

          </div>


          {/* Detailed Preview Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center space-x-2 text-xs font-black text-slate-800 uppercase tracking-wider">
                <Sparkles className="w-4 h-4 text-sky-600" />
                <span>Pré-Visualização do Cruzamento dos Dados</span>
              </div>

              <button
                onClick={() => setPreviewSummary(null)}
                className="text-xs font-bold text-sky-600 hover:text-sky-800 flex items-center space-x-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Trocar Arquivo</span>
              </button>
            </div>

            <div className="overflow-x-auto max-h-96">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-100 text-slate-700 font-black uppercase text-[10px] tracking-wider sticky top-0 z-10">
                  <tr>
                    <th className="py-2.5 px-3">Linha</th>
                    <th className="py-2.5 px-4">Nome do Aluno</th>
                    <th className="py-2.5 px-3">INEP / CPF</th>
                    <th className="py-2.5 px-3">Nascimento</th>
                    <th className="py-2.5 px-3">Ano / Série</th>
                    <th className="py-2.5 px-4">Diagnóstico do Cruzamento</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {previewSummary.items.map((item, idx) => (
                    <tr key={idx} className="hover:bg-slate-50">
                      <td className="py-3 px-3 font-mono font-bold text-slate-400">
                        #{item.row.rowNumber}
                      </td>

                      <td className="py-3 px-4 font-bold text-slate-900">
                        {item.row.nomeCompleto || 'Sem Nome'}
                      </td>

                      <td className="py-3 px-3 font-mono text-slate-700">
                        <div>
                          <span>{item.row.inep || 'Sem INEP'}</span>
                          <span className="block text-[10px] text-slate-500">{item.row.cpf || 'Sem CPF'}</span>
                        </div>
                      </td>

                      <td className="py-3 px-3 text-slate-700">
                        {item.row.dataNascimento ? formatDateToDisplay(item.row.dataNascimento) : 'N/I'}
                      </td>

                      <td className="py-3 px-3 font-semibold text-slate-800">
                        {item.row.anoLetivo} - {item.row.serie}
                      </td>

                      <td className="py-3 px-4">
                        <span className={`inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-[11px] font-extrabold ${
                          item.statusType === 'success'
                            ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                            : item.statusType === 'warning'
                            ? 'bg-amber-100 text-amber-900 border border-amber-300'
                            : 'bg-rose-100 text-rose-900 border border-rose-300'
                        }`}>
                          {item.statusType === 'success' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                          {item.statusType === 'warning' && <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-700" />}
                          {item.statusType === 'error' && <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-700" />}
                          <span>{item.statusText}</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>


          {/* Confirmation Bar */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="text-xs text-slate-600 space-y-0.5">
              <p className="font-extrabold text-slate-800">
                Serão processadas {previewSummary.matriculasCriadasCount} novas matrículas vinculadas à escola {activeSchool.name}.
              </p>
              <p>Clique em confirmar para efetivar o cadastro e gerar o histórico escolar.</p>
            </div>

            <div className="flex items-center space-x-3">
              <button
                onClick={onCancel}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl cursor-pointer"
              >
                Cancelar
              </button>

              <button
                onClick={handleConfirmImport}
                disabled={importing || previewSummary.matriculasCriadasCount === 0}
                className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs rounded-xl shadow-lg transition-all flex items-center space-x-2 cursor-pointer disabled:opacity-50 active:scale-98"
              >
                <CheckCircle2 className="w-4.5 h-4.5" />
                <span>{importing ? 'Processando Importação...' : 'Confirmar e Importar Matrículas'}</span>
              </button>
            </div>
          </div>

        </div>
      )}

    </div>
  );
};
