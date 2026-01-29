
import { EpubContent, AppConfig, ThemeType } from '../types';

const SIDEBAR_STYLES = `
tw-sidebar {
  background-color: rgba(44, 27, 14, 0.9) !important;
  display: flex !important;
  flex-direction: row !important;
  justify-content: center !important;
  align-items: center !important;
  padding: 5px 0 !important;
  width: 100% !important;
  position: fixed !important;
  top: 0 !important;
  left: 0 !important;
  z-index: 10000 !important;
  box-shadow: 0 4px 15px rgba(0,0,0,0.3);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid #6d4423;
}
tw-sidebar br { display: none !important; }
tw-sidebar tw-icon { display: none !important; }
.menu-btn {
  display: inline-flex !important;
  margin: 0 10px !important;
  padding: 6px 12px !important;
  background-color: #FFF9E8 !important;
  border: 1px solid #6d4423 !important;
  border-radius: 6px !important;
  cursor: pointer;
  font-size: 1.1em;
  color: #2c1b0e !important;
  transition: all 0.2s;
}
.menu-btn:hover { background-color: #f0d756 !important; transform: translateY(-1px); }
.menu-items { display: flex; flex-direction: row; align-items: center; }
tw-story { padding-top: 48px !important; width: 100% !important; max-width: none !important; margin: 0 !important; min-height: 100vh; }

/* Estilo para las notas interactiva */
.nota-ref {
    color: #d4a017;
    font-size: 0.85em;
    vertical-align: super;
    cursor: pointer;
    text-decoration: underline;
    font-weight: bold;
    padding: 0 3px;
    background: rgba(212, 160, 23, 0.1);
    border-radius: 4px;
    display: inline-block;
}
.nota-ref:hover {
    background: rgba(212, 160, 23, 0.3);
    color: #2c1b0e;
}

/* Modal para mostrar notas */
.modal-nota {
    display: none;
    position: fixed;
    z-index: 99999;
    left: 0;
    top: 0;
    width: 100%;
    height: 100%;
    background-color: rgba(0,0,0,0.8);
    backdrop-filter: blur(4px);
}

.modal-contenido {
    background-color: #FFF9E8;
    margin: 15% auto;
    padding: 40px;
    border: 3px solid #6d4423;
    width: 90%;
    max-width: 600px;
    border-radius: 16px;
    box-shadow: 0 20px 50px rgba(0,0,0,0.8);
    position: relative;
    font-family: 'Trirong', serif;
    color: #2c1b0e;
    line-height: 1.7;
    font-size: 1.1em;
}

.cerrar-modal {
    position: absolute;
    top: 15px;
    right: 20px;
    color: #6d4423;
    font-size: 32px;
    font-weight: bold;
    cursor: pointer;
    line-height: 1;
}

.cerrar-modal:hover { color: #d4a017; }
`;

const THEMES: Record<ThemeType, string> = {
  noir: `html, body { background-color: #000 !important; } body { color: #eee; } tw-passage { padding: 5% 10%; max-width: 800px; } tw-link { color: #5cacee; }`,
  parchment: `html, body { background-color: #2c1b0e !important; } body { color: #2c1e16; } tw-passage { background-color: #FFF9E8 !important; padding: 60px 80px; max-width: 1000px; margin: 72px auto; border: 1px solid #4a3728 !important; box-shadow: 0 25px 50px rgba(0,0,0,0.6); } tw-link { color: #6d4423; font-weight: bold; }`,
  terminal: `html, body { background-color: #0d0d0d !important; } body { color: #00ff41; font-family: monospace; } tw-link { color: #00ff41; border: 1px solid #00ff41; }`,
  modern: `html, body { background-color: #f8fafc !important; } body { color: #0f172a; } tw-passage { padding: 60px; max-width: 800px; }`,
  custom: ''
};

