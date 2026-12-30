import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Brew } from '../../../classes/brew/brew';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIMillStorage } from '../../../services/uiMillStorage';
import { UIPreparationStorage } from '../../../services/uiPreparationStorage';
import { FakeStoreSource } from '../../core/__tests__/fake-store-source';
import { AppClock } from '../../core/app-clock';
import { SettingsStore } from '../../settings/settings.store';
import { BrewListStore } from '../brew-list.store';
import {
  BrewOverviewStore,
  buildBrewOverview,
  toLegacyBrew,
} from '../brew-overview.store';

function storedBrew(
  uuid: string,
  at: number,
  fields: { bean?: string; mill?: string; method_of_preparation?: string } = {},
) {
  return {
    bean: 'bean',
    mill: 'mill',
    method_of_preparation: 'prep',
    ...fields,
    config: { uuid, unix_timestamp: at },
  };
}

const uuids = (brews: readonly Readonly<Record<string, unknown>>[]) =>
  brews.map((brew) => (brew.config as { uuid: string }).uuid);

describe('buildBrewOverview', () => {
  it('counts all brews and finds the latest time', () => {
    const overview = buildBrewOverview(
      [storedBrew('a', 5), storedBrew('b', 9), storedBrew('c', 7)],
      (brew) => brew.config !== undefined,
    );

    expect(overview.count).toBe(3);
    expect(overview.lastBrewAt).toBe(9);
    expect(uuids(overview.recent)).toEqual(['b', 'c', 'a']);
  });

  it('has no last time without brews', () => {
    expect(buildBrewOverview([], () => true)).toEqual({
      count: 0,
      lastBrewAt: undefined,
      recent: [],
      week: 0,
      newestByMethod: new Map(),
    });
  });

  it('keeps the three newest, counts the week and finds the newest of each method', () => {
    const overview = buildBrewOverview(
      [
        storedBrew('a', 5),
        storedBrew('b', 12, { method_of_preparation: 'aero' }),
        storedBrew('c', 9),
        storedBrew('d', 20, { method_of_preparation: '' }),
        storedBrew('e', 10, { method_of_preparation: 'aero' }),
        storedBrew('f', 30),
      ],
      (brew) => (brew.config as { uuid: string }).uuid !== 'f',
      { from: 9, to: 20 },
    );

    expect(uuids(overview.recent)).toEqual(['d', 'b', 'e']);
    expect(overview.week).toBe(3);
    expect(
      [...overview.newestByMethod].map(([method, brew]) => [
        method,
        (brew.config as { uuid: string }).uuid,
      ]),
    ).toEqual([
      ['prep', 'f'],
      ['aero', 'b'],
    ]);
  });

  it('counts entries that are no objects but never shows them', () => {
    const overview = buildBrewOverview(
      [null, storedBrew('a', 5), 'damaged', 7],
      () => true,
    );

    expect(overview.count).toBe(4);
    expect(overview.lastBrewAt).toBe(5);
    expect(uuids(overview.recent)).toEqual(['a']);
  });

  it('gives time 0 when only damaged entries are stored', () => {
    expect(buildBrewOverview([null], () => true)).toEqual({
      count: 1,
      lastBrewAt: 0,
      recent: [],
      week: 0,
      newestByMethod: new Map(),
    });
  });

  it('builds 30,000 brews in the budget without brew instances', () => {
    const brews = Array.from({ length: 30000 }, (_v, i) =>
      storedBrew(String(i), 1_600_000_000 + ((i * 7919) % 30000) * 600, {
        bean: i % 4 === 0 ? 'archived' : 'bean',
      }),
    );
    const instances = spyOn(Brew.prototype, 'initializeByObject');

    const began = performance.now();
    const overview = buildBrewOverview(
      brews,
      (brew) => brew.bean !== 'archived',
    );
    const took = performance.now() - began;

    expect(overview.count).toBe(30000);
    expect(overview.recent.length).toBe(3);
    expect(overview.lastBrewAt).toBe(1_600_000_000 + 29999 * 600);
    expect(instances).not.toHaveBeenCalled();
    expect(took).toBeLessThan(100);
  });
});

