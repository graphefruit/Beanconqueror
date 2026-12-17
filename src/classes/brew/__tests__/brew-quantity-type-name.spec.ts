import {
  BREW_QUANTITY_TYPES_ENUM,
  BREW_QUANTITY_UNITS,
  brewQuantityTypeName,
  brewQuantityUnit,
} from '../../../enums/brews/brewQuantityTypes';
import BaristamodeBrew from '../baristamodeBrew';
import { Brew } from '../brew';

describe('Unit of the brew quantity', () => {
  it('shows a stored key and a value the barista mode stored before as its symbol', () => {
    expect(brewQuantityTypeName('GR')).toBe('g');
    expect(brewQuantityTypeName('ML')).toBe('ml');
    expect(brewQuantityTypeName('gr')).toBe('g');
    expect(brewQuantityTypeName('ml')).toBe('ml');
  });

  it('names nothing for an unknown or missing unit', () => {
    expect(brewQuantityTypeName('oz')).toBe('');
    expect(brewQuantityTypeName('g')).toBe('');
    expect(brewQuantityTypeName(undefined)).toBe('');
  });

  it('writes an unknown or missing unit as grams, the unit a brew starts with', () => {
    expect(brewQuantityUnit('ML')).toBe('ml');
    expect(brewQuantityUnit('GR')).toBe('g');
    expect(brewQuantityUnit('oz')).toBe('g');
    expect(brewQuantityUnit(undefined)).toBe('g');
  });

  it('offers the stored keys with their symbols', () => {
    expect(BREW_QUANTITY_UNITS).toEqual([
      { key: 'GR', symbol: 'g' },
      { key: 'ML', symbol: 'ml' },
    ]);
  });

  for (const [stored, expected] of [
    ['GR', 'g'],
    ['gr', 'g'],
    ['ML', 'ml'],
  ]) {
    it(`shows "${stored}" in the brew and in the barista brew as "${expected}"`, () => {
      const brew = new Brew();
      brew.brew_quantity_type = stored as BREW_QUANTITY_TYPES_ENUM;
      brew.brew_beverage_quantity_type = stored as BREW_QUANTITY_TYPES_ENUM;
      const baristaBrew = new BaristamodeBrew();
      baristaBrew.brew_beverage_quantity_type =
        stored as BREW_QUANTITY_TYPES_ENUM;

      expect(brew.getBrewQuantityTypeName()).toBe(expected);
      expect(brew.getBrewBeverageQuantityTypeName()).toBe(expected);
      expect(baristaBrew.getBrewBeverageQuantityTypeName()).toBe(expected);
      expect(brew.brew_quantity_type as string).toBe(stored);
    });
  }

  it('stores the key for a new brew and a new barista brew', () => {
    expect(new Brew().brew_beverage_quantity_type as string).toBe('GR');
    expect(new BaristamodeBrew().brew_beverage_quantity_type as string).toBe(
      'GR',
    );
  });
});
