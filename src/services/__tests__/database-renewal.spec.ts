import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { DATABASE_NAME } from '../../classes/angular/app-storage';
import { TimeLimitError } from '../../classes/withinTime';
import { createMockUILog } from '../../test-utils';
import { withoutRetryDelay } from '../../test-utils/without-retry-delay';
import { DatabaseFolder } from '../database-folder';
import { DatabaseRenewal } from '../database-renewal';
import { UILog } from '../uiLog';
import { ViewReload } from '../view-reload';

/** Work also while the tests let them fail for the app. */
const openDatabase = indexedDB.open.bind(indexedDB);
const deleteDatabase = indexedDB.deleteDatabase.bind(indexedDB);

function opened(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = openDatabase(name);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Stores a value in the database the way the library does. */
async function storeIn(
  _name: string,
  _key: string,
  _value: unknown,
): Promise<void> {
  const request = openDatabase(_name, 2);
  request.onupgradeneeded = () => request.result.createObjectStore('_ionickv');
  await new Promise((resolve, reject) => {
    request.onsuccess = resolve;
    request.onerror = reject;
  });
  const transaction = request.result.transaction('_ionickv', 'readwrite');
  transaction.objectStore('_ionickv').put(_value, _key);
  await new Promise((resolve) => (transaction.oncomplete = resolve));
  request.result.close();
}

async function names(): Promise<string[]> {
  return (await indexedDB.databases()).map((database) => database.name);
}

function refused(): IDBOpenDBRequest {
  const request = {
    error: new DOMException('Unable to open database file on disk'),
  } as IDBOpenDBRequest;
  queueMicrotask(() => void request.onerror(new Event('error')));
  return request;
}

describe('DatabaseRenewal', () => {
  let name: string;
  let firstLoad: boolean;
  /** Which databases do not open, by name. */
  let broken: (name: string) => boolean;
  /** False when requests are left without an answer, as iOS can do. */
  let answers: boolean;
  let open: jasmine.Spy;
  let reload: jasmine.Spy;
  let folder: { isStorageFree: jasmine.Spy; delete: jasmine.Spy };
  let renewal: DatabaseRenewal;

  function create(system: 'ios' | 'android'): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: DATABASE_NAME, useValue: name },
        { provide: UILog, useValue: createMockUILog() },
        {
          provide: Platform,
          useValue: { is: (_name: string) => _name === system },
        },
        { provide: DatabaseFolder, useValue: folder },
        {
          provide: ViewReload,
          useValue: { isFirstLoad: () => firstLoad, reload },
        },
      ],
    });
    renewal = TestBed.inject(DatabaseRenewal);
  }

  beforeEach(async () => {
    name = `renewal-spec-${crypto.randomUUID()}`;
    (await opened(name)).close();
    localStorage.removeItem('database-failed-starts');
    firstLoad = true;
    broken = (_name) => _name === name;
    answers = true;
    open = spyOn(indexedDB, 'open').and.callFake((_name) => {
      if (!answers) {
        return {} as IDBOpenDBRequest;
      }
      return broken(_name) ? refused() : openDatabase(_name);
    });
    reload = jasmine
      .createSpy('reload')
      .and.returnValue(new Promise(() => undefined));
    folder = {
      isStorageFree: jasmine.createSpy('isStorageFree').and.resolveTo(true),
      delete: jasmine.createSpy('delete').and.resolveTo(),
    };
    create('ios');
  });

  afterEach(() => {
    localStorage.removeItem('database-failed-starts');
    deleteDatabase(name);
  });

  const store = (_key: string, _value: unknown) => storeIn(name, _key, _value);

  function failedStarts(count: number): void {
    for (let i = 0; i < count; i++) {
      renewal.noteStart(false);
    }
  }

  describe('what helps against a database that does not open', () => {
    it('is starting the app again the first time, however often its page is loaded', async () => {
      failedStarts(1);
      firstLoad = false;
      failedStarts(3);

      expect(await renewal.way(true)).toBe('restart');
    });

    it('is a new one when the next start fails as well while another database works, which is not left behind', async () => {
      failedStarts(2);

      expect(await renewal.way(true)).toBe('renew');
      expect(await names()).not.toContain(`${name}-test`);
    });

    it('is starting the app again after a start that worked in between', async () => {
      failedStarts(1);
      renewal.noteStart(true);
      failedStarts(1);

      expect(await renewal.way(true)).toBe('restart');
    });

    it('is never a new one while no database opens, as with a full storage', async () => {
      failedStarts(5);
      broken = () => true;

      expect(await renewal.way(true)).toBe('rescue');
    });

    it('is a backup to choose when it opens but cannot be read', async () => {
      failedStarts(2);
      broken = () => false;
      await store('VERSION', []);
      spyOn(IDBObjectStore.prototype, 'get').and.throwError('damaged');

      expect(await renewal.way(true)).toBe('choose');
    });

    it('is starting the app again when it opens and can be read by now', async () => {
      failedStarts(3);
      broken = () => false;
      await store('VERSION', []);

      expect(await renewal.way(true)).toBe('restart');
    });

    it('is never a new one while it gives no answer, which can be a healthy one', async () => {
      withoutRetryDelay(() => 5);
      failedStarts(3);
      answers = false;

      expect(await renewal.way(true)).toBe('rescue');
    });

    it('is not asked for again when the start got no answer already', async () => {
      failedStarts(1);
      expect(await renewal.way(false)).toBe('restart');
      failedStarts(1);
      expect(await renewal.way(false)).toBe('rescue');

      expect(open).not.toHaveBeenCalled();
    });

    it('is starting the app again when the starts cannot be counted', async () => {
      spyOn(Storage.prototype, 'setItem').and.throwError('no storage');
      failedStarts(3);

      expect(await renewal.way(true)).toBe('restart');
    });
  });

  describe('making a new database', () => {
    it('deletes the one that does not open, then loads the page again', async () => {
      let atReload: string[];
      reload.and.callFake(async () => {
        atReload = await names();
      });

      await renewal.renew();

      expect(reload).toHaveBeenCalledTimes(1);
      expect(atReload).not.toContain(name);
    });

    it('keeps one that opens by now and only loads the page again', async () => {
      broken = () => false;
      reload.and.resolveTo();

      await renewal.renew();

      expect(reload).toHaveBeenCalledTimes(1);
      expect(await names()).toContain(name);
    });

    it('keeps one that gives no answer, as it can be healthy, and says so', async () => {
      withoutRetryDelay(() => 5);
      const deleteOne = spyOn(indexedDB, 'deleteDatabase');
      answers = false;

      await expectAsync(renewal.renew()).toBeRejectedWithError(
        TimeLimitError,
        'No answer from the database, not deleted',
      );

      expect(deleteOne).not.toHaveBeenCalled();
      expect(reload).not.toHaveBeenCalled();
    });

    it('waits for the deletion no longer than for any other answer', async () => {
      withoutRetryDelay(() => 5);
      spyOn(indexedDB, 'deleteDatabase').and.returnValue(
        {} as IDBOpenDBRequest,
      );

      await expectAsync(renewal.renew()).toBeRejectedWithError(
        TimeLimitError,
        'The database was not deleted in time',
      );

      expect(reload).not.toHaveBeenCalled();
    });

    it('says so and stays on the page when something still holds the database', async () => {
      const holding = await opened(name);

      await expectAsync(renewal.renew()).toBeRejectedWithError(
        'Another connection holds the database',
      );
      holding.close();

      expect(reload).not.toHaveBeenCalled();
    });

    it('says so when the web view refuses to delete it', async () => {
      const error = new DOMException('Internal error');
      spyOn(indexedDB, 'deleteDatabase').and.callFake(() => {
        const request = { error } as IDBOpenDBRequest;
        queueMicrotask(() => void request.onerror(new Event('error')));
        return request;
      });

      await expectAsync(renewal.renew()).toBeRejectedWith(error);

      expect(reload).not.toHaveBeenCalled();
    });
  });

  describe('on Android, where all databases share one folder', () => {
    beforeEach(() => {
      broken = () => true;
      create('android');
      failedStarts(2);
    });

    it('offers a new one when files can be written, although no database opens', async () => {
      expect(await renewal.way(true)).toBe('renew');
    });

    it('offers none on a device without free storage', async () => {
      folder.isStorageFree.and.resolveTo(false);

      expect(await renewal.way(true)).toBe('rescue');
    });

    it('deletes the folder, as the web view deletes no damaged one, then loads the page again', async () => {
      const deleteDatabase = spyOn(indexedDB, 'deleteDatabase');
      reload.and.resolveTo();

      await renewal.renew();

      expect(folder.delete).toHaveBeenCalledBefore(reload);
      expect(deleteDatabase).not.toHaveBeenCalled();
    });

    it('stays on the page when the folder cannot be deleted', async () => {
      folder.delete.and.rejectWith(new Error('not allowed'));

      await expectAsync(renewal.renew()).toBeRejectedWithError('not allowed');

      expect(reload).not.toHaveBeenCalled();
    });
  });
});
