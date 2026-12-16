import { TestBed } from '@angular/core/testing';

import { StorageClass } from '../../../classes/storageClass';
import { UILog } from '../../../services/uiLog';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { StoreHub } from '../../core/store-hub';
import { newOwnProfile, SanremoOwnProfile } from '../own-profile-rules';
import { SanremoProfileCommands } from '../sanremo-profile-commands';
import { SanremoProfileStorage } from '../sanremo-profile-storage';
import { SanremoProfileStore } from '../sanremo-profile.store';
import { SanremoSlotRecord } from '../slot-journal-rules';
import { sanremoTestProfile } from './sanremo-test-profiles';

const KEY = 'SANREMO_PROFILES';

const RECIPE = {
  name: 'Blooming 18 g',
  author: '',
  notes: '',
  doseGrams: null,
  brewTempC: null,
  profile: sanremoTestProfile(),
};

function stored(uuid: string, name = 'Blooming 18 g'): SanremoOwnProfile {
  return {
    ...newOwnProfile({ ...RECIPE, name }, []),
    config: { uuid, unix_timestamp: 1 },
  };
}

function slot(
  uuid: string,
  values: Partial<SanremoSlotRecord> = {},
): SanremoSlotRecord {
  return {
    config: { uuid, unix_timestamp: 1 },
    kind: 'slot',
    machine: 'you',
    slot: 0,
    state: 'sent',
    profile: 'a',
    name: 'Blooming 18 g',
    data: 'AAA',
    at: 1,
    ...values,
  };
}

