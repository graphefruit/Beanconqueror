import { IBrew } from '../../../interfaces/brew/iBrew';
import { itKnownWrong } from '../../../test-utils/known-wrong';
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

  itKnownWrong(
    'turns every other number of the brew typed as text into a number too',
    'keeps beverage quantity, TDS, rating, bean weight, vessel weight and grind time as text',
    () => {
      const brew = stored({
        brew_beverage_quantity: '36',
        tds: '9.5',
        rating: '4',
        bean_weight_in: '250',
        vessel_weight: '120',
        mill_timer: '12',
      });

      brew.fixDataTypes();

      expect(brew.brew_beverage_quantity).toBe(36);
      expect(brew.tds).toBe(9.5);
      expect(brew.rating).toBe(4);
      expect(brew.bean_weight_in).toBe(250);
      expect(brew.vessel_weight).toBe(120);
      expect(brew.mill_timer).toBe(12);
    },
  );
});
