import de from '../../../../assets/i18n/de.json';
import en from '../../../../assets/i18n/en.json';
import { beanRemaining } from '../../../../stores/beans/bean-card-rules';
import { BeanCardKey } from '../../../../stores/beans/bean-field-rows-rules';
import { fileTranslator } from '../../../../test-utils/translator';
import {
  BeanCardCell,
  beanCardView,
  BeanCardViewInput,
  beanRestLine,
} from '../bean-card-texts';

/** The space between a number and its unit. */
const _ = '\u00a0';
const t = fileTranslator(de);

function rest(
  weight: number,
  used: number,
  changes: Partial<Parameters<typeof beanRestLine>[0]> = {},
) {
  return beanRestLine({
    weight,
    remaining: beanRemaining({ weight }, { grams: used }),
    compact: false,
    language: 'de',
    t,
    ...changes,
  });
}

describe('beanRestLine', () => {
  it('shows four segments and the rest of the weight, the rest in bold, said after "Rest"', () => {
    expect(rest(250, 37)).toEqual({
      fills: [1, 1, 1, 0.41],
      low: false,
      portions: false,
      dot: false,
      strong: `213${_}g`,
      quiet: `von 250${_}g`,
      spoken: 'Rest 213 von 250 Gramm',
    });
  });

  it('turns red from a quarter left and shows any rest', () => {
    const line = rest(1000, 999.5);
    expect(line.fills).toEqual([0.1, 0, 0, 0]);
    expect(line.low).toBeTrue();
    expect(line.strong).toBe(`0,5${_}g`);
  });

  it('calls an empty bag empty, with the size of the bag but in compact', () => {
    expect(rest(250, 250)).toEqual(
      jasmine.objectContaining({
        fills: [0, 0, 0, 0],
        low: true,
        strong: 'leer',
        quiet: `Beutel 250${_}g`,
        dot: true,
        spoken: 'Rest leer, Beutel 250 Gramm',
      }),
    );
    expect(rest(250, 300, { compact: true })).toEqual(
      jasmine.objectContaining({
        strong: 'leer',
        quiet: '',
        dot: false,
        spoken: 'Rest leer',
      }),
    );
  });

  it('says a weight was not recorded', () => {
    expect(rest(0, 0)).toEqual({
      low: false,
      portions: false,
      dot: false,
      strong: '',
      quiet: 'Gewicht nicht erfasst',
      spoken: 'Gewicht nicht erfasst',
    });
  });

  it('counts the portions of a frozen bag with the grams left of them', () => {
    expect(rest(0, 0, { portions: { count: 3, grams: 180 } })).toEqual({
      low: false,
      portions: true,
      dot: true,
      strong: '3 Portionen',
      quiet: `180${_}g`,
      spoken: '3 Portionen, 180 Gramm',
    });
  });

  it('calls a bean frozen on its own empty, or without a weight, like any bag', () => {
    expect(rest(250, 250, { portions: { count: 1, grams: 0 } })).toEqual(
      jasmine.objectContaining({
        portions: false,
        strong: 'leer',
        quiet: `Beutel 250${_}g`,
        dot: true,
        spoken: 'Rest leer, Beutel 250 Gramm',
      }),
    );
    expect(rest(0, 0, { portions: { count: 1, grams: 0 } })).toEqual(
      jasmine.objectContaining({
        strong: '',
        quiet: 'Gewicht nicht erfasst',
      }),
    );
    // A bag of several stays counted, even when empty.
    expect(rest(0, 0, { portions: { count: 2, grams: 0 } }).strong).toBe(
      '2 Portionen',
    );
  });

  it('shows the segments of one frozen portion, none for a bag of several', () => {
    // 232 g left of a portion of 250 g: three full, the fourth 71 %.
    expect(rest(250, 18, { portions: { count: 1, grams: 232 } })).toEqual({
      fills: [1, 1, 1, 0.71],
      low: false,
      portions: true,
      dot: true,
      strong: '1 Portion',
      quiet: `232${_}g`,
      spoken: '1 Portion, 232 Gramm',
    });
    expect(rest(50, 45, { portions: { count: 1, grams: 5 } }).low).toBeTrue();
    expect(
      rest(250, 0, { portions: { count: 3, grams: 750 } }).fills,
    ).toBeUndefined();
    expect(
      rest(0, 0, { portions: { count: 1, grams: 0 } }).fills,
    ).toBeUndefined();
  });

  it('leads a frozen bean with a snowflake and shows only what is left of it', () => {
    expect(rest(250, 50, { frozen: true })).toEqual({
      low: false,
      portions: false,
      dot: false,
      strong: `200${_}g`,
      quiet: '',
      spoken: 'Rest 200 Gramm',
      frozen: true,
    });
    expect(rest(250, 250, { frozen: true, compact: true })).toEqual(
      jasmine.objectContaining({
        fills: undefined,
        strong: 'leer',
        quiet: `Beutel 250${_}g`,
        frozen: true,
      }),
    );
    expect(rest(0, 0, { frozen: true })).toEqual(
      jasmine.objectContaining({
        quiet: 'Gewicht nicht erfasst',
        frozen: true,
      }),
    );
    expect(
      rest(0, 0, { frozen: true, portions: { count: 3, grams: 180 } }),
    ).toEqual(
      jasmine.objectContaining({ strong: '3 Portionen', frozen: true }),
    );
    expect(rest(250, 50).frozen).toBeUndefined();
  });

  it('says in the details how many brews the rest is enough for, shown at the end and said after it', () => {
    expect(rest(250, 37, { brewsLeft: 11 })).toEqual(
      jasmine.objectContaining({
        strong: `213${_}g`,
        side: 'reicht für 11 Brühungen',
        spoken: 'Rest 213 von 250 Gramm, reicht für 11 Brühungen',
      }),
    );
    expect(rest(250, 240, { brewsLeft: 1 }).side).toBe('reicht für 1 Brühung');
    expect(rest(250, 245, { brewsLeft: 0 }).side).toBe(
      'reicht für keine ganze Brühung',
    );
    // An empty bag and a frozen one say nothing of it.
    expect(rest(250, 250, { brewsLeft: 0 }).side).toBeUndefined();
    expect(
      rest(0, 0, { portions: { count: 2, grams: 90 }, brewsLeft: 4 }).side,
    ).toBeUndefined();
    expect(rest(250, 37).side).toBeUndefined();
  });

  it('keeps the whole text where the translation does not start with the rest', () => {
    const line = beanRestLine({
      weight: 250,
      remaining: beanRemaining({ weight: 250 }, { grams: 50 }),
      compact: false,
      language: 'en',
      t: (key, params) => {
        const { rest: left, weight } = (params ?? {}) as Record<string, string>;
        return key === 'VALUE_REST'
          ? `of ${weight} g: ${left} g`
          : fileTranslator(en)(key, params);
      },
    });
    expect(line.strong).toBe('of 250 g: 200 g');
    expect(line.quiet).toBe('');
    expect(line.spoken).toBe('Remaining 200 of 250 grams');
  });
});

