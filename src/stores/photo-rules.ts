import { collectAttachmentRefs } from '../classes/changeTracking/attachmentRefs';
import { photoPathCandidates } from '../services/photoPath/photo-path';

/**
 * The order of the photos of an entry. The first photo is its cover photo:
 * the cards and the details show it.
 */

/**
 * Whose photos a form changes. They are changed in place: `UIImage` knows by this object
 * which files were added and removed, so it is the same one until the entry is saved.
 */
export interface PhotoOwner {
  readonly config: { readonly uuid: string };
  attachments: string[];
}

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

/** The change of a stored entry that puts the photos `paths` first (`withNewCover`). */
export function withPhotosFirst(
  paths: readonly string[],
): (entry: { attachments: string[] }) => void {
  return (entry) => {
    entry.attachments = withNewCover(entry.attachments ?? [], paths);
  };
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

/** The photo `delta` places from `index`; the gallery stops at both ends. */
export function photoStep(index: number, count: number, delta: number): number {
  return Math.min(Math.max(index + delta, 0), Math.max(count - 1, 0));
}

/**
 * Whether photo `at` is loaded while photo `active` is shown: that one and
 * its neighbours, so a swipe finds the next one ready and many large photos
 * do not fill the memory.
 */
export function photoLoaded(at: number, active: number): boolean {
  return Math.abs(at - active) <= 1;
}

/** What a screen reader says for photo `index`: "Kiambu AA, photo 2 of 3". */
export function photoAlt(
  name: string,
  index: number,
  count: number,
  missing: boolean,
): { key: string; params: { name: string; index: number; count: number } } {
  const named = name.trim() !== '';
  const key = named ? 'PHOTO_ALT' : 'PHOTO_OF';
  return {
    key: missing ? `${key}_MISSING` : key,
    params: { name, index: index + 1, count },
  };
}

/**
 * The name a gallery shows its entry by; a brew by the name of its bean, and
 * none for photos that belong to no entry yet.
 */
export function photoTitle(entry: object): string {
  const named =
    'getBean' in entry ? (entry as { getBean(): unknown }).getBean() : entry;
  const name = (named as { name?: unknown } | undefined)?.name;
  return typeof name === 'string' ? name.trim() : '';
}
