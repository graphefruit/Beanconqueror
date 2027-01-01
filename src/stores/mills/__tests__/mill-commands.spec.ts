import { TestBed } from '@angular/core/testing';

import { TranslateService } from '@ngx-translate/core';

import { GrinderType } from '../../../classes/devices/types';
import { Mill } from '../../../classes/mill/mill';
import { IConnectedMillDevice } from '../../../interfaces/mill/iConnectedMillDevice';
import { IGrindScale, IMill } from '../../../interfaces/mill/iMill';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIExportImportHelper } from '../../../services/uiExportImportHelper';
import { UIMillStorage } from '../../../services/uiMillStorage';
import { UIToast } from '../../../services/uiToast';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { StoreHub } from '../../core/store-hub';
import { ChangeBackup } from '../../settings/change-backup';
import { SettingsCommands } from '../../settings/settings-commands';
import { installedBurr } from '../burr-rules';
import { MillActionRunner } from '../mill-action-runner';
import { MillCommands } from '../mill-commands';
import { millDraft, savedMill } from '../mill-form-rules';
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
  /** Whether the user taps "Undo". */
  let undo: boolean;

  const stored = () => db.entries<IMill>('MILL');
  const storedOne = (uuid: string) =>
    stored().find((mill) => mill.config.uuid === uuid);

  beforeEach(async () => {
    spyOn(Date, 'now').and.returnValue(NOW);
    db = new MemoryDatabase();
    undo = false;
    const answers = {
      showUndoToast: () => Promise.resolve(undo),
      announceUndone: () => undefined,
      showConfirm: () => Promise.resolve('YES'),
      trackEvent: () => undefined,
      resetFilters: () => Promise.resolve(true),
    };
    TestBed.configureTestingModule({
      providers: [
        ...db.providers(),
        ...[UIToast, UIAlert, UIAnalytics, SettingsCommands].map((service) => ({
          provide: service,
          useValue: answers,
        })),
        { provide: TranslateService, useValue: {} },
        { provide: ChangeBackup, useValue: {} },
        {
          provide: UIExportImportHelper,
          useValue: { restoreAtStartFailed: () => false },
        },
      ],
    });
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

    const uuid = await commands.add(mill);

    expect(db.writes('MILL')).toBe(writes + 1);
    const added = stored()[4];
    expect(uuid).toBe(added.config.uuid);
    expect(added.name).toBe('New');
    expect(added.has_timer).toBeFalse();
    expect(added.config.uuid).toMatch(/.+/);
    expect(added.config.uuid).not.toBe(mill.config.uuid);
    expect(mill.config.uuid).toBe('');
  });

  it('makes a stored grinder from the plain fields of the form', async () => {
    expect(
      await commands.add({
        name: 'Plain',
        note: '',
        has_adjustable_speed: false,
        has_timer: true,
        attachments: ['p.jpg'],
      }),
    ).toBeDefined();

    const added = stored()[4];
    expect([added.name, added.has_timer, added.attachments]).toEqual([
      'Plain',
      true,
      ['p.jpg'],
    ]);
    expect(added.finished).toBeFalse();
    expect(added.config.uuid).toMatch(/.+/);
    expect(added.config.unix_timestamp).toBeGreaterThan(0);
  });

  it('stores the fields of the form and counts the change up', async () => {
    const form = new Mill();
    form.initializeByObject(JSON.parse(JSON.stringify(storedOne('a'))));
    form.name = 'Hand v2';
    form.note = 'new burrs';
    form.attachments = [];
    form.config.created_at = 1;

    expect(await commands.edit('a', form)).toBeTrue();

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

    expect(await commands.archive('x')).toBeFalse();
    expect(await commands.edit('x', { name: 'Lost' })).toBeFalse();

    expect(db.writes('MILL')).toBe(writes);
  });

  it('leaves the grinders as they were when they could not be saved', async () => {
    db.failingWrites.add('MILL');

    expect(await commands.archive('a')).toBeFalse();
    expect(await commands.edit('a', { name: 'Lost' })).toBeFalse();
    expect(await commands.add(new Mill())).toBeUndefined();

    expect(storage.getByUUID('a').finished).toBeFalse();
    expect(storage.getByUUID('a').name).toBe('Hand');
    expect(storage.getAllEntries().length).toBe(4);
    expect(stored().length).toBe(4);
  });

  it('stores another scale of a grinder as the form has it', async () => {
    await commands.edit('a', { grind_scale: CLICKS });

    expect(await commands.edit('a', { grind_scale: RED_CLIX })).toBeTrue();

    expect(storedOne('a').grind_scale).toEqual(RED_CLIX);
  });

  it('restores an archived grinder', async () => {
    expect(await commands.unarchive('b')).toBeTrue();

    expect(storedOne('b').finished).toBeFalse();
  });

  it('keeps stored burrs a form left out', async () => {
    const burrs = [
      {
        config: { uuid: 'a', unix_timestamp: 1 },
        name: 'Original',
        archived: false,
      },
      {
        config: { uuid: 'ssp', unix_timestamp: 2 },
        name: 'SSP',
        archived: false,
      },
    ];
    await commands.edit('a', { burrs });

    await commands.edit('a', { burrs: [] });

    expect(storedOne('a').burrs.map((burr) => burr.config.uuid)).toEqual([
      'a',
      'ssp',
    ]);
  });

  describe('the Bluetooth device of a grinder', () => {
    const FOUND = {
      type: GrinderType.BOOKOO_MOTTO,
      bluetoothId: 'invented-id-1',
      bluetoothName: 'invented grinder 1',
    };
    const NEW: IConnectedMillDevice = {
      ...FOUND,
      label: '',
      stayConnected: true,
    };
    const deviceOf = (uuid: string) => storedOne(uuid).connectedMillDevice;
    const owners = () =>
      stored()
        .filter((mill) => 'connectedMillDevice' in mill)
        .map((mill) => mill.config.uuid);

    it('is stored at the grinder, connected in the background at first', async () => {
      const before = storedOne('a');

      expect(await commands.connectGrinder('a', FOUND)).toBeTrue();

      expect(deviceOf('a')).toEqual(NEW);
      expect({ ...storedOne('a'), config: 0 }).toEqual({
        ...before,
        connectedMillDevice: NEW,
        config: 0 as never,
      });
      expect(owners()).toEqual(['a']);
    });

    it('moves from the grinder that had it with one save, with its name and its choice', async () => {
      await commands.connectGrinder('b', FOUND);
      await commands.changeGrinder('b', {
        label: 'Mine',
        stayConnected: false,
      });
      const writes = db.writes('MILL');

      // Another phone: another id, the same name.
      const again = { ...FOUND, bluetoothId: 'invented-id-9' };
      expect(await commands.connectGrinder('a', again)).toBeTrue();

      expect(db.writes('MILL')).toBe(writes + 1);
      expect(owners()).toEqual(['a']);
      expect(deviceOf('a')).toEqual({
        ...again,
        label: 'Mine',
        stayConnected: false,
      });
      expect(storedOne('b').name).toBe('Electric');
    });

    it('belongs to one grinder also when its name is written in capitals', async () => {
      await commands.connectGrinder('b', FOUND);
      const again = {
        ...FOUND,
        bluetoothId: 'invented-id-9',
        bluetoothName: 'INVENTED GRINDER 1',
      };

      expect(
        await commands.restoreGrinder('a', { ...NEW, ...again }),
      ).toBeFalse();
      expect(owners()).toEqual(['b']);

      expect(await commands.connectGrinder('a', again)).toBeTrue();
      expect(owners()).toEqual(['a']);
    });

    it('leaves every grinder that had it, also when damaged data had it twice', async () => {
      await commands.edit('c', { connectedMillDevice: NEW });
      await commands.edit('d', { connectedMillDevice: NEW });

      await commands.connectGrinder('a', FOUND);

      expect(owners()).toEqual(['a']);
    });

    it('stays where it was when it cannot be saved', async () => {
      await commands.connectGrinder('b', FOUND);
      const before = JSON.stringify(stored());
      db.failingWrites.add('MILL');

      expect(await commands.connectGrinder('a', FOUND)).toBeFalse();

      expect(JSON.stringify(stored())).toBe(before);
      expect(
        storage
          .getAllEntries()
          .filter((mill) => mill.connectedMillDevice)
          .map((mill) => mill.config.uuid),
      ).toEqual(['b']);
    });

    it('is not stored without an id or at a grinder that is gone', async () => {
      const writes = db.writes('MILL');

      expect(
        await commands.connectGrinder('a', { ...FOUND, bluetoothId: '' }),
      ).toBeFalse();
      expect(await commands.connectGrinder('x', FOUND)).toBeFalse();
      expect(await commands.changeGrinder('a', { label: 'x' })).toBeFalse();

      expect(db.writes('MILL')).toBe(writes);
    });

    it('starts afresh when the grinder gets another device', async () => {
      await commands.connectGrinder('a', { ...FOUND, label: 'Old' });

      const other = { ...FOUND, bluetoothId: 'id-2', bluetoothName: 'two' };
      await commands.connectGrinder('a', other);

      expect(deviceOf('a')).toEqual({ ...NEW, ...other });
    });

    it('takes scale, speed and bean feed of the model in the same save and gives them back', async () => {
      await commands.edit('a', { has_timer: false });
      const before = structuredClone(storedOne('a'));
      const writes = db.writes('MILL');

      await commands.connectGrinder('a', FOUND, 'bookoo-motto-80');

      expect(db.writes('MILL')).toBe(writes + 1);
      const taken = storedOne('a');
      expect([
        taken.model,
        taken.grind_scale?.kind,
        taken.has_adjustable_feed,
        taken.name,
        taken.has_timer,
      ]).toEqual(['bookoo-motto-80', 'micron', true, 'Hand', false]);

      // Changed since then: stays.
      await commands.edit('a', { grind_scale: CLICKS });
      expect(
        await commands.takeModelBack('a', before, 'bookoo-motto-80'),
      ).toBeTrue();

      expect({ ...storedOne('a'), config: 0 }).toEqual({
        ...before,
        grind_scale: CLICKS,
        connectedMillDevice: NEW,
        config: 0 as never,
      });
      expect('model' in storedOne('a')).toBeFalse();
    });

    it('takes new burrs with the scale of the model, and gives them back as well', async () => {
      await commands.edit('a', { grind_scale: CLICKS });
      const before = structuredClone(storedOne('a'));
      const writes = db.writes('MILL');
      const rebuilt = {
        uuid: 'new-burrs',
        name: 'Flat',
        baseName: 'Original',
        now: 1_800_000_000,
      };

      await commands.connectGrinder('a', FOUND, 'bookoo-motto-80', rebuilt);

      expect(db.writes('MILL')).toBe(writes + 1);
      const taken = storedOne('a');
      expect(taken.burrs.at(-1).name).toBe('Flat');
      expect(installedBurr(taken).config.uuid).toBe('new-burrs');

      await commands.takeModelBack('a', before, 'bookoo-motto-80', rebuilt);

      expect({ ...storedOne('a'), config: 0 }).toEqual({
        ...before,
        connectedMillDevice: NEW,
        config: 0 as never,
      });
    });

    it('is forgotten without a trace, and "Undo" brings it back', async () => {
      const before = Object.keys(storedOne('a')).sort();
      await commands.connectGrinder('a', { ...FOUND, label: 'Mine' });
      const device = structuredClone(deviceOf('a'));

      expect(await commands.forgetGrinder('a')).toBeTrue();
      expect(Object.keys(storedOne('a')).sort()).toEqual(before);

      expect(await commands.restoreGrinder('a', device)).toBeTrue();
      expect(deviceOf('a')).toEqual(device);
    });

    it('does not come back on "Undo" once this or another grinder has one', async () => {
      await commands.connectGrinder('c', FOUND);
      expect(await commands.restoreGrinder('a', NEW)).toBeFalse();
      expect(owners()).toEqual(['c']);

      const other = { ...NEW, bluetoothId: 'id-2', bluetoothName: 'two' };
      expect(await commands.restoreGrinder('c', other)).toBeFalse();
      expect(deviceOf('c')).toEqual(NEW);
    });

    it('stays when the form saves, and when the grinder is archived and brought back', async () => {
      await commands.connectGrinder('a', FOUND);
      const mill = TestBed.inject(MillStore).entries()[0];

      await commands.edit(
        'a',
        savedMill({ ...millDraft(mill), name: 'Renamed' }, mill),
      );
      await commands.archive('a');
      expect(deviceOf('a')).toEqual(NEW);
      await commands.unarchive('a');

      expect(storedOne('a').name).toBe('Renamed');
      expect(deviceOf('a')).toEqual(NEW);
    });

    it('goes with a deleted grinder, and stays with it on "Undo"', async () => {
      undo = true;
      const runner = TestBed.inject(MillActionRunner);
      const remove = () => runner.delete({ uuid: 'c', name: 'C' }, () => null);
      await commands.connectGrinder('c', FOUND);

      expect(await remove()).toBe('undone');
      expect(deviceOf('c')).toEqual(NEW);

      undo = false;
      expect(await remove()).toBe('deleted');
      expect(owners()).toEqual([]);
      expect(await commands.restoreGrinder('a', NEW)).toBeTrue();
    });

    it('breaks nothing when it is damaged, and stays as it is stored', async () => {
      const damaged = [5] as unknown as IConnectedMillDevice;
      await commands.edit('d', { connectedMillDevice: damaged });

      expect(await commands.archive('d')).toBeTrue();
      expect(await commands.connectGrinder('a', FOUND)).toBeTrue();

      expect(deviceOf('d')).toEqual(damaged);
      expect(await commands.connectGrinder('d', FOUND)).toBeTrue();
      expect(owners()).toEqual(['d']);
    });
  });

  describe('merging and splitting', () => {
    const DEVICE: IConnectedMillDevice = {
      type: GrinderType.BOOKOO_MOTTO,
      bluetoothId: 'invented-id-1',
      bluetoothName: 'invented grinder 1',
      label: 'Mine',
      stayConnected: false,
    };
    const devices = () =>
      stored().flatMap((mill) =>
        mill.connectedMillDevice
          ? [[mill.config.uuid, mill.connectedMillDevice]]
          : [],
      );
    interface StoredBrew {
      config: { uuid: string };
      mill: string;
      mill_burr?: string;
    }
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

    it('moves the imported brews when it is asked to during an import', async () => {
      let finish!: () => void;
      const imported = TestBed.inject(StoreHub).reload(async () => {
        db.values.set('BREWS', [
          { config: { uuid: 'b1', unix_timestamp: 1_700_000_100 }, mill: 'c' },
          { config: { uuid: 'b5', unix_timestamp: 1_700_000_500 }, mill: 'c' },
        ]);
        await new Promise<void>((resolve) => (finish = resolve));
        await TestBed.inject(UIBrewStorage).reinitializeStorage();
        await storage.reinitializeStorage();
      });

      const merged = commands.merge(
        'a',
        [{ uuid: 'c', name: 'SSP' }],
        'Original',
      );
      await new Promise((resolve) => setTimeout(resolve));
      finish();
      await imported;

      expect(await merged).toBe('merged');
      expect(placed()).toEqual([
        ['b1', 'a', 'c'],
        ['b5', 'a', 'c'],
      ]);
    });

    it('splits the brews of an import that ran while it was asked to', async () => {
      await commands.merge('a', [{ uuid: 'c', name: 'SSP' }], 'Original');
      let finish!: () => void;
      const imported = TestBed.inject(StoreHub).reload(async () => {
        db.values.set('BREWS', [
          {
            config: { uuid: 'b5', unix_timestamp: 1_700_000_500 },
            mill: 'a',
            mill_burr: 'c',
          },
        ]);
        await new Promise<void>((resolve) => (finish = resolve));
        await TestBed.inject(UIBrewStorage).reinitializeStorage();
        await storage.reinitializeStorage();
      });

      const split = commands.split('a', 'c');
      await new Promise((resolve) => setTimeout(resolve));
      finish();
      await imported;

      expect(await split).toEqual({ name: storedOne('c').name });
      expect(placed()).toEqual([['b5', 'c', '']]);
    });

    it('splits the burrs back: every brew where it was before', async () => {
      await commands.merge('a', [{ uuid: 'c', name: 'SSP' }], 'Original');

      expect(await commands.split('a', 'c')).toEqual({
        name: storedOne('c').name,
      });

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
      const uuid = 'rc';
      await commands.edit('a', {
        burrs: [
          {
            config: { uuid: 'a', unix_timestamp: 1 },
            name: 'Original',
            archived: false,
          },
          {
            config: { uuid, unix_timestamp: 2 },
            name: 'Red Clix',
            archived: false,
          },
        ],
      });
      db.values.set('BREWS', [
        {
          config: { uuid: 'b1', unix_timestamp: 1_700_000_100 },
          mill: 'a',
          mill_burr: uuid,
        },
      ]);
      await TestBed.inject(UIBrewStorage).initializeStorage();

      expect(await commands.split('a', uuid)).toEqual({ name: 'Red Clix' });

      expect(storedOne(uuid).name).toBe('Red Clix');
      expect(placed()).toEqual([['b1', uuid, '']]);
    });

    it('says that no brew went along with burrs that have none', async () => {
      await commands.merge('a', [{ uuid: 'c', name: 'SSP' }], 'Original');
      db.values.set('BREWS', []);
      await TestBed.inject(UIBrewStorage).initializeStorage();

      expect(await commands.split('a', 'c')).toEqual({
        name: storedOne('c').name,
        withoutBrews: true,
      });
    });

    it('installs the burrs asked for and names those installed once they are split off', async () => {
      await commands.merge('a', [{ uuid: 'c', name: 'SSP' }], 'Original');
      const writes = db.writes('BREWS');

      expect(await commands.installBurr('a', 'c')).toBeTrue();

      expect(storedOne('a').burrs.map((burr) => burr.installed_at)).toEqual([
        undefined,
        NOW / 1000,
      ]);
      expect(db.writes('BREWS')).toBe(writes);
      expect(await commands.split('a', 'c')).toEqual({
        name: storedOne('c').name,
        installed: 'Original',
      });
    });

    it('installs no burrs that are archived, unknown or cannot be saved', async () => {
      await commands.merge('a', [{ uuid: 'c', name: 'SSP' }], 'Original');
      const before = JSON.stringify(storedOne('a'));

      expect(await commands.installBurr('a', 'x')).toBeFalse();
      expect(await commands.installBurr('x', 'c')).toBeFalse();
      db.failingWrites.add('MILL');
      expect(await commands.installBurr('a', 'c')).toBeFalse();
      db.failingWrites.delete('MILL');
      expect(JSON.stringify(storedOne('a'))).toBe(before);

      await commands.split('a', 'c');
      expect(await commands.installBurr('a', 'c')).toBeFalse();
    });

    it('hands the Bluetooth device over and back when the brews cannot be saved', async () => {
      await commands.edit('c', { connectedMillDevice: DEVICE });
      db.failingWrites.add('BREWS');
      const merge = () =>
        commands.merge('a', [{ uuid: 'c', name: 'SSP' }], 'Original');

      expect(await merge()).toBe('unchanged');
      expect(devices()).toEqual([['c', DEVICE]]);

      db.failingWrites.delete('BREWS');
      expect(await merge()).toBe('merged');
      expect(devices()).toEqual([['a', DEVICE]]);

      await commands.split('a', 'c');
      expect(devices()).toEqual([['a', DEVICE]]);
    });

    it('never leaves the Bluetooth device at two grinders when only archiving fails', async () => {
      await commands.edit('c', { connectedMillDevice: DEVICE });
      failMillsAfterBrews();

      expect(
        await commands.merge('a', [{ uuid: 'c', name: 'SSP' }], 'Original'),
      ).toBe('moved');

      expect(devices()).toEqual([['a', DEVICE]]);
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
