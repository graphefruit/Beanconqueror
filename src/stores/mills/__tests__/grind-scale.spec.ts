import { IGrindScale } from '../../../interfaces/mill/iMill';
import {
  clampGrind,
  formatGrind,
  grindAt,
  grindExample,
  grindIndex,
  grindRangeEnds,
  grindScaleOf,
  grindSteps,
  hearGrind,
  parseGrind,
  sameGrind,
  shownGrind,
  TEXT_SCALE,
  writtenGrind,
} from '../grind-scale';

const CLICKS: IGrindScale = { kind: 'clicks', step: 1, min: 0, max: 40 };
const NICHE: IGrindScale = { kind: 'number', step: 0.5, min: 0, max: 50 };
const J_MAX: IGrindScale = { kind: 'turns', turns: 3, numbers: 9, ticks: 10 };
const MOTTO: IGrindScale = { kind: 'micron', step: 10, min: 0, max: 1000 };

/** What brews of old versions, the Excel import and devices carry. */
const STORED = [
  24,
  null,
  undefined,
  '',
  '  ',
  '24 fein',
  '23-24',
  '2,5',
  '2.4.7',
  '12 @ 900',
  { grind: 24 },
  ['24'],
  true,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  -3,
  '1e3',
];

describe('grindScaleOf', () => {
  it('reads free text for a grinder without a scale or with a damaged one', () => {
    for (const grindScale of [
      undefined,
      null,
      'clicks',
      42,
      {},
      { kind: 'gears' },
    ]) {
      expect(grindScaleOf({ grind_scale: grindScale })).toEqual(TEXT_SCALE);
    }
    expect(grindScaleOf(undefined)).toEqual(TEXT_SCALE);
    expect(grindScaleOf(null)).toEqual(TEXT_SCALE);
  });

  it('fills in what a stored scale lacks or has damaged', () => {
    expect(
      grindScaleOf({ grind_scale: { kind: 'clicks', max: 40.4 } }),
    ).toEqual({ kind: 'clicks', step: 1, min: 0, max: 40, rc: false });
    expect(
      grindScaleOf({
        grind_scale: { kind: 'number', step: -1, min: 'x', max: -5 },
      }),
    ).toEqual({ kind: 'number', step: 1, min: 0, max: 0 });
    expect(grindScaleOf({ grind_scale: { kind: 'turns', turns: 0 } })).toEqual({
      kind: 'turns',
      turns: 3,
      numbers: 10,
      ticks: 10,
    });
    expect(
      grindScaleOf({ grind_scale: { kind: 'micron', min: 0, max: 1000 } }),
    ).toEqual({ kind: 'micron', step: 1, min: 0, max: 1000 });
  });
});

