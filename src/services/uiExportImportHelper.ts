import { inject, Injector, Service } from '@angular/core';

import { ModalController, Platform } from '@ionic/angular';

import { Directory } from '@capacitor/filesystem';
import { TranslateService } from '@ngx-translate/core';
/**
 * Handles every helping functionalities
 */

import type { Entry, FileEntry } from '@zip.js/zip.js';
import moment from 'moment';
import { firstValueFrom } from 'rxjs';

import { ImportNotRolledBackError } from '../classes/importNotRolledBackError';
import { RESTORE_SOURCE } from '../interfaces/changeTracking/iRestoreNote';
import { SettingsChooseAutomaticBackupToImportComponent } from '../popover/settings-choose-automatic-backup-to-import/settings-choose-automatic-backup-to-import.component';
import { StartPage } from '../popover/start-data/start-page';
import {
  importSummary,
  summarize,
} from '../stores/settings/import-sheet-rules';
import { storedLanguage } from '../stores/settings/settings-rules';
import {
  backupDate,
  DatabaseWay,
  lossRows,
  START_COUNTED,
  StartBackup,
  StartFile,
  StartImportOutcome,
  startSteps,
  StartView,
  viewAfterImport,
} from '../stores/settings/start-data-rules';
import {
  AttachmentExportService,
  ExportFolder,
  ExportProgress,
  FullExportResult,
  PickedFolderResult,
} from './attachmentManifest/attachment-export.service';
import {
  BACKUP_COUNTED,
  BackupCounts,
  backupCountsOf,
  chunkFileName,
  countTrackedRecords,
  EXPORT_CHUNKING_CONFIG,
  exportFiles,
  holdsDataToSave,
  holdsMoreThanDevice,
  holdsUnchangedImport,
  IncompleteExportError,
  NotABackupError,
  splitExportJoinProblem,
} from './backup-format-rules';
import { DatabaseRenewal } from './database-renewal';
import { appLanguageOfSystem } from './i18n/start-language-rules';
import {
  PreImportBackupError,
  PreImportBackupService,
} from './preImportBackup/pre-import-backup.service';
import { UIAlert } from './uiAlert';
import { UIBrewStorage } from './uiBrewStorage';
import { UIFileHelper } from './uiFileHelper';
import { UILog } from './uiLog';
import { UISettingsStorage } from './uiSettingsStorage';
import { ImportResult, StoredValues, UIStorage } from './uiStorage';
import { ViewReload } from './view-reload';

const EXPORT_MAIN_FILE_NAME = 'Beanconqueror.json';
const INTERNAL_BACKUP_ZIP = 'Beanconqueror.zip';
const INTERNAL_BACKUP_PART = 'Beanconqueror.zip.part';
/** Written beside Beanconqueror.zip, so the start need not read that file. */
const INTERNAL_BACKUP_SUMMARY = 'Beanconqueror.zip.meta.json';
const INTERNAL_BACKUP_SUMMARY_PART = 'Beanconqueror.zip.meta.json.part';
const INTERNAL_BACKUP_SUMMARY_VERSION = 1;
// Loaded on first use: only backups, imports and exports read or write a
// ZIP, and bundled it would be compiled at every start.
const loadZip = () => import('@zip.js/zip.js');

/** Yields a macrotask so input events and frames are not blocked during large exports. */
function yieldToMain(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}
/** The counted collections of a backup file. */
export type BackupEntries = Partial<
  Record<keyof BackupCounts, readonly unknown[]>
>;

/**
 * What is stored beside Beanconqueror.zip. `size` and `mtime` are those of
 * the file it was written for: a backup of the same size can follow without
 * a new summary, when the app is ended before the summary is written.
 */
interface InternalBackupSummary {
  version: number;
  size: number;
  mtime: number;
  counts: BackupCounts;
}

/** An import the start page can run, and what the file holds. */
interface StartImport {
  readonly file: StartFile;
  /** The current data cannot be read, so it is not saved first. */
  readonly unreadable: boolean;
  readonly run: (
    _replacing: (_written?: string) => void,
  ) => Promise<ImportResult>;
}

/** Where the start page is: what it shows and what happened before. */
interface StartPageState {
  current: StartView;
  /** The data an import put on the device, unless a later one failed. */
  imported?: 'internal' | 'other';
  /** The backup written before the last import that wrote one. */
  written?: string;
}

/** What `_stored` holds of the collections the start counts. */
function startFileOf(_stored: Readonly<Record<string, unknown>>): StartFile {
  const list = (_key: string): readonly unknown[] => {
    const value = _stored[_key];
    return Array.isArray(value) ? value : [];
  };
  return summarize({
    BREWS: list('BREWS'),
    BEANS: list('BEANS'),
    PREPARATION: list('PREPARATION'),
    MILL: list('MILL'),
  });
}

/** How an import at the start that rejected ended. */
function startImportFailure(_error: unknown): StartImportOutcome {
  if (_error instanceof PreImportBackupError) {
    return {
      kind: 'nothingChanged',
      messageKey: 'PRE_IMPORT_BACKUP_FAILED',
      cause: _error.reason,
    };
  }
  if (_error instanceof ImportNotRolledBackError) {
    return {
      kind: 'notRolledBack',
      backupWritten: _error.messageKey === 'IMPORT_NOT_ROLLED_BACK',
      cause: _error.cause,
    };
  }
  return { kind: 'failed', cause: _error };
}

/**
 * The error that made an import fail, for the technical details of the
 * message: the one inside when only its consequence was wrapped around it.
 */
export function importFailureCause(_error: unknown): unknown {
  if (_error instanceof PreImportBackupError) {
    return _error.reason;
  }
  if (_error instanceof ImportNotRolledBackError) {
    return _error.cause;
  }
  return _error;
}

@Service()
export class UIExportImportHelper {
  private readonly uiSettings = inject(UISettingsStorage);
  uiStorage = inject(UIStorage);
  private readonly uiLog = inject(UILog);
  private readonly platform = inject(Platform);
  private readonly viewReload = inject(ViewReload);
  private readonly databaseRenewal = inject(DatabaseRenewal);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly modalController = inject(ModalController);
  private readonly preImportBackup = inject(PreImportBackupService);
  private readonly startPage = inject(StartPage);
  // Resolved on use: it brings in every storage, which most users of this
  // helper never need.
  private readonly injector = inject(Injector);

  /**
   *
   */
  private isAppReady = -1;

  /**
   * Set when the internal backup was to be restored at start-up, but was
   * not: the current data could not be saved first, or the import failed.
   * Beanconqueror.zip still holds the data to restore, so the automatic
   * backups leave it alone for the rest of this session, and the next start
   * can offer the restore again.
   */
  private internalBackupNotRestored = false;

