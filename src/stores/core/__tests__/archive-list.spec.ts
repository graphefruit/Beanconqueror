import { archiveListRows, nameMatching } from '../archive-list';

describe('archiveListRows', () => {
  const grinder = (name: string) => ({ name, config: { uuid: name } });
  const card = (entry: ReturnType<typeof grinder>) => ({
    kind: 'card' as const,
    key: entry.config.uuid,
    entry,
  });
  const lists = {
    open: [grinder('Comandante C40'), grinder('Niche Zero')],
    archive: [grinder('Zassenhaus'), grinder('Comandante MK3')],
    all: [] as ReturnType<typeof grinder>[],
  };
  lists.all = [
    lists.open[0],
    lists.archive[1],
    lists.open[1],
    lists.archive[0],
  ];

  it('ends the current grinders with the row of the archive (V5 T10)', () => {
    expect(archiveListRows(lists, 'open', '', true)).toEqual([
      card(lists.open[0]),
      card(lists.open[1]),
      { kind: 'archiveRow', key: 'archive-row', count: 2 },
    ]);
  });

  it('has no archive row without archived grinders or with the archive hidden', () => {
    const kinds = (rows: { kind: string }[]) => rows.map((row) => row.kind);
    expect(
      kinds(archiveListRows({ ...lists, archive: [] }, 'open', '', true)),
    ).toEqual(['card', 'card']);
    expect(kinds(archiveListRows(lists, 'open', '', false))).toEqual([
      'card',
      'card',
    ]);
    expect(kinds(archiveListRows(lists, 'open', 'zass', false))).toEqual([]);
  });

  it('finds archived grinders, too, under their own head (V5-11)', () => {
    expect(archiveListRows(lists, 'open', 'coman', true)).toEqual([
      card(lists.open[0]),
      { kind: 'archiveHead', key: 'archive-head', count: 1 },
      card(lists.archive[1]),
    ]);
    expect(archiveListRows(lists, 'open', 'zass', true)).toEqual([
      { kind: 'archiveHead', key: 'archive-head', count: 1 },
      card(lists.archive[0]),
    ]);
    expect(archiveListRows(lists, 'open', 'niche', true)).toEqual([
      card(lists.open[1]),
    ]);
  });

  it('shows current and archived grinders together in the order given, without the archive row (V4 C6 "All")', () => {
    expect(archiveListRows(lists, 'all', '', true)).toEqual(
      lists.all.map(card),
    );
    expect(archiveListRows(lists, 'all', 'coman', true)).toEqual([
      card(lists.open[0]),
      card(lists.archive[1]),
    ]);
  });

  it('shows the archive as a state of the list: no head that a message for no hits would stand above', () => {
    expect(archiveListRows(lists, 'archive', '', true)).toEqual([
      card(lists.archive[0]),
      card(lists.archive[1]),
    ]);
    expect(archiveListRows(lists, 'archive', 'zass', true)).toEqual([
      card(lists.archive[0]),
    ]);
    expect(archiveListRows(lists, 'archive', 'eur', true)).toEqual([]);
  });
});

describe('nameMatching', () => {
  const mills = [{ name: 'Mahlkönig EK43' }, { name: 'Niche Zero' }];

  it('finds grinders by a word of their name, umlauts spelled out', () => {
    expect(nameMatching(mills, 'mahlkoenig').map((one) => one.name)).toEqual([
      'Mahlkönig EK43',
    ]);
    expect(nameMatching(mills, 'zer').map((one) => one.name)).toEqual([
      'Niche Zero',
    ]);
    expect(nameMatching(mills, '  ')).toEqual(mills);
  });
});