describe('toLegacyBrew', () => {
  it('builds a brew from a deep copy of the stored brew', () => {
    const stored = storedBrew('a', 5);

    const brew = toLegacyBrew(stored);
    brew.config.unix_timestamp = 9;

    expect(brew).toBeInstanceOf(Brew);
    expect(brew.config.uuid).toBe('a');
    expect(brew.bean).toBe('bean');
    expect(stored.config.unix_timestamp).toBe(5);
    // What older brews lack is filled in as for legacy code.
    expect(brew.cupping.body).toBe(0);
  });
});

describe('BrewOverviewStore', () => {
  let brews: FakeStoreSource;
  let beans: FakeStoreSource;
  let mills: FakeStoreSource;
  let preparations: FakeStoreSource;
  let settings: WritableSignal<Partial<ISettings>>;
  // Thursday, 17 December 2026; the week began on Monday the 14th.
  const today = signal(new Date(2026, 11, 17).getTime());

  beforeEach(async () => {
    brews = new FakeStoreSource();
    beans = new FakeStoreSource();
    mills = new FakeStoreSource();
    preparations = new FakeStoreSource();
    settings = signal<Partial<ISettings>>({
      show_archived_brews_on_dashboard: true,
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: UIBrewStorage, useValue: brews },
        { provide: UIBeanStorage, useValue: beans },
        { provide: UIMillStorage, useValue: mills },
        { provide: UIPreparationStorage, useValue: preparations },
        { provide: SettingsStore, useValue: { settings } },
        { provide: AppClock, useValue: { today } },
      ],
    });
    await beans.load([
      { name: 'Open', config: { uuid: 'bean' }, finished: false },
      { name: 'Done', config: { uuid: 'oldBean' }, finished: true },
    ]);
    await mills.load([
      { name: 'Mill', config: { uuid: 'mill' } },
      { name: 'Old mill', config: { uuid: 'oldMill' }, finished: true },
    ]);
    await preparations.load([
      { name: 'V60', config: { uuid: 'prep' } },
      { name: 'Old', config: { uuid: 'oldPrep' }, finished: true },
    ]);
  });

  const stored = [
    storedBrew('current', 1),
    storedBrew('oldBean', 2, { bean: 'oldBean' }),
    storedBrew('oldMill', 3, { mill: 'oldMill' }),
    storedBrew('oldPrep', 4, { method_of_preparation: 'oldPrep' }),
    // Bean, grinder and method are gone, as after a damaged import.
    storedBrew('gone', 5, {
      bean: 'x',
      mill: 'y',
      method_of_preparation: 'z',
    }),
  ];

  it('is empty until the brews are read, then follows them', async () => {
    const store = TestBed.inject(BrewOverviewStore);
    expect(store.overview()).toEqual({
      count: 0,
      lastBrewAt: undefined,
      recent: [],
      week: 0,
      newestByMethod: new Map(),
    });

    await brews.load(stored);

    expect(store.overview().count).toBe(5);
    expect(store.overview().lastBrewAt).toBe(5);
    expect(uuids(store.overview().recent)).toEqual([
      'gone',
      'oldPrep',
      'oldMill',
    ]);

    brews.change([...stored, storedBrew('new', 9)]);

    expect(store.overview().count).toBe(6);
    expect(uuids(store.overview().recent)[0]).toBe('new');
  });

  it('leaves out brews with archived equipment when the setting says so', async () => {
    const store = TestBed.inject(BrewOverviewStore);
    await brews.load(stored);

    settings.set({ show_archived_brews_on_dashboard: false });

    expect(uuids(store.overview().recent)).toEqual(['gone', 'current']);
    expect(store.overview().count).toBe(5);

    beans.change([
      { name: 'Open', config: { uuid: 'bean' }, finished: true },
      { name: 'Done', config: { uuid: 'oldBean' }, finished: false },
    ]);

    expect(uuids(store.overview().recent)).toEqual(['gone', 'oldBean']);
  });

  it('leaves out a brew whose bean has a damaged archive mark, as the brew list does', async () => {
    const store = TestBed.inject(BrewOverviewStore);
    await brews.load([
      storedBrew('damaged', 1, { bean: 'damagedBean' }),
      storedBrew('current', 2),
    ]);
    beans.change([
      { name: 'Open', config: { uuid: 'bean' }, finished: false },
      { name: 'Damaged', config: { uuid: 'damagedBean' }, finished: 'yes' },
    ]);
    const list = TestBed.inject(BrewListStore);

    settings.set({ show_archived_brews_on_dashboard: false });

    expect(uuids(store.overview().recent)).toEqual(['current']);
    expect(list.segments().open.map((row) => row.uuid)).toEqual(['current']);
  });

  it('reads a bean stored twice by its first entry, as the brew list does', async () => {
    const store = TestBed.inject(BrewOverviewStore);
    await brews.load([storedBrew('twice', 1, { bean: 'twiceBean' })]);
    beans.change([
      { name: 'Open', config: { uuid: 'twiceBean' }, finished: false },
      { name: 'Done', config: { uuid: 'twiceBean' }, finished: true },
    ]);
    const list = TestBed.inject(BrewListStore);

    settings.set({ show_archived_brews_on_dashboard: false });

    expect(list.segments().open.map((row) => row.uuid)).toEqual(['twice']);
    expect(uuids(store.overview().recent)).toEqual(['twice']);
  });

  it('keeps a brew of an archived and an open bean, and leaves it out once both are archived', async () => {
    const store = TestBed.inject(BrewOverviewStore);
    const twoBeans = (uuid: string, at: number, first: string) => ({
      ...storedBrew(uuid, at, { bean: first }),
      grind_weight: 18,
      bean_parts: [
        { bean: first, grind_weight: 9 },
        { bean: first === 'bean' ? 'oldBean' : 'bean', grind_weight: 9 },
      ],
    });
    await brews.load([
      twoBeans('oldFirst', 1, 'oldBean'),
      twoBeans('openFirst', 2, 'bean'),
    ]);

    settings.set({ show_archived_brews_on_dashboard: false });

    expect(uuids(store.overview().recent)).toEqual(['openFirst', 'oldFirst']);

    beans.change([
      { name: 'Open', config: { uuid: 'bean' }, finished: true },
      { name: 'Done', config: { uuid: 'oldBean' }, finished: true },
    ]);

    expect(uuids(store.overview().recent)).toEqual([]);
  });

  it('counts the brews of the week from Monday on, anew in the next week', async () => {
    const store = TestBed.inject(BrewOverviewStore);
    const at = (day: number, hour = 12) =>
      new Date(2026, 11, day, hour).getTime() / 1000;
    await brews.load([
      storedBrew('sunday', at(13, 23)),
      storedBrew('monday', at(14, 0)),
      storedBrew('thursday', at(17)),
      storedBrew('next', at(21, 7)),
    ]);

    expect(store.overview().week).toBe(2);

    today.set(new Date(2026, 11, 21).getTime());

    expect(store.overview().week).toBe(1);
    today.set(new Date(2026, 11, 17).getTime());
  });

  it('reads the brews once per change', async () => {
    const store = TestBed.inject(BrewOverviewStore);
    await brews.load(stored);
    const read = spyOn(brews, 'getRawEntries').and.callThrough();

    brews.change([storedBrew('a', 1)]);
    store.overview();
    store.overview();

    expect(read).toHaveBeenCalledTimes(1);
  });

  it('keeps what it showed while the brews cannot be read', async () => {
    const store = TestBed.inject(BrewOverviewStore);
    await brews.load(stored);
    expect(store.overview().count).toBe(5);

    brews.reread('unreadable');

    expect(store.overview().count).toBe(5);
  });
});
