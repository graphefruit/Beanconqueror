import { TestBed } from '@angular/core/testing';

import { Drivers, Storage, StorageConfig } from '@ionic/storage';

import { provideAppStorage } from '../app-storage';

/**
 * Every existing install keeps its data in this IndexedDB database and object
 * store; a different name or store would open an empty database.
 */
const DB_NAME = '__baristaDB';
const STORE_NAME = '_ionickv';
const PROBE_KEY = 'APP_STORAGE_SPEC_PROBE';

function readRaw(key: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME);
    // Reading must not create the database when it does not exist yet.
    open.onupgradeneeded = () => open.transaction?.abort();
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.close();
        reject(new Error(`${DB_NAME} has no store ${STORE_NAME}`));
        return;
      }
      const request = db
        .transaction(STORE_NAME, 'readonly')
        .objectStore(STORE_NAME)
        .get(key);
      request.onerror = () => {
        db.close();
        reject(request.error);
      };
      request.onsuccess = () => {
        db.close();
        resolve(request.result);
      };
    };
  });
}

describe('provideAppStorage', () => {
  let storage: Storage;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideAppStorage()] });
    storage = TestBed.inject(Storage);
    await storage.create();
  });

  afterEach(async () => {
    await storage.remove(PROBE_KEY);
  });

  it('keeps the database name and store name of existing installs, without a second driver', () => {
    const config = (storage as unknown as { _config: StorageConfig })._config;

    expect(config.name).toBe(DB_NAME);
    expect(config.storeName).toBe(STORE_NAME);
    expect(config.driverOrder).toEqual([Drivers.IndexedDB]);
  });

  it('writes into the existing IndexedDB object store', async () => {
    await storage.set(PROBE_KEY, { written: true });

    expect(storage.driver).toBe(Drivers.IndexedDB);
    expect(await readRaw(PROBE_KEY)).toEqual({ written: true });
  });
});

describe('provideAppStorage in a web view without IndexedDB', () => {
  const key = `${DB_NAME}/${STORE_NAME}/${PROBE_KEY}`;

  afterEach(() => localStorage.removeItem(key));

  it('keeps using localStorage, where the data of these installs is', async () => {
    localStorage.setItem(key, '{"written":true}');
    spyOnProperty(window, 'indexedDB').and.returnValue(undefined);
    TestBed.configureTestingModule({ providers: [provideAppStorage()] });
    const storage = TestBed.inject(Storage);
    await storage.create();

    expect(await storage.get(PROBE_KEY)).toEqual({ written: true });
    expect(storage.driver).toBe(Drivers.LocalStorage);
  });
});
