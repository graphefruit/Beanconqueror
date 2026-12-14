import { TestBed } from '@angular/core/testing';

import { Vessel } from '../../../classes/vessel/vessel';
import { IVessel } from '../../../interfaces/vessel/iVessel';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIVesselStorage } from '../../../services/uiVesselStorage';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { StoreHub } from '../../core/store-hub';
import { VesselCommands } from '../vessel-commands';
import { VesselStore } from '../vessel.store';

const NOW = Date.parse('2026-12-01T09:00:00.000Z');

function storedVessel(uuid: string, fields: Partial<IVessel> = {}): IVessel {
  const vessel = Object.assign(new Vessel(), fields);
  vessel.config.uuid = uuid;
  vessel.config.unix_timestamp = 1_700_000_000;
  vessel.config.rev = 3;
  return JSON.parse(JSON.stringify(vessel)) as IVessel;
}

interface StoredBrew {
  config: { uuid: string };
  vessel: string;
  brew_beverage_quantity?: number;
}

describe('VesselCommands', () => {
  let db: MemoryDatabase;
  let commands: VesselCommands;

  const stored = () => db.values.get('VESSEL') as IVessel[];
  const storedOne = (uuid: string) =>
    stored().find((vessel) => vessel.config.uuid === uuid);
  const brews = () =>
    (db.values.get('BREWS') as StoredBrew[]).map((brew) => [
      brew.config.uuid,
      brew.vessel,
    ]);

  beforeEach(async () => {
    spyOn(Date, 'now').and.returnValue(NOW);
    db = new MemoryDatabase();
    TestBed.configureTestingModule({ providers: db.providers() });
    db.values.set('VESSEL', [
      storedVessel('kept', { name: 'Carafe', weight: 238, sort_index: 0 }),
      storedVessel('typo', { name: 'Crafe', weight: 238, sort_index: 1 }),
      storedVessel('cup', { name: 'Cup', weight: 120, sort_index: 5 }),
      storedVessel('old', { name: 'Old', finished: true, sort_index: 2 }),
    ]);
    db.values.set('BREWS', [
      { config: { uuid: 'b1', unix_timestamp: 1 }, vessel: 'kept' },
      {
        config: { uuid: 'b2', unix_timestamp: 2 },
        vessel: 'typo',
        brew_beverage_quantity: 300,
      },
      { config: { uuid: 'b3', unix_timestamp: 3 }, vessel: 'old' },
      { config: { uuid: 'b4', unix_timestamp: 4 }, vessel: '' },
    ]);
    await TestBed.inject(UIBrewStorage).initializeStorage();
    await TestBed.inject(UIVesselStorage).initializeStorage();
    commands = TestBed.inject(VesselCommands);
    await Promise.resolve();
    expect(TestBed.inject(VesselStore).entries().length).toBe(4);
  });

  it('adds a vessel after all others in the own order', async () => {
    const uuid = await commands.add({ name: 'Mug', weight: 310.5 });

    const added = storedOne(uuid ?? '');
    expect([
      added.name,
      added.weight,
      added.finished,
      added.sort_index,
    ]).toEqual(['Mug', 310.5, false, 6]);
  });

  it('changes name and weight only, which every brew shows through the uuid', async () => {
    const writes = db.writes('BREWS');

    expect(
      await commands.edit('kept', { name: 'Hario', weight: 240 }),
    ).toBeTrue();

    expect([storedOne('kept').name, storedOne('kept').weight]).toEqual([
      'Hario',
      240,
    ]);
    expect(storedOne('kept').sort_index).toBe(0);
    // The brews are not written: they point at the vessel.
    expect(db.writes('BREWS')).toBe(writes);
  });

  it('archives and restores', async () => {
    expect(await commands.archive('cup')).toBeTrue();
    expect(storedOne('cup').finished).toBeTrue();
    expect(await commands.unarchive('cup')).toBeTrue();
    expect(storedOne('cup').finished).toBeFalse();
  });

  it('saves the new places in one write, and nothing without a change', async () => {
    const writes = db.writes('VESSEL');

    expect(
      await commands.reorder(
        new Map([
          ['cup', 0],
          ['kept', 1],
        ]),
      ),
    ).toBeTrue();
    expect(await commands.reorder(new Map())).toBeTrue();

    expect(db.writes('VESSEL')).toBe(writes + 1);
    expect(stored().map((vessel) => vessel.sort_index)).toEqual([1, 1, 0, 2]);
  });

  describe('merge', () => {
    it('moves the imported brews when it is asked to during an import', async () => {
      let finish!: () => void;
      const imported = TestBed.inject(StoreHub).reload(async () => {
        db.values.set('BREWS', [
          { config: { uuid: 'b1', unix_timestamp: 1 }, vessel: 'typo' },
          { config: { uuid: 'b5', unix_timestamp: 5 }, vessel: 'typo' },
        ]);
        await new Promise<void>((resolve) => (finish = resolve));
        await TestBed.inject(UIBrewStorage).reinitializeStorage();
        await TestBed.inject(UIVesselStorage).reinitializeStorage();
      });

      const merged = commands.merge('kept', ['typo']);
      await new Promise((resolve) => setTimeout(resolve));
      finish();
      await imported;

      expect(await merged).toBe('merged');
      expect(brews()).toEqual([
        ['b1', 'kept'],
        ['b5', 'kept'],
      ]);
    });

    it('points the brews at the kept vessel in one save, then archives the others', async () => {
      const writes = db.writes('BREWS');

      expect(await commands.merge('kept', ['typo', 'old'])).toBe('merged');

      expect(db.writes('BREWS')).toBe(writes + 1);
      expect(brews()).toEqual([
        ['b1', 'kept'],
        ['b2', 'kept'],
        ['b3', 'kept'],
        ['b4', ''],
      ]);
      // The beverage quantity never changes.
      expect(
        (db.values.get('BREWS') as StoredBrew[])[1].brew_beverage_quantity,
      ).toBe(300);
      expect([storedOne('typo').finished, storedOne('old').finished]).toEqual([
        true,
        true,
      ]);
      expect(storedOne('kept').finished).toBeFalse();
    });

    it('changes nothing for an archived or unknown target, or without others', async () => {
      expect(await commands.merge('old', ['typo'])).toBe('unchanged');
      expect(await commands.merge('nope', ['typo'])).toBe('unchanged');
      expect(await commands.merge('kept', ['kept'])).toBe('unchanged');
      expect(await commands.merge('kept', ['nope'])).toBe('unchanged');
      expect(brews()[1]).toEqual(['b2', 'typo']);
    });

    it('archives nothing when the brews cannot be saved', async () => {
      db.failingWrites.add('BREWS');

      expect(await commands.merge('kept', ['typo'])).toBe('unchanged');

      db.failingWrites.delete('BREWS');
      expect(brews()[1]).toEqual(['b2', 'typo']);
      expect(storedOne('typo').finished).toBeFalse();
    });

    it('says the brews moved when only archiving failed', async () => {
      db.failingWrites.add('VESSEL');

      expect(await commands.merge('kept', ['typo'])).toBe('moved');

      db.failingWrites.delete('VESSEL');
      expect(brews()[1]).toEqual(['b2', 'kept']);
    });
  });
});
