import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { 
  FileUp, Download, Loader2, Sparkles, 
  Palette, Image as ImageIcon, Layout, Play, Edit3, 
  Box, Trash2, Eye, EyeOff, Settings, Save, CheckSquare, Code, ClipboardList, Info, FolderOpen, RefreshCcw, History, ArrowRight, BookOpen, ScrollText, Plus, PlayCircle
} from 'lucide-react';
import { parseEpub } from './services/epubParser';
import { generateTwineHtml } from './services/twineGenerator';
import { EpubContent, ProcessingStatus, AppConfig, ThemeType, ParsingMode, TwinePassage } from './types';

const STORAGE_KEY = 'epub2twine_editor_draft_v1';

const INTERACTIVE_TEMPLATE = `
/* ========== FUENTES Y VARIABLES ========== */
@font-face {
    font-family: "Dalelands";
    src: url("https://elige.lavozdelosmuertos.es/fonts/DalelandsUncialBold-82zA.ttf") format("truetype");
}

:root {
    --primary-color: #6d4423;
    --accent-color: #c9a66b;
    --text-color: #332211;
    --paper-bg: #FFF9E8;
    --wood-bg: #2c1b0e;
}

/* ========== ENCABEZADOS ========== */
h2 {
    font-family: 'Trirong', serif;
    color: var(--primary-color);
    border-bottom: 1px solid rgba(109, 68, 35, 0.2);
    padding-bottom: 10px;
    margin-bottom: 20px;
}

/* ========== ESTRUCTURA PRINCIPAL (Mesa de madera) ========== */
tw-story {
    background-color: var(--wood-bg);
    background-image: 
        repeating-linear-gradient(90deg, transparent, transparent 50px, rgba(0,0,0,0.15) 50px, rgba(0,0,0,0.15) 100px),
        linear-gradient(to bottom, #3d2b1f, #1a0f0a);
    background-attachment: fixed;
    color: #000000;
    font-family: 'Trirong', serif;
    font-size: 1.5em;
    line-height: 1.5em;
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    align-items: center;
}

/* ========== SIDEBAR / MENÚ SUPERIOR ========== */
tw-sidebar {
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    background-color: rgba(44, 27, 14, 0.8) !important;
    backdrop-filter: blur(8px);
    z-index: 1000;
    padding: 10px;
    box-shadow: 0 4px 15px rgba(0,0,0,0.4);
    display: flex;
    flex-direction: row;
    justify-content: center;
    align-items: center;
    flex-wrap: wrap;
    border-bottom: 1px solid var(--primary-color);
}

tw-sidebar tw-icon {
    display: none;
}

tw-sidebar tw-link {
    display: inline-block;
    padding: 8px 15px;
    margin: 5px;
    background-color: var(--paper-bg);
    color: #2c1b0e;
    text-align: center;
    text-decoration: none;
    border-radius: 4px;
    cursor: pointer;
    font-size: 14px;
    transition: all 0.3s ease;
    white-space: nowrap;
    border: 1px solid var(--primary-color);
}

tw-sidebar tw-link:hover {
    background-color: #f0d756;
    transform: translateY(-2px);
    box-shadow: 0 2px 8px rgba(0,0,0,0.2);
}

/* ========== CONTENIDO / PASSAGE (El Papel) ========== */
tw-passage {
    margin: 72px auto 60px auto !important; 
    padding: 60px 80px !important;
    background-color: var(--paper-bg) !important;
    border: 1px solid #4a3728 !important;
    box-shadow: 
        5px 5px 0px rgba(0,0,0,0.1),
        0 20px 40px rgba(0,0,0,0.5) !important;
    max-width: 1000px; 
    width: 90%; 
    text-align: justify;
    text-justify: inter-word;
    position: relative;
}

/* Efecto de línea decorativa opcional arriba */
tw-passage::before {
    content: '';
    position: absolute;
    top: 20px;
    left: 20px;
    right: 20px;
    height: 1px;
    background: rgba(109, 68, 35, 0.1);
}

.oculto {
    display: none;
}

/* ========== ENLACES GENERALES ========== */
tw-link {
    display: inline;
    padding: 0;
    margin: 0;
    background-color: transparent;
    color: #6d4423;
    border: none;
    text-decoration: none !important; 
    cursor: pointer;
    font-weight: bold;
    transition: color 0.2s ease-in-out;
}

tw-link:hover {
    color: #d4a017;
    background-color: transparent;
    text-decoration: none !important; 
}

/* ========== HOOKS (Opciones de navegación) ========== */
tw-hook {
    display: flex;
    flex-direction: row;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    width: 100%;
    gap: 15px;
    margin: 30px 0 15px 0;
    padding: 15px 0;
    border-top: 1px double rgba(109, 68, 35, 0.2);
}

tw-link span {
    font-size: 1.2em;
}

/* ========== IMÁGENES ========== */
img {
    max-width: 100%;
    height: auto;
    display: block;
    margin: 20px auto;
    border: 4px solid white;
    box-shadow: 0 4px 10px rgba(0,0,0,0.2);
}

/* ========== RESPONSIVE ========== */
@media screen and (max-width: 768px) {
    tw-passage {
        margin: 60px 15px 30px 15px !important;
        padding: 40px 25px !important;
        width: calc(100% - 30px);
        font-size: 0.9em;
    }
    
    tw-sidebar {
        padding: 5px;
    }
}
`;

