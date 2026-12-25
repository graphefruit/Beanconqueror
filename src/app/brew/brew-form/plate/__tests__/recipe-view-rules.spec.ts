import type { BrewEntry } from '../../../../../stores/brews/brew-entry';
import type { BrewFieldKey } from '../../../../../stores/brews/brew-fields';
import type { FieldView } from '../../../../../stores/brews/field-view';
import {
  asksForAll,
  isStopFresh,
  recipeView,
  type RecipeFacts,
} from '../recipe-view-rules';

function view(
  key: BrewFieldKey,
  text: string,
  changes: Partial<FieldView> = {},
): [BrewFieldKey, FieldView] {
  const number = text === '' ? undefined : Number(text.replace(',', '.'));
  return [
    key,
    {
      key,
      label: `label of ${key}`,
      text,
      number,
      unit: 'g',
      unitSaid: 'grams',
      from: 'own',
      state: 'open',
      fresh: false,
      tools: [],
      ...changes,
    },
  ];
}

const WEIGHED = { tools: ['scale'] } as const;

const FIELDS = [
  view('grind_size', '14', { unit: undefined, unitSaid: undefined }),
  view('grind_weight', '18', WEIGHED),
  view('brew_temperature', '93', { unit: '°C', unitSaid: 'degrees' }),
  view('brew_beverage_quantity', ''),
  view('brew_time', '', { unit: undefined, unitSaid: undefined }),
];
const FILTER = [
  ...FIELDS,
  view('brew_quantity', '250', WEIGHED),
  view('brew_ratio', '1 : 13,9', { from: 'computed', state: 'readonly' }),
];

function facts(changes: Partial<RecipeFacts> = {}): RecipeFacts {
  return {
    views: new Map(FIELDS),
    phase: 'before',
    target: 'machine',
    stop: 36,
    isWeighed: true,
    isFirstBrew: false,
    words: {
      t: (key, params) =>
        key === 'VALUE_RATIO_SAID' ? `1 to ${params?.ratio as string}` : key,
      language: 'en',
    },
    ...changes,
  };
}

