
import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { 
  FileUp, Download, Loader2, Sparkles, 
  ImageIcon, Play, Edit3, 
  Trash2, Eye, EyeOff, Code, History,
  BookOpen, Hash, Plus, MessageSquare, Search, ChevronRight, X, ArrowRight, FolderEdit, Save, Layout, Home, FileCode
} from 'lucide-react';
import { parseEpub } from './services/epubParser';
import { generateTwineHtml } from './services/twineGenerator';
import { importTwineHtml } from './services/twineImporter';
import { EpubContent, ProcessingStatus, AppConfig, ConversionMode, TwinePassage } from './types';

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
  const [activeTab, setActiveTab] = useState<'edit' | 'notes' | 'multimedia' | 'css' | 'preview'>('edit');
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const [conversionMode, setConversionMode] = useState<ConversionMode | null>(null);
  const [projects, setProjects] = useState<ProjectMetadata[]>([]);
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(null);
  
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchVisible, setIsSearchVisible] = useState(false);
  const [previewPassage, setPreviewPassage] = useState<string | null>(null);
  const [bulkPrefix, setBulkPrefix] = useState('img/');
  
  const passageRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const [config, setConfig] = useState<AppConfig>({
    theme: 'parchment',
    customCss: DEFAULT_CSS,
    imageMappings: {},
    features: { useMenu: true, useSaveSystem: true }
  });

  // Cargar lista de proyectos al inicio
  useEffect(() => {
    const list = localStorage.getItem(PROJECTS_LIST_KEY);
    if (list) {
      try { setProjects(JSON.parse(list)); } catch (e) { console.error(e); }
    }
  }, []);

  // Auto-guardado del proyecto actual
  useEffect(() => {
    if (!epubData || !currentProjectId) return;
    const timeoutId = setTimeout(() => {
      saveProject(false);
    }, 3000);
    return () => clearTimeout(timeoutId);
  }, [epubData, config, fileName, conversionMode, currentProjectId]);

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
      alert("Proyecto guardado correctamente.");
    }
  };

  const loadProject = (id: string) => {
    const dataRaw = localStorage.getItem(`${PROJECT_PREFIX}${id}`);
    if (dataRaw) {
      try {
        const { epubData, config, fileName, conversionMode: savedMode } = JSON.parse(dataRaw);
        setEpubData(epubData);
        setConfig(config);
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
        content: `<h2 title="¡Atención!">Características de esta edición</h2>\nEsta es una edición interactiva y online que incluye un menú en el que encontrarás varios iconos.\n\n<ul>\n<li>📒 Abre el menú superior.</li>\n<li>💾 Guarda o 📁 carga tu progreso actual.</li>\n<li>🗺️ Muestra el mapa (si el libro lo tiene).</li>\n<li>🔄 Reinicia la historia.</li>\n<li>📖 Cierra el menú de opciones.</li>\n<li>📚 Te devuelve a la biblioteca principal.</li>\n</ul>\n<p align=center>[[Continuar|Info]]</p>`,
        tags: [],
        omitted: false
      };

      const shiftedPassages = data.passages.map(p => ({
        ...p,
        id: p.id + 1
      }));

      data.passages = [characteristicsPassage, ...shiftedPassages];

      setEpubData(data);
      const initialMappings: Record<string, string> = {};
      data.images.forEach(img => initialMappings[img] = `img/${img}`);
      setConfig(prev => ({ ...prev, imageMappings: initialMappings }));
      
      const newId = crypto.randomUUID();
      setCurrentProjectId(newId);
      setStatus({ step: 'complete', message: 'Listo.' });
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
    const newPassage: TwinePassage = {
      id: newId,
      name: `Nuevo ${newId}`,
      content: "Contenido del nuevo fragmento...",
      tags: [],
      omitted: false
    };
    newPassages.splice(index, 0, newPassage);
    setEpubData({ ...epubData, passages: newPassages });
  };

  const scrollToPassage = (id: number) => {
    const element = passageRefs.current[id];
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
      element.classList.add('ring-2', 'ring-amber-400');
      setTimeout(() => element.classList.remove('ring-2', 'ring-amber-400'), 1500);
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

  const previewHtml = useMemo(() => {
    if (!epubData) return '';
    return generateTwineHtml(epubData, config);
  }, [epubData, config]);

  const specificPreviewHtml = useMemo(() => {
    if (!epubData || !previewPassage) return '';
    return generateTwineHtml(epubData, config, previewPassage);
  }, [epubData, config, previewPassage]);

  const handleExport = useCallback(() => {
    if (!previewHtml || !fileName) return;
    const blob = new Blob([previewHtml], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${fileName}.html`;
    link.click();
    URL.revokeObjectURL(url);
  }, [previewHtml, fileName]);

  const resetToHome = () => {
    setStatus({ step: 'mode_selection', message: '' });
    setConversionMode(null);
  };

  if (status.step === 'mode_selection' || status.step === 'unzipping') {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-slate-900">
        <div className="max-w-6xl w-full">
          <header className="mb-12 text-center">
            <div className="inline-flex p-3 bg-amber-100 rounded-2xl mb-4 shadow-sm"><Sparkles className="w-10 h-10 text-amber-600" /></div>
            <h1 className="text-4xl font-extrabold text-slate-900 mb-2 tracking-tight">ePub2Twine</h1>
            <p className="text-slate-500 font-medium italic">Transforma tu ePub en una aventura interactiva</p>
          </header>

          <div className="grid md:grid-cols-3 gap-10">
            <div className="md:col-span-2 space-y-8">
              <h2 className="text-xl font-bold flex items-center gap-3 text-slate-800">
                <Layout size={20} className="text-amber-600" /> Nuevo Proyecto
              </h2>
              
              <div className="grid sm:grid-cols-2 gap-6">
                <button 
                  onClick={() => setConversionMode('pages')} 
                  className={`bg-white p-8 rounded-3xl shadow-xl border-2 transition-all text-left hover:scale-[1.02] active:scale-95 group ${conversionMode === 'pages' ? 'border-amber-400 ring-4 ring-amber-50' : 'border-transparent hover:border-amber-200'}`}
                >
                  <BookOpen className={`w-8 h-8 mb-6 transition-transform group-hover:scale-110 ${conversionMode === 'pages' ? 'text-amber-600' : 'text-amber-400'}`} />
                  <h3 className="text-xl font-bold text-slate-800 mb-3">Modo Páginas</h3>
                  <p className="text-slate-500 text-sm leading-relaxed">Cada sección del ePub se convierte en un pasaje de Twine. Ideal para novelas visuales.</p>
                </button>
                <button 
                  onClick={() => setConversionMode('paragraphs')} 
                  className={`bg-white p-8 rounded-3xl shadow-xl border-2 transition-all text-left hover:scale-[1.02] active:scale-95 group ${conversionMode === 'paragraphs' ? 'border-indigo-400 ring-4 ring-indigo-50' : 'border-transparent hover:border-indigo-200'}`}
                >
                  <Hash className={`w-8 h-8 mb-6 transition-transform group-hover:scale-110 ${conversionMode === 'paragraphs' ? 'text-indigo-600' : 'text-indigo-400'}`} />
                  <h3 className="text-xl font-bold text-slate-800 mb-3">Modo Párrafos</h3>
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
                    <div className="border-2 border-dashed border-slate-200 rounded-2xl p-12 hover:border-amber-400 hover:bg-amber-50 transition-all cursor-pointer relative group text-center">
                      <input type="file" accept=".epub" onChange={handleFileUpload} className="absolute inset-0 opacity-0 cursor-pointer z-10" />
                      <div className="bg-slate-100 w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-6 group-hover:bg-amber-100 group-hover:text-amber-600 text-slate-400 transition-colors">
                        <FileUp className="w-8 h-8" />
                      </div>
                      <p className="font-bold text-slate-800 text-lg">Seleccionar archivo ePub</p>
                      <p className="text-slate-400 text-sm mt-2">
                        Procesando como: <span className="text-amber-600 font-black uppercase tracking-wider">{conversionMode === 'pages' ? 'MODO PÁGINAS' : 'MODO PÁRRAFOS'}</span>
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* BOTÓN DE IMPORTACIÓN DESDE HTML */}
              {!conversionMode && (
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
              )}
            </div>

            <div className="bg-white rounded-[2rem] shadow-xl border border-slate-100 p-8 flex flex-col h-full max-h-[600px]">
              <h2 className="text-xl font-bold mb-8 flex items-center gap-3 text-slate-800">
                <History size={20} className="text-amber-600" /> Recientes
              </h2>
              <div className="flex-1 overflow-y-auto space-y-4 pr-3 custom-scrollbar">
                {projects.length > 0 ? projects.sort((a,b) => new Date(b.lastModified).getTime() - new Date(a.lastModified).getTime()).map(p => (
                  <div key={p.id} onClick={() => loadProject(p.id)} className="group bg-slate-50 p-5 rounded-2xl border border-transparent hover:border-amber-300 hover:bg-amber-50 cursor-pointer transition-all flex items-center justify-between">
                    <div className="overflow-hidden">
                      <p className="font-bold text-sm text-slate-800 truncate group-hover:text-amber-900 transition-colors">{p.name}</p>
                      <div className="flex items-center gap-2 mt-2">
                        <span className={`text-[10px] uppercase font-black px-1.5 py-0.5 rounded ${p.mode === 'pages' ? 'bg-amber-200 text-amber-700' : 'bg-indigo-200 text-indigo-700'}`}>
                          {p.mode}
                        </span>
                        <span className="text-[10px] text-slate-400 font-bold uppercase">
                          {new Date(p.lastModified).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                    <button onClick={(e) => deleteProject(p.id, e)} className="p-2 opacity-0 group-hover:opacity-100 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all">
                      <Trash2 size={16} />
                    </button>
                  </div>
                )) : (
                  <div className="text-center py-20">
                    <History className="w-12 h-12 text-slate-100 mx-auto mb-4" />
                    <p className="text-slate-300 font-medium text-sm">No hay proyectos guardados.</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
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
          <button onClick={resetToHome} className="p-2 hover:bg-slate-50 rounded-xl text-amber-600 transition-all">
             <Sparkles className="w-5 h-5" />
          </button>
          <div className="flex flex-col">
            <h1 className="font-bold text-sm text-slate-800">ePub2Twine Editor</h1>
            <div className="flex items-center gap-2 text-[10px] text-slate-400 uppercase font-bold tracking-widest">
              <span>{fileName}</span>
              {lastSaved && <span className="flex items-center gap-1"><History size={10} /> {lastSaved}</span>}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={handleExport} className="bg-slate-900 hover:bg-slate-800 text-white px-5 py-2 rounded-xl text-sm font-bold flex items-center gap-2 shadow-md transition-all active:scale-95">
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
            <div className="h-full overflow-y-auto p-8 scroll-smooth" id="editor-scroll-area">
              <div className="max-w-3xl mx-auto space-y-6 pb-24">
                <div className="flex items-center justify-between mb-2">
                   <h2 className="text-xl font-bold text-slate-800 flex items-center gap-3">
                    <BookOpen className="text-amber-600" /> Pasajes ({epubData?.passages.length})
                  </h2>
                  <button onClick={() => insertPassage(0)} className="bg-slate-900 text-white px-4 py-2 rounded-xl text-xs font-bold hover:bg-slate-800 flex items-center gap-2 transition-all shadow-sm active:scale-95">
                    <Plus size={16} /> NUEVO INICIO
                  </button>
                </div>

                {epubData?.passages.map((p, index) => (
                  <div key={p.id} ref={el => { passageRefs.current[p.id] = el; }} className="group/passage">
                    <div className={`bg-white rounded-3xl border-2 ${p.omitted ? 'opacity-50 border-slate-100 bg-slate-50/50' : 'border-slate-200 shadow-sm hover:shadow-md'} overflow-hidden transition-all duration-300`}>
                      <div className="px-6 py-4 flex items-center justify-between bg-slate-50/30 border-b border-slate-100">
                        <div className="flex items-center gap-4 flex-1">
                          <span className="text-[10px] font-black text-slate-300 uppercase tracking-tighter w-8">#{p.id}</span>
                          <input 
                            type="text" 
                            value={p.name} 
                            onChange={(e) => {
                              const newPassages = epubData!.passages.map(x => x.id === p.id ? { ...x, name: e.target.value } : x);
                              setEpubData({ ...epubData!, passages: newPassages });
                            }} 
                            className="font-bold text-slate-800 bg-transparent outline-none w-full text-base focus:text-amber-600 transition-colors" 
                            placeholder="Nombre del pasaje..."
                          />
                        </div>
                        <div className="flex items-center gap-1">
                          <button 
                            onClick={() => {
                              const isMap = p.tags?.includes('map');
                              const newTags = isMap
                                ? p.tags.filter(t => t !== 'map')
                                : [...(p.tags || []), 'map'];
                              const newPassages = epubData!.passages.map(x => x.id === p.id ? { ...x, tags: newTags } : x);
                              setEpubData({ ...epubData!, passages: newPassages });
                            }}
                            title={p.tags?.includes('map') ? "Desmarcar como Mapa" : "Marcar como Mapa"}
                            className={`px-3 py-1.5 rounded-xl transition-all flex items-center gap-1.5 text-xs font-semibold ${
                              p.tags?.includes('map') 
                                ? 'bg-amber-100 text-amber-800 border border-amber-300 shadow-sm' 
                                : 'text-slate-400 hover:text-amber-600 hover:bg-slate-100 border border-transparent'
                            }`}
                          >
                            <span>🗺️</span>
                            <span className="hidden sm:inline">{p.tags?.includes('map') ? 'Es Mapa' : 'Marcar Mapa'}</span>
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
                      {!p.omitted && (
                        <textarea 
                          value={p.content} 
                          onChange={(e) => {
                            const newPassages = epubData!.passages.map(x => x.id === p.id ? { ...x, content: e.target.value } : x);
                            setEpubData({ ...epubData!, passages: newPassages });
                          }} 
                          className="w-full min-h-[250px] p-8 font-serif text-lg outline-none bg-white leading-relaxed text-slate-700 resize-y focus:bg-amber-50/5 transition-all" 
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
                ))}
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
                    <ImageIcon className="text-amber-600" /> Mapeo de Imágenes
                  </h2>
                </div>

                <div className="bg-amber-50 border border-amber-200 rounded-[2rem] p-8 mb-10 flex items-center justify-between gap-6">
                  <div className="flex-1">
                    <h4 className="font-bold text-amber-900 text-sm flex items-center gap-2 mb-1">
                      <FolderEdit size={16} /> Prefijo Global
                    </h4>
                    <p className="text-amber-700/70 text-xs">Cambia el directorio de todas las imágenes (ej: assets/).</p>
                  </div>
                  <div className="flex items-center gap-2 bg-white p-2 rounded-2xl shadow-inner border border-amber-100">
                    <input 
                      type="text" 
                      value={bulkPrefix} 
                      onChange={(e) => setBulkPrefix(e.target.value)}
                      placeholder="img/"
                      className="bg-transparent border-none outline-none text-sm px-3 w-32 font-mono"
                    />
                    <button onClick={applyBulkPrefix} className="bg-amber-600 text-white px-4 py-2 rounded-xl text-xs font-bold hover:bg-amber-700">
                      Aplicar
                    </button>
                  </div>
                </div>

                <div className="grid gap-4">
                  {epubData?.images.map((img) => (
                    <div key={img} className="bg-white rounded-3xl border border-slate-200 p-5 flex items-center gap-6 shadow-sm hover:border-amber-200 transition-all group">
                      <div className="w-16 h-16 bg-slate-50 rounded-2xl flex items-center justify-center shrink-0 border border-slate-100 group-hover:bg-amber-50 overflow-hidden">
                        <ImageIcon className="text-slate-200 group-hover:text-amber-200 w-8 h-8" />
                      </div>
                      
                      <div className="flex-1 overflow-hidden">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Original: {img}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <ArrowRight size={14} className="text-slate-300" />
                          <div className="flex-1 flex items-center bg-slate-50 rounded-xl border border-slate-100 pr-2">
                             <input 
                              type="text" 
                              value={config.imageMappings[img] || ''} 
                              onChange={(e) => setConfig(prev => ({ ...prev, imageMappings: { ...prev.imageMappings, [img]: e.target.value } }))}
                              placeholder="Ruta final de la imagen..."
                              className="bg-transparent border-none outline-none flex-1 p-2 text-sm text-slate-800 font-medium font-mono"
                            />
                            {config.imageMappings[img] && <div className="w-2 h-2 rounded-full bg-emerald-400"></div>}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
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
        </main>
      </div>
    </div>
  );
};

export default App;
