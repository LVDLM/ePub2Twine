
import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { 
  FileUp, Download, Loader2, Sparkles, 
  ImageIcon, Play, Edit3, 
  Trash2, Eye, EyeOff, Code, History,
  BookOpen, Hash, Plus, MessageSquare, Search, ChevronRight, X, ArrowRight, FolderEdit, Save, Layout, Home, FileCode,
  HelpCircle, Map, CheckCircle2, Music,
  Cloud, UploadCloud, LogOut, RefreshCw, Check, ShieldAlert, Shield, KeyRound, PenLine, HardDrive
} from 'lucide-react';
import { parseEpub } from './services/epubParser';
import { generateTwineHtml, migratePassagesCharacteristics } from './services/twineGenerator';
import { importTwineHtml } from './services/twineImporter';
import { 
  loginWithGoogle, 
  connectGoogleDrive,
  getDriveAccessToken,
  clearDriveAccessToken,
  logout, 
  subscribeToAuth, 
  saveCloudProject, 
  listCloudProjects, 
  deleteCloudProject,
  checkIsAdmin,
  syncUserProfile,
  deleteUserAccountAndData,
  CloudProjectRecord 
} from './services/firebase';
import {
  DriveImageFile,
  fetchDriveImageBlob,
  getDrivePublicUrl,
  isDriveFilePublic,
  extractDriveFileIdFromUrl
} from './services/googleDrive';
import { User } from 'firebase/auth';
import { EpubContent, ProcessingStatus, AppConfig, ConversionMode, TwinePassage } from './types';
import { ParagraphMap } from './src/components/ParagraphMap';
import { AuthModal } from './src/components/AuthModal';
import { AdminPanelModal } from './src/components/AdminPanelModal';
import { NewProjectModal } from './src/components/NewProjectModal';
import { UserProfileModal } from './src/components/UserProfileModal';
import { ExportModal } from './src/components/ExportModal';

const PROJECTS_LIST_KEY = 'epub2twine_projects_index_v1';
const PROJECT_PREFIX = 'epub2twine_proj_';

const DEFAULT_CSS = `
/* ========== ESTILO PERSONALIZADO ========== */
tw-passage {
    font-family: 'Trirong', serif;
    font-size: 1.2em;
}

tw-link {
    color: #6d4423;
    font-weight: bold;
}
`;

interface ProjectMetadata {
  id: string;
  name: string;
  lastModified: string;
  mode: ConversionMode;
}

