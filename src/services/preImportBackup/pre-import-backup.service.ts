import { inject, Service } from '@angular/core';

import { FileInfo } from '@capacitor/filesystem';
import moment from 'moment';

import { AUTOMATIC_BACKUP_DAYS_KEPT } from '../uiFileHelper';
import { UILog } from '../uiLog';
import { PRE_IMPORT_BACKUP_FILES } from './pre-import-backup-files';

/** Folder in the app data directory with the backups written before an import. */
export const PRE_IMPORT_BACKUP_FOLDER = 'pre-import';

/** Number of backups kept, the newest one included. */
export const PRE_IMPORT_BACKUPS_KEPT = 3;

const FILE_NAME_PREFIX = 'Beanconqueror_pre_import_';

/** Ends the name of a backup of an unchanged import, see write(). */
const UNCHANGED_IMPORT_SUFFIX = '_imported';

/**
 * Ends the name of a backup while it is written, see write(). A file with
 * that name is never taken for a backup.
 */
const UNFINISHED_SUFFIX = '.part';

const MIGRATION_FILE_NAME_PREFIX = 'Beanconqueror_pre_migration_';

const DECLINED_FILE_NAME_PREFIX = 'Beanconqueror_declined_backup_';

const CHANGE_FILE_NAME_PREFIX = 'Beanconqueror_pre_change_';

/** The time in UTC in the name of a backup, see fileTimestamp(). */
const TIMESTAMP = /\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}-\d{3}Z/;

/**
 * Only files with exactly this name are backups written before an import.
 * The rotation (removeOldBackups) only ever deletes these.
 */
const FILE_NAME_PATTERN = new RegExp(
  `^${FILE_NAME_PREFIX}${TIMESTAMP.source}(_imported)?\\.zip$`,
);

/**
 * Only files with exactly this name are backups written before the data
 * updates at a start; the name holds the first update that was still open.
 */
const MIGRATION_FILE_NAME_PATTERN = new RegExp(
  `^${MIGRATION_FILE_NAME_PREFIX}(UPDATE_\\d+)_${TIMESTAMP.source}\\.zip$`,
);

/**
 * Only files with exactly this name are internal backups the user chose not
 * to restore at a start; the name holds the time it was written.
 */
const DECLINED_FILE_NAME_PATTERN = new RegExp(
  `^${DECLINED_FILE_NAME_PREFIX}(${TIMESTAMP.source})\\.zip$`,
);

/**
 * Only files with exactly this name are backups written before a change of
 * many brews: deleting an entry with its brews, merging or splitting grinders.
 */
const CHANGE_FILE_NAME_PATTERN = new RegExp(
  `^${CHANGE_FILE_NAME_PREFIX}${TIMESTAMP.source}\\.zip$`,
);

/** Whether the file named `_name` is a backup written before an import. */
export function isImportBackup(_name: string): boolean {
  return FILE_NAME_PATTERN.test(_name);
}

/**
 * Whether the file named `_name` is a backup written before a change of many
 * brews (writeBeforeChange()).
 */
export function isChangeBackup(_name: string): boolean {
  return CHANGE_FILE_NAME_PATTERN.test(_name);
}

/**
 * Whether the file named `_name` is a backup written before the data
 * updates. The app never deletes it.
 */
export function isMigrationBackup(_name: string): boolean {
  return MIGRATION_FILE_NAME_PATTERN.test(_name);
}

/**
 * Whether the file named `_name` is an internal backup the user chose not to
 * restore at a start. The app never deletes it: it can be the only copy of
 * the entries the device lacked.
 */
export function isDeclinedBackup(_name: string): boolean {
  return DECLINED_FILE_NAME_PATTERN.test(_name);
}

/** Options of PreImportBackupService.write(). */
export interface PreImportBackupWriteOptions {
  /**
   * The data is what an import of a file chosen in the settings stored,
   * nothing was changed since, and that file can still be imported again
   * (canBeImportedAgain).
   */
  unchangedImport?: boolean;
  /** Time in the file name, now by default. */
  now?: Date;
}

/**
 * The current data could not be written into a backup file before an
 * import, so nothing was imported.
 */
export class PreImportBackupError extends Error {
  constructor(public readonly reason: unknown) {
    super('The current data could not be saved before the import');
    this.name = 'PreImportBackupError';
  }
}

/** Name of the internal backup and of every export. */
const BACKUP_FILE_NAME = 'Beanconqueror.zip';

const AUTOMATIC_BACKUP_FILE_PREFIX = 'Beanconqueror_automatic_export_';

