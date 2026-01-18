
import { EpubContent, TwinePassage } from '../types';

declare const JSZip: any;

function getPassageNameFromFilename(filename: string): string {
  const cleanName = filename.replace(/\.(xhtml|html|htm)$/i, '').toLowerCase();
  
  // Patrón para finales: 84f08 -> Párrafo84F8 (Sin espacio)
  const finalMatch = cleanName.match(/^(\d+)f(\d+)$/);
  if (finalMatch) {
    const pNum = parseInt(finalMatch[1], 10);
    const fNum = parseInt(finalMatch[2], 10);
    return `Párrafo${pNum}F${fNum}`;
  }
  
  // Patrón para párrafos numéricos: 119 -> Párrafo 119 (Con espacio)
  const numericMatch = cleanName.match(/^(\d+)$/);
  if (numericMatch) {
    return `Párrafo ${numericMatch[1]}`;
  }

  // Fallback
  return cleanName.charAt(0).toUpperCase() + cleanName.slice(1);
}

export async function parseEpub(file: File): Promise<EpubContent> {
  const zip = new JSZip();
  const content = await zip.loadAsync(file);
  
  const containerXmlStr = await content.file("META-INF/container.xml")?.async("text");
  if (!containerXmlStr) throw new Error("Missing container.xml");
  
  const containerXml = new DOMParser().parseFromString(containerXmlStr, "text/xml");
  const opfPath = containerXml.querySelector("rootfile")?.getAttribute("full-path");
  if (!opfPath) throw new Error("Could not find OPF path");
  
  const opfDir = opfPath.substring(0, opfPath.lastIndexOf('/') + 1);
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

  spineItemsIds.forEach((idref) => {
    if (!idref) return;
    const href = manifestItems[idref];
    if (!href) return;
    const filename = href.split('/').pop() || href;
    const pName = getPassageNameFromFilename(filename);
    hrefToPassageName[filename] = pName;
    hrefToPassageName[href] = pName;
  });

  for (let i = 0; i < spineItemsIds.length; i++) {
    const idref = spineItemsIds[i];
    if (!idref) continue;
    
    const href = manifestItems[idref];
    const fullPath = opfDir + href;
    const xhtmlStr = await content.file(fullPath)?.async("text");
    
    if (xhtmlStr) {
      const doc = new DOMParser().parseFromString(xhtmlStr, "text/html");
      const passageName = hrefToPassageName[href.split('/').pop() || ''] || `Pasaje ${i + 1}`;
      
      doc.querySelectorAll('img, image').forEach(img => {
        const src = img.getAttribute('src') || img.getAttribute('xlink:href') || '';
        const filename = src.split('/').pop() || src;
        if (filename) foundImages.add(filename);
        const marker = doc.createTextNode(`\n[IMAGE:${filename}]\n`);
        img.parentNode?.replaceChild(marker, img);
      });

      doc.querySelectorAll('a').forEach(anchor => {
        const rawHref = anchor.getAttribute('href') || '';
        const linkText = anchor.textContent?.trim() || 'Continuar';
        const [targetFile] = rawHref.split('#');
        const targetFilename = targetFile.split('/').pop() || '';
        const targetName = hrefToPassageName[targetFilename] || hrefToPassageName[targetFile];
        
        if (targetName) {
          anchor.replaceWith(doc.createTextNode(`[[${linkText}->${targetName}]]`));
        }
      });

      passages.push({
        id: i + 1,
        name: passageName,
        content: doc.body.innerHTML,
        tags: [],
        omitted: false
      });
    }
  }

  return { title, author, passages, images: Array.from(foundImages) };
}