const App: React.FC = () => {
  const [status, setStatus] = useState<ProcessingStatus>({ step: 'mode_selection', message: '' });
  const [epubData, setEpubData] = useState<EpubContent | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'edit' | 'notes' | 'multimedia' | 'css' | 'preview' | 'map'>('edit');
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const [conversionMode, setConversionMode] = useState<ConversionMode | null>(null);
  const [projects, setProjects] = useState<ProjectMetadata[]>([]);
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(null);
  
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchVisible, setIsSearchVisible] = useState(false);
  const [previewPassage, setPreviewPassage] = useState<string | null>(null);
  const [bulkPrefix, setBulkPrefix] = useState('img/');
  const [activeMapDropdown, setActiveMapDropdown] = useState<number | null>(null);
  const [activeItemDropdown, setActiveItemDropdown] = useState<number | null>(null);
  const [activeAudioDropdown, setActiveAudioDropdown] = useState<number | null>(null);
  const [isFaqOpen, setIsFaqOpen] = useState(false);
  const [faqTab, setFaqTab] = useState<'import' | 'links' | 'images' | 'maps' | 'menu' | 'audio' | 'author_tips'>('import');
  const [emptyPassagesInfo, setEmptyPassagesInfo] = useState<{ count: number, originalPassages: any[] } | null>(null);
  
  // Firebase Auth & Cloud Sync States
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [cloudProjects, setCloudProjects] = useState<CloudProjectRecord[]>([]);
  const [projectsTab, setProjectsTab] = useState<'local' | 'cloud'>('local');
  const [isCloudLoading, setIsCloudLoading] = useState(false);
  const [isSavingToCloud, setIsSavingToCloud] = useState(false);
  const [cloudMessage, setCloudMessage] = useState<string | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
  const [isNewProjectModalOpen, setIsNewProjectModalOpen] = useState(false);
  const [newProjectInitialMode, setNewProjectInitialMode] = useState<ConversionMode>('paragraphs');

  // Google Drive Personal Image Storage States (token only in memory)
  const [driveAccessToken, setDriveAccessToken] = useState<string | null>(() => getDriveAccessToken());
  const [drivePreviewUrls, setDrivePreviewUrls] = useState<Record<string, string>>({});
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [profilePickerContext, setProfilePickerContext] = useState<{
    mode: 'passage' | 'mapping' | 'library';
    passageId?: number;
    mappingKey?: string;
    targetLabel?: string;
  } | null>(null);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);

  const isAdminUser = useMemo(() => checkIsAdmin(currentUser), [currentUser]);

  const passageRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const [config, setConfig] = useState<AppConfig>({
    theme: 'parchment',
    customCss: DEFAULT_CSS,
    imageMappings: {},
    driveImages: {},
    features: { useMenu: true, useSaveSystem: true },
    bgAudio: '',
    useAudio: true
  });

  const mapPassages = useMemo(() => {
    if (!epubData) return [];
    return epubData.passages.filter(p => p.tags?.includes('map') && p.name);
  }, [epubData]);

  const itemPassages = useMemo(() => {
    if (!epubData) return [];
    return epubData.passages.filter(p => p.tags?.includes('item') && p.name);
  }, [epubData]);

  // Firebase auth listener
  useEffect(() => {
    const unsubscribe = subscribeToAuth((user) => {
      setCurrentUser(user);
      if (user) {
        syncUserProfile(user).catch(err => console.error("Error al sincronizar perfil:", err));
        fetchCloudProjects(user.uid);
      } else {
        setCloudProjects([]);
        setDriveAccessToken(null);
      }
    });
    return () => unsubscribe();
  }, []);

  // Cargar miniaturas locales en memoria para imágenes de Drive usadas en el proyecto
  useEffect(() => {
    if (!driveAccessToken || !config.driveImages) return;
    const refs = Object.values(config.driveImages);
    const missing = refs.filter(r => r?.fileId && !drivePreviewUrls[r.fileId]);
    if (missing.length === 0) return;

    let cancelled = false;
    (async () => {
      const next: Record<string, string> = {};
      for (const ref of missing) {
        try {
          const blob = await fetchDriveImageBlob(driveAccessToken, ref.fileId);
          if (!cancelled) {
            next[ref.fileId] = URL.createObjectURL(blob);
          }
        } catch {
          // Ignorar fallo puntual de miniatura
        }
      }
      if (!cancelled && Object.keys(next).length > 0) {
        setDrivePreviewUrls(prev => ({ ...prev, ...next }));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [driveAccessToken, config.driveImages]);

  const handleConnectDrive = async (): Promise<string | null> => {
    const res = await connectGoogleDrive();
    setDriveAccessToken(res.accessToken);
    setCurrentUser(res.user);
    showCloudToast('Google Drive conectado correctamente.');
    return res.accessToken;
  };

  const handleSelectDriveImageForProject = (file: DriveImageFile) => {
    if (!epubData) return;

    const targetCtx = profilePickerContext;
    const fileUrl = getDrivePublicUrl(file.id);
    const fileIsPublic = isDriveFilePublic(file);

    if (targetCtx?.mode === 'mapping' && targetCtx.mappingKey) {
      const key = targetCtx.mappingKey;
      setConfig(prev => ({
        ...prev,
        imageMappings: { ...prev.imageMappings, [key]: fileUrl },
        driveImages: {
          ...(prev.driveImages || {}),
          [key]: { fileId: file.id, name: file.name, mimeType: file.mimeType, isPublic: fileIsPublic }
        }
      }));
      showCloudToast(`Imagen "${file.name}" asignada a "${key}".`);
      setProfilePickerContext(null);
      return;
    }

    // Buscar si el archivo ya tiene clave en el proyecto o crear una nueva
    const existingEntry = Object.entries(config.driveImages || {}).find(([, ref]) => ref.fileId === file.id);
    let imageKey = existingEntry?.[0];

    if (!imageKey) {
      let candidate = file.name;
      let counter = 2;
      while (epubData.images.includes(candidate) && config.driveImages?.[candidate]?.fileId !== file.id) {
        const dotIdx = file.name.lastIndexOf('.');
        const stem = dotIdx > 0 ? file.name.slice(0, dotIdx) : file.name;
        const ext = dotIdx > 0 ? file.name.slice(dotIdx) : '';
        candidate = `${stem}_${counter}${ext}`;
        counter++;
      }
      imageKey = candidate;
    }

    const updatedImages = epubData.images.includes(imageKey)
      ? epubData.images
      : [...epubData.images, imageKey];

    let updatedPassages = epubData.passages;
    if (targetCtx?.mode === 'passage' && targetCtx.passageId) {
      const marker = `[IMAGE:${imageKey}]`;
      updatedPassages = epubData.passages.map(p => {
        if (p.id !== targetCtx.passageId) return p;
        const separator = p.content.trim() ? '\n\n' : '';
        return { ...p, content: `${p.content}${separator}${marker}` };
      });
    }

    setEpubData({
      ...epubData,
      images: updatedImages,
      passages: updatedPassages
    });

    setConfig(prev => ({
      ...prev,
      imageMappings: { ...prev.imageMappings, [imageKey!]: fileUrl },
      driveImages: {
        ...(prev.driveImages || {}),
        [imageKey!]: { fileId: file.id, name: file.name, mimeType: file.mimeType, isPublic: fileIsPublic }
      }
    }));

    showCloudToast(
      targetCtx?.mode === 'passage'
        ? `Imagen "${file.name}" insertada en el pasaje.`
        : `Imagen "${file.name}" añadida a la pestaña Multimedia.`
    );
    setProfilePickerContext(null);
  };

  const fetchCloudProjects = async (uid: string) => {
    setIsCloudLoading(true);
    try {
      const records = await listCloudProjects(uid);
      setCloudProjects(records);
    } catch (err) {
      console.error("Error al cargar proyectos de la nube:", err);
    } finally {
      setIsCloudLoading(false);
    }
  };

  const showCloudToast = (msg: string) => {
    setCloudMessage(msg);
    setTimeout(() => {
      setCloudMessage(null);
    }, 4500);
  };

  const handleLogin = () => {
    setIsAuthModalOpen(true);
  };

  const handleLogout = async () => {
    try {
      clearDriveAccessToken();
      setDriveAccessToken(null);
      setDrivePreviewUrls({});
      await logout();
      setCurrentUser(null);
      setCloudProjects([]);
      showCloudToast("Sesión cerrada.");
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteSelfAccount = async () => {
    if (!currentUser) return;
    if (!confirm("¿Deseas eliminar permanentemente tu cuenta y todos tus librojuegos de la nube?\n\nEsta acción es irreversible conforme a la normativa de protección de datos (RGPD).")) return;
    try {
      await deleteUserAccountAndData(currentUser.uid);
      clearDriveAccessToken();
      setDriveAccessToken(null);
      setDrivePreviewUrls({});
      setCurrentUser(null);
      setCloudProjects([]);
      showCloudToast("Tu cuenta y datos han sido eliminados permanentemente.");
    } catch (err) {
      console.error(err);
      showCloudToast("No se pudo eliminar la cuenta. Es posible que debas volver a iniciar sesión antes de borrarla.");
    }
  };

  const handleSaveToCloud = async (explicit = true) => {
    if (!epubData || !currentProjectId) return;
    let user = currentUser;
    if (!user) {
      try {
        user = await loginWithGoogle();
      } catch (err) {
        showCloudToast("Se requiere iniciar sesión para guardar en la nube.");
        return;
      }
    }
    if (!user) return;

    setIsSavingToCloud(true);
    try {
      await saveCloudProject(user.uid, {
        id: currentProjectId,
        name: fileName,
        mode: conversionMode || 'pages',
        projectData: { epubData, config, fileName, conversionMode }
      });
      await fetchCloudProjects(user.uid);
      setLastSaved(new Date().toLocaleTimeString() + ' (Nube)');
      if (explicit) {
        showCloudToast("¡Proyecto guardado en la nube con éxito! ☁️");
      }
    } catch (err) {
      console.error(err);
      showCloudToast("Error al guardar en Firestore.");
    } finally {
      setIsSavingToCloud(false);
    }
  };

  const uploadLocalProjectToCloud = async (projId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    let user = currentUser;
    if (!user) {
      try {
        user = await loginWithGoogle();
      } catch (e) {
        return;
      }
    }
    if (!user) return;

    const dataRaw = localStorage.getItem(`${PROJECT_PREFIX}${projId}`);
    if (!dataRaw) return;
    try {
      const parsed = JSON.parse(dataRaw);
      await saveCloudProject(user.uid, {
        id: projId,
        name: parsed.fileName || 'Sin título',
        mode: parsed.conversionMode || 'pages',
        projectData: parsed
      });
      await fetchCloudProjects(user.uid);
      showCloudToast(`"${parsed.fileName || 'Proyecto'}" subido a la nube.`);
    } catch (err) {
      console.error(err);
      showCloudToast("Error al subir a la nube.");
    }
  };

  const loadCloudProject = (record: CloudProjectRecord) => {
    try {
      const parsed = JSON.parse(record.projectData);
      const { epubData: loadedEpub, config: loadedConfig, fileName: loadedName, conversionMode: loadedMode } = parsed;

      if (loadedEpub && Array.isArray(loadedEpub.passages)) {
        loadedEpub.passages = migratePassagesCharacteristics(loadedEpub.passages);
      }

      const normalizedConfig = {
        ...loadedConfig,
        features: (loadedConfig && loadedConfig.features) ? loadedConfig.features : { useMenu: true, useSaveSystem: true }
      };

      setEpubData(loadedEpub);
      setConfig(normalizedConfig);
      setFileName(loadedName || record.name);
      setConversionMode(loadedMode || record.mode || 'pages');
      setCurrentProjectId(record.id);
      setStatus({ step: 'complete', message: 'Proyecto en la nube cargado.' });
      showCloudToast(`Cargado desde la nube: ${record.name}`);
    } catch (err) {
      console.error("Error al cargar proyecto de la nube:", err);
      showCloudToast("Error al leer el proyecto de la nube.");
    }
  };

  const handleDeleteCloudProject = async (record: CloudProjectRecord, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentUser) return;
    if (!confirm(`¿Eliminar "${record.name}" de la nube de forma permanente?`)) return;
    try {
      await deleteCloudProject(currentUser.uid, record.id);
      await fetchCloudProjects(currentUser.uid);
      showCloudToast("Proyecto eliminado de la nube.");
    } catch (err) {
      console.error(err);
      showCloudToast("No se pudo eliminar de la nube.");
    }
  };

  // Cargar lista de proyectos al inicio
  useEffect(() => {
    const list = localStorage.getItem(PROJECTS_LIST_KEY);
    if (list) {
      try { setProjects(JSON.parse(list)); } catch (e) { console.error(e); }
    }
  }, []);

  // Migración en caliente del pasaje Características de la sesión activa
  useEffect(() => {
    if (!epubData || !epubData.passages) return;
    const hasOldPassage = epubData.passages.some(p => p.name === "Características" && p.content && !p.content.includes("🔊 / 🔇"));
    if (hasOldPassage) {
      setEpubData(prev => {
        if (!prev) return prev;
        const updatedPassages = migratePassagesCharacteristics(prev.passages);
        return {
          ...prev,
          passages: updatedPassages
        };
      });
    }
  }, [epubData]);

  // Auto-guardado del proyecto actual
  useEffect(() => {
    if (!epubData || !currentProjectId) return;
    const timeoutId = setTimeout(() => {
      saveProject(false);
      if (currentUser) {
        handleSaveToCloud(false);
      }
    }, 4000);
    return () => clearTimeout(timeoutId);
  }, [epubData, config, fileName, conversionMode, currentProjectId, currentUser]);

  const saveProject = (explicit = true) => {
    if (!epubData || !currentProjectId) return;
    
    const projectData = { epubData, config, fileName, conversionMode };
    localStorage.setItem(`${PROJECT_PREFIX}${currentProjectId}`, JSON.stringify(projectData));
    
    const updatedProjects = projects.map(p => 
      p.id === currentProjectId 
        ? { ...p, lastModified: new Date().toISOString(), name: fileName } 
        : p
    );
    
    if (!updatedProjects.find(p => p.id === currentProjectId)) {
      updatedProjects.push({
        id: currentProjectId,
        name: fileName,
        lastModified: new Date().toISOString(),
        mode: conversionMode || 'pages'
      });
    }

    setProjects(updatedProjects);
    localStorage.setItem(PROJECTS_LIST_KEY, JSON.stringify(updatedProjects));
    setLastSaved(new Date().toLocaleTimeString());
    if (explicit) {
      showCloudToast("Proyecto guardado localmente.");
    }
  };

  const loadProject = (id: string) => {
    const dataRaw = localStorage.getItem(`${PROJECT_PREFIX}${id}`);
    if (dataRaw) {
      try {
        const { epubData, config, fileName, conversionMode: savedMode } = JSON.parse(dataRaw);
        
        // Migración oportuna del pasaje Características para proyectos guardados existentes
        if (epubData && Array.isArray(epubData.passages)) {
          epubData.passages = migratePassagesCharacteristics(epubData.passages);
        }

        const normalizedConfig = {
          ...config,
          features: (config && config.features) ? config.features : { useMenu: true, useSaveSystem: true }
        };
        setEpubData(epubData);
        setConfig(normalizedConfig);
        setFileName(fileName);
        setConversionMode(savedMode);
        setCurrentProjectId(id);
        setStatus({ step: 'complete', message: 'Proyecto cargado.' });
      } catch (e) {
        console.error("Error al cargar proyecto:", e);
      }
    }
  };

  const deleteProject = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("¿Estás seguro de que quieres eliminar este proyecto?")) return;
    
    localStorage.removeItem(`${PROJECT_PREFIX}${id}`);
    const newList = projects.filter(p => p.id !== id);
    setProjects(newList);
    localStorage.setItem(PROJECTS_LIST_KEY, JSON.stringify(newList));
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !conversionMode) return;
    
    const newFileName = file.name.replace('.epub', '');
    setFileName(newFileName);
    setStatus({ step: 'unzipping', message: 'Analizando...' });

    try {
      const data = await parseEpub(file, conversionMode);
      
      const characteristicsPassage: TwinePassage = {
        id: 1,
        name: "Características",
        content: `<h2 title="¡Atención!">Características de esta edición</h2>\nEsta es una edición interactiva y online que incluye un menú en el que encontrarás varios iconos.\n\n<ul>\n<li>📒 Abre el menú superior.</li>\n<li>🔊 / 🔇 Activa o silencia los sonidos y la música de la aventura.</li>\n<li>💾 Guarda o 📁 carga tu progreso actual.</li>\n<li>🗺️ Muestra el mapa (si el libro lo tiene).</li>\n<li>🔄 Reinicia la historia.</li>\n<li>📖 Cierra el menú de opciones.</li>\n<li>📚 Te devuelve a la biblioteca principal.</li>\n</ul>\n<p align=center>[[Continuar|Info]]</p>`,
        tags: [],
        omitted: false
      };

      const shiftedPassages = data.passages.map(p => ({
        ...p,
        id: p.id + 1
      }));

      // Detect empty passages in raw imported content (excluding characteristics)
      const emptyCount = shiftedPassages.filter(p => !p.content || p.content.trim() === '').length;

      const fullPassages = [characteristicsPassage, ...shiftedPassages];
      data.passages = fullPassages;

      setEpubData(data);
      const initialMappings: Record<string, string> = {};
      data.images.forEach(img => initialMappings[img] = `img/${img}`);
      setConfig(prev => ({ ...prev, imageMappings: initialMappings }));
      
      const newId = crypto.randomUUID();
      setCurrentProjectId(newId);

      if (emptyCount > 0) {
        setEmptyPassagesInfo({
          count: emptyCount,
          originalPassages: fullPassages
        });
        setStatus({ step: 'unzipping', message: 'Párrafos vacíos detectados...' });
      } else {
        setStatus({ step: 'complete', message: 'Listo.' });
      }
    } catch (error) {
      console.error(error);
      setStatus({ step: 'error', message: 'Error en el archivo.' });
    }
  };

  const handleHtmlImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setStatus({ step: 'unzipping', message: 'Importando HTML...' });
    const reader = new FileReader();
    reader.onload = async (e) => {
      const text = e.target?.result as string;
      try {
        const { data, config: importedConfig } = await importTwineHtml(text);
        if (data && Array.isArray(data.passages)) {
          data.passages = migratePassagesCharacteristics(data.passages);
        }
        setEpubData(data);
        setConfig(importedConfig);
        setFileName(file.name.replace('.html', ''));
        setConversionMode('pages'); // Por defecto para importados
        
        const newId = crypto.randomUUID();
        setCurrentProjectId(newId);
        setStatus({ step: 'complete', message: 'HTML Importado con éxito.' });
      } catch (err) {
        console.error(err);
        setStatus({ step: 'error', message: 'Error al importar el HTML.' });
      }
    };
    reader.readAsText(file);
  };

  const applyBulkPrefix = () => {
    if (!epubData) return;
    const newMappings = { ...config.imageMappings };
    epubData.images.forEach(img => {
      newMappings[img] = `${bulkPrefix}${img}`;
    });
    setConfig(prev => ({ ...prev, imageMappings: newMappings }));
  };

  const insertPassage = (index: number) => {
    if (!epubData) return;
    const newPassages = [...epubData.passages];
    const newId = Math.max(...newPassages.map(p => p.id), 0) + 1;

    let defaultName = `Nuevo ${newId}`;
    if (conversionMode === 'paragraphs') {
      const numericNames = newPassages.map(p => parseInt(p.name, 10)).filter(n => !isNaN(n));
      const nextNum = numericNames.length > 0 ? Math.max(...numericNames) + 1 : newId;
      defaultName = String(nextNum);
    }

    const newPassage: TwinePassage = {
      id: newId,
      name: defaultName,
      content: conversionMode === 'paragraphs'
        ? `Contenido de la sección ${defaultName}...\n\n[[Continuar|...]]`
        : "Escribe aquí el contenido del nuevo pasaje...",
      tags: [],
      omitted: false
    };
    newPassages.splice(index, 0, newPassage);
    setEpubData({ ...epubData, passages: newPassages });
  };

  const insertLinkIntoPassage = (passageId: number) => {
    if (!epubData) return;
    const targetPassage = epubData.passages.find(p => p.id === passageId);
    if (!targetPassage) return;
    const linkSnippet = conversionMode === 'paragraphs' 
      ? "\n\n[[Continuar a la siguiente sección|...]]" 
      : "\n\n[[Texto de la opción|NombreDelPasaje]]";
    const newContent = (targetPassage.content || '') + linkSnippet;
    const updated = epubData.passages.map(p => p.id === passageId ? { ...p, content: newContent } : p);
    setEpubData({ ...epubData, passages: updated });
    showCloudToast("Enlace de decisión añadido al pasaje.");
  };

  const handleCreateBlankProject = (title: string, mode: ConversionMode, includeTemplate: boolean) => {
    const projTitle = title.trim() || (mode === 'paragraphs' ? 'Nuevo Librojuego' : 'Nueva Aventura');
    const newId = crypto.randomUUID();

    const characteristicsPassage: TwinePassage = {
      id: 1,
      name: "Características",
      content: `<h2 title="¡Atención!">Características de esta edición</h2>\nEsta es una edición interactiva y online que incluye un menú en el que encontrarás varios iconos.\n\n<ul>\n<li>📒 Abre el menú superior.</li>\n<li>🔊 / 🔇 Activa o silencia los sonidos y la música de la aventura.</li>\n<li>💾 Guarda o 📁 carga tu progreso actual.</li>\n<li>🗺️ Muestra el mapa (si el libro lo tiene).</li>\n<li>🔄 Reinicia la historia.</li>\n<li>📖 Cierra el menú de opciones.</li>\n<li>📚 Te devuelve a la biblioteca principal.</li>\n</ul>\n<p align=center>[[Continuar|${mode === 'paragraphs' ? '1' : 'Inicio'}]]</p>`,
      tags: [],
      omitted: false
    };

    let starterPassages: TwinePassage[] = [characteristicsPassage];

    if (includeTemplate) {
      if (mode === 'paragraphs') {
        starterPassages.push(
          {
            id: 2,
            name: "1",
            content: `Te encuentras al inicio de tu aventura. La noche es cerrada y un viento gélido agita las ramas del viejo bosque.\n\nFrente a ti se bifurcan dos opciones:\n\n[[Tomar el sendero de la izquierda hacia la vieja torre en ruinas|2]]\n[[Avanzar por el camino empedrado hacia la aldea|3]]`,
            tags: [],
            omitted: false
          },
          {
            id: 3,
            name: "2",
            content: `Subes con paso cauto por la colina hacia la torre en ruinas. Una silueta oscura parece moverse entre las sombras de las almenas...\n\n[[Empuñar tu arma y avanzar sigilosamente|4]]\n[[Regresar prudentemente sobre tus pasos|1]]`,
            tags: [],
            omitted: false
          },
          {
            id: 4,
            name: "3",
            content: `El camino empedrado te conduce a las puertas de la aldea. Una solitaria farola de gas ilumina el letrero de madera de la posada...\n\n[[Entrar en la posada a buscar información|5]]\n[[Regresar al cruce de caminos|1]]`,
            tags: [],
            omitted: false
          },
          {
            id: 5,
            name: "4",
            content: `Al acercarte a la torre, descubres que la silueta pertenecía a un viejo vigía que te observa intrigado...\n\n[[Hablar con el vigía|1]]`,
            tags: [],
            omitted: false
          },
          {
            id: 6,
            name: "5",
            content: `El calor del hogar de la posada te reconforta de inmediato. El tabernero te saluda con un gesto amigable...\n\n[[Preguntar por rumores y leyendas locales|1]]`,
            tags: [],
            omitted: false
          }
        );
      } else {
        starterPassages.push(
          {
            id: 2,
            name: "Inicio",
            content: `El viaje comienza aquí. Este es el primer fragmento de tu historia interactiva.\n\nPuedes crear bifurcaciones fácilmente escribiendo el texto del enlace entre corchetes dobles, por ejemplo: \`[[Continuar|Capítulo 1]]\`.\n\n[[Comenzar la aventura|Capítulo 1]]`,
            tags: [],
            omitted: false
          },
          {
            id: 3,
            name: "Capítulo 1",
            content: `La primera gran decisión aguarda al protagonista...\n\n[[Tomar una decisión valiente|Capítulo 2]]\n[[Regresar al principio|Inicio]]`,
            tags: [],
            omitted: false
          },
          {
            id: 4,
            name: "Capítulo 2",
            content: `Tu valentía te abre nuevos horizontes y desafíos inesperados...\n\n[[Concluir la historia con éxito|Final]]`,
            tags: [],
            omitted: false
          },
          {
            id: 5,
            name: "Final",
            content: `¡Has completado con éxito este recorrido!\n\n[[Reiniciar aventura|Inicio]]`,
            tags: ['win'],
            omitted: false
          }
        );
      }
    } else {
      starterPassages.push({
        id: 2,
        name: mode === 'paragraphs' ? "1" : "Inicio",
        content: mode === 'paragraphs'
          ? "Escribe aquí el primer párrafo de tu aventura...\n\n[[Continuar|2]]"
          : "Escribe aquí el comienzo de tu historia...",
        tags: [],
        omitted: false
      });
    }

    const initialEpubData: EpubContent = {
      title: projTitle,
      author: currentUser?.displayName || currentUser?.email || 'Autor',
      passages: starterPassages,
      footnotes: {},
      images: []
    };

    const initialConfig: AppConfig = {
      theme: 'parchment',
      customCss: DEFAULT_CSS,
      imageMappings: {},
      features: { useMenu: true, useSaveSystem: true },
      bgAudio: '',
      useAudio: true
    };

    setEpubData(initialEpubData);
    setConfig(initialConfig);
    setFileName(projTitle);
    setConversionMode(mode);
    setCurrentProjectId(newId);
    setStatus({ step: 'complete', message: 'Proyecto en blanco creado.' });

    // Guardar inmediatamente en localStorage
    const newMeta: ProjectMetadata = {
      id: newId,
      name: projTitle,
      lastModified: new Date().toISOString(),
      mode: mode
    };
    const updatedProjects = [newMeta, ...projects.filter(p => p.id !== newId)];
    setProjects(updatedProjects);
    localStorage.setItem(PROJECTS_LIST_KEY, JSON.stringify(updatedProjects));
    localStorage.setItem(`${PROJECT_PREFIX}${newId}`, JSON.stringify({
      epubData: initialEpubData,
      config: initialConfig,
      fileName: projTitle,
      conversionMode: mode
    }));

    showCloudToast(`¡Proyecto "${projTitle}" creado! Listo para escribir.`);
  };

  const scrollToPassage = (id: number) => {
    const element = passageRefs.current[id];
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
      element.classList.add('ring-2', 'ring-amber-400');
      setTimeout(() => element.classList.remove('ring-2', 'ring-amber-400'), 1500);
    }
  };

  const handleSelectPassageByName = (name: string) => {
    if (!epubData) return;
    const found = epubData.passages.find(p => p.name === name);
    if (found) {
      setActiveTab('edit');
      setTimeout(() => {
        scrollToPassage(found.id);
      }, 150);
    }
  };

  const filteredPassages = useMemo(() => {
    if (!epubData) return [];
    if (!searchQuery.trim()) return epubData.passages;
    const q = searchQuery.toLowerCase();
    return epubData.passages.filter(p => 
      p.name.toLowerCase().includes(q) || 
      p.content.toLowerCase().includes(q)
    );
  }, [epubData, searchQuery]);

  const previewConfig = useMemo(() => {
    if (Object.keys(drivePreviewUrls).length === 0) return config;
    const nextMappings: Record<string, string> = { ...config.imageMappings };
    Object.entries(config.imageMappings || {}).forEach(([key, url]) => {
      const fileId = config.driveImages?.[key]?.fileId || extractDriveFileIdFromUrl(url);
      if (fileId && drivePreviewUrls[fileId]) {
        nextMappings[key] = drivePreviewUrls[fileId];
      }
    });
    return {
      ...config,
      imageMappings: nextMappings
    };
  }, [config, drivePreviewUrls]);

  const previewHtml = useMemo(() => {
    if (!epubData) return '';
    return generateTwineHtml(epubData, previewConfig);
  }, [epubData, previewConfig]);

  const specificPreviewHtml = useMemo(() => {
    if (!epubData || !previewPassage) return '';
    return generateTwineHtml(epubData, previewConfig, previewPassage);
  }, [epubData, previewConfig, previewPassage]);

  const handleExport = useCallback(() => {
    if (!epubData) return;
    setIsExportModalOpen(true);
  }, [epubData]);

  const handleKeepEmptyPassages = () => {
    if (!emptyPassagesInfo) return;
    setStatus({ step: 'complete', message: 'Listo. Se han conservado los pasajes vacíos.' });
    setEmptyPassagesInfo(null);
  };

  const handleDeleteEmptyPassages = () => {
    if (!emptyPassagesInfo) return;
    if (!confirm(`¿Estás seguro de que deseas eliminar de forma permanente los ${emptyPassagesInfo.count} párrafos/pasajes vacíos identificados?`)) return;

    if (epubData) {
      const filtered = epubData.passages.filter(p => p.id === 1 || (p.content && p.content.trim() !== ''));
      setEpubData({
        ...epubData,
        passages: filtered
      });
    }
    setStatus({ step: 'complete', message: 'Listo. Se han eliminado los pasajes vacíos.' });
    setEmptyPassagesInfo(null);
  };

  const renderEmptyPassagesModal = () => {
    if (!emptyPassagesInfo) return null;

    return (
      <div className="fixed inset-0 z-[210] bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4 pr-4 md:p-8 animate-in fade-in duration-200">
        <div className="bg-white w-full max-w-md rounded-[2.5rem] overflow-hidden shadow-2xl flex flex-col p-8 animate-in zoom-in-95 duration-200 border border-slate-200 text-center">
          <div className="inline-flex p-3.5 bg-rose-50 border border-rose-100 text-rose-600 rounded-3xl mx-auto mb-5 shadow-sm">
            <Trash2 size={28} />
          </div>
          <h3 className="text-2xl font-black text-slate-800 mb-2">Párrafos vacíos detectados</h3>
          <p className="text-slate-500 text-sm mb-6 leading-relaxed">
            Se han identificado <strong>{emptyPassagesInfo.count}</strong> secciones o párrafos totalmente vacíos en este EPUB (debido al formato o separadores originales). ¿Qué deseas hacer?
          </p>

          <div className="flex flex-col gap-3">
            <button
              onClick={handleDeleteEmptyPassages}
              className="w-full bg-rose-600 hover:bg-rose-700 active:scale-[0.98] text-white font-extrabold py-3.5 px-6 rounded-2xl transition-all shadow-md cursor-pointer text-sm"
            >
              🗑️ Eliminar todos los vacíos
            </button>
            <button
              onClick={handleKeepEmptyPassages}
              className="w-full bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-slate-700 font-extrabold py-3.5 px-6 rounded-2xl transition-all border border-slate-250 cursor-pointer text-sm"
            >
              🔎 Mantener y revisar en el editor
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderFaqModal = () => {
    if (!isFaqOpen) return null;

    return (
      <div className="fixed inset-0 z-[200] bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4 md:p-8 animate-in fade-in duration-200">
        <div className="bg-white w-full max-w-5xl h-[85vh] rounded-[2.5rem] overflow-hidden shadow-2xl flex flex-col animate-in zoom-in-95 duration-200 border border-slate-200">
          {/* Header */}
          <div className="px-8 py-5 bg-gradient-to-r from-amber-50 to-amber-100/30 border-b border-rose-100/50 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="bg-amber-100 p-2.5 rounded-xl text-amber-600 shadow-inner"><HelpCircle size={22} /></div>
              <div>
                <h3 className="font-extrabold text-slate-800 text-lg leading-tight">Guía de Ayuda & F.A.Q.</h3>
                <p className="text-xs text-slate-500 font-medium italic">Todo lo que necesitas saber para crear auténticas joyas interactivas</p>
              </div>
            </div>
            <button 
              onClick={() => setIsFaqOpen(false)} 
              className="p-2 bg-slate-105 hover:bg-slate-200 rounded-full transition-all text-slate-400 hover:text-slate-900 cursor-pointer border border-slate-200/45 shadow-sm"
            >
              <X size={20} />
            </button>
          </div>

          {/* Body */}
          <div className="flex flex-1 overflow-hidden">
            {/* Sidebar Tabs */}
            <aside className="w-64 bg-slate-100/60 border-r border-slate-150 p-4 shrink-0 flex flex-col gap-1.5 overflow-y-auto">
              <button
                onClick={() => setFaqTab('import')}
                className={`w-full text-left px-4 py-3 rounded-xl font-bold text-xs flex items-center gap-2.5 tracking-wide transition-all cursor-pointer ${faqTab === 'import' ? 'bg-amber-100/80 text-amber-900 border-l-4 border-amber-500 shadow-sm' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'}`}
              >
                <BookOpen size={16} />
                1. IMPORTACIÓN Y MODOS
              </button>
              <button
                onClick={() => setFaqTab('links')}
                className={`w-full text-left px-4 py-3 rounded-xl font-bold text-xs flex items-center gap-2.5 tracking-wide transition-all cursor-pointer ${faqTab === 'links' ? 'bg-amber-100/80 text-amber-900 border-l-4 border-amber-500 shadow-sm' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'}`}
              >
                <Hash size={16} />
                2. ENLACES AUTOMÁTICOS
              </button>
              <button
                onClick={() => setFaqTab('images')}
                className={`w-full text-left px-4 py-3 rounded-xl font-bold text-xs flex items-center gap-2.5 tracking-wide transition-all cursor-pointer ${faqTab === 'images' ? 'bg-amber-100/80 text-amber-900 border-l-4 border-amber-500 shadow-sm' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'}`}
              >
                <ImageIcon size={16} />
                3. GESTIÓN DE IMÁGENES
              </button>
              <button
                onClick={() => setFaqTab('maps')}
                className={`w-full text-left px-4 py-3 rounded-xl font-bold text-xs flex items-center gap-2.5 tracking-wide transition-all cursor-pointer ${faqTab === 'maps' ? 'bg-amber-100/80 text-amber-900 border-l-4 border-amber-500 shadow-sm' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'}`}
              >
                <Map size={16} />
                4. MAPAS, OBJETOS Y FLUJO
              </button>
              <button
                onClick={() => setFaqTab('menu')}
                className={`w-full text-left px-4 py-3 rounded-xl font-bold text-xs flex items-center gap-2.5 tracking-wide transition-all cursor-pointer ${faqTab === 'menu' ? 'bg-amber-100/80 text-amber-900 border-l-4 border-amber-500 shadow-sm' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'}`}
              >
                <Layout size={16} />
                5. MENÚ SUPERIOR
              </button>
              <button
                onClick={() => setFaqTab('audio')}
                className={`w-full text-left px-4 py-3 rounded-xl font-bold text-xs flex items-center gap-2.5 tracking-wide transition-all cursor-pointer ${faqTab === 'audio' ? 'bg-indigo-100/80 text-indigo-900 border-l-4 border-indigo-500 shadow-sm' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'}`}
              >
                <Music size={16} />
                6. SISTEMA DE AUDIO
              </button>
              <button
                onClick={() => setFaqTab('author_tips')}
                className={`w-full text-left px-4 py-3 rounded-xl font-bold text-xs flex items-center gap-2.5 tracking-wide transition-all cursor-pointer ${faqTab === 'author_tips' ? 'bg-amber-100/80 text-amber-900 border-l-4 border-amber-500 shadow-sm' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'}`}
              >
                <Sparkles size={16} />
                7. CONSEJOS AUTOR / IFID
              </button>

              <div className="mt-auto p-4 bg-amber-50 rounded-2xl border border-amber-100 text-[11px] text-amber-800 leading-relaxed font-semibold">
                <strong>¿Sabías qué?</strong> El editor funciona offline guardando tus progresos localmente en tiempo real de forma segura.
              </div>
            </aside>

            {/* Tab Contents */}
            <main className="flex-1 overflow-y-auto p-8 custom-scrollbar bg-slate-50/20">
              {faqTab === 'import' && (
                <div className="space-y-6 animate-in fade-in duration-150">
                  <h4 className="text-xl font-extrabold text-slate-800 flex items-center gap-2">
                    <BookOpen className="text-amber-500 w-5 h-5 animate-bounce" /> Importación de EPUB y Modos de Conversión
                  </h4>
                  <p className="text-slate-600 text-sm leading-relaxed">
                    ePub2Twine te permite reconvertir de manera limpia cualquier libro digital estándar (EPUB) en un juego interactivo de Twine totalmente web. Solo arrastra el archivo EPUB en la sección de inicio o cárgalo.
                  </p>
                  
                  <div className="grid sm:grid-cols-2 gap-6 pt-2">
                    <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-3">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
                        <h5 className="font-extrabold text-slate-800 text-sm">Modo Páginas (Novelas o Relatos)</h5>
                      </div>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        Este modo asocia cada recurso/capítulo HTML original del ePub a un pasaje independiente de Twine. Mantiene el sentido secuencial y la cohesión de capítulos grandes. Es la mejor elección para historias estructuradas por capítulos, relatos interactivos o novelas visuales.
                      </p>
                    </div>

                    <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-3">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-indigo-500"></span>
                        <h5 className="font-extrabold text-slate-800 text-sm">Modo Párrafos (Librojuegos Clásicos)</h5>
                      </div>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        Excelente para clásicos tipo "Elige tu propia aventura" o juegos de rol. El motor escanea el texto del ePub para agrupar contenido basándose en números de párrafo (ej. 1, 24, 305). Si el ePub contiene una lista larga de secciones numeradas en un mismo archivo, las separa en pasajes individuales de forma automática.
                      </p>
                    </div>
                  </div>

                  <div className="bg-slate-100/50 p-5 rounded-2xl border border-slate-200/60 leading-relaxed text-xs text-slate-600">
                    <strong>💡 Reimportación de HTML:</strong> Si exportaste tu proyecto terminado, puedes importarlo directamente de nuevo en la pantalla inicial haciendo clic en <em>"¿Ya tienes un HTML de Twine?"</em>. El editor restaurará todos los textos, imágenes, CSS y configuraciones de mapas para que sigas trabajando exactamente donde lo guardaste.
                  </div>
                </div>
              )}

              {faqTab === 'links' && (
                <div className="space-y-6 animate-in fade-in duration-150">
                  <h4 className="text-xl font-extrabold text-slate-800 flex items-center gap-2">
                    <Hash className="text-amber-500 w-5 h-5" /> Enlaces y Vinculación entre Pasajes
                  </h4>
                  <p className="text-slate-600 text-sm leading-relaxed">
                    Un librojuego cobra vida gracias a los saltos entre sus secciones. ePub2Twine implementa un robusto sistema automatizado de enlaces y cómodas opciones de edición manual.
                  </p>

                  <div className="space-y-4">
                    <div className="flex items-start gap-3 bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
                      <div className="bg-emerald-50 text-emerald-600 p-2 rounded-lg mt-0.5 shrink-0"><CheckCircle2 size={16} /></div>
                      <div>
                        <h5 className="font-extrabold text-slate-800 text-sm">Conversión Automática Inteligente</h5>
                        <p className="text-xs text-slate-500 leading-relaxed mt-1">
                          El conversor escanea descripciones imperativas como *"pasa al 45"*, *"ve al 18"*, *"dirígete al 101"* o *"si decides atacar vete al 3"*. Convierte estos disparadores numéricos de manera transparente en enlaces interactivos sin alterar la belleza tipográfica del manuscrito.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3 bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
                      <div className="bg-amber-50 text-amber-600 p-2 rounded-lg mt-0.5 shrink-0"><CheckCircle2 size={16} /></div>
                      <div>
                        <h5 className="font-extrabold text-slate-800 text-sm">Copiar Nombre del Pasaje</h5>
                        <p className="text-xs text-slate-500 leading-relaxed mt-1">
                          En la barra lateral derecha del editor tienes la lista completa de todos los pasajes. Puedes buscar pasajes rápidamente con el buscador y copiar su nombre exacto haciendo clic en cada uno de ellos, facilitando enormemente la creación manual de los enlaces.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3 bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
                      <div className="bg-indigo-50 text-indigo-600 p-2 rounded-lg mt-0.5 shrink-0"><CheckCircle2 size={16} /></div>
                      <div>
                        <h5 className="font-extrabold text-slate-800 text-sm">Escritura Manual en Harlowe</h5>
                        <p className="text-xs text-slate-500 leading-relaxed mt-1">
                          Puedes escribir enlaces en cualquier sitio con el formato oficial de Twine / Harlowe: <code>{"[[Texto del Enlace|Destino]]"}</code>, por ejemplo <code>{"[[Abrir el cofre misterioso|Sección 45]]"}</code> o <code>{"[[Volver al inicio|Inicio]]"}</code>.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {faqTab === 'images' && (
                <div className="space-y-6 animate-in fade-in duration-150">
                  <h4 className="text-xl font-extrabold text-slate-800 flex items-center gap-2">
                    <ImageIcon className="text-amber-500 w-5 h-5" /> Imágenes, Recursos y Rutas
                  </h4>
                  <p className="text-slate-600 text-sm leading-relaxed">
                    Las ilustraciones son clave para el ambiente de tu aventura. Durante el desempaquetado del ePub, el motor localiza las imágenes y genera referencias seguras para ellas.
                  </p>

                  <div className="bg-amber-50 p-5 rounded-2xl border border-amber-100 text-xs text-slate-700 space-y-2">
                    <h5 className="font-extrabold text-sm flex items-center gap-2">⚠️ Regla Importante de los Navegadores:</h5>
                    <p className="leading-relaxed">
                      El archivo HTML de salida que exportas desde ePub2Twine se ejecuta localmente en el navegador del jugador. Por cuestiones de seguridad informática, los navegadores impiden embeber archivos enteros pesados de forma interna en un único HTML independiente si son excesivos. Por tanto, las imágenes deben guardarse en una carpeta local junto a tu archivo.
                    </p>
                  </div>

                  <div className="space-y-4">
                    <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-2">
                      <h5 className="font-bold text-slate-800 text-sm">1. La carpeta local de imágenes (Ej. img/)</h5>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        Por defecto, el sistema configura el prefijo masivo como <code>img/</code>. Al exportar el HTML interactivo, crea una carpeta llamada <code>img</code> al lado del HTML y coloca allí las ilustraciones de tu libro original.
                      </p>
                    </div>

                    <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-2">
                      <h5 className="font-bold text-slate-800 text-sm">2. Mappeo y Servidores Externos</h5>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        En la pestaña <strong>Multimedia</strong> del editor central, puedes definir el prefijo globalmente para todas (por ejemplo, si subiste las ilustraciones a un servidor tuyo externo como <code>https://miweb.com/aventura/img/</code>). También puedes cambiar individualmente el nombre o la ruta concreta para cada una de las imágenes listadas.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {faqTab === 'maps' && (
                <div className="space-y-6 animate-in fade-in duration-150">
                  <h4 className="text-xl font-extrabold text-slate-800 flex items-center gap-2">
                    <Map className="text-amber-500 w-5 h-5 animate-pulse" /> Mapas de Cartografía, Objetos de Inventario y Flujos
                  </h4>
                  <p className="text-slate-600 text-sm leading-relaxed">
                    ePub2Twine rediseña por completo la experiencia de tus librojuegos incorporando cartografía dinámica descubrible, gestión de mochilas de objetos/inventario e instrumentos editoriales avanzados como el nuevo <strong>Mapa de Relaciones</strong>.
                  </p>

                  <div className="space-y-4">
                    <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-3">
                      <div className="flex items-center gap-2">
                        <span className="bg-amber-100 text-amber-700 font-extrabold text-[10px] px-2 py-0.5 rounded-full">🗺️ SISTEMA DE CARTOGRAFÍA</span>
                        <h5 className="font-bold text-slate-800 text-sm">Declarar y Entregar Mapas</h5>
                      </div>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        Puedes marcar cualquier pasaje que contenga una ilustración o descripción cartográfica pulsando <strong>"Definir Mapa"</strong>. En cualquier otro pasaje de la aventura, puedes utilizar el selector de <strong>"Entrega de Mapas"</strong> para que el jugador desbloquee ese plano del terreno al transicionar por él. Podrá acceder a ellos a través de un visualizador animado en la cabecera interactiva del juego.
                      </p>
                    </div>

                    <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-3">
                      <div className="flex items-center gap-2">
                        <span className="bg-yellow-100 text-yellow-800 font-extrabold text-[10px] px-2 py-0.5 rounded-full">🎒 SISTEMA DE OBJETOS INTERACTIVOS</span>
                        <h5 className="font-bold text-slate-800 text-sm">Convertir Párrafos en Ítems y Entregar Inventario</h5>
                      </div>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        Puedes declarar pasajes como objetos utilizables de la aventura haciendo clic en <strong>"Definir Objeto"</strong> (por ejemplo, "Llave de Cobre" o "Poción de Salud"). Luego, en los párrafos clave de exploración, puedes usar el menú desplegable <strong>"Entrega de Objetos: Elegir qué objeto(s) se entregan"</strong>. El motor inyectará automáticamente un sistema de inventario persistente en la cabecera superior y una mochila de consulta dinámica para que el jugador gestione sus posesiones en vivo.
                      </p>
                    </div>

                    <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-3">
                      <div className="flex items-center gap-2">
                        <span className="bg-indigo-100 text-indigo-700 font-extrabold text-[10px] px-2 py-0.5 rounded-full">🗺️ MAPA DE FLUJO DE DECISIONES (NUEVO)</span>
                        <h5 className="font-bold text-slate-800 text-sm">El Visor Relacional de Historias</h5>
                      </div>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        El botón 🗺️ del menú lateral izquierdo accede a una completísima visualización interactiva de tu aventura en tarjetas estructuradas, abandonando obsoletos globos estáticos:
                      </p>
                      <ul className="list-disc pl-5 text-[11px] text-slate-400 space-y-1 leading-relaxed">
                        <li><strong className="text-slate-600">Código de Colores de Tarjetas</strong>: Gris para relatos normales, Amarillo para hilos que contienen objetos, Ámbar para descubrimientos geográficos, Rojo para callejones de muerte/Game Over y Verde para finales victoriosos.</li>
                        <li><strong className="text-slate-600">Interactividad de Arrastre</strong>: Ordena tus párrafos como mejor convenga a tu espacio, o pulsa el botón de organización automática (<span className="text-amber-600">⚡</span>) para recomputar un esquema de flujo basado en distancias.</li>
                        <li><strong className="text-slate-600 font-bold">Flujos Enfocados</strong>: Pasa el cursor por cualquier tarjeta para atenuar instantáneamente todas las secciones ajenas a su hilo de decisiones actual y ver líneas de conexión precisas desde qué punto entra el jugador y hacia cuáles tiene la opción de saltar.</li>
                      </ul>
                    </div>
                  </div>
                </div>
              )}

              {faqTab === 'menu' && (
                <div className="space-y-6 animate-in fade-in duration-150">
                  <h4 className="text-xl font-extrabold text-slate-800 flex items-center gap-2">
                    <Layout className="text-amber-500 w-5 h-5" /> Estructura y Funcionamiento del Menú Superior
                  </h4>
                  <p className="text-slate-600 text-sm leading-relaxed">
                    Las obras exportadas por ePub2Twine integran una espectacular barra superior interactiva. Se adapta de forma inteligente tanto a grandes monitores de PC como a pequeñas pantallas táctiles de teléfonos celulares.
                  </p>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="bg-white p-4 rounded-xl border border-slate-100 space-y-1 shadow-sm">
                      <h5 className="font-extrabold text-slate-800 text-xs">📒 Menú de Opciones</h5>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        Despliega u oculta de forma fluida el abanico de utilidades. Mantiene la interfaz de lectura libre de distracciones estéticas.
                      </p>
                    </div>

                    <div className="bg-white p-4 rounded-xl border-l-4 border-indigo-400 p-4 rounded-xl shadow-sm border-y border-slate-100 border-r border-slate-100/50 space-y-1">
                      <h5 className="font-extrabold text-indigo-900 text-xs flex items-center gap-1">🔊 / 🔇 Activar/Silenciar Audio</h5>
                      <p className="text-[11px] text-indigo-850/70 leading-relaxed">
                        Si has habilitado el sonido, aparece un botón flotante para silenciar la lectura. Almacena la preferencia del lector automáticamente.
                      </p>
                    </div>

                    <div className="bg-white p-4 rounded-xl border border-slate-100 space-y-1 shadow-sm">
                      <h5 className="font-extrabold text-slate-800 text-xs">💾 Guardado / 📁 Carga</h5>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        Permite grabar y recuperar de forma inmediata el estado completo de la andadura, la posición lectora e inventario de mapas y objetos descubiertos.
                      </p>
                    </div>

                    <div className="bg-white p-4 rounded-xl border border-slate-100 space-y-1 shadow-sm">
                      <h5 className="font-extrabold text-slate-800 text-xs">🗺️ Visor Cartográfico</h5>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        Este icono se ilumina en ámbar y vibra suavemente cuando descubres un mapa. Al pulsar para abrir, presenta una hermosa visualización del mapa con botones flotantes e interactivos.
                      </p>
                    </div>

                    <div className="bg-white p-4 rounded-xl border border-slate-100 space-y-1 shadow-sm">
                      <h5 className="font-extrabold text-slate-800 text-xs">🎒 Mochila de Inventario / Objetos</h5>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        Este icono aparece dinámicamente al adquirir tu primer objeto en la historia. Abre la mochila interactiva con el registro y descripción completa de los ítems coleccionados.
                      </p>
                    </div>

                    <div className="bg-white p-4 rounded-xl border border-slate-100 space-y-1 shadow-sm sm:col-span-2">
                      <h5 className="font-extrabold text-slate-800 text-xs">🔄 Reinicio Seguro</h5>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        Restablece todos los datos de juego almacenados (incluyendo mapas descubiertos y objetos en mochila) y devuelve el flujo de lectura al párrafo inicial.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {faqTab === 'audio' && (
                <div className="space-y-6 animate-in fade-in duration-150">
                  <h4 className="text-xl font-extrabold text-indigo-900 flex items-center gap-2">
                    <Music className="text-indigo-600 w-5 h-5 animate-pulse" /> Sistema de Audio, Música y Efectos de Sonido
                  </h4>
                  <p className="text-slate-600 text-sm leading-relaxed">
                    El sistema de audio integrado en <strong>ePub2Twine</strong> te permite dotar a tu librojuego de una profunda atmósfera sonora. El lector goza de un botón flotante para activar o desactivar la acústica en cualquier momento.
                  </p>

                  <div className="bg-indigo-50 border border-indigo-150 rounded-2xl p-5 border-l-4 border-indigo-500 space-y-2">
                    <h5 className="font-bold text-indigo-900 text-sm flex items-center gap-1.5 leading-none">📂 Carpeta de Origen "sonidos"</h5>
                    <p className="text-xs text-indigo-950/80 leading-relaxed">
                      Para garantizar la portabilidad absoluta, la ruta base obligatoria para todos los audios es una carpeta llamada <strong className="font-bold text-indigo-900">sonidos/</strong> que debe ubicarse en la raíz del juego exportado. Cualquier sonido que configures debe colocarse allí (ej: <code className="bg-indigo-100 px-1 rounded font-mono text-[10px]">sonidos/combate.mp3</code>).
                    </p>
                  </div>

                  <div className="space-y-4 pt-2">
                    <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-3">
                      <h5 className="font-bold text-indigo-900 text-sm flex items-center gap-1.5">🔊 1. Música en Bucle de Fondo (Global)</h5>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        Puedes configurar una banda sonora que suene de manera continua en bucle (loop) por defecto en todo el juego. Ve a la pestaña <strong className="text-slate-700">Recursos y Sonido</strong> (icono 📷 / 🎵), activa el motor de sonido e introduce la ruta (ej: <code className="bg-slate-100 px-1 rounded font-mono text-[10px]">sonidos/ambiente_principal.mp3</code>).
                      </p>
                    </div>

                    <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-3">
                      <h5 className="font-bold text-indigo-900 text-sm flex items-center gap-1.5">⚔️ 2. Música en Loop Específica de Párrafos (Tensión/Batalla)</h5>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        Si deseas cambiar la ambientación en un párrafo concreto (por ejemplo, música intensa de peligro o combate en un pasillo oscuro), pulsa en el botón <strong className="text-indigo-600 font-bold">🎵 Sonido</strong> del encabezado del párrafo, selecciona <strong className="text-indigo-700">Música Loop</strong> e indica la ruta (ej: <code className="bg-slate-100 px-1 rounded font-mono text-[10px]">sonidos/musica_combate.mp3</code>).
                      </p>
                      <p className="text-xs text-slate-500 leading-relaxed font-semibold">
                        Atención lectora limpia: Cuando el lector salga de este párrafo de peligro y entre en otro párrafo común, la música intensa se pausará de forma autónoma y la música de fondo tranquila (global) volverá a sonar donde se quedó.
                      </p>
                    </div>

                    <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-3">
                      <h5 className="font-bold text-indigo-900 text-sm flex items-center gap-1.5">🚪 3. Efectos de Sonido Únicos (SFX/Transición)</h5>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        Para eventos de un solo disparo (un derrumbe sorpresivo, risas lejanas o el chirrido de una puerta), selecciona la opción <strong className="text-indigo-600 font-bold">Efecto (Play 1)</strong> e indica el archivo.
                      </p>
                      <p className="text-xs text-indigo-500 font-bold bg-indigo-50/50 p-2.5 rounded-lg border border-indigo-100 leading-relaxed">
                        🛡️ Retorno Inteligente: Durante la reproducción del efecto acústico (SFX), la música de fondo que estaba sonando se pausará temporalmente para no empañar el efecto. Tan pronto como el sonido del efecto finalice de reproducirse, la música de fondo regresará automáticamente a su curso de forma imperceptible.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {faqTab === 'author_tips' && (
                <div className="space-y-6 animate-in fade-in duration-150">
                  <h4 className="text-xl font-extrabold text-slate-800 flex items-center gap-2">
                    <Sparkles className="text-amber-500 w-5 h-5 animate-pulse" /> Consejos Útiles de Autor y Dudas Comunes
                  </h4>
                  
                  <div className="space-y-4">
                    <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-2">
                      <h5 className="font-bold text-slate-800 text-sm">¿Cómo persisten las partidas guardadas de mis testeos? (IFID Estable)</h5>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        Para que un navegador diferencie un juego de otro, utiliza un identificador de historia llamado <strong>IFID</strong>. Nuestro sistema calcula inteligentemente un IFID de almacenamiento en base al título de tu obra. Esto garantiza que cuando realices cambios en el editor y entres a previsualizar, tus datos guardados localmente persistan en lugar de borrarse en cada previsualización.
                      </p>
                    </div>

                    <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-2">
                      <h5 className="font-bold text-slate-800 text-sm">Personalización Visual Absoluta</h5>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        Puedes añadir cualquier regla CSS de forma masiva en la pestaña de <strong>Editor CSS</strong>. Dado que usamos Harlowe como formato de base, puedes rediseñar el fondo del texto, cambiar el tamaño, agregar degradados o rediseñar los botones para dar un toque artístico único a tu librojuego.
                      </p>
                    </div>

                    <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-2">
                      <h5 className="font-bold text-slate-800 text-sm">Uso Compartido</h5>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        Una vez descargado el HTML final, es 100% autoejecutable. Puedes subirlo a plataformas populares de videojuegos indie como <strong>itch.io</strong>, cargarlo en servidores personales o empaquetarlo en una App nativa para dispositivos celulares con sumas facilidades.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </main>
          </div>

          {/* Footer */}
          <div className="px-8 py-4 bg-slate-50 border-t border-slate-200/60 flex items-center justify-between text-slate-500 text-xs shrink-0">
            <span>ePub2Twine v1.3.0 — El conversor definitivo de librojuegos</span>
            <button 
              onClick={() => setIsFaqOpen(false)}
              className="bg-amber-500 hover:bg-amber-600 active:scale-95 text-white font-extrabold px-6 py-2 rounded-xl transition-all shadow-md cursor-pointer"
            >
              ¡Entendido, a crear!
            </button>
          </div>
        </div>
      </div>
    );
  };

  const resetToHome = () => {
    setStatus({ step: 'mode_selection', message: '' });
    setConversionMode(null);
  };

  if (status.step === 'mode_selection' || status.step === 'unzipping') {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-slate-900">
        <div className="max-w-6xl w-full">
          <header className="mb-10 text-center relative flex flex-col items-center">
            {/* Top Bar with FAQ and User Profile / Cloud Login */}
            <div className="w-full flex items-center justify-between mb-4">
              <div className="text-left">
                {currentUser && (
                  <span className="text-[11px] font-bold text-emerald-600 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full inline-flex items-center gap-1.5 shadow-xs">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                    Nube Conectada
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2.5">
                {isAdminUser && (
                  <button
                    onClick={() => setIsAdminModalOpen(true)}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-2xl text-xs font-black transition-all cursor-pointer shadow-xs active:scale-95"
                    title="Panel de Control de Administrador (lavozdelosmuertos@gmail.com)"
                  >
                    <ShieldAlert size={14} className="text-rose-600" />
                    <span>Panel Admin</span>
                  </button>
                )}

                {currentUser ? (
                  <div className="flex items-center gap-1.5 bg-white border border-slate-200 shadow-sm px-2.5 py-1.5 rounded-2xl">
                    <button
                      type="button"
                      onClick={() => {
                        setProfilePickerContext(null);
                        setIsProfileModalOpen(true);
                      }}
                      title="Abrir Mi Perfil y Galería de Imágenes en Google Drive"
                      className="flex items-center gap-2 hover:bg-amber-50 px-1.5 py-0.5 rounded-xl transition-colors cursor-pointer"
                    >
                      {currentUser.photoURL ? (
                        <img src={currentUser.photoURL} alt={currentUser.displayName || ''} className="w-6 h-6 rounded-full" />
                      ) : (
                        <div className="w-6 h-6 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center font-bold text-xs">
                          {(currentUser.displayName || currentUser.email || 'U')[0].toUpperCase()}
                        </div>
                      )}
                      <span className="text-xs font-bold text-slate-700 hidden sm:inline max-w-[130px] truncate">
                        {currentUser.displayName || currentUser.email}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ${
                          driveAccessToken
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        <HardDrive size={11} />
                        <span className="hidden md:inline">{driveAccessToken ? 'Drive activo' : 'Perfil / Drive'}</span>
                      </span>
                    </button>
                    <button 
                      onClick={handleLogout}
                      title="Cerrar sesión de la nube"
                      className="text-slate-400 hover:text-amber-700 p-1 rounded-lg transition-colors cursor-pointer"
                    >
                      <LogOut size={14} />
                    </button>
                    {!isAdminUser && (
                      <button
                        onClick={handleDeleteSelfAccount}
                        title="Eliminar mi cuenta y datos en la nube (RGPD)"
                        className="text-slate-300 hover:text-rose-600 p-1 rounded-lg transition-colors cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                ) : (
                  <button 
                    onClick={handleLogin}
                    className="flex items-center gap-2 px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-700 shadow-sm transition-all cursor-pointer hover:border-amber-400 active:scale-95"
                    title="Inicia sesión o regístrate para sincronizar tus proyectos en la nube"
                  >
                    <Cloud size={15} className="text-amber-500" />
                    <span>Iniciar Sesión / Registro</span>
                  </button>
                )}

                <button 
                  onClick={() => setIsFaqOpen(true)}
                  className="flex items-center gap-2 px-4 py-2 bg-white hover:bg-amber-100/60 hover:border-amber-300 text-slate-700 hover:text-amber-900 rounded-2xl font-bold text-xs transition-all shadow-sm border border-slate-200 cursor-pointer"
                >
                  <HelpCircle className="w-4 h-4 text-amber-500" />
                  Guía & F.A.Q.
                </button>
              </div>
            </div>
            
            <h1 className="text-4xl font-extrabold text-slate-900 mb-2 tracking-tight animate-pulse">ePub2Twine</h1>
            <p className="text-slate-500 font-medium italic">Transforma tu ePub en una aventura interactiva</p>

            {cloudMessage && (
              <div className="mt-4 px-4 py-2 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl text-xs font-bold flex items-center gap-2 animate-in fade-in duration-200 shadow-sm">
                <Check size={14} className="text-amber-600" />
                <span>{cloudMessage}</span>
                <button onClick={() => setCloudMessage(null)} className="text-amber-400 hover:text-amber-800 ml-1 cursor-pointer">
                  <X size={12} />
                </button>
              </div>
            )}
          </header>

          <div className="grid md:grid-cols-3 gap-10">
            <div className="md:col-span-2 space-y-6">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold flex items-center gap-3 text-slate-800">
                  <Layout size={20} className="text-amber-600" /> Nuevo Proyecto
                </h2>
              </div>

              {/* OPCIÓN DESTACADA: ESCRIBIR DESDE CERO */}
              <div 
                onClick={() => {
                  if (conversionMode) {
                    setConversionMode(null);
                  }
                }}
                className={`bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-slate-50 border-2 border-amber-300/90 rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5 shadow-sm hover:border-amber-400 transition-all group ${conversionMode ? 'cursor-pointer hover:ring-2 hover:ring-amber-300' : ''}`}
                title={conversionMode ? "Pulsa para deseleccionar modo y volver a mostrar la opción de cargar HTML" : undefined}
              >
                <div className="flex items-start gap-4">
                  <div className="p-3 bg-amber-500 text-white rounded-2xl shadow-md shrink-0 group-hover:scale-105 transition-transform">
                    <PenLine size={24} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-extrabold text-slate-800 text-base">Escribir Historia desde Cero</h3>
                      <span className="text-[10px] bg-amber-200 text-amber-900 font-black px-2 py-0.5 rounded-full uppercase tracking-wider">
                        Recomendado
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed max-w-xl">
                      Crea tu librojuego o novela interactiva directamente en el editor sin necesidad de un ePub previo. Aprovecha el mapa dinámico de decisiones, sistema de guardado, sonido y exportación HTML.
                    </p>
                    {conversionMode && (
                      <p className="text-[11px] text-amber-700 font-bold mt-1.5 flex items-center gap-1.5 animate-in fade-in duration-150">
                        <span>💡 Haz clic aquí para restablecer y volver a mostrar la opción de cargar archivo HTML</span>
                      </p>
                    )}
                  </div>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setNewProjectInitialMode('paragraphs');
                    setIsNewProjectModalOpen(true);
                  }}
                  className="px-5 py-3 bg-amber-500 hover:bg-amber-600 active:scale-95 text-white font-extrabold text-xs rounded-2xl shadow-md transition-all flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <span>Empezar en Blanco</span>
                </button>
              </div>

              <div className="flex items-center gap-4 my-1">
                <div className="h-px bg-slate-200 flex-1"></div>
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">o importar desde archivo</span>
                <div className="h-px bg-slate-200 flex-1"></div>
              </div>
              
              <div className="grid sm:grid-cols-2 gap-6">
                <button 
                  onClick={() => setConversionMode(prev => prev === 'pages' ? null : 'pages')} 
                  className={`bg-white p-8 rounded-3xl shadow-xl border-2 transition-all text-left hover:scale-[1.02] active:scale-95 group ${conversionMode === 'pages' ? 'border-amber-400 ring-4 ring-amber-50' : 'border-transparent hover:border-amber-200'}`}
                  title={conversionMode === 'pages' ? "Haz clic para deseleccionar este modo" : undefined}
                >
                  <BookOpen className={`w-8 h-8 mb-6 transition-transform group-hover:scale-110 ${conversionMode === 'pages' ? 'text-amber-600' : 'text-amber-400'}`} />
                  <div className="flex items-center justify-between">
                    <h3 className="text-xl font-bold text-slate-800 mb-3">Modo Páginas</h3>
                    {conversionMode === 'pages' && (
                      <span className="text-[10px] text-amber-700 bg-amber-100 font-bold px-2 py-0.5 rounded-md mb-3">Activo (clic para quitar)</span>
                    )}
                  </div>
                  <p className="text-slate-500 text-sm leading-relaxed">Cada sección del ePub se convierte en un pasaje de Twine. Ideal para novelas visuales.</p>
                </button>
                <button 
                  onClick={() => setConversionMode(prev => prev === 'paragraphs' ? null : 'paragraphs')} 
                  className={`bg-white p-8 rounded-3xl shadow-xl border-2 transition-all text-left hover:scale-[1.02] active:scale-95 group ${conversionMode === 'paragraphs' ? 'border-indigo-400 ring-4 ring-indigo-50' : 'border-transparent hover:border-indigo-200'}`}
                  title={conversionMode === 'paragraphs' ? "Haz clic para deseleccionar este modo" : undefined}
                >
                  <Hash className={`w-8 h-8 mb-6 transition-transform group-hover:scale-110 ${conversionMode === 'paragraphs' ? 'text-indigo-600' : 'text-indigo-400'}`} />
                  <div className="flex items-center justify-between">
                    <h3 className="text-xl font-bold text-slate-800 mb-3">Modo Párrafos</h3>
                    {conversionMode === 'paragraphs' && (
                      <span className="text-[10px] text-indigo-700 bg-indigo-100 font-bold px-2 py-0.5 rounded-md mb-3">Activo (clic para quitar)</span>
                    )}
                  </div>
                  <p className="text-slate-500 text-sm leading-relaxed">Detecta numeración para crear un Libro-Juego clásico tipo "Elige tu propia aventura".</p>
                </button>
              </div>

              {/* SECCIÓN DE CARGA INTEGRADA */}
              <div className={`transition-all duration-500 transform ${conversionMode ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 translate-y-4 scale-95 pointer-events-none h-0'}`}>
                <div className="bg-white p-6 rounded-3xl shadow-xl border border-slate-200">
                  {status.step === 'unzipping' ? (
                    <div className="py-12 flex flex-col items-center">
                      <Loader2 className="w-12 h-12 text-amber-500 animate-spin mb-4" />
                      <p className="text-slate-600 font-bold uppercase tracking-widest text-xs">{status.message || 'Analizando...'}</p>
                    </div>
                  ) : (
                    <div className="border-2 border-dashed border-slate-200 rounded-2xl p-10 hover:border-amber-400 hover:bg-amber-50 transition-all relative group text-center">
                      <input type="file" accept=".epub" onChange={handleFileUpload} className="absolute inset-0 opacity-0 cursor-pointer z-10" />
                      <div className="bg-slate-100 w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4 group-hover:bg-amber-100 group-hover:text-amber-600 text-slate-400 transition-colors">
                        <FileUp className="w-8 h-8" />
                      </div>
                      <p className="font-bold text-slate-800 text-lg">Seleccionar archivo ePub</p>
                      <p className="text-slate-400 text-sm mt-1">
                        Procesando como: <span className="text-amber-600 font-black uppercase tracking-wider">{conversionMode === 'pages' ? 'MODO PÁGINAS' : 'MODO PÁRRAFOS'}</span>
                      </p>

                      <div className="mt-4 pt-3 border-t border-slate-200/80 flex flex-col sm:flex-row items-center justify-center gap-3 text-xs text-slate-500 relative z-20">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConversionMode(null);
                          }}
                          className="font-bold text-slate-500 hover:text-amber-800 underline cursor-pointer"
                        >
                          ← Volver a ver opción de cargar HTML exportado
                        </button>
                        <span className="hidden sm:inline text-slate-300">|</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setNewProjectInitialMode(conversionMode || 'paragraphs');
                            setIsNewProjectModalOpen(true);
                          }}
                          className="font-bold text-amber-600 hover:text-amber-700 underline cursor-pointer"
                        >
                          Crear en blanco en este modo ➔
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* BOTÓN DE IMPORTACIÓN DESDE HTML */}
              {!conversionMode ? (
                <div className="pt-4 border-t border-slate-200">
                  <div className="relative group overflow-hidden bg-slate-900 rounded-2xl p-6 text-white shadow-xl hover:shadow-2xl transition-all cursor-pointer">
                    <input type="file" accept=".html" onChange={handleHtmlImport} className="absolute inset-0 opacity-0 cursor-pointer z-10" />
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-4">
                        <div className="bg-amber-500 p-3 rounded-xl"><FileCode size={24} /></div>
                        <div>
                          <h4 className="font-bold">¿Ya tienes un HTML de Twine?</h4>
                          <p className="text-slate-400 text-xs">Cárgalo para continuar editando donde lo dejaste.</p>
                        </div>
                      </div>
                      <div className="bg-white/10 p-2 rounded-full group-hover:translate-x-1 transition-transform">
                        <ArrowRight size={20} />
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => setConversionMode(null)}
                    className="text-xs text-slate-500 hover:text-amber-800 font-bold underline cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <FileCode size={14} className="text-amber-600" />
                    <span>¿Deseas cargar un HTML exportado previamente? Pulsa aquí para restaurar la opción</span>
                  </button>
                </div>
              )}
            </div>

            <div className="bg-white rounded-[2rem] shadow-xl border border-slate-100 p-8 flex flex-col h-full max-h-[600px]">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-lg font-bold flex items-center gap-2 text-slate-800">
                  <History size={18} className="text-amber-600" /> Proyectos
                </h2>
                {/* Tabs Local vs Cloud */}
                <div className="flex bg-slate-100 p-1 rounded-xl text-xs font-bold">
                  <button
                    onClick={() => setProjectsTab('local')}
                    className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${projectsTab === 'local' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                  >
                    Locales ({projects.length})
                  </button>
                  <button
                    onClick={() => {
                      setProjectsTab('cloud');
                      if (currentUser) fetchCloudProjects(currentUser.uid);
                    }}
                    className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${projectsTab === 'cloud' ? 'bg-white text-amber-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                  >
                    <Cloud size={13} className={projectsTab === 'cloud' ? 'text-amber-500' : ''} />
                    Nube ({cloudProjects.length})
                  </button>
                </div>
              </div>

              {projectsTab === 'local' ? (
                <div className="flex-1 overflow-y-auto space-y-3 pr-2 custom-scrollbar">
                  {projects.length > 0 ? projects.sort((a,b) => new Date(b.lastModified).getTime() - new Date(a.lastModified).getTime()).map(p => (
                    <div key={p.id} onClick={() => loadProject(p.id)} className="group bg-slate-50 p-4 rounded-2xl border border-transparent hover:border-amber-300 hover:bg-amber-50 cursor-pointer transition-all flex items-center justify-between">
                      <div className="overflow-hidden flex-1 mr-2">
                        <p className="font-bold text-sm text-slate-800 truncate group-hover:text-amber-950 transition-colors">{p.name}</p>
                        <div className="flex items-center gap-2 mt-1.5">
                          <span className={`text-[10px] uppercase font-black px-1.5 py-0.5 rounded ${p.mode === 'pages' ? 'bg-amber-200 text-amber-700' : 'bg-indigo-200 text-indigo-700'}`}>
                            {p.mode}
                          </span>
                          <span className="text-[10px] text-slate-400 font-bold uppercase">
                            {new Date(p.lastModified).toLocaleDateString()}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={(e) => uploadLocalProjectToCloud(p.id, e)}
                          title="Subir copia a la Nube (Firestore)"
                          className="p-2 text-slate-400 hover:text-amber-600 hover:bg-amber-100 rounded-lg transition-all"
                        >
                          <UploadCloud size={16} />
                        </button>
                        <button 
                          onClick={(e) => deleteProject(p.id, e)} 
                          title="Eliminar de almacenamiento local"
                          className="p-2 text-slate-300 hover:text-rose-500 hover:bg-rose-50 rounded-lg transition-all"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  )) : (
                    <div className="text-center py-16 text-slate-400">
                      <History className="w-10 h-10 mx-auto mb-2 opacity-30 text-slate-400" />
                      <p className="text-xs font-semibold">No hay proyectos locales guardados.</p>
                    </div>
                  )}
                </div>
              ) : (
                /* TAB CLOUD */
                <div className="flex-1 overflow-y-auto space-y-3 pr-2 custom-scrollbar flex flex-col">
                  {!currentUser ? (
                    <div className="my-auto text-center p-6 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                      <Cloud size={36} className="text-amber-500 mx-auto mb-3" />
                      <h4 className="font-extrabold text-slate-800 text-sm mb-1">Guarda en la Nube</h4>
                      <p className="text-xs text-slate-500 leading-relaxed mb-4">
                        Conecta tu cuenta de Google para almacenar tus librojuegos en la nube de forma segura y acceder desde cualquier lugar.
                      </p>
                      <button
                        onClick={handleLogin}
                        className="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-600 active:scale-95 text-white font-extrabold text-xs rounded-xl shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
                      >
                        <Cloud size={15} /> Iniciar sesión con Google
                      </button>
                    </div>
                  ) : isCloudLoading ? (
                    <div className="py-20 flex flex-col items-center justify-center text-slate-400">
                      <Loader2 size={26} className="animate-spin text-amber-500 mb-2" />
                      <p className="text-xs font-semibold">Cargando proyectos en la nube...</p>
                    </div>
                  ) : cloudProjects.length > 0 ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-[11px] text-slate-400 px-1 font-semibold">
                        <span>Almacenados en Firestore</span>
                        <button 
                          onClick={() => fetchCloudProjects(currentUser.uid)} 
                          className="hover:text-amber-600 flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw size={11} /> Refrescar
                        </button>
                      </div>
                      {cloudProjects.map(cp => (
                        <div key={cp.id} onClick={() => loadCloudProject(cp)} className="group bg-slate-50 p-4 rounded-2xl border border-transparent hover:border-amber-300 hover:bg-amber-50 cursor-pointer transition-all flex items-center justify-between">
                          <div className="overflow-hidden flex-1 mr-2">
                            <p className="font-bold text-sm text-slate-800 truncate group-hover:text-amber-950 transition-colors flex items-center gap-1.5">
                              <Cloud size={13} className="text-amber-500 shrink-0" />
                              <span className="truncate">{cp.name}</span>
                            </p>
                            <div className="flex items-center gap-2 mt-1.5">
                              <span className={`text-[10px] uppercase font-black px-1.5 py-0.5 rounded ${cp.mode === 'pages' ? 'bg-amber-200 text-amber-700' : 'bg-indigo-200 text-indigo-700'}`}>
                                {cp.mode}
                              </span>
                              <span className="text-[10px] text-slate-400 font-bold uppercase">
                                {new Date(cp.lastModified).toLocaleDateString()}
                              </span>
                            </div>
                          </div>
                          <button 
                            onClick={(e) => handleDeleteCloudProject(cp, e)} 
                            title="Eliminar de la nube"
                            className="p-2 text-slate-300 hover:text-rose-500 hover:bg-rose-50 rounded-lg transition-all"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="my-auto text-center py-10 text-slate-400">
                      <Cloud size={32} className="mx-auto mb-2 opacity-30 text-amber-500" />
                      <p className="text-xs font-semibold">No tienes proyectos en la nube aún</p>
                      <p className="text-[11px] text-slate-400 mt-1 max-w-xs mx-auto">
                        Abre un proyecto local y pulsa el botón <strong className="text-amber-600">☁️ Subir</strong> o guárdalo directamente en el editor.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
        {renderFaqModal()}
        <AuthModal 
          isOpen={isAuthModalOpen} 
          onClose={() => setIsAuthModalOpen(false)} 
          onSuccess={(msg) => {
            showCloudToast(msg);
            if (currentUser) fetchCloudProjects(currentUser.uid);
          }} 
        />
        <AdminPanelModal
          isOpen={isAdminModalOpen}
          onClose={() => setIsAdminModalOpen(false)}
          onNotice={(msg) => showCloudToast(msg)}
        />
        <NewProjectModal
          isOpen={isNewProjectModalOpen}
          initialMode={newProjectInitialMode}
          onClose={() => setIsNewProjectModalOpen(false)}
          onCreate={handleCreateBlankProject}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col h-screen overflow-hidden font-sans text-slate-900">
      {/* Modal de Visor de Pasaje Independiente */}
      {previewPassage && (
        <div className="fixed inset-0 z-[100] bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-5xl h-[90vh] rounded-3xl overflow-hidden shadow-2xl flex flex-col animate-in fade-in zoom-in-95 duration-200">
            <div className="px-6 py-4 bg-white border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="bg-amber-100 p-2 rounded-lg text-amber-600"><Play size={18} fill="currentColor" /></div>
                <h3 className="font-bold text-slate-800">Previsualizando sección: <span className="text-amber-600">{previewPassage}</span></h3>
              </div>
              <button onClick={() => setPreviewPassage(null)} className="p-2 hover:bg-slate-100 rounded-xl transition-colors text-slate-400 hover:text-slate-900">
                <X size={20} />
              </button>
            </div>
            <div className="flex-1 bg-slate-100 p-4">
              <iframe srcDoc={specificPreviewHtml} className="w-full h-full rounded-2xl bg-white shadow-inner border border-slate-200" title="Passage Preview" />
            </div>
          </div>
        </div>
      )}

      <header className="bg-white border-b border-slate-200 px-6 py-3 flex items-center justify-between shadow-sm z-10">
        <div className="flex items-center gap-4">
          <button onClick={resetToHome} className="p-2 hover:bg-slate-50 rounded-xl text-amber-600 transition-all cursor-pointer" title="Volver al menú principal">
             <Home className="w-5 h-5" />
          </button>
          <div className="flex flex-col">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                title="Haz clic para renombrar la aventura"
                placeholder="Nombre del proyecto..."
                className="font-bold text-sm text-slate-800 bg-transparent border-b border-dashed border-transparent hover:border-slate-300 focus:border-amber-500 outline-none max-w-[180px] sm:max-w-xs transition-colors"
              />
              <span className={`text-[9px] uppercase font-black px-1.5 py-0.5 rounded ${conversionMode === 'pages' ? 'bg-amber-100 text-amber-700' : 'bg-indigo-100 text-indigo-700'}`}>
                {conversionMode === 'pages' ? 'Páginas' : 'Párrafos'}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[10px] text-slate-400 uppercase font-bold tracking-widest">
              {lastSaved ? <span className="flex items-center gap-1"><History size={10} /> {lastSaved}</span> : <span>Sin guardar</span>}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => {
              setNewProjectInitialMode(conversionMode || 'paragraphs');
              setIsNewProjectModalOpen(true);
            }}
            className="px-2.5 py-1.5 bg-slate-100 hover:bg-amber-50 text-slate-700 hover:text-amber-800 border border-slate-200 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95"
            title="Crear otro proyecto desde cero"
          >
            <PenLine size={13} className="text-amber-600" />
            <span className="hidden md:inline">Nuevo Proyecto</span>
          </button>
          {isAdminUser && (
            <button
              onClick={() => setIsAdminModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-black transition-all cursor-pointer shadow-xs active:scale-95"
              title="Panel de Control de Administrador (lavozdelosmuertos@gmail.com)"
            >
              <ShieldAlert size={14} className="text-rose-600" />
              <span>Panel Admin</span>
            </button>
          )}

          {currentUser ? (
            <>
              <button
                onClick={() => {
                  setProfilePickerContext(null);
                  setIsProfileModalOpen(true);
                }}
                className="px-3 py-1.5 bg-white hover:bg-amber-50 text-slate-700 hover:text-amber-900 border border-slate-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs active:scale-95"
                title="Mi Perfil e Imágenes en Google Drive"
              >
                <HardDrive size={14} className={driveAccessToken ? 'text-emerald-600' : 'text-amber-500'} />
                <span className="hidden lg:inline">Perfil / Drive</span>
              </button>
              <button
                onClick={() => handleSaveToCloud(true)}
                disabled={isSavingToCloud}
                className="px-3.5 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200/80 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs active:scale-95"
                title="Guardar y sincronizar proyecto en la nube (Firestore)"
              >
                {isSavingToCloud ? <Loader2 size={14} className="animate-spin text-amber-600" /> : <Cloud size={14} className="text-amber-600" />}
                <span>{isSavingToCloud ? 'Guardando...' : 'Guardar en Nube'}</span>
              </button>
            </>
          ) : (
            <button
              onClick={handleLogin}
              className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs active:scale-95"
              title="Inicia sesión o regístrate para guardar en la nube"
            >
              <Cloud size={14} className="text-amber-500" />
              <span>Conectar Nube</span>
            </button>
          )}

          <button 
            onClick={() => setIsFaqOpen(true)}
            className="p-2 hover:bg-slate-100 border border-slate-200 rounded-xl text-slate-600 hover:text-amber-800 transition-all flex items-center gap-1.5 px-3 py-2 text-xs font-semibold cursor-pointer"
          >
            <HelpCircle className="w-4 h-4 text-amber-500" /> Guía & F.A.Q.
          </button>
          <button onClick={handleExport} className="bg-slate-900 hover:bg-slate-800 text-white px-5 py-2 rounded-xl text-sm font-bold flex items-center gap-2 shadow-md transition-all active:scale-95 cursor-pointer">
            <Download className="w-4 h-4" /> Exportar HTML
          </button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden relative">
        {/* BUSCADOR TOGGLEABLE */}
        {isSearchVisible && (
          <div className="absolute left-16 top-0 bottom-0 w-80 bg-white shadow-2xl border-r border-slate-200 z-[60] flex flex-col animate-in slide-in-from-left duration-200">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2"><Search size={16} /> Buscar Pasaje</h3>
              <button onClick={() => setIsSearchVisible(false)} className="p-1 hover:bg-slate-100 rounded-lg text-slate-400"><X size={16} /></button>
            </div>
            <div className="p-4">
              <input 
                autoFocus
                type="text" 
                placeholder="Nombre o contenido..." 
                className="w-full bg-slate-50 border border-slate-200 text-sm p-3 rounded-xl outline-none focus:ring-2 ring-amber-100 transition-all"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-1 custom-scrollbar">
              {filteredPassages.map((p) => (
                <button 
                  key={p.id} 
                  onClick={() => { scrollToPassage(p.id); setIsSearchVisible(false); }}
                  className="w-full text-left px-3 py-2.5 rounded-xl text-xs font-medium text-slate-600 hover:bg-amber-50 hover:text-amber-700 transition-all flex items-center justify-between group border border-transparent hover:border-amber-100"
                >
                  <span className="truncate">{p.name}</span>
                  <ChevronRight size={12} className="opacity-0 group-hover:opacity-100 transition-opacity" />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* SIDEBAR VERTICAL */}
        <aside className="w-16 bg-white border-r border-slate-200 flex flex-col items-center py-6 gap-5 shrink-0 z-[70]">
          <button 
            onClick={resetToHome} 
            className="p-2.5 rounded-xl transition-all text-slate-400 hover:text-amber-600 hover:bg-slate-50"
            title="Ir al Inicio (Menú Principal)"
          >
            <Home className="w-5 h-5" />
          </button>

          <div className="w-8 border-t border-slate-100 my-1"></div>

          <button 
            onClick={() => { setActiveTab('edit'); setIsSearchVisible(false); }} 
            className={`p-2.5 rounded-xl transition-all ${activeTab === 'edit' ? 'bg-amber-100 text-amber-600 shadow-sm font-bold' : 'text-slate-400 hover:text-slate-600'}`}
            title="Editor de Pasajes"
          >
            <Edit3 className="w-5 h-5" />
          </button>

          <button 
            onClick={() => { setActiveTab('multimedia'); setIsSearchVisible(false); }} 
            className={`p-2.5 rounded-xl transition-all ${activeTab === 'multimedia' ? 'bg-amber-100 text-amber-600' : 'text-slate-400 hover:text-slate-600'}`}
            title="Multimedia"
          >
            <ImageIcon className="w-5 h-5" />
          </button>
          
          <button 
            onClick={() => { setActiveTab('notes'); setIsSearchVisible(false); }} 
            className={`p-2.5 rounded-xl transition-all ${activeTab === 'notes' ? 'bg-amber-100 text-amber-600 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}
            title="Notas del Autor"
          >
            <MessageSquare className="w-5 h-5" />
          </button>

          <button 
            onClick={() => { setActiveTab('css'); setIsSearchVisible(false); }} 
            className={`p-2.5 rounded-xl transition-all ${activeTab === 'css' ? 'bg-indigo-100 text-indigo-600 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}
            title="Editor CSS"
          >
            <Code className="w-5 h-5" />
          </button>

          <button 
            onClick={() => { setActiveTab('map'); setIsSearchVisible(false); }} 
            className={`p-2.5 rounded-xl transition-all ${activeTab === 'map' ? 'bg-amber-100 text-amber-600 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}
            title="Mapa de Flujo de Decisiones"
          >
            <Map className="w-5 h-5" />
          </button>

          <div className="w-8 border-t border-slate-100 my-1"></div>

          <button 
            onClick={() => { setIsSearchVisible(!isSearchVisible); }} 
            className={`p-2.5 rounded-xl transition-all ${isSearchVisible ? 'bg-amber-500 text-white shadow-md' : 'text-slate-400 hover:text-slate-600 hover:bg-slate-50'}`}
            title="Buscar Pasajes"
          >
            <Search className="w-5 h-5" />
          </button>

          <button 
            onClick={() => { setActiveTab('preview'); setIsSearchVisible(false); }} 
            className={`p-2.5 rounded-xl transition-all ${activeTab === 'preview' ? 'bg-emerald-100 text-emerald-600 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}
            title="Play: Juego completo"
          >
            <Play className="w-5 h-5" />
          </button>

          <div className="mt-auto">
            <button 
              onClick={() => saveProject(true)} 
              className="p-2.5 rounded-xl text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition-all active:scale-90"
              title="Guardar Proyecto"
            >
              <Save className="w-6 h-6" />
            </button>
          </div>
        </aside>

        <main className="flex-1 bg-slate-50/50 overflow-hidden relative">
          {activeTab === 'edit' && (
            <div className="h-full overflow-y-auto p-4 sm:p-6 md:p-8 scroll-smooth" id="editor-scroll-area">
              <div className="max-w-3xl mx-auto space-y-6 pb-24">
                <div className="flex items-center justify-between mb-2">
                   <h2 className="text-xl font-bold text-slate-800 flex items-center gap-3">
                    <BookOpen className="text-amber-600" /> Pasajes ({epubData?.passages.length})
                  </h2>
                  <button onClick={() => insertPassage(0)} className="bg-slate-900 text-white px-4 py-2 rounded-xl text-xs font-bold hover:bg-slate-800 flex items-center gap-2 transition-all shadow-sm active:scale-95">
                    <Plus size={16} /> NUEVO INICIO
                  </button>
                </div>

                {epubData?.passages.map((p, index) => {
                  const isAnyDropdownOpen = activeMapDropdown === p.id || activeItemDropdown === p.id || activeAudioDropdown === p.id;
                  return (
                  <div key={p.id} ref={el => { passageRefs.current[p.id] = el; }} className={`group/passage ${isAnyDropdownOpen ? 'relative z-30' : 'relative z-10'}`}>
                    <div className={`bg-white rounded-3xl border-2 ${p.omitted ? 'opacity-50 border-slate-100 bg-slate-50/50' : 'border-slate-200 shadow-sm hover:shadow-md'} overflow-visible transition-all duration-300`}>
                      <div className={`px-6 py-4 flex flex-col gap-3 bg-slate-50/30 border-b border-slate-100 ${p.omitted ? 'rounded-3xl' : 'rounded-t-3xl'}`}>
                        {/* Fila superior: ID y Nombre del Pasaje (ocupa todo el ancho disponible) */}
                        <div className="flex items-center gap-4 w-full">
                          <span className="text-[10px] font-black text-slate-300 uppercase tracking-tighter w-8 flex items-center justify-center bg-slate-200/50 h-5 rounded font-mono">#{p.id}</span>
                          <input 
                            type="text" 
                            value={p.name} 
                            onChange={(e) => {
                              const newPassages = epubData!.passages.map(x => x.id === p.id ? { ...x, name: e.target.value } : x);
                              setEpubData({ ...epubData!, passages: newPassages });
                            }} 
                            className="font-bold text-slate-800 bg-transparent outline-none flex-1 text-base focus:text-amber-600 transition-colors" 
                            placeholder="Nombre del pasaje..."
                            title="Nombre de este párrafo / pasaje"
                          />
                        </div>

                        {/* Fila inferior: Barra de herramientas (configuraciones a la izquierda, acciones a la derecha) */}
                        <div className="flex items-center justify-between gap-3 flex-wrap border-t border-slate-100/85 pt-3">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => insertLinkIntoPassage(p.id)}
                              title="Añadir una opción o bifurcación [[...]] a este pasaje"
                              className="px-2.5 py-1.5 bg-slate-100 hover:bg-amber-100 text-slate-700 hover:text-amber-900 border border-slate-200/80 rounded-xl text-xs font-bold transition-all flex items-center gap-1 cursor-pointer active:scale-95 shadow-2xs"
                            >
                              <span>🔗</span>
                              <span>+ Enlace</span>
                            </button>
                          {(() => {
                            const isMap = p.tags?.includes('map');
                            const linkedMaps = p.tags?.filter(t => t.startsWith('maplnk-')).map(t => decodeURIComponent(t.substring(7))) || [];
                            
                            if (isMap) {
                              return (
                                <button 
                                  onClick={() => {
                                    const newTags = p.tags.filter(t => t !== 'map');
                                    const newPassages = epubData!.passages.map(x => x.id === p.id ? { ...x, tags: newTags } : x);
                                    setEpubData({ ...epubData!, passages: newPassages });
                                  }}
                                  title="Este pasaje es un Mapa. Haz clic para desmarcar."
                                  className="px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-300 shadow-sm hover:bg-amber-200"
                                >
                                  <span>🗺️ Es Mapa</span>
                                </button>
                              );
                            }

                            const isMapDropdownOpen = activeMapDropdown === p.id;

                            return (
                              <div className="relative flex items-center gap-1.5 bg-slate-100/80 rounded-xl px-2.5 py-1.5 border border-slate-200/60 shadow-sm">
                                <button 
                                  onClick={() => {
                                    const cleanTags = (p.tags || []).filter(t => !t.startsWith('maplnk-'));
                                    const newTags = [...cleanTags, 'map'];
                                    const newPassages = epubData!.passages.map(x => x.id === p.id ? { ...x, tags: newTags } : x);
                                    setEpubData({ ...epubData!, passages: newPassages });
                                  }}
                                  title="Marcar este pasaje como un mapa activo (contiene el mapa)"
                                  className="text-slate-500 hover:text-amber-800 text-xs font-bold transition-colors flex items-center gap-1"
                                >
                                  <span>🗺️</span>
                                  <span className="hidden lg:inline">Definir Mapa</span>
                                </button>

                                <div className="h-4 w-px bg-slate-300"></div>

                                <div className="relative text-xs">
                                  <button
                                    onClick={() => {
                                      setActiveMapDropdown(isMapDropdownOpen ? null : p.id);
                                      setActiveItemDropdown(null);
                                      setActiveAudioDropdown(null);
                                    }}
                                    className="font-semibold bg-transparent border-none outline-none text-slate-600 hover:text-amber-700 cursor-pointer flex items-center gap-1"
                                    title="Elegir qué mapa(s) descubiertos se entregan en este punto"
                                  >
                                    <span className="font-bold text-slate-400">Entrega:</span>
                                    <span className="max-w-[80px] truncate">
                                      {linkedMaps.length === 0 
                                        ? 'Nada' 
                                        : linkedMaps.length === 1 
                                          ? linkedMaps[0] 
                                          : `${linkedMaps.length} Maps`}
                                    </span>
                                    <span className="text-[9px] text-slate-400">▼</span>
                                  </button>

                                  {isMapDropdownOpen && (
                                    <>
                                      <div 
                                        className="fixed inset-0 z-40 bg-transparent" 
                                        onClick={() => setActiveMapDropdown(null)}
                                      />
                                      <div className="absolute left-0 top-full mt-2 w-64 max-w-[calc(100vw-3rem)] bg-white border border-slate-200 rounded-2xl shadow-2xl p-3 z-50 max-h-60 overflow-y-auto">
                                        <div className="font-semibold text-slate-400 text-[10px] uppercase tracking-wider mb-2">Entregar Mapas:</div>
                                        {mapPassages.length === 0 ? (
                                          <div className="text-slate-400 text-xs py-1 italic">No hay pasajes marcados como mapa.</div>
                                        ) : (
                                          <div className="flex flex-col gap-1.5">
                                            {mapPassages.map(mp => {
                                              const isChecked = linkedMaps.includes(mp.name);
                                              return (
                                                <label 
                                                  key={mp.id} 
                                                  className="flex items-center gap-2 text-xs font-medium text-slate-700 hover:bg-slate-50 p-1.5 rounded-lg cursor-pointer transition-all"
                                                >
                                                  <input 
                                                    type="checkbox"
                                                    checked={isChecked}
                                                    onChange={() => {
                                                      const otherTags = (p.tags || []).filter(t => !t.startsWith('maplnk-'));
                                                      let newLinkedMaps;
                                                      if (isChecked) {
                                                        newLinkedMaps = linkedMaps.filter(m => m !== mp.name);
                                                      } else {
                                                        newLinkedMaps = [...linkedMaps, mp.name];
                                                      }
                                                      const newMapLnkTags = newLinkedMaps.map(m => `maplnk-${encodeURIComponent(m)}`);
                                                      const newTags = [...otherTags, ...newMapLnkTags];
                                                      const newPassages = epubData!.passages.map(x => x.id === p.id ? { ...x, tags: newTags } : x);
                                                      setEpubData({ ...epubData!, passages: newPassages });
                                                    }}
                                                    className="rounded text-amber-600 focus:ring-amber-500 border-slate-300"
                                                  />
                                                  <span className="truncate">{mp.name}</span>
                                                </label>
                                              );
                                            })}
                                          </div>
                                        )}
                                      </div>
                                    </>
                                  )}
                                </div>
                              </div>
                            );
                          })()}

                          {(() => {
                            const isItem = p.tags?.includes('item');
                            const linkedItems = p.tags?.filter(t => t.startsWith('itemlnk-')).map(t => decodeURIComponent(t.substring(8))) || [];
                            
                            if (isItem) {
                              return (
                                <button 
                                  onClick={() => {
                                    const newTags = p.tags.filter(t => t !== 'item');
                                    const newPassages = epubData!.passages.map(x => x.id === p.id ? { ...x, tags: newTags } : x);
                                    setEpubData({ ...epubData!, passages: newPassages });
                                  }}
                                  title="Este pasaje es un Objeto. Haz clic para desmarcar."
                                  className="px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 text-xs font-semibold bg-yellow-100 text-yellow-800 border border-yellow-300 shadow-sm hover:bg-yellow-200"
                                >
                                  <span>🎒 Es Objeto</span>
                                </button>
                              );
                            }

                            const isItemDropdownOpen = activeItemDropdown === p.id;

                            return (
                              <div className="relative flex items-center gap-1.5 bg-slate-100/80 rounded-xl px-2.5 py-1.5 border border-slate-200/60 shadow-sm">
                                <button 
                                  onClick={() => {
                                    const cleanTags = (p.tags || []).filter(t => !t.startsWith('itemlnk-'));
                                    const newTags = [...cleanTags, 'item'];
                                    const newPassages = epubData!.passages.map(x => x.id === p.id ? { ...x, tags: newTags } : x);
                                    setEpubData({ ...epubData!, passages: newPassages });
                                  }}
                                  title="Marcar este pasaje como un objeto activo (contiene descripción/imagen)"
                                  className="text-slate-500 hover:text-yellow-800 text-xs font-bold transition-colors flex items-center gap-1"
                                >
                                  <span>🎒</span>
                                  <span className="hidden lg:inline">Definir Objeto</span>
                                </button>

                                <div className="h-4 w-px bg-slate-300"></div>

                                <div className="relative text-xs">
                                  <button
                                    onClick={() => {
                                      setActiveItemDropdown(isItemDropdownOpen ? null : p.id);
                                      setActiveMapDropdown(null);
                                      setActiveAudioDropdown(null);
                                    }}
                                    className="font-semibold bg-transparent border-none outline-none text-slate-600 hover:text-yellow-700 cursor-pointer flex items-center gap-1"
                                    title="Elegir qué objeto(s) se entregan en este punto"
                                  >
                                    <span className="font-bold text-slate-400">Entrega:</span>
                                    <span className="max-w-[80px] truncate">
                                      {linkedItems.length === 0 
                                        ? 'Nada' 
                                        : linkedItems.length === 1 
                                          ? linkedItems[0] 
                                          : `${linkedItems.length} Objetos`}
                                    </span>
                                    <span className="text-[9px] text-slate-400">▼</span>
                                  </button>

                                  {isItemDropdownOpen && (
                                    <>
                                      <div 
                                        className="fixed inset-0 z-40 bg-transparent" 
                                        onClick={() => setActiveItemDropdown(null)}
                                      />
                                      <div className="absolute left-0 top-full mt-2 w-64 max-w-[calc(100vw-3rem)] bg-white border border-slate-200 rounded-2xl shadow-2xl p-3 z-50 max-h-60 overflow-y-auto">
                                        <div className="font-semibold text-slate-400 text-[10px] uppercase tracking-wider mb-2">Entregar Objetos:</div>
                                        {itemPassages.length === 0 ? (
                                          <div className="text-slate-400 text-xs py-1 italic">No hay pasajes marcados como objeto.</div>
                                        ) : (
                                          <div className="flex flex-col gap-1.5">
                                            {itemPassages.map(ip => {
                                              const isChecked = linkedItems.includes(ip.name);
                                              return (
                                                <label 
                                                  key={ip.id} 
                                                  className="flex items-center gap-2 text-xs font-medium text-slate-700 hover:bg-slate-50 p-1.5 rounded-lg cursor-pointer transition-all"
                                                >
                                                  <input 
                                                    type="checkbox"
                                                    checked={isChecked}
                                                    onChange={() => {
                                                      const otherTags = (p.tags || []).filter(t => !t.startsWith('itemlnk-'));
                                                      let newLinkedItems;
                                                      if (isChecked) {
                                                        newLinkedItems = linkedItems.filter(i => i !== ip.name);
                                                      } else {
                                                        newLinkedItems = [...linkedItems, ip.name];
                                                      }
                                                      const newItemLnkTags = newLinkedItems.map(i => `itemlnk-${encodeURIComponent(i)}`);
                                                      const newTags = [...otherTags, ...newItemLnkTags];
                                                      const newPassages = epubData!.passages.map(x => x.id === p.id ? { ...x, tags: newTags } : x);
                                                      setEpubData({ ...epubData!, passages: newPassages });
                                                    }}
                                                    className="rounded text-yellow-600 focus:ring-yellow-500 border-slate-300"
                                                  />
                                                  <span className="truncate">{ip.name}</span>
                                                </label>
                                              );
                                            })}
                                          </div>
                                        )}
                                      </div>
                                    </>
                                  )}
                                </div>
                              </div>
                            );
                          })()}

                          {(() => {
                            const loopTag = p.tags?.find(t => t.startsWith('sndloop-'));
                            const sfxTag = p.tags?.find(t => t.startsWith('sndsfx-'));
                            const isStop = !!p.tags?.includes('sndstop');
                            const isRestore = !!p.tags?.includes('sndrestore');
                            
                            const currentLoop = loopTag ? decodeURIComponent(loopTag.substring(8)) : '';
                            const currentSfx = sfxTag ? decodeURIComponent(sfxTag.substring(7)) : '';
                            
                            let audioMode: 'continue' | 'loop' | 'stop' | 'restore' | 'sfx' = 'continue';
                            if (loopTag) audioMode = 'loop';
                            else if (isStop) audioMode = 'stop';
                            else if (isRestore) audioMode = 'restore';
                            else if (sfxTag) audioMode = 'sfx';

                            const currentPath = currentLoop || currentSfx || '';
                            const isAudioDropdownOpen = activeAudioDropdown === p.id;

                            const cleanAudioTags = (tags: string[] = []) => 
                              tags.filter(t => !t.startsWith('sndloop-') && !t.startsWith('sndsfx-') && t !== 'sndstop' && t !== 'sndrestore');
                            
                            return (
                              <div className={`relative flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 border shadow-sm transition-all ${
                                audioMode === 'loop' 
                                  ? 'bg-indigo-50 border-indigo-200 text-indigo-700' 
                                  : audioMode === 'stop'
                                    ? 'bg-rose-50 border-rose-200 text-rose-700'
                                    : audioMode === 'restore'
                                      ? 'bg-amber-50 border-amber-200 text-amber-700'
                                      : audioMode === 'sfx'
                                        ? 'bg-purple-50 border-purple-200 text-purple-700'
                                        : 'bg-slate-100/80 border-slate-200/60 text-slate-600'
                              }`}>
                                <span className="text-xs">
                                  {audioMode === 'loop' ? '🎶' : audioMode === 'stop' ? '⏹️' : audioMode === 'restore' ? '🔄' : audioMode === 'sfx' ? '⚡' : '🎵'}
                                </span>
                                <div className="relative text-xs">
                                  <button
                                    onClick={() => {
                                      setActiveAudioDropdown(isAudioDropdownOpen ? null : p.id);
                                      setActiveMapDropdown(null);
                                      setActiveItemDropdown(null);
                                    }}
                                    className="font-semibold bg-transparent border-none outline-none text-inherit hover:opacity-80 cursor-pointer flex items-center gap-1"
                                    title="Configurar música continua, efectos de sonido o parada de audio para este párrafo"
                                  >
                                    <span className="font-bold opacity-60">Sonido:</span>
                                    <span className="max-w-[125px] truncate">
                                      {audioMode === 'continue' && 'Continuar música'}
                                      {audioMode === 'loop' && `Bucle (${currentPath.split('/').pop() || '...' })`}
                                      {audioMode === 'stop' && 'Detener música (Fin)'}
                                      {audioMode === 'restore' && 'Volver a fondo'}
                                      {audioMode === 'sfx' && `Efecto (${currentPath.split('/').pop() || '...' })`}
                                    </span>
                                    <span className="text-[9px] opacity-60">▼</span>
                                  </button>

                                  {isAudioDropdownOpen && (
                                    <>
                                      <div 
                                        className="fixed inset-0 z-40 bg-transparent" 
                                        onClick={() => setActiveAudioDropdown(null)}
                                      />
                                      <div className="absolute left-0 top-full mt-2 w-80 sm:w-96 max-w-[calc(100vw-3rem)] bg-white border border-slate-200 rounded-2xl shadow-2xl p-4 z-50 animate-in fade-in zoom-in-95 duration-150">
                                        <div className="flex items-center justify-between mb-1.5">
                                          <div className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                                            <span>🎵</span> Banda Sonora y Sonido
                                          </div>
                                          <span className="text-[10px] text-slate-400 font-medium">Continuidad de Audio</span>
                                        </div>

                                        <p className="text-[11px] text-slate-500 leading-snug mb-3">
                                          La música que empieza en un párrafo <strong>se mantiene sonando mientras el jugador navega y juega</strong> hasta que otro párrafo indique su final o inicie una nueva pista.
                                        </p>

                                        {/* Modos de audio */}
                                        <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl mb-3">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              const otherTags = cleanAudioTags(p.tags);
                                              const newPassages = epubData!.passages.map(x => x.id === p.id ? { ...x, tags: otherTags } : x);
                                              setEpubData({ ...epubData!, passages: newPassages });
                                            }}
                                            className={`flex items-center justify-center gap-1 text-[11px] py-1.5 px-2 rounded-lg font-bold transition-all ${
                                              audioMode === 'continue' 
                                                ? 'bg-white text-slate-800 shadow-sm' 
                                                : 'text-slate-500 hover:text-slate-800'
                                            }`}
                                            title="La música anterior sigue sonando de forma ininterrumpida"
                                          >
                                            <span>▶️</span> Continuar música
                                          </button>

                                          <button
                                            type="button"
                                            onClick={() => {
                                              const otherTags = cleanAudioTags(p.tags);
                                              const path = currentLoop || (currentPath ? currentPath : 'sonidos/musica_tema.mp3');
                                              const newTags = [...otherTags, `sndloop-${encodeURIComponent(path)}`];
                                              const newPassages = epubData!.passages.map(x => x.id === p.id ? { ...x, tags: newTags } : x);
                                              setEpubData({ ...epubData!, passages: newPassages });
                                            }}
                                            className={`flex items-center justify-center gap-1 text-[11px] py-1.5 px-2 rounded-lg font-bold transition-all ${
                                              audioMode === 'loop' 
                                                ? 'bg-indigo-600 text-white shadow-sm' 
                                                : 'text-slate-500 hover:text-slate-800'
                                            }`}
                                            title="Inicia una nueva pista de música continua para esta escena"
                                          >
                                            <span>🎶</span> Iniciar Bucle
                                          </button>

                                          <button
                                            type="button"
                                            onClick={() => {
                                              const otherTags = cleanAudioTags(p.tags);
                                              const newTags = [...otherTags, 'sndstop'];
                                              const newPassages = epubData!.passages.map(x => x.id === p.id ? { ...x, tags: newTags } : x);
                                              setEpubData({ ...epubData!, passages: newPassages });
                                            }}
                                            className={`flex items-center justify-center gap-1 text-[11px] py-1.5 px-2 rounded-lg font-bold transition-all ${
                                              audioMode === 'stop' 
                                                ? 'bg-rose-600 text-white shadow-sm' 
                                                : 'text-slate-500 hover:text-slate-800'
                                            }`}
                                            title="Finaliza la música y deja la escena en silencio"
                                          >
                                            <span>⏹️</span> Detener (Fin)
                                          </button>

                                          <button
                                            type="button"
                                            onClick={() => {
                                              const otherTags = cleanAudioTags(p.tags);
                                              const newTags = [...otherTags, 'sndrestore'];
                                              const newPassages = epubData!.passages.map(x => x.id === p.id ? { ...x, tags: newTags } : x);
                                              setEpubData({ ...epubData!, passages: newPassages });
                                            }}
                                            className={`flex items-center justify-center gap-1 text-[11px] py-1.5 px-2 rounded-lg font-bold transition-all ${
                                              audioMode === 'restore' 
                                                ? 'bg-amber-600 text-white shadow-sm' 
                                                : 'text-slate-500 hover:text-slate-800'
                                            }`}
                                            title="Detiene la música del párrafo y reanuda el fondo general del libro"
                                          >
                                            <span>🔄</span> Volver a fondo
                                          </button>

                                          <button
                                            type="button"
                                            onClick={() => {
                                              const otherTags = cleanAudioTags(p.tags);
                                              const path = currentSfx || (currentPath ? currentPath : 'sonidos/efecto_sfx.mp3');
                                              const newTags = [...otherTags, `sndsfx-${encodeURIComponent(path)}`];
                                              const newPassages = epubData!.passages.map(x => x.id === p.id ? { ...x, tags: newTags } : x);
                                              setEpubData({ ...epubData!, passages: newPassages });
                                            }}
                                            className={`col-span-2 flex items-center justify-center gap-1 text-[11px] py-1.5 px-2 rounded-lg font-bold transition-all ${
                                              audioMode === 'sfx' 
                                                ? 'bg-purple-600 text-white shadow-sm' 
                                                : 'text-slate-500 hover:text-slate-800'
                                            }`}
                                            title="Reproduce un efecto de sonido de un solo disparo"
                                          >
                                            <span>⚡</span> Efecto de sonido (SFX puntual)
                                          </button>
                                        </div>

                                        {/* Paneles contextuales de ayuda o configuración */}
                                        {audioMode === 'continue' && (
                                          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-2.5 text-[11px] text-slate-600 flex items-start gap-2">
                                            <span className="text-sm shrink-0">ℹ️</span>
                                            <span><strong>Música ininterrumpida:</strong> La música que haya empezado en cualquier página previa seguirá sonando mientras se lee este párrafo sin cortes.</span>
                                          </div>
                                        )}

                                        {audioMode === 'stop' && (
                                          <div className="bg-rose-50 border border-rose-200/80 rounded-xl p-2.5 text-[11px] text-rose-800 flex items-start gap-2">
                                            <span className="text-sm shrink-0">⏹️</span>
                                            <span><strong>Fin de música:</strong> Al llegar a este párrafo, la música activa se detendrá por completo (silencio). Ideal para finales de batalla, suspenso o desenlaces.</span>
                                          </div>
                                        )}

                                        {audioMode === 'restore' && (
                                          <div className="bg-amber-50 border border-amber-200/80 rounded-xl p-2.5 text-[11px] text-amber-800 flex items-start gap-2">
                                            <span className="text-sm shrink-0">🔄</span>
                                            <span><strong>Restaurar fondo:</strong> Detiene la música especial del párrafo y reanuda el sonido ambiental general configurado para todo el libro.</span>
                                          </div>
                                        )}

                                        {(audioMode === 'loop' || audioMode === 'sfx') && (
                                          <div className="space-y-1.5">
                                            <span className="text-[10px] text-slate-500 font-bold block">
                                              {audioMode === 'loop' ? 'Ruta de la Música en Bucle:' : 'Ruta del Efecto de Sonido (SFX):'}
                                            </span>
                                            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl p-2">
                                              <span className="text-xs text-slate-400">📂</span>
                                              <input
                                                type="text"
                                                className="bg-transparent border-none outline-none font-mono text-[11px] text-slate-800 flex-1 w-full"
                                                placeholder={audioMode === 'loop' ? 'ej: sonidos/combate.mp3' : 'ej: sonidos/golpe.mp3'}
                                                value={currentPath}
                                                onChange={(e) => {
                                                  const path = e.target.value;
                                                  const otherTags = cleanAudioTags(p.tags);
                                                  const newTag = audioMode === 'loop' 
                                                    ? `sndloop-${encodeURIComponent(path)}` 
                                                    : `sndsfx-${encodeURIComponent(path)}`;
                                                  const newTags = [...otherTags, newTag];
                                                  const newPassages = epubData!.passages.map(x => x.id === p.id ? { ...x, tags: newTags } : x);
                                                  setEpubData({ ...epubData!, passages: newPassages });
                                                }}
                                              />
                                            </div>
                                            <p className="text-[10px] text-slate-400 italic">
                                              {audioMode === 'loop' 
                                                ? 'Sonará en bucle en este párrafo y en todos los siguientes hasta que se indique "Detener" o inicies otra música.' 
                                                : 'Suena 1 vez al entrar a este párrafo sin interrumpir la música que esté sonando.'}
                                            </p>
                                          </div>
                                        )}
                                      </div>
                                    </>
                                  )}
                                </div>
                              </div>
                            );
                          })()}
                          </div>

                          {/* Acciones principales del párrafo */}
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setProfilePickerContext({
                                  mode: 'passage',
                                  passageId: p.id,
                                  targetLabel: p.name
                                });
                                setIsProfileModalOpen(true);
                              }}
                              title="Insertar imagen desde tu Google Drive en este pasaje"
                              className="px-2.5 py-1.5 text-amber-700 hover:text-amber-900 bg-amber-50/70 hover:bg-amber-100 border border-amber-200/70 rounded-xl text-xs font-bold flex items-center gap-1 transition-all cursor-pointer"
                            >
                              <ImageIcon size={14} />
                              <span className="hidden sm:inline">Imagen</span>
                            </button>

                            <button 
                              onClick={() => setPreviewPassage(p.name)} 
                              title="Previsualizar este pasaje"
                              className="p-2 text-indigo-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all"
                            >
                              <Play size={18} fill="currentColor" />
                            </button>
                            
                            <div className="w-px h-6 bg-slate-200 mx-1"></div>

                            <button onClick={() => {
                              const newPassages = epubData!.passages.map(x => x.id === p.id ? { ...x, omitted: !p.omitted } : x);
                              setEpubData({ ...epubData!, passages: newPassages });
                            }} className="p-2 text-slate-400 hover:text-amber-500 hover:bg-amber-50 rounded-xl transition-all">
                              {p.omitted ? <EyeOff size={18} /> : <Eye size={18} />}
                            </button>
                            
                            <button onClick={() => {
                              const newPassages = epubData!.passages.filter(x => x.id !== p.id);
                              setEpubData({ ...epubData!, passages: newPassages });
                            }} className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-xl transition-all">
                              <Trash2 size={18} />
                            </button>
                          </div>
                        </div>
                      </div>
                      {!p.omitted && (
                        <textarea 
                          value={p.content} 
                          onChange={(e) => {
                            const newPassages = epubData!.passages.map(x => x.id === p.id ? { ...x, content: e.target.value } : x);
                            setEpubData({ ...epubData!, passages: newPassages });
                          }} 
                          className="w-full min-h-[250px] p-8 font-serif text-lg outline-none bg-white leading-relaxed text-slate-700 resize-y focus:bg-amber-50/5 transition-all rounded-b-3xl" 
                          placeholder="Escribe el contenido del pasaje aquí..."
                        />
                      )}
                    </div>
                    <div className="relative flex justify-center h-6 my-2 opacity-0 group-hover/passage:opacity-100 transition-all duration-200">
                      <div className="absolute inset-0 flex items-center" aria-hidden="true">
                        <div className="w-full border-t border-dashed border-amber-200"></div>
                      </div>
                      <button 
                        onClick={() => insertPassage(index + 1)} 
                        className="relative flex items-center justify-center w-8 h-8 bg-amber-500 text-white rounded-full shadow-lg hover:scale-125 hover:bg-amber-600 transition-all z-10" 
                        title="Añadir pasaje después de este"
                      >
                        <Plus size={16} />
                      </button>
                    </div>
                  </div>
                );})}

                <div className="pt-4 pb-8 flex justify-center">
                  <button 
                    onClick={() => insertPassage(epubData?.passages.length || 0)} 
                    className="w-full py-4 bg-white hover:bg-amber-50/70 border-2 border-dashed border-amber-300 hover:border-amber-400 text-amber-900 rounded-3xl font-extrabold text-sm flex items-center justify-center gap-2.5 shadow-xs transition-all active:scale-[0.99] cursor-pointer group"
                  >
                    <div className="w-7 h-7 rounded-full bg-amber-100 group-hover:bg-amber-200 text-amber-700 flex items-center justify-center transition-colors">
                      <Plus size={16} />
                    </div>
                    <span>Añadir Nuevo Pasaje al Final</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'notes' && (
            <div className="h-full overflow-y-auto p-10">
              <div className="max-w-3xl mx-auto">
                <div className="flex items-center justify-between mb-8">
                  <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-3">
                    <MessageSquare className="text-amber-600" /> Notas del Autor
                  </h2>
                  <button onClick={() => {
                    const nextId = Math.max(...Object.keys(epubData?.footnotes || {}).map(Number), 0) + 1;
                    setEpubData({ ...epubData!, footnotes: { ...epubData!.footnotes, [nextId]: "" } });
                  }} className="bg-amber-600 text-white px-5 py-2 rounded-xl text-sm font-bold flex items-center gap-2 shadow-lg active:scale-95">
                    <Plus size={18} /> Nueva Nota
                  </button>
                </div>
                
                <div className="bg-amber-50/50 rounded-2xl p-6 mb-8 border border-amber-100">
                  <p className="text-amber-800 text-sm font-medium">Sintaxis:</p>
                  <p className="text-amber-700/80 text-xs mt-1">Usa la etiqueta <code className="bg-amber-100 px-1.5 rounded font-bold">{"{{Nota1}}"}</code> en tus pasajes.</p>
                </div>

                <div className="space-y-4">
                  {Object.entries(epubData?.footnotes || {}).map(([id, text]) => (
                    <div key={id} className="bg-white rounded-3xl border border-slate-200 p-6 flex gap-6 shadow-sm group">
                      <div className="bg-amber-100 text-amber-700 w-12 h-12 rounded-2xl flex items-center justify-center font-bold text-xl shrink-0">
                        {id}
                      </div>
                      <div className="flex-1 flex flex-col gap-3">
                        <textarea 
                          value={text} 
                          onChange={(e) => {
                            setEpubData({ ...epubData!, footnotes: { ...epubData!.footnotes, [id]: e.target.value } });
                          }} 
                          placeholder="Contenido de la nota..." 
                          className="w-full bg-slate-50 border-none outline-none p-4 rounded-2xl text-slate-700 text-sm min-h-[100px] focus:ring-1 ring-amber-200 transition-all resize-y" 
                        />
                        <div className="flex justify-end opacity-0 group-hover:opacity-100 transition-opacity">
                           <button onClick={() => {
                             const newNotes = { ...epubData!.footnotes };
                             delete newNotes[parseInt(id)];
                             setEpubData({ ...epubData!, footnotes: newNotes });
                           }} className="text-slate-400 hover:text-red-500 p-2 transition-colors"><Trash2 size={18} /></button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'multimedia' && (
            <div className="h-full overflow-y-auto p-10">
              <div className="max-w-4xl mx-auto">
                <div className="flex items-center justify-between mb-8">
                   <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-3">
                    <ImageIcon className="text-amber-600" /> Recursos y Sonido
                  </h2>
                </div>

                {/* MENÚ DE NAVEGACIÓN Y GUARDADO DE PARTIDAS */}
                <div className="bg-amber-50/50 border border-amber-200/60 rounded-[2rem] p-8 mb-8 shadow-sm">
                  <div className="flex items-start justify-between gap-6 flex-wrap md:flex-nowrap">
                    <div className="space-y-3">
                      <h3 className="text-lg font-bold text-amber-950 flex items-center gap-2">
                        <span>📒 Menú de Exploración y Guardado</span>
                      </h3>
                      <p className="text-amber-900/80 text-xs leading-relaxed max-w-xl font-medium">
                        Controla si se inyecta el menú flotante superior de navegación (<code className="bg-amber-100/50 px-1 rounded font-semibold font-mono">📒 Menú</code>) en tu librojuego interactivo. Este menú ofrece botones rápidos para guardar progreso (💾), cargar partida (📁), reiniciar (🔄) o volver a la biblioteca (📚).
                      </p>
                      <p className="text-amber-900/70 text-xs leading-relaxed max-w-xl">
                        Si importaste un juego que carecía de menú o deseas forzar su visibilidad, activa las casillas correspondientes aquí.
                      </p>
                      
                      <div className="flex flex-wrap items-center gap-4 pt-2">
                        <label className="flex items-center gap-2 cursor-pointer text-amber-950 text-xs font-bold bg-white hover:bg-amber-50 px-4 py-2.5 rounded-xl border border-amber-200/50 shadow-sm transition-all select-none">
                          <input 
                            type="checkbox" 
                            checked={!!config.features?.useMenu} 
                            onChange={(e) => setConfig(prev => ({ 
                              ...prev, 
                              features: { 
                                ...(prev.features || { useMenu: true, useSaveSystem: true }), 
                                useMenu: e.target.checked 
                              } 
                            }))}
                            className="rounded text-amber-600 focus:ring-amber-500 border-amber-300 cursor-pointer w-4 h-4"
                          />
                          <span>Mostrar Menú Flotante (📒)</span>
                        </label>

                        <label className="flex items-center gap-2 cursor-pointer text-amber-950 text-xs font-bold bg-white hover:bg-amber-50 px-4 py-2.5 rounded-xl border border-amber-200/50 shadow-sm transition-all select-none">
                          <input 
                            type="checkbox" 
                            checked={!!config.features?.useSaveSystem} 
                            onChange={(e) => setConfig(prev => ({ 
                              ...prev, 
                              features: { 
                                ...(prev.features || { useMenu: true, useSaveSystem: true }), 
                                useSaveSystem: e.target.checked 
                              } 
                            }))}
                            className="rounded text-amber-600 focus:ring-amber-500 border-amber-300 cursor-pointer w-4 h-4"
                          />
                          <span>Habilitar Guardado de Partida (💾/📁)</span>
                        </label>
                      </div>
                    </div>
                  </div>
                </div>

                {/* CONFIGURACIÓN DE AUDIO GLOBAL */}
                <div className="bg-indigo-50 border border-indigo-100 rounded-[2rem] p-8 mb-8 shadow-sm">
                  <div className="flex items-start justify-between gap-6 flex-wrap md:flex-nowrap">
                    <div className="space-y-3">
                      <h3 className="text-lg font-bold text-indigo-900 flex items-center gap-2">
                        🎵 Sistema de Sonido (Banda Sonora)
                      </h3>
                      <p className="text-indigo-800/80 text-xs leading-relaxed max-w-xl">
                        Añade una dimensión auditiva a tus librojuegos. Para usar música o efectos sonoros, crea una carpeta llamada <strong className="font-bold">sonidos</strong> en la raíz del juego exportado y coloca allí tus archivos de audio (ej: <code className="bg-indigo-100/50 px-1 rounded font-mono font-semibold">mp3</code>, <code className="bg-indigo-100/50 px-1 rounded font-mono font-semibold">ogg</code>, etc.).
                      </p>
                      <p className="text-indigo-800/70 text-xs leading-relaxed max-w-xl">
                        Luego podrás usar tanto música en bucle (loop) como efectos de sonido de un solo disparo (SFX) para acentuar momentos de misterio, combate o callejones sin salida.
                      </p>
                      
                      <div className="flex items-center gap-6 pt-2">
                        <label className="flex items-center gap-2 cursor-pointer text-indigo-950 text-xs font-bold bg-white hover:bg-slate-50 px-4 py-2.5 rounded-xl border border-indigo-200/60 shadow-sm transition-all select-none">
                          <input 
                            type="checkbox" 
                            checked={config.useAudio !== false} 
                            onChange={(e) => setConfig(prev => ({ ...prev, useAudio: e.target.checked }))}
                            className="rounded text-indigo-600 focus:ring-indigo-500 border-indigo-305 cursor-pointer w-4 h-4"
                          />
                          <span>Activar motor de sonido</span>
                        </label>
                      </div>
                    </div>

                    {(config.useAudio !== false) && (
                      <div className="bg-white p-6 rounded-2xl border border-indigo-100 shadow-sm w-full md:w-80 space-y-4 shrink-0">
                        <div className="space-y-1">
                          <h4 className="font-bold text-indigo-950 text-xs flex items-center gap-1.5">
                            🔊 Sonido General de Fondo
                          </h4>
                          <p className="text-[11px] text-slate-500">Música en bucle/loop que suena durante todo el recorrido por defecto.</p>
                        </div>
                        <div className="space-y-2">
                          <input 
                            type="text" 
                            value={config.bgAudio || ''} 
                            onChange={(e) => setConfig(prev => ({ ...prev, bgAudio: e.target.value }))}
                            placeholder="ej: sonidos/musica_ambient.mp3"
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs font-mono outline-none focus:ring-2 ring-indigo-200/50 focus:border-indigo-400 font-semibold"
                          />
                          <p className="text-[9px] text-indigo-400 italic font-semibold">Usa rutas relativas partiendo de "sonidos/"</p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="border-t border-slate-100 my-8"></div>

                {/* GALERÍA PERSONAL EN GOOGLE DRIVE */}
                <div className="bg-emerald-50/60 border border-emerald-200/70 rounded-[2rem] p-8 mb-8 shadow-sm">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                    <div className="space-y-2">
                      <h3 className="text-lg font-bold text-emerald-950 flex items-center gap-2">
                        <HardDrive size={20} className="text-emerald-600" />
                        <span>Almacenamiento Personal en Google Drive</span>
                      </h3>
                      <p className="text-emerald-900/80 text-xs leading-relaxed max-w-2xl">
                        Guarda y organiza tus ilustraciones en tu propia cuenta de Google Drive sin consumir recursos externos. Al pulsar <strong>Exportar HTML</strong> podrás elegir si mantenerlas enlazadas directamente desde Drive o descargarlas automáticamente dentro de un paquete ZIP junto al juego.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setProfilePickerContext({ mode: 'library' });
                        setIsProfileModalOpen(true);
                      }}
                      className="px-5 py-3 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-extrabold text-xs rounded-2xl shadow-sm transition-all flex items-center gap-2 shrink-0 cursor-pointer self-start md:self-center"
                    >
                      <HardDrive size={15} />
                      <span>{driveAccessToken ? 'Abrir Mi Galería de Drive' : 'Conectar Google Drive'}</span>
                    </button>
                  </div>
                </div>
                
                <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                      📷 Imágenes del Proyecto
                    </h3>
                    <p className="text-slate-500 text-xs mt-1">Asigna las imágenes del ePub o añade nuevas desde tu carpeta de Google Drive.</p>
                  </div>
                </div>

                <div className="bg-amber-50 border border-amber-200 rounded-[2rem] p-8 mb-10 flex items-center justify-between gap-6">
                  <div className="flex-1">
                    <h4 className="font-bold text-amber-900 text-sm flex items-center gap-2 mb-1">
                      <FolderEdit size={16} /> Prefijo Global
                    </h4>
                    <p className="text-amber-700/70 text-xs">Cambia el directorio de las imágenes locales (ej: assets/).</p>
                  </div>
                  <div className="flex items-center gap-2 bg-white p-2 rounded-2xl shadow-inner border border-amber-100">
                    <input 
                      type="text" 
                      value={bulkPrefix} 
                      onChange={(e) => setBulkPrefix(e.target.value)}
                      placeholder="img/"
                      className="bg-transparent border-none outline-none text-sm px-3 w-32 font-mono"
                    />
                    <button onClick={applyBulkPrefix} className="bg-amber-600 text-white px-4 py-2 rounded-xl text-xs font-bold hover:bg-amber-700 cursor-pointer">
                      Aplicar
                    </button>
                  </div>
                </div>

                {epubData && epubData.images.length === 0 ? (
                  <div className="bg-white rounded-3xl border border-dashed border-slate-200 p-10 text-center space-y-3">
                    <ImageIcon className="mx-auto text-slate-300 w-10 h-10" />
                    <p className="text-sm font-bold text-slate-600">Aún no hay imágenes añadidas en este proyecto</p>
                    <p className="text-xs text-slate-400 max-w-md mx-auto">
                      Puedes subir imágenes a tu Google Drive e insertarlas directamente desde aquí o usando el botón <strong>"Imagen"</strong> en cualquier pasaje.
                    </p>
                  </div>
                ) : (
                  <div className="grid gap-4">
                    {epubData?.images.map((img) => {
                      const currentUrl = config.imageMappings[img] || '';
                      const driveRef = config.driveImages?.[img];
                      const driveId = driveRef?.fileId || extractDriveFileIdFromUrl(currentUrl);
                      const thumbSrc = (driveId && drivePreviewUrls[driveId]) || (currentUrl.startsWith('http') ? currentUrl : '');

                      return (
                        <div key={img} className="bg-white rounded-3xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center gap-5 shadow-sm hover:border-amber-200 transition-all group">
                          <div className="w-16 h-16 bg-slate-50 rounded-2xl flex items-center justify-center shrink-0 border border-slate-100 group-hover:bg-amber-50 overflow-hidden">
                            {thumbSrc ? (
                              <img src={thumbSrc} alt={img} className="w-full h-full object-cover" />
                            ) : (
                              <ImageIcon className="text-slate-200 group-hover:text-amber-200 w-8 h-8" />
                            )}
                          </div>
                          
                          <div className="flex-1 overflow-hidden">
                            <div className="flex items-center gap-2 mb-1 flex-wrap">
                              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Referencia: {img}</span>
                              {driveId && (
                                <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full flex items-center gap-1">
                                  <HardDrive size={10} /> Google Drive
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-3 flex-wrap sm:flex-nowrap">
                              <ArrowRight size={14} className="text-slate-300 hidden sm:block" />
                              <div className="flex-1 flex items-center bg-slate-50 rounded-xl border border-slate-100 pr-2 min-w-[200px]">
                                <input 
                                  type="text" 
                                  value={currentUrl} 
                                  onChange={(e) => setConfig(prev => ({ ...prev, imageMappings: { ...prev.imageMappings, [img]: e.target.value } }))}
                                  placeholder="Ruta final o URL de la imagen..."
                                  className="bg-transparent border-none outline-none flex-1 p-2 text-sm text-slate-800 font-medium font-mono"
                                />
                                {currentUrl && <div className="w-2 h-2 rounded-full bg-emerald-400"></div>}
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setProfilePickerContext({
                                    mode: 'mapping',
                                    mappingKey: img,
                                    targetLabel: img
                                  });
                                  setIsProfileModalOpen(true);
                                }}
                                className="px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                              >
                                <HardDrive size={13} />
                                <span>Elegir de Drive</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'css' && (
            <div className="h-full flex flex-col p-8">
              <div className="max-w-4xl mx-auto w-full h-full flex flex-col">
                <div className="mb-6">
                  <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-3">
                    <Code className="text-indigo-600" /> Editor de Estilos CSS
                  </h2>
                  <p className="text-slate-500 text-sm mt-1">Este CSS se aplicará globalmente a tu historia de Twine. Puedes personalizar fuentes, colores y fondos.</p>
                </div>
                <div className="flex-1 bg-slate-900 rounded-[2rem] p-6 shadow-2xl relative overflow-hidden group">
                   <div className="absolute top-4 right-4 text-slate-700 font-mono text-xs font-bold uppercase tracking-widest pointer-events-none group-focus-within:text-indigo-400 transition-colors">Cascading Style Sheets</div>
                   <textarea 
                    value={config.customCss}
                    onChange={(e) => setConfig(prev => ({ ...prev, customCss: e.target.value }))}
                    className="w-full h-full bg-transparent text-indigo-100 font-mono text-sm outline-none resize-none leading-relaxed"
                    spellCheck={false}
                    placeholder="/* Escribe tu CSS aquí... */"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'preview' && (
             <div className="h-full p-8 bg-slate-100/30">
                <iframe srcDoc={previewHtml} className="w-full h-full bg-white rounded-[2.5rem] shadow-2xl border border-slate-200" title="Full Game Preview" />
             </div>
          )}

          {activeTab === 'map' && (
            <div className="h-full w-full">
              {epubData ? (
                <ParagraphMap 
                  passages={epubData.passages}
                  currentProjectId={currentProjectId}
                  onSelectPassage={handleSelectPassageByName}
                />
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-slate-400 font-medium p-8">
                  <p className="text-sm">Por favor, carga o genera un proyecto para ver el mapa de decisiones.</p>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
      {cloudMessage && (
        <div className="fixed bottom-6 right-6 z-[120] bg-slate-900/95 text-white px-5 py-3 rounded-2xl shadow-2xl border border-slate-700 text-xs font-bold flex items-center gap-3 animate-in slide-in-from-bottom duration-200">
          <Cloud size={16} className="text-amber-400" />
          <span>{cloudMessage}</span>
          <button onClick={() => setCloudMessage(null)} className="text-slate-400 hover:text-white cursor-pointer ml-1">
            <X size={14} />
          </button>
        </div>
      )}
      {renderFaqModal()}
      {renderEmptyPassagesModal()}
      <AuthModal 
        isOpen={isAuthModalOpen} 
        onClose={() => setIsAuthModalOpen(false)} 
        onSuccess={(msg) => {
          showCloudToast(msg);
          if (currentUser) fetchCloudProjects(currentUser.uid);
        }} 
      />
      <AdminPanelModal
        isOpen={isAdminModalOpen}
        onClose={() => setIsAdminModalOpen(false)}
        onNotice={(msg) => showCloudToast(msg)}
        onLoadProject={(record) => {
          loadCloudProject(record);
          setIsAdminModalOpen(false);
        }}
      />
      <NewProjectModal
        isOpen={isNewProjectModalOpen}
        initialMode={newProjectInitialMode}
        onClose={() => setIsNewProjectModalOpen(false)}
        onCreate={handleCreateBlankProject}
      />
      <UserProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => {
          setIsProfileModalOpen(false);
          setProfilePickerContext(null);
        }}
        currentUser={currentUser}
        isAdminUser={isAdminUser}
        driveAccessToken={driveAccessToken}
        activeProjectName={epubData ? (epubData.title?.trim() || fileName?.trim() || 'Proyecto sin título') : null}
        onConnectDrive={handleConnectDrive}
        onLogout={handleLogout}
        onDeleteAccount={handleDeleteSelfAccount}
        onNotice={(msg) => showCloudToast(msg)}
        pickerContext={profilePickerContext}
        onSelectImageForProject={epubData ? handleSelectDriveImageForProject : undefined}
        onDriveImagesLoaded={(_files, urls) => {
          setDrivePreviewUrls(prev => ({ ...prev, ...urls }));
        }}
      />
      <ExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        epubData={epubData}
        config={config}
        fileName={fileName}
        driveAccessToken={driveAccessToken}
        onConnectDrive={handleConnectDrive}
        onUpdateConfig={(updater) => setConfig(updater)}
        onNotice={(msg) => showCloudToast(msg)}
      />
    </div>
  );
};

export default App;
