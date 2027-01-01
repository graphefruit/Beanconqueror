import type { IGrindScale } from '../../../interfaces/mill/iMill';
import { TEXT_SCALE } from '../../mills/grind-scale';
import { LANGUAGES } from '../../profile-hub-rules';
import {
  DRAFT_FIELDS,
  DraftField,
  EMPTY_VALUES,
  FieldContent,
} from '../brew-draft';
import type { ShownFrom, ShownValues } from '../brew-entry-rules';
import { BREW_FIELDS } from '../brew-fields';
import {
  fieldKeyboard,
  fieldNumber,
  fieldText,
  FieldWriting,
  isTypedField,
  readField,
  TypedField,
  typedTime,
} from '../field-text-rules';
import { KEYS } from './field-facts';

const NICHE: IGrindScale = { kind: 'number', step: 0.5, min: 0, max: 50 };
const COMANDANTE: IGrindScale = { kind: 'clicks', step: 1, min: 0, max: 40 };
const J_MAX: IGrindScale = { kind: 'turns', turns: 3, numbers: 10, ticks: 10 };

/** As the app of somebody writes who reads German and has not set anything else. */
const GERMAN: FieldWriting = {
  language: 'de',
  msDigits: 0,
  grindScale: TEXT_SCALE,
  grindAsNumber: false,
};
const ENGLISH: FieldWriting = { ...GERMAN, language: 'en' };

const TIMES = [
  'brew_time',
  'coffee_blooming_time',
  'coffee_first_drip_time',
  'mill_timer',
  'brew_temperature_time',
] as const satisfies readonly TypedField[];

