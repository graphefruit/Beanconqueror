import { inject, Service } from '@angular/core';

import { Platform } from '@ionic/angular';

import { DATABASE_NAME } from '../classes/angular/app-storage';
import { TimeLimitError, withinTime } from '../classes/withinTime';
import {
  DatabaseAnswer,
  DatabaseWay,
  databaseWay,
} from '../stores/settings/start-data-rules';
import { DatabaseFolder } from './database-folder';
import { UILog } from './uiLog';
import { ViewReload } from './view-reload';

const FAILED_STARTS_KEY = 'database-failed-starts';
/** Set while the folder that did not open is kept beside the new one. */
const SET_ASIDE_KEY = 'database-set-aside';
/** iOS can leave a request without an answer; Android needs 6 s for an error. */
const ANSWER_LIMIT_MS = 10_000;

/** What `request` gives, its error, or a TimeLimitError with neither in time. */
function answerOf<T>(
  request: IDBRequest<T>,
  message = 'No answer from the database',
): Promise<T> {
  return withinTime(
    new Promise<T>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }),
    ANSWER_LIMIT_MS,
    message,
  );
}

/**
 * Gives an app whose database never opens again a new one. The error alone
 * does not tell a damaged database from a healthy one that iOS cannot reach
 * at the moment, and iOS deletes both alike. So a new one is only offered
 * when the storage works otherwise and starting the app again did not help,
 * and the old one is only deleted while it still does not open. On Android
 * its folder is only set aside, and comes back when a new one does not open
 * either, as the cause then lies elsewhere.
 */
@Service()
export class DatabaseRenewal {
  private readonly databaseName = inject(DATABASE_NAME);
  private readonly uiLog = inject(UILog);
  private readonly viewReload = inject(ViewReload);
  private readonly folder = inject(DatabaseFolder);
  /** There all databases share one folder, which fails and goes as a whole. */
  private readonly sharedFolder = inject(Platform).is('android');

  /**
   * Called once the start knows whether it can use the database. Counts the
   * starts of the app that cannot, not every time its page is loaded. One
   * that can needs no folder set aside any more.
   */
  public noteStart(_usable: boolean): void {
    try {
      if (_usable) {
        localStorage.removeItem(FAILED_STARTS_KEY);
        if (localStorage.getItem(SET_ASIDE_KEY)) {
          void this.deleteSetAside();
        }
      } else if (this.viewReload.isFirstLoad()) {
        localStorage.setItem(
          FAILED_STARTS_KEY,
          String(this.failedStarts() + 1),
        );
      }
    } catch (ex) {
      // Without the count a new database is not offered.
      this.uiLog.error('Database - failed starts not counted', ex);
    }
  }

  /** What helps now; `_answers` is false when the start got none. */
  public async way(_answers: boolean): Promise<DatabaseWay> {
    const [answer, storageWorks] = _answers
      ? await Promise.all([
          this.ask(),
          this.sharedFolder ? this.folder.isStorageFree() : this.anotherOpens(),
        ])
      : (['silent', false] as const);
    if (answer === 'refused' && localStorage.getItem(SET_ASIDE_KEY)) {
      await this.putBack();
      return 'rescue';
    }
    const found = { answer, storageWorks, failedStarts: this.failedStarts() };
    this.uiLog.info('Database - what helps', found);
    return databaseWay(found);
  }

  /**
   * Takes the database away and loads the page again, which makes a new one.
   * Only one that reports an error right before is taken: one that opens by
   * now is left alone, and only the page loaded again. Rejects when it gives
   * no answer or could not be taken away.
   */
  public async renew(): Promise<never> {
    const answer = await this.ask();
    if (answer === 'silent') {
      throw new TimeLimitError('No answer from the database, not deleted');
    }
    if (answer === 'refused') {
      await (this.sharedFolder
        ? this.setAside()
        : this.deleteDatabase(this.databaseName));
    }
    this.uiLog.info(
      `Database - ${answer === 'refused' ? 'deleted, a new one follows' : 'opens again, not deleted'}`,
    );
    return this.viewReload.reload();
  }

  /** Noted first, so an app closed in between still puts it back. */
  private async setAside(): Promise<void> {
    localStorage.setItem(SET_ASIDE_KEY, '1');
    try {
      await this.folder.setAside();
    } catch (ex) {
      localStorage.removeItem(SET_ASIDE_KEY);
      throw ex;
    }
  }

  /** Never rejects; what fails is tried again at the next start. */
  private async putBack(): Promise<void> {
    try {
      await this.folder.putBack();
      localStorage.removeItem(SET_ASIDE_KEY);
      this.uiLog.info(
        'Database - a new one does not open, the old one is back',
      );
    } catch (ex) {
      this.uiLog.error('Database - the old one could not be put back', ex);
    }
  }

  /** Never rejects; what fails is tried again at the next start. */
  private async deleteSetAside(): Promise<void> {
    try {
      await this.folder.deleteSetAside();
      localStorage.removeItem(SET_ASIDE_KEY);
    } catch (ex) {
      this.uiLog.error('Database - the old one could not be deleted', ex);
    }
  }

  private async deleteDatabase(_name: string): Promise<void> {
    const request = indexedDB.deleteDatabase(_name);
    await Promise.race([
      answerOf(request, 'The database was not deleted in time'),
      new Promise<never>((_resolve, reject) => {
        request.onblocked = () =>
          reject(new Error('Another connection holds the database'));
      }),
    ]);
  }

  private failedStarts(): number {
    return Number(localStorage.getItem(FAILED_STARTS_KEY)) || 0;
  }

  /** Whether another database can be made, as on a device with free storage. */
  private async anotherOpens(): Promise<boolean> {
    const name = `${this.databaseName}-test`;
    try {
      (await this.open(name)).close();
    } catch (ex) {
      this.uiLog.error('Database - no other one can be made', ex);
      return false;
    }
    try {
      await this.deleteDatabase(name);
    } catch (ex) {
      // Left behind it does no harm; the next test uses it again.
      this.uiLog.info('Database - the test database stays', ex);
    }
    return true;
  }

  /** Asks the database itself, past the library, which keeps refusing it. */
  private async ask(): Promise<DatabaseAnswer> {
    try {
      const database = await this.open(this.databaseName);
      try {
        await this.read(database);
        return 'works';
      } catch (ex) {
        this.uiLog.error('Database - opens but cannot be read', ex);
        return ex instanceof TimeLimitError ? 'silent' : 'unreadable';
      } finally {
        database.close();
      }
    } catch (ex) {
      this.uiLog.error('Database - does not open', ex);
      return ex instanceof TimeLimitError ? 'silent' : 'refused';
    }
  }

  /** Reads every value: a single one can be lost while the others are there. */
  private async read(_database: IDBDatabase): Promise<void> {
    const [name] = _database.objectStoreNames;
    if (!name) {
      return;
    }
    const store = () => _database.transaction(name).objectStore(name);
    for (const key of await answerOf(store().getAllKeys())) {
      await answerOf(store().get(key));
    }
  }

  private async open(_name: string): Promise<IDBDatabase> {
    const request = indexedDB.open(_name);
    try {
      return await answerOf(request);
    } catch (ex) {
      if (ex instanceof TimeLimitError) {
        // One that opens later would keep others from deleting it.
        request.onsuccess = () => request.result.close();
      }
      throw ex;
    }
  }
}
