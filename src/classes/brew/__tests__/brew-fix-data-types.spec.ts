import { IBrew } from '../../../interfaces/brew/iBrew';
import { Brew } from '../brew';

/**
 * Input fields and old backups may hold numbers as text. Before a brew is
 * stored they are turned into numbers, so sums, sorting and comparisons work.
 */
describe('Brew numbers stored as text', () => {
  function stored(values: Record<string, unknown>): Brew {
    const brew = new Brew();
    brew.initializeByObject(values as unknown as IBrew);
    return brew;
  }

  it('turns the amounts and times typed as text into numbers', () => {
    const brew = stored({
      brew_quantity: '250',
      grind_weight: '16.5',
      mill_speed: '800',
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
    expect(brew.brew_temperature).toBe(94);
    expect(brew.brew_temperature_time).toBe(12);
    expect(brew.brew_time).toBe(185);
    expect(brew.coffee_first_drip_time).toBe(8);
    expect(brew.coffee_blooming_time).toBe(35);
  });

  it('turns an emptied field into 0', () => {
    const brew = stored({ grind_weight: '' });

    expect(brew.fixDataTypes()).toBeTrue();
    expect(brew.grind_weight).toBe(0);
  });

  it('reports nothing to fix when all numbers are numbers', () => {
    const brew = stored({ brew_quantity: 250, grind_weight: 16.5 });

    expect(brew.fixDataTypes()).toBeFalse();
    expect(brew.brew_quantity).toBe(250);
  });
});
