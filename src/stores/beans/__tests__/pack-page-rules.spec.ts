import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Bean } from '../../../classes/bean/bean';
import { IBean } from '../../../interfaces/bean/iBean';
import { DeepReadonly } from '../../core/read-only';
import { BeanUsage, NO_USAGE } from '../bean-usage.store';
import { BeanStore } from '../bean.store';
import { PackGroupStore } from '../pack-group.store';
import { packPageFoot, packSections } from '../pack-page-rules';

const FROZEN = '2026-12-20T10:00:00.000Z';

function bag(uuid: string, fields: Partial<IBean> = {}): IBean {
  const bean = Object.assign(new Bean(), {
    weight: 250,
    packGroupId: 'kiambu',
    ...fields,
  });
  bean.config.uuid = uuid;
  return JSON.parse(JSON.stringify(bean)) as IBean;
}
const portion = (uuid: string, fields: Partial<IBean> = {}) =>
  bag(uuid, {
    packGroupId: '',
    frozenGroupId: 'bag',
    frozenDate: FROZEN,
    ...fields,
  });

const uuids = (beans: readonly DeepReadonly<IBean>[]) =>
  beans.map(({ config }) => config.uuid);
const unused = () => NO_USAGE;
const empty = (): BeanUsage => ({ brews: 9, grams: 250, lastBrewAt: 1 });

describe('pack-page-rules', () => {
  const shown = (beans: IBean[], group?: string, archive = true) => {
    const parts = packSections({ group, beans }, unused, archive);
    return {
      packs: uuids(parts.packs),
      frozen: parts.frozen.map(uuids),
      thawed: uuids(parts.thawed),
      archived: uuids(parts.archived),
      lead: uuids(parts.lead),
    };
  };
  const group = [
    bag('stock'),
    bag('thawed', {
      frozenGroupId: 'f',
      frozenDate: FROZEN,
      unfrozenDate: FROZEN,
    }),
    bag('ice 1', { frozenGroupId: 'f', frozenDate: FROZEN }),
    bag('ice 2', { frozenGroupId: 'f', frozenDate: FROZEN }),
    bag('past', { finished: true }),
  ];

  it('parts the bags of a group into stock, freezer and archive, led by those in stock', () => {
    expect(shown(group, 'kiambu')).toEqual({
      packs: ['stock', 'thawed'],
      frozen: [['ice 1', 'ice 2']],
      thawed: [],
      archived: ['past'],
      lead: ['stock', 'thawed'],
    });
  });

  it('leaves the archive out where the settings hide it, but never the last bags', () => {
    expect(shown(group, 'kiambu', false).archived).toEqual([]);
    const past = [bag('a', { finished: true }), bag('b', { finished: true })];
    expect(shown(past, 'kiambu', false)).toEqual({
      packs: ['a', 'b'],
      frozen: [],
      thawed: [],
      archived: [],
      lead: ['a', 'b'],
    });
  });

  it('is led by the frozen ones where none else is in stock', () => {
    const { packs, lead } = shown(
      [bag('ice', { frozenDate: FROZEN }), bag('past', { finished: true })],
      'kiambu',
    );
    expect([packs, lead]).toEqual([[], ['ice']]);
  });

  it('lists the rest of a bag in no group before its portions, the thawed ones apart', () => {
    expect(
      shown([
        portion('p1', { unfrozenDate: FROZEN }),
        portion('p2'),
        portion('rest', { frozenDate: '' }),
        portion('p3', { finished: true }),
      ]),
    ).toEqual({
      packs: ['rest'],
      frozen: [['p2']],
      thawed: ['p1'],
      archived: [],
      lead: ['p2'],
    });
  });

  it('brews with the first bag of a group while it holds any, else only buys again', () => {
    const foot = (beans: IBean[], usageOf = unused, id = 'kiambu') => {
      const place = { group: id, beans };
      const { main, beside } = packPageFoot(
        place,
        packSections(place, usageOf, true),
        usageOf,
      );
      return [main.role, beside?.role];
    };
    expect(foot(group)).toEqual(['BREW', 'REPEAT'] as never);
    expect(foot([bag('a'), bag('b')], empty)).toEqual([
      'REPEAT',
      undefined,
    ] as never);
    expect(foot([bag('a', { frozenDate: FROZEN })])[1]).toBeUndefined();
    expect(foot([bag('a', { finished: true })])[1]).toBeUndefined();
    expect(foot([portion('p1'), portion('p2')], unused, undefined)[1]).toBe(
      undefined,
    );
  });
});

describe('PackGroupStore, for the page of a coffee', () => {
  const entries = signal<readonly IBean[]>([]);
  let store: PackGroupStore;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: BeanStore,
          useValue: {
            entries,
            byUuid: () =>
              new Map(entries().map((bean) => [bean.config.uuid, bean])),
          },
        },
      ],
    });
    store = TestBed.inject(PackGroupStore);
  });

  it('leads a bean to its group, else to its bag in portions, and one alone nowhere', () => {
    entries.set([
      bag('a'),
      bag('b'),
      portion('p1'),
      portion('p2'),
      bag('alone', { packGroupId: 'left' }),
    ]);

    expect(
      ['a', 'p1', 'alone', 'gone'].map((uuid) => store.keyOf(uuid)),
    ).toEqual(['kiambu', 'bag', undefined, undefined]);
    expect(uuids(store.place('kiambu').beans)).toEqual(['a', 'b']);
    expect(store.place('bag').group).toBeUndefined();
    expect(store.place('left')).toBeUndefined();
  });

  it('follows a bag into the group it is put in', () => {
    entries.set([
      portion('p1', { packGroupId: 'kiambu' }),
      portion('p2', { packGroupId: 'kiambu' }),
      bag('a'),
    ]);

    expect(store.place('bag').group).toBe('kiambu');
    expect(uuids(store.place('bag').beans)).toEqual(['p1', 'p2', 'a']);
  });
});
