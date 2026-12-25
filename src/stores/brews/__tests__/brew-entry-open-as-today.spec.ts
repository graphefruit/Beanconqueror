import { TestBed } from '@angular/core/testing';

import { pick } from 'lodash';

import { newBrewPage } from '../../../app/brew/brew-screens';
import {
  answerAt,
  jsonResponse,
} from '../../../brew-session/__tests__/fake-network';
import { Bean } from '../../../classes/bean/bean';
import { Brew } from '../../../classes/brew/brew';
import { BrewFlow } from '../../../classes/brew/brewFlow';
import { Mill } from '../../../classes/mill/mill';
import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import { Vessel } from '../../../classes/vessel/vessel';
import { BEAN_SORT_AFTER } from '../../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../../enums/beans/beanSortOrder';
import { BREW_QUANTITY_TYPES_ENUM } from '../../../enums/brews/brewQuantityTypes';
import type { IBrew } from '../../../interfaces/brew/iBrew';
import type { IMillBurr } from '../../../interfaces/mill/iMill';
import { BeanSortFilterHelperService } from '../../../services/beanSortFilterHelper/bean-sort-filter-helper.service';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIPreparationStorage } from '../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { VisualizerService } from '../../../services/visualizerService/visualizer-service.service';
import {
  BrewFormHarness,
  StoredForBrewing,
  WayIn,
} from '../../../test-utils/brew-form-harness';
import { BeanStore, readOnlyLegacyBean } from '../../beans/bean.store';
import { jsonCopy } from '../../core/read-only';
import { MillStore } from '../../mills/mill.store';
import { PreparationStore } from '../../preparations/preparation.store';
import { SettingsStore } from '../../settings/settings.store';
import {
  recentVesselUuids,
  vesselOfMethod,
} from '../../vessels/vessel-choice-rules';
import { VesselStore } from '../../vessels/vessel.store';
import { storedOne } from '../brew-choice-rules';
import {
  DRAFT_FIELDS,
  DRAFT_KEYS,
  DraftValues,
  EMPTY_VALUES,
} from '../brew-draft';
import { ALWAYS_KEPT, valuesOfBrew } from '../brew-draft-rules';
import { BrewWay, openEntry, OpenSources } from '../brew-entry-open-rules';
import { shownValues } from '../brew-entry-rules';
import { shownFields } from '../brew-field-rules';
import { BrewPrefillStore } from '../brew-prefill.store';
import { BrewUsageStore } from '../brew-usage.store';
import {
  bean,
  brewAt,
  BREWS,
  espresso,
  Kitchen,
  kitchen,
  list,
  mill,
  repeats,
  settings,
  tool,
  v60,
} from './kitchen-to-brew-in';

const ML = 'ML' as BREW_QUANTITY_TYPES_ENUM;

/** The brews of the kitchen with a value in every field, another one in each. */
const FULL = BREWS.map((brew, i) => ({
  mill_speed: 900 + i,
  mill_timer: 12 + i,
  mill_timer_milliseconds: 340,
  bean_weight_in: 18.4 + i,
  pressure_profile: `${6 + i} bar`,
  brew_temperature_time: 40 + i,
  brew_time: 28 + i,
  brew_time_milliseconds: 500,
  brew_quantity: 250 + i,
  brew_quantity_type: ML,
  coffee_type: `type ${i}`,
  coffee_concentration: 'strong',
  coffee_first_drip_time: 6 + i,
  coffee_blooming_time: 30 + i,
  brew_beverage_quantity: 36 + i,
  brew_beverage_quantity_type: ML,
  method_of_preparation_tools: ['tamper', 'sieve', 'gone'],
  water: 'soft',
  vessel: ['cup', 'mug', 'old'][i % 3],
  tds: 9.5 + i,
  rating: i,
  note: `note ${i}`,
  ...brew,
}));

const TOOLS = { tools: [tool('tamper'), tool('sieve', true)] };

function full(changes: Partial<Kitchen> = {}): Kitchen {
  return kitchen({
    methods: [espresso(TOOLS), v60(TOOLS)],
    brews: FULL,
    ...changes,
  });
}

function burrs(...archived: string[]): IMillBurr[] {
  return ['niche', 'ssp'].map((uuid, i) => ({
    config: { uuid, unix_timestamp: 1000 + i },
    name: uuid,
    archived: archived.includes(uuid),
  }));
}

/** What an entry of the app holds besides what a case says of it. */
function as<T extends object>(entry: T, fields: object): T {
  return Object.assign(entry, jsonCopy(fields));
}

