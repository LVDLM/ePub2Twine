
import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { 
  FileUp, Download, Loader2, Sparkles, 
  Palette, Image as ImageIcon, Play, Edit3, 
  Box, Trash2, History, BookOpen, ScrollText, Plus, PlayCircle, MessageSquare, Info, Code, Settings,
  FolderOpen
} from 'lucide-react';
import { parseEpub, parseTwineHtml } from './services/epubParser';
import { generateTwineHtml } from './services/twineGenerator';
import { EpubContent, ProcessingStatus, AppConfig, ParsingMode, TwinePassage } from './types';

const STORAGE_KEY = 'epub2twine_editor_draft_v1';

const INTERACTIVE_TEMPLATE = `
/* CSS Personalizado */
:root {
    --primary-color: #6d4423;
    --paper-bg: #FFF9E8;
    --wood-bg: #2c1b0e;
}
tw-story { background-color: var(--wood-bg); }
tw-passage { 
    background-color: var(--paper-bg) !important; 
    color: #332211; 
    padding: 60px; 
    max-width: 900px; 
    margin: 40px auto; 
    box-shadow: 0 10px 30px rgba(0,0,0,0.5);
}
tw-link { color: var(--primary-color); font-weight: bold; cursor: pointer; }
`;

const App: React.FC = () => {
  const [status, setStatus] = useState<ProcessingStatus>({ step: 'idle', message: '' });
  const [epubData, setEpubData] = useState<EpubContent | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'edit' | 'notes' | 'multimedia' | 'features' | 'theme' | 'css' | 'preview'>('edit');
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const [foundDraft, setFoundDraft] = useState<any>(null);
  const [previewStartPassage, setPreviewStartPassage] = useState<string | undefined>(undefined);
  const [parsingMode, setParsingMode] = useState<ParsingMode>('paragraphs');
  const [config, setConfig] = useState<AppConfig>({
    theme: 'parchment',
    customCss: INTERACTIVE_TEMPLATE,
    imageMappings: {},
    features: { useMenu: true, useSaveSystem: true }
  });

  useEffect(() => {
    const savedDraft = localStorage.getItem(STORAGE_KEY);
    if (savedDraft) {
      try {
        const parsed = JSON.parse(savedDraft);
        if (parsed.epubData) setFoundDraft(parsed);
      } catch (e) { console.error(e); }
    }
  }, []);

  const loadDraft = () => {
    if (foundDraft) {
      setEpubData(foundDraft.epubData);
      setConfig(foundDraft.config);
      setFileName(foundDraft.fileName);
      setStatus({ step: 'complete', message: 'Borrador recuperado.' });
    }
  };

  useEffect(() => {
    if (!epubData || status.step !== 'complete') return;
    const timeoutId = setTimeout(() => {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ epubData, config, fileName }));
      setLastSaved(new Date().toLocaleTimeString());
    }, 2000);
    return () => clearTimeout(timeoutId);
  }, [epubData, config, fileName, status.step]);

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setFileName(file.name.replace(/\.(epub|html)$/, ''));
    setStatus({ step: 'unzipping', message: `Procesando...` });

    try {
      let data: EpubContent;
      if (file.name.endsWith('.html')) {
        const text = await file.text();
        data = await parseTwineHtml(text);
      } else {
        data = await parseEpub(file, parsingMode);
      }
      setEpubData(data);
      setStatus({ step: 'complete', message: 'Cargado.' });
    } catch (error) {
      setStatus({ step: 'error', message: 'Error al procesar archivo.' });
    }
  };

  const insertPassage = (index: number) => {
    if (!epubData) return;
    const newPassages = [...epubData.passages];
    newPassages.splice(index, 0, {
        id: Date.now(),
        name: `Nueva Sección ${newPassages.length + 1}`,
        content: "Escribe el contenido aquí...",
        tags: [],
        omitted: false
    });
    setEpubData({ ...epubData, passages: newPassages });
  };

  const handleExport = useCallback(() => {
    if (!epubData) return;
    const html = generateTwineHtml(epubData, config);
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileName}_Twine.html`;
    a.click();
    URL.revokeObjectURL(url);
  }, [epubData, config, fileName]);

  const AddSeparator = ({ index }: { index: number }) => (
    <div className="relative flex justify-center py-2 group">
      <div className="absolute inset-0 flex items-center" aria-hidden="true">
        <div className="w-full border-t border-slate-100 group-hover:border-amber-300 transition-colors"></div>
      </div>
      <button
        onClick={() => insertPassage(index)}
        className="relative flex items-center justify-center w-8 h-8 bg-white border border-slate-200 rounded-full text-slate-300 group-hover:text-amber-600 group-hover:border-amber-400 group-hover:scale-125 transition-all shadow-sm z-10"
        title="Insertar pasaje aquí"
      >
        <Plus size={16} />
      </button>
    </div>
  );

  if (status.step === 'idle' || status.step === 'unzipping') {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6">
        <div className="max-w-4xl w-full text-center">
          <header className="mb-10">
            <div className="inline-flex p-3 bg-amber-100 rounded-2xl mb-4 shadow-sm"><Sparkles className="w-10 h-10 text-amber-600" /></div>
            <h1 className="text-4xl font-extrabold text-slate-900 mb-2">ePub2Twine</h1>
            <p className="text-slate-500 font-medium">Conversor y Editor de Libros-Juego</p>
          </header>
          
          <div className="space-y-8">
            {foundDraft && status.step === 'idle' && (
              <div onClick={loadDraft} className="bg-white p-6 rounded-3xl shadow-lg border border-amber-200 hover:border-amber-400 cursor-pointer text-left relative group">
                <History className="absolute top-4 right-4 text-amber-200" />
                <h3 className="text-lg font-bold text-slate-800">{foundDraft.fileName}</h3>
                <p className="text-slate-400 text-xs uppercase tracking-widest font-bold mt-1">Recuperar borrador automático</p>
              </div>
            )}

            <div className="grid md:grid-cols-3 gap-6 text-left">
              <div onClick={() => setParsingMode('pages')} className={`p-6 rounded-3xl border-2 transition-all cursor-pointer ${parsingMode === 'pages' ? 'border-amber-500 bg-amber-50 shadow-md' : 'bg-white border-slate-200 hover:border-amber-200'}`}>
                <BookOpen className="mb-4 text-amber-600" size={32} />
                <h3 className="font-bold text-slate-800 mb-2">Modo Novela</h3>
                <p className="text-xs text-slate-400">Archivos separados por capítulos.</p>
              </div>
              <div onClick={() => setParsingMode('paragraphs')} className={`p-6 rounded-3xl border-2 transition-all cursor-pointer ${parsingMode === 'paragraphs' ? 'border-amber-500 bg-amber-50 shadow-md' : 'bg-white border-slate-200 hover:border-amber-200'}`}>
                <ScrollText className="mb-4 text-amber-600" size={32} />
                <h3 className="font-bold text-slate-800 mb-2">Modo Rol</h3>
                <p className="text-xs text-slate-400">Escaneo de números en negrita.</p>
              </div>
              <div className="p-6 rounded-3xl bg-slate-100 border-2 border-slate-200 relative group overflow-hidden">
                <div className="absolute inset-0 bg-white/50 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center p-4">
                  <input type="file" accept=".html" onChange={handleFileUpload} className="absolute inset-0 opacity-0 cursor-pointer" />
                  <FolderOpen className="text-slate-600 mb-2" size={24} />
                  <span className="text-[10px] font-bold uppercase text-slate-600">Abrir Proyecto HTML</span>
                </div>
                <History className="mb-4 text-slate-400" size={32} />
                <h3 className="font-bold text-slate-800 mb-2">Retomar Proyecto</h3>
                <p className="text-xs text-slate-400">Importa un HTML ya exportado.</p>
              </div>
            </div>

            <div className="bg-white border-2 border-dashed border-slate-300 rounded-3xl p-10 hover:bg-slate-50 transition-all flex flex-col items-center justify-center cursor-pointer relative group">
                <input type="file" accept=".epub" onChange={handleFileUpload} className="absolute inset-0 opacity-0 cursor-pointer z-20" />
                <FileUp className="w-10 h-10 text-slate-400 mb-3 group-hover:scale-110 transition-transform" />
                <span className="font-bold text-slate-700">Subir nuevo EPUB</span>
                <span className="text-[10px] text-slate-400 mt-2 uppercase font-bold tracking-widest">Se aplicará modo {parsingMode === 'pages' ? 'Novela' : 'Rol'}</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col h-screen overflow-hidden font-sans text-slate-900">
      <header className="bg-white border-b border-slate-200 px-6 py-3 flex items-center justify-between shadow-sm z-10">
        <div className="flex items-center gap-4">
          <div className="p-1.5 bg-amber-100 rounded-lg"><Sparkles className="w-5 h-5 text-amber-600" /></div>
          <div className="flex flex-col">
            <h1 className="font-bold text-sm text-slate-800 mb-1">ePub2Twine Editor</h1>
            <div className="flex items-center gap-2 text-[10px] text-slate-400 uppercase font-bold tracking-wider">
                <span className="bg-slate-100 px-2 py-0.5 rounded border">{fileName}</span>
                {lastSaved && <span><History size={10} className="inline mr-1" /> {lastSaved}</span>}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={() => setStatus({step: 'idle', message: ''})} className="text-xs font-bold text-slate-400 hover:text-red-500 px-3 transition-colors">Nuevo</button>
          <button onClick={handleExport} className="bg-amber-500 hover:bg-amber-600 text-white px-5 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition-all shadow-md">
            <Download className="w-4 h-4" /> Exportar
          </button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        <aside className="w-16 bg-white border-r border-slate-200 flex flex-col items-center py-6 gap-6">
          {[
            { id: 'edit', icon: Edit3, label: 'Pasajes' },
            { id: 'notes', icon: MessageSquare, label: 'Notas' },
            { id: 'multimedia', icon: ImageIcon, label: 'Multimedia' },
            { id: 'features', icon: Settings, label: 'Funciones' },
            { id: 'css', icon: Code, label: 'CSS' },
            { id: 'preview', icon: Play, label: 'Preview' },
          ].map(tab => (
            <button key={tab.id} onClick={() => setActiveTab(tab.id as any)} title={tab.label} className={`p-2.5 rounded-xl transition-all ${activeTab === tab.id ? 'bg-amber-100 text-amber-600' : 'text-slate-400 hover:bg-slate-50'}`}><tab.icon className="w-5 h-5" /></button>
          ))}
        </aside>

        <main className="flex-1 bg-slate-50/50 overflow-hidden flex flex-col">
          {activeTab === 'edit' && (
            <div className="flex-1 overflow-y-auto p-6">
              <div className="max-w-4xl mx-auto space-y-2">
                <AddSeparator index={0} />
                {epubData?.passages.map((p, index) => (
                  <React.Fragment key={p.id}>
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden hover:border-amber-200 transition-colors">
                      <div className="p-4 flex items-center justify-between border-b border-slate-50 bg-slate-50/30">
                        <input type="text" value={p.name} onChange={(e) => {
                          const newPassages = epubData.passages.map(x => x.id === p.id ? { ...x, name: e.target.value } : x);
                          setEpubData({ ...epubData, passages: newPassages });
                        }} className="font-bold text-slate-800 bg-transparent outline-none flex-1" />
                        <div className="flex items-center gap-2">
                          <button onClick={() => {setPreviewStartPassage(p.name); setActiveTab('preview');}} className="p-2 text-slate-400 hover:text-blue-500"><PlayCircle size={18} /></button>
                          <button onClick={() => {
                            const newPassages = epubData.passages.filter(x => x.id !== p.id);
                            setEpubData({...epubData, passages: newPassages});
                          }} className="p-2 text-slate-400 hover:text-red-500"><Trash2 size={18} /></button>
                        </div>
                      </div>
                      <textarea value={p.content} onChange={(e) => {
                        const newPassages = epubData.passages.map(x => x.id === p.id ? { ...x, content: e.target.value } : x);
                        setEpubData({ ...epubData, passages: newPassages });
                      }} className="w-full min-h-[180px] p-5 font-mono text-xs focus:bg-amber-50/10 outline-none resize-y leading-relaxed" />
                    </div>
                    <AddSeparator index={index + 1} />
                  </React.Fragment>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'notes' && (
            <div className="flex-1 overflow-y-auto p-8">
              <div className="max-w-4xl mx-auto">
                <div className="flex items-center justify-between mb-8">
                    <h2 className="text-xl font-bold text-slate-800">Notas Dinámicas</h2>
                    <button onClick={() => setEpubData({ ...epubData!, footnotes: { ...epubData!.footnotes, [Object.keys(epubData!.footnotes).length + 1]: "Nueva nota..." } })} className="bg-amber-100 text-amber-700 px-4 py-2 rounded-xl text-xs font-bold hover:bg-amber-200 transition-colors flex items-center gap-2"><Plus size={16} /> Crear Nota</button>
                </div>
                <div className="grid gap-6">
                    {Object.entries(epubData?.footnotes || {}).map(([id, text]) => (
                        <div key={id} className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
                            <div className="flex items-center justify-between mb-4">
                                <span className="bg-amber-500 text-white w-8 h-8 rounded-lg flex items-center justify-center font-bold text-sm">{id}</span>
                                <button onClick={() => {
                                  const nf = {...epubData!.footnotes};
                                  delete nf[parseInt(id)];
                                  setEpubData({...epubData!, footnotes: nf});
                                }} className="text-slate-300 hover:text-red-500"><Trash2 size={18} /></button>
                            </div>
                            <textarea value={text} onChange={(e) => setEpubData({ ...epubData!, footnotes: { ...epubData!.footnotes, [id]: e.target.value } })} className="w-full p-4 bg-slate-50 rounded-xl text-sm outline-none focus:bg-white" rows={2} />
                        </div>
                    ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'preview' && (
            <div className="flex-1 p-6 bg-slate-100">
              <div className="h-full bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden relative mx-auto max-w-5xl w-full">
                <iframe srcDoc={generateTwineHtml(epubData!, config, previewStartPassage)} className="w-full h-full border-none" title="Preview" />
              </div>
            </div>
          )}
          
          {activeTab === 'css' && (
            <div className="flex-1 p-8">
                <div className="max-w-4xl mx-auto h-full flex flex-col">
                    <h2 className="text-xl font-bold text-slate-800 mb-4">Estilos Globales (CSS)</h2>
                    <textarea value={config.customCss} onChange={(e) => setConfig({...config, customCss: e.target.value})} className="flex-1 p-6 font-mono text-xs bg-slate-900 text-amber-400 rounded-2xl outline-none" />
                </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

export default App;
