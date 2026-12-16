import { collectAttachmentRefs } from '../classes/changeTracking/attachmentRefs';
import { photoPathCandidates } from '../services/photoPath/photo-path';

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

/**
 * Whether a stored entry refers to the file at `path`, also when it names
 * the same place in another way (a leading '/', the 'Cloud/' of early iOS
 * versions). Archived entries are stored entries too.
 */
export function isFileReferenced(
  path: string,
  collections: Iterable<readonly [string, readonly unknown[]]>,
): boolean {
  const places = new Set(photoPathCandidates(path, true));
  for (const [collection, entries] of collections) {
    for (const entry of entries) {
      for (const ref of collectAttachmentRefs(collection, entry)) {
        if (photoPathCandidates(ref.path, true).some((at) => places.has(at))) {
          return true;
        }
      }
    }
  }
  return false;
}
