import { IGrindScale } from '../../../interfaces/mill/iMill';
import { grindScaleOf, TEXT_SCALE } from '../../mills/grind-scale';
import { changeMill, enterValue } from '../brew-draft-change-rules';
import { prefillIndex } from '../brew-prefill-index';
import {
  CountedGrind,
  grindHistory,
  isGrindInWords,
  lastGrinds,
  steppedGrind,
  steppedInBrew,
} from '../grind-step-rules';
import { GrindChoice } from '../prefill-rules';
import { draftWith } from './played-brew';

const NICHE: IGrindScale = { kind: 'number', step: 0.5, min: 0, max: 50 };
const COMANDANTE: IGrindScale = { kind: 'clicks', step: 1, min: 0, max: 40 };
const J_MAX: IGrindScale = { kind: 'turns', turns: 3, numbers: 10, ticks: 10 };
const MOTTO: IGrindScale = { kind: 'micron', step: 10, min: 200, max: 900 };

const FINER = -1;
const COARSER = 1;

describe('steppedGrind', () => {
  it('takes one step of the scale of the grinder, as a brew stores it', () => {
    for (const [name, scale, grind, finer, coarser] of [
      ['number', NICHE, '14.5', '14', '15'],
      ['number', NICHE, '15', '14.5', '15.5'],
      ['typed with a comma', NICHE, '14,5', '14', '15'],
      ['clicks', COMANDANTE, '24', '23', '25'],
      ['clicks with their unit', COMANDANTE, '24 Klicks', '23', '25'],
      ['turns', J_MAX, '2.4.7', '2.4.6', '2.4.8'],
      ['turns over a number', J_MAX, '1.9.9', '1.9.8', '2.0.0'],
      ['turns without a mark', J_MAX, '2.4', '2.3.9', '2.4.1'],
      ['micrometres', MOTTO, '640', '630', '650'],
      ['micrometres with their unit', MOTTO, '640 µm', '630', '650'],
    ] as const) {
      expect([
        steppedGrind(grind, scale, FINER),
        steppedGrind(grind, scale, COARSER),
      ])
        .withContext(name)
        .toEqual([finer, coarser]);
    }
  });

  it('ends with the scale', () => {
    expect(steppedGrind('0', COMANDANTE, FINER)).toBeUndefined();
    expect(steppedGrind('40', COMANDANTE, COARSER)).toBeUndefined();
    expect(steppedGrind('200', MOTTO, FINER)).toBeUndefined();
    expect(steppedGrind('0.0.0', J_MAX, FINER)).toBeUndefined();
    expect(steppedGrind('2.9.9', J_MAX, COARSER)).toBeUndefined();
  });

  it('goes to the next setting from a number between two of them or outside the scale', () => {
    expect(steppedGrind('14.3', NICHE, FINER)).toBe('14');
    expect(steppedGrind('14.3', NICHE, COARSER)).toBe('14.5');
    expect(steppedGrind('55', NICHE, FINER)).toBe('50');
    expect(steppedGrind('55', NICHE, COARSER)).toBeUndefined();
    expect(steppedGrind('150', MOTTO, COARSER)).toBe('200');
    expect(steppedGrind('150', MOTTO, FINER)).toBeUndefined();
  });

  it('goes by the last digit that was written where the grinder has no scale', () => {
    for (const [grind, finer, coarser] of [
      ['22', '21', '23'],
      ['14,5', '14', '15'],
      ['14.5', '14', '15'],
      ['2,4', '2,3', '2,5'],
      ['2.4', '2.3', '2.5'],
      ['2,9', '2,8', '3'],
      ['3.25', '3.24', '3.26'],
      ['20 Klicks', '19 Klicks', '21 Klicks'],
      ['20clicks', '19clicks', '21clicks'],
      ['350 µm', '349 µm', '351 µm'],
      [' 22 ', '21', '23'],
    ]) {
      expect([
        steppedGrind(grind, TEXT_SCALE, FINER),
        steppedGrind(grind, TEXT_SCALE, COARSER),
      ])
        .withContext(grind)
        .toEqual([finer, coarser]);
    }
    expect(steppedGrind('0', TEXT_SCALE, FINER)).toBeUndefined();
  });

  it('goes on in the steps it began with, and back to where it began', () => {
    const steps = (since: string, by: -1 | 1, count: number) => {
      const passed = [since];
      for (let i = 0; i < count; i++) {
        passed.push(steppedGrind(passed[i], TEXT_SCALE, by, since));
      }
      return passed;
    };

    expect(steps('14,5', COARSER, 3)).toEqual(['14,5', '15', '15,5', '16']);
    expect(steps('2,4', COARSER, 3)).toEqual(['2,4', '2,5', '2,6', '2,7']);
    expect(steps('3.2 clicks', FINER, 3)).toEqual([
      '3.2 clicks',
      '3.1 clicks',
      '3 clicks',
      '2.9 clicks',
    ]);
    expect(steppedGrind('15', TEXT_SCALE, FINER, '14,5')).toBe('14,5');
  });

  it('has no step for words and for turns that no scale explains', () => {
    for (const [grind, scale] of [
      ['', TEXT_SCALE],
      ['etwas unter 4', TEXT_SCALE],
      ['23-24', TEXT_SCALE],
      ['2.4.7', TEXT_SCALE],
      ['etwas unter 4', NICHE],
      ['2.4.7', NICHE],
      ['', COMANDANTE],
      ['24', J_MAX],
      ['2.12.0', J_MAX],
    ] as const) {
      for (const by of [FINER, COARSER] as const) {
        expect(steppedGrind(grind, scale, by))
          .withContext(`"${grind}" in ${scale.kind}`)
          .toBeUndefined();
      }
    }
  });
});

