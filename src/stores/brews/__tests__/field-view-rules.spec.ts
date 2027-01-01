import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import type { BrewState } from '../../../brew-session/brew-session';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import type { IGrindScale } from '../../../interfaces/mill/iMill';
import { sourcesWith } from '../../../test-utils/sources-with';
import { fileTranslator } from '../../../test-utils/translator';
import { TEXT_SCALE } from '../../mills/grind-scale';
import type { DraftValues, Origins } from '../brew-draft';
import { changeMill } from '../brew-draft-change-rules';
import type { BrewEntry } from '../brew-entry';
import { enter, storedLayers } from '../brew-entry-rules';
import { boxLabel } from '../brew-field-rules';
import { BREW_FIELDS, BrewFieldKey } from '../brew-fields';
import { prefillIndex } from '../brew-prefill-index';
import { readField } from '../field-text-rules';
import { fieldState, fieldTools } from '../field-use-rules';
import type { FieldView, FieldViewFacts, FieldWords } from '../field-view';
import { beanWeightView, fieldView } from '../field-view-rules';
import {
  BEFORE,
  COMPUTED,
  DONE,
  factsOf,
  FILTER_WEIGHED,
  KEYS,
  LOADED,
  OF_ESPRESSO,
  RUNNING,
  UNDER_WAY,
  WEIGHED,
  type Given,
} from './field-facts';
import {
  correctedTo,
  draftWith,
  entryWith,
  MEASURED,
  OWN,
  TAKEN,
} from './played-brew';

const NICHE: IGrindScale = { kind: 'number', step: 0.5, min: 0, max: 50 };
const COMANDANTE: IGrindScale = { kind: 'clicks', step: 1, min: 0, max: 40 };
const MOTTO: IGrindScale = { kind: 'micron', step: 10, min: 200, max: 900 };
const J_MAX: IGrindScale = { kind: 'turns', turns: 3, numbers: 10, ticks: 10 };
const NICHE_ZERO = { name: 'Niche Zero', scale: NICHE };
const DELETED = { scale: TEXT_SCALE };

const GERMAN: FieldWords = {
  t: fileTranslator(de),
  language: 'de',
  msDigits: 0,
  grindScale: TEXT_SCALE,
  grindAsNumber: false,
};
const ENGLISH: FieldWords = {
  ...GERMAN,
  t: fileTranslator(en),
  language: 'en',
};

function viewOf(
  key: BrewFieldKey,
  given: Given = {},
  words: Partial<FieldWords> = {},
): FieldView {
  return fieldView(key, factsOf(given), { ...GERMAN, ...words });
}

