import { waterDraft } from '../water-form-rules';
import { withUnit } from '../water-unit-rules';

describe('withUnit', () => {
  const HARDNESS = ['general_hardness', 'total_alkalinity'] as const;

  /** General hardness and alkalinity after choosing each of `units`. */
  function after(
    values: Record<string, string>,
    units: readonly string[],
    language = 'en',
  ): string[] {
    let step: ReturnType<typeof withUnit> = {
      draft: { ...waterDraft(undefined), ...values },
      conversions: {},
    };
    for (const unit of units) {
      step = withUnit(step.draft, HARDNESS, unit, language, step.conversions);
    }
    return HARDNESS.map((field) => step.draft[field]);
  }
  const both = (unit: string) => ({
    general_hardness_type: unit,
    total_alkalinity_type: unit,
  });

  it('converts each value from its own unit', () => {
    expect(
      after(
        {
          general_hardness: '8.5',
          general_hardness_type: 'DH',
          total_alkalinity: '40',
          total_alkalinity_type: 'PPM',
        },
        ['MMOL_L'],
      ),
    ).toEqual(['1.52', '0.4']);
  });

  it('shows the typed text again in its unit, and converts from it, not from a rounded number', () => {
    const typed = { ...both('DH'), general_hardness: '8.50' };
    expect(after(typed, ['PPM', 'DH'])[0]).toBe('8.50');
    expect(
      after({ ...both('DH'), general_hardness: '0.1' }, ['PPM', 'MMOL_L'])[0],
    ).toBe('0.02');
  });

  it('reads and writes with the signs of the language', () => {
    const typed = { ...both('PPM'), general_hardness: '1.000' };
    expect(after(typed, ['DH'], 'de')[0]).toBe('56');
    expect(after(typed, ['MMOL_L'], 'de')[0]).toBe('9,99');
  });

  it('leaves an empty field, 0 and text as they are', () => {
    for (const text of ['', '0', 'soft']) {
      expect(after({ ...both('DH'), general_hardness: text }, ['PPM'])[0]).toBe(
        text,
      );
    }
  });

  it('keeps the number to and from "Unknown", and then converts it from the unit chosen', () => {
    const typed = { ...both('DH'), general_hardness: '8.5' };
    expect(after(typed, ['UNKNOWN'])[0]).toBe('8.5');
    expect(after(typed, ['UNKNOWN', 'PPM'])[0]).toBe('8.5');
    expect(after(typed, ['UNKNOWN', 'PPM', 'MMOL_L'])[0]).toBe('0.08');
    expect(after(typed, ['PPM', 'UNKNOWN'])[0]).toBe('152');
    expect(after(typed, ['PPM', 'UNKNOWN', 'DH'])[0]).toBe('8.5');
    // A unit no version of the app knows.
    expect(after({ ...both('mg/l'), general_hardness: '9' }, ['DH'])[0]).toBe(
      '9',
    );
  });

  it('keeps the number of a profile in mg/l for ppm and converts it for °dH', () => {
    const profile = { ...both('MG_L'), general_hardness: '34.6' };
    expect(after(profile, ['PPM'])[0]).toBe('34.6');
    expect(after(profile, ['DH'])[0]).toBe('1.9');
  });

  it('starts from what was typed since', () => {
    const first = withUnit(
      { ...waterDraft(undefined), ...both('DH'), general_hardness: '8.5' },
      HARDNESS,
      'PPM',
    );
    const typed = { ...first.draft, general_hardness: '100' };
    expect(
      withUnit(typed, HARDNESS, 'DH', 'en', first.conversions).draft
        .general_hardness,
    ).toBe('5.6');
  });

  it('sets the unit of each value of a group, and of no other, and keeps the numbers of minerals', () => {
    const draft = {
      ...waterDraft(undefined),
      general_hardness_type: 'PPM',
      calcium: '40',
      calcium_type: 'MG_L',
      magnesium: '1',
      magnesium_type: 'MMOL_L',
    };
    const next = withUnit(draft, ['calcium', 'magnesium'], 'MG_L').draft;
    expect(next.magnesium_type).toBe('MG_L');
    expect(next.calcium_type).toBe('MG_L');
    // Minerals are never converted.
    expect([next.calcium, next.magnesium]).toEqual(['40', '1']);
    expect(next.general_hardness_type).toBe('PPM');
    expect(draft.magnesium_type).toBe('MMOL_L');
  });
});