describe('what is typed into a field of a brew', () => {
  const NOTHING: FieldContent = 'emptied';

  function expectRead(
    field: TypedField,
    cases: readonly (readonly [string, unknown])[],
    writing: FieldWriting = GERMAN,
  ): void {
    for (const [text, stored] of cases) {
      expect(readField(field, text, writing))
        .withContext(`"${text}"`)
        .toEqual(stored === NOTHING ? NOTHING : { [field]: stored });
    }
  }

  it('is a number with a comma or a point, whatever the language', () => {
    for (const writing of [GERMAN, ENGLISH]) {
      expectRead(
        'grind_weight',
        [
          ['18', 18],
          ['18,5', 18.5],
          ['18.5', 18.5],
          [' 18,5 g ', 18.5],
          ['18g', 18],
          ['18,', 18],
          [',5', 0.5],
          ['0', 0],
          ['0,0', 0],
        ],
        writing,
      );
    }
  });

  it('is a number with the grouping of the language', () => {
    expectRead('brew_quantity', [
      ['1.250', 1250],
      ['1250', 1250],
      ['1.250,5', 1250.5],
    ]);
    expectRead(
      'brew_quantity',
      [
        ['1,250', 1250],
        ['1,250.5', 1250.5],
      ],
      ENGLISH,
    );
  });

  it('keeps the decimals that the field has', () => {
    expectRead('grind_weight', [
      ['18,05', 18.05],
      ['18,126', 18.13],
    ]);
    expectRead('brew_beverage_quantity', [['36,42', 36.42]]);
    expectRead('brew_temperature', [['93,5', 93.5]]);
    expectRead('tds', [
      ['1,35', 1.35],
      ['9,456', 9.46],
    ]);
    expectRead('mill_speed', [['900,4', 900]]);
  });

  it('leaves nothing in a field for numbers that holds none', () => {
    for (const text of ['', '  ', ',', '-', 'abc', '-5', '1,2,3']) {
      for (const field of DRAFT_FIELDS) {
        if (['number', 'amount'].includes(BREW_FIELDS[field].kind)) {
          expect(readField(field as TypedField, text, GERMAN))
            .withContext(`"${text}" in ${field}`)
            .toBe(NOTHING);
        }
      }
    }
  });

  /** Seconds and milliseconds, for each field that is a time. */
  function expectTime(
    cases: readonly (readonly [string, number, number?])[],
    msDigits = 0,
  ): void {
    for (const field of TIMES) {
      for (const [text, seconds, milliseconds = 0] of cases) {
        expect(readField(field, text, { ...GERMAN, msDigits }))
          .withContext(`"${text}" in ${field}`)
          .toEqual({
            [field]: seconds,
            [`${field}_milliseconds`]: milliseconds,
          });
      }
    }
  }

  it('is a time in digits alone, which fill up from the seconds', () => {
    expectTime([
      ['0', 0],
      ['5', 5],
      ['45', 45],
      ['90', 90],
      ['245', 165],
      ['1230', 750],
      ['10203', 3723],
      ['120000', 43_200],
      ['0245', 165],
    ]);
  });

  it('is a time with colons, also where a part of it is left out', () => {
    expectTime([
      ['0:45', 45],
      ['2:45', 165],
      [' 2:45 ', 165],
      ['59:59', 3599],
      ['1:02:03', 3723],
      ['23:59:59', 86_399],
      ['36:00:00', 129_600],
      ['12:5', 725],
      ['0:75', 75],
      ['2:', 120],
      [':45', 45],
      ['0:00', 0],
    ]);
  });

  it('has the milliseconds behind a comma or a point, as many as the settings show', () => {
    expectTime(
      [
        ['1:15.250', 75, 250],
        ['0:28,35', 28, 350],
        ['28,5', 28, 500],
        ['245,5', 165, 500],
        ['0:06.020', 6, 20],
        ['28,', 28, 0],
        [',5', 0, 500],
        ['28,3509', 28, 350],
        ['28', 28, 0],
      ],
      3,
    );
    expectTime([['28,359', 28, 350]], 2);
    expectTime([['28,359', 28, 300]], 1);
    expectTime([
      ['28,5', 28, 0],
      ['0:28.999', 28, 0],
    ]);
  });

  it('leaves nothing in a field for a time that holds none', () => {
    for (const text of ['', ' ', ':', '::', ',', 'abc', '1:2:3:4', '1.2.3']) {
      for (const field of TIMES) {
        expect(readField(field, text, { ...GERMAN, msDigits: 3 }))
          .withContext(`"${text}" in ${field}`)
          .toBe(NOTHING);
      }
    }
  });

  it('is a grind size as it is typed where the grinder has no scale', () => {
    expectRead('grind_size', [
      ['fine, one turn', 'fine, one turn'],
      ['2,5 clicks', '2,5 clicks'],
      ['14,5', '14,5'],
      ['2.4.7', '2.4.7'],
      [' 24 ', '24'],
      ['0', '0'],
      ['', NOTHING],
      ['  ', NOTHING],
    ]);
  });

  it('is a setting of the scale of the grinder, in the form in which brews store it', () => {
    const on = (grindScale: IGrindScale): FieldWriting => ({
      ...GERMAN,
      grindScale,
    });

    expectRead(
      'grind_size',
      [
        ['14,5', '14.5'],
        ['14.5', '14.5'],
        // Between two settings, and words: as typed.
        ['14,3', '14,3'],
        ['a bit below 4', 'a bit below 4'],
      ],
      on(NICHE),
    );
    expectRead(
      'grind_size',
      [
        ['24', '24'],
        ['24 Klicks', '24'],
      ],
      on(COMANDANTE),
    );
    expectRead(
      'grind_size',
      [
        ['2.4.7', '2.4.7'],
        ['2,4,7', '2.4.7'],
      ],
      on(J_MAX),
    );
  });

  it('is a grind size with a point where it is typed on the keyboard for numbers', () => {
    for (const writing of [GERMAN, ENGLISH]) {
      expectRead(
        'grind_size',
        [
          ['24,5', '24.5'],
          ['24.5', '24.5'],
          // A sign that groups in one of the languages.
          ['1.125', '1.125'],
          ['1,125', '1.125'],
          ['24', '24'],
          ['2.4.7', '2.4.7'],
          ['fine', 'fine'],
          ['', NOTHING],
        ],
        { ...writing, grindAsNumber: true },
      );
    }
  });

  it('is a text as it is typed, unless there is nothing in it', () => {
    for (const field of [
      'note',
      'pressure_profile',
      'coffee_type',
      'coffee_concentration',
    ] as const) {
      expectRead(field, [
        ['Sweet\nand round', 'Sweet\nand round'],
        ['9 bar, 18 g', '9 bar, 18 g'],
        ['0', '0'],
        ['', NOTHING],
        [' \n ', NOTHING],
      ]);
    }
  });

  it('is a rating, also the one below the scale that somebody gives on purpose', () => {
    expectRead('rating', [
      ['4', 4],
      ['3,5', 3.5],
      ['85', 85],
      ['0', 0],
      ['-1', -1],
      ['-2', NOTHING],
      ['', NOTHING],
    ]);
  });
});

