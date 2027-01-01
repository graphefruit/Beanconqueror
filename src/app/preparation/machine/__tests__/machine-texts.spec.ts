import { AppText } from '../../../../interfaces/i18n/appText';
import { lagState } from '../../../../stores/preparations/lag-rules';
import {
  LagEntry,
  StopEntry,
} from '../../../../stores/preparations/machine-rules';
import { lagTexts, stopTexts } from '../machine-texts';

/** Writes the key with its parameters, so a test sees both. */
const translate: AppText = (key, params) =>
  params ? `${key} ${JSON.stringify(params)}` : key;

function entry(fields: Partial<LagEntry>): LagEntry {
  const misses = fields.misses ?? [];
  const learned = fields.learned ?? true;
  return {
    key: 'P1',
    mode: 'barista',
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
    expect(texts.title).toBe('0,90\u00a0s · PREPARATION_MACHINE_LAG_SETTLED');
    expect(texts.origin).toBe(
      'MACHINE_STOP.BARISTA_LEARNED_FROM_OTHER {"count":6}',
    );
    expect(texts.alt).toBe(
      'PREPARATION_MACHINE_LAG_ALT_OTHER {"count":6,"within":6,"mean":"+0,1\u00a0g"}',
    );
    expect(texts.hint).toBe('');
  });

  it('writes the lag and its mean miss for an app language with a region', () => {
    const texts = lagTexts(entry({ misses: [0.1, 0.2] }), translate, 'zh_TW');

    expect(texts.seconds).toBe('0.90\u00a0s');
    expect(texts.alt).toContain('"mean":"+0.2\u00a0g"');
  });

  it('offers to reset only a lag that is not at its start value', () => {
    expect(lagTexts(entry({}), translate, 'de').reset).toBe('');
    expect(lagTexts(entry({ seconds: 0.85 }), translate, 'de').reset).toBe(
      'MACHINE_STOP.BARISTA_RESET {"seconds":"0,90\u00a0s"}',
    );
  });

  it('says one shot in the singular and counts at most ten', () => {
    expect(
      lagTexts(entry({ misses: [0.6] }), translate, 'en').origin,
    ).toContain('MACHINE_STOP.BARISTA_LEARNED_FROM_ONE {"count":1}');
    const many = lagTexts(
      entry({ misses: Array.from({ length: 12 }, () => -0.6) }),
      translate,
      'en',
    );
    expect(many.alt).toBe(
      'PREPARATION_MACHINE_LAG_ALT_OTHER {"count":10,"within":0,"mean":"-0.6\u00a0g"}',
    );
  });

  it('says the short state in the title and how a learning lag gets on below', () => {
    const texts = lagTexts(
      entry({ misses: [0.6, 0.7, 0.1, 0.6, 0.2] }),
      translate,
      'de',
    );

    // The row says the same short state.
    expect(texts.title).toBe('0,90\u00a0s · PREPARATION_MACHINE_LAG_LEARNING');
    expect(texts.origin).toBe(
      'MACHINE_STOP.BARISTA_LEARNED_FROM_OTHER {"count":5} · PREPARATION_MACHINE_LAG_PROGRESS_OTHER {"within":2,"count":5}',
    );
    expect(lagTexts(entry({ misses: [0.8] }), translate, 'en').origin).toBe(
      'MACHINE_STOP.BARISTA_LEARNED_FROM_ONE {"count":1} · PREPARATION_MACHINE_LAG_PROGRESS_ONE {"within":0,"count":1}',
    );
  });

  it('says below the title that a learned lag has no shot stopped by weight yet', () => {
    const texts = lagTexts(entry({}), translate, 'en');

    expect(texts.title).toBe('0.90\u00a0s · PREPARATION_MACHINE_LAG_LEARNING');
    expect(texts.origin).toBe('PREPARATION_MACHINE_LAG_NO_SHOT');
  });

  it('adds the hint to an unstable lag', () => {
    expect(
      lagTexts(entry({ misses: [1, -1, 1, -1] }), translate, 'en').hint,
    ).toBe('PREPARATION_MACHINE_LAG_UNSTABLE_HINT');
  });

  it('has no origin and no chart for a value the user set without shots', () => {
    const texts = lagTexts(
      entry({ key: 'single', mode: 'brew', learned: false }),
      translate,
      'en',
    );
    expect(texts.label).toBe('PREPARATION_MACHINE_STOP_WEIGHT');
    expect(texts.title).toContain('PREPARATION_MACHINE_LAG_FIXED');
    expect(texts.origin).toBe('');
    expect(texts.alt).toBe('');
  });
});

