
import { EpubContent, TwinePassage, ConversionMode } from '../types';

// Use the global JSZip instance from the script tag in index.html
declare const JSZip: any;

function getPageNameFromFilename(filename: string): string {
  const cleanName = filename.replace(/\.(xhtml|html|htm)$/i, '').toLowerCase();
  if (cleanName.startsWith('epl')) return cleanName;
  const numericMatch = cleanName.match(/^(\d+)$/);
  if (numericMatch) return `Párrafo ${numericMatch[1]}`;
  return cleanName.charAt(0).toUpperCase() + cleanName.slice(1);
}

export async function parseEpub(file: File, mode: ConversionMode): Promise<EpubContent> {
  if (typeof JSZip === 'undefined') {
    throw new Error("JSZip library not loaded. Please check your internet connection.");
  }

  const zip = new JSZip();
  
  // Reading as ArrayBuffer is more robust than passing the File object directly to loadAsync
  let arrayBuffer: ArrayBuffer;
  try {
    arrayBuffer = await file.arrayBuffer();
  } catch (e) {
    throw new Error("Error reading the file as ArrayBuffer.");
  }

  let content;
  try {
    content = await zip.loadAsync(arrayBuffer);
  } catch (e) {
    console.error("JSZip error:", e);
    throw new Error("The file is not a valid EPUB or is corrupted (JSZip: Can't find end of central directory).");
  }
  
  const containerXmlStr = await content.file("META-INF/container.xml")?.async("text");
  if (!containerXmlStr) throw new Error("Archivo container.xml no encontrado. ¿Es este un ePub válido?");
  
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

function isParagraphNumber(el: Element): string | null {
  const text = el.textContent?.trim() || "";
  const match = text.match(/^(\d+)$/);
  if (!match) return null;
  const num = match[1];

  // Headings h1-h6
  const isHeading = /^(H1|H2|H3|H4|H5|H6)$/i.test(el.nodeName);
  // Bold tags anywhere inside or the element itself is bold
  const hasBoldTag = el.querySelector('b, strong') !== null || /^(B|STRONG)$/i.test(el.nodeName);
  // Font classes like class="font2", or class containing "font"
  const hasFontClass = el.className?.includes('font') || el.querySelector('[class*="font"]') !== null;
  // Style strings for weight or size
  const styleStr = el.getAttribute('style') || "";
  const isBoldStyle = styleStr.toLowerCase().includes('bold') || styleStr.toLowerCase().includes('font-weight');
  const isLargeStyle = styleStr.toLowerCase().includes('font-size') || styleStr.toLowerCase().includes('large');

  if (isHeading || hasBoldTag || hasFontClass || isBoldStyle || isLargeStyle) {
    return num;
  }
  return null;
}

async function processPagesMode(files: { filename: string, doc: Document }[]): Promise<TwinePassage[]> {
  const passages: TwinePassage[] = [];
  const hrefToPassageName: Record<string, string> = {};
  const validPageNumbers = new Set<string>();
  const pageNumberToPassageName: Record<string, string> = {};

  // First pass: Build page mappings and find paragraph numbers in all files
  files.forEach((f, i) => {
    const filePassageName = getPageNameFromFilename(f.filename) || `Página ${i + 1}`;
    hrefToPassageName[f.filename] = filePassageName;

    // We scan the document body elements for paragraph numbers
    const childNodes = Array.from(f.doc.body.children);
    childNodes.forEach(child => {
      const num = isParagraphNumber(child);
      if (num) {
        validPageNumbers.add(num);
        pageNumberToPassageName[num] = num; // Split segments are named after their number
      }
    });
  });

  const pageRegex = /(pasa|vuelve|ve|dir[íi]gete)\s+a\s+la\s+p[áa]gina\s+(\d+)/gi;

  // Second pass: Process each file
  files.forEach((f, i) => {
    const doc = f.doc;
    const passageName = hrefToPassageName[f.filename] || `Página ${i + 1}`;

    // 1. Remove elements like headers that match passageName or have digits only
    const headers = doc.querySelectorAll('h1, h2, h3, h4, h5, h6');
    headers.forEach(h => {
      const hText = h.textContent?.trim().toLowerCase();
      if (hText === passageName.toLowerCase() || hText === f.filename.replace(/\..*$/, '').toLowerCase()) {
        h.remove();
      }
    });

    // 2. Process anchors
    const anchors = Array.from(doc.querySelectorAll('a'));
    anchors.forEach((anchor) => {
      const rawHref = anchor.getAttribute('href') || '';
      const linkText = anchor.textContent?.trim() || 'Continuar';
      const targetFilename = rawHref.split('#')[0].split('/').pop() || '';
      let targetName = hrefToPassageName[targetFilename];

      if (targetName) {
        // Prioritize linking to a specific page if the link text mentions page numbers
        const textMatch = linkText.match(pageRegex);
        if (textMatch) {
          pageRegex.lastIndex = 0;
          const regMatch = pageRegex.exec(linkText);
          if (regMatch) {
            const num = regMatch[2];
            if (pageNumberToPassageName[num]) {
              targetName = pageNumberToPassageName[num];
            }
          }
        }

        const marker = doc.createElement('tw-link-placeholder');
        marker.setAttribute('data-text', linkText);
        marker.setAttribute('data-target', targetName);
        anchor.replaceWith(marker);
      }
    });

    // 3. Process page links in text nodes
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
          if (pageNumberToPassageName[num]) {
            return `[[${match}|${pageNumberToPassageName[num]}]]`;
          }
          const target = Object.keys(hrefToPassageName).find(k => k.toLowerCase().includes(`epl${num}`));
          return target ? `[[${match}|${hrefToPassageName[target]}]]` : match;
        });
        if (newText !== text) textNode.nodeValue = newText;
      }
    });

    // 4. Resolve placeholders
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

    // 5. Partition the body children into sections based on detected paragraph numbers!
    const childNodes = Array.from(doc.body.children);
    const sections: { name: string; elements: Element[] }[] = [];
    let currentSectionElements: Element[] = [];
    let currentSectionName = passageName;

    childNodes.forEach(child => {
      const num = isParagraphNumber(child);
      if (num) {
        // Start a new section segment
        if (currentSectionElements.length > 0 || currentSectionName !== passageName) {
          sections.push({ name: currentSectionName, elements: [...currentSectionElements] });
        }
        currentSectionName = num;
        currentSectionElements = [];
      } else {
        currentSectionElements.push(child);
      }
    });

    if (currentSectionElements.length > 0 || sections.length === 0) {
      sections.push({ name: currentSectionName, elements: [...currentSectionElements] });
    }

    // Push all split segments as separate passages
    sections.forEach(sec => {
      // Create a temporary container to serialize elements
      const tempDoc = new DOMParser().parseFromString('<body></body>', 'text/html');
      sec.elements.forEach(el => {
        tempDoc.body.appendChild(tempDoc.importNode(el, true));
      });

      passages.push({
        id: passages.length + 1,
        name: sec.name,
        content: processSectionContent(tempDoc.body.innerHTML, validPageNumbers),
        tags: [],
        omitted: false
      });
    });
  });

  return passages;
}

