// src/utils/compressImage.ts
//
// Prepares a photo for the model: at most 1920x1080, JPEG, no metadata.
import { decodeImage } from './decodeImage';

const MAX_WIDTH = 1920;
const MAX_HEIGHT = 1080;
const QUALITY = 0.85; // a good balance of size and quality

/** Throws if the browser can't read the image. */
export async function compressImage(file: Blob): Promise<Blob> {
    const { image, width, height, close } = await decodeImage(file);
    const scale = Math.min(1, MAX_WIDTH / width, MAX_HEIGHT / height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));

    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No 2D canvas');
    ctx.fillStyle = '#FFFFFF'; // transparent areas would turn black in a JPEG
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high'; // Chrome's default leaves jagged edges on an ImageBitmap
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    close();

    return new Promise((resolve, reject) => {
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Encoding failed')), 'image/jpeg', QUALITY);
    });
}