  /**
   * Set when the user chose not to restore the internal backup at start-up
   * and it could not be written into a backup file of its own. The
   * automatic backups then leave Beanconqueror.zip alone for this session.
   */
  private declinedInternalBackupNotKept = false;

  /**
   * Set when the database could not be read at start-up. Beanconqueror.zip
   * is then the only copy known to be readable, so the automatic backups
   * leave it alone until every collection was read (allCollectionsRead).
   */
  private databaseNotRead = false;

  /**
   * Whether restoring the internal backup was started at this start-up but
   * not completed. Only reads the flag.
   */
  public restoreAtStartFailed(): boolean {
    return this.internalBackupNotRestored;
  }

  /** Called once every collection was read, at start-up or after an import. */
  public allCollectionsRead(): void {
    this.databaseNotRead = false;
  }

  /** Whether importBackup() writes the current data into a file first. */
  public savesBackupBeforeImport(): boolean {
    return this.preImportBackup.isAvailable();
  }

  /**
   * Replaces the stored data with a parsed backup (UIStorage.import()).
   *
   * First the current data is written into a backup file in the app data
   * directory (PreImportBackupService). It is the same ZIP an export writes,
   * so it holds no credentials (they stay on the device anyway) and no values
   * of this installation. Only then is anything replaced. If the current
   * data cannot be read or the file cannot be written, nothing is imported
   * and this rejects with PreImportBackupError. Unlike the copy the import
   * rolls back to, the file is not lost when the app is closed during the
   * import.
   *
   * No file is written:
   * - in the browser: the app has no file system there (UIFileHelper only
   *   works on iOS and Android), and no import could open such a file again.
   *   The browser build is used for development, so the import is not
   *   stopped there; it still rolls back from its copy in memory when it
   *   fails.
   * - when the device stores neither settings nor entries, as after a loss
   *   of all data: there is nothing to save, and an empty file would push a
   *   real backup out of the ones kept.
   *
   * After a completed import, older backups are removed, those of data
   * that had not just been imported from a file last
   * (PreImportBackupService.removeOldBackups). A failed import removes
   * none: the file it was started from can be one of them, and after a
   * restore of the internal backup that could not be rolled back the first
   * backup written is the only one of the data from before; those of the
   * next starts, which offer the restore again, hold the mix that was left
   * and would push it out. When that restore was rolled back, the backup
   * just written is removed again: the stored data is the same as before,
   * and one would be added at every such start. It stays when the database
   * cannot be read afterwards.
   *
   * Rejects with ImportNotRolledBackError when the import failed and could
   * not be rolled back; the backup written before is never removed then.
   *
   * `_fileName` is the name of the backup file chosen in the settings, when
   * it is known. Only while that file can still be imported again does the
   * backup before the next import count as one of an unchanged import
   * (holdsUnchangedImport).
   *
   * `_currentDataUnreadable` is only set for a backup chosen at start-up
   * because the database still could not be read right before: the current
   * data is then not saved first, instead of stopping the import.
   *
   * `_replacing` is called with the path of the file written, if any, once
   * the current data is saved (or needs no saving), right before anything
   * is replaced; never when saving failed.
   */
  public async importBackup(
    _data: unknown,
    _source: RESTORE_SOURCE,
    _fileName?: string,
    _currentDataUnreadable = false,
    _replacing: (_written?: string) => void = () => undefined,
  ): Promise<ImportResult> {
    const { written, current } = await this.__writeBackupBeforeImport(
      _currentDataUnreadable,
    );
    _replacing(written);
    let completed = false;
    let rolledBack = false;
    try {
      // The values the file was written from are the copy to roll back to.
      const result: ImportResult = await this.uiStorage.import(
        _data,
        _source,
        _fileName,
        _currentDataUnreadable,
        current,
      );
      completed = result?.BACKUP === false;
      rolledBack = result?.BACKUP === true;
      return result;
    } catch (ex) {
      // Only here is it known whether a backup file was written before.
      throw ex instanceof ImportNotRolledBackError && written !== undefined
        ? new ImportNotRolledBackError(true, ex.cause)
        : ex;
    } finally {
      // Neither rejects, so a failed import keeps its own error.
      if (
        written !== undefined &&
        _source === 'internal_backup' &&
        rolledBack &&
        // The file is only a second copy while the data can be read.
        (await this.uiStorage.getDataState()) !== 'unknown'
      ) {
        await this.preImportBackup.remove(written);
      } else if (written !== undefined && completed) {
        await this.preImportBackup.removeOldBackups(written);
      }
    }
  }

  /**
   * Resolves the path of the written file, none when none is needed, and
   * the values read for it. Whether there is data to save is decided on the
   * values the file is written from, so data that cannot be read stops the
   * import instead of being taken for none.
   */
  private async __writeBackupBeforeImport(
    _currentDataUnreadable: boolean,
  ): Promise<{ written?: string; current?: StoredValues }> {
    if (!this.preImportBackup.isAvailable()) {
      this.uiLog.info(
        'Backup before import - skipped, there is no file system in the browser',
      );
      return {};
    }
    if (_currentDataUnreadable) {
      this.uiLog.error(
        'Backup before import - skipped, the current data could not be read at start-up',
      );
      return {};
    }
    try {
      const current = await this.uiStorage.readValues();
      const stored = current.values;
      if (!holdsDataToSave(stored)) {
        this.uiLog.info('Backup before import - skipped, no data stored');
        return { current };
      }
      const written = await this.preImportBackup.write(
        await this.buildExportZIP(stored),
        { unchangedImport: holdsUnchangedImport(stored, Date.now()) },
      );
      this.uiLog.log(`Backup before import - written to ${written}`);
      return { written, current };
    } catch (ex) {
      this.uiLog.error(
        'Backup before import - could not be written, nothing is imported',
        ex,
      );
      throw new PreImportBackupError(ex);
    }
  }

  /**
   * Writes the current data into a backup file before the data updates at
   * a start change entries, of which `_update` is the first one still open:
   * the same content as before an import, in a file of its own that is
   * listed with the backups to import and never deleted by the app
   * (PreImportBackupService.writeBeforeMigration). When `_keepEarlier` and
   * an earlier start wrote one for the same `_update`, that one is kept and
   * no other is written. Resolves false when the data could
   * not be read or the file not written, after telling the user; the caller
   * then changes nothing. True in the browser, where no file can be written
   * (see importBackup()).
   */
  public async writeBackupBeforeMigration(
    _update: string,
    _keepEarlier: boolean,
  ): Promise<boolean> {
    if (!this.preImportBackup.isAvailable()) {
      this.uiLog.info(
        'Backup before migration - skipped, there is no file system in the browser',
      );
      return true;
    }
    if (
      _keepEarlier &&
      (await this.preImportBackup.hasMigrationBackup(_update))
    ) {
      this.uiLog.info(
        `Backup before migration - kept the one written before ${_update} at an earlier start`,
      );
      return true;
    }
    try {
      const written = await this.preImportBackup.writeBeforeMigration(
        await this.buildExportZIP((await this.uiStorage.readValues()).values),
        _update,
      );
      this.uiLog.log(`Backup before migration - written to ${written}`);
      return true;
    } catch (ex) {
      this.uiLog.error(
        'Backup before migration - could not be written, nothing is changed',
        ex,
      );
      await this.__sayAtStart('MIGRATION_BACKUP_FAILED');
      return false;
    }
  }

