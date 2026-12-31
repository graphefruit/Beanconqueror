import { TestBed } from '@angular/core/testing';

import { StorageClass } from '../../../classes/storageClass';
import { UIAlert } from '../../../services/uiAlert';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { CollectionStore, StoreSource } from '../collection-store';
import { StoreHub } from '../store-hub';
import { FakeStoreSource } from './fake-store-source';

interface Entry {
  config: { uuid: string };
  name: string;
}

const entry = (uuid: string, name = uuid): Entry => ({
  config: { uuid },
  name,
});

describe('CollectionStore', () => {
  let source: FakeStoreSource;
  let ingested: string[];
  let store: CollectionStore<Entry>;
  let logError: jasmine.Spy;
  let hub: StoreHub;

  beforeEach(() => {
    hub = new StoreHub();
    source = new FakeStoreSource();
    ingested = [];
    logError = jasmine.createSpy('error');
    store = new CollectionStore<Entry>(
      source,
      (json) => {
        ingested.push(json);
        return JSON.parse(json) as Entry;
      },
      { error: logError },
      (entry) => entry,
      hub,
    );
  });

  it('is empty until the collection has been read', async () => {
    expect(store.entries()).toEqual([]);

    await source.load([entry('a'), entry('b')]);

    expect(store.entries()).toEqual([entry('a'), entry('b')]);
  });

  it('stays empty when the collection could not be read', async () => {
    await source.fail();

    expect(store.entries()).toEqual([]);
    expect(store.isRead()).toBeFalse();
  });

  it('tells a read empty collection from the empty start', async () => {
    expect(store.isRead()).toBeFalse();

    await source.load([]);

    expect(store.isRead()).toBeTrue();
  });

  it('keeps its entries when the collection could not be read anew', async () => {
    await source.load([entry('a')]);
    const before = store.entries();

    source.reread('unreadable');

    expect(store.entries()).toBe(before);

    source.reread([entry('b')]);

    expect(store.entries()).toEqual([entry('b')]);
  });

  it('keeps its entries while the stores reload and changes once at the end', async () => {
    await source.load([entry('a')]);
    const before = store.entries();
    let during: unknown;

    await hub.reload(async () => {
      source.reread([]);
      source.reread([entry('b'), entry('c')]);
      during = store.entries();
      await Promise.resolve();
    });

    expect(during).toBe(before);
    expect(store.entries().map((e) => e.name)).toEqual(['b', 'c']);
    expect(ingested.length).toBe(3);
  });

  it('writes a change made during a reload onto the data read anew', async () => {
    await source.load([entry('a', 'before')]);
    expect(store.entries()[0].name).toBe('before');
    let change!: Promise<boolean>;

    await hub.reload(async () => {
      source.reread([entry('a', 'imported'), entry('b')]);
      // A write in the background, e.g. after an upload, while the store
      // still shows the entries from before the import.
      change = store.update('a', (draft) => {
        draft.name += ' and uploaded';
      });
      await Promise.resolve();
    });

    expect(await change).toBeTrue();
    expect(source.entries).toEqual([
      entry('a', 'imported and uploaded'),
      entry('b'),
    ]);
  });

  it('shows the last entries read after a reload that failed', async () => {
    await source.load([entry('a')]);
    expect(store.entries().length).toBe(1);

    await expectAsync(
      hub.reload(() => {
        source.reread('unreadable');
        return Promise.reject(new Error('not read again'));
      }),
    ).toBeRejectedWithError('not read again');

    expect(hub.loadState()).toBe('ready');
    expect(store.entries().map((e) => e.name)).toEqual(['a']);
  });

  it('hands out frozen copies that nothing shares with the storage', async () => {
    const stored = entry('a');
    await source.load([stored]);

    const [copy] = store.entries();
    stored.name = 'changed without an event';

    expect(copy).not.toBe(stored);
    expect(copy.name).toBe('a');
    expect(Object.isFrozen(copy)).toBeTrue();
    expect(Object.isFrozen(copy.config)).toBeTrue();
    expect(Object.isFrozen(store.entries())).toBeTrue();
  });

  it('shows every change after its event', async () => {
    await source.load([entry('a')]);
    expect(store.entries().map((e) => e.name)).toEqual(['a']);

    source.change([entry('a', 'renamed'), entry('b')]);

    expect(store.entries().map((e) => e.name)).toEqual(['renamed', 'b']);
  });

  it('gives only changed entries a new object, also when entries move', async () => {
    await source.load([entry('a'), entry('b'), entry('c')]);
    const [a, b, c] = store.entries();

    source.change([entry('c'), entry('a'), entry('b', 'changed')]);
    const [c2, a2, b2] = store.entries();

    expect(c2).toBe(c);
    expect(a2).toBe(a);
    expect(b2).not.toBe(b);
    expect(b2.name).toBe('changed');
  });

  it('keeps its entries when an event changed nothing', async () => {
    await source.load([entry('a')]);
    const before = store.entries();

    source.change([entry('a')]);

    expect(store.entries()).toBe(before);
  });

  it('keeps entries with the same content, each object once', async () => {
    await source.load([entry('a'), entry('a')]);
    const [first, second] = store.entries();
    expect(first).not.toBe(second);

    source.change([entry('a'), entry('b'), entry('a')]);

    expect(store.entries()[0]).toBe(first);
    expect(store.entries()[2]).toBe(second);
  });

  it('drops removed entries', async () => {
    await source.load([entry('a'), entry('b')]);
    const [, b] = store.entries();

    source.change([entry('b')]);

    expect(store.entries()).toEqual([b]);
    expect(store.entries()[0]).toBe(b);
  });

  it('compares once for several changes before a read', async () => {
    await source.load([entry('a'), entry('b')]);
    store.entries();
    ingested = [];

    source.change([entry('a', 'one'), entry('b')]);
    source.change([entry('a', 'two'), entry('b')]);
    source.change([entry('a', 'three'), entry('b')]);

    expect(store.entries().map((e) => e.name)).toEqual(['three', 'b']);
    expect(ingested).toEqual([JSON.stringify(entry('a', 'three'))]);
  });

  it('compares only the entries a change names, of many', async () => {
    const stored = Array.from({ length: 5000 }, (_, i) => entry(`e${i}`));
    await source.load(stored);
    store.entries();
    const stringify = spyOn(JSON, 'stringify').and.callThrough();

    const next = [...stored];
    next[7] = entry('e7', 'renamed');
    source.change(next, ['e7']);

    expect(store.entries()[7].name).toBe('renamed');
    expect(stringify).toHaveBeenCalledTimes(1);
  });

  it('shows an entry changed in place when the change names it', async () => {
    const stored = [entry('a'), entry('b')];
    await source.load(stored);
    const [a, b] = store.entries();

    stored[1].name = 'changed in place';
    source.change(stored, ['b']);

    expect(store.entries()[0]).toBe(a);
    expect(store.entries()[1]).not.toBe(b);
    expect(store.entries()[1].name).toBe('changed in place');
  });

  it('compares every entry after a change that names none', async () => {
    const stored = [entry('a'), entry('b')];
    await source.load(stored);
    store.entries();

    // A backfill changes the stored objects in place.
    stored[0].name = 'filled in';
    source.change(stored);

    expect(store.entries().map((e) => e.name)).toEqual(['filled in', 'b']);
  });

  it('skips stored entries that are no objects and leaves them in the storage', async () => {
    const stored = [null, entry('a'), 'broken', undefined, 7, entry('b')];
    await source.load(stored);

    expect(store.entries()).toEqual([entry('a'), entry('b')]);
    expect(ingested).toEqual([
      JSON.stringify(entry('a')),
      JSON.stringify(entry('b')),
    ]);
    expect(source.entries).toBe(stored);
    expect(stored).toEqual([
      null,
      entry('a'),
      'broken',
      undefined,
      7,
      entry('b'),
    ]);
  });

  it('logs how many entries it skipped, once and without their content', async () => {
    await source.load([null, entry('a'), 'broken']);
    store.entries();
    source.change([null, entry('a', 'renamed'), 'broken']);
    store.entries();

    expect(logError).toHaveBeenCalledTimes(1);
    expect(logError.calls.argsFor(0).join(' ')).toContain('2');
    expect(logError.calls.argsFor(0).join(' ')).not.toContain('broken');

    source.change([null, entry('a')]);
    store.entries();

    expect(logError).toHaveBeenCalledTimes(2);
  });

  it('logs nothing while every stored entry is an object', async () => {
    await source.load([entry('a')]);
    store.entries();

    expect(logError).not.toHaveBeenCalled();
  });

  it('announces each change', () => {
    const seen: unknown[] = [];
    store.changes.subscribe((change) => seen.push(change));

    source.change([entry('a')]);

    expect(seen).toEqual([{ type: 'UPDATE' }]);
  });
});

