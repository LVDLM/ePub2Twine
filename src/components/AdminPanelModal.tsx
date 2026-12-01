import React, { useState, useEffect } from 'react';
import { 
  X, ShieldAlert, Trash2, RefreshCw, User as UserIcon, 
  FileText, Search, AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Loader2,
  KeyRound, Download, Copy, Check, Send, Play, Sparkles, Lock, Mail, UserPlus, Wand2
} from 'lucide-react';
import { 
  UserProfile, 
  CloudProjectRecord, 
  ADMIN_EMAIL,
  adminListAllUsers, 
  adminListUserProjects, 
  adminDeleteProject, 
  adminDeleteUserAccount,
  adminSendPasswordReset,
  adminCreateStudentAccount,
  adminAssignStudentPassword,
  generateMemorablePassword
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

  // Password Assignment & Reset Modal State
  const [selectedUserForPassword, setSelectedUserForPassword] = useState<UserProfile | null>(null);
  const [assignedPasswordInput, setAssignedPasswordInput] = useState<string>('');
  const [assigningPassword, setAssigningPassword] = useState(false);
  const [assignProgress, setAssignProgress] = useState<string>('');
  const [passwordAssignedSuccess, setPasswordAssignedSuccess] = useState<string | null>(null);
  const [copiedPassword, setCopiedPassword] = useState(false);
  const [copiedMessage, setCopiedMessage] = useState(false);
  const [resetSending, setResetSending] = useState(false);
  const [resetSuccessMessage, setResetSuccessMessage] = useState<string | null>(null);
  const [resetErrorMessage, setResetErrorMessage] = useState<string | null>(null);
  const [showEmailResetOption, setShowEmailResetOption] = useState(false);

  // Create Student Modal State
  const [isCreateStudentOpen, setIsCreateStudentOpen] = useState(false);
  const [newStudentUsername, setNewStudentUsername] = useState('');
  const [newStudentEmail, setNewStudentEmail] = useState('');
  const [newStudentPassword, setNewStudentPassword] = useState(() => generateMemorablePassword());
  const [creatingStudent, setCreatingStudent] = useState(false);
  const [createStudentError, setCreateStudentError] = useState<string | null>(null);
  const [createdStudentSummary, setCreatedStudentSummary] = useState<{
    username: string;
    email: string;
    password: string;
  } | null>(null);
  const [copiedCreatedCard, setCopiedCreatedCard] = useState(false);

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
    setAssignedPasswordInput(generateMemorablePassword());
    setAssigningPassword(false);
    setAssignProgress('');
    setPasswordAssignedSuccess(null);
    setCopiedPassword(false);
    setCopiedMessage(false);
    setResetSuccessMessage(null);
    setResetErrorMessage(null);
    setShowEmailResetOption(false);
  };

  const handleRegeneratePassword = () => {
    setAssignedPasswordInput(generateMemorablePassword());
    setPasswordAssignedSuccess(null);
    setResetErrorMessage(null);
    setCopiedPassword(false);
    setCopiedMessage(false);
  };

  const handleCopyPassword = () => {
    navigator.clipboard.writeText(assignedPasswordInput);
    setCopiedPassword(true);
    setTimeout(() => setCopiedPassword(false), 2000);
  };

  const handleCopyUserMessage = () => {
    if (!selectedUserForPassword) return;
    const msg = `Acceso a ePub2Twine\nUsuario: ${selectedUserForPassword.displayName || 'Autor'}\nCorreo: ${selectedUserForPassword.email}\nContraseña: ${assignedPasswordInput}`;
    navigator.clipboard.writeText(msg);
    setCopiedMessage(true);
    setTimeout(() => setCopiedMessage(false), 2500);
  };

  const handleAssignPasswordDirect = async () => {
    if (!selectedUserForPassword) return;
    const cleanPass = assignedPasswordInput.trim();
    if (cleanPass.length < 6) {
      setResetErrorMessage('La contraseña debe tener al menos 6 caracteres para poder activarse.');
      return;
    }

    setAssigningPassword(true);
    setAssignProgress('Iniciando actualización de contraseña...');
    setResetErrorMessage(null);
    setPasswordAssignedSuccess(null);
    setResetSuccessMessage(null);

    const oldUid = selectedUserForPassword.id;
    try {
      const updatedUser = await adminAssignStudentPassword(
        selectedUserForPassword,
        cleanPass,
        (step) => setAssignProgress(step)
      );

      setUsers(prev => prev.map(u => (u.id === oldUid ? updatedUser : u)));
      setUserProjects(prev => {
        if (!prev[oldUid]) return prev;
        const copy = { ...prev };
        copy[updatedUser.id] = copy[oldUid].map(p => ({ ...p, ownerId: updatedUser.id }));
        delete copy[oldUid];
        return copy;
      });
      setExpandedUsers(prev => {
        if (!prev[oldUid]) return prev;
        const copy = { ...prev };
        copy[updatedUser.id] = true;
        delete copy[oldUid];
        return copy;
      });

      setSelectedUserForPassword(updatedUser);
      setPasswordAssignedSuccess(
        `¡Contraseña "${cleanPass}" activada con éxito para ${updatedUser.displayName || updatedUser.email}! Ya puede iniciar sesión con su nombre de usuario o su correo.`
      );
      onNotice(`Nueva contraseña asignada a ${updatedUser.displayName || updatedUser.email}`);
    } catch (err: any) {
      console.error('Error al asignar contraseña:', err);
      setResetErrorMessage(err?.message || 'No se pudo asignar la nueva contraseña.');
    } finally {
      setAssigningPassword(false);
      setAssignProgress('');
    }
  };

  const handleSendResetEmail = async () => {
    if (!selectedUserForPassword) return;
    setResetSending(true);
    setResetErrorMessage(null);
    setResetSuccessMessage(null);
    try {
      const targetEmail = selectedUserForPassword.authEmail || selectedUserForPassword.email;
      await adminSendPasswordReset(targetEmail);
      setResetSuccessMessage(`Enlace oficial enviado a ${selectedUserForPassword.email}.`);
      onNotice(`Enlace de restablecimiento enviado a ${selectedUserForPassword.email}`);
    } catch (err: any) {
      console.error(err);
      setResetErrorMessage(err.message || 'Error al enviar el correo de restablecimiento.');
    } finally {
      setResetSending(false);
    }
  };

  // Modal crear cuenta de alumno
  const handleOpenCreateStudent = () => {
    setNewStudentUsername('');
    setNewStudentEmail('');
    setNewStudentPassword(generateMemorablePassword());
    setCreateStudentError(null);
    setCreatedStudentSummary(null);
    setCopiedCreatedCard(false);
    setIsCreateStudentOpen(true);
  };

  const handleCreateStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateStudentError(null);
    setCreatingStudent(true);
    try {
      const created = await adminCreateStudentAccount({
        username: newStudentUsername,
        email: newStudentEmail,
        password: newStudentPassword,
      });
      setUsers(prev => [created, ...prev]);
      setCreatedStudentSummary({
        username: created.displayName,
        email: created.email,
        password: newStudentPassword.trim(),
      });
      onNotice(`Cuenta creada para ${created.displayName}`);
    } catch (err: any) {
      console.error('Error al crear cuenta de alumno:', err);
      setCreateStudentError(err?.message || 'No se pudo crear la cuenta.');
    } finally {
      setCreatingStudent(false);
    }
  };

  const handleCopyCreatedCredentials = () => {
    if (!createdStudentSummary) return;
    const text = `Acceso a ePub2Twine\nUsuario: ${createdStudentSummary.username}\nCorreo: ${createdStudentSummary.email}\nContraseña: ${createdStudentSummary.password}`;
    navigator.clipboard.writeText(text);
    setCopiedCreatedCard(true);
    setTimeout(() => setCopiedCreatedCard(false), 2500);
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
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="text-xs text-slate-500 font-bold tabular-nums mr-1">
              {filteredUsers.length} usuario(s) registrados
            </span>
            <button
              onClick={handleOpenCreateStudent}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-extrabold transition-all shadow-xs cursor-pointer active:scale-95 whitespace-nowrap"
            >
              <UserPlus size={14} />
              <span>Crear cuenta</span>
            </button>
            <button
              onClick={loadUsers}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer active:scale-95 whitespace-nowrap"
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
              const isSelf = userItem.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();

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
                          <span className="text-[11px] text-slate-400">
                            {userItem.authProvider === 'google' ? 'Google · ' : ''}UID {userItem.id.substring(0, 8)}
                          </span>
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

      {/* MODAL DE ASIGNACIÓN DIRECTA DE CONTRASEÑA */}
      {selectedUserForPassword && (
        <div 
          onClick={() => { if (!assigningPassword) setSelectedUserForPassword(null); }}
          className="fixed inset-0 z-[240] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-lg rounded-[2.5rem] overflow-hidden shadow-2xl flex flex-col p-7 border border-slate-200 animate-in zoom-in-95 duration-150 relative max-h-[90vh] overflow-y-auto custom-scrollbar"
          >
            <button 
              onClick={() => setSelectedUserForPassword(null)}
              disabled={assigningPassword}
              className="absolute right-6 top-6 p-2 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer disabled:opacity-40"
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
                  Asignar Nueva Contraseña
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Alumno: <strong className="text-slate-800">{selectedUserForPassword.displayName || 'Sin nombre'}</strong> · {selectedUserForPassword.email}
                </p>
              </div>
            </div>

            {/* Alertas */}
            {passwordAssignedSuccess && (
              <div className="mb-4 p-4 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl text-xs font-semibold space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                  <span>{passwordAssignedSuccess}</span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyUserMessage}
                  className="w-full py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedMessage ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedMessage ? '¡Ficha copiada al portapapeles!' : 'Copiar ficha de acceso (Usuario + Contraseña)'}</span>
                </button>
              </div>
            )}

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

            {selectedUserForPassword.authProvider === 'google' ? (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-600 mb-5 leading-relaxed">
                Esta cuenta inicia sesión mediante <strong>Continuar con Google</strong> y no utiliza contraseña local de ePub2Twine.
              </div>
            ) : selectedUserForPassword.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase() ? (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-600 mb-5 leading-relaxed">
                Esta es tu cuenta de administrador principal. Para cambiar su contraseña utiliza el enlace oficial por correo electrónico de abajo.
              </div>
            ) : (
              /* SECCIÓN 1: ASIGNACIÓN DIRECTA DE CONTRASEÑA FÁCIL */
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 mb-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5">
                    <Lock size={13} className="text-amber-600" />
                    <span>Nueva contraseña fácil (editable)</span>
                  </label>
                  <button
                    type="button"
                    disabled={assigningPassword}
                    onClick={handleRegeneratePassword}
                    className="text-xs text-amber-700 hover:text-amber-900 font-bold flex items-center gap-1 cursor-pointer hover:underline disabled:opacity-50"
                  >
                    <Wand2 size={12} />
                    <span>Generar otra fácil</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={assignedPasswordInput}
                    disabled={assigningPassword}
                    onChange={(e) => {
                      setAssignedPasswordInput(e.target.value);
                      setPasswordAssignedSuccess(null);
                      setResetErrorMessage(null);
                    }}
                    placeholder="Ej. DragonAzul24"
                    className="flex-1 bg-white border border-slate-200 px-4 py-2.5 rounded-xl font-mono font-bold text-sm text-slate-900 tracking-wide outline-none focus:border-amber-500 shadow-inner"
                  />
                  <button
                    type="button"
                    disabled={assigningPassword}
                    onClick={handleCopyPassword}
                    title="Copiar contraseña"
                    className={`px-3.5 py-2.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1.5 shadow-xs ${
                      copiedPassword 
                        ? 'bg-emerald-600 text-white' 
                        : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                    }`}
                  >
                    {copiedPassword ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copiedPassword ? 'Copiada' : 'Copiar'}</span>
                  </button>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>Formato recomendado: dos palabras + número (mín. 6 caracteres)</span>
                  <span className={`font-bold tabular-nums ${assignedPasswordInput.trim().length >= 6 ? 'text-emerald-700' : 'text-rose-600'}`}>
                    {assignedPasswordInput.trim().length} car.
                  </span>
                </div>

                {assignProgress && (
                  <div className="p-2.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl text-xs font-bold flex items-center gap-2">
                    <Loader2 size={14} className="animate-spin shrink-0 text-amber-600" />
                    <span>{assignProgress}</span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleAssignPasswordDirect}
                  disabled={assigningPassword || assignedPasswordInput.trim().length < 6}
                  className="w-full py-3 px-4 bg-amber-500 hover:bg-amber-600 active:scale-98 text-white font-extrabold text-xs rounded-xl shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {assigningPassword ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      <span>Activando contraseña...</span>
                    </>
                  ) : (
                    <>
                      <KeyRound size={15} />
                      <span>Asignar contraseña a la cuenta</span>
                    </>
                  )}
                </button>

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Al pulsar asignar, esta clave quedará activa de inmediato y el alumno conservará su usuario, su correo y todas sus historias guardadas.
                </p>
              </div>
            )}

            {/* SECCIÓN 2: ENLACE POR CORREO (OPCIONAL PARA CUENTAS CON BUZÓN REAL) */}
            <div className="border border-slate-200 rounded-2xl overflow-hidden mb-5">
              <button
                type="button"
                onClick={() => setShowEmailResetOption(prev => !prev)}
                className="w-full px-4 py-3 bg-white hover:bg-slate-50 flex items-center justify-between text-xs font-bold text-slate-600 cursor-pointer transition-colors"
              >
                <span className="flex items-center gap-2">
                  <Mail size={14} className="text-indigo-600" />
                  <span>Opción alternativa: enviar enlace por correo real</span>
                </span>
                {showEmailResetOption ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
              {showEmailResetOption && (
                <div className="px-4 pb-4 pt-2 bg-indigo-50/40 border-t border-slate-200 space-y-2.5">
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Útil únicamente si la cuenta utiliza una dirección de correo electrónico real con bandeja de entrada accesible.
                  </p>
                  <button
                    type="button"
                    onClick={handleSendResetEmail}
                    disabled={resetSending || assigningPassword}
                    className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {resetSending ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <>
                        <Send size={13} />
                        <span>Enviar enlace a {selectedUserForPassword.email}</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>

            {/* Botón de Cerrar */}
            <div className="flex justify-end">
              <button
                type="button"
                disabled={assigningPassword}
                onClick={() => setSelectedUserForPassword(null)}
                className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs rounded-xl transition-all cursor-pointer disabled:opacity-50"
              >
                Cerrar
              </button>
            </div>

          </div>
        </div>
      )}

      {/* MODAL CREAR CUENTA DE ALUMNO */}
      {isCreateStudentOpen && (
        <div
          onClick={() => { if (!creatingStudent) setIsCreateStudentOpen(false); }}
          className="fixed inset-0 z-[240] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-md rounded-[2.5rem] overflow-hidden shadow-2xl flex flex-col p-7 border border-slate-200 animate-in zoom-in-95 duration-150 relative"
          >
            <button
              onClick={() => setIsCreateStudentOpen(false)}
              disabled={creatingStudent}
              className="absolute right-6 top-6 p-2 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer disabled:opacity-40"
            >
              <X size={20} />
            </button>

            <div className="flex items-start gap-3.5 mb-5">
              <div className="p-3 bg-amber-100 text-amber-700 rounded-2xl shrink-0">
                <UserPlus size={22} />
              </div>
              <div>
                <h3 className="text-xl font-black text-slate-800">Crear Cuenta de Alumno</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Registra un estudiante con contraseña fácil sin cerrar tu sesión.
                </p>
              </div>
            </div>

            {createStudentError && (
              <div className="mb-4 p-3.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-2xl text-xs font-semibold flex items-start gap-2.5">
                <AlertTriangle size={16} className="text-rose-600 shrink-0 mt-0.5" />
                <span>{createStudentError}</span>
              </div>
            )}

            {createdStudentSummary ? (
              <div className="space-y-4">
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl space-y-2 text-xs text-emerald-900">
                  <div className="flex items-center gap-2 font-extrabold text-sm">
                    <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                    <span>Cuenta creada y lista para entrar</span>
                  </div>
                  <div className="bg-white border border-emerald-200 rounded-xl p-3 space-y-1 text-slate-700">
                    <p><strong>Usuario:</strong> {createdStudentSummary.username}</p>
                    <p><strong>Correo:</strong> {createdStudentSummary.email}</p>
                    <p><strong>Contraseña:</strong> <span className="font-mono font-bold text-slate-900">{createdStudentSummary.password}</span></p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleCopyCreatedCredentials}
                  className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  {copiedCreatedCard ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedCreatedCard ? '¡Ficha copiada!' : 'Copiar ficha de acceso para el alumno'}</span>
                </button>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleOpenCreateStudent}
                    className="px-4 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold text-xs rounded-xl transition-all cursor-pointer"
                  >
                    Crear otro alumno
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsCreateStudentOpen(false)}
                    className="px-5 py-2.5 bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs rounded-xl transition-all cursor-pointer"
                  >
                    Listo
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCreateStudentSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Nombre de usuario
                  </label>
                  <input
                    type="text"
                    required
                    value={newStudentUsername}
                    onChange={(e) => setNewStudentUsername(e.target.value)}
                    placeholder="Ej. LucasClase"
                    className="w-full bg-slate-50 border border-slate-200 text-sm px-4 py-2.5 rounded-xl outline-none focus:border-amber-500 focus:bg-white text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Correo (real o ficticio de aula)
                  </label>
                  <input
                    type="email"
                    required
                    value={newStudentEmail}
                    onChange={(e) => setNewStudentEmail(e.target.value)}
                    placeholder="Ej. lucas@clase.es"
                    className="w-full bg-slate-50 border border-slate-200 text-sm px-4 py-2.5 rounded-xl outline-none focus:border-amber-500 focus:bg-white text-slate-800"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Contraseña fácil
                    </label>
                    <button
                      type="button"
                      onClick={() => setNewStudentPassword(generateMemorablePassword())}
                      className="text-xs text-amber-700 hover:text-amber-900 font-bold flex items-center gap-1 cursor-pointer hover:underline"
                    >
                      <Wand2 size={12} />
                      <span>Generar otra fácil</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={newStudentPassword}
                    onChange={(e) => setNewStudentPassword(e.target.value)}
                    placeholder="Ej. DragonAzul24"
                    className="w-full bg-slate-50 border border-slate-200 text-sm px-4 py-2.5 rounded-xl font-mono font-bold outline-none focus:border-amber-500 focus:bg-white text-slate-900"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    Mínimo 6 caracteres. Fácil de leer y recordar.
                  </p>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    disabled={creatingStudent}
                    onClick={() => setIsCreateStudentOpen(false)}
                    className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition-all cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={creatingStudent}
                    className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-white font-extrabold text-xs rounded-xl shadow-sm transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {creatingStudent ? <Loader2 size={15} className="animate-spin" /> : <UserPlus size={15} />}
                    <span>{creatingStudent ? 'Creando cuenta...' : 'Crear cuenta de alumno'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

    </div>
  );
};