/** What a brew shows in one field. */
function shown(
  field: DraftField,
  values: object,
  from: ShownFrom = 'own',
): ShownValues {
  return {
    values: { ...EMPTY_VALUES, ...values },
    from: { [field]: from } as ShownValues['from'],
  };
}

describe('the text of a field of a brew', () => {
  const textOf = (
    field: TypedField,
    values: object,
    writing: Partial<FieldWriting> = {},
    from?: ShownFrom,
  ) => fieldText(field, shown(field, values, from), { ...GERMAN, ...writing });

  it('is a number in the language of the app, as it would be typed', () => {
    const weight = (grind_weight: unknown, language = 'de') =>
      textOf('grind_weight', { grind_weight }, { language });

    expect(weight(18.5)).toBe('18,5');
    expect(weight(18.5, 'en')).toBe('18.5');
    expect(weight(18)).toBe('18');
    expect(weight(1250.5)).toBe('1250,5');
    expect(weight(18.05)).toBe('18,05');
    // The weight on a scale less that of its vessel.
    expect(weight(132.9 - 96.5)).toBe('36,4');
    expect(textOf('mill_speed', { mill_speed: 1200 })).toBe('1200');
    expect(textOf('brew_temperature', { brew_temperature: 93.42 })).toBe(
      '93,4',
    );
  });

  it('is a number that an older version has stored as a text', () => {
    for (const stored of ['18.5', '18,5', ' 18.5 ']) {
      expect(textOf('grind_weight', { grind_weight: stored }))
        .withContext(stored)
        .toBe('18,5');
    }
  });

  it('tells a 0 that was entered or measured from nothing', () => {
    const ZEROS: Readonly<Record<string, object>> = {
      tds: { tds: 0 },
      brew_beverage_quantity: { brew_beverage_quantity: 0 },
    };
    for (const [field, values] of Object.entries(ZEROS)) {
      for (const from of ['own', 'device', 'measured', 'corrected'] as const) {
        expect(textOf(field as TypedField, values, {}, from)).toBe('0');
        expect(textOf('brew_time', { brew_time: 0 }, {}, from)).toBe('0:00');
      }
      for (const from of ['empty', 'prefilled'] as const) {
        expect(textOf(field as TypedField, values, {}, from)).toBe('');
        expect(textOf('brew_time', { brew_time: 0 }, {}, from)).toBe('');
      }
    }
  });

  it('is empty for what an older version has left out of a brew', () => {
    for (const nothing of ['', null, undefined, 'none', NaN]) {
      for (const field of [
        'mill_speed',
        'brew_quantity',
        'coffee_blooming_time',
        'rating',
      ] as const) {
        expect(textOf(field, { [field]: nothing }, {}, 'prefilled'))
          .withContext(`${String(nothing)} in ${field}`)
          .toBe('');
      }
    }
    for (const nothing of ['', null, undefined]) {
      for (const field of ['grind_size', 'note', 'coffee_type'] as const) {
        expect(textOf(field, { [field]: nothing }, {}, 'prefilled'))
          .withContext(`${String(nothing)} in ${field}`)
          .toBe('');
      }
    }
  });

  it('is a time with its hours from one hour on, also beyond a day', () => {
    for (const [seconds, text] of [
      [6, '0:06'],
      [165, '2:45'],
      [3599, '59:59'],
      [3723, '1:02:03'],
      [129_600, '36:00:00'],
      // Stored as a text by an older version.
      ['185', '3:05'],
    ] as const) {
      for (const field of TIMES) {
        expect(textOf(field, { [field]: seconds }))
          .withContext(field)
          .toBe(text);
      }
    }
  });

  it('is a time with as many milliseconds as the settings show', () => {
    const shot = { brew_time: 28, brew_time_milliseconds: 350 };
    const texts = ([0, 1, 2, 3] as const).map((msDigits) =>
      textOf('brew_time', shot, { msDigits }),
    );

    expect(texts).toEqual(['0:28', '0:28,3', '0:28,35', '0:28,350']);
    expect(textOf('brew_time', shot, { msDigits: 3, language: 'en' })).toBe(
      '0:28.350',
    );
    // A drip within the first second is there, also where nobody sees its milliseconds.
    const drip = { coffee_first_drip_time_milliseconds: 350 };
    for (const from of ['measured', 'prefilled'] as const) {
      const text = (msDigits: number) =>
        textOf('coffee_first_drip_time', drip, { msDigits }, from);

      expect([text(3), text(0)]).toEqual(['0:00,350', '0:00']);
    }
  });

  it('has the same digits for a time of 0 as for any other', () => {
    const zero = (msDigits: number) =>
      textOf('mill_timer', { mill_timer: 0 }, { msDigits });

    expect([zero(0), zero(1), zero(3)]).toEqual(['0:00', '0:00,0', '0:00,000']);
  });

  it('is a time whose milliseconds were stored as a fraction of its seconds', () => {
    expect(textOf('brew_time', { brew_time: 75.25 }, { msDigits: 3 })).toBe(
      '1:15,250',
    );
    expect(textOf('brew_time', { brew_time: 75.25 })).toBe('1:15');
  });

  it('is a grind size in the form of its scale, and any other as it was written', () => {
    const grind = (grind_size: unknown, writing: Partial<FieldWriting> = {}) =>
      textOf('grind_size', { grind_size }, writing);

    expect(grind('14.5', { grindScale: NICHE })).toBe('14,5');
    expect(grind('14.5', { grindScale: NICHE, language: 'en' })).toBe('14.5');
    expect(grind('24 clicks', { grindScale: COMANDANTE })).toBe('24');
    expect(grind('2,4,7', { grindScale: J_MAX })).toBe('2.4.7');
    expect(grind('a bit below 4', { grindScale: NICHE })).toBe('a bit below 4');
    // A point can part a turn from its number there.
    expect(grind('2.4')).toBe('2.4');
    expect(grind(14)).toBe('14');
  });

  it('is a grind size of 0, which is the finest of a scale', () => {
    for (const from of ['own', 'prefilled'] as const) {
      expect(textOf('grind_size', { grind_size: '0' }, {}, from)).toBe('0');
    }
  });

  it('is a grind size in the language of the app where it is typed as a number', () => {
    const grind = (grind_size: string, language = 'de') =>
      textOf('grind_size', { grind_size }, { language, grindAsNumber: true });

    expect(grind('24.5')).toBe('24,5');
    expect(grind('24.5', 'en')).toBe('24.5');
    expect(grind('24')).toBe('24');
    expect(grind('2.4.7')).toBe('2.4.7');
    expect(grind('fine')).toBe('fine');
    // What the scale knows is written as there.
    expect(
      textOf(
        'grind_size',
        { grind_size: '2.4' },
        { grindScale: J_MAX, grindAsNumber: true },
      ),
    ).toBe('2.4.0');
  });

  it('is a text as it is stored, also one that was stored as a number', () => {
    expect(textOf('note', { note: 'Sweet\nand round' })).toBe(
      'Sweet\nand round',
    );
    expect(textOf('coffee_type', { coffee_type: 3 })).toBe('3');
  });

  it('is a rating only where there is one', () => {
    const rating = (value: unknown) => textOf('rating', { rating: value });

    expect(rating(3.5)).toBe('3,5');
    expect(rating('4')).toBe('4');
    // Above a scale that was lowered since.
    expect(rating(8)).toBe('8');
    expect(rating(0)).toBe('');
    expect(rating(-1)).toBe('');
  });

  it('is read back as what it stands for, in every language', () => {
    const VALUES: readonly (readonly [TypedField, object])[] = [
      ['grind_weight', { grind_weight: 18.05 }],
      ['grind_weight', { grind_weight: 0 }],
      ['brew_quantity', { brew_quantity: 1234.5 }],
      ['brew_beverage_quantity', { brew_beverage_quantity: 0.25 }],
      ['brew_temperature', { brew_temperature: 93.5 }],
      ['mill_speed', { mill_speed: 1400 }],
      ['tds', { tds: 1.35 }],
      ['rating', { rating: 4.5 }],
      ['grind_size', { grind_size: '12.5' }],
      ['note', { note: '1.234,5 g – "good"' }],
      ...TIMES.flatMap((field) =>
        [
          [6, 20],
          [165, 0],
          [3723, 999],
          [129_600, 5],
        ].map(
          ([seconds, milliseconds]) =>
            [
              field,
              { [field]: seconds, [`${field}_milliseconds`]: milliseconds },
            ] as const,
        ),
      ),
    ];
    for (const { code: language } of LANGUAGES) {
      const writing = {
        language,
        msDigits: 3,
        grindScale: NICHE,
        grindAsNumber: false,
      };
      for (const [field, values] of VALUES) {
        const text = fieldText(field, shown(field, values), writing);

        expect(readField(field, text, writing))
          .withContext(`"${text}" in ${field}, ${language}`)
          .toEqual(values);
      }
    }
  });
});