  /**
   * Writes all data into a backup file before a change of many brews:
   * deleting an entry together with its brews, merging or splitting
   * grinders. Resolves false when the data could not be read or the file not
   * written; the caller then changes nothing. True in the browser, where no
   * file can be written.
   */
  public async writeBackupBeforeChange(): Promise<boolean> {
    if (!this.preImportBackup.isAvailable()) {
      this.uiLog.info(
        'Backup before change - skipped, there is no file system in the browser',
      );
      return true;
    }
    try {
      const written = await this.preImportBackup.writeBeforeChange(
        await this.buildExportZIP((await this.uiStorage.readValues()).values),
      );
      this.uiLog.log(`Backup before change - written to ${written}`);
      await this.preImportBackup.removeOldBackups(written);
      return true;
    } catch (ex) {
      this.uiLog.error(
        'Backup before change - could not be written, nothing is changed',
        ex,
      );
      return false;
    }
  }

  /**
   * Writes the zip of the data together with every photo and flow profile
   * file into `_folder`; see AttachmentExportService.
   */
  public async writeFullExport(
    _folder: ExportFolder,
    _onProgress?: ExportProgress,
  ): Promise<FullExportResult> {
    return this.injector
      .get(AttachmentExportService)
      .writeExport(
        _folder,
        await this.buildExportZIP(),
        undefined,
        _onProgress,
      );
  }

  /** See AttachmentExportService.moveToPickedFolder(). */
  public moveToPickedFolder(
    _from: string,
    _to: string,
  ): Promise<PickedFolderResult> {
    return this.injector
      .get(AttachmentExportService)
      .moveToPickedFolder(_from, _to);
  }

  /**
   * `_stored` are the values of UIStorage.export() when the caller already
   * read them; otherwise they are read here.
   */
  public async buildExportZIP(_stored?: any): Promise<Blob> {
    const _data = _stored ?? (await this.uiStorage.export());

    const { main, parts } = exportFiles(_data);

    const { BlobWriter, configure, TextReader, ZipWriter } = await loadZip();
    if (this.platform.is('ios')) {
      // iOS got corrupt zip file, when compression is used, removing this, results into a bigger zip file, but leads into a working zip file again.
      configure({ useCompressionStream: false });
    }
    const zipWriter = new ZipWriter(new BlobWriter());

    await zipWriter.add(
      EXPORT_MAIN_FILE_NAME,
      new TextReader(JSON.stringify(main)),
    );

    for (const part of parts) {
      await yieldToMain();
      await zipWriter.add(
        part.fileName,
        new TextReader(JSON.stringify(part.content)),
      );
    }

    if (parts.length > 0) {
      await yieldToMain();
    }

    const zipFileBlob = await zipWriter.close();
    return zipFileBlob;
  }

  public async getJSONFromZIPArrayBufferContent(
    _arrayBuffer: Uint8Array<ArrayBuffer> | ArrayBuffer,
  ): Promise<any> {
    const { BlobReader, TextWriter, ZipReader } = await loadZip();
    const readBlob = new Blob([_arrayBuffer], {
      type: 'application/zip',
    });
    const zipFileReader = new BlobReader(readBlob);
    const zipReader = new ZipReader(zipFileReader);

    let entries: Entry[];
    try {
      entries = await zipReader.getEntries();
    } catch (ex) {
      // A cut off or empty file: nothing in it can be imported.
      throw new NotABackupError(
        `The zip file cannot be read: ${ex instanceof Error ? ex.message : String(ex)}`,
      );
    }
    if (entries.length == 0) {
      await zipReader.close();
      throw new NotABackupError('The zip file is empty');
    }
    const foundGeneralEntry = entries.find(
      (e) => e.filename === EXPORT_MAIN_FILE_NAME,
    );
    if (
      foundGeneralEntry === undefined ||
      !this.isFileEntry(foundGeneralEntry)
    ) {
      await zipReader.close();
      throw new NotABackupError(
        `The zip file holds no ${EXPORT_MAIN_FILE_NAME}`,
      );
    }

    const generalWriter = new TextWriter();
    const generalImportText = await foundGeneralEntry.getData(generalWriter);
    const importJSONData = JSON.parse(generalImportText);
    try {
      await this.__joinSplitParts(entries, importJSONData);
    } finally {
      await zipReader.close();
    }
    return importJSONData;
  }

  /**
   * Adds the further parts of a split export to `_main`, the content of its
   * Beanconqueror.json. Rejects when a part is missing.
   */
  private async __joinSplitParts(
    entries: Entry[],
    _main: Record<string, unknown[]>,
  ): Promise<void> {
    const joinProblem = splitExportJoinProblem(
      _main,
      entries
        .filter((entry) => this.isFileEntry(entry))
        .map((entry) => entry.filename),
    );
    if (joinProblem !== null) {
      throw new IncompleteExportError(joinProblem);
    }
    const { TextWriter } = await loadZip();
    // handle chunked import data
    for (const c of EXPORT_CHUNKING_CONFIG) {
      // start at index 1 because chunk 0 is always in the main file
      let i = 1;
      let entry: Entry;
      while (
        (entry = entries.find(
          (e) => e.filename === chunkFileName(c.fileName, i),
        )) !== undefined &&
        this.isFileEntry(entry)
      ) {
        this.uiLog.log(`Found ${entry.filename} - Import`);
        const textWriter = new TextWriter();
        const chunkJSON = await entry.getData(textWriter);
        const chunk = JSON.parse(chunkJSON);
        _main[c.propertyName].push(...chunk);
        i++;
      }
    }
  }

  private isFileEntry(entry: Entry): entry is FileEntry {
    return !entry.directory;
  }

