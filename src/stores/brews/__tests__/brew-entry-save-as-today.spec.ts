import { omit, pick } from 'lodash';

import type { Brew } from '../../../classes/brew/brew';
import { Preparation } from '../../../classes/preparation/preparation';
import { BREW_QUANTITY_TYPES_ENUM } from '../../../enums/brews/brewQuantityTypes';
import { REFERENCE_GRAPH_TYPE } from '../../../enums/brews/referenceGraphType';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import type { IBrew } from '../../../interfaces/brew/iBrew';
import { kitchen, withBrew } from '../../../test-utils/brew-form-data';
import type { StoredForBrewing } from '../../../test-utils/brew-form-harness';
import {
  createLegacyBackup,
  LEGACY_OLD_FORMS_BREW_UUID,
} from '../../../test-utils/legacy-data-fixture';
import {
  named,
  STORED_BREW,
  switchAll,
} from '../../../test-utils/stored-entries';
import {
  MEASURED_BREW_FIELDS,
  MeasuredBrewField,
} from '../brew-visibility-rules';
import { Saved, SavedByBoth, TIME_FIELDS, TYPED_FIELDS } from './saved-by-both';

const { ESPRESSO, PERCOLATION, POUR_OVER } = PREPARATION_STYLE_TYPE;
const { METICULOUS, NONE, XENIA } = PreparationDeviceType;
const ML = 'ML' as BREW_QUANTITY_TYPES_ENUM;

/** Something in every field, and all else that a brew can have. */
const FULL = {
  bean: 'Kenya',
  mill: 'Flat grinder',
  mill_burr: 'ssp',
  grind_size: '14',
  grind_weight: 18.5,
  mill_speed: 900,
  mill_timer: 12,
  bean_weight_in: 18.7,
  pressure_profile: '9 bar',
  brew_temperature: 93,
  brew_temperature_time: 5400,
  brew_time: 165,
  brew_quantity: 250,
  brew_quantity_type: ML,
  coffee_type: 'Lungo',
  coffee_concentration: 'thin',
  coffee_first_drip_time: 7,
  coffee_blooming_time: 45,
  brew_beverage_quantity: 262.4,
  brew_beverage_quantity_type: ML,
  method_of_preparation_tools: ['Paper filter', 'Kettle'],
  water: 'Tap water',
  vessel: 'Carafe',
  tds: 1.35,
  rating: 4,
  note: 'Sweet\nand round',
  attachments: ['a.jpg'],
  coordinates: { latitude: 48.1, longitude: 11.5 },
  favourite: true,
  best_brew: true,
  customInformation: { visualizer_id: 'v1' },
  reference_flow_profile: { type: REFERENCE_GRAPH_TYPE.BREW, uuid: 'one' },
  preparationDeviceBrew: { type: XENIA, params: { scriptStartId: 3 } },
  of_a_later_version: { kept: true },
} as object as Partial<Brew>;

const TYPED: Readonly<Record<keyof typeof TYPED_FIELDS, string>> = {
  grind_size: '2.4.7',
  grind_weight: '17.3',
  bean_weight_in: '17.8',
  mill_speed: '1100',
  brew_temperature: '91.5',
  pressure_profile: 'Turbo',
  brew_quantity: '260',
  brew_beverage_quantity: '38.4',
  tds: '9.12',
  coffee_type: 'Ristretto',
  coffee_concentration: 'strong',
  note: 'Bitter',
};
const TYPED_TIMES: Readonly<Record<keyof typeof TIME_FIELDS, string>> = {
  mill_timer: '0:00:15',
  brew_temperature_time: '1:02:03',
  brew_time: '0:00:31',
  coffee_blooming_time: '0:00:08',
  coffee_first_drip_time: '0:00:05',
};

const DRIP = ['coffee_first_drip_time'] as const;
const WATER = ['brew_quantity'] as const;

/** A method of every kind, and what no form of it asks for. */
const METHODS = [
  ['V60', DRIP],
  ['Moka pot', DRIP],
  ['Jar', DRIP],
  ['Lever', WATER],
  // These have a list of fields of their own, with all of them.
  ['Own V60', []],
  ['Own lever', WATER],
] as const satisfies readonly (readonly [
  string,
  readonly MeasuredBrewField[],
])[];

