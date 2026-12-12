import { IGrindScale } from '../../../interfaces/mill/iMill';
import {
  grindSetting,
  millChoices,
  millFieldStates,
  millLists,
  millMatches,
  millPickSections,
  millRows,
  millsUsedWith,
  scaleFit,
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

describe('grindSetting', () => {
  it('adds the grinder speed when the brew has one', () => {
    expect(grindSetting({ grind_size: '7', mill_speed: 900 })).toBe('7 @ 900');
    expect(grindSetting({ grind_size: '12', mill_speed: 0 })).toBe('12');
    expect(grindSetting({ grind_size: '', mill_speed: 0 })).toBe('');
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

    const choices = millChoices(stored, usage);

    expect(choices.open.map((choice) => choice.mill.name)).toEqual([
      'comandante',
      'Zassenhaus',
      undefined,
      'Öl-Mühle',
    ]);
    // Anything truthy is archived, as in the chooser before.
    expect(choices.archive.map((choice) => choice.mill.name)).toEqual([
      'Archived',
      'Baratza',
    ]);
    expect(stored[0].name).toBe('Zassenhaus');
  });

  it('keeps the stored order of equal names', () => {
    const first = mill('Same', false);
    const second = mill('Same', false);

    const choices = millChoices([first, second], new Map());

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
    );

    expect(choices.open).toEqual([
      {
        mill: jasmine.anything(),
        lastUsed: 1772280000,
        grindSetting: '2.5 @ 800',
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

  it('puts the grinders last used with the method on top, the rest below by use (V4 K10 frame 16)', () => {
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

describe('millFieldStates', () => {
  it('hides a field whose switch is off, whatever the brews have', () => {
    expect(
      millFieldStates(
        { has_adjustable_speed: false, has_timer: false },
        { speedUsed: true, timerUsed: true },
      ),
    ).toEqual({ speed: 'hidden', timer: 'hidden' });
  });

  it('folds a field that is on but has no value at any brew yet', () => {
    expect(
      millFieldStates(
        { has_adjustable_speed: true, has_timer: true },
        { speedUsed: false, timerUsed: true },
      ),
    ).toEqual({ speed: 'collapsed', timer: 'open' });
  });

  it('changes nothing at the grinder: the stored switch stays as it is', () => {
    const mill = Object.freeze({ has_adjustable_speed: true, has_timer: true });

    millFieldStates(mill, { speedUsed: false, timerUsed: false });

    expect(mill).toEqual({ has_adjustable_speed: true, has_timer: true });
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

describe('millRows', () => {
  const grinder = (name: string) => ({ name, config: { uuid: name } });
  const card = (mill: ReturnType<typeof grinder>) => ({
    kind: 'card' as const,
    key: mill.config.uuid,
    mill,
  });
  const lists = {
    open: [grinder('Comandante C40'), grinder('Niche Zero')],
    archive: [grinder('Zassenhaus'), grinder('Comandante MK3')],
  };

  it('ends the current grinders with the row of the archive (V5 T10)', () => {
    expect(millRows(lists, 'open', '', true)).toEqual([
      card(lists.open[0]),
      card(lists.open[1]),
      { kind: 'archiveRow', key: 'archive-row', count: 2 },
    ]);
  });

  it('has no archive row without archived grinders or with the archive hidden', () => {
    const kinds = (rows: { kind: string }[]) => rows.map((row) => row.kind);
    expect(
      kinds(millRows({ ...lists, archive: [] }, 'open', '', true)),
    ).toEqual(['card', 'card']);
    expect(kinds(millRows(lists, 'open', '', false))).toEqual(['card', 'card']);
    expect(kinds(millRows(lists, 'open', 'zass', false))).toEqual([]);
  });

  it('finds archived grinders, too, under their own head (V5-11)', () => {
    expect(millRows(lists, 'open', 'coman', true)).toEqual([
      card(lists.open[0]),
      { kind: 'archiveHead', key: 'archive-head', count: 1 },
      card(lists.archive[1]),
    ]);
    expect(millRows(lists, 'open', 'zass', true)).toEqual([
      { kind: 'archiveHead', key: 'archive-head', count: 1 },
      card(lists.archive[0]),
    ]);
    expect(millRows(lists, 'open', 'niche', true)).toEqual([
      card(lists.open[1]),
    ]);
  });

  it('shows the archive as its own list, titled by the page: no head that a message for no hits would stand above', () => {
    expect(millRows(lists, 'archive', '', true)).toEqual([
      card(lists.archive[0]),
      card(lists.archive[1]),
    ]);
    expect(millRows(lists, 'archive', 'zass', true)).toEqual([
      card(lists.archive[0]),
    ]);
    expect(millRows(lists, 'archive', 'eur', true)).toEqual([]);
  });
});

describe('millMatches', () => {
  const mills = [{ name: 'Mahlkönig EK43' }, { name: 'Niche Zero' }];

  it('finds grinders by a word of their name, umlauts spelled out', () => {
    expect(millMatches(mills, 'mahlkoenig').map((one) => one.name)).toEqual([
      'Mahlkönig EK43',
    ]);
    expect(millMatches(mills, 'zer').map((one) => one.name)).toEqual([
      'Niche Zero',
    ]);
    expect(millMatches(mills, '  ')).toEqual(mills);
  });
});
