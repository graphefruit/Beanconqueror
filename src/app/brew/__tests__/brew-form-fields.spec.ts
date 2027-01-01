import { omit, pick } from 'lodash';

import { IBrew } from '../../../interfaces/brew/iBrew';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { DRAFT_KEYS, EMPTY_VALUES } from '../../../stores/brews/brew-draft';
import { kitchen, withBrew } from '../../../test-utils/brew-form-data';
import { BrewFormFields } from '../../../test-utils/brew-form-fields';
import {
  BrewFormHarness,
  StoredForBrewing,
} from '../../../test-utils/brew-form-harness';
import { itKnownWrong } from '../../../test-utils/known-wrong';
import { STORED_BREW, switchAll } from '../../../test-utils/stored-entries';
import { BrewPopoverExtractionComponent } from '../brew-popover-extraction/brew-popover-extraction.component';

/** What is entered into a field, what it shows then, and what the brew has of it. */
interface Entry {
  readonly field: string;
  readonly enter: (fields: BrewFormFields) => Promise<void>;
  readonly shows: string;
  readonly stores: Partial<IBrew>;
}

function typed(
  field: string,
  text: string,
  stores: object,
  shows = text,
): Entry {
  return { field, enter: (fields) => fields.type(field, text), shows, stores };
}

function timed(field: string, time: string, stores: object): Entry {
  const enter = (fields: BrewFormFields) => fields.setTime(field, time);
  return { field, enter, shows: time, stores };
}

function chosen(field: string, names: string[], stores: object): Entry {
  const enter = (fields: BrewFormFields) => fields.choose(field, ...names);
  return { field, enter, shows: names.join(', '), stores };
}

/** The fields of every brew. */
const EVERY_BREW: readonly Entry[] = [
  chosen('Bean Type', ['Kenya'], { bean: 'Kenya' }),
  chosen('Grinder', ['Flat grinder'], { mill: 'Flat grinder' }),
  typed('Grind Setting', '2,5 clicks', { grind_size: '2,5 clicks' }),
  typed('Grind Speed (rpm)', '900', { mill_speed: 900 }),
  timed('Grind Time', '0:12', { mill_timer: 12 }),
  typed('Bean weight (g)', '18,7', { bean_weight_in: 18.7 }, '18.7'),
  typed('Dose (g)', '18,5', { grind_weight: 18.5 }, '18.5'),
  typed('Brew Temperature', '93', { brew_temperature: 93 }),
  typed('Brew profile', '9 bar', { pressure_profile: '9 bar' }),
  chosen('Accessories', ['Paper filter', 'Kettle'], {
    method_of_preparation_tools: ['Paper filter', 'Kettle'],
  }),
  chosen('Water', ['Tap water'], { water: 'Tap water' }),
  chosen('Vessel', ['Carafe'], { vessel: 'Carafe' }),
  timed('Temperature Time', '0:40', { brew_temperature_time: 40 }),
  timed('Bloom Time / Pre-infusion', '0:45', { coffee_blooming_time: 45 }),
  typed('Coffee Type', 'Ristretto', { coffee_type: 'Ristretto' }),
  typed('Coffee Concentration', 'strong', { coffee_concentration: 'strong' }),
  typed('Notes', 'Sweet\nand round', { note: 'Sweet\nand round' }),
  typed('Beverage quantity', '36,5', { brew_beverage_quantity: 36.5 }, '36.5'),
  chosen('Unit of Beverage quantity', ['ml'], {
    brew_beverage_quantity_type: 'ML',
  }),
  typed('Total dissolved solids %', '1,35', { tds: 1.35 }, '1.35'),
  {
    field: 'Rating',
    enter: (fields) => fields.rate(4),
    shows: '4',
    stores: { rating: 4 },
  },
];

const WATER: readonly Entry[] = [
  typed('Amount of water', '300', { brew_quantity: 300 }),
  chosen('Unit of Amount of water', ['ml'], { brew_quantity_type: 'ML' }),
];
const FIRST_DRIP = timed('First drip time', '0:06', {
  coffee_first_drip_time: 6,
});
const minutes = timed('Brew time', '2:45', { brew_time: 165 });
const hours = timed('Brew time', '12:00:00', { brew_time: 43_200 });

/** Each kind of brew with its preparation and the fields it has. */
const KINDS = [
  {
    kind: 'a pour-over',
    preparation: 'V60',
    fields: [...EVERY_BREW, ...WATER, minutes],
  },
  {
    kind: 'an espresso',
    preparation: 'Lever',
    fields: [...EVERY_BREW, FIRST_DRIP, minutes],
  },
  {
    kind: 'a cold brew',
    preparation: 'Jar',
    fields: [...EVERY_BREW, ...WATER, hours],
  },
];

