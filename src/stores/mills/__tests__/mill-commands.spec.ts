import { TestBed } from '@angular/core/testing';

import { Mill } from '../../../classes/mill/mill';
import { IGrindScale, IMill } from '../../../interfaces/mill/iMill';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIMillStorage } from '../../../services/uiMillStorage';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { MillCommands } from '../mill-commands';
import { MillStore } from '../mill.store';

const NOW = Date.parse('2026-04-01T09:00:00.000Z');
const CLICKS: IGrindScale = {
  kind: 'clicks',
  step: 1,
  min: 0,
  max: 40,
  rc: false,
};
const RED_CLIX: IGrindScale = {
  kind: 'clicks',
  step: 1,
  min: 0,
  max: 80,
  rc: true,
};

function storedMill(uuid: string, fields: Partial<IMill> = {}): IMill {
  const mill = new Mill();
  Object.assign(mill, fields);
  mill.config.uuid = uuid;
  mill.config.unix_timestamp = 1_700_000_000;
  mill.config.created_at = 1_700_000_000_000;
  mill.config.rev = 3;
  return JSON.parse(JSON.stringify(mill)) as IMill;
}

describe('MillCommands', () => {
  let db: MemoryDatabase;
  let storage: UIMillStorage;
  let commands: MillCommands;

  const stored = () => db.values.get('MILL') as IMill[];
  const storedOne = (uuid: string) =>
    stored().find((mill) => mill.config.uuid === uuid);

  beforeEach(async () => {
    spyOn(Date, 'now').and.returnValue(NOW);
    db = new MemoryDatabase();
    TestBed.configureTestingModule({ providers: db.providers() });
    db.values.set('MILL', [
      storedMill('a', { name: 'Hand', note: 'old', attachments: ['a.jpg'] }),
      storedMill('b', { name: 'Electric', finished: true }),
      storedMill('c'),
      storedMill('d'),
    ]);
    // Grinder "a" has a brew, "c" has none.
    db.values.set('BREWS', [
      { config: { uuid: 'brew', unix_timestamp: 1_700_000_100 }, mill: 'a' },
    ]);
    await TestBed.inject(UIBrewStorage).initializeStorage();
    storage = TestBed.inject(UIMillStorage);
    await storage.initializeStorage();
    commands = TestBed.inject(MillCommands);
    // The store has read the collection.
    await Promise.resolve();
    expect(TestBed.inject(MillStore).entries().length).toBe(4);
  });

  it('adds a grinder with a uuid and time of its own, with one save', async () => {
    const mill = new Mill();
    mill.name = 'New';
    mill.has_timer = false;
    const writes = db.writes('MILL');

    expect(await commands.add(mill)).toBeTrue();

    expect(db.writes('MILL')).toBe(writes + 1);
    const added = stored()[4];
    expect(added.name).toBe('New');
    expect(added.has_timer).toBeFalse();
    expect(added.config.uuid).toMatch(/.+/);
    expect(added.config.uuid).not.toBe(mill.config.uuid);
    expect(mill.config.uuid).toBe('');
  });

  it('stores the fields of the form and counts the change up', async () => {
    const form = new Mill();
    form.initializeByObject(JSON.parse(JSON.stringify(storedOne('a'))));
    form.name = 'Hand v2';
    form.note = 'new burrs';
    form.attachments = [];
    form.config.created_at = 1;

    expect(await commands.edit(form)).toBeTrue();

    const mill = storedOne('a');
    expect([mill.name, mill.note, mill.attachments]).toEqual([
      'Hand v2',
      'new burrs',
      [],
    ]);
    expect(mill.config.rev).toBe(4);
    expect(mill.config.updated_at).toBe(NOW);
    expect(mill.config.created_at).toBe(1_700_000_000_000);
    expect(storedOne('b').name).toBe('Electric');
  });

  it('archives a grinder and keeps the rest', async () => {
    expect(await commands.archive('a')).toBeTrue();

    expect(storedOne('a').finished).toBeTrue();
    expect(storedOne('a').note).toBe('old');
  });

  it('stores nothing for a grinder that is not stored', async () => {
    const writes = db.writes('MILL');
    const form = new Mill();
    form.config.uuid = 'x';

    expect(await commands.archive('x')).toBeFalse();
    expect(await commands.edit(form)).toBeFalse();

    expect(db.writes('MILL')).toBe(writes);
  });

  it('leaves the grinders as they were when they could not be saved', async () => {
    db.failingWrites.add('MILL');
    const form = new Mill();
    form.initializeByObject(JSON.parse(JSON.stringify(storedOne('a'))));
    form.name = 'Lost';

    expect(await commands.archive('a')).toBeFalse();
    expect(await commands.edit(form)).toBeFalse();
    expect(await commands.add(new Mill())).toBeFalse();

    expect(storage.getByUUID('a').finished).toBeFalse();
    expect(storage.getByUUID('a').name).toBe('Hand');
    expect(storage.getAllEntries().length).toBe(4);
    expect(stored().length).toBe(4);
  });

  function formOf(uuid: string, fields: Partial<IMill> = {}): Mill {
    const form = new Mill();
    form.initializeByObject(JSON.parse(JSON.stringify(storedOne(uuid))));
    Object.assign(form, fields);
    return form;
  }

  it('stores another scale of a grinder as the form has it', async () => {
    await commands.edit(formOf('a', { grind_scale: CLICKS }));

    expect(
      await commands.edit(formOf('a', { grind_scale: RED_CLIX })),
    ).toBeTrue();

    expect(storedOne('a').grind_scale).toEqual(RED_CLIX);
  });

  it('restores an archived grinder', async () => {
    expect(await commands.unarchive('b')).toBeTrue();

    expect(storedOne('b').finished).toBeFalse();
  });

  describe('burrs', () => {
    const names = { name: 'SSP', baseName: 'Original' };
    const burrIds = (uuid: string) =>
      (storedOne(uuid).burrs ?? []).map((burr) => burr.config.uuid);

    it('adds burrs to a grinder with brews next to its base burrs', async () => {
      await commands.edit(formOf('a', { grind_scale: CLICKS }));

      const uuid = await commands.addBurr('a', names);

      expect(uuid).toMatch(/.+/);
      expect(burrIds('a')).toEqual(['a', uuid]);
      const [base, added] = storedOne('a').burrs;
      expect(base.name).toBe('Original');
      expect(base.config.unix_timestamp).toBe(1_700_000_000);
      expect(added.name).toBe('SSP');
      expect(added.grind_scale).toEqual(CLICKS);
      expect(added.config.unix_timestamp).toBe(NOW / 1000);
    });

    it('makes the first burrs of a grinder without brews its base burrs', async () => {
      expect(await commands.addBurr('c', names)).toBe('c');

      expect(burrIds('c')).toEqual(['c']);
      expect(storedOne('c').burrs[0].name).toBe('SSP');
    });

    it('archives, restores and installs burrs, never removes them', async () => {
      const uuid = await commands.addBurr('a', names);

      expect(await commands.archiveBurr('a', uuid, true)).toBeTrue();
      expect(storedOne('a').burrs[1].archived).toBeTrue();
      expect(await commands.archiveBurr('a', uuid, false)).toBeTrue();
      expect(storedOne('a').burrs[1].archived).toBeFalse();
      expect(await commands.installBurr('a', 'a')).toBeTrue();
      expect(storedOne('a').burrs[0].installed_at).toBe(NOW / 1000);
      expect(await commands.archiveBurr('a', 'gone', true)).toBeFalse();

      await commands.edit(formOf('a', { burrs: [] }));
      expect(burrIds('a')).toEqual(['a', uuid]);
    });

    it('keeps the old scale for old brews when the grinder was rebuilt', async () => {
      await commands.edit(formOf('a', { grind_scale: CLICKS }));

      const uuid = await commands.rebuild('a', undefined, RED_CLIX, {
        name: 'Red Clix',
        baseName: 'Original',
      });

      const mill = storedOne('a');
      expect(mill.grind_scale).toEqual(CLICKS);
      expect(mill.burrs.map((burr) => burr.grind_scale)).toEqual([
        CLICKS,
        RED_CLIX,
      ]);
      expect(mill.burrs[1].config.uuid).toBe(uuid);
    });

    it('corrects the scale for all brews when it was wrong', async () => {
      await commands.edit(formOf('a', { grind_scale: CLICKS }));
      expect(await commands.correctScale('a', undefined, RED_CLIX)).toBeTrue();
      expect(storedOne('a').grind_scale).toEqual(RED_CLIX);

      const uuid = await commands.addBurr('a', names);
      expect(await commands.correctScale('a', uuid, CLICKS)).toBeTrue();
      expect(storedOne('a').burrs[1].grind_scale).toEqual(CLICKS);
      expect(storedOne('a').burrs[0].grind_scale).toEqual(RED_CLIX);
    });

    it('stores nothing for a grinder that is not stored', async () => {
      const writes = db.writes('MILL');

      expect(await commands.addBurr('x', names)).toBeUndefined();
      expect(await commands.installBurr('x', 'x')).toBeFalse();
      expect(
        await commands.rebuild('x', undefined, CLICKS, {
          name: 'n',
          baseName: 'b',
        }),
      ).toBeUndefined();

      expect(db.writes('MILL')).toBe(writes);
    });
  });

  describe('merging and splitting', () => {
    interface StoredBrew {
      config: { uuid: string };
      mill: string;
      mill_burr?: string;
    }
    const names = { name: 'Red Clix', baseName: 'Original' };
    const burrIds = (uuid: string) =>
      storedOne(uuid).burrs.map((burr) => burr.config.uuid);
    const brews = () => db.values.get('BREWS') as StoredBrew[];
    const placed = () =>
      brews()
        .map((brew) => [brew.config.uuid, brew.mill, brew.mill_burr ?? ''])
        .sort();

    beforeEach(async () => {
      db.values.set('BREWS', [
        { config: { uuid: 'b1', unix_timestamp: 1_700_000_100 }, mill: 'a' },
        { config: { uuid: 'b2', unix_timestamp: 1_700_000_200 }, mill: 'c' },
        { config: { uuid: 'b3', unix_timestamp: 1_700_000_300 }, mill: 'c' },
        { config: { uuid: 'b4', unix_timestamp: 1_700_000_400 }, mill: 'd' },
      ]);
      await TestBed.inject(UIBrewStorage).initializeStorage();
    });

    it('moves the brews in one save, sets their burrs and archives the source', async () => {
      const writes = db.writes('BREWS');

      expect(
        await commands.merge('a', [{ uuid: 'c', name: 'SSP' }], 'Original'),
      ).toBe('merged');

      expect(db.writes('BREWS')).toBe(writes + 1);
      expect(brews().length).toBe(4);
      expect(placed()).toEqual([
        ['b1', 'a', ''],
        ['b2', 'a', 'c'],
        ['b3', 'a', 'c'],
        ['b4', 'd', ''],
      ]);
      expect(burrIds('a')).toEqual(['a', 'c']);
      expect(storedOne('c').finished).toBeTrue();
      // Never deleted.
      expect(db.uuids('MILL')).toContain('c');
    });

    it('splits the burrs back: every brew where it was before', async () => {
      await commands.merge('a', [{ uuid: 'c', name: 'SSP' }], 'Original');

      expect(await commands.split('a', 'c')).toBe(storedOne('c').name);

      expect(placed()).toEqual([
        ['b1', 'a', ''],
        ['b2', 'c', ''],
        ['b3', 'c', ''],
        ['b4', 'd', ''],
      ]);
      expect(storedOne('c').finished).toBeFalse();
      expect(storedOne('a').burrs.map((burr) => burr.archived)).toEqual([
        false,
        true,
      ]);
    });

    it('makes a new grinder for burrs that came from none', async () => {
      const uuid = await commands.addBurr('a', names);
      db.values.set('BREWS', [
        {
          config: { uuid: 'b1', unix_timestamp: 1_700_000_100 },
          mill: 'a',
          mill_burr: uuid,
        },
      ]);
      await TestBed.inject(UIBrewStorage).initializeStorage();

      expect(await commands.split('a', uuid)).toBe('Red Clix');

      expect(storedOne(uuid).name).toBe('Red Clix');
      expect(placed()).toEqual([['b1', uuid, '']]);
    });

    it('takes the burrs back when the brews cannot be saved', async () => {
      const before = JSON.stringify(storedOne('a'));
      db.failingWrites.add('BREWS');

      expect(
        await commands.merge('a', [{ uuid: 'c', name: 'SSP' }], 'Original'),
      ).toBe('unchanged');

      db.failingWrites.delete('BREWS');
      expect(JSON.stringify(storedOne('a').burrs)).toBe(
        JSON.stringify(JSON.parse(before).burrs),
      );
      expect(storedOne('c').finished).toBeFalse();
      expect(placed()).toEqual([
        ['b1', 'a', ''],
        ['b2', 'c', ''],
        ['b3', 'c', ''],
        ['b4', 'd', ''],
      ]);
    });

    /** Grinders can no longer be stored once the brews are saved. */
    function failMillsAfterBrews(): void {
      const storage = TestBed.inject(UIBrewStorage);
      const apply = storage.applyChanges.bind(storage);
      spyOn(storage, 'applyChanges').and.callFake(async (...args) => {
        const result = await apply(...args);
        db.failingWrites.add('MILL');
        return result;
      });
    }

    it('says when only archiving the source failed: the brews are moved', async () => {
      failMillsAfterBrews();

      expect(
        await commands.merge('a', [{ uuid: 'c', name: 'SSP' }], 'Original'),
      ).toBe('moved');

      expect(placed()).toEqual([
        ['b1', 'a', ''],
        ['b2', 'a', 'c'],
        ['b3', 'a', 'c'],
        ['b4', 'd', ''],
      ]);
      expect(storedOne('c').finished).toBeFalse();
    });

    it('does not report a split done when the burrs stay current', async () => {
      await commands.merge('a', [{ uuid: 'c', name: 'SSP' }], 'Original');
      failMillsAfterBrews();

      expect(await commands.split('a', 'c')).toBeUndefined();

      expect(placed()).toContain(['b2', 'c', '']);
    });

    it('merges nothing into an archived grinder or into itself', async () => {
      const writes = db.writes('MILL');

      expect(await commands.merge('b', [{ uuid: 'c', name: 'x' }], 'O')).toBe(
        'unchanged',
      );
      expect(await commands.merge('a', [{ uuid: 'a', name: 'x' }], 'O')).toBe(
        'unchanged',
      );
      expect(await commands.merge('a', [], 'O')).toBe('unchanged');
      expect(await commands.split('a', 'a')).toBeUndefined();

      expect(db.writes('MILL')).toBe(writes);
    });
  });
});