describe('the name and the unit of a field', () => {
  it('stand apart, so that the unit is not said twice', () => {
    const UNITS = {
      grind_weight: ['g', 'grams'],
      bean_weight_in: ['g', 'grams'],
      brew_quantity: ['g', 'grams'],
      target_weight: ['g', 'grams'],
      brew_beverage_quantity: ['g', 'grams'],
      brew_temperature: ['°C', 'degrees Celsius'],
      mill_speed: ['rpm', 'revolutions per minute'],
      tds: ['%', 'percent'],
      calculated_extraction_yield: ['%', 'percent'],
      grams_per_liter: ['g/l', 'grams per litre'],
    };
    const facts = factsOf({ workedOut: { grams_per_liter: 60 } });
    const units = KEYS.map(
      (key) => [key, fieldView(key, facts, ENGLISH)] as const,
    )
      .filter(([, view]) => view.unit !== undefined)
      .map(([key, { unit, unitSaid }]) => [key, [unit, unitSaid]]);

    expect(Object.fromEntries(units)).toEqual(UNITS);
    for (const texts of [de, en] as Record<string, unknown>[]) {
      const t = fileTranslator(texts);
      for (const key of KEYS) {
        const { label } = fieldView(key, facts, ENGLISH);

        expect(label).toBe(boxLabel(key));
        expect(t(label))
          .withContext(key)
          .not.toMatch(/\((?:g|rpm)\)|%|\?$/);
      }
    }
  });

  it('is grams for an amount unless it was counted in millilitres, however that is stored', () => {
    for (const [stored, unit, unitSaid] of [
      ['GR', 'g', 'Gramm'],
      ['gr', 'g', 'Gramm'],
      ['ML', 'ml', 'Milliliter'],
      ['ml', 'ml', 'Milliliter'],
      [undefined, 'g', 'Gramm'],
      ['ounces', 'g', 'Gramm'],
    ]) {
      for (const field of [
        'brew_quantity',
        'brew_beverage_quantity',
      ] as const) {
        const values = { [`${field}_type`]: stored };

        expect(viewOf(field, { values }))
          .withContext(String(stored))
          .toEqual(jasmine.objectContaining({ unit, unitSaid }));
      }
    }
  });

  it('is what the grinder counts in, for a grind size of its scale', () => {
    const unit = (
      grind_size: string,
      grindScale: IGrindScale,
      facts: Given = {},
      words = GERMAN,
    ) =>
      viewOf(
        'grind_size',
        { ...facts, values: { grind_size } },
        { ...words, grindScale },
      ).unit;

    expect(unit('24', COMANDANTE)).toBe('Klicks');
    // A unit behind a number, so in lower case.
    expect(unit('24', COMANDANTE, {}, ENGLISH)).toBe('clicks');
    expect(unit('350', MOTTO)).toBe('µm');
    expect(unit('', COMANDANTE)).toBe('Klicks');
    expect(unit('14.5', NICHE)).toBeUndefined();
    expect(unit('24 clicks', TEXT_SCALE)).toBeUndefined();
    expect(unit('a bit below 4', COMANDANTE)).toBeUndefined();
    // Its number means something else on the grinder of the brew.
    expect(unit('24', COMANDANTE, { grindFor: NICHE_ZERO })).toBeUndefined();
    expect(unit('24', COMANDANTE, { grindFor: DELETED })).toBeUndefined();
  });
});

