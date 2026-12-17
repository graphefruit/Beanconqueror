import { Water } from '../../../classes/water/water';
import { WATER_UNIT } from '../../../enums/water/waterUnit';
import { parseAmount } from '../water-card-rules';
import {
  newWaterUnits,
  savedWater,
  sharedUnit,
  waterDraft,
  withUnit,
} from '../water-form-rules';

function stored(values: Partial<Water> = {}): Water {
  return Object.assign(new Water(), { name: 'Tap water' }, values);
}

describe('waterDraft', () => {
  it('shows each value as stored, none as empty, and every unit by its key', () => {
    const draft = waterDraft(
      stored({
        general_hardness: 8.5,
        general_hardness_type: 'DH' as WATER_UNIT,
        tds: 150,
        note: 'Filtered',
      }),
    );

    expect(draft.name).toBe('Tap water');
    expect(draft.note).toBe('Filtered');
    expect(draft.general_hardness).toBe('8.5');
    expect(draft.general_hardness_type).toBe('DH');
    expect(draft.tds).toBe('150');
    expect(draft.calcium).toBe('');
    expect(draft.calcium_type).toBe('MG_L');
  });

  it('reads minerals without a unit, as 8.x stored them, in mg/l, and keeps every other unit (V4 K3)', () => {
    const draft = waterDraft(
      stored({
        calcium_type: 'UNKNOWN' as WATER_UNIT,
        magnesium_type: '' as WATER_UNIT,
        sodium_type: 'PPM' as WATER_UNIT,
      }),
    );
    expect(draft.calcium_type).toBe('MG_L');
    expect(draft.magnesium_type).toBe('MG_L');
    expect(draft.sodium_type).toBe('PPM');
    expect(draft.general_hardness_type).toBe('UNKNOWN');
  });

  it('shows a stored value with the decimal sign of the language, without grouping', () => {
    const draft = waterDraft(
      stored({ general_hardness: 8.5, tds: 1250 }),
      'de',
    );
    expect(draft.general_hardness).toBe('8,5');
    expect(draft.tds).toBe('1250');
    expect(
      waterDraft(stored({ general_hardness: 8.5 }), 'en').general_hardness,
    ).toBe('8.5');
  });

  it('starts a new water empty', () => {
    const draft = waterDraft(undefined);
    expect(draft.name).toBe('');
    expect(draft.sulfate).toBe('');
    expect(draft.sulfate_type).toBe('MG_L');
    expect(draft.general_hardness_type).toBe('UNKNOWN');
  });
});

describe('parseAmount', () => {
  it('reads a decimal comma as a point and anything else as no value', () => {
    expect(parseAmount('8,5')).toBe(8.5);
    expect(parseAmount(' 12.25 ')).toBe(12.25);
    expect(parseAmount('')).toBe(0);
    expect(parseAmount('abc')).toBe(0);
    expect(parseAmount('-3')).toBe(0);
  });
});

describe('savedWater', () => {
  it('keeps a value shown with a decimal comma exactly as stored when it was not changed', () => {
    const water = stored({ general_hardness: 8.5 });
    const fields = savedWater(waterDraft(water, 'de'), water, 'de');
    expect(fields.general_hardness).toBe(8.5);
  });

  it('reads a changed value with the grouping of the app language', () => {
    const water = stored({ tds: 120 });
    const draft = {
      ...waterDraft(water, 'de'),
      tds: '1.234,5',
      sodium: '1,234',
    };
    const fields = savedWater(draft, water, 'de');
    expect(fields.tds).toBe(1234.5);
    expect(fields.sodium).toBe(1.234);
  });

  it('writes what was changed and keeps an unchanged value exactly as stored', () => {
    // A value stored as text by an old version stays as it is.
    const water = stored({
      general_hardness: 8.5,
      calcium: '40' as unknown as number,
      calcium_type: 'MG_L' as WATER_UNIT,
    });
    const draft = {
      ...waterDraft(water),
      name: '  Leitungswasser ',
      magnesium: '12,5',
      magnesium_type: 'MG_L',
    };

    const fields = savedWater(draft, water);

    expect(fields.name).toBe('Leitungswasser');
    expect(fields.general_hardness).toBe(8.5);
    expect(fields.calcium as unknown).toBe('40');
    expect(fields.magnesium).toBe(12.5);
    expect(fields.magnesium_type as string).toBe('MG_L');
    expect(fields.sodium_type as string).toBe('UNKNOWN');
    expect(fields.tds).toBe(0);
    expect('tds_type' in fields).toBeFalse();
    expect('config' in fields).toBeFalse();
  });

  it('writes a changed mineral without a unit in mg/l and keeps the unit of an unchanged one', () => {
    const water = stored({
      calcium: 40,
      calcium_type: 'UNKNOWN' as WATER_UNIT,
      magnesium: 12,
      magnesium_type: 'UNKNOWN' as WATER_UNIT,
    });
    const fields = savedWater({ ...waterDraft(water), calcium: '42' }, water);
    expect(fields.calcium).toBe(42);
    expect(fields.calcium_type as string).toBe('MG_L');
    expect(fields.magnesium as unknown).toBe(12);
    expect(fields.magnesium_type as string).toBe('UNKNOWN');
  });

  it('keeps a damaged unit that was not touched', () => {
    const water = stored({ sodium_type: 'mg/l' as WATER_UNIT });
    expect(savedWater(waterDraft(water), water).sodium_type as string).toBe(
      'mg/l',
    );
  });

  it('parses every value of a new water', () => {
    const draft = { ...waterDraft(undefined), name: 'Volvic', tds: '130' };
    const fields = savedWater(draft, undefined);
    expect(fields.tds).toBe(130);
    expect(fields.general_hardness).toBe(0);
    expect(fields.general_hardness_type as string).toBe('UNKNOWN');
  });
});

describe('newWaterUnits', () => {
  it('starts the hardness by language, German in °dH, else in ppm, and the minerals in mg/l (V4 K3)', () => {
    expect(newWaterUnits('de')).toEqual(
      jasmine.objectContaining({
        general_hardness_type: 'DH',
        total_alkalinity_type: 'DH',
        calcium_type: 'MG_L',
        sulfate_type: 'MG_L',
      }),
    );
    expect(newWaterUnits('en')).toEqual(
      jasmine.objectContaining({
        general_hardness_type: 'PPM',
        total_alkalinity_type: 'PPM',
        sodium_type: 'MG_L',
      }),
    );
  });
});

describe('sharedUnit and withUnit', () => {
  const draft = {
    ...waterDraft(undefined),
    general_hardness_type: 'PPM',
    total_alkalinity_type: 'PPM',
    calcium_type: 'MG_L',
    magnesium_type: 'MMOL_L',
  };

  it('gives the unit all values of a group share, none where they differ', () => {
    expect(sharedUnit(draft, ['general_hardness', 'total_alkalinity'])).toBe(
      'PPM',
    );
    expect(sharedUnit(draft, ['calcium', 'magnesium'])).toBeUndefined();
  });

  it('sets the unit of each value of a group, and of no other', () => {
    const next = withUnit(draft, ['calcium', 'magnesium'], 'MG_L');
    expect(next.magnesium_type).toBe('MG_L');
    expect(next.calcium_type).toBe('MG_L');
    expect(next.general_hardness_type).toBe('PPM');
    expect(draft.magnesium_type).toBe('MMOL_L');
  });
});
