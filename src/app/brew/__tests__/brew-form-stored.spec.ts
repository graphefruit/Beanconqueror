import { pick } from 'lodash';

import {
  MachineStub,
  MeticulousStub,
  SanremoStub,
  START_P1,
  STOP_P1,
} from '../../../brew-session/__tests__/machine-stubs';
import { RecordedScale } from '../../../brew-session/__tests__/recorded-devices';
import {
  runScript,
  STOP_SCRIPT,
  XeniaStub,
} from '../../../brew-session/__tests__/xenia-stub';
import { Brew } from '../../../classes/brew/brew';
import { BrewFlow } from '../../../classes/brew/brewFlow';
import { BREW_QUANTITY_TYPES_ENUM } from '../../../enums/brews/brewQuantityTypes';
import { IBrew } from '../../../interfaces/brew/iBrew';
import { jsonCopy } from '../../../stores/core/read-only';
import {
  connectMachine,
  kitchen,
  madeWith,
  withBrew,
} from '../../../test-utils/brew-form-data';
import {
  BrewFormHarness,
  StoredForBrewing,
} from '../../../test-utils/brew-form-harness';
import { itKnownWrong } from '../../../test-utils/known-wrong';
import { STORED_BREW, switchAll } from '../../../test-utils/stored-entries';

/** A pour-over with something in every field, and what the form shows of it. */
const FULL: Partial<Brew> = {
  // No form shows these yet.
  target_weight: 250,
  target_ratio: 250 / 18,
  reminders: {
    target: { on: true, before: 3, sound: true, vibration: false },
    own: [],
  },
  bean: 'Kenya',
  method_of_preparation: 'V60',
  mill: 'Flat grinder',
  grind_size: '14 clicks',
  grind_weight: 18.5,
  mill_speed: 900,
  // The form has no field for it yet, and keeps it all the same.
  mill_feed: 60,
  mill_timer: 12,
  mill_timer_milliseconds: 5,
  bean_weight_in: 18.7,
  brew_temperature: 93,
  pressure_profile: 'In three pours',
  method_of_preparation_tools: ['Paper filter', 'Kettle'],
  water: 'Tap water',
  vessel: 'Carafe',
  brew_temperature_time: 5400,
  brew_temperature_time_milliseconds: 40,
  brew_time: 165,
  brew_time_milliseconds: 350,
  coffee_blooming_time: 45,
  coffee_blooming_time_milliseconds: 700,
  brew_quantity: 300,
  brew_quantity_type: 'ML' as BREW_QUANTITY_TYPES_ENUM,
  brew_beverage_quantity: 262.4,
  coffee_type: 'Filter',
  coffee_concentration: 'light',
  tds: 1.35,
  rating: 4,
  note: 'Sweet\nand round',
};
const SHOWN = {
  'Bean Type': 'Kenya',
  Preparation: 'V60',
  Grinder: 'Flat grinder',
  'Grind Setting': '14 clicks',
  'Dose (g)': '18.5',
  'Grind Speed (rpm)': '900',
  'Grind Time': '0:12.005',
  'Bean weight (g)': '18.7',
  'Brew Temperature': '93',
  'Brew profile': 'In three pours',
  Accessories: 'Paper filter, Kettle',
  Water: 'Tap water',
  Vessel: 'Carafe',
  'Temperature Time': '1:30:00.040',
  'Brew time': '2:45.350',
  'Bloom Time / Pre-infusion': '0:45.700',
  'Amount of water': '300',
  'Unit of Amount of water': 'ml',
  'Beverage quantity': '262.4',
  'Unit of Beverage quantity': 'g',
  'Coffee Type': 'Filter',
  'Coffee Concentration': 'light',
  'Total dissolved solids %': '1.35',
  Rating: '4',
  Notes: 'Sweet\nand round',
  'Creation Date': '03.01.2026 06:45',
};
const MADE_AT = new Date(2026, 0, 3, 6, 45, 12).getTime() / 1000;
const ESPRESSO: Partial<Brew> = { ...FULL, method_of_preparation: 'Lever' };

