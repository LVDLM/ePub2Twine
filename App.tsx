
import React, { useState, useCallback, useMemo, useRef } from 'react';
import { 
  FileUp, Download, AlertCircle, Loader2, Sparkles, 
  Palette, Image as ImageIcon, Layout, Play, Edit3, 
  ChevronRight, ExternalLink, Box, Trash2, Eye, EyeOff, Info, Beaker,
  Music, Settings, Save, CheckSquare
} from 'lucide-react';
import { parseEpub } from './services/epubParser';
import { generateTwineHtml } from './services/twineGenerator';
import { EpubContent, ProcessingStatus, AppConfig, ThemeType, AudioTrack } from './types';

const App: React.FC = () => {
  const [status, setStatus] = useState<ProcessingStatus>({ step: 'idle', message: '' });
  const [epubData, setEpubData] = useState<EpubContent | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'edit' | 'multimedia' | 'features' | 'theme' | 'preview'>('edit');
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const [config, setConfig] = useState<AppConfig>({
    theme: 'parchment',
    customCss: '',
    imageMappings: {},
    audioTracks: [
      { name: 'fondo', url: 'music/fondo.mp3' }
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
      data.images.forEach(img => initialMappings[img] = '');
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
      audioTracks: [...prev.audioTracks, { name: 'nueva_pista', url: '' }]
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

  const previewHtml = useMemo(() => {
    if (!epubData) return '';
    return generateTwineHtml(epubData, config);
  }, [epubData, config]);

  const jumpToPassageInPreview = (name: string) => {
    if (iframeRef.current && iframeRef.current.contentWindow) {
      iframeRef.current.contentWindow.postMessage({ type: 'jumpToPassage', name }, '*');
    }
  };

  const getLinkCount = (content: string) => {
    const links = content.match(/\[\[.*?(?:->|-&gt;).*?\]\]/g);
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

  if (status.step === 'idle' || status.step === 'unzipping') {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6">
        <div className="max-w-xl w-full text-center">
          <header className="mb-8">
            <div className="inline-flex p-3 bg-amber-100 rounded-2xl mb-4">
              <Sparkles className="w-10 h-10 text-amber-600" />
            </div>
            <h1 className="text-4xl font-extrabold text-slate-900 mb-2">ePub2Twine</h1>
            <p className="text-slate-500">Conversor profesional de Libros-Juego</p>
          </header>
          <div className="bg-white p-8 rounded-3xl shadow-xl border border-slate-100">
            {status.step === 'unzipping' ? (
              <div className="py-10">
                <Loader2 className="w-10 h-10 text-amber-500 animate-spin mx-auto mb-4" />
                <p className="text-slate-600 font-medium">Analizando estructura del libro...</p>
              </div>
            ) : (
              <div className="border-2 border-dashed border-slate-200 rounded-2xl p-10 hover:border-amber-400 hover:bg-amber-50 transition-all cursor-pointer relative group">
                <input type="file" accept=".epub" onChange={handleFileUpload} className="absolute inset-0 opacity-0 cursor-pointer" />
                <FileUp className="w-12 h-12 text-slate-300 group-hover:text-amber-500 mx-auto mb-4" />
                <p className="font-bold text-slate-700">Seleccionar EPUB</p>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col h-screen overflow-hidden">
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between shadow-sm z-10">
        <div className="flex items-center gap-4">
          <Sparkles className="w-6 h-6 text-amber-500" />
          <h1 className="font-bold text-lg">ePub2Twine</h1>
          <span className="bg-slate-100 text-slate-500 px-2 py-0.5 rounded text-[10px] font-bold uppercase">{fileName}</span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={reset} className="text-xs font-bold text-slate-400 hover:text-slate-600 px-3">Nuevo</button>
          <button onClick={handleExport} className="bg-slate-900 hover:bg-black text-white px-5 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition-all">
            <Download className="w-4 h-4" /> Exportar HTML
          </button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        <aside className="w-16 bg-white border-r border-slate-200 flex flex-col items-center py-6 gap-6">
          {[
            { id: 'edit', icon: Edit3 },
            { id: 'multimedia', icon: Music },
            { id: 'features', icon: Settings },
            { id: 'theme', icon: Palette },
            { id: 'preview', icon: Play },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`p-2.5 rounded-xl transition-all ${activeTab === tab.id ? 'bg-amber-100 text-amber-600' : 'text-slate-400 hover:bg-slate-50 hover:text-slate-600'}`}
            >
              <tab.icon className="w-5 h-5" />
            </button>
          ))}
        </aside>

        <main className="flex-1 bg-slate-50/50 overflow-hidden flex flex-col">
          {activeTab === 'edit' && (
            <div className="flex-1 overflow-y-auto p-6">
              <div className="max-w-4xl mx-auto space-y-4">
                {epubData?.passages.map(p => (
                  <div key={p.id} className={`bg-white p-5 rounded-2xl border border-slate-200 shadow-sm transition-opacity ${p.omitted ? 'opacity-30' : ''}`}>
                    <div className="flex items-center justify-between mb-3">
                      <input 
                        type="text" 
                        value={p.name} 
                        onChange={(e) => {
                          const newPassages = epubData.passages.map(x => x.id === p.id ? { ...x, name: e.target.value } : x);
                          setEpubData({ ...epubData, passages: newPassages });
                        }}
                        className="font-bold text-slate-800 bg-transparent border-b border-transparent focus:border-amber-400 outline-none w-2/3"
                      />
                      <div className="flex items-center gap-3">
                        <span className="text-[10px] font-mono text-slate-400">{getLinkCount(p.content)} links</span>
                        <button onClick={() => {
                          const newPassages = epubData.passages.map(x => x.id === p.id ? { ...x, omitted: !p.omitted } : x);
                          setEpubData({ ...epubData, passages: newPassages });
                        }} className="p-1.5 hover:bg-slate-100 rounded-lg">
                          {p.omitted ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>
                    <textarea
                      value={p.content}
                      onChange={(e) => {
                        const newPassages = epubData.passages.map(x => x.id === p.id ? { ...x, content: e.target.value } : x);
                        setEpubData({ ...epubData, passages: newPassages });
                      }}
                      className="w-full h-32 p-3 bg-slate-50 border border-slate-100 rounded-xl font-mono text-xs focus:ring-1 focus:ring-amber-500 outline-none resize-none"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'features' && (
            <div className="flex-1 overflow-y-auto p-8">
              <div className="max-w-3xl mx-auto">
                <h2 className="text-xl font-bold mb-6">Módulos de la aplicación</h2>
                <div className="grid gap-4">
                  {[
                    { id: 'useMenu', label: 'Interfaz de Menú Superior', desc: 'Barra naranja con botones de Guardar, Cargar y Reiniciar.', icon: Layout },
                    { id: 'useAudio', label: 'Soporte de Audio', desc: 'Habilita la reproducción de pistas mediante macros (track:).', icon: Music },
                    { id: 'useSaveSystem', label: 'Persistencia de Datos', desc: 'Permite que el lector guarde su progreso en el navegador.', icon: Save },
                  ].map(f => (
                    <div 
                      key={f.id}
                      onClick={() => setConfig({ ...config, features: { ...config.features, [f.id]: !config.features[f.id as keyof typeof config.features] } })}
                      className={`p-5 rounded-2xl border-2 cursor-pointer flex items-center gap-5 transition-all ${config.features[f.id as keyof typeof config.features] ? 'border-amber-400 bg-amber-50' : 'border-white bg-white shadow-sm'}`}
                    >
                      <div className={`p-3 rounded-xl ${config.features[f.id as keyof typeof config.features] ? 'bg-amber-200 text-amber-700' : 'bg-slate-100 text-slate-400'}`}>
                        <f.icon size={24} />
                      </div>
                      <div className="flex-1">
                        <h4 className="font-bold text-slate-800 text-sm">{f.label}</h4>
                        <p className="text-xs text-slate-500">{f.desc}</p>
                      </div>
                      <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${config.features[f.id as keyof typeof config.features] ? 'border-amber-600 bg-amber-600 text-white' : 'border-slate-200'}`}>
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
                <section>
                  <h3 className="text-sm font-bold text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2">
                    <ImageIcon size={14} /> Mapeo de Imágenes
                  </h3>
                  <div className="grid gap-3">
                    {epubData?.images.map(img => (
                      <div key={img} className="bg-white p-3 rounded-xl border border-slate-200 flex items-center gap-4">
                        <span className="text-[10px] font-bold text-slate-400 w-32 truncate">{img}</span>
                        <input
                          type="text"
                          placeholder="Pega aquí la URL de la imagen..."
                          value={config.imageMappings[img] || ''}
                          onChange={(e) => setConfig({ ...config, imageMappings: { ...config.imageMappings, [img]: e.target.value } })}
                          className="flex-1 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                        />
                      </div>
                    ))}
                  </div>
                </section>

                <section>
                  <div className="flex justify-between items-center mb-4">
                    <h3 className="text-sm font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                      <Music size={14} /> Biblioteca de Audio
                    </h3>
                    <button onClick={addAudioTrack} className="text-[10px] bg-amber-500 text-white px-3 py-1 rounded-full font-bold">Añadir Pista</button>
                  </div>
                  <div className="grid gap-3">
                    {config.audioTracks.map((track, idx) => (
                      <div key={idx} className="bg-white p-3 rounded-xl border border-slate-200 flex items-center gap-3">
                        <input
                          type="text"
                          value={track.name}
                          onChange={(e) => updateAudioTrack(idx, 'name', e.target.value)}
                          className="w-32 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold"
                          placeholder="Alias (ej: fondo)"
                        />
                        <input
                          type="text"
                          value={track.url}
                          onChange={(e) => updateAudioTrack(idx, 'url', e.target.value)}
                          className="flex-1 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                          placeholder="URL del archivo MP3"
                        />
                        <button onClick={() => removeAudioTrack(idx)} className="text-red-300 hover:text-red-500 p-1">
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
            <div className="flex-1 overflow-y-auto p-8 text-center">
              <h2 className="text-xl font-bold mb-8">Estética del Libro</h2>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-6 max-w-4xl mx-auto">
                {(['noir', 'parchment', 'terminal', 'modern'] as ThemeType[]).map(t => (
                  <button
                    key={t}
                    onClick={() => setConfig({ ...config, theme: t })}
                    className={`p-4 rounded-3xl border-2 transition-all group ${config.theme === t ? 'border-amber-500 bg-amber-50 shadow-lg' : 'border-white bg-white hover:bg-slate-50'}`}
                  >
                    <div className={`h-24 w-full rounded-2xl mb-4 shadow-inner ${t === 'noir' ? 'bg-black' : t === 'parchment' ? 'bg-[#f4e4bc]' : t === 'terminal' ? 'bg-[#0d0d0d]' : 'bg-slate-100'}`} />
                    <p className="font-bold text-sm capitalize">{t}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'preview' && (
            <div className="flex-1 flex flex-col p-4">
              <div className="flex-1 bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden relative">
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
