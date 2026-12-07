import { totalHardness } from '../../../app/helper/helper-water-hardness/water-hardness';
import { waterDraft } from '../water-form-rules';
import { hardnessFromIons, hardnessMmol } from '../water-hardness-rules';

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
    expect(hardnessFromIons(draft({}))).toBe(149);
    expect(hardnessFromIons(draft({ general_hardness_type: 'DH' }))).toBe(8.4);
    expect(hardnessFromIons(draft({ general_hardness_type: 'MMOL_L' }))).toBe(
      1.49,
    );
  });

  it('reads a decimal comma', () => {
    expect(hardnessFromIons(draft({ calcium: '40,0' }))).toBe(149);
  });

  it('offers nothing without both minerals in mg/l or without a unit of hardness', () => {
    expect(hardnessFromIons(draft({ magnesium: '' }))).toBeUndefined();
    expect(hardnessFromIons(draft({ calcium_type: 'PPM' }))).toBeUndefined();
    expect(
      hardnessFromIons(draft({ general_hardness_type: 'UNKNOWN' })),
    ).toBeUndefined();
    expect(
      hardnessFromIons(draft({ general_hardness_type: 'MG_L' })),
    ).toBeUndefined();
  });

  it('offers nothing when the field holds the value already', () => {
    expect(
      hardnessFromIons(draft({ general_hardness: '149' })),
    ).toBeUndefined();
    expect(hardnessFromIons(draft({ general_hardness: '150' }))).toBe(149);
  });
});
