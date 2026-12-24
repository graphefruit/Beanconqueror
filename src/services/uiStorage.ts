import { inject, Service } from '@angular/core';

import { Platform } from '@ionic/angular';
import { Storage } from '@ionic/storage';

import { AppEvent } from '../classes/appEvent/appEvent';
import {
  CHANGE_TRACKED_COLLECTIONS,
  FillChangeInfoStats,
  fillMissingChangeInfo,
} from '../classes/changeTracking/changeTracking';
import {
  countWithoutIdenticalCopies,
  removeDuplicateEntriesFromData,
} from '../classes/changeTracking/duplicateEntries';
import {
  ASKED_EMPTY_STORAGE_KEY,
  isLocalOnlyStorageKey,
  LAST_RESTORE_STORAGE_KEY,
  PENDING_DELETION_STORAGE_KEY,
} from '../classes/changeTracking/localStorageKeys';
import { withImportedUserProfile } from '../classes/settings/importedUserProfile';
import { withDeviceSettingsSecrets } from '../classes/settings/settingsSecrets';
import { TimeLimitError, withinTime } from '../classes/withinTime';
import { AppEventType } from '../enums/appEvent/appEvent';
import {
  IRestoreNote,
  RESTORE_SOURCE,
} from '../interfaces/changeTracking/iRestoreNote';
import { keptOnImport } from '../stores/settings/import-kept-rules';
import {
  phonePlatform,
  withDeviceKnownDevices,
} from '../stores/settings/known-device-rules';
import { withDeviceScaleSetups } from '../stores/settings/scale-role-rules';
import { BACKUP_COUNTED } from './backup-format-rules';
import { EventQueueService } from './queueService/queue-service.service';
import { UILog } from './uiLog';

/**
 * How long the start waits for an answer of the database. iOS can suspend the
 * process that stores it, and then a request is never answered.
 */
const ANSWER_LIMIT_MS = 15_000;

/**
 * Attempts of the start to read the database, too few to connect anew. That
 * alone can take six seconds on Android, and the screen is still blank.
 */
const ATTEMPTS_AT_START = 10;

/** Values read from the database, see UIStorage.readValues(). */
export interface StoredValues {
  values: any;
  writeCount: number;
}

/**
 * How an import ended (UIStorage.import()): `BACKUP` is true when it failed
 * and was rolled back, `cause` is then the error of the import.
 */
export interface ImportResult {
  BACKUP: boolean;
  cause?: unknown;
}

/**
 * An import failed and the values from before could not be written back
 * completely, so the stored data can be a mix of old and imported values.
 * `messageKey` is the text to show: it only names the backup written before
 * the import when there is one. `cause` is the error of the import.
 */
export class ImportNotRolledBackError extends Error {
  public readonly messageKey: string;

  constructor(_backupWritten: boolean, _cause?: unknown) {
    super('The import failed and could not be rolled back', {
      cause: _cause,
    });
    this.name = 'ImportNotRolledBackError';
    this.messageKey = _backupWritten
      ? 'IMPORT_NOT_ROLLED_BACK'
      : 'IMPORT_NOT_ROLLED_BACK_NO_BACKUP';
  }
}

@Service()
export class UIStorage {
  private readonly storage = inject(Storage);
  private eventQueue = inject(EventQueueService);
  private readonly uiLog = inject(UILog);
  private readonly platform = inject(Platform);

  private _storage: Storage | null = null;

  /** Set when the database gave no answer in time; it is not asked again. */
  private unanswered = false;

  /**
   * Counted up before and after every write, so values read while it stayed
   * the same are still the stored ones (see readValues).
   */
  private writeCount = 0;

  /**
   * Collections hasCorruptedData() read at start-up, handed to the first
   * read of each (getOrFail) while they were not written since, so the start
   * does not read them twice. Writes to other keys keep them.
   */
  private readAhead: Map<string, unknown> | undefined;

  /** Not all of the stored data could be read (hasCorruptedData). */
  private partUnreadable = false;

