import { lagState } from '../../../../stores/preparations/lag-rules';
import { LagEntry } from '../../../../stores/preparations/machine-rules';
import { lagTexts, Translate } from '../machine-texts';

/** Writes the key with its parameters, so a test sees both. */
const translate: Translate = (key, params) =>
  params ? `${key} ${JSON.stringify(params)}` : key;

function entry(fields: Partial<LagEntry>): LagEntry {
  const misses = fields.misses ?? [];
  const learned = fields.learned ?? true;
  return {
    key: 'P1',
    param: 'residualLagTimeP1',
    seconds: 0.9,
    reset: 0.9,
    min: 0,
    learned,
    misses,
    summary: lagState(misses, !learned),
    ...fields,
  };
}

describe('lagTexts', () => {
  it('names value, state, origin and chart of a learned lag', () => {
    const texts = lagTexts(
      entry({ misses: [0.2, -0.1, 0.1, 0, 0.3, 0.1] }),
      translate,
      'de',
    );

    expect(texts.label).toBe('PREPARATION_MACHINE_PROGRAM_P1');
    expect(texts.seconds).toBe('0,90\u00a0s');
    expect(texts.title).toBe(
      'PREPARATION_MACHINE_LAG_TITLE {"seconds":"0,90\u00a0s","state":"PREPARATION_MACHINE_LAG_SETTLED"}',
    );
    expect(texts.origin).toBe('PREPARATION_MACHINE_LAG_FROM_OTHER {"count":6}');
    expect(texts.alt).toBe(
      'PREPARATION_MACHINE_LAG_ALT_OTHER {"count":6,"within":6,"mean":"+0,1\u00a0g"}',
    );
    expect(texts.hint).toBe('');
    expect(texts.reset).toBe(
      'PREPARATION_MACHINE_LAG_RESET {"seconds":"0,90\u00a0s"}',
    );
  });

  it('says one shot in the singular and counts at most ten', () => {
    expect(lagTexts(entry({ misses: [0.6] }), translate, 'en').origin).toBe(
      'PREPARATION_MACHINE_LAG_FROM_ONE {"count":1}',
    );
    const many = lagTexts(
      entry({ misses: Array.from({ length: 12 }, () => -0.6) }),
      translate,
      'en',
    );
    expect(many.alt).toBe(
      'PREPARATION_MACHINE_LAG_ALT_OTHER {"count":10,"within":0,"mean":"-0.6\u00a0g"}',
    );
  });

  it('says how a learning lag gets on, from the last five shots', () => {
    const texts = lagTexts(
      entry({ misses: [0.6, 0.7, 0.1, 0.6, 0.2] }),
      translate,
      'de',
    );

    expect(texts.title).toBe(
      'PREPARATION_MACHINE_LAG_TITLE {"seconds":"0,90\u00a0s","state":"PREPARATION_MACHINE_LAG_LEARNING · PREPARATION_MACHINE_LAG_PROGRESS_OTHER {\\"within\\":2,\\"count\\":5}"}',
    );
    expect(lagTexts(entry({ misses: [0.8] }), translate, 'en').title).toContain(
      'PREPARATION_MACHINE_LAG_PROGRESS_ONE {\\"within\\":0,\\"count\\":1}',
    );
  });

  it('says that a learned lag has no shot stopped by weight yet', () => {
    expect(lagTexts(entry({}), translate, 'en').title).toBe(
      'PREPARATION_MACHINE_LAG_TITLE {"seconds":"0.90\u00a0s","state":"PREPARATION_MACHINE_LAG_NO_SHOT"}',
    );
  });

  it('adds the hint to an unstable lag', () => {
    expect(
      lagTexts(entry({ misses: [1, -1, 1, -1] }), translate, 'en').hint,
    ).toBe('PREPARATION_MACHINE_LAG_UNSTABLE_HINT');
  });

  it('has no origin and no chart for a value the user set without shots', () => {
    const texts = lagTexts(
      entry({ key: 'brewing', learned: false }),
      translate,
      'en',
    );
    expect(texts.label).toBe('PREPARATION_MACHINE_PROGRAM_BREWING');
    expect(texts.title).toContain('PREPARATION_MACHINE_LAG_FIXED');
    expect(texts.origin).toBe('');
    expect(texts.alt).toBe('');
  });
});
