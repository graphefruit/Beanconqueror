import { Brew } from '../../../../classes/brew/brew';
import {
  BREW_CARD_LABELS,
  BrewCardField,
} from '../../../../stores/brews/brew-card-rules';
import {
  brewPreviewText,
  exampleField,
  PreviewWords,
} from '../brew-preview-texts';

const words: PreviewWords = {
  language: 'de',
  number: (value, max = 2, min = 0) =>
    value.toLocaleString('de', {
      maximumFractionDigits: max,
      minimumFractionDigits: min,
    }),
  rating: (value) => `★ ${value}`,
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
    coffee_first_drip_time: 5,
    coffee_blooming_time: 40,
    mill_timer: 12,
    brew_temperature_time: 20,
    grind_size: '14',
    mill_speed: 800,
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
    getFormattedTotalCoffeeBrewTime: () => '0:30',
    getFormattedTotalCoffeeFirstDripTime: () => '0:05',
    getFormattedTotalCoffeeBloomingTime: () => '0:40',
    getFormattedTotalMillTimerTime: () => '12 s',
    getFormattedTotalCoffeeTemperatureTime: () => '0:20',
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
      brewPreviewText(brew, field, espresso, words),
    ]),
  );
}

describe('brewPreviewText', () => {
  it('writes every value of a brew as its card shows it', () => {
    expect(texts(fullBrew(), false)).toEqual({
      rating: '★ 4',
      grind_weight: '18 g',
      quantity: '300 g',
      ratio: '1 / 16,67',
      brew_time: '0:30',
      grind_size: '14 @ 800',
      brew_temperature: '93',
      tds: '1,4 %',
      ey: '20,5 %',
      mill: 'Comandante',
      coffee_first_drip_time: '0:05',
      coffee_blooming_time: '0:40',
      other_quantity: '36 ml',
      bean_weight_in: '20 g',
      mill_timer: '12 s',
      water: 'Volvic',
      pressure_profile: 'Blooming',
      vessel: 'Karaffe',
      coffee_type: 'Filter',
      coffee_concentration: '1:16',
      method_of_preparation_tool: 'Filter',
      bean_age_by_brew_date: '13',
      brew_temperature_time: '0:20',
    });
  });

  it('takes the quantity of an espresso from its beverage', () => {
    const shown = texts(fullBrew(), true);
    expect(shown['quantity']).toBe('36 ml');
    expect(shown['other_quantity']).toBe('300 g');
    expect(shown['ratio']).toBe('1 / 2,00');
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
    const shown = texts(empty, false);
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
    ]) {
      expect(shown[field]).withContext(field).toBe('');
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
});