  /**
   * Never rejects, or the start would end at a white screen: without a
   * connection every read and write is refused, and the check of the
   * database (checkDatabaseReadable) asks the user.
   */
  public async init() {
    try {
      // If using, define drivers here: await this.storage.defineDriver(/*...*/);
      this._storage = await withinTime(
        this.storage.create(),
        ANSWER_LIMIT_MS,
        'No answer from the database',
      );
    } catch (ex) {
      this.unanswered = ex instanceof TimeLimitError;
      this.uiLog.error('UIStorage - Could not connect', ex);
    }
  }

  public getStorage() {
    return this._storage;
  }

  /**
   * Makes a new instance of the library, which takes over the connection of
   * the one before. A database that could not be opened at the start stays
   * refused until the page is loaded again, also when it opens here: the
   * library then fails on the attempt it kept from before, and no read or
   * write reaches the new connection. One that gave no answer is not asked
   * again: the next read would wait without end.
   */
  private async reinitializeStorage() {
    this.uiLog.log('UIStorage - ReinitializeStorage');
    if (!this.unanswered) {
      await this.init();
    }
  }

  public async set(_key: string, _val: any): Promise<boolean> {
    let whileCounter = 0;
    while (true) {
      try {
        this.uiLog.log(
          'UIStorage - Set Key - ' + _key + ' start counter:' + whileCounter,
        );
        await this.internalSet(_key, _val);
        this.uiLog.log('UIStorage - Set Key - ' + _key + ' successfully');
        return true;
      } catch (ex) {
        // We could not access the database... do it again.
        this.uiLog.error(
          'UIStorage - Set Key - ' + _key + ' exception ' + JSON.stringify(ex),
        );
        await new Promise((_internalResolve) => {
          setTimeout(() => {
            _internalResolve(undefined);
          }, 100);
        });
        whileCounter++;
        if (whileCounter === 11) {
          this.uiLog.error(
            'UIStorage - Set Key - ' +
              _key +
              ' we try to reconnect to the database and hopefully fix all issues',
          );
          await this.reinitializeStorage();
        } else if (whileCounter >= 20) {
          this.uiLog.error(
            'UIStorage - Set Key - ' +
              _key +
              ' we stop to try getting data now 20 attempts are enough - show error',
          );
          await this.displayIOSIndexedDBIssue();
          throw ex;
        }
      }
    }
  }

  private async displayIOSIndexedDBIssue() {
    const { UIAlert } = await import('./uiAlert');
    await UIAlert.getInstance()?.showIOSIndexedDBIssues(
      'IOS_DATABASE_ISSUE_RESTART_MESSAGE',
      'IOS_DATABASE_ISSUE_TITLE',
      true,
    );
  }
  private async internalSet(_key: string, _val: any): Promise<boolean> {
    this.__countWrite(_key);
    try {
      await this._storage.set(_key, _val);
    } finally {
      this.__countWrite(_key);
    }
    // Backups never contain local-only keys, so writing them needs no new one.
    if (isLocalOnlyStorageKey(_key)) {
      return true;
    }
    // We just trigger storage change when the set was successfully.
    this.eventQueue.dispatch(
      new AppEvent(AppEventType.STORAGE_CHANGED, undefined),
    );
    return true;
  }

  /**
   * Removes a value with a single attempt and without the database dialog;
   * rejects when it could not be removed.
   */
  public async remove(_key: string): Promise<void> {
    this.__countWrite(_key);
    try {
      await this._storage.remove(_key);
    } finally {
      this.__countWrite(_key);
    }
  }

  /**
   * Values about the data that is replaced, removed also when the import
   * fails: a deletion that was interrupted is never finished on other data
   * than it was started on, and an emptied bag is asked about anew.
   */
  private async __removeBeforeImport(): Promise<void> {
    for (const key of [PENDING_DELETION_STORAGE_KEY, ASKED_EMPTY_STORAGE_KEY]) {
      try {
        await this._storage.remove(key);
      } catch (ex) {
        this.uiLog.error(`UIStorage - Import - ${key} not removed`, ex);
      }
    }
  }

