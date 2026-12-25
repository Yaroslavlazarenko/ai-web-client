// src/utils/decodeImage.ts
//
// Decodes a picture without holding up the page. No single way works everywhere: for a
// 12-megapixel photo Firefox spends 90 ms of the main thread in `createImageBitmap` (even
// when a worker calls it) and none in `img.decode()`; in Chrome it is the other way round.

const isFirefox = navigator.userAgent.includes('Firefox/');

async function decodeAsElement(file: Blob): Promise<HTMLImageElement> {
    const url = URL.createObjectURL(file);
    try {
        const img = new Image();
        img.src = url;
        await img.decode();
        return img;
    } finally {
        URL.revokeObjectURL(url);
    }
}

export interface DecodedImage {
    image: ImageBitmap | HTMLImageElement;
    width: number;
    height: number;
    /** Free the memory without waiting for the garbage collector. */
    close(): void;
}

/** Decode an image file, turned the way its EXIF data says. Throws if that's not possible. */
export async function decodeImage(file: Blob): Promise<DecodedImage> {
    let image: ImageBitmap | HTMLImageElement;
    if (isFirefox) {
        image = await decodeAsElement(file);
    } else {
        // An element also reads SVG, and older browsers reject the option
        image = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => decodeAsElement(file));
    }
    const { width, height } = image;
    return { image, width, height, close: () => { if ('close' in image) image.close(); } };
}
