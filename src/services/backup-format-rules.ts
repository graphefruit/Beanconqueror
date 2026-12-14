import { CHANGE_TRACKED_COLLECTIONS } from '../classes/changeTracking/changeTracking';
import {
  DELETION_JOURNAL_STORAGE_KEY,
  LAST_RESTORE_STORAGE_KEY,
  LOCAL_ONLY_STORAGE_KEYS,
} from '../classes/changeTracking/localStorageKeys';
import { withoutSettingsSecrets } from '../classes/settings/settingsSecrets';
import { IRestoreNote } from '../interfaces/changeTracking/iRestoreNote';
import { canBeImportedAgain } from './preImportBackup/pre-import-backup.service';

/**
 * The lists a backup of Beanconqueror holds, at least one of which every
 * backup has had since the first version: the settings, the beans, the brews.
 */
const BACKUP_LISTS = ['SETTINGS', 'BEANS', 'BREWS'];

/**
 * The lists an export splits into parts: the first part stays in
 * Beanconqueror.json, each further one is a file of its own beside it.
 */
export const EXPORT_CHUNKING_CONFIG = [
  {
    propertyName: 'BREWS',
    fileName: 'Brews',
    chunkSize: 500,
  },
  {
    propertyName: 'BEANS',
    fileName: 'Beans',
    chunkSize: 500,
  },
  {
    propertyName: 'BARISTAMODE_BREWS',
    fileName: 'Baristamode',
    chunkSize: 250,
  },
];

/** The name of part `index` of the list `fileName` names in a split export. */
export function chunkFileName(fileName: string, index: number): string {
  return `Beanconqueror_${fileName}_${index}.json`;
}

/**
 * The files of an export of `_data`, the values of UIStorage.export(): the
 * content of Beanconqueror.json and the further parts of the split lists.
 * `_data` itself is not changed.
 */
export function exportFiles(_data: Record<string, unknown>): {
  main: Record<string, unknown>;
  parts: { fileName: string; content: unknown[] }[];
} {
  // A shallow copy is enough: keys are only removed from it and values
  // only replaced, so the values read are never changed.
  const main = { ..._data };
  // Values that belong to this installation never leave it.
  for (const key of LOCAL_ONLY_STORAGE_KEYS) {
    delete main[key];
  }
  if (Array.isArray(main.SETTINGS)) {
    // Backup files leave the device, so credentials are never written into them.
    main.SETTINGS = main.SETTINGS.map((_settings: unknown) =>
      withoutSettingsSecrets(_settings),
    );
  }
  const parts: { fileName: string; content: unknown[] }[] = [];
  for (const c of EXPORT_CHUNKING_CONFIG) {
    const entry = _data?.[c.propertyName];
    if (!Array.isArray(entry) || entry.length === 0) {
      continue;
    }
    for (let i = 0; i < entry.length; i += c.chunkSize) {
      const chunk = entry.slice(i, i + c.chunkSize);
      if (i === 0) {
        // The first part stays in the main file.
        main[c.propertyName] = chunk;
      } else {
        parts.push({
          fileName: chunkFileName(c.fileName, i / c.chunkSize),
          content: chunk,
        });
      }
    }
  }
  return { main, parts };
}

/**
 * Why the further parts of a split export cannot be joined to `_main`, the
 * content of its Beanconqueror.json, or null. `_fileNames` are the files in
 * the zip. A missing part would leave out every part after it, so all data
 * would be replaced with a part of the backup.
 */
export function splitExportJoinProblem(
  _main: unknown,
  _fileNames: readonly string[],
): string | null {
  const record = (_main ?? {}) as Record<string, unknown>;
  for (const c of EXPORT_CHUNKING_CONFIG) {
    const partName = new RegExp(
      `^Beanconqueror_${c.fileName}_([1-9]\\d*)\\.json$`,
    );
    const parts = new Set(
      _fileNames
        .map((name) => partName.exec(name)?.[1])
        .filter((index) => index !== undefined)
        .map(Number),
    );
    if (parts.size === 0) {
      continue;
    }
    if (!Array.isArray(record[c.propertyName])) {
      return `The main file holds no list ${c.propertyName}, which further files of the export continue`;
    }
    for (let i = 1; i < Math.max(...parts); i++) {
      if (!parts.has(i)) {
        return `The part ${chunkFileName(c.fileName, i)} of the export is missing`;
      }
    }
  }
  return null;
}

/** A split export of which a part is missing; the message says which. */
export class IncompleteExportError extends Error {
  constructor(_problem: string) {
    super(_problem);
    this.name = 'IncompleteExportError';
  }
}

/** A chosen file that is no backup of Beanconqueror; the message says why. */
export class NotABackupError extends Error {
  constructor(_problem: string) {
    super(_problem);
    this.name = 'NotABackupError';
  }
}

/**
 * Why the content of a chosen file is no backup of Beanconqueror, or null when
 * it is one. The format has no version mark, so it is told by its content:
 * an object with a list of settings, beans or brews. The check is lenient on
 * purpose, as a backup refused here locks its user out of the data.
 */
