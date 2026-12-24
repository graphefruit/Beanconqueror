import { IBrew } from '../../../interfaces/brew/iBrew';
import { ratioShown } from '../../../stores/core/value-text';
import { Brew } from '../brew';

/**
 * Older versions left a number as text when a brew was saved while its field
 * was being edited, with a comma where the keyboard has one. The card counts
 * with numbers and called such a value not recorded.
 */
describe('Brew numbers of older data', () => {
  function read(stored: Record<string, unknown>): Brew {
    const brew = new Brew();
    brew.initializeByObject(stored as unknown as IBrew);
    return brew;
  }

  it('reads every number stored as text as a number', () => {
    const numbers = {
      grind_weight: 18.5,
      bean_weight_in: 18.7,
      mill_speed: 800,
      mill_timer: 12,
      mill_timer_milliseconds: 250,
      brew_temperature: 93,
      brew_temperature_time: 30,
      brew_temperature_time_milliseconds: 400,
      brew_time: 185,
      brew_time_milliseconds: 600,
      brew_quantity: 250,
      brew_beverage_quantity: 36.5,
      coffee_first_drip_time: 8,
      coffee_first_drip_time_milliseconds: 100,
      coffee_blooming_time: 35,
      coffee_blooming_time_milliseconds: 200,
      tds: 1.35,
      rating: 4.5,
    };
    const asText = Object.fromEntries(
      Object.entries(numbers).map(([key, value]) => [
        key,
        String(value).replace('.', ','),
      ]),
    );

    expect(read(asText)).toEqual(jasmine.objectContaining(numbers));
    // Every number of the model is covered, also one added later.
    expect(
      Object.entries(new Brew())
        .filter(([, value]) => typeof value === 'number')
        .map(([key]) => key)
        .sort(),
    ).toEqual(Object.keys(numbers).sort());
    // Only read so: the stored entry stays as it is.
    expect(asText.grind_weight).toBe('18,5');
  });

  it('gives the ratio of a dose and a beverage stored as text', () => {
    const brew = read({ grind_weight: '18', brew_beverage_quantity: '36,5' });

    expect(
      ratioShown(brew.grind_weight, brew.brew_beverage_quantity, 'de'),
    ).toBe('1\u00a0:\u00a02,03');
  });

  it('keeps the default for a number that is missing, empty or none', () => {
    const model = new Brew();

    for (const missing of [undefined, null, '', ' ', 'n/a']) {
      const brew = read({ grind_weight: missing, tds: missing });
      expect(brew.grind_weight)
        .withContext(String(missing))
        .toBe(model.grind_weight);
      expect(brew.tds).withContext(String(missing)).toBe(model.tds);
    }
    expect(read({}).brew_quantity).toBe(model.brew_quantity);
  });
});
