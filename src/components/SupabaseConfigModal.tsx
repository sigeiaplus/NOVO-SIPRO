import React, { useState, useEffect } from 'react';
import {
  Database,
  CheckCircle,
  AlertTriangle,
  X,
  Key,
  Globe,
  Copy,
  Check,
  RefreshCw,
  Server,
  Code
} from 'lucide-react';
import {
  getStoredSupabaseConfig,
  saveSupabaseConfig,
  isSupabaseReady,
  seedSupabaseInitialData,
  SUPABASE_SCHEMA_SQL,
} from '../lib/supabase';

interface SupabaseConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  onReloadData: () => void;
  isConnected: boolean;
  dbError: string | null;
}

export const SupabaseConfigModal: React.FC<SupabaseConfigModalProps> = ({
  isOpen,
  onClose,
  onReloadData,
  isConnected,
  dbError,
}) => {
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [copied, setCopied] = useState(false);
  const [showSql, setShowSql] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);
  const [seedMessage, setSeedMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  useEffect(() => {
    if (isOpen) {
      const config = getStoredSupabaseConfig();
      setUrl(config.url);
      setKey(config.key);
      setSeedMessage(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSave = () => {
    saveSupabaseConfig(url, key);
    setSeedMessage({ text: 'Configurações de conexão salvas com sucesso! Recarregando dados do Supabase...', type: 'success' });
    setTimeout(() => {
      onReloadData();
    }, 600);
  };

  const handleCopySql = () => {
    navigator.clipboard.writeText(SUPABASE_SCHEMA_SQL);
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };

  const handleSeed = async () => {
    setIsSeeding(true);
    setSeedMessage(null);
    const res = await seedSupabaseInitialData();
    setIsSeeding(false);
    if (res.success) {
      setSeedMessage({ text: res.message, type: 'success' });
      onReloadData();
    } else {
      setSeedMessage({ text: res.message, type: 'error' });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full overflow-hidden border border-slate-200">
        
        {/* Modal Header */}
        <div className="bg-gradient-to-r from-emerald-800 to-teal-800 px-6 py-4 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-white/10 rounded-lg">
              <Database className="w-6 h-6 text-emerald-300" />
            </div>
            <div>
              <h2 className="text-lg font-bold">Conexão com Banco de Dados Supabase</h2>
              <p className="text-xs text-emerald-100">Integração Direta PostgreSQL via Supabase Engine</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-white/80 hover:text-white hover:bg-white/10 p-1.5 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 max-h-[80vh] overflow-y-auto space-y-6 text-slate-700">
          
          {/* Status Indicator */}
          <div className={`p-4 rounded-lg border flex items-start gap-3 ${
            isConnected
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-amber-50 border-amber-200 text-amber-800'
          }`}>
            {isConnected ? (
              <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            )}
            <div className="flex-1 text-sm">
              <div className="font-semibold text-base mb-1">
                {isConnected ? 'Conectado ao Supabase com Sucesso!' : 'Conexão Pendente ou Não Configurada'}
              </div>
              <p className="text-xs leading-relaxed opacity-90">
                {isConnected
                  ? 'Os dados do sistema SIREDE+ estão sendo lidos e gravados diretamente no seu banco de dados Supabase em tempo real.'
                  : dbError || 'Forneça abaixo a URL e a chave pública (Anon Key) do seu projeto no Supabase.'}
              </p>
            </div>
          </div>

          {/* Credentials Inputs */}
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                <Globe className="w-4 h-4 text-emerald-600" />
                URL do Projeto Supabase (Project URL)
              </label>
              <input
                type="text"
                placeholder="https://xyzxyzxyz.supabase.co"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                <Key className="w-4 h-4 text-emerald-600" />
                Chave de API Anônima (Anon / Public Key)
              </label>
              <input
                type="password"
                placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                value={key}
                onChange={(e) => setKey(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 font-mono"
              />
            </div>

            <div className="flex gap-2">
              <button
                onClick={handleSave}
                className="flex-1 bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2.5 rounded-lg font-semibold text-sm transition-colors flex items-center justify-center gap-2 shadow-sm"
              >
                <Server className="w-4 h-4" />
                Salvar & Conectar ao Supabase
              </button>
            </div>
          </div>

          {/* Seed / SQL Helper Section */}
          <div className="border-t border-slate-200 pt-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-sm text-slate-800">Estrutura de Tabelas & Carga Inicial</h3>
                <p className="text-xs text-slate-5-00">Gere as tabelas no Supabase ou envie a base de dados do SIREDE+ para o Supabase.</p>
              </div>
              <button
                onClick={() => setShowSql(!showSql)}
                className="text-xs text-emerald-700 hover:text-emerald-800 font-medium flex items-center gap-1 border border-emerald-200 bg-emerald-50/50 hover:bg-emerald-100/50 px-2.5 py-1.5 rounded-lg transition-colors"
              >
                <Code className="w-3.5 h-3.5" />
                {showSql ? 'Ocultar SQL' : 'Ver Script SQL'}
              </button>
            </div>

            {seedMessage && (
              <div className={`p-3 rounded-lg text-xs font-medium ${
                seedMessage.type === 'success'
                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                  : 'bg-rose-100 text-rose-800 border border-rose-200'
              }`}>
                {seedMessage.text}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                onClick={handleSeed}
                disabled={isSeeding || !isSupabaseReady()}
                className="bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSeeding ? 'animate-spin' : ''}`} />
                {isSeeding ? 'Enviando Dados...' : 'Popular / Semear Tabelas no Supabase'}
              </button>
            </div>

            {showSql && (
              <div className="mt-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600">Copie e execute no Supabase SQL Editor:</span>
                  <button
                    onClick={handleCopySql}
                    className="text-xs bg-slate-200 hover:bg-slate-300 text-slate-700 px-2.5 py-1 rounded flex items-center gap-1 font-medium transition-colors"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        Copiado!
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copiar SQL
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-3 bg-slate-900 text-emerald-400 text-[11px] rounded-lg font-mono overflow-x-auto max-h-48 border border-slate-800">
                  {SUPABASE_SCHEMA_SQL}
                </pre>
              </div>
            )}
          </div>

        </div>

        {/* Modal Footer */}
        <div className="bg-slate-50 px-6 py-3.5 border-t border-slate-200 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-sm font-medium transition-colors"
          >
            Fechar
          </button>
        </div>

      </div>
    </div>
  );
};