export function backupFormatProblem(_content: unknown): string | null {
  if (
    typeof _content !== 'object' ||
    _content === null ||
    Array.isArray(_content)
  ) {
    return 'The file holds no JSON object';
  }
  const record = _content as Record<string, unknown>;
  return BACKUP_LISTS.some((list) => Array.isArray(record[list]))
    ? null
    : `The file holds no list ${BACKUP_LISTS.join(', ')}`;
}

/**
 * Why a Beanconqueror.json chosen on its own can be only the first part of a
 * split export, or null. A list with exactly as many entries as one part can
 * be continued in the other files of the export, which are not read with it;
 * importing it alone would replace all data with that first part.
 */
export function splitExportPartProblem(_content: unknown): string | null {
  const record = (_content ?? {}) as Record<string, unknown>;
  const part = EXPORT_CHUNKING_CONFIG.find(
    (c) =>
      Array.isArray(record[c.propertyName]) &&
      (record[c.propertyName] as unknown[]).length === c.chunkSize,
  );
  return part
    ? `The list ${part.propertyName} holds ${part.chunkSize} entries, the size of the first part of an export split into several files`
    : null;
}

/** The collections the check at start-up compares with the database. */
export const BACKUP_COUNTED = [
  'BEANS',
  'BREWS',
  'PREPARATION',
  'MILL',
] as const;
export type BackupCounts = Record<(typeof BACKUP_COUNTED)[number], number>;

/** Values as UIStorage.export() reads them, by storage key. */
type Stored = Readonly<Record<string, unknown>> | undefined;

function listOf(stored: Stored, key: string): readonly unknown[] | undefined {
  const value = stored?.[key];
  return Array.isArray(value) ? value : undefined;
}

/**
 * Whether the internal backup holds more beans, brews, preparations or
 * grinders than the device, whose counts are those of
 * UIStorage.hasCorruptedData(); always when they are not known.
 */
export function holdsMoreThanDevice(
  backup: Partial<BackupCounts>,
  device: BackupCounts | undefined,
): boolean {
  return !device || BACKUP_COUNTED.some((key) => backup[key] > device[key]);
}

/**
 * The entries of each counted collection in stored values as the backup
 * file of them holds them, none when one is no list. Copies of an entry
 * count as well: the check at start-up removes identical copies from the
 * file before it counts, so the file never holds more than this, and holding
 * no more than the device means the same for the file.
 */
export function backupCountsOf(stored: Stored): BackupCounts | undefined {
  const counts: Partial<BackupCounts> = {};
  for (const key of BACKUP_COUNTED) {
    const entries = stored?.[key];
    if (entries !== undefined && !Array.isArray(entries)) {
      return undefined;
    }
    counts[key] = Array.isArray(entries) ? entries.length : 0;
  }
  return counts as BackupCounts;
}

/** Whether stored values hold settings or entries. */
export function holdsDataToSave(stored: Stored): boolean {
  return ['SETTINGS', ...CHANGE_TRACKED_COLLECTIONS].some(
    (key) => (listOf(stored, key)?.length ?? 0) > 0,
  );
}

/** The entries of all collections with change info in stored values. */
export function countTrackedRecords(stored: Stored): number {
  return CHANGE_TRACKED_COLLECTIONS.reduce(
    (count, collection) => count + (listOf(stored, collection)?.length ?? 0),
    0,
  );
}

/**
 * Whether stored values are what the last import of a file chosen in the
 * settings stored, while that file can still be imported again at `now`
 * (canBeImportedAgain): no entry was added, changed or deleted since, as
 * their change info and the deletion journal tell. Settings carry no change
 * info and do not count. An entry the app adds itself counts as well, like
 * the standard mill for imported brews without one. Data restored from the
 * internal backup never counts as unchanged, as the automatic backups
 * replace that file.
 *
 * The times compared come from the clock of the device, so a change made
 * after the clock was set back can look older than the import. Two checks
 * that do not depend on the times of the entries are made first, and in
 * doubt the data counts as changed: the import must not lie in the future,
 * and the number of entries must still be the one the import stored.
 */
export function holdsUnchangedImport(stored: Stored, now: number): boolean {
  const note = stored?.[LAST_RESTORE_STORAGE_KEY] as
    Partial<IRestoreNote> | undefined;
  const restoredAt = note?.last_restore_at;
  if (
    note?.source !== 'import' ||
    typeof restoredAt !== 'number' ||
    !Number.isFinite(restoredAt) ||
    restoredAt > now ||
    !canBeImportedAgain(note.file_name, restoredAt, now)
  ) {
    return false;
  }
  if (countTrackedRecords(stored) !== note.record_count) {
    return false;
  }
  const isLater = (time: unknown) =>
    typeof time === 'number' && time > restoredAt;
  const changed = CHANGE_TRACKED_COLLECTIONS.some((collection) =>
    listOf(stored, collection)?.some((entry) =>
      isLater(
        (entry as { config?: { updated_at?: unknown } } | null)?.config
          ?.updated_at,
      ),
    ),
  );
  const deleted = listOf(stored, DELETION_JOURNAL_STORAGE_KEY)?.some((note) =>
    isLater((note as { deleted_at?: unknown } | null)?.deleted_at),
  );
  return !changed && !deleted;
}