/**
 * Whether the backup file named `_fileName`, imported at `_importedAt`, is
 * at `_now` still there as it was imported, so it can be imported again
 * (times in milliseconds since epoch). Only then does the backup of the
 * data that import stored count as one of an unchanged import
 * (PreImportBackupWriteOptions.unchangedImport). Files the app replaces or
 * deletes itself do not count:
 * - Beanconqueror.zip is the name of the internal backup, which the
 *   automatic backups replace after every change and which the Files app
 *   shows on iOS, and of every export, which the next export replaces.
 * - The automatic backup of a day is replaced on that day, and can be
 *   deleted at start-up once a week has passed and newer ones are there
 *   (UIFileHelper.deleteOldAutomaticBackups()).
 * - A backup of this service that data was brought back from: the rotation
 *   after the next import can delete it, and the backup written before
 *   that import is then the only copy of that data.
 * A name that is not known does not count either.
 */
export function canBeImportedAgain(
  _fileName: unknown,
  _importedAt: number,
  _now: number,
): boolean {
  if (typeof _fileName !== 'string') {
    return false;
  }
  // Told by the name alone, also when a path or URI was passed.
  const name = _fileName.substring(_fileName.lastIndexOf('/') + 1);
  if (
    name === '' ||
    name === BACKUP_FILE_NAME ||
    name.startsWith(FILE_NAME_PREFIX)
  ) {
    return false;
  }
  if (name.startsWith(AUTOMATIC_BACKUP_FILE_PREFIX)) {
    const day = moment(
      name.substring(AUTOMATIC_BACKUP_FILE_PREFIX.length),
      'DD_MM_YYYY[.zip]',
      true,
    );
    return (
      day.isValid() &&
      day.isBefore(moment(_importedAt), 'day') &&
      !day.isBefore(
        moment(_now).subtract(AUTOMATIC_BACKUP_DAYS_KEPT, 'days'),
        'day',
      )
    );
  }
  return true;
}

/**
 * Time of `_date` in UTC as it is written into a file name. Unlike the local
 * time, it does not go back when the time zone changes or daylight saving
 * time ends, so the names sort by the time the files were written.
 */
function fileTimestamp(_date: Date): string {
  const pad = (_value: number, _length = 2) =>
    String(_value).padStart(_length, '0');
  return (
    `${pad(_date.getUTCFullYear(), 4)}-${pad(_date.getUTCMonth() + 1)}-${pad(_date.getUTCDate())}` +
    `_${pad(_date.getUTCHours())}-${pad(_date.getUTCMinutes())}-${pad(_date.getUTCSeconds())}` +
    `-${pad(_date.getUTCMilliseconds(), 3)}Z`
  );
}

/** Milliseconds since epoch of a time fileTimestamp() wrote. */
function timeOfTimestamp(_timestamp: string): number {
  const [year, month, day, hours, minutes, seconds, ms] = _timestamp
    .match(/\d+/g)
    .map(Number);
  return Date.UTC(year, month - 1, day, hours, minutes, seconds, ms);
}

function isBackupFile(_file: FileInfo): boolean {
  return FILE_NAME_PATTERN.test(_file.name);
}

function isAnyBackupFile(_name: string): boolean {
  return (
    FILE_NAME_PATTERN.test(_name) ||
    isMigrationBackup(_name) ||
    isDeclinedBackup(_name) ||
    isChangeBackup(_name)
  );
}

function isUnfinishedBackupFile(_file: FileInfo): boolean {
  return (
    _file.name.endsWith(UNFINISHED_SUFFIX) &&
    isAnyBackupFile(
      _file.name.substring(0, _file.name.length - UNFINISHED_SUFFIX.length),
    )
  );
}

function isUnchangedImport(_name: string): boolean {
  return _name.endsWith(`${UNCHANGED_IMPORT_SUFFIX}.zip`);
}

/** The names hold the time in UTC with fixed digits, so they sort by time. */
function newestFirst(_a: FileInfo, _b: FileInfo): number {
  const a = TIMESTAMP.exec(_a.name)?.[0] ?? '';
  const b = TIMESTAMP.exec(_b.name)?.[0] ?? '';
  if (a === b) {
    return 0;
  }
  return a < b ? 1 : -1;
}

/**
 * Backup files of the current data, written before an import replaces it
 * (see UIExportImportHelper.importBackup). They live in the app data
 * directory in the folder PRE_IMPORT_BACKUP_FOLDER, which the Files app
 * shows on iOS. The file picker of the import cannot open that directory on
 * Android, so they are also listed with the automatic backup files, from
 * where they can be imported again on both platforms.
 */