function storedIn(of: Kitchen, set: Partial<Settings> = {}): StoredForBrewing {
  return {
    settings: as(as(new Settings(), of.settings), set),
    beans: of.beans.map((entry) => as(new Bean(), entry)),
    preparations: of.methods.map((entry) => as(new Preparation(), entry)),
    mills: of.mills.map((entry) => as(new Mill(), entry)),
    brews: of.brews.map((entry) => as(new Brew(), entry)),
    vessels: ['cup', 'mug', 'old'].map((uuid) =>
      as(new Vessel(), {
        name: uuid,
        finished: uuid === 'old',
        config: { uuid, unix_timestamp: 1 },
      }),
    ),
  };
}

/** What the new form asks the rules with, from the stores of the app. */
function sourcesOfApp(): OpenSources {
  const inUse = TestBed.inject(UISettingsStorage).getSettings();
  const usage = TestBed.inject(BrewUsageStore);
  const vessels = TestBed.inject(VesselStore);
  const sort = TestBed.inject(BeanSortFilterHelperService);
  return {
    uuid: 'new brew',
    settings: TestBed.inject(SettingsStore).settings(),
    beans: TestBed.inject(BeanStore).entries(),
    methods: TestBed.inject(PreparationStore).entries(),
    mills: TestBed.inject(MillStore).entries(),
    asListed: (beans) =>
      sort.initializeBeansView(
        'open',
        beans.map(readOnlyLegacyBean),
        '',
        inUse.bean_sort.OPEN,
        inUse.GET_BEAN_FILTER(),
        inUse.bean_rating,
      ),
    methodUsage: usage.byPreparation,
    index: TestBed.inject(BrewPrefillStore).index,
    vesselOf: (method) =>
      vesselOfMethod(
        recentVesselUuids(usage.storedBrewsOf('method_of_preparation', method)),
        vessels.entries(),
      ),
    // The rules of its machine have a comparison of their own.
    atMachine: () => ({}),
    curveOf: () => undefined,
  };
}

const SHARED_SHOT = 'https://beanconqueror.com?visualizerShare=ABCD';

/** The way that the form of today is opened, as the new rules are told of it. */
function wayOf(way: WayIn): BrewWay {
  const { preparation, bean: uuid, repeat, edit, link } = way;
  const stored = (brew: string) =>
    TestBed.inject(UIBrewStorage).getByUUID(brew) as IBrew;
  if (repeat) {
    return { by: 'repeat', brew: stored(repeat) };
  }
  if (edit) {
    return { by: 'edit', brew: stored(edit) };
  }
  if (preparation) {
    return { by: 'method', method: preparation };
  }
  if (link === SHARED_SHOT) {
    return { by: 'new', curve: new BrewFlow() };
  }
  return uuid ? { by: 'bean', bean: uuid } : { by: 'new' };
}

/**
 * The form of today and the new rules on the same stored data: whatever way leads to a brew,
 * it begins with the same. On purpose they differ in two things, which
 * `brew-entry-open-rules.spec.ts` holds: a new brew takes over nothing that its form does not
 * show, and its grind size is that of the bean that somebody has brought. This goes with the
 * form of today.
 */