  private async __getBiggerFileBackupOrAutomatic(): Promise<{
    fileData: any;
    isAutomaticBackup: boolean;
    unreadable: boolean;
  }> {
    const parsedJSON: any = await this.readBackupZIPFile();

    //const biggestAutomaticBackupFileContent = await this.__getBiggestAutomaticBackupFileContent();
    const isAutomaticBackup = false;
    let fileData: any;
    this.uiLog.log(
      '__getBiggerFileBackupOrAutomatic - Get backup and automatic backup and check besides',
    );
    // A new app only holds settings and a version. One with beans but no brew
    // yet has no BREWS either, but entries to restore.
    if (
      parsedJSON &&
      ('BREWS' in parsedJSON || countTrackedRecords(parsedJSON) > 0)
    ) {
      fileData = parsedJSON;
    }
    return { fileData, isAutomaticBackup, unreadable: parsedJSON === null };
  }
  private async checkBackupAndSeeIfDataAreCorrupted() {
    try {
      this.uiLog.log(
        'checkBackupAndSeeIfDataAreCorrupted - Check if we got a corruption',
      );
      if (this.databaseNotRead) {
        // A backup was chosen in its place (checkDatabaseReadable).
        return;
      }
      const dataState = await this.uiStorage.getDataState();
      if (dataState === 'unknown') {
        await this.__reloadOrAskAboutUnreadableDatabase();
        return;
      }
      const hasData = dataState === 'data';

      const summary = await this.__readInternalBackupSummary();
      // Read while the database is counted, neither changes anything.
      const backup = summary
        ? undefined
        : this.__getBiggerFileBackupOrAutomatic();
      let actualUIStorageDataObj;
      if (hasData) {
        try {
          actualUIStorageDataObj = await this.uiStorage.hasCorruptedData(
            undefined,
            true,
          );
        } catch (ex) {
          this.uiLog.error('Not all of the stored data could be read', ex);
          await this.__reloadOrAskAboutUnreadableDatabase();
          return;
        }
      }
      if (
        hasData &&
        summary &&
        !holdsMoreThanDevice(summary.counts, actualUIStorageDataObj?.DATA)
      ) {
        this.uiLog.log(
          'checkBackupAndSeeIfDataAreCorrupted - Check over - the summary of the internal backup holds no more data, the file is not read',
        );
        return;
      }

      // Otherwise the file decides, as it is the one restored.
      const { fileData, isAutomaticBackup, unreadable }: any = await (backup ??
        this.__getBiggerFileBackupOrAutomatic());

      if (fileData) {
        // Counted as an import would store it: after the copies of entries
        // sharing a uuid were cleaned up, a backup written before has more
        // entries than the device, although nothing was lost. The device is
        // counted the same way (UIStorage.hasCorruptedData), so copies it
        // still stores before the cleanup do not hide a lost entry either.
        await this.uiStorage.removeDuplicateEntries(fileData);
        if (!hasData && isAutomaticBackup === false) {
          /**We don't have any data, so we import the latest file data
           * But we just import the latest backup file data, and not the latest automatic backup, because we sort by biggest size.
           */
          this.uiLog.log(
            "checkBackupAndSeeIfDataAreCorrupted - We didn't find any data, so import the backup file directly.",
          );
          await this.__restoreSilently(fileData);
        } else {
          const dataObj = actualUIStorageDataObj?.DATA;
          // Without counts of the database, the data counts as corrupted.
          const somethingCorrupted = holdsMoreThanDevice(
            {
              BEANS: fileData.BEANS?.length,
              BREWS: fileData.BREWS?.length,
              PREPARATION: fileData.PREPARATION?.length,
              MILL: fileData.MILL?.length,
            },
            dataObj,
          );

          this.uiLog.log(
            'checkBackupAndSeeIfDataAreCorrupted- Check over - if we got a deep corruption - Result: ' +
              somethingCorrupted,
          );
          if (somethingCorrupted) {
            await this.askAboutDataLoss(dataObj, fileData);
          } else {
            this.uiLog.log(
              "checkBackupAndSeeIfDataAreCorrupted - Check over - we didn't find any corrupted data, don't import",
            );
          }
        }
      } else {
        this.uiLog.log(
          "checkBackupAndSeeIfDataAreCorrupted - We didn't find any json backup data so we can't do any checks",
        );
        // Here with a summary, the file held more than the device.
        if (unreadable && (!hasData || summary)) {
          await this.__keepUnreadableInternalBackup();
        }
      }
    } catch (ex) {
      this.uiLog.log(
        'Check over - if we got a deep corruption - Result exception: ',
        ex,
      );
    }
  }

  /**
   * Beanconqueror.zip is there but cannot be read as a backup, while the
   * database is empty or held less. The automatic backups replace the file
   * within seconds, so it is copied as it is first: parts of it may still be
   * saved. Says so once. Never rejects.
   */
  private async __keepUnreadableInternalBackup(): Promise<void> {
    if (!(await this.uiFileHelper.statInternalFile(INTERNAL_BACKUP_ZIP))) {
      return;
    }
    const kept = await this.__keepInternalBackup(() =>
      this.preImportBackup.copyDeclined(INTERNAL_BACKUP_ZIP),
    );
    if (kept !== 'before') {
      await this.__useStartLanguage(true);
      await this.__sayAtStart(
        kept === 'now'
          ? 'START_DATA.BACKUP_NOT_READ_KEPT'
          : 'START_DATA.BACKUP_NOT_READ',
      );
    }
  }

  /**
   * The internal backup the user chose not to restore holds entries the
   * device lacks, and the next automatic backup replaces it and the backup
   * of the day. So `_write` writes it as a backup file first, listed with
   * those to import and never deleted by the app (PreImportBackupService
   * .writeDeclined). Until Beanconqueror.zip changes, every start offers it
   * again; one written since its last change is kept and no other is
   * written. When writing fails, the automatic backups leave
   * Beanconqueror.zip alone for this session, and the next start offers it
   * again. Resolves when it was kept; never rejects.
   */
  private async __keepInternalBackup(
    _write: () => Promise<string>,
  ): Promise<'now' | 'before' | 'not'> {
    if (!this.preImportBackup.isAvailable()) {
      // The browser has no file system, and so no internal backup either.
      this.uiLog.info('Declined internal backup - kept, no file system');
      return 'before';
    }
    try {
      const internalBackup =
        await this.uiFileHelper.statInternalFile(INTERNAL_BACKUP_ZIP);
      if (
        Number.isFinite(internalBackup?.mtime) &&
        (await this.preImportBackup.hasDeclinedBackupSince(
          internalBackup.mtime,
        ))
      ) {
        this.uiLog.log(
          'Declined internal backup - kept at an earlier start, not written again',
        );
        return 'before';
      }
      this.uiLog.log(`Declined internal backup - kept in ${await _write()}`);
      return 'now';
    } catch (ex) {
      this.declinedInternalBackupNotKept = true;
      this.uiLog.error(
        'Declined internal backup - could not be written, Beanconqueror.zip is kept',
        ex,
      );
      return 'not';
    }
  }

