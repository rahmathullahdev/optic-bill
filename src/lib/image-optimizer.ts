export interface ImageOptimizeOptions {
  /** Maximum width or height in pixels while keeping aspect ratio. Defaults to 1200. */
  maxDimension?: number;
  /** WebP compression quality from 0 to 1. Defaults to 0.82. */
  quality?: number;
}

/**
 * Compresses, resizes (if oversized), and converts an uploaded image File into WebP.
 * Falls back to the original file if canvas/WebP encoding is unavailable.
 */
export async function optimizeImageToWebp(
  file: File,
  options: ImageOptimizeOptions = {}
): Promise<File> {
  if (!file.type.startsWith("image/") || typeof document === "undefined") {
    return file;
  }

  const maxDimension = options.maxDimension ?? 1200;
  const quality = options.quality ?? 0.82;

  try {
    const bitmap = await createImageBitmap(file);
    try {
      const { width, height } = bitmap;
      const scale = Math.min(1, maxDimension / Math.max(width, height));
      const targetWidth = Math.max(1, Math.round(width * scale));
      const targetHeight = Math.max(1, Math.round(height * scale));

      const canvas = document.createElement("canvas");
      canvas.width = targetWidth;
      canvas.height = targetHeight;

      const ctx = canvas.getContext("2d");
      if (!ctx) return file;

      ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/webp", quality)
      );

      if (!blob) return file;

      // Avoid inflating already-small WebP images
      if (file.type === "image/webp" && blob.size >= file.size) {
        return file;
      }

      const baseName = file.name.replace(/\.[^/.]+$/, "") || "image";
      return new File([blob], `${baseName}.webp`, {
        type: "image/webp",
        lastModified: Date.now(),
      });
    } finally {
      bitmap.close();
    }
  } catch {
    return file;
  }
}

export function formatImageBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}
