import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';
import { Storage, StorageConfig } from '@ionic/storage';

import { provideAppStorage } from '../../classes/angular/app-storage';
import { EventQueueService } from '../../services/queueService/queue-service.service';
import { UIAlert } from '../../services/uiAlert';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { UIExportImportHelper } from '../../services/uiExportImportHelper';
import { UIFileHelper } from '../../services/uiFileHelper';
import { UILog } from '../../services/uiLog';
import { UISettingsStorage } from '../../services/uiSettingsStorage';
import { ImportNotRolledBackError, UIStorage } from '../../services/uiStorage';
import { ViewReload } from '../../services/view-reload';
import { createMockUILog } from '../../test-utils';
import { createLegacyData } from '../../test-utils/legacy-data-fixture';
import { withoutRetryDelay } from '../../test-utils/without-retry-delay';
import { AppComponent } from '../app.component';

const STORE_NAME = '_ionickv';

/** Opens a database also while the tests let that fail for the app. */
const openDatabase = indexedDB.open.bind(indexedDB);

function resultOf<T>(_request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    _request.onsuccess = () => resolve(_request.result);
    _request.onerror = () => reject(_request.error);
  });
}

/** Stores `_values` the way an earlier start left them. */
async function writeDatabase(
  _name: string,
  _values: Record<string, unknown>,
): Promise<void> {
  const opening = openDatabase(_name, 2);
  opening.onupgradeneeded = () => {
    opening.result.createObjectStore(STORE_NAME);
    opening.result.createObjectStore('local-forage-detect-blob-support');
  };
  const database = await resultOf(opening);
  const store = database
    .transaction(STORE_NAME, 'readwrite')
    .objectStore(STORE_NAME);
  await Promise.all(
    Object.entries(_values).map(([key, value]) =>
      resultOf(store.put(value, key)),
    ),
  );
  database.close();
}

async function readDatabase(_name: string): Promise<Record<string, unknown>> {
  const database = await resultOf(openDatabase(_name));
  const store = database.transaction(STORE_NAME).objectStore(STORE_NAME);
  const [keys, values] = await Promise.all([
    resultOf(store.getAllKeys()),
    resultOf(store.getAll() as IDBRequest<unknown[]>),
  ]);
  database.close();
  return Object.fromEntries(keys.map((key, i) => [key as string, values[i]]));
}

/** What localStorage holds of the database. */
function inLocalStorage(_name: string): Record<string, string> {
  return Object.fromEntries(
    Object.entries(localStorage).filter(([key]) => key.startsWith(`${_name}/`)),
  );
}

/** What Chromium answers when it cannot open the files of a database. */
function refusedOpening(): IDBOpenDBRequest {
  const request = {
    error: new DOMException(
      'Internal error opening backing store for indexedDB.open.',
      'UnknownError',
    ),
  } as IDBOpenDBRequest;
  queueMicrotask(() => void request.onerror(new Event('error')));
  return request;
}

/** A request the web view never answers, as iOS leaves it when it suspends the process of the storage. */
const UNANSWERED = {} as IDBOpenDBRequest;

type StartEnd = 'loads the page again' | 'asks' | 'goes on';

/**
 * With the real storage library, as it decides what a database that cannot
 * be opened looks like to the app.
 */
