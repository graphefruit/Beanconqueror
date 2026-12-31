import { storedBrewTexts } from '../brewSuggestions';

describe('storedBrewTexts', () => {
  /** A brew of that moment, in unix seconds. */
  const brewOf = (
    unix_timestamp: unknown,
    texts: { pressure_profile?: string; coffee_type?: string },
  ) => ({
    ...texts,
    config: { uuid: 'brew', unix_timestamp: unix_timestamp as number },
  });

  it('lists the trimmed texts of the field, that of the newest brew first', () => {
    const brews = [
      brewOf(200, { pressure_profile: ' Blooming ', coffee_type: 'Lungo' }),
      brewOf(300, { pressure_profile: 'Turbo', coffee_type: 'Ristretto' }),
      brewOf(100, { pressure_profile: 'Classic', coffee_type: 'Espresso' }),
    ];

    expect(storedBrewTexts(brews, 'pressure_profile')).toEqual([
      'Turbo',
      'Blooming',
      'Classic',
    ]);
    expect(storedBrewTexts(brews, 'coffee_type')).toEqual([
      'Ristretto',
      'Lungo',
      'Espresso',
    ]);
  });

  it('lists each text once, where its newest brew stands', () => {
    const brews = [
      brewOf(100, { coffee_type: 'Lungo' }),
      brewOf(200, { coffee_type: 'Ristretto' }),
      brewOf(300, { coffee_type: 'Lungo ' }),
      brewOf(150, { coffee_type: 'Lungo' }),
    ];

    expect(storedBrewTexts(brews, 'coffee_type')).toEqual([
      'Lungo',
      'Ristretto',
    ]);
  });

  it('takes brews without a time for the oldest, the one stored last first', () => {
    const brews = [
      { coffee_type: 'Lungo' },
      brewOf(null, { coffee_type: 'Doppio' }),
      brewOf('100', { coffee_type: 'Ristretto' }),
      brewOf(undefined, { coffee_type: 'Espresso' }),
    ];

    expect(storedBrewTexts(brews, 'coffee_type')).toEqual([
      'Ristretto',
      'Espresso',
      'Doppio',
      'Lungo',
    ]);
  });

  it('leaves out empty texts and brews without the field', () => {
    const brews = [
      { coffee_type: '' },
      { coffee_type: '   ' },
      {},
      { coffee_type: null as unknown as string },
      { coffee_type: 'Espresso' },
    ];

    expect(storedBrewTexts(brews, 'coffee_type')).toEqual(['Espresso']);
  });
});
