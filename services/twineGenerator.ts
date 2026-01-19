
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
tw-story { padding-top: 48px !important; width: 100% !important; max-width: none !important; margin: 0 !important; min-height: 100vh; }
`;

const THEMES: Record<ThemeType, string> = {
  noir: `
    html, body { background-color: #000 !important; height: 100%; }
    body { color: #eee; font-family: 'Trirong', 'Georgia', serif; }
    tw-passage { padding: 5% 10%; max-width: 800px; font-size: 1.2rem; line-height: 1.6; }
    tw-link { color: #5cacee; cursor: pointer; text-decoration: none !important; }
    tw-link:hover { text-decoration: none !important; }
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
      max-width: 750px; 
      width: 85%;
      margin: 72px auto 40px auto; 
      line-height: 1.7; 
      border: 1px solid #4a3728 !important;
      box-shadow: 
        5px 5px 0px rgba(0,0,0,0.15),
        0 25px 50px -12px rgba(0, 0, 0, 0.6) !important;
      box-sizing: border-box;
      position: relative;
    }
    tw-passage::after {
        content: "";
        position: absolute;
        top: 0; left: 0; right: 0; bottom: 0;
        pointer-events: none;
        box-shadow: inset 0 0 100px rgba(109, 68, 35, 0.05);
    }
    tw-link { color: #6d4423; font-weight: bold; text-decoration: none !important; }
    tw-link:hover { color: #d4a017; text-decoration: none !important; }
  `,
  terminal: `
    html, body { background-color: #0d0d0d !important; height: 100%; }
    body { color: #00ff41; font-family: 'Courier New', monospace; }
    tw-story { background-color: #0d0d0d; min-height: 100vh; }
    tw-passage { padding: 50px; max-width: 900px; }
    tw-link { color: #00ff41; border: 1px solid #00ff41; padding: 4px 8px; text-decoration: none !important; }
    tw-link:hover { background-color: rgba(0, 255, 65, 0.1); text-decoration: none !important; }
  `,
  modern: `
    html, body { background-color: #f8fafc !important; height: 100%; }
    body { color: #0f172a; font-family: 'Inter', sans-serif; }
    tw-story { background-color: #f8fafc; min-height: 100vh; }
    tw-passage { padding: 60px; font-size: 1.1rem; max-width: 800px; }
    tw-link { color: #2563eb; text-decoration: none !important; }
    tw-link:hover { text-decoration: none !important; }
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

export function generateTwineHtml(data: EpubContent, config: AppConfig): string {
  const { title, passages } = data;
  const { theme, customCss, imageMappings, features, audioTracks } = config;
  const ifid = crypto.randomUUID();
  const activePassages = passages.filter(p => !p.omitted);
  const startNode = activePassages.length > 0 ? activePassages[0].id : 0;

  // Generar elementos de pasaje con coordenadas de rejilla para el editor
  const passageElements = activePassages.map((p, index) => {
    let content = p.content;
    Object.entries(imageMappings).forEach(([internalFilename, relativeUrl]) => {
      const marker = `[IMAGE:${internalFilename}]`;
      const replacement = relativeUrl 
        ? `<img src="${relativeUrl}" alt="${internalFilename}">`
        : `<div class="multimedia-placeholder">📸 Recurso pendiente: ${internalFilename}</div>`;
      content = content.split(marker).join(replacement);
    });

    // Calcular posición en rejilla (filas de 5 elementos)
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
<link rel="icon" type="image/x-icon" href="../images/favicon.ico">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Trirong:wght@400;700&family=Inter:wght@400;700&display=swap" rel="stylesheet">
<style>
html, body { margin: 0; padding: 0; min-height: 100%; width: 100%; }
tw-story { display: block; position: relative; box-sizing: border-box; }
tw-passage { display: block !important; opacity: 1 !important; visibility: visible !important; box-sizing: border-box; }
.multimedia-placeholder { border: 2px dashed #ccc; padding: 20px; text-align: center; color: #999; margin: 10px 0; border-radius: 8px; font-size: 0.9em; }
.oculto { display: none !important; }

/* Inyección de Temas y CSS Personalizado */
${THEMES[theme] || THEMES.parchment}
${features.useMenu ? SIDEBAR_STYLES : ''}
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
      ${features.useAudio ? `<div class="menu-btn" id="mute-btn" onclick="Engine.toggleMute()" title="Control de Sonido">🔊</div>` : ''}
      <div class="menu-btn" onclick="window.location.href='https://elige.lavozdelosmuertos.es/'" title="Volver a la Biblioteca">📚</div>
    </div>
  </tw-sidebar>` : ''}
  <div id="passage-container"></div>
</tw-story>

<tw-storydata name="${title}" startnode="${startNode}" ifid="${ifid}" format="Harlowe" format-version="3.3.9" options="" creator="ePub2Twine" creator-version="1.0.0" style="display:none">
${passageElements}
</tw-storydata>

<script>
const Engine = {
    tracks: ${JSON.stringify(audioTracks.reduce((acc, t) => ({ ...acc, [t.name]: t.url }), {}))},
    activeAudios: {},
    isMuted: false,
    history: [],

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
        const btn = document.querySelector('.toggle-btn');
        if (items.style.display === 'none') {
            items.style.display = 'flex';
            btn.textContent = '📖';
            btn.setAttribute('title', 'Cerrar menú');
        } else {
            items.style.display = 'none';
            btn.textContent = '📒';
            btn.setAttribute('title', 'Abrir menú');
        }
    },

    goTo(name) {
        const data = document.querySelector('tw-storydata');
        const passages = Array.from(data.querySelectorAll('tw-passagedata'));
        const passage = passages.find(p => p.getAttribute('name') === name);
        if (!passage) return;

        this.history.push(name);
        let raw = passage.textContent;

        // Formateo básico de Harlowe
        raw = raw.replace(/''(.*?)''/g, '<strong>$1</strong>');
        raw = raw.replace(/\\/\\/(.*?)\\/\\//g, '<em>$1</em>');
        
        // Procesamiento de enlaces con soporte para |, -> y enlaces directos
        raw = raw.replace(/\\[\\[(.*?)\\]\\]/g, (m, inner) => {
            let text, target;
            if (inner.indexOf('|') !== -1) {
                [text, target] = inner.split('|');
            } else if (inner.indexOf('->') !== -1) {
                [text, target] = inner.split('->');
            } else if (inner.indexOf('-&gt;') !== -1) {
                [text, target] = inner.split('-&gt;');
            } else {
                text = inner;
                target = inner;
            }
            const cleanTarget = target.trim().replace(/'/g, "\\\\'");
            return '<tw-link onclick="Engine.goTo(\\'' + cleanTarget + '\\')">' + text.trim() + '</tw-link>';
        });

        if (!/<(p|div|h\\d|ul|ol|li|hr|blockquote)/i.test(raw)) {
            raw = raw.replace(/\\n/g, '<br>');
        }

        const container = document.getElementById('passage-container');
        container.innerHTML = '<tw-passage>' + raw + '</tw-passage>';
        window.scrollTo(0,0);
        
        const audioMatch = raw.match(/\\(track:\\s*["'](.*?)["']\\)/);
        if (audioMatch && audioMatch[2]) {
            this.playAudio(audioMatch[2]);
        }
    },

    playAudio(name) {
        if (!this.tracks[name] || this.activeAudios[name]) return;
        const audio = new Audio(this.tracks[name]);
        audio.loop = true;
        audio.muted = this.isMuted;
        audio.play().catch(e => console.log("Audio play blocked by browser policy"));
        this.activeAudios[name] = audio;
    },

    toggleMute() {
        this.isMuted = !this.isMuted;
        Object.values(this.activeAudios).forEach(a => a.muted = this.isMuted);
        const btn = document.getElementById('mute-btn');
        if (btn) btn.textContent = this.isMuted ? '🔇' : '🔊';
    },

    save() {
        localStorage.setItem('epub2twine_save_${ifid}', JSON.stringify({
            history: this.history,
            current: this.history[this.history.length - 1]
        }));
        alert("Partida guardada correctamente.");
    },

    load() {
        const saved = localStorage.getItem('epub2twine_save_${ifid}');
        if (saved) {
            const data = JSON.parse(saved);
            this.history = data.history;
            this.goTo(data.current);
        } else {
            alert("No se encontró ninguna partida guardada.");
        }
    }
};

window.onload = () => Engine.init();
</script>
</body>
</html>`;
}
