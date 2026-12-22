import { TestBed } from '@angular/core/testing';

import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { FakeStoreSource } from '../../core/__tests__/fake-store-source';
import { BrewPrefillStore } from '../brew-prefill.store';

const brew = (uuid: string, at: number) => ({
  config: { uuid, unix_timestamp: at },
});

describe('BrewPrefillStore', () => {
  let brews: FakeStoreSource;
  let store: BrewPrefillStore;
  let read: jasmine.Spy;

  beforeEach(() => {
    brews = new FakeStoreSource();
    read = spyOn(brews, 'getRawEntries').and.callThrough();
    TestBed.configureTestingModule({
      providers: [{ provide: UIBrewStorage, useValue: brews }],
    });
    store = TestBed.inject(BrewPrefillStore);
  });

  const newest = () => store.index().newest?.brew;

  it('is empty until the brews are read', async () => {
    expect(newest()).toBeUndefined();

    await brews.load([brew('a', 1)]);

    expect(newest()).toEqual(brew('a', 1));
  });

  it('reads the brews once per state and hands every form the same index', async () => {
    await brews.load([brew('a', 1)]);

    const index = store.index();
    expect(TestBed.inject(BrewPrefillStore).index()).toBe(index);
    expect(read).toHaveBeenCalledTimes(1);

    brews.change([brew('a', 1), brew('b', 2)]);
    brews.change([brew('a', 1), brew('c', 3)]);

    expect(newest()).toEqual(brew('c', 3));
    expect(store.index()).not.toBe(index);
    expect(read).toHaveBeenCalledTimes(2);
  });
});
