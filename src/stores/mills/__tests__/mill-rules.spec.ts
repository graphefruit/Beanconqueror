import en from '../../../assets/i18n/en.json';
import { IGrindScale } from '../../../interfaces/mill/iMill';
import { fileTranslator } from '../../../test-utils/translator';
import {
  grindSetting,
  millChoices,
  millLists,
  millPickSections,
  millsUsedWith,
  scaleFit,
  unfitGrindText,
} from '../mill-rules';

describe('millLists', () => {
  // Stored data may lack a name or have no boolean as `finished`.
  const mill = (name: string | undefined, finished: unknown) =>
    ({ name, finished }) as { name: string; finished: boolean };

  it('splits current and archived grinders, each by name in the order of the language', () => {
    const stored = [
      mill('Zassenhaus', false),
      mill('Öl-Mühle', false),
      mill('comandante', true),
      mill('Hand grinder', false),
      mill('Baratza', true),
    ];

    const lists = millLists(stored);

    expect(lists.open.map((entry) => entry.name)).toEqual([
      'Hand grinder',
      'Öl-Mühle',
      'Zassenhaus',
    ]);
    expect(lists.archive.map((entry) => entry.name)).toEqual([
      'Baratza',
      'comandante',
    ]);
    expect(stored[0].name).toBe('Zassenhaus');
  });

  it('keeps the stored order of equal names', () => {
    const first = mill('Same', false);
    const second = mill('Same', false);

    const lists = millLists([first, second]);

    expect(lists.open[0]).toBe(first);
    expect(lists.open[1]).toBe(second);
    expect(lists.archive).toEqual([]);
  });

  it('lists a grinder whose archive mark is damaged as current, so it never disappears', () => {
    const odd = mill('Odd', undefined);
    const empty = mill('Empty', null);

    const lists = millLists([odd, empty]);

    expect(lists.open).toEqual([empty, odd]);
    expect(lists.archive).toEqual([]);
  });

  it('sorts a grinder stored without a name first', () => {
    const lists = millLists([
      mill('Hand grinder', false),
      mill(undefined, false),
    ]);

    expect(lists.open.map((entry) => entry.name)).toEqual([
      undefined,
      'Hand grinder',
    ]);
  });
});

const t = fileTranslator(en);

describe('grindSetting', () => {
  it('adds the bean feed with its word when the brew has one', () => {
    const feed = { mill_feed: 60 };

    expect(grindSetting({ grind_size: '7', mill_speed: 0, ...feed }, t)).toBe(
      '7 · feed 60',
    );
    expect(grindSetting({ grind_size: '', mill_speed: 0, ...feed }, t)).toBe(
      'feed 60',
    );
  });

  it('adds the grinder speed when the brew has one', () => {
    expect(grindSetting({ grind_size: '7', mill_speed: 900 }, t)).toBe(
      '7 @ 900',
    );
    expect(grindSetting({ grind_size: '12', mill_speed: 0 }, t)).toBe('12');
    expect(grindSetting({ grind_size: '', mill_speed: 0 }, t)).toBe('');
  });
});

describe('millChoices', () => {
  const mill = (
    name: string | undefined,
    finished: unknown,
    attachments: string[] = [],
  ) =>
    ({ name, finished, attachments, config: { uuid: name ?? '' } }) as {
      name: string;
      finished: boolean;
      attachments: string[];
      config: { uuid: string };
    };

  it('sorts by use, the last used first, unused ones by name in the order of the language', () => {
    const stored = [
      mill('Zassenhaus', false),
      mill('Öl-Mühle', false),
      mill('comandante', false),
      mill('Baratza', true),
      mill('Archived', 1),
      mill(undefined, false),
    ];
    const usage = new Map([
      ['Zassenhaus', { lastBrew: { config: { unix_timestamp: 5 } } }],
      ['comandante', { lastBrew: { config: { unix_timestamp: 9 } } }],
    ]);

    const choices = millChoices(stored, usage, t);

    expect(choices.open.map((choice) => choice.mill.name)).toEqual([
      'comandante',
      'Zassenhaus',
      undefined,
      'Archived',
      'Öl-Mühle',
    ]);
    // Only a real true archives; 1 from an old backup stays current.
    expect(choices.archive.map((choice) => choice.mill.name)).toEqual([
      'Baratza',
    ]);
    expect(stored[0].name).toBe('Zassenhaus');
  });

  it('keeps the stored order of equal names', () => {
    const first = mill('Same', false);
    const second = mill('Same', false);

    const choices = millChoices([first, second], new Map(), t);

    expect(choices.open.map((choice) => choice.mill)).toEqual([first, second]);
  });

  it('shows time and grind setting of the last brew, or nothing without brews', () => {
    const usage = new Map([
      [
        'Electric',
        {
          lastBrew: {
            config: { unix_timestamp: 1772280000 },
            grind_size: '2.5',
            mill_speed: 800,
            mill_feed: 60,
          },
        },
      ],
      // A stored brew lacks fields the model fills in.
      ['Hand', { lastBrew: { grind_size: '14' } }],
    ]);

    const choices = millChoices(
      [
        mill('Electric', false, ['photo.png']),
        mill('Hand', false),
        mill('Unused', false),
      ],
      usage,
      t,
    );

    expect(choices.open).toEqual([
      {
        mill: jasmine.anything(),
        lastUsed: 1772280000,
        grindSetting: '2.5 @ 800 · feed 60',
        photos: true,
      },
      {
        mill: jasmine.anything(),
        lastUsed: 0,
        grindSetting: '14',
        photos: false,
      },
      {
        mill: jasmine.anything(),
        lastUsed: undefined,
        grindSetting: '-',
        photos: false,
      },
    ] as never);
  });
});