describe('the number that stands in a field of a brew', () => {
  const numberOf = (field: TypedField, value: unknown, from?: ShownFrom) =>
    fieldNumber(field, shown(field, { [field]: value }, from));

  it('is that of a number or an amount, however it is stored', () => {
    expect(numberOf('grind_weight', 18.5)).toBe(18.5);
    expect(numberOf('grind_weight', '18,5')).toBe(18.5);
    expect(numberOf('brew_beverage_quantity', 132.9 - 96.5)).toBe(36.4);
    expect(numberOf('tds', 0)).toBe(0);
    expect(numberOf('tds', 0, 'prefilled')).toBeUndefined();
  });

  it('is that of a rating, also of the one left out on purpose', () => {
    expect(numberOf('rating', 3.5)).toBe(3.5);
    expect(numberOf('rating', -1)).toBe(-1);
    // Nobody was asked.
    expect(numberOf('rating', 0)).toBeUndefined();
  });

  it('is none in any other field', () => {
    expect(numberOf('grind_size', '14')).toBeUndefined();
    expect(numberOf('brew_time', 28)).toBeUndefined();
    expect(numberOf('coffee_type', '3')).toBeUndefined();
  });
});

describe('the keyboard that a field of a brew is typed on', () => {
  const keyboards = (writing: Partial<FieldWriting> = {}) => {
    const on = (keyboard: string) =>
      KEYS.filter(isTypedField).filter(
        (field) => fieldKeyboard(field, { ...GERMAN, ...writing }) === keyboard,
      );
    return { digits: on('numeric'), numbers: on('decimal'), words: on('text') };
  };
  const TEXTS: TypedField[] = [
    'pressure_profile',
    'note',
    'coffee_type',
    'coffee_concentration',
  ];

  it('is that of digits for a time, that of words for a text, and else that of numbers', () => {
    const { digits, numbers, words } = keyboards();

    expect([...digits].sort()).toEqual([...TIMES].sort());
    expect(words).toEqual(['grind_size', ...TEXTS]);
    expect(numbers).toEqual([
      'grind_weight',
      'brew_quantity',
      'target_weight',
      'brew_temperature',
      'bean_weight_in',
      'mill_speed',
      'mill_feed',
      'brew_beverage_quantity',
      'tds',
      'rating',
    ]);
  });

  it('has a comma for the milliseconds of a time, where those are shown', () => {
    const { digits, numbers } = keyboards({ msDigits: 1 });

    expect(digits).toEqual([]);
    expect(numbers).toEqual(jasmine.arrayContaining([...TIMES]));
  });

  it('is that of numbers for a grind size where somebody has set that', () => {
    const { numbers, words } = keyboards({ grindAsNumber: true });

    expect(numbers).toContain('grind_size');
    expect(words).toEqual(TEXTS);
  });
});

