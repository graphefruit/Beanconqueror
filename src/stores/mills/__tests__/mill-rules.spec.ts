import { grindSetting, millLists } from '../mill-rules';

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
