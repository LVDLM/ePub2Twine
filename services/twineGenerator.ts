
import { EpubContent, AppConfig, ThemeType } from '../types';

const SIDEBAR_STYLES = `
tw-sidebar {
  background-color: #fc9644 !important;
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
  box-shadow: 0 2px 10px rgba(0,0,0,0.1);
  transition: all 0.3s ease;
}
tw-sidebar br { display: none !important; }
tw-sidebar tw-icon { display: none !important; }
.menu-btn {
  display: inline-flex !important;
  margin: 0 10px !important;
  padding: 6px 12px !important;
  background-color: rgba(255,255,255,0.2) !important;
  border: 1px solid rgba(255,255,255,0.4) !important;
  border-radius: 6px !important;
  cursor: pointer;
  font-size: 1.1em;
  color: white !important;
  transition: all 0.2s;
}
.menu-btn:hover { background-color: rgba(255,255,255,0.4) !important; transform: translateY(-1px); }
.menu-items { display: flex; flex-direction: row; align-items: center; transition: opacity 0.3s; }
tw-story { padding-top: 80px !important; width: 100% !important; max-width: none !important; margin: 0 !important; }
`;

const THEMES: Record<ThemeType, string> = {
  noir: `
    body { background-color: #000; color: #eee; font-family: 'Trirong', 'Georgia', serif; }
    tw-story { display: flex; justify-content: center; }
    tw-passage { padding: 5% 10%; max-width: 800px; font-size: 1.2rem; line-height: 1.6; }
    tw-link { color: #5cacee; border-bottom: 1px solid #5cacee; cursor: pointer; }
    tw-link:hover { color: #fff; }
  `,
  parchment: `
    body { background-color: #f4e4bc; color: #2c1e16; font-family: 'Trirong', 'Crimson Text', serif; }
    tw-story { display: flex; flex-direction: column; align-items: center; min-height: 100vh; }
    tw-passage { 
      background-color: #FFF9E8; 
      color: #000; 
      text-align: left; 
      padding: 40px 60px; 
      max-width: 800px; 
      width: 90%;
      margin: 20px auto;
      line-height: 1.7; 
      min-height: 90vh;
      box-shadow: 0 0 50px rgba(0,0,0,0.1);
      display: block !important;
      visibility: visible !important;
    }
    tw-link { 
      display: inline-block; 
      padding: 8px 16px; 
      margin: 10px 5px; 
      background-color: #fdf5e6; 
      color: #8b4513; 
      border: 1px solid #d2b48c; 
      border-radius: 4px; 
      cursor: pointer; 
      text-decoration: none; 
      font-weight: bold;
      transition: all 0.2s;
    }
    tw-link:hover { background-color: #8b4513; color: white; border-color: #8b4513; }
    img { max-width:100%; height:auto; display:block; margin: 20px auto; border-radius: 4px; box-shadow: 0 4px 12px rgba(0,0,0,0.1); }
    h1, h2, h3 { color: #5d4037; border-bottom: 2px solid #d2b48c; padding-bottom: 10px; margin-top: 30px; margin-bottom: 15px; font-weight: bold; }
    p { margin-bottom: 1.5em; text-indent: 0; }
    ul, ol { margin: 20px 0; padding-left: 40px; }
    li { margin-bottom: 8px; list-style-type: disc; }
    hr { border: 0; border-top: 2px dashed #d2b48c; margin: 30px 0; }
  `,
  terminal: `
    body { background-color: #0d0d0d; color: #00ff41; font-family: 'Courier New', monospace; }
    tw-story { display: flex; justify-content: center; }
    tw-passage { padding: 50px; max-width: 900px; font-size: 1rem; }
    tw-link { color: #00ff41; text-decoration: none; border: 1px solid #00ff41; padding: 4px 8px; cursor: pointer; display: inline-block; margin: 4px; }
    tw-link:hover { background: #00ff41; color: #000; }
  `,
  modern: `
    body { background-color: #f8fafc; color: #0f172a; font-family: 'Inter', sans-serif; }
    tw-story { display: flex; justify-content: center; }
    tw-passage { padding: 60px; font-size: 1.1rem; line-height: 1.7; max-width: 800px; width: 90%; }
    tw-link { color: #6366f1; font-weight: 600; cursor: pointer; text-decoration: underline; }
  `,
  custom: ''
};

