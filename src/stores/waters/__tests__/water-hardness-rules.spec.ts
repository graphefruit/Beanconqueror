import { WATER_TYPES } from '../../../enums/water/waterTypes';
import { waterDraft } from '../water-form-rules';
import {
  calculatedHardness,
  convertHardness,
  hardnessFromIons,
  hardnessMmol,
  khAgainstSca,
  scaRange,
} from '../water-hardness-rules';
import { WATER_PRESETS } from '../water-presets';

const draft = (fields: Record<string, string>) => ({
  ...waterDraft(undefined),
  calcium: '40',
  calcium_type: 'MG_L',
  magnesium: '12',
  magnesium_type: 'MG_L',
  general_hardness_type: 'PPM',
  ...fields,
});

describe('hardnessMmol', () => {
  it('is the formula of the water hardness calculator', () => {
    expect(hardnessMmol(40, 12)).toBeCloseTo(1.49168, 5);
  });
});

describe('hardnessFromIons', () => {
  it('gives the hardness in the unit of the field, rounded as shown', () => {
    expect(hardnessFromIons(draft({}), 'en')).toEqual({
      value: 149,
      unit: 'PPM',
    });
    expect(
      hardnessFromIons(draft({ general_hardness_type: 'DH' }), 'en'),
    ).toEqual({
      value: 8.4,
      unit: 'DH',
    });
    expect(
      hardnessFromIons(draft({ general_hardness_type: 'MMOL_L' }), 'en'),
    ).toEqual({ value: 1.49, unit: 'MMOL_L' });
  });

  it('gives mg/l as calcium carbonate like ppm', () => {
    expect(
      hardnessFromIons(draft({ general_hardness_type: 'MG_L' }), 'en'),
    ).toEqual({
      value: 149,
      unit: 'MG_L',
    });
  });

  it('gives a hardness without a unit in mg/l', () => {
    for (const unit of ['UNKNOWN', '']) {
      expect(
        hardnessFromIons(draft({ general_hardness_type: unit }), 'en'),
      ).toEqual({
        value: 149,
        unit: 'MG_L',
      });
    }
  });

  it('reads a decimal comma', () => {
    expect(hardnessFromIons(draft({ calcium: '40,0' }), 'en')?.value).toBe(149);
  });

  it('offers nothing without both minerals in mg/l', () => {
    expect(hardnessFromIons(draft({ magnesium: '' }), 'en')).toBeUndefined();
    expect(
      hardnessFromIons(draft({ calcium_type: 'PPM' }), 'en'),
    ).toBeUndefined();
  });

  it('offers nothing when the field holds the value already', () => {
    expect(
      hardnessFromIons(draft({ general_hardness: '149' }), 'en'),
    ).toBeUndefined();
    expect(
      hardnessFromIons(draft({ general_hardness: '150' }), 'en')?.value,
    ).toBe(149);
  });

  it('offers nothing for a profile of a maker, whose hardness is given', () => {
    // Third Wave Water gives 220 mg/l; the formula would give 503.
    for (const preset of WATER_PRESETS) {
      expect(hardnessFromIons(draft({}), 'en', preset.type))
        .withContext(preset.type)
        .toBeUndefined();
    }
    expect(
      hardnessFromIons(draft({}), 'en', WATER_TYPES.CUSTOM_WATER)?.value,
    ).toBe(149);
  });
});

describe('calculatedHardness', () => {
  it('gives °dH, mmol/l and ppm as CaCO₃, rounded as shown', () => {
    expect(calculatedHardness('12', '8', 'en')).toEqual([
      { value: 3.5, unit: 'DH' },
      { value: 0.63, unit: 'MMOL_L' },
      { value: 63, unit: 'PPM' },
    ]);
    expect(calculatedHardness('23', '23', 'en')).toEqual([
      { value: 8.5, unit: 'DH' },
      { value: 1.52, unit: 'MMOL_L' },
      { value: 152, unit: 'PPM' },
    ]);
  });

  it('counts a missing mineral as nothing and reads a decimal comma', () => {
    expect(calculatedHardness('40,0', '', 'en')).toEqual([
      { value: 5.6, unit: 'DH' },
      { value: 1, unit: 'MMOL_L' },
      { value: 100, unit: 'PPM' },
    ]);
  });

  it('gives nothing while neither mineral is entered', () => {
    expect(calculatedHardness('1.000', '', 'de')?.[2].value).toBe(
      calculatedHardness('1000', '', 'en')?.[2].value,
    );
    expect(calculatedHardness('', '', 'en')).toBeUndefined();
    expect(calculatedHardness('0', 'abc', 'en')).toBeUndefined();
  });
});

