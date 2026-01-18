
import { EpubContent, AppConfig, ThemeType } from '../types';

const SIDEBAR_STYLES = `
tw-sidebar {
  background-color: rgba(252, 150, 68, 0.3) !important;
  display: flex !important;
  flex-direction: row !important;
  justify-content: center !important;
  align-items: center !important;
  padding: 10px !important;
  width: 100% !important;
  position: fixed !important;
  top: 0 !important;
  left: 0 !important;
  z-index: 1000 !important;
}
tw-sidebar br { display: none !important; }
tw-sidebar tw-icon { display: none; }
.menu-btn {
  display: inline-flex !important;
  margin: 0 5px !important;
  padding: 8px 12px !important;
  background-color: #FFF9E8 !important;
  border: 1px solid #ccc !important;
  border-radius: 4px !important;
  text-decoration: none !important;
  cursor: pointer;
  font-size: 1.2em;
  color: #000;
}
.menu-btn:hover { background-color: #f0d756 !important; }
tw-story { padding-top: 80px !important; }
`;

const THEMES: Record<ThemeType, string> = {
  noir: `
    body { background-color: #000; color: #eee; font-family: 'Georgia', serif; }
    tw-story { padding: 5% 20%; font-size: 1.2rem; line-height: 1.6; }
    tw-link { color: #5cacee; border-bottom: 1px solid #5cacee; cursor: pointer; }
    tw-link:hover { color: #fff; }
  `,
  parchment: `
    body { background-color: #f4e4bc; color: #2c1e16; font-family: 'Crimson Text', serif; }
    tw-story { background-color: #FFF9E8; color: #000; text-align: justify; padding: 20px; font-family: Arial, sans-serif; max-width: 800px; margin: 0 auto; }
    tw-link { display: inline-block; padding: 10px 20px; margin: 5px; background-color: #FFF9E8; color: black; border: 1px solid #ccc; border-radius: 5px; cursor: pointer; text-decoration: none; font-weight: bold; }
    tw-link:hover { color: #EFCC13; border-color: #EFCC13; }
    img { max-width:100%; height:auto; display:block; margin: 20px auto; }
  `,
  terminal: `
    body { background-color: #0d0d0d; color: #00ff41; font-family: 'Courier New', monospace; }
    tw-story { padding: 50px; font-size: 1rem; }
    tw-link { color: #00ff41; text-decoration: none; border: 1px solid #00ff41; padding: 4px 8px; cursor: pointer; display: inline-block; margin: 4px; }
    tw-link:hover { background: #00ff41; color: #000; }
  `,
  modern: `
    body { background-color: #f8fafc; color: #0f172a; font-family: 'Inter', sans-serif; }
    tw-story { padding: 10% 20%; font-size: 1.1rem; line-height: 1.7; max-width: 900px; margin: 0 auto; }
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

  const passageElements = activePassages.map((p, i) => {
    let content = p.content;
    // Sustitución de imágenes
    Object.entries(imageMappings).forEach(([filename, url]) => {
      const marker = `[IMAGE:${filename}]`;
      const replacement = url 
        ? `<img src="${url}" alt="${filename}">`
        : `<div class="multimedia-placeholder">Imagen: ${filename}</div>`;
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
<style>
html, body { margin: 0; height: 100%; font-size: 16px; }
tw-story { display: block; min-height: 100%; box-sizing: border-box; position: relative; }
tw-passage { display: block; }
.multimedia-placeholder { border: 2px dashed #ccc; padding: 20px; text-align: center; color: #999; margin: 10px 0; }
${theme === 'custom' ? customCss : THEMES[theme]}
${features.useMenu ? SIDEBAR_STYLES : ''}
</style>
</head>
<body>
<tw-story>
  ${features.useMenu ? `
  <tw-sidebar>
    <div class="menu-btn" onclick="Engine.save()" title="Guardar">&#128190;</div>
    <div class="menu-btn" onclick="Engine.load()" title="Cargar">&#128193;</div>
    <div class="menu-btn" onclick="location.reload()" title="Reiniciar">&#128260;</div>
    ${features.useAudio ? `<div class="menu-btn" onclick="Engine.toggleMute()" title="Sonido">&#128266;</div>` : ''}
  </tw-sidebar>` : ''}
  <div id="passage-container"></div>
</tw-story>

<tw-storydata name="${title}" startnode="${startNode}" ifid="${ifid}" hidden>
${passageElements}
</tw-storydata>

<script>
const Engine = {
    audioCtx: null,
    tracks: ${JSON.stringify(audioTracks.reduce((acc, t) => ({ ...acc, [t.name]: t.url }), {}))},
    activeAudios: {},
    isMuted: false,
    history: [],

    init() {
        const data = document.querySelector('tw-storydata');
        const startId = data.getAttribute('startnode');
        const startPassage = data.querySelector('tw-passagedata[pid="' + startId + '"]');
        if (startPassage) this.goTo(startPassage.getAttribute('name'));
    },

    goTo(name) {
        const data = document.querySelector('tw-storydata');
        const passage = data.querySelector('tw-passagedata[name="' + name + '"]');
        if (!passage) return;

        this.history.push(name);
        let html = passage.innerHTML
            .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&amp;/g, '&');

        // Procesar macros de audio (track: 'nombre', 'play')
        const audioRegex = /\\(track:\\s*['"](.*?)['"]\\s*,\\s*['"]play['"]\\)/g;
        let match;
        while ((match = audioRegex.exec(html)) !== null) {
            this.playAudio(match[2]);
        }

        // Convertir enlaces [[Texto->Destino]]
        html = html.replace(/\\[\\[(.*?)(?:\\-\\>|\\-&gt;)(.*?)\\]\\]/g, (m, text, target) => {
            return '<tw-link onclick="Engine.goTo(\\'' + target.trim() + '\\')">' + text.trim() + '</tw-link>';
        });

        document.getElementById('passage-container').innerHTML = '<tw-passage>' + html + '</tw-passage>';
        window.scrollTo(0,0);
    },

    playAudio(name) {
        if (!this.tracks[name] || this.activeAudios[name]) return;
        const audio = new Audio(this.tracks[name]);
        audio.loop = true;
        audio.muted = this.isMuted;
        audio.play().catch(e => console.log("Interacción requerida para audio"));
        this.activeAudios[name] = audio;
    },

    toggleMute() {
        this.isMuted = !this.isMuted;
        Object.values(this.activeAudios).forEach(a => a.muted = this.isMuted);
    },

    save() {
        localStorage.setItem('epub2twine_save_${ifid}', JSON.stringify({
            history: this.history,
            current: this.history[this.history.length - 1]
        }));
        alert("Partida guardada localmente.");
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
