import { detailGroups } from '../detail-groups';

describe('detailGroups', () => {
  const table = [
    ['recipe', ['dose', 'water', 'ratio']],
    ['grind', ['mill', 'size']],
    ['note', ['note']],
  ] as const;

  it('keeps the groups and their values in the order of the table', () => {
    expect(detailGroups(table, () => true)).toEqual([
      { id: 'recipe', keys: ['dose', 'water', 'ratio'] },
      { id: 'grind', keys: ['mill', 'size'] },
      { id: 'note', keys: ['note'] },
    ]);
  });

  it('leaves out values not shown and groups left empty', () => {
    const shown = new Set(['ratio', 'dose', 'note']);
    expect(detailGroups(table, (key) => shown.has(key))).toEqual([
      { id: 'recipe', keys: ['dose', 'ratio'] },
      { id: 'note', keys: ['note'] },
    ]);
  });

  it('has no group when nothing is shown', () => {
    expect(detailGroups(table, () => false)).toEqual([]);
  });
});
