
import { EpubContent, AppConfig, ThemeType, TwinePassage } from '../types';

export function migratePassagesCharacteristics(passages: TwinePassage[]): TwinePassage[] {
  if (!Array.isArray(passages)) return passages;
  return passages.map(p => {
    if (p.name === "Características" && p.content) {
      if (p.content.includes("🔊") || p.content.includes("🔇") || p.content.includes("silencia los sonidos")) {
        return p;
      }
      
      const hasBulletMatch = /<li>\s*[^✏️]*?Abre\s*el\s*menú\s*superior\s*\.?\s*<\/li>/i.test(p.content);
      if (hasBulletMatch) {
         return {
           ...p,
           content: p.content.replace(
             /(<li>\s*[^✏️]*?Abre\s*el\s*menú\s*superior\s*\.?\s*<\/li>)/i,
             "$1\n<li>🔊 / 🔇 Activa o silencia los sonidos y la música de la aventura.</li>"
           )
         };
      }
      
      if (p.content.includes("Abre el menú superior")) {
         return {
           ...p,
           content: p.content.replace(
             /([✏️📒]?\s*Abre\s*el\s*menú\s*superior\s*\.?)/i,
             "$1\n<li>🔊 / 🔇 Activa o silencia los sonidos y la música de la aventura.</li>"
           )
         };
      }
    }
    return p;
  });
}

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
#menu-items {
  display: inline-flex !important;
  flex-direction: row !important;
  align-items: center !important;
  overflow: hidden !important;
  max-width: 0 !important;
  opacity: 0 !important;
  transition: max-width 0.5s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.4s ease-in-out !important;
  white-space: nowrap !important;
}
#menu-items.open {
  max-width: 600px !important;
  opacity: 1 !important;
  margin-left: 10px !important;
}
#menu-items .menu-btn {
  transform: translateX(-20px);
  opacity: 0;
  transition: transform 0.4s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.3s ease-in-out;
}
#menu-items.open .menu-btn {
  transform: translateX(0);
  opacity: 1;
}
#menu-items.open .menu-btn:nth-child(1) { transition-delay: 0.04s; }
#menu-items.open .menu-btn:nth-child(2) { transition-delay: 0.08s; }
#menu-items.open .menu-btn:nth-child(3) { transition-delay: 0.12s; }
#menu-items.open .menu-btn:nth-child(4) { transition-delay: 0.16s; }
#menu-items.open .menu-btn:nth-child(5) { transition-delay: 0.20s; }
#menu-items.open .menu-btn:nth-child(6) { transition-delay: 0.24s; }
#audio-toggle-btn {
  position: fixed !important;
  top: 6px !important;
  right: 15px !important;
  z-index: 10100 !important;
  margin: 0 !important;
}

/* Dialogos y Alertas del Motor */
.engine-dialog-modal {
  display: none;
  position: fixed;
  z-index: 30000;
  left: 0; top: 0; width: 100%; height: 100%;
  background-color: rgba(0,0,0,0.85);
  backdrop-filter: blur(5px);
  justify-content: center;
  align-items: center;
  font-family: 'Trirong', serif;
  box-sizing: border-box;
  padding: 15px;
}
.engine-dialog-content {
  background-color: #FFF9E8 !important;
  padding: 30px !important;
  border: 3px double #6d4423 !important;
  max-width: 440px;
  width: 90%;
  border-radius: 16px !important;
  position: relative;
  box-shadow: 0 15px 40px rgba(0,0,0,0.6) !important;
  color: #2c1e16 !important;
  text-align: center;
}
.engine-dialog-title {
  font-weight: bold !important;
  font-size: 1.3em !important;
  margin-bottom: 12px !important;
  color: #6d4423 !important;
}
.engine-dialog-message {
  font-size: 1em !important;
  line-height: 1.5 !important;
  margin-bottom: 24px !important;
  color: #4a3424 !important;
}
.engine-dialog-buttons {
  display: flex !important;
  justify-content: center !important;
  gap: 15px !important;
}
.engine-dialog-btn {
  background-color: #6d4423 !important;
  color: #FFF9E8 !important;
  border: 1px solid #6d4423 !important;
  padding: 8px 18px !important;
  font-weight: bold !important;
  border-radius: 8px !important;
  cursor: pointer !important;
  transition: all 0.2s !important;
  font-size: 0.95em !important;
  min-width: 100px !important;
}
.engine-dialog-btn:hover {
  background-color: #f0d756 !important;
  color: #2c1b0e !important;
}
.engine-dialog-btn.cancel {
  background-color: #ffffff !important;
  color: #6d4423 !important;
  border-color: rgba(109, 68, 35, 0.4) !important;
}
.engine-dialog-btn.cancel:hover {
  background-color: #f5f2e9 !important;
  color: #6d4423 !important;
}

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