  /**
   * Called before and after every write of `_key`, or of any key when it
   * is left out. Also after the write, as a read that ran meanwhile can
   * have kept the value from before.
   */
  private __countWrite(_key?: string): void {
    this.writeCount++;
    if (_key === undefined) {
      this.readAhead = undefined;
    } else {
      this.readAhead?.delete(_key);
    }
  }

  private async internalGet(_key: string): Promise<any> {
    // We didn't wait here, maybe this will fix some issues :O?
    const data = await this._storage.get(_key);
    return data;
  }

  public async get(_key: string): Promise<any> {
    const result = await this.__getWithRetries(_key);
    return result.read ? result.value : null;
  }

  /**
   * Like get(), but rejects when the database could not be read, instead of
   * resolving with null. Lets callers tell a missing value from a read error,
   * so they never replace a stored value they could not read.
   */
  public async getOrFail(_key: string): Promise<any> {
    const readAhead = this.__takeReadAhead(_key);
    if (readAhead) {
      return readAhead.value;
    }
    const result = await this.__getWithRetries(_key);
    if (!result.read) {
      throw new Error('UIStorage - Get Key - ' + _key + ' could not be read');
    }
    return result.value;
  }

  private __takeReadAhead(_key: string): { value: unknown } | undefined {
    const readAhead = this.readAhead;
    if (!readAhead?.has(_key)) {
      return undefined;
    }
    const value = readAhead.get(_key);
    readAhead.delete(_key);
    if (readAhead.size === 0) {
      this.readAhead = undefined;
    }
    return { value };
  }

  /**
   * Reads again while it fails, connecting to the database anew after 11
   * attempts. After `_attempts` the database dialog is shown, unless
   * `_showIssue` is false and the caller decides what to show.
   */
  private async __getWithRetries(
    _key: string,
    _showIssue = true,
    _attempts = 20,
  ): Promise<{ read: boolean; value: any }> {
    let whileCounter = 0;
    while (true) {
      try {
        this.uiLog.log(
          'UIStorage - Get Key - ' + _key + ' start counter:' + whileCounter,
        );
        const data = await this.internalGet(_key);
        this.uiLog.log('UIStorage - Get Key - ' + _key + ' successfully');
        return { read: true, value: data };
      } catch (ex) {
        // We could not access the database... do it again.
        this.uiLog.error(
          'UIStorage - Get Key - ' + _key + ' exception ' + JSON.stringify(ex),
        );
        await new Promise((_internalResolve) => {
          setTimeout(() => {
            _internalResolve(undefined);
          }, 100);
        });
        whileCounter++;
        if (whileCounter === 11) {
          await this.reinitializeStorage();
          this.uiLog.error(
            'UIStorage - Get Key - ' +
              _key +
              ' we try to reconnect to the database and hopefully fix all issues',
          );
        } else if (whileCounter >= _attempts) {
          this.uiLog.error(
            `UIStorage - Get Key - ${_key} we stop to try getting data now ${_attempts} attempts are enough - show error`,
          );
          if (_showIssue) {
            await this.displayIOSIndexedDBIssue();
          }
          return { read: false, value: null };
        }
      }
    }
  }

  public async export(): Promise<any> {
    return (await this.readValues()).values;
  }

  /**
   * The values of export(), and the number of writes before they were read.
   * import() can roll back to them while nothing was written since.
   */
  public async readValues(): Promise<StoredValues> {
    const writeCount = this.writeCount;
    const values = {};

    await this._storage.forEach((_value, _key, _index) => {
      values[_key] = _value;
    });

    // Contains credentials; files written for the user are stripped in
    // UIExportImportHelper.buildExportZIP (see settingsSecrets.ts).
    return { values, writeCount };
  }

