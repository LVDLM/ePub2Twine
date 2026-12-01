import React, { useState, useEffect, useRef } from 'react';
import {
  X, User as UserIcon, HardDrive, Upload, Trash2, Copy, Check,
  Globe, Lock, RefreshCw, Loader2, Image as ImageIcon, LogOut,
  AlertTriangle, PlusCircle, FolderOpen, Pencil, Info, Folder, Link2
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  DriveImageFile,
  DriveFolder,
  DRIVE_APP_FOLDER_NAME,
  DRIVE_GENERAL_FOLDER_LABEL,
  listDriveLibrary,
  getOrCreateProjectFolder,
  sanitizeDriveFolderName,
  uploadDriveImage,
  copyDriveImageToFolder,
  setDriveFilePublic,
  deleteDriveImage,
  fetchDriveImageBlob,
  getDrivePublicUrl,
  isDriveFilePublic,
  DriveAuthError
} from '../../services/googleDrive';

interface PendingDriveUpload {
  id: string;
  file: File;
  customStem: string;
  originalExt: string;
  previewUrl: string;
}

interface UserProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  isAdminUser: boolean;
  driveAccessToken: string | null;
  activeProjectName?: string | null;
  onConnectDrive: () => Promise<string | null>;
  onLogout: () => void;
  onDeleteAccount: () => void;
  onNotice: (msg: string) => void;
  // Modo selector opcional cuando se abre desde el editor o pestaña Multimedia
  pickerContext?: {
    mode: 'passage' | 'mapping' | 'library';
    targetLabel?: string;
  } | null;
  onSelectImageForProject?: (file: DriveImageFile, makePublicFirst?: boolean) => Promise<void> | void;
  onDriveImagesLoaded?: (files: DriveImageFile[], previewUrls: Record<string, string>) => void;
}

