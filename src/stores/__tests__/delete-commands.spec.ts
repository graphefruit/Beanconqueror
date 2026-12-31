import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { StorageClass } from '../../classes/storageClass';
import { UIAccessoryStorage } from '../../services/uiAccessoryStorage';
import { UIAlert } from '../../services/uiAlert';
import { UIBeanStorage } from '../../services/uiBeanStorage';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { UIExportImportHelper } from '../../services/uiExportImportHelper';
import { UIGraphStorage } from '../../services/uiGraphStorage.service';
import { UIGreenBeanStorage } from '../../services/uiGreenBeanStorage';
import { UIMillStorage } from '../../services/uiMillStorage';
import { UIPreparationStorage } from '../../services/uiPreparationStorage';
import { UIRoastingMachineStorage } from '../../services/uiRoastingMachineStorage';
import { UIVesselStorage } from '../../services/uiVesselStorage';
import { UIWaterStorage } from '../../services/uiWaterStorage';
import { MemoryDatabase, uuidsOf } from '../../test-utils/memory-database';
import { buildBeanUsage } from '../beans/bean-usage.store';
import { DeleteCommands, Deletion } from '../delete-commands';

type Stored = Record<string, unknown> & {
  config: { uuid: string; rev?: number };
};

const STORAGES: Record<string, Type<StorageClass>> = {
  BEANS: UIBeanStorage,
  BREWS: UIBrewStorage,
  MILL: UIMillStorage,
  PREPARATION: UIPreparationStorage,
  GREEN_BEANS: UIGreenBeanStorage,
  ROASTING_MACHINES: UIRoastingMachineStorage,
  WATER: UIWaterStorage,
  VESSEL: UIVesselStorage,
  ACCESSORY: UIAccessoryStorage,
  GRAPH: UIGraphStorage,
};

const NOTE = 'PENDING_DELETION';

const stored = (
  uuid: string,
  fields: Record<string, unknown> = {},
  rev = 0,
): Stored => ({ config: { uuid, rev }, ...fields });

/**
 * The commands with the real collections and the real deletion journal on a
 * database in memory.
 */
