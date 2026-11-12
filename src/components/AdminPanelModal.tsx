import React, { useState, useEffect } from 'react';
import { 
  X, ShieldAlert, Trash2, RefreshCw, User as UserIcon, 
  FileText, Search, AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Loader2,
  KeyRound, Download, Copy, Check, Send, Play, Sparkles, Lock, Mail
} from 'lucide-react';
import { 
  UserProfile, 
  CloudProjectRecord, 
  adminListAllUsers, 
  adminListUserProjects, 
  adminDeleteProject, 
  adminDeleteUserAccount,
  adminSendPasswordReset,
  generateStrongPassword
} from '../../services/firebase';
import { generateTwineHtml, migratePassagesCharacteristics } from '../../services/twineGenerator';
import { EpubContent, AppConfig } from '../../types';

interface AdminPanelModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNotice: (message: string) => void;
  onLoadProject?: (record: CloudProjectRecord) => void;
}

export const AdminPanelModal: React.FC<AdminPanelModalProps> = ({ 
  isOpen, 
  onClose, 
  onNotice,
  onLoadProject 
}) => {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  
  // Expanded user projects state: Record<userId, CloudProjectRecord[]>
  const [userProjects, setUserProjects] = useState<Record<string, CloudProjectRecord[]>>({});
  const [expandedUsers, setExpandedUsers] = useState<Record<string, boolean>>({});
  const [loadingProjects, setLoadingProjects] = useState<Record<string, boolean>>({});

  const [actionMessage, setActionMessage] = useState<string | null>(null);

  // Password Generation & Reset Modal State
  const [selectedUserForPassword, setSelectedUserForPassword] = useState<UserProfile | null>(null);
  const [generatedPassword, setGeneratedPassword] = useState<string>('');
  const [copiedPassword, setCopiedPassword] = useState(false);
  const [copiedMessage, setCopiedMessage] = useState(false);
  const [resetSending, setResetSending] = useState(false);
  const [resetSuccessMessage, setResetSuccessMessage] = useState<string | null>(null);
  const [resetErrorMessage, setResetErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      loadUsers();
    }
  }, [isOpen]);

  const loadUsers = async () => {
    setLoading(true);
    setActionMessage(null);
    try {
      const list = await adminListAllUsers();
      setUsers(list);
    } catch (err: any) {
      console.error('Error al cargar usuarios para administración:', err);
      setActionMessage('No se pudo cargar la lista de usuarios. Verifica tus permisos de administrador.');
    } finally {
      setLoading(false);
    }
  };

  const toggleUserProjects = async (userId: string) => {
    const isCurrentlyExpanded = !!expandedUsers[userId];
    setExpandedUsers(prev => ({ ...prev, [userId]: !isCurrentlyExpanded }));

    if (!isCurrentlyExpanded && !userProjects[userId]) {
      setLoadingProjects(prev => ({ ...prev, [userId]: true }));
      try {
        const projs = await adminListUserProjects(userId);
        setUserProjects(prev => ({ ...prev, [userId]: projs }));
      } catch (err) {
        console.error('Error al cargar proyectos del usuario:', err);
      } finally {
        setLoadingProjects(prev => ({ ...prev, [userId]: false }));
      }
    }
  };

  const handleDeleteProject = async (userId: string, projectId: string, projectName: string) => {
    if (!confirm(`¿Confirmas la eliminación del proyecto "${projectName}" por razones de seguridad o moderación?`)) return;

    try {
      await adminDeleteProject(userId, projectId);
      setUserProjects(prev => ({
        ...prev,
        [userId]: (prev[userId] || []).filter(p => p.id !== projectId)
      }));
      onNotice(`Contenido "${projectName}" eliminado correctamente.`);
    } catch (err) {
      console.error(err);
      alert('Error al eliminar el proyecto.');
    }
  };

  const handleDeleteUserAccount = async (targetUser: UserProfile) => {
    const confirmText = `¿Estás seguro de que deseas eliminar permanentemente la cuenta de ${targetUser.displayName || targetUser.email} y todos sus proyectos en la nube?\n\nEsta acción es irreversible y cumple con el Derecho al Olvido (RGPD).`;
    if (!confirm(confirmText)) return;

    try {
      await adminDeleteUserAccount(targetUser.id);
      setUsers(prev => prev.filter(u => u.id !== targetUser.id));
      setUserProjects(prev => {
        const copy = { ...prev };
        delete copy[targetUser.id];
        return copy;
      });
      onNotice(`Cuenta y datos de ${targetUser.email} eliminados conforme a la normativa.`);
    } catch (err) {
      console.error(err);
      alert('Error al eliminar los datos del usuario.');
    }
  };

  // Exportar HTML creado por cualquier usuario
  const handleExportProjectHtml = (proj: CloudProjectRecord, user: UserProfile) => {
    try {
      if (!proj.projectData) {
        alert('Este proyecto no contiene datos exportables.');
        return;
      }
      const parsed = JSON.parse(proj.projectData);
      let loadedEpub: EpubContent = parsed.epubData;
      if (!loadedEpub || !Array.isArray(loadedEpub.passages)) {
        alert('La estructura del proyecto en la nube no es válida o está incompleta.');
        return;
      }
      loadedEpub = {
        ...loadedEpub,
        passages: migratePassagesCharacteristics(loadedEpub.passages)
      };
      const loadedConfig: AppConfig = {
        theme: 'parchment',
        customCss: '',
        imageMappings: {},
        ...parsed.config,
        features: (parsed.config && parsed.config.features) ? parsed.config.features : { useMenu: true, useSaveSystem: true }
      };

      const htmlContent = generateTwineHtml(loadedEpub, loadedConfig);
      const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const authorTag = (user.displayName || user.email?.split('@')[0] || 'autor').replace(/[/\\?%*:|"<>]/g, '_');
      const safeName = (proj.name || 'librojuego').replace(/[/\\?%*:|"<>]/g, '_');
      const downloadFileName = safeName.toLowerCase().endsWith('.html') ? safeName : `${safeName}_[${authorTag}].html`;
      link.href = url;
      link.download = downloadFileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      onNotice(`¡HTML interactivo de "${proj.name}" (${user.displayName || user.email}) exportado y descargado! 🎮`);
    } catch (err: any) {
      console.error('Error al generar HTML del proyecto:', err);
      alert('Error al generar el HTML: ' + (err.message || 'Error desconocido'));
    }
  };

  // Abrir modal de contraseñas
  const handleOpenPasswordModal = (targetUser: UserProfile) => {
    setSelectedUserForPassword(targetUser);
    setGeneratedPassword(generateStrongPassword(12));
    setCopiedPassword(false);
    setCopiedMessage(false);
    setResetSuccessMessage(null);
    setResetErrorMessage(null);
  };

  const handleRegeneratePassword = () => {
    setGeneratedPassword(generateStrongPassword(12));
    setCopiedPassword(false);
  };

  const handleCopyPassword = () => {
    navigator.clipboard.writeText(generatedPassword);
    setCopiedPassword(true);
    setTimeout(() => setCopiedPassword(false), 2000);
  };

  const handleCopyUserMessage = () => {
    if (!selectedUserForPassword) return;
    const msg = `Hola ${selectedUserForPassword.displayName || 'Autor'},\n\nAquí tienes tu nueva contraseña sugerida para ePub2Twine:\n${generatedPassword}\n\nSi necesitas restablecerla formalmente, también hemos emitido la solicitud para tu correo ${selectedUserForPassword.email}.\n¡Buen viaje en tu librojuego!`;
    navigator.clipboard.writeText(msg);
    setCopiedMessage(true);
    setTimeout(() => setCopiedMessage(false), 2500);
  };

  const handleSendResetEmail = async () => {
    if (!selectedUserForPassword) return;
    setResetSending(true);
    setResetErrorMessage(null);
    setResetSuccessMessage(null);
    try {
      await adminSendPasswordReset(selectedUserForPassword.email);
      setResetSuccessMessage(`¡Enlace oficial enviado con éxito a ${selectedUserForPassword.email}! El usuario solo debe abrir el correo recibido para fijar su nueva contraseña.`);
      onNotice(`Enlace de restablecimiento enviado a ${selectedUserForPassword.email}`);
    } catch (err: any) {
      console.error(err);
      setResetErrorMessage(err.message || 'Error al enviar el correo de restablecimiento.');
    } finally {
      setResetSending(false);
    }
  };

  if (!isOpen) return null;

  const filteredUsers = users.filter(u => 
    (u.email && u.email.toLowerCase().includes(search.toLowerCase())) ||
    (u.displayName && u.displayName.toLowerCase().includes(search.toLowerCase())) ||
    (u.id && u.id.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div 
      onClick={onClose}
      className="fixed inset-0 z-[230] bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4 md:p-8 animate-in fade-in duration-200"
    >
      <div 
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full max-w-4xl h-[88vh] rounded-[2.5rem] overflow-hidden shadow-2xl flex flex-col border border-slate-200 animate-in zoom-in-95 duration-200"
      >
        
        {/* Header */}
        <div className="px-8 py-5 bg-gradient-to-r from-slate-900 to-slate-800 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-rose-500/20 text-rose-400 rounded-2xl border border-rose-500/30">
              <ShieldAlert size={24} />
            </div>
            <div>
              <h3 className="text-lg font-black leading-tight flex items-center gap-2">
                Panel de Administración & Seguridad
                <span className="text-[10px] bg-amber-500 text-slate-950 font-black px-2 py-0.5 rounded-full uppercase tracking-wider">
                  Admin
                </span>
              </h3>
              <p className="text-xs text-slate-300 font-medium">
                lavozdelosmuertos@gmail.com — Gestión de usuarios, generación de contraseñas y exportación de librojuegos
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-2 bg-white/10 hover:bg-white/20 rounded-full transition-colors text-slate-300 hover:text-white cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Toolbar */}
        <div className="px-8 py-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="relative flex-1 max-w-md">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input 
              type="text"
              placeholder="Buscar por correo, nombre o UID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-white border border-slate-200 text-xs pl-9 pr-4 py-2.5 rounded-xl outline-none focus:border-amber-500 transition-all text-slate-800"
            />
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-500 font-bold">
              {filteredUsers.length} usuario(s) registrados
            </span>
            <button
              onClick={loadUsers}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer active:scale-95"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              <span>Actualizar</span>
            </button>
          </div>
        </div>

        {/* Content body */}
        <div className="flex-1 overflow-y-auto p-6 md:p-8 custom-scrollbar space-y-4">
          {actionMessage && (
            <div className="p-4 bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl text-xs font-bold flex items-center gap-2">
              <AlertTriangle size={16} className="text-amber-600 shrink-0" />
              <span>{actionMessage}</span>
            </div>
          )}

          {loading ? (
            <div className="py-24 flex flex-col items-center justify-center text-slate-400">
              <Loader2 size={32} className="animate-spin text-amber-500 mb-3" />
              <p className="text-xs font-bold">Cargando base de datos de usuarios...</p>
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="text-center py-20 text-slate-400">
              <UserIcon size={40} className="mx-auto mb-2 opacity-30" />
              <p className="text-xs font-bold">No se encontraron usuarios coincidentes</p>
            </div>
          ) : (
            filteredUsers.map(userItem => {
              const isExpanded = !!expandedUsers[userItem.id];
              const projects = userProjects[userItem.id] || [];
              const isLoadingProjs = !!loadingProjects[userItem.id];
              const isSelf = userItem.email?.toLowerCase() === 'lavozdelosmuertos@gmail.com';

              return (
                <div key={userItem.id} className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden transition-all">
                  <div className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-800 font-black shrink-0 shadow-2xs">
                        {(userItem.displayName || userItem.email || 'U')[0].toUpperCase()}
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-extrabold text-slate-800 text-sm">{userItem.displayName || 'Sin nombre'}</h4>
                          {isSelf && (
                            <span className="text-[10px] bg-rose-100 text-rose-800 font-black px-2 py-0.5 rounded-full">
                              TÚ (ADMIN)
                            </span>
                          )}
                          <span className="text-[10px] text-slate-400 font-mono">UID: {userItem.id.substring(0, 8)}...</span>
                        </div>
                        <p className="text-xs text-slate-500 font-medium">{userItem.email}</p>
                        <p className="text-[10px] text-slate-400 mt-0.5">
                          Registrado: {userItem.createdAt ? new Date(userItem.createdAt).toLocaleDateString() : 'N/D'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap self-end md:self-auto">
                      {/* Botón de Contraseña */}
                      <button
                        onClick={() => handleOpenPasswordModal(userItem)}
                        title="Generar nueva contraseña o enviar enlace de restablecimiento"
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-2xs active:scale-95"
                      >
                        <KeyRound size={14} className="text-amber-600" />
                        <span>Contraseña</span>
                      </button>

                      {/* Botón de Ver Contenidos */}
                      <button
                        onClick={() => toggleUserProjects(userItem.id)}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
                      >
                        <FileText size={14} className="text-slate-500" />
                        <span>Ver Contenidos</span>
                        {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </button>

                      {/* Botón de Borrar Cuenta */}
                      {!isSelf && (
                        <button
                          onClick={() => handleDeleteUserAccount(userItem)}
                          title="Eliminar cuenta y proyectos (RGPD / Medida de seguridad)"
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
                        >
                          <Trash2 size={14} />
                          <span>Borrar Cuenta</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Expanded Projects section */}
                  {isExpanded && (
                    <div className="bg-slate-50 border-t border-slate-200 p-4 pl-4 md:pl-16 space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-600 mb-2">
                        <span className="flex items-center gap-2">
                          <Sparkles size={14} className="text-amber-500" />
                          Librojuegos creados por {userItem.displayName || userItem.email}:
                        </span>
                        <span className="text-slate-400 font-normal">{projects.length} proyecto(s)</span>
                      </div>

                      {isLoadingProjs ? (
                        <div className="py-4 text-center text-slate-400 text-xs font-semibold flex items-center justify-center gap-2">
                          <Loader2 size={16} className="animate-spin text-amber-500" />
                          <span>Consultando proyectos...</span>
                        </div>
                      ) : projects.length === 0 ? (
                        <div className="py-3 text-slate-400 text-xs italic bg-white p-3 rounded-xl border border-dashed border-slate-200 text-center">
                          Este usuario no tiene librojuegos guardados en Firestore.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {projects.map(proj => (
                            <div key={proj.id} className="bg-white p-3.5 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs hover:border-amber-300 transition-colors">
                              <div>
                                <p className="font-extrabold text-xs text-slate-800 flex items-center gap-2">
                                  <span>{proj.name}</span>
                                  <span className={`text-[9px] uppercase font-black px-1.5 py-0.5 rounded ${proj.mode === 'pages' ? 'bg-amber-100 text-amber-700' : 'bg-indigo-100 text-indigo-700'}`}>
                                    {proj.mode}
                                  </span>
                                </p>
                                <p className="text-[10px] text-slate-400 mt-0.5">
                                  Última modificación: {new Date(proj.lastModified).toLocaleString()}
                                </p>
                              </div>

                              <div className="flex items-center gap-2 self-end sm:self-auto">
                                {/* EXPORTAR HTML DIRECTAMENTE */}
                                <button
                                  onClick={() => handleExportProjectHtml(proj, userItem)}
                                  title="Exportar y descargar el HTML interactivo ejecutable creado por este usuario"
                                  className="flex items-center gap-1 px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-xs font-bold transition-all cursor-pointer shadow-2xs active:scale-95"
                                >
                                  <Download size={13} className="text-emerald-600" />
                                  <span>Exportar HTML</span>
                                </button>

                                {/* ABRIR EN EL EDITOR */}
                                {onLoadProject && (
                                  <button
                                    onClick={() => onLoadProject(proj)}
                                    title="Cargar este librojuego en tu editor para revisarlo o editarlo"
                                    className="flex items-center gap-1 px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-lg text-xs font-bold transition-all cursor-pointer shadow-2xs active:scale-95"
                                  >
                                    <Play size={13} className="text-indigo-600" />
                                    <span>Abrir en Editor</span>
                                  </button>
                                )}

                                {/* ELIMINAR PROYECTO */}
                                <button
                                  onClick={() => handleDeleteProject(userItem.id, proj.id, proj.name)}
                                  title="Eliminar este contenido por seguridad o moderación"
                                  className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                >
                                  <Trash2 size={15} />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-8 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500 shrink-0">
          <span>Control de Administrador — Reglamento General de Protección de Datos (RGPD)</span>
          <button 
            onClick={onClose}
            className="px-5 py-2 bg-slate-800 hover:bg-slate-900 text-white font-bold rounded-xl transition-all cursor-pointer"
          >
            Cerrar Panel
          </button>
        </div>

      </div>

      {/* MODAL DE GENERACIÓN DE CONTRASEÑA Y RESTABLECIMIENTO */}
      {selectedUserForPassword && (
        <div 
          onClick={() => setSelectedUserForPassword(null)}
          className="fixed inset-0 z-[240] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-lg rounded-[2.5rem] overflow-hidden shadow-2xl flex flex-col p-7 border border-slate-200 animate-in zoom-in-95 duration-150 relative"
          >
            <button 
              onClick={() => setSelectedUserForPassword(null)}
              className="absolute right-6 top-6 p-2 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
            >
              <X size={20} />
            </button>

            {/* Header del Modal de Contraseñas */}
            <div className="flex items-start gap-3.5 mb-5">
              <div className="p-3 bg-amber-100 text-amber-700 rounded-2xl shrink-0 shadow-xs">
                <KeyRound size={24} />
              </div>
              <div>
                <h3 className="text-xl font-black text-slate-800">
                  Gestión de Contraseña
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Usuario: <strong className="text-slate-800">{selectedUserForPassword.displayName || 'Sin nombre'}</strong> ({selectedUserForPassword.email})
                </p>
              </div>
            </div>

            {/* Alertas */}
            {resetSuccessMessage && (
              <div className="mb-4 p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl text-xs font-semibold flex items-start gap-2.5">
                <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                <span>{resetSuccessMessage}</span>
              </div>
            )}

            {resetErrorMessage && (
              <div className="mb-4 p-3.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-2xl text-xs font-semibold flex items-start gap-2.5">
                <AlertTriangle size={16} className="text-rose-600 shrink-0 mt-0.5" />
                <span>{resetErrorMessage}</span>
              </div>
            )}

            {/* SECCIÓN 1: GENERADOR DE NUEVA CONTRASEÑA */}
            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200/80 mb-4 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-extrabold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <Lock size={13} className="text-amber-600" />
                  Nueva Contraseña Generada
                </label>
                <button
                  type="button"
                  onClick={handleRegeneratePassword}
                  className="text-xs text-amber-700 hover:text-amber-800 font-bold flex items-center gap-1 cursor-pointer hover:underline"
                >
                  <RefreshCw size={12} />
                  <span>Generar otra</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex-1 bg-white border border-slate-200 px-4 py-2.5 rounded-xl font-mono font-bold text-sm text-slate-900 tracking-wider select-all shadow-inner">
                  {generatedPassword}
                </div>
                <button
                  type="button"
                  onClick={handleCopyPassword}
                  className={`px-3.5 py-2.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1.5 shadow-xs ${
                    copiedPassword 
                      ? 'bg-emerald-600 text-white' 
                      : 'bg-amber-500 hover:bg-amber-600 text-white active:scale-95'
                  }`}
                >
                  {copiedPassword ? (
                    <>
                      <Check size={14} />
                      <span>¡Copiada!</span>
                    </>
                  ) : (
                    <>
                      <Copy size={14} />
                      <span>Copiar</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-[10px] text-slate-400 font-medium">
                  Contraseña segura de 12 caracteres (mayúsculas, números y símbolos)
                </span>
                <button
                  type="button"
                  onClick={handleCopyUserMessage}
                  className="text-[11px] text-indigo-600 hover:text-indigo-800 font-bold hover:underline cursor-pointer flex items-center gap-1"
                >
                  {copiedMessage ? '✓ Mensaje copiado' : 'Copiar mensaje para enviar al usuario'}
                </button>
              </div>
            </div>

            {/* SECCIÓN 2: ENVIAR ENLACE DE RESTABLECIMIENTO (FIREBASE AUTH) */}
            <div className="bg-indigo-50/50 p-4 rounded-2xl border border-indigo-100 mb-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-extrabold text-indigo-900">
                <Mail size={14} className="text-indigo-600" />
                <span>Restablecimiento Oficial por Correo Electrónico</span>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Envía al instante el enlace oficial de Firebase al correo del usuario (o ábrelo tú si tienes acceso al buzón durante tus pruebas) para asignar esta u otra contraseña nueva sin necesidad de conocer la contraseña anterior.
              </p>
              <button
                type="button"
                onClick={handleSendResetEmail}
                disabled={resetSending}
                className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 active:scale-98 text-white font-extrabold text-xs rounded-xl shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {resetSending ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <>
                    <Send size={14} />
                    <span>Enviar enlace de restablecimiento a {selectedUserForPassword.email}</span>
                  </>
                )}
              </button>
            </div>

            {/* Botón de Cerrar */}
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedUserForPassword(null)}
                className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs rounded-xl transition-all cursor-pointer"
              >
                Cerrar
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
};

