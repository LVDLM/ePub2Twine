import React, { useState } from 'react';
import { 
  X, Mail, Lock, User as UserIcon, ArrowRight, 
  Sparkles, KeyRound, ShieldCheck, AlertCircle, CheckCircle2, Loader2, Cloud,
  Eye, EyeOff, Wand2, Info
} from 'lucide-react';
import { 
  registerWithEmailPassword, 
  loginWithEmailPassword, 
  recoverPassword, 
  loginWithGoogle,
  generateMemorablePassword
} from '../../services/firebase';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const [tab, setTab] = useState<'login' | 'register' | 'recover'>('login');
  
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const resetForm = () => {
    setLoginIdentifier('');
    setEmail('');
    setPassword('');
    setUsername('');
    setShowPassword(false);
    setError(null);
    setInfoMessage(null);
  };

  const handleSwitchTab = (newTab: 'login' | 'register' | 'recover') => {
    setError(null);
    setInfoMessage(null);
    setShowPassword(false);
    setTab(newTab);
  };

  const handleSuggestEasyPassword = () => {
    setPassword(generateMemorablePassword());
    setShowPassword(true);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setLoading(true);

    try {
      if (tab === 'register') {
        if (!email.trim() || !password.trim()) {
          setError('Introduce un correo y una contraseña.');
          setLoading(false);
          return;
        }
        if (password.length < 6) {
          setError('La contraseña debe tener al menos 6 caracteres.');
          setLoading(false);
          return;
        }
        await registerWithEmailPassword(email, password, username.trim() || email.split('@')[0]);
        onSuccess(`¡Cuenta creada con éxito! Bienvenido, ${username.trim() || email.split('@')[0]}.`);
        resetForm();
        onClose();
      } else if (tab === 'login') {
        if (!loginIdentifier.trim() || !password.trim()) {
          setError('Introduce tu usuario o correo electrónico y la contraseña.');
          setLoading(false);
          return;
        }
        const user = await loginWithEmailPassword(loginIdentifier, password);
        onSuccess(`¡Bienvenido de nuevo, ${user.displayName || user.email}!`);
        resetForm();
        onClose();
      } else if (tab === 'recover') {
        if (!loginIdentifier.trim()) {
          setError('Introduce tu nombre de usuario o correo electrónico para recuperar la contraseña.');
          setLoading(false);
          return;
        }
        const resolved = await recoverPassword(loginIdentifier);
        setInfoMessage(`Se ha enviado un enlace para restablecer tu contraseña al correo asociado (${resolved}). Revisa tu bandeja de entrada.`);
      }
    } catch (err: any) {
      console.error(err);
      let msg = err.message || 'Ocurrió un error al procesar tu solicitud.';
      if (err.code === 'auth/email-already-in-use') {
        msg = 'Ya existe una cuenta con este correo. Puedes iniciar sesión o recuperar tu contraseña.';
      } else if (err.code === 'auth/invalid-email') {
        msg = 'El formato del correo electrónico no es válido.';
      } else if (err.code === 'auth/wrong-password' || err.code === 'auth/user-not-found' || err.code === 'auth/invalid-credential') {
        msg = 'Usuario, correo o contraseña incorrectos. Verifica tus credenciales o recupera tu contraseña.';
      } else if (err.code === 'auth/weak-password') {
        msg = 'La contraseña debe contener un mínimo de 6 caracteres.';
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setLoading(true);
    try {
      const user = await loginWithGoogle();
      onSuccess(`¡Sesión iniciada con Google (${user.displayName || user.email})!`);
      onClose();
    } catch (err: any) {
      if (err.code !== 'auth/popup-closed-by-user') {
        setError('No se pudo completar el inicio de sesión con Google.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div 
      onClick={onClose}
      className="fixed inset-0 z-[220] bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
    >
      <div 
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full max-w-md rounded-[2.5rem] overflow-hidden shadow-2xl flex flex-col p-8 border border-slate-200 animate-in zoom-in-95 duration-200 relative"
      >
        <button 
          onClick={onClose}
          className="absolute right-6 top-6 p-2 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
        >
          <X size={20} />
        </button>

        {/* Modal Header */}
        <div className="text-center mb-6">
          <div className="inline-flex p-3 bg-amber-100 text-amber-700 rounded-2xl mb-3 shadow-xs">
            <Cloud size={28} />
          </div>
          <h3 className="text-2xl font-black text-slate-800">
            {tab === 'login' && 'Iniciar Sesión'}
            {tab === 'register' && 'Crear Cuenta'}
            {tab === 'recover' && 'Recuperar Contraseña'}
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            {tab === 'login' && 'Accede con tu nombre de usuario o correo electrónico'}
            {tab === 'register' && 'Registro directo sin esperas: elige usuario y contraseña'}
            {tab === 'recover' && 'Introduce tu usuario o correo para recibir el enlace de recuperación'}
          </p>
        </div>

        {/* Mode Selector Tabs */}
        {tab !== 'recover' && (
          <div className="flex bg-slate-100 p-1 rounded-2xl mb-6 text-xs font-bold">
            <button
              type="button"
              onClick={() => handleSwitchTab('login')}
              className={`flex-1 py-2.5 rounded-xl transition-all cursor-pointer ${tab === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
            >
              Iniciar Sesión
            </button>
            <button
              type="button"
              onClick={() => handleSwitchTab('register')}
              className={`flex-1 py-2.5 rounded-xl transition-all cursor-pointer ${tab === 'register' ? 'bg-white text-amber-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
            >
              Registro Directo
            </button>
          </div>
        )}

        {/* Feedback alerts */}
        {error && (
          <div className="mb-4 p-3.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-2xl text-xs font-semibold flex items-start gap-2.5">
            <AlertCircle size={16} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {infoMessage && (
          <div className="mb-4 p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl text-xs font-semibold flex items-start gap-2.5">
            <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-600" />
            <span>{infoMessage}</span>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {tab === 'register' && (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 ml-1">
                Nombre de usuario o seudónimo de autor
              </label>
              <div className="relative">
                <UserIcon size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input 
                  type="text"
                  placeholder="Ej. CronistaFantástico"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 text-sm pl-10 pr-4 py-3 rounded-2xl outline-none focus:border-amber-500 focus:bg-white transition-all text-slate-800"
                  required
                />
              </div>
            </div>
          )}

          {tab === 'register' ? (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 ml-1">
                Correo electrónico
              </label>
              <div className="relative">
                <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input 
                  type="email"
                  placeholder="tu@correo.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 text-sm pl-10 pr-4 py-3 rounded-2xl outline-none focus:border-amber-500 focus:bg-white transition-all text-slate-800"
                  required
                />
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 ml-1">
                {tab === 'login' ? 'Usuario o correo electrónico' : 'Usuario o correo registrado'}
              </label>
              <div className="relative">
                {tab === 'login' ? (
                  <UserIcon size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                ) : (
                  <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                )}
                <input 
                  type="text"
                  placeholder={tab === 'login' ? 'Tu usuario o tu@correo.com' : 'Tu usuario o correo para recuperar'}
                  value={loginIdentifier}
                  onChange={(e) => setLoginIdentifier(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 text-sm pl-10 pr-4 py-3 rounded-2xl outline-none focus:border-amber-500 focus:bg-white transition-all text-slate-800"
                  required
                />
              </div>
            </div>
          )}

          {tab !== 'recover' && (
            <div>
              <div className="flex items-center justify-between mb-1.5 ml-1 gap-2">
                <label className="block text-xs font-bold text-slate-700">
                  Contraseña
                </label>
                {tab === 'login' ? (
                  <button
                    type="button"
                    onClick={() => handleSwitchTab('recover')}
                    className="text-[11px] text-amber-600 hover:text-amber-800 font-bold hover:underline cursor-pointer"
                  >
                    ¿Olvidaste tu contraseña?
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleSuggestEasyPassword}
                    className="text-[11px] text-amber-700 hover:text-amber-900 font-bold flex items-center gap-1 cursor-pointer hover:underline"
                  >
                    <Wand2 size={12} />
                    <span>Sugerir clave fácil</span>
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input 
                  type={showPassword ? 'text' : 'password'}
                  placeholder={tab === 'register' ? 'Ej. DragonAzul24 (mín. 6 caracteres)' : 'Tu contraseña'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`w-full bg-slate-50 border border-slate-200 text-sm pl-10 pr-11 py-3 rounded-2xl outline-none focus:border-amber-500 focus:bg-white transition-all text-slate-800 ${showPassword ? 'font-mono tracking-wide' : ''}`}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(prev => !prev)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {tab === 'register' && (
                <p className="text-[11px] text-slate-400 mt-1.5 ml-1">
                  Elige una combinación fácil de recordar (dos palabras y un número, sin símbolos raros).
                </p>
              )}
            </div>
          )}

          {tab === 'recover' && (
            <div className="p-3.5 bg-amber-50/70 border border-amber-200/80 rounded-2xl text-xs text-slate-700 flex items-start gap-2.5 leading-relaxed">
              <Info size={16} className="text-amber-600 shrink-0 mt-0.5" />
              <span>
                ¿Usas una cuenta escolar con correo ficticio? Pide a tu profesor que te asigne una contraseña fácil nueva directamente desde el <strong>Panel de Administración</strong>.
              </span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 px-6 bg-amber-500 hover:bg-amber-600 active:scale-98 text-white font-extrabold text-sm rounded-2xl shadow-md transition-all cursor-pointer flex items-center justify-center gap-2 mt-2 disabled:opacity-50"
          >
            {loading ? (
              <Loader2 size={18} className="animate-spin" />
            ) : tab === 'login' ? (
              <>
                <span>Entrar a mi cuenta</span>
                <ArrowRight size={16} />
              </>
            ) : tab === 'register' ? (
              <>
                <span>Crear cuenta y comenzar</span>
                <Sparkles size={16} />
              </>
            ) : (
              <>
                <KeyRound size={16} />
                <span>Enviar enlace de recuperación</span>
              </>
            )}
          </button>
        </form>

        {tab === 'recover' && (
          <div className="mt-4 text-center">
            <button
              type="button"
              onClick={() => handleSwitchTab('login')}
              className="text-xs text-slate-500 hover:text-slate-800 font-bold hover:underline cursor-pointer"
            >
              Volver a Iniciar Sesión
            </button>
          </div>
        )}

        {/* Alternative Google Sign In */}
        {tab !== 'recover' && (
          <>
            <div className="relative my-6 text-center">
              <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-slate-200"></div></div>
              <span className="relative bg-white px-3 text-[11px] font-bold text-slate-400 uppercase tracking-wider">o también</span>
            </div>

            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loading}
              className="w-full py-3 px-4 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2.5 active:scale-98 shadow-xs"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
              </svg>
              <span>Continuar con Google</span>
            </button>
          </>
        )}

        {/* RGPD / Normativa de Protección de Datos Notice */}
        <div className="mt-6 pt-4 border-t border-slate-100 flex items-start gap-2 text-[10px] text-slate-400 leading-tight">
          <ShieldCheck size={14} className="text-emerald-600 shrink-0 mt-0.5" />
          <span>
            <strong>Protección de Datos (RGPD):</strong> Tus credenciales y proyectos se guardan con cifrado y solo tú tienes acceso a tus contenidos. Puedes exportar o eliminar tu cuenta y datos en cualquier momento.
          </span>
        </div>
      </div>
    </div>
  );
};
