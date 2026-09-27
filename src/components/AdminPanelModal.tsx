import React, { useState, useEffect } from 'react';
import { 
  X, ShieldAlert, Trash2, RefreshCw, User as UserIcon, 
  FileText, Search, AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Loader2 
} from 'lucide-react';
import { 
  UserProfile, 
  CloudProjectRecord, 
  adminListAllUsers, 
  adminListUserProjects, 
  adminDeleteProject, 
  adminDeleteUserAccount 
} from '../../services/firebase';

interface AdminPanelModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNotice: (message: string) => void;
}

export const AdminPanelModal: React.FC<AdminPanelModalProps> = ({ isOpen, onClose, onNotice }) => {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  
  // Expanded user projects state: Record<userId, CloudProjectRecord[]>
  const [userProjects, setUserProjects] = useState<Record<string, CloudProjectRecord[]>>({});
  const [expandedUsers, setExpandedUsers] = useState<Record<string, boolean>>({});
  const [loadingProjects, setLoadingProjects] = useState<Record<string, boolean>>({});

  const [actionMessage, setActionMessage] = useState<string | null>(null);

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
        className="bg-white w-full max-w-4xl h-[85vh] rounded-[2.5rem] overflow-hidden shadow-2xl flex flex-col border border-slate-200 animate-in zoom-in-95 duration-200"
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
                lavozdelosmuertos@gmail.com — Moderación de contenidos y cumplimiento de Protección de Datos (RGPD)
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
                      <div className="w-10 h-10 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 font-bold shrink-0">
                        {(userItem.displayName || userItem.email || 'U')[0].toUpperCase()}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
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

                    <div className="flex items-center gap-2 self-end md:self-auto">
                      <button
                        onClick={() => toggleUserProjects(userItem.id)}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
                      >
                        <FileText size={14} className="text-slate-500" />
                        <span>Ver Contenidos</span>
                        {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </button>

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
                    <div className="bg-slate-50 border-t border-slate-200 p-4 pl-6 md:pl-16 space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-600 mb-2">
                        <span>Librojuegos / Proyectos en la Nube de este usuario:</span>
                        <span className="text-slate-400 font-normal">{projects.length} proyecto(s)</span>
                      </div>

                      {isLoadingProjs ? (
                        <div className="py-4 text-center text-slate-400 text-xs font-semibold flex items-center justify-center gap-2">
                          <Loader2 size={16} className="animate-spin text-amber-500" />
                          <span>Consultando proyectos...</span>
                        </div>
                      ) : projects.length === 0 ? (
                        <div className="py-3 text-slate-400 text-xs italic">
                          Este usuario no tiene librojuegos guardados en Firestore.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {projects.map(proj => (
                            <div key={proj.id} className="bg-white p-3 rounded-xl border border-slate-200 flex items-center justify-between shadow-2xs">
                              <div>
                                <p className="font-bold text-xs text-slate-800">{proj.name}</p>
                                <p className="text-[10px] text-slate-400">
                                  Modo: <span className="font-bold uppercase text-amber-600">{proj.mode}</span> • Modificado: {new Date(proj.lastModified).toLocaleString()}
                                </p>
                              </div>
                              <button
                                onClick={() => handleDeleteProject(userItem.id, proj.id, proj.name)}
                                title="Eliminar este contenido por seguridad"
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                              >
                                <Trash2 size={15} />
                              </button>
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
    </div>
  );
};