describe('what a field shows', () => {
  it('is empty and comes from nowhere where there is nothing', () => {
    for (const key of KEYS) {
      expect(viewOf(key))
        .withContext(key)
        .toEqual(
          jasmine.objectContaining({
            text: '',
            from: BREW_FIELDS[key].kind === 'computed' ? 'computed' : 'empty',
          }),
        );
    }
  });

  it('comes from where the brew has it', () => {
    const values = { grind_weight: 18, brew_temperature: 93, tds: 9.4 };
    const from = { grind_weight: OWN, brew_temperature: TAKEN };
    const given: Given = {
      values,
      from: { ...from, tds: MEASURED },
      measured: { beverage: 36.4 },
    };
    const shows = (key: BrewFieldKey) => {
      const view = viewOf(key, given);
      return [view.text, view.from];
    };

    expect(shows('grind_weight')).toEqual(['18', 'own']);
    expect(shows('brew_temperature')).toEqual(['93', 'prefilled']);
    expect(shows('tds')).toEqual(['9,4', 'device']);
    expect(shows('brew_beverage_quantity')).toEqual(['36,4', 'measured']);
  });

  it('is a rating with its number, and a word for the one left out on purpose', () => {
    const rating = (value: number) => {
      const { text, number } = viewOf('rating', {
        values: { rating: value },
        from: { rating: OWN },
      });
      return [text, number];
    };

    expect(rating(3.5)).toEqual(['3,5', 3.5]);
    expect(rating(-1)).toEqual(['Nicht bewertet', -1]);
    expect(rating(0)).toEqual(['', undefined]);
  });

  it('is a grind size in the scale it was set in, while a typed one is read in that of the brew', () => {
    const ofOther = (
      grind_size: string,
      scale: IGrindScale,
      grindScale: IGrindScale,
    ) => {
      const words = { ...GERMAN, grindScale };
      const given: Given = {
        values: { grind_size },
        from: { grind_size: OWN },
        grindFor: { name: 'Other', scale },
      };
      return {
        text: viewOf('grind_size', given, words).text,
        read: (typed: string) => readField('grind_size', typed, words),
      };
    };

    const onNiche = ofOther('2,4', J_MAX, NICHE);
    expect(onNiche.text).toBe('2.4.0');
    expect(onNiche.read('2,5')).toEqual({ grind_size: '2.5' });

    const withoutScale = ofOther('24 clicks', COMANDANTE, TEXT_SCALE);
    expect(withoutScale.text).toBe('24');
    expect(withoutScale.read('24 Klicks')).toEqual({ grind_size: '24 Klicks' });
  });

  it('is what was chosen in a sheet, by its name, and a word for what was deleted', () => {
    const values: Partial<DraftValues> = {
      bean: 'kenya',
      method_of_preparation: 'v60',
      mill: 'c40',
      water: 'soft',
      vessel: 'jug',
      method_of_preparation_tools: ['filter', 'kettle'],
    };
    const chosen: FieldViewFacts['chosen'] = {
      bean_type: 'Kenya AA',
      method_of_preparation: 'V60',
      mill: 'C40 · Red Clix',
      water: 'Soft water',
      vessel: 'Jug',
      method_of_preparation_tool: 'Filter, Kettle',
    };
    for (const key of Object.keys(chosen) as (keyof typeof chosen)[]) {
      expect(viewOf(key, { values, chosen }).text).toBe(chosen[key]);
      expect(viewOf(key, { values }).text).withContext(key).toBe('gelöscht');
      expect(viewOf(key).text).withContext(key).toBe('');
    }
  });

  it('is the time that somebody has set, and how many photos there are', () => {
    const chosen = { set_custom_brew_time: 'Heute, 09:41' };
    const photos = { config: { uuid: 'brew' }, attachments: ['a', 'b'] };
    const time = (entry: Partial<BrewEntry>) => {
      const { text, from } = viewOf('set_custom_brew_time', { chosen, entry });
      return [text, from];
    };

    expect(time({ at: 100 })).toEqual(['Heute, 09:41', 'own']);
    // That of a stored brew.
    expect(time({})).toEqual(['Heute, 09:41', 'prefilled']);
    expect(viewOf('attachments', { entry: { photos } }).text).toBe('2');
  });

  describe('of an amount', () => {
    const amount = (state: BrewState, beverage: number) =>
      viewOf('brew_beverage_quantity', { state, measured: { beverage } }).text;

    it('has the decimal of the scale that has just weighed it, as in the live view', () => {
      expect(amount(DONE, 36.4)).toBe('36,4');
      expect(amount(DONE, 36)).toBe('36,0');
      expect(amount(DONE, 1012.4)).toBe('1012');
    });

    it('has none that nobody has weighed: typed, stored or imported', () => {
      const values = { brew_beverage_quantity: 36 };
      const corrected = { brew_beverage_quantity: correctedTo(values) };

      expect(amount(LOADED, 36)).toBe('36');
      expect(amount(LOADED, 36.42)).toBe('36,42');
      expect(
        viewOf('brew_beverage_quantity', { state: DONE, entry: { corrected } })
          .text,
      ).toBe('36');
      expect(viewOf('brew_beverage_quantity', { values }).text).toBe('36');
    });
  });

  it('is what else a shot has measured, in the way of its field', () => {
    const measured = {
      time: { seconds: 28, milliseconds: 350 },
      firstDrip: { seconds: 6, milliseconds: 0 },
      temperature: 93.42,
      profile: 'Blooming',
    };
    const shows = (key: BrewFieldKey) => {
      const { text, from } = viewOf(key, { state: DONE, measured });
      return [text, from];
    };

    expect(shows('brew_time')).toEqual(['0:28', 'measured']);
    expect(shows('coffee_first_drip_time')).toEqual(['0:06', 'measured']);
    expect(shows('brew_temperature')).toEqual(['93,4', 'measured']);
    expect(shows('pressure_profile')).toEqual(['Blooming', 'measured']);
  });

  it('is the water that was set, as long as the scale of a filter still counts', () => {
    const given: Given = {
      values: { brew_quantity: 250 },
      from: { brew_quantity: OWN },
      fields: KEYS,
      sources: FILTER_WEIGHED,
      measured: { water: 123.4 },
    };

    expect(viewOf('brew_quantity', { ...given, state: RUNNING })).toEqual(
      jasmine.objectContaining({ text: '250', from: 'own', state: 'open' }),
    );
    expect(viewOf('brew_quantity', { ...given, state: DONE })).toEqual(
      jasmine.objectContaining({ text: '123,4', from: 'measured' }),
    );
  });
});