class TestStorage extends StorageClass {
  public constructor() {
    super('BEANS');
  }
}

/** A store on a collection, and how to look into and break that collection. */
interface Writable {
  store: CollectionStore<Entry>;
  /** The stored entries, as the collection holds them. */
  stored(): Entry[];
  failSaves(): void;
}

/**
 * What the store's writes promise, whichever storage it writes to: the fake
 * that other specs use must behave like the legacy storage.
 */
function describeWrites(
  name: string,
  open: (entries: Entry[]) => Promise<Writable>,
): void {
  describe(`CollectionStore writing to ${name}`, () => {
    const NOW = Date.parse('2026-05-01T10:00:00.000Z');
    let w: Writable;

    beforeEach(async () => {
      spyOn(Date, 'now').and.returnValue(NOW);
      w = await open([entry('a'), entry('b')]);
    });

    const names = () => w.store.entries().map((e) => e.name);

    it('adds an entry with a new uuid and the time of now, as legacy code does', async () => {
      const uuid = await w.store.add({ config: { uuid: 'mine' }, name: 'new' });

      expect(uuid).toMatch(/^[0-9a-f-]{36}$/);
      const added = w.stored().find((e) => e.config.uuid === uuid);
      expect(added?.name).toBe('new');
      expect(
        (added?.config as { unix_timestamp?: number }).unix_timestamp,
      ).toBe(NOW / 1000);
      expect(names()).toEqual(['a', 'b', 'new']);
    });

    it('changes a copy of the entry and stores it in its place', async () => {
      const before = w.store.entries();

      const saved = await w.store.update('b', (draft) => {
        draft.name = 'changed';
      });

      expect(saved).toBeTrue();
      expect(w.stored().map((e) => e.name)).toEqual(['a', 'changed']);
      expect(names()).toEqual(['a', 'changed']);
      expect(w.store.entries()[0]).toBe(before[0]);
      expect(before[1].name).toBe('b');
    });

    it('starts each change from what the one before saved', async () => {
      const toggle = (draft: Entry) => {
        draft.name = draft.name === 'a' ? 'on' : 'a';
      };

      const results = await Promise.all([
        w.store.update('a', toggle),
        w.store.update('a', toggle),
        w.store.update('a', toggle),
      ]);

      expect(results).toEqual([true, true, true]);
      expect(names()).toEqual(['on', 'b']);
    });

    it('puts several entries in place of the stored ones with one save', async () => {
      const before = w.store.entries();

      const saved = await w.store.replace((entries) => {
        expect(entries).toBe(before);
        return [entry('b', 'second'), entry('a', 'first')];
      });

      expect(saved).toBeTrue();
      expect(w.stored().map((e) => e.name)).toEqual(['first', 'second']);
      expect(names()).toEqual(['first', 'second']);
    });

    it('replaces nothing when one of the entries is not stored', async () => {
      const stored = w.stored();

      expect(
        await w.store.replace(() => [entry('a', 'lost'), entry('x')]),
      ).toBeFalse();

      expect(w.stored()).toEqual(stored);
    });

    it('removes an entry', async () => {
      expect(await w.store.remove('a')).toBeTrue();

      expect(w.stored().map((e) => e.name)).toEqual(['b']);
      expect(names()).toEqual(['b']);
    });

    it('writes nothing when there is nothing to put in place', async () => {
      const stored = w.stored();

      expect(await w.store.replace(() => [])).toBeTrue();

      expect(w.stored()).toEqual(stored);
    });

    it('adds, replaces and removes entries with one save', async () => {
      const before = w.store.entries();

      const result = await w.store.change((entries) => {
        expect(entries).toBe(before);
        return {
          add: [entry('', 'new')],
          update: [entry('a', 'first')],
          remove: ['b'],
        };
      });

      expect(result.saved).toBeTrue();
      expect(result.added.length).toBe(1);
      expect(w.stored().map((e) => e.name)).toEqual(['first', 'new']);
      expect(w.stored()[1].config.uuid).toBe(result.added[0]);
    });

    it('writes nothing for a change that is not to be made', async () => {
      const stored = w.stored();

      expect(await w.store.change(() => undefined)).toEqual({
        saved: false,
        added: [],
      });

      expect(w.stored()).toEqual(stored);
    });

    it('keeps an entry that is to stay, as checked right before the removal', async () => {
      let checked = 0;

      expect(await w.store.remove('a', () => ++checked > 0)).toBeFalse();

      expect(checked).toBe(1);
      expect(names()).toEqual(['a', 'b']);
    });

    it('saves nothing for an unknown uuid', async () => {
      const before = w.stored();

      expect(await w.store.update('x', (d) => (d.name = 'x'))).toBeFalse();
      expect(await w.store.remove('x')).toBeFalse();

      expect(w.stored()).toEqual(before);
    });

    it('leaves everything as it was when the save fails', async () => {
      const before = w.store.entries();
      const stored = w.stored();
      w.failSaves();

      expect(await w.store.update('a', (d) => (d.name = 'lost'))).toBeFalse();
      expect(await w.store.remove('b')).toBeFalse();
      expect(await w.store.add(entry('c'))).toBeUndefined();
      expect(await w.store.replace(() => [entry('a', 'lost')])).toBeFalse();
      expect(
        await w.store.change(() => ({ add: [entry('c')], remove: ['a'] })),
      ).toEqual({ saved: false, added: [] });

      expect(w.stored()).toEqual(stored);
      expect(w.store.entries()).toEqual(before);
    });

    it('saves nothing when a change throws, and goes on with the next', async () => {
      const failing = w.store.update('a', () => {
        throw new Error('broken change');
      });

      await expectAsync(failing).toBeRejectedWithError('broken change');
      expect(names()).toEqual(['a', 'b']);
      expect(await w.store.update('a', (d) => (d.name = 'next'))).toBeTrue();
      expect(names()).toEqual(['next', 'b']);
    });
  });
}

