import { CapturedPhoto } from '../types';

const MAX_DIMENSION = 1920;
const JPEG_QUALITY = 0.85;

function canvasToResizedResult(
  slotId: string,
  source: HTMLCanvasElement,
  origin: 'camera' | 'native',
): Promise<CapturedPhoto> {
  return new Promise((resolve, reject) => {
    source.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('No se pudo comprimir la imagen.'));
          return;
        }
        const dataUrl = source.toDataURL('image/jpeg', JPEG_QUALITY);
        resolve({
          slotId,
          blob,
          dataUrl,
          width: source.width,
          height: source.height,
          sizeBytes: blob.size,
          capturedAt: Date.now(),
          source: origin,
        });
      },
      'image/jpeg',
      JPEG_QUALITY,
    );
  });
}

function getScaledSize(width: number, height: number): { width: number; height: number } {
  if (width <= MAX_DIMENSION && height <= MAX_DIMENSION) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const ratio = width >= height ? MAX_DIMENSION / width : MAX_DIMENSION / height;
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  };
}

export async function captureVideoFrame(
  slotId: string,
  video: HTMLVideoElement,
): Promise<CapturedPhoto> {
  const srcW = video.videoWidth;
  const srcH = video.videoHeight;
  if (!srcW || !srcH) {
    throw new Error('La cámara todavía no está lista.');
  }

  const { width, height } = getScaledSize(srcW, srcH);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo.');
  }

  ctx.drawImage(video, 0, 0, width, height);
  return canvasToResizedResult(slotId, canvas, 'camera');
}

export async function processImageFile(
  slotId: string,
  file: File,
): Promise<CapturedPhoto> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
      element.src = objectUrl;
    });

    const { width, height } = getScaledSize(img.naturalWidth || img.width, img.naturalHeight || img.height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo inicializar el lienzo.');
    }

    ctx.drawImage(img, 0, 0, width, height);
    return await canvasToResizedResult(slotId, canvas, 'native');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}
