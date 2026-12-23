import { Bean } from '../../../../classes/bean/bean';
import { Brew } from '../../../../classes/brew/brew';
import { Mill } from '../../../../classes/mill/mill';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationTool } from '../../../../classes/preparation/preparationTool';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import {
  Move2Device,
  Move2Params,
} from '../../../../classes/preparationDevice/move2/move2Device';
import { Settings } from '../../../../classes/settings/settings';
import { Vessel } from '../../../../classes/vessel/vessel';
import { Water } from '../../../../classes/water/water';
import { BrewTimerComponent } from '../../../../components/brew-timer/brew-timer.component';
import { TimerComponent } from '../../../../components/timer/timer.component';
import { BREW_QUANTITY_TYPES_ENUM } from '../../../../enums/brews/brewQuantityTypes';
import { PREPARATION_SORT_AFTER } from '../../../../enums/preparations/preparationSortAfter';
import { PREPARATION_SORT_ORDER } from '../../../../enums/preparations/preparationSortOrder';
import { IBrew } from '../../../../interfaces/brew/iBrew';
import { IMillBurr } from '../../../../interfaces/mill/iMill';
import { IBrewParameter } from '../../../../interfaces/parameter/iBrewParameter';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import {
  BrewFormHarness,
  StoredForBrewing,
  WayIn,
} from '../../../../test-utils/brew-form-harness';

type Parameter = keyof IBrewParameter;

function withUuid<T extends { config: { uuid: string } }>(
  entry: T,
  uuid: string,
  fields: Partial<T> = {},
): T {
  Object.assign(entry, fields);
  entry.config.uuid = uuid;
  return entry;
}

/** An entry named like its uuid; the lists of beans and grinders sort by name. */
function named<T extends { name: string; config: { uuid: string } }>(
  entry: T,
  uuid: string,
  fields: Partial<T> = {},
): T {
  entry.name = uuid;
  return withUuid(entry, uuid, fields);
}

/** A brew made at this time, which is its uuid as well. */
function brewAt(at: number, fields: Partial<Brew>): Brew {
  const brew = withUuid(new Brew(), `${at}`, fields);
  brew.config.unix_timestamp = at;
  return brew;
}

/** Connects a Move 2 that starts per bean and is out of reach just now. */
function withMove2(preparation: Preparation): void {
  const machine = preparation.connectedPreparationDevice;
  machine.type = PreparationDeviceType.MOVE2;
  machine.bluetoothId = 'move2';
  machine.customParams = { stopWeightStart: 'bean' };
  spyOn(Move2Device.prototype, 'connect').and.callFake((_connected, failed) => {
    failed();
    return Promise.resolve();
  });
  spyOn(Move2Device.prototype, 'destroy');
}

/** The brew, made with this machine and this stop. */
function stoppedAt(brew: Brew, weight: number): Brew {
  brew.preparationDeviceBrew = {
    type: PreparationDeviceType.MOVE2,
    params: Object.assign(new Move2Params(), { stopAtWeight: weight }),
  };
  return brew;
}

/** Burrs that were added to their grinder at this time. */
function burr(uuid: string, addedAt: number): IMillBurr {
  return {
    config: { uuid, unix_timestamp: addedAt },
    name: uuid,
    archived: false,
  };
}

function switchAll(switches: object, on: boolean): void {
  for (const [key, value] of Object.entries(switches)) {
    if (typeof value === 'boolean') {
      (switches as Record<string, boolean>)[key] = on;
    }
  }
}

/** The first bean, preparation and grinder of their lists. */
const FIRST = {
  bean: 'brazil',
  method_of_preparation: 'aeropress',
  mill: 'comandante',
};

/**
 * The values of the brew before, by the switch that takes them over. The
 * accessories and the vessel depend on the preparation as well and have cases
 * of their own.
 */
const BEFORE: Readonly<
  Record<
    Exclude<Parameter, 'method_of_preparation_tool' | 'vessel'>,
    Partial<IBrew>
  >
