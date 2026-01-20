
import { EpubContent, TwinePassage } from '../types';

declare const JSZip: any;

function getPassageNameFromFilename(filename: string): string {
  // Eliminar extensiones y normalizar a minúsculas
  const cleanName = filename.replace(/\.(xhtml|html|htm)$/i, '').toLowerCase();
  
  // Si el archivo sigue la convención "epl", mantenemos el nombre exacto 
  // para que coincida con las referencias cruzadas automáticas.
  if (cleanName.startsWith('epl')) {
    return cleanName;
  }

  // Patrón para finales complejos: 84f8 -> Párrafo84F8 (si no es epl)
  const finalMatch = cleanName.match(/^(\d+)f(\d+)$/);
  if (finalMatch) {
    const pNum = finalMatch[1];
    const fNum = finalMatch[2];
    return `Párrafo${pNum}F${fNum}`;
  }
  
  // Patrón para secciones numéricas directas: 119 -> Párrafo 119
  const numericMatch = cleanName.match(/^(\d+)$/);
  if (numericMatch) {
    return `Párrafo ${numericMatch[1]}`;
  }

  // Fallback para nombres textuales: capitalizar primera letra
  return cleanName.charAt(0).toUpperCase() + cleanName.slice(1);
}

export async function parseEpub(file: File): Promise<EpubContent> {
  const zip = new JSZip();
  const content = await zip.loadAsync(file);
  
  const containerXmlStr = await content.file("META-INF/container.xml")?.async("text");
  if (!containerXmlStr) throw new Error("Archivo container.xml no encontrado en el EPUB.");
  
  const containerXml = new DOMParser().parseFromString(containerXmlStr, "text/xml");
  const opfPath = containerXml.querySelector("rootfile")?.getAttribute("full-path");
  if (!opfPath) throw new Error("No se pudo localizar el archivo OPF del manifiesto.");
  
  const opfDir = opfPath.includes('/') ? opfPath.substring(0, opfPath.lastIndexOf('/') + 1) : '';
  const opfStr = await content.file(opfPath)?.async("text");
  const opfXml = new DOMParser().parseFromString(opfStr || "", "text/xml");
  
  const title = opfXml.querySelector("title")?.textContent || "Libro Juego Interactivo";
  const author = opfXml.querySelector("creator")?.textContent || "Autor desconocido";
  
  const manifestItems: Record<string, string> = {};
  opfXml.querySelectorAll("manifest > item").forEach(item => {
    const id = item.getAttribute("id");
    const href = item.getAttribute("href");
    if (id && href) manifestItems[id] = href;
  });
  
  const spineItemsIds = Array.from(opfXml.querySelectorAll("spine > itemref"))
    .map(ref => ref.getAttribute("idref"));
    
  const passages: TwinePassage[] = [];
  const hrefToPassageName: Record<string, string> = {};
  const foundImages = new Set<string>();

  // Primera pasada: Mapear todos los archivos a nombres de pasajes
  spineItemsIds.forEach((idref) => {
    if (!idref) return;
    const href = manifestItems[idref];
    if (!href) return;
    const filename = href.split('/').pop() || href;
    const pName = getPassageNameFromFilename(filename);
    hrefToPassageName[filename] = pName;
  });

  // Segunda pasada: Extraer contenido y transformar enlaces
  for (let i = 0; i < spineItemsIds.length; i++) {
    const idref = spineItemsIds[i];
    if (!idref) continue;
    
    const href = manifestItems[idref];
    const fullPath = opfDir + href;
    const xhtmlStr = await content.file(fullPath)?.async("text");
    
    if (xhtmlStr) {
      const doc = new DOMParser().parseFromString(xhtmlStr, "text/html");
      const currentFilename = href.split('/').pop() || '';
      const passageName = hrefToPassageName[currentFilename] || `Pasaje ${i + 1}`;
      
      // 1. Procesamiento de Imágenes
      doc.querySelectorAll('img, image').forEach(img => {
        const src = img.getAttribute('src') || img.getAttribute('xlink:href') || '';
        const filename = src.split('/').pop() || src;
        if (filename) foundImages.add(filename);
        const marker = doc.createTextNode(`[IMAGE:${filename}]`);
        img.parentNode?.replaceChild(marker, img);
      });

      // 2. Procesamiento de Enlaces explícitos (<a>)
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

      // 3. Detección inteligente MULTI-ETIQUETA (p, li, span, etc)
      // Buscamos en todos los elementos que suelen contener texto
      doc.querySelectorAll('p, li, span, div, dt, dd').forEach(el => {
        // Obtenemos el HTML interno para poder reemplazar manteniendo otras estructuras
        let html = el.innerHTML;
        
        // Regex: insensible a mayúsculas, soporta cualquier espacio y el punto final opcional
        const pageRegex = /pasa\s+a\s+la\s+página\s+(\d+)(\s*\.)?/gi;
        
        const newHtml = html.replace(pageRegex, (match, num) => {
          const pageNum = num;
          
          // Buscamos un archivo que empiece por epl[Num]
          // Damos prioridad a nombres que tengan sufijos como "f7" sobre el nombre base
          const filenames = Object.keys(hrefToPassageName);
          
          // Intentar encontrar eplXf... primero (prioridad fragmento)
          let targetFile = filenames.find(fname => {
            const baseName = fname.replace(/\.(xhtml|html|htm)$/i, '').toLowerCase();
            return baseName.startsWith(`epl${pageNum}f`);
          });

          // Si no hay fragmento, buscar el base eplX
          if (!targetFile) {
            targetFile = filenames.find(fname => {
              const baseName = fname.replace(/\.(xhtml|html|htm)$/i, '').toLowerCase();
              return baseName === `epl${pageNum}`;
            });
          }
          
          if (targetFile) {
            const targetName = hrefToPassageName[targetFile];
            return `[[${match}|${targetName}]]`;
          }
          return match;
        });
        
        if (newHtml !== html) {
          el.innerHTML = newHtml;
        }
      });

      let bodyContent = `<h1 class="oculto">${passageName}</h1>\n` + doc.body.innerHTML;

      passages.push({
        id: i + 1,
        name: passageName,
        content: bodyContent,
        tags: [],
        omitted: false
      });
    }
  }

  // Pasaje de introducción
  if (passages.length > 0) {
    const firstPassageName = passages[0].name;
    const introPassage: TwinePassage = {
      id: 0,
      name: "Características de esta edición",
      content: `
        <h2 title="¡Atención!">¡Atención!</h2>
        <p class="salto25 asangre">Este libro pertenece a la colección «AVENTURA SIN FIN», de «DUNGEONS &amp; DRAGONS». Entre sus páginas encontrarás la emoción de vivir muchas aventuras en tierras y reinos fantásticos.</p>
        <p>Puedes leer el libro muchas veces y llegar a distintos finales.</p>
        <h2>Características de esta edición</h2>
        <p>Esta es una edición interactiva y online que incluye un menú en el que encontrarás varios iconos.</p>
        <ul>
            <li> 📒 abre el menú superior.</li>
            <li> 💾 guarda o 📁 carga tu progreso actual.</li>
            <li> 🔄 reinicia la historia.</li>
            <li> 📖 cierra el menú de opciones.</li>
            <li> 📚 te devuelve a la biblioteca principal.</li>
        </ul>
        <p align=center>[[Comenzar la aventura|${firstPassageName}]]</p>`,
      tags: ["intro"],
      omitted: false
    };
    passages.unshift(introPassage);
  }

  return { title, author, passages, images: Array.from(foundImages) };
}