describe('parseGrind', () => {
  it('never throws, whatever a brew carries, in any scale', () => {
    for (const scale of [TEXT_SCALE, CLICKS, NICHE, J_MAX, MOTTO]) {
      for (const raw of STORED) {
        expect(() => parseGrind(raw, scale)).not.toThrow();
      }
    }
  });

  it('reads nothing as a setting of free text', () => {
    for (const raw of STORED) {
      expect(parseGrind(raw, TEXT_SCALE)).toBeUndefined();
    }
  });

  it('reads whole clicks within the scale, with or without the unit', () => {
    expect(parseGrind('24', CLICKS)).toBe(24);
    expect(parseGrind(' 24 ', CLICKS)).toBe(24);
    expect(parseGrind('24 Klicks', CLICKS)).toBe(24);
    expect(parseGrind('24 clicks', CLICKS)).toBe(24);
    expect(parseGrind(24, CLICKS)).toBe(24);
    expect(parseGrind('0', CLICKS)).toBe(0);
    expect(parseGrind('40', CLICKS)).toBe(40);
  });

  it('does not fit what is ambiguous, outside the scale or not a setting', () => {
    for (const raw of [
      '24 fein',
      '23-24',
      '2,5',
      '2.4.7',
      '12 @ 900',
      '41',
      '1e3',
      -3,
      null,
      undefined,
      '',
      '  ',
      true,
      Number.NaN,
    ]) {
      expect(parseGrind(raw, CLICKS)).withContext(String(raw)).toBeUndefined();
    }
  });

  it('reads decimals with a point or a comma on the steps of the scale', () => {
    expect(parseGrind('12,5', NICHE)).toBe(12.5);
    expect(parseGrind('12.5', NICHE)).toBe(12.5);
    expect(parseGrind('2,5', NICHE)).toBe(2.5);
    expect(parseGrind(12, NICHE)).toBe(12);
    expect(parseGrind('12.25', NICHE)).toBeUndefined();
    expect(parseGrind('50.5', NICHE)).toBeUndefined();
  });

  it('reads turns as the ticks from 0.0.0, also without the tick', () => {
    expect(parseGrind('2.4.7', J_MAX)).toBe((2 * 9 + 4) * 10 + 7);
    expect(parseGrind('2,4,7', J_MAX)).toBe(227);
    expect(parseGrind('2,5', J_MAX)).toBe((2 * 9 + 5) * 10);
    expect(parseGrind('0.0.0', J_MAX)).toBe(0);
    expect(parseGrind('3.0.0', J_MAX)).toBeUndefined();
    expect(parseGrind('1.9.0', J_MAX)).toBeUndefined();
    expect(parseGrind('1.2.10', J_MAX)).toBeUndefined();
    expect(parseGrind('24', J_MAX)).toBeUndefined();
    expect(parseGrind(24, J_MAX)).toBeUndefined();
  });

  it('reads micrometres with or without the unit on the steps', () => {
    expect(parseGrind('420', MOTTO)).toBe(420);
    expect(parseGrind('420 µm', MOTTO)).toBe(420);
    expect(parseGrind('420um', MOTTO)).toBe(420);
    expect(parseGrind('425', MOTTO)).toBeUndefined();
  });

  it('reads a damaged stored scale as the scale it stands for', () => {
    const scale = grindScaleOf({ grind_scale: { kind: 'turns' } });
    expect(parseGrind('2.9.9', scale)).toBe(299);
  });
});

describe('formatGrind', () => {
  it('writes a setting as it is stored at a brew', () => {
    expect(formatGrind(24, CLICKS)).toBe('24');
    expect(formatGrind(12.5, NICHE)).toBe('12.5');
    expect(formatGrind(12, NICHE)).toBe('12');
    expect(formatGrind(227, J_MAX)).toBe('2.4.7');
    expect(formatGrind(0, J_MAX)).toBe('0.0.0');
    expect(formatGrind(420, MOTTO)).toBe('420');
  });

  it('shows decimals with the decimal sign of the language, without grouping', () => {
    expect(formatGrind(12.5, NICHE, 'de')).toBe('12,5');
    expect(formatGrind(0.1 + 0.2, { ...NICHE, step: 0.1 }, 'de')).toBe('0,3');
    expect(formatGrind(1200, { ...MOTTO, max: 2000 }, 'de')).toBe('1200');
    expect(formatGrind(227, J_MAX, 'de')).toBe('2.4.7');
  });

  it('reads back what it wrote', () => {
    for (const [value, scale] of [
      [24, CLICKS],
      [12.5, NICHE],
      [227, J_MAX],
      [420, MOTTO],
    ] as const) {
      expect(parseGrind(formatGrind(value, scale), scale)).toBe(value);
    }
  });
});