describe('millsUsedWith', () => {
  it('names the grinders of the brews with the time of their last one', () => {
    expect(
      millsUsedWith([
        { mill: 'a', config: { unix_timestamp: 3 } },
        { mill: 'b', config: { unix_timestamp: 7 } },
        { mill: 'a', config: { unix_timestamp: 9 } },
        { mill: '', config: { unix_timestamp: 10 } },
        { config: { unix_timestamp: 11 } },
        null,
      ]),
    ).toEqual(
      new Map([
        ['a', 9],
        ['b', 7],
      ]),
    );
  });
});

describe('millPickSections', () => {
  const choice = (name: string, finished = false, lastUsed?: number) => ({
    mill: { name, finished, config: { uuid: name } },
    lastUsed,
  });
  const names = (choices: readonly { mill: { name: string } }[]) =>
    choices.map((one) => one.mill.name);
  const open = [choice('C', false, 9), choice('A', false, 5), choice('B')];
  const archive = [choice('Old', true, 1), choice('Older', true)];
  const options = {
    multiple: false,
    showArchive: false,
    selected: [] as string[],
    query: '',
  };

  it('puts the grinders last used with the method on top, the rest below by use', () => {
    const sections = millPickSections(
      { open, archive },
      new Map([
        ['B', 4],
        ['A', 8],
      ]),
      options,
    );
    expect(names(sections.recent)).toEqual(['A', 'B']);
    expect(names(sections.all)).toEqual(['C']);
    expect(sections.archive).toEqual([]);
    expect(sections.searchable).toBeFalse();
  });

  it('offers an archived grinder only when it is chosen already, at its place', () => {
    const sections = millPickSections({ open, archive }, new Map(), {
      ...options,
      selected: ['Old'],
    });
    expect(names(sections.all)).toEqual(['C', 'A', 'Old', 'B']);
    expect(sections.archive).toEqual([]);
  });

  it('offers the archive as a section of its own when several can be chosen', () => {
    const sections = millPickSections({ open, archive }, new Map(), {
      ...options,
      multiple: true,
      showArchive: true,
    });
    expect(names(sections.all)).toEqual(['C', 'A', 'B']);
    expect(names(sections.archive)).toEqual(['Old', 'Older']);
  });

  it('searches from 9 grinders on, in every section', () => {
    const many = Array.from({ length: 9 }, (_, at) => choice(`Niche ${at}`));
    expect(
      millPickSections({ open: many, archive: [] }, new Map(), options)
        .searchable,
    ).toBeTrue();
    const found = millPickSections(
      { open: [...many, choice('Comandante')], archive: [] },
      new Map([['Niche 3', 1]]),
      { ...options, query: 'comand' },
    );
    expect(names(found.recent)).toEqual([]);
    expect(names(found.all)).toEqual(['Comandante']);
    // Fewer than 9: no search, the query is ignored.
    expect(
      names(
        millPickSections({ open, archive }, new Map(), {
          ...options,
          query: 'zzz',
        }).all,
      ),
    ).toEqual(['C', 'A', 'B']);
  });
});

describe('unfitGrindText', () => {
  it('writes an old number with the decimal sign of the language, and leaves other texts', () => {
    expect(unfitGrindText('24.5', 'de')).toBe('24,5');
    expect(unfitGrindText('24,5', 'en')).toBe('24.5');
    for (const text of ['24', '24 fein', '2.4.7', '24.5 fein']) {
      expect(unfitGrindText(text, 'de')).toBe(text);
    }
  });
});

describe('scaleFit', () => {
  const CLICKS: IGrindScale = { kind: 'clicks', step: 1, min: 0, max: 40 };
  const brews = (...grinds: unknown[]) =>
    grinds.map((grind_size) => Object.freeze({ grind_size }));

  it('counts the grind sizes that fit and names the most frequent that do not', () => {
    const fit = scaleFit(
      brews(
        '24',
        '24',
        24,
        ' 25 ',
        '24 fein',
        '24 fein',
        '24 fein',
        '23-24',
        '23-24',
        '2,5',
        'x',
        '',
        '  ',
        null,
        undefined,
      ),
      CLICKS,
    );

    expect(fit).toEqual({
      fitting: 4,
      unfitting: 7,
      examples: [
        { text: '24 fein', count: 3 },
        { text: '23-24', count: 2 },
        { text: '2,5', count: 1 },
      ],
    });
  });

  it('counts a number with a point and with a comma as one grind size', () => {
    const fit = scaleFit(
      brews('24,5', '24.5', 'medium', '24.5', 24.5, '3.4.5', '3,4,5'),
      CLICKS,
    );

    expect(fit).toEqual({
      fitting: 0,
      unfitting: 7,
      examples: [
        { text: '24,5', count: 4 },
        { text: '3,4,5', count: 1 },
        { text: '3.4.5', count: 1 },
      ],
    });
  });

  it('fits nothing to free text and skips damaged entries', () => {
    const fit = scaleFit([null, 'x', ...brews('24', { a: 1 })], {
      kind: 'text',
    });

    expect([fit.fitting, fit.unfitting]).toEqual([0, 1]);
  });

  it('only reads: the brews stay as they were', () => {
    const stored = brews('24 fein');

    expect(() => scaleFit(stored, CLICKS)).not.toThrow();
    expect(stored).toEqual([{ grind_size: '24 fein' }]);
  });
});
