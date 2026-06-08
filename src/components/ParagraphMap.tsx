import React, { useState, useMemo, useEffect, useRef } from 'react';
import { 
  Plus, Search, ArrowRight, BookOpen, Trash2, Eye, Compass, 
  Settings, RefreshCw, ZoomIn, ZoomOut, Check, Maximize2, Move
} from 'lucide-react';
import { TwinePassage } from '../../types';

interface ParagraphMapProps {
  passages: TwinePassage[];
  currentProjectId: string | null;
  onSelectPassage: (name: string) => void;
}

interface NodePosition {
  x: number;
  y: number;
}

// Helper to extract links from content
const extractLinks = (content: string): string[] => {
  if (!content) return [];
  const links: string[] = [];
  const matches = content.matchAll(/\[\[(.*?)\]\]/g);
  for (const match of matches) {
    const inner = match[1];
    let target = inner;
    if (inner.includes('|')) {
      target = inner.split('|')[1];
    } else if (inner.includes('->')) {
      target = inner.split('->')[1];
    }
    links.push(target.trim());
  }
  return links;
};

// Helper to categorize passages
const getPassageCategory = (p: TwinePassage): 'normal' | 'item' | 'map' | 'death' | 'win' => {
  if (p.tags?.includes('item')) return 'item';
  if (p.tags?.includes('map')) return 'map';
  
  const contentLower = (p.content || '').toLowerCase();
  const nameLower = (p.name || '').toLowerCase();
  
  if (p.tags?.includes('death') || p.tags?.includes('muerte') || p.tags?.includes('gameover') ||
      contentLower.includes('mueres') || contentLower.includes('muerte') || 
      contentLower.includes('game over') || contentLower.includes('fin de la partida') ||
      nameLower.includes('muerte') || nameLower.includes('fin del juego')) {
    return 'death';
  }
  
  if (p.tags?.includes('win') || p.tags?.includes('victoria') || p.tags?.includes('final_bueno') || p.tags?.includes('final') ||
      contentLower.includes('victoria') || contentLower.includes('enhorabuena') || 
      contentLower.includes('felicidades') || contentLower.includes('has ganado') ||
      nameLower.includes('victoria') || nameLower.includes('final bueno')) {
    return 'win';
  }
  
  return 'normal';
};

