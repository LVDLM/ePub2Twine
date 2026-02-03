
import { EpubContent, TwinePassage, ConversionMode } from '../types';

declare const JSZip: any;

function getPageNameFromFilename(filename: string): string {
  const cleanName = filename.replace(/\.(xhtml|html|htm)$/i, '').toLowerCase();
  if (cleanName.startsWith('epl')) return cleanName;
  const numericMatch = cleanName.match(/^(\d+)$/);
  if (numericMatch) return `Párrafo ${numericMatch[1]}`;
  return cleanName.charAt(0).toUpperCase() + cleanName.slice(1);
}

export async function parseEpub(file: File, mode: ConversionMode): Promise<EpubContent> {
  const zip = new JSZip();
  const content = await zip.loadAsync(file);
  
  const containerXmlStr = await content.file("META-INF/container.xml")?.async("text");
  if (!containerXmlStr) throw new Error("Archivo container.xml no encontrado.");
  
  const containerXml = new DOMParser().parseFromString(containerXmlStr, "text/xml");
  const opfPath = containerXml.querySelector("rootfile")?.getAttribute("full-path");
  if (!opfPath) throw new Error("No se pudo localizar el archivo OPF.");
  
  const opfDir = opfPath.includes('/') ? opfPath.substring(0, opfPath.lastIndexOf('/') + 1) : '';
  const opfStr = await content.file(opfPath)?.async("text");
  const opfXml = new DOMParser().parseFromString(opfStr || "", "text/xml");
  
  const title = opfXml.querySelector("title")?.textContent || "Libro Juego";
  const author = opfXml.querySelector("creator")?.textContent || "Autor desconocido";
  
  const manifestItems: Record<string, string> = {};
  opfXml.querySelectorAll("manifest > item").forEach(item => {
    const id = item.getAttribute("id");
    const href = item.getAttribute("href");
    if (id && href) manifestItems[id] = href;
  });
  
  const spineItemsIds = Array.from(opfXml.querySelectorAll("spine > itemref")).map(ref => ref.getAttribute("idref"));
  const files: { filename: string, doc: Document }[] = [];
  
  for (const idref of spineItemsIds) {
    if (!idref) continue;
    const href = manifestItems[idref];
    if (!href) continue;
    const fullPath = opfDir + href;
    const xhtmlStr = await content.file(fullPath)?.async("text");
    if (xhtmlStr) {
      const doc = new DOMParser().parseFromString(xhtmlStr, "text/html");
      files.push({ filename: href.split('/').pop() || href, doc });
    }
  }

  const foundImages = new Set<string>();
  files.forEach(({ doc }) => {
    doc.querySelectorAll('img, image').forEach(img => {
      const src = img.getAttribute('src') || img.getAttribute('xlink:href') || '';
      const filename = src.split('/').pop() || src;
      if (filename) foundImages.add(filename);
      const marker = doc.createTextNode(`[IMAGE:${filename}]`);
      img.parentNode?.replaceChild(marker, img);
    });
  });

  const passages = mode === 'pages' 
    ? await processPagesMode(files) 
    : await processParagraphsMode(files);

  return { title, author, passages, footnotes: {}, images: Array.from(foundImages) };
}

