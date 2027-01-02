import { TestBed } from '@angular/core/testing';

import { Bean } from '../../../classes/bean/bean';
import { BEAN_FREEZING_STORAGE_ENUM } from '../../../enums/beans/beanFreezingStorage';
import { IBean } from '../../../interfaces/bean/iBean';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { roastIndex } from '../../roasts/roast-history-rules';
import { BeanCommands } from '../bean-commands';
import { BeanFreezeCommands } from '../bean-freeze-commands';
import { BeanStore } from '../bean.store';

const NOW = Date.parse('2026-04-01T09:00:00.000Z');

function storedBean(uuid: string, fields: Partial<IBean> = {}): IBean {
  const bean = new Bean();
  Object.assign(bean, fields);
  bean.config.uuid = uuid;
  bean.config.unix_timestamp = 1_700_000_000;
  return JSON.parse(JSON.stringify(bean)) as IBean;
}

describe('BeanCommands', () => {
  let db: MemoryDatabase;
  let storage: UIBeanStorage;
  let commands: BeanCommands;

  const stored = (uuid: string) =>
    (db.values.get('BEANS') as IBean[]).find((b) => b.config.uuid === uuid);

  beforeEach(async () => {
    spyOn(Date, 'now').and.returnValue(NOW);
    db = new MemoryDatabase();
    TestBed.configureTestingModule({ providers: db.providers() });
    db.values.set('BEANS', [
      storedBean('a', { name: 'Alpha', rating: 2, note: 'old' }),
      storedBean('b', { name: 'Beta', favourite: true, finished: true }),
      storedBean('c', { name: 'Gamma' }),
    ]);
    storage = TestBed.inject(UIBeanStorage);
    await storage.initializeStorage();
    commands = TestBed.inject(BeanCommands);
  });

  /**
   * What the card stored before: the shown bean as a `Bean`, changed and
   * handed to the bean storage.
   */
  async function legacyWrite(uuid: string, change: (bean: Bean) => void) {
    const bean = new Bean();
    bean.initializeByObject(JSON.parse(JSON.stringify(stored(uuid))) as IBean);
    change(bean);
    await storage.update(bean);
    return stored(uuid);
  }

  it('stores a favourite as the bean storage did, with one save', async () => {
    const legacy = await legacyWrite('a', (b) => (b.favourite = true));
    await legacyWrite('a', (b) => (b.favourite = false));
    const writes = db.writes('BEANS');
    const rev = stored('a').config.rev;

    expect(await commands.setFavourite('a', true)).toBeTrue();

    expect(db.writes('BEANS')).toBe(writes + 1);
    const { config, ...fields } = stored('a');
    const { config: legacyConfig, ...legacyFields } = legacy;
    expect(fields).toEqual(legacyFields);
    expect(config.rev).toBe(rev + 1);
    expect(config.created_at).toBe(legacyConfig.created_at);
    expect(config.updated_at).toBe(NOW);
  });

  it('gives all bags of a coffee one heart with one save, the archived ones none', async () => {
    for (const uuid of ['a', 'b', 'c']) {
      await TestBed.inject(BeanStore).update(uuid, (bean) => {
        bean.packGroupId = 'coffee';
        bean.favourite = uuid === 'b';
        bean.finished = uuid === 'c';
      });
    }
    const writes = db.writes('BEANS');

    expect(await commands.setFavourite('c', true)).toBeTrue();

    expect(db.writes('BEANS')).toBe(writes + 1);
    expect(['a', 'b', 'c'].map((uuid) => stored(uuid).favourite)).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('takes a favourite away', async () => {
    expect(await commands.setFavourite('b', false)).toBeTrue();

    expect(stored('b').favourite).toBeFalse();
    expect(stored('b').name).toBe('Beta');
  });

  it('stores the opening date and keeps the rest of the bean', async () => {
    expect(
      await commands.setOpenDate('a', '2026-03-30T08:00:00.000Z'),
    ).toBeTrue();

    expect(stored('a').openDate).toBe('2026-03-30T08:00:00.000Z');
    expect([stored('a').name, stored('a').note]).toEqual(['Alpha', 'old']);
  });

  it('archives with the rating and note given and keeps the rest', async () => {
    expect(await commands.archive('a', 4.5, 'gone')).toBeTrue();

    const bean = stored('a');
    expect([bean.finished, bean.rating, bean.note, bean.name]).toEqual([
      true,
      4.5,
      'gone',
      'Alpha',
    ]);
  });

  it('takes back all that were archived with one save, and leaves alone what was changed since', async () => {
    const before = { rating: 2, note: 'old' };
    const after = { rating: 4.5, note: 'gone' };
    await commands.archive('a', after.rating, after.note);
    await commands.archive('b', after.rating, after.note);
    await commands.saveEdit('b', { note: 'not so good' });
    const writes = db.writes('BEANS');

    expect(
      await commands.undoArchive([
        { uuid: 'a', name: 'Alpha', before, after },
        { uuid: 'b', name: 'Beta', before, after },
        { uuid: 'x', name: 'Deleted since', before, after },
      ]),
    ).toBeTrue();

    expect(db.writes('BEANS')).toBe(writes + 1);
    expect(
      ['a', 'b'].map((uuid) => {
        const { finished, rating, note } = stored(uuid);
        return [finished, rating, note];
      }),
    ).toEqual([
      [false, 2, 'old'],
      [false, 2, 'not so good'],
    ]);
  });

  it('takes an archived bean back', async () => {
    expect(await commands.unarchive('b')).toBeTrue();

    expect(stored('b').finished).toBeFalse();
    expect(stored('b').favourite).toBeTrue();
  });

  it('stores the cupping and aromas and keeps the rest of the bean', async () => {
    const cupping = { ...new Bean().cupping, flavor: 8, notes: 'floral' };
    const flavor = {
      custom_flavors: ['Jasmine'],
      predefined_flavors: { 2: true },
    };

    expect(await commands.setCupping('a', cupping, flavor)).toBeTrue();
    flavor.custom_flavors.push('changed later');

    const bean = stored('a');
    expect([bean.cupping.flavor, bean.cupping.notes]).toEqual([8, 'floral']);
    expect(bean.cupped_flavor).toEqual({
      custom_flavors: ['Jasmine'],
      predefined_flavors: { 2: true },
    });
    expect([bean.name, bean.rating, bean.note]).toEqual(['Alpha', 2, 'old']);
  });

  it('stores nothing for a bean that is not stored', async () => {
    const writes = db.writes('BEANS');

    expect(await commands.setFavourite('x', true)).toBeFalse();
    expect(await commands.unarchive('x')).toBeFalse();
    const none = { rating: 0, note: '' };
    expect(
      await commands.undoArchive([
        { uuid: 'x', name: 'X', before: none, after: none },
      ]),
    ).toBeFalse();
    expect(
      await commands.setCupping('x', new Bean().cupping, {
        custom_flavors: [],
        predefined_flavors: {},
      }),
    ).toBeFalse();

    expect(db.writes('BEANS')).toBe(writes);
  });

  it('leaves the bean as it was when it could not be saved', async () => {
    db.failingWrites.add('BEANS');

    expect(await commands.archive('a', 5, 'lost')).toBeFalse();
    expect(
      await commands.setCupping(
        'a',
        { ...new Bean().cupping, body: 9 },
        { custom_flavors: ['lost'], predefined_flavors: {} },
      ),
    ).toBeFalse();

    expect(stored('a').finished).toBeFalse();
    expect(stored('a').cupping.body).toBe(0);
    expect(stored('a').cupped_flavor.custom_flavors).toEqual([]);
    expect(storage.getEntryByUUID('a').note).toBe('old');
  });

  /** The bean of a form: a `Bean` filled in from what is stored. */
  function formBean(uuid: string, fields: Partial<IBean> = {}): Bean {
    const bean = new Bean();
    bean.initializeByObject(JSON.parse(JSON.stringify(stored(uuid))) as IBean);
    return Object.assign(bean, fields);
  }

  describe('add', () => {
    it('stores the bean as the bean storage did, with one save', async () => {
      await storage.addAndConfirm(Object.assign(new Bean(), { name: 'Old' }));
      const legacy = (db.values.get('BEANS') as IBean[]).at(-1);
      const writes = db.writes('BEANS');
      const bean = Object.assign(new Bean(), { name: 'New' });

      expect(await commands.add(bean)).toBeTrue();

      expect(db.writes('BEANS')).toBe(writes + 1);
      const added = (db.values.get('BEANS') as IBean[]).at(-1);
      const { config, ...fields } = added;
      const { config: legacyConfig, ...legacyFields } = legacy;
      expect(fields).toEqual({ ...legacyFields, name: 'New' });
      expect(config.uuid).not.toBe(legacyConfig.uuid);
      expect(config.rev).toBe(legacyConfig.rev);
      expect(bean.config.uuid).toBe('');
    });

    it('gives a frozen bean an id of its own and leaves the form as it is', async () => {
      spyOn(Math, 'random').and.returnValue(0.123456789);
      const bean = Object.assign(new Bean(), {
        name: 'Frozen',
        frozenDate: '2026-03-01T10:00:00.000Z',
      });

      expect(await commands.add(bean)).toBeTrue();

      const added = (db.values.get('BEANS') as IBean[]).at(-1);
      expect(added.frozenId).toBe((0.123456789).toString(20).substring(2, 8));
      expect(bean.frozenId).toBe('');
    });

    it('stores nothing when it could not be saved', async () => {
      db.failingWrites.add('BEANS');

      expect(await commands.add(new Bean())).toBeFalse();

      expect(storage.getAllEntries().length).toBe(3);
    });
  });

  describe('saveEdit', () => {
    /** Saves all fields of `bean`, as the edit form of before did. */
    const saveEdit = (bean: Bean) => commands.saveEdit(bean.config.uuid, bean);

    beforeEach(async () => {
      db.values.set('BEANS', [
        storedBean('a', { name: 'Alpha' }),
        storedBean('f1', {
          name: 'Frozen 1',
          frozenDate: '2026-03-01T10:00:00.000Z',
          frozenId: 'id1',
          frozenGroupId: 'g',
          frozenStorageType: BEAN_FREEZING_STORAGE_ENUM.ZIP_LOCK,
        }),
        storedBean('f2', {
          name: 'Frozen 2',
          frozenDate: '2026-03-01T10:00:00.000Z',
          frozenId: 'id2',
          frozenGroupId: 'g',
        }),
      ]);
      await storage.reinitializeStorage();
    });

    it('stores the edited bean as the bean storage did, with one save', async () => {
      await storage.update(formBean('a', { name: 'Legacy', weight: 250 }));
      const legacy = stored('a');
      await storage.update(formBean('a', { name: 'Alpha', weight: 0 }));
      const writes = db.writes('BEANS');
      const rev = stored('a').config.rev;
      const bean = formBean('a', { name: 'Legacy', weight: 250 });

      expect(await saveEdit(bean)).toBeTrue();

      expect(db.writes('BEANS')).toBe(writes + 1);
      const { config, ...fields } = stored('a');
      const { config: legacyConfig, ...legacyFields } = legacy;
      expect(fields).toEqual(legacyFields);
      expect(config.rev).toBe(rev + 1);
      expect(config.created_at).toBe(legacyConfig.created_at);
    });

    it('takes the bean left alone out of the frozen group in the same save', async () => {
      const writes = db.writes('BEANS');
      const bean = formBean('f1', { frozenDate: '', unfrozenDate: '' });

      expect(await saveEdit(bean)).toBeTrue();

      expect(db.writes('BEANS')).toBe(writes + 1);
      const edited = stored('f1');
      expect([
        edited.frozenId,
        edited.frozenGroupId,
        edited.frozenStorageType,
      ]).toEqual(['', '', BEAN_FREEZING_STORAGE_ENUM.UNKNOWN]);
      expect(stored('f2').frozenGroupId).toBe('');
      expect(stored('f2').frozenId).toBe('id2');
      expect(bean.frozenGroupId).toBe('g');
    });

    it('leaves the group as it is while the bean stays in it', async () => {
      expect(
        await saveEdit(formBean('f1', { name: 'Still frozen' })),
      ).toBeTrue();

      expect(stored('f1').frozenGroupId).toBe('g');
      expect(stored('f2').frozenGroupId).toBe('g');
    });

    it('takes both of two portions out of the group once one has no frozen date', async () => {
      expect(await commands.saveEdit('f2', { frozenDate: '' })).toBeTrue();

      expect(stored('f1').frozenGroupId).toBe('');
      expect(stored('f2').frozenGroupId).toBe('');
      expect(stored('f1').frozenDate).not.toBe('');
    });

    it('keeps the opened bag of a roast in the group of its frozen portions', async () => {
      db.values.set('BEANS', [
        storedBean('bag', {
          name: 'Own roast',
          weight: 250,
          roastingDate: '2026-03-20T10:00:00.000Z',
          bean_roast_information: {
            ...new Bean().bean_roast_information,
            bean_uuid: 'green',
            green_bean_weight: 300,
          },
        }),
      ]);
      await storage.reinitializeStorage();
      await TestBed.inject(BeanFreezeCommands).freeze('bag', {
        mode: 'portions',
        sizes: [{ count: 3, grams: 50 }],
        fields: {
          date: '2026-03-22T10:00:00.000Z',
          storage: BEAN_FREEZING_STORAGE_ENUM.ZIP_LOCK,
          note: '',
        },
      });
      const group = stored('bag').frozenGroupId;
      expect(group).not.toBe('');

      expect(
        await commands.saveEdit('bag', { note: 'Opened today' }),
      ).toBeTrue();

      const beans = db.values.get('BEANS') as IBean[];
      expect(stored('bag').note).toBe('Opened today');
      expect(beans.map((bean) => bean.frozenGroupId)).toEqual(
        Array<string>(4).fill(group),
      );
      expect(roastIndex(beans).byGreenBean.get('green').length).toBe(1);
    });

    it('clears the group of an opened bag whose portions are all gone', async () => {
      db.values.set('BEANS', [
        storedBean('bag', { name: 'Left over', frozenGroupId: 'gone' }),
        storedBean('b', { name: 'Other' }),
      ]);
      await storage.reinitializeStorage();

      expect(await commands.saveEdit('bag', { note: 'x' })).toBeTrue();

      expect(stored('bag').frozenGroupId).toBe('');
    });

    it('changes neither bean when it could not be saved', async () => {
      db.failingWrites.add('BEANS');

      expect(await saveEdit(formBean('f1', { frozenDate: '' }))).toBeFalse();

      expect(stored('f1').frozenGroupId).toBe('g');
      expect(stored('f2').frozenGroupId).toBe('g');
      expect(storage.getEntryByUUID('f2').frozenGroupId).toBe('g');
    });

    it('writes only the given fields onto the bean as stored now, keeping a change made since the form opened', async () => {
      const opened = formBean('a');
      await commands.setFavourite('a', true);

      expect(
        await commands.saveEdit(opened.config.uuid, { name: 'Alpha 2' }),
      ).toBeTrue();

      expect(stored('a').name).toBe('Alpha 2');
      expect(stored('a').favourite).toBeTrue();
    });

    it('stores nothing for a bean that is not stored', async () => {
      const writes = db.writes('BEANS');

      expect(await saveEdit(formBean('a', { name: 'x' }))).toBeTrue();
      const gone = formBean('a');
      gone.config.uuid = 'x';
      expect(await saveEdit(gone)).toBeFalse();

      expect(db.writes('BEANS')).toBe(writes + 1);
    });
  });

  describe('shareCode', () => {
    it('stores a new code once and keeps the rest of the bean', async () => {
      const before = stored('a');
      const writes = db.writes('BEANS');

      const code = await commands.shareCode('a');

      expect(code).toMatch(/^[0-9A-F]{6}$/);
      expect(db.writes('BEANS')).toBe(writes + 1);
      const { config, internal_share_code, ...fields } = stored('a');
      const {
        config: oldConfig,
        internal_share_code: oldCode,
        ...oldFields
      } = before;
      expect([oldCode, internal_share_code]).toEqual(['', code]);
      expect(fields).toEqual(oldFields);
      expect(config.unix_timestamp).toBe(oldConfig.unix_timestamp);

      expect(await commands.shareCode('a')).toBe(code);
      expect(db.writes('BEANS')).toBe(writes + 1);
    });

    it('gives the code a bean has without saving', async () => {
      await commands.shareCode('a');
      const code = stored('a').internal_share_code;
      const writes = db.writes('BEANS');

      expect(await commands.shareCode('a')).toBe(code);

      expect(db.writes('BEANS')).toBe(writes);
    });

    it('gives no code when it could not be saved', async () => {
      db.failingWrites.add('BEANS');

      expect(await commands.shareCode('a')).toBeUndefined();

      expect(stored('a').internal_share_code).toBe('');
    });
  });
  describe('refresh from the QR code', () => {
    const fromCode = (): IBean => {
      const bean = new Bean();
      bean.name = 'From the roaster';
      bean.roaster = 'Roastery';
      bean.note = 'Roaster note';
      return bean;
    };

    it("stores the roaster's data and keeps the user's own", async () => {
      expect(await commands.refreshFromQrCode('a', fromCode())).toBeTrue();

      const bean = stored('a');
      expect(bean.name).toBe('From the roaster');
      expect(bean.roaster).toBe('Roastery');
      expect(bean.note).toBe('old');
      expect(bean.rating).toBe(2);
      expect(stored('b').name).toBe('Beta');
    });

    it('changes nothing when it could not be saved', async () => {
      const before = stored('a');
      db.failingWrites.add('BEANS');

      expect(await commands.refreshFromQrCode('a', fromCode())).toBeFalse();

      expect(stored('a')).toEqual(before);
    });
  });
});