describe('isGrindInWords', () => {
  it('tells a sentence from a number that can lead', () => {
    for (const grind of ['etwas unter 4', '23-24', '12 @ 900', 'fine']) {
      expect(isGrindInWords(grind)).withContext(grind).toBeTrue();
    }
    for (const grind of [
      '',
      '  ',
      '22',
      '14,5',
      '2.4.7',
      '20 Klicks',
      '350 µm',
    ]) {
      expect(isGrindInWords(grind)).withContext(grind).toBeFalse();
    }
  });
});

const ESPRESSO: GrindChoice = {
  group: 'kenya',
  mill: 'niche',
  burr: '',
  preparation: 'espresso',
};

function brew(
  at: number,
  grind_size: string | number,
  fields: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    config: { uuid: `at ${at}`, unix_timestamp: at },
    bean: 'kenya',
    mill: 'niche',
    method_of_preparation: 'espresso',
    grind_size,
    ...fields,
  };
}

describe('lastGrinds', () => {
  const last = (
    grind: string,
    scale: IGrindScale,
    ...brews: Record<string, unknown>[]
  ) =>
    lastGrinds(prefillIndex(brews), ESPRESSO, { grind, scale }).map(
      ({ value }) => value,
    );
  const BREWS = [
    brew(1, '13'),
    brew(2, '16'),
    brew(3, '14'),
    brew(4, '14.5'),
    brew(5, '14.5'),
  ];

  it('names two others beside the one that is set, the newest first', () => {
    expect(last('14.5', NICHE, ...BREWS)).toEqual(['14', '16']);
    expect(last('16', NICHE, ...BREWS)).toEqual(['14.5', '14']);
    // One that was never used takes no place of theirs.
    expect(last('20', NICHE, ...BREWS)).toEqual(['14.5', '14']);
  });

  it('names three while none is set', () => {
    expect(last('', NICHE, ...BREWS)).toEqual(['14.5', '14', '16']);
    expect(last('  ', NICHE, ...BREWS)).toEqual(['14.5', '14', '16']);
    expect(last('', NICHE, brew(1, '13'))).toEqual(['13']);
    expect(last('', NICHE)).toEqual([]);
  });

  it('knows a setting again however it is written', () => {
    expect(last('14,5', NICHE, ...BREWS)).toEqual(['14', '16']);
    expect(last('14,5', TEXT_SCALE, ...BREWS)).toEqual(['14', '16']);
    expect(last('24', COMANDANTE, brew(1, '24 Klicks'))).toEqual([]);
    const written = [
      brew(1, '14,5'),
      brew(2, '14.5'),
      brew(3, '24 Klicks'),
      brew(4, '24'),
      brew(5, 13),
    ];
    expect(last('', TEXT_SCALE, ...written)).toEqual(['13', '24', '14.5']);
  });

  it('names two texts once that only the scale shows to be one setting', () => {
    const turned = [
      brew(1, '2.6.0'),
      brew(2, '2.5.0'),
      brew(3, '2.4'),
      brew(4, '2.4.0'),
    ];

    // The second takes no place of an older setting.
    expect(last('', J_MAX, ...turned)).toEqual(['2.4.0', '2.5.0', '2.6.0']);
    expect(last('2.4.0', J_MAX, ...turned)).toEqual(['2.5.0', '2.6.0']);
    expect(last('', TEXT_SCALE, ...turned)).toEqual(['2.4.0', '2.4', '2.5.0']);
  });

  it('names two settings apart that would be one number without the scale', () => {
    const TWELVE: IGrindScale = { ...J_MAX, numbers: 12 };

    // Number 1 of the second turn, and number 10.
    expect(last('', TWELVE, brew(1, '2.1'), brew(2, '2.10'))).toEqual([
      '2.10',
      '2.1',
    ]);
    expect(last('', NICHE, brew(1, '2.1'), brew(2, '2.10'))).toEqual(['2.10']);
  });

  it('are the same whatever order the brews are stored in', () => {
    // Numbers that look at random, but are the same in every run.
    let seed = 7;
    const next = (below: number) => {
      seed = (seed * 48_271) % 2_147_483_647;
      return seed % below;
    };

    for (let round = 0; round < 200; round++) {
      const made = Array.from({ length: 12 }, () => ({
        grind: String(12 + next(6)),
        at: 1 + next(8),
      }));
      const newestFirst = [...made]
        .sort((a, b) => b.at - a.at)
        .map(({ grind }) => grind);

      expect(
        last('', NICHE, ...made.map(({ grind, at }) => brew(at, grind))),
      ).toEqual([...new Set(newestFirst)].slice(0, 3));
    }
  });

  it('says which brew each comes from, the last that had it', () => {
    expect(
      lastGrinds(prefillIndex(BREWS), ESPRESSO, { grind: '14', scale: NICHE }),
    ).toEqual([
      { value: '14.5', brew: 'at 5', at: 5 },
      { value: '16', brew: 'at 2', at: 2 },
    ]);
  });

  it('asks for bean, grinder, burrs and preparation alike', () => {
    const index = prefillIndex([
      brew(1, '14'),
      brew(2, '38', { mill_burr: 'ssp' }),
    ]);
    const of = (choice: Partial<GrindChoice>) =>
      lastGrinds(
        index,
        { ...ESPRESSO, ...choice },
        { grind: '', scale: NICHE },
      );

    expect(of({ burr: 'ssp' }).map(({ value }) => value)).toEqual(['38']);
    expect(of({ burr: 'niche' }).map(({ value }) => value)).toEqual(['14']);
    expect(of({ burr: undefined }).map(({ value }) => value)).toEqual(['14']);
    for (const other of [
      { group: 'brazil' },
      { group: '' },
      { mill: 'c40' },
      { preparation: 'v60' },
    ]) {
      expect(of(other)).toEqual([]);
    }
  });
});