describe('a value that is worked out', () => {
  const ratio = (fields: readonly BrewFieldKey[], more: object) =>
    viewOf('brew_ratio', {
      fields,
      values: {
        grind_weight: 18,
        brew_quantity: 300,
        brew_beverage_quantity: 36.4,
        ...more,
      },
    }).text;

  it('is the ratio to the water, and where the brew has none to the beverage', () => {
    const ONE_TO = '1\u00a0:\u00a0';

    expect(ratio(KEYS, {})).toBe(`${ONE_TO}16,7`);
    expect(ratio(OF_ESPRESSO, {})).toBe(`${ONE_TO}2,02`);
    // Numbers of an older version.
    expect(ratio(KEYS, { grind_weight: '18', brew_quantity: '300' })).toBe(
      `${ONE_TO}16,7`,
    );
    expect(ratio(KEYS, { brew_quantity: 0 })).toBe('');
    expect(ratio(OF_ESPRESSO, { grind_weight: 0 })).toBe('');
  });

  it('is the time since the first drip, once there are both', () => {
    const since = (values: object, msDigits = 0) =>
      viewOf('calculated_coffee_brew_time', { values }, { msDigits }).text;
    const shot = { brew_time: 28, coffee_first_drip_time: 6 };

    expect(since(shot)).toBe('0:22');
    expect(
      since({ ...shot, coffee_first_drip_time_milliseconds: 250 }, 3),
    ).toBe('0:21,750');
    expect(since({ brew_time: '28', coffee_first_drip_time: '6' })).toBe(
      '0:22',
    );
    expect(since({ brew_time: 28 })).toBe('');
    expect(since({ coffee_first_drip_time: 6 })).toBe('');
    // Entered the wrong way round.
    expect(since({ brew_time: 6, coffee_first_drip_time: 28 })).toBe('-0:22');
  });

  it('is what rules of their own have worked out, with the decimals of its field', () => {
    const workedOut = {
      calculated_extraction_yield: 19.0111,
      grams_per_liter: 494.505,
    };

    expect(viewOf('calculated_extraction_yield', { workedOut }).text).toBe(
      '19,01',
    );
    expect(viewOf('grams_per_liter', { workedOut }).text).toBe('494,5');
    for (const nothing of [undefined, 0, NaN, Infinity]) {
      const none = {
        calculated_extraction_yield: nothing,
        grams_per_liter: nothing,
      };

      expect(viewOf('calculated_extraction_yield', { workedOut: none }).text)
        .withContext(String(nothing))
        .toBe('');
      expect(viewOf('grams_per_liter', { workedOut: none }).text).toBe('');
    }
  });
});