/* Estilos de Mapas */
.mapa-modal {
  display: none;
  position: fixed;
  z-index: 25000;
  left: 0; top: 0; width: 100%; height: 100%;
  background-color: rgba(0,0,0,0.85) !important;
  backdrop-filter: blur(5px);
  justify-content: center;
  align-items: center;
  padding: 15px;
}
.mapa-content {
  background-color: #FFF9E8 !important;
  padding: 30px !important;
  border: 3px double #6d4423 !important;
  max-width: 800px;
  width: 90%;
  max-height: 85vh;
  overflow-y: auto;
  border-radius: 16px !important;
  position: relative;
  box-sizing: border-box;
  box-shadow: 0 15px 40px rgba(0,0,0,0.6) !important;
  color: #2c1e16 !important;
  font-family: 'Trirong', serif;
}
.mapa-close {
  position: absolute;
  top: 15px; right: 20px;
  font-size: 28px;
  cursor: pointer;
  color: #6d4423 !important;
  font-weight: bold;
  z-index: 10;
}
.mapa-close:hover {
  color: #d4a017 !important;
}
.save-map-banner {
  background-color: rgba(201, 166, 107, 0.1) !important;
  border: 2px dashed #6d4423 !important;
  border-radius: 12px !important;
  padding: 15px 20px !important;
  margin: 10px 0 25px 0 !important;
  display: flex !important;
  align-items: center;
  justify-content: space-between;
  gap: 15px;
  font-size: 0.9em;
  box-sizing: border-box;
}
.save-map-btn {
  background-color: #6d4423 !important;
  color: #FFF9E8 !important;
  border: 1px solid #6d4423 !important;
  padding: 6px 14px !important;
  font-weight: bold !important;
  border-radius: 6px !important;
  cursor: pointer !important;
  transition: all 0.2s;
  font-size: 0.95em !important;
}
.save-map-btn:hover {
  background-color: #f0d756 !important;
  color: #2c1b0e !important;
}
.map-selector-list {
  display: flex !important;
  flex-direction: column !important;
  gap: 12px !important;
  margin-top: 15px !important;
}
.map-selector-item {
  background-color: rgba(109, 68, 35, 0.05) !important;
  border: 1px solid rgba(109, 68, 35, 0.2) !important;
  border-radius: 8px !important;
  padding: 12px !important;
  cursor: pointer !important;
  font-weight: bold !important;
  text-align: center !important;
  transition: all 0.2s;
}
.map-selector-item:hover {
  background-color: rgba(201, 166, 107, 0.15) !important;
  border-color: #6d4423 !important;
}

/* Flechas de navegación en los laterales del contenido */
.map-side-btn {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  background-color: #6d4423 !important;
  color: #FFF9E8 !important;
  border: 1px solid #6d4423 !important;
  width: 44px;
  height: 44px;
  border-radius: 50% !important;
  font-size: 20px !important;
  cursor: pointer !important;
  display: flex !important;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
  box-shadow: 0 4px 10px rgba(0,0,0,0.3) !important;
  z-index: 100;
}
.map-side-btn:hover {
  background-color: #f0d756 !important;
  color: #2c1b0e !important;
  transform: translateY(-50%) scale(1.1);
}
.map-side-btn.left {
  left: -22px;
}
.map-side-btn.right {
  right: -22px;
}

@media (max-width: 640px) {
  .map-side-btn {
    width: 38px;
    height: 38px;
    font-size: 16px !important;
  }
  .map-side-btn.left {
    left: 8px;
  }
  .map-side-btn.right {
    right: 8px;
  }
  .mapa-content {
    padding: 30px 15px 20px 15px !important;
  }
}