/** The numbers of a pour-over, and what the brew has of them. */
const NUMBERS = {
  'Dose (g)': 'grind_weight',
  'Bean weight (g)': 'bean_weight_in',
  'Grind Speed (rpm)': 'mill_speed',
  'Brew Temperature': 'brew_temperature',
  'Amount of water': 'brew_quantity',
  'Beverage quantity': 'brew_beverage_quantity',
  'Total dissolved solids %': 'tds',
} as const satisfies Record<string, keyof IBrew>;

/** What is measured of an espresso. */
const MEASURED = [
  'Brew time',
  'First drip time',
  'Bloom Time / Pre-infusion',
  'Beverage quantity',
  'Total dissolved solids %',
];

/** What a new brew has before anything is entered: the first of each list. */
const NEW = {
  // Nobody has a target for it, so none is stored.
  ...omit(EMPTY_VALUES, 'target_weight', 'target_ratio'),
  bean: 'Brazil',
  mill: 'Conical grinder',
};

/** What a stored brew has in the fields of the form. */
function valuesOf(brew: IBrew): Partial<IBrew> {
  return pick(brew, Object.values(DRAFT_KEYS).flat());
}

/** The values of a stored brew, none of which is what the tables enter. */
const BEFORE: Partial<IBrew> = {
  ...NEW,
  grind_size: '14',
  grind_weight: 15,
  mill_speed: 600,
  mill_timer: 9,
  bean_weight_in: 15.2,
  brew_temperature: 90,
  pressure_profile: '6 bar',
  brew_quantity: 250,
  brew_beverage_quantity: 210,
  brew_temperature_time: 30,
  brew_time: 150,
  coffee_blooming_time: 35,
  coffee_first_drip_time: 8,
  coffee_type: 'Lungo',
  coffee_concentration: 'thin',
  tds: 1.2,
  rating: 3,
  note: 'Bitter',
};

/**
 * Each field is typed, set or chosen as a person does it: what it shows then,
 * and what is stored of the brew.
 */
