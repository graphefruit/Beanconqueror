import { Water } from '../../../classes/water/water';
import { WATER_UNIT } from '../../../enums/water/waterUnit';
import {
  waterAmount,
  waterCardValues,
  waterPartText,
  waterSubline,
  waterUnitKey,
  WaterWords,
} from '../water-card-rules';

function water(values: Partial<Water> = {}): Water {
  return Object.assign(new Water(), values);
}

const words: WaterWords = {
  gh: 'GH',
  kh: 'KH',
  amount: (value, unit) => (unit ? `${value}\u00a0${unit}` : String(value)),
  unit: (unit) => unit,
  brews: (count) => `${count} brews`,
  shareUnit: true,
};

describe('waterUnitKey', () => {
  it('gives the stored key of a unit, nothing for an unknown or damaged one', () => {
    expect(
      waterUnitKey(water({ calcium_type: 'MG_L' as WATER_UNIT }), 'calcium'),
    ).toBe('MG_L');
    expect(waterUnitKey(water(), 'calcium')).toBeUndefined();
    expect(
      waterUnitKey(water({ sodium_type: 'mg/l' as WATER_UNIT }), 'sodium'),
    ).toBeUndefined();
  });

  it('measures dissolved solids in ppm', () => {
    expect(waterUnitKey(water(), 'tds')).toBe('TDS');
  });
});

describe('waterAmount', () => {
  it('takes a value above 0 as entered, a new water has none', () => {
    expect(waterAmount(water(), 'general_hardness')).toBeUndefined();
    expect(waterAmount(water({ tds: 150 }), 'tds')).toEqual({
      value: 150,
      unit: 'TDS',
    });
    expect(
      waterAmount(water({ tds: 'x' as unknown as number }), 'tds'),
    ).toBeUndefined();
  });

  it('takes a value an older version stored as text as its number', () => {
    const stored = water({
      general_hardness: '150' as unknown as number,
      general_hardness_type: 'PPM' as WATER_UNIT,
      tds: '12,5' as unknown as number,
      calcium: '0' as unknown as number,
    });

    expect(waterAmount(stored, 'general_hardness')).toEqual({
      value: 150,
      unit: 'PPM',
    });
    expect(waterAmount(stored, 'tds')).toEqual({ value: 12.5, unit: 'TDS' });
    expect(waterAmount(stored, 'calcium')).toBeUndefined();
    expect(waterCardValues(stored)).toEqual([
      { field: 'tds', amount: { value: 12.5, unit: 'TDS' } },
    ]);
  });
});

describe('waterSubline', () => {
  it('names a unit shared by hardness and alkalinity once, at the end', () => {
    const stored = water({
      general_hardness: 150,
      general_hardness_type: 'PPM' as WATER_UNIT,
      total_alkalinity: 125,
      total_alkalinity_type: 'PPM' as WATER_UNIT,
    });

    // One part, which wraps after "·" only; at large text a line per
    // value, then each with the unit: "GH 150" never stands alone.
    expect(waterSubline(stored, 13, words)).toEqual([
      { pieces: ['GH\u00a0150', 'KH\u00a0125\u00a0PPM'], unit: 'PPM' },
      '13 brews',
    ]);
    expect(waterSubline(stored, 13, words).map(waterPartText)).toEqual([
      'GH\u00a0150\u00a0· KH\u00a0125\u00a0PPM',
      '13 brews',
    ]);
  });

  it('says the unit at each value: said, "150" alone is no amount', () => {
    const stored = water({
      general_hardness: 150,
      general_hardness_type: 'PPM' as WATER_UNIT,
      total_alkalinity: 125,
      total_alkalinity_type: 'PPM' as WATER_UNIT,
    });

    expect(waterSubline(stored, 13, { ...words, shareUnit: false })).toEqual([
      'GH 150 PPM',
      'KH 125 PPM',
      '13 brews',
    ]);
  });

  it('names each unit where they differ, and leaves out what is not known', () => {
    const stored = water({
      general_hardness: 8.5,
      general_hardness_type: 'DH' as WATER_UNIT,
      total_alkalinity: 45,
      total_alkalinity_type: 'MG_L' as WATER_UNIT,
    });

    expect(waterSubline(stored, 0, words)).toEqual(['GH 8.5 DH', 'KH 45 MG_L']);
    expect(waterSubline(water({ total_alkalinity: 5 }), 1, words)).toEqual([
      'KH 5',
      '1 brews',
    ]);
    expect(waterSubline(water(), 0, words)).toEqual([]);
  });
});

describe('waterCardValues', () => {
  it('gives dissolved solids and every mineral that was entered', () => {
    const stored = water({
      tds: 150,
      magnesium: 12,
      magnesium_type: 'MG_L' as WATER_UNIT,
      sodium: 6,
    });

    expect(waterCardValues(stored)).toEqual([
      { field: 'tds', amount: { value: 150, unit: 'TDS' } },
      { field: 'magnesium', amount: { value: 12, unit: 'MG_L' } },
      { field: 'sodium', amount: { value: 6, unit: undefined } },
    ]);
  });
});