describe('beanCardView', () => {
  const VALUES: Partial<Record<BeanCardKey, string>> = {
    roaster: 'The Barn',
    weight: `213${_}g von 250${_}g`,
    rating: '★ 4,5',
    roastingDate: `26${_}Tage`,
    roast: 'City roast',
    bean_roasting_type: 'Filter',
    beanMix: 'Single Origin',
    cost: `18,90${_}€`,
    aromatics: 'Schwarze Johannisbeere',
  };
  function cell(
    key: BeanCardKey,
    values: Partial<Record<BeanCardKey, string>>,
  ): BeanCardCell {
    const shown = values[key] ?? '';
    return {
      key,
      label: key,
      shown,
      spoken: shown,
      wide: key === 'aromatics',
    };
  }
  const FACTS: BeanCardCell[] = [
    { key: 'roastDate', label: 'Röstdatum', shown: '18. Nov.', spoken: '' },
    { key: 'brews', label: 'Brühungen', shown: '4', spoken: '4' },
  ];
  function view(
    changes: Partial<BeanCardViewInput>,
    values: Partial<Record<BeanCardKey, string>> = VALUES,
  ) {
    return beanCardView({
      level: 'standard',
      expanded: false,
      keys: {
        short: [
          'roaster',
          'weight',
          'rating',
          'roastingDate',
          'roast',
          'bean_roasting_type',
        ],
        more: ['beanMix', 'cost', 'aromatics'],
      },
      value: (key) => cell(key, values),
      facts: FACTS,
      note: '',
      origin: () => ({ key: 'origin', label: '', shown: '', spoken: '' }),
      t,
      ...changes,
    });
  }
  const keysOf = (cells: readonly { key: string }[]) =>
    cells.map((one) => one.key);

  it('puts roaster and roast type below the name, the rating in the head, the rest below it and age and category in cells', () => {
    const shown = view({});
    expect([...shown.inLine]).toEqual(['roaster', 'roast']);
    expect(shown.rating?.shown).toBe('★ 4,5');
    expect(shown.rest).toBeTrue();
    expect(shown.ageInLine).toBeFalse();
    expect(keysOf(shown.cells)).toEqual(['roastingDate', 'bean_roasting_type']);
    expect(shown.more).toEqual([]);
  });

  it('marks a value the bean lacks with "–" at its place, said not recorded', () => {
    const shown = view({}, { bean_roasting_type: 'Filter' });
    expect(shown.rating).toBeUndefined();
    expect(shown.cells[0]).toEqual(
      jasmine.objectContaining({
        key: 'roastingDate',
        shown: '–',
        spoken: 'nicht erfasst',
      }),
    );
  });

  it('opens with the further values first, brews and the long texts last, without the roast date and the note', () => {
    const shown = view({ expanded: true, note: 'Saftig.' });
    expect(keysOf(shown.more)).toEqual([
      'beanMix',
      'cost',
      'brews',
      'aromatics',
    ]);
  });

  it('shows the age below the name in compact, and the roast date when open', () => {
    const shown = view({
      level: 'compact',
      expanded: true,
      keys: {
        short: ['weight', 'roastingDate'],
        more: ['roaster', 'rating', 'roast', 'bean_roasting_type', 'beanMix'],
      },
    });
    expect(shown.ageInLine).toBeTrue();
    expect([...shown.inLine]).toEqual([]);
    expect(shown.cells).toEqual([]);
    expect(shown.rating?.shown).toBe('★ 4,5');
    expect(keysOf(shown.more)).toEqual([
      'roaster',
      'roast',
      'bean_roasting_type',
      'beanMix',
      'roastDate',
      'brews',
    ]);
  });

  it('joins the whole origin as one cell "Herkunft" after the short values in detailed and when open', () => {
    const values = {
      ...VALUES,
      country: 'Kenia',
      region: 'Kiambu',
      processing: 'Gewaschen',
    };
    // The whole origin, whichever of its values the view names.
    const origin = (): BeanCardCell => ({
      key: 'origin',
      label: 'Herkunft',
      shown: 'Kenia · Kiambu · SL28 · Gewaschen',
      spoken: 'Kenia, Kiambu, SL28, Gewaschen',
      wide: true,
    });
    const detailed = view(
      {
        level: 'detailed',
        origin,
        keys: {
          short: [
            'roaster',
            'country',
            'weight',
            'roastingDate',
            'cost',
            'region',
            'processing',
            'aromatics',
          ],
          more: [],
        },
      },
      values,
    );
    expect([...detailed.inLine]).toEqual(['roaster']);
    expect(keysOf(detailed.cells)).toEqual([
      'roastingDate',
      'cost',
      'origin',
      'aromatics',
    ]);
    expect(detailed.cells[2].shown).toBe('Kenia · Kiambu · SL28 · Gewaschen');

    const open = view(
      {
        expanded: true,
        origin,
        keys: {
          short: ['roaster', 'weight', 'roastingDate'],
          more: ['region', 'cost', 'variety'],
        },
      },
      values,
    );
    // Only the values recorded; long texts last.
    expect(keysOf(open.more)).toEqual(['cost', 'brews', 'origin']);
    expect(open.more[2].shown).toBe('Kenia · Kiambu · SL28 · Gewaschen');
  });

  it('gives the roast type a cell in detailed, leaves out values the bean lacks and clamps the note', () => {
    const shown = view(
      {
        level: 'detailed',
        note: 'Saftig.',
        keys: {
          short: [
            'roaster',
            'weight',
            'rating',
            'roastingDate',
            'roast',
            'cost',
          ],
          more: [],
        },
      },
      { ...VALUES, roastingDate: '' },
    );
    expect([...shown.inLine]).toEqual(['roaster']);
    expect(keysOf(shown.cells)).toEqual(['roast', 'cost', 'note']);
    expect(shown.cells[2]).toEqual(
      jasmine.objectContaining({ label: 'Notizen', clamp: true }),
    );
  });
});
