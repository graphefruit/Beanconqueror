import { Brew } from '../brew';

/**
 * Input fields may leave numbers as text in a brew. Before it is stored they
 * are turned into numbers, so sums, sorting and comparisons work.
 */
describe('Brew numbers entered as text', () => {
  function entered(values: Record<string, unknown>): Brew {
    return Object.assign(new Brew(), values);
  }

  it('turns the amounts and times typed as text into numbers', () => {
    const brew = entered({
      brew_quantity: '250',
      grind_weight: '16.5',
      mill_speed: '800',
      mill_feed: '60',
      brew_temperature: '94',
      brew_temperature_time: '12',
      brew_time: '185',
      coffee_first_drip_time: '8',
      coffee_blooming_time: '35',
    });

    expect(brew.fixDataTypes()).toBeTrue();

    expect(brew.brew_quantity).toBe(250);
    expect(brew.grind_weight).toBe(16.5);
    expect(brew.mill_speed).toBe(800);
    expect(brew.mill_feed).toBe(60);
    expect(brew.brew_temperature).toBe(94);
    expect(brew.brew_temperature_time).toBe(12);
    expect(brew.brew_time).toBe(185);
    expect(brew.coffee_first_drip_time).toBe(8);
    expect(brew.coffee_blooming_time).toBe(35);
  });

  it('turns an emptied field into 0', () => {
    const brew = entered({ grind_weight: '' });

    expect(brew.fixDataTypes()).toBeTrue();
    expect(brew.grind_weight).toBe(0);
  });

  it('reports nothing to fix when all numbers are numbers', () => {
    const brew = entered({ brew_quantity: 250, grind_weight: 16.5 });

    expect(brew.fixDataTypes()).toBeFalse();
    expect(brew.brew_quantity).toBe(250);
  });
});
