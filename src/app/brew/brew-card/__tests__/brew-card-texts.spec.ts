import de from '../../../../assets/i18n/de.json';
import { Brew } from '../../../../classes/brew/brew';
import {
  BREW_CARD_LABELS,
  BrewCardField,
} from '../../../../stores/brews/brew-card-rules';
import { fileTranslator } from '../../../../test-utils/translator';
import {
  brewCardText,
  brewCardValue,
  BrewCardWords,
  exampleField,
} from '../brew-card-texts';

/** The space between a number and its unit. */
const _ = ' ';

const words: BrewCardWords = {
  language: 'de',
  t: fileTranslator(de),
  ratingMax: 5,
  ratingSteps: 1,
  msDigits: 0,
};

/** A brew with a value in every field, its lookups answered as stored. */
function fullBrew(): Brew {
  return {
    rating: 4,
    grind_weight: 18,
    bean_weight_in: 20,
    brew_quantity: 300,
    brew_quantity_type: 'GR',
    brew_beverage_quantity: 36,
    brew_beverage_quantity_type: 'ML',
    tds: 1.4,
    brew_time: 30,
    brew_time_milliseconds: 0,
    coffee_first_drip_time: 5,
    coffee_blooming_time: 40,
    mill_timer: 12,
    brew_temperature_time: 3730,
    grind_size: '14',
    mill_speed: 1200,
    brew_temperature: 93,
    mill: 'm',
    water: 'w',
    vessel: 'v',
    bean: 'b',
    method_of_preparation_tools: ['t1', 't2'],
    pressure_profile: ' Blooming ',
    coffee_type: 'Filter',
    coffee_concentration: '1:16',
    getExtractionYield: () => '20.5',
    getBean: () => ({ roastingDate: '2026-12-01' }),
    getCalculatedBeanAge: () => 13,
    getMill: () => ({ name: 'Comandante ', burrs: [] }),
    getWater: () => ({ name: 'Volvic' }),
    getVessel: () => ({ name: 'Karaffe' }),
    getPreparationToolName: (uuid: string) => (uuid === 't1' ? 'Filter' : ''),
  } as unknown as Brew;
}

function texts(brew: Brew, espresso: boolean): Record<string, string> {
  return Object.fromEntries(
    (Object.keys(BREW_CARD_LABELS) as BrewCardField[]).map((field) => [
      field,
      brewCardText(brew, field, espresso, words)?.shown ?? '',
    ]),
  );
}

describe('brewCardText', () => {
  it('writes every value of a brew as its card shows it', () => {
    expect(texts(fullBrew(), false)).toEqual({
      rating: '★ 4',
      grind_weight: `18${_}g`,
      quantity: `300${_}g`,
      ratio: `1${_}:${_}16,7`,
      brew_time: '0:30',
      grind_size: `14 · 1.200${_}U/min`,
      brew_temperature: `93${_}°C`,
      tds: `1,4${_}%`,
      ey: `20,5${_}%`,
      mill: 'Comandante',
      coffee_first_drip_time: '0:05',
      coffee_blooming_time: '0:40',
      other_quantity: `36${_}ml`,
      bean_weight_in: `20${_}g`,
      mill_timer: '0:12',
      water: 'Volvic',
      pressure_profile: 'Blooming',
      vessel: 'Karaffe',
      coffee_type: 'Filter',
      coffee_concentration: '1:16',
      method_of_preparation_tool: 'Filter',
      bean_age_by_brew_date: '13',
      brew_temperature_time: '1:02:10',
    });
  });

  it('says ratio, times and rating in words', () => {
    const said = (field: BrewCardField) =>
      brewCardText(fullBrew(), field, false, words)?.spoken;
    expect(said('ratio')).toBe('1 zu 16,7');
    expect(said('brew_time')).toBe('30 Sekunden');
    expect(said('rating')).toBe('4 von 5');
    expect(said('grind_size')).toBe('14 · 1.200 Umdrehungen pro Minute');
  });

  it('takes the quantity of an espresso from its beverage', () => {
    const shown = texts(fullBrew(), true);
    expect(shown['quantity']).toBe(`36${_}ml`);
    expect(shown['other_quantity']).toBe(`300${_}g`);
    expect(shown['ratio']).toBe(`1${_}:${_}2,00`);
  });

  it('writes the grind size in the scale of the grinder', () => {
    const brew = {
      ...fullBrew(),
      mill_speed: 0,
      getMill: () => ({
        name: 'C40',
        burrs: [],
        grind_scale: { kind: 'clicks', min: 0, max: 40 },
      }),
    } as unknown as Brew;
    expect(brewCardText(brew, 'grind_size', false, words)?.shown).toBe(
      '14 Klicks',
    );
  });

  it('adds the milliseconds the settings show', () => {
    const withMs: BrewCardWords = { ...words, ratingMax: 10, msDigits: 1 };
    const brew = { ...fullBrew(), brew_time_milliseconds: 340 } as Brew;
    expect(brewCardText(brew, 'brew_time', false, withMs)?.shown).toBe(
      '0:30,3',
    );
    expect(brewCardText(brew, 'rating', false, withMs)?.shown).toBe('4/10');
  });

  it('leaves out what a brew has none of', () => {
    const empty = {
      ...fullBrew(),
      rating: 0,
      grind_weight: 0,
      brew_quantity: 0,
      tds: 0,
      brew_time: 0,
      grind_size: '',
      mill_speed: 0,
      mill: '',
      water: '',
      vessel: '',
      bean: '',
      method_of_preparation_tools: [],
      pressure_profile: null,
    } as unknown as Brew;
    for (const field of [
      'rating',
      'grind_weight',
      'quantity',
      'ratio',
      'tds',
      'ey',
      'brew_time',
      'grind_size',
      'mill',
      'water',
      'vessel',
      'bean_age_by_brew_date',
      'method_of_preparation_tool',
      'pressure_profile',
    ] as BrewCardField[]) {
      expect(brewCardText(empty, field, false, words))
        .withContext(field)
        .toBeUndefined();
    }
  });

  it('takes the example of a value from the field of the form it comes from', () => {
    expect(exampleField('quantity', false)).toBe('brew_quantity');
    expect(exampleField('quantity', true)).toBe('brew_beverage_quantity');
    expect(exampleField('other_quantity', true)).toBe('brew_quantity');
    expect(exampleField('other_quantity', false)).toBe(
      'brew_beverage_quantity',
    );
    expect(exampleField('ratio', false)).toBeUndefined();
    expect(exampleField('mill', false)).toBe('mill');
  });

  it('gives the grinder and the water the full width of the card, the others a column', () => {
    const brew = fullBrew();
    const value = (field: BrewCardField) =>
      brewCardValue(field, field, brewCardText(brew, field, false, words));
    expect(value('mill').wide).toBeTrue();
    expect(value('water').wide).toBeTrue();
    for (const field of ['vessel', 'grind_weight', 'rating'] as const) {
      expect(value(field).wide).toBeFalse();
    }
    expect(value('mill').figure).toBeUndefined();
    expect(value('grind_weight').figure).toEqual({ number: '18', unit: 'g' });
    expect(value('grind_weight').spoken).toBe(`18${_}g`);
  });
});
