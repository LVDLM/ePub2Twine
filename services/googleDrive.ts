import { clearDriveAccessToken } from './firebase';

export const DRIVE_APP_FOLDER_NAME = 'ePub2Twine - Imágenes';
export const DRIVE_GENERAL_FOLDER_LABEL = 'Carpeta General';

export interface DriveFolder {
  id: string;
  name: string;
}

export interface DriveImageFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  createdTime?: string;
  shared?: boolean;
  webViewLink?: string;
  parents?: string[];
  folderId?: string;
  folderName?: string;
  permissions?: Array<{ id: string; type: string; role: string }>;
}

export class DriveAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DriveAuthError';
  }
}

async function driveFetch(url: string, accessToken: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${accessToken}`);

  const response = await fetch(url, {
    ...init,
    headers,
  });

  if (response.status === 401) {
    clearDriveAccessToken();
    throw new DriveAuthError('Tu sesión de Google Drive ha caducado. Vuelve a conectar Google Drive para continuar.');
  }

  return response;
}

export function getDrivePublicUrl(fileId: string): string {
  return `https://lh3.googleusercontent.com/d/${fileId}`;
}

export function extractDriveFileIdFromUrl(url: string): string | null {
  if (!url) return null;
  const lhMatch = url.match(/https?:\/\/lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/);
  if (lhMatch) return lhMatch[1];
  const driveIdMatch = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (url.includes('drive.google.com') && driveIdMatch) return driveIdMatch[1];
  const fileDMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fileDMatch) return fileDMatch[1];
  return null;
}

export function sanitizeDriveFolderName(rawName: string): string {
  const cleaned = rawName.replace(/[/\\?%*:|"<>]/g, '_').trim();
  return (cleaned || 'Proyecto sin título').slice(0, 100);
}

export async function getOrCreateFolder(
  accessToken: string,
  folderName: string,
  parentId?: string
): Promise<string> {
  const escapedName = folderName.replace(/'/g, "\\'");
  const parentClause = parentId ? ` and '${parentId}' in parents` : '';
  const q = encodeURIComponent(
    `name='${escapedName}' and mimeType='application/vnd.google-apps.folder' and trashed=false${parentClause}`
  );
  const searchRes = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&spaces=drive`,
    accessToken
  );

  if (!searchRes.ok) {
    const errText = await searchRes.text();
    throw new Error(`No se pudo consultar la carpeta en Google Drive: ${errText}`);
  }

  const searchJson = await searchRes.json();
  if (searchJson.files && searchJson.files.length > 0) {
    return searchJson.files[0].id;
  }

  const bodyPayload: { name: string; mimeType: string; parents?: string[] } = {
    name: folderName,
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentId) {
    bodyPayload.parents = [parentId];
  }

  const createRes = await driveFetch('https://www.googleapis.com/drive/v3/files?fields=id,name', accessToken, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(bodyPayload),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`No se pudo crear la carpeta en Google Drive: ${errText}`);
  }

  const created = await createRes.json();
  return created.id;
}

export async function getOrCreateAppFolder(accessToken: string): Promise<string> {
  return getOrCreateFolder(accessToken, DRIVE_APP_FOLDER_NAME);
}

export async function getOrCreateProjectFolder(accessToken: string, projectName: string): Promise<string> {
  const rootId = await getOrCreateAppFolder(accessToken);
  const cleanProjectName = sanitizeDriveFolderName(projectName);
  return getOrCreateFolder(accessToken, cleanProjectName, rootId);
}

export async function listDriveLibrary(accessToken: string): Promise<{
  rootFolderId: string;
  folders: DriveFolder[];
  files: DriveImageFile[];
}> {
  const rootFolderId = await getOrCreateAppFolder(accessToken);

  const foldersQuery = encodeURIComponent(
    `'${rootFolderId}' in parents and trashed=false and mimeType='application/vnd.google-apps.folder'`
  );
  const imagesQuery = encodeURIComponent(
    `trashed=false and mimeType contains 'image/'`
  );
  const imageFields = encodeURIComponent(
    'files(id,name,mimeType,size,createdTime,shared,webViewLink,parents,permissions(id,type,role))'
  );

  const [foldersRes, imagesRes] = await Promise.all([
    driveFetch(
      `https://www.googleapis.com/drive/v3/files?q=${foldersQuery}&orderBy=name&pageSize=100&fields=files(id,name)`,
      accessToken
    ),
    driveFetch(
      `https://www.googleapis.com/drive/v3/files?q=${imagesQuery}&orderBy=createdTime%20desc&pageSize=200&fields=${imageFields}`,
      accessToken
    )
  ]);

  if (!foldersRes.ok) {
    const errText = await foldersRes.text();
    throw new Error(`Error al listar carpetas de Google Drive: ${errText}`);
  }
  if (!imagesRes.ok) {
    const errText = await imagesRes.text();
    throw new Error(`Error al listar imágenes de Google Drive: ${errText}`);
  }

  const foldersJson = await foldersRes.json();
  const imagesJson = await imagesRes.json();

  const folders: DriveFolder[] = (foldersJson.files || []) as DriveFolder[];
  const folderNameById: Record<string, string> = {
    [rootFolderId]: DRIVE_GENERAL_FOLDER_LABEL,
  };
  folders.forEach(f => {
    folderNameById[f.id] = f.name;
  });

  const files: DriveImageFile[] = ((imagesJson.files || []) as DriveImageFile[]).map(file => {
    const parentId = file.parents && file.parents.length > 0 ? file.parents[0] : rootFolderId;
    const matchedFolderName = folderNameById[parentId] || DRIVE_GENERAL_FOLDER_LABEL;
    return {
      ...file,
      folderId: folderNameById[parentId] ? parentId : rootFolderId,
      folderName: matchedFolderName,
    };
  });

  return { rootFolderId, folders, files };
}