  /**
   * The internal backup holds more than the device: the start page asks to
   * import it or to keep the current data, and runs the import. Until the
   * internal backup was imported, Beanconqueror.zip is left alone and the
   * next start asks again; kept, it is written as a backup file of its own
   * first. Resolves once the start can go on.
   */
  public async askAboutDataLoss(
    _device: BackupCounts | undefined,
    _backup: BackupEntries,
  ): Promise<void> {
    await this.__useStartLanguage(true);
    const file = startFileOf(_backup);
    let failed = false;
    const end = await this.__decideOnStartPage(
      {
        kind: 'loss',
        rows: lossRows(_device, file.counts),
        date: backupDate(
          await this.__internalBackupTime(),
          file.newest,
          await this.__deviceNewest(),
        ),
      },
      {
        file,
        unreadable: false,
        run: async (_replacing) => {
          failed = true;
          const result = await this.importBackup(
            _backup,
            'internal_backup',
            undefined,
            false,
            _replacing,
          );
          failed = result?.BACKUP !== false;
          return result;
        },
      },
    );
    this.uiLog.log(`Data loss at start-up - ${end}`);
    if (end === 'kept') {
      await this.__keepInternalBackup(async () =>
        this.preImportBackup.writeDeclined(await this.buildExportZIP(_backup)),
      );
    }
    // Also kept after a failed restore: its data may be needed again.
    if (end === 'other' || (end === 'kept' && failed)) {
      this.internalBackupNotRestored = true;
    }
  }

  /**
   * Shows `_first` on the start page and answers it until a way was chosen:
   * `import` runs `_internal`, `choose` and `previous` a backup chosen from
   * the list, the one written before the last import already chosen for
   * `previous`. After an import that changed nothing the page from before
   * shows again; "Next" after a failed import goes on with the start, or
   * back to what was last found about a database that cannot be read.
   * Resolves which data is on the device: kept, the internal backup or
   * something else.
   */
  private async __decideOnStartPage(
    _first: StartView,
    _internal?: StartImport,
  ): Promise<'kept' | 'internal' | 'other'> {
    const page = this.startPage;
    const state: StartPageState = { current: _first };
    let unreadable = _first;
    await page.show(_first);
    for (;;) {
      const answer = await page.answer();
      if (answer === 'keep') {
        await page.close();
        return 'kept';
      }
      if (
        answer === 'next' &&
        (state.imported !== undefined || _first.kind !== 'unreadable')
      ) {
        await page.close();
        return state.imported ?? 'other';
      }
      if (answer === 'next') {
        state.current = unreadable;
      } else if (answer === 'renew' || answer === 'delete') {
        state.current = await this.__renewOnStartPage(answer);
        if (state.current.kind === 'unreadable') {
          unreadable = state.current;
        }
      } else {
        await this.__importOnStartPage(answer, _internal, state);
      }
      await page.show(state.current);
    }
  }

  /**
   * For a database that does not open any more: `renew` shows which backup
   * comes back, `delete` deletes the database and loads the page again. That
   * start finds no data and restores the internal backup by itself
   * (__restoreSilently), also when the app is closed in between. Resolves
   * the page to show next.
   */
  private async __renewOnStartPage(
    _answer: 'renew' | 'delete',
  ): Promise<StartView> {
    if (_answer === 'renew') {
      return { kind: 'renew', backup: await this.__internalBackupToRestore() };
    }
    try {
      await this.uiAlert.showLoadingSpinner('PLEASE_WAIT_DO_NOT_CLOSE_APP');
      await this.databaseRenewal.renew();
    } catch (ex) {
      this.uiLog.error('The database could not be deleted', ex);
      await this.__sayAtStart('START_DATA.NOT_RENEWED', ex);
    }
    // Trying again would fail alike; the backups can be shared from there.
    return this.__unreadableView('rescue');
  }

  /** Before the app is deleted, the user has to know which backup is good. */
  private async __unreadableView(_way: DatabaseWay): Promise<StartView> {
    const view = { kind: 'unreadable', way: _way } as const;
    if (_way !== 'rescue') {
      return view;
    }
    const { fileData } = await this.__getBiggerFileBackupOrAutomatic();
    return { ...view, backupNotRead: !fileData };
  }

  /** What the start restores into an empty database, when there is something. */
  private async __internalBackupToRestore(): Promise<StartBackup | undefined> {
    await this.uiAlert.showLoadingSpinner('FULL_IMPORT_READING');
    try {
      const { fileData } = await this.__getBiggerFileBackupOrAutomatic();
      if (!fileData) {
        return undefined;
      }
      // Counted as the start restores it.
      await this.uiStorage.removeDuplicateEntries(fileData);
      return {
        date: backupDate(
          await this.__internalBackupTime(),
          undefined,
          undefined,
        ),
        counts: startFileOf(fileData).counts,
      };
    } finally {
      await this.uiAlert.hideLoadingSpinner();
    }
  }

  /**
   * Runs the import `_answer` asks for and notes in `_state` how it ended:
   * the page to show next, which data is on the device and the backup
   * written before. After an import that changed nothing, it says why and
   * the page stays.
   */
  private async __importOnStartPage(
    _answer: 'import' | 'choose' | 'previous',
    _internal: StartImport | undefined,
    _state: StartPageState,
  ): Promise<void> {
    const chosen =
      _answer === 'import'
        ? _internal
        : await this.__chooseAtStart(
            _answer === 'previous' ? _state.written : undefined,
            _state.current.kind === 'unreadable' &&
              _state.current.way === 'rescue',
          );
    if (!chosen) {
      return;
    }
    const { outcome, written } = await this.__runOnStartPage(chosen);
    _state.written = written ?? _state.written;
    if (outcome.kind === 'nothingChanged') {
      await this.__sayNothingChanged(outcome);
      return;
    }
    _state.imported =
      outcome.kind !== 'imported'
        ? undefined
        : chosen === _internal
          ? 'internal'
          : 'other';
    _state.current =
      viewAfterImport(outcome, chosen.file, 'DATA_BACKUP.DONE_TITLE') ??
      _state.current;
  }

  /**
   * Runs an import at the start while the page lists its steps, and tells
   * how it ended. Never rejects.
   */
  private async __runOnStartPage(
    _import: StartImport,
  ): Promise<{ outcome: StartImportOutcome; written?: string }> {
    const steps = startSteps(
      this.preImportBackup.isAvailable() && !_import.unreadable,
    );
    await this.startPage.show({ kind: 'running', steps, current: steps[0] });
    let written: string | undefined;
    try {
      const result = await _import.run((_written) => {
        written = _written;
        void this.startPage.show({
          kind: 'running',
          steps,
          current: 'replace',
        });
      });
      if (result?.BACKUP === false) {
        this.uiLog.log('Imported the backup at start-up');
        return {
          outcome: { kind: 'imported', backupWritten: written !== undefined },
          written,
        };
      }
      this.uiLog.error('Import at start-up rolled back');
      return {
        outcome: {
          kind: 'nothingChanged',
          messageKey: 'IMPORT_UNSUCCESSFULLY_DATA_NOT_CHANGED',
          cause: result?.cause,
        },
      };
    } catch (ex) {
      this.uiLog.error('Could not import the backup at start-up', ex);
      return { outcome: startImportFailure(ex), written };
    }
  }

