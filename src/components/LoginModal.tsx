import React, { useState } from 'react';
import {
  X,
  User,
  Lock,
  Eye,
  EyeOff,
  LogIn,
  Shield,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Globe,
  Mail,
  Link,
  ArrowRight
} from 'lucide-react';
import { SiproUser, School } from '../types/student';
import {
  loginUserWithSupabase,
  findUserByGoogleEmail,
  updateUserEmailInSupabase
} from '../lib/supabase';
import { SiproLogo } from './SiproLogo';

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoginSuccess: (user: SiproUser) => void;
  currentUser: SiproUser | null;
  schools: School[];
}

export const LoginModal: React.FC<LoginModalProps> = ({
  isOpen,
  onClose,
  onLoginSuccess,
  currentUser,
  schools,
}) => {
  const [loginInput, setLoginInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Google email prompt modal state
  const [showGooglePrompt, setShowGooglePrompt] = useState(false);
  const [googleEmailInput, setGoogleEmailInput] = useState('');
  const [pendingGoogleEmail, setPendingGoogleEmail] = useState<string | null>(null);

  if (!isOpen) return null;

  // Handle traditional Login & Password submit
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginInput.trim() || !passwordInput.trim()) {
      setErrorMsg('Por favor, informe o login/e-mail e a senha.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setInfoMsg(null);

    const res = await loginUserWithSupabase(loginInput, passwordInput);

    if (res.user) {
      // If there is a pending Google Email to link
      if (pendingGoogleEmail) {
        await updateUserEmailInSupabase(res.user.id, pendingGoogleEmail);
        res.user.email = pendingGoogleEmail;
        setInfoMsg(`E-mail Google (${pendingGoogleEmail}) vinculado com sucesso à sua conta!`);
      }

      setLoading(false);
      onLoginSuccess(res.user);
      onClose();
    } else {
      setLoading(false);
      setErrorMsg(res.error || 'Falha ao realizar login.');
    }
  };

  // Google Login click handler
  const handleGoogleLoginClick = () => {
    setErrorMsg(null);
    setInfoMsg(null);

    const runOauthClient = () => {
      try {
        const client = (window as any).google.accounts.oauth2.initTokenClient({
          client_id: '809381065699-dm4ie2ob9kioi4nh1ureufkorcc77kck.apps.googleusercontent.com',
          scope: 'openid email profile',
          callback: async (response: any) => {
            if (response.access_token) {
              setGoogleLoading(true);
              try {
                const userInfo = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
                  headers: { Authorization: `Bearer ${response.access_token}` },
                }).then((r) => r.json());

                if (userInfo?.email) {
                  await processGoogleEmailLogin(userInfo.email);
                } else {
                  setErrorMsg('Não foi possível obter o e-mail da conta Google.');
                }
              } catch (e: any) {
                setErrorMsg('Erro ao conectar com serviços do Google.');
              } finally {
                setGoogleLoading(false);
              }
            }
          },
        });
        client.requestAccessToken();
        return true;
      } catch (err) {
        console.warn('Google Identity Services client error:', err);
        return false;
      }
    };

    if (typeof window !== 'undefined' && (window as any).google?.accounts?.oauth2) {
      if (runOauthClient()) return;
    }

    // Try loading script dynamically if not present
    if (typeof document !== 'undefined') {
      let script = document.querySelector('script[src="https://accounts.google.com/gsi/client"]') as HTMLScriptElement;
      if (!script) {
        script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.defer = true;
        document.head.appendChild(script);
      }
      script.onload = () => {
        if ((window as any).google?.accounts?.oauth2) {
          runOauthClient();
        } else {
          setShowGooglePrompt(true);
        }
      };
      script.onerror = () => {
        setShowGooglePrompt(true);
      };
      setTimeout(() => {
        if (!(window as any).google?.accounts?.oauth2) {
          setShowGooglePrompt(true);
        }
      }, 1500);
      return;
    }

    // Fallback: Open Google Account Email selector dialog
    setShowGooglePrompt(true);
  };

  // Process Google Email login lookup
  const processGoogleEmailLogin = async (email: string) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMsg('Informe um e-mail do Google válido.');
      return;
    }

    setGoogleLoading(true);
    setErrorMsg(null);
    setInfoMsg(null);

    const res = await findUserByGoogleEmail(cleanEmail);
    setGoogleLoading(false);

    if (res.user) {
      // User found in users table by email! Log in immediately
      onLoginSuccess(res.user);
      onClose();
    } else {
      // User not found in users table by email
      setPendingGoogleEmail(cleanEmail);
      setLoginInput(cleanEmail.split('@')[0]); // Suggest login prefix
      setErrorMsg(
        `O e-mail do Google (${cleanEmail}) ainda não está cadastrado na base de usuários. Por favor, faça login com seu Usuário e Senha abaixo. Em seguida, vincularemos este e-mail para seus próximos acessos com o Google.`
      );
      setShowGooglePrompt(false);
    }
  };

  return (
    <div data-preserve-case className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200 relative">
        
        {/* Header decoration banner */}
        <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-sky-900 p-6 text-white relative">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 text-slate-300 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 bg-white/10 backdrop-blur-md rounded-xl border border-white/20">
              <SiproLogo size="md" theme="dark" />
            </div>
            <div>
              <p className="text-xs text-sky-200 font-semibold">Autenticação do Sistema Escolar</p>
            </div>
          </div>
        </div>

        {/* Current user badge if already logged in */}
        {currentUser && (
          <div className="bg-emerald-50 border-b border-emerald-200 px-6 py-3 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 text-emerald-900 font-semibold">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Conectado como <strong>{currentUser.nome}</strong></span>
            </div>
            <span className="bg-emerald-200 text-emerald-800 font-bold px-2 py-0.5 rounded text-[10px] uppercase">
              {currentUser.role}
            </span>
          </div>
        )}

        <div className="p-6 space-y-5">
          
          {/* Info notice */}
          {infoMsg && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div className="flex-1 font-medium">{infoMsg}</div>
            </div>
          )}

          {/* Error notice */}
          {errorMsg && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="flex-1 leading-relaxed">{errorMsg}</div>
            </div>
          )}

          {/* Login Form */}
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-sky-600" />
                Login ou E-mail Institucional
              </label>
              <input
                type="text"
                name="login"
                id="login"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                data-preserve-case
                placeholder="Ex: usuario.sirede ou seu e-mail"
                value={loginInput}
                onChange={(e) => setLoginInput(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-sky-500 focus:border-sky-500 outline-none transition-all font-medium text-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-sky-600" />
                Senha
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  id="password"
                  autoComplete="current-password"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  data-preserve-case
                  placeholder="••••••••"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 pr-10 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-sky-500 focus:border-sky-500 outline-none transition-all font-medium text-slate-800"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {pendingGoogleEmail && (
              <div className="p-2.5 bg-sky-50 border border-sky-200 rounded-lg text-xs text-sky-800 flex items-center gap-2 font-medium">
                <Link className="w-4 h-4 text-sky-600 shrink-0" />
                <span>Vinculando Google: <strong>{pendingGoogleEmail}</strong></span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-sky-700 hover:bg-sky-800 text-white py-3 rounded-xl font-extrabold text-sm shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {loading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  Verificando credenciais...
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4" />
                  Entrar no Sistema
                </>
              )}
            </button>
          </form>

          {/* Divider */}
          <div className="relative flex items-center my-3">
            <div className="flex-grow border-t border-slate-200"></div>
            <span className="flex-shrink mx-3 text-xs text-slate-400 font-bold uppercase tracking-wider">ou</span>
            <div className="flex-grow border-t border-slate-200"></div>
          </div>

          {/* Google Login Button */}
          <button
            type="button"
            onClick={handleGoogleLoginClick}
            disabled={googleLoading}
            className="w-full py-2.5 px-4 bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-xl text-xs font-bold text-slate-700 transition-all flex items-center justify-center gap-3 shadow-2xs hover:border-sky-400 cursor-pointer disabled:opacity-50"
          >
            {googleLoading ? (
              <RefreshCw className="w-4 h-4 animate-spin text-sky-600" />
            ) : (
              <svg className="w-4 h-4" viewBox="0 0 48 48">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.18 1.48-4.97 2.35-8.16 2.35-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
              </svg>
            )}
            <span>Entrar com Google</span>
          </button>

        </div>

        {/* Footer */}
        <div className="bg-slate-50 px-6 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
          <span className="flex items-center gap-1 font-semibold">
            <Globe className="w-3.5 h-3.5 text-sky-600" /> SIREDE+ v2.6
          </span>
          <button
            onClick={onClose}
            className="text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
          >
            Fechar
          </button>
        </div>

      </div>

      {/* Google Email Input Prompt Modal (when GIS token prompt is bypassed) */}
      {showGooglePrompt && (
        <div className="fixed inset-0 z-60 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 max-w-sm w-full shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center space-x-2">
                <Mail className="w-5 h-5 text-sky-600" />
                <h3 className="text-sm font-black text-slate-800">Acesso via Google</h3>
              </div>
              <button
                onClick={() => setShowGooglePrompt(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed font-medium">
              Digite seu e-mail do Google cadastrado na base de usuários para entrar diretamente no sistema.
            </p>

            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 uppercase tracking-wider mb-1">
                E-mail Google
              </label>
              <input
                type="email"
                name="email"
                id="google-email"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                data-preserve-case
                placeholder="seu.email@gmail.com"
                value={googleEmailInput}
                onChange={(e) => setGoogleEmailInput(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-xs font-medium text-slate-800 focus:ring-2 focus:ring-sky-500 outline-none"
              />
            </div>

            <div className="flex items-center justify-end space-x-2 pt-2">
              <button
                type="button"
                onClick={() => setShowGooglePrompt(false)}
                className="px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => processGoogleEmailLogin(googleEmailInput)}
                className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white text-xs font-black rounded-xl shadow-xs flex items-center space-x-1.5"
              >
                <span>Verificar E-mail</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
