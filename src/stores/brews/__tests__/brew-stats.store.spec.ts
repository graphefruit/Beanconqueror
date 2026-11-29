import { TestBed } from '@angular/core/testing';

import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { FakeStoreSource } from '../../core/__tests__/fake-store-source';
import { StoreHub } from '../../core/store-hub';
import { BrewStatsStore } from '../brew-stats.store';

const brew = (at: number, mill = 'm') => ({
  mill,
  config: { uuid: `${at}`, unix_timestamp: at },
});

describe('BrewStatsStore', () => {
  let source: FakeStoreSource;

  beforeEach(() => {
    source = new FakeStoreSource();
    TestBed.configureTestingModule({
      providers: [{ provide: UIBrewStorage, useValue: source }],
    });
  });

  it('builds the facts oldest first once per change of the brews', async () => {
    const store = TestBed.inject(BrewStatsStore);
    const read = spyOn(source, 'getRawEntries').and.callThrough();

    expect(store.facts()).toEqual([]);
    await source.load([brew(20), brew(10)]);

    expect(store.facts().map((fact) => fact.at)).toEqual([10, 20]);

    source.change([brew(20), brew(10), brew(15, 'n')]);
    read.calls.reset();

    expect(store.facts().map((fact) => fact.mill)).toEqual(['m', 'n', 'm']);
    expect(store.facts().length).toBe(3);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('builds the facts once when the brews were read before the store was created', async () => {
    await source.load([brew(20), brew(10)]);
    const read = spyOn(source, 'getRawEntries').and.callThrough();
    const store = TestBed.inject(BrewStatsStore);

    expect(store.facts().map((fact) => fact.at)).toEqual([10, 20]);
    await source.storageReady();
    await Promise.resolve();

    expect(store.facts().length).toBe(2);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('keeps the facts while the stores reload, and while the brews are unreadable', async () => {
    const store = TestBed.inject(BrewStatsStore);
    await source.load([brew(1)]);
    expect(store.facts().length).toBe(1);

    let finish: () => void = () => undefined;
    const reload = TestBed.inject(StoreHub).reload(
      () => new Promise<void>((resolve) => (finish = resolve)),
    );
    source.change([brew(1), brew(2)]);
    expect(store.facts().length).toBe(1);
    finish();
    await reload;
    expect(store.facts().length).toBe(2);

    source.reread('unreadable');
    expect(store.facts().length).toBe(2);
  });
});