describe('a time while it is typed', () => {
  /** What the field holds after each key; "<" deletes the last sign. */
  function typing(keys: string): string[] {
    let field = { text: '', autoColon: false };
    return [...keys].map((key) => {
      const typed = key === '<' ? field.text.slice(0, -1) : field.text + key;
      field = typedTime(typed, field.autoColon);
      return field.text;
    });
  }

  it('gets its colons from the app, from three digits on', () => {
    expect(typing('120000')).toEqual([
      '1',
      '12',
      '1:20',
      '12:00',
      '1:20:00',
      '12:00:00',
    ]);
    // There is no day of a hundred hours.
    expect(typing('1200000').at(-1)).toBe('12:00:00');
  });

  it('starts over from its digits when one of them is deleted', () => {
    expect(typing('10203<<<')).toEqual([
      '1',
      '10',
      '1:02',
      '10:20',
      '1:02:03',
      '10:20',
      '1:02',
      '10',
    ]);
  });

  it('keeps the colons that somebody types', () => {
    expect(typing('2:45')).toEqual(['2', '2:', '2:4', '2:45']);
    expect(typing('1:02:03').at(-1)).toBe('1:02:03');
  });

  it('keeps the milliseconds behind it', () => {
    expect(typing('245,35')).toEqual([
      '2',
      '24',
      '2:45',
      '2:45,',
      '2:45,3',
      '2:45,35',
    ]);
    expect(typing('28.5').at(-1)).toBe('28.5');
    expect(typing('245,<')).toEqual(['2', '24', '2:45', '2:45,', '2:45']);
  });
});