describe('convertHardness', () => {
  it('converts between ppm, °dH and mmol/l, rounded as each is shown', () => {
    expect(convertHardness(8.5, 'DH', 'PPM')).toBe(152);
    expect(convertHardness(5, 'DH', 'MMOL_L')).toBe(0.89);
    expect(convertHardness(150, 'PPM', 'DH')).toBe(8.4);
    expect(convertHardness(34.6, 'MG_L', 'DH')).toBe(1.9);
  });

  it('keeps the number between mg/l and ppm, and where a unit is not known', () => {
    expect(convertHardness(34.6, 'MG_L', 'PPM')).toBe(34.6);
    expect(convertHardness(34.6, 'PPM', 'MG_L')).toBe(34.6);
    expect(convertHardness(8.5, 'UNKNOWN', 'PPM')).toBe(8.5);
    expect(convertHardness(8.5, 'DH', 'UNKNOWN')).toBe(8.5);
    expect(convertHardness(0, 'DH', 'PPM')).toBe(0);
  });

  it('never rounds a value to nothing', () => {
    expect(convertHardness(0.4, 'PPM', 'DH')).toBe(0.02);
  });
});

describe('scaRange', () => {
  it('is 40 to 75 ppm in the unit, rounded as shown', () => {
    expect(scaRange('PPM')).toEqual({ low: 40, high: 75 });
    expect(scaRange('DH')).toEqual({ low: 2.2, high: 4.2 });
    expect(scaRange('MMOL_L')).toEqual({ low: 0.4, high: 0.75 });
  });

  it('has none for mg/l and without a known unit', () => {
    for (const unit of ['MG_L', 'UNKNOWN', undefined]) {
      expect(scaRange(unit)).toBeUndefined();
    }
  });
});

describe('khAgainstSca', () => {
  it('says whether the alkalinity is outside the SCA recommendation of 40 to 75 ppm', () => {
    expect(khAgainstSca({ value: 125, unit: 'PPM' })).toBe('above');
    expect(khAgainstSca({ value: 35, unit: 'PPM' })).toBe('below');
    expect(khAgainstSca({ value: 40, unit: 'PPM' })).toBeUndefined();
    expect(khAgainstSca({ value: 75, unit: 'PPM' })).toBeUndefined();
  });

  it('is inside at the limits as shown in each unit', () => {
    for (const [unit, low, high] of [
      ['DH', 2.2, 4.2],
      ['MMOL_L', 0.4, 0.75],
    ] as const) {
      expect(khAgainstSca({ value: low, unit })).toBeUndefined();
      expect(khAgainstSca({ value: high, unit })).toBeUndefined();
      expect(khAgainstSca({ value: low - 0.01, unit })).toBe('below');
      expect(khAgainstSca({ value: high + 0.01, unit })).toBe('above');
    }
  });

  it('compares in the unit of the value', () => {
    expect(khAgainstSca({ value: 3, unit: 'DH' })).toBeUndefined();
    expect(khAgainstSca({ value: 5, unit: 'DH' })).toBe('above');
    expect(khAgainstSca({ value: 0.3, unit: 'MMOL_L' })).toBe('below');
  });

  it('says nothing without a value or a unit of hardness', () => {
    expect(khAgainstSca(undefined)).toBeUndefined();
    expect(khAgainstSca({ value: 125, unit: undefined })).toBeUndefined();
    expect(khAgainstSca({ value: 125, unit: 'MG_L' })).toBeUndefined();
    // An empty field of the form is 0: nothing entered, not too little.
    expect(khAgainstSca({ value: 0, unit: 'PPM' })).toBeUndefined();
  });
});