describe('the recipe on the plate', () => {
  it('leads an espresso from its dose to the weight that ends the shot', () => {
    const { dose, target, beside, ratio, way } = recipeView(facts());

    expect(dose).toEqual(
      jasmine.objectContaining({
        field: 'grind_weight',
        text: '18',
        unit: 'g',
        fromScale: 'A11Y.SET_GRIND_DOSE_FROM_SCALE',
      }),
    );
    expect(target).toEqual({
      label: 'PREPARATION_MACHINE_STOP_AT_WEIGHT',
      short: 'BREW_PLATE.STOP',
      text: '36',
      number: 36,
      unit: 'g',
      unitSaid: 'ROAST_UNIT_GRAMS',
      state: 'open',
      fresh: false,
    });
    expect(beside).toEqual(
      jasmine.objectContaining({ field: 'brew_temperature', text: '93' }),
    );
    expect(ratio).toEqual({ shown: '1\u00a0:\u00a02', spoken: '1 to 2' });
    expect(way).toBe('bar');
  });

  it('writes the ratio that is wanted without zeros, and one that was measured with them', () => {
    const wanted = (stop: number) => recipeView(facts({ stop })).ratio?.shown;
    expect([wanted(37), wanted(40.5), wanted(270)]).toEqual([
      '1\u00a0:\u00a02.06',
      '1\u00a0:\u00a02.25',
      '1\u00a0:\u00a015',
    ]);

    const views = new Map([...FIELDS, view('brew_beverage_quantity', '36')]);
    expect(recipeView(facts({ views, phase: 'done' })).ratio?.shown).toBe(
      '1\u00a0:\u00a02.00',
    );
  });

  it('asks for a stop with an empty box, and only leads there with an arrow where nobody weighs', () => {
    const { target, ratio, way } = recipeView(
      facts({ stop: 0, isWeighed: false }),
    );

    expect([target?.text, target?.number]).toEqual(['', undefined]);
    expect(ratio).toBeUndefined();
    expect(way).toBe('arrow');
  });

  it('has the answer of the scale beside the number that was wanted from it', () => {
    const answered = (scaleAnswer: RecipeFacts['scaleAnswer']) => {
      const views = new Map(FILTER);
      const { dose, target } = recipeView(
        facts({ views, target: 'water', scaleAnswer }),
      );
      return [dose, target].map(({ scaleShows, taken }) => scaleShows ?? taken);
    };
    const field = 'brew_quantity';

    expect(answered({ field, shows: '0 g' })).toEqual([undefined, '0 g']);
    expect(answered({ field, taken: 3 })).toEqual([undefined, 3]);
  });

  it('has nothing to lead to where only a tap ends an espresso', () => {
    expect(recipeView(facts({ target: undefined })).target).toBeUndefined();
  });

  it('leads a filter to its water', () => {
    const { target, ratio } = recipeView(
      facts({ views: new Map(FILTER), target: 'water', stop: 0 }),
    );

    expect(target).toEqual(
      jasmine.objectContaining({
        field: 'brew_quantity',
        short: 'BREW_PLATE.WATER',
        text: '250',
        fromScale: 'A11Y.SET_BREW_WATER_QUANTITY_FROM_SCALE',
      }),
    );
    expect(ratio?.spoken).toBe('1 to 13.9');
  });

  it('has no way to the water of a brew without a field for it', () => {
    expect(
      recipeView(facts({ target: 'water', stop: 0 })).target,
    ).toBeUndefined();
  });

  it('shows after the shot what has come of it, with its time and the whole bar', () => {
    const { target, beside, ratio, share } = recipeView(
      facts({
        views: new Map([
          ...FIELDS,
          view('brew_beverage_quantity', '36,4', WEIGHED),
          view('brew_time', '0:28', { unit: undefined }),
        ]),
        phase: 'done',
      }),
    );

    expect([target?.field, target?.text]).toEqual([
      'brew_beverage_quantity',
      '36,4',
    ]);
    expect([beside?.field, beside?.text]).toEqual(['brew_time', '0:28']);
    expect(ratio?.shown).toBe('1\u00a0:\u00a02.02');
    expect(share).toBe(1);
    // Nobody takes its vessel off yet, so no sign promises it.
    expect(target?.fromScale).toBeUndefined();
  });

  it('leaves out what the brew has no field for', () => {
    const { dose, beside } = recipeView(facts({ views: new Map() }));

    expect([dose, beside]).toEqual([undefined, undefined]);
  });

  describe('of the first brew of all', () => {
    const FIRST = { isFirstBrew: true, target: 'water', stop: 0 } as const;
    const EMPTY = new Map([
      ...FILTER,
      view('grind_weight', ''),
      view('grind_size', '', { keyboard: 'text' }),
      view('brew_quantity', ''),
    ]);
    const FULL = new Map(FILTER);
    /** The row with these numbers, after `wasAsked` for them or not. */
    const row = (changes: Partial<RecipeFacts>, wasAsked = false) => {
      const now = facts({ ...FIRST, ...changes });
      return recipeView(now, asksForAll(now, wasAsked));
    };

    it('asks for grind size, dose and target side by side', () => {
      const { grind, dose, beside } = row({ views: EMPTY });
      expect(grind).toEqual(
        jasmine.objectContaining({
          field: 'grind_size',
          text: '',
          inWords: true,
        }),
      );
      expect([dose?.text, dose?.inWords]).toEqual(['', undefined]);
      // It has a place of its own in the card of the recipe then.
      expect(beside).toBeUndefined();
    });

    it('has the keyboard for numbers for a grind size where the user wants that', () => {
      const views = new Map(EMPTY);
      views.set(...view('grind_size', '', { keyboard: 'decimal' }));
      expect(row({ views }).grind?.inWords).toBeUndefined();
    });

    it('does so until it has all of them, and longer where somebody goes on typing', () => {
      const isAsked = (changes: Partial<RecipeFacts>, wasAsked: boolean) =>
        row({ views: FULL, ...changes }, wasAsked).grind !== undefined;

      expect(isAsked({}, true)).toBeFalse();
      expect(isAsked({ isTyping: true }, true)).toBeTrue();
      // Not for somebody who corrects a number of the usual row.
      expect(isAsked({ isTyping: true }, false)).toBeFalse();
      expect(isAsked({ isTyping: true, phase: 'starting' }, true)).toBeFalse();
      expect(row({ views: FULL }).beside).toBeDefined();
    });

    it('does not where the brew has no field for a grind size, nor once there is another brew', () => {
      const views = new Map(EMPTY);
      views.delete('grind_size');
      expect(row({ views }).grind).toBeUndefined();
      expect(row({ views: EMPTY, isFirstBrew: false }).grind).toBeUndefined();
    });
  });

  it('asks a brew that is missing something beside earlier ones where each number stands', () => {
    const views = new Map([...FIELDS, view('grind_weight', '')]);

    const { grind, dose } = recipeView(facts({ views }));

    expect(grind).toBeUndefined();
    expect(dose?.text).toBe('');
  });
});

describe('a weight to stop at', () => {
  const entry = (webhookGrams: number, changed?: BrewEntry['changed']) =>
    ({ webhookGrams, changed }) as BrewEntry;
  const stopOf = ({ webhookGrams }: BrewEntry) => webhookGrams;

  it('is new as long as it is the one that the last choice has brought', () => {
    const moved = { before: entry(36), after: entry(40) };

    expect(isStopFresh(entry(40, moved), stopOf)).toBeTrue();
    // Somebody has typed one since.
    expect(isStopFresh(entry(41, moved), stopOf)).toBeFalse();
    expect(isStopFresh(entry(40), stopOf)).toBeFalse();
  });

  it('is not where that has left it alone, or taken it away', () => {
    const same = { before: entry(36), after: entry(36) };
    const gone = { before: entry(36), after: entry(0) };

    expect(isStopFresh(entry(36, same), stopOf)).toBeFalse();
    expect(isStopFresh(entry(0, gone), stopOf)).toBeFalse();
  });
});
