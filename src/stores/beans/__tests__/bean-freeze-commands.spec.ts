import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Bean } from '../../../classes/bean/bean';
import { BEAN_FREEZING_STORAGE_ENUM } from '../../../enums/beans/beanFreezingStorage';
import { IBean } from '../../../interfaces/bean/iBean';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { BeanFreezeCommands, FreezeRequest } from '../bean-freeze-commands';
import { BeanUsage, BeanUsageStore } from '../bean-usage.store';
import { BeanStore } from '../bean.store';

function storedBean(uuid: string, fields: Partial<IBean> = {}): IBean {
  const bean = new Bean();
  Object.assign(bean, { name: 'Kiambu AA', weight: 250, cost: 15 }, fields);
  bean.config.uuid = uuid;
  bean.config.unix_timestamp = 1_700_000_000;
  return JSON.parse(JSON.stringify(bean)) as IBean;
}

const FIELDS = {
  date: '2026-12-17T09:00:00.000Z',
  storage: BEAN_FREEZING_STORAGE_ENUM.ZIP_LOCK,
  note: '',
};

const portions = (count: number, grams: number): FreezeRequest => ({
  mode: 'portions',
  sizes: [{ count, grams }],
  fields: FIELDS,
});

describe('BeanFreezeCommands', () => {
  let db: MemoryDatabase;
  let commands: BeanFreezeCommands;
  let usage: ReturnType<typeof signal<Map<string, BeanUsage>>>;

  const beans = () => db.entries<IBean>('BEANS');
  const bean = (uuid: string) => db.entry<IBean>('BEANS', uuid);

  beforeEach(async () => {
    db = new MemoryDatabase();
    usage = signal(
      new Map([['kiambu', { brews: 9, grams: 50, lastBrewAt: 1 }]]),
    );
    TestBed.configureTestingModule({
      providers: [
        ...db.providers(),
        { provide: BeanUsageStore, useValue: { usage } },
      ],
    });
    db.values.set('BEANS', [
      storedBean('kiambu'),
      storedBean('daterra', { name: 'Daterra' }),
      storedBean('big', { name: 'Big', weight: 1000 }),
      storedBean('gesha', {
        name: 'Gesha',
        weight: 60,
        cost: 6,
        frozenDate: '2026-08-20T09:00:00.000Z',
        frozenId: 'e04ja7',
        frozenGroupId: 'bag',
      }),
      // An old entry: frozen without a weight, stored as text.
      storedBean('old', {
        name: 'Old',
        weight: '' as unknown as number,
        frozenDate: '2024-03-02T09:00:00.000Z',
      }),
    ]);
    await TestBed.inject(UIBeanStorage).initializeStorage();
    commands = TestBed.inject(BeanFreezeCommands);
    await TestBed.inject(BeanStore).change(() => ({}));
  });

  it('stores the portions and the rest of the bag with one save', async () => {
    const writes = db.writes('BEANS');

    const frozen = await commands.freeze('kiambu', portions(4, 25));

    expect(db.writes('BEANS')).toBe(writes + 1);
    expect(frozen.end).toBe('rest');
    expect(frozen.ids.length).toBe(4);
    expect(frozen.done.portions.length).toBe(4);
    expect(bean('kiambu')?.weight).toBe(150);
    const stored = frozen.done.portions.map((uuid) => bean(uuid));
    expect(stored.map((p) => p.frozenId)).toEqual([...frozen.ids]);
    expect(stored.every((p) => p.weight === 25 && p.cost === 1.5)).toBeTrue();
  });

  it('stores 60 portions with one save', async () => {
    const writes = db.writes('BEANS');

    const frozen = await commands.freeze('big', portions(60, 15));

    expect(db.writes('BEANS')).toBe(writes + 1);
    expect(frozen.ids.length).toBe(60);
    expect(beans().length).toBe(65);
  });

  it('freezes a whole bag as the same bean', async () => {
    const frozen = await commands.freeze('kiambu', {
      ...portions(1, 1),
      mode: 'whole',
    });

    expect(frozen.end).toBe('whole');
    expect(frozen.done.portions).toEqual([]);
    expect(bean('kiambu')).toEqual(
      jasmine.objectContaining({
        weight: 250,
        frozenId: frozen.ids[0],
        frozenDate: FIELDS.date,
      }),
    );
  });

  it('changes nothing when the save fails', async () => {
    const before = beans();
    db.failingWrites.add('BEANS');

    expect(await commands.freeze('kiambu', portions(4, 25))).toBeUndefined();

    expect(beans()).toEqual(before);
  });

  it('freezes nothing that is not in the bag', async () => {
    const writes = db.writes('BEANS');

    expect(await commands.freeze('kiambu', portions(9, 25))).toBeUndefined();
    expect(await commands.freeze('unknown', portions(1, 25))).toBeUndefined();

    expect(db.writes('BEANS')).toBe(writes);
  });

  it('takes a freezing back with one save', async () => {
    const before = bean('kiambu');
    const frozen = await commands.freeze('kiambu', portions(4, 25));
    const writes = db.writes('BEANS');

    expect(await commands.undo(frozen.done)).toBeTrue();

    expect(db.writes('BEANS')).toBe(writes + 1);
    expect(beans().length).toBe(5);
    expect(bean('kiambu')).toEqual(
      jasmine.objectContaining({
        weight: before?.weight,
        cost: before?.cost,
        frozenGroupId: '',
      }),
    );
  });

  it('brings back a bag that went', async () => {
    usage.set(new Map());
    const frozen = await commands.freeze('kiambu', portions(10, 25));
    expect(frozen.end).toBe('gone');
    expect(bean('kiambu')).toBeUndefined();

    expect(await commands.undo(frozen.done)).toBeTrue();

    const back = beans().filter((b) => b.name === 'Kiambu AA');
    expect(back.length).toBe(1);
    // The same entry, so a sync sees no deletion and new entry.
    expect(back[0].config.uuid).toBe('kiambu');
    expect([back[0].weight, back[0].cost]).toEqual([250, 15]);
  });

  it('takes nothing back once a portion has been brewed with', async () => {
    const frozen = await commands.freeze('kiambu', portions(4, 25));
    usage.set(
      new Map([
        [frozen.done.portions[0], { brews: 1, grams: 18, lastBrewAt: 2 }],
      ]),
    );
    const stored = beans();

    expect(await commands.undo(frozen.done)).toBeFalse();

    expect(beans()).toEqual(stored);
  });

  describe('thawing', () => {
    const DATE = '2026-12-21T09:00:00.000Z';

    it('stores the part and what stays frozen with one save', async () => {
      const writes = db.writes('BEANS');

      const thawed = await commands.thaw('gesha', {
        mode: 'part',
        grams: 20,
        date: DATE,
      });

      expect(db.writes('BEANS')).toBe(writes + 1);
      expect(thawed.mode).toBe('part');
      expect(bean('gesha')).toEqual(
        jasmine.objectContaining({ weight: 40, cost: 4, unfrozenDate: '' }),
      );
      expect(bean(thawed.uuid)).toEqual(
        jasmine.objectContaining({ weight: 20, cost: 2, unfrozenDate: DATE }),
      );
    });

    it('thaws an old bean without a weight whole, and takes it back', async () => {
      const thawed = await commands.thaw('old', {
        mode: 'whole',
        grams: 0,
        date: DATE,
      });
      expect(thawed.uuid).toBe('old');
      expect(bean('old')?.unfrozenDate).toBe(DATE);

      expect(await commands.undo(thawed.done)).toBeTrue();

      expect(bean('old')?.unfrozenDate).toBe('');
      expect(beans().length).toBe(5);
    });

    it('takes a part back into the frozen bean', async () => {
      const thawed = await commands.thaw('gesha', {
        mode: 'part',
        grams: 20,
        date: DATE,
      });

      expect(await commands.undo(thawed.done)).toBeTrue();

      expect(beans().length).toBe(5);
      expect(bean('gesha')).toEqual(
        jasmine.objectContaining({ weight: 60, cost: 6 }),
      );
    });

    it('changes nothing when the save fails or the part does not fit', async () => {
      const before = beans();
      expect(
        await commands.thaw('gesha', { mode: 'part', grams: 75, date: DATE }),
      ).toBeUndefined();
      db.failingWrites.add('BEANS');
      expect(
        await commands.thaw('gesha', { mode: 'part', grams: 20, date: DATE }),
      ).toBeUndefined();

      expect(beans()).toEqual(before);
    });
  });
});