describe('SanremoProfileCommands', () => {
  let db: MemoryDatabase;
  let commands: SanremoProfileCommands;
  let store: SanremoProfileStore;

  const entries = () => db.values.get(KEY) as Record<string, unknown>[];

  beforeEach(() => {
    db = new MemoryDatabase();
    (
      StorageClass as unknown as { refusedWriteReported: boolean }
    ).refusedWriteReported = false;
    TestBed.configureTestingModule({ providers: [...db.providers()] });
  });

  /** The store reads its collection with its first use. */
  async function start(values: unknown[] = [stored('a')]): Promise<void> {
    db.values.set(KEY, values);
    store = TestBed.inject(SanremoProfileStore);
    commands = TestBed.inject(SanremoProfileCommands);
    await TestBed.inject(SanremoProfileStorage).storageReady();
    TestBed.tick();
  }

  it('reads profiles and slot records apart and leaves unknown entries stored', async () => {
    await start([
      stored('a'),
      slot('s'),
      { config: { uuid: 'x' }, kind: 'later' },
    ]);

    expect(store.profiles().map((p) => p.config.uuid)).toEqual(['a']);
    expect(store.slots().map((s) => s.config.uuid)).toEqual(['s']);
    expect(entries().length).toBe(3);
  });

  it('adds a recipe under a free name, never over an existing profile', async () => {
    await start();

    const uuid = await commands.addRecipe(RECIPE, { ceilingLoweredFrom: 100 });

    expect(uuid).toBeTruthy();
    expect(entries().map((e) => e.name)).toEqual([
      'Blooming 18 g',
      'Blooming 18 g (2)',
    ]);
    expect(entries()[1].ceilingLoweredFrom).toBe(100);
  });

  it('copies a shipped profile with its origin and its lowered ceiling', async () => {
    await start([]);

    await commands.copyShipped({
      id: 'preset-2',
      name: "Damian's LRv3",
      group: 'meticulous',
      tag: null,
      info: null,
      tempC: 90,
      profile: sanremoTestProfile(),
      ceilingLowered: true,
      originalCeiling: 100,
    });

    expect(entries()[0]).toEqual(
      jasmine.objectContaining({
        name: "Damian's LRv3",
        origin: 'preset-2',
        ceilingLoweredFrom: 100,
        brewTempC: 90,
      }),
    );
  });

  it('duplicates a profile under a free name', async () => {
    await start();

    await commands.duplicate('a');

    expect(entries().map((e) => e.name)).toEqual([
      'Blooming 18 g',
      'Blooming 18 g (2)',
    ]);
  });

  it('duplicates a profile with the mark of its lowered ceiling', async () => {
    await start([{ ...stored('a'), ceilingLoweredFrom: 120 }]);

    await commands.duplicate('a');

    expect(entries().map((e) => e.ceilingLoweredFrom)).toEqual([120, 120]);
  });

  it('saves a changed recipe with one write', async () => {
    await start();
    db.set.calls.reset();

    const saved = await commands.saveRecipe('a', { ...RECIPE, name: 'Turbo' });

    expect(saved).toBeTrue();
    expect(db.set).toHaveBeenCalledTimes(1);
    expect(entries()[0].name).toBe('Turbo');
  });

  it('removes a profile and brings it back with its uuid', async () => {
    await start([stored('a'), stored('b', 'Lever')]);

    const removed = await commands.remove('a');
    expect(entries().map((e) => (e.config as { uuid: string }).uuid)).toEqual([
      'b',
    ]);

    expect(await commands.restore(removed)).toBeTrue();
    expect(
      entries()
        .map((e) => (e.config as { uuid: string }).uuid)
        .sort(),
    ).toEqual(['a', 'b']);
  });

  it('records a slot the machine reports during an import into the imported records', async () => {
    await start([stored('a'), slot('old', { slot: 3 })]);
    let finish!: () => void;
    const imported = TestBed.inject(StoreHub).reload(async () => {
      db.values.set(KEY, [
        stored('imported'),
        slot('newer', { slot: 3, at: 2 }),
        slot('older', { slot: 3, at: 1 }),
      ]);
      await new Promise<void>((resolve) => (finish = resolve));
      await TestBed.inject(SanremoProfileStorage).reinitializeStorage();
    });

    const recorded = commands.recordSlot(
      'you',
      3,
      { id: 'imported', name: 'Blooming 18 g', data: 'NEW' },
      'sent',
      500,
    );
    await new Promise((resolve) => setTimeout(resolve));
    finish();
    await imported;

    expect(await recorded).toBeTrue();
    expect(entries().map((e) => (e.config as { uuid: string }).uuid)).toEqual([
      'imported',
      'newer',
    ]);
    expect(entries()[1]).toEqual(
      jasmine.objectContaining({ kind: 'slot', slot: 3, data: 'NEW', at: 500 }),
    );
  });

  it('records a slot in place of its record and drops older duplicates, with one save', async () => {
    await start([
      stored('a'),
      slot('old', { at: 1 }),
      slot('older', { at: 0 }),
      slot('other slot', { slot: 5 }),
    ]);
    db.set.calls.reset();

    const saved = await commands.recordSlot(
      'you',
      0,
      { id: 'a', name: 'Blooming 18 g', data: 'NEW' },
      'unknown',
      500,
    );

    expect(saved).toBeTrue();
    expect(db.set).toHaveBeenCalledTimes(1);
    const slots = entries().filter((e) => e.kind === 'slot');
    expect(slots.map((e) => (e.config as { uuid: string }).uuid)).toEqual([
      'old',
      'other slot',
    ]);
    expect(slots[0]).toEqual(
      jasmine.objectContaining({ state: 'unknown', data: 'NEW', at: 500 }),
    );

    await commands.recordSlot(
      'you',
      3,
      { id: 'a', name: 'x', data: 'y' },
      'sent',
      600,
    );
    expect(entries().filter((e) => e.kind === 'slot').length).toBe(3);
  });

  it('writes nothing over a collection it could not read', async () => {
    db.unreadable.add(KEY);
    db.values.set(KEY, [stored('a')]);
    store = TestBed.inject(SanremoProfileStore);
    commands = TestBed.inject(SanremoProfileCommands);
    await TestBed.inject(SanremoProfileStorage)
      .storageReady()
      .catch(() => undefined);
    const logError = (
      TestBed.inject(UILog) as unknown as { error: jasmine.Spy }
    ).error;

    expect(await commands.addRecipe(RECIPE)).toBeUndefined();
    expect(entries()).toEqual([stored('a')] as unknown as Record<
      string,
      unknown
    >[]);
    expect(logError).toHaveBeenCalled();
  });
});
