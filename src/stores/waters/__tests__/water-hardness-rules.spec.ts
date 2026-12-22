import { WATER_TYPES } from '../../../enums/water/waterTypes';
import { waterDraft } from '../water-form-rules';
import {
  calculatedHardness,
  hardnessFromIons,
  hardnessMmol,
  khAgainstSca,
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
  it('gives the hardness in the unit of the field, rounded as shown (V4 K3)', () => {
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
  it('gives °dH, mmol/l and ppm as CaCO₃, rounded as shown (V5 T14)', () => {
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

describe('khAgainstSca', () => {
  it('says whether the alkalinity is outside the SCA recommendation of 40 to 75 ppm (V4 K3)', () => {
    expect(khAgainstSca({ value: 125, unit: 'PPM' })).toBe('above');
    expect(khAgainstSca({ value: 35, unit: 'PPM' })).toBe('below');
    expect(khAgainstSca({ value: 40, unit: 'PPM' })).toBeUndefined();
    expect(khAgainstSca({ value: 75, unit: 'PPM' })).toBeUndefined();
  });

  it('compares in ppm as calcium carbonate whatever the unit', () => {
    // 3 °dH are 53.5 ppm, 5 °dH 89.2 ppm, 0.3 mmol/l 30 ppm.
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
