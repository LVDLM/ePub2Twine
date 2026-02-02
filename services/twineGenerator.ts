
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
  box-shadow: 0 2px 4px rgba(0,0,0,0.2);
}
.menu-btn:hover { background-color: #f0d756 !important; transform: translateY(-1px); }
.menu-items { display: flex; flex-direction: row; align-items: center; transition: opacity 0.3s; }

.nota-modal {
  display: none;
  position: fixed;
  z-index: 20000;
  left: 0; top: 0; width: 100%; height: 100%;
  background-color: rgba(0,0,0,0.7);
  backdrop-filter: blur(4px);
  justify-content: center;
  align-items: center;
}
.nota-content {
  background-color: #FFF9E8;
  padding: 30px;
  border: 2px solid #6d4423;
  max-width: 500px;
  width: 80%;
  border-radius: 12px;
  position: relative;
  box-shadow: 0 10px 30px rgba(0,0,0,0.5);
  color: #2c1e16;
  font-family: 'Trirong', serif;
  text-align: left;
}
.nota-close {
  position: absolute;
  top: 10px; right: 15px;
  font-size: 24px;
  cursor: pointer;
  font-weight: bold;
  color: #6d4423;
}
.nota-ref {
  color: #d4a017;
  font-size: 0.8em;
  vertical-align: super;
  cursor: pointer;
  font-weight: bold;
  padding: 0 2px;
}

/* Forzar cursor de mano en todos los elementos interactivos */
tw-link, .nota-ref, .menu-btn, .nota-close {
  cursor: pointer !important;
}
`;

const THEMES: Record<ThemeType, string> = {
  noir: `
    html, body { background-color: #000 !important; height: 100%; }
    body { color: #eee; font-family: 'Trirong', 'Georgia', serif; }
    tw-passage { padding: 5% 10%; max-width: 800px; font-size: 1.2rem; line-height: 1.6; }
    tw-link { color: #5cacee; cursor: pointer; text-decoration: none !important; }
    tw-link:hover { text-decoration: underline !important; color: #7cbff2; }
    tw-story { background-color: #000; min-height: 100vh; }
  `,
  parchment: `
    html, body { background-color: #2c1b0e !important; height: 100%; margin: 0; padding: 0; }
    body { color: #2c1e16; font-family: 'Trirong', serif; }
    tw-story { 
      background-color: #2c1b0e; 
      background-image: 
        repeating-linear-gradient(90deg, transparent, transparent 50px, rgba(0,0,0,0.1) 50px, rgba(0,0,0,0.1) 100px),
        linear-gradient(to bottom, #3d2b1f, #1a0f0a);
      background-attachment: fixed;
      min-height: 100vh; 
      width: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    tw-passage { 
      background-color: #FFF9E8 !important; 
      padding: 60px 80px; 
      max-width: 1000px; 
      width: 90%; 
      margin: 72px auto 40px auto; 
      line-height: 1.7; 
      border: 1px solid #4a3728 !important;
      box-shadow: 
        5px 5px 0px rgba(0,0,0,0.15),
        0 25px 50px -12px rgba(0, 0, 0, 0.6) !important;
      box-sizing: border-box;
      position: relative;
    }
    tw-link { color: #6d4423; font-weight: bold; text-decoration: none !important; cursor: pointer; }
    tw-link:hover { color: #d4a017; text-decoration: underline !important; }
  `,
  terminal: `
    html, body { background-color: #0d0d0d !important; height: 100%; }
    body { color: #00ff41; font-family: 'Courier New', monospace; }
    tw-story { background-color: #0d0d0d; min-height: 100vh; }
    tw-passage { padding: 50px; max-width: 900px; }
    tw-link { color: #00ff41; border: 1px solid #00ff41; padding: 4px 8px; text-decoration: none !important; cursor: pointer; }
    tw-link:hover { background-color: rgba(0, 255, 65, 0.2); text-decoration: none !important; }
  `,
  modern: `
    html, body { background-color: #f8fafc !important; height: 100%; }
    body { color: #0f172a; font-family: 'Inter', sans-serif; }
    tw-story { background-color: #f8fafc; min-height: 100vh; }
    tw-passage { padding: 60px; font-size: 1.1rem; max-width: 800px; }
    tw-link { color: #2563eb; text-decoration: none !important; cursor: pointer; }
    tw-link:hover { text-decoration: underline !important; color: #1d4ed8; }
  `,
  custom: ''
};

function escapeForTwine(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export function generateTwineHtml(data: EpubContent, config: AppConfig, startPassageName?: string): string {
  const { title, passages, footnotes } = data;
  const { theme, customCss, imageMappings, features } = config;
  const ifid = crypto.randomUUID();
  const activePassages = passages.filter(p => !p.omitted);
  const startNode = activePassages.length > 0 ? activePassages[0].id : 0;

  const passageElements = activePassages.map((p, index) => {
    let content = p.content;
    Object.entries(imageMappings).forEach(([internalFilename, relativeUrl]) => {
      const marker = `[IMAGE:${internalFilename}]`;
      const replacement = relativeUrl 
        ? `<img src="${relativeUrl}" alt="${internalFilename}">`
        : `<div class="multimedia-placeholder">📸 Recurso pendiente: ${internalFilename}</div>`;
      content = content.split(marker).join(replacement);
    });

    const spacing = 240;
    const x = (index % 5) * spacing + 100;
    const y = Math.floor(index / 5) * spacing + 100;

    return `<tw-passagedata pid="${p.id}" name="${p.name.replace(/"/g, '&quot;')}" tags="${p.tags.join(' ')}" x="${x}" y="${y}">${escapeForTwine(content)}</tw-passagedata>`;
  }).join('\n');

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Trirong:wght@400;700&family=Inter:wght@400;700&display=swap" rel="stylesheet">
<style>
html, body { margin: 0; padding: 0; min-height: 100%; width: 100%; }
tw-story { display: block; position: relative; box-sizing: border-box; }
tw-passage { display: block !important; opacity: 1 !important; visibility: visible !important; box-sizing: border-box; }
.multimedia-placeholder { border: 2px dashed #ccc; padding: 20px; text-align: center; color: #999; margin: 10px 0; border-radius: 8px; font-size: 0.9em; }
${THEMES[theme] || THEMES.parchment}
${SIDEBAR_STYLES}
${customCss}
</style>
</head>
<body>
<tw-story>
  ${features.useMenu ? `
  <tw-sidebar id="main-sidebar">
    <div class="menu-btn toggle-btn" onclick="Engine.toggleMenu()" title="Abrir menú">📒</div>
    <div class="menu-items" id="menu-items" style="display: none">
      <div class="menu-btn" onclick="Engine.save()" title="Guardar partida">💾</div>
      <div class="menu-btn" onclick="Engine.load()" title="Cargar partida">📁</div>
      <div class="menu-btn" onclick="location.reload()" title="Reiniciar aventura">🔄</div>
    </div>
  </tw-sidebar>` : ''}
  <div id="passage-container"></div>
</tw-story>

<div id="modal-nota" class="nota-modal" onclick="Engine.closeNote()">
  <div class="nota-content" onclick="event.stopPropagation()">
    <span class="nota-close" onclick="Engine.closeNote()">&times;</span>
    <div id="nota-body"></div>
  </div>
</div>

<tw-storydata name="${title}" startnode="${startNode}" ifid="${ifid}" format="Harlowe" format-version="3.3.9" style="display:none" ${startPassageName ? `data-start-passage="${startPassageName}"` : ''}>
${passageElements}
</tw-storydata>

<script>
const Engine = {
    history: [],
    footnotes: ${JSON.stringify(footnotes)},

    init() {
        const data = document.querySelector('tw-storydata');
        const startPassageOverride = data.getAttribute('data-start-passage');
        
        if (startPassageOverride) {
            this.goTo(startPassageOverride);
        } else {
            const startPid = data.getAttribute('startnode');
            const startPassage = data.querySelector('tw-passagedata[pid="' + startPid + '"]');
            if (startPassage) this.goTo(startPassage.getAttribute('name'));
        }
    },

    toggleMenu() {
        const items = document.getElementById('menu-items');
        items.style.display = items.style.display === 'none' ? 'flex' : 'none';
    },

    showNote(id) {
        const text = this.footnotes[id] || "Nota no encontrada.";
        document.getElementById('nota-body').innerHTML = text;
        document.getElementById('modal-nota').style.display = 'flex';
    },

    closeNote() {
        document.getElementById('modal-nota').style.display = 'none';
    },

    goTo(name) {
        const data = document.querySelector('tw-storydata');
        const passages = Array.from(data.querySelectorAll('tw-passagedata'));
        const passage = passages.find(p => p.getAttribute('name') === name);
        if (!passage) return;

        this.history.push(name);
        let raw = passage.textContent;

        raw = raw.replace(/\\[\\[(.*?)\\]\\]/g, (m, inner) => {
            let text, target;
            if (inner.indexOf('|') !== -1) [text, target] = inner.split('|');
            else if (inner.indexOf('->') !== -1) [text, target] = inner.split('->');
            else { text = inner; target = inner; }
            return '<tw-link onclick="Engine.goTo(\\'' + target.trim().replace(/'/g, "\\\\'") + '\\')">' + text.trim() + '</tw-link>';
        });

        raw = raw.replace(/\\{\\{Nota(\\d+)\\}\\}/gi, (match, id) => {
            return '<span class="nota-ref" onclick="Engine.showNote(' + id + ')">' + id + '</span>';
        });

        const container = document.getElementById('passage-container');
        container.innerHTML = '<tw-passage>' + raw.replace(/\\n/g, '<br>') + '</tw-passage>';
        window.scrollTo(0,0);
    },

    save() {
        localStorage.setItem('epub2twine_save_${ifid}', JSON.stringify({ current: this.history[this.history.length-1] }));
        alert("Guardado.");
    },

    load() {
        const saved = JSON.parse(localStorage.getItem('epub2twine_save_${ifid}'));
        if (saved) this.goTo(saved.current);
    }
};
window.onload = () => Engine.init();
</script>
</body>
</html>`;
}