describe('Opening the database at the start', () => {
  let name: string;
  let stored: Record<string, unknown>;
  /** What an earlier session left in localStorage. */
  let left: Record<string, string>;
  /** How many of the next attempts to open the database fail. */
  let failing: number;
  let uiStorage: UIStorage;
  let helper: UIExportImportHelper;
  /** How long a second lasts in which the start waits for the database, in ms. */
  let second: number;
  let system: 'ios' | 'android';
  /** Whether the app was just started, and its page not loaded again since. */
  let firstLoad: boolean;
  /** What the start comes to first: the page again, a question to the user or its next step. */
  let ended: Promise<StartEnd>;
  let end: (_with: StartEnd) => Promise<never>;

  beforeEach(async () => {
    second = 1_000;
    withoutRetryDelay(() => second);
    system = 'ios';
    firstLoad = false;
    // One of its own for each test: the library remembers a database it
    // could not open until the page is loaded again.
    name = `start-spec-${crypto.randomUUID()}`;
    stored = createLegacyData({ brews: 3, beans: 2 });
    left = {};
    failing = 0;
    await writeDatabase(name, stored);
    spyOn(indexedDB, 'open').and.callFake((_name, _version) =>
      _name === name && failing-- > 0
        ? refusedOpening()
        : openDatabase(_name, _version),
    );
    ended = new Promise((resolve) => {
      end = (_with) => {
        resolve(_with);
        return new Promise(() => undefined);
      };
    });

    TestBed.configureTestingModule({
      providers: [
        provideAppStorage(),
        {
          provide: Platform,
          useValue: {
            ready: () => Promise.resolve(),
            is: (_platform: string) =>
              _platform === 'capacitor' || _platform === system,
          },
        },
        { provide: UILog, useValue: createMockUILog() },
        { provide: EventQueueService, useValue: { dispatch: () => undefined } },
        { provide: UISettingsStorage, useValue: { getSettings: () => ({}) } },
        { provide: UIBrewStorage, useValue: { getRawEntries: () => [] } },
        {
          provide: UIAlert,
          useValue: {
            showIOSIndexedDBIssues: () => end('asks'),
            showLoadingSpinner: () => Promise.resolve(),
            hideLoadingSpinner: () => Promise.resolve(),
            showMessageWithDetails: () => Promise.resolve(),
          },
        },
        { provide: ModalController, useValue: { create: () => end('asks') } },
        {
          provide: ViewReload,
          useValue: {
            isFirstLoad: () => firstLoad,
            reload: () => end('loads the page again'),
          },
        },
        {
          provide: UIFileHelper,
          useValue: {
            statInternalFile: () => Promise.resolve({}),
            readInternalFileAsText: () => Promise.reject(new Error('no file')),
            readInternalFileAsUint8Array: async () =>
              new Uint8Array(
                await (
                  await helper.buildExportZIP(
                    createLegacyData({ brews: 5, beans: 2 }),
                  )
                ).arrayBuffer(),
              ),
          },
        },
      ],
    });
    const storage = TestBed.inject(Storage) as unknown as {
      _config: StorageConfig;
    };
    storage._config.name = name;
    uiStorage = TestBed.inject(UIStorage);
    helper = TestBed.inject(UIExportImportHelper);
  });

  afterEach(async () => {
    Object.keys(inLocalStorage(name)).forEach((key) =>
      localStorage.removeItem(key),
    );
    await resultOf(indexedDB.deleteDatabase(name));
  });

  /** The start up to its first step after the check of the database. */
  function start(): Promise<StartEnd> {
    const component = Object.assign(Object.create(AppComponent.prototype), {
      platform: TestBed.inject(Platform),
      uiLog: TestBed.inject(UILog),
      uiStorage,
      uiExportImportHelper: helper,
      deviceIdentity: { initialize: () => end('goes on') },
    }) as { __appReady: () => void };
    component.__appReady();
    return ended;
  }

  async function expectNothingWritten(): Promise<void> {
    expect(await readDatabase(name))
      .withContext('IndexedDB')
      .toEqual(stored);
    expect(inLocalStorage(name)).withContext('localStorage').toEqual(left);
  }

  it('lets the start go on when it opens', async () => {
    expect(await start()).toBe('goes on');
    await expectNothingWritten();
  });

  for (const [opens, times] of [
    ['never', Infinity],
    ['only at the second attempt', 1],
  ] as const) {
    it(`asks the user and writes nothing when it works ${opens}`, async () => {
      failing = times;

      expect(await start()).toBe('asks');
      await expectNothingWritten();
    });
  }

  it('loads the page again before it asks, as that mostly helps on iOS, and writes nothing', async () => {
    firstLoad = true;
    failing = Infinity;

    expect(await start()).toBe('loads the page again');
    await expectNothingWritten();
  });

  it('asks at once on Android, where another page reaches the same database', async () => {
    system = 'android';
    firstLoad = true;
    failing = Infinity;

    expect(await start()).toBe('asks');
    await expectNothingWritten();
  });

  it('tries to open the database only once before it asks, as that can take seconds', async () => {
    failing = Infinity;

    await start();

    const openings = (indexedDB.open as jasmine.Spy).calls
      .allArgs()
      .filter(([_name]) => _name === name);
    expect(openings.length).toBe(1);
  });

  it('loads the page again also when the database opens but cannot be read', async () => {
    firstLoad = true;
    spyOn(IDBObjectStore.prototype, 'get').and.throwError('no connection');

    expect(await start()).toBe('loads the page again');
  });

  it('asks without loading the page again when the database never answers', async () => {
    second = 10;
    firstLoad = true;
    (indexedDB.open as jasmine.Spy).and.callFake((_name, _version) =>
      _name === name ? UNANSWERED : openDatabase(_name, _version),
    );

    expect(await start()).toBe('asks');
    await expectNothingWritten();
  });

  it('asks without loading the page again when the database opens but answers no read', async () => {
    second = 10;
    firstLoad = true;
    spyOn(IDBObjectStore.prototype, 'get').and.returnValue(
      {} as IDBRequest<unknown>,
    );

    expect(await start()).toBe('asks');
    // Nothing waits for an answer any more, but every read is refused.
    expect(await uiStorage.getDataState()).toBe('unknown');
  });

  it('asks the user as well when the storage library finds no database at all', async () => {
    spyOn(TestBed.inject(Storage), 'create').and.rejectWith(
      new Error('No available storage method found.'),
    );

    expect(await start()).toBe('asks');
    await expectNothingWritten();
  });

  it('does not go on with what an earlier session left in localStorage when it fails, and keeps that', async () => {
    left = {
      [`${name}/${STORE_NAME}/VERSION`]:
        '[{"updatedDataVersions":["UPDATE_1"]}]',
      [`${name}/${STORE_NAME}/BREWS`]: '[{"config":{"uuid":"older"}}]',
    };
    Object.entries(left).forEach(([key, value]) =>
      localStorage.setItem(key, value),
    );
    failing = Infinity;

    expect(await start()).toBe('asks');
    await expectNothingWritten();
  });

  it('does not import the internal backup by itself when it fails', async () => {
    failing = Infinity;
    await uiStorage.init();

    void helper.checkBackup().then(() => end('goes on'));

    expect(await ended).toBe('asks');
    await expectNothingWritten();
  });

  it('loads the page again also when the connection is lost while the entries are counted', async () => {
    firstLoad = true;
    await uiStorage.init();
    spyOn(IDBObjectStore.prototype, 'openCursor').and.throwError(
      'no connection',
    );

    void helper.checkBackup().then(() => end('goes on'));

    expect(await ended).toBe('loads the page again');
  });

  it('leaves every read and write refused once it failed, also when the next attempt works', async () => {
    failing = 1;
    // No dialog to wait for after the attempts of a read or write.
    spyOn(UIAlert, 'getInstance').and.returnValue(undefined);
    await uiStorage.init();

    expect(await uiStorage.getDataState()).toBe('unknown');
    // Connecting anew did open it. The library refuses that one as well,
    // until the page is loaded again.
    const openings = (indexedDB.open as jasmine.Spy).calls
      .allArgs()
      .filter(([_name]) => _name === name);
    expect(openings.length).toBe(2);
    await expectAsync(uiStorage.getOrFail('BREWS')).toBeRejected();
    await expectAsync(uiStorage.export()).toBeRejected();
    await expectAsync(uiStorage.set('BREWS', [])).toBeRejected();
    await expectAsync(uiStorage.remove('BREWS')).toBeRejected();
    await expectNothingWritten();
  });

  it('lets no chosen backup be imported when it fails, and does not call the stored data incomplete', async () => {
    failing = Infinity;
    await uiStorage.init();

    const failed: unknown = await helper
      .importBackup(
        createLegacyData({ brews: 5, beans: 2 }),
        'import',
        'Beanconqueror.zip',
        true,
      )
      .catch((_error: unknown) => _error);

    expect(failed).toBeInstanceOf(Error);
    expect(failed).not.toBeInstanceOf(ImportNotRolledBackError);
    await expectNothingWritten();
  });
});