describe('grindHistory', () => {
  const history = (
    brews: readonly unknown[],
    choice: Partial<GrindChoice> = {},
    espresso = true,
  ) => grindHistory(prefillIndex(brews), { ...ESPRESSO, ...choice }, espresso);

  it('lists each brew with what came of its grind size, the newest first', () => {
    const rows = history([
      brew(1, '15', { brew_beverage_quantity: 40, brew_time: 24 }),
      brew(3, '14.5', {
        brew_beverage_quantity: 36.4,
        brew_beverage_quantity_type: 'GR',
        brew_time: 28,
        brew_time_milliseconds: 300,
        rating: 4.5,
        best_brew: true,
      }),
      brew(2, '14.5', { rating: -1 }),
    ]);

    const nothing = { unit: 'g', milliseconds: 0, rating: 0, best: false };
    expect(rows).toEqual([
      {
        brew: 'at 3',
        at: 3,
        grind: '14.5',
        amount: 36.4,
        unit: 'g',
        seconds: 28,
        milliseconds: 300,
        rating: 4.5,
        best: true,
      },
      { ...nothing, brew: 'at 2', at: 2, grind: '14.5', amount: 0, seconds: 0 },
      { ...nothing, brew: 'at 1', at: 1, grind: '15', amount: 40, seconds: 24 },
    ]);
  });

  it('gives the water of a filter brew, in its unit', () => {
    const filter = brew(1, '24', {
      brew_quantity: 250,
      brew_quantity_type: 'ML',
      brew_beverage_quantity: 220,
      brew_beverage_quantity_type: 'GR',
    });
    const cup = (espresso: boolean) =>
      history([filter], {}, espresso).map(({ amount, unit }) => [amount, unit]);

    expect(cup(false)).toEqual([[250, 'ml']]);
    expect(cup(true)).toEqual([[220, 'g']]);
  });

  it('holds the brews that the last grind sizes come from, and no others', () => {
    const brews = [
      brew(1, '14', { mill_burr: 'niche' }),
      brew(2, '15'),
      brew(3, ''),
      brew(4, '0'),
      brew(5, '16', { bean: 'brazil' }),
      brew(6, '17', { mill: 'c40' }),
      brew(7, '18', { mill_burr: 'ssp' }),
      brew(8, '19', { method_of_preparation: 'v60' }),
      brew(9, '20', { bean: '' }),
    ];

    for (const choice of [{}, { group: 'brazil' }, { burr: 'ssp' }]) {
      expect(history(brews, choice).map(({ grind }) => grind)).toEqual(
        lastGrinds(
          prefillIndex(brews),
          { ...ESPRESSO, ...choice },
          { grind: '', scale: NICHE },
        ).map(({ value }) => value),
      );
    }
    expect(history(brews).map(({ grind }) => grind)).toEqual(['15', '14']);
    expect(history(brews, { group: '' })).toEqual([]);
    expect(history(brews, { group: 'new' })).toEqual([]);
  });

  it('reads brews as older versions and imports have stored them', () => {
    const [row] = history([
      brew(1_560_000_000_000, 14, {
        brew_beverage_quantity: '36,2',
        brew_beverage_quantity_type: 'gr',
        brew_time: '27',
        rating: null,
      }),
    ]);

    expect(row).toEqual(
      jasmine.objectContaining({
        at: 1_560_000_000,
        grind: '14',
        amount: 36.2,
        unit: 'g',
        seconds: 27,
        rating: 0,
        best: false,
      }),
    );
  });
});

