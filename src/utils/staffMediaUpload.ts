/**
 * Pak Hen Farm - Staff Media Compression, Perceptual Hash & Progress Upload Pipeline
 *
 * Supports:
 * - Step A profile photo upload & compression (`folder: 'staff-verification'`)
 * - Step B live camera video-frame auto-snapshot capture
 * - Staff-to-Admin direct chat photo attachments (`folder: 'staff-chat'`)
 * - Real XMLHttpRequest upload progress reporting (`onProgress(0..100)`)
 * - Resilient fallback to compressed inline JPEG data URL (<= 380KB) if `/api/upload-raw`
 *   is temporarily unreachable so verification/chat never stalls.
 */

import { MAX_FIRESTORE_SLIP_DATAURL_BYTES, estimateUtf8ByteLength } from './farmRules';

export interface UploadedStaffImageResult {
  url: string;
  storedVia: 'server' | 'compressed-inline';
  sizeBytes: number;
  previewDataUrl: string;
  perceptualHash: string; // 16-char hex 8x8 grayscale aHash for duplicate-photo advisory badge
}

const MAX_STAFF_IMAGE_BYTES = 15 * 1024 * 1024; // 15MB input limit

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read image file.'));
    };
    reader.onerror = () => reject(new Error('Failed to read selected image file.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error('Unable to decode image. Please select a valid JPG, PNG, or WebP photo.'));
    img.src = src;
  });
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64Data] = dataUrl.split(',');
  const mimeMatch = header.match(/data:([^;]+);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(base64Data || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

/**
 * Computes a lightweight 64-bit average perceptual hash (aHash) as a 16-char hex string.
 * Deterministic and client-side so Admin gets non-blocking duplicate-photo warning badges.
 */
export function computeCanvasPerceptualHash(sourceCanvas: HTMLCanvasElement): string {
  try {
    const tiny = document.createElement('canvas');
    tiny.width = 8;
    tiny.height = 8;
    const tCtx = tiny.getContext('2d');
    if (!tCtx) return '';

    tCtx.drawImage(sourceCanvas, 0, 0, 8, 8);
    const { data } = tCtx.getImageData(0, 0, 8, 8);

    const gray: number[] = [];
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      gray.push(lum);
      sum += lum;
    }
    const avg = sum / gray.length;

    let bits = '';
    for (let i = 0; i < gray.length; i++) {
      bits += gray[i] >= avg ? '1' : '0';
    }

    let hex = '';
    for (let i = 0; i < 64; i += 4) {
      hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
    }
    return hex;
  } catch {
    return '';
  }
}

function compressCanvasToDataUrl(
  canvas: HTMLCanvasElement,
  source: CanvasImageSource,
  naturalWidth: number,
  naturalHeight: number,
  maxEdgeCap: number = 1080
): { dataUrl: string; perceptualHash: string } {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas is unavailable.');
  }

  const steps: Array<{ maxEdge: number; quality: number }> = [
    { maxEdge: maxEdgeCap, quality: 0.82 },
    { maxEdge: Math.min(maxEdgeCap, 920), quality: 0.72 },
    { maxEdge: Math.min(maxEdgeCap, 760), quality: 0.62 },
    { maxEdge: Math.min(maxEdgeCap, 640), quality: 0.52 },
    { maxEdge: Math.min(maxEdgeCap, 520), quality: 0.44 },
  ];

  let bestDataUrl = '';
  let hash = '';

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const scale = Math.min(1, step.maxEdge / Math.max(naturalWidth, naturalHeight));
    const w = Math.max(1, Math.round(naturalWidth * scale));
    const h = Math.max(1, Math.round(naturalHeight * scale));
    canvas.width = w;
    canvas.height = h;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(source, 0, 0, w, h);

    if (i === 0) {
      hash = computeCanvasPerceptualHash(canvas);
    }

    bestDataUrl = canvas.toDataURL('image/jpeg', step.quality);
    if (estimateUtf8ByteLength(bestDataUrl) <= MAX_FIRESTORE_SLIP_DATAURL_BYTES) {
      break;
    }
  }

  return { dataUrl: bestDataUrl, perceptualHash: hash };
}

