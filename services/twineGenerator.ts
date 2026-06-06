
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
}
.nota-close {
  position: absolute;
  top: 10px; right: 15px;
  font-size: 24px;
  cursor: pointer;
  color: #6d4423;
}
.nota-ref {
  color: #d4a017;
  font-size: 0.8em;
  vertical-align: super;
  cursor: pointer;
  font-weight: bold;
}

tw-link, .nota-ref, .menu-btn, .nota-close {
  cursor: pointer !important;
}

/* Normalización de párrafos e imágenes */
tw-passage {
    display: block !important;
    white-space: pre-wrap; /* Mantiene saltos de línea del editor */
}
tw-passage p {
    margin: 0 0 1.25em 0;
}
tw-passage p:last-child {
    margin-bottom: 0;
}
tw-passage img {
    max-width: 100%;
    height: auto;
    display: block;
    margin: 1.5em auto;
    border-radius: 4px;
}
tw-story { padding-top: 48px !important; width: 100% !important; max-width: none !important; margin: 0 !important; min-height: 100vh; }
.oculto { display: none !important; }
`;

const THEMES: Record<ThemeType, string> = {
  noir: `
    html, body { background-color: #000 !important; height: 100%; }
    body { color: #eee; font-family: 'Trirong', serif; }
    tw-passage { padding: 5% 10%; max-width: 800px; font-size: 1.2rem; line-height: 1.6; }
    tw-link { color: #5cacee; font-weight: bold; }
  `,
  parchment: `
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

    html, body { 
        background-color: var(--wood-bg) !important; 
        height: 100%; 
        margin: 0; 
        padding: 0; 
        min-height: 100%; 
        width: 100%; 
    }

    body { 
        color: var(--text-color); 
        font-family: 'Trirong', serif; 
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
        padding-top: 48px !important; 
        width: 100% !important; 
        max-width: none !important; 
        margin: 0 !important;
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
        box-sizing: border-box;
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

    tw-passage::after {
        content: "";
        position: absolute;
        top: 0; left: 0; right: 0; bottom: 0;
        pointer-events: none;
        box-shadow: inset 0 0 100px rgba(109, 68, 35, 0.05);
    }

    /* ========== ENLACES GENERALES ========== */
    tw-link {
        display: inline;
        padding: 0;
        margin: 0;
        background-color: transparent;
        color: var(--primary-color);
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
  `,
  terminal: `
    html, body { background-color: #0d0d0d !important; }
    body { color: #00ff41; font-family: 'Courier New', monospace; }
    tw-passage { padding: 50px; line-height: 1.4; }
    tw-link { color: #00ff41; border: 1px solid #00ff41; padding: 2px 5px; }
  `,
  modern: `
    html, body { background-color: #f8fafc !important; }
    body { color: #0f172a; font-family: 'Inter', sans-serif; }
    tw-passage { padding: 60px; max-width: 800px; line-height: 1.7; }
    tw-link { color: #2563eb; }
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
<link href="data:image/x-icon;base64,AAABAAEAEBAAAAEAIABoBAAAFgAAACgAAAAQAAAAIAAAAAEAIAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOx0t/0YgPP9EHzH/TSgwCAAAAABEHiUIVDI3/04xM/9TJy3/TisxCAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEiFtf9Nk/H/OHG3/00oMP9LIy4YVj43/7atlP/p4cX/jnle/1IyM/9MKC8YAAAAAAAAAAAAAAAAAAAAAAAAAACbrbH/kKXl/0uK3f9NJFL/Vzo3/7mqhv/iv57/z4la/97MrP+IeGH/XkM+/3VPTCgAAAAAAAAAAAAAAAAAAAAAdXB0x3R9hP+LgdL/cUu7/4FrdP/TrYn/omlr/3l/nP+/hWb/28Kj/6yZf/95WlH/q6OaOAAAAAAAAAAAAAAAAAAAAABcPT35nped/56N1f9sYcn/h22S/0OOy/+Httn/j2h2/9uIRf/dwJ//nZN9/5ySiv8AAAAAAAAAAAAAAAAAAAAAaUdH8qKZeP+Hio3/gLb3/2yg5/9ppcP/aWl5/9F1Df/hizr/5J9p/9bFpf+CcFr/AAAAAAAAAAAAAAAAAAAAAFIuNP+gqaX/d6XB/5S/0/+yu+D/vLae/6CBX//HcRD/6LeQ/+Smd//jrXX/pJly/wAAAAAAAAAAAAAAAAAAAABGRGD/ibPP/3OvzP+NjGn/z9LP/+vu2f/Nx6L/tZJr/9Wuj//mqnz/2okq/6WdeP8AAAAAAAAAAAAAAAAAAAAASUZh/5ituf+Lim//xLMk/7m3nv/X39v/6OzX/9XNo/+yimL/w3AO/9uLLP+lnXv/AAAAAAAAAAAAAAAAAAAAAFUzOv+2rKX/yqsw/+PipP/BuGX/rqyc/+z18P/n69b/x7+W/594VP+8djD/n5J0/wAAAAAAAAAAAAAAAAAAAABTMTf/0Mi9/9etNv/m2KL/2MlO/7u3T/+9vK3/5/Ht/+Llzv/FvJL/noJf/4JnWP8AAAAAAAAAAAAAAAAAAAAAWj9A/62po//RwKb/39Cz/+W5cP/VsCX/up9G/6mloP/s+PP/4+fR/8rDl/+ejHD/YDw+twAAAAAAAAAAAAAAAF1ERDhsWln/gHFt/5mPiv/Mw7n/5c+p/9ioW/+kj2//v8bH/+n39P/j6dX/0cma/5aGaP9POjrHAAAAAAAAAAAAAAAAWDg6KFk/QCh8c3QoXlZW/7/Au//i37//a0g9/2VXV//Dx8j/7vv4/+Pp1f+to33/Rx8l/wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADMOFRhcSk3/X1BJ/1gpLRhOLy4YVEFD/6amp//q+/r/zdG3/0AZHf8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAASyswCD4PHAgAAAAAAAAAAD0SGQiFbmlmSDU5/0YsLf8/Dhr/jj8AAIQfAACADwAAgAcAAMADAADAAwAAwAMAAMADAADAAwAAwAMAAMADAADAAQAA4AAAAPwAAAD+YAAA//gAAA==" rel="icon" type="image/x-icon">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Trirong:wght@400;700&display=swap" rel="stylesheet">
<style>
html, body { margin: 0; padding: 0; min-height: 100%; width: 100%; }
tw-story { display: block; position: relative; box-sizing: border-box; }
tw-passage { display: block !important; opacity: 1 !important; visibility: visible !important; box-sizing: border-box; }
.multimedia-placeholder { border: 2px dashed #ccc; padding: 20px; text-align: center; color: #999; margin: 10px 0; border-radius: 8px; font-size: 0.9em; }
.oculto { display: none !important; }
${SIDEBAR_STYLES}
${THEMES[theme] || THEMES.parchment}
${customCss}
</style>
</head>
<body>
<tw-story>
  ${features.useMenu ? `
  <tw-sidebar id="main-sidebar">
    <div class="menu-btn" onclick="Engine.toggleMenu()" title="Menú">📒</div>
    <div id="menu-items" style="display: none">
      <div class="menu-btn" onclick="Engine.save()" title="Guardar">💾</div>
      <div class="menu-btn" onclick="Engine.load()" title="Cargar">📁</div>
      <div class="menu-btn" onclick="location.reload()" title="Reiniciar">🔄</div>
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
        if (startPassageOverride) this.goTo(startPassageOverride);
        else {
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

        // Enlaces de Twine
        raw = raw.replace(/\\[\\[(.*?)\\]\\]/g, (m, inner) => {
            let text, target;
            if (inner.indexOf('|') !== -1) [text, target] = inner.split('|');
            else if (inner.indexOf('->') !== -1) [text, target] = inner.split('->');
            else { text = inner; target = inner; }
            return '<tw-link onclick="Engine.goTo(\\'' + target.trim().replace(/'/g, "\\\\'") + '\\')">' + text.trim() + '</tw-link>';
        });

        // Notas al pie
        raw = raw.replace(/\\{\\{Nota(\\d+)\\}\\}/gi, (match, id) => {
            return '<span class="nota-ref" onclick="Engine.showNote(' + id + ')">' + id + '</span>';
        });

        const container = document.getElementById('passage-container');
        
        // Convertir saltos de línea a <br/> solo si no hay etiquetas HTML de bloque
        if (!/<(p|div|h\\d|ul|ol|li|hr|blockquote)/i.test(raw)) {
            raw = raw.replace(/\\n/g, '<br/>');
        }
        const processedHtml = raw;

        container.innerHTML = '<tw-passage>' + processedHtml + '</tw-passage>';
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