export async function listDriveImages(accessToken: string): Promise<DriveImageFile[]> {
  const { files } = await listDriveLibrary(accessToken);
  return files;
}

export function isDriveFilePublic(file: DriveImageFile): boolean {
  if (file.permissions && file.permissions.some(p => p.type === 'anyone' && p.role === 'reader')) {
    return true;
  }
  return !!file.shared;
}

export async function setDriveFilePublic(accessToken: string, fileId: string): Promise<void> {
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions`,
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        role: 'reader',
        type: 'anyone',
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`No se pudo hacer pública la imagen en Google Drive: ${errText}`);
  }
}

export async function compressImageToWebP(file: File, maxDimension = 1600, quality = 0.85): Promise<{ blob: Blob; fileName: string; mimeType: string }> {
  // No recomprimir GIFs animados o SVGs
  if (file.type === 'image/gif' || file.type === 'image/svg+xml') {
    return { blob: file, fileName: file.name, mimeType: file.type };
  }

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;
      if (width > maxDimension || height > maxDimension) {
        if (width >= height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ blob: file, fileName: file.name, mimeType: file.type || 'image/png' });
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve({ blob: file, fileName: file.name, mimeType: file.type || 'image/png' });
            return;
          }
          const baseName = file.name.replace(/\.[^.]+$/, '');
          resolve({
            blob,
            fileName: `${baseName}.webp`,
            mimeType: 'image/webp',
          });
        },
        'image/webp',
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({ blob: file, fileName: file.name, mimeType: file.type || 'image/png' });
    };
    img.src = objectUrl;
  });
}

export async function uploadDriveImage(
  accessToken: string,
  file: File,
  options?: { makePublic?: boolean; optimizeWebP?: boolean; customName?: string; targetFolderId?: string; projectName?: string }
): Promise<DriveImageFile> {
  const folderId = options?.targetFolderId
    ? options.targetFolderId
    : options?.projectName
      ? await getOrCreateProjectFolder(accessToken, options.projectName)
      : await getOrCreateAppFolder(accessToken);

  const sanitizeName = (raw: string) => raw.replace(/[/\\?%*:|"<>]/g, '_').trim();
  const originalExtMatch = file.name.match(/(\.[^.]+)$/);
  const originalExt = originalExtMatch ? originalExtMatch[1] : '';

  let uploadBlob: Blob = file;
  let uploadName = sanitizeName(options?.customName || file.name) || file.name;
  if (options?.customName && originalExt && !/\.[a-z0-9]{2,5}$/i.test(uploadName)) {
    uploadName = `${uploadName}${originalExt}`;
  }
  let uploadMime = file.type || 'image/png';

  if (options?.optimizeWebP) {
    const optimized = await compressImageToWebP(file);
    uploadBlob = optimized.blob;
    const baseStem = uploadName.replace(/\.[^.]+$/, '');
    uploadName = optimized.mimeType === 'image/webp' ? `${baseStem}.webp` : uploadName;
    uploadMime = optimized.mimeType;
  }

  const metadata = {
    name: uploadName,
    parents: [folderId],
    mimeType: uploadMime,
  };

  const boundary = `epub2twine_boundary_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const metadataPart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`;
  const fileHeaderPart = `--${boundary}\r\nContent-Type: ${uploadMime}\r\n\r\n`;
  const closingPart = `\r\n--${boundary}--`;

  const bodyBlob = new Blob([metadataPart, fileHeaderPart, uploadBlob, closingPart], {
    type: `multipart/related; boundary=${boundary}`,
  });

  const fields = encodeURIComponent('id,name,mimeType,size,createdTime,shared,webViewLink,parents,permissions(id,type,role)');
  const res = await driveFetch(
    `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=${fields}`,
    accessToken,
    {
      method: 'POST',
      body: bodyBlob,
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`No se pudo subir "${uploadName}" a Google Drive: ${errText}`);
  }

  const created = (await res.json()) as DriveImageFile;
  created.folderId = folderId;

  if (options?.makePublic) {
    await setDriveFilePublic(accessToken, created.id);
    created.shared = true;
    created.permissions = [{ id: 'anyoneWithLink', type: 'anyone', role: 'reader' }];
  }

  return created;
}

export async function copyDriveImageToFolder(
  accessToken: string,
  sourceFileId: string,
  targetFolderId: string,
  options?: { newName?: string; makePublic?: boolean }
): Promise<DriveImageFile> {
  const fields = encodeURIComponent('id,name,mimeType,size,createdTime,shared,webViewLink,parents,permissions(id,type,role)');
  const bodyPayload: { parents: string[]; name?: string } = {
    parents: [targetFolderId],
  };
  if (options?.newName && options.newName.trim()) {
    bodyPayload.name = options.newName.replace(/[/\\?%*:|"<>]/g, '_').trim();
  }

  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(sourceFileId)}/copy?fields=${fields}`,
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(bodyPayload),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`No se pudo copiar la imagen a la carpeta del proyecto: ${errText}`);
  }

  const copied = (await res.json()) as DriveImageFile;
  copied.folderId = targetFolderId;

  if (options?.makePublic) {
    await setDriveFilePublic(accessToken, copied.id);
    copied.shared = true;
    copied.permissions = [{ id: 'anyoneWithLink', type: 'anyone', role: 'reader' }];
  }

  return copied;
}

export async function fetchDriveImageBlob(accessToken: string, fileId: string): Promise<Blob> {
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    accessToken
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`No se pudo descargar la imagen desde Google Drive: ${errText}`);
  }

  return res.blob();
}

export async function deleteDriveImage(accessToken: string, fileId: string): Promise<void> {
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    accessToken,
    {
      method: 'DELETE',
    }
  );

  if (!res.ok && res.status !== 204) {
    const errText = await res.text();
    throw new Error(`No se pudo eliminar la imagen de Google Drive: ${errText}`);
  }
}
