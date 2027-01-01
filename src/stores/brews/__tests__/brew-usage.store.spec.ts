import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Brew } from '../../../classes/brew/brew';
import { IBrew } from '../../../interfaces/brew/iBrew';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { AccessoryStore } from '../../accessories/accessory.store';
import { FakeStoreSource } from '../../core/__tests__/fake-store-source';
import { StoreHub } from '../../core/store-hub';
import { lastUseOf, referencedGraph } from '../brew-usage-rules';
import {
  BrewUsageStore,
  buildBrewsByRef,
  buildEquipmentUsage,
} from '../brew-usage.store';

function storedBrew(fields: Partial<IBrew>, at = 0): object {
  const brew = new Brew();
  Object.assign(brew, fields);
  brew.config.unix_timestamp = at;
  return JSON.parse(JSON.stringify(brew)) as object;
}

/** What the cards computed from brew instances before. */
function legacyUsage(
  stored: readonly object[],
  key: 'mill' | 'method_of_preparation' | 'water',
  uuid: string,
) {
  const brews = stored
    .map((entry) => {
      const brew = new Brew();
      brew.initializeByObject(entry as IBrew);
      return brew;
    })
    .filter((brew) => brew[key] === uuid);
  let grindWeight = 0;
  let quantity = 0;
  for (const brew of brews) {
    grindWeight += brew.grind_weight;
    quantity +=
      brew.brew_beverage_quantity > 0
        ? brew.brew_beverage_quantity
        : brew.brew_quantity;
  }
  return {
    brews: brews.length,
    grindWeight,
    quantity,
    // Those counted a brew without a bean as one more bean.
    beans: brews.filter(
      (brew, i, all) =>
        brew.bean !== '' &&
        all.indexOf(all.find((t) => t.bean === brew.bean)) === i,
    ).length,
    lastBrew: UIBrewHelper.sortBrews(brews)[0].config.uuid,
  };
}

describe('buildEquipmentUsage', () => {
  const stored = [
    storedBrew(
      { mill: 'm1', method_of_preparation: 'p1', bean: 'a', water: 'w1' },
      300,
    ),
    storedBrew(
      {
        mill: 'm2',
        method_of_preparation: 'p1',
        bean: 'b',
        grind_weight: 0.1,
        brew_quantity: 250,
        water: 'w1',
      },
      100,
    ),
    storedBrew(
      {
        mill: 'm1',
        method_of_preparation: 'p2',
        bean: 'a',
        grind_weight: 0.2,
        brew_quantity: 300,
        brew_beverage_quantity: 36.4,
        water: 'w2',
      },
      500,
    ),
    // The latest time a second time: the brew stored first stays the last.
    storedBrew(
      { mill: 'm1', method_of_preparation: 'p2', bean: 'c', grind_weight: 18 },
      500,
    ),
    storedBrew(
      { mill: 'm2', method_of_preparation: 'p1', bean: 'b', grind_weight: 7.7 },
      100,
    ),
    // Fields missing, as in brews of older versions.
    { mill: 'm3', config: { uuid: 'x', unix_timestamp: 50 } },
    { mill: 'm3', bean: 'a', grind_weight: 3, config: { uuid: 'y' } },
    { method_of_preparation: 'p3', brew_quantity: 20, config: { uuid: 'z' } },
  ];

  for (const [key, uuids] of [
    ['mill', ['m1', 'm2', 'm3', '']],
    ['method_of_preparation', ['p1', 'p2', 'p3', '']],
    ['water', ['w1', 'w2', '']],
  ] as const) {
    for (const uuid of uuids) {
      it(`matches the cards of before for ${key} "${uuid}"`, () => {
        const usage = buildEquipmentUsage(stored, key).get(uuid);

        expect({
          brews: usage.brews,
          grindWeight: usage.grindWeight,
          quantity: usage.quantity,
          beans: usage.beans.size,
          lastBrew: (usage.lastBrew.config as { uuid: string }).uuid,
        }).toEqual(legacyUsage(stored, key, uuid));
      });
    }
  }

  it('counts no bean for a brew that has none', () => {
    const usage = buildEquipmentUsage(
      [
        { mill: 'm', bean: '' },
        { mill: 'm' },
        { mill: 'm', bean: null },
        { mill: 'm', bean: 'a' },
      ],
      'mill',
    ).get('m');

    expect(usage.brews).toBe(4);
    expect([...usage.beans]).toEqual(['a']);
  });

  it('adds weights and quantities stored as text instead of joining them', () => {
    const usage = buildEquipmentUsage(
      [
        { mill: 'm', grind_weight: '16', brew_quantity: '250' },
        { mill: 'm', grind_weight: '15,5', brew_beverage_quantity: '36.5' },
        {
          mill: 'm',
          grind_weight: '',
          brew_quantity: 'abc',
          mill_speed: '800',
        },
      ],
      'mill',
    ).get('m');

    expect(usage.grindWeight).toBe(31.5);
    expect(usage.quantity).toBe(286.5);
  });

  it('has no entry for a grinder without brews', () => {
    expect(buildEquipmentUsage(stored, 'mill').get('unused')).toBeUndefined();
  });

  it('survives a brew whose config is null', () => {
    const usage = buildEquipmentUsage(
      [{ mill: 'm', config: null }, storedBrew({ mill: 'm', bean: 'a' }, 7)],
      'mill',
    ).get('m');

    expect(usage.brews).toBe(2);
    expect(usage.lastBrew.config as { unix_timestamp: number }).toBeNull();
  });

  it('skips a stored brew that is no object', () => {
    const brew = storedBrew({ mill: 'm', grind_weight: 15 }, 7);
    const usage = buildEquipmentUsage([null, undefined, 7, brew], 'mill');

    expect([...usage.keys()]).toEqual(['m']);
    expect(usage.get('m').brews).toBe(1);
    expect(usage.get('m').grindWeight).toBe(15);
    expect(usage.get('m').lastBrew).toBe(brew as Record<string, unknown>);
  });
});

