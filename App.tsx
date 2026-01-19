
import React, { useState, useCallback, useMemo, useRef } from 'react';
import { 
  FileUp, Download, Loader2, Sparkles, 
  Palette, Image as ImageIcon, Layout, Play, Edit3, 
  Box, Trash2, Eye, EyeOff, Music, Settings, Save, CheckSquare, Code, ClipboardList, Info, FolderOpen
} from 'lucide-react';
import { parseEpub } from './services/epubParser';
import { generateTwineHtml } from './services/twineGenerator';
import { EpubContent, ProcessingStatus, AppConfig, ThemeType, AudioTrack } from './types';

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
    font-family: "Dalelands", serif;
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
    max-width: 750px;
    width: 85%;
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
    text-decoration: none !important; /* Subrayado eliminado completamente */
    cursor: pointer;
    font-weight: bold;
    transition: color 0.2s ease-in-out;
}

tw-link:hover {
    color: #d4a017;
    background-color: transparent;
    text-decoration: none !important; /* Asegurar que no hay subrayado en hover */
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
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const [config, setConfig] = useState<AppConfig>({
    theme: 'parchment',
    customCss: INTERACTIVE_TEMPLATE,
    imageMappings: {},
    audioTracks: [
      { name: 'fondo', url: 'sounds/fondo.mp3' }
    ],
    features: {
      useMenu: true,
      useAudio: true,
      useSaveSystem: true
    }
  });

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setFileName(file.name.replace('.epub', ''));
    setStatus({ step: 'unzipping', message: 'Leyendo EPUB...' });

    try {
      const data = await parseEpub(file);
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

  const addAudioTrack = () => {
    setConfig(prev => ({
      ...prev,
      audioTracks: [...prev.audioTracks, { name: 'nueva_pista', url: 'sounds/' }]
    }));
  };

  const removeAudioTrack = (index: number) => {
    setConfig(prev => ({
      ...prev,
      audioTracks: prev.audioTracks.filter((_, i) => i !== index)
    }));
  };

  const updateAudioTrack = (index: number, field: keyof AudioTrack, value: string) => {
    const newTracks = [...config.audioTracks];
    newTracks[index] = { ...newTracks[index], [field]: value };
    setConfig(prev => ({ ...prev, audioTracks: newTracks }));
  };

  const handleAudioFileSelect = (index: number, event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      const relativePath = `sounds/${file.name}`;
      updateAudioTrack(index, 'url', relativePath);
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

  const previewHtml = useMemo(() => {
    if (!epubData) return '';
    return generateTwineHtml(epubData, config);
  }, [epubData, config]);

  const getLinkCount = (content: string) => {
    const links = content.match(/\[\[.*?\]\]/g);
    return links ? links.length : 0;
  };

  const handleExport = useCallback(() => {
    if (!epubData) return;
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
    setEpubData(null);
    setStatus({ step: 'idle', message: '' });
    setFileName('');
  };

  const loadInteractiveTemplate = () => {
    if (confirm("¿Cargar la 'Plantilla base'? Se perderán los estilos CSS personalizados actuales.")) {
      setConfig(prev => ({ ...prev, customCss: INTERACTIVE_TEMPLATE }));
    }
  };

  if (status.step === 'idle' || status.step === 'unzipping') {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6">
        <div className="max-w-xl w-full text-center">
          <header className="mb-8">
            <div className="inline-flex p-3 bg-amber-100 rounded-2xl mb-4 shadow-sm">
              <Sparkles className="w-10 h-10 text-amber-600" />
            </div>
            <h1 className="text-4xl font-extrabold text-slate-900 mb-2 tracking-tight">ePub2Twine</h1>
            <p className="text-slate-500 font-medium">Conversor Profesional de Libros-Juego</p>
          </header>
          <div className="bg-white p-8 rounded-3xl shadow-xl border border-slate-200">
            {status.step === 'unzipping' ? (
              <div className="py-10">
                <Loader2 className="w-10 h-10 text-amber-500 animate-spin mx-auto mb-4" />
                <p className="text-slate-600 font-bold uppercase tracking-widest text-xs">Analizando EPUB...</p>
              </div>
            ) : (
              <div className="border-2 border-dashed border-slate-200 rounded-2xl p-10 hover:border-amber-400 hover:bg-amber-50 transition-all cursor-pointer relative group">
                <input type="file" accept=".epub" onChange={handleFileUpload} className="absolute inset-0 opacity-0 cursor-pointer z-10" />
                <FileUp className="w-12 h-12 text-slate-300 group-hover:text-amber-500 mx-auto mb-4 transition-colors" />
                <p className="font-bold text-slate-700">Seleccionar EPUB</p>
                <p className="text-slate-400 text-sm mt-2">Los enlaces se convertirán automáticamente a pasajes de Twine</p>
              </div>
            )}
          </div>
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
          <h1 className="font-bold text-lg text-slate-800 tracking-tight">ePub2Twine</h1>
          <span className="bg-slate-100 text-slate-500 px-2 py-0.5 rounded text-[10px] font-bold uppercase border border-slate-200">{fileName}</span>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={reset} className="text-xs font-bold text-slate-400 hover:text-slate-600 px-3 py-1.5 transition-colors">Nuevo</button>
          <button onClick={handleExport} className="bg-amber-500 hover:bg-amber-600 text-white px-5 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition-all shadow-md active:scale-95">
            <Download className="w-4 h-4" /> Exportar Libro-Juego
          </button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        <aside className="w-16 bg-white border-r border-slate-200 flex flex-col items-center py-6 gap-6">
          {[
            { id: 'edit', icon: Edit3, label: 'Pasajes' },
            { id: 'multimedia', icon: Music, label: 'Multimedia' },
            { id: 'features', icon: Settings, label: 'Funciones' },
            { id: 'theme', icon: Palette, label: 'Temas' },
            { id: 'css', icon: Code, label: 'CSS' },
            { id: 'preview', icon: Play, label: 'Preview' },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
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
              <div className="max-w-4xl mx-auto space-y-4">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-xl font-bold text-slate-800">Editor de Pasajes</h2>
                  <div className="flex items-center gap-2">
                    <span className="bg-amber-50 text-amber-700 text-[10px] font-bold px-2 py-1 rounded border border-amber-100 uppercase">Mapeo Automático Activo</span>
                  </div>
                </div>
                {epubData?.passages.map(p => (
                  <div key={p.id} className={`bg-white rounded-2xl border border-slate-200 shadow-sm transition-all overflow-hidden ${p.omitted ? 'opacity-60 grayscale-[0.3]' : 'hover:border-amber-200'}`}>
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
                      <div className="flex items-center gap-4">
                        <span className="text-[10px] font-bold bg-slate-100 text-slate-500 px-3 py-1 rounded-full uppercase tracking-tight">{getLinkCount(p.content)} enlaces</span>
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
                    { id: 'useAudio', label: 'Soporte de Audio Dinámico', desc: 'Permite reproducir música de fondo y efectos.', icon: Music },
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
                    <p>Para que las imágenes y sonidos funcionen, organiza tu carpeta así:</p>
                    <div className="mt-2 font-mono text-[11px] bg-white/50 p-2 rounded border border-amber-200">
                      📂 {fileName || 'mi_aventura'}/<br/>
                      &nbsp;&nbsp;📄 {fileName || 'juego'}_Twine.html<br/>
                      &nbsp;&nbsp;📂 <strong>img</strong>/ (imágenes extraídas del EPUB)<br/>
                      &nbsp;&nbsp;📂 <strong>sounds</strong>/ (tus archivos mp3)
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

                <section>
                  <div className="flex justify-between items-center mb-4">
                    <h3 className="text-sm font-bold text-slate-500 uppercase tracking-widest flex items-center gap-2">
                      <Music size={14} className="text-amber-500" /> Biblioteca de Audio
                    </h3>
                    <button onClick={addAudioTrack} className="text-[10px] bg-slate-800 text-white px-4 py-1.5 rounded-full font-bold hover:bg-black transition-colors">Añadir Pista</button>
                  </div>
                  <div className="grid gap-3">
                    {config.audioTracks.map((track, idx) => (
                      <div key={idx} className="bg-white p-3 rounded-xl border border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 hover:shadow-sm transition-shadow">
                        <input
                          type="text"
                          value={track.name}
                          onChange={(e) => updateAudioTrack(idx, 'name', e.target.value)}
                          className="w-full sm:w-32 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold focus:ring-2 focus:ring-amber-500/20 outline-none"
                          placeholder="Alias (track:)"
                        />
                        <div className="flex-1 flex gap-2">
                          <input
                            type="text"
                            value={track.url}
                            onChange={(e) => updateAudioTrack(idx, 'url', e.target.value)}
                            className="flex-1 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:ring-2 focus:ring-amber-500/20 outline-none font-mono"
                            placeholder="Ruta (ej: sounds/musica.mp3)"
                          />
                          <div className="relative">
                            <input
                              type="file"
                              accept="audio/*"
                              className="absolute inset-0 opacity-0 cursor-pointer w-full"
                              onChange={(e) => handleAudioFileSelect(idx, e)}
                            />
                            <button className="bg-slate-100 hover:bg-slate-200 text-slate-600 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center gap-2 whitespace-nowrap">
                              <FolderOpen size={14} /> Seleccionar
                            </button>
                          </div>
                        </div>
                        <button onClick={() => removeAudioTrack(idx)} className="text-red-300 hover:text-red-500 p-2 hover:bg-red-50 rounded-lg transition-colors ml-auto sm:ml-0">
                          <Trash2 size={16} />
                        </button>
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