/** Each of these methods, and all of a brew comes along to the next one if that is switched on. */
function kitchenOfAll(): StoredForBrewing {
  const basic = kitchen();
  const { settings, preparations } = basic;
  const [{ tools }] = preparations;
  const own = (name: string, style_type: PREPARATION_STYLE_TYPE) => {
    const method = named(new Preparation(), name, {
      style_type,
      use_custom_parameters: true,
      tools,
    });
    switchAll(method.manage_parameters, true);
    method.manage_parameters.attachments = false;
    switchAll(method.default_last_coffee_parameters, true);
    return method;
  };
  switchAll(settings.default_last_coffee_parameters, true);
  return {
    ...basic,
    preparations: [
      ...preparations,
      named(new Preparation(), 'Moka pot', { style_type: PERCOLATION, tools }),
      own('Own V60', POUR_OVER),
      own('Own lever', ESPRESSO),
    ],
  };
}

/** What a machine was set to, that nobody can read any more. */
const UNREAD = { type: METICULOUS, params: null as object };

/** Numbers as texts, nothing where a value or a setting was, and a key that no version knows. */
function ofOlderVersion(): object {
  const { BREWS } = createLegacyBackup() as { BREWS: IBrew[] };
  const brew = BREWS.find(
    ({ config }) => config.uuid === LEGACY_OLD_FORMS_BREW_UUID,
  );
  return {
    ...omit(brew, 'config'),
    bean: 'Kenya',
    method_of_preparation: 'Lever',
    mill: 'Flat grinder',
    method_of_preparation_tools: ['Kettle'],
    preparationDeviceBrew: UNREAD,
  };
}

/** What a brew has, whichever of the two has stored it, and whether there is a curve. */
function plain(brew: IBrew): object {
  return {
    ...omit(brew, 'config', 'flow_profile'),
    hasCurve: brew.flow_profile !== '',
  };
}

/**
 * The form of today and the new rules on the same stored data: a brew that is done to in the
 * same way is stored with the same. What they differ in on purpose stands at the end. This
 * goes with the form of today.
 */