  /** Says that the import changed nothing, and why. Never rejects. */
  private async __sayNothingChanged(
    _outcome: StartImportOutcome & { kind: 'nothingChanged' },
  ): Promise<void> {
    try {
      await this.uiAlert.showMessageWithDetails(
        _outcome.messageKey,
        _outcome.cause,
        'DATA_BACKUP.NOTHING_CHANGED_TITLE',
      );
    } catch (ex) {
      this.uiLog.error('Message at start-up not shown', ex);
    }
  }

  /**
   * Opens the list of backups, `_written` chosen already, and reads the one
   * chosen; undefined when none was chosen or it cannot be read, after
   * saying why. The current data is only imported over without a backup of
   * it when it still cannot be read. With `_onlyToShare` nothing can be
   * imported, and the list says that sharing is what it is for.
   */
  private async __chooseAtStart(
    _written: string | undefined,
    _onlyToShare: boolean,
  ): Promise<StartImport | undefined> {
    const modal = await this.modalController.create({
      component: SettingsChooseAutomaticBackupToImportComponent,
      id: SettingsChooseAutomaticBackupToImportComponent.POPOVER_ID,
      componentProps: {
        chosen: _written?.substring(_written.lastIndexOf('/') + 1),
        hintKey: _onlyToShare
          ? 'START_DATA.LIST_HINT_RESCUE'
          : this.databaseNotRead
            ? 'START_DATA.LIST_HINT_UNREADABLE'
            : 'START_DATA.IMPORT_HINT',
      },
    });
    await modal.present();
    const uri: string = (await modal.onWillDismiss())?.data?.choosenURI;
    if (!uri) {
      return undefined;
    }
    let parsed: unknown;
    try {
      await this.uiAlert.showLoadingSpinner('FULL_IMPORT_READING');
      parsed = await this.getJSONFromZIPArrayBufferContent(
        await this.uiFileHelper.readFileAsUint8Array(uri),
      );
      await this.uiAlert.hideLoadingSpinner();
    } catch (ex) {
      this.uiLog.error('Could not read the backup chosen at start-up', ex);
      await this.__sayAtStart('ERROR_ON_FILE_READING', ex);
      return undefined;
    }
    const summary = importSummary(parsed);
    if (summary.kind === 'broken') {
      await this.__sayAtStart('INVALID_FILE_DATA', summary.problem);
      return undefined;
    }
    // Read again with all attempts: only data that still cannot be read is
    // imported over without a backup of it.
    const unreadable = (await this.uiStorage.getDataState()) === 'unknown';
    const fileName = uri.substring(uri.lastIndexOf('/') + 1);
    return {
      file: summary.summary,
      unreadable,
      run: (_replacing) =>
        this.importBackup(parsed, 'import', fileName, unreadable, _replacing),
    };
  }

  /** When Beanconqueror.zip was written; undefined when that is not known. */
  private async __internalBackupTime(): Promise<number | undefined> {
    try {
      return (await this.uiFileHelper.statInternalFile(INTERNAL_BACKUP_ZIP))
        ?.mtime;
    } catch {
      return undefined;
    }
  }

  /** The newest change of the entries on the device, when one tells. */
  private async __deviceNewest(): Promise<number | undefined> {
    try {
      const stored: Record<string, unknown> = {};
      for (const { collection } of START_COUNTED) {
        stored[collection] = await this.uiStorage.get(collection);
      }
      return startFileOf(stored).newest;
    } catch (ex) {
      this.uiLog.log('Data loss - newest change of the device not read', ex);
      return undefined;
    }
  }

  /**
   * The start runs before the settings are loaded and their language is in
   * use, so its pages would be in English. With `_stored` the stored
   * language, otherwise or without one the language of the system: a
   * database that cannot be read holds none that can be read. If the
   * language cannot be loaded, it stays English.
   */
  private async __useStartLanguage(_stored: boolean): Promise<void> {
    try {
      const language =
        (_stored
          ? storedLanguage(await this.uiStorage.get('SETTINGS'))
          : undefined) ??
        appLanguageOfSystem(navigator.language.toLowerCase().replace('_', '-'));
      const translate = this.injector.get(TranslateService);
      if (language !== translate.getCurrentLang()) {
        await firstValueFrom(translate.use(language));
      }
    } catch (ex) {
      this.uiLog.log('Start - language could not be set', ex);
    }
  }

  public async checkBackup(): Promise<void> {
    if (!this.platform.is('capacitor')) {
      return;
    }

    try {
      this.uiLog.log('Check Backup');

      await this.checkBackupAndSeeIfDataAreCorrupted();
    } catch (error) {
      this.uiLog.error('Error while checking for backup data:', error);
    }
  }

  /**
   * Called right after UIStorage.init() in the app. A database that cannot
   * be read is not taken for an empty one (see
   * __importChosenBackupOfUnreadableDatabase).
   *
   * iOS sometimes ends the process that stores the database, and this page
   * then never reaches it again: there the page is loaded again once before
   * anybody is asked, which mostly helps. Not when the database gave no
   * answer at all, as the next page would only wait for it as well.
   *
   * Before that, and so before anything reads the internal backup or a
   * change can start an automatic backup, a complete internal backup that
   * did not get its name is given it.
   */
  public async checkDatabaseReadable(): Promise<void> {
    await this.__nameCompleteUnfinishedInternalBackup();
    const state = await this.uiStorage.getDataStateAtStart();
    this.databaseRenewal.noteStart(state === 'data' || state === 'empty');
    if (state === 'unknown') {
      await this.__reloadOrAskAboutUnreadableDatabase();
    } else if (state === 'unanswered') {
      await this.__importChosenBackupOfUnreadableDatabase();
    }
  }

  /** For a database that reports an error (see checkDatabaseReadable). */
  private async __reloadOrAskAboutUnreadableDatabase(): Promise<void> {
    if (this.platform.is('ios') && this.viewReload.isFirstLoad()) {
      this.uiLog.error(
        'The database could not be read, the page is loaded again once',
      );
      await this.viewReload.reload();
    }
    await this.__importChosenBackupOfUnreadableDatabase();
  }

  /**
   * The start does not go on with a database that could not be read. The
   * entries can still be stored and be newer than the internal backup, so
   * nothing is imported by itself and the internal backup is kept. The
   * start page asks to close the app and start it again, which mostly helps
   * (its button reloads the view), or to choose a backup from the list of
   * the settings, the internal backup first. Resolves once the chosen
   * backup was imported; asks again otherwise.
   */
  private async __importChosenBackupOfUnreadableDatabase(): Promise<void> {
    this.databaseNotRead = true;
    this.uiLog.error(
      'The database could not be read, the internal backup is not imported by itself and kept as it is',
    );
    await this.__useStartLanguage(false);
    // Android takes seconds to tell what else helps, so the page is open meanwhile.
    const restart: StartView = { kind: 'unreadable', way: 'restart' };
    await this.startPage.show(restart);
    const way = await this.databaseRenewal.way(
      this.uiStorage.getStorage() !== null,
    );
    await this.__decideOnStartPage(
      way === 'restart' ? restart : await this.__unreadableView(way),
    );
    // The start goes on with the backup that was chosen.
    this.databaseRenewal.noteStart(true);
  }

