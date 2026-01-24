
import JSZip from 'jszip';
import { EpubContent, TwinePassage, ParsingMode } from '../types';

/* ==================================================================================
   UTILIDADES COMUNES
   ================================================================================== */

function getPassageNameFromFilename(filename: string): string {
  const cleanName = filename.replace(/\.(xhtml|html|htm)$/i, '').toLowerCase();
  
  if (cleanName.startsWith('epl')) return cleanName;

  const finalMatch = cleanName.match(/^(\d+)f(\d+)$/);
  if (finalMatch) return `Párrafo${finalMatch[1]}F${finalMatch[2]}`;
  
  const numericMatch = cleanName.match(/^(\d+)$/);
  if (numericMatch) return `Párrafo ${numericMatch[1]}`;

  return cleanName.charAt(0).toUpperCase() + cleanName.slice(1);
}

/**
 * Busca elementos en el árbol XML ignorando namespaces y mayúsculas/minúsculas.
 * Soluciona el problema de "Refs=0 / Manifest=0" en EPUBs con prefijos (opf:item) 
 * o mayúsculas (Item vs item).
 */
function findElements(doc: Document | Element, tagName: string): Element[] {
  // 1. Intento rápido estándar (sensible a mayúsculas en XML puro)
  const standard = doc.getElementsByTagName(tagName);
  if (standard.length > 0) return Array.from(standard);

  // 2. Búsqueda manual robusta (ignora prefijos y case)
  const all = doc.getElementsByTagName("*");
  const results: Element[] = [];
  const target = tagName.toLowerCase();
  
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    // localName es el nombre sin prefijo (ej: "item" en "opf:item").
    // Si no está disponible, usamos nodeName y limpiamos manualmente.
    const local = (el.localName || el.nodeName).split(':').pop() || "";
    
    if (local.toLowerCase() === target) {
      results.push(el);
    }
  }
  return results;
}

/**
 * Obtiene el texto de un nodo XML de forma segura
 */
function getXmlText(doc: Document | Element, tagName: string): string | null {
  const els = findElements(doc, tagName);
  return els.length > 0 ? els[0].textContent : null;
}

/**
 * Obtiene el texto de un archivo dentro del ZIP manejando errores de codificación
 */
async function safeGetZipText(zip: JSZip, path: string): Promise<string | undefined> {
  // 1. Intento directo
  let file = zip.file(path);
  if (file) return await file.async("text");

  // 2. Intento decodificado (espacios, acentos)
  const decodedPath = decodeURIComponent(path);
  file = zip.file(decodedPath);
  if (file) return await file.async("text");

  // 3. Intento insensible a mayúsculas (último recurso)
  const lowerPath = decodedPath.toLowerCase();
  const foundPath = Object.keys(zip.files).find(f => f.toLowerCase() === lowerPath);
  
  if (foundPath) return await zip.file(foundPath).async("text");
  
  return undefined;
}

/**
 * Función principal de entrada
 */