describe('shownGrind', () => {
  it('shows a stored setting in the form of the language', () => {
    expect(shownGrind('2.6', { ...NICHE, step: 0.1 }, 'de')).toBe('2,6');
    expect(shownGrind(2.8, { ...NICHE, step: 0.1 }, 'de')).toBe('2,8');
    expect(shownGrind('2.4.7', J_MAX, 'de')).toBe('2.4.7');
  });

  it('keeps an old text as it is and shows nothing for none', () => {
    expect(shownGrind(' fine ', NICHE, 'de')).toBe('fine');
    expect(shownGrind('2.6', TEXT_SCALE, 'de')).toBe('2.6');
    expect(shownGrind(null, NICHE, 'de')).toBe('');
    expect(shownGrind(undefined, NICHE, 'de')).toBe('');
  });
});

describe('writtenGrind', () => {
  it('reads the number and the unit behind it without a scale', () => {
    for (const [text, number, unit] of [
      ['22', '22', ''],
      [' 14,5 ', '14,5', ''],
      ['14.25', '14.25', ''],
      ['2.4.7', '2.4.7', ''],
      ['20 Klicks', '20', ' Klicks'],
      ['1 click', '1', ' click'],
      ['20clicks', '20', 'clicks'],
      ['350 µm', '350', ' µm'],
      ['350um', '350', 'um'],
    ]) {
      expect(writtenGrind(text)).withContext(text).toEqual({ number, unit });
    }
  });

  it('reads no number in words, however many there are in them', () => {
    for (const text of [
      '',
      '  ',
      'fine',
      'Klicks',
      'etwas unter 4',
      '24 fein',
      '23-24',
      '12 @ 900',
      '1.2.3.4',
      '1e3',
      '-3',
      '14,',
    ]) {
      expect(writtenGrind(text)).withContext(text).toBeUndefined();
    }
  });
});

describe('sameGrind', () => {
  it('compares two settings on the scale, however they are written', () => {
    expect(sameGrind('24', '24 Klicks', CLICKS)).toBeTrue();
    expect(sameGrind('12,5', '12.5', NICHE)).toBeTrue();
    expect(sameGrind('2.4', '2.4.0', J_MAX)).toBeTrue();
    expect(sameGrind('420', '420 µm', MOTTO)).toBeTrue();
    expect(sameGrind('24', '25', CLICKS)).toBeFalse();
    expect(sameGrind('2.4.7', '2.4.8', J_MAX)).toBeFalse();
  });

  it('compares what fits no scale by the number, else word by word', () => {
    expect(sameGrind('14,5', '14.5')).toBeTrue();
    expect(sameGrind('14,0', '14')).toBeTrue();
    expect(sameGrind('24 Klicks', '24')).toBeTrue();
    expect(sameGrind('2,4,7', '2.4.7')).toBeTrue();
    expect(sameGrind(' fine ', 'fine')).toBeTrue();
    expect(sameGrind('14,5', '14')).toBeFalse();
    expect(sameGrind('2.4', '2.4.0')).toBeFalse();
    expect(sameGrind('fine', 'coarse')).toBeFalse();
    expect(sameGrind('12.25', '12,25', NICHE)).toBeTrue();
  });

  it('gives the same answer the other way round', () => {
    for (const [one, other, scale] of [
      ['24 µm', '24', CLICKS],
      ['24', 'fine', CLICKS],
      ['2.4', '2.4.0', J_MAX],
      ['14,5', '14.5', TEXT_SCALE],
    ] as const) {
      expect(sameGrind(one, other, scale)).toBe(sameGrind(other, one, scale));
    }
  });
});

describe('grindRangeEnds', () => {
  it('gives both ends of a range as shown', () => {
    expect(grindRangeEnds(14, 22, CLICKS)).toEqual(['14', '22']);
    expect(grindRangeEnds(12, 12.5, NICHE, 'de')).toEqual(['12', '12,5']);
    expect(grindRangeEnds(227, 230, J_MAX)).toEqual(['2.4.7', '2.5.0']);
  });

  it('gives one end when both show the same setting', () => {
    expect(grindRangeEnds(14, 14, CLICKS)).toEqual(['14']);
    // Shown with the digits of the step, two settings can read alike.
    expect(grindRangeEnds(12.01, 12.02, NICHE)).toEqual(['12']);
    expect(grindRangeEnds(227, 227, J_MAX)).toEqual(['2.4.7']);
  });
});

