import { FolderCopier, FolderFileItem } from '../../native/folder-import';
import { BackupAttachment } from '../../services/attachmentManifest/backup-attachment-rules';

/** How many files a copier gets at once; the progress is told between. */
export const FOLDER_IMPORT_PORTION = 50;

/** How often the progress of an import is shown at most, in milliseconds. */
export const PROGRESS_INTERVAL = 250;

/** What an import is doing, for the loading spinner. */
export interface ImportProgress {
  /**
   * Loading the photos and graphs of a folder, saving and replacing the
   * data, or putting the photos and graphs into the app.
   */
  readonly phase: 'load' | 'save' | 'apply';
  readonly done: number;
  readonly total: number;
  /** Files the app has unchanged, which were not copied. */
  readonly skipped: number;
}

/** The files of a folder ready for the import, by target. */
export interface StagedFiles {
  /** Files the app has as they are in the folder. */
  readonly unchanged: Set<string>;
  /** Files copied into the cache folder, to move into the app. */
  readonly staged: Set<string>;
}

/** The zip of a folder import, which is always copied. */
export function zipItem(fileName: string): FolderFileItem {
  return { candidates: [fileName], target: fileName, compare: 'never' };
}

/**
 * The files of the attachments a folder import copies, once per target;
 * none for a file:// photo, which no folder holds.
 *
 * A photo is unchanged when the app has one of the same size under its
 * name: every way of storing a photo writes it under a new random name
 * (UIFileHelper.generateInternalPath) and never over an older one. A store
 * that writes a photo over one with the same name breaks this rule. A
 * graph is written over under the uuid of its entry, so only the same
 * bytes make one unchanged.
 */
export function folderImportItems(
  attachments: readonly BackupAttachment[],
): FolderFileItem[] {
  const items = new Map<string, FolderFileItem>();
  for (const { target, candidates } of attachments) {
    if (candidates.length === 0 || items.has(target)) {
      continue;
    }
    items.set(target, {
      candidates,
      target,
      // Photos are images; every graph is a JSON file.
      compare: target.endsWith('.json') ? 'content' : 'size',
    });
  }
  return [...items.values()];
}

/**
 * Copies the items with `copier` in portions and tells after each how far
 * it is. Resolves the target of the first file that could not be read
 * instead, after which nothing more is copied.
 */
export async function stageFolderFiles(
  items: readonly FolderFileItem[],
  copier: FolderCopier,
  onProgress: (_done: number, _skipped: number) => void,
): Promise<StagedFiles | { readonly failed: string }> {
  const staged: StagedFiles = { unchanged: new Set(), staged: new Set() };
  onProgress(0, 0);
  for (let start = 0; start < items.length; start += FOLDER_IMPORT_PORTION) {
    const portion = items.slice(start, start + FOLDER_IMPORT_PORTION);
    const results = await copier(portion);
    for (const [index, { target }] of portion.entries()) {
      const result = results[index];
      if (result === 'failed' || result === undefined) {
        return { failed: target };
      }
      if (result === 'unchanged') {
        staged.unchanged.add(target);
      } else if (result === 'copied') {
        staged.staged.add(target);
      }
    }
    onProgress(start + portion.length, staged.unchanged.size);
  }
  return staged;
}

/**
 * Whether to show the progress now: not more often than PROGRESS_INTERVAL,
 * but always when it is done.
 */
export function progressDue(
  now: number,
  last: number | undefined,
  done: number,
  total: number,
): boolean {
  return done >= total || last === undefined || now - last >= PROGRESS_INTERVAL;
}

/**
 * Whether a screen reader hears the progress, given the one it heard last:
 * when a phase starts or ends and at each tenth of it. Spoken every few
 * seconds, a long import would leave no pause between the messages.
 */
export function announcementDue(
  last: ImportProgress | undefined,
  next: ImportProgress,
): boolean {
  if (last?.phase !== next.phase || next.done >= next.total) {
    return true;
  }
  const tenth = ({ done, total }: ImportProgress) =>
    Math.floor((done * 10) / total);
  return tenth(next) > tenth(last);
}
