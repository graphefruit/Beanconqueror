import { Brew } from 'src/classes/brew/brew';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { itKnownWrong } from '../../../test-utils/known-wrong';
import { Preparation } from '../../preparation/preparation';

/**
 * The extraction yield in percent: how much of the dose ended up in the cup,
 * from the TDS of the beverage.
 */
describe('Brew extraction yield', () => {
  let preparation: Preparation;

  beforeEach(() => {
    preparation = new Preparation();
  });

  function brew(values: Partial<Brew>): Brew {
    const created = Object.assign(new Brew(), values);
    spyOn(created, 'getPreparation').and.returnValue(preparation);
    return created;
  }

  it('is TDS times beverage quantity divided by the dose, to two decimals', () => {
    expect(
      brew({
        tds: 1.38,
        brew_beverage_quantity: 230,
        grind_weight: 15,
      }).getExtractionYield(),
    ).toBe('21.16');
    expect(
      brew({
        tds: 9.5,
        brew_beverage_quantity: 36,
        grind_weight: 18,
      }).getExtractionYield(),
    ).toBe('19');
  });

  it('takes the beverage quantity for a pour over, even with an amount of water', () => {
    preparation.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;

    expect(
      brew({
        tds: 1.4,
        brew_quantity: 250,
        brew_beverage_quantity: 210,
        grind_weight: 15,
      }).getExtractionYield(),
    ).toBe('19.6');
  });

  it('takes the amount of water for an immersion brew', () => {
    preparation.style_type = PREPARATION_STYLE_TYPE.FULL_IMMERSION;

    expect(
      brew({
        tds: 1.3,
        brew_quantity: 250,
        brew_beverage_quantity: 210,
        grind_weight: 15,
      }).getExtractionYield(),
    ).toBe('21.67');
  });

  it('falls back to the beverage quantity for an immersion brew without an amount of water', () => {
    preparation.style_type = PREPARATION_STYLE_TYPE.FULL_IMMERSION;

    expect(
      brew({
        tds: 1.3,
        brew_quantity: 0,
        brew_beverage_quantity: 210,
        grind_weight: 15,
      }).getExtractionYield(),
    ).toBe('18.2');
  });

  it('is 0 without any values', () => {
    expect(brew({}).getExtractionYield()).toBe('0');
  });

  it('is 0 without a TDS', () => {
    expect(
      brew({
        brew_beverage_quantity: 36,
        grind_weight: 18,
      }).getExtractionYield(),
    ).toBe('0');
  });

  itKnownWrong(
    'is 0 when a TDS is measured but the dose is missing',
    'shows "Infinity"',
    () => {
      expect(
        brew({ tds: 1.38, brew_beverage_quantity: 230 }).getExtractionYield(),
      ).toBe('0');
    },
  );
});