/** Machines that brew an espresso, with the button that starts each and what it is told from there to "Done". */
const MACHINES: readonly {
  readonly name: string;
  readonly connected: () => MachineStub;
  readonly start: string;
  readonly commands: readonly string[];
}[] = [
  {
    name: 'a Sanremo YOU',
    connected: () => new SanremoStub(),
    start: 'Start, P1',
    commands: [START_P1, STOP_P1],
  },
  {
    name: 'a Xenia',
    connected: () => new XeniaStub(),
    start: 'Start timer',
    commands: [runScript(3), STOP_SCRIPT],
  },
  {
    name: 'a Meticulous',
    connected: () =>
      new MeticulousStub({
        profiles: { classic: 'Classic' },
        chosen: 'classic',
      }),
    start: 'Start timer',
    commands: ['load classic', 'start'],
  },
];

/** A brew as it is stored, without the notes on when it was written. */
function plain(brew: IBrew): IBrew {
  const { config, ...values } = jsonCopy(brew);
  return { ...values, config: pick(config, 'uuid', 'unix_timestamp') };
}

/**
 * A stored brew that is opened to be edited: what the form shows of it, also
 * of brews that are years old, and what is stored of it afterwards.
 */
describe('A stored brew in the form', () => {
  let form: BrewFormHarness;
  let stored: StoredForBrewing;

  beforeEach(() => {
    form = new BrewFormHarness();
    stored = kitchen();
  });

  afterEach(() => form.close());

  /** Opens the form of a stored brew; returns the brew as it was stored. */
  async function edit(
    fields: object,
    connect?: () => Promise<void> | void,
  ): Promise<IBrew> {
    const data = withBrew(stored, fields);
    const [brew] = data.brews;
    brew.config.unix_timestamp = MADE_AT;
    const before = plain(brew);
    await form.store(data);
    await connect?.();
    await form.open({ edit: STORED_BREW });
    return before;
  }

  /** What the form shows in the fields of these names. */
  async function shown(names: readonly string[]): Promise<object> {
    const texts = names.map((name) => form.fields.shown(name));
    const entries = (await Promise.all(texts)).map((text, i) => [
      names[i],
      text,
    ]);
    return Object.fromEntries(entries) as object;
  }

  it('shows everything it has', async () => {
    stored.settings.brew_milliseconds = true;

    await edit(FULL);

    expect(await shown(Object.keys(SHOWN))).toEqual(SHOWN);
  });

  it('is stored as it was when nothing is changed', async () => {
    const before = await edit(FULL);

    expect(plain(await form.save())).toEqual(before);
  });

  it('keeps what the form does not show', async () => {
    switchAll(stored.settings.manage_parameters, false);
    stored.settings.manage_parameters.note = true;
    const before = await edit(FULL);

    await form.fields.type('Notes', 'Bitter');

    expect(plain(await form.save())).toEqual({ ...before, note: 'Bitter' });
  });

  for (const [what, gone] of [
    ['bean', { bean: 'gone' }],
    ['preparation', { method_of_preparation: 'gone' }],
    ['grinder', { mill: 'gone' }],
    ['water', { water: 'gone' }],
    ['vessel', { vessel: 'gone' }],
  ] as const) {
    it(`keeps all its values when its ${what} was deleted`, async () => {
      const before = await edit({ ...FULL, ...gone });

      await form.fields.type('Notes', 'Bitter');

      expect(plain(await form.save())).toEqual({ ...before, note: 'Bitter' });
    });
  }

  describe('from an earlier version', () => {
    /** Numbers as text and texts as numbers, and fields it did not have. */
    const OLD = {
      method_of_preparation: 'V60',
      grind_size: 14,
      grind_weight: '18.5',
      brew_quantity: '250',
      brew_temperature: '93',
      brew_time: '185',
      coffee_blooming_time: null,
      mill_speed: '',
      note: null,
      rating: undefined,
      brew_time_milliseconds: undefined,
      vessel: undefined,
    };

    it('shows numbers that were stored as text, and nothing where nothing was stored', async () => {
      await edit(OLD);

      const SHOWN_OF_IT = {
        'Grind Setting': '14',
        'Dose (g)': '18.5',
        'Amount of water': '250',
        'Brew Temperature': '93',
        'Brew time': '3:05',
      };
      expect(await shown(Object.keys(SHOWN_OF_IT))).toEqual(SHOWN_OF_IT);
      for (const field of [
        'Bloom Time / Pre-infusion',
        'Grind Speed (rpm)',
        'Notes',
        'Rating',
        'Vessel',
      ]) {
        expect(await form.fields.empty(field))
          .withContext(field)
          .toBeTrue();
      }
    });

    it('is stored with numbers once it is saved', async () => {
      await edit(OLD);

      const { fields } = form;
      await fields.type('Grind Speed (rpm)', '900');

      expect(await form.save()).toEqual(
        jasmine.objectContaining<IBrew>({
          grind_size: '14',
          grind_weight: 18.5,
          brew_quantity: 250,
          brew_temperature: 93,
          brew_time: 185,
          coffee_blooming_time: 0,
          mill_speed: 900,
          note: '',
          rating: 0,
        }),
      );
    });

    itKnownWrong(
      'has its amount in grams when its unit is "gr"',
      'the form shows no unit, while the lists say grams',
      async () => {
        await edit({ ...FULL, brew_quantity_type: 'gr' });

        expect(await form.fields.shown('Unit of Amount of water')).toBe('g');
      },
    );
  });

  describe('by being opened', () => {
    itKnownWrong(
      'asks nothing of its machine',
      'the app connects to it and loads its scripts',
      async () => {
        const machine = new XeniaStub();
        connectMachine(stored, 'Lever', machine);

        await edit(madeWith(machine), () => machine.install());

        expect(machine.asked).toEqual([]);
      },
    );

    itKnownWrong(
      'keeps the profile it was brewed with when its machine has it no more',
      'it is stored without a profile then',
      async () => {
        const machine = new MeticulousStub({
          profiles: { classic: 'Classic' },
          chosen: 'deleted',
        });
        connectMachine(stored, 'Lever', machine);
        const before = await edit(madeWith(machine), () => machine.install());

        const { preparationDeviceBrew } = plain(await form.save());

        expect(preparationDeviceBrew).toEqual(before.preparationDeviceBrew);
      },
    );

    itKnownWrong(
      'gets nothing of a machine that was connected to its preparation since',
      'it is stored with what a new brew on that machine starts with',
      async () => {
        const profiles = { classic: 'Classic' };
        const machine = new MeticulousStub({ profiles });
        connectMachine(stored, 'Lever', machine);
        const before = await edit(ESPRESSO, () => machine.install());

        const { preparationDeviceBrew } = plain(await form.save());

        expect(preparationDeviceBrew).toEqual(before.preparationDeviceBrew);
      },
    );
  });

  it('starts nothing at its Xenia when the time of its first drip is changed', async () => {
    const machine = new XeniaStub({ firstDrip: 4 });
    connectMachine(stored, 'Lever', machine);
    await edit({ ...madeWith(machine), note: 'Sweet' }, () =>
      machine.install(),
    );

    await form.fields.setTime('First drip time', '0:09');
    const { coffee_first_drip_time, note } = await form.save();

    expect(machine.received).toEqual([]);
    expect({ coffee_first_drip_time, note }).toEqual({
      coffee_first_drip_time: 9,
      note: 'Sweet',
    });
  });

  it('has the time and the weight of a new recording once it is recorded anew', async () => {
    const scale = new RecordedScale();
    await edit(ESPRESSO, () => form.connect(scale));

    await form.recordAnew();
    expect(await form.fields.empty('Brew time')).toBeTrue();
    await form.tap('Start timer');
    scale.put({ brew: 8 });
    await form.wait(5000);
    await form.tap('Done');

    const brew = await form.save();
    expect(brew.brew_time).toBe(5);
    expect(brew.brew_beverage_quantity).toBe(8);
    expect(brew.grind_weight).toBe(18.5);
    const { weight } = form.file(brew.flow_profile) as BrewFlow;
    expect(weight.at(-1).actual_weight).toBe(8);
  });

  for (const { name, connected, start, commands } of MACHINES) {
    it(`starts its machine and has the new pressure once it is recorded anew: ${name}`, async () => {
      const machine = connected();
      connectMachine(stored, 'Lever', machine);
      const brewed = { ...ESPRESSO, ...madeWith(machine) };
      await edit(brewed, () => machine.install());

      await form.recordAnew();
      expect(machine.received).toEqual([]);
      await form.tap(start);
      await form.wait(10_000);
      await form.tap('Done');

      const brew = await form.save();
      expect(machine.received.map(({ command }) => command)).toEqual(commands);
      const { pressureFlow } = form.file(brew.flow_profile) as BrewFlow;
      expect(pressureFlow.at(-1).actual_pressure).toBe(9);
    });
  }
});