export async function parseEpub(file: File, mode: ParsingMode): Promise<EpubContent> {
  const zip = new JSZip();
  const content = await zip.loadAsync(file);
  
  // 1. Localizar el archivo OPF
  let opfPath = "";
  
  const containerXmlStr = await safeGetZipText(content, "META-INF/container.xml");
  if (containerXmlStr) {
    const containerXml = new DOMParser().parseFromString(containerXmlStr, "text/xml");
    const rootfiles = findElements(containerXml, "rootfile");
    if (rootfiles.length > 0) {
      opfPath = rootfiles[0].getAttribute("full-path") || "";
    }
  }

  // Fallback de emergencia si container.xml falla o no existe
  if (!opfPath) {
    const allFiles = Object.keys(content.files);
    opfPath = allFiles.find(f => f.toLowerCase().endsWith(".opf")) || "";
  }

  if (!opfPath) throw new Error("No se pudo localizar el archivo OPF (estructura EPUB no estándar).");

  // 2. Leer y parsear el OPF
  const opfStr = await safeGetZipText(content, opfPath);
  if (!opfStr) throw new Error(`No se pudo leer el archivo OPF en: ${opfPath}`);

  const opfDir = opfPath.includes('/') ? opfPath.substring(0, opfPath.lastIndexOf('/') + 1) : '';
  const opfXml = new DOMParser().parseFromString(opfStr, "text/xml");

  const title = getXmlText(opfXml, "title") || "Libro Juego Interactivo";
  const author = getXmlText(opfXml, "creator") || "Autor desconocido";
  
  // 3. Mapear Manifiesto (ID -> Path)
  const manifestItems: Record<string, string> = {};
  const items = findElements(opfXml, "item");
  
  items.forEach(item => {
    const id = item.getAttribute("id");
    const href = item.getAttribute("href");
    if (id && href) {
      manifestItems[id] = decodeURIComponent(href);
    }
  });
  
  // 4. Obtener orden de lectura (Spine)
  const itemrefs = findElements(opfXml, "itemref");
  let spineItemsIds = itemrefs
    .map(ref => ref.getAttribute("idref"))
    .filter(id => id !== null) as string[];

  // Fallback: Si el spine está vacío (error de parseo), usar todos los HTMLs del manifiesto
  if (spineItemsIds.length === 0) {
    console.warn("Spine vacío. Usando fallback de manifiesto.");
    spineItemsIds = items
      .filter(item => {
        const mediaType = item.getAttribute("media-type") || "";
        const href = item.getAttribute("href") || "";
        return mediaType.includes("html") || href.match(/\.(html|xhtml|htm)$/i);
      })
      .map(item => item.getAttribute("id"))
      .filter(id => id !== null) as string[];
  }

  // 5. Delegar a la estrategia seleccionada
  if (mode === 'paragraphs') {
    return parseByParagraphs(content, spineItemsIds, manifestItems, opfDir, title, author);
  } else {
    return parseByPages(content, spineItemsIds, manifestItems, opfDir, title, author);
  }
}

/* ==================================================================================
   ESTRATEGIA 1: MODO PÁGINAS (Original / Choose Your Own Adventure)
   ================================================================================== */

async function parseByPages(
  zipContent: JSZip, 
  spineItemsIds: (string | null)[], 
  manifestItems: Record<string, string>, 
  opfDir: string,
  title: string,
  author: string
): Promise<EpubContent> {
  
  const passages: TwinePassage[] = [];
  const hrefToPassageName: Record<string, string> = {};
  const foundImages = new Set<string>();

  // Mapa previo de nombres
  spineItemsIds.forEach((idref) => {
    if (!idref) return;
    const href = manifestItems[idref];
    if (!href) return;
    const filename = href.split('/').pop() || href;
    const pName = getPassageNameFromFilename(filename);
    hrefToPassageName[filename] = pName;
  });

  for (let i = 0; i < spineItemsIds.length; i++) {
    const idref = spineItemsIds[i];
    if (!idref) continue;
    
    const href = manifestItems[idref];
    const fullPath = opfDir + href;
    const xhtmlStr = await safeGetZipText(zipContent, fullPath);
    
    if (xhtmlStr) {
      const doc = new DOMParser().parseFromString(xhtmlStr, "text/html");
      const currentFilename = href.split('/').pop() || '';
      const passageName = hrefToPassageName[currentFilename] || `Pasaje ${i + 1}`;
      
      let nextPassageName = '';
      if (i < spineItemsIds.length - 1) {
          const nextIdRef = spineItemsIds[i + 1];
          if (nextIdRef && manifestItems[nextIdRef]) {
             nextPassageName = hrefToPassageName[manifestItems[nextIdRef].split('/').pop() || ''] || '';
          }
      }

      doc.querySelectorAll('img, image').forEach(img => {
        const src = img.getAttribute('src') || img.getAttribute('xlink:href') || '';
        const filename = src.split('/').pop() || src;
        if (filename) foundImages.add(filename);
        const marker = doc.createTextNode(`[IMAGE:${filename}]`);
        img.parentNode?.replaceChild(marker, img);
      });

      doc.querySelectorAll('a').forEach(anchor => {
        const rawHref = anchor.getAttribute('href') || '';
        const linkText = anchor.textContent?.trim() || 'Continuar aventura';
        const [targetPath] = rawHref.split('#');
        const targetFilename = targetPath.split('/').pop() || '';
        const targetName = hrefToPassageName[targetFilename];
        
        if (targetName) {
          anchor.replaceWith(doc.createTextNode(`[[${linkText}|${targetName}]]`));
        } else if (rawHref.startsWith('#')) {
          anchor.replaceWith(doc.createTextNode(`${linkText}`));
        }
      });

      const pageRegex = /(pasa|vuelve|ve|dir[íi]gete)\s+a\s+la\s+p[áa]gina\s+(\d+)(?:\s*\.)?/gi;
      const nextRegex = /pasa\s+a\s+la\s+p[áa]gina\s+siguiente(?:\s*\.)?/gi;
      const filenames = Object.keys(hrefToPassageName);
      
      const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
      const textNodes: Text[] = [];
      let currentNode;
      while (currentNode = walker.nextNode()) textNodes.push(currentNode as Text);

      textNodes.forEach(node => {
        let text = node.nodeValue || '';
        if (text.includes('[[')) return;

        let modified = false;

        if (nextPassageName && nextRegex.test(text)) {
            nextRegex.lastIndex = 0;
            text = text.replace(nextRegex, match => {
                modified = true;
                return `[[${match}|${nextPassageName}]]`;
            });
        }

        if (pageRegex.test(text)) {
          pageRegex.lastIndex = 0; 
          text = text.replace(pageRegex, (match, _, num) => {
            const pageNum = num;
            let targetFile = filenames.find(f => f.toLowerCase().replace(/\..+$/, '').startsWith(`epl${pageNum}f`));
            if (!targetFile) targetFile = filenames.find(f => f.toLowerCase().replace(/\..+$/, '') === `epl${pageNum}`);

            if (targetFile) {
              const targetName = hrefToPassageName[targetFile];
              modified = true;
              return `[[${match}|${targetName}]]`;
            }
            return match;
          });
        }

        if (modified) {
          const span = doc.createElement('span');
          span.innerHTML = text;
          node.parentNode?.replaceChild(span, node);
        }
      });

      let bodyContent = `<h1 class="oculto">${passageName}</h1>\n` + doc.body.innerHTML;
      passages.push({ id: i + 1, name: passageName, content: bodyContent, tags: [], omitted: false });
    }
  }

  addIntroPassage(passages);
  // Calculate a unique and stable ID for the book
  const storyId = btoa(unescape(encodeURIComponent(title + author))).substring(0, 16).replace(/[/+=]/g, '');
  return { storyId, title, author, passages, images: Array.from(foundImages) };
}