describe('DeleteCommands', () => {
  let database: MemoryDatabase;
  let storages: Record<string, StorageClass>;
  let commands: DeleteCommands;
  /** What the start checks tell about restoring the internal backup. */
  let restoreAtStartFailed: boolean;
  /** Called for each message a collection shows to the user. */
  let message: jasmine.Spy;

  const inMemory = (key: string) => uuidsOf(storages[key].getRawEntries());
  const noted = () => database.journal().map((_note) => _note.uuid);

  /** Starts with these stored entries, like the app after reading them. */
  async function start(seed: Record<string, Stored[]>) {
    storages = {};
    for (const [key, entries] of Object.entries(seed)) {
      database.values.set(key, entries);
      storages[key] = TestBed.inject(STORAGES[key]);
      await (
        storages[key] as StorageClass & { initializeStorage(): Promise<void> }
      )
        .initializeStorage()
        .catch(() => undefined);
    }
    commands = TestBed.inject(DeleteCommands);
    // Every result is checked against the messages of the collections:
    // exactly one when it says that the user was told, none otherwise.
    for (const name of [
      'deleteBean',
      'deleteMill',
      'deletePreparation',
      'deleteGreenBean',
      'deleteRoastingMachine',
      'deleteWater',
      'deleteVessel',
      'deleteAccessory',
      'deleteGraph',
      'deleteBrew',
    ] as const) {
      const command: (uuid: string) => Promise<Deletion> =
        commands[name].bind(commands);
      spyOn(commands, name).and.callFake(async (uuid: string) => {
        const shown = message.calls.count();
        const deletion = await command(uuid);
        expect(message.calls.count() - shown)
          .withContext(deletion)
          .toBe(deletion === 'reported' ? 1 : 0);
        return deletion;
      });
    }
  }

  /** Removing a value fails this often before it works. */
  function failRemoving(times: number) {
    let left = times;
    database.remove.and.callFake((_key: string) => {
      if (left-- > 0) {
        return Promise.reject(new Error('remove failed'));
      }
      database.values.delete(_key);
      return Promise.resolve();
    });
  }

  /** Stores this entry in memory while the note of a deletion is written. */
  function addWhileNoting(key: string, entry: Stored) {
    database.set.and.callFake((_key: string, value: unknown) => {
      if (_key === NOTE) {
        (storages[key].getRawEntries() as Stored[]).push(entry);
      }
      database.values.set(_key, structuredClone(value));
      return Promise.resolve(true);
    });
  }

  beforeEach(() => {
    database = new MemoryDatabase();
    restoreAtStartFailed = false;
    // The collections tell only once per start that they were not read.
    (
      StorageClass as unknown as { refusedWriteReported: boolean }
    ).refusedWriteReported = false;
    TestBed.configureTestingModule({
      providers: [
        ...database.providers(),
        {
          provide: UIExportImportHelper,
          useValue: { restoreAtStartFailed: () => restoreAtStartFailed },
        },
      ],
    });
    message = (UIAlert.getInstance() as unknown as { showMessage: jasmine.Spy })
      .showMessage;
  });

  const WITH_BREWS = [
    { name: 'bean', key: 'BEANS', field: 'bean', command: 'deleteBean' },
    { name: 'mill', key: 'MILL', field: 'mill', command: 'deleteMill' },
    {
      name: 'preparation',
      key: 'PREPARATION',
      field: 'method_of_preparation',
      command: 'deletePreparation',
    },
  ] as const;

  for (const { name, key, field, command } of WITH_BREWS) {
    describe(`a ${name} with its brews`, () => {
      const brew = (uuid: string, of: string) =>
        stored(uuid, { [field]: of }, 1);
      const brewsOf = (of: string, count: number) =>
        Array.from({ length: count }, (_, i) => brew(`${of}-brew-${i}`, of));
      const run = (uuid: string) => commands[command](uuid);
      /**
       * Every other collection is there and readable, so a write to a
       * collection the command has no business with would show.
       */
      const startWith = (owners: Stored[], brews: Stored[]) =>
        start({
          BEANS: [],
          MILL: [],
          PREPARATION: [],
          GREEN_BEANS: [],
          [key]: owners,
          BREWS: brews,
        });

      it('deletes it and its 300 brews with one save per collection', async () => {
        const own = brewsOf('doomed', 300);
        await startWith(
          [stored('kept'), stored('doomed', {}, 4)],
          [
            brew('other-1', 'kept'),
            ...own.slice(0, 150),
            brew('other-2', 'kept'),
            ...own.slice(150),
            // Named by another field only.
            stored('other-3', { other: 'doomed' }),
          ],
        );
        const removed: string[] = [];
        for (const storage of [storages.BREWS, storages[key]]) {
          storage
            .attachOnRemove()
            .subscribe((_event) => removed.push(_event.id));
        }

        expect(await run('doomed')).toBe('deleted');

        // Deleting the brews one by one saved the brews 300 times.
        expect(database.written()).toEqual([
          NOTE,
          'BREWS',
          'DELETION_JOURNAL',
          key,
          'DELETION_JOURNAL',
        ]);
        expect(database.values.has(NOTE)).toBeFalse();
        const others = ['other-1', 'other-2', 'other-3'];
        expect(database.uuids('BREWS')).toEqual(others);
        expect(inMemory('BREWS')).toEqual(others);
        expect(database.uuids(key)).toEqual(['kept']);
        expect(inMemory(key)).toEqual(['kept']);
        expect(removed).toEqual([...uuidsOf(own), 'doomed']);
        const notes = database.journal();
        expect(notes.length).toBe(301);
        expect(noted().slice(0, 300)).toEqual(uuidsOf(own));
        expect(
          notes.slice(0, 300).every((_note) => _note.rev === 1),
        ).toBeTrue();
        expect(notes[300]).toEqual(
          jasmine.objectContaining({ collection: key, uuid: 'doomed', rev: 4 }),
        );

        // It is unknown from then on.
        expect(storages[key].getByUUID('doomed')).toBeUndefined();
        database.set.calls.reset();
        expect(await run('doomed')).toBe('failed');
        expect(database.set).not.toHaveBeenCalled();
      });

      it('counts the brews it would take along, as many as it deletes', async () => {
        const own = brewsOf('doomed', 37);
        await startWith(
          [stored('kept'), stored('doomed'), stored('lonely')],
          [
            brew('other-1', 'kept'),
            ...own,
            stored('other-2', { other: 'doomed' }),
          ],
        );

        expect(commands.brewCount(name, 'doomed')).toBe(37);
        expect(commands.brewCount(name, 'lonely')).toBe(0);
        expect(commands.brewCount(name, 'unknown')).toBe(0);
        expect(await run('doomed')).toBe('deleted');
        expect(database.journal().length).toBe(38);
        expect(commands.brewCount(name, 'doomed')).toBe(0);
      });

      it('saves only its own collection when it has no brews', async () => {
        await startWith([stored('doomed')], [brew('other', 'kept')]);

        expect(await run('doomed')).toBe('deleted');

        expect(database.written()).toEqual([NOTE, key, 'DELETION_JOURNAL']);
        expect(database.uuids(key)).toEqual([]);
        expect(database.uuids('BREWS')).toEqual(['other']);
        expect(noted()).toEqual(['doomed']);
      });

      it('writes nothing for an unknown one', async () => {
        await startWith([stored('kept')], brewsOf('unknown', 2));

        expect(await run('unknown')).toBe('failed');
        expect(await run('')).toBe('failed');

        expect(database.set).not.toHaveBeenCalled();
        expect(inMemory('BREWS').length).toBe(2);
      });

      for (const unreadable of [key, 'BREWS']) {
        it(`deletes nothing while ${unreadable} could not be read`, async () => {
          database.unreadable.add(unreadable);
          await startWith([stored('doomed')], brewsOf('doomed', 2));

          expect(await run('doomed')).toBe(
            unreadable === key ? 'failed' : 'reported',
          );

          expect(database.set).not.toHaveBeenCalled();
          expect(database.uuids(key)).toEqual(['doomed']);
          expect(database.uuids('BREWS').length).toBe(2);
        });
      }

      it('leaves the message to the caller when the brews were not read and the user was told before', async () => {
        database.unreadable.add('BREWS');
        await startWith([stored('doomed')], []);

        expect(await run('doomed')).toBe('reported');
        expect(message).toHaveBeenCalledOnceWith(
          'STORAGE_NOT_READ_NOTHING_SAVED',
          undefined,
          undefined,
          true,
        );
        expect(await run('doomed')).toBe('failed');
        expect(database.uuids(key)).toEqual(['doomed']);
      });

      it('leaves the message to the caller when a collection could not tell the user', async () => {
        await startWith([stored('doomed')], brewsOf('doomed', 2));
        database.failingWrites.add('BREWS');
        (UIAlert.getInstance as jasmine.Spy).and.returnValue(undefined);

        expect(await run('doomed')).toBe('failed');
        expect(message).not.toHaveBeenCalled();
      });

      it('deletes nothing while its collection does not take writes although it is known', async () => {
        await startWith([stored('doomed')], brewsOf('doomed', 2));
        const remove = spyOn(storages[key], 'removeManyByUUID').and.resolveTo(
          false,
        );

        expect(await run('doomed')).toBe('failed');

        expect(remove).toHaveBeenCalledOnceWith([]);
        expect(database.set).not.toHaveBeenCalled();
        expect(inMemory('BREWS').length).toBe(2);
      });

      it('keeps it and its brews when the brews cannot be saved', async () => {
        await startWith([stored('doomed')], brewsOf('doomed', 3));
        database.failingWrites.add('BREWS');

        expect(await run('doomed')).toBe('reported');

        expect(database.writes(key)).toBe(0);
        expect(database.values.has(NOTE)).toBeFalse();
        expect(inMemory(key)).toEqual(['doomed']);
        expect(database.uuids(key)).toEqual(['doomed']);
        expect(inMemory('BREWS')).toEqual(uuidsOf(brewsOf('doomed', 3)));
        expect(database.uuids('BREWS')).toEqual(uuidsOf(brewsOf('doomed', 3)));
        expect(database.values.has('DELETION_JOURNAL')).toBeFalse();
      });

      it('leaves it without brews when only its collection cannot be saved, and deletes it on the next try', async () => {
        await startWith([stored('doomed')], brewsOf('doomed', 3));
        database.failingWrites.add(key);

        expect(await run('doomed')).toBe('reported');

        expect(database.uuids('BREWS')).toEqual([]);
        expect(inMemory(key)).toEqual(['doomed']);
        expect(storages[key].getByUUID('doomed')).toBeDefined();
        expect(database.uuids(key)).toEqual(['doomed']);
        expect(database.journal().length).toBe(3);
        expect(database.values.has(NOTE)).toBeFalse();

        database.failingWrites.clear();
        database.set.calls.reset();
        expect(await run('doomed')).toBe('deleted');

        expect(database.written()).toEqual([NOTE, key, 'DELETION_JOURNAL']);
        expect(database.uuids(key)).toEqual([]);
      });

      it('keeps a note of it while it is deleted, from before the first save', async () => {
        await startWith([stored('doomed')], brewsOf('doomed', 2));
        const before = Date.now();
        const during: unknown[] = [];
        for (const storage of [storages.BREWS, storages[key]]) {
          const remove: (uuids: readonly string[]) => Promise<boolean> =
            storage.removeManyByUUID.bind(storage);
          spyOn(storage, 'removeManyByUUID').and.callFake((uuids) => {
            if (uuids.length > 0) {
              during.push(database.values.get(NOTE));
            }
            return remove(uuids);
          });
        }

        expect(await run('doomed')).toBe('deleted');

        const note = {
          collection: key,
          uuid: 'doomed',
          started_at: jasmine.any(Number),
        };
        expect(during).toEqual([note, note]);
        const { started_at } = during[0] as { started_at: number };
        expect(started_at).toBeGreaterThanOrEqual(before);
        expect(started_at).toBeLessThanOrEqual(Date.now());
        expect(database.remove).toHaveBeenCalledOnceWith(NOTE);
        expect(database.values.has(NOTE)).toBeFalse();
      });

      it('deletes nothing when the note cannot be stored', async () => {
        await startWith([stored('doomed')], brewsOf('doomed', 2));
        database.failingWrites.add(NOTE);

        expect(await run('doomed')).toBe('failed');

        expect(database.written()).toEqual([NOTE]);
        expect(database.uuids(key)).toEqual(['doomed']);
        expect(inMemory(key)).toEqual(['doomed']);
        expect(database.uuids('BREWS').length).toBe(2);
        expect(inMemory('BREWS').length).toBe(2);
        expect(database.values.has('DELETION_JOURNAL')).toBeFalse();
      });

      for (const failures of [1, 2]) {
        it(`removes the note although removing it failed ${failures} times`, async () => {
          await startWith([stored('doomed')], brewsOf('doomed', 2));
          failRemoving(failures);

          expect(await run('doomed')).toBe('deleted');

          expect(database.remove.calls.allArgs()).toEqual(
            Array(failures + 1).fill([NOTE]),
          );
          expect(database.values.has(NOTE)).toBeFalse();
          expect(database.uuids(key)).toEqual([]);
          expect(database.uuids('BREWS')).toEqual([]);
        });
      }

      it('is done although the note cannot be removed with three attempts', async () => {
        await startWith([stored('doomed')], brewsOf('doomed', 2));
        failRemoving(3);

        expect(await run('doomed')).toBe('deleted');

        expect(database.remove.calls.allArgs()).toEqual([
          [NOTE],
          [NOTE],
          [NOTE],
        ]);
        expect(database.values.has(NOTE)).toBeTrue();
        expect(database.uuids(key)).toEqual([]);
        expect(database.uuids('BREWS')).toEqual([]);
      });

      it('as before: the next start deletes it after the command failed and the note could not be removed', async () => {
        await startWith([stored('kept'), stored('doomed')], []);
        database.failingWrites.add(key);
        failRemoving(3);

        expect(await run('doomed')).toBe('reported');

        expect(database.uuids(key)).toEqual(['kept', 'doomed']);
        expect(database.values.has(NOTE)).toBeTrue();

        database.failingWrites.clear();
        await commands.finishInterrupted();

        expect(database.uuids(key)).toEqual(['kept']);
        expect(database.values.has(NOTE)).toBeFalse();
      });

      it('deletes a brew of it that was added while the note was written', async () => {
        await startWith([stored('doomed')], brewsOf('doomed', 2));
        addWhileNoting('BREWS', brew('late', 'doomed'));

        expect(await run('doomed')).toBe('deleted');

        expect(database.uuids('BREWS')).toEqual([]);
        expect(inMemory('BREWS')).toEqual([]);
        expect(database.uuids(key)).toEqual([]);
        expect(noted()).toEqual([
          ...uuidsOf(brewsOf('doomed', 2)),
          'late',
          'doomed',
        ]);
      });

      it('removes both of its brews that share a uuid', async () => {
        await startWith(
          [stored('doomed')],
          [
            brew('twin', 'doomed'),
            brew('other', 'kept'),
            brew('twin', 'doomed'),
          ],
        );

        expect(await run('doomed')).toBe('deleted');

        expect(database.uuids('BREWS')).toEqual(['other']);
        expect(noted()).toEqual(['twin', 'doomed']);
      });

      it('as before: of two brews sharing a uuid the first stored one is removed, whose ever it is', async () => {
        await startWith(
          [stored('kept'), stored('doomed')],
          [brew('twin', 'kept'), brew('twin', 'doomed')],
        );

        expect(await run('doomed')).toBe('deleted');

        // The brew of the other one is gone and the one of the deleted one
        // is left behind, as when the brews were deleted one by one.
        expect(database.values.get('BREWS')).toEqual([brew('twin', 'doomed')]);
        expect(storages.BREWS.getRawEntries()).toEqual([
          brew('twin', 'doomed'),
        ]);
        expect(database.uuids(key)).toEqual(['kept']);
        expect(noted()).toEqual(['doomed']);
      });

      it('resolves that it failed instead of rejecting', async () => {
        await startWith([stored('doomed')], brewsOf('doomed', 1));
        spyOn(storages.BREWS, 'getRawEntries').and.throwError('unexpected');

        await expectAsync(run('doomed')).toBeResolvedTo('failed');

        expect(database.set).not.toHaveBeenCalled();
      });
    });
  }

  describe('a green bean with the beans roasted from it and their brews', () => {
    const roast = (uuid: string, from: string) =>
      stored(uuid, { bean_roast_information: { bean_uuid: from } }, 3);
    const brew = (uuid: string, bean: string) => stored(uuid, { bean }, 1);
    const seed = (): Record<string, Stored[]> => ({
      MILL: [],
      PREPARATION: [],
      GREEN_BEANS: [stored('kept'), stored('doomed', {}, 4)],
      BEANS: [
        roast('roast-1', 'doomed'),
        stored('bought'),
        // Bought beans may lack the roast information.
        stored('older', { bean_roast_information: null }),
        roast('roast-kept', 'kept'),
        roast('roast-2', 'doomed'),
      ],
      BREWS: [
        brew('brew-1', 'roast-2'),
        brew('other-1', 'bought'),
        ...Array.from({ length: 300 }, (_, i) => brew(`many-${i}`, 'roast-1')),
        brew('other-2', 'roast-kept'),
        // A green bean is no bean: this brew names no bean that goes.
        brew('other-3', 'doomed'),
        brew('brew-2', 'roast-2'),
      ],
    });
    const brews = [
      'brew-1',
      ...Array.from({ length: 300 }, (_, i) => `many-${i}`),
      'brew-2',
    ];
    const KEYS = ['BREWS', 'BEANS', 'GREEN_BEANS'];
    const state = (read: (key: string) => string[]) =>
      Object.fromEntries(KEYS.map((key) => [key, read(key)]));
    const untouched = () => state((key) => uuidsOf(seed()[key]));
    const gone = {
      BREWS: ['other-1', 'other-2', 'other-3'],
      BEANS: ['bought', 'older', 'roast-kept'],
      GREEN_BEANS: ['kept'],
    };

    it('deletes all of them with one save per collection, the brews first', async () => {
      await start(seed());
      const removed: string[] = [];
      for (const key of KEYS) {
        storages[key]
          .attachOnRemove()
          .subscribe((_event) => removed.push(_event.id));
      }

      expect(await commands.deleteGreenBean('doomed')).toBe('deleted');

      expect(database.written()).toEqual([
        NOTE,
        ...KEYS.flatMap((key) => [key, 'DELETION_JOURNAL']),
      ]);
      expect(database.values.has(NOTE)).toBeFalse();
      expect(state((key) => database.uuids(key))).toEqual(gone);
      expect(state(inMemory)).toEqual(gone);
      const all = [...brews, 'roast-1', 'roast-2', 'doomed'];
      expect(removed).toEqual(all);
      expect(noted()).toEqual(all);
      expect(database.journal().slice(-3)).toEqual([
        jasmine.objectContaining({ collection: 'BEANS', rev: 3 }),
        jasmine.objectContaining({ collection: 'BEANS', rev: 3 }),
        jasmine.objectContaining({ collection: 'GREEN_BEANS', rev: 4 }),
      ]);
    });

    it('counts the brews of the beans roasted from it', async () => {
      await start(seed());

      expect(commands.brewCount('greenBean', 'doomed')).toBe(brews.length);
      expect(commands.brewCount('greenBean', 'kept')).toBe(1);
      expect(commands.brewCount('greenBean', 'unknown')).toBe(0);
    });

    it('deletes the frozen portions and the empty rest of the bag of an older version with it', async () => {
      const portion = (uuid: string, fields: Record<string, unknown>) =>
        stored(
          uuid,
          {
            roastingDate: '2026-11-28T10:00:00.000Z',
            bean_roast_information: {
              bean_uuid: 'doomed',
              green_bean_weight: '92',
            },
            ...fields,
          },
          3,
        );
      await start({
        ...seed(),
        BEANS: [
          portion('portion-1', { frozenGroupId: 'bag', weight: '78' }),
          portion('portion-2', { frozenGroupId: 'bag', weight: 78 }),
          portion('rest', { weight: 0 }),
          stored('bought'),
        ],
        BREWS: [
          brew('brew-1', 'portion-1'),
          brew('brew-2', 'portion-2'),
          brew('other', 'bought'),
        ],
      });

      expect(commands.beanBrewCounts('greenBean', 'doomed')).toEqual({
        deleted: 2,
        kept: 0,
      });
      expect(await commands.deleteGreenBean('doomed')).toBe('deleted');

      expect(database.uuids('BEANS')).toEqual(['bought']);
      expect(database.uuids('BREWS')).toEqual(['other']);
    });

    it('saves only the green beans when nothing was roasted from it', async () => {
      await start({ ...seed(), GREEN_BEANS: [stored('lonely')] });

      expect(await commands.deleteGreenBean('lonely')).toBe('deleted');

      expect(database.written()).toEqual([
        NOTE,
        'GREEN_BEANS',
        'DELETION_JOURNAL',
      ]);
      expect(database.uuids('GREEN_BEANS')).toEqual([]);
    });

    it('writes nothing for an unknown one', async () => {
      await start({ ...seed(), GREEN_BEANS: [stored('kept')] });

      expect(await commands.deleteGreenBean('doomed')).toBe('failed');
      expect(await commands.deleteGreenBean('')).toBe('failed');

      expect(database.set).not.toHaveBeenCalled();
    });

    for (const key of KEYS) {
      it(`deletes nothing while ${key} could not be read`, async () => {
        database.unreadable.add(key);
        await start(seed());

        expect(await commands.deleteGreenBean('doomed')).toBe(
          key === 'GREEN_BEANS' ? 'failed' : 'reported',
        );

        expect(database.set).not.toHaveBeenCalled();
        expect(state((_key) => database.uuids(_key))).toEqual(untouched());
      });
    }

    it('keeps everything when the brews cannot be saved', async () => {
      await start(seed());
      database.failingWrites.add('BREWS');

      expect(await commands.deleteGreenBean('doomed')).toBe('reported');

      expect(database.written()).toEqual([NOTE, 'BREWS']);
      expect(database.values.has(NOTE)).toBeFalse();
      expect(state((key) => database.uuids(key))).toEqual(untouched());
      expect(state(inMemory)).toEqual(untouched());
    });

    it('deletes nothing while its collection does not take writes although it is known', async () => {
      await start(seed());
      const remove = spyOn(
        storages.GREEN_BEANS,
        'removeManyByUUID',
      ).and.resolveTo(false);

      expect(await commands.deleteGreenBean('doomed')).toBe('failed');

      expect(remove).toHaveBeenCalledOnceWith([]);
      expect(database.set).not.toHaveBeenCalled();
      expect(state(inMemory)).toEqual(untouched());
    });

    it('keeps a note of it while it is deleted, from before the first save', async () => {
      await start(seed());
      const before = Date.now();
      const during: unknown[] = [];
      for (const key of KEYS) {
        const storage = storages[key];
        const remove: (uuids: readonly string[]) => Promise<boolean> =
          storage.removeManyByUUID.bind(storage);
        spyOn(storage, 'removeManyByUUID').and.callFake((uuids) => {
          if (uuids.length > 0) {
            during.push(database.values.get(NOTE));
          }
          return remove(uuids);
        });
      }

      expect(await commands.deleteGreenBean('doomed')).toBe('deleted');

      const note = {
        collection: 'GREEN_BEANS',
        uuid: 'doomed',
        started_at: jasmine.any(Number),
      };
      expect(during).toEqual([note, note, note]);
      const { started_at } = during[0] as { started_at: number };
      expect(started_at).toBeGreaterThanOrEqual(before);
      expect(started_at).toBeLessThanOrEqual(Date.now());
      expect(database.remove).toHaveBeenCalledOnceWith(NOTE);
      expect(database.values.has(NOTE)).toBeFalse();
    });

    it('deletes nothing when the note cannot be stored', async () => {
      await start(seed());
      database.failingWrites.add(NOTE);

      expect(await commands.deleteGreenBean('doomed')).toBe('failed');

      expect(database.written()).toEqual([NOTE]);
      expect(state((key) => database.uuids(key))).toEqual(untouched());
      expect(state(inMemory)).toEqual(untouched());
      expect(database.values.has('DELETION_JOURNAL')).toBeFalse();
    });

    for (const failures of [1, 2]) {
      it(`removes the note although removing it failed ${failures} times`, async () => {
        await start(seed());
        failRemoving(failures);

        expect(await commands.deleteGreenBean('doomed')).toBe('deleted');

        expect(database.remove.calls.allArgs()).toEqual(
          Array(failures + 1).fill([NOTE]),
        );
        expect(database.values.has(NOTE)).toBeFalse();
        expect(state((key) => database.uuids(key))).toEqual(gone);
      });
    }

    it('is done although the note cannot be removed with three attempts', async () => {
      await start(seed());
      failRemoving(3);

      expect(await commands.deleteGreenBean('doomed')).toBe('deleted');

      expect(database.remove.calls.allArgs()).toEqual([[NOTE], [NOTE], [NOTE]]);
      expect(database.values.has(NOTE)).toBeTrue();
      expect(state((key) => database.uuids(key))).toEqual(gone);
    });

    it('deletes a bean roasted from it that was added while the note was written', async () => {
      await start(seed());
      addWhileNoting('BEANS', roast('late', 'doomed'));

      expect(await commands.deleteGreenBean('doomed')).toBe('deleted');

      expect(state((key) => database.uuids(key))).toEqual(gone);
      expect(state(inMemory)).toEqual(gone);
    });

    it('resolves that it failed instead of rejecting', async () => {
      await start(seed());
      spyOn(storages.BEANS, 'getRawEntries').and.throwError('unexpected');

      await expectAsync(commands.deleteGreenBean('doomed')).toBeResolvedTo(
        'failed',
      );

      expect(database.set).not.toHaveBeenCalled();
    });

    const stopped: [failing: string, left: Record<string, string[]>][] = [
      ['BEANS', { ...untouched(), BREWS: gone.BREWS }],
      ['GREEN_BEANS', { ...gone, GREEN_BEANS: ['kept', 'doomed'] }],
    ];
    for (const [failing, left] of stopped) {
      it(`stops when ${failing} cannot be saved, and deletes the rest on the next try`, async () => {
        await start(seed());
        database.failingWrites.add(failing);

        expect(await commands.deleteGreenBean('doomed')).toBe('reported');

        expect(state((key) => database.uuids(key))).toEqual(left);
        expect(state(inMemory)).toEqual(left);
        expect(database.values.has(NOTE)).toBeFalse();

        database.failingWrites.clear();
        database.set.calls.reset();
        expect(await commands.deleteGreenBean('doomed')).toBe('deleted');

        expect(database.written()).toEqual([
          NOTE,
          ...KEYS.slice(KEYS.indexOf(failing)).flatMap((key) => [
            key,
            'DELETION_JOURNAL',
          ]),
        ]);
        expect(state((key) => database.uuids(key))).toEqual(gone);
      });
    }
  });

  describe('a bean of brews that have another bean', () => {
    const parts = (...beans: [string, number][]) =>
      beans.map(([bean, grams]) => ({ bean, grind_weight: grams }));
    // 9 g of each bean, 18 g in all.
    const mixed = (uuid: string, first: string, second: string) =>
      stored(
        uuid,
        {
          bean: first,
          grind_weight: 18,
          bean_weight_in: 0,
          bean_parts: parts([first, 9], [second, 9]),
        },
        1,
      );
    const seed = (): Record<string, Stored[]> => ({
      MILL: [],
      PREPARATION: [],
      GREEN_BEANS: [stored('green')],
      BEANS: [
        stored('A'),
        stored('B', { bean_roast_information: { bean_uuid: 'green' } }),
      ],
      BREWS: [
        mixed('ab', 'A', 'B'),
        mixed('ba', 'B', 'A'),
        stored('b-only', { bean: 'B', grind_weight: 18 }, 1),
        stored('a-only', { bean: 'A', grind_weight: 18 }, 1),
      ],
    });
    const storedBrew = (uuid: string) =>
      (database.values.get('BREWS') as Stored[]).find(
        (_brew) => _brew.config.uuid === uuid,
      );
    /** Both keep their 18 g, now A and a part without a bean. */
    const keptWithA = () => {
      for (const uuid of ['ab', 'ba']) {
        expect(storedBrew(uuid))
          .withContext(uuid)
          .toEqual(
            jasmine.objectContaining({
              bean: 'A',
              grind_weight: 18,
              bean_weight_in: 0,
              bean_parts: parts(['A', 9], ['', 9]),
            }),
          );
      }
      expect(database.uuids('BREWS')).toEqual(['ab', 'ba', 'a-only']);
      expect(inMemory('BREWS')).toEqual(['ab', 'ba', 'a-only']);
    };

    it('counts the brews that go along and those that keep their other bean', async () => {
      await start(seed());

      expect(commands.beanBrewCounts('bean', 'B')).toEqual({
        deleted: 1,
        kept: 2,
      });
      expect(commands.beanBrewCounts('bean', 'A')).toEqual({
        deleted: 1,
        kept: 2,
      });
      expect(commands.beanBrewCounts('greenBean', 'green')).toEqual({
        deleted: 1,
        kept: 2,
      });
      expect(commands.brewCount('bean', 'B')).toBe(1);
    });

    it('keeps the brews with A at 18 g when B is deleted, in one save of the brews', async () => {
      await start(seed());

      expect(await commands.deleteBean('B')).toBe('deleted');

      expect(database.written().filter((_key) => _key === 'BREWS')).toEqual([
        'BREWS',
      ]);
      expect(database.written().indexOf('BREWS')).toBeLessThan(
        database.written().indexOf('BEANS'),
      );
      keptWithA();
      expect(database.uuids('BEANS')).toEqual(['A']);
      // The brew in memory is the stored one, and A alone is charged.
      const usage = buildBeanUsage(storages.BREWS.getRawEntries());
      expect(usage.get('A')).toEqual(
        jasmine.objectContaining({ brews: 3, grams: 36 }),
      );
      expect(usage.has('B')).toBeFalse();
    });

    it('keeps them the same way when the green bean B was roasted from is deleted', async () => {
      await start(seed());

      expect(await commands.deleteGreenBean('green')).toBe('deleted');

      keptWithA();
      expect(database.uuids('BEANS')).toEqual(['A']);
      expect(database.uuids('GREEN_BEANS')).toEqual([]);
    });

    it('deletes a brew once A and then B are deleted', async () => {
      await start(seed());

      expect(await commands.deleteBean('A')).toBe('deleted');
      expect(await commands.deleteBean('B')).toBe('deleted');

      expect(database.uuids('BREWS')).toEqual([]);
    });

    it('changes nothing when the brews cannot be saved', async () => {
      await start(seed());
      database.failingWrites.add('BREWS');

      expect(await commands.deleteBean('B')).toBe('reported');

      expect(database.values.get('BREWS')).toEqual(seed().BREWS);
      expect(
        (storages.BREWS.getRawEntries() as Stored[]).map(
          (_brew) => _brew.bean_parts,
        ),
      ).toEqual(seed().BREWS.map((_brew) => _brew.bean_parts));
      expect(database.uuids('BEANS')).toEqual(['A', 'B']);
    });
  });

  describe('a roasting machine, keeping the beans roasted on it', () => {
    const roast = (uuid: string, machine: string) =>
      stored(
        uuid,
        {
          bean_roast_information: {
            roaster_machine: machine,
            roast_length: 600,
          },
        },
        2,
      );
    const seed = (): Record<string, Stored[]> => ({
      MILL: [],
      PREPARATION: [],
      GREEN_BEANS: [],
      BREWS: [stored('brew', { bean: 'roast-1' }, 1)],
      ROASTING_MACHINES: [stored('kept'), stored('doomed', {}, 4)],
      BEANS: [
        roast('roast-1', 'doomed'),
        roast('other', 'kept'),
        // Bought beans may lack the roast information.
        stored('older', { bean_roast_information: null }),
        roast('roast-2', 'doomed'),
      ],
    });
    const run = (uuid: string) => commands.deleteRoastingMachine(uuid);
    const machinesOf = (entries: readonly unknown[]) =>
      (entries as Stored[]).map(
        (_bean) =>
          (_bean.bean_roast_information as { roaster_machine?: string } | null)
            ?.roaster_machine,
      );
    const beansIn = {
      untouched: ['doomed', 'kept', undefined, 'doomed'],
      changed: ['', 'kept', undefined, ''],
    };
    // A bean reads a roast information stored as null as an empty one.
    const asRead = (machines: (string | undefined)[]) =>
      machines.map((machine) => machine ?? '');
    const storedMachines = () =>
      machinesOf(database.values.get('BEANS') as Stored[]);

    it('takes it out of the beans with one save, then deletes it', async () => {
      await start(seed());

      expect(await run('doomed')).toBe('deleted');

      expect(database.written()).toEqual([
        NOTE,
        'BEANS',
        'ROASTING_MACHINES',
        'DELETION_JOURNAL',
      ]);
      expect(database.values.has(NOTE)).toBeFalse();
      expect(storedMachines()).toEqual(beansIn.changed);
      expect(machinesOf(storages.BEANS.getRawEntries())).toEqual(
        beansIn.changed,
      );
      expect(
        machinesOf((storages.BEANS as UIBeanStorage).getAllEntries()),
      ).toEqual(asRead(beansIn.changed));
      // The beans and their brews stay; only the changed beans count up.
      expect(database.uuids('BEANS')).toEqual(uuidsOf(seed().BEANS));
      expect(database.uuids('BREWS')).toEqual(['brew']);
      expect(
        (database.values.get('BEANS') as Stored[]).map(
          (_bean) => _bean.config.rev,
        ),
      ).toEqual([3, 2, 0, 3]);
      expect(
        (database.values.get('BEANS') as Stored[])[0].bean_roast_information,
      ).toEqual(jasmine.objectContaining({ roast_length: 600 }));
      expect(database.uuids('ROASTING_MACHINES')).toEqual(['kept']);
      expect(inMemory('ROASTING_MACHINES')).toEqual(['kept']);
      expect(database.journal()).toEqual([
        jasmine.objectContaining({
          collection: 'ROASTING_MACHINES',
          uuid: 'doomed',
          rev: 4,
        }),
      ]);
    });

    it('saves only the machines when nothing was roasted on it', async () => {
      await start({ ...seed(), ROASTING_MACHINES: [stored('lonely')] });

      expect(await run('lonely')).toBe('deleted');

      expect(database.written()).toEqual([
        NOTE,
        'ROASTING_MACHINES',
        'DELETION_JOURNAL',
      ]);
      expect(storedMachines()).toEqual(beansIn.untouched);
    });

    it('writes nothing for an unknown one', async () => {
      await start(seed());

      expect(await run('unknown')).toBe('failed');
      expect(await run('')).toBe('failed');

      expect(database.set).not.toHaveBeenCalled();
    });

    for (const unreadable of ['ROASTING_MACHINES', 'BEANS']) {
      it(`changes nothing while ${unreadable} could not be read`, async () => {
        database.unreadable.add(unreadable);
        await start(seed());

        expect(await run('doomed')).toBe(
          unreadable === 'ROASTING_MACHINES' ? 'failed' : 'reported',
        );

        expect(database.set).not.toHaveBeenCalled();
        expect(storedMachines()).toEqual(beansIn.untouched);
        expect(database.uuids('ROASTING_MACHINES')).toEqual(['kept', 'doomed']);
      });
    }

    it('changes nothing while the machines do not take writes although it is known', async () => {
      await start(seed());
      const remove = spyOn(
        storages.ROASTING_MACHINES,
        'removeManyByUUID',
      ).and.resolveTo(false);

      expect(await run('doomed')).toBe('failed');

      expect(remove).toHaveBeenCalledOnceWith([]);
      expect(database.set).not.toHaveBeenCalled();
    });

    it('keeps a note of it while it is changed and deleted, from before the first save', async () => {
      await start(seed());
      const during: unknown[] = [];
      const update: (entries: readonly unknown[]) => Promise<boolean> =
        storages.BEANS.updateMany.bind(storages.BEANS);
      spyOn(storages.BEANS, 'updateMany').and.callFake((entries) => {
        during.push(database.values.get(NOTE));
        return update(entries);
      });
      const machines = storages.ROASTING_MACHINES;
      const remove: (uuids: readonly string[]) => Promise<boolean> =
        machines.removeManyByUUID.bind(machines);
      spyOn(machines, 'removeManyByUUID').and.callFake((uuids) => {
        if (uuids.length > 0) {
          during.push(database.values.get(NOTE));
        }
        return remove(uuids);
      });

      expect(await run('doomed')).toBe('deleted');

      const note = {
        collection: 'ROASTING_MACHINES',
        uuid: 'doomed',
        started_at: jasmine.any(Number),
      };
      expect(during).toEqual([note, note]);
      expect(database.remove).toHaveBeenCalledOnceWith(NOTE);
      expect(database.values.has(NOTE)).toBeFalse();
    });

    it('changes nothing when the note cannot be stored', async () => {
      await start(seed());
      database.failingWrites.add(NOTE);

      expect(await run('doomed')).toBe('failed');

      expect(database.written()).toEqual([NOTE]);
      expect(storedMachines()).toEqual(beansIn.untouched);
      expect(database.uuids('ROASTING_MACHINES')).toEqual(['kept', 'doomed']);
    });

    it('keeps it and its beans when the beans cannot be saved', async () => {
      await start(seed());
      database.failingWrites.add('BEANS');
      // Beans handed out before, as a list on the screen holds them.
      const shown = storages.BEANS.getAllEntries();

      expect(await run('doomed')).toBe('reported');

      expect(database.written()).toEqual([NOTE, 'BEANS']);
      expect(database.values.has(NOTE)).toBeFalse();
      expect(storedMachines()).toEqual(beansIn.untouched);
      expect(machinesOf(storages.BEANS.getRawEntries())).toEqual(
        beansIn.untouched,
      );
      expect(machinesOf(shown)).toEqual(asRead(beansIn.untouched));
      expect(inMemory('ROASTING_MACHINES')).toEqual(['kept', 'doomed']);
      expect(database.values.has('DELETION_JOURNAL')).toBeFalse();
    });

    it('leaves it without beans when only the machines cannot be saved, and deletes it on the next try', async () => {
      await start(seed());
      database.failingWrites.add('ROASTING_MACHINES');

      expect(await run('doomed')).toBe('reported');

      expect(storedMachines()).toEqual(beansIn.changed);
      expect(database.uuids('ROASTING_MACHINES')).toEqual(['kept', 'doomed']);
      expect(inMemory('ROASTING_MACHINES')).toEqual(['kept', 'doomed']);
      expect(database.values.has(NOTE)).toBeFalse();

      database.failingWrites.clear();
      database.set.calls.reset();
      expect(await run('doomed')).toBe('deleted');

      expect(database.written()).toEqual([
        NOTE,
        'ROASTING_MACHINES',
        'DELETION_JOURNAL',
      ]);
      expect(database.uuids('ROASTING_MACHINES')).toEqual(['kept']);
    });

    it('as with the others: the next start deletes it after the command failed and the note could not be removed', async () => {
      await start(seed());
      database.failingWrites.add('ROASTING_MACHINES');
      failRemoving(3);

      expect(await run('doomed')).toBe('reported');

      expect(database.values.has(NOTE)).toBeTrue();

      database.failingWrites.clear();
      await commands.finishInterrupted();

      expect(database.uuids('ROASTING_MACHINES')).toEqual(['kept']);
      expect(storedMachines()).toEqual(beansIn.changed);
      expect(database.values.has(NOTE)).toBeFalse();
    });

    it('takes it out of a bean roasted on it that was added while the note was written', async () => {
      await start(seed());
      database.set.and.callFake((_key: string, value: unknown) => {
        if (_key === NOTE) {
          (storages.BEANS.getRawEntries() as Stored[]).push(
            roast('late', 'doomed'),
          );
          // As the event of an added bean does: the typed beans are built
          // anew.
          (storages.BEANS as unknown as { beans: unknown[] }).beans = [];
        }
        database.values.set(_key, structuredClone(value));
        return Promise.resolve(true);
      });

      expect(await run('doomed')).toBe('deleted');

      expect(storedMachines()).toEqual([...beansIn.changed, '']);
      expect(database.uuids('ROASTING_MACHINES')).toEqual(['kept']);
    });

    it('resolves that it failed instead of rejecting', async () => {
      await start(seed());
      spyOn(storages.BEANS, 'getAllEntries').and.throwError('unexpected');

      await expectAsync(run('doomed')).toBeResolvedTo('failed');

      expect(database.set).not.toHaveBeenCalled();
    });
  });

  describe('a vessel, leaving its brews without one', () => {
    const seed = (): Record<string, Stored[]> => ({
      VESSEL: [stored('kept'), stored('doomed', {}, 4)],
      BREWS: [
        stored('brew-1', { vessel: 'doomed', brew_beverage_quantity: 300 }, 2),
        stored('other', { vessel: 'kept' }, 2),
        stored('older'),
      ],
    });
    const vesselsOf = () =>
      (database.values.get('BREWS') as Stored[]).map(
        (_brew) => _brew.vessel as string | undefined,
      );

    it('takes it out of the brews with one save, then deletes it', async () => {
      await start(seed());

      expect(await commands.deleteVessel('doomed')).toBe('deleted');

      expect(database.written()).toEqual([
        NOTE,
        'BREWS',
        'VESSEL',
        'DELETION_JOURNAL',
      ]);
      expect(vesselsOf()).toEqual(['', 'kept', undefined]);
      // The beverage quantity stays as it was measured.
      expect((database.values.get('BREWS') as Stored[])[0]).toEqual(
        jasmine.objectContaining({ brew_beverage_quantity: 300 }),
      );
      expect(database.uuids('VESSEL')).toEqual(['kept']);
    });

    it('saves only the vessels when no brew has it', async () => {
      await start({ ...seed(), VESSEL: [stored('lonely')] });

      expect(await commands.deleteVessel('lonely')).toBe('deleted');

      expect(database.written()).toEqual([NOTE, 'VESSEL', 'DELETION_JOURNAL']);
    });
  });

  describe('a shared accessory, keeping the brews made with it', () => {
    const named = (uuid: string, ...accessories: string[]) =>
      stored(uuid, { accessories }, 2);
    const seed = (brews: Stored[]): Record<string, Stored[]> => ({
      ACCESSORY: [stored('kept'), stored('doomed', {}, 4)],
      BREWS: brews,
    });
    const brewsNow = () => database.values.get('BREWS') as Stored[];

    it('takes it out of 30,000 brews with one save, then deletes it', async () => {
      await start(
        seed(
          Array.from({ length: 30_000 }, (_, i) =>
            i % 2 === 0
              ? named(`brew-${i}`, 'doomed')
              : named(`brew-${i}`, 'kept', 'doomed'),
          ),
        ),
      );
      expect(commands.accessoryBrewCount('doomed')).toBe(30_000);

      expect(await commands.deleteAccessory('doomed')).toBe('deleted');

      expect(database.written()).toEqual([
        NOTE,
        'BREWS',
        'ACCESSORY',
        'DELETION_JOURNAL',
      ]);
      const [first, second] = brewsNow();
      expect('accessories' in first).toBeFalse();
      expect(second.accessories).toEqual(['kept']);
      expect(brewsNow().length).toBe(30_000);
      expect(
        brewsNow().every(
          (brew, i) =>
            brew.config.uuid === `brew-${i}` &&
            brew.config.rev === 3 &&
            (i % 2 === 0
              ? !('accessories' in brew)
              : (brew.accessories as string[]).join() === 'kept'),
        ),
      ).toBeTrue();
      expect(database.uuids('ACCESSORY')).toEqual(['kept']);
      expect(noted()).toEqual(['doomed']);
      expect(commands.accessoryBrewCount('doomed')).toBe(0);
    });

    it('changes nothing else of a brew that lacks fields and keeps numbers as text', async () => {
      const older = {
        grind_weight: '16,5',
        brew_quantity: '250',
        rating: null as number | null,
        method_of_preparation_tools: ['doomed'],
        from_a_newer_version: { kept: true },
      };
      await start(
        seed([
          stored('older', { ...older, accessories: ['doomed'] }, 2),
          named('other', 'kept'),
        ]),
      );

      expect(await commands.deleteAccessory('doomed')).toBe('deleted');

      const { config, ...rest } = brewsNow()[0];
      expect(rest).toEqual(older);
      expect(config.rev).toBe(3);
      expect(brewsNow()[1]).toEqual(named('other', 'kept'));
    });

    it('leaves both of two brews that share a uuid as they are, and is deleted', async () => {
      const twins = [
        stored('twin', { accessories: ['doomed'], note: 'first' }, 2),
        stored('twin', { accessories: ['doomed'], note: 'second' }, 2),
      ];
      await start(seed([...twins, named('single', 'doomed')]));

      expect(await commands.deleteAccessory('doomed')).toBe('deleted');

      expect(brewsNow().slice(0, 2)).toEqual(twins);
      expect('accessories' in brewsNow()[2]).toBeFalse();
      expect(database.uuids('ACCESSORY')).toEqual(['kept']);
    });

    it('keeps it and its brews when the brews cannot be saved', async () => {
      const brews = [named('brew', 'doomed')];
      await start(seed(brews));
      database.failingWrites.add('BREWS');

      expect(await commands.deleteAccessory('doomed')).toBe('reported');

      expect(database.uuids('ACCESSORY')).toEqual(['kept', 'doomed']);
      expect(brewsNow()).toEqual(brews);
      expect(storages.BREWS.getRawEntries()).toEqual(brews);
      expect(database.values.has(NOTE)).toBeFalse();
    });

    it('is deleted at the next start when the app ended after its brews were saved', async () => {
      await start(seed([named('brew', 'doomed')]));
      // The app ends before the accessory is removed.
      const removing = storages.ACCESSORY.applyChanges.bind(storages.ACCESSORY);
      spyOn(storages.ACCESSORY, 'applyChanges').and.callFake((changes) =>
        changes.remove?.length
          ? new Promise(() => undefined)
          : removing(changes),
      );
      void commands.deleteAccessory('doomed');
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect('accessories' in brewsNow()[0]).toBeFalse();
      expect(database.uuids('ACCESSORY')).toEqual(['kept', 'doomed']);
      expect(database.values.has(NOTE)).toBeTrue();
      (storages.ACCESSORY.applyChanges as jasmine.Spy).and.callFake(removing);

      await commands.finishInterrupted();

      expect(database.uuids('ACCESSORY')).toEqual(['kept']);
      expect(database.uuids('BREWS')).toEqual(['brew']);
      expect(database.values.has(NOTE)).toBeFalse();
    });
  });

  describe('a reference curve, leaving its brews without a reference', () => {
    const against = (type: string, uuid: string) => ({
      reference_flow_profile: { type, uuid },
    });
    const seed = (): Record<string, Stored[]> => ({
      GRAPH: [stored('kept'), stored('doomed', {}, 4)],
      BREWS: [
        stored(
          'brew-1',
          { ...against('GRAPH', 'doomed'), grind_weight: 18 },
          2,
        ),
        stored('other', against('GRAPH', 'kept'), 2),
        // A brew of the same uuid as reference is another brew's curve.
        stored('brew-ref', against('BREW', 'doomed'), 2),
        stored('older'),
      ],
    });
    const referencesOf = () =>
      (database.values.get('BREWS') as Stored[]).map(
        (_brew) => _brew.reference_flow_profile,
      );

    it('sets the brews to no reference with one save, then deletes it', async () => {
      await start(seed());

      expect(await commands.deleteGraph('doomed')).toBe('deleted');

      expect(database.written()).toEqual([
        NOTE,
        'BREWS',
        'GRAPH',
        'DELETION_JOURNAL',
      ]);
      expect(referencesOf()).toEqual([
        { type: 'NONE', uuid: '' },
        { type: 'GRAPH', uuid: 'kept' },
        { type: 'BREW', uuid: 'doomed' },
        undefined,
      ]);
      expect((database.values.get('BREWS') as Stored[])[0]).toEqual(
        jasmine.objectContaining({ grind_weight: 18 }),
      );
      expect(database.uuids('GRAPH')).toEqual(['kept']);
    });

    it('saves only the curves when no brew was brewed against it', async () => {
      await start({ ...seed(), GRAPH: [stored('lonely')] });

      expect(await commands.deleteGraph('lonely')).toBe('deleted');

      expect(database.written()).toEqual([NOTE, 'GRAPH', 'DELETION_JOURNAL']);
    });
  });

  describe('a water, keeping the brews made with it', () => {
    const made = (uuid: string, water: string) =>
      stored(uuid, { water, grind_weight: 18 }, 2);
    const seed = (): Record<string, Stored[]> => ({
      MILL: [],
      PREPARATION: [],
      GREEN_BEANS: [],
      BEANS: [],
      WATER: [stored('kept'), stored('doomed', {}, 4)],
      BREWS: [
        made('brew-1', 'doomed'),
        made('other', 'kept'),
        // Older brews may lack the water.
        stored('older'),
        made('brew-2', 'doomed'),
      ],
    });
    const run = (uuid: string) => commands.deleteWater(uuid);
    const watersOf = (entries: readonly unknown[]) =>
      (entries as Stored[]).map((_brew) => _brew.water as string | undefined);
    const brewsIn = {
      untouched: ['doomed', 'kept', undefined, 'doomed'],
      changed: ['', 'kept', undefined, ''],
    };
    // A typed brew has an empty water where the stored one has none.
    const typed = (waters: (string | undefined)[]) =>
      waters.map((_water) => _water ?? '');
    const storedWaters = () =>
      watersOf(database.values.get('BREWS') as Stored[]);

    it('takes it out of the brews with one save, then deletes it', async () => {
      await start(seed());

      expect(await run('doomed')).toBe('deleted');

      expect(database.written()).toEqual([
        NOTE,
        'BREWS',
        'WATER',
        'DELETION_JOURNAL',
      ]);
      expect(database.values.has(NOTE)).toBeFalse();
      expect(storedWaters()).toEqual(brewsIn.changed);
      expect(watersOf(storages.BREWS.getRawEntries())).toEqual(brewsIn.changed);
      expect(
        watersOf((storages.BREWS as UIBrewStorage).getAllEntries()),
      ).toEqual(typed(brewsIn.changed));
      // The brews stay; only the changed brews count up.
      expect(database.uuids('BREWS')).toEqual(uuidsOf(seed().BREWS));
      expect(
        (database.values.get('BREWS') as Stored[]).map(
          (_brew) => _brew.config.rev,
        ),
      ).toEqual([3, 2, 0, 3]);
      expect((database.values.get('BREWS') as Stored[])[0]).toEqual(
        jasmine.objectContaining({ grind_weight: 18 }),
      );
      expect(database.uuids('WATER')).toEqual(['kept']);
      expect(inMemory('WATER')).toEqual(['kept']);
      expect(database.journal()).toEqual([
        jasmine.objectContaining({
          collection: 'WATER',
          uuid: 'doomed',
          rev: 4,
        }),
      ]);
    });

    it('saves only the waters when no brew was made with it', async () => {
      await start({ ...seed(), WATER: [stored('lonely')] });

      expect(await run('lonely')).toBe('deleted');

      expect(database.written()).toEqual([NOTE, 'WATER', 'DELETION_JOURNAL']);
      expect(storedWaters()).toEqual(brewsIn.untouched);
    });

    it('writes nothing for an unknown one', async () => {
      await start(seed());

      expect(await run('unknown')).toBe('failed');
      expect(await run('')).toBe('failed');

      expect(database.set).not.toHaveBeenCalled();
    });

    for (const unreadable of ['WATER', 'BREWS']) {
      it(`changes nothing while ${unreadable} could not be read`, async () => {
        database.unreadable.add(unreadable);
        await start(seed());

        expect(await run('doomed')).toBe(
          unreadable === 'WATER' ? 'failed' : 'reported',
        );

        expect(database.set).not.toHaveBeenCalled();
        expect(storedWaters()).toEqual(brewsIn.untouched);
        expect(database.uuids('WATER')).toEqual(['kept', 'doomed']);
      });
    }

    it('changes nothing while the waters do not take writes although it is known', async () => {
      await start(seed());
      const remove = spyOn(storages.WATER, 'removeManyByUUID').and.resolveTo(
        false,
      );

      expect(await run('doomed')).toBe('failed');

      expect(remove).toHaveBeenCalledOnceWith([]);
      expect(database.set).not.toHaveBeenCalled();
    });

    it('keeps a note of it while it is changed and deleted, from before the first save', async () => {
      await start(seed());
      const during: unknown[] = [];
      const update: (entries: readonly unknown[]) => Promise<boolean> =
        storages.BREWS.updateMany.bind(storages.BREWS);
      spyOn(storages.BREWS, 'updateMany').and.callFake((entries) => {
        during.push(database.values.get(NOTE));
        return update(entries);
      });
      const waters = storages.WATER;
      const remove: (uuids: readonly string[]) => Promise<boolean> =
        waters.removeManyByUUID.bind(waters);
      spyOn(waters, 'removeManyByUUID').and.callFake((uuids) => {
        if (uuids.length > 0) {
          during.push(database.values.get(NOTE));
        }
        return remove(uuids);
      });

      expect(await run('doomed')).toBe('deleted');

      const note = {
        collection: 'WATER',
        uuid: 'doomed',
        started_at: jasmine.any(Number),
      };
      expect(during).toEqual([note, note]);
      expect(database.remove).toHaveBeenCalledOnceWith(NOTE);
      expect(database.values.has(NOTE)).toBeFalse();
    });

    it('changes nothing when the note cannot be stored', async () => {
      await start(seed());
      database.failingWrites.add(NOTE);

      expect(await run('doomed')).toBe('failed');

      expect(database.written()).toEqual([NOTE]);
      expect(storedWaters()).toEqual(brewsIn.untouched);
      expect(database.uuids('WATER')).toEqual(['kept', 'doomed']);
    });

    it('keeps it and its brews when the brews cannot be saved', async () => {
      await start(seed());
      database.failingWrites.add('BREWS');
      // Brews handed out before, as a list on the screen holds them.
      const shown = storages.BREWS.getAllEntries();

      expect(await run('doomed')).toBe('reported');

      expect(database.written()).toEqual([NOTE, 'BREWS']);
      expect(database.values.has(NOTE)).toBeFalse();
      expect(storedWaters()).toEqual(brewsIn.untouched);
      expect(watersOf(storages.BREWS.getRawEntries())).toEqual(
        brewsIn.untouched,
      );
      expect(watersOf(shown)).toEqual(typed(brewsIn.untouched));
      expect(inMemory('WATER')).toEqual(['kept', 'doomed']);
      expect(database.values.has('DELETION_JOURNAL')).toBeFalse();
    });

    it('leaves it without brews when only the waters cannot be saved, and deletes it on the next try', async () => {
      await start(seed());
      database.failingWrites.add('WATER');

      expect(await run('doomed')).toBe('reported');

      expect(storedWaters()).toEqual(brewsIn.changed);
      expect(database.uuids('WATER')).toEqual(['kept', 'doomed']);
      expect(inMemory('WATER')).toEqual(['kept', 'doomed']);
      expect(database.values.has(NOTE)).toBeFalse();

      database.failingWrites.clear();
      database.set.calls.reset();
      expect(await run('doomed')).toBe('deleted');

      expect(database.written()).toEqual([NOTE, 'WATER', 'DELETION_JOURNAL']);
      expect(database.uuids('WATER')).toEqual(['kept']);
    });

    it('as with the others: the next start deletes it after the command failed and the note could not be removed', async () => {
      await start(seed());
      database.failingWrites.add('WATER');
      failRemoving(3);

      expect(await run('doomed')).toBe('reported');

      expect(database.values.has(NOTE)).toBeTrue();

      database.failingWrites.clear();
      await commands.finishInterrupted();

      expect(database.uuids('WATER')).toEqual(['kept']);
      expect(storedWaters()).toEqual(brewsIn.changed);
      expect(database.values.has(NOTE)).toBeFalse();
    });

    it('takes it out of a brew made with it that was added while the note was written', async () => {
      await start(seed());
      database.set.and.callFake((_key: string, value: unknown) => {
        if (_key === NOTE) {
          (storages.BREWS.getRawEntries() as Stored[]).push(
            made('late', 'doomed'),
          );
          // As the event of an added brew does: the typed brews are built
          // anew.
          (storages.BREWS as unknown as { brews: unknown[] }).brews = [];
        }
        database.values.set(_key, structuredClone(value));
        return Promise.resolve(true);
      });

      expect(await run('doomed')).toBe('deleted');

      expect(storedWaters()).toEqual([...brewsIn.changed, '']);
      expect(database.uuids('WATER')).toEqual(['kept']);
    });

    it('resolves that it failed instead of rejecting', async () => {
      await start(seed());
      spyOn(storages.BREWS, 'getRawEntries').and.throwError('unexpected');

      await expectAsync(run('doomed')).toBeResolvedTo('failed');

      expect(database.set).not.toHaveBeenCalled();
    });
  });

  // Building a Brew for each of 30,000 entries freezes the app.
  for (const { command, key, brew } of [
    { command: 'deleteWater', key: 'WATER', brew: { water: 'doomed' } },
    { command: 'deleteVessel', key: 'VESSEL', brew: { vessel: 'doomed' } },
    {
      command: 'deleteAccessory',
      key: 'ACCESSORY',
      brew: { accessories: ['doomed'] },
    },
    {
      command: 'deleteGraph',
      key: 'GRAPH',
      brew: { reference_flow_profile: { type: 'GRAPH', uuid: 'doomed' } },
    },
  ] as const) {
    it(`${command} does not build the brews, nor stumble over a damaged one`, async () => {
      await start({
        [key]: [stored('doomed')],
        BREWS: [stored('brew-1', brew, 2), null, stored('other')],
      });
      const built = spyOn(storages.BREWS, 'getAllEntries').and.callThrough();

      expect(await commands[command]('doomed')).toBe('deleted');

      expect(built).not.toHaveBeenCalled();
      expect(JSON.stringify(database.values.get('BREWS'))).not.toContain(
        'doomed',
      );
      expect(database.uuids(key)).toEqual([]);
    });
  }

  describe('a brew, on which nothing depends', () => {
    const seed = (): Record<string, Stored[]> => ({
      BREWS: [stored('kept'), stored('doomed', { grind_weight: 18 }, 4)],
    });
    const run = (uuid: string) => commands.deleteBrew(uuid);

    it('deletes it with one save, under a note', async () => {
      await start(seed());
      const during: unknown[] = [];
      const brews = storages.BREWS;
      const remove: (uuids: readonly string[]) => Promise<boolean> =
        brews.removeManyByUUID.bind(brews);
      spyOn(brews, 'removeManyByUUID').and.callFake((uuids) => {
        if (uuids.length > 0) {
          during.push(database.values.get(NOTE));
        }
        return remove(uuids);
      });

      expect(await run('doomed')).toBe('deleted');

      expect(during).toEqual([
        {
          collection: 'BREWS',
          uuid: 'doomed',
          started_at: jasmine.any(Number),
        },
      ]);
      expect(database.written()).toEqual([NOTE, 'BREWS', 'DELETION_JOURNAL']);
      expect(database.uuids('BREWS')).toEqual(['kept']);
      expect(inMemory('BREWS')).toEqual(['kept']);
      expect(noted()).toEqual(['doomed']);
      expect(database.values.has(NOTE)).toBeFalse();
    });

    it('writes nothing for an unknown one', async () => {
      await start(seed());

      expect(await run('unknown')).toBe('failed');
      expect(await run('')).toBe('failed');

      expect(database.set).not.toHaveBeenCalled();
    });

    it('deletes nothing when the note cannot be stored', async () => {
      await start(seed());
      database.failingWrites.add(NOTE);

      expect(await run('doomed')).toBe('failed');

      expect(database.written()).toEqual([NOTE]);
      expect(database.uuids('BREWS')).toEqual(['kept', 'doomed']);
    });

    it('keeps it when the brews cannot be saved', async () => {
      await start(seed());
      database.failingWrites.add('BREWS');

      expect(await run('doomed')).toBe('reported');

      expect(database.uuids('BREWS')).toEqual(['kept', 'doomed']);
      expect(inMemory('BREWS')).toEqual(['kept', 'doomed']);
      expect(database.values.has(NOTE)).toBeFalse();
      expect(database.values.has('DELETION_JOURNAL')).toBeFalse();
    });

    it('is deleted at the next start when the app did not return', async () => {
      database.values.set(NOTE, {
        collection: 'BREWS',
        uuid: 'doomed',
        started_at: Date.now() - 60_000,
      });
      await start(seed());

      await commands.finishInterrupted();

      expect(database.uuids('BREWS')).toEqual(['kept']);
      expect(noted()).toEqual(['doomed']);
      expect(database.values.has(NOTE)).toBeFalse();
    });
  });

  describe('a deletion the app did not return from, at the next start', () => {
    const KINDS: {
      key: string;
      dependentKey: string;
      fields: (of: string) => Record<string, unknown>;
    }[] = [
      { key: 'BEANS', dependentKey: 'BREWS', fields: (bean) => ({ bean }) },
      { key: 'MILL', dependentKey: 'BREWS', fields: (mill) => ({ mill }) },
      {
        key: 'PREPARATION',
        dependentKey: 'BREWS',
        fields: (method_of_preparation) => ({ method_of_preparation }),
      },
      {
        key: 'GREEN_BEANS',
        dependentKey: 'BEANS',
        fields: (bean_uuid) => ({ bean_roast_information: { bean_uuid } }),
      },
      {
        key: 'ROASTING_MACHINES',
        dependentKey: 'BEANS',
        fields: (roaster_machine) => ({
          bean_roast_information: { roaster_machine },
        }),
      },
      { key: 'WATER', dependentKey: 'BREWS', fields: (water) => ({ water }) },
      {
        key: 'ACCESSORY',
        dependentKey: 'BREWS',
        fields: (accessory) => ({ accessories: [accessory] }),
      },
    ];
    const STARTED = Date.now() - 60_000;
    const DAY = 24 * 60 * 60 * 1000;
    const AGES: [age: string, ms: number, deleted: boolean][] = [
      ['0 ms', 0, true],
      ['just under 24 hours', DAY - 1, true],
      ['exactly 24 hours', DAY, true],
      ['just over 24 hours', DAY + 1, false],
    ];
    const pending = (collection: string, started_at = STARTED) => ({
      collection,
      uuid: 'doomed',
      started_at,
    });
    const restoredAt = (last_restore_at: unknown) => ({
      last_restore_at,
      source: 'import',
      record_count: 2,
    });

    for (const { key, dependentKey, fields } of KINDS) {
      const dependent = (uuid: string, of: string) =>
        stored(uuid, fields(of), 1);
      /** The entry the note names, another one and what depends on them. */
      const startWith = (
        dependents: Stored[],
        note: unknown = pending(key),
      ) => {
        database.values.set(NOTE, note);
        return start({
          BEANS: [],
          MILL: [],
          PREPARATION: [],
          GREEN_BEANS: [],
          ROASTING_MACHINES: [],
          WATER: [],
          ACCESSORY: [],
          BREWS: [],
          [key]: [stored('kept'), stored('doomed', {}, 4)],
          [dependentKey]: dependents,
        });
      };
      const nothingDeleted = (dependents: number) => {
        expect(database.set).not.toHaveBeenCalled();
        expect(database.uuids(key)).toEqual(['kept', 'doomed']);
        expect(inMemory(key)).toEqual(['kept', 'doomed']);
        expect(database.uuids(dependentKey).length).toBe(dependents);
        expect(inMemory(dependentKey).length).toBe(dependents);
        expect(database.values.has('DELETION_JOURNAL')).toBeFalse();
      };

      describe(`of an entry of ${key}`, () => {
        it('deletes the entry nothing depends on any more and notes it once', async () => {
          await startWith([dependent('other', 'kept')]);
          // An import from before the deletion does not matter.
          database.values.set('LAST_RESTORE', restoredAt(STARTED - 1));

          await commands.finishInterrupted();

          expect(database.written()).toEqual([key, 'DELETION_JOURNAL']);
          expect(database.uuids(key)).toEqual(['kept']);
          expect(inMemory(key)).toEqual(['kept']);
          expect(database.uuids(dependentKey)).toEqual(['other']);
          expect(database.journal()).toEqual([
            jasmine.objectContaining({
              collection: key,
              uuid: 'doomed',
              rev: 4,
            }),
          ]);
          expect(database.values.has(NOTE)).toBeFalse();
        });

        it('deletes nothing while something still depends on the entry, and forgets the note', async () => {
          await startWith([
            dependent('other', 'kept'),
            dependent('left', 'doomed'),
          ]);

          await commands.finishInterrupted();

          nothingDeleted(2);
          expect(database.values.has(NOTE)).toBeFalse();

          // Not at a later start either, once nothing depends on it.
          await storages[dependentKey].removeManyByUUID(['left']);
          database.set.calls.reset();
          await commands.finishInterrupted();

          expect(database.set).not.toHaveBeenCalled();
          expect(database.uuids(key)).toEqual(['kept', 'doomed']);
        });

        it('does nothing when the entry is gone already', async () => {
          await startWith([], { ...pending(key), uuid: 'gone' });

          await commands.finishInterrupted();

          nothingDeleted(0);
          expect(database.values.has(NOTE)).toBeFalse();
        });

        const IMPORTS: [when: string, at: unknown][] = [
          ['at the same moment', STARTED],
          ['later', STARTED + 1],
          ['at an unknown time', 'unknown'],
        ];
        for (const [when, at] of IMPORTS) {
          it(`deletes nothing after an import ${when}`, async () => {
            await startWith([]);
            database.values.set('LAST_RESTORE', restoredAt(at));

            await commands.finishInterrupted();

            nothingDeleted(0);
            expect(database.values.has(NOTE)).toBeFalse();
          });
        }

        it('deletes nothing when restoring a backup failed at this start, nor at the next one', async () => {
          await startWith([]);
          restoreAtStartFailed = true;

          await commands.finishInterrupted();

          nothingDeleted(0);
          expect(database.values.has(NOTE)).toBeFalse();

          restoreAtStartFailed = false;
          await commands.finishInterrupted();

          nothingDeleted(0);
        });

        it('deletes nothing when the note cannot be removed', async () => {
          await startWith([]);
          database.failingWrites.add(NOTE);

          await expectAsync(commands.finishInterrupted()).toBeResolved();

          nothingDeleted(0);
        });

        it('deletes nothing when the note was written after now', async () => {
          await startWith([], pending(key, Date.now() + 60_000));

          await commands.finishInterrupted();

          nothingDeleted(0);
          expect(database.values.has(NOTE)).toBeFalse();
        });

        for (const [age, ms, deleted] of AGES) {
          it(`deletes ${deleted ? 'the entry' : 'nothing'} when the note is ${age} old`, async () => {
            await startWith([]);
            spyOn(Date, 'now').and.returnValue(STARTED + ms);

            await commands.finishInterrupted();

            if (deleted) {
              expect(database.uuids(key)).toEqual(['kept']);
              expect(noted()).toEqual(['doomed']);
            } else {
              nothingDeleted(0);
            }
            expect(database.values.has(NOTE)).toBeFalse();
          });
        }

        for (const unreadable of [NOTE, 'LAST_RESTORE']) {
          it(`deletes nothing when ${unreadable} cannot be read`, async () => {
            await startWith([]);
            database.unreadable.add(unreadable);

            await expectAsync(commands.finishInterrupted()).toBeResolved();

            nothingDeleted(0);
          });
        }

        it('deletes nothing while the collection does not take writes', async () => {
          database.unreadable.add(key);
          await startWith([]);

          await commands.finishInterrupted();

          expect(database.set).not.toHaveBeenCalled();
          expect(database.uuids(key)).toEqual(['kept', 'doomed']);
          expect(database.values.has(NOTE)).toBeFalse();
        });
      });
    }

    const INVALID: unknown[] = [
      'doomed',
      7,
      [],
      {},
      { ...pending('SETTINGS') },
      { ...pending('UNKNOWN') },
      { ...pending('BEANS'), uuid: 7 },
      { ...pending('BEANS'), uuid: undefined },
      { ...pending('BEANS'), started_at: String(STARTED) },
      { ...pending('BEANS'), started_at: NaN },
      { ...pending('BEANS'), started_at: undefined },
    ];
    for (const note of INVALID) {
      it(`drops the invalid note ${JSON.stringify(note)}`, async () => {
        database.values.set(NOTE, note);
        await start({ BEANS: [stored('doomed'), stored('7')], BREWS: [] });

        await commands.finishInterrupted();

        expect(database.set).not.toHaveBeenCalled();
        expect(database.uuids('BEANS')).toEqual(['doomed', '7']);
        expect(database.values.has(NOTE)).toBeFalse();
      });
    }

    it('writes and removes nothing without a note', async () => {
      await start({ BEANS: [stored('doomed')], BREWS: [] });

      await commands.finishInterrupted();

      expect(database.set).not.toHaveBeenCalled();
      expect(database.remove).not.toHaveBeenCalled();
    });
  });
});