  /**
   * Whether the database holds data of a used installation: a VERSION entry
   * with at least one finished data update, or else brews, beans,
   * preparations or mills. VERSION can be lost (IndexedDB issue of iOS) or
   * be of a very old app while the entries are stored; the collections are
   * only read then, as they can be large.
   *
   * Read with the attempts of get(), or `_attempts`. A database that still
   * could not be read is 'unknown' and never taken for an empty one: the
   * entries can still be stored. Every caller has to decide what it leaves
   * alone and what it shows then.
   */
  public async getDataState(
    _attempts?: number,
  ): Promise<'data' | 'empty' | 'unknown'> {
    for (const key of ['VERSION', 'BREWS', 'BEANS', 'PREPARATION', 'MILL']) {
      const stored = await this.__getWithRetries(key, false, _attempts);
      if (!stored.read) {
        this.uiLog.error('UIStorage - Data state - could not be read');
        return 'unknown';
      }
      const entries =
        key === 'VERSION'
          ? stored.value?.[0]?.updatedDataVersions
          : stored.value;
      if (entries?.length > 0) {
        return (await this.__isPartUnreadable()) ? 'unknown' : 'data';
      }
    }
    return 'empty';
  }

  /** Whether a part that could not be read still cannot. */
  private async __isPartUnreadable(): Promise<boolean> {
    this.partUnreadable &&= await this.readValues().then(
      () => false,
      () => true,
    );
    return this.partUnreadable;
  }

  /**
   * getDataState() for the start, which has no message on the screen yet and
   * so waits for no answer without end. A database that gives none is
   * 'unanswered': every read and write is refused then, until the page is
   * loaded again.
   */
  public async getDataStateAtStart(): Promise<
    'data' | 'empty' | 'unknown' | 'unanswered'
  > {
    if (this._storage) {
      try {
        return await withinTime(
          this.getDataState(ATTEMPTS_AT_START),
          ANSWER_LIMIT_MS,
          'No answer from the database',
        );
      } catch (ex) {
        this.unanswered = ex instanceof TimeLimitError;
        this._storage = null;
        this.uiLog.error('UIStorage - Data state - could not be told', ex);
      }
    }
    return this.unanswered ? 'unanswered' : 'unknown';
  }

  /**
   * Counts the brews, mills, preparations and beans, and whether brews are
   * stored without the others they need. `_stored` are the values of
   * export() when the caller already read them; otherwise the database is
   * read, and with `_keepForFirstRead` the collections counted are kept for
   * their first read (see readAhead). Rejects when one cannot be read: one
   * can be lost while the others are there, and counted as none its entries
   * would look deleted. The state of the data is 'unknown' from then on,
   * until all of it can be read.
   */
  public async hasCorruptedData(
    _stored?: Record<string, unknown>,
    _keepForFirstRead = false,
  ): Promise<{
    CORRUPTED: boolean;
    DATA: {
      BREWS: number;
      MILL: number;
      PREPARATION: number;
      BEANS: number;
    };
  }> {
    const hasDataObj = {
      BREWS: 0,
      MILL: 0,
      PREPARATION: 0,
      BEANS: 0,
    };
    const writeCount = this.writeCount;
    const counted = new Map<string, unknown>();
    const count = (_value: any, _key: string) => {
      if (
        _key === 'BREWS' ||
        _key === 'MILL' ||
        _key === 'PREPARATION' ||
        _key === 'BEANS'
      ) {
        counted.set(_key, _value);
        try {
          if (_value?.length > 0) {
            hasDataObj[_key] = _value?.length;
            // Counted as an import stores them, like the backup these
            // numbers are compared with: copies of an entry that are
            // identical in a backup file do not count, also before data
            // update UPDATE_17 removed them.
            if (Array.isArray(_value)) {
              hasDataObj[_key] = countWithoutIdenticalCopies(_value);
            }
          } else {
            hasDataObj[_key] = 0;
          }
        } catch (ex) {
          this.uiLog.error(`UIStorage - ${_key} not counted`, ex);
        }
      }
    };
    if (!_stored) {
      try {
        await this._storage.forEach(count);
      } catch (ex) {
        this.partUnreadable = true;
        throw ex;
      }
      // A value written while it was read can be the one from before.
      if (_keepForFirstRead && writeCount === this.writeCount) {
        this.readAhead = counted;
      }
    }
    try {
      for (const [key, value] of Object.entries(_stored ?? {})) {
        count(value, key);
      }
      // A brew taken over from another app can have no grinder, so without any
      // grinder stored one is only lost when a brew names it.
      const brews = counted.get('BREWS') as { mill?: string }[] | undefined;
      const millsLost =
        hasDataObj.MILL <= 0 && brews?.some((brew) => brew?.mill);
      if (
        hasDataObj.BREWS > 0 &&
        (millsLost || hasDataObj.PREPARATION <= 0 || hasDataObj.BEANS <= 0)
      ) {
        /**
         * If we got brews but not a mill / preparation / or bean something broke hard.
         * We saw this issue on android that a user got brews but no beans anymore, they where lost
         */
        return { CORRUPTED: true, DATA: hasDataObj };
      } else {
        return { CORRUPTED: false, DATA: hasDataObj };
      }
    } catch (ex) {
      return { CORRUPTED: false, DATA: hasDataObj };
    }
  }