/* ==================================================================================
   ESTRATEGIA 2: MODO PÁRRAFOS (Fighting Fantasy / Rol)
   ================================================================================== */

async function parseByParagraphs(
  zipContent: JSZip, 
  spineItemsIds: (string | null)[], 
  manifestItems: Record<string, string>, 
  opfDir: string,
  title: string,
  author: string
): Promise<EpubContent> {
  
  const passages: TwinePassage[] = [];
  const foundImages = new Set<string>();
  
  // 1. Unificar todo el contenido HTML
  let fullHtmlContent = "";
  let filesProcessed = 0;

  for (const idref of spineItemsIds) {
    if (!idref) continue;
    const href = manifestItems[idref];
    if (!href) continue;

    const fullPath = opfDir ? (opfDir + href) : href;
    const xhtmlStr = await safeGetZipText(zipContent, fullPath);

    if (xhtmlStr) {
      filesProcessed++;
      const doc = new DOMParser().parseFromString(xhtmlStr, "text/html");
      
      doc.querySelectorAll('img, image').forEach(img => {
        const src = img.getAttribute('src') || img.getAttribute('xlink:href') || '';
        const filename = src.split('/').pop() || src;
        if (filename) foundImages.add(filename);
        const placeholder = document.createElement('span');
        placeholder.textContent = `[IMAGE:${filename}]`;
        img.parentNode?.replaceChild(placeholder, img);
      });

      fullHtmlContent += doc.body.innerHTML + "\n<br class='file-separator'>\n";
    }
  }
  
  if (filesProcessed === 0) {
      throw new Error(`No se pudo leer ningún archivo de contenido HTML. Estructura detectada: OPF=${opfDir}, Refs=${spineItemsIds.length}, Manifest=${Object.keys(manifestItems).length}`);
  }

  // 2. Buscar cabeceras de párrafo (Numeración)
  // Regex mejorada: Acepta <b>1</b>, <strong>1</strong>, <h2>1</h2>, <h3>1</h3>, etc.
  // Y verifica que después venga un salto de línea, párrafo nuevo o fin de bloque.
const headerRegex = /<\s*(?:b|strong|h[1-6])\s*[^>]*>\s*(\d+)\s*<\/\s*(?:b|strong|h[1-6])\s*>/gi;
  
  const matches = [...fullHtmlContent.matchAll(headerRegex)];

  if (matches.length === 0) {
    passages.push({
        id: 0,
        name: "Error de Formato",
        content: `
          <h2>No se detectaron pasajes numerados</h2>
          <p>Se procesaron ${filesProcessed} archivos correctamente, pero no se encontraron números de sección claros.</p>
          <p>Formatos aceptados: <b>1</b>&lt;br&gt;, &lt;h2&gt;1&lt;/h2&gt;, &lt;strong&gt;1&lt;/strong&gt;&lt;p&gt;...</p>
        `,
        tags: ["error-parsing"],
        omitted: false
    });
    const storyId = btoa(unescape(encodeURIComponent(title + author))).substring(0, 16).replace(/[/+=]/g, '');
    return { storyId, title, author, passages, images: Array.from(foundImages) };
  }

  // 3. Procesar Intro (texto antes del primer número)
  const firstMatchIndex = matches[0].index;
  if (firstMatchIndex !== undefined && firstMatchIndex > 0) {
    const introContent = fullHtmlContent.substring(0, firstMatchIndex);
    if (introContent.trim().length > 0) {
      passages.push({
        id: 0,
        name: "Introducción",
        content: cleanContent(processLinksInText(introContent)),
        tags: ["intro"],
        omitted: false
      });
    }
  }

  // 4. Procesar Pasajes
  for (let i = 0; i < matches.length; i++) {
    const currentMatch = matches[i];
    const passageNum = currentMatch[1];
    
    const startContentIndex = (currentMatch.index || 0) + currentMatch[0].length;
    
    const endContentIndex = (i < matches.length - 1) 
        ? matches[i + 1].index 
        : fullHtmlContent.length;

    let rawContent = fullHtmlContent.substring(startContentIndex, endContentIndex);
    
    let content = processLinksInText(rawContent);
    content = cleanContent(content);

    passages.push({
      id: parseInt(passageNum),
      name: passageNum,
      content: `<h2 class="passage-number">${passageNum}</h2>` + content,
      tags: [],
      omitted: false
    });
  }

  // 5. Enlace inicial
  if (!passages.find(p => p.id === 0)) {
     addIntroPassage(passages, matches[0][1]);
  } else {
     const intro = passages.find(p => p.name === "Introducción");
     if (intro) {
        const firstId = matches[0][1];
        const hasLink = intro.content.includes(`[[${firstId}]]`) || intro.content.includes(`|${firstId}]]`);
        if (!hasLink) {
           intro.content += `<br><br><p align="center">[[Comenzar la aventura|${firstId}]]</p>`;
        }
     }
  }

  // Calculate storyId for stable saving
  const storyId = btoa(unescape(encodeURIComponent(title + author))).substring(0, 16).replace(/[/+=]/g, '');
  return { storyId, title, author, passages, images: Array.from(foundImages) };
}

