import { TestBed } from '@angular/core/testing';

import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { FakeStoreSource } from '../../core/__tests__/fake-store-source';
import { BrewTextsStore } from '../brew-texts.store';

const brew = (at: number, texts: object) => ({
  config: { uuid: `at ${at}`, unix_timestamp: at },
  ...texts,
});

describe('BrewTextsStore', () => {
  let brews: FakeStoreSource;
  let store: BrewTextsStore;
  let read: jasmine.Spy;

  beforeEach(() => {
    brews = new FakeStoreSource();
    read = spyOn(brews, 'getRawEntries').and.callThrough();
    TestBed.configureTestingModule({
      providers: [{ provide: UIBrewStorage, useValue: brews }],
    });
    store = TestBed.inject(BrewTextsStore);
  });

  it('has the texts of the brews, that of the newest first', async () => {
    await brews.load([
      brew(1, { pressure_profile: 'Lever', coffee_type: 'Lungo' }),
      brew(3, { pressure_profile: 'Turbo' }),
      brew(2, { pressure_profile: 'Lever' }),
    ]);

    expect(store.texts.pressure_profile()).toEqual(['Turbo', 'Lever']);
    expect(store.texts.coffee_type()).toEqual(['Lungo']);
  });

  it('walks through the brews only once somebody asks, and once per state of them', async () => {
    await brews.load([brew(1, { pressure_profile: 'Lever' })]);
    expect(read).not.toHaveBeenCalled();

    store.texts.pressure_profile();
    store.texts.pressure_profile();
    expect(read).toHaveBeenCalledTimes(1);

    brews.change([brew(2, { pressure_profile: 'Turbo' })]);
    expect(store.texts.pressure_profile()).toEqual(['Turbo']);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('passes over an entry that is none, and a text that was stored as something else', async () => {
    await brews.load([
      null,
      'brew',
      brew(1, { pressure_profile: null, coffee_type: 7 }),
      brew(2, { pressure_profile: 'Lever' }),
    ]);

    expect(store.texts.pressure_profile()).toEqual(['Lever']);
    expect(store.texts.coffee_type()).toEqual([]);
  });
});
