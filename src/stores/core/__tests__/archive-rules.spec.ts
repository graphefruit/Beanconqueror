import {
  archiveLists,
  byName,
  canMerge,
  isArchived,
  nameOrder,
} from '../archive-rules';

describe('archive rules', () => {
  const entry = (name: string | undefined, finished?: unknown) => ({
    name,
    finished,
  });

  describe('byName', () => {
    it('returns a copy by name in the order of the language, no name first', () => {
      const stored = [entry('Zassenhaus'), entry('Ålänning'), entry(undefined)];
      const sorted = byName(stored);
      expect(sorted.map((e) => e.name)).toEqual([
        undefined,
        'Ålänning',
        'Zassenhaus',
      ]);
      expect(stored.map((e) => e.name)).toEqual([
        'Zassenhaus',
        'Ålänning',
        undefined,
      ]);
    });

    it('orders by the comparator nameOrder', () => {
      expect(nameOrder(entry('a'), entry('b'))).toBeLessThan(0);
      expect(nameOrder(entry(undefined), entry(''))).toBe(0);
    });
  });

  describe('isArchived', () => {
    it('counts only a real true, not a damaged flag', () => {
      expect(isArchived(entry('A', true))).toBeTrue();
      for (const damaged of ['true', 1, 'yes', false, undefined, null]) {
        expect(isArchived(entry('A', damaged)))
          .withContext(`${damaged}`)
          .toBeFalse();
      }
    });
  });

  describe('archiveLists', () => {
    const stored = [
      entry('Comandante', true),
      entry('Baratza', false),
      entry('Damaged', 'yes'),
      entry('Ancient', undefined),
    ];

    it('splits by the given rule, each list by name', () => {
      const lists = archiveLists(stored, (e) => e.finished === true);
      expect(lists.open.map((e) => e.name)).toEqual([
        'Ancient',
        'Baratza',
        'Damaged',
      ]);
      expect(lists.archive.map((e) => e.name)).toEqual(['Comandante']);
    });

    it('keeps a truthy rule apart from the strict one', () => {
      const lists = archiveLists(stored, (e) => !!e.finished);
      expect(lists.open.map((e) => e.name)).toEqual(['Ancient', 'Baratza']);
      expect(lists.archive.map((e) => e.name)).toEqual([
        'Comandante',
        'Damaged',
      ]);
    });
  });

  describe('canMerge', () => {
    const stored = (uuid: string, finished = false) => ({
      name: uuid,
      finished,
      config: { uuid },
    });
    const lists = (entries: readonly ReturnType<typeof stored>[]) =>
      archiveLists(entries, (e) => e.finished);

    it('needs two current entries', () => {
      expect(canMerge([stored('a'), stored('b')], new Set(), lists)).toBeTrue();
      expect(canMerge([stored('a')], new Set(), lists)).toBeFalse();
    });

    it('leaves out archived entries', () => {
      expect(
        canMerge([stored('a'), stored('b', true)], new Set(), lists),
      ).toBeFalse();
    });

    it('leaves out entries hidden while their deletion can be undone', () => {
      expect(
        canMerge(
          [stored('a'), stored('b'), stored('c')],
          new Set(['b', 'c']),
          lists,
        ),
      ).toBeFalse();
      expect(
        canMerge(
          [stored('a'), stored('b'), stored('c')],
          new Set(['c']),
          lists,
        ),
      ).toBeTrue();
    });
  });
});