> = {
  bean_type: { bean: 'kenya' },
  method_of_preparation: { method_of_preparation: 'espresso' },
  mill: { mill: 'niche' },
  grind_size: { grind_size: '14' },
  grind_weight: { grind_weight: 18 },
  mill_speed: { mill_speed: 900 },
  mill_timer: { mill_timer: 12, mill_timer_milliseconds: 340 },
  bean_weight_in: { bean_weight_in: 18.5 },
  pressure_profile: { pressure_profile: '9 bar' },
  brew_temperature: { brew_temperature: 93 },
  brew_temperature_time: {
    brew_temperature_time: 40,
    brew_temperature_time_milliseconds: 100,
  },
  brew_time: { brew_time: 28, brew_time_milliseconds: 500 },
  brew_quantity: {
    brew_quantity: 250,
    brew_quantity_type: 'ML' as BREW_QUANTITY_TYPES_ENUM,
  },
  coffee_type: { coffee_type: 'Ristretto' },
  coffee_concentration: { coffee_concentration: 'strong' },
  coffee_first_drip_time: {
    coffee_first_drip_time: 6,
    coffee_first_drip_time_milliseconds: 200,
  },
  coffee_blooming_time: {
    coffee_blooming_time: 30,
    coffee_blooming_time_milliseconds: 700,
  },
  brew_beverage_quantity: {
    brew_beverage_quantity: 36,
    brew_beverage_quantity_type: 'ML' as BREW_QUANTITY_TYPES_ENUM,
  },
  tds: { tds: 9.5 },
  water: { water: 'tap' },
  rating: { rating: 4 },
  note: { note: 'fruity' },
};

const PARAMETERS = Object.keys(BEFORE) as (keyof typeof BEFORE)[];
/** These only count for the grinder they were used with. */
const OF_THE_GRINDER: readonly Parameter[] = [
  'grind_size',
  'mill_speed',
  'mill_timer',
];
const TAKEN_KEYS = Object.values(BEFORE).flatMap(
  (values) => Object.keys(values) as (keyof IBrew)[],
);

/** What a brew has in every field that can be taken over. */
function valuesOf(brew: Readonly<IBrew>): Partial<IBrew> {
  return Object.fromEntries(TAKEN_KEYS.map((key) => [key, brew[key]]));
}

/** A new brew nothing was taken over into. */
const NOTHING_TAKEN = { ...valuesOf(new Brew()), ...FIRST };

/**
 * A new brew can start with the values of an earlier one: the last, the last
 * with a preparation, or the one that is repeated. Opened as the app opens it,
 * on stored data.
 */
