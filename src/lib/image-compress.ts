export interface CompressedImage {
  dataUrl: string;
  mimeType: 'image/jpeg' | 'image/webp';
  caption: string;
}

const MAX_DATA_URL_LENGTH = 760_000; // Comfortably below Firestore's 1 MiB document limit

export async function compressImageFile(
  file: File,
  kind: 'hero' | 'scan' | 'note'
): Promise<CompressedImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (JPEG, PNG, or WebP).');
  }

  const maxDimension = kind === 'scan' ? 1600 : 1200;
  const bitmapUrl = URL.createObjectURL(file);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image.'));
      el.src = bitmapUrl;
    });

    const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
    const targetWidth = Math.max(1, Math.round(img.width * scale));
    const targetHeight = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is unavailable in this browser.');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    let quality = kind === 'scan' ? 0.84 : 0.82;
    let dataUrl = canvas.toDataURL('image/jpeg', quality);

    while (dataUrl.length > MAX_DATA_URL_LENGTH && quality > 0.35) {
      quality -= 0.1;
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }

    if (dataUrl.length > MAX_DATA_URL_LENGTH) {
      // Scale down further if image is still very dense (e.g. high-contrast scan)
      canvas.width = Math.round(targetWidth * 0.72);
      canvas.height = Math.round(targetHeight * 0.72);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    }

    return {
      dataUrl,
      mimeType: 'image/jpeg',
      caption: file.name.replace(/\.[^.]+$/, '').slice(0, 140),
    };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}