describe('buildEquipmentUsage by reference curve', () => {
  const ref = (type: string, uuid: unknown) =>
    ({
      ...storedBrew({}, 1),
      reference_flow_profile: { type, uuid },
    }) as object;

  it('counts the brews brewed against a curve of the library only', () => {
    const usage = buildEquipmentUsage(
      [
        ref('GRAPH', 'g1'),
        ref('GRAPH', 'g1'),
        ref('BREW', 'g1'),
        ref('IMPORTED_GRAPH', 'g1'),
        ref('NONE', ''),
        ref('GRAPH', 7),
        { reference_flow_profile: null },
      ],
      'graph',
    );

    expect(usage.get('g1').brews).toBe(2);
    expect([...usage.keys()].sort()).toEqual(['', 'g1']);
  });

  it('names no curve for a brew without a reference', () => {
    expect(referencedGraph({})).toBe('');
    expect(referencedGraph({ reference_flow_profile: 'x' })).toBe('');
  });
});

describe('lastUseOf', () => {
  const usageOf = (brews: object[]) =>
    buildEquipmentUsage(brews, 'method_of_preparation').get('v60');

  it('is the time of the last brew', () => {
    expect(
      lastUseOf(
        usageOf([
          { method_of_preparation: 'v60', config: { unix_timestamp: 300 } },
          { method_of_preparation: 'v60', config: { unix_timestamp: 500 } },
        ]),
      ),
    ).toBe(500);
  });

  it('is -1 for a last brew without its time and nothing without brews', () => {
    expect(
      lastUseOf(usageOf([{ method_of_preparation: 'v60', config: null }])),
    ).toBe(-1);
    expect(lastUseOf(undefined)).toBeUndefined();
  });
});

describe('buildBrewsByRef', () => {
  const stored: unknown[] = [
    storedBrew({ bean: 'a', mill: 'm1', method_of_preparation: 'p1' }),
    storedBrew({ bean: 'b', mill: 'm1', water: 'w1' }),
    storedBrew({ bean: 'a', mill: 'm2', water: 'w1' }),
    // Fields missing, as in brews of older versions.
    { config: { uuid: 'x' } },
  ];

  for (const key of [
    'bean',
    'mill',
    'method_of_preparation',
    'water',
  ] as const) {
    it(`groups the brews by ${key} as the helpers of before filtered them`, () => {
      const legacy = stored.map((entry) => {
        const brew = new Brew();
        brew.initializeByObject(entry as IBrew);
        return brew;
      });
      const byRef = buildBrewsByRef(stored, key);

      for (const ref of new Set(legacy.map((brew) => brew[key]))) {
        expect(byRef.get(ref)?.map((entry) => stored.indexOf(entry))).toEqual(
          legacy.flatMap((brew, i) => (brew[key] === ref ? [i] : [])),
        );
      }
      expect(byRef.get('unknown')).toBeUndefined();
    });
  }

  it('skips a stored brew that is no object', () => {
    const byRef = buildBrewsByRef([null, undefined, 7, ...stored], 'bean');

    expect([...byRef.values()].flat()).toEqual(
      jasmine.arrayWithExactContents(stored),
    );
  });
});