const App: React.FC = () => {
  const [status, setStatus] = useState<ProcessingStatus>({ step: 'idle', message: '' });
  const [epubData, setEpubData] = useState<EpubContent | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'edit' | 'multimedia' | 'features' | 'theme' | 'css' | 'preview'>('edit');
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const [foundDraft, setFoundDraft] = useState<any>(null);
  const [previewStartPassage, setPreviewStartPassage] = useState<string | undefined>(undefined);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  
  const [parsingMode, setParsingMode] = useState<ParsingMode>('pages');

  const [config, setConfig] = useState<AppConfig>({
    theme: 'parchment',
    customCss: INTERACTIVE_TEMPLATE,
    imageMappings: {},
    features: {
      useMenu: true,
      useSaveSystem: true
    }
  });

  useEffect(() => {
    const savedDraft = localStorage.getItem(STORAGE_KEY);
    if (savedDraft) {
      try {
        const parsed = JSON.parse(savedDraft);
        if (parsed.epubData) {
          setFoundDraft(parsed);
        }
      } catch (e) {
        console.error("Error al leer el borrador:", e);
      }
    }
  }, []);

  const loadDraft = () => {
    if (foundDraft) {
      setEpubData(foundDraft.epubData);
      setConfig(foundDraft.config);
      setFileName(foundDraft.fileName);
      setStatus({ step: 'complete', message: 'Borrador recuperado.' });
      setLastSaved(new Date().toLocaleTimeString());
    }
  };

  useEffect(() => {
    if (!epubData || status.step !== 'complete') return;

    const timeoutId = setTimeout(() => {
      const dataToSave = {
        epubData,
        config,
        fileName
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(dataToSave));
      setLastSaved(new Date().toLocaleTimeString());
    }, 2000); 

    return () => clearTimeout(timeoutId);
  }, [epubData, config, fileName, status.step]);

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    localStorage.removeItem(STORAGE_KEY);
    setFoundDraft(null);

    setFileName(file.name.replace('.epub', ''));
    setStatus({ step: 'unzipping', message: `Analizando en modo ${parsingMode === 'paragraphs' ? 'Párrafos' : 'Páginas'}...` });

    try {
      const data = await parseEpub(file, parsingMode);
      setEpubData(data);
      const initialMappings: Record<string, string> = {};
      data.images.forEach(img => initialMappings[img] = `img/${img}`);
      setConfig(prev => ({ ...prev, imageMappings: initialMappings }));
      setStatus({ step: 'complete', message: 'Listo.' });
    } catch (error) {
      console.error(error);
      setStatus({ step: 'error', message: 'Error en el archivo.' });
    }
  };

  const handleImageFileSelect = (internalName: string, event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      const relativePath = `img/${file.name}`;
      setConfig(prev => ({
        ...prev,
        imageMappings: {
          ...prev.imageMappings,
          [internalName]: relativePath
        }
      }));
    }
  };

  const insertPassage = (index: number) => {
    if (!epubData) return;
    const newPassage: TwinePassage = {
      id: Date.now(),
      name: `Nueva Sección ${index + 1}`,
      content: "Escribe aquí el contenido de esta nueva sección...",
      tags: [],
      omitted: false
    };
    const newPassages = [...epubData.passages];
    newPassages.splice(index, 0, newPassage);
    setEpubData({ ...epubData, passages: newPassages });
  };

  const deletePassage = (id: number) => {
    if (!epubData) return;
    if (confirm("¿Estás seguro de que quieres eliminar este pasaje permanentemente?")) {
      const newPassages = epubData.passages.filter(p => p.id !== id);
      setEpubData({ ...epubData, passages: newPassages });
    }
  };

  const previewHtml = useMemo(() => {
    if (!epubData) return '';
    return generateTwineHtml(epubData, config, previewStartPassage);
  }, [epubData, config, previewStartPassage]);

  const getLinkCount = (content: string) => {
    const links = content.match(/\[\[.*?\]\]/g);
    return links ? links.length : 0;
  };

  const handleExport = useCallback(() => {
    if (!epubData) return;
    
    // VALIDACIÓN: Comprobar encabezados
    const invalidPassages = epubData.passages.filter(p => {
        if (p.omitted) return false;
        if (p.name === "Introducción" || p.name === "Inicio") return false;
        // Solo validamos los pasajes que son puramente numéricos
        if (!/^\d+$/.test(p.name)) return false;
        
        const header = `<h2 class="section-header">${p.name}</h2>`;
        return !p.content.startsWith(header);
    });

    if (invalidPassages.length > 0) {
        const list = invalidPassages.slice(0, 5).map(p => p.name).join(', ');
        if (!confirm(`¡Atención! Hay ${invalidPassages.length} pasajes que parecen no tener el encabezado correcto (ej: ${list}). ¿Deseas exportar de todos modos?`)) {
            return;
        }
    }

    const html = generateTwineHtml(epubData, config);
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileName}_Twine.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [epubData, config, fileName]);

  const reset = () => {
    if (confirm("¿Estás seguro de que quieres empezar un nuevo proyecto? Se borrará el borrador actual.")) {
      localStorage.removeItem(STORAGE_KEY);
      setEpubData(null);
      setFoundDraft(null); 
      setFileName('');
      setLastSaved(null);
      setStatus({ step: 'idle', message: '' });
      setConfig({
        theme: 'parchment',
        customCss: INTERACTIVE_TEMPLATE,
        imageMappings: {},
        features: {
          useMenu: true,
          useSaveSystem: true
        }
      });
    }
  };

  const loadInteractiveTemplate = () => {
    if (confirm("¿Cargar la 'Plantilla base'? Se perderán los estilos CSS personalizados actuales.")) {
      setConfig(prev => ({ ...prev, customCss: INTERACTIVE_TEMPLATE }));
    }
  };

  const AddSeparator = ({ index }: { index: number }) => (
    <div className="relative flex justify-center py-2 group">
      <div className="absolute inset-0 flex items-center" aria-hidden="true">
        <div className="w-full border-t border-slate-200 group-hover:border-amber-300 transition-colors"></div>
      </div>
      <button
        onClick={() => insertPassage(index)}
        className="relative flex items-center justify-center w-8 h-8 bg-white border border-slate-200 rounded-full text-slate-400 group-hover:text-amber-600 group-hover:border-amber-400 group-hover:scale-110 transition-all shadow-sm z-10"
        title="Insertar pasaje aquí"
      >
        <Plus size={16} />
      </button>
    </div>
  );

  if (status.step === 'idle' || status.step === 'unzipping') {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6">
        <div className="max-w-3xl w-full text-center">
          <header className="mb-10">
            <div className="inline-flex p-3 bg-amber-100 rounded-2xl mb-4 shadow-sm">
              <Sparkles className="w-10 h-10 text-amber-600" />
            </div>
            <h1 className="text-4xl font-extrabold text-slate-900 mb-2 tracking-tight">ePub2Twine</h1>
            <p className="text-slate-500 font-medium">Conversor Profesional de Libros-Juego</p>
          </header>
          
          <div className="space-y-6">
            {foundDraft && status.step === 'idle' && (
              <div 
                onClick={loadDraft}
                className="bg-white p-6 rounded-3xl shadow-lg border border-amber-200 hover:border-amber-400 hover:shadow-xl transition-all cursor-pointer group text-left relative overflow-hidden mb-8"
              >
                <div className="absolute top-0 right-0 p-3 opacity-10 group-hover:opacity-20 transition-opacity">
                   <History className="w-24 h-24 text-amber-500" />
                </div>
                <div className="relative z-10">
                   <div className="flex items-center justify-between mb-2">
                      <span className="bg-amber-100 text-amber-700 text-[10px] font-bold px-2 py-1 rounded uppercase tracking-wider">Sesión anterior</span>
                      <ArrowRight className="text-amber-500 w-5 h-5 group-hover:translate-x-1 transition-transform" />
                   </div>
                   <h3 className="text-lg font-bold text-slate-800 mb-1 truncate">{foundDraft.fileName || 'Proyecto sin nombre'}</h3>
                   <p className="text-slate-400 text-xs">Haz clic para continuar editando donde lo dejaste.</p>
                </div>
              </div>
            )}

            {status.step === 'unzipping' ? (
              <div className="py-10 bg-white rounded-3xl shadow-xl border border-slate-200">
                <Loader2 className="w-10 h-10 text-amber-500 animate-spin mx-auto mb-4" />
                <p className="text-slate-600 font-bold uppercase tracking-widest text-xs">Analizando EPUB...</p>
              </div>
            ) : (
              <div className="grid md:grid-cols-2 gap-6 text-left">
                <div 
                  className={`bg-white p-6 rounded-3xl border-2 cursor-pointer transition-all hover:shadow-xl relative overflow-hidden group ${parsingMode === 'pages' ? 'border-amber-500 ring-4 ring-amber-500/10' : 'border-slate-200 hover:border-amber-300'}`}
                  onClick={() => setParsingMode('pages')}
                >
                  <div className="flex justify-between items-start mb-4">
                     <div className="p-3 bg-blue-50 text-blue-600 rounded-xl">
                        <BookOpen size={24} />
                     </div>
                     <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center ${parsingMode === 'pages' ? 'border-amber-500 bg-amber-500 text-white' : 'border-slate-200'}`}>
                        {parsingMode === 'pages' && <CheckSquare size={14} />}
                     </div>
                  </div>
                  <h3 className="text-lg font-bold text-slate-800 mb-2">Modo Novela (Páginas)</h3>
                  <p className="text-slate-500 text-xs mb-4 leading-relaxed">
                     Para libros tipo <em>Elige tu propia aventura</em> donde cada archivo HTML del EPUB es un pasaje o página diferente.
                  </p>
                </div>

                <div 
                  className={`bg-white p-6 rounded-3xl border-2 cursor-pointer transition-all hover:shadow-xl relative overflow-hidden group ${parsingMode === 'paragraphs' ? 'border-amber-500 ring-4 ring-amber-500/10' : 'border-slate-200 hover:border-amber-300'}`}
                  onClick={() => setParsingMode('paragraphs')}
                >
                  <div className="flex justify-between items-start mb-4">
                     <div className="p-3 bg-purple-50 text-purple-600 rounded-xl">
                        <ScrollText size={24} />
                     </div>
                     <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center ${parsingMode === 'paragraphs' ? 'border-amber-500 bg-amber-500 text-white' : 'border-slate-200'}`}>
                        {parsingMode === 'paragraphs' && <CheckSquare size={14} />}
                     </div>
                  </div>
                  <h3 className="text-lg font-bold text-slate-800 mb-2">Modo Rol (Párrafos)</h3>
                  <p className="text-slate-500 text-xs mb-4 leading-relaxed">
                     Para libros tipo <em>Fighting Fantasy</em> o <em>D&D</em>. Todo el texto está junto y se divide por números en negrita.
                  </p>
                </div>
              </div>
            )}

            {status.step !== 'unzipping' && (
              <div className="mt-8 relative group">
                <div className="absolute -inset-1 bg-gradient-to-r from-amber-400 to-orange-400 rounded-2xl blur opacity-25 group-hover:opacity-50 transition duration-1000 group-hover:duration-200"></div>
                <div className="relative bg-white border-2 border-dashed border-slate-300 rounded-xl p-8 hover:bg-slate-50 transition-all flex flex-col items-center justify-center cursor-pointer">
                  <input type="file" accept=".epub" onChange={handleFileUpload} className="absolute inset-0 opacity-0 cursor-pointer z-20" />
                  <FileUp className="w-10 h-10 text-slate-400 mb-3 group-hover:scale-110 transition-transform duration-300" />
                  <span className="font-bold text-slate-700">Cargar Archivo EPUB</span>
                  <span className="text-xs text-slate-400 mt-1">Usando modo: <strong>{parsingMode === 'pages' ? 'Novela' : 'Rol'}</strong></span>
                </div>
              </div>
            )}
          </div>
          <p className="text-slate-400 text-xs mt-10 font-medium">Tu progreso se guarda en el navegador</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col h-screen overflow-hidden font-sans">
      <header className="bg-white border-b border-slate-200 px-6 py-3 flex items-center justify-between shadow-sm z-10">
        <div className="flex items-center gap-4">
          <div className="p-1.5 bg-amber-100 rounded-lg">
            <Sparkles className="w-5 h-5 text-amber-600" />
          </div>
          <div className="flex flex-col">
            <h1 className="font-bold text-sm text-slate-800 tracking-tight leading-none mb-1">ePub2Twine</h1>
            <div className="flex items-center gap-2">
                <span className="bg-slate-100 text-slate-500 px-2 py-0.5 rounded text-[10px] font-bold uppercase border border-slate-200">{fileName}</span>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded border uppercase ${parsingMode === 'pages' ? 'bg-blue-50 text-blue-600 border-blue-100' : 'bg-purple-50 text-purple-600 border-purple-100'}`}>
                  Modo {parsingMode === 'pages' ? 'Novela' : 'Rol'}
                </span>
                {lastSaved && (
                    <span className="text-[10px] text-slate-400 flex items-center gap-1 ml-2">
                        <History size={10} /> {lastSaved}
                    </span>
                )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={reset} className="text-xs font-bold text-slate-400 hover:text-red-500 px-3 py-1.5 transition-colors flex items-center gap-1">
            <RefreshCcw size={14} /> Nuevo
          </button>
          <button onClick={handleExport} className="bg-amber-500 hover:bg-amber-600 text-white px-5 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition-all shadow-md active:scale-95">
            <Download className="w-4 h-4" /> Exportar Libro-Juego
          </button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        <aside className="w-16 bg-white border-r border-slate-200 flex flex-col items-center py-6 gap-6">
          {[
            { id: 'edit', icon: Edit3, label: 'Pasajes' },
            { id: 'multimedia', icon: ImageIcon, label: 'Multimedia' },
            { id: 'features', icon: Settings, label: 'Funciones' },
            { id: 'theme', icon: Palette, label: 'Temas' },
            { id: 'css', icon: Code, label: 'CSS' },
            { id: 'preview', icon: Play, label: 'Preview' },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => {
                  setActiveTab(tab.id as any);
                  if (tab.id !== 'preview') setPreviewStartPassage(undefined);
              }}
              title={tab.label}
              className={`p-2.5 rounded-xl transition-all ${activeTab === tab.id ? 'bg-amber-100 text-amber-600 shadow-sm' : 'text-slate-400 hover:bg-slate-50 hover:text-slate-600'}`}
            >
              <tab.icon className="w-5 h-5" />
            </button>
          ))}
        </aside>

        <main className="flex-1 bg-slate-50/50 overflow-hidden flex flex-col">
          {activeTab === 'edit' && (
            <div className="flex-1 overflow-y-auto p-6">
              <div className="max-w-4xl mx-auto space-y-2">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-xl font-bold text-slate-800">Editor de Pasajes</h2>
                  <div className="flex items-center gap-2">
                    <span className="bg-amber-50 text-amber-700 text-[10px] font-bold px-2 py-1 rounded border border-amber-100 uppercase">Edición en Tiempo Real</span>
                  </div>
                </div>
                
                <AddSeparator index={0} />

                {epubData?.passages.map((p, index) => (
                  <React.Fragment key={p.id}>
                    <div className={`bg-white rounded-2xl border border-slate-200 shadow-sm transition-all overflow-hidden ${p.omitted ? 'opacity-60 grayscale-[0.3]' : 'hover:border-amber-200'}`}>
                      <div className="p-4 flex items-center justify-between bg-white border-b border-slate-50">
                        <div className="flex items-center gap-3 flex-1 mr-4">
                          <input 
                            type="text" 
                            value={p.name} 
                            onChange={(e) => {
                              const newPassages = epubData.passages.map(x => x.id === p.id ? { ...x, name: e.target.value } : x);
                              setEpubData({ ...epubData, passages: newPassages });
                            }}
                            className="font-bold text-slate-800 bg-transparent border-b border-transparent focus:border-amber-400 outline-none w-full py-0.5"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold bg-slate-100 text-slate-500 px-3 py-1 rounded-full uppercase tracking-tight">{getLinkCount(p.content)} enlaces</span>
                          
                          <button 
                            onClick={() => {
                                setPreviewStartPassage(p.name);
                                setActiveTab('preview');
                            }} 
                            className="p-2 text-slate-400 hover:text-blue-500 hover:bg-blue-50 rounded-xl transition-all"
                            title="Probar desde aquí"
                          >
                            <PlayCircle size={18} />
                          </button>

                          <button 
                            onClick={() => {
                              const newPassages = epubData.passages.map(x => x.id === p.id ? { ...x, omitted: !p.omitted } : x);
                              setEpubData({ ...epubData, passages: newPassages });
                            }} 
                            className={`p-2 rounded-xl transition-all ${p.omitted ? 'text-amber-600 bg-amber-50' : 'text-slate-400 hover:bg-slate-100'}`}
                            title={p.omitted ? "Mostrar contenido" : "Ocultar contenido"}
                          >
                            {p.omitted ? <EyeOff size={18} /> : <Eye size={18} />}
                          </button>
                          
                          <button 
                            onClick={() => deletePassage(p.id)} 
                            className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-xl transition-all"
                            title="Eliminar pasaje"
                          >
                            <Trash2 size={18} />
                          </button>
                        </div>
                      </div>
                      
                      {!p.omitted && (
                        <div className="p-4 bg-white">
                          <textarea
                            value={p.content}
                            onChange={(e) => {
                              const newPassages = epubData.passages.map(x => x.id === p.id ? { ...x, content: e.target.value } : x);
                              setEpubData({ ...epubData, passages: newPassages });
                            }}
                            className="w-full min-h-[160px] p-4 bg-slate-50 border border-slate-100 rounded-xl font-mono text-xs focus:ring-2 focus:ring-amber-500/20 focus:bg-white outline-none resize-y transition-all"
                          />
                        </div>
                      )}
                    </div>
                    <AddSeparator index={index + 1} />
                  </React.Fragment>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'features' && (
            <div className="flex-1 overflow-y-auto p-8">
              <div className="max-w-3xl mx-auto">
                <h2 className="text-xl font-bold mb-6 text-slate-800">Módulos del Libro-Juego</h2>
                <div className="grid gap-4">
                  {[
                    { id: 'useMenu', label: 'Interfaz de Menú Superior', desc: 'Barra naranja con botones de navegación y guardado.', icon: Layout },
                    { id: 'useSaveSystem', label: 'Persistencia de Datos (Local Storage)', desc: 'Guarda automáticamente el progreso del lector.', icon: Save },
                  ].map(f => (
                    <div 
                      key={f.id}
                      onClick={() => setConfig({ ...config, features: { ...config.features, [f.id]: !config.features[f.id as keyof typeof config.features] } })}
                      className={`p-5 rounded-2xl border-2 cursor-pointer flex items-center gap-5 transition-all ${config.features[f.id as keyof typeof config.features] ? 'border-amber-400 bg-amber-50 shadow-md' : 'border-white bg-white hover:border-slate-200'}`}
                    >
                      <div className={`p-3 rounded-xl ${config.features[f.id as keyof typeof config.features] ? 'bg-amber-200 text-amber-700' : 'bg-slate-100 text-slate-400'}`}>
                        <f.icon size={24} />
                      </div>
                      <div className="flex-1">
                        <h4 className="font-bold text-slate-800 text-sm">{f.label}</h4>
                        <p className="text-xs text-slate-500">{f.desc}</p>
                      </div>
                      <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all ${config.features[f.id as keyof typeof config.features] ? 'border-amber-600 bg-amber-600 text-white' : 'border-slate-200'}`}>
                        {config.features[f.id as keyof typeof config.features] && <CheckSquare size={12} />}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'multimedia' && (
            <div className="flex-1 overflow-y-auto p-8">
              <div className="max-w-4xl mx-auto space-y-10">
                <div className="bg-amber-50 border border-amber-200 p-5 rounded-2xl flex items-start gap-4 shadow-sm">
                  <div className="bg-amber-100 p-2 rounded-lg text-amber-600">
                    <Info size={20} />
                  </div>
                  <div className="text-sm text-amber-900 leading-relaxed">
                    <p className="font-bold mb-1">Estructura de Exportación Sugerida</p>
                    <p>Para que las imágenes funcionen, organiza tu carpeta así:</p>
                    <div className="mt-2 font-mono text-[11px] bg-white/50 p-2 rounded border border-amber-200">
                      📂 {fileName || 'mi_aventura'}/<br/>
                      &nbsp;&nbsp;📄 {fileName || 'juego'}_Twine.html<br/>
                      &nbsp;&nbsp;📂 <strong>img</strong>/ (imágenes extraídas del EPUB)
                    </div>
                  </div>
                </div>

                <section>
                  <h3 className="text-sm font-bold text-slate-500 uppercase tracking-widest mb-4 flex items-center gap-2">
                    <ImageIcon size={14} className="text-amber-500" /> Mapeo de Imágenes del EPUB
                  </h3>
                  <div className="grid gap-3">
                    {epubData?.images.map(img => (
                      <div key={img} className="bg-white p-3 rounded-xl border border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 hover:shadow-sm transition-shadow">
                        <div className="flex items-center gap-3 min-w-[180px]">
                           <Box className="text-slate-300 w-5 h-5" />
                           <span className="text-[10px] font-mono font-bold text-slate-500 truncate" title={img}>{img}</span>
                        </div>
                        <div className="flex-1 flex gap-2">
                          <input
                            type="text"
                            placeholder="Ruta relativa"
                            value={config.imageMappings[img] || ''}
                            onChange={(e) => setConfig({ ...config, imageMappings: { ...config.imageMappings, [img]: e.target.value } })}
                            className="flex-1 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:ring-2 focus:ring-amber-500/20 outline-none font-mono"
                          />
                          <div className="relative">
                            <input
                              type="file"
                              className="absolute inset-0 opacity-0 cursor-pointer w-full"
                              onChange={(e) => handleImageFileSelect(img, e)}
                            />
                            <button className="bg-slate-100 hover:bg-slate-200 text-slate-600 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center gap-2 whitespace-nowrap">
                              <FolderOpen size={14} /> Seleccionar
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </div>
          )}

          {activeTab === 'theme' && (
            <div className="flex-1 overflow-y-auto p-8">
              <h2 className="text-xl font-bold mb-8 text-center text-slate-800">Estética Predefinida (Twine)</h2>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 max-w-4xl mx-auto">
                {(['noir', 'parchment', 'terminal', 'modern'] as ThemeType[]).map(t => (
                  <button
                    key={t}
                    onClick={() => setConfig({ ...config, theme: t })}
                    className={`p-4 rounded-3xl border-2 transition-all group ${config.theme === t ? 'border-amber-500 bg-amber-50 shadow-lg' : 'border-white bg-white hover:border-slate-200'}`}
                  >
                    <div className={`h-24 w-full rounded-2xl mb-4 shadow-inner ${t === 'noir' ? 'bg-black' : t === 'parchment' ? 'bg-[#f4e4bc]' : t === 'terminal' ? 'bg-[#0d0d0d]' : 'bg-slate-100'}`} />
                    <p className="font-bold text-sm capitalize text-slate-700">{t}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'css' && (
            <div className="flex-1 overflow-hidden p-8 flex flex-col">
              <div className="max-w-4xl w-full mx-auto flex-1 flex flex-col space-y-4">
                <div className="flex items-center justify-between">
                   <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2"><Code size={20} /> Estilos Globales (CSS)</h2>
                   <button 
                     onClick={loadInteractiveTemplate}
                     className="flex items-center gap-2 bg-amber-100 text-amber-700 px-4 py-2 rounded-xl text-xs font-bold hover:bg-amber-200 transition-colors uppercase tracking-wider shadow-sm"
                   >
                     <ClipboardList size={16} /> Cargar Plantilla base
                   </button>
                </div>
                <div className="flex-1 relative">
                  <textarea
                    value={config.customCss}
                    onChange={(e) => setConfig({ ...config, customCss: e.target.value })}
                    placeholder="/* Tu código CSS aquí... */"
                    className="w-full h-full p-6 bg-slate-900 text-amber-500 font-mono text-sm rounded-3xl outline-none focus:ring-4 focus:ring-amber-500/10 shadow-2xl resize-none"
                    spellCheck={false}
                  />
                  <div className="absolute top-4 right-6 pointer-events-none opacity-20 text-xs text-white uppercase font-bold tracking-tighter">custom style editor</div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'preview' && (
            <div className="flex-1 flex flex-col p-6 bg-slate-100">
              <div className="flex-1 bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden relative mx-auto max-w-5xl w-full">
                <iframe ref={iframeRef} srcDoc={previewHtml} className="w-full h-full border-none" title="Live Preview" />
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

export default App;