describe('The fields of a brew', () => {
  let form: BrewFormHarness;
  let stored: StoredForBrewing;

  beforeEach(() => {
    form = new BrewFormHarness();
    stored = kitchen();
  });

  afterEach(() => form.close());

  /** Opens the form of a new brew with this preparation. */
  async function openNew(preparation: string): Promise<BrewFormFields> {
    await form.store(stored);
    await form.open({ preparation });
    return form.fields;
  }

  /** Opens the form of a stored brew that has these values. */
  async function edit(values: Partial<IBrew>): Promise<BrewFormFields> {
    await form.store(withBrew(stored, values));
    await form.open({ edit: STORED_BREW });
    return form.fields;
  }

  for (const { kind, preparation, fields } of KINDS) {
    // What every brew has is entered one by one in a pour-over alone.
    const own = fields.filter(
      (entry) => preparation === 'V60' || !EVERY_BREW.includes(entry),
    );
    for (const { field, enter, shows, stores } of own) {
      it(`take "${shows.replace('\n', ' ')}" for "${field}" of ${kind}`, async () => {
        const entered = await openNew(preparation);

        await enter(entered);

        expect(await entered.shown(field)).toBe(shows);
        expect(valuesOf(await form.save())).toEqual({
          ...NEW,
          method_of_preparation: preparation,
          ...stores,
        });
      });
    }

    it(`take other values than the stored ones of ${kind}`, async () => {
      const before = { ...BEFORE, method_of_preparation: preparation };
      const entered = await edit(before);

      for (const { enter } of fields) {
        await enter(entered);
      }

      const shown = fields.map(({ field }) => entered.shown(field));
      expect(await Promise.all(shown)).toEqual(
        fields.map(({ shows }) => shows),
      );
      expect(valuesOf(await form.save())).toEqual(
        Object.assign({}, before, ...fields.map(({ stores }) => stores)),
      );
    });
  }

  it('ask for the water of a filter brew and for the first drip of an espresso', async () => {
    const fields = await openNew('V60');
    expect(await fields.names()).toContain('Amount of water');
    expect(await fields.names()).not.toContain('First drip time');

    await fields.choose('Preparation', 'Lever');

    expect(await fields.shown('Preparation')).toBe('Lever');
    expect(await fields.names()).toContain('First drip time');
    expect(await fields.names()).not.toContain('Amount of water');
    expect((await form.save()).method_of_preparation).toBe('Lever');
  });

  describe('that are switched off', () => {
    /** Switches all fields off but these two. */
    const only = (switches: object, on: string, also: string) => {
      switchAll(switches, false);
      Object.assign(switches, { [on]: true, [also]: true });
    };

    beforeEach(() => {
      only(stored.settings.manage_parameters, 'brew_time', 'note');
      const [, lever] = stored.preparations;
      lever.use_custom_parameters = true;
      only(lever.manage_parameters, 'brew_time', 'tds');
    });

    for (const [whose, preparation, field] of [
      ['for every brew', 'V60', 'Notes'],
      ['for one preparation', 'Lever', 'Total dissolved solids %'],
    ]) {
      it(`${whose} are not in the form`, async () => {
        const fields = await openNew(preparation);

        expect((await fields.names()).sort()).toEqual(
          ['Brew time', field].sort(),
        );
      });
    }
  });

  describe('that have nothing to choose from', () => {
    beforeEach(() => {
      const [v60] = stored.preparations;
      v60.tools.forEach((tool) => (tool.archived = true));
      stored.waters.forEach((water) => (water.finished = true));
    });

    for (const field of ['Accessories', 'Water']) {
      it(`cannot be changed: ${field}`, async () => {
        const fields = await openNew('V60');

        expect(await fields.locked(field)).toBeTrue();
      });
    }
  });

  describe('for a number', () => {
    it('bring up the keyboard for numbers', async () => {
      const fields = await openNew('V60');

      const keyboards = Object.keys(NUMBERS).map((field) =>
        fields.keyboard(field),
      );

      expect(await Promise.all(keyboards)).toEqual(
        keyboards.map(() => 'decimal'),
      );
    });

    for (const [field, key] of Object.entries(NUMBERS)) {
      it(`are empty once their text is deleted, and stored as 0: ${field}`, async () => {
        const before = { ...BEFORE, method_of_preparation: 'V60' };
        const fields = await edit(before);
        expect(await fields.empty(field)).toBeFalse();

        await fields.type(field, '');

        expect(await fields.empty(field)).toBeTrue();
        expect(valuesOf(await form.save())).toEqual({ ...before, [key]: 0 });
      });
    }

    it('show a 0 that is entered', async () => {
      const fields = await edit(BEFORE);

      await fields.type('Dose (g)', '0');

      expect(await fields.shown('Dose (g)')).toBe('0');
      expect((await form.save()).grind_weight).toBe(0);
    });

    itKnownWrong(
      'store 0 for a text that is no number',
      'the empty text the field shows then is stored',
      async () => {
        const fields = await edit(BEFORE);

        await fields.type('Beverage quantity', ',');

        expect((await form.save()).brew_beverage_quantity).toBe(0);
      },
    );
  });

  itKnownWrong(
    'show a dash for what was not measured yet',
    'they show 0, as if that had been measured',
    async () => {
      const fields = await openNew('Lever');

      const shown = MEASURED.map((field) => fields.shown(field));

      expect(await Promise.all(shown)).toEqual(MEASURED.map(() => '–'));
    },
  );

  it('take a note of any length as sentences, which the phone corrects', async () => {
    const fields = await openNew('V60');

    expect(await fields.writing('Notes')).toEqual({
      capitals: 'sentences',
      corrected: true,
      spellchecked: true,
      grows: true,
    });
  });

  it('take the name of a brew profile without correcting it', async () => {
    const fields = await openNew('V60');

    expect(await fields.writing('Brew profile')).toEqual({
      capitals: 'sentences',
      corrected: false,
      spellchecked: false,
      grows: false,
    });
  });

  it('show the extraction of the brew in a chart, which is counted', async () => {
    const trackEvent = jasmine.createSpy('trackEvent');
    const measured = { grind_weight: 18, brew_beverage_quantity: 36, tds: 9 };
    await form.store(withBrew(stored, { ...BEFORE, ...measured }), [
      { provide: UIAnalytics, useValue: { trackEvent } },
    ]);
    await form.open({ edit: STORED_BREW });
    trackEvent.calls.reset();

    await form.tap('Show extraction chart');

    expect(form.opened.at(-1)).toBe(
      BrewPopoverExtractionComponent.COMPONENT_ID,
    );
    expect(trackEvent).toHaveBeenCalledOnceWith('BREW', 'EXTRACTION_GRAPH');
  });

  describe('for the grind size', () => {
    it('take any text, and bring up the keyboard for texts', async () => {
      const fields = await openNew('V60');
      expect(await fields.keyboard('Grind Setting')).not.toBe('decimal');

      await fields.type('Grind Setting', 'fine, one turn');

      expect(await fields.shown('Grind Setting')).toBe('fine, one turn');
      expect((await form.save()).grind_size).toBe('fine, one turn');
    });

    it('take a number with the keyboard for numbers', async () => {
      stored.settings.use_numeric_keyboard_for_grind_size = true;
      const fields = await openNew('V60');
      expect(await fields.keyboard('Grind Setting')).toBe('decimal');

      await fields.type('Grind Setting', '24,5');

      expect(await fields.shown('Grind Setting')).toBe('24.5');
      // Stored as a number, which is read back as text.
      expect(String((await form.save()).grind_size)).toBe('24.5');
    });
  });
});