export const UserProfileModal: React.FC<UserProfileModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  isAdminUser,
  driveAccessToken,
  activeProjectName,
  onConnectDrive,
  onLogout,
  onDeleteAccount,
  onNotice,
  pickerContext,
  onSelectImageForProject,
  onDriveImagesLoaded
}) => {
  const [driveFiles, setDriveFiles] = useState<DriveImageFile[]>([]);
  const [driveFolders, setDriveFolders] = useState<DriveFolder[]>([]);
  const [rootFolderId, setRootFolderId] = useState<string | null>(null);
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [uploadTargetMode, setUploadTargetMode] = useState<'project' | 'general'>('project');
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const [loadingList, setLoadingList] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string>('');
  const [pendingUploads, setPendingUploads] = useState<PendingDriveUpload[]>([]);
  const [optimizeWebP, setOptimizeWebP] = useState(false);
  const [makePublicOnUpload, setMakePublicOnUpload] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteFile, setConfirmDeleteFile] = useState<DriveImageFile | null>(null);

  // Diálogo de reutilización (Copiar a carpeta del proyecto vs Solo enlazar)
  const [reuseCandidateFile, setReuseCandidateFile] = useState<DriveImageFile | null>(null);
  const [reuseCopyName, setReuseCopyName] = useState<string>('');
  const [reuseBusy, setReuseBusy] = useState<boolean>(false);

  const sanitizedProjectName = activeProjectName ? sanitizeDriveFolderName(activeProjectName) : null;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const objectUrlsRef = useRef<string[]>([]);
  const pendingUploadsRef = useRef<PendingDriveUpload[]>([]);
  pendingUploadsRef.current = pendingUploads;

  useEffect(() => {
    return () => {
      objectUrlsRef.current.forEach(u => URL.revokeObjectURL(u));
      objectUrlsRef.current = [];
      pendingUploadsRef.current.forEach(p => URL.revokeObjectURL(p.previewUrl));
    };
  }, []);

  useEffect(() => {
    if (isOpen) {
      setFolderFilter(sanitizedProjectName ? 'current_project' : 'all');
      setUploadTargetMode(sanitizedProjectName ? 'project' : 'general');
      setReuseCandidateFile(null);
    }
  }, [isOpen, sanitizedProjectName]);

  useEffect(() => {
    if (isOpen && driveAccessToken) {
      loadGallery(driveAccessToken);
    }
  }, [isOpen, driveAccessToken]);

  const loadGallery = async (token: string) => {
    setLoadingList(true);
    setErrorMsg(null);
    try {
      const library = await listDriveLibrary(token);
      setRootFolderId(library.rootFolderId);
      setDriveFolders(library.folders);
      setDriveFiles(library.files);

      // Cargar miniaturas de forma autenticada en memoria
      const nextThumbs: Record<string, string> = { ...thumbnails };
      const toFetch = library.files.filter(f => !nextThumbs[f.id]);
      await Promise.all(
        toFetch.slice(0, 40).map(async (f) => {
          try {
            const blob = await fetchDriveImageBlob(token, f.id);
            const url = URL.createObjectURL(blob);
            objectUrlsRef.current.push(url);
            nextThumbs[f.id] = url;
          } catch (e) {
            // Ignorar fallo puntual de miniatura
          }
        })
      );
      setThumbnails(nextThumbs);
      if (onDriveImagesLoaded) {
        onDriveImagesLoaded(library.files, nextThumbs);
      }
    } catch (err: any) {
      console.error(err);
      if (err instanceof DriveAuthError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(err.message || 'No se pudieron cargar las imágenes de tu Google Drive.');
      }
    } finally {
      setLoadingList(false);
    }
  };

  const handleConnect = async () => {
    setConnecting(true);
    setErrorMsg(null);
    try {
      const token = await onConnectDrive();
      if (token) {
        await loadGallery(token);
      }
    } catch (err: any) {
      if (err?.code !== 'auth/popup-closed-by-user') {
        setErrorMsg(err?.message || 'No se pudo conectar con Google Drive.');
      }
    } finally {
      setConnecting(false);
    }
  };

  const handleSelectFilesForUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files || []) as File[];
    if (!selectedFiles.length) return;

    const staged: PendingDriveUpload[] = selectedFiles.map((file, idx) => {
      const extMatch = file.name.match(/(\.[^.]+)$/);
      const originalExt = extMatch ? extMatch[1] : '';
      const stem = originalExt ? file.name.slice(0, -originalExt.length) : file.name;
      return {
        id: `${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
        file,
        customStem: stem,
        originalExt,
        previewUrl: URL.createObjectURL(file),
      };
    });

    setErrorMsg(null);
    setPendingUploads(prev => [...prev, ...staged]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleRenamePendingUpload = (id: string, newStem: string) => {
    setPendingUploads(prev => prev.map(item => (item.id === id ? { ...item, customStem: newStem } : item)));
  };

  const handleRemovePendingUpload = (id: string) => {
    setPendingUploads(prev => {
      const target = prev.find(p => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter(p => p.id !== id);
    });
  };

  const handleClearPendingUploads = () => {
    pendingUploads.forEach(p => URL.revokeObjectURL(p.previewUrl));
    setPendingUploads([]);
  };

  const handleConfirmUploadFiles = async () => {
    if (!pendingUploads.length || !driveAccessToken) return;

    setUploading(true);
    setErrorMsg(null);
    let uploadedCount = 0;

    try {
      let targetFolderId: string | undefined = rootFolderId || undefined;
      if (uploadTargetMode === 'project' && sanitizedProjectName) {
        setUploadProgress(`Preparando carpeta "${sanitizedProjectName}"...`);
        targetFolderId = await getOrCreateProjectFolder(driveAccessToken, sanitizedProjectName);
      }

      for (let i = 0; i < pendingUploads.length; i++) {
        const item = pendingUploads[i];
        const cleanStem = item.customStem.replace(/[/\\?%*:|"<>]/g, '_').trim() || item.file.name.replace(/\.[^.]+$/, '');
        const customName = `${cleanStem}${item.originalExt}`;
        const finalDisplayName = optimizeWebP && item.file.type !== 'image/gif' && item.file.type !== 'image/svg+xml'
          ? `${cleanStem}.webp`
          : customName;

        setUploadProgress(`Subiendo ${i + 1} de ${pendingUploads.length}: ${finalDisplayName}`);
        await uploadDriveImage(driveAccessToken, item.file, {
          makePublic: makePublicOnUpload,
          optimizeWebP,
          customName,
          targetFolderId,
        });
        uploadedCount++;
      }
      handleClearPendingUploads();
      onNotice(`${uploadedCount} imagen(es) guardada(s) en tu Google Drive.`);
      await loadGallery(driveAccessToken);
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err?.message || 'Error al subir imágenes a Google Drive.');
    } finally {
      setUploading(false);
      setUploadProgress('');
    }
  };

  const handleTogglePublicAndCopy = async (file: DriveImageFile) => {
    if (!driveAccessToken) return;
    setBusyFileId(file.id);
    setErrorMsg(null);
    try {
      let updatedFile = file;
      if (!isDriveFilePublic(file)) {
        await setDriveFilePublic(driveAccessToken, file.id);
        updatedFile = { ...file, shared: true, permissions: [{ id: 'anyoneWithLink', type: 'anyone', role: 'reader' }] };
        setDriveFiles(prev => prev.map(f => f.id === file.id ? updatedFile : f));
      }
      const url = getDrivePublicUrl(file.id);
      await navigator.clipboard.writeText(url);
      setCopiedId(file.id);
      setTimeout(() => setCopiedId(null), 2200);
      onNotice(`Enlace directo de "${file.name}" copiado al portapapeles.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'No se pudo activar el enlace público.');
    } finally {
      setBusyFileId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteFile || !driveAccessToken) return;
    const target = confirmDeleteFile;
    setBusyFileId(target.id);
    setErrorMsg(null);
    try {
      await deleteDriveImage(driveAccessToken, target.id);
      setDriveFiles(prev => prev.filter(f => f.id !== target.id));
      setConfirmDeleteFile(null);
      onNotice(`"${target.name}" eliminada de tu Google Drive.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al eliminar la imagen de Google Drive.');
    } finally {
      setBusyFileId(null);
    }
  };

  const currentProjectFolder = sanitizedProjectName
    ? driveFolders.find(f => f.name.toLowerCase() === sanitizedProjectName.toLowerCase()) || null
    : null;

  const currentProjectFileCount = currentProjectFolder
    ? driveFiles.filter(f => f.folderId === currentProjectFolder.id).length
    : 0;
  const generalFileCount = rootFolderId
    ? driveFiles.filter(f => f.folderId === rootFolderId).length
    : 0;

  const filteredDriveFiles = (() => {
    if (folderFilter === 'all') return driveFiles;
    if (folderFilter === 'current_project') {
      return currentProjectFolder ? driveFiles.filter(f => f.folderId === currentProjectFolder.id) : [];
    }
    if (folderFilter === 'general') {
      return rootFolderId ? driveFiles.filter(f => f.folderId === rootFolderId) : [];
    }
    return driveFiles.filter(f => f.folderId === folderFilter);
  })();

  const handleUseInProject = async (file: DriveImageFile) => {
    if (!onSelectImageForProject) return;

    const isAlreadyInCurrentProject = !!currentProjectFolder && file.folderId === currentProjectFolder.id;
    if (sanitizedProjectName && !isAlreadyInCurrentProject) {
      setReuseCandidateFile(file);
      setReuseCopyName(file.name);
      return;
    }

    setBusyFileId(file.id);
    try {
      await onSelectImageForProject(file, false);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'No se pudo vincular la imagen al proyecto.');
    } finally {
      setBusyFileId(null);
    }
  };

  const handleConfirmCopyAndUse = async () => {
    if (!reuseCandidateFile || !onSelectImageForProject || !driveAccessToken || !sanitizedProjectName) return;
    setReuseBusy(true);
    setErrorMsg(null);
    try {
      const targetFolderId = await getOrCreateProjectFolder(driveAccessToken, sanitizedProjectName);
      const copiedFile = await copyDriveImageToFolder(
        driveAccessToken,
        reuseCandidateFile.id,
        targetFolderId,
        {
          newName: reuseCopyName.trim() || reuseCandidateFile.name,
          makePublic: isDriveFilePublic(reuseCandidateFile) || makePublicOnUpload,
        }
      );
      copiedFile.folderName = sanitizedProjectName;

      const sourceThumb = thumbnails[reuseCandidateFile.id];
      const nextFiles = [copiedFile, ...driveFiles];
      setDriveFiles(nextFiles);
      if (sourceThumb) {
        const nextThumbs = { ...thumbnails, [copiedFile.id]: sourceThumb };
        setThumbnails(nextThumbs);
        onDriveImagesLoaded?.(nextFiles, nextThumbs);
      }

      await onSelectImageForProject(copiedFile, false);
      setReuseCandidateFile(null);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'No se pudo copiar la imagen a la carpeta del proyecto.');
    } finally {
      setReuseBusy(false);
    }
  };

  const handleConfirmLinkOnly = async () => {
    if (!reuseCandidateFile || !onSelectImageForProject) return;
    setReuseBusy(true);
    setErrorMsg(null);
    try {
      await onSelectImageForProject(reuseCandidateFile, false);
      setReuseCandidateFile(null);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'No se pudo enlazar la imagen al proyecto.');
    } finally {
      setReuseBusy(false);
    }
  };

  const formatBytes = (sizeStr?: string) => {
    const bytes = Number(sizeStr || 0);
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[225] bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4 md:p-6 animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full max-w-4xl max-h-[90vh] rounded-[2.5rem] overflow-hidden shadow-2xl flex flex-col border border-slate-200 animate-in zoom-in-95 duration-200 relative"
      >
        {/* Header */}
        <div className="px-7 py-5 bg-gradient-to-r from-amber-50 via-white to-slate-50 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3.5">
            {currentUser?.photoURL ? (
              <img src={currentUser.photoURL} alt={currentUser.displayName || ''} className="w-12 h-12 rounded-2xl border border-amber-200 shadow-xs" />
            ) : (
              <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center font-black text-lg border border-amber-200">
                {(currentUser?.displayName || currentUser?.email || 'U')[0].toUpperCase()}
              </div>
            )}
            <div>
              <h3 className="text-lg font-black text-slate-800 flex items-center gap-2">
                <span>
                  {pickerContext?.mode === 'passage'
                    ? `Insertar imagen en ${pickerContext.targetLabel || 'pasaje'}`
                    : pickerContext?.mode === 'mapping'
                      ? `Elegir imagen para "${pickerContext.targetLabel}"`
                      : 'Mi Perfil y Almacenamiento Personal'}
                </span>
              </h3>
              <p className="text-xs text-slate-500 font-medium">
                {currentUser
                  ? `${currentUser.displayName || 'Autor'} • ${currentUser.email}`
                  : 'Conecta tu cuenta de Google Drive para guardar tus propias imágenes'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 md:p-7 space-y-6 custom-scrollbar">
          {errorMsg && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl text-xs font-semibold flex items-start gap-2.5">
              <AlertTriangle size={16} className="text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Bloque Google Drive */}
          <div className="bg-slate-50/80 border border-slate-200 rounded-3xl p-5 md:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="p-2.5 bg-white border border-slate-200 rounded-2xl shadow-xs text-amber-600 shrink-0">
                  <HardDrive size={22} />
                </div>
                <div>
                  <h4 className="font-extrabold text-slate-800 text-sm flex items-center gap-2">
                    <span>Galería en tu Google Drive</span>
                    {driveAccessToken ? (
                      <span className="text-[10px] bg-emerald-100 text-emerald-800 font-black px-2 py-0.5 rounded-full">
                        Conectado
                      </span>
                    ) : (
                      <span className="text-[10px] bg-slate-200 text-slate-600 font-bold px-2 py-0.5 rounded-full">
                        Sin conectar
                      </span>
                    )}
                  </h4>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Tus ilustraciones se organizan dentro de <strong>"{DRIVE_APP_FOLDER_NAME}"</strong> en subcarpetas por cada proyecto. También puedes explorar carpetas anteriores para copiar o enlazar imágenes ya subidas.
                  </p>
                </div>
              </div>

              {driveAccessToken && (
                <button
                  type="button"
                  onClick={() => loadGallery(driveAccessToken)}
                  disabled={loadingList}
                  className="px-3.5 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-2xs cursor-pointer shrink-0 self-start sm:self-center"
                >
                  <RefreshCw size={13} className={loadingList ? 'animate-spin' : ''} />
                  <span>Actualizar</span>
                </button>
              )}
            </div>

            {!driveAccessToken ? (
              <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center space-y-4">
                <FolderOpen size={36} className="mx-auto text-amber-500 opacity-80" />
                <div className="max-w-md mx-auto space-y-1">
                  <p className="text-sm font-bold text-slate-800">Conecta tu carpeta personal de imágenes</p>
                  <p className="text-xs text-slate-500">
                    Sube tus ilustraciones a tu Drive una vez y úsalas en cualquier historia, eligiendo al exportar entre imágenes enlazadas o descargarlas todas en un paquete ZIP junto al HTML.
                  </p>
                </div>
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={handleConnect}
                    disabled={connecting}
                    className="inline-flex items-center gap-3 px-5 py-2.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer active:scale-98 disabled:opacity-60"
                  >
                    {connecting ? (
                      <Loader2 size={16} className="animate-spin text-amber-600" />
                    ) : (
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48">
                        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                      </svg>
                    )}
                    <span>{connecting ? 'Conectando...' : 'Conectar Google Drive'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Zona de subida */}
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                        <input
                          type="checkbox"
                          checked={makePublicOnUpload}
                          onChange={(e) => setMakePublicOnUpload(e.target.checked)}
                          className="rounded text-amber-600 focus:ring-amber-500 cursor-pointer"
                        />
                        <span>Permitir enlace directo al subir (público)</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                        <input
                          type="checkbox"
                          checked={optimizeWebP}
                          onChange={(e) => setOptimizeWebP(e.target.checked)}
                          className="rounded text-amber-600 focus:ring-amber-500 cursor-pointer"
                        />
                        <span>Optimizar peso (WebP)</span>
                      </label>
                    </div>

                    <div>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        multiple
                        onChange={handleSelectFilesForUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() => fileInputRef.current?.click()}
                        className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-extrabold flex items-center gap-2 shadow-sm transition-all cursor-pointer active:scale-95 disabled:opacity-60"
                      >
                        {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                        <span>{pendingUploads.length > 0 ? 'Añadir más imágenes' : 'Seleccionar Imágenes'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Selector de carpeta destino al subir */}
                  {sanitizedProjectName && (
                    <div className="flex flex-wrap items-center gap-2 text-xs pt-0.5">
                      <span className="font-bold text-slate-600 flex items-center gap-1.5">
                        <Folder size={13} className="text-amber-600" />
                        <span>Guardar subida en:</span>
                      </span>
                      <div className="inline-flex bg-slate-100 p-0.5 rounded-xl border border-slate-200">
                        <button
                          type="button"
                          onClick={() => setUploadTargetMode('project')}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                            uploadTargetMode === 'project'
                              ? 'bg-white text-amber-900 shadow-2xs'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          Proyecto: {sanitizedProjectName}
                        </button>
                        <button
                          type="button"
                          onClick={() => setUploadTargetMode('general')}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                            uploadTargetMode === 'general'
                              ? 'bg-white text-slate-900 shadow-2xs'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          {DRIVE_GENERAL_FOLDER_LABEL}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Recordatorio de nombres descriptivos */}
                  <div className="flex items-start gap-2 text-[11px] text-slate-600 bg-amber-50/70 border border-amber-200/80 rounded-xl px-3 py-2">
                    <Info size={14} className="text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Consejo:</strong> usa nombres descriptivos en tus archivos (por ejemplo, <code className="bg-white px-1 rounded border border-amber-200/70">portada_bosque</code> o <code className="bg-white px-1 rounded border border-amber-200/70">escena_castillo</code>) para identificarlos y gestionarlos mejor. Al seleccionar imágenes podrás renombrarlas antes de subirlas.
                    </span>
                  </div>

                  {/* Lista de imágenes seleccionadas para renombrar antes de subir */}
                  {pendingUploads.length > 0 && (
                    <div className="border-t border-slate-200 pt-3 space-y-2.5">
                      <div className="flex items-center justify-between text-xs font-extrabold text-slate-700">
                        <span className="flex items-center gap-1.5">
                          <Pencil size={13} className="text-amber-600" />
                          <span>Revisar y renombrar antes de subir ({pendingUploads.length})</span>
                        </span>
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={handleClearPendingUploads}
                          className="text-[11px] font-bold text-slate-400 hover:text-rose-600 cursor-pointer disabled:opacity-50"
                        >
                          Descartar selección
                        </button>
                      </div>

                      <div className="space-y-2 max-h-56 overflow-y-auto pr-1 custom-scrollbar">
                        {pendingUploads.map((item) => {
                          const displayExt = optimizeWebP && item.file.type !== 'image/gif' && item.file.type !== 'image/svg+xml'
                            ? '.webp'
                            : item.originalExt;

                          return (
                            <div
                              key={item.id}
                              className="flex items-center gap-3 bg-slate-50 border border-slate-200 rounded-xl p-2"
                            >
                              <img
                                src={item.previewUrl}
                                alt={item.customStem}
                                className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0 bg-white"
                              />
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1">
                                  <input
                                    type="text"
                                    disabled={uploading}
                                    value={item.customStem}
                                    onChange={(e) => handleRenamePendingUpload(item.id, e.target.value)}
                                    placeholder="Nombre descriptivo (ej. portada_bosque)"
                                    className="w-full bg-white border border-slate-200 px-2.5 py-1.5 rounded-lg text-xs font-bold text-slate-800 outline-none focus:border-amber-500"
                                  />
                                  {displayExt && (
                                    <span className="text-[11px] font-mono font-bold text-slate-500 bg-slate-200/70 px-2 py-1.5 rounded-lg shrink-0">
                                      {displayExt}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[10px] text-slate-400 mt-0.5 truncate">
                                  Original: {item.file.name} · {formatBytes(String(item.file.size))}
                                </p>
                              </div>
                              <button
                                type="button"
                                disabled={uploading}
                                onClick={() => handleRemovePendingUpload(item.id)}
                                title="Quitar de la subida"
                                className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg transition-colors cursor-pointer disabled:opacity-40"
                              >
                                <X size={14} />
                              </button>
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={handleClearPendingUploads}
                          className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={handleConfirmUploadFiles}
                          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60"
                        >
                          {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                          <span>{uploading ? 'Subiendo...' : `Subir ${pendingUploads.length} imagen(es) a Drive`}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {uploadProgress && (
                    <p className="text-[11px] font-bold text-amber-700">{uploadProgress}</p>
                  )}
                </div>

                {/* Filtro por carpetas de proyecto */}
                {!loadingList && (driveFiles.length > 0 || driveFolders.length > 0 || sanitizedProjectName) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-2xl px-3.5 py-2.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      {sanitizedProjectName && (
                        <button
                          type="button"
                          onClick={() => setFolderFilter('current_project')}
                          className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                            folderFilter === 'current_project'
                              ? 'bg-amber-500 text-white shadow-xs'
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                          }`}
                        >
                          <Folder size={12} />
                          <span>Este proyecto ({currentProjectFileCount})</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setFolderFilter('all')}
                        className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                          folderFilter === 'all'
                            ? 'bg-slate-900 text-white shadow-xs'
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                        }`}
                      >
                        Todas ({driveFiles.length})
                      </button>
                      {generalFileCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setFolderFilter('general')}
                          className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                            folderFilter === 'general'
                              ? 'bg-slate-900 text-white shadow-xs'
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                          }`}
                        >
                          {DRIVE_GENERAL_FOLDER_LABEL} ({generalFileCount})
                        </button>
                      )}
                    </div>

                    {driveFolders.length > (currentProjectFolder ? 1 : 0) && (
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="text-slate-400 font-semibold hidden sm:inline">Otra carpeta:</span>
                        <select
                          value={
                            folderFilter !== 'all' && folderFilter !== 'current_project' && folderFilter !== 'general'
                              ? folderFilter
                              : ''
                          }
                          onChange={(e) => setFolderFilter(e.target.value || 'all')}
                          className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-700 outline-none focus:border-amber-500 cursor-pointer"
                        >
                          <option value="">Elegir proyecto...</option>
                          {driveFolders.map(folder => {
                            const count = driveFiles.filter(f => f.folderId === folder.id).length;
                            return (
                              <option key={folder.id} value={folder.id}>
                                {folder.name} ({count})
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    )}
                  </div>
                )}

                {/* Galería */}
                {loadingList ? (
                  <div className="py-14 flex flex-col items-center justify-center text-slate-400">
                    <Loader2 size={28} className="animate-spin text-amber-500 mb-2" />
                    <p className="text-xs font-bold">Cargando tus imágenes desde Google Drive...</p>
                  </div>
                ) : filteredDriveFiles.length === 0 ? (
                  <div className="py-12 px-4 text-center bg-white rounded-2xl border border-dashed border-slate-200 text-slate-400 space-y-2.5">
                    <ImageIcon size={36} className="mx-auto opacity-30" />
                    <div>
                      <p className="text-xs font-bold text-slate-600">
                        {folderFilter === 'current_project' && sanitizedProjectName
                          ? `La carpeta "${sanitizedProjectName}" aún no tiene imágenes`
                          : `No hay imágenes en esta vista`}
                      </p>
                      <p className="text-[11px] mt-1">
                        {folderFilter === 'current_project' && driveFiles.length > 0
                          ? 'Sube imágenes nuevas arriba o reutiliza ilustraciones que ya tengas en otras carpetas.'
                          : 'Sube tus primeras imágenes arriba para usarlas en tus librojuegos.'}
                      </p>
                    </div>
                    {folderFilter === 'current_project' && driveFiles.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setFolderFilter('all')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-xl text-xs font-bold cursor-pointer transition-all"
                      >
                        <FolderOpen size={14} />
                        <span>Explorar las {driveFiles.length} imágenes de otras carpetas</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredDriveFiles.map((file) => {
                      const isPublic = isDriveFilePublic(file);
                      const isBusy = busyFileId === file.id;
                      const thumbUrl = thumbnails[file.id];
                      const isFromOtherFolder = !!sanitizedProjectName && (!currentProjectFolder || file.folderId !== currentProjectFolder.id);

                      return (
                        <div key={file.id} className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs flex flex-col hover:border-amber-300 transition-all">
                          <div className="h-36 bg-slate-100 relative flex items-center justify-center overflow-hidden">
                            {thumbUrl ? (
                              <img src={thumbUrl} alt={file.name} className="w-full h-full object-cover" />
                            ) : (
                              <ImageIcon size={28} className="text-slate-300" />
                            )}
                            <span
                              className={`absolute top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 shadow-xs ${
                                isPublic
                                  ? 'bg-emerald-600/90 text-white'
                                  : 'bg-slate-800/80 text-white'
                              }`}
                              title={isPublic ? 'Cualquiera con el enlace puede verla' : 'Privada (solo tú; ideal para descargar en ZIP)'}
                            >
                              {isPublic ? <Globe size={10} /> : <Lock size={10} />}
                              <span>{isPublic ? 'Enlazable' : 'Privada'}</span>
                            </span>
                          </div>

                          <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                            <div>
                              <p className="text-xs font-extrabold text-slate-800 truncate" title={file.name}>
                                {file.name}
                              </p>
                              <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400 mt-1">
                                <span className="inline-flex items-center gap-1 truncate text-slate-500 font-semibold" title={file.folderName || DRIVE_GENERAL_FOLDER_LABEL}>
                                  <Folder size={10} className="text-amber-600 shrink-0" />
                                  <span className="truncate">{file.folderName || DRIVE_GENERAL_FOLDER_LABEL}</span>
                                </span>
                                <span className="shrink-0">{formatBytes(file.size)}</span>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {onSelectImageForProject && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleUseInProject(file)}
                                  className="flex-1 py-1.5 px-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-[11px] font-extrabold flex items-center justify-center gap-1 cursor-pointer transition-all"
                                >
                                  <PlusCircle size={12} />
                                  <span>
                                    {isFromOtherFolder
                                      ? 'Reutilizar'
                                      : pickerContext
                                        ? 'Elegir'
                                        : 'Añadir al proyecto'}
                                  </span>
                                </button>
                              )}

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleTogglePublicAndCopy(file)}
                                title={isPublic ? 'Copiar enlace directo de la imagen' : 'Hacer pública en Drive y copiar enlace directo'}
                                className="py-1.5 px-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-all"
                              >
                                {copiedId === file.id ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                                <span>{copiedId === file.id ? 'Copiado' : 'Enlace'}</span>
                              </button>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteFile(file)}
                                title="Eliminar imagen de tu Google Drive"
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Bloque Cuenta y Privacidad */}
          {currentUser && (
            <div className="bg-white border border-slate-200 rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h4 className="text-xs font-extrabold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <UserIcon size={13} className="text-amber-600" />
                  <span>Cuenta de Usuario</span>
                </h4>
                <p className="text-xs text-slate-500 mt-1">
                  Sesión iniciada como <strong>{currentUser.displayName || currentUser.email}</strong>.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onLogout();
                    onClose();
                  }}
                  className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut size={13} />
                  <span>Cerrar Sesión</span>
                </button>
                {!isAdminUser && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteAccount();
                      onClose();
                    }}
                    className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 size={13} />
                    <span>Eliminar Cuenta</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Modal de Reutilización: Copiar a la carpeta del proyecto vs Solo enlazar */}
        {reuseCandidateFile && sanitizedProjectName && (
          <div
            onClick={() => { if (!reuseBusy) setReuseCandidateFile(null); }}
            className="fixed inset-0 z-[240] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white w-full max-w-lg rounded-3xl p-6 shadow-2xl border border-slate-200 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  {thumbnails[reuseCandidateFile.id] ? (
                    <img
                      src={thumbnails[reuseCandidateFile.id]}
                      alt={reuseCandidateFile.name}
                      className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                      <ImageIcon size={20} />
                    </div>
                  )}
                  <div>
                    <h4 className="text-base font-black text-slate-800">Reutilizar imagen de "{reuseCandidateFile.folderName || DRIVE_GENERAL_FOLDER_LABEL}"</h4>
                    <p className="text-xs text-slate-500 mt-0.5 truncate max-w-xs" title={reuseCandidateFile.name}>
                      {reuseCandidateFile.name}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={reuseBusy}
                  onClick={() => setReuseCandidateFile(null)}
                  className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-3">
                {/* Opción 1: Copiar al proyecto actual */}
                <div className="p-4 rounded-2xl border-2 border-amber-200 bg-amber-50/40 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                      <Copy size={14} className="text-amber-600" />
                      <span>Copiar a la carpeta "{sanitizedProjectName}"</span>
                    </span>
                    <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full">
                      Recomendado
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Crea una copia independiente en tu carpeta de este proyecto dentro de Drive. Si en el futuro borras la imagen original del otro proyecto, esta historia seguirá teniéndola.
                  </p>
                  <input
                    type="text"
                    disabled={reuseBusy}
                    value={reuseCopyName}
                    onChange={(e) => setReuseCopyName(e.target.value)}
                    placeholder="Nombre para la copia en este proyecto"
                    className="w-full bg-white border border-slate-200 px-3 py-2 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-amber-500"
                  />
                  <button
                    type="button"
                    disabled={reuseBusy}
                    onClick={handleConfirmCopyAndUse}
                    className="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-60"
                  >
                    {reuseBusy ? <Loader2 size={14} className="animate-spin" /> : <Copy size={14} />}
                    <span>Copiar a este proyecto y usar</span>
                  </button>
                </div>

                {/* Opción 2: Solo enlazar */}
                <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-2">
                  <span className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                    <Link2 size={14} className="text-indigo-600" />
                    <span>Solo enlazar (sin duplicar archivo en Drive)</span>
                  </span>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Usa directamente el archivo original ahorrando espacio. Ten en cuenta que si borras el archivo original de su carpeta, dejará de verse si exportas como HTML enlazado.
                  </p>
                  <button
                    type="button"
                    disabled={reuseBusy}
                    onClick={handleConfirmLinkOnly}
                    className="w-full py-2.5 px-4 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Link2 size={14} className="text-indigo-600" />
                    <span>Solo enlazar imagen original</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Confirmación explícita de borrado en Drive (obligatoria antes de mutar datos en Drive) */}
        {confirmDeleteFile && (
          <div
            onClick={() => setConfirmDeleteFile(null)}
            className="fixed inset-0 z-[240] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white w-full max-w-md rounded-3xl p-6 shadow-2xl border border-slate-200 space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="p-2.5 bg-rose-100 text-rose-600 rounded-2xl shrink-0">
                  <Trash2 size={20} />
                </div>
                <div>
                  <h4 className="text-base font-black text-slate-800">¿Eliminar imagen de Google Drive?</h4>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Se eliminará el archivo <strong>"{confirmDeleteFile.name}"</strong> de la carpeta "{confirmDeleteFile.folderName || DRIVE_APP_FOLDER_NAME}" en Google Drive. Si algún librojuego exportado la enlaza directamente, dejará de mostrarse en el juego.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteFile(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={busyFileId === confirmDeleteFile.id}
                  onClick={handleConfirmDelete}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {busyFileId === confirmDeleteFile.id && <Loader2 size={13} className="animate-spin" />}
                  <span>Confirmar y Eliminar</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