  /**
   * Replaces the stored values with those of a parsed backup. Backups are
   * imported through UIExportImportHelper.importBackup(), which first writes
   * the current data into a backup file. The copy kept here for the rollback
   * only lives in memory. `_fileName` is the name of the backup file, when
   * it is known; it goes into the note about the import.
   *
   * `_currentDataUnreadable`: the user chose the backup because the
   * database could not be read at start-up. If the current data still
   * cannot be read, it is imported without a copy, and an import that fails
   * is reported as one that could not be rolled back. When nothing can be
   * written either, it rejects before anything is replaced.
   *
   * Resolves `{ BACKUP: false }` once the import is stored, and
   * `{ BACKUP: true }` with the error of the import as `cause` when it failed
   * and was rolled back: the stored keys and values are those from before
   * again. Rejects with ImportNotRolledBackError when the rollback failed as
   * well; the stored data can then be a mix. It names no backup file, which
   * only the caller that wrote one knows of.
   *
   * `_current` are values the caller read before (readValues()). They are
   * kept as the copy to roll back to while nothing was written since;
   * otherwise the current data is read again.
   */
  public async import(
    _data: any,
    _source: RESTORE_SOURCE = 'import',
    _fileName?: string,
    _currentDataUnreadable = false,
    _current?: StoredValues,
  ): Promise<ImportResult> {
    await this.__removeBeforeImport();
    // Before we import, we do a saftey backup
    const _backup =
      _current?.writeCount === this.writeCount
        ? _current.values
        : await this.__safteyBackup(_currentDataUnreadable);
    this.__countWrite();
    const previousNote: unknown = _backup?.[LAST_RESTORE_STORAGE_KEY];
    let importData: any;
    try {
      importData = this.__asImported(
        _data,
        _backup ?? (await this.__settingsAlone()),
      );
      await this.removeDuplicateEntries(importData);
      this.__fillMissingChangeInfo(importData);
      if (previousNote !== undefined) {
        // The note is about the data stored so far. It must not be taken
        // for one about the data of this import, when its own note cannot
        // be stored or the app is closed before.
        await this._storage.remove(LAST_RESTORE_STORAGE_KEY);
      }
      await this.__importBackup(importData);
      // Collections the backup does not contain stay as they are stored.
      await this.__noteRestore(
        { ..._backup, ...importData },
        _source,
        _fileName,
      );

      return { BACKUP: false };
    } catch (ex) {
      try {
        if (_backup === undefined) {
          throw new Error('Nothing to roll back to', { cause: ex });
        }
        await this.__importBackup(_backup);
        await this.__removeImportedKeys(importData, _backup);
      } catch {
        throw new ImportNotRolledBackError(false, ex);
      }
      await this.__keepRestoreNote(previousNote);
      return { BACKUP: true, cause: ex };
    } finally {
      this.__countWrite();
    }
  }

  /**
   * Stores the note about the import before again, once an import was
   * rolled back. Never throws: without the note the data only counts as
   * changed since the last import.
   */
  private async __keepRestoreNote(_note: unknown): Promise<void> {
    if (_note === undefined) {
      return;
    }
    try {
      await this._storage.set(LAST_RESTORE_STORAGE_KEY, _note);
    } catch (ex) {
      this.uiLog.error('UIStorage - Import - Restore note not kept', ex);
    }
  }