function cleanContent(html: string): string {
  const pageNumberRegex = /(?:<br[^>]*>|^)\s*\d+\s*(?:<br[^>]*>)/gi;
  return html.replace(pageNumberRegex, '<br/>');
}

function processLinksInText(html: string): string {
  const linkRegex = /(?:pasa|ve|vuelve|dir[íi]gete|consulta|turo|n[úu]mero|secci[óo]n|p[áa]gina)\s+(?:a\s+la\s+(?:secci[óo]n|p[áa]gina)\s+)?(?:al?)\s*(?:<[^>]+>)*\s*(\d+)\s*(?:<[^>]+>)*/gi;

  return html.replace(linkRegex, (match, num) => {
    const cleanLabel = match.replace(/<[^>]+>/g, '').trim();
    return `[[${cleanLabel}|${num}]]`;
  });
}

function addIntroPassage(passages: TwinePassage[], firstLinkTarget?: string) {
  if (passages.length > 0 && passages[0].id !== 0) {
    const target = firstLinkTarget || passages[0].name;
    const introPassage: TwinePassage = {
      id: 0,
      name: "Inicio",
      content: `
        <h2 title="¡Atención!">¡Bienvenido!</h2>
        <p>Este libro interactivo ha sido convertido automáticamente.</p>
        <p>Usa el menú superior para guardar tu progreso, reiniciar o cambiar opciones.</p>
        <p align=center>[[Comenzar la aventura|${target}]]</p>`,
      tags: ["intro"],
      omitted: false
    };
    passages.unshift(introPassage);
  }
}
