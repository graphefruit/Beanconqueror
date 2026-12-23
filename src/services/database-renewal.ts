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
/** iOS can leave a request without an answer; Android needs 6 s for an error. */
const ANSWER_LIMIT_MS = 10_000;

/** What `request` gives, or its error. */
function answerOf<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Gives an app whose database never opens again a new one. The error alone
 * does not tell a damaged database from a healthy one that iOS cannot reach
 * at the moment, and iOS deletes both alike. So a new one is only offered
 * when the storage works otherwise and starting the app again did not help,
 * and the old one is only deleted while it still does not open.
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
   * starts of the app that cannot, not every time its page is loaded.
   */
  public noteStart(_usable: boolean): void {
    try {
      if (_usable) {
        localStorage.removeItem(FAILED_STARTS_KEY);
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
    const found = { answer, storageWorks, failedStarts: this.failedStarts() };
    this.uiLog.info('Database - what helps', found);
    return databaseWay(found);
  }

  /**
   * Deletes the database and loads the page again, which makes a new one.
   * Only one that reports an error right before is deleted: one that opens by
   * now is left alone, and only the page loaded again. Rejects when it gives
   * no answer or could not be deleted.
   */
  public async renew(): Promise<never> {
    const answer = await this.ask();
    if (answer === 'silent') {
      throw new TimeLimitError('No answer from the database, not deleted');
    }
    if (answer === 'refused') {
      await (this.sharedFolder
        ? this.folder.delete()
        : this.deleteDatabase(this.databaseName));
    }
    this.uiLog.info(
      `Database - ${answer === 'refused' ? 'deleted, a new one follows' : 'opens again, not deleted'}`,
    );
    return this.viewReload.reload();
  }

  private deleteDatabase(_name: string): Promise<void> {
    const request = indexedDB.deleteDatabase(_name);
    return withinTime(
      Promise.race([
        answerOf(request),
        new Promise<never>((_resolve, reject) => {
          request.onblocked = () =>
            reject(new Error('Another connection holds the database'));
        }),
      ]).then(() => undefined),
      ANSWER_LIMIT_MS,
      'The database was not deleted in time',
    );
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
        await withinTime(
          this.read(database),
          ANSWER_LIMIT_MS,
          'No answer to a read',
        );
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

  /** Reads one small value of the first store, when there is one. */
  private async read(_database: IDBDatabase): Promise<void> {
    const [store] = _database.objectStoreNames;
    if (store) {
      await answerOf(
        _database.transaction(store).objectStore(store).get('VERSION'),
      );
    }
  }

  private async open(_name: string): Promise<IDBDatabase> {
    const request = answerOf(indexedDB.open(_name));
    try {
      return await withinTime(
        request,
        ANSWER_LIMIT_MS,
        'No answer from the database',
      );
    } catch (ex) {
      if (ex instanceof TimeLimitError) {
        // One that opens later would keep others from deleting it.
        void request.then(
          (_database) => _database.close(),
          () => undefined,
        );
      }
      throw ex;
    }
  }
}