async function processParagraphsMode(files: { filename: string, doc: Document }[]): Promise<TwinePassage[]> {
  const passages: TwinePassage[] = [];
  const fullHtml = files.map(f => f.doc.body.innerHTML).join('\n');
  const sectionPattern = /(?:(?:^|<br\s*\/?>|<\/p>|<\/div>)\s*<(?:b|strong)[^>]*>(\d{1,4})<\/(?:b|strong)>\s*<br\s*\/?>|<p[^>]*>\s*<span class="font8">(\d+)<\/span>\s*<\/p>)/gi;
  
  const matches: { number: string; index: number; fullMatch: string }[] = [];
  let match;
  while ((match = sectionPattern.exec(fullHtml)) !== null) {
    const num = match[1] || match[2];
    matches.push({ number: num, index: match.index, fullMatch: match[0] });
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

  // 1. LIMPIEZA INICIAL Y NORMALIZACIÓN DE ARTEFACTOS
  let cleaned = html
    // Corregir palabras partidas (guiones al final de línea)
    .replace(/(\w+)\s*-\s*<br\s*\/?>\s*(\w+)/gi, '$1$2')
    .replace(/(\w+)\s*-\s*\n\s*(\w+)/gi, '$1$2')
    // Elimina artefactos de numeración de página y títulos repetitivos
    .replace(/(?:<br\s*\/?>\s*)*[–-]\s*\d+\s*[–-](?:\s*<br\s*\/?>)*/g, '')
    .replace(/(?:<br\s*\/?>\s*)*La Búsqueda del Grial I – El Castillo de las Sombras(?:\s*<br\s*\/?>)*/gi, '')
    .replace(/<p[^>]*>\s*([–-]\s*\d+\s*[–-]|La Búsqueda del Grial I – El Castillo de las Sombras)\s*<\/p>/gi, '')
    .replace(/<p[^>]*>\s*<span class="font8">\d+<\/span>\s*<\/p>/gi, '')
    .replace(/<p[^>]*>\s*(?:<br\s*\/?>|&nbsp;|\s)*<\/p>/gi, '');

  // 2. DETECCIÓN DE SALTOS DE LÍNEA ERRÓNEOS (STITCHING)
  // Si un salto de línea NO va precedido por puntuación final (. ? ! » ” …) 
  // y va seguido de una minúscula, lo convertimos en un espacio.
  // También manejamos saltos múltiples.
  cleaned = cleaned.replace(/([a-zA-Z0-9áéíóúñÁÉÍÓÚÑ,;])\s*(?:<br\s*\/?>\s*|\n\s*)+\s*([a-zà-ÿñ])/g, '$1 $2');

  // 3. NORMALIZACIÓN DE ESPACIADO
  // Colapsamos 3 o más saltos en solo 2 para mantener la separación de párrafos limpia.
  cleaned = cleaned.replace(/(?:<br\s*\/?>\s*){3,}/gi, '<br/><br/>');

  const parser = new DOMParser();
  const doc = parser.parseFromString(cleaned, 'text/html');

  // Convertir etiquetas de bloque a saltos de línea dobles
  const blockElements = Array.from(doc.querySelectorAll('p, div, blockquote'));
  blockElements.forEach(el => {
    let next = el.nextSibling;
    let hasTrailingBr = false;
    if (next && (next.nodeName === 'BR' || (next.nodeType === Node.TEXT_NODE && next.nodeValue?.trim() === "" && next.nextSibling?.nodeName === 'BR'))) {
      hasTrailingBr = true;
    }

    if (!hasTrailingBr) {
      const br1 = doc.createElement('br');
      const br2 = doc.createElement('br');
      el.after(br1);
      br1.after(br2);
    }

    while (el.firstChild) {
      el.before(el.firstChild);
    }
    el.remove();
  });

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

  // Limpiar el HTML final: convertir <br> a \n para el editor textarea
  let finalContent = doc.body.innerHTML
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/&nbsp;/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return finalContent;
}
