import { totalHardness } from '../../../app/helper/helper-water-hardness/water-hardness';
import { WATER_TYPES } from '../../../enums/water/waterTypes';
import { waterDraft } from '../water-form-rules';
import {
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
    expect(totalHardness(40, 12)).toBe('1.49');
  });
});

describe('hardnessFromIons', () => {
  it('gives the hardness in the unit of the field, rounded as shown (V4 K3)', () => {
    expect(hardnessFromIons(draft({}))).toEqual({ value: 149, unit: 'PPM' });
    expect(hardnessFromIons(draft({ general_hardness_type: 'DH' }))).toEqual({
      value: 8.4,
      unit: 'DH',
    });
    expect(
      hardnessFromIons(draft({ general_hardness_type: 'MMOL_L' })),
    ).toEqual({ value: 1.49, unit: 'MMOL_L' });
  });

  it('gives mg/l as calcium carbonate like ppm', () => {
    expect(hardnessFromIons(draft({ general_hardness_type: 'MG_L' }))).toEqual({
      value: 149,
      unit: 'MG_L',
    });
  });

  it('gives a hardness without a unit in mg/l', () => {
    for (const unit of ['UNKNOWN', '']) {
      expect(hardnessFromIons(draft({ general_hardness_type: unit }))).toEqual({
        value: 149,
        unit: 'MG_L',
      });
    }
  });

  it('reads a decimal comma', () => {
    expect(hardnessFromIons(draft({ calcium: '40,0' }))?.value).toBe(149);
  });

  it('offers nothing without both minerals in mg/l', () => {
    expect(hardnessFromIons(draft({ magnesium: '' }))).toBeUndefined();
    expect(hardnessFromIons(draft({ calcium_type: 'PPM' }))).toBeUndefined();
  });

  it('offers nothing when the field holds the value already', () => {
    expect(
      hardnessFromIons(draft({ general_hardness: '149' })),
    ).toBeUndefined();
    expect(hardnessFromIons(draft({ general_hardness: '150' }))?.value).toBe(
      149,
    );
  });

  it('offers nothing for a profile of a maker, whose hardness is given', () => {
    // Third Wave Water gives 220 mg/l; the formula would give 503.
    for (const preset of WATER_PRESETS) {
      expect(hardnessFromIons(draft({}), preset.type))
        .withContext(preset.type)
        .toBeUndefined();
    }
    expect(hardnessFromIons(draft({}), WATER_TYPES.CUSTOM_WATER)?.value).toBe(
      149,
    );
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
