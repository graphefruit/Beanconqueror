import {
  archiveListRows,
  byGroup,
  inGroups,
  ListGroups,
  nameMatching,
} from '../archive-list';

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
  };

  it('ends the current grinders with the row of the archive', () => {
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

  it('leaves the way to the archive to the card of a list with nothing else', () => {
    expect(archiveListRows({ ...lists, open: [] }, 'open', '', true)).toEqual(
      [],
    );
  });

  it('finds archived grinders, too, under their own head', () => {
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

describe('the groups of a list', () => {
  interface Part {
    readonly name: string;
    readonly use: string;
    readonly config: { readonly uuid: string };
  }
  const part = (name: string, use: string): Part => ({
    name,
    use,
    config: { uuid: name },
  });
  const groups: ListGroups<Part> = {
    title: 'Use',
    options: [
      { value: 'any', label: 'General' },
      { value: 'espresso', label: 'Espresso' },
    ],
    valueOf: (entry) => entry.use,
  };
  const parts = [
    part('Tamper', 'espresso'),
    part('Basket', 'espresso'),
    part('Scale', 'any'),
    part('Relic', 'gone'),
  ];
  const names = (some: readonly Part[]) => some.map((one) => one.name);

  it('keep the entries of those picked, or all of them', () => {
    expect(names(inGroups(parts, groups, ['any']))).toEqual(['Scale']);
    expect(inGroups(parts, groups, [])).toBe(parts);
    expect(inGroups(parts, undefined, ['any'])).toBe(parts);
  });

  it('order the entries, those of one group as they were', () => {
    expect(names(byGroup(parts, groups))).toEqual([
      'Relic',
      'Scale',
      'Tamper',
      'Basket',
    ]);
  });

  it('head their entries in that same order, and lose none', () => {
    const rows = archiveListRows(
      { open: parts, archive: [] },
      'open',
      '',
      true,
      groups,
    );

    expect(
      rows.flatMap((row) => (row.kind === 'card' ? [row.entry] : [])),
    ).toEqual(byGroup(parts, groups));
    expect(rows.filter((row) => row.kind === 'group')).toEqual([
      { kind: 'group', key: 'group-any', label: 'General', count: 1 },
      { kind: 'group', key: 'group-espresso', label: 'Espresso', count: 2 },
    ]);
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
