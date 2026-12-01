
import { EpubContent, AppConfig, TwinePassage, DriveImageRef } from '../types';
import { extractDriveFileIdFromUrl } from './googleDrive';

export async function importTwineHtml(htmlText: string): Promise<{ data: EpubContent, config: AppConfig }> {
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlText, 'text/html');

  // 1. Extraer Metadatos básicos
  const title = doc.querySelector('title')?.textContent || "Proyecto Importado";
  const storyData = doc.querySelector('tw-storydata');
  
  // 2. Extraer Pasajes
  const passages: TwinePassage[] = [];
  const passageElements = doc.querySelectorAll('tw-passagedata');
  
  passageElements.forEach((el) => {
    const id = parseInt(el.getAttribute('pid') || '0');
    const name = el.getAttribute('name') || '';
    const tags = (el.getAttribute('tags') || '').split(' ').filter(t => t);
    let content = el.textContent || '';
    
    // El contenido en el HTML de Twine viene con entidades escapadas y saltos de línea literales
    // No necesitamos desescapar manualmente mucho porque .textContent ya lo hace, 
    // pero si el generador usó escapeForTwine, .textContent es suficiente.

    passages.push({
      id,
      name,
      content,
      tags,
      omitted: false
    });
  });

  // 3. Extraer Notas (Footnotes) desde el Script de Engine
  let footnotes: Record<number, string> = {};
  const scripts = doc.querySelectorAll('script');
  scripts.forEach(script => {
    const code = script.textContent || '';
    if (code.includes('footnotes:')) {
      const match = code.match(/footnotes:\s*(\{.*?\})/s);
      if (match) {
        try {
          footnotes = JSON.parse(match[1]);
        } catch (e) {
          console.error("Error al parsear notas importadas:", e);
        }
      }
    }
  });

  // 4. Extraer CSS Personalizado
  // Buscamos el bloque que contiene nuestro marcador o simplemente el bloque de estilo
  let customCss = "";
  const styleElement = doc.querySelector('style');
  if (styleElement) {
    const fullCss = styleElement.textContent || "";
    // Intentamos extraer solo la parte después de los estilos base si es posible,
    // o simplemente cargamos el CSS que haya para que el usuario lo vea.
    const cssParts = fullCss.split('/* ========== ESTILO PERSONALIZADO ========== */');
    customCss = cssParts.length > 1 ? cssParts[1].trim() : fullCss.trim();
  }

  // 5. Reconstruir Mapeo de Imágenes y referencias de Google Drive
  const imageMappings: Record<string, string> = {};
  const driveImages: Record<string, DriveImageRef> = {};
  const imagesFound = new Set<string>();
  
  passages.forEach(p => {
    // Buscamos patrones de imágenes en el contenido
    const imgRegex = /<img\s+src="([^"]+)"\s+alt="([^"]+)">/gi;
    let match;
    let newContent = p.content;
    
    while ((match = imgRegex.exec(p.content)) !== null) {
      const src = match[1];
      const internalName = match[2];
      imageMappings[internalName] = src;
      imagesFound.add(internalName);

      const driveFileId = extractDriveFileIdFromUrl(src);
      if (driveFileId) {
        driveImages[internalName] = {
          fileId: driveFileId,
          name: internalName,
          isPublic: true,
        };
      }
      
      // Restauramos el marcador [IMAGE:...] para el editor
      newContent = newContent.replace(match[0], `[IMAGE:${internalName}]`);
    }
    p.content = newContent;
  });

  const data: EpubContent = {
    title,
    author: "Importado",
    passages,
    footnotes,
    images: Array.from(imagesFound)
  };

  const config: AppConfig = {
    theme: 'custom',
    customCss: customCss || '/* CSS Importado */',
    imageMappings,
    driveImages,
    features: {
      useMenu: !!doc.querySelector('tw-sidebar'),
      useSaveSystem: true
    }
  };

  return { data, config };
}