describe('BrewUsageStore', () => {
  let source: FakeStoreSource;

  const replaced = signal<ReadonlyMap<string, { config: { uuid: string } }>>(
    new Map(),
  );

  beforeEach(() => {
    source = new FakeStoreSource();
    replaced.set(new Map());
    TestBed.configureTestingModule({
      providers: [
        { provide: UIBrewStorage, useValue: source },
        { provide: AccessoryStore, useValue: { replaced } },
      ],
    });
  });

  it('counts a brew once for a shared accessory it names and made with a tool it stands for', async () => {
    const store = TestBed.inject(BrewUsageStore);
    await source.load([
      storedBrew(
        {
          accessories: ['basket', 'tamper'],
          method_of_preparation_tools: ['tool', 'tool-2'],
          grind_weight: 18,
        },
        1,
      ),
      storedBrew(
        { method_of_preparation_tools: ['tool'], grind_weight: 16 },
        5,
      ),
      storedBrew({ accessories: ['tamper'] }, 3),
      storedBrew({}, 9),
      null,
    ]);
    const counts = () =>
      [...store.byAccessory()].map(([uuid, usage]) => [
        uuid,
        usage.brews,
        lastUseOf(usage),
      ]);
    expect(counts()).toEqual([
      ['basket', 1, 1],
      ['tamper', 2, 3],
    ]);

    // The section is switched on: the accessories stand for their tools.
    const basket = { config: { uuid: 'basket' } };
    replaced.set(
      new Map([
        ['tool', basket],
        ['tool-2', basket],
      ]),
    );
    expect(counts()).toEqual([
      ['basket', 2, 5],
      ['tamper', 2, 3],
    ]);
    expect(store.byAccessory().get('basket')?.grindWeight).toBe(34);

    source.change([storedBrew({ method_of_preparation_tools: ['tool'] }, 7)]);
    expect(counts()).toEqual([['basket', 1, 7]]);
  });

  it('follows the brews and reads them once per change and kind', async () => {
    const store = TestBed.inject(BrewUsageStore);
    const read = spyOn(source, 'getRawEntries').and.callThrough();

    expect(store.byMill().size).toBe(0);
    await source.load([storedBrew({ mill: 'm', method_of_preparation: 'p' })]);

    expect(store.byMill().get('m')?.brews).toBe(1);
    expect(store.byPreparation().get('p')?.brews).toBe(1);

    source.change([
      storedBrew({ mill: 'm', method_of_preparation: 'p' }),
      storedBrew({ mill: 'm', method_of_preparation: 'q' }),
    ]);
    read.calls.reset();

    expect(store.byMill().get('m')?.brews).toBe(2);
    expect(store.byMill().get('m')?.brews).toBe(2);
    expect(store.byPreparation().get('q')?.brews).toBe(1);
    expect(store.byWater().get('')?.brews).toBe(2);
    expect(read).toHaveBeenCalledTimes(3);
  });

  it('builds new instances of the brews of one bean, grinder, method or water', async () => {
    const store = TestBed.inject(BrewUsageStore);
    expect(store.brewsOf('bean', 'a')).toEqual([]);
    await source.load([
      storedBrew({ bean: 'a', mill: 'm', water: 'w' }, 1),
      storedBrew({ bean: 'b', method_of_preparation: 'p' }, 2),
    ]);

    const [brew] = store.brewsOf('bean', 'a');
    expect(brew).toBeInstanceOf(Brew);
    expect(brew.config.unix_timestamp).toBe(1);
    expect(store.brewsOf('mill', 'm').length).toBe(1);
    expect(store.brewsOf('method_of_preparation', 'p').length).toBe(1);
    expect(store.brewsOf('water', 'w').length).toBe(1);
    expect(store.brewsOf('bean', 'a')[0]).not.toBe(brew);

    source.change([storedBrew({ bean: 'b' })]);

    expect(store.brewsOf('bean', 'a')).toEqual([]);
    expect(store.brewsOf('bean', 'b').length).toBe(1);
  });

  it('hands out one stored brew by its uuid, and tells a signal once the brews have changed', async () => {
    const store = TestBed.inject(BrewUsageStore);
    const named = (uuid: string, bean: string) => ({
      bean,
      config: { uuid, unix_timestamp: 1 },
    });
    const beanOfOne = computed(
      () => (store.storedBrew('one') as { bean?: string } | undefined)?.bean,
    );
    await source.load([named('one', 'a'), named('two', 'b')]);

    expect(beanOfOne()).toBe('a');
    expect(store.storedBrew('gone')).toBeUndefined();

    source.change([named('one', 'c')]);
    expect(beanOfOne()).toBe('c');
  });

  it('hands out the stored brews of a grinder as they are, without building brews', async () => {
    const store = TestBed.inject(BrewUsageStore);
    expect(store.storedBrewsOf('mill', 'm')).toEqual([]);
    const stored = storedBrew({ mill: 'm', grind_size: '24' }, 1);
    await source.load([stored, storedBrew({ mill: 'n' })]);

    const brews = store.storedBrewsOf('mill', 'm');

    expect(brews.length).toBe(1);
    expect(brews[0]).not.toBeInstanceOf(Brew);
    expect(brews[0]).toEqual(stored);
  });

  it('keeps the brews read before while the stores reload', async () => {
    const store = TestBed.inject(BrewUsageStore);
    await source.load([storedBrew({ bean: 'a' })]);
    expect(store.brewsOf('bean', 'a').length).toBe(1);

    let reread!: () => void;
    const reload = TestBed.inject(StoreHub).reload(
      () =>
        new Promise<void>((resolve) => {
          reread = resolve;
        }),
    );
    source.reread([]);

    expect(store.brewsOf('bean', 'a').length).toBe(1);
    reread();
    await reload;
    expect(store.brewsOf('bean', 'a')).toEqual([]);
  });

  it('reads the brews again when they could not be read at first', async () => {
    const store = TestBed.inject(BrewUsageStore);
    expect(store.byMill().size).toBe(0);

    await source.fail();
    expect(store.byMill().size).toBe(0);

    source.reread([storedBrew({ mill: 'm' })]);

    expect(store.byMill().get('m')?.brews).toBe(1);
  });
});
