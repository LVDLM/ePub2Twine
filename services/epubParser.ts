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

  // 1. Limpieza de encabezados recurrentes
  const recurringHeaders = ["La Búsqueda del Grial", "Grail Quest", title, author];
  recurringHeaders.forEach(header => {
    if (header && header.length > 4) {
      const escaped = header.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const headerRegex = new RegExp(`<(i|b|strong|em)>\\s*${escaped}.*?<\\/\\1>\\s*(?:<br\\s*\\/?>|\\n|\\r)*`, 'gi');
      fullHtml = fullHtml.replace(headerRegex, '');
    }
  });

  // 2. Unificación de líneas rotas por maquetación física
  // Busca: palabra o coma + saltos de línea + espacios/tabs + letra minúscula
  // Esto une frases como "no <br/><br/> recuperarás"
  fullHtml = fullHtml.replace(/([a-záéíóúñ0-9,])\s*(?:<br\s*\/?>|\n|\r)+\s*([a-záéíóúñ])/gi, '$1 $2');
  
  // 3. Corregir palabras cortadas con guion (ej: "dis- <br/> puesto" -> "dispuesto")
  fullHtml = fullHtml.replace(/(\w+)-\s*(?:<br\s*\/?>|\n|\r)+\s*(\w+)/gi, '$1$2');

  // Limpieza inicial de saltos de página numéricos y anclas envolventes
  fullHtml = fullHtml.replace(/<br\s*\/?>\s*–?\s*\d+\s*–?\s*<br\s*\/?>/gi, '<br/>');
  fullHtml = fullHtml.replace(/<a\s+id="([^"]*)"[^>]*>\s*<(b|strong|h[1-6])>\s*(\d+)\s*<\/\2>\s*<\/a>/gi, '<$2 id="$1">$3</$2>');

  // 4. Localizar Secciones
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

  // 5. Mapeo Global de IDs -> Sección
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

  // 6. Generar Pasajes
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
    
    // Limpieza de restos de etiquetas al inicio y espacios sobrantes
    content = content.replace(/^[\s.a-z0-9/<>]*<\/a>/i, ''); 
    content = content.replace(/^(?:<br\s*\/?>|\s|&nbsp;|[.:])+/gi, '');
    
    // Continuidad Automática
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
  const fixOcrNum = (txt: string) => {
    let clean = txt.replace(/<[^>]*>/g, '').trim();
    clean = clean.replace(/(\d)[lI]/g, '$11').replace(/[lI](\d)/g, '1$1');
    if (clean.toLowerCase() === '3l') clean = '31';
    if (clean.toLowerCase() === '1l') clean = '11';
    return clean.replace(/\s+/g, '');
  };

  let processed = html.replace(/<a\s+href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (match, href, text) => {
    const anchorId = href.startsWith('#') ? href.substring(1) : href;
    const cleanLabel = fixOcrNum(text);
    
    const numMatch = cleanLabel.match(/^\d+$/);
    if (numMatch) return `[[${cleanLabel}|${numMatch[0]}]]`;
    
    const target = idMap[anchorId];
    if (target) return `[[${cleanLabel || target}|${target}]]`;
    
    const anyNum = cleanLabel.match(/\d+/);
    if (anyNum) return `[[${cleanLabel}|${anyNum[0]}]]`;
    
    return cleanLabel; 
  });

  const plainLinkRegex = /(?:dir[íi]gete\s+al?\s+|pasa\s+al?\s+|secci[óo]n\s+)(\d+)/gi;
  processed = processed.replace(plainLinkRegex, (match, num) => {
    if (match.includes('[[')) return match;
    return `[[${match}|${num}]]`;
  });

  processed = processed.replace(/<a\s+id="[^"]*"\s*\/?>/gi, ''); 
  processed = processed.replace(/<a>\s*<\/a>/gi, '');
  processed = processed.replace(/<b>\s*<\/b>/gi, '');
  processed = processed.replace(/<br\s*\/?>\s*<br\s*\/?>\s*<br\s*\/?>/gi, '<br/><br/>');
  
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
