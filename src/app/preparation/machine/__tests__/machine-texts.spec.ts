import { AppText } from '../../../../interfaces/i18n/appText';
import { lagState } from '../../../../stores/preparations/lag-rules';
import {
  LagEntry,
  StopEntry,
} from '../../../../stores/preparations/machine-rules';
import { lagTexts, stopTexts, weightText } from '../machine-texts';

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
    expect(texts.title).toBe(
      'PREPARATION_MACHINE_LAG_TITLE {"seconds":"0,90\u00a0s","state":"PREPARATION_MACHINE_LAG_SETTLED"}',
    );
    expect(texts.origin).toBe('PREPARATION_MACHINE_LAG_FROM_OTHER {"count":6}');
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
      'PREPARATION_MACHINE_LAG_RESET {"seconds":"0,90\u00a0s"}',
    );
  });

  it('says one shot in the singular and counts at most ten', () => {
    expect(
      lagTexts(entry({ misses: [0.6] }), translate, 'en').origin,
    ).toContain('PREPARATION_MACHINE_LAG_FROM_ONE {"count":1}');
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
    expect(texts.title).toBe(
      'PREPARATION_MACHINE_LAG_TITLE {"seconds":"0,90\u00a0s","state":"PREPARATION_MACHINE_LAG_LEARNING"}',
    );
    expect(texts.origin).toBe(
      'PREPARATION_MACHINE_LAG_FROM_OTHER {"count":5} · PREPARATION_MACHINE_LAG_PROGRESS_OTHER {"within":2,"count":5}',
    );
    expect(lagTexts(entry({ misses: [0.8] }), translate, 'en').origin).toBe(
      'PREPARATION_MACHINE_LAG_FROM_ONE {"count":1} · PREPARATION_MACHINE_LAG_PROGRESS_ONE {"within":0,"count":1}',
    );
  });

  it('says below the title that a learned lag has no shot stopped by weight yet', () => {
    const texts = lagTexts(entry({}), translate, 'en');

    expect(texts.title).toBe(
      'PREPARATION_MACHINE_LAG_TITLE {"seconds":"0.90\u00a0s","state":"PREPARATION_MACHINE_LAG_LEARNING"}',
    );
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

  it('gives a program its weight, lag and how the lag is doing', () => {
    expect(stopTexts(stop({}), translate, 'de')).toEqual(
      jasmine.objectContaining({
        label: 'PREPARATION_MACHINE_PROGRAM_P1',
        value:
          '36,0\u00a0g · PREPARATION_MACHINE_LAG_SHORT {"seconds":"0,90\u00a0s"} · PREPARATION_MACHINE_LAG_SETTLED',
      }),
    );
  });

  it('leaves the state out for a lag the user sets', () => {
    expect(
      stopTexts(
        stop({ mode: 'brew', program: 'single' }, { learned: false }),
        translate,
        'en',
      ),
    ).toEqual(
      jasmine.objectContaining({
        label: 'PREPARATION_MACHINE_STOP_WEIGHT',
        value:
          '36.0\u00a0g · PREPARATION_MACHINE_LAG_SHORT {"seconds":"0.90\u00a0s"}',
      }),
    );
  });

  it('says when the programmed volume ends the shot before its weight', () => {
    // Apart from the value, so the row can set it off as a warning.
    expect(stopTexts(stop({ weight: 40 }), translate, 'en', 38)).toEqual(
      jasmine.objectContaining({
        value:
          '40.0\u00a0g · PREPARATION_MACHINE_LAG_SHORT {"seconds":"0.90\u00a0s"} · PREPARATION_MACHINE_LAG_SETTLED',
        warn: 'PREPARATION_MACHINE_STOP_VOLUME_SMALL_SHORT',
      }),
    );
    expect(stopTexts(stop({ weight: 40 }), translate, 'en', 45)).toEqual(
      jasmine.objectContaining({ warn: '' }),
    );
  });

  it('says only "off" for a program that does not stop', () => {
    expect(stopTexts(stop({ weight: 0 }), translate, 'en').value).toBe(
      'PREPARATION_MACHINE_STOP_OFF',
    );
  });

  it('writes grams to one decimal in the language', () => {
    expect(weightText(38, 'de')).toBe('38,0\u00a0g');
    expect(weightText(36.46, 'en')).toBe('36.5\u00a0g');
  });

  it('writes grams for an app language with a region, as Traditional Chinese', () => {
    expect(weightText(38, 'zh_TW')).toBe('38.0\u00a0g');
  });
});
