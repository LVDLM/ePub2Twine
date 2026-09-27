import React, { useState } from 'react';
import { 
  X, Sparkles, BookOpen, Hash, PenLine, ArrowRight, Check, Compass, Info 
} from 'lucide-react';
import { ConversionMode } from '../../types';

interface NewProjectModalProps {
  isOpen: boolean;
  initialMode?: ConversionMode | null;
  onClose: () => void;
  onCreate: (title: string, mode: ConversionMode, includeTemplate: boolean) => void;
}

export const NewProjectModal: React.FC<NewProjectModalProps> = ({
  isOpen,
  initialMode = 'paragraphs',
  onClose,
  onCreate
}) => {
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState<ConversionMode>(initialMode || 'paragraphs');
  const [includeTemplate, setIncludeTemplate] = useState(true);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onCreate(title, mode, includeTemplate);
    setTitle('');
    onClose();
  };

  const sampleTitles = [
    'El Laberinto del Nigromante',
    'Las Catacumbas del Olvido',
    'La Ciudadela Prohibida',
    'Crónicas de la Frontera Oscura'
  ];

  return (
    <div 
      onClick={onClose}
      className="fixed inset-0 z-[220] bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
    >
      <div 
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full max-w-lg rounded-[2.5rem] overflow-hidden shadow-2xl flex flex-col p-8 border border-slate-200 animate-in zoom-in-95 duration-200 relative"
      >
        <button 
          onClick={onClose}
          className="absolute right-6 top-6 p-2 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
        >
          <X size={20} />
        </button>

        {/* Modal Header */}
        <div className="text-center mb-6">
          <div className="inline-flex p-3 bg-amber-100 text-amber-700 rounded-2xl mb-3 shadow-xs">
            <PenLine size={28} />
          </div>
          <h3 className="text-2xl font-black text-slate-800">
            Crear Proyecto desde Cero
          </h3>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Escribe tu aventura interactiva directamente en el editor con sistema de guardado, mapas, música y enlaces automáticos.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Título */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
              Título de la Aventura
            </label>
            <input 
              type="text"
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="ej. El Secreto de la Cripta"
              className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-sm font-semibold outline-none focus:border-amber-500 focus:bg-white transition-all text-slate-800"
            />
            
            {/* Sugerencias rápidas */}
            <div className="flex items-center gap-1.5 mt-2 flex-wrap text-[11px] text-slate-400">
              <span className="font-semibold">Sugerencias:</span>
              {sampleTitles.map((t, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setTitle(t)}
                  className="hover:text-amber-700 underline cursor-pointer bg-slate-100 hover:bg-amber-50 px-2 py-0.5 rounded-lg transition-colors"
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* Selector de Modo */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
              Estructura de la Historia
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setMode('paragraphs')}
                className={`p-4 rounded-2xl border-2 text-left transition-all cursor-pointer flex flex-col justify-between ${
                  mode === 'paragraphs' 
                    ? 'border-indigo-500 bg-indigo-50/50 ring-2 ring-indigo-200 shadow-sm' 
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <div className={`p-2 rounded-xl ${mode === 'paragraphs' ? 'bg-indigo-500 text-white' : 'bg-slate-100 text-slate-500'}`}>
                      <Hash size={18} />
                    </div>
                    {mode === 'paragraphs' && <Check size={16} className="text-indigo-600 font-black" />}
                  </div>
                  <h4 className="font-extrabold text-sm text-slate-800">Modo Párrafos</h4>
                  <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                    Numeración clásica (1, 2, 3...) ideal para librojuegos tipo <em>Elige tu propia aventura</em>.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMode('pages')}
                className={`p-4 rounded-2xl border-2 text-left transition-all cursor-pointer flex flex-col justify-between ${
                  mode === 'pages' 
                    ? 'border-amber-500 bg-amber-50/50 ring-2 ring-amber-200 shadow-sm' 
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <div className={`p-2 rounded-xl ${mode === 'pages' ? 'bg-amber-500 text-white' : 'bg-slate-100 text-slate-500'}`}>
                      <BookOpen size={18} />
                    </div>
                    {mode === 'pages' && <Check size={16} className="text-amber-600 font-black" />}
                  </div>
                  <h4 className="font-extrabold text-sm text-slate-800">Modo Páginas</h4>
                  <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                    Pasajes con nombres temáticos (Inicio, Cueva, Final...) ideal para novelas ramificadas.
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* Plantilla inicial opcional */}
          <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-2xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Sparkles size={16} className="text-amber-500 shrink-0" />
              <div>
                <p className="text-xs font-bold text-slate-700">Incluir plantilla inicial interconectada</p>
                <p className="text-[10px] text-slate-400">Crea el menú de ayuda y los primeros pasajes con bifurcaciones de ejemplo.</p>
              </div>
            </div>
            <input 
              type="checkbox"
              checked={includeTemplate}
              onChange={(e) => setIncludeTemplate(e.target.checked)}
              className="w-4 h-4 text-amber-600 rounded cursor-pointer accent-amber-500"
            />
          </div>

          {/* Botones de acción */}
          <div className="pt-2 flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-3 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition-all cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="flex-2 py-3 px-4 bg-amber-500 hover:bg-amber-600 active:scale-95 text-white font-extrabold text-xs rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Empezar a Escribir</span>
              <ArrowRight size={15} />
            </button>
          </div>
        </form>

        <div className="mt-5 pt-4 border-t border-slate-100 text-center">
          <p className="text-[11px] text-slate-400 flex items-center justify-center gap-1.5">
            <Compass size={13} className="text-slate-400" />
            Podrás exportar tu librojuego en HTML ejecutable en cualquier navegador sin coste ni dependencias.
          </p>
        </div>
      </div>
    </div>
  );
};
