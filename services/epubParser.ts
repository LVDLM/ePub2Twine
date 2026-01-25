import JSZip from 'jszip';
import { EpubContent, TwinePassage, ParsingMode } from '../types';

/* ==================================================================================
   UTILIDADES COMUNES
   ================================================================================== */

function sanitizeXml(xmlStr: string): string {
  xmlStr = xmlStr.replace(/&(?!(#\d+|#x[\da-fA-F]+|lt|gt|amp|quot|apos);)/g, '&amp;');
  xmlStr = xmlStr.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
  xmlStr = xmlStr.replace(/(\s\w+)=([^\s">][^\s>]*)/g, '$1="$2"');
  return xmlStr;
}

async function safeGetZipText(zip: JSZip, path: string): Promise<string | undefined> {
  let file = zip.file(path) || zip.file(decodeURIComponent(path));
  if (!file) {
    const lowerPath = path.toLowerCase();
    const foundPath = Object.keys(zip.files).find(f => f.toLowerCase() === lowerPath);
    file = foundPath ? zip.file(foundPath) : null;
  }
  return file ? await file.async("text") : undefined;
}

export async function parseEpub(file: File, mode: ParsingMode): Promise<EpubContent> {
  const zip = new JSZip();
  const content = await zip.loadAsync(file);
  let opfPath = "";
  
  const containerStr = await safeGetZipText(content, "META-INF/container.xml");
  if (containerStr) {
    const containerXml = new DOMParser().parseFromString(containerStr, "application/xml");
    const rootfiles = containerXml.getElementsByTagName("rootfile");
    if (rootfiles.length > 0) opfPath = rootfiles[0].getAttribute("full-path") || "";
  }
  
  if (!opfPath) opfPath = Object.keys(content.files).find(f => f.toLowerCase().endsWith(".opf")) || "";
  if (!opfPath) throw new Error("No se encontró el archivo OPF.");

  let opfStr = await safeGetZipText(content, opfPath);
  if (!opfStr) throw new Error("Error leyendo OPF.");
  const opfDir = opfPath.includes('/') ? opfPath.substring(0, opfPath.lastIndexOf('/') + 1) : '';
  const opfXml = new DOMParser().parseFromString(sanitizeXml(opfStr), "application/xml");

  const title = opfXml.getElementsByTagName("dc:title")[0]?.textContent || "Libro Juego";
  const author = opfXml.getElementsByTagName("dc:creator")[0]?.textContent || "Autor Desconocido";
  
  const manifest: Record<string, string> = {};
  Array.from(opfXml.getElementsByTagName("item")).forEach(item => {
    const id = item.getAttribute("id");
    const href = item.getAttribute("href");
    if (id && href) manifest[id] = decodeURIComponent(href);
  });
  
  const spine = Array.from(opfXml.getElementsByTagName("itemref"))
    .map(ref => ref.getAttribute("idref"))
    .filter(id => id !== null) as string[];

  if (mode === 'paragraphs') {
    return parseByParagraphs(content, spine, manifest, opfDir, title, author);
  } else {
    return parseByPages(content, spine, manifest, opfDir, title, author);
  }
}

/* ==================================================================================
   ESTRATEGIA 2: MODO PÁRRAFOS (Grail Quest / Fighting Fantasy)
   ================================================================================== */

async function parseByParagraphs(zip: JSZip, spine: string[], manifest: Record<string, string>, opfDir: string, title: string, author: string): Promise<EpubContent> {
  const storyId = Math.random().toString(36).substring(2, 11);
  const passages: TwinePassage[] = [];
  const images = new Set<string>();
  let fullHtml = "";

  for (const id of spine) {
    const href = manifest[id];
    const html = await safeGetZipText(zip, opfDir + href);
    if (html) {
      const doc = new DOMParser().parseFromString(html, "text/html");
      doc.querySelectorAll('img, image').forEach(img => {
        const src = img.getAttribute('src') || img.getAttribute('xlink:href') || '';
        const imgName = src.split('/').pop() || '';
        if (imgName) images.add(imgName);
        const marker = doc.createElement('span');
        marker.textContent = `[IMAGE:${imgName}]`;
        img.replaceWith(marker);
      });
      fullHtml += doc.body.innerHTML + "\n";
    }
  }

  // --- 1. LIMPIEZA DE RUIDO Y ESTRUCTURAS ---

  // Eliminar etiquetas anidadas de anclas que rompen el texto (<a><a>Texto</a></a> -> Texto)
  fullHtml = fullHtml.replace(/<a[^>]*>\s*(<a[^>]*>.*?<\/a>)\s*<\/a>/gi, '$1');
  fullHtml = fullHtml.replace(/<a[^>]*>\s*<\/a>/gi, ''); // Anclas vacías

  // Números de página: –9–, -10-, etc.
  fullHtml = fullHtml.replace(/(?:<br\s*\/?>|\n|\r)\s*(?:<[^>]+>)*\s*[–-]\s*\d+\s*[–-]\s*(?:<\/[^>]+>)*\s*(?=<br\s*\/?>|\n|\r|$)/gi, '');

  // Títulos de serie
  const noisePatterns = ["La Búsqueda del Grial", "Grail Quest", title, author];
  noisePatterns.forEach(pattern => {
    if (pattern && pattern.length > 3) {
      const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`<(i|b|em|strong|span)[^>]*>\\s*${escaped}.*?<\\/\\1>\\s*(?:<br\\s*\\/?>|\\n|\\r)*`, 'gi');
      fullHtml = fullHtml.replace(regex, '');
    }
  });

  // Limpieza de anclas IDs para que no interfieran
  fullHtml = fullHtml.replace(/<a\s+id="([^"]*)"[^>]*>\s*<(b|strong|h[1-6])>\s*(\d+)\s*<\/\2>\s*<\/a>/gi, '<$2 id="$1">$3</$2>');

  // --- 2. RECONSTRUCCIÓN DE FLUJO ---
  fullHtml = fullHtml.replace(/(\w+)-\s*(?:<br\s*\/?>|\n|\r)+\s*(\w+)/gi, '$1$2');
  fullHtml = fullHtml.replace(/([a-záéíóúñ0-9,])\s*(?:<br\s*\/?>|\n|\r|\s|<[^>]*>\s*<\/[^>]*>)+\s*([a-záéíóúñ])/gi, '$1 $2');
  fullHtml = fullHtml.replace(/(?:<br\s*\/?>\s*){3,}/gi, '<br/><br/>');

  // --- 3. DETECCIÓN DE SECCIONES ---
  const sectionRegex = /(?:^|[\n\r]|<br\s*\/?>|<p[^>]*>|<div>)\s*<(?:b|strong|h[1-6])(?:\s+id="([^"]*)")?\s*>\s*(\d+)\s*[.:]?\s*<\/(?:b|strong|h[1-6])>/gi;
  const sectionsFound: { index: number, length: number, num: string, id: string | null }[] = [];
  let m;
  while ((m = sectionRegex.exec(fullHtml)) !== null) {
    const tagStartIndex = m[0].indexOf('<');
    sectionsFound.push({ 
      index: m.index + tagStartIndex, 
      length: m[0].length - tagStartIndex, 
      num: m[2], 
      id: m[1] || null 
    });
  }

  if (sectionsFound.length === 0) throw new Error("No se detectaron secciones numeradas.");

  const idToSection: Record<string, string> = {};
  for (let i = 0; i < sectionsFound.length; i++) {
    const current = sectionsFound[i];
    const next = sectionsFound[i + 1];
    const rangeEnd = next ? next.index : fullHtml.length;
    const chunk = fullHtml.substring(Math.max(0, current.index - 50), rangeEnd);
    const idMatches = chunk.matchAll(/id="([^"]+)"/gi);
    for (const idMatch of idMatches) {
      if (!idToSection[idMatch[1]]) idToSection[idMatch[1]] = current.num;
    }
    if (current.id) idToSection[current.id] = current.num;
  }

  // --- 4. GENERACIÓN DE PASAJES ---
  const introHtml = fullHtml.substring(0, sectionsFound[0].index);
  if (introHtml.trim().length > 50) {
    passages.push({
      id: 0,
      name: "Introducción",
      content: processContentLinks(introHtml, idToSection) + `<br/><br/><p align="center">[[Comenzar aventura|1]]</p>`,
      tags: ["intro"]
    });
  }

  for (let i = 0; i < sectionsFound.length; i++) {
    const current = sectionsFound[i];
    const next = sectionsFound[i + 1];
    const start = current.index + current.length;
    const end = next ? next.index : fullHtml.length;
    
    let content = fullHtml.substring(start, end);
    content = processContentLinks(content, idToSection);
    
    content = content.replace(/^[\s.a-z0-9/<>]*<\/a>/i, ''); 
    content = content.replace(/^(?:<br\s*\/?>|\s|&nbsp;|[.:])+/gi, '');
    
    const hasLinks = content.includes('[[');
    if (!hasLinks && next && (parseInt(next.num) === parseInt(current.num) + 1)) {
       content += `\n\n<p align="center">[[Continúa|${next.num}]]</p>`;
    }

    if (!passages.find(p => p.name === current.num)) {
      passages.push({
        id: parseInt(current.num),
        name: current.num,
        content: `<h2 class="section-header">${current.num}</h2>\n` + content.trim(),
        tags: []
      });
    }
  }

  return { storyId, title, author, passages, images: Array.from(images) };
}

function processContentLinks(html: string, idMap: Record<string, string>): string {
  // Función mejorada para corregir OCR sin romper frases
  const fixOcrNum = (txt: string) => {
    let clean = txt.replace(/<[^>]*>/g, '').trim();
    // Solo corregir si parece ser un número (máximo 4 caracteres tras limpiar)
    if (clean.length > 0 && clean.length <= 4) {
        clean = clean.replace(/(\d)[lI]/g, '$11').replace(/[lI](\d)/g, '1$1');
        clean = clean.replace(/\s+/g, '');
    }
    return clean;
  };

  // 1. Convertir anclas <a> con contenido a enlaces de Twine
  let processed = html.replace(/<a\s+href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (match, href, text) => {
    const anchorId = href.startsWith('#') ? href.substring(1) : href;
    const cleanLabel = fixOcrNum(text);
    
    // Si es un número puro
    const numMatch = cleanLabel.match(/^\d+$/);
    if (numMatch) return `[[${cleanLabel}|${numMatch[0]}]]`;
    
    // Si apunta a un ID conocido
    const target = idMap[anchorId];
    if (target) return `[[${text.replace(/<[^>]*>/g, '')}|${target}]]`;
    
    // Si el texto del enlace contiene un número (ej: "74 y probar...")
    const labelNum = text.replace(/<[^>]*>/g, '').match(/\d+/);
    if (labelNum) return `[[${text.replace(/<[^>]*>/g, '')}|${labelNum[0]}]]`;

    return text; // Si no es un enlace a sección, devolvemos el texto limpio
  });

  // 2. Enlaces de texto plano (pasa al 123...)
  const plainLinkRegex = /(?:dir[íi]gete\s+al?\s+|pasa\s+al?\s+|secci[óo]n\s+)(\d+)/gi;
  processed = processed.replace(plainLinkRegex, (match, num) => {
    if (match.includes('[[')) return match;
    return `[[${match}|${num}]]`;
  });

  // 3. Separar pies de foto de las imágenes
  processed = processed.replace(/(\[IMAGE:.*?\]\])([\s\S]*?)(?=<br|<p|<\/div|$)/gi, (match, img, text) => {
    if (!text.trim()) return match;
    return `${img}<br/>${text.trim()}`;
  });

  // 4. LIMPIEZA FINAL DE BASURA HTML
  processed = processed.replace(/<\/a>/gi, ''); // Borrar etiquetas </a> huérfanas
  processed = processed.replace(/<a[^>]*>/gi, ''); // Borrar etiquetas <a> de apertura huérfanas
  processed = processed.replace(/<b>\s*<\/b>/gi, '');
  processed = processed.replace(/<i>\s*<\/i>/gi, '');
  
  return processed;
}

/* ==================================================================================
   ESTRATEGIA 1: MODO PÁGINAS (Novela Estándar)
   ================================================================================== */
async function parseByPages(zip: JSZip, spine: string[], manifest: Record<string, string>, opfDir: string, title: string, author: string): Promise<EpubContent> {
  const storyId = Math.random().toString(36).substring(2, 11);
  const passages: TwinePassage[] = [];
  const images = new Set<string>();
  
  for (let i = 0; i < spine.length; i++) {
    const href = manifest[spine[i]];
    const html = await safeGetZipText(zip, opfDir + href);
    if (html) {
      const doc = new DOMParser().parseFromString(html, "text/html");
      const name = href.split('/').pop()?.replace(/\..+$/, '').toUpperCase() || `P${i}`;
      passages.push({ id: i + 1, name, content: doc.body.innerHTML, tags: [] });
    }
  }
  return { storyId, title, author, passages, images: Array.from(images) };
}