@Service()
export class PreImportBackupService {
  private readonly files = inject(PRE_IMPORT_BACKUP_FILES);
  private readonly uiLog = inject(UILog);

  /** False in the browser, where no backup files can be written. */
  public isAvailable(): boolean {
    return this.files.isAvailable();
  }

  /**
   * Writes `_zip` as a new backup and resolves its path in the app data
   * directory. Rejects when the file could not be written. The name of a
   * backup of an unchanged import ends in `_imported`.
   *
   * The file is written under a name ending in `.part` and only gets its
   * name once it is complete: a write that fails, for example because the
   * storage is full, can leave an empty or cut off file behind, which must
   * never count as a backup. Such a file is removed, here and before the
   * next backup is written, in case the app was closed while writing.
   */
  public async write(
    _zip: Blob,
    _options: PreImportBackupWriteOptions = {},
  ): Promise<string> {
    const suffix = _options.unchangedImport ? UNCHANGED_IMPORT_SUFFIX : '';
    const time = fileTimestamp(_options.now ?? new Date());
    return this.writeComplete(
      `${PRE_IMPORT_BACKUP_FOLDER}/${FILE_NAME_PREFIX}${time}${suffix}.zip`,
      _zip,
    );
  }

  /**
   * Writes `_zip` as the backup before the data updates, of which `_update`
   * is the first one still open, and resolves its path. Rejects when the
   * file could not be written; it is written like those of write().
   */
  public async writeBeforeMigration(
    _zip: Blob,
    _update: string,
    _now: Date = new Date(),
  ): Promise<string> {
    return this.writeComplete(
      `${PRE_IMPORT_BACKUP_FOLDER}/${MIGRATION_FILE_NAME_PREFIX}${_update}_${fileTimestamp(_now)}.zip`,
      _zip,
    );
  }

  /**
   * Whether a complete backup before the data updates, with `_update` as
   * the first one still open, was written already, at an earlier start
   * whose updates did not all finish. False when the backups cannot be
   * listed, so one is written then; never rejects.
   */
  public async hasMigrationBackup(_update: string): Promise<boolean> {
    try {
      return (await this.files.list(PRE_IMPORT_BACKUP_FOLDER)).some(
        (_file) =>
          MIGRATION_FILE_NAME_PATTERN.exec(_file.name)?.[1] === _update,
      );
    } catch (ex) {
      this.uiLog.error(
        'PreImportBackupService - backups before the data updates could not be listed',
        ex,
      );
      return false;
    }
  }

  /**
   * Writes `_zip`, the internal backup the user chose not to restore, as a
   * backup the app never deletes, and resolves its path. Rejects when the
   * file could not be written; it is written like those of write().
   */
  public async writeDeclined(
    _zip: Blob,
    _now: Date = new Date(),
  ): Promise<string> {
    return this.writeComplete(
      `${PRE_IMPORT_BACKUP_FOLDER}/${DECLINED_FILE_NAME_PREFIX}${fileTimestamp(_now)}.zip`,
      _zip,
    );
  }

  /**
   * Like writeDeclined() for the internal backup at `_path`, which cannot be
   * read as a backup: it is copied as it is.
   */
  public async copyDeclined(
    _path: string,
    _now: Date = new Date(),
  ): Promise<string> {
    return this.writeComplete(
      `${PRE_IMPORT_BACKUP_FOLDER}/${DECLINED_FILE_NAME_PREFIX}${fileTimestamp(_now)}.zip`,
      _path,
    );
  }

  /**
   * Writes `_zip`, all data before a change of many brews: deleting an
   * entry together with its brews, merging or splitting grinders. Resolves
   * its path; rejects when the file could not be written. It is written like
   * those of write().
   */
  public async writeBeforeChange(
    _zip: Blob,
    _now: Date = new Date(),
  ): Promise<string> {
    return this.writeComplete(
      `${PRE_IMPORT_BACKUP_FOLDER}/${CHANGE_FILE_NAME_PREFIX}${fileTimestamp(_now)}.zip`,
      _zip,
    );
  }

  /**
   * Whether writeDeclined() wrote a backup at or after `_time` (milliseconds
   * since epoch), so one of an internal backup not changed since is there.
   * False when the backups cannot be listed, so one is written then; never
   * rejects.
   */
  public async hasDeclinedBackupSince(_time: number): Promise<boolean> {
    try {
      return (await this.files.list(PRE_IMPORT_BACKUP_FOLDER)).some((_file) => {
        const timestamp = DECLINED_FILE_NAME_PATTERN.exec(_file.name)?.[1];
        return timestamp !== undefined && timeOfTimestamp(timestamp) >= _time;
      });
    } catch (ex) {
      this.uiLog.error(
        'PreImportBackupService - declined backups could not be listed',
        ex,
      );
      return false;
    }
  }