  /**
   * An automatic backup renames its complete file to Beanconqueror.zip, for
   * which the plugin deletes the file of that name first. When the app was
   * ended in between, the complete file still has its unfinished name and
   * no internal backup is left, so it gets the name here. Only when there is
   * no Beanconqueror.zip: beside it the unfinished file is an older write or
   * one that was cut off. A file that cannot be read as a backup is left for
   * the next automatic backup to delete. Never rejects.
   *
   * A renaming that failed leaves the same behind while the app goes on, so
   * every automatic backup does this before it writes: its write deletes the
   * unfinished file first and would leave no backup at all if it then fails.
   */
  private async __nameCompleteUnfinishedInternalBackup(): Promise<void> {
    try {
      if (
        (await this.uiFileHelper.statInternalFile(INTERNAL_BACKUP_ZIP)) !==
          undefined ||
        (await this.uiFileHelper.statInternalFile(INTERNAL_BACKUP_PART)) ===
          undefined
      ) {
        return;
      }
      await this.getJSONFromZIPArrayBufferContent(
        await this.uiFileHelper.readInternalFileAsUint8Array(
          INTERNAL_BACKUP_PART,
        ),
      );
      await this.uiFileHelper.renameInternalFile(
        INTERNAL_BACKUP_PART,
        INTERNAL_BACKUP_ZIP,
      );
      this.uiLog.info(
        'Internal backup - was complete but not renamed, renamed it now',
      );
    } catch (ex) {
      this.uiLog.error(
        'Internal backup - the unfinished file is no complete backup or could not be renamed, left as it is',
        ex,
      );
    }
  }

  /**
   * The summary written with Beanconqueror.zip (__saveInternalBackupSummary),
   * only while that file still has the size and time of change it was
   * written for. Nothing otherwise, and the file is read. Never rejects.
   */
  private async __readInternalBackupSummary(): Promise<
    InternalBackupSummary | undefined
  > {
    try {
      const summary: Partial<InternalBackupSummary> = JSON.parse(
        await this.uiFileHelper.readInternalFileAsText(INTERNAL_BACKUP_SUMMARY),
      );
      const file =
        await this.uiFileHelper.statInternalFile(INTERNAL_BACKUP_ZIP);
      if (
        summary?.version === INTERNAL_BACKUP_SUMMARY_VERSION &&
        Number.isFinite(file?.mtime) &&
        summary.mtime === file.mtime &&
        summary.size === file.size &&
        BACKUP_COUNTED.every(
          (_key) =>
            Number.isSafeInteger(summary.counts?.[_key]) &&
            summary.counts[_key] >= 0,
        )
      ) {
        return summary as InternalBackupSummary;
      }
      this.uiLog.log(
        'Internal backup - the summary does not belong to the file, the file is read',
      );
    } catch (ex) {
      this.uiLog.log('Internal backup - no summary read, the file is read', ex);
    }
    return undefined;
  }

  /**
   * The device holds no data and the internal backup does: it is restored
   * without asking, and then the start page shows what came back. A failure
   * is said; the start goes on with the stored data.
   */
  private async __restoreSilently(_backup: BackupEntries): Promise<void> {
    await this.__useStartLanguage(false);
    try {
      await this.uiAlert.showLoadingSpinner('DATA_BACKUP.RUNNING_TITLE');
    } catch (ex) {
      this.uiLog.error('Spinner for restoring the backup not shown', ex);
    }
    let result: ImportResult;
    try {
      result = await this.importBackup(_backup, 'internal_backup');
    } catch (_error) {
      this.internalBackupNotRestored = true;
      this.uiLog.error('Could not import  Backup', _error);
      let message = 'IMPORT_UNSUCCESSFULLY';
      if (_error instanceof PreImportBackupError) {
        // Nothing was imported, the app starts with the stored data.
        message = 'PRE_IMPORT_BACKUP_FAILED';
      } else if (_error instanceof ImportNotRolledBackError) {
        message = _error.messageKey;
      }
      await this.__sayAtStart(message, importFailureCause(_error));
      return;
    }
    if (result?.BACKUP === false) {
      this.uiLog.log('Sucessfully imported  Backup');
      await this.__showRestored(startFileOf(_backup));
      return;
    }
    // Rolled back, the app starts with the stored data.
    this.internalBackupNotRestored = true;
    this.uiLog.error('Could not import  Backup, it was rolled back');
    await this.__sayAtStart(
      'IMPORT_UNSUCCESSFULLY_DATA_NOT_CHANGED',
      result?.cause,
    );
  }

  /** Shows what came back until "Next" is pressed. Never rejects. */
  private async __showRestored(_file: StartFile): Promise<void> {
    try {
      await this.uiAlert.hideLoadingSpinner();
      // The language of the settings that came back.
      await this.__useStartLanguage(true);
      await this.startPage.show({
        kind: 'done',
        titleKey: 'START_DATA.BACK_TITLE',
        asOf: _file.newest,
        counts: _file.counts,
        backedUp: false,
      });
      await this.startPage.answer();
      await this.startPage.close();
    } catch (ex) {
      this.uiLog.error('What came back at start-up not shown', ex);
    }
  }

  /**
   * Says whether restoring a backup or a data update at start-up happened.
   * Otherwise the start would go on as if nothing had changed, or the user
   * would only see it tried again at the next start. Never rejects.
   */
  private async __sayAtStart(
    _message: string,
    _details?: unknown,
  ): Promise<void> {
    try {
      await this.uiAlert.hideLoadingSpinner();
      await this.uiAlert.showMessageWithDetails(_message, _details);
    } catch (ex) {
      this.uiLog.error('Message at start-up not shown', ex);
    }
  }

  /** The internal backup, or null when there is none or it is unreadable. */
  private async readBackupZIPFile(): Promise<unknown> {
    let zipContent: Uint8Array<ArrayBuffer>;
    try {
      zipContent =
        await this.uiFileHelper.readInternalFileAsUint8Array(
          INTERNAL_BACKUP_ZIP,
        );
    } catch (ex) {
      if (await this.uiFileHelper.statInternalFile(INTERNAL_BACKUP_ZIP)) {
        // The file of an old version can be years older than this one.
        this.uiLog.error('Read ZIP-File, it is there but was not read', ex);
        return null;
      }
      this.uiLog.log(
        `Read ZIP-FILE failed, try to read an old ${EXPORT_MAIN_FILE_NAME}`,
      );
      try {
        const json: unknown = await this.uiFileHelper.readInternalJSONFile(
          EXPORT_MAIN_FILE_NAME,
        );
        this.uiLog.log('Read ZIP-File, we found an json-file');
        return json;
      } catch {
        this.uiLog.log('Check Backup - We couldnt retrieve any JSON file');
        return null;
      }
    }
    try {
      this.uiLog.log('Read ZIP-File, we found an zip-file');
      return await this.getJSONFromZIPArrayBufferContent(zipContent);
    } catch (ex) {
      this.uiLog.error('Read ZIP-File, the zip-file could not be read', ex);
      return null;
    }
  }