describe('a brew that runs', () => {
  it('says so in a word where the number would never stand still', () => {
    const beverage = (given: Given) => {
      const { text, unit, number } = viewOf('brew_beverage_quantity', {
        state: RUNNING,
        sources: WEIGHED,
        measured: { beverage: 12.3 },
        ...given,
      });
      return [text, unit, number];
    };
    const gone = { scale: false };

    expect(beverage({})).toEqual(['läuft', undefined, undefined]);
    expect(beverage({ state: { ...RUNNING, weightIgnored: true } })).toEqual([
      'ignoriert',
      undefined,
      undefined,
    ]);
    expect(beverage({ sources: sourcesWith({ scale: true }, gone) })).toEqual([
      'Waage fehlt',
      undefined,
      undefined,
    ]);
    // Of a machine the card of the devices says it.
    expect(
      beverage({
        sources: sourcesWith(
          { machine: PreparationDeviceType.METICULOUS },
          { machineAway: true },
        ),
      }),
    ).toEqual(['', undefined, undefined]);
    expect(viewOf('brew_time', { state: RUNNING }).text).toBe('läuft');
  });

  it('has these values from what measures them, though that has not told a number yet', () => {
    for (const key of ['brew_time', 'brew_beverage_quantity'] as const) {
      expect(viewOf(key, { state: RUNNING, sources: WEIGHED }).from).toBe(
        'measured',
      );
    }
  });

  it('shows the time so far where a clock of its own counts', () => {
    const ticking = new Set<BrewFieldKey>(['mill_timer']);
    const values = { mill_timer: 12 };

    expect(viewOf('mill_timer', { ticking, values })).toEqual(
      jasmine.objectContaining({ state: 'runs', text: '0:12' }),
    );
  });

  it('has nothing that is worked out, as its result still changes', () => {
    const given: Given = {
      values: {
        grind_weight: 18,
        brew_time: 28,
        coffee_first_drip_time: 6,
        brew_beverage_quantity: 36,
      },
      workedOut: { calculated_extraction_yield: 19, grams_per_liter: 500 },
    };
    const worked = (state: BrewState) =>
      COMPUTED.filter((key) => viewOf(key, { ...given, state }).text !== '');

    expect(worked(BEFORE)).toEqual(COMPUTED);
    expect(worked(RUNNING)).toEqual([]);
  });
});