describe('a brew that is saved by the form of today and by the new rules', () => {
  let both: SavedByBoth;
  let stored: StoredForBrewing;

  beforeEach(() => {
    both = new SavedByBoth();
    stored = kitchenOfAll();
  });

  afterEach(() => both.close());

  /** A new brew that takes over all of the last one. */
  async function opensFilledIn(
    method: string,
    withScale = false,
  ): Promise<void> {
    stored.settings.manage_parameters.set_last_coffee_brew = true;
    await both.stores(
      withBrew(stored, { ...FULL, method_of_preparation: method }),
    );
    await both.opens({ preparation: method }, withScale);
  }

  async function opensStored(brew: object): Promise<void> {
    await both.stores(withBrew(stored, brew));
    await both.opens({ edit: STORED_BREW });
  }

  async function typesAll(): Promise<void> {
    for (const field of await both.has(TYPED_FIELDS)) {
      await both.types(field, TYPED[field]);
    }
    for (const field of await both.has(TIME_FIELDS)) {
      await both.types(field, TYPED_TIMES[field]);
    }
    await both.rates(3);
  }

  async function emptiesAll(): Promise<void> {
    for (const field of await both.has({ ...TYPED_FIELDS, ...TIME_FIELDS })) {
      await both.types(field, '');
    }
    await both.rates('none');
  }

  /** Both have stored the same, but for `unseen`, which only the form of today has kept. */
  function expectSame(
    { today, now }: Saved,
    unseen: readonly MeasuredBrewField[] = [],
  ): void {
    const nothing = Object.fromEntries(unseen.map((key) => [key, 0]));
    expect(plain(now)).toEqual({ ...plain(today), ...nothing });
    for (const key of unseen) {
      expect(today[key]).withContext(key).toBeGreaterThan(0);
    }
    const [at, then] = [now, today].map((brew) => brew.config.unix_timestamp);
    expect(Math.abs(at - then)).toBeLessThan(5);
  }

  for (const [method, unseen] of METHODS) {
    describe(`with ${method}`, () => {
      it('has the same of what was typed in every field', async () => {
        await both.stores(stored);
        await both.opens({ preparation: method });
        await both.chooses('bean_type', 'Kenya');
        await both.chooses('mill', 'Flat grinder');
        await both.chooses('water', 'Tap water');
        await both.chooses('vessel', 'Carafe');
        await typesAll();

        expectSame(await both.saves());
      });

      it('has the same of what was taken over, but for what nobody could see', async () => {
        await opensFilledIn(method);

        expectSame(await both.saves(), unseen);
      });

      it('has nothing in any field that was emptied by hand', async () => {
        await opensFilledIn(method);
        await emptiesAll();

        expectSame(await both.saves(), unseen);
      });

      it('has the same of a shot, over what was taken over', async () => {
        await opensFilledIn(method, true);
        await both.runs(9000, 36.4);
        await both.types('note', 'Bitter');

        expectSame(await both.saves(), unseen);
      });

      it('is the same as before when a stored one is only opened', async () => {
        await opensStored({ ...FULL, method_of_preparation: method });

        const saved = await both.saves();

        expectSame(saved);
        expect(plain(saved.now)).toEqual(
          jasmine.objectContaining({ ...FULL, method_of_preparation: method }),
        );
      });

      it('stays as the rules have stored it when the form of today saves it again', async () => {
        await opensFilledIn(method, true);
        await both.runs(9000, 36.4);
        const { now } = await both.saves();

        await both.opens({ edit: now.config.uuid });
        const { today } = await both.saves();

        expect(plain(today)).toEqual(plain(now));
        expect(today.config.unix_timestamp).toBe(now.config.unix_timestamp);
      });
    });
  }

  for (const method of ['V60', 'Lever']) {
    it(`has of fields that are switched off meanwhile only what was measured: ${method}`, async () => {
      await opensFilledIn(method, true);
      await both.runs(9000, 36.4);
      for (const field of [...MEASURED_BREW_FIELDS, 'note', 'tds'] as const) {
        await both.switchesOff(field);
      }

      const saved = await both.saves();

      expectSame(saved);
      expect(saved.now.brew_time).toBe(9);
      expect(saved.now.brew_temperature_time).toBe(0);
    });
  }

  for (const [method, amount, unseen] of [
    ['V60', 'brew_quantity', DRIP],
    ['Lever', 'brew_beverage_quantity', WATER],
  ] as const) {
    it(`has an amount that was taken from the scale, although its field is switched off then: ${method}`, async () => {
      await opensFilledIn(method, true);
      await both.weighs(amount, 38.2);
      await both.switchesOff(amount);

      const saved = await both.saves();

      expectSame(saved, unseen);
      expect(saved.now[amount]).toBe(38.2);
    });
  }

  for (const [name, amount, hides] of [
    [
      'another method does not have it then',
      'brew_quantity',
      () => both.chooses('method_of_preparation', 'Lever'),
    ],
    [
      'its field is switched off then',
      'brew_beverage_quantity',
      () => both.switchesOff('brew_beverage_quantity'),
    ],
  ] as const) {
    it(`has an amount that was taken from the scale after the shot, although ${name}`, async () => {
      await both.stores(stored);
      await both.opens({ preparation: 'V60' }, true);
      await both.runs(9000, 0);
      await both.weighs(amount, 221.5);
      await hides();

      const saved = await both.saves();

      expectSame(saved);
      expect(saved.now[amount]).toBe(221.5);
    });
  }

  it('has the time that somebody has set, a new one as well as a stored one', async () => {
    const at = new Date(2025, 11, 24, 7, 30, 15);
    await opensStored({ ...FULL, method_of_preparation: 'V60' });
    await both.dates(at);
    const again = await both.saves();
    await both.opens({ preparation: 'V60' });
    await both.dates(at);
    const added = await both.saves();

    for (const { today, now } of [again, added]) {
      expect(now.config.unix_timestamp).toBe(at.getTime() / 1000);
      expect(today.config.unix_timestamp).toBe(at.getTime() / 1000);
    }
  });

  describe('that was stored before', () => {
    it('is the same whatever an older version has left in it', async () => {
      await opensStored(ofOlderVersion());

      const saved = await both.saves();

      expectSame(saved);
      expect(plain(saved.now)).toEqual(
        jasmine.objectContaining({
          grind_weight: 18.5,
          brew_time: 185,
          legacy_unknown_field: { nested: [1, 'a', null, { deep: true }] },
          preparationDeviceBrew: UNREAD,
        }),
      );
    });

    for (const [name, brew] of [
      ['of an older version', ofOlderVersion()],
      ['of today', { ...FULL, method_of_preparation: 'V60' }],
    ] as const) {
      it(`is the same once something else was typed in every field: ${name}`, async () => {
        await opensStored(brew);
        await typesAll();

        expectSame(await both.saves());
      });

      it(`is the same once every field was emptied: ${name}`, async () => {
        await opensStored(brew);
        await emptiesAll();

        expectSame(await both.saves());
      });
    }

    for (const [name, bean_parts] of [
      [
        'two',
        [
          { bean: 'Kenya', grind_weight: 10, bean_weight_in: 10.2 },
          { bean: 'Brazil', grind_weight: 8.5, bean_weight_in: 8.5 },
        ],
      ],
      [
        'one of them twice',
        [
          { bean: 'Kenya', grind_weight: 10 },
          { bean: 'Brazil', grind_weight: 5 },
          { bean: 'Kenya', grind_weight: 3.5 },
        ],
      ],
    ] as const) {
      it(`is the same with several beans: ${name}`, async () => {
        await opensStored({
          ...FULL,
          method_of_preparation: 'Lever',
          bean_parts,
        });
        await both.types('note', 'Bitter');

        const saved = await both.saves();

        expectSame(saved);
        expect(saved.now.bean_parts).toHaveSize(2);
      });
    }

    for (const [from, to] of [
      ['V60', 'Lever'],
      ['Lever', 'Jar'],
      ['Own V60', 'V60'],
    ]) {
      it(`is the same with another method, which has other fields: ${from}, ${to}`, async () => {
        await opensStored({ ...FULL, method_of_preparation: from });
        await both.chooses('method_of_preparation', to);
        await both.types('note', 'Bitter');

        expectSame(await both.saves());
      });
    }

    it('is the same with every field switched off', async () => {
      switchAll(stored.settings.manage_parameters, false);
      await opensStored({ ...FULL, method_of_preparation: 'V60' });

      const saved = await both.saves();

      expectSame(saved);
      expect(plain(saved.now)).toEqual(jasmine.objectContaining(FULL));
    });
  });

  describe('on purpose is not the same', () => {
    it('in the milliseconds of a time, which stand beside its seconds', async () => {
      stored.settings.brew_milliseconds = true;
      await both.stores(stored);
      await both.opens({ preparation: 'Lever' });
      await both.types('coffee_blooming_time', '0:00:08.250');

      const { today, now } = await both.saves();

      const keys = [
        'coffee_blooming_time',
        'coffee_blooming_time_milliseconds',
      ] as const;
      expect(Object.values(pick(today, keys))).toEqual([8.25, 0]);
      expect(Object.values(pick(now, keys))).toEqual([8, 250]);
    });

    it('in milliseconds that are switched off: they go with the time that they were of', async () => {
      await opensStored({
        ...FULL,
        method_of_preparation: 'V60',
        coffee_blooming_time_milliseconds: 700,
      });
      await both.types('coffee_blooming_time', '0:00:31');

      const { today, now } = await both.saves();

      expect(today.coffee_blooming_time_milliseconds).toBe(700);
      expect(now.coffee_blooming_time_milliseconds).toBe(0);
    });

    it('after "Record anew": nothing is left of the shot before', async () => {
      await both.stores(
        withBrew(stored, { ...FULL, method_of_preparation: 'Lever' }),
      );
      await both.opens({ edit: STORED_BREW }, true);
      await both.recordsAnew();
      await both.runs(9000, 36.4);

      const { today, now } = await both.saves();

      expect([today.brew_quantity, today.tds]).toEqual([250, 1.35]);
      expect([now.brew_quantity, now.tds]).toEqual([0, 0]);
      expect(now.brew_beverage_quantity).toBe(today.brew_beverage_quantity);
    });

    it('in a first drip that no scale has found: the one that was taken over stays', async () => {
      await opensFilledIn('Lever', true);
      await both.runs(9000, 0);

      const { today, now } = await both.saves();

      expect(today.coffee_first_drip_time).toBe(0);
      expect(now.coffee_first_drip_time).toBe(FULL.coffee_first_drip_time);
    });

    it('in an amount that somebody has typed over one from the scale: it goes with its field', async () => {
      await both.stores(stored);
      await both.opens({ preparation: 'V60' }, true);
      await both.weighs('brew_quantity', 221.5);
      await both.types('brew_quantity', '230');
      await both.switchesOff('brew_quantity');

      const { today, now } = await both.saves();

      expect(today.brew_quantity).toBe(230);
      expect(now.brew_quantity).toBe(0);
    });

    it('in the machine of a stored brew, which is back with its method', async () => {
      await opensStored({ ...FULL, method_of_preparation: 'Lever' });
      await both.chooses('method_of_preparation', 'V60');
      await both.chooses('method_of_preparation', 'Lever');

      const { today, now } = await both.saves();

      expect(today.preparationDeviceBrew.type).toBe(NONE);
      expect(now.preparationDeviceBrew).toEqual(FULL.preparationDeviceBrew);
    });
  });
});