describe('a brew that is opened in the form of today and by the new rules', () => {
  let form: BrewFormHarness;

  // Loaded in real time, which no case waits for behind the sheet of a tag.
  beforeAll(() => newBrewPage());

  beforeEach(() => {
    form = new BrewFormHarness();
  });

  afterEach(() => form.close());

  /** What the rules begin with. */
  function begunWith(way: BrewWay): DraftValues {
    const { entry, measured = {} } = openEntry(way, sourcesOfApp());
    return shownValues(entry, measured).values;
  }

  /** What the form of today has, but for the two things in which they differ on purpose. */
  function withoutDifferences(
    brew: Readonly<IBrew>,
    way: BrewWay,
    now: DraftValues,
  ): DraftValues {
    const today = valuesOfBrew(brew);
    if (way.by === 'edit') {
      return today;
    }
    const { settings: inUse, methods, mills } = sourcesOfApp();
    const shown = shownFields(
      inUse,
      storedOne(methods, now.method_of_preparation),
      storedOne(mills, now.mill),
    );
    const hidden = DRAFT_FIELDS.filter(
      (field) => !shown.includes(field) && !ALWAYS_KEPT.has(field),
    ).flatMap((field) => DRAFT_KEYS[field]);
    return {
      ...today,
      ...pick(EMPTY_VALUES, hidden),
      ...('bean' in way && { grind_size: now.grind_size }),
    };
  }

  function expectSame(brew: Readonly<IBrew>, way: BrewWay, now: DraftValues) {
    const today = withoutDifferences(brew, way, now);
    // One without parts or burrs stores neither of them.
    expect(jsonCopy(now))
      .withContext(JSON.stringify(way))
      .toEqual(jsonCopy(today));
  }

  async function compare(stored: StoredForBrewing, ways: readonly WayIn[]) {
    await form.store(stored, [
      { provide: VisualizerService, useClass: VisualizerService },
    ]);
    const shot = { application: 'BEANCONQUEROR', brewFlow: new BrewFlow() };
    answerAt('https://visualizer.coffee', () =>
      Promise.resolve(jsonResponse({ brewdata: shot })),
    );
    for (const wayIn of ways) {
      const brew = await form.open(wayIn);
      const way = wayOf(wayIn);
      expectSame(brew, way, begunWith(way));
      await form.leave();
    }
  }

  const ALL_WAYS: readonly WayIn[] = [
    {},
    ...['v60', 'espresso'].map((preparation) => ({ preparation })),
    ...['brazil', 'kenya'].map((uuid) => ({ bean: uuid })),
    ...FULL.map((_brew, i) => ({ repeat: `at ${(i + 1) * 10}` })),
    { link: SHARED_SHOT },
  ];
  const TWO_WAYS: readonly WayIn[] = [{}, { repeat: 'at 40' }];
  const ASKS_FOR_THE_METHOD =
    'https://beanconqueror.com/app/nfc/#3E95E1/START_BREW_CHOOSE_PREPARATION';

  for (const [prefills, stored] of [
    ['for everything', full()],
    ...(
      [
        ['at the V60 alone', false, true],
        ['at the espresso alone', true, false],
        ['at both methods', true, true],
        ['nowhere', false, false],
      ] as const
    ).map(
      ([where, atEspresso, atV60]) =>
        [
          where,
          full({
            settings: settings(false),
            methods: [
              espresso({ ...TOOLS, prefills: atEspresso }),
              v60({ ...TOOLS, prefills: atV60 }),
            ],
          }),
        ] as const,
    ),
  ] as const) {
    it(`begins with the same from every way with prefilling on ${prefills}`, async () => {
      await compare(storedIn(stored), ALL_WAYS);
    });

    for (const method of ['espresso', 'v60']) {
      it(`begins with the same from a tag that asks for the method, ${method}, with prefilling on ${prefills}`, async () => {
        const tagged = storedIn(stored);
        tagged.beans[1].internal_share_code = '3E95E1';
        await form.store(tagged);

        await form.open({ link: ASKS_FOR_THE_METHOD });
        const preparation =
          TestBed.inject(UIPreparationStorage).getByUUID(method);
        await form.chooseInSheet({ preparation });
        await form.wait(1000);

        const way = { by: 'method', method, bean: 'kenya' } as const;
        // Asked before it is saved, as the next one would begin with it then.
        const now = begunWith(way);
        expectSame(await form.save(), way, now);
      });
    }
  }

  for (const field of DRAFT_FIELDS) {
    it(`takes over the same where ${field} alone is switched on`, async () => {
      const stored = full({
        settings: settings(true, {
          default_last_coffee_parameters: list([field]),
          repeat_coffee_parameters: repeats([field]),
        }),
      });

      await compare(storedIn(stored), TWO_WAYS);
    });
  }

  it('takes over the same by the lists of a method with fields of its own', async () => {
    const own = {
      ...TOOLS,
      prefills: true,
      use_custom_parameters: true,
      default_last_coffee_parameters: list(['bean_type', 'grind_size', 'note']),
      repeat_coffee_parameters: repeats(['mill', 'tds', 'water'], true),
    };

    await compare(
      storedIn(full({ methods: [espresso(own), v60(own)] })),
      ALL_WAYS,
    );
  });

  it('takes over the same where only some fields are in the form', async () => {
    const some = settings(true);
    const switches = Object.fromEntries(
      Object.keys(some.manage_parameters).map((key, i) => [key, i % 3 > 0]),
    );
    const inForm = {
      ...some.manage_parameters,
      ...switches,
      set_last_coffee_brew: true,
    };

    await compare(
      storedIn(full({ settings: { ...some, manage_parameters: inForm } })),
      ALL_WAYS,
    );
  });

  it('takes over the same without milliseconds', async () => {
    const seconds = settings(true, { brew_milliseconds: false });

    await compare(storedIn(full({ settings: seconds })), TWO_WAYS);
  });

  for (const several of [
    ['kenya', 'guji'],
    ['kenya', 'guji', 'java'],
  ]) {
    for (let mask = 0; mask < 2 ** several.length; mask++) {
      const archived = several.filter((_bean, i) => mask & (1 << i));

      it(`begins with the same beans after ${several.join(' + ')} with ${archived.join(' and ') || 'none'} archived`, async () => {
        const blend = {
          ...FULL[3],
          bean: 'kenya',
          grind_weight: 6 * several.length,
          bean_weight_in: 0,
          bean_parts: several.map((uuid) => ({ bean: uuid, grind_weight: 6 })),
        };
        const stored = full({
          beans: ['brazil', ...several].map((uuid) =>
            bean(uuid, archived.includes(uuid)),
          ),
          brews: [...FULL.slice(0, 3), blend],
        });

        await compare(storedIn(stored), [...TWO_WAYS, { bean: 'brazil' }]);
      });
    }
  }

  it('begins with the same where method and grinder are archived', async () => {
    const stored = full({
      methods: [espresso(TOOLS), v60({ ...TOOLS, finished: true })],
      mills: [mill('comandante', { finished: true }), mill('niche')],
    });

    await compare(storedIn(stored), TWO_WAYS);
  });

  for (const [which, inGrinder] of [
    ['the ones that were added last', burrs()],
    ['the first ones, as the others are archived', burrs('ssp')],
    ['the others, as the first ones are archived', burrs('niche')],
  ] as const) {
    it(`begins with the same burrs in the grinder: ${which}`, async () => {
      const others = brewAt(60, {
        ...FULL[2],
        mill_burr: 'ssp',
        grind_size: '38',
      });
      const stored = full({
        mills: [mill('comandante'), mill('niche', { burrs: inGrinder })],
        brews: [...FULL, others],
      });

      await compare(storedIn(stored), [
        {},
        { preparation: 'espresso' },
        { repeat: 'at 30' },
        { repeat: 'at 60' },
      ]);
    });
  }

  for (const [order, sort] of [
    ['by name', { sort_after: BEAN_SORT_AFTER.NAME }],
    ['by weight', { sort_after: BEAN_SORT_AFTER.WEIGHT }],
    ['by its last use', { sort_after: BEAN_SORT_AFTER.RECENTLY_USED }],
    ['by none', { sort_after: BEAN_SORT_AFTER.UNKOWN }],
  ] as const) {
    for (const sort_order of [
      BEAN_SORT_ORDER.ASCENDING,
      BEAN_SORT_ORDER.DESCENDING,
    ]) {
      it(`chooses the same first bean from a list sorted ${order}, ${sort_order}`, async () => {
        const nothing = full({ settings: settings(false) });
        const stored = storedIn(nothing);
        const beans = ['kenya', 'java', 'brazil', 'guji'].map((uuid, i) =>
          as(new Bean(), {
            name: uuid,
            weight: [250, 1000, 100, 500][i],
            frozenDate: uuid === 'brazil' ? '2026-12-01T00:00:00.000Z' : '',
            config: { uuid, unix_timestamp: 1 },
          }),
        );
        stored.settings.bean_sort.OPEN = { ...sort, sort_order };

        await compare({ ...stored, beans }, [{}]);
      });
    }
  }

  it('chooses the same first bean where all are frozen, and the method that was used last', async () => {
    const nothing = full({
      settings: settings(false, { preparation_sort: undefined }),
    });
    const beans = ['kenya', 'brazil'].map((uuid) =>
      as(new Bean(), {
        name: uuid,
        frozenDate: '2026-12-01T00:00:00.000Z',
        config: { uuid, unix_timestamp: 1 },
      }),
    );

    await compare({ ...storedIn(nothing), beans }, [{}]);
  });

  it('has all that a stored brew has', async () => {
    const parts = [
      { bean: 'kenya', grind_weight: 10 },
      { bean: 'brazil', grind_weight: 6 },
    ];
    const brews = [
      ...FULL,
      brewAt(60, { ...FULL[0], bean: 'kenya', bean_parts: parts }),
      brewAt(70, { bean: 'kenya', method_of_preparation: 'v60' }),
    ];

    await compare(
      storedIn(full({ brews })),
      [10, 20, 30, 40, 60, 70].map((at) => ({ edit: `at ${at}` })),
    );
  });
});