  private getAutomatedBackupFilename(): string {
    return moment().format('DD_MM_YYYY').toString();
  }

  /** Resolves once both files are written or writing them failed. */
  public async saveAutomaticBackups() {
    await this.uiStorage
      .export()
      .then(async (_stored) => ({
        stored: _stored,
        blob: await this.buildExportZIP(_stored),
      }))
      .then(
        async ({ stored, blob: _blob }) => {
          try {
            // Also false for a database that cannot be read: nothing is written.
            const hasData = (await this.uiStorage.getDataState()) === 'data';

            let actualUIStorageDataObj;
            if (hasData) {
              await yieldToMain();
              // Counted on the values written into the files.
              actualUIStorageDataObj =
                await this.uiStorage.hasCorruptedData(stored);
            }
            if (hasData && !actualUIStorageDataObj.CORRUPTED) {
              this.uiLog.debug('Start writing automatic backups');
              const writes: Promise<void>[] = [];
              if (
                this.internalBackupNotRestored ||
                this.declinedInternalBackupNotKept ||
                this.databaseNotRead
              ) {
                this.uiLog.info(
                  'Internal backup kept, it was not restored or kept at start-up, or not everything was read',
                );
              } else {
                writes.push(
                  this.__saveInternalBeanconquerorDump(_blob, stored),
                );
              }
              writes.push(this.__saveAutomaticBeanconquerorDump(_blob));
              await Promise.allSettled(writes);
            } else if (hasData && actualUIStorageDataObj.CORRUPTED) {
              this.uiLog.error(
                'Data inside the database seems like corrupted / no data',
              );
              const settings = this.uiSettingsStorage.getSettings();
              if (settings.show_backup_issues) {
                this.uiAlert.showMessage(
                  'ZIP_BACKUP_FILE_COULD_NOT_BE_BUILD',
                  'CARE',
                  'OK',
                  true,
                );
              }
            }
          } catch (ex) {
            this.uiLog.error('ZIP file could not be saved');
            const settings = this.uiSettingsStorage.getSettings();
            if (settings.show_backup_issues) {
              this.uiAlert.showMessage(
                'ZIP_BACKUP_FILE_COULD_NOT_BE_BUILD',
                'CARE',
                'OK',
                true,
              );
            }
          }
        },
        () => {
          this.uiLog.error('ZIP file could not be saved');
          const settings = this.uiSettingsStorage.getSettings();
          if (settings.show_backup_issues) {
            this.uiAlert.showMessage(
              'ZIP_BACKUP_FILE_COULD_NOT_BE_BUILD',
              'CARE',
              'OK',
              true,
            );
          }
        },
      );
  }
  /** `_stored` are the values `_blob` was built from. */
  private async __saveInternalBeanconquerorDump(
    _blob: Blob,
    _stored: Record<string, unknown>,
  ) {
    await this.__nameCompleteUnfinishedInternalBackup();
    try {
      await this.uiFileHelper.replaceInternalFileFromBlob(
        _blob,
        INTERNAL_BACKUP_ZIP,
        INTERNAL_BACKUP_PART,
      );
      await this.__saveInternalBackupSummary(_blob.size, _stored);
    } catch (ex) {
      // The summary still belongs to the file from before, when it is left.
      this.uiLog.error('Could not to export normal ZIP file');
      const settings = this.uiSettingsStorage.getSettings();
      if (settings.show_backup_issues) {
        this.uiAlert.showMessage(
          'INTERNAL_BACKUP_DID_FAIL',
          'CARE',
          'OK',
          true,
        );
      }
    }
  }

  /**
   * Writes what the check at start-up counts in Beanconqueror.zip beside it,
   * once that file got its name, so the start need not read it. Like the
   * file, it is written under another name first. When it cannot be written,
   * the summary from before no longer belongs to the file and is deleted.
   * Never rejects; the next start then reads the file.
   */
  private async __saveInternalBackupSummary(
    _size: number,
    _stored: Record<string, unknown>,
  ): Promise<void> {
    try {
      const counts = backupCountsOf(_stored);
      const file =
        await this.uiFileHelper.statInternalFile(INTERNAL_BACKUP_ZIP);
      // Another size: the file is not the one just written.
      if (!counts || file?.size !== _size) {
        throw new Error('Nothing to summarize for the file written');
      }
      const summary: InternalBackupSummary = {
        version: INTERNAL_BACKUP_SUMMARY_VERSION,
        size: file.size,
        mtime: file.mtime,
        counts,
      };
      await this.uiFileHelper.replaceInternalFileFromBlob(
        new Blob([JSON.stringify(summary)]),
        INTERNAL_BACKUP_SUMMARY,
        INTERNAL_BACKUP_SUMMARY_PART,
      );
    } catch (ex) {
      this.uiLog.error(
        'Internal backup - summary not written, the next start reads the file',
        ex,
      );
      try {
        await this.uiFileHelper.deleteInternalFile(INTERNAL_BACKUP_SUMMARY);
      } catch {
        // There is none, or it keeps the time of change of the file before.
      }
    }
  }
  private async __saveAutomaticBeanconquerorDump(_blob: Blob) {
    const settings = this.uiSettingsStorage.getSettings();
    const welcomePagedShowed: boolean = settings.welcome_page_showed;
    const brewsAdded: boolean = this.uiBrewStorage.getRawEntries().length > 0;
    if (welcomePagedShowed === true && brewsAdded === true) {
      this.uiLog.log('Start to export automatic ZIP file');
      try {
        await this.uiFileHelper.replaceFileFromBlob(
          _blob,
          'Download/Beanconqueror_export/Beanconqueror_automatic_export_' +
            this.getAutomatedBackupFilename() +
            '.zip',
          // The same on every day, so the next write removes what a write
          // of a day before left behind. Without the "_" that starts the
          // day, it is not listed as an automatic backup.
          'Download/Beanconqueror_export/Beanconqueror_automatic_export.zip.part',
          Directory.External,
        );
      } catch (ex) {
        this.uiLog.error('Could not to export automatic ZIP file');
        if (settings.show_backup_issues) {
          this.uiAlert.showMessage(
            'AUTOMATIC_BACKUP_DID_FAIL',
            'CARE',
            'OK',
            true,
          );
        }
      }
    }
  }
}
