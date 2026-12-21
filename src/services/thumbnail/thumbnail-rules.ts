/** Subfolder under `Directory.Cache` holding generated list thumbnails. */
export const THUMBNAIL_DIR = 'thumbnails';

/** Maximum long edge (px) of a generated thumbnail (covers 40 pt @ 3x–4x + headroom). */
export const THUMBNAIL_MAX_EDGE_PX = 256;

/** JPEG quality (0–1) used when encoding thumbnails. */
export const THUMBNAIL_JPEG_QUALITY = 0.8;

/**
 * Maps an internal photo path to its separate cache path under `thumbnails/`.
 * Returns `undefined` for external URLs, empty paths or traversal segments so
 * thumbnails never touch or collide with originals.
 */
export function thumbnailCachePath(filePath: string): string | undefined {
  const trimmed = filePath.trim();
  if (
    !trimmed ||
    /^(https?:|data:|blob:)/i.test(trimmed) ||
    trimmed.includes('..')
  ) {
    return undefined;
  }
  const normalized = trimmed.replace(/^\/+/, '');
  if (!normalized) {
    return undefined;
  }
  const dot = normalized.lastIndexOf('.');
  const slash = normalized.lastIndexOf('/');
  const base = dot > slash ? normalized.slice(0, dot) : normalized;
  return `${THUMBNAIL_DIR}/${base}.jpg`;
}

/**
 * Scales `(width, height)` down to fit within `maxEdge` on the longer side
 * while keeping the aspect ratio; never upscales small images.
 */
export function thumbnailDimensions(
  width: number,
  height: number,
  maxEdge: number = THUMBNAIL_MAX_EDGE_PX,
): { width: number; height: number } {
  if (width <= 0 || height <= 0 || maxEdge <= 0) {
    return { width: 0, height: 0 };
  }
  const longest = Math.max(width, height);
  if (longest <= maxEdge) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
