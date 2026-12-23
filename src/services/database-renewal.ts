import { inject, Service } from '@angular/core';

import { Platform } from '@ionic/angular';

import { DATABASE_NAME } from '../classes/angular/app-storage';
import { withinTime } from '../classes/withinTime';
import { DatabaseWay, databaseWay } from '../stores/settings/start-data-rules';
import { DatabaseFolder } from './database-folder';
import { UILog } from './uiLog';
import { ViewReload } from './view-reload';

const FAILED_STARTS_KEY = 'database-failed-starts';
/** iOS can leave a request without an answer. */
const ANSWER_LIMIT_MS = 3_000;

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

  /** What helps now; `_answers` is false when reads were left unanswered. */
  public async way(_answers: boolean): Promise<DatabaseWay> {
    const [opens, storageWorks] = await Promise.all([
      this.opens(this.databaseName),
      this.sharedFolder ? this.folder.isStorageFree() : this.anotherOpens(),
    ]);
    const found = {
      opens: opens && _answers,
      storageWorks,
      failedStarts: this.failedStarts(),
    };
    this.uiLog.info('Database - what helps', found);
    return databaseWay(found);
  }

  /**
   * Deletes the database and loads the page again, which makes a new one. A
   * database that opens by now is left alone and the page only loaded again.
   * Rejects when it could not be deleted.
   */
  public async renew(): Promise<never> {
    if (await this.opens(this.databaseName)) {
      this.uiLog.info('Database - opens again, not deleted');
    } else {
      await (this.sharedFolder ? this.folder.delete() : this.deleteDatabase());
      this.uiLog.info('Database - deleted, a new one follows');
    }
    return this.viewReload.reload();
  }

  private deleteDatabase(): Promise<void> {
    return withinTime(
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.deleteDatabase(this.databaseName);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
        request.onblocked = () =>
          reject(new Error('Another connection holds the database'));
      }),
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
    const opens = await this.opens(name);
    if (opens) {
      indexedDB.deleteDatabase(name);
    }
    return opens;
  }

  /** Whether the database opens; closed again also when that comes late. */
  private async opens(_name: string): Promise<boolean> {
    try {
      await withinTime(
        new Promise<void>((resolve, reject) => {
          const request = indexedDB.open(_name);
          request.onsuccess = () => {
            request.result.close();
            resolve();
          };
          request.onerror = () => reject(request.error);
        }),
        ANSWER_LIMIT_MS,
        'No answer from the database',
      );
      return true;
    } catch (ex) {
      this.uiLog.error(`Database - ${_name} does not open`, ex);
      return false;
    }
  }
}
