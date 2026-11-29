import { grindSetting, millChoices, millLists } from '../mill-rules';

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

  it('keeps the stored order of equal names and leaves out a grinder that is neither', () => {
    const first = mill('Same', false);
    const second = mill('Same', false);

    const lists = millLists([first, mill('Odd', undefined), second]);

    expect(lists.open[0]).toBe(first);
    expect(lists.open[1]).toBe(second);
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

  it('sorts by character code of the upper-case name, not by language', () => {
    const stored = [
      mill('Zassenhaus', false),
      mill('Öl-Mühle', false),
      mill('comandante', false),
      mill('Baratza', true),
      mill('Archived', 1),
      mill(undefined, false),
    ];

    const choices = millChoices(stored, new Map());

    expect(choices.open.map((choice) => choice.mill.name)).toEqual([
      undefined,
      'comandante',
      'Zassenhaus',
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
    const second = mill('same', false);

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