  /**
   * Backups made by older app versions can contain entries that share a
   * uuid. Data update UPDATE_17 cleans them up on this device, and the same
   * cleanup runs on every backup before it is imported, so an import does
   * not bring them back (see classes/changeTracking/duplicateEntries.ts).
   * The parsed backup is changed in place. The check of the internal backup
   * at start-up uses it as well, to count the entries an import would store.
   *
   * Never throws; a failed cleanup does not stop the import. Each
   * collection is either cleaned completely or left as it is.
   */
  public async removeDuplicateEntries(_data: any): Promise<void> {
    if (typeof _data !== 'object' || _data === null) {
      return;
    }
    try {
      const results = await removeDuplicateEntriesFromData(_data);
      for (const [collection, result] of Object.entries(results)) {
        const prefix = `UIStorage - Backup - Duplicate entries in ${collection}`;
        this.uiLog.log(
          `${prefix} - shared uuids: ${result.groups}, identical copies removed: ${result.removed}, new uuids: ${result.renamed.length}, kept: ${result.kept.length}`,
        );
        for (const uuid of result.kept) {
          this.uiLog.log(
            `${prefix} - ${uuid} - differing copies kept, the uuid is referenced`,
          );
        }
        for (const renamed of result.renamed) {
          this.uiLog.log(
            `${prefix} - ${renamed.uuid} - differing copy got the uuid ${renamed.new_uuid}`,
          );
        }
      }
    } catch (ex) {
      this.uiLog.error(
        'UIStorage - Backup - Duplicate entries not cleaned',
        ex,
      );
    }
  }

  /**
   * Backups do not contain credentials, so importing one must not wipe the
   * credentials already stored on this device. The Bluetooth devices this
   * phone knows are kept next to those of the backup, and so are the roles
   * of its scales.
   */
  private __keepDeviceSecrets(_data: any, _deviceData: any): any {
    const importedSettings = _data?.SETTINGS;
    const deviceSettings = _deviceData?.SETTINGS?.[0];
    if (!Array.isArray(importedSettings) || !deviceSettings) {
      return _data;
    }
    return {
      ..._data,
      SETTINGS: importedSettings.map((_settings: unknown) =>
        withDeviceScaleSetups(
          withDeviceKnownDevices(
            withDeviceSettingsSecrets(_settings, deviceSettings),
            deviceSettings,
          ),
          deviceSettings,
          phonePlatform(this.platform),
        ),
      ),
    };
  }

  /** The backup as it is stored over the data of the device, `_deviceData`. */
  private __asImported(_data: unknown, _deviceData: unknown): unknown {
    return this.__withImportedUserProfile(
      this.__keepDeviceAnswers(
        this.__keepDeviceSecrets(_data, _deviceData),
        _deviceData,
      ),
    );
  }

  /** The device keeps its own answers (keptOnImport). */
  private __keepDeviceAnswers<D>(_data: D, _deviceData: unknown): D {
    const importedSettings: unknown = (_data as { SETTINGS?: unknown })
      ?.SETTINGS;
    if (!Array.isArray(importedSettings)) {
      return _data;
    }
    const deviceSettings: unknown = (
      _deviceData as { SETTINGS?: unknown[] } | undefined
    )?.SETTINGS?.[0];
    return {
      ..._data,
      SETTINGS: importedSettings.map((_settings: unknown) =>
        keptOnImport(_settings, deviceSettings),
      ),
    };
  }

  /**
   * A backup brings the experience mode of its data along; one without it
   * gets the advanced mode and the note about it is still to be shown (see
   * withImportedUserProfile). A backup without settings leaves that to the
   * settings created after the import (UISettingsStorage).
   */
  private __withImportedUserProfile(_data: any): any {
    const importedSettings = _data?.SETTINGS;
    if (!Array.isArray(importedSettings)) {
      return _data;
    }
    return {
      ..._data,
      SETTINGS: importedSettings.map((_settings: unknown) =>
        withImportedUserProfile(_settings),
      ),
    };
  }