function escapeForTwine(text: string) {
  // Solo escapamos caracteres básicos de texto, pero permitiremos que nuestras etiquetas inyectadas pasen
  return text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

export function generateTwineHtml(data: EpubContent, config: AppConfig, startPassageName?: string): string {
  const { title, passages, storyId, footnotes } = data;
  const { theme, customCss, imageMappings, features } = config;
  
  const activePassages = passages.filter(p => !p.omitted);
  
  let startPid = activePassages.length > 0 ? activePassages[0].id : 0;
  if (startPassageName) {
      const target = activePassages.find(p => p.name === startPassageName);
      if (target) startPid = target.id;
  }

  const passageElements = activePassages.map((p, index) => {
    let content = escapeForTwine(p.content);
    
    // Procesar imágenes
    Object.entries(imageMappings).forEach(([internalFilename, relativeUrl]) => {
      const marker = `[IMAGE:${internalFilename}]`;
      if (content.includes(marker)) {
          const imgTag = relativeUrl ? `<img src="${relativeUrl}" alt="${internalFilename}">` : `<div class="multimedia-placeholder">📸 Recurso pendiente: ${internalFilename}</div>`;
          content = content.split(marker).join(imgTag);
      }
    });

    // Procesar Notas interactiva: {{Nota X}} o {{NotaX}} -> span con onclick
    // Lo hacemos después del escape para que los < > funcionen como HTML real
    content = content.replace(/\{\{Nota\s*(\d+)\}\}/gi, (match, num) => {
        return `<span class="nota-ref" onclick="Engine.mostrarNota(${num})">${num}</span>`;
    });

    const x = (index % 5) * 240 + 100;
    const y = Math.floor(index / 5) * 240 + 100;
    // Twine espera el contenido del pasaje "raw" o con HTML
    return `<tw-passagedata pid="${p.id}" name="${p.name.replace(/"/g, '&quot;')}" tags="${p.tags.join(' ')}" x="${x}" y="${y}">${content}</tw-passagedata>`;
  }).join('\n');

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>${title}</title>
<link href="https://fonts.googleapis.com/css2?family=Trirong:wght@400;700&display=swap" rel="stylesheet">
<style>
html, body { margin: 0; padding: 0; min-height: 100%; width: 100%; }
tw-story { display: block; position: relative; }
tw-passage { display: block !important; opacity: 1 !important; visibility: visible !important; }
.multimedia-placeholder { border: 2px dashed #ccc; padding: 20px; text-align: center; color: #999; margin: 10px 0; border-radius: 8px; }
.oculto { display: none !important; }
${THEMES[theme] || THEMES.parchment}
${SIDEBAR_STYLES}
${customCss}
</style>
</head>
<body>
<tw-story>
  ${features.useMenu ? `
  <tw-sidebar id="main-sidebar">
    <div class="menu-btn toggle-btn" onclick="Engine.toggleMenu()" title="Menú">📒</div>
    <div class="menu-items" id="menu-items" style="display: none">
      <div class="menu-btn" onclick="Engine.save()" title="Guardar">💾</div>
      <div class="menu-btn" onclick="Engine.load()" title="Cargar">📁</div>
      <div class="menu-btn" onclick="location.reload()" title="Reiniciar">🔄</div>
    </div>
  </tw-sidebar>` : ''}
  <div id="passage-container"></div>
</tw-story>

<!-- Modal de Notas -->
<div id="modal-notas" class="modal-nota" onclick="Engine.cerrarNota(event)">
    <div class="modal-contenido" onclick="event.stopPropagation()">
        <span class="cerrar-modal" onclick="Engine.cerrarNota()">&times;</span>
        <div id="contenido-nota"></div>
    </div>
</div>

<tw-storydata name="${title}" startnode="${startPid}" ifid="${storyId}" format="Harlowe" format-version="3.3.9" creator="ePub2Twine">
${passageElements}
</tw-storydata>

<script>
const Engine = {
    history: [],
    saveId: 'epub2twine_save_${storyId}',
    notas: ${JSON.stringify(footnotes)},

    init() {
        const data = document.querySelector('tw-storydata');
        const startPid = data.getAttribute('startnode');
        const startPassage = data.querySelector('tw-passagedata[pid="' + startPid + '"]');
        if (startPassage) {
            this.goTo(startPassage.getAttribute('name'));
        }
    },

    toggleMenu() {
        const items = document.getElementById('menu-items');
        items.style.display = items.style.display === 'none' ? 'flex' : 'none';
    },

    mostrarNota(numero) {
        const modal = document.getElementById('modal-notas');
        const contenido = document.getElementById('contenido-nota');
        const textoNota = this.notas[numero] || "Nota no encontrada.";
        contenido.innerHTML = '<strong>Nota ' + numero + ':</strong><br><br>' + textoNota;
        modal.style.display = 'block';
    },

    cerrarNota(event) {
        document.getElementById('modal-notas').style.display = 'none';
    },

    goTo(name, ignoreHistory = false) {
        const data = document.querySelector('tw-storydata');
        const passage = Array.from(data.querySelectorAll('tw-passagedata')).find(p => p.getAttribute('name') === name);
        if (!passage) return;

        if (!ignoreHistory) {
            this.history.push(name);
        }

        let raw = passage.innerHTML; // Usamos innerHTML para capturar los tags de notas inyectados
        
        // Renderizar enlaces de Twine [[Texto|Pasaje]]
        raw = raw.replace(/\\[\\[(.*?)\\]\\]/g, (m, inner) => {
            let [text, target] = inner.includes('|') ? inner.split('|') : [inner, inner];
            const cleanTarget = target.trim().replace(/'/g, "\\\\'");
            return '<tw-link onclick="Engine.goTo(\\'' + cleanTarget + '\\')">' + text.trim() + '</tw-link>';
        });

        const container = document.getElementById('passage-container');
        container.innerHTML = '<tw-passage>' + raw + '</tw-passage>';
        window.scrollTo(0,0);
    },

    save() {
        const saveData = {
            history: this.history,
            current: this.history[this.history.length - 1]
        };
        localStorage.setItem(this.saveId, JSON.stringify(saveData));
        alert("¡Partida guardada!");
    },

    load() {
        const saved = localStorage.getItem(this.saveId);
        if (saved) {
            const data = JSON.parse(saved);
            this.history = data.history;
            this.goTo(data.current, true);
            alert("¡Partida cargada!");
        } else {
            alert("No hay guardados.");
        }
    }
};
window.onload = () => Engine.init();
</script>
</body>
</html>`;
}