describe('what a field says besides its value', () => {
  it('is whether it can be changed, and what helps with that', () => {
    const given: Given = {
      inReach: { scale: true, refractometer: true },
      workedOut: { calculated_extraction_yield: 19 },
      values: { pressure_profile: 'https://example.com/recipe' },
      entry: { at: 100 },
    };
    for (const state of [BEFORE, ...UNDER_WAY, DONE]) {
      const facts = factsOf({ ...given, state });
      for (const key of KEYS) {
        const { state: use, tools, text } = fieldView(key, facts, GERMAN);

        expect(use).toBe(fieldState(key, facts));
        expect(tools).toEqual(fieldTools(key, text, facts));
      }
    }
  });

  it('is the keyboard that it is typed on, and none where nobody types', () => {
    const keyboard = (key: BrewFieldKey, words: Partial<FieldWords> = {}) =>
      viewOf(key, {}, words).keyboard;

    expect(keyboard('grind_weight')).toBe('decimal');
    expect(keyboard('brew_time')).toBe('numeric');
    expect(keyboard('brew_time', { msDigits: 2 })).toBe('decimal');
    expect(keyboard('grind_size')).toBe('text');
    expect(keyboard('grind_size', { grindAsNumber: true })).toBe('decimal');
    for (const key of ['water', 'attachments', ...COMPUTED] as const) {
      expect(keyboard(key)).withContext(key).toBeUndefined();
    }
  });

  it('is why a choice is locked', () => {
    const nothingToChoose = new Set<BrewFieldKey>(['water']);
    for (const key of ['bean_type', 'method_of_preparation', 'mill'] as const) {
      expect(viewOf(key, { state: RUNNING }).note).toBe(
        'während der Brühung gesperrt',
      );
      expect(viewOf(key, { state: DONE }).note).toBeUndefined();
    }
    expect(viewOf('water', { nothingToChoose }).note).toBe('keins zur Auswahl');
  });

  const MILLS = {
    index: () => prefillIndex([]),
    openMill: (uuid: string) => ({ config: { uuid, unix_timestamp: 1 } }),
    shows: () => true,
    fills: () => true,
  };

  it('is new after a choice has changed it, until somebody types there', () => {
    const before = draftWith(
      { mill: 'niche', grind_size: '14', grind_weight: 18, mill_speed: 900 },
      { grind_size: TAKEN, grind_weight: OWN, mill_speed: OWN },
    );
    const brews = [
      {
        config: { uuid: 'a', unix_timestamp: 5 },
        mill: 'c40',
        grind_size: '24',
        mill_speed: 1200,
      },
    ];
    const draft = changeMill(
      before,
      { mill: 'c40' },
      { ...MILLS, index: () => prefillIndex(brews) },
    );
    const entry = entryWith({ draft });
    const fresh = (of: BrewEntry) =>
      KEYS.filter((key) => viewOf(key, { entry: of }).fresh);

    expect(fresh(entry)).toEqual(['grind_size']);
    expect(
      fresh(
        enter(
          entry,
          { field: 'grind_size', content: { grind_size: '23' }, by: 'own' },
          { phase: 'before', measured: {} },
        ).entry,
      ),
    ).toEqual([]);
    // Emptied is not new, and neither is a typed speed that stays.
    const emptied = changeMill(before, { mill: 'df64' }, MILLS);
    expect(fresh(entryWith({ draft: emptied }))).toEqual([]);
  });

  it('is a hint at a grind size that another grinder has got, and who has typed it', () => {
    const hint = (from: Origins, grindFor?: FieldViewFacts['grindFor']) =>
      viewOf('grind_size', { values: { grind_size: '14' }, from, grindFor })
        .hint;

    expect(hint({ grind_size: OWN }, NICHE_ZERO)).toBe(
      'von dir · für Niche Zero',
    );
    expect(hint({ grind_size: TAKEN }, NICHE_ZERO)).toBe('für Niche Zero');
    expect(hint({ grind_size: OWN })).toBeUndefined();
    // Nobody knows the name of one that was deleted.
    expect(hint({ grind_size: OWN }, DELETED)).toBe(
      'von dir · für eine andere Mühle',
    );
    expect(hint({ grind_size: TAKEN }, DELETED)).toBe('für eine andere Mühle');
    // Somebody has cleared the field.
    expect(viewOf('grind_size', { grindFor: NICHE_ZERO }).hint).toBe(undefined);
  });

  it('is a hint at a dose that the bag of its one bean has not got', () => {
    const tooMuch = 'nur noch 9 g in der Packung';
    const hint = (beans: FieldViewFacts['beans']) =>
      viewOf('grind_weight', { beans }).hint;

    expect(hint([{ tooMuch }])).toBe(tooMuch);
    expect(hint([{}])).toBeUndefined();
    // Of several it stands at the one that lacks it.
    expect(hint([{ tooMuch }, {}])).toBeUndefined();
  });

  it('is the weight of the vessel, which is taken off', () => {
    const values = { vessel: 'jug' };
    const note = (vesselWeight?: number) =>
      viewOf('vessel', { values, vesselWeight }).note;

    expect(note(96.5)).toBe('96,5\u00a0g abgezogen');
    expect(note(238)).toBe('238\u00a0g abgezogen');
    expect(note(0)).toBeUndefined();
    expect(note()).toBeUndefined();
  });
});

