import de from '../../../../assets/i18n/de.json';
import en from '../../../../assets/i18n/en.json';
import { beanRemaining } from '../../../../stores/beans/bean-card-rules';
import {
  BEAN_CARD_KEYS,
  BeanCardKey,
} from '../../../../stores/beans/bean-field-rows-rules';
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
  it('shows the share and the rest of the weight, the rest as an amount, said after "Rest"', () => {
    expect(rest(250, 37)).toEqual({
      share: 0.852,
      low: false,
      strong: `213${_}g`,
      figure: { number: '213', unit: 'g' },
      quiet: `von 250${_}g`,
      spoken: 'Rest 213 von 250 Gramm',
    });
  });

  it('turns red from a quarter left, says so in words and shows any rest', () => {
    const line = rest(1000, 999.5);
    expect(line.share).toBe(0.025);
    expect(line.low).toBeTrue();
    expect(line.strong).toBe(`0,5${_}g`);
    expect(line.note).toBe('fast leer');
    expect(line.spoken).toBe('Rest 0,5 von 1.000 Gramm, fast leer');
    expect(rest(250, 187).note).toBeUndefined();
  });

  it('calls an empty bag empty', () => {
    expect(rest(250, 300)).toEqual(
      jasmine.objectContaining({
        share: 0,
        low: true,
        strong: `0${_}g`,
        quiet: `von 250${_}g`,
        note: 'leer',
        spoken: 'Rest 0 von 250 Gramm, leer',
      }),
    );
  });

  it('shows in compact only what is left, and of an empty bag only that it is empty', () => {
    const line = rest(250, 230, { compact: true });
    expect([line.strong, line.quiet, line.note]).toEqual([
      `20${_}g`,
      '',
      undefined,
    ]);
    expect(line.spoken).toBe('Rest 20 von 250 Gramm, fast leer');
    const empty = rest(250, 250, { compact: true });
    expect([empty.strong, empty.figure, empty.quiet, empty.note]).toEqual([
      'leer',
      undefined,
      '',
      undefined,
    ]);
  });

  it('says a weight was not recorded', () => {
    expect(rest(0, 0)).toEqual({
      low: false,
      strong: '',
      quiet: 'Gewicht nicht erfasst',
      spoken: 'Gewicht nicht erfasst',
    });
  });

  it('sums the portions of a bag with a piece of the bar for each', () => {
    const three = { portions: [60, 60, 60], frozen: true };
    expect(rest(60, 0, three)).toEqual({
      low: false,
      parts: [60, 60, 60],
      strong: `180${_}g`,
      figure: { number: '180', unit: 'g' },
      quiet: 'in 3 Portionen',
      spoken: '180 Gramm in 3 Portionen',
      frozen: true,
    });
    expect(rest(60, 0, { ...three, compact: true }).quiet).toBe('');
  });

  it('counts portions without a weight', () => {
    expect(rest(0, 0, { portions: [undefined, undefined] })).toEqual({
      low: false,
      strong: '2 Portionen',
      quiet: '',
      spoken: '2 Portionen',
    });
  });

  it('calls portions that are used up empty, unlike those without a weight', () => {
    expect(rest(60, 60, { portions: [0, 0] })).toEqual({
      share: 0,
      low: true,
      strong: `0${_}g`,
      figure: { number: '0', unit: 'g' },
      quiet: 'in 2 Portionen',
      note: 'leer',
      spoken: '0 Gramm in 2 Portionen, leer',
    });
    const compact = rest(60, 60, { portions: [0, 0], compact: true });
    expect([compact.strong, compact.quiet, compact.note]).toEqual([
      'leer',
      '',
      undefined,
    ]);
  });

  it('counts archived portions without what is left of them', () => {
    expect(rest(60, 0, { portions: [60, 60, 60], archived: true })).toEqual({
      low: false,
      strong: '3 Portionen',
      quiet: '',
      spoken: '3 Portionen',
    });
  });

  it('marks a frozen bean and keeps its bar', () => {
    expect(rest(250, 50, { frozen: true })).toEqual(
      jasmine.objectContaining({
        share: 0.8,
        strong: `200${_}g`,
        quiet: `von 250${_}g`,
        frozen: true,
      }),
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
    expect(rest(30, 18, { brewsLeft: 0 }).side).toBe(
      'reicht für keine ganze Brühung',
    );
    // "Almost empty" says it already.
    const low = rest(250, 245, { brewsLeft: 0 });
    expect([low.note, low.side]).toEqual(['fast leer', undefined]);
    expect(low.spoken).toBe('Rest 5 von 250 Gramm, fast leer');
    // An empty bag says nothing of it.
    expect(rest(250, 250, { brewsLeft: 0 }).side).toBeUndefined();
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
    country: 'Kenia',
    cost: `18,90${_}€`,
    aromatics: 'Schwarze Johannisbeere',
  };
  const FACTS: BeanCardCell[] = [
    { key: 'roastDate', label: 'Röstdatum', shown: '18. Nov.', spoken: '' },
    { key: 'brews', label: 'Brühungen', shown: '4', spoken: '4' },
  ];
  const SHORT: readonly BeanCardKey[] = [
    'roaster',
    'country',
    'weight',
    'rating',
    'roastingDate',
    'roast',
    'bean_roasting_type',
    'cost',
  ];
  function view(
    changes: Partial<BeanCardViewInput>,
    values: Partial<Record<BeanCardKey, string>> = VALUES,
  ) {
    return beanCardView({
      level: 'standard',
      expanded: false,
      keys: { short: SHORT, more: ['beanMix', 'aromatics'] },
      value: (key) => ({
        key,
        label: key,
        shown: values[key] ?? '',
        spoken: values[key] ?? '',
      }),
      facts: FACTS,
      ...changes,
    });
  }
  const keysOf = (cells: readonly { key: string }[]) =>
    cells.map((one) => one.key);

  it('puts roaster and roast category below the name, and what has no place of its own in the quiet line', () => {
    const shown = view({});
    expect([...shown.inLine]).toEqual(['roaster', 'bean_roasting_type']);
    expect(shown.rating?.shown).toBe('★ 4,5');
    expect(shown.rest).toBeTrue();
    expect(keysOf(shown.quiet)).toEqual(['country', 'roast', 'cost']);
    expect(shown.groups).toEqual([]);
    expect(shown.more).toEqual([]);
  });

  it('keeps the order of the user in the quiet line', () => {
    const keys = { short: ['cost', 'roast', 'country'] as const, more: [] };
    expect(keysOf(view({ keys }).quiet)).toEqual(['cost', 'roast', 'country']);
  });

  it('leaves out a value the bean lacks', () => {
    const shown = view({}, { cost: '3 €' });
    expect(shown.rating).toBeUndefined();
    expect(keysOf(shown.quiet)).toEqual(['cost']);
  });

  it('opens with the further values first, then the facts', () => {
    expect(keysOf(view({ expanded: true }).more)).toEqual([
      'beanMix',
      'aromatics',
      'roastDate',
      'brews',
    ]);
  });

  it('puts a rating that only the open card adds first among the values, so its head stays', () => {
    const keys = {
      short: ['weight', 'roastingDate'] as const,
      more: ['roaster', 'rating'] as const,
    };
    expect(view({ level: 'compact', keys }).rating).toBeUndefined();
    const open = view({ level: 'compact', keys, expanded: true });
    expect(open.rating).toBeUndefined();
    expect(keysOf(open.more)).toEqual([
      'rating',
      'roaster',
      'roastDate',
      'brews',
    ]);
  });

  it('sorts the values of the detailed view by subject and leaves out a subject without one', () => {
    const shown = view({
      level: 'detailed',
      keys: {
        short: [
          ...SHORT,
          'beanMix',
          'aromatics',
          'region',
          'purchasing_price',
          'buyDate',
        ],
        more: [],
      },
    });
    expect(shown.quiet).toEqual([]);
    expect(
      shown.groups.map((group) => [group.id, group.name, keysOf(group.cells)]),
    ).toEqual([
      ['roast', 'BEAN_DETAIL_GROUP_ROAST', ['roast', 'beanMix']],
      ['tasting', 'BEAN_CARD_GROUP_AROMAS', ['aromatics']],
      ['origin', 'BEAN_DETAIL_GROUP_ORIGIN', ['country']],
      ['purchase', 'BEAN_DETAIL_GROUP_PURCHASE', ['cost']],
    ]);
  });

  it('names a score without aromas a cupping', () => {
    const keys = { short: ['cupping_points'] as const, more: [] };
    const [group] = view(
      { level: 'detailed', keys },
      { cupping_points: '86' },
    ).groups;
    expect(group.name).toBe('POPOVER_BREWS_OPTION_CUPPING');
  });

  it('has a place for every value the card can show', () => {
    const every = Object.fromEntries(BEAN_CARD_KEYS.map((key) => [key, 'x']));
    const shown = view(
      { level: 'detailed', keys: { short: BEAN_CARD_KEYS, more: [] } },
      every,
    );
    expect(
      [
        ...shown.groups.flatMap((group) => keysOf(group.cells)),
        ...shown.inLine,
        'weight',
        'rating',
        'roastingDate',
      ].sort(),
    ).toEqual([...BEAN_CARD_KEYS].sort());
  });
});
