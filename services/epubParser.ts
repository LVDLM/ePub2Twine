
import { EpubContent, TwinePassage } from '../types';

declare const JSZip: any;

function getPassageNameFromFilename(filename: string): string {
  const cleanName = filename.replace(/\.(xhtml|html|htm)$/i, '').toLowerCase();
  
  // Patrón para finales: 84f8 -> Párrafo84F8 (Sin espacio, según solicitud)
  const finalMatch = cleanName.match(/^(\d+)f(\d+)$/);
  if (finalMatch) {
    const pNum = finalMatch[1];
    const fNum = finalMatch[2];
    return `Párrafo${pNum}F${fNum}`;
  }
  
  // Patrón para párrafos numéricos: 119 -> Párrafo 119 (Con espacio)
  const numericMatch = cleanName.match(/^(\d+)$/);
  if (numericMatch) {
    return `Párrafo ${numericMatch[1]}`;
  }

  // Fallback: Capitalizar primera letra
  return cleanName.charAt(0).toUpperCase() + cleanName.slice(1);
}

export async function parseEpub(file: File): Promise<EpubContent> {
  const zip = new JSZip();
  const content = await zip.loadAsync(file);
  
  const containerXmlStr = await content.file("META-INF/container.xml")?.async("text");
  if (!containerXmlStr) throw new Error("Falta container.xml");
  
  const containerXml = new DOMParser().parseFromString(containerXmlStr, "text/xml");
  const opfPath = containerXml.querySelector("rootfile")?.getAttribute("full-path");
  if (!opfPath) throw new Error("No se encontró el archivo OPF");
  
  const opfDir = opfPath.includes('/') ? opfPath.substring(0, opfPath.lastIndexOf('/') + 1) : '';
  const opfStr = await content.file(opfPath)?.async("text");
  const opfXml = new DOMParser().parseFromString(opfStr || "", "text/xml");
  
  const title = opfXml.querySelector("title")?.textContent || "Libro Juego";
  const author = opfXml.querySelector("creator")?.textContent || "Anónimo";
  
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

  // Primera pasada: mapear todos los archivos a nombres de pasajes
  spineItemsIds.forEach((idref) => {
    if (!idref) return;
    const href = manifestItems[idref];
    if (!href) return;
    const filename = href.split('/').pop() || href;
    const pName = getPassageNameFromFilename(filename);
    hrefToPassageName[filename] = pName;
  });

  // Segunda pasada: extraer contenido y transformar enlaces
  for (let i = 0; i < spineItemsIds.length; i++) {
    const idref = spineItemsIds[i];
    if (!idref) continue;
    
    const href = manifestItems[idref];
    const fullPath = opfDir + href;
    const xhtmlStr = await content.file(fullPath)?.async("text");
    
    if (xhtmlStr) {
      const doc = new DOMParser().parseFromString(xhtmlStr, "text/html");
      const passageName = hrefToPassageName[href.split('/').pop() || ''] || `Pasaje ${i + 1}`;
      
      // Manejar imágenes
      doc.querySelectorAll('img, image').forEach(img => {
        const src = img.getAttribute('src') || img.getAttribute('xlink:href') || '';
        const filename = src.split('/').pop() || src;
        if (filename) foundImages.add(filename);
        const marker = doc.createTextNode(`[IMAGE:${filename}]`);
        img.parentNode?.replaceChild(marker, img);
      });

      // Manejar enlaces
      doc.querySelectorAll('a').forEach(anchor => {
        const rawHref = anchor.getAttribute('href') || '';
        const linkText = anchor.textContent?.trim() || 'Continuar';
        const [targetFile] = rawHref.split('#');
        const targetFilename = targetFile.split('/').pop() || '';
        const targetName = hrefToPassageName[targetFilename];
        
        if (targetName) {
          anchor.replaceWith(doc.createTextNode(`[[${linkText}->${targetName}]]`));
        }
      });

      // Limpiar el HTML
      let bodyContent = doc.body.innerHTML;

      passages.push({
        id: i + 1,
        name: passageName,
        content: bodyContent,
        tags: [],
        omitted: false
      });
    }
  }

  // Insertar pasaje de características al inicio como plantilla
  const firstRealPassageName = passages.length > 0 ? passages[0].name : "Inicio";
  const introPassage: TwinePassage = {
    id: 0,
    name: "Características de esta edición",
    content: `<h2>Características de esta edición</h2>
<p>Esta es una edición interactiva y online que incluye un menú en el que encontrarás varios iconos.</p>
<ul>
    <li> 📖 abre el menú.</li>
    <li> 🔇 y 🔊 activa o desactiva el sonido de fondo.</li>
    <li> 💾 y 📁 guarda o carga la partida guardada.</li>
    <li> 🔄 reinicia la partida.</li>
    <li> 📒 cierra el menú.</li>
    <li> 📚 te devuelve a la biblioteca.</li>
</ul>

[[Comenzar la aventura->${firstRealPassageName}]]`,
    tags: ["intro"],
    omitted: false
  };

  passages.unshift(introPassage);

  return { title, author, passages, images: Array.from(foundImages) };
}