describe('the weights of several beans', () => {
  const given: Given = {
    values: {
      bean: 'a',
      grind_weight: 15,
      bean_weight_in: 15.3,
      bean_parts: [
        { bean: 'a', grind_weight: 10, bean_weight_in: 10.2 },
        { bean: 'b', grind_weight: 5 },
        { bean: 'c', grind_weight: 0 },
      ],
    },
    from: { grind_weight: OWN },
    beans: [{}, { tooMuch: 'nur noch 3 g in der Packung' }],
    inReach: { scale: true, refractometer: false },
  };
  const weight = (
    key: 'grind_weight' | 'bean_weight_in',
    bean: number,
    more: Given = {},
  ) => beanWeightView(key, bean, factsOf({ ...given, ...more }), GERMAN);

  it('add up to one that is only to read', () => {
    for (const [key, text] of [
      ['grind_weight', '15'],
      ['bean_weight_in', '15,3'],
    ] as const) {
      expect(viewOf(key, given)).toEqual(
        jasmine.objectContaining({ text, state: 'readonly', tools: [] }),
      );
    }
  });

  it('are entered bean by bean, each with what its bag lacks', () => {
    expect(weight('grind_weight', 0)).toEqual(
      jasmine.objectContaining({
        key: 'grind_weight',
        label: 'BREW_CARD_GRIND_WEIGHT',
        text: '10',
        number: 10,
        unit: 'g',
        state: 'open',
        tools: ['scale'],
        hint: undefined,
      }),
    );
    expect(weight('grind_weight', 1).hint).toBe('nur noch 3 g in der Packung');
    expect(weight('bean_weight_in', 0).text).toBe('10,2');
    expect(weight('bean_weight_in', 1)).toEqual(
      jasmine.objectContaining({ text: '', from: 'empty', hint: undefined }),
    );
    // Added just now.
    expect(weight('grind_weight', 2)).toEqual(
      jasmine.objectContaining({ text: '', from: 'empty', number: undefined }),
    );
    expect(weight('grind_weight', 0, { state: RUNNING }).tools).toEqual([]);
  });
});

describe('a brew that an older version has stored', () => {
  /** Numbers as texts, a text as a number, an old unit, a part of a second, and gaps. */
  const OLD = {
    config: { uuid: 'old', unix_timestamp: 1 },
    bean: 'kenya',
    method_of_preparation: 'v60',
    mill: '',
    grind_size: 14,
    grind_weight: '18,5',
    mill_speed: '',
    mill_timer: null,
    brew_quantity: '250',
    brew_quantity_type: 'gr',
    brew_beverage_quantity: 210.42,
    brew_beverage_quantity_type: undefined,
    brew_temperature: '93',
    brew_time: 185.25,
    coffee_blooming_time: null,
    pressure_profile: 6,
    tds: '1.35',
    rating: undefined,
    note: null,
    vessel: undefined,
  };

  it('shows what it has, and nothing where nothing was stored', () => {
    const { values, corrected, measured } = storedLayers(OLD);
    const facts = factsOf({
      values,
      measured,
      entry: { draft: { ...draftWith(values), entry: 'edit' }, corrected },
      state: LOADED,
      fields: KEYS,
      chosen: { bean_type: 'Kenya AA', method_of_preparation: 'V60' },
    });
    const shows = (key: BrewFieldKey) => {
      const { text, unit = '' } = fieldView(key, facts, {
        ...ENGLISH,
        msDigits: 2,
      });
      return `${text} ${unit}`.trim();
    };

    const SHOWN: Partial<Record<BrewFieldKey, string>> = {
      bean_type: 'Kenya AA',
      method_of_preparation: 'V60',
      grind_size: '14',
      grind_weight: '18.5 g',
      brew_quantity: '250 g',
      brew_beverage_quantity: '210.42 g',
      brew_temperature: '93 °C',
      brew_time: '3:05.25',
      brew_ratio: '1\u00a0:\u00a013.5',
      pressure_profile: '6',
      tds: '1.35 %',
    };
    for (const key of KEYS) {
      const { from } = fieldView(key, facts, ENGLISH);
      if (SHOWN[key] === undefined) {
        expect(fieldView(key, facts, ENGLISH).text)
          .withContext(key)
          .toBe('');
        expect(['empty', 'computed']).withContext(key).toContain(from);
      } else {
        expect(shows(key)).withContext(key).toBe(SHOWN[key]);
        expect(from).withContext(key).not.toBe('empty');
      }
    }
  });
});
