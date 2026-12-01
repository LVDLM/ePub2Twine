import React, { useState, useMemo } from 'react';
import JSZip from 'jszip';
import {
  X, Download, Globe, FolderArchive, Loader2, AlertTriangle, CheckCircle2, HardDrive
} from 'lucide-react';
import { AppConfig, EpubContent } from '../../types';
import { generateTwineHtml } from '../../services/twineGenerator';
import {
  setDriveFilePublic,
  fetchDriveImageBlob,
  getDrivePublicUrl,
  extractDriveFileIdFromUrl
} from '../../services/googleDrive';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  epubData: EpubContent | null;
  config: AppConfig;
  fileName: string;
  driveAccessToken: string | null;
  onConnectDrive: () => Promise<string | null>;
  onUpdateConfig: (updater: (prev: AppConfig) => AppConfig) => void;
  onNotice: (msg: string) => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  epubData,
  config,
  fileName,
  driveAccessToken,
  onConnectDrive,
  onUpdateConfig,
  onNotice
}) => {
  const [selectedMode, setSelectedMode] = useState<'linked' | 'bundle'>('linked');
  const [processing, setProcessing] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const imageStats = useMemo(() => {
    const entries = Object.entries(config.imageMappings || {});
    const driveRefs = config.driveImages || {};
    const driveEntries: Array<{ key: string; fileId: string; name: string; isPublic: boolean }> = [];
    const otherEntries: Array<{ key: string; url: string }> = [];

    entries.forEach(([key, url]) => {
      const ref = driveRefs[key];
      const extractedId = ref?.fileId || extractDriveFileIdFromUrl(url);
      if (extractedId) {
        driveEntries.push({
          key,
          fileId: extractedId,
          name: ref?.name || key,
          isPublic: !!ref?.isPublic
        });
      } else if (url) {
        otherEntries.push({ key, url });
      }
    });

    // También detectar <img src="https://lh3.googleusercontent.com/d/..."> escritos directamente en pasajes
    const inlineDriveIds = new Set<string>();
    if (epubData) {
      epubData.passages.filter(p => !p.omitted).forEach(p => {
        const matches = p.content.matchAll(/https?:\/\/lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/g);
        for (const m of matches) {
          if (!driveEntries.some(d => d.fileId === m[1])) {
            inlineDriveIds.add(m[1]);
          }
        }
      });
    }

    return {
      totalMapped: entries.length,
      driveEntries,
      inlineDriveIds: Array.from(inlineDriveIds),
      otherEntries,
      hasDriveImages: driveEntries.length > 0 || inlineDriveIds.size > 0
    };
  }, [config.imageMappings, config.driveImages, epubData]);

  if (!isOpen || !epubData) return null;

  const sanitizeFileName = (raw: string, fallback: string) => {
    const cleaned = raw.replace(/[/\\?%*:|"<>]/g, '_').trim();
    return cleaned || fallback;
  };

  const handleExportLinked = async () => {
    setProcessing(true);
    setErrorMsg(null);
    setProgressText('');

    try {
      let token = driveAccessToken;
      const privateDriveItems = imageStats.driveEntries.filter(d => !d.isPublic);

      if (privateDriveItems.length > 0) {
        if (!token) {
          setProgressText('Conectando con Google Drive para habilitar enlaces públicos...');
          token = await onConnectDrive();
          if (!token) {
            setProcessing(false);
            return;
          }
        }

        const updatedDriveMap = { ...(config.driveImages || {}) };
        for (let i = 0; i < privateDriveItems.length; i++) {
          const item = privateDriveItems[i];
          setProgressText(`Habilitando enlace público (${i + 1}/${privateDriveItems.length}): ${item.name}`);
          await setDriveFilePublic(token, item.fileId);
          updatedDriveMap[item.key] = {
            fileId: item.fileId,
            name: item.name,
            mimeType: updatedDriveMap[item.key]?.mimeType,
            isPublic: true
          };
        }
        onUpdateConfig(prev => ({
          ...prev,
          driveImages: updatedDriveMap
        }));
      }

      // Asegurar que las URLs de Drive usen la URL enlazada pública
      const linkedMappings: Record<string, string> = { ...config.imageMappings };
      imageStats.driveEntries.forEach(item => {
        linkedMappings[item.key] = getDrivePublicUrl(item.fileId);
      });

      const exportConfig: AppConfig = {
        ...config,
        imageMappings: linkedMappings
      };

      const html = generateTwineHtml(epubData, exportConfig);
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const baseName = sanitizeFileName(fileName || epubData.title || 'librojuego', 'librojuego');
      link.href = url;
      link.download = baseName.toLowerCase().endsWith('.html') ? baseName : `${baseName}.html`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      onNotice('HTML exportado con imágenes enlazadas.');
      onClose();
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err?.message || 'Ocurrió un error al exportar el HTML con enlaces.');
    } finally {
      setProcessing(false);
      setProgressText('');
    }
  };

  const handleExportBundle = async () => {
    setProcessing(true);
    setErrorMsg(null);
    setProgressText('');

    try {
      const zip = new JSZip();
      const imgFolder = zip.folder('img');
      const usedZipNames = new Set<string>();

      const getUniqueZipImgName = (desiredName: string, fallbackExt = '.png') => {
        let base = sanitizeFileName(desiredName, `imagen${fallbackExt}`);
        if (!/\.[a-z0-9]{2,5}$/i.test(base)) {
          base += fallbackExt;
        }
        let candidate = base;
        let counter = 2;
        while (usedZipNames.has(candidate.toLowerCase())) {
          const dotIdx = base.lastIndexOf('.');
          const stem = dotIdx > 0 ? base.slice(0, dotIdx) : base;
          const ext = dotIdx > 0 ? base.slice(dotIdx) : '';
          candidate = `${stem}_${counter}${ext}`;
          counter++;
        }
        usedZipNames.add(candidate.toLowerCase());
        return candidate;
      };

      let token = driveAccessToken;
      if (imageStats.hasDriveImages && !token) {
        setProgressText('Conectando con Google Drive para descargar tus imágenes al paquete...');
        token = await onConnectDrive();
        if (!token) {
          setProcessing(false);
          return;
        }
      }

      const bundleMappings: Record<string, string> = { ...config.imageMappings };
      const inlineReplacements: Array<{ fileId: string; localPath: string }> = [];

      // 1. Descargar imágenes mapeadas de Drive
      for (let i = 0; i < imageStats.driveEntries.length; i++) {
        const item = imageStats.driveEntries[i];
        setProgressText(`Descargando de Drive (${i + 1}/${imageStats.driveEntries.length}): ${item.name}`);
        const blob = await fetchDriveImageBlob(token!, item.fileId);
        const extFromMime = blob.type.includes('webp')
          ? '.webp'
          : blob.type.includes('jpeg') || blob.type.includes('jpg')
            ? '.jpg'
            : blob.type.includes('gif')
              ? '.gif'
              : '.png';
        const zipImgName = getUniqueZipImgName(item.name || item.key, extFromMime);
        imgFolder?.file(zipImgName, blob);
        bundleMappings[item.key] = `img/${zipImgName}`;
      }

      // 2. Descargar URLs inline de Drive detectadas en texto
      for (let i = 0; i < imageStats.inlineDriveIds.length; i++) {
        const fileId = imageStats.inlineDriveIds[i];
        setProgressText(`Descargando imagen adicional de Drive (${i + 1}/${imageStats.inlineDriveIds.length})...`);
        const blob = await fetchDriveImageBlob(token!, fileId);
        const ext = blob.type.includes('webp') ? '.webp' : blob.type.includes('jpeg') ? '.jpg' : '.png';
        const zipImgName = getUniqueZipImgName(`drive_${fileId.slice(0, 8)}${ext}`, ext);
        imgFolder?.file(zipImgName, blob);
        inlineReplacements.push({ fileId, localPath: `img/${zipImgName}` });
      }

      // 3. Preparar datos y HTML con rutas relativas a img/
      let processedEpub = epubData;
      if (inlineReplacements.length > 0) {
        processedEpub = {
          ...epubData,
          passages: epubData.passages.map(p => {
            let content = p.content;
            inlineReplacements.forEach(({ fileId, localPath }) => {
              const regex = new RegExp(`https?:\\/\\/lh3\\.googleusercontent\\.com\\/d\\/${fileId}`, 'g');
              content = content.replace(regex, localPath);
            });
            return { ...p, content };
          })
        };
      }

      const exportConfig: AppConfig = {
        ...config,
        imageMappings: bundleMappings
      };

      setProgressText('Generando HTML y empaquetando ZIP...');
      const html = generateTwineHtml(processedEpub, exportConfig);
      const baseName = sanitizeFileName(fileName || epubData.title || 'librojuego', 'librojuego').replace(/\.html$/i, '');
      zip.file(`${baseName}.html`, html);

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(zipBlob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${baseName}.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      onNotice(`Paquete "${baseName}.zip" descargado con el HTML y la carpeta img/.`);
      onClose();
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err?.message || 'Error al empaquetar el HTML y las imágenes.');
    } finally {
      setProcessing(false);
      setProgressText('');
    }
  };

  const handleConfirmExport = () => {
    if (selectedMode === 'linked') {
      handleExportLinked();
    } else {
      handleExportBundle();
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[225] bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full max-w-xl rounded-[2.5rem] overflow-hidden shadow-2xl flex flex-col p-7 md:p-8 border border-slate-200 animate-in zoom-in-95 duration-200 relative"
      >
        <button
          onClick={onClose}
          disabled={processing}
          className="absolute right-6 top-6 p-2 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
        >
          <X size={20} />
        </button>

        <div className="flex items-start gap-3.5 mb-5">
          <div className="p-3 bg-amber-100 text-amber-700 rounded-2xl shrink-0">
            <Download size={24} />
          </div>
          <div>
            <h3 className="text-xl font-black text-slate-800">Exportar Librojuego</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Elige cómo quieres gestionar las imágenes en el resultado final.
            </p>
          </div>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl text-xs font-semibold flex items-start gap-2.5">
            <AlertTriangle size={16} className="text-rose-600 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="space-y-3 mb-6">
          {/* Opción 1: Imágenes Enlazadas */}
          <button
            type="button"
            disabled={processing}
            onClick={() => setSelectedMode('linked')}
            className={`w-full text-left p-4 rounded-2xl border-2 transition-all cursor-pointer flex items-start gap-3.5 ${
              selectedMode === 'linked'
                ? 'border-amber-500 bg-amber-50/50 ring-2 ring-amber-200/70'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div className={`p-2.5 rounded-xl shrink-0 ${selectedMode === 'linked' ? 'bg-amber-500 text-white' : 'bg-slate-100 text-slate-500'}`}>
              <Globe size={20} />
            </div>
            <div className="flex-1">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-extrabold text-sm text-slate-800">HTML con Imágenes Enlazadas</h4>
                {selectedMode === 'linked' && <CheckCircle2 size={16} className="text-amber-600 shrink-0" />}
              </div>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Descarga un único archivo <code className="bg-slate-100 px-1 rounded font-mono">.html</code> muy ligero. Las imágenes de Google Drive se enlazan directamente desde tu cuenta (activando su enlace público si hiciera falta). Ideal si los jugadores tendrán conexión a internet.
              </p>
            </div>
          </button>

          {/* Opción 2: Descargar Imágenes + HTML en ZIP */}
          <button
            type="button"
            disabled={processing}
            onClick={() => setSelectedMode('bundle')}
            className={`w-full text-left p-4 rounded-2xl border-2 transition-all cursor-pointer flex items-start gap-3.5 ${
              selectedMode === 'bundle'
                ? 'border-indigo-500 bg-indigo-50/50 ring-2 ring-indigo-200/70'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div className={`p-2.5 rounded-xl shrink-0 ${selectedMode === 'bundle' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-500'}`}>
              <FolderArchive size={20} />
            </div>
            <div className="flex-1">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-extrabold text-sm text-slate-800">Descargar Imágenes + HTML (Paquete ZIP)</h4>
                {selectedMode === 'bundle' && <CheckCircle2 size={16} className="text-indigo-600 shrink-0" />}
              </div>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Descarga un archivo <code className="bg-slate-100 px-1 rounded font-mono">.zip</code> con el HTML y la carpeta <code className="bg-slate-100 px-1 rounded font-mono">img/</code> ya rellena con tus imágenes de Google Drive. Funciona 100% sin internet y mantiene tus archivos privados en Drive.
              </p>
            </div>
          </button>
        </div>

        {/* Resumen de recursos */}
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 mb-5 text-xs text-slate-600 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 font-semibold">
            <HardDrive size={14} className="text-amber-600 shrink-0" />
            <span>
              {imageStats.driveEntries.length + imageStats.inlineDriveIds.length} imagen(es) de Drive • {imageStats.otherEntries.length} ruta(s)/URL externa(s)
            </span>
          </span>
          {imageStats.hasDriveImages && !driveAccessToken && (
            <span className="text-[10px] font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
              Pedirá conectar Drive al exportar
            </span>
          )}
        </div>

        {progressText && (
          <div className="mb-4 p-3 bg-indigo-50 border border-indigo-100 text-indigo-800 rounded-xl text-xs font-bold flex items-center gap-2">
            <Loader2 size={14} className="animate-spin shrink-0" />
            <span>{progressText}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            disabled={processing}
            onClick={onClose}
            className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition-all cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={processing}
            onClick={handleConfirmExport}
            className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {processing ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
            <span>
              {processing
                ? 'Preparando descarga...'
                : selectedMode === 'linked'
                  ? 'Descargar HTML Enlazado'
                  : 'Descargar ZIP (HTML + Imágenes)'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
