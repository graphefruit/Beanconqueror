import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Bean } from '../../../classes/bean/bean';
import { Settings } from '../../../classes/settings/settings';
import { BEAN_FREEZING_STORAGE_ENUM } from '../../../enums/beans/beanFreezingStorage';
import { IBean } from '../../../interfaces/bean/iBean';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UILog } from '../../../services/uiLog';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { SettingsCommands } from '../../settings/settings-commands';
import { BeanCommands } from '../bean-commands';
import { BeanFreezeCommands } from '../bean-freeze-commands';
import { BeanUsage, BeanUsageStore } from '../bean-usage.store';
import { BeanStore } from '../bean.store';
import { PackGroupCommands } from '../pack-group-commands';
import { PackGroupStore } from '../pack-group.store';

function newBean(fields: Record<string, unknown> = {}): IBean {
  const bean = new Bean();
  Object.assign(bean, { name: 'Kiambu AA', weight: 250 }, fields);
  return JSON.parse(JSON.stringify(bean)) as IBean;
}

function storedBean(uuid: string, fields: Record<string, unknown> = {}): IBean {
  const bean = newBean(fields);
  bean.config.uuid = uuid;
  bean.config.unix_timestamp = 1_700_000_000;
  return bean;
}

const SELF_ROASTED = { bean_roast_information: { bean_uuid: 'green' } };