describe('clampGrind', () => {
  it('stays within the scale', () => {
    expect(clampGrind(-1, CLICKS)).toBe(0);
    expect(clampGrind(50, CLICKS)).toBe(40);
    expect(clampGrind(270, J_MAX)).toBe(269);
  });

  it('moves a value to the nearest step', () => {
    expect(clampGrind(12.3, NICHE)).toBe(12.5);
    expect(clampGrind(12.2, NICHE)).toBe(12);
    expect(clampGrind(0.1 + 0.2, { ...NICHE, step: 0.1 })).toBe(0.3);
    expect(clampGrind(-4, NICHE)).toBe(0);
  });
});

describe('hearGrind', () => {
  it('says the setting with its unit', () => {
    expect(hearGrind(24, CLICKS)).toEqual({
      key: 'MILL_GRIND_SAY_CLICKS',
      params: { value: 24 },
    });
    expect(hearGrind(227, J_MAX)).toEqual({
      key: 'MILL_GRIND_SAY_TURNS',
      params: { turn: 2, number: 4, tick: 7 },
    });
    expect(hearGrind(12.5, NICHE, 'de')).toEqual({
      key: 'MILL_GRIND_SAY_NUMBER',
      params: { value: '12,5' },
    });
    expect(hearGrind(420, MOTTO)).toEqual({
      key: 'MILL_GRIND_SAY_MICRON',
      params: { value: '420' },
    });
  });
});

describe('grindExample', () => {
  it('explains a setting in the way of its scale', () => {
    expect(grindExample(227, J_MAX)).toEqual({
      key: 'MILL_SCALE_EXAMPLE_TURNS_OTHER',
      params: { value: '2.4.7', turn: 2, number: 4, tick: 7 },
    });
    expect(grindExample(139, J_MAX)).toEqual({
      key: 'MILL_SCALE_EXAMPLE_TURNS_ONE',
      params: { value: '1.4.9', turn: 1, number: 4, tick: 9 },
    });
    expect(grindExample(24, CLICKS)).toEqual({
      key: 'MILL_SCALE_EXAMPLE_CLICKS',
      params: { value: '24' },
    });
    expect(grindExample(24, { ...CLICKS, rc: true })).toEqual({
      key: 'MILL_SCALE_EXAMPLE_RED_CLIX',
      params: { value: '24' },
    });
    expect(grindExample(420, MOTTO)).toEqual({
      key: 'MILL_SCALE_EXAMPLE_MICRON',
      params: { value: '420' },
    });
    expect(grindExample(12.5, NICHE, 'de')).toEqual({
      key: 'MILL_SCALE_EXAMPLE_NUMBER',
      params: { value: '12,5' },
    });
  });

  it('has no example for free text', () => {
    expect(grindExample(0, TEXT_SCALE)).toBeUndefined();
  });
});

describe('the steps of a scale, for the grind dial', () => {
  const niche: IGrindScale = { kind: 'number', min: 0, max: 50, step: 0.5 };
  const jmax: IGrindScale = { kind: 'turns', turns: 5, numbers: 9, ticks: 10 };

  it('counts the settings from the finest to the coarsest', () => {
    expect(grindSteps(niche)).toBe(100);
    expect(grindSteps({ kind: 'clicks', min: 0, max: 40 })).toBe(40);
    expect(grindSteps(jmax)).toBe(449);
    expect(grindSteps({ kind: 'text' })).toBe(0);
  });

  it('turns a setting into its step and back', () => {
    expect(grindIndex(12.5, niche)).toBe(25);
    expect(grindAt(25, niche)).toBe(12.5);
    expect(grindIndex(97, jmax)).toBe(97);
    expect(grindAt(-3, niche)).toBe(0);
    expect(grindAt(500, niche)).toBe(50);
  });
});