describe('stopTexts', () => {
  function stop(
    fields: Partial<StopEntry>,
    lag: Partial<LagEntry> = {},
  ): StopEntry {
    return {
      mode: 'barista',
      program: 'P1',
      weightParam: 'stopAtWeightP1',
      weight: 36,
      lag: entry({ misses: [0.1, 0, -0.1, 0.2, 0], ...lag }),
      ...fields,
    };
  }

  it('gives a program its weight and lag, and below how the lag is doing', () => {
    const texts = stopTexts(stop({ weight: 36.46 }), translate, 'de');
    expect(texts.name).toBe('P1');
    expect(texts.label).toBe('PREPARATION_MACHINE_PROGRAM_P1');
    expect(texts.value).toEqual([
      { number: '36,5', unit: 'g' },
      ' · ',
      { number: '0,90', unit: 's' },
    ]);
    expect(texts.hint).toBe(
      'PREPARATION_MACHINE_LAG_SETTLED · PREPARATION_MACHINE_LAG_FROM_OTHER {"count":5}',
    );
  });

  it('says for a screen reader which mode a program is of', () => {
    const spoken = (fields: Partial<StopEntry>) =>
      stopTexts(stop(fields), translate, 'en').said;

    expect(spoken({})).toBe(
      'MACHINE_STOP.BARISTA_ROW_SCREEN_READER {"programName":"P1","stopGrams":"36","lagSeconds":"0.90","valueOrigin":"PREPARATION_MACHINE_LAG_SETTLED, PREPARATION_MACHINE_LAG_FROM_OTHER {\\"count\\":5}"}',
    );
    expect(spoken({ mode: 'brew' })).toMatch(
      /^MACHINE_STOP\.BREW_ROW_SCREEN_READER /,
    );
    expect(spoken({ mode: 'brew', weight: 0 })).toMatch(
      /^MACHINE_STOP\.BREW_ROW_OFF_SCREEN_READER /,
    );
  });

  it('says that a learned lag has not learned anything yet', () => {
    expect(stopTexts(stop({}, { misses: [] }), translate, 'en').hint).toBe(
      'MACHINE_STOP.BARISTA_NOT_YET',
    );
  });

  it('says of the values of a brew when they apply, and nothing about learning', () => {
    const brew = stop({ mode: 'brew', program: 'single' }, { learned: false });
    const texts = stopTexts(brew, translate, 'en', { start: 'bean' });
    expect(texts.name).toBe('MACHINE_STOP.TITLE');
    expect(texts.hint).toBe('MACHINE_STOP.ROW_FALLBACK');
    expect(stopTexts(brew, translate, 'en', { start: 'fixed' }).hint).toBe(
      'MACHINE_STOP.ROW_FIXED',
    );
  });

  it('says when the programmed volume ends the shot before its weight', () => {
    // Apart from the value, so the row can set it off as a warning.
    expect(
      stopTexts(stop({ weight: 40 }), translate, 'en', { volume: 38 }).warn,
    ).toBe('PREPARATION_MACHINE_STOP_VOLUME_SMALL_SHORT');
    expect(
      stopTexts(stop({ weight: 40 }), translate, 'en', { volume: 45 }).warn,
    ).toBe('');
    // Heard in one sentence of its own, with all that the row says.
    for (const mode of ['brew', 'barista'] as const) {
      expect(
        stopTexts(stop({ weight: 40, mode }), translate, 'en', { volume: 38 })
          .said,
      ).toMatch(
        new RegExp(
          `^MACHINE_STOP\\.${mode.toUpperCase()}_ROW_SMALL_VOLUME_SCREEN_READER .*"stopGrams":"40".*"valueOrigin"`,
        ),
      );
    }
  });

  it('says only "off" for a program that does not stop, and what its shot does then', () => {
    const off = (program: StopEntry['program'], volume?: number) =>
      stopTexts(stop({ weight: 0, program }), translate, 'en', { volume });
    expect(off('P1').value).toBe('PREPARATION_MACHINE_STOP_OFF');
    expect(off('P1').hint).toBe('MACHINE_STOP.RUNS_THROUGH');
    expect(off('P1', 60).hint).toBe(
      'MACHINE_STOP.RUNS_THROUGH_TO_VOLUME {"volumeMillilitres":60}',
    );
    expect(off('P1', 60).warn).toBe('');
    expect(off('M').hint).toBe('MACHINE_STOP.RUNS_UNTIL_STOPPED');
  });

  it('writes the numbers for an app language with a region, as Traditional Chinese', () => {
    expect(stopTexts(stop({ weight: 38.5 }), translate, 'zh_TW').value).toEqual(
      [{ number: '38.5', unit: 'g' }, ' · ', { number: '0.90', unit: 's' }],
    );
  });
});