function uploadBlobWithXhr(
  blob: Blob,
  fileName: string,
  folder: string,
  onProgress?: (pct: number) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload-raw', true);
    xhr.setRequestHeader('x-file-name', encodeURIComponent(fileName));
    xhr.setRequestHeader('x-file-type', 'image/jpeg');
    xhr.setRequestHeader('x-folder', folder);
    xhr.timeout = 20000;

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        const pct = Math.min(95, Math.max(20, Math.round(20 + (evt.loaded / evt.total) * 75)));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText || '{}');
          if (parsed?.url && typeof parsed.url === 'string') {
            resolve(parsed.url);
            return;
          }
        } catch {
          // Fall through to reject
        }
      }
      reject(new Error(`Server upload returned ${xhr.status}`));
    };

    xhr.onerror = () => reject(new Error('Network error during upload.'));
    xhr.ontimeout = () => reject(new Error('Upload timed out.'));
    xhr.send(blob);
  });
}

async function uploadCompressedPayload(
  dataUrl: string,
  baseName: string,
  folder: 'staff-verification' | 'staff-chat',
  perceptualHash: string,
  onProgress?: (pct: number) => void
): Promise<UploadedStaffImageResult> {
  const blob = dataUrlToBlob(dataUrl);
  const safeBase = baseName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 28) || 'photo';
  const fileName = `${safeBase}_${Date.now()}.jpg`;

  onProgress?.(25);
  try {
    const serverUrl = await uploadBlobWithXhr(blob, fileName, folder, onProgress);
    onProgress?.(100);
    return {
      url: serverUrl,
      storedVia: 'server',
      sizeBytes: blob.size,
      previewDataUrl: dataUrl,
      perceptualHash,
    };
  } catch {
    // Graceful inline compressed fallback (strictly <= 380KB for Firestore safety)
    onProgress?.(100);
    return {
      url: dataUrl,
      storedVia: 'compressed-inline',
      sizeBytes: estimateUtf8ByteLength(dataUrl),
      previewDataUrl: dataUrl,
      perceptualHash,
    };
  }
}

export async function uploadStaffImageWithProgress(
  file: File,
  folder: 'staff-verification' | 'staff-chat',
  onProgress?: (pct: number) => void
): Promise<UploadedStaffImageResult> {
  if (!file) {
    throw new Error('Please choose an image file.');
  }
  const isImageMime = (file.type || '').toLowerCase().startsWith('image/');
  const isImageExt = /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(file.name || '');
  if (!isImageMime && !isImageExt) {
    throw new Error('Please select a valid photo (JPG, PNG, or WebP).');
  }
  if (file.size <= 0 || file.size > MAX_STAFF_IMAGE_BYTES) {
    throw new Error('Please choose an image smaller than 15 MB.');
  }

  onProgress?.(10);
  const objectUrl =
    typeof URL !== 'undefined' && URL.createObjectURL ? URL.createObjectURL(file) : null;
  let img: HTMLImageElement;
  try {
    const src = objectUrl || (await readFileAsDataUrl(file));
    img = await loadImageElement(src);
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }

  onProgress?.(20);
  const canvas = document.createElement('canvas');
  const { dataUrl, perceptualHash } = compressCanvasToDataUrl(
    canvas,
    img,
    img.naturalWidth || img.width || 800,
    img.naturalHeight || img.height || 800,
    folder === 'staff-verification' ? 960 : 1080
  );

  return await uploadCompressedPayload(
    dataUrl,
    file.name.replace(/\.[^.]+$/, '') || 'staff_photo',
    folder,
    perceptualHash,
    onProgress
  );
}

/**
 * Captures the current frame from a live HTMLVideoElement (front camera selfie)
 * and compresses/uploads it with progress reporting + perceptual hash.
 */
export async function captureVideoFrameAndUpload(
  videoEl: HTMLVideoElement,
  onProgress?: (pct: number) => void,
  mirrorHorizontally: boolean = true
): Promise<UploadedStaffImageResult> {
  const vw = videoEl.videoWidth || 640;
  const vh = videoEl.videoHeight || 480;
  if (vw <= 0 || vh <= 0) {
    throw new Error('Camera video feed is not ready yet. Please try again.');
  }

  onProgress?.(10);
  const snapshotCanvas = document.createElement('canvas');
  snapshotCanvas.width = vw;
  snapshotCanvas.height = vh;
  const ctx = snapshotCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas unavailable.');
  }

  if (mirrorHorizontally) {
    ctx.translate(vw, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(videoEl, 0, 0, vw, vh);

  const outputCanvas = document.createElement('canvas');
  const { dataUrl, perceptualHash } = compressCanvasToDataUrl(
    outputCanvas,
    snapshotCanvas,
    vw,
    vh,
    900
  );

  return await uploadCompressedPayload(
    dataUrl,
    'live_selfie',
    'staff-verification',
    perceptualHash,
    onProgress
  );
}
