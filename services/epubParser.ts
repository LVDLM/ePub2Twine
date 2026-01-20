
import { EpubContent, TwinePassage } from '../types';

declare const JSZip: any;

function getPassageNameFromFilename(filename: string): string {
  // Eliminar extensiones y normalizar a minúsculas
  const cleanName = filename.replace(/\.(xhtml|html|htm)$/i, '').toLowerCase();
  
  // Patrón para finales complejos: 84f8 -> Párrafo84F8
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

  // Primera pasada: Mapear todos los archivos a nombres de pasajes amigables para Twine
  spineItemsIds.forEach((idref) => {
    if (!idref) return;
    const href = manifestItems[idref];
    if (!href) return;
    const filename = href.split('/').pop() || href;
    const pName = getPassageNameFromFilename(filename);
    hrefToPassageName[filename] = pName;
  });

  // Segunda pasada: Extraer contenido y transformar enlaces HTML <a> a macros de Twine [[...]]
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

      // 3. NUEVO: Detección inteligente de "Pasa a la página X" en texto plano
      doc.querySelectorAll('p').forEach(p => {
        // Solo procesamos si no contiene ya enlaces de Twine procesados arriba
        if (p.textContent && !p.textContent.includes('[[')) {
          const text = p.innerHTML;
          // Buscamos el patrón: Pasa a la página (numero) (punto opcional)
          const pageRegex = /Pasa a la página (\d+)(\.)?/gi;
          
          const newHtml = text.replace(pageRegex, (match, num) => {
            const pageNum = num;
            // Buscamos si existe algún archivo que contenga "epl" + número
            const targetFile = Object.keys(hrefToPassageName).find(fname => 
              fname.toLowerCase().includes(`epl${pageNum}`)
            );
            
            if (targetFile) {
              const targetName = hrefToPassageName[targetFile];
              return `[[${match}|${targetName}]]`;
            }
            return match;
          });
          
          if (newHtml !== text) {
            p.innerHTML = newHtml;
          }
        }
      });

      // Obtener el contenido del body limpio e inyectar el título con la clase .oculto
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

  // Pasaje de introducción con instrucciones del sistema
  if (passages.length > 0) {
    const firstPassageName = passages[0].name;
    const introPassage: TwinePassage = {
      id: 0,
      name: "Características de esta edición",
      content: `
        <h2 title="¡Atención!">¡Atención!</h2>

  <p class="salto25 asangre">Este libro pertenece a la colección «AVENTURA SIN FIN», de «DUNGEONS &amp; DRAGONS». Entre sus páginas encontrarás la emoción de vivir muchas aventuras en tierras y reinos fantásticos, poblados de dragones, orcos, halflings, elfos, magos, etc.</p>

  <p>Puedes leer el libro muchas veces y llegar a distintos finales, de modo que si tomas una decisión imprudente que te conduce a un fatal desenlace, retrocede al principio y comienza de nuevo.</p>

  <p>Este relato contiene muchas elecciones: las hay sencillas, sensatas, temerarias… e incluso muy peligrosas. Estas elecciones las encontrarás siempre al final de las páginas.</p>

  <p>Las páginas que no tengan elecciones debes leerlas normalmente, o sea, seguidas. Además, al final de cada libro encontrarás una relación y descripción de todos los seres extraños que aparecen en el relato.</p>
  
      <h2>Características de esta edición</h2>
<p>Esta es una edición interactiva y online que incluye un menú en el que encontrarás varios iconos.</p>
<ul>
    <li> 📒 abre el menú superior.</li>
    <li> 💾 guarda o 📁 carga tu progreso actual.</li>
    <li> 🔄 reinicia la historia desde el principio.</li>
    <li> 📖 cierra el menú de opciones.</li>
    <li> 📚 te devuelve a la biblioteca principal.</li>
</ul>

<p>Ten en cuenta que solo se guarda una partida: no hay vuelta atrás si tomas una decisión y guardas partida después.</p>

<p align=center>[[Comenzar la aventura|${firstPassageName}]]</p>`,
      tags: ["intro"],
      omitted: false
    };
    passages.unshift(introPassage);
  }

  return { title, author, passages, images: Array.from(foundImages) };
}
