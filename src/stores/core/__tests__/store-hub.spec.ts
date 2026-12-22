import { signal } from '@angular/core';

import {
  collectionVersion,
  readSettled,
  StoreHub,
  writesInTurn,
} from '../store-hub';
import { FakeStoreSource } from './fake-store-source';

describe('StoreHub', () => {
  let hub: StoreHub;

  beforeEach(() => {
    hub = new StoreHub();
  });

  it('is reloading while the work runs and resolves its result', async () => {
    let during: string | undefined;

    const result = await hub.reload(async () => {
      during = hub.loadState();
      await Promise.resolve();
      return 'imported';
    });

    expect(during).toBe('reloading');
    expect(result).toBe('imported');
    expect(hub.loadState()).toBe('ready');
  });

  it('ends the reload also when the work fails', async () => {
    await expectAsync(
      hub.reload(() => Promise.reject(new Error('import failed'))),
    ).toBeRejectedWithError('import failed');

    expect(hub.loadState()).toBe('ready');
  });

  it('holds writes until every reload has ended, also a failed one', async () => {
    let endFirst!: () => void;
    const first = hub.reload(
      () => new Promise<void>((resolve) => (endFirst = resolve)),
    );
    const second = hub.reload(() => Promise.reject(new Error('failed')));
    let written = false;
    const write = hub.write(async () => {
      written = true;
    });

    await expectAsync(second).toBeRejectedWithError('failed');
    expect(written).toBeFalse();

    endFirst();
    await first;
    await write;
    expect(written).toBeTrue();
  });

  it('starts the work once the writes that had started have ended', async () => {
    let endWrite!: () => void;
    const order: string[] = [];
    const write = hub.write(async () => {
      await new Promise<void>((resolve) => (endWrite = resolve));
      order.push('write');
    });

    const reload = hub.reload(async () => {
      order.push('import');
    });
    await new Promise((resolve) => setTimeout(resolve));
    expect(order).toEqual([]);

    endWrite();
    await write;
    await reload;
    expect(order).toEqual(['write', 'import']);
  });

  it('lets a running write write through another one before the work starts', async () => {
    const source = {};
    const order: string[] = [];
    let reload!: Promise<void>;

    await hub.write(async () => {
      reload = hub.reload(async () => {
        order.push('import');
      });
      await hub.write(async () => order.push('inner'));
      await hub.write(async () => order.push('stored'), source);
    });
    await reload;

    expect(order).toEqual(['inner', 'stored', 'import']);
  });

  it('holds a collection read anew in one reload again in the next', async () => {
    const source = {};
    await hub.reload(async () => {
      hub.wasReadAnew(source);
    });
    let endReload!: () => void;
    const reload = hub.reload(
      () => new Promise<void>((resolve) => (endReload = resolve)),
    );
    let written = false;

    const write = hub.write(async () => {
      written = true;
    }, source);
    await new Promise((resolve) => setTimeout(resolve));
    expect(written).toBeFalse();

    endReload();
    await reload;
    await write;
    expect(written).toBeTrue();
  });

  it('stays reloading until reloads started together have all ended', async () => {
    let endFirst!: () => void;
    const first = hub.reload(
      () => new Promise<void>((resolve) => (endFirst = resolve)),
    );
    const second = hub.reload(() => Promise.resolve());

    await second;
    expect(hub.loadState()).toBe('reloading');

    endFirst();
    await first;
    expect(hub.loadState()).toBe('ready');
  });
});

describe('readSettled', () => {
  let hub: StoreHub;
  let read: boolean;
  let stored: string[];
  let reads: number;
  const version = signal(0);
  const change = () => version.update((v) => v + 1);

  beforeEach(() => {
    hub = new StoreHub();
    read = false;
    stored = [];
    reads = 0;
  });

  function settled() {
    return readSettled(
      hub,
      { isRead: () => read },
      version,
      () => {
        reads++;
        return stored.join();
      },
      'initial',
    );
  }

  it('gives the initial value until the collection was read', () => {
    const value = settled();

    expect(value()).toBe('initial');

    read = true;
    stored = ['a'];
    change();

    expect(value()).toBe('a');
  });

  it('keeps the last value while the collection is not read', () => {
    read = true;
    stored = ['a'];
    const value = settled();
    expect(value()).toBe('a');

    read = false;
    stored = [];
    change();

    expect(value()).toBe('a');
  });

  it('reads once at the end of a reload, however often it changed', async () => {
    read = true;
    stored = ['a'];
    const value = settled();
    expect(value()).toBe('a');

    await hub.reload(async () => {
      stored = [];
      change();
      expect(value()).toBe('a');
      stored = ['b'];
      change();
      expect(value()).toBe('a');
      await Promise.resolve();
    });

    expect(value()).toBe('b');
    expect(reads).toBe(2);
  });
});

describe('collectionVersion', () => {
  it('counts the first read and every change after it', async () => {
    const source = new FakeStoreSource();
    const version = collectionVersion(source);
    expect(version()).toBe(0);

    await source.load(['a']);
    expect(version()).toBe(1);

    source.reread(['b']);
    expect(version()).toBe(2);
  });

  it('counts a first read that failed', async () => {
    const source = new FakeStoreSource();
    const version = collectionVersion(source);

    await source.fail();

    expect(version()).toBe(1);
  });

  it('does not count a first read that was done before', async () => {
    const source = new FakeStoreSource();
    await source.load(['a']);

    const version = collectionVersion(source);
    await Promise.resolve();

    expect(version()).toBe(0);
  });
});

describe('writesInTurn', () => {
  let hub: StoreHub;

  beforeEach(() => {
    hub = new StoreHub();
  });

  it('runs writes one after the other, also after one that failed', async () => {
    const inTurn = writesInTurn(hub);
    const order: string[] = [];
    let endFirst!: () => void;

    const first = inTurn(() =>
      new Promise<void>((resolve) => (endFirst = resolve)).then(() => {
        order.push('first');
        throw new Error('not saved');
      }),
    );
    const second = inTurn(async () => {
      order.push('second');
      return 'saved';
    });
    await new Promise((resolve) => setTimeout(resolve));
    expect(order).toEqual([]);
    endFirst();

    await expectAsync(first).toBeRejectedWithError('not saved');
    expect(await second).toBe('saved');
    expect(order).toEqual(['first', 'second']);
  });

  it('starts no write while the stores reload, and the reload does not wait for it', async () => {
    const inTurn = writesInTurn(hub);
    let endReload!: () => void;
    const reload = hub.reload(
      () => new Promise<void>((resolve) => (endReload = resolve)),
    );
    let started = false;

    const write = inTurn(async () => {
      started = true;
    });
    await new Promise((resolve) => setTimeout(resolve));
    expect(started).toBeFalse();

    endReload();
    await reload;
    await write;
    expect(started).toBeTrue();
  });
});
