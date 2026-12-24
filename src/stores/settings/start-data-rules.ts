import { ImportStep } from './import-sheet-rules';

/** The collections the pages of the start count, in the order they list them. */
export const START_COUNTED = [
  { collection: 'BEANS', labelKey: 'NAV_BEANS' },
  { collection: 'BREWS', labelKey: 'NAV_BREWS' },
  { collection: 'PREPARATION', labelKey: 'NAV_PREPARATION' },
  { collection: 'MILL', labelKey: 'NAV_MILL' },
] as const;

export type StartCollection = (typeof START_COUNTED)[number]['collection'];
export type EntryCounts = Readonly<Record<StartCollection, number>>;

/** A row of the comparison of device and backup. */
export interface LossRow {
  readonly labelKey: string;
  /** Undefined when the device could not be counted. */
  readonly device: number | undefined;
  readonly backup: number;
  /** The backup holds more, or the device is not known: its number is bold. */
  readonly more: boolean;
}

/** The comparison of the device and the internal backup that holds more. */
export function lossRows(
  device: Partial<EntryCounts> | undefined,
  backup: Partial<EntryCounts>,
): LossRow[] {
  return START_COUNTED.map(({ collection, labelKey }) => {
    const held = device?.[collection];
    const inBackup = backup[collection] ?? 0;
    return {
      labelKey,
      device: held,
      backup: inBackup,
      more: held === undefined || inBackup > held,
    };
  });
}

/** When the backup was written, and whether its entries are older. */
export type BackupDate =
  | { readonly kind: 'known'; readonly time: number; readonly older: boolean }
  | { readonly kind: 'unknown' };

/**
 * The time of the backup file, in milliseconds; unknown without a usable one.
 * It is older than the device when its newest change is older than the newest
 * one on the device; when either is not known, it is not called older.
 */
export function backupDate(
  fileTime: number | undefined,
  fileNewest: number | undefined,
  deviceNewest: number | undefined,
): BackupDate {
  if (fileTime === undefined || !Number.isFinite(fileTime) || fileTime <= 0) {
    return { kind: 'unknown' };
  }
  return {
    kind: 'known',
    time: fileTime,
    older:
      fileNewest !== undefined &&
      deviceNewest !== undefined &&
      fileNewest < deviceNewest,
  };
}

/** What a database that the start cannot use answers when it is asked directly. */
export type DatabaseAnswer =
  /** It opens and can be read; a new page reaches it as well. */
  | 'works'
  /** It opens, but reading it fails. */
  | 'unreadable'
  /** An error instead of the database. */
  | 'refused'
  /** Nothing in time, which says nothing about the database. */
  | 'silent';

/** What helps against a database the start cannot use. */
export type DatabaseWay =
  /** Starting the app again, which mostly helps; nothing else is offered yet. */
  | 'restart'
  /** It opens but cannot be read, or not by the start: a backup can be imported over it. */
  | 'choose'
  /** It does not open start after start: a new one. */
  | 'renew'
  /** Nothing helps from here: the backup can be shared before a new installation. */
  | 'rescue';

/**
 * `failedStarts` counts the starts of the app in a row that could not use the
 * database, this one included. iOS often fails to open a healthy one until
 * the app is started again, so a new one is never offered at the first.
 */
export function databaseWay(found: {
  readonly answer: DatabaseAnswer;
  /** A database or file of its own can be made, so the storage works. */
  readonly storageWorks: boolean;
  readonly failedStarts: number;
}): DatabaseWay {
  if (found.answer === 'unreadable') {
    return 'choose';
  }
  if (found.failedStarts < 2) {
    return 'restart';
  }
  if (found.answer === 'works') {
    // Read again before an import, which then saves it first.
    return 'choose';
  }
  return found.answer === 'refused' && found.storageWorks ? 'renew' : 'rescue';
}

/** The internal backup, as the start restores it into a new database. */
export interface StartBackup {
  readonly date: BackupDate;
  readonly counts: EntryCounts;
}

/** How an import at the start ended. */
export type StartImportOutcome =
  | { readonly kind: 'imported'; readonly backupWritten: boolean }
  /** The data is as before; `messageKey` says why. */
  | {
      readonly kind: 'nothingChanged';
      readonly messageKey: string;
      readonly cause?: unknown;
    }
  /** Not rolled back: the data can be a mix of both. */
  | {
      readonly kind: 'notRolledBack';
      readonly backupWritten: boolean;
      readonly cause?: unknown;
    }
  /** Failed for another reason; whether data changed is not known. */
  | { readonly kind: 'failed'; readonly cause?: unknown };

/** What a page of the start shows. */
export type StartView =
  | {
      readonly kind: 'loss';
      readonly rows: readonly LossRow[];
      readonly date: BackupDate;
    }
  | {
      readonly kind: 'unreadable';
      readonly way: DatabaseWay;
      /** The latest backup cannot be read either, so an older one is needed. */
      readonly backupNotRead?: boolean;
    }
  | {
      /** Asks before the database is deleted for a new one. */
      readonly kind: 'renew';
      /** What comes back; undefined when there is no readable backup. */
      readonly backup: StartBackup | undefined;
    }
  | {
      readonly kind: 'running';
      readonly steps: readonly ImportStep[];
      readonly current: ImportStep;
    }
  | {
      readonly kind: 'done';
      readonly titleKey: string;
      /** The newest change of the data now on the device. */
      readonly asOf: number | undefined;
      readonly counts: EntryCounts;
      /** A backup was written before: the way back to it is offered. */
      readonly backedUp: boolean;
    }
  | {
      readonly kind: 'failed';
      readonly messageKey: string;
      /** The backup written before can be restored. */
      readonly previous: boolean;
    };

/** The answers a page of the start gives; the rest it handles itself. */
export type StartAnswer =
  | 'import'
  | 'keep'
  | 'choose'
  | 'previous'
  | 'next'
  /** Show what a new database would hold. */
  | 'renew'
  /** Delete the database for a new one. */
  | 'delete';

/**
 * The steps of an import at the start: saving the current data when it is
 * saved, then replacing it. Photos and graphs stay where they are.
 */
export function startSteps(savesBackup: boolean): ImportStep[] {
  return savesBackup ? ['backup', 'replace'] : ['replace'];
}

/** What the imported file holds. */
export interface StartFile {
  readonly counts: EntryCounts;
  readonly newest: number | undefined;
}

/**
 * The page after an import at the start ended; undefined when nothing
 * changed, after which the page from before is shown again.
 */
export function viewAfterImport(
  outcome: StartImportOutcome,
  file: StartFile,
  titleKey: string,
): StartView | undefined {
  switch (outcome.kind) {
    case 'imported':
      return {
        kind: 'done',
        titleKey,
        asOf: file.newest,
        counts: file.counts,
        backedUp: outcome.backupWritten,
      };
    case 'nothingChanged':
      return undefined;
    case 'notRolledBack':
      return {
        kind: 'failed',
        messageKey: outcome.backupWritten
          ? 'START_DATA.NOT_ROLLED_BACK'
          : 'START_DATA.NOT_ROLLED_BACK_NO_BACKUP',
        previous: outcome.backupWritten,
      };
    case 'failed':
      return {
        kind: 'failed',
        messageKey: 'IMPORT_UNSUCCESSFULLY',
        previous: false,
      };
  }
}