.mapa-content tw-link {
  pointer-events: none !important;
  opacity: 0.85;
  text-decoration: none !important;
  cursor: default !important;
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
  const { theme, customCss, imageMappings } = config;
  const features = config.features || { useMenu: true, useSaveSystem: true };
  const useMenu = !config.features || config.features.useMenu !== false;
  // Generar un IFID estable basado en el título para que el localStorage sea persistente entre previsualizaciones del editor
  const getStableHash = (str: string) => {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = (hash << 5) - hash + str.charCodeAt(i);
      hash |= 0;
    }
    return Math.abs(hash).toString(16);
  };
  const titleSlug = (title || 'story').toLowerCase().replace(/[^a-z0-9]/g, '');
  const ifid = `epub2twine-ifid-${titleSlug || 'story'}-${getStableHash(title || 'epub2twine')}`;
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
  ${useMenu ? `
  <tw-sidebar id="main-sidebar">
    <div class="menu-btn" id="menu-toggle-btn" onclick="Engine.toggleMenu()" title="Menú">📒</div>
    <div id="menu-items">
      <div class="menu-btn" onclick="Engine.save()" title="Guardar">💾</div>
      <div class="menu-btn" onclick="Engine.load()" title="Cargar">📁</div>
      <div class="menu-btn" id="map-menu-btn" onclick="Engine.openMapListModal()" title="Mapas" style="display: none;">🗺️</div>
      <div class="menu-btn" id="item-menu-btn" onclick="Engine.openItemListModal()" title="Objetos" style="display: none;">🎒</div>
      <div class="menu-btn" onclick="Engine.restart()" title="Reiniciar">🔄</div>
      <div class="menu-btn" onclick="location.href='../'" title="Biblioteca">📚</div>
    </div>
  </tw-sidebar>` : ''}
  ${config.useAudio !== false ? `
  <div class="menu-btn" id="audio-toggle-btn" onclick="Engine.toggleMute()" title="Silenciar/Activar Sonido">🔊</div>
  ` : ''}
  <div id="passage-container"></div>

  <div id="modal-nota" class="nota-modal" onclick="Engine.closeNote()">
    <div class="nota-content" onclick="event.stopPropagation()">
      <span class="nota-close" onclick="Engine.closeNote()">&times;</span>
      <div id="nota-body"></div>
    </div>
  </div>

  <div id="modal-mapa" class="mapa-modal" onclick="Engine.closeMap()">
    <div class="mapa-content" onclick="event.stopPropagation()">
      <span class="mapa-close" onclick="Engine.closeMap()">&times;</span>
      <div id="mapa-body"></div>
    </div>
  </div>

  <div id="modal-item" class="mapa-modal" onclick="Engine.closeItem()">
    <div class="mapa-content" onclick="event.stopPropagation()">
      <span class="mapa-close" onclick="Engine.closeItem()">&times;</span>
      <div id="item-body"></div>
    </div>
  </div>

  <div id="modal-dialog" class="engine-dialog-modal" onclick="Engine.closeDialog(false)">
    <div class="engine-dialog-content" onclick="event.stopPropagation()">
      <div id="dialog-title" class="engine-dialog-title">Aviso</div>
      <div id="dialog-message" class="engine-dialog-message"></div>
      <div class="engine-dialog-buttons">
        <button id="dialog-btn-cancel" class="engine-dialog-btn cancel" onclick="Engine.closeDialog(false)">Cancelar</button>
        <button id="dialog-btn-ok" class="engine-dialog-btn" onclick="Engine.closeDialog(true)">Aceptar</button>
      </div>
    </div>
  </div>
</tw-story>

<tw-storydata name="${title}" startnode="${startNode}" ifid="${ifid}" format="Harlowe" format-version="3.3.9" style="display:none" ${startPassageName ? `data-start-passage="${startPassageName}"` : ''}>
${passageElements}
</tw-storydata>