  /** `_zip` is the content, or the path of the file to copy. */
  private async writeComplete(
    path: string,
    _zip: Blob | string,
  ): Promise<string> {
    const unfinished = `${path}${UNFINISHED_SUFFIX}`;
    await this.removeUnfinishedBackups();
    try {
      await (typeof _zip === 'string'
        ? this.files.copy(_zip, unfinished)
        : this.files.write(unfinished, _zip));
      await this.files.rename(unfinished, path);
    } catch (ex) {
      await this.removeUnfinishedBackups();
      throw ex;
    }
    return path;
  }

  /** Removes what a write that did not complete left behind. Never rejects. */
  private async removeUnfinishedBackups(): Promise<void> {
    try {
      const unfinished = (
        await this.files.list(PRE_IMPORT_BACKUP_FOLDER)
      ).filter(isUnfinishedBackupFile);
      for (const file of unfinished) {
        await this.files.remove(`${PRE_IMPORT_BACKUP_FOLDER}/${file.name}`);
        this.uiLog.log(
          `PreImportBackupService - removed unfinished ${file.name}`,
        );
      }
    } catch (ex) {
      this.uiLog.error(
        'PreImportBackupService - unfinished backups could not be removed',
        ex,
      );
    }
  }

  /**
   * Deletes older backups of the kind of `_keep`, so PRE_IMPORT_BACKUPS_KEPT
   * of that kind are left: `_keep`, the path write() or writeBeforeChange()
   * resolved, and of the others first the newest ones that are
   * not backups of an unchanged import. Those only get a place that is left,
   * the newest ones first: their data can be imported again from the file it
   * came from. `_keep` always stays, also when a clock set back gave it an
   * older name. Other files are never touched. Never rejects: the backups
   * are only kept longer when deleting fails.
   *
   * After a few imports in a row, the newest backups only hold the data of
   * the files imported before. The data from before the first of them is
   * kept: once that import is done, the automatic backups are written with
   * the imported data, so this backup is the only copy of it.
   */
  public async removeOldBackups(_keep: string): Promise<void> {
    const kept = _keep.substring(_keep.lastIndexOf('/') + 1);
    const ofKind = isChangeBackup(kept)
      ? (_file: FileInfo) => isChangeBackup(_file.name)
      : isBackupFile;
    let backups: FileInfo[];
    try {
      backups = (await this.files.list(PRE_IMPORT_BACKUP_FOLDER)).filter(
        ofKind,
      );
    } catch (ex) {
      this.uiLog.error(
        'PreImportBackupService - backups could not be listed, none removed',
        ex,
      );
      return;
    }
    const others = backups
      .filter((_file) => _file.name !== kept)
      .sort(newestFirst);
    const older = [
      ...others.filter((_file) => !isUnchangedImport(_file.name)),
      ...others.filter((_file) => isUnchangedImport(_file.name)),
    ].slice(PRE_IMPORT_BACKUPS_KEPT - 1);
    for (const file of older) {
      const path = `${PRE_IMPORT_BACKUP_FOLDER}/${file.name}`;
      try {
        await this.files.remove(path);
        this.uiLog.log(`PreImportBackupService - removed ${path}`);
      } catch (ex) {
        this.uiLog.error(
          `PreImportBackupService - ${path} could not be removed`,
          ex,
        );
      }
    }
  }

  /**
   * Deletes the backup at `_path`, the path write() resolved. Never rejects:
   * the backup is only kept when deleting fails.
   */
  public async remove(_path: string): Promise<void> {
    try {
      await this.files.remove(_path);
      this.uiLog.log(`PreImportBackupService - removed ${_path}`);
    } catch (ex) {
      this.uiLog.error(
        `PreImportBackupService - ${_path} could not be removed`,
        ex,
      );
    }
  }

  /**
   * The backups before an import, before the data updates, before a
   * deletion and of declined internal backups, newest first.
   * None when they cannot be listed; never rejects.
   */
  public async list(): Promise<FileInfo[]> {
    if (!this.files.isAvailable()) {
      return [];
    }
    try {
      return (await this.files.list(PRE_IMPORT_BACKUP_FOLDER))
        .filter((_file) => isAnyBackupFile(_file.name))
        .sort(newestFirst);
    } catch (ex) {
      this.uiLog.error(
        'PreImportBackupService - backups could not be listed',
        ex,
      );
      return [];
    }
  }
}
