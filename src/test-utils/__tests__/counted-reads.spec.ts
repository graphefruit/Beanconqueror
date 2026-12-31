import { countedReads } from '../counted-reads';

describe('countedReads', () => {
  const WALKS: Record<string, (list: string[]) => unknown> = {
    'a copy': (list) => [...list],
    'filter()': (list) => list.filter((entry) => entry === 'b'),
    'reduce()': (list) => list.reduce((text, entry) => text + entry, ''),
    'an index': (list) => [0, 1, 2].map((i) => list[i]),
  };
  for (const [name, walk] of Object.entries(WALKS)) {
    it(`counts each entry that ${name} takes, once for every walk`, () => {
      const { list, reads } = countedReads(['a', 'b', 'c']);
      walk(list);
      expect(reads()).toBe(3);
      walk(list);
      expect(reads()).toBe(6);
    });
  }

  it('gives the list as it is, and counts nothing for its length', () => {
    const entries = ['a', 'b', 'c'];
    const { list, reads } = countedReads(entries);
    expect([Array.isArray(list), list.length, reads()]).toEqual([true, 3, 0]);
    expect(list).toEqual(entries);
  });
});