const logOnly = { error: () => undefined };
const parse = (json: string) => JSON.parse(json) as Entry;

describeWrites('the fake collection', async (entries) => {
  const source = new FakeStoreSource();
  await source.load(entries);
  return {
    store: new CollectionStore<Entry>(
      source,
      parse,
      logOnly,
      (e) => e,
      new StoreHub(),
    ),
    stored: () => source.entries as Entry[],
    failSaves: () => (source.failSaves = true),
  };
});

describeWrites('a legacy storage', async (entries) => {
  const db = new MemoryDatabase();
  TestBed.configureTestingModule({ providers: db.providers() });
  db.values.set('BEANS', entries);
  const storage = TestBed.runInInjectionContext(() => new TestStorage());
  await storage.initializeStorage();
  return {
    store: new CollectionStore<Entry>(
      storage,
      parse,
      logOnly,
      (e) => e,
      new StoreHub(),
    ),
    stored: () => db.values.get('BEANS') as Entry[],
    failSaves: () => db.failingWrites.add('BEANS'),
  };
});

describe('CollectionStore on a legacy storage that cannot save', () => {
  it('takes the change back in memory and tells the user', async () => {
    const db = new MemoryDatabase();
    TestBed.configureTestingModule({ providers: db.providers() });
    db.values.set('BEANS', [entry('a')]);
    const storage = TestBed.runInInjectionContext(() => new TestStorage());
    await storage.initializeStorage();
    const source: StoreSource = storage;
    const store = new CollectionStore<Entry>(
      source,
      parse,
      logOnly,
      (e) => e,
      new StoreHub(),
    );
    db.failingWrites.add('BEANS');

    expect(await store.update('a', (d) => (d.name = 'lost'))).toBeFalse();

    expect((storage.getRawEntries()[0] as Entry).name).toBe('a');
    expect(store.entries().map((e) => e.name)).toEqual(['a']);
    const alert = UIAlert.getInstance() as unknown as Record<
      string,
      jasmine.Spy
    >;
    expect(alert.showMessage).toHaveBeenCalledWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
  });
});

