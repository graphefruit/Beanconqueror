/**
 * The order of the photos of an entry. The first photo is its cover photo:
 * the cards and the details show it.
 */

/**
 * Puts the photos `added` first, the first of them as the cover photo; the
 * others stay behind them, so changing the photo loses none.
 */
export function withNewCover(
  photos: readonly string[],
  added: readonly string[],
): string[] {
  return [...added, ...photos.filter((photo) => !added.includes(photo))];
}

/** Puts photo `index` first; the others keep their order. */
export function withCover(photos: readonly string[], index: number): string[] {
  if (index <= 0 || index >= photos.length) {
    return [...photos];
  }
  return [photos[index], ...withoutPhoto(photos, index)];
}

export function withoutPhoto(
  photos: readonly string[],
  index: number,
): string[] {
  return photos.filter((_photo, at) => at !== index);
}

/** Puts `path` back at `index`, or at the end when the list became shorter. */
export function withPhotoAt(
  photos: readonly string[],
  index: number,
  path: string,
): string[] {
  const at = Math.min(Math.max(index, 0), photos.length);
  return [...photos.slice(0, at), path, ...photos.slice(at)];
}
