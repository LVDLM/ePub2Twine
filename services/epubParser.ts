
import { EpubContent, TwinePassage, ConversionMode } from '../types';

declare const JSZip: any;

/**
 * Función auxiliar para limpiar nombres de archivos en modo páginas
 */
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

  return { title, author, passages, images: Array.from(foundImages) };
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
    
    doc.querySelectorAll('a').forEach(anchor => {
      const rawHref = anchor.getAttribute('href') || '';
      const linkText = anchor.textContent?.trim() || 'Continuar';
      const targetFilename = rawHref.split('#')[0].split('/').pop() || '';
      const targetName = hrefToPassageName[targetFilename];
      if (targetName) anchor.replaceWith(doc.createTextNode(`[[${linkText}|${targetName}]]`));
    });

    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    let node;
    while (node = walker.nextNode()) {
      let text = node.nodeValue || '';
      if (pageRegex.test(text)) {
        const newText = text.replace(pageRegex, (match, verb, num) => {
          const target = Object.keys(hrefToPassageName).find(k => k.includes(`epl${num}`));
          return target ? `[[${match}|${hrefToPassageName[target]}]]` : match;
        });
        node.nodeValue = newText;
      }
    }

    passages.push({
      id: i + 1,
      name: passageName,
      content: `<h1 class="oculto">${passageName}</h1>\n` + doc.body.innerHTML,
      tags: [],
      omitted: false
    });
  });

  return passages;
}

/**
 * Lógica de Extracción de Secciones Numeradas mejorada
 * Basada en patrón específico: (separador) + <b>numero</b> + <br>
 */
async function processParagraphsMode(files: { filename: string, doc: Document }[]): Promise<TwinePassage[]> {
  const passages: TwinePassage[] = [];

  // 1. Concatenar todo el HTML de los cuerpos.
  const fullHtml = files.map(f => f.doc.body.innerHTML).join('\n');

  // 2. Patrón de regex para identificar cabeceras de sección.
  // Busca:
  // - Un separador previo (Inicio de texto, <br>, fin de párrafo/div)
  // - Seguido de negrita con número (1 a 4 dígitos)
  // - Seguido de <br>
  const sectionPattern = /(?:^|<br\s*\/?>|<\/p>|<\/div>)\s*<(?:b|strong)[^>]*>(\d{1,4})<\/(?:b|strong)>\s*<br\s*\/?>/gi;
  
  const matches: { number: string; index: number; fullMatch: string }[] = [];
  let match;
  
  while ((match = sectionPattern.exec(fullHtml)) !== null) {
    matches.push({
      number: match[1],
      index: match.index,
      fullMatch: match[0]
    });
  }

  // Identificar IDs válidos para enlazar
  const validIds = new Set(matches.map(m => m.number));

  // Caso: No se encontraron secciones
  if (matches.length === 0) {
     if (fullHtml.trim()) {
        passages.push({
          id: 0,
          name: "Inicio",
          content: processSectionContent(fullHtml, new Set()),
          tags: [],
          omitted: false
        });
     }
     return passages;
  }

  // 3. Extraer Preámbulo (texto antes de la primera sección)
  if (matches[0].index > 0) {
    const preambleHtml = fullHtml.substring(0, matches[0].index);
    if (preambleHtml.trim()) {
      passages.push({
        id: 0,
        name: "Inicio",
        content: processSectionContent(preambleHtml, validIds),
        tags: [],
        omitted: false
      });
    }
  }

  // 4. Extraer Secciones
  for (let i = 0; i < matches.length; i++) {
    const current = matches[i];
    const next = matches[i + 1];
    
    // El contenido comienza justo después de la coincidencia completa (que incluye la cabecera)
    // current.fullMatch = (separador) + <b>NUM</b> + <br>
    const startIndex = current.index + current.fullMatch.length;
    const endIndex = next ? next.index : fullHtml.length;
    
    let content = fullHtml.substring(startIndex, endIndex);

    // Recuperación de etiquetas de cierre:
    // Si la SIGUIENTE sección comienza con un cierre (</p>, </div>) que fue capturado por su regex,
    // ese cierre pertenece estructuralmente al final de la sección ACTUAL.
    if (next) {
        const nextSeparatorMatch = next.fullMatch.match(/^(?:<br\s*\/?>|<\/p>|<\/div>)/i);
        if (nextSeparatorMatch) {
            // Añadimos ese fragmento al final de la sección actual para cerrar el bloque
            content += nextSeparatorMatch[0];
        }
    }
    
    // Procesamos el contenido para generar enlaces y limpiar
    const processedContent = processSectionContent(content, validIds);

    passages.push({
      id: parseInt(current.number),
      name: current.number,
      content: `<h2>${current.number}</h2>\n` + processedContent,
      tags: [],
      omitted: false
    });
  }

  return passages;
}

function processSectionContent(html: string, validIds: Set<string>): string {
  if (!html) return "";

  // Usamos DOMParser para manipular el HTML de forma segura y normalizada
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  // A. Convertir enlaces <a> existentes
  doc.querySelectorAll('a').forEach(anchor => {
    const text = anchor.textContent?.trim();
    if (text && validIds.has(text)) {
      anchor.replaceWith(doc.createTextNode(`[[${text}]]`));
    } else {
      anchor.replaceWith(doc.createTextNode(text || ""));
    }
  });

  let processedHtml = doc.body.innerHTML;

  // B. Detectar referencias de texto: "al 20", "sección 5"
  const movementRegex = /\b(al|a la|el|secci[oó]n|n[uú]mero|pas[ao]s?)\s+(\d+)\b/gi;
  processedHtml = processedHtml.replace(movementRegex, (match, prefix, num) => {
    if (validIds.has(num)) return `${prefix} [[${num}]]`;
    return match;
  });

  // C. Detectar opciones en negrita dentro del texto: "ve al <b>300</b>"
  // Solo si es una negrita "simple" (sin otros atributos complejos que rompan la regex)
  // y contiene el número.
  processedHtml = processedHtml.replace(/<(?:b|strong)[^>]*>\s*(\d+)\s*<\/(?:b|strong)>/gi, (match, num) => {
    if (validIds.has(num)) return ` [[${num}]]`;
    return match;
  });

  return processedHtml;
}