describe('PackGroupCommands', () => {
  let db: MemoryDatabase;
  let commands: PackGroupCommands;
  let usage: ReturnType<typeof signal<Map<string, BeanUsage>>>;

  const beans = () => db.entries<IBean>('BEANS');
  const bean = (uuid: string) => db.entry<IBean>('BEANS', uuid);
  const group = (uuid: string) => bean(uuid)?.packGroupId;
  const groups = (...uuids: string[]) => uuids.map(group);
  const hearts = (...uuids: string[]) =>
    uuids.map((uuid) => bean(uuid)?.favourite);
  const declined = () =>
    db.entries<ISettings>('SETTINGS')[0].bean_pack_suggestions_declined;
  /** How often the beans were written while `action` ran. */
  const writesOf = async (action: () => Promise<unknown>) => {
    const before = db.writes('BEANS');
    await action();
    return db.writes('BEANS') - before;
  };

  async function start(
    stored: readonly IBean[],
    declinedBefore: readonly string[] = [],
  ): Promise<void> {
    db.values.set('BEANS', stored);
    const settings = new Settings();
    settings.bean_pack_suggestions_declined = [...declinedBefore];
    db.values.set('SETTINGS', [JSON.parse(JSON.stringify(settings))]);
    await TestBed.inject(UIBeanStorage).initializeStorage();
    await TestBed.inject(UISettingsStorage).initializeStorage();
    commands = TestBed.inject(PackGroupCommands);
    await TestBed.inject(UISettingsStorage).storageReady();
    await TestBed.inject(BeanStore).change(() => ({}));
  }

  beforeEach(() => {
    db = new MemoryDatabase();
    usage = signal(new Map<string, BeanUsage>());
    TestBed.configureTestingModule({
      providers: [
        ...db.providers(),
        { provide: BeanUsageStore, useValue: { usage } },
      ],
    });
  });

  describe('declineName', () => {
    it('writes the name to the settings, never the beans, and takes it out again', async () => {
      await start([storedBean('a'), storedBean('b')], ['bag:a', 'bag:gone']);

      const writes = await writesOf(async () =>
        expect(await commands.declineName('kiambu aa|nord')).toBeTrue(),
      );

      expect(writes).toBe(0);
      // What names a bean that is gone falls away with the same write.
      expect(declined()).toEqual(['bag:a', 'name:kiambu aa|nord']);
      expect(await commands.declineName('kiambu aa|nord', true)).toBeTrue();
      expect(declined()).toEqual(['bag:a']);
    });

    it('tells that it was not saved', async () => {
      await start([storedBean('a')]);
      spyOn(TestBed.inject(SettingsCommands), 'change').and.resolveTo(false);

      expect(await commands.declineName('kiambu aa|nord')).toBeFalse();
      expect(declined()).toEqual([]);
    });
  });

  describe('join', () => {
    it('joins two bags with one save, and a third one to them', async () => {
      await start([storedBean('a'), storedBean('b'), storedBean('c')]);

      expect(await writesOf(() => commands.join(['b'], 'a'))).toBe(1);

      const id = group('a');
      expect(id).toBeTruthy();
      expect(groups('a', 'b', 'c')).toEqual([id, id, '']);
      expect(await writesOf(() => commands.join(['a', 'c']))).toBe(1);
      expect(groups('a', 'b', 'c')).toEqual([id, id, id]);
      const store = TestBed.inject(PackGroupStore);
      expect(store.groups().get(id)?.length).toBe(3);
    });

    it('moves all bags of the other group into the one it started from', async () => {
      await start([
        storedBean('a', { packGroupId: 'one' }),
        storedBean('b', { packGroupId: 'one' }),
        storedBean('c', { packGroupId: 'two' }),
        storedBean('d', { packGroupId: 'two' }),
      ]);

      await commands.join(['a'], 'c');

      expect(groups('a', 'b', 'c', 'd')).toEqual(['two', 'two', 'two', 'two']);
    });

    it('no longer suggests what was left out, until that is taken back', async () => {
      await start([storedBean('a'), storedBean('b'), storedBean('c')]);

      const done = await commands.join(['b'], 'a', ['c']);

      expect(declined()).toEqual(['bag:c']);
      await commands.undo(done);
      expect(groups('a', 'b')).toEqual(['', '']);
      expect(declined()).toEqual([]);
    });

    it('takes a bag with all its portions', async () => {
      await start([
        storedBean('bag', { frozenGroupId: 'portions' }),
        storedBean('p1', {
          frozenGroupId: 'portions',
          frozenDate: '2026-12-01',
        }),
        storedBean('b', { packGroupId: 'packs' }),
      ]);

      await commands.join(['p1', 'b']);

      expect(groups('bag', 'p1', 'b')).toEqual(['packs', 'packs', 'packs']);
    });

    it('makes one bag of portions stored with different groups', async () => {
      await start([
        storedBean('p1', { frozenGroupId: 'portions', packGroupId: null }),
        storedBean('p2', { frozenGroupId: 'portions', packGroupId: 7 }),
        storedBean('p3', { frozenGroupId: 'portions', packGroupId: 'two' }),
        storedBean('b'),
      ]);

      await commands.join(['b'], 'p1');

      // The number is read as its text, so p2 is right as it is stored.
      expect(groups('p1', 'p2', 'p3', 'b').map(String)).toEqual(
        Array(4).fill('7'),
      );
    });

    it('gives a heart one has to all in stock', async () => {
      await start([
        storedBean('a', { favourite: true }),
        storedBean('b'),
        storedBean('old', { finished: true }),
      ]);

      const done = await commands.join(['b', 'old'], 'a');

      expect(hearts('a', 'b', 'old')).toEqual([true, true, false]);
      await commands.undo(done);
      expect(hearts('a', 'b', 'old')).toEqual([true, false, false]);
    });

    it('does not spread the heart of an archived bag', async () => {
      await start([
        storedBean('old', { favourite: true, finished: true }),
        storedBean('b'),
      ]);

      await commands.join(['b'], 'old');

      expect(hearts('old', 'b')).toEqual([true, false]);
    });

    it('refuses a bean the user roasted', async () => {
      await start([storedBean('a'), storedBean('own', SELF_ROASTED)]);

      const writes = await writesOf(async () =>
        expect(await commands.join(['own'], 'a')).toBeUndefined(),
      );

      expect(writes).toBe(0);
    });

    it('saves nothing when a bean was deleted meanwhile and one bag is left', async () => {
      await start([storedBean('a'), storedBean('b'), storedBean('c')]);
      const deleted = TestBed.inject(BeanStore).remove('b');

      expect(await commands.join(['b'], 'a')).toBeUndefined();
      expect(await commands.join(['a', 'c'], 'b')).toBeUndefined();

      await deleted;
      expect(groups('a', 'c')).toEqual(['', '']);
    });

    it('allows suggestions for the bags joined again, and takes that back', async () => {
      await start(
        [storedBean('a'), storedBean('b'), storedBean('c')],
        ['name:kiambu', 'bag:a', 'bag:c', 'bag:gone'],
      );

      const done = await commands.join(['b'], 'a');
      expect(declined()).toEqual(['name:kiambu', 'bag:c']);

      await commands.undo(done);
      expect(declined()).toEqual(['name:kiambu', 'bag:c', 'bag:a']);
    });
  });

  describe('taking out and separating', () => {
    const packs = (...uuids: string[]) =>
      uuids.map((uuid) => storedBean(uuid, { packGroupId: 'packs' }));

    it('takes one bag out of three and declines to suggest it', async () => {
      await start(packs('a', 'b', 'c'));

      expect(await writesOf(() => commands.takeOut('a'))).toBe(1);

      expect(groups('a', 'b', 'c')).toEqual(['', 'packs', 'packs']);
      expect(declined()).toEqual(['bag:a']);
    });

    it('takes the group from the last bag as well, with one save', async () => {
      await start(packs('a', 'b'));

      expect(await writesOf(() => commands.takeOut('a'))).toBe(1);

      expect(groups('a', 'b')).toEqual(['', '']);
      expect(declined()).toEqual(['bag:a']);
    });

    it('separates all bags with one save and takes it back with one', async () => {
      await start([
        ...packs('a', 'b'),
        storedBean('p1', { packGroupId: 'packs', frozenGroupId: 'portions' }),
        storedBean('p2', { packGroupId: 'packs', frozenGroupId: 'portions' }),
      ]);
      let done;

      expect(
        await writesOf(async () => (done = await commands.separate('packs'))),
      ).toBe(1);
      expect(groups('a', 'b', 'p1', 'p2')).toEqual(['', '', '', '']);
      expect(declined()).toEqual(['bag:a', 'bag:b', 'bag:portions']);

      expect(await writesOf(() => commands.undo(done))).toBe(1);
      expect(groups('a', 'b', 'p1', 'p2')).toEqual(Array(4).fill('packs'));
      expect(declined()).toEqual([]);
    });

    it('keeps a bag in the group that an older app took from its portions', async () => {
      await start([
        storedBean('bag', { packGroupId: 'packs' }),
        storedBean('p1', { packGroupId: 'packs', frozenGroupId: 'portions' }),
        storedBean('b', { packGroupId: 'packs' }),
      ]);

      await commands.takeOut('p1');

      expect(groups('bag', 'p1', 'b')).toEqual(['packs', '', 'packs']);
    });

    it('saves nothing without a group of two bags', async () => {
      await start([storedBean('a', { packGroupId: 'left' })]);

      const writes = await writesOf(async () => {
        expect(await commands.takeOut('a')).toBeUndefined();
        expect(await commands.separate('left')).toBeUndefined();
        expect(await commands.takeOut('gone')).toBeUndefined();
      });

      expect(writes).toBe(0);
    });
  });

  describe('buyAgain', () => {
    it('stores the new bag in the group of the bag before, with one save', async () => {
      await start([
        storedBean('bag', { frozenGroupId: 'portions', favourite: true }),
        storedBean('p1', { frozenGroupId: 'portions' }),
      ]);
      let done;

      expect(
        await writesOf(
          async () => (done = await commands.buyAgain('p1', newBean(), true)),
        ),
      ).toBe(1);

      const bought = done.bought.config.uuid;
      const id = group('bag');
      expect(id).toBeTruthy();
      expect(groups('bag', 'p1', bought)).toEqual([id, id, id]);
      expect(hearts('bag', 'p1', bought)).toEqual([true, true, true]);
      expect(declined()).toEqual([]);

      expect(
        await writesOf(async () =>
          expect(await commands.undo(done)).toBe('undone'),
        ),
      ).toBe(1);
      expect(beans().length).toBe(2);
      expect(groups('bag', 'p1')).toEqual(['', '']);
      expect(hearts('bag', 'p1')).toEqual([true, false]);
    });

    it('keeps the new bag on its own card and declines to suggest it', async () => {
      await start([storedBean('a', { favourite: true })]);

      const done = await commands.buyAgain(
        'a',
        newBean({ packGroupId: 'typed' }),
        false,
      );

      const bought = done.bought.config.uuid;
      expect(groups('a', bought)).toEqual(['', '']);
      expect(hearts('a', bought)).toEqual([true, false]);
      expect(declined()).toEqual([`bag:${bought}`]);

      await commands.undo(done);
      expect(beans().length).toBe(1);
      expect(declined()).toEqual([]);
    });

    it('gives a bag that is frozen at once an id', async () => {
      await start([storedBean('a')]);

      const done = await commands.buyAgain(
        'a',
        newBean({ frozenDate: '2026-12-20T09:00:00.000Z' }),
        true,
      );

      expect(done.bought.frozenId).toBeTruthy();
    });

    it('saves nothing without the bag before, or one the user roasted', async () => {
      await start([storedBean('own', SELF_ROASTED)]);

      const writes = await writesOf(async () => {
        expect(
          await commands.buyAgain('gone', newBean(), true),
        ).toBeUndefined();
        expect(
          await commands.buyAgain('gone', newBean(), false),
        ).toBeUndefined();
        expect(await commands.buyAgain('own', newBean(), true)).toBeUndefined();
      });

      expect(writes).toBe(0);
    });

    it('keeps everything once the new bag was brewed with or changed', async () => {
      await start([storedBean('a')]);
      const done = await commands.buyAgain('a', newBean(), true);
      const bought = done.bought.config.uuid;

      usage.set(new Map([[bought, { brews: 1, grams: 18, lastBrewAt: 2 }]]));
      const stored = beans();
      expect(await commands.undo(done)).toBe('inUse');
      expect(beans()).toEqual(stored);

      usage.set(new Map());
      await TestBed.inject(BeanCommands).saveEdit(bought, { note: 'Sweet' });
      expect(await commands.undo(done)).toBe('inUse');
      expect(bean(bought)?.note).toBe('Sweet');
      expect(group('a')).toBe(group(bought));
    });
  });

  describe('undo', () => {
    it('keeps everything once the new bag was frozen whole in portions', async () => {
      await start([storedBean('a')]);
      const done = await commands.buyAgain('a', newBean(), true);
      const freezing = TestBed.inject(BeanFreezeCommands);
      const frozen = await freezing.freeze(done.bought.config.uuid, {
        mode: 'portions',
        sizes: [{ count: 5, grams: 50 }],
        fields: {
          date: '2026-12-20T09:00:00.000Z',
          storage: BEAN_FREEZING_STORAGE_ENUM.ZIP_LOCK,
          note: '',
        },
      });
      expect(frozen.end).toBe('gone');
      const stored = beans();

      expect(await commands.undo(done)).toBe('inUse');
      expect(beans()).toEqual(stored);
    });

    it('keeps what was changed elsewhere since', async () => {
      await start([
        storedBean('a', { favourite: true }),
        storedBean('b'),
        storedBean('c'),
        storedBean('d', { packGroupId: 'other' }),
        storedBean('e', { packGroupId: 'other' }),
      ]);
      const done = await commands.join(['b', 'c'], 'a');
      await commands.takeOut('b');
      await commands.join(['b'], 'd');
      await TestBed.inject(BeanCommands).saveEdit('a', { note: 'Sweet' });
      await TestBed.inject(BeanStore).remove('c');

      expect(await commands.undo(done)).toBe('undone');

      expect(groups('a', 'b', 'd', 'e')).toEqual([
        '',
        'other',
        'other',
        'other',
      ]);
      expect(bean('a')?.note).toBe('Sweet');
      expect(bean('a')?.favourite).toBeTrue();
      expect(bean('c')).toBeUndefined();
    });

    it('takes portions frozen since along with their bag', async () => {
      await start([storedBean('a'), storedBean('b'), storedBean('c')]);
      const done = await commands.join(['b', 'c'], 'a');
      const frozen = await TestBed.inject(BeanFreezeCommands).freeze('a', {
        mode: 'portions',
        sizes: [{ count: 2, grams: 50 }],
        fields: {
          date: '2026-12-20T09:00:00.000Z',
          storage: BEAN_FREEZING_STORAGE_ENUM.ZIP_LOCK,
          note: '',
        },
      });

      await commands.undo(done);

      expect(groups('a', ...frozen.done.portions)).toEqual(['', '', '']);
    });

    it('brings a bag frozen whole in portions back into the group it joined', async () => {
      await start([storedBean('a'), storedBean('b', { packGroupId: 'packs' })]);
      const freezing = TestBed.inject(BeanFreezeCommands);
      const frozen = await freezing.freeze('a', {
        mode: 'portions',
        sizes: [{ count: 5, grams: 50 }],
        fields: {
          date: '2026-12-20T09:00:00.000Z',
          storage: BEAN_FREEZING_STORAGE_ENUM.ZIP_LOCK,
          note: '',
        },
      });
      expect(frozen.end).toBe('gone');
      await commands.join(['b'], frozen.done.portions[0]);

      expect(await freezing.undo(frozen.done)).toBeTrue();

      expect(groups('a', 'b')).toEqual(['packs', 'packs']);
    });
  });

  it('changes nothing when the beans cannot be saved', async () => {
    await start([
      storedBean('a', { packGroupId: 'packs' }),
      storedBean('b', { packGroupId: 'packs' }),
      storedBean('c'),
    ]);
    const done = await commands.join(['c'], 'a');
    const before = beans();
    db.failingWrites.add('BEANS');

    expect(await commands.undo(done)).toBe('failed');
    expect(await commands.takeOut('a')).toBeUndefined();
    expect(await commands.separate('packs')).toBeUndefined();
    expect(await commands.buyAgain('a', newBean(), true)).toBeUndefined();
    expect(await commands.buyAgain('a', newBean(), false)).toBeUndefined();

    expect(beans()).toEqual(before);
    expect(declined()).toEqual([]);
    db.failingWrites.clear();
    expect(await commands.undo(done)).toBe('undone');
    expect(groups('a', 'b', 'c')).toEqual(['packs', 'packs', '']);
  });

  it('keeps the bags as wanted when only the settings cannot be saved', async () => {
    await start([
      storedBean('a', { packGroupId: 'packs' }),
      storedBean('b', { packGroupId: 'packs' }),
    ]);
    db.failingWrites.add('SETTINGS');

    const done = await commands.takeOut('a');

    expect(done.declined).toEqual({ added: [], removed: [] });
    expect(groups('a', 'b')).toEqual(['', '']);
    expect(declined()).toEqual([]);
    const uiLog = TestBed.inject(UILog) as jasmine.SpyObj<UILog>;
    expect(uiLog.error.calls.allArgs().flat()).toContain(
      'Bean packs - Declined suggestions not saved',
    );
  });

  it('writes the first of two beans with one uuid only', async () => {
    await start([
      storedBean('a', { note: 'first' }),
      storedBean('a', { note: 'second' }),
      storedBean('b'),
    ]);

    await commands.join(['b'], 'a');

    expect(beans().map(({ note }) => note)).toEqual(['first', 'second', '']);
  });
});