async function processPagesMode(files: { filename: string, doc: Document }[]): Promise<TwinePassage[]> {
  const passages: TwinePassage[] = [];
  const hrefToPassageName: Record<string, string> = {};

  files.forEach(f => {
    hrefToPassageName[f.filename] = getPageNameFromFilename(f.filename);
  });

  const pageRegex = /(pasa|vuelve|ve|dir[íi]gete)\s+a\s+la\s+p[áa]gina\s+(\d+)/gi;

  files.forEach((f, i) => {
    const doc = f.doc;
    const passageName = hrefToPassageName[f.filename] || `Página ${i + 1}`;

    const headers = doc.querySelectorAll('h1, h2, h3, h4, h5, h6');
    headers.forEach(h => {
      const hText = h.textContent?.trim().toLowerCase();
      if (hText === passageName.toLowerCase() || hText === f.filename.replace(/\..*$/, '').toLowerCase()) {
        h.remove();
      }
    });
    
    const anchors = Array.from(doc.querySelectorAll('a'));
    anchors.forEach((anchor) => {
      const rawHref = anchor.getAttribute('href') || '';
      const linkText = anchor.textContent?.trim() || 'Continuar';
      const targetFilename = rawHref.split('#')[0].split('/').pop() || '';
      const targetName = hrefToPassageName[targetFilename];
      
      if (targetName) {
        const marker = doc.createElement('tw-link-placeholder');
        marker.setAttribute('data-text', linkText);
        marker.setAttribute('data-target', targetName);
        anchor.replaceWith(marker);
      }
    });

    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    let node;
    const textNodes: Text[] = [];
    while (node = walker.nextNode()) {
      textNodes.push(node as Text);
    }
    
    textNodes.forEach(textNode => {
      const text = textNode.nodeValue || '';
      if (pageRegex.test(text)) {
        const newText = text.replace(pageRegex, (match, verb, num) => {
          const target = Object.keys(hrefToPassageName).find(k => k.toLowerCase().includes(`epl${num}`));
          return target ? `[[${match}|${hrefToPassageName[target]}]]` : match;
        });
        if (newText !== text) textNode.nodeValue = newText;
      }
    });

    doc.querySelectorAll('tw-link-placeholder').forEach(placeholder => {
      const t = placeholder.getAttribute('data-text');
      const target = placeholder.getAttribute('data-target');
      
      let suffix = "";
      const next = placeholder.nextSibling;
      if (next && next.nodeType === Node.TEXT_NODE) {
        const nextText = next.nodeValue || "";
        if (nextText.length > 0 && /^[a-zA-Z0-9áéíóúÁÉÍÓÚñÑ]/.test(nextText)) {
          suffix = " ";
        }
      }
      
      placeholder.replaceWith(doc.createTextNode(`[[${t}|${target}]]${suffix}`));
    });

    passages.push({
      id: i + 1,
      name: passageName,
      content: processSectionContent(doc.body.innerHTML, new Set()),
      tags: [],
      omitted: false
    });
  });

  return passages;
}

async function processParagraphsMode(files: { filename: string, doc: Document }[]): Promise<TwinePassage[]> {
  const passages: TwinePassage[] = [];
  const fullHtml = files.map(f => f.doc.body.innerHTML).join('\n');
  const sectionPattern = /(?:^|<br\s*\/?>|<\/p>|<\/div>)\s*<(?:b|strong)[^>]*>(\d{1,4})<\/(?:b|strong)>\s*<br\s*\/?>/gi;
  
  const matches: { number: string; index: number; fullMatch: string }[] = [];
  let match;
  while ((match = sectionPattern.exec(fullHtml)) !== null) {
    matches.push({ number: match[1], index: match.index, fullMatch: match[0] });
  }

  const validIds = new Set(matches.map(m => m.number));

  if (matches.length === 0) {
     if (fullHtml.trim()) {
        passages.push({ id: 0, name: "Inicio", content: processSectionContent(fullHtml, new Set()), tags: [], omitted: false });
     }
     return passages;
  }

  if (matches[0].index > 0) {
    const preambleHtml = fullHtml.substring(0, matches[0].index);
    if (preambleHtml.trim()) {
      passages.push({ id: 0, name: "Inicio", content: processSectionContent(preambleHtml, validIds), tags: [], omitted: false });
    }
  }

  for (let i = 0; i < matches.length; i++) {
    const current = matches[i];
    const next = matches[i + 1];
    const startIndex = current.index + current.fullMatch.length;
    const endIndex = next ? next.index : fullHtml.length;
    let content = fullHtml.substring(startIndex, endIndex);

    if (next) {
        const nextSeparatorMatch = next.fullMatch.match(/^(?:<br\s*\/?>|<\/p>|<\/div>)/i);
        if (nextSeparatorMatch) content += nextSeparatorMatch[0];
    }
    
    const processedContent = processSectionContent(content, validIds);
    passages.push({
      id: parseInt(current.number),
      name: current.number,
      content: processedContent,
      tags: [],
      omitted: false
    });
  }

  return passages;
}

