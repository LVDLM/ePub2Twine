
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

/**
 * IMPORTACIÓN DE PROYECTO: Parsea un HTML de Twine generado previamente
 */
export async function parseTwineHtml(html: string): Promise<EpubContent> {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");
  
  const title = doc.querySelector('title')?.textContent || "Proyecto Importado";
  const storyData = doc.querySelector('tw-storydata');
  const storyId = storyData?.getAttribute('ifid') || Math.random().toString(36).substring(2, 11);
  
  const passages: TwinePassage[] = [];
  const passageEls = doc.querySelectorAll('tw-passagedata');
  
  passageEls.forEach(el => {
    passages.push({
      id: parseInt(el.getAttribute('pid') || '0'),
      name: el.getAttribute('name') || 'Sin nombre',
      content: el.textContent || '',
      tags: (el.getAttribute('tags') || '').split(' ').filter(t => t),
      omitted: false
    });
  });

  // Intentar recuperar las notas del script
  let footnotes: Record<number, string> = {};
  const scripts = doc.querySelectorAll('script');
  scripts.forEach(s => {
    if (s.textContent?.includes('notas:')) {
      const match = s.textContent.match(/notas:\s*(\{.*?\})/s);
      if (match) {
        try {
          footnotes = JSON.parse(match[1]);
        } catch (e) {
          console.error("No se pudieron parsear las notas importadas");
        }
      }
    }
  });

  return { storyId, title, author: "Importado", passages, footnotes, images: [] };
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

async function parseByParagraphs(zip: JSZip, spine: string[], manifest: Record<string, string>, opfDir: string, title: string, author: string): Promise<EpubContent> {
  const storyId = Math.random().toString(36).substring(2, 11);
  const passages: TwinePassage[] = [];
  const footnotes: Record<number, string> = {};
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

  // Limpieza inicial agresiva
  fullHtml = fullHtml.replace(/<a[^>]*>\s*(<a[^>]*>.*?<\/a>)\s*<\/a>/gi, '$1');
  fullHtml = fullHtml.replace(/<a[^>]*>\s*<\/a>/gi, '');
  fullHtml = fullHtml.replace(/<b>\s*<\/b>/gi, '').replace(/<i>\s*<\/i>/gi, '').replace(/<strong>\s*<\/strong>/gi, '');

  const noisePatterns = ["La Búsqueda del Grial", "Grail Quest", title, author];
  noisePatterns.forEach(pattern => {
    if (pattern && pattern.length > 3) {
      const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`<(i|b|em|strong|span)[^>]*>\\s*${escaped}.*?<\\/\\1>\\s*(?:<br\\s*\\/?>|\\n|\\r)*`, 'gi');
      fullHtml = fullHtml.replace(regex, '');
    }
  });

  fullHtml = fullHtml.replace(/(\w+)-\s*(?:<br\s*\/?>|\n|\r)+\s*(\w+)/gi, '$1$2');
  fullHtml = fullHtml.replace(/(?:<br\s*\/?>\s*){3,}/gi, '<br/><br/>');

  const sectionRegex = /(?:^|[\n\r]|<br\s*\/?>|<p[^>]*>|<div>)\s*<(?:b|strong|h[1-6])(?:\s+id="([^"]*)")?\s*>\s*(\d+)\s*[.:]?\s*<\/(?:b|strong|h[1-6])>/gi;
  const sectionsFound: { index: number, length: number, num: string, id: string | null }[] = [];
  let m;
  while ((m = sectionRegex.exec(fullHtml)) !== null) {
    const tagStartIndex = m[0].indexOf('<');
    sectionsFound.push({ index: m.index + tagStartIndex, length: m[0].length - tagStartIndex, num: m[2], id: m[1] || null });
  }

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

  const introHtml = fullHtml.substring(0, sectionsFound[0]?.index || 0);
  if (introHtml.trim().length > 50) {
    passages.push({ id: 0, name: "Introducción", content: processContentLinks(introHtml, idToSection), tags: ["intro"] });
  }

  for (let i = 0; i < sectionsFound.length; i++) {
    const current = sectionsFound[i];
    const next = sectionsFound[i + 1];
    const start = current.index + current.length;
    const end = next ? next.index : fullHtml.length;
    
    let content = fullHtml.substring(start, end).trim();
    
    const noteMatch = content.match(/^(\d+)\s+([\s\S]+)$/);
    if (noteMatch && content.length < 500 && parseInt(noteMatch[1]) < 100) {
        footnotes[parseInt(noteMatch[1])] = noteMatch[2].replace(/<\/?[^>]+(>|$)/g, "");
        continue;
    }

    content = processContentLinks(content, idToSection);
    if (!passages.find(p => p.name === current.num)) {
      passages.push({ id: parseInt(current.num), name: current.num, content: `<h2 class="section-header">${current.num}</h2>\n` + content.trim(), tags: [] });
    }
  }

  return { storyId, title, author, passages, footnotes, images: Array.from(images) };
}

function processContentLinks(html: string, idMap: Record<string, string>): string {
  // Función interna para limpiar números que vienen con basura o etiquetas
  const getCleanNum = (txt: string) => {
    let clean = txt.replace(/<[^>]*>/g, '').trim();
    // Corregir OCR común (l o I por 1)
    clean = clean.replace(/(\d)[lI]/g, '$11').replace(/[lI](\d)/g, '1$1');
    return clean.match(/^\d+$/) ? clean : null;
  };

  // 1. Procesar primero los ANCLAJES (<a>) de forma prioritaria
  let processed = html.replace(/<a\s+href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (match, href, text) => {
    const anchorId = href.startsWith('#') ? href.substring(1) : href;
    const cleanNum = getCleanNum(text);
    
    if (cleanNum) return `[[${cleanNum}|${cleanNum}]]`;
    
    const target = idMap[anchorId];
    if (target) return `[[${text.replace(/<[^>]*>/g, '')}|${target}]]`;
    
    return text; // Si no es un número ni tiene ID, dejamos el texto pero luego quitaremos el tag <a>
  });

  // 2. Procesar TEXTO PLANO con palabras clave y soporte para etiquetas intermedias
  // Esta regex es muy potente: busca palabra clave + posible basura HTML + número + posible basura HTML
  const instructionRegex = /(dir[íi]gete|pasa|secci[óo]n|dirijas|ve|número)\s+(?:al?\s+)?(?:a\s+la\s+)?(?:<[^>]+>)*\s*(\d+)\s*(?:<[^>]+>)*/gi;
  processed = processed.replace(instructionRegex, (match, keyword, num) => {
    // Si ya está dentro de un enlace de Twine, no lo tocamos
    if (match.includes('[[')) return match;
    
    const label = match.replace(/<[^>]*>/g, '').trim();
    return `[[${label}|${num}]]`;
  });

  // 3. Procesar NOTAS (números aislados del 1 al 50)
  processed = processed.replace(/([a-záéíóúñ])(\d+)([\s,.:;]|$)/gi, (match, word, num, after) => {
    if (parseInt(num) < 50) return `${word}{{Nota ${num}}}${after}`;
    return match;
  });

  // 4. LIMPIEZA FINAL: Quitar todas las etiquetas <a> que no se convirtieron
  processed = processed.replace(/<a[^>]*>/gi, '').replace(/<\/a>/gi, '');
  // Quitar etiquetas vacías residuales
  processed = processed.replace(/<(b|i|strong|em|span)[^>]*>\s*<\/\1>/gi, '');
  
  return processed;
}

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
  return { storyId, title, author, passages, footnotes: {}, images: Array.from(images) };
}