function escapeHtml(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

export function generateTwineHtml(data: EpubContent, config: AppConfig): string {
  const { title, passages } = data;
  const { theme, customCss, imageMappings, features, audioTracks } = config;
  const ifid = crypto.randomUUID();
  const activePassages = passages.filter(p => !p.omitted);
  const startNode = activePassages.length > 0 ? activePassages[0].id : 1;

  const passageElements = activePassages.map((p) => {
    let content = p.content;
    Object.entries(imageMappings).forEach(([internalFilename, relativeUrl]) => {
      const marker = `[IMAGE:${internalFilename}]`;
      const replacement = relativeUrl 
        ? `<img src="${relativeUrl}" alt="${internalFilename}">`
        : `<div class="multimedia-placeholder">📸 Imagen pendiente: ${internalFilename}</div>`;
      content = content.split(marker).join(replacement);
    });
    return `<tw-passagedata pid="${p.id}" name="${escapeHtml(p.name)}" tags="">${escapeHtml(content)}</tw-passagedata>`;
  }).join('\n');

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Trirong:wght@400;700&display=swap" rel="stylesheet">
<style>
html, body { margin: 0; padding: 0; min-height: 100%; width: 100%; }
tw-story { display: block; position: relative; box-sizing: border-box; }
tw-passage { display: block !important; opacity: 1 !important; visibility: visible !important; box-sizing: border-box; }
.multimedia-placeholder { border: 2px dashed #ccc; padding: 20px; text-align: center; color: #999; margin: 10px 0; border-radius: 8px; font-size: 0.9em; }
.oculto { display: none !important; }
${THEMES[theme] || THEMES.parchment}
${customCss}
${features.useMenu ? SIDEBAR_STYLES : ''}
</style>
</head>
<body>
<tw-story>
  ${features.useMenu ? `
  <tw-sidebar id="main-sidebar">
    <div class="menu-btn toggle-btn" onclick="Engine.toggleMenu()" title="Abrir menú">📒</div>
    <div class="menu-items" id="menu-items" style="display: none">
      <div class="menu-btn" onclick="Engine.save()" title="Guardar">💾</div>
      <div class="menu-btn" onclick="Engine.load()" title="Cargar">📁</div>
      <div class="menu-btn" onclick="location.reload()" title="Reiniciar">🔄</div>
      ${features.useAudio ? `<div class="menu-btn" id="mute-btn" onclick="Engine.toggleMute()" title="Sonido">🔊</div>` : ''}
      <div class="menu-btn" onclick="window.location.href='https://elige.lavozdelosmuertos.es/'" title="Biblioteca">📚</div>
    </div>
  </tw-sidebar>` : ''}
  <div id="passage-container"></div>
</tw-story>

<tw-storydata name="${title}" startnode="${startNode}" ifid="${ifid}" style="display:none">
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

        const hasBlockElements = /<(p|div|h\\d|ul|ol|li|hr|blockquote)/i.test(raw);

        // Harlowe formatting basic emulation
        raw = raw.replace(/''(.*?)''/g, '<strong>$1</strong>');
        raw = raw.replace(/\\/\\/(.*?)\\/\\//g, '<em>$1</em>');
        raw = raw.replace(/^(!{1,6})\\s*(.*)$/gm, (m, bang, content) => {
            const level = bang.length;
            return '<h' + level + '>' + content + '</h' + level + '>';
        });
        raw = raw.replace(/^==>\\s*(.*)$/gm, '<div style="text-align:right">$1</div>');
        raw = raw.replace(/^=><=\\s*(.*)$/gm, '<div style="text-align:center">$1</div>');
        raw = raw.replace(/^<==\\s*(.*)$/gm, '<div style="text-align:left">$1</div>');
        raw = raw.replace(/^[\\*\\-]\\s+(.*)$/gm, '<li>$1</li>');
        raw = raw.replace(/(?:<li>.*?<\\/li>\\s*)+/g, (m) => '<ul>' + m + '</ul>');

        // Link resolution
        raw = raw.replace(/\\[\\[(.*?)\\]\\]/g, (m, inner) => {
            let text, target;
            if (inner.indexOf('->') !== -1) {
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

        // Newline conversion if no block tags
        if (!hasBlockElements) {
            raw = raw.replace(/\\n/g, '<br>');
        }

        const container = document.getElementById('passage-container');
        container.innerHTML = '<tw-passage>' + raw + '</tw-passage>';
        window.scrollTo(0,0);
    },

    playAudio(name) {
        if (!this.tracks[name] || this.activeAudios[name]) return;
        const audio = new Audio(this.tracks[name]);
        audio.loop = true;
        audio.muted = this.isMuted;
        audio.play().catch(() => {});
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
        alert("Partida guardada.");
    },

    load() {
        const saved = localStorage.getItem('epub2twine_save_${ifid}');
        if (saved) {
            const data = JSON.parse(saved);
            this.history = data.history;
            this.goTo(data.current);
        } else {
            alert("No hay partida guardada.");
        }
    }
};

window.onload = () => Engine.init();
</script>
</body>
</html>`;
}