describe('A new brew that starts from an earlier one', () => {
  let form: BrewFormHarness;
  let stored: StoredForBrewing;
  let settings: Settings;
  let espresso: Preparation;
  let last: Brew;

  beforeEach(() => {
    settings = new Settings();
    settings.brew_milliseconds = true;
    // Without it the list starts with the preparation of the last brew.
    settings.preparation_sort.OPEN = {
      sort_after: PREPARATION_SORT_AFTER.NAME,
      sort_order: PREPARATION_SORT_ORDER.ASCENDING,
    };
    switchAll(settings.manage_parameters, true);
    switchAll(settings.default_last_coffee_parameters, false);
    switchAll(settings.repeat_coffee_parameters, false);

    espresso = named(new Preparation(), 'espresso');
    last = withUuid(
      new Brew(),
      'last',
      Object.assign({}, ...Object.values(BEFORE)) as Partial<Brew>,
    );
    last.config.unix_timestamp = 2000;
    stored = {
      settings,
      beans: [named(new Bean(), 'brazil'), named(new Bean(), 'kenya')],
      preparations: [named(new Preparation(), 'aeropress'), espresso],
      mills: [named(new Mill(), 'comandante'), named(new Mill(), 'niche')],
      waters: [named(new Water(), 'tap')],
      brews: [last],
    };
    form = new BrewFormHarness();
  });

  afterEach(() => form.leave());

  async function open(way?: WayIn): Promise<Readonly<IBrew>> {
    await form.store(stored);
    return form.open(way);
  }

  /** The switches of the two ways, and what a repeat always takes over. */
  const WAYS = [
    {
      name: 'a new brew starts with the last one',
      switches: () => settings.default_last_coffee_parameters,
      way: {},
      always: {},
    },
    {
      name: 'a brew is repeated',
      switches: () => settings.repeat_coffee_parameters,
      way: { repeat: 'last' },
      always: BEFORE.method_of_preparation,
    },
  ];

  for (const { name, switches, way, always } of WAYS) {
    describe(`when ${name}`, () => {
      for (const parameter of PARAMETERS) {
        it(`takes over ${parameter} alone when only this is switched on`, async () => {
          switches()[parameter] = true;
          if (OF_THE_GRINDER.includes(parameter)) {
            // The new brew keeps the first grinder.
            last.mill = FIRST.mill;
          }

          const brew = await open(way);

          expect(valuesOf(brew)).toEqual({
            ...NOTHING_TAKEN,
            ...always,
            ...BEFORE[parameter],
          });
        });
      }

      it('takes over nothing that is not in the form', async () => {
        switchAll(switches(), true);
        switchAll(settings.manage_parameters, false);
        settings.manage_parameters.set_last_coffee_brew = true;

        const brew = await open(way);

        expect(valuesOf(brew)).toEqual({
          ...NOTHING_TAKEN,
          ...BEFORE.method_of_preparation,
        });
      });

      it('takes over the milliseconds only while the app shows them', async () => {
        switchAll(switches(), true);
        settings.brew_milliseconds = false;

        const brew = await open(way);

        expect(brew.brew_time).toBe(28);
        expect([
          brew.mill_timer_milliseconds,
          brew.brew_temperature_time_milliseconds,
          brew.brew_time_milliseconds,
          brew.coffee_first_drip_time_milliseconds,
          brew.coffee_blooming_time_milliseconds,
        ]).toEqual([0, 0, 0, 0, 0]);
      });

      it('keeps the first of the list for an archived bean, preparation and grinder', async () => {
        switchAll(switches(), true);
        stored.beans[1].finished = true;
        espresso.finished = true;
        stored.mills[1].finished = true;

        const brew = await open(way);

        expect(brew.bean).toBe('brazil');
        expect(brew.method_of_preparation).toBe('aeropress');
        expect(brew.mill).toBe('comandante');
        expect(brew.grind_size).toBe('');
      });

      it('takes the grind size last used with the grinder it gets instead of an archived one', async () => {
        switchAll(switches(), true);
        stored.mills[1].finished = true;
        const onTheFirst = brewAt(1000, {
          mill: 'comandante',
          method_of_preparation: 'espresso',
          grind_size: '22',
        });
        stored = { ...stored, brews: [onTheFirst, last] };

        const brew = await open(way);

        expect(brew.mill).toBe('comandante');
        expect(brew.grind_size).toBe('22');
      });

      for (const [burrs, storedAs, expected] of [
        ['the burrs', 'ssp', 'ssp'],
        ['the original burrs', undefined, 'niche'],
      ]) {
        it(`takes over ${burrs} with the grinder`, async () => {
          switches().mill = true;
          stored.mills[1].burrs = [burr('niche', 1000), burr('ssp', 1500)];
          last.mill_burr = storedAs;

          expect((await open(way)).mill_burr).toBe(expected);
        });
      }

      it('takes over water that is used up', async () => {
        switches().water = true;
        stored.waters[0].finished = true;

        expect((await open(way)).water).toBe('tap');
      });

      it('takes over the accessories the preparation still has', async () => {
        switches().method_of_preparation = true;
        switches().method_of_preparation_tool = true;
        espresso.tools = [
          named(new PreparationTool(), 'basket'),
          named(new PreparationTool(), 'puck screen', { archived: true }),
        ];
        last.method_of_preparation_tools = ['puck screen', 'basket', 'gone'];

        expect((await open(way)).method_of_preparation_tools).toEqual([
          'basket',
        ]);
      });
    });
  }

  describe('when other burrs are in its grinder now', () => {
    /** The original burrs, which the last brew was made with, and others. */
    let burrs: [own: IMillBurr, others: IMillBurr];

    /** A brew that was ground with the other burrs. */
    const onOthers = (at: number, fields: Partial<Brew>) =>
      brewAt(at, { mill: 'niche', mill_burr: 'ssp', ...fields });

    const REASONS = [
      {
        because: 'they were installed since',
        happens: () => (burrs[1].installed_at = 3000),
      },
      {
        because: 'they were used since with another preparation',
        happens: () => {
          const since = onOthers(3000, { method_of_preparation: 'aeropress' });
          stored = { ...stored, brews: [last, since] };
        },
      },
      {
        because: 'its own are archived',
        happens: () => (burrs[0].archived = true),
      },
    ];

    beforeEach(() => {
      switchAll(settings.default_last_coffee_parameters, true);
      switchAll(settings.repeat_coffee_parameters, true);
      burrs = [burr('niche', 1000), burr('ssp', 1500)];
      stored.mills[1].burrs = burrs;
    });

    for (const { because, happens } of REASONS) {
      it(`gives them to a new brew, without a grind size, when ${because}`, async () => {
        happens();

        const brew = await open({ preparation: 'espresso' });

        expect(brew.mill).toBe('niche');
        expect(brew.mill_burr).toBe('ssp');
        expect(brew.grind_size).toBe('');
      });
    }

    it('takes the grind size last used with them and the preparation', async () => {
      const before = onOthers(1800, {
        method_of_preparation: 'espresso',
        grind_size: '38',
      });
      const since = onOthers(3000, {
        method_of_preparation: 'aeropress',
        grind_size: '60',
      });
      stored = { ...stored, brews: [before, last, since] };

      const brew = await open({ preparation: 'espresso' });

      expect(brew.mill_burr).toBe('ssp');
      expect(brew.grind_size).toBe('38');
    });

    it('repeats a brew with its own burrs and grind size', async () => {
      burrs[1].installed_at = 3000;

      const brew = await open({ repeat: 'last' });

      expect(brew.mill_burr).toBe('niche');
      expect(brew.grind_size).toBe('14');
    });

    it('leaves archived burrs and their grind size out of a repeated brew', async () => {
      burrs[0].archived = true;

      const brew = await open({ repeat: 'last' });

      expect(brew.mill).toBe('niche');
      expect(brew.mill_burr).toBeUndefined();
      expect(brew.grind_size).toBe('');
    });
  });

  describe('by the way into the form', () => {
    /** An older brew with the espresso, and a newer one with the AeroPress. */
    beforeEach(() => {
      settings.manage_parameters.set_last_coffee_brew = true;
      switchAll(settings.default_last_coffee_parameters, true);
      const newest = brewAt(3000, {
        bean: 'kenya',
        mill: 'niche',
        method_of_preparation: 'aeropress',
        grind_size: '22',
        grind_weight: 15,
        bean_parts: [
          { bean: 'kenya', grind_weight: 10 },
          { bean: 'brazil', grind_weight: 5 },
        ],
      });
      stored = { ...stored, brews: [last, newest] };
    });

    it('takes the last brew of all from "New brew"', async () => {
      const brew = await open();

      expect(brew.method_of_preparation).toBe('aeropress');
      expect(brew.grind_size).toBe('22');
      expect(brew.bean_parts).toEqual([
        { bean: 'kenya', grind_weight: 10 },
        { bean: 'brazil', grind_weight: 5 },
      ]);
    });

    it('finds the last brew without building all stored brews', async () => {
      const allBrews = spyOn(
        UIBrewStorage.prototype,
        'getAllEntries',
      ).and.callThrough();

      const brew = await open({ preparation: 'espresso' });

      expect(brew.grind_size).toBe('14');
      expect(allBrews).not.toHaveBeenCalled();
    });

    it('takes the last brew with a preparation from "Brew" at it', async () => {
      const brew = await open({ preparation: 'espresso' });

      expect(valuesOf(brew)).toEqual(valuesOf(last));
    });

    it('takes the last brew of all from "Brew" at a bean, but this bean alone with the whole dose', async () => {
      const brew = await open({ bean: 'brazil' });

      expect(brew.bean).toBe('brazil');
      expect(brew.bean_parts).toBeUndefined();
      expect(brew.grind_weight).toBe(15);
      expect(brew.method_of_preparation).toBe('aeropress');
      expect(brew.grind_size).toBe('22');
    });

    for (const [state, prefills] of [
      ['on', true],
      ['off', false],
    ] as const) {
      it(`stops at the weight of this bean from "Brew" at it with prefilling ${state}`, async () => {
        settings.manage_parameters.set_last_coffee_brew = prefills;
        // The preparation of the last brew stands first in the list.
        settings.preparation_sort.OPEN = new Settings().preparation_sort.OPEN;
        withMove2(espresso);
        const older = withUuid(new Brew(), 'older', {
          bean: 'kenya',
          method_of_preparation: 'espresso',
        });
        last.bean = 'brazil';
        stored = {
          ...stored,
          brews: [stoppedAt(last, 40), stoppedAt(older, 33)],
        };

        const brew = await open({ bean: 'kenya' });

        expect(brew.method_of_preparation).toBe('espresso');
        expect(
          (brew.preparationDeviceBrew.params as Move2Params).stopAtWeight,
        ).toBe(33);
      });
    }

    it('asks the preparation for its own switches when it has some', async () => {
      settings.manage_parameters.set_last_coffee_brew = false;
      espresso.use_custom_parameters = true;
      switchAll(espresso.manage_parameters, true);
      switchAll(espresso.default_last_coffee_parameters, false);
      espresso.default_last_coffee_parameters.grind_weight = true;

      const brew = await open({ preparation: 'espresso' });

      expect(valuesOf(brew)).toEqual({
        ...NOTHING_TAKEN,
        ...BEFORE.method_of_preparation,
        ...BEFORE.grind_weight,
      });
    });

    describe('when only single preparations prefill', () => {
      let aeropress: Preparation;

      beforeEach(() => {
        settings.manage_parameters.set_last_coffee_brew = false;
        switchAll(settings.default_last_coffee_parameters, true);
        aeropress = stored.preparations[0];
        const older = brewAt(1000, {
          method_of_preparation: 'aeropress',
          mill: 'comandante',
          grind_size: '20',
        });
        stored = { ...stored, brews: [older, last] };
      });

      it('takes the last brew when its preparation does, whichever stands first', async () => {
        espresso.manage_parameters.set_last_coffee_brew = true;

        const brew = await open();

        expect(brew.method_of_preparation).toBe('espresso');
        expect(brew.grind_size).toBe('14');
      });

      it('takes the last brew of the first preparation when only this one does', async () => {
        aeropress.manage_parameters.set_last_coffee_brew = true;

        const brew = await open();

        expect(brew.method_of_preparation).toBe('aeropress');
        expect(brew.grind_size).toBe('20');
      });

      for (const { how, enter } of [
        {
          how: 'the form opens with it',
          enter: () => open({ preparation: 'espresso' }),
        },
        {
          how: 'it is chosen in the form',
          enter: async () => {
            const brew = await open({ preparation: 'aeropress' });
            await form.choose('Preparation', 'espresso');
            return brew;
          },
        },
      ]) {
        it(`fills in the vessel of a preparation that does when ${how}`, async () => {
          espresso.manage_parameters.set_last_coffee_brew = true;
          last.vessel = 'mug';
          stored = { ...stored, vessels: [named(new Vessel(), 'mug')] };

          const brew = await enter();

          expect(brew.method_of_preparation).toBe('espresso');
          expect(brew.vessel).toBe('mug');
        });
      }

      it('leaves an archived preparation out of it', async () => {
        espresso.manage_parameters.set_last_coffee_brew = true;
        espresso.finished = true;

        expect(valuesOf(await open())).toEqual(NOTHING_TAKEN);
      });
    });

    const WAYS_IN: readonly { from: string; way: WayIn; chosen: object }[] = [
      { from: '"New brew"', way: {}, chosen: {} },
      {
        from: '"Brew" at a preparation',
        way: { preparation: 'espresso' },
        chosen: { method_of_preparation: 'espresso' },
      },
      {
        from: '"Brew" at a bean',
        way: { bean: 'kenya' },
        chosen: { bean: 'kenya' },
      },
    ];
    for (const { from, way, chosen } of WAYS_IN) {
      it(`chooses bean, preparation and grinder and leaves the recipe empty from ${from} while prefilling is off`, async () => {
        settings.manage_parameters.set_last_coffee_brew = false;

        const brew = await open(way);

        expect(valuesOf(brew)).toEqual({ ...NOTHING_TAKEN, ...chosen });
        expect(brew.vessel).toBe('');
        expect(brew.method_of_preparation_tools).toEqual([]);
      });
    }
  });

  describe('on the screen', () => {
    beforeEach(() => switchAll(settings.repeat_coffee_parameters, true));

    /** Repeats the last brew; the timers show its times a moment later. */
    async function repeatOnScreen(): Promise<void> {
      await open({ repeat: 'last' });
      await new Promise((resolve) => setTimeout(resolve, 300));
    }

    /** What the input with this label shows. */
    async function shown(label: string): Promise<string | undefined> {
      const input = [...form.element.querySelectorAll('ion-input')].find(
        (field) => field.label === label,
      );
      return (await input?.getInputElement())?.value;
    }

    it('shows the times it took over in their timers', async () => {
      stored.mills[1].has_timer = true;

      await repeatOnScreen();

      expect({
        mill: await shown('Grind Time'),
        temperature: await shown('Temperature Time'),
        brew: await shown('Brew time'),
        bloom: await shown('Bloom Time / Pre-infusion'),
      }).toEqual({
        mill: '0:12.340',
        temperature: '0:40.100',
        brew: '0:28.500',
        bloom: '0:30.700',
      });
    });

    it('names the burrs it took over with the grinder', async () => {
      stored.mills[1].burrs = [burr('niche', 1000), burr('ssp', 1500)];
      last.mill_burr = 'ssp';

      await repeatOnScreen();

      expect(form.choice('Grinder').selectedText).toBe('niche – ssp');
    });

    it('sets no time any more once it was left', async () => {
      await open({ repeat: 'last' });
      const set = [
        spyOn(BrewTimerComponent.prototype, 'setTime'),
        spyOn(TimerComponent.prototype, 'setTime'),
      ];

      form.leave();
      await new Promise((resolve) => setTimeout(resolve, 300));

      expect(set.flatMap((time) => time.calls.allArgs())).toEqual([]);
    });

    it('names water that is used up', async () => {
      stored.waters[0].name = 'Tap water';
      stored.waters[0].finished = true;

      await repeatOnScreen();

      expect(form.choice('Water').selectedText).toBe('Tap water');
    });
  });
});