describe('the five kinds of grind size', () => {
  it('lead or read as words, step or stay, in the scale that a grinder has', () => {
    const kinds = [
      { grind: '14,5', mill: { grind_scale: NICHE } },
      { grind: '24', mill: { grind_scale: COMANDANTE } },
      { grind: '2.4.7', mill: { grind_scale: J_MAX } },
      { grind: '640', mill: { grind_scale: MOTTO } },
      { grind: 'etwas unter 4', mill: {} },
    ].map(({ grind, mill }) => [
      isGrindInWords(grind),
      steppedGrind(grind, grindScaleOf(mill), FINER),
      steppedGrind(grind, grindScaleOf(mill), COARSER),
    ]);

    expect(kinds).toEqual([
      [false, '14', '15'],
      [false, '23', '25'],
      [false, '2.4.6', '2.4.8'],
      [false, '630', '650'],
      [true, undefined, undefined],
    ]);
  });
});

describe('a step of the grind size of a brew', () => {
  const MILLS = {
    index: () =>
      prefillIndex([
        {
          bean: 'kenya',
          method_of_preparation: 'v60',
          mill: 'comandante',
          grind_size: '26',
          config: { uuid: 'a', unix_timestamp: 1 },
        },
      ]),
    openMill: (uuid: string) => ({
      config: { uuid, unix_timestamp: 1 },
      burrs: [],
    }),
  };
  const brew = (grind_size: string) =>
    draftWith({
      bean: 'kenya',
      method_of_preparation: 'v60',
      mill: 'niche',
      grind_size,
    });

  it('goes on in the steps it began with, until another value stands there', () => {
    const sources = { ...MILLS, scale: TEXT_SCALE };
    const steps: CountedGrind[] = [];
    let draft = brew('14,5');
    for (const by of [COARSER, COARSER, FINER, FINER] as const) {
      steps.push(steppedInBrew(draft, by, sources, steps.at(-1)));
      draft = brew(steps.at(-1).grind);
    }

    expect(steps.map(({ grind }) => grind)).toEqual([
      '15',
      '15,5',
      '15',
      '14,5',
    ]);
    // Of a typed 15 nobody knows a half.
    const before = { grind: '15,5', since: '14,5' };
    expect(steppedInBrew(brew('15'), COARSER, sources, before)).toEqual({
      grind: '16',
      since: '15',
    });
  });

  it('is none at the end of the scale and for a sentence', () => {
    const sources = { ...MILLS, scale: COMANDANTE };

    expect(steppedInBrew(brew('0'), FINER, sources)).toBeUndefined();
    expect(steppedInBrew(brew('unter 4'), FINER, sources)).toBeUndefined();
  });

  it('leads to the last one of the grinder where that of another still stands there', () => {
    const typed = enterValue(
      brew(''),
      'grind_size',
      { grind_size: '14.5' },
      'own',
    );
    const draft = changeMill(
      typed,
      { mill: 'comandante' },
      { ...MILLS, shows: () => true, fills: () => true },
    );
    expect(draft.values.grind_size).toBe('14.5');

    for (const by of [FINER, COARSER] as const) {
      expect(
        steppedInBrew(draft, by, { ...MILLS, scale: COMANDANTE })?.grind,
      ).toBe('26');
    }
    // Nothing was ever ground there with this bean and method.
    expect(
      steppedInBrew(draft, FINER, {
        ...MILLS,
        index: () => prefillIndex([]),
        scale: COMANDANTE,
      }),
    ).toBeUndefined();
  });
});