export const ParagraphMap: React.FC<ParagraphMapProps> = ({ 
  passages, 
  currentProjectId, 
  onSelectPassage 
}) => {
  const [positions, setPositions] = useState<Record<string, NodePosition>>({});
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [searchTerm, setSearchTerm] = useState('');
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<'all' | 'normal' | 'item' | 'map' | 'death' | 'win'>('all');
  
  // Dragging states
  const [isPanning, setIsPanning] = useState(false);
  const panStart = useRef({ x: 0, y: 0 });
  const [draggingNode, setDraggingNode] = useState<string | null>(null);
  const dragOffset = useRef({ x: 0, y: 0 });

  // Map of targets and sources for fast lookups
  const parseLinksMap = useMemo(() => {
    const map = new Map<string, string[]>();
    const allNames = new Set(passages.map(p => p.name));
    
    passages.forEach(p => {
      const links = extractLinks(p.content).filter(target => allNames.has(target));
      map.set(p.name, links);
    });
    return map;
  }, [passages]);

  // Reverse links map (incoming to each node)
  const incomingLinksMap = useMemo(() => {
    const map = new Map<string, string[]>();
    passages.forEach(p => {
      map.set(p.name, []);
    });
    
    parseLinksMap.forEach((targets, source) => {
      targets.forEach(target => {
        if (map.has(target)) {
          map.get(target)!.push(source);
        }
      });
    });
    return map;
  }, [passages, parseLinksMap]);

  // Load saved positions
  useEffect(() => {
    if (!currentProjectId) return;
    const key = `epub2twine_map_positions_${currentProjectId}`;
    try {
      const saved = localStorage.getItem(key);
      if (saved) {
        setPositions(JSON.parse(saved));
      } else {
        triggerAutoLayout();
      }
    } catch (e) {
      console.error("Error reading positions", e);
      triggerAutoLayout();
    }
  }, [currentProjectId, passages]);

  // Save positions when they change
  const savePositionsToStorage = (newPositions: Record<string, NodePosition>) => {
    if (!currentProjectId) return;
    const key = `epub2twine_map_positions_${currentProjectId}`;
    try {
      localStorage.setItem(key, JSON.stringify(newPositions));
    } catch(e) {}
  };

  const triggerAutoLayout = () => {
    if (passages.length === 0) return;
    
    const nameToPassage = new Map<string, TwinePassage>();
    passages.forEach(p => {
      if (p.name) nameToPassage.set(p.name, p);
    });

    const startPassage = passages[0];
    const visited = new Set<string>([startPassage.name]);
    const queue: { name: string; depth: number }[] = [{ name: startPassage.name, depth: 0 }];
    const depthGroups: Record<number, string[]> = {};

    while (queue.length > 0) {
      const { name, depth } = queue.shift()!;
      if (!depthGroups[depth]) {
        depthGroups[depth] = [];
      }
      depthGroups[depth].push(name);

      const targets = parseLinksMap.get(name) || [];
      targets.forEach(target => {
        if (!visited.has(target)) {
          visited.add(target);
          queue.push({ name: target, depth: depth + 1 });
        }
      });
    }

    // Add unvisited orphaned nodes
    const unvisitedList = passages.filter(p => p.name && !visited.has(p.name)).map(p => p.name);
    const maxDepth = Object.keys(depthGroups).length > 0 ? Math.max(...Object.keys(depthGroups).map(Number)) : -1;
    const nextDepth = maxDepth + 1;
    if (unvisitedList.length > 0) {
      depthGroups[nextDepth] = unvisitedList;
    }

    const newPositions: Record<string, NodePosition> = {};
    const itemSpacingX = 280;
    const itemSpacingY = 180;

    Object.entries(depthGroups).forEach(([depthStr, names]) => {
      const depth = parseInt(depthStr, 10);
      const totalCount = names.length;
      names.forEach((name, index) => {
        const startY = 160 + (index - (totalCount - 1) / 2) * itemSpacingY;
        newPositions[name] = {
          x: 100 + depth * itemSpacingX,
          // Cap low Y bounds to keep elements spaced nicely
          y: Math.max(100, Math.round(startY))
        };
      });
    });

    // Fallback safe measure
    passages.forEach((p, idx) => {
      if (!newPositions[p.name]) {
        newPositions[p.name] = {
          x: 100 + (idx % 4) * 280,
          y: 100 + Math.floor(idx / 4) * 180
        };
      }
    });

    setPositions(newPositions);
    savePositionsToStorage(newPositions);
    setPan({ x: 0, y: 0 });
    setZoom(1);
  };

  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.id === 'map-canvas-container' || target.id === 'canvas-svg' || target.id === 'canvas-grid-overlay') {
      setIsPanning(true);
      panStart.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent) => {
    if (draggingNode && positions[draggingNode]) {
      const newX = Math.round((e.clientX - dragOffset.current.x) / zoom);
      const newY = Math.round((e.clientY - dragOffset.current.y) / zoom);
      const updated = {
        ...positions,
        [draggingNode]: { x: Math.max(0, newX), y: Math.max(0, newY) }
      };
      setPositions(updated);
    } else if (isPanning) {
      setPan({
        x: e.clientX - panStart.current.x,
        y: e.clientY - panStart.current.y
      });
    }
  };

  const handleCanvasMouseUp = () => {
    if (draggingNode) {
      savePositionsToStorage(positions);
      setDraggingNode(null);
    }
    setIsPanning(false);
  };

  const startDragNode = (e: React.MouseEvent, name: string) => {
    e.stopPropagation();
    setDraggingNode(name);
    setSelectedNode(name);
    const pos = positions[name] || { x: 0, y: 0 };
    dragOffset.current = {
      x: e.clientX - pos.x * zoom,
      y: e.clientY - pos.y * zoom
    };
  };

  // Center view on a specific node
  const forceCenterNode = (name: string) => {
    const pos = positions[name];
    if (!pos) return;
    
    const viewportWidth = document.getElementById('map-canvas-container')?.clientWidth || 800;
    const viewportHeight = document.getElementById('map-canvas-container')?.clientHeight || 600;
    
    setPan({
      x: Math.round(viewportWidth / 2 - pos.x * zoom - 110 * zoom),
      y: Math.round(viewportHeight / 2 - pos.y * zoom - 50 * zoom)
    });
    setSelectedNode(name);
  };

  // Filter passages
  const filteredPassages = useMemo(() => {
    return passages.filter(p => {
      const matchesSearch = p.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                            p.content.toLowerCase().includes(searchTerm.toLowerCase());
      if (!matchesSearch) return false;
      if (activeFilter === 'all') return true;
      return getPassageCategory(p) === activeFilter;
    });
  }, [passages, searchTerm, activeFilter]);

  // Is connected helper
  const isDirectlyConnected = (nodeA: string, nodeB: string) => {
    return (parseLinksMap.get(nodeA)?.includes(nodeB)) || (parseLinksMap.get(nodeB)?.includes(nodeA));
  };

  return (
    <div className="h-full flex flex-row overflow-hidden bg-slate-100/40 relative font-sans">
      {/* List Sidebar (Left Panel) */}
      <div className="w-80 bg-white border-r border-slate-200 shadow-sm flex flex-col h-full z-10 shrink-0">
        <div className="p-4 border-b border-slate-100 flex flex-col gap-3">
          <h3 className="text-sm font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
            <Compass className="text-amber-600 w-4 h-4" /> Mapa de Párrafos
          </h3>
          <div className="relative">
            <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
            <input 
              type="text"
              placeholder="Buscar sección o palabra..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 text-slate-700"
            />
          </div>
          
          {/* Quick Stats Grid */}
          <div className="grid grid-cols-2 gap-1.5 text-[10px] uppercase font-bold text-center mt-1">
            <button 
              onClick={() => setActiveFilter('all')}
              className={`py-1.5 rounded-lg border transition-all ${activeFilter === 'all' ? 'bg-slate-900 border-slate-900 text-white' : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'}`}
            >
              Todos ({passages.length})
            </button>
            <button 
              onClick={() => setActiveFilter('item')}
              className={`py-1.5 rounded-lg border transition-all ${activeFilter === 'item' ? 'bg-yellow-500 border-yellow-500 text-white' : 'bg-yellow-50 border-yellow-200 text-yellow-800 hover:bg-yellow-100'}`}
            >
              🎒 Objetos
            </button>
            <button 
              onClick={() => setActiveFilter('map')}
              className={`py-1.5 rounded-lg border transition-all ${activeFilter === 'map' ? 'bg-amber-500 border-amber-500 text-white' : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'}`}
            >
              🗺️ Mapas
            </button>
            <button 
              onClick={() => setActiveFilter('death')}
              className={`py-1.5 rounded-lg border transition-all ${activeFilter === 'death' ? 'bg-rose-600 border-rose-600 text-white' : 'bg-rose-50 border-rose-200 text-rose-800 hover:bg-rose-100'}`}
            >
              💀 Muertes
            </button>
            <button 
              onClick={() => setActiveFilter('win')}
              className={`py-1.5 rounded-lg border transition-all col-span-2 ${activeFilter === 'win' ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'}`}
            >
              🏆 Final Bueno / Victoria
            </button>
          </div>
        </div>

        {/* Scrollable list of matched passages */}
        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {filteredPassages.length === 0 ? (
            <div className="text-center text-slate-400 py-8 text-xs italic">Ningún pasaje coincide.</div>
          ) : (
            filteredPassages.map(p => {
              const cat = getPassageCategory(p);
              const isSelected = selectedNode === p.name;
              
              const catColors = {
                normal: 'border-l-slate-400 text-slate-700 hover:bg-slate-50',
                item: 'border-l-yellow-400 text-yellow-800 bg-yellow-50/20 hover:bg-yellow-50/40',
                map: 'border-l-amber-500 text-amber-800 bg-amber-50/20 hover:bg-amber-50/40',
                death: 'border-l-rose-500 text-rose-800 bg-rose-50/20 hover:bg-rose-50/40',
                win: 'border-l-emerald-500 text-emerald-800 bg-emerald-50/20 hover:bg-emerald-50/40'
              };

              return (
                <button
                  key={p.id}
                  onClick={() => forceCenterNode(p.name)}
                  className={`w-full text-left p-2.5 rounded-xl border border-slate-100 border-l-4 transition-all flex items-center justify-between gap-2 shadow-sm ${catColors[cat]} ${isSelected ? 'ring-2 ring-amber-500 shadow-md scale-[1.01]' : ''}`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-extrabold text-[12px] truncate">{p.name}</div>
                    <div className="text-[10px] text-slate-400 truncate mt-0.5">{p.content || 'Sin texto'}</div>
                  </div>
                  <span className="text-[10px] bg-white border border-slate-200 font-bold px-1.5 py-0.5 rounded-md text-slate-400 shrink-0">
                    ID {p.id}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {/* Layout Legend & Guide */}
        <div className="p-4 bg-slate-50 border-t border-slate-100 text-[11px] space-y-1.5 text-slate-500">
          <div className="font-bold uppercase text-slate-400 text-[9px] tracking-wider mb-2">Instrucciones de Uso</div>
          <div className="flex items-center gap-1.5"><Move size={12} className="text-slate-400" /> Arrastra el fondo para mover la vista.</div>
          <div className="flex items-center gap-1.5"><RefreshCw size={12} className="text-slate-400" /> Arrastra las tarjetas para ordenarlas.</div>
          <div className="flex items-center gap-1.5"><Eye size={12} className="text-slate-400" /> Pasa el cursor para ver flujos de decisión.</div>
        </div>
      </div>

      {/* Interactive Map Viewport */}
      <div 
        id="map-canvas-container"
        onMouseDown={handleCanvasMouseDown}
        onMouseMove={handleCanvasMouseMove}
        onMouseUp={handleCanvasMouseUp}
        onMouseLeave={handleCanvasMouseUp}
        className="flex-1 h-full overflow-hidden relative outline-none select-none select-none cursor-grab active:cursor-grabbing"
        style={{
          backgroundSize: '24px 24px',
          backgroundImage: 'radial-gradient(#cbd5e1 1.2px, transparent 1.2px)',
          backgroundColor: '#f8fafc'
        }}
      >
        {/* Dynamic zooming/panning stage */}
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: '0 0',
            position: 'absolute',
            left: 0,
            top: 0,
            width: '10000px',
            height: '10000px',
            pointerEvents: 'none'
          }}
        >
          {/* Connector Paths (SVG Canvas) */}
          <svg
            id="canvas-svg"
            className="absolute top-0 left-0 w-full h-full"
            style={{ width: '10000px', height: '10000px', pointerEvents: 'none' }}
          >
            <defs>
              <marker id="arrow-normal" viewBox="0 0 10 10" refX="24" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#94a3b8" />
              </marker>
              <marker id="arrow-item" viewBox="0 0 10 10" refX="24" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#f59e0b" />
              </marker>
              <marker id="arrow-map" viewBox="0 0 10 10" refX="24" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#f59e0b" />
              </marker>
              <marker id="arrow-death" viewBox="0 0 10 10" refX="24" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#e11d48" />
              </marker>
              <marker id="arrow-win" viewBox="0 0 10 10" refX="24" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#10b981" />
              </marker>
              <marker id="arrow-highlight" viewBox="0 0 10 10" refX="24" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#6366f1" />
              </marker>
            </defs>

            {/* Connection Lines */}
            {passages.map(source => {
              const srcPos = positions[source.name];
              if (!srcPos) return null;
              
              const srcCat = getPassageCategory(source);
              const targets = parseLinksMap.get(source.name) || [];
              
              return targets.map((targetName, tidx) => {
                const destPos = positions[targetName];
                if (!destPos) return null;

                const isConnectingHover = hoveredNode === source.name || hoveredNode === targetName;
                const isAnyHovered = hoveredNode !== null;
                
                // Fine-tune line endpoints
                const sx = srcPos.x + 220; // source card right-edge
                const sy = srcPos.y + 60;  // source card vertical center
                const dx = destPos.x;      // target card left-edge
                const dy = destPos.y + 60; // target card vertical center

                // Colors based on path category and hover state
                let strokeColor = '#94a3b8'; // slate normal
                let strokeWidth = 1.8;
                let markerId = 'arrow-normal';
                let strokeDash = undefined;

                if (srcCat === 'item') {
                  strokeColor = '#eab308'; // Amber yellow
                  markerId = 'arrow-item';
                } else if (srcCat === 'map') {
                  strokeColor = '#f59e0b'; // Amber orange
                  markerId = 'arrow-map';
                } else if (srcCat === 'death') {
                  strokeColor = '#fda4af'; // lighter rose
                  markerId = 'arrow-death';
                } else if (srcCat === 'win') {
                  strokeColor = '#34d399'; // lighter emerald
                  markerId = 'arrow-win';
                }

                // If hoveredNode highlight connection
                if (isConnectingHover) {
                  strokeColor = '#6366f1'; // bright indigo
                  strokeWidth = 3;
                  markerId = 'arrow-highlight';
                } else if (isAnyHovered) {
                  // Dim non-connected lines
                  strokeColor = '#e2e8f0';
                  strokeWidth = 0.8;
                  markerId = '';
                }

                // Bezier curve calculations for organic flow look
                const dxHalf = Math.abs(dx - sx) / 2;
                const controlX1 = sx + Math.max(80, dxHalf);
                const controlY1 = sy;
                const controlX2 = dx - Math.max(80, dxHalf);
                const controlY2 = dy;

                return (
                  <path
                    key={`${source.name}-${targetName}-${tidx}`}
                    d={`M ${sx} ${sy} C ${controlX1} ${controlY1}, ${controlX2} ${controlY2}, ${dx} ${dy}`}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={strokeWidth}
                    strokeDasharray={strokeDash}
                    markerEnd={markerId ? `url(#${markerId})` : undefined}
                    style={{ transition: 'stroke 0.2s, stroke-width 0.2s' }}
                  />
                );
              });
            })}
          </svg>

          {/* Cards Layer Container */}
          <div className="absolute top-0 left-0 w-full h-full" style={{ pointerEvents: 'none' }}>
            {passages.map(p => {
              const pos = positions[p.name];
              if (!pos) return null;

              const cat = getPassageCategory(p);
              const isSelected = selectedNode === p.name;
              const isAnyHovered = hoveredNode !== null;
              const isThisHovered = hoveredNode === p.name;
              
              // Highlight connected neighbors
              const isConnectedAndHighlighted = isAnyHovered && !isThisHovered && isDirectlyConnected(hoveredNode!, p.name);
              
              // Set opacity based on focus/hover state
              let opacityClass = 'opacity-100';
              if (isAnyHovered && !isThisHovered && !isConnectedAndHighlighted) {
                opacityClass = 'opacity-35 scale-[0.98] blur-[0.2px]';
              }

              const catStyles = {
                normal: 'border-slate-200 bg-white hover:border-slate-400 text-slate-800 shadow-md',
                item: 'border-yellow-300 bg-yellow-50/15 hover:border-yellow-500 text-yellow-900 shadow-md ring-1 ring-yellow-400/20',
                map: 'border-amber-300 bg-amber-50/15 hover:border-amber-500 text-amber-900 shadow-md ring-1 ring-amber-400/20',
                death: 'border-rose-250 bg-rose-50/10 hover:border-rose-400 text-slate-800 shadow-md',
                win: 'border-emerald-350 bg-emerald-50/10 hover:border-emerald-400 text-slate-800 shadow-md'
              };

              const categoryBadges = {
                normal: <span className="bg-slate-100 text-slate-500 text-[9px] px-1.5 py-0.5 rounded-md font-bold uppercase tracking-wide">Normal</span>,
                item: <span className="bg-yellow-100 text-yellow-800 border border-yellow-250 text-[9px] px-1.5 py-0.5 rounded-md font-extrabold uppercase tracking-wide flex items-center gap-0.5">🎒 Objeto</span>,
                map: <span className="bg-amber-100 text-amber-800 border border-amber-250 text-[9px] px-1.5 py-0.5 rounded-md font-extrabold uppercase tracking-wide flex items-center gap-0.5">🗺️ Mapa</span>,
                death: <span className="bg-rose-100 text-rose-800 border border-rose-250 text-[9px] px-1.5 py-0.5 rounded-md font-extrabold uppercase tracking-wide flex items-center gap-0.5">💀 Muerte</span>,
                win: <span className="bg-emerald-100 text-emerald-800 border border-emerald-250 text-[9px] px-1.5 py-0.5 rounded-md font-extrabold uppercase tracking-wide flex items-center gap-0.5">🏆 Fin Bueno</span>
              };

              return (
                <div
                  key={p.id}
                  onMouseDown={(e) => startDragNode(e, p.name)}
                  onMouseEnter={() => setHoveredNode(p.name)}
                  onMouseLeave={() => setHoveredNode(null)}
                  className={`absolute w-[220px] h-[120px] rounded-2xl border-2 p-3.5 flex flex-col justify-between transition-all select-none cursor-grab active:cursor-grabbing hover:shadow-xl ${catStyles[cat]} ${opacityClass} ${isSelected ? 'ring-2 ring-indigo-500 border-indigo-500 scale-[1.03] shadow-lg' : ''} ${isConnectedAndHighlighted ? 'ring-2 ring-slate-400' : ''}`}
                  style={{
                    left: `${pos.x}px`,
                    top: `${pos.y}px`,
                    pointerEvents: 'auto',
                    transition: draggingNode === p.name ? 'none' : 'opacity 0.2s, transform 0.2s, border-color 0.2s'
                  }}
                >
                  <div className="min-w-0">
                    <div className="flex items-center justify-between mb-1.5">
                      {categoryBadges[cat]}
                      <span className="text-[10px] text-slate-400 font-mono font-bold"># {p.id}</span>
                    </div>
                    <h4 className="font-extrabold text-[12px] text-slate-800 truncate mb-1" title={p.name}>
                      {p.name}
                    </h4>
                    <p className="text-[10px] text-slate-400 line-clamp-2 leading-relaxed">
                      {p.content || <span className="italic text-slate-300">Vacío</span>}
                    </p>
                  </div>

                  <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-100 text-[10px]">
                    <span className="text-slate-400 font-medium">
                      Decisiones: <strong>{parseLinksMap.get(p.name)?.length || 0}</strong>
                    </span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectPassage(p.name);
                      }}
                      className="text-amber-600 hover:text-amber-800 hover:underline font-extrabold transition-all cursor-pointer flex items-center gap-0.5"
                    >
                      Editar <ArrowRight size={10} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Viewport Floating Controls */}
        <div className="absolute right-6 bottom-6 flex flex-col gap-2 z-20">
          <button
            onClick={() => setZoom(prev => Math.min(2, Math.round((prev + 0.1) * 10) / 10))}
            className="w-11 h-11 bg-white hover:bg-slate-50 text-slate-600 rounded-xl shadow-lg border border-slate-200 flex items-center justify-center transition-all cursor-pointer active:scale-95"
            title="Acercar (Zoom +)"
          >
            <ZoomIn size={18} />
          </button>
          <button
            onClick={() => setZoom(prev => Math.max(0.5, Math.round((prev - 0.1) * 10) / 10))}
            className="w-11 h-11 bg-white hover:bg-slate-50 text-slate-600 rounded-xl shadow-lg border border-slate-200 flex items-center justify-center transition-all cursor-pointer active:scale-95"
            title="Alejar (Zoom -)"
          >
            <ZoomOut size={18} />
          </button>
          <button
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            className="w-11 h-11 bg-white hover:bg-slate-50 text-slate-600 rounded-xl shadow-lg border border-slate-200 flex items-center justify-center transition-all cursor-pointer active:scale-95"
            title="Restablecer Vista"
          >
            <Maximize2 size={18} />
          </button>
          <button
            onClick={triggerAutoLayout}
            className="w-11 h-11 bg-amber-500 hover:bg-amber-600 text-white rounded-xl shadow-lg flex items-center justify-center transition-all cursor-pointer active:scale-95 font-bold"
            title="Autoorganizar Párrafos (Layout de Flujo)"
          >
            <RefreshCw size={18} className="animate-hover" />
          </button>
        </div>

        {/* Dynamic Zoom Level Badge */}
        <div className="absolute left-6 bottom-6 bg-slate-900/80 backdrop-blur-md text-white px-3 py-1.5 rounded-xl text-[10px] font-bold shadow-lg flex items-center gap-2 border border-slate-800">
          <span className="uppercase tracking-wide text-slate-400">Escala:</span>
          <span>{Math.round(zoom * 100)}%</span>
        </div>
      </div>
    </div>
  );
};