function processSectionContent(html: string, validIds: Set<string>): string {
  if (!html) return "";

  // 1. LIMPIEZA AGRESIVA DE ARTEFACTOS PDF
  // Eliminamos el texto y los saltos de línea (br) que los rodean para evitar huecos enormes.
  let cleaned = html
    // Elimina –3– o -3- y sus saltos de línea circundantes
    .replace(/(?:<br\s*\/?>\s*)*[–-]\s*\d+\s*[–-](?:\s*<br\s*\/?>)*/g, '')
    // Elimina el título de pie de página y sus saltos de línea circundantes
    .replace(/(?:<br\s*\/?>\s*)*La Búsqueda del Grial I – El Castillo de las Sombras(?:\s*<br\s*\/?>)*/gi, '')
    // Elimina párrafos que contienen (o contenían tras la limpieza) estos artefactos
    .replace(/<p[^>]*>\s*([–-]\s*\d+\s*[–-]|La Búsqueda del Grial I – El Castillo de las Sombras)\s*<\/p>/gi, '')
    // Limpieza final de etiquetas que hayan quedado vacías o solo con espacios/br
    .replace(/<p[^>]*>\s*(?:<br\s*\/?>|&nbsp;|\s)*<\/p>/gi, '')
    .replace(/<i[^>]*>\s*(?:<br\s*\/?>|&nbsp;|\s)*<\/i>/gi, '')
    // Colapsa múltiples saltos de línea seguidos en uno solo
    .replace(/(?:<br\s*\/?>\s*){2,}/gi, '<br/>');

  const parser = new DOMParser();
  const doc = parser.parseFromString(cleaned, 'text/html');

  const headers = doc.querySelectorAll('h1, h2, h3, h4, h5, h6');
  headers.forEach(h => {
    const txt = h.textContent?.trim();
    if (txt && /^\d+$/.test(txt)) h.remove();
  });

  // Procesar enlaces existentes
  doc.querySelectorAll('a').forEach(anchor => {
    const text = anchor.textContent?.trim();
    if (text && validIds.has(text)) {
      const marker = doc.createElement('tw-link-placeholder');
      marker.setAttribute('data-text', text);
      anchor.replaceWith(marker);
    } else {
      anchor.replaceWith(doc.createTextNode(text || ""));
    }
  });

  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  let node;
  const movementRegex = /\b(al|a la|el|secci[oó]n|n[uú]mero|pas[ao]s?)\s+(\d+)\b/gi;

  const textNodes: Text[] = [];
  while (node = walker.nextNode()) {
    textNodes.push(node as Text);
  }

  textNodes.forEach(textNode => {
    const text = textNode.nodeValue || '';
    let newText = text.replace(movementRegex, (match, prefix, num) => {
      if (validIds.has(num)) {
        return `${prefix} [[${num}]]`;
      }
      return match;
    });
    if (newText !== text) textNode.nodeValue = newText;
  });

  // Convertir números en negrita a enlaces
  doc.querySelectorAll('b, strong').forEach(el => {
    const text = el.textContent?.trim();
    if (text && /^\d+$/.test(text) && validIds.has(text)) {
      let suffix = "";
      const next = el.nextSibling;
      if (next && next.nodeType === Node.TEXT_NODE) {
        const nextText = next.nodeValue || "";
        if (nextText.length > 0 && /^[a-zA-Z0-9áéíóúÁÉÍÓÚñÑ]/.test(nextText)) {
          suffix = " ";
        }
      }
      el.replaceWith(doc.createTextNode(`[[${text}]]${suffix}`));
    }
  });

  // Resolver marcadores de posición de enlaces
  doc.querySelectorAll('tw-link-placeholder').forEach(placeholder => {
    const t = placeholder.getAttribute('data-text');
    let suffix = "";
    const next = placeholder.nextSibling;
    if (next && next.nodeType === Node.TEXT_NODE) {
      const nextText = next.nodeValue || "";
      if (nextText.length > 0 && /^[a-zA-Z0-9áéíóúÁÉÍÓÚñÑ]/.test(nextText)) {
        suffix = " ";
      }
    }
    placeholder.replaceWith(doc.createTextNode(`[[${t}]]${suffix}`));
  });

  return doc.body.innerHTML;
}