  /**
   * A backup can come from an older app version. Its VERSION entry can
   * already contain the data update that fills in the change info, while
   * single entries (for example added in that older version) still lack it,
   * so it is filled in here. Values the backup brings along are kept, they
   * are not replaced by the time of the import. The parsed backup is only
   * used for this import, so it is changed in place.
   */
  private __fillMissingChangeInfo(_data: any): void {
    if (typeof _data !== 'object' || _data === null) {
      return;
    }
    const stats: FillChangeInfoStats = { skipped: 0 };
    let filled = 0;
    for (const collection of CHANGE_TRACKED_COLLECTIONS) {
      if (Array.isArray(_data[collection])) {
        filled += fillMissingChangeInfo(_data[collection], stats);
      }
    }
    this.uiLog.log(
      `UIStorage - Import - Change info filled in for ${filled} entries, ${stats.skipped} entries without config skipped`,
    );
  }

  /**
   * Notes the completed import under a local-only key: when, from where and
   * how many entries `_data`, the values stored now, holds (IRestoreNote),
   * and the name of the file when it is known. One note is enough, no entry is marked: the imported entries keep
   * the change info they came with, so they never look like changes made on
   * this device, and a mark on every entry would stay until the entry is
   * edited again and cost a write of whole collections. The previous note
   * is removed before the data is replaced, and stored again when the import
   * was rolled back.
   *
   * Never throws: the data is already stored and must not be rolled back
   * because of the note.
   */
  private async __noteRestore(
    _data: any,
    _source: RESTORE_SOURCE,
    _fileName?: string,
  ): Promise<void> {
    try {
      let recordCount = 0;
      for (const collection of CHANGE_TRACKED_COLLECTIONS) {
        if (Array.isArray(_data?.[collection])) {
          recordCount += _data[collection].length;
        }
      }
      const note: IRestoreNote = {
        last_restore_at: Date.now(),
        source: _source,
        record_count: recordCount,
      };
      if (_fileName !== undefined) {
        note.file_name = _fileName;
      }
      await this._storage.set(LAST_RESTORE_STORAGE_KEY, note);
    } catch (ex) {
      this.uiLog.error('UIStorage - Import - Restore note not stored', ex);
    }
  }

  /**
   * The values to roll back to; none when they cannot be read and
   * `_currentDataUnreadable` allows an import without them.
   */
  private async __safteyBackup(_currentDataUnreadable: boolean): Promise<any> {
    try {
      return await this.export();
    } catch (ex) {
      if (!_currentDataUnreadable) {
        throw ex;
      }
      // Rejects for a database that was not opened: nothing can be imported
      // into it, so the stored data stays as it is and is not incomplete.
      await this._storage.remove(PENDING_DELETION_STORAGE_KEY);
      this.uiLog.error(
        'UIStorage - Import - the current data could not be read, imported without a copy to roll back to',
        ex,
      );
      return undefined;
    }
  }

  /**
   * The settings when not all of the data can be read: they often still can,
   * and hold passwords and keys no backup brings back.
   */
  private __settingsAlone(): Promise<unknown> {
    return this._storage.get('SETTINGS').then(
      (SETTINGS) => ({ SETTINGS }),
      () => undefined,
    );
  }

  /**
   * Removes the keys only the backup file brought along, once the values
   * from before were written back, so a rolled back import leaves exactly
   * the keys stored before. Rejects when one cannot be removed.
   */
  private async __removeImportedKeys(
    _importData: any,
    _backup: any,
  ): Promise<void> {
    for (const key of Object.keys(_importData ?? {})) {
      if (
        !isLocalOnlyStorageKey(key) &&
        !Object.prototype.hasOwnProperty.call(_backup, key)
      ) {
        await this._storage.remove(key);
      }
    }
  }

  private async __importBackup(_data: any): Promise<void> {
    // Values that belong to this installation are never replaced by a file,
    // also not when the safety backup is written back.
    const keys = Object.keys(_data).filter(
      (_key) => !isLocalOnlyStorageKey(_key),
    );
    // The start only counts these to tell whether something is missing, so
    // they come last: an import that was cut off always lacks some of them.
    const counted: readonly string[] = BACKUP_COUNTED;
    keys.sort((a, b) => +counted.includes(a) - +counted.includes(b));
    for (const key of keys) {
      await this._storage.set(key, _data[key]);
    }
  }
}