<script>
const Engine = {
    history: [],
    savedMaps: [],
    savedItems: [],
    footnotes: ${JSON.stringify(footnotes)},
    pendingDialogResolver: null,
    isMuted: false,
    bgMusic: null,
    currentPassageLoop: null,
    currentPassageLoopPath: '',
    globalBgPath: ${JSON.stringify(config.bgAudio || '')},
    audioEnabled: ${config.useAudio !== false ? 'true' : 'false'},

    initAudio() {
        if (!this.audioEnabled) return;
        try {
            this.isMuted = localStorage.getItem('epub2twine_audio_muted') === 'true';
        } catch (e) {
            this.isMuted = false;
        }
        this.updateAudioButton();

        if (this.currentPassageLoop) {
            this.currentPassageLoop.pause();
            this.currentPassageLoop = null;
            this.currentPassageLoopPath = '';
        }

        if (this.globalBgPath) {
            if (this.bgMusic) {
                this.bgMusic.pause();
            }
            this.bgMusic = new Audio(this.globalBgPath);
            this.bgMusic.loop = true;
            if (!this.isMuted) {
                this.playAudioGracefully(this.bgMusic);
            }
        }

        const resumeOnEvent = () => {
            this.resumeAudioContext();
            document.removeEventListener('click', resumeOnEvent);
            document.removeEventListener('keydown', resumeOnEvent);
        };
        document.addEventListener('click', resumeOnEvent);
        document.addEventListener('keydown', resumeOnEvent);
    },

    toggleMute() {
        this.isMuted = !this.isMuted;
        try {
            localStorage.setItem('epub2twine_audio_muted', this.isMuted ? 'true' : 'false');
        } catch (e) {}
        this.updateAudioButton();

        if (this.isMuted) {
            if (this.bgMusic) this.bgMusic.pause();
            if (this.currentPassageLoop) this.currentPassageLoop.pause();
        } else {
            this.resumeAudioContext();
        }
    },

    updateAudioButton() {
        const btn = document.getElementById('audio-toggle-btn');
        if (btn) {
            btn.innerHTML = this.isMuted ? '🔇' : '🔊';
            btn.title = this.isMuted ? 'Activar sonido' : 'Silenciar sonido';
        }
    },

    playAudioGracefully(audioElement) {
        if (this.isMuted || !audioElement) return;
        audioElement.play().catch(e => {
            console.log("Play preventivo: esperando interacción de usuario.");
        });
    },

    resumeAudioContext() {
        if (this.isMuted || !this.audioEnabled) return;
        if (this.currentPassageLoop) {
            this.currentPassageLoop.play().catch(()=>{});
        } else if (this.bgMusic) {
            this.bgMusic.play().catch(()=>{});
        }
    },

    handlePassageAudio(tagsList) {
        if (!this.audioEnabled) return;

        const loopTag = tagsList.find(t => t.startsWith('sndloop-'));
        const sfxTag = tagsList.find(t => t.startsWith('sndsfx-'));
        const hasStop = tagsList.includes('sndstop');
        const hasRestore = tagsList.includes('sndrestore');

        const loopPath = loopTag ? decodeURIComponent(loopTag.substring(8)) : '';
        const sfxPath = sfxTag ? decodeURIComponent(sfxTag.substring(7)) : '';

        // 1. Música en loop específica para este pasaje o instrucciones de parada/retorno
        if (hasStop) {
            // El autor indicó finalizar/detener la música en este pasaje (silencio)
            if (this.currentPassageLoop) {
                this.currentPassageLoop.pause();
                this.currentPassageLoop = null;
                this.currentPassageLoopPath = '';
            }
            if (this.bgMusic) {
                this.bgMusic.pause();
            }
        } else if (hasRestore) {
            // El autor indicó volver a la música general de fondo
            if (this.currentPassageLoop) {
                this.currentPassageLoop.pause();
                this.currentPassageLoop = null;
                this.currentPassageLoopPath = '';
            }
            if (this.bgMusic && !this.isMuted) {
                this.playAudioGracefully(this.bgMusic);
            }
        } else if (loopPath) {
            // Iniciar o cambiar música de pasaje
            if (this.bgMusic) this.bgMusic.pause();

            if (this.currentPassageLoopPath !== loopPath) {
                if (this.currentPassageLoop) {
                    this.currentPassageLoop.pause();
                }
                this.currentPassageLoop = new Audio(loopPath);
                this.currentPassageLoop.loop = true;
                this.currentPassageLoopPath = loopPath;
                this.playAudioGracefully(this.currentPassageLoop);
            } else {
                // Es la misma pista: asegurar que siga sonando de manera continua
                if (this.currentPassageLoop && this.currentPassageLoop.paused && !this.isMuted) {
                    this.playAudioGracefully(this.currentPassageLoop);
                }
            }
        } else {
            // Pasaje normal sin etiqueta de audio:
            // CONTINUAR la música activa (el bucle del pasaje previo sigue sonando ininterrumpidamente)
            if (this.currentPassageLoop && this.currentPassageLoop.paused && !this.isMuted) {
                this.playAudioGracefully(this.currentPassageLoop);
            } else if (!this.currentPassageLoop && this.bgMusic && this.bgMusic.paused && !this.isMuted) {
                this.playAudioGracefully(this.bgMusic);
            }
        }

        // 2. Efecto de sonido (SFX) o pista de un disparo
        if (sfxPath) {
            const sfx = new Audio(sfxPath);
            const currentPlayingMusic = this.currentPassageLoop || this.bgMusic;
            let musicWasPlaying = false;

            if (currentPlayingMusic && !currentPlayingMusic.paused) {
                musicWasPlaying = true;
                currentPlayingMusic.pause();
            }

            sfx.onended = () => {
                if (musicWasPlaying && !this.isMuted && currentPlayingMusic) {
                    this.playAudioGracefully(currentPlayingMusic);
                }
            };

            if (!this.isMuted) {
                sfx.play().catch(e => {
                    if (musicWasPlaying && currentPlayingMusic) {
                        this.playAudioGracefully(currentPlayingMusic);
                    }
                });
            }
        }
    },

    showAlert(title, message) {
        return new Promise((resolve) => {
            this.pendingDialogResolver = resolve;
            document.getElementById('dialog-title').innerText = title || "Aviso";
            document.getElementById('dialog-message').innerText = message;
            document.getElementById('dialog-btn-cancel').style.display = 'none';
            document.getElementById('dialog-btn-ok').innerText = "Aceptar";
            document.getElementById('modal-dialog').style.display = 'flex';
        });
    },

    showConfirm(title, message, okText, cancelText) {
        return new Promise((resolve) => {
            this.pendingDialogResolver = resolve;
            document.getElementById('dialog-title').innerText = title || "Confirmación";
            document.getElementById('dialog-message').innerText = message;
            const cancelBtn = document.getElementById('dialog-btn-cancel');
            cancelBtn.style.display = 'inline-block';
            cancelBtn.innerText = cancelText || "Cancelar";
            document.getElementById('dialog-btn-ok').innerText = okText || "Aceptar";
            document.getElementById('modal-dialog').style.display = 'flex';
        });
    },

    closeDialog(accepted) {
        document.getElementById('modal-dialog').style.display = 'none';
        if (this.pendingDialogResolver) {
            const resolve = this.pendingDialogResolver;
            this.pendingDialogResolver = null;
            resolve(accepted);
        }
    },

    init() {
        this.initAudio();
        // Cargar mapas y objetos guardados o inicializar
        this.savedMaps = [];
        this.savedItems = [];
        try {
            const saved = JSON.parse(localStorage.getItem('epub2twine_save_${ifid}'));
            if (saved) {
                if (saved.savedMaps) this.savedMaps = saved.savedMaps;
                if (saved.savedItems) this.savedItems = saved.savedItems;
            }
        } catch(e) {}

        this.updateMapButtonVisibility();
        this.updateItemButtonVisibility();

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
        const toggleBtn = document.getElementById('menu-toggle-btn');
        if (!items) return;
        items.classList.toggle('open');
        if (items.classList.contains('open')) {
            if (toggleBtn) toggleBtn.innerHTML = '📖';
        } else {
            if (toggleBtn) toggleBtn.innerHTML = '📒';
        }
    },

    showNote(id) {
        const text = this.footnotes[id] || "Nota no encontrada.";
        document.getElementById('nota-body').innerHTML = text;
        document.getElementById('modal-nota').style.display = 'flex';
    },

    closeNote() {
        document.getElementById('modal-nota').style.display = 'none';
    },

    updateMapButtonVisibility() {
        const btn = document.getElementById('map-menu-btn');
        if (!btn) return;
        if (this.savedMaps && this.savedMaps.length > 0) {
            btn.style.display = 'inline-flex';
        } else {
            btn.style.display = 'none';
        }
    },

    saveMap(name) {
        let list;
        if (typeof name === 'string') {
            list = name.split('|||');
        } else {
            list = Array.isArray(name) ? name : [name];
        }
        let addedCount = 0;
        list.forEach(item => {
            if (item && !this.savedMaps.includes(item)) {
                this.savedMaps.push(item);
                addedCount++;
            }
        });
        // Auto-guardado de los mapas descubiertos
        try {
            localStorage.setItem('epub2twine_save_${ifid}', JSON.stringify({ 
                current: this.history[this.history.length-1],
                savedMaps: this.savedMaps
            }));
        } catch(e) {}
        
        const banner = document.getElementById('save-map-banner-container');
        if (banner) {
            banner.innerHTML = addedCount === 1 
                ? '<span>🗺️ ¡Mapa guardado en tu menú superior!</span>'
                : '<span>🗺️ ¡Mapas guardados en tu menú superior!</span>';
            setTimeout(() => {
                banner.style.display = 'none';
            }, 3000);
        }
        this.updateMapButtonVisibility();
        this.showAlert(
            "¡Mapa Descubierto!", 
            addedCount === 1 
                ? "Has guardado un nuevo mapa. Pulsa Aceptar para verlo en tu colección de mapas." 
                : "Has guardado nuevos mapas. Pulsa Aceptar para verlos en tu colección de mapas."
        ).then(() => {
            this.openMapListModal();
        });
    },

    openMapListModal() {
        if (!this.savedMaps || this.savedMaps.length === 0) return;
        this.viewMapIndex(0);
    },

    viewMapIndex(index) {
        if (!this.savedMaps || this.savedMaps.length === 0) return;
        
        // Ciclado de páginas (wrap around)
        if (index < 0) {
            index = this.savedMaps.length - 1;
        } else if (index >= this.savedMaps.length) {
            index = 0;
        }

        const name = this.savedMaps[index];
        const data = document.querySelector('tw-storydata');
        const passages = Array.from(data.querySelectorAll('tw-passagedata'));
        const passage = passages.find(p => p.getAttribute('name') === name);
        if (!passage) return;
        
        let html = '';
        if (this.savedMaps.length > 1) {
            // Botones en los laterales (efecto páginas de libro / mapa)
            html += '<button class="map-side-btn left" onclick="Engine.viewMapIndex(' + (index - 1) + ')" title="Mapa anterior">◀</button>';
            html += '<button class="map-side-btn right" onclick="Engine.viewMapIndex(' + (index + 1) + ')" title="Siguiente mapa">▶</button>';
            
            // Indicador de Paginación Superior
            html += '<div style="display:flex; justify-content:center; margin-bottom:15px;">';
            html += '  <span style="background-color:rgba(109, 68, 35, 0.1); color:#6d4423; font-weight:bold; font-size:0.85em; padding:4px 12px; border-radius:12px; font-family:\\'Trirong\\', serif; letter-spacing: 0.5px;">🗺️ ' + (index + 1) + ' / ' + this.savedMaps.length + '</span>';
            html += '</div>';
        }
        
        html += '<h3 style="font-family:\\'Trirong\\', serif; color:#6d4423; margin-top:0; border-bottom:1px solid rgba(109,68,35,0.1); padding-bottom:10px; text-align:center;">' + name + '</h3>';
        html += '<div style="margin-top:15px; font-family:\\'Trirong\\', serif; color:#2c1e16; line-height:1.6;">' + this.processPassageText(passage.textContent) + '</div>';
        
        document.getElementById('mapa-body').innerHTML = html;
        document.getElementById('modal-mapa').style.display = 'flex';
    },

    closeMap() {
        document.getElementById('modal-mapa').style.display = 'none';
    },

    updateItemButtonVisibility() {
        const btn = document.getElementById('item-menu-btn');
        if (!btn) return;
        if (this.savedItems && this.savedItems.length > 0) {
            btn.style.display = 'inline-flex';
        } else {
            btn.style.display = 'none';
        }
    },

    saveItem(name) {
        let list;
        if (typeof name === 'string') {
            list = name.split('|||');
        } else {
            list = Array.isArray(name) ? name : [name];
        }
        let addedCount = 0;
        list.forEach(item => {
            if (item && !this.savedItems.includes(item)) {
                this.savedItems.push(item);
                addedCount++;
            }
        });
        // Auto-guardado
        try {
            localStorage.setItem('epub2twine_save_${ifid}', JSON.stringify({ 
                current: this.history[this.history.length-1],
                savedMaps: this.savedMaps,
                savedItems: this.savedItems
            }));
        } catch(e) {}
        
        const banner = document.getElementById('save-item-banner-container');
        if (banner) {
            banner.innerHTML = addedCount === 1 
                ? '<span>🎒 ¡Objeto guardado en tu inventario!</span>'
                : '<span>🎒 ¡Objetos guardados en tu inventario!</span>';
            setTimeout(() => {
                banner.style.display = 'none';
            }, 3000);
        }
        this.updateItemButtonVisibility();
        this.showAlert(
            "¡Objeto Obtenido!", 
            addedCount === 1 
                ? "Has guardado un nuevo objeto en tu inventario. Pulsa Aceptar para inspeccionarlo." 
                : "Has guardado nuevos objetos en tu inventario. Pulsa Aceptar para inspeccionarlos."
        ).then(() => {
            this.openItemListModal();
        });
    },

    openItemListModal() {
        if (!this.savedItems || this.savedItems.length === 0) return;
        this.viewItemIndex(0);
    },

    viewItemIndex(index) {
        if (!this.savedItems || this.savedItems.length === 0) return;
        
        // Ciclado de páginas (wrap around)
        if (index < 0) {
            index = this.savedItems.length - 1;
        } else if (index >= this.savedItems.length) {
            index = 0;
        }

        const name = this.savedItems[index];
        const data = document.querySelector('tw-storydata');
        const passages = Array.from(data.querySelectorAll('tw-passagedata'));
        const passage = passages.find(p => p.getAttribute('name') === name);
        if (!passage) return;
        
        let html = '';
        if (this.savedItems.length > 1) {
            // Botones en los laterales (efecto páginas de libro)
            html += '<button class="map-side-btn left" onclick="Engine.viewItemIndex(' + (index - 1) + ')" title="Objeto anterior">◀</button>';
            html += '<button class="map-side-btn right" onclick="Engine.viewItemIndex(' + (index + 1) + ')" title="Siguiente objeto">▶</button>';
            
            // Indicador de Paginación Superior
            html += '<div style="display:flex; justify-content:center; margin-bottom:15px;">';
            html += '  <span style="background-color:rgba(109, 68, 35, 0.1); color:#6d4423; font-weight:bold; font-size:0.85em; padding:4px 12px; border-radius:12px; font-family:\\'Trirong\\', serif; letter-spacing: 0.5px;">🎒 ' + (index + 1) + ' / ' + this.savedItems.length + '</span>';
            html += '</div>';
        }
        
        html += '<h3 style="font-family:\\'Trirong\\', serif; color:#6d4423; margin-top:0; border-bottom:1px solid rgba(109,68,35,0.1); padding-bottom:10px; text-align:center;">' + name + '</h3>';
        html += '<div style="margin-top:15px; font-family:\\'Trirong\\', serif; color:#2c1e16; line-height:1.6;">' + this.processPassageText(passage.textContent) + '</div>';
        
        document.getElementById('item-body').innerHTML = html;
        document.getElementById('modal-item').style.display = 'flex';
    },

    closeItem() {
        document.getElementById('modal-item').style.display = 'none';
    },

    processPassageText(raw) {
        // Enlaces de Twine
        raw = raw.replace(/\\[\\[(.*?)\\]\\]/g, (m, inner) => {
            let text, target;
            if (inner.indexOf('|') !== -1) [text, target] = inner.split('|');
            else if (inner.indexOf('->') !== -1) [text, target] = inner.split('->');
            else { text = inner; target = inner; }
            return '<tw-link onclick="Engine.goTo(\\'' + target.trim().replace(/'/g, "\\\\'") + '\\'); Engine.closeMap(); Engine.closeItem();">' + text.trim() + '</tw-link>';
        });

        // Notas al pie
        raw = raw.replace(/\\{\\{Nota(\\d+)\\}\\}/gi, (match, id) => {
            return '<span class="nota-ref" onclick="Engine.showNote(' + id + ')">' + id + '</span>';
        });

        // Convertir saltos de línea a <br/> solo si no hay etiquetas HTML de bloque
        if (!/<(p|div|h\\d|ul|ol|li|hr|blockquote|img)/i.test(raw)) {
            raw = raw.replace(/\\n/g, '<br/>');
        }
        return raw;
    },

    goTo(name) {
        const data = document.querySelector('tw-storydata');
        const passages = Array.from(data.querySelectorAll('tw-passagedata'));
        const passage = passages.find(p => p.getAttribute('name') === name);
        if (!passage) return;

        this.history.push(name);
        let raw = passage.textContent;
        const tags = passage.getAttribute('tags') || '';
        const tagsList = tags.split(' ');
        
        this.handlePassageAudio(tagsList);
        
        const isMapPassage = tagsList.includes('map');
        const deliveredMaps = tagsList
            .filter(t => t.startsWith('maplnk-'))
            .map(t => decodeURIComponent(t.substring(7)))
            .filter(Boolean);

        const unsavedDeliveredMaps = deliveredMaps.filter(mName => !this.savedMaps.includes(mName));

        let bHtml = '';
        if (unsavedDeliveredMaps.length > 0) {
            if (unsavedDeliveredMaps.length === 1) {
                const targetMapName = unsavedDeliveredMaps[0];
                bHtml = '<div class="save-map-banner" id="save-map-banner-container">' + 
                        '<span>🗺️ Has descubierto el mapa: <strong>' + targetMapName + '</strong>.</span>' +
                        '<button class="save-map-btn" onclick="Engine.saveMap(\\'' + targetMapName.replace(/'/g, "\\\\'") + '\\')">💾 Guardar Mapa</button>' +
                        '</div>';
            } else {
                const arg = unsavedDeliveredMaps.map(m => m.replace(/'/g, "\\\\'")).join('|||');
                const mapsTitleList = unsavedDeliveredMaps.join(', ');
                bHtml = '<div class="save-map-banner" id="save-map-banner-container">' + 
                        '<span>🗺️ Has descubierto nuevos mapas: <strong>' + mapsTitleList + '</strong>.</span>' +
                        '<button class="save-map-btn" onclick="Engine.saveMap(\\'' + arg + '\\')">💾 Guardar Mapas</button>' +
                        '</div>';
            }
        } else if (isMapPassage && !this.savedMaps.includes(name)) {
            bHtml = '<div class="save-map-banner" id="save-map-banner-container">' + 
                    '<span>🗺️ Has descubierto un nuevo mapa en esta sección.</span>' +
                    '<button class="save-map-btn" onclick="Engine.saveMap(\\'' + name.replace(/'/g, "\\\\'") + '\\')">💾 Guardar Mapa</button>' +
                    '</div>';
        }

        const isItemPassage = tagsList.includes('item');
        const deliveredItems = tagsList
            .filter(t => t.startsWith('itemlnk-'))
            .map(t => decodeURIComponent(t.substring(8)))
            .filter(Boolean);

        const unsavedDeliveredItems = deliveredItems.filter(iName => !this.savedItems.includes(iName));

        let itemBHtml = '';
        if (unsavedDeliveredItems.length > 0) {
            if (unsavedDeliveredItems.length === 1) {
                const targetItemName = unsavedDeliveredItems[0];
                itemBHtml = '<div class="save-map-banner" id="save-item-banner-container">' + 
                        '<span>🎒 Has obtenido el objeto: <strong>' + targetItemName + '</strong>.</span>' +
                        '<button class="save-map-btn" onclick="Engine.saveItem(\\'' + targetItemName.replace(/'/g, "\\\\'") + '\\')">🎒 Guardar en Inventario</button>' +
                        '</div>';
            } else {
                const arg = unsavedDeliveredItems.map(i => i.replace(/'/g, "\\\\'")).join('|||');
                const itemsTitleList = unsavedDeliveredItems.join(', ');
                itemBHtml = '<div class="save-map-banner" id="save-item-banner-container">' + 
                        '<span>🎒 Has obtenido nuevos objetos: <strong>' + itemsTitleList + '</strong>.</span>' +
                        '<button class="save-map-btn" onclick="Engine.saveItem(\\'' + arg + '\\')">🎒 Guardar en Inventario</button>' +
                        '</div>';
            }
        } else if (isItemPassage && !this.savedItems.includes(name)) {
            itemBHtml = '<div class="save-map-banner" id="save-item-banner-container">' + 
                    '<span>🎒 Has obtenido un nuevo objeto: <strong>' + name + '</strong>.</span>' +
                    '<button class="save-map-btn" onclick="Engine.saveItem(\\'' + name.replace(/'/g, "\\\\'") + '\\')">🎒 Guardar en Inventario</button>' +
                    '</div>';
        }

        const processedHtml = bHtml + itemBHtml + this.processPassageText(raw);
        const container = document.getElementById('passage-container');
        container.innerHTML = '<tw-passage>' + processedHtml + '</tw-passage>';
        window.scrollTo(0,0);
    },

    save() {
        localStorage.setItem('epub2twine_save_${ifid}', JSON.stringify({ 
            current: this.history[this.history.length-1],
            savedMaps: this.savedMaps,
            savedItems: this.savedItems,
            currentPassageLoopPath: this.currentPassageLoopPath
        }));
        this.showAlert("Partida Guardada", "Tu progreso actual ha sido guardado de forma segura en tu navegador.");
    },

    load() {
        const saved = JSON.parse(localStorage.getItem('epub2twine_save_${ifid}'));
        if (saved) {
            this.savedMaps = saved.savedMaps || [];
            this.savedItems = saved.savedItems || [];
            this.updateMapButtonVisibility();
            this.updateItemButtonVisibility();
            if (saved.currentPassageLoopPath) {
                this.currentPassageLoopPath = saved.currentPassageLoopPath;
                if (!this.currentPassageLoop && !this.isMuted) {
                    this.currentPassageLoop = new Audio(saved.currentPassageLoopPath);
                    this.currentPassageLoop.loop = true;
                    this.playAudioGracefully(this.currentPassageLoop);
                }
            }
            this.goTo(saved.current);
        }
    },

    restart() {
        this.showConfirm(
            "Reiniciar Aventura", 
            "¿Estás seguro de que deseas reiniciar la partida? Perderás todo tu progreso actual y volverás al inicio.",
            "Sí, reiniciar",
            "Cancelar"
        ).then((confirmed) => {
            if (confirmed) {
                try {
                    localStorage.removeItem('epub2twine_save_${ifid}');
                } catch(e) {}
                this.savedMaps = [];
                this.savedItems = [];
                this.history = [];
                if (this.currentPassageLoop) {
                    this.currentPassageLoop.pause();
                    this.currentPassageLoop = null;
                    this.currentPassageLoopPath = '';
                }
                this.init();
            }
        });
    }
};
window.onload = () => Engine.init();
</script>
</body>
</html>`;
}