describe('CollectionStore.change on a legacy storage', () => {
  type Tracked = Entry & { config: { rev?: number; updated_at?: number } };

  async function open(db: MemoryDatabase): Promise<CollectionStore<Entry>> {
    TestBed.configureTestingModule({ providers: db.providers() });
    db.values.set('BEANS', [entry('a'), entry('b'), entry('c')]);
    const storage = TestBed.runInInjectionContext(() => new TestStorage());
    await storage.initializeStorage();
    return new CollectionStore<Entry>(
      storage,
      parse,
      logOnly,
      (e) => e,
      new StoreHub(),
    );
  }

  it('stamps and notes deletions as update and remove do', async () => {
    const db = new MemoryDatabase();
    const store = await open(db);
    await store.update('c', (d) => (d.name = 'single'));

    await store.change(() => ({
      update: [entry('a', 'changed')],
      remove: ['b'],
    }));

    const [a, c] = db.values.get('BEANS') as Tracked[];
    expect(a.name).toBe('changed');
    // The same change info a single update leaves.
    expect(a.config.rev).toBe(c.config.rev);
    expect(a.config.updated_at).toEqual(jasmine.any(Number));
    expect(db.journal().map((note) => note.uuid)).toEqual(['b']);
  });

  it('brings a removed entry back with its uuid and without its deletion note', async () => {
    const db = new MemoryDatabase();
    const store = await open(db);
    const b = store.entries()[1];
    await store.remove('b');

    const result = await store.change(() => ({ restore: [b] }));

    expect(result.saved).toBeTrue();
    expect(store.entries().map((e) => e.config.uuid)).toEqual(['a', 'c', 'b']);
    expect(db.journal()).toEqual([]);
  });
});
