import { sheetGroups, SheetOrder } from '../sheet-order';

const ORDER: SheetOrder<string> = {
  head: ['detail', 'edit'],
  byUse: ['main', 'often', 'seldom'],
  end: ['archive', 'delete'],
};

function roles(shown: string[]): string[][] {
  return sheetGroups(
    shown.map((role) => ({ role })),
    ORDER,
  ).map((group) => group.map((entry) => entry.role));
}

describe('sheetGroups', () => {
  it('puts opening and editing first, the rest by use, archiving and deleting last', () => {
    expect(
      roles(['delete', 'seldom', 'edit', 'archive', 'often', 'main', 'detail']),
    ).toEqual([
      ['detail', 'edit'],
      ['main', 'often', 'seldom'],
      ['archive', 'delete'],
    ]);
  });

  it('keeps an entry the order does not name, at the end of the middle', () => {
    expect(roles(['new', 'delete', 'often'])).toEqual([
      ['often', 'new'],
      ['delete'],
    ]);
  });

  it('leaves out empty groups and keeps the entries as given', () => {
    const entry = { role: 'often', count: 3 };

    expect(sheetGroups([entry], ORDER)).toEqual([[entry]]);
    expect(sheetGroups([], ORDER)).toEqual([]);
  });
});
