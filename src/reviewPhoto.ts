import { MAX_PHOTO_BYTES } from '../shared/domain';

const MIN_RESIZE_BYTES = 1024 * 1024;
const MAX_EDGE = 1600;
const PREPARATION_MS = 1500;

/** Prepare the upload copy only. The draft keeps the original photo. */
export async function prepareReviewPhoto(photo: Blob): Promise<Blob> {
  if (photo.type !== 'image/jpeg' || photo.size <= MIN_RESIZE_BYTES || photo.size > MAX_PHOTO_BYTES ||
      typeof createImageBitmap !== 'function' || typeof document === 'undefined') return photo;

  let expired = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const fallback = new Promise<Blob>(resolve => {
    timer = setTimeout(() => {
      expired = true;
      resolve(photo);
    }, PREPARATION_MS);
  });

  async function resize() {
    // Let the server reject a mislabeled file, even if the browser could display it.
    const header = new Uint8Array(await photo.slice(0, 3).arrayBuffer());
    if (expired || header[0] !== 0xff || header[1] !== 0xd8 || header[2] !== 0xff) return photo;
    const bitmap = await createImageBitmap(photo, { imageOrientation: 'from-image' });
    let canvas: HTMLCanvasElement | undefined;
    let encoded: Promise<Blob | null>;
    try {
      const edge = Math.max(bitmap.width, bitmap.height);
      if (expired || edge <= MAX_EDGE) return photo;
      canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * MAX_EDGE / edge));
      canvas.height = Math.max(1, Math.round(bitmap.height * MAX_EDGE / edge));
      const context = canvas.getContext('2d');
      if (!context) return photo;
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const output = canvas;
      encoded = new Promise<Blob | null>(resolve => output.toBlob(resolve, 'image/jpeg', 0.9));
    } finally {
      // toBlob takes a snapshot synchronously. Drop both pixel buffers even if its callback stalls.
      bitmap.close();
      if (canvas) { canvas.width = 0; canvas.height = 0; }
    }
    const result = await encoded;
    return result?.type === 'image/jpeg' && result.size > 0 && result.size < photo.size ? result : photo;
  }

  try { return await Promise.race([resize(), fallback]); }
  catch { return photo; }
  finally { clearTimeout(timer); }
}
