/** Subfolder under `Directory.Cache` holding generated list thumbnails. */
export const THUMBNAIL_DIR = 'thumbnails';

/** Maximum long edge (px) of a generated thumbnail (covers 40 pt @ 3x–4x + headroom). */
export const THUMBNAIL_MAX_EDGE_PX = 256;

/** JPEG quality (0–1) used when encoding thumbnails. */
export const THUMBNAIL_JPEG_QUALITY = 0.8;

/** What identifies one version of an original photo file. */
export interface OriginalVersion {
  mtime: number;
  size: number;
  ctime?: number;
}

/**
 * The cache folder holding the thumbnails of an internal photo path, named
 * after the whole path with its extension, so `a.png` and `a.jpg` never
 * share one. `undefined` for empty paths, any URL (`https:`, `file:`,
 * `data:` …) and traversal segments: those are shown as they are.
 */
export function thumbnailFolder(filePath: string): string | undefined {
  const normalized = filePath.trim().replace(/^\/+/, '');
  if (
    !normalized ||
    /^[a-z][a-z\d+.-]*:/i.test(normalized) ||
    normalized.split('/').includes('..')
  ) {
    return undefined;
  }
  return `${THUMBNAIL_DIR}/${normalized}`;
}

/**
 * The thumbnail file of one version of the original. A backup import or a
 * sync replaces a photo under the same name, so the name of the thumbnail
 * changes with the original's times and size, and the old one is never
 * taken for the new photo.
 */
export function thumbnailCachePath(
  filePath: string,
  original: OriginalVersion,
): string | undefined {
  const folder = thumbnailFolder(filePath);
  if (!folder) {
    return undefined;
  }
  const version = [original.ctime ?? 0, original.mtime, original.size]
    .map((value) => Math.round(value))
    .join('-');
  return `${folder}/${version}.jpg`;
}
