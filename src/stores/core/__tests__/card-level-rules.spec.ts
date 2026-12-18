import { ICardView } from '../../../interfaces/parameter/iCardView';
import {
  cardGroups,
  cardLevelAllowed,
  cardLevelAllTo,
  CardLevelChange,
  cardLevelHint,
  cardLevelKeys,
  cardLevelMoveAll,
  cardLevelMovedAll,
  cardLevelOf,
  cardLevelsBack,
  CardLevelSection,
  cardLevelSections,
  CardLevelSource,
  cardOrder,
  moveCardValue,
  setCardLevel,
} from '../card-level-rules';

type Key = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h' | 'i' | 'j';
const KEYS: readonly Key[] = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];

/** A card with `standard` switched on and `view` beside it. */
function source(
  standard: readonly Key[],
  view?: ICardView<Key>,
  more: Partial<CardLevelSource<Key>> = {},
): CardLevelSource<Key> {
  return {
    keys: KEYS,
    placed: [],
    standard: (key) => standard.includes(key),
    view,
    compactDefault: ['a'],
    detailedDefault: () => true,
    inForm: () => true,
    listed: () => true,
    ...more,
  };
}

const all = () => true;
const groupsOf = (card: CardLevelSource<Key>) =>
  Object.fromEntries(cardGroups(card));

describe('card level rules', () => {
  describe('as delivered', () => {
    it('takes the card switches as standard, compact the default value among them, detailed all others', () => {
      expect(groupsOf(source(['a', 'b']))).toEqual({
        a: 'compact',
        b: 'standard',
        c: 'detailed',
        d: 'detailed',
        e: 'detailed',
        f: 'detailed',
        g: 'detailed',
        h: 'detailed',
        i: 'detailed',
        j: 'detailed',
      });
    });

    it('leaves compact empty while its default value is not in standard', () => {
      expect(cardLevelKeys(source(['b', 'c']), 'compact', all)).toEqual({
        short: [],
        more: ['b', 'c'],
      });
    });

    it('leaves out of detailed what its default does not show', () => {
      const card = source(['a'], undefined, {
        detailedDefault: (key) => key === 'c',
      });
      expect(groupsOf(card)).toEqual(
        jasmine.objectContaining({ b: 'none', c: 'detailed' }),
      );
    });
  });

  describe('stored views', () => {
    it('takes stored compact and detailed values, unknown values left out', () => {
      const card = source(['a', 'b', 'c'], {
        compact: ['c', 'x' as Key],
        detailed: ['d'],
      });
      expect(groupsOf(card)).toEqual(
        jasmine.objectContaining({
          a: 'standard',
          b: 'standard',
          c: 'compact',
          d: 'detailed',
          e: 'none',
        }),
      );
    });

    it('lets the card switch win where an older version changed it', () => {
      // Switched off elsewhere, a compact value is no longer on the card;
      // switched on, a detailed one is standard.
      const card = source(['b', 'd'], { compact: ['a'], detailed: ['b', 'c'] });
      expect(groupsOf(card)).toEqual(
        jasmine.objectContaining({
          a: 'none',
          b: 'standard',
          c: 'detailed',
          d: 'standard',
        }),
      );
    });

    it('reads damaged stored views as delivered', () => {
      const card = source(['a'], {
        compact: 'a' as unknown as Key[],
        detailed: null,
        order: 5 as unknown as Key[],
      });
      expect(groupsOf(card)).toEqual(groupsOf(source(['a'])));
      expect(cardOrder(card)).toEqual([...KEYS]);
    });
  });

  describe('order', () => {
    it('keeps the order as delivered without an own one', () => {
      expect(cardOrder(source([]))).toEqual([...KEYS]);
    });

    it('puts fixed places first, then the own order, then values it does not name', () => {
      const card = source(
        [],
        { order: ['e', 'a', 'd', 'e', 'z' as Key] },
        {
          placed: ['a', 'b'],
        },
      );
      expect(cardOrder(card)).toEqual([
        'a',
        'b',
        'e',
        'd',
        'c',
        'f',
        'g',
        'h',
        'i',
        'j',
      ]);
    });
  });

  describe('values of a card', () => {
    const card = source(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], {
      compact: ['a', 'b', 'c'],
      detailed: ['i', 'j'],
    });

    it('shows two values in compact, open the rest of compact and then standard', () => {
      expect(cardLevelKeys(card, 'compact', all)).toEqual({
        short: ['a', 'b'],
        more: ['c', 'd', 'e', 'f'],
      });
    });

    it('shows compact and six of standard besides, open those over it and then detailed', () => {
      expect(cardLevelKeys(card, 'standard', all)).toEqual({
        short: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'],
        more: ['i', 'j'],
      });
      const over = source([...KEYS], { compact: ['a'], detailed: [] });
      expect(cardLevelKeys(over, 'standard', all)).toEqual({
        short: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'],
        more: ['i', 'j'],
      });
    });

    it('shows all in detailed and nothing more open', () => {
      expect(cardLevelKeys(card, 'detailed', all)).toEqual({
        short: [...KEYS],
        more: [],
      });
    });

    it('moves the next value up for one that is not shown', () => {
      const shown = (key: Key) => key !== 'a';
      expect(cardLevelKeys(card, 'compact', shown).short).toEqual(['b', 'c']);
    });

    it('keeps the place of a held value without one, and leaves it out open', () => {
      const shown = (key: Key) => key !== 'a' && key !== 'g';
      const held = (key: Key) => key === 'a' || key === 'g';
      expect(cardLevelKeys(card, 'compact', shown, { held })).toEqual({
        short: ['a', 'b'],
        more: ['c', 'd', 'e', 'f'],
      });
      expect(cardLevelKeys(card, 'standard', shown, { held })).toEqual({
        short: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'],
        more: ['i', 'j'],
      });
    });
  });

  describe('values shown elsewhere', () => {
    it('does not count a value an open card shows in its head', () => {
      const card = source(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
      const free = (key: Key) => key === 'c';
      expect(cardLevelKeys(card, 'compact', all).more).toEqual([
        'b',
        'c',
        'd',
        'e',
      ]);
      expect(cardLevelKeys(card, 'compact', all, { free }).more).toEqual([
        'b',
        'c',
        'd',
        'e',
        'f',
      ]);
    });
  });

  describe('editor', () => {
    it('lists each value in its group and counts its rows, those out of the form too', () => {
      const card = source(
        ['a', 'b', 'c'],
        { detailed: ['d'] },
        {
          inForm: (key) => key !== 'c',
          placed: ['b'],
        },
      );
      const sections = cardLevelSections(card);
      expect(sections.map((section) => section.group)).toEqual([
        'compact',
        'standard',
        'detailed',
        'none',
      ]);
      expect(sections[1]).toEqual({
        group: 'standard',
        rows: [
          { key: 'b', inForm: true, placed: true },
          { key: 'c', inForm: false, placed: false },
        ],
        // c counts out of the form too: switched on again, it fits.
        count: 2,
        // Compact has its own room beside the six.
        max: 6,
        full: false,
      });
      expect(sections.map((section) => section.count)).toEqual([1, 2, 1, 6]);
      expect(sections.map((section) => section.rows.length)).toEqual([
        1, 2, 1, 6,
      ]);
      expect(sections[3].max).toBeUndefined();
    });

    it('neither lists nor counts nor moves a value the editor does not offer', () => {
      const card = source(['a', 'b', 'c'], undefined, {
        inForm: (key) => key !== 'c',
        listed: (key) => key !== 'c',
      });
      const standard = cardLevelSections(card)[1];
      expect(standard.rows.map((row) => row.key)).toEqual(['b']);
      expect(standard.count).toBe(1);
      expect(cardLevelMoveAll(card, 'standard')).toEqual({
        standard: { b: false },
        view: {},
      });
    });

    it('holds back a value out of the form from a full view', () => {
      const card = source(['a', 'b', 'c', 'd', 'e', 'f', 'g'], undefined, {
        inForm: (key) => key !== 'f' && key !== 'h',
      });
      expect(cardLevelSections(card)[1].full).toBeTrue();
      expect(setCardLevel(card, 'h', 'standard')).toBeUndefined();
      const one = source(['a', 'b', 'c', 'd', 'e', 'f'], undefined, {
        inForm: (key) => key !== 'f' && key !== 'g',
      });
      expect(cardLevelSections(one)[1].full).toBeFalse();
      expect(setCardLevel(one, 'g', 'standard')).toBeDefined();
    });

    it('marks a view full at its limit and also above it, from before the limit', () => {
      const full = cardLevelSections(
        source(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'], {
          compact: ['a', 'b'],
        }),
      );
      expect(full.map((section) => section.full)).toEqual([
        true,
        true,
        false,
        false,
      ]);
      // Standard holds six of its own besides the two of compact.
      expect(full[1].count).toBe(7);
      expect(full[1].max).toBe(6);
      // The counts of the bug: six with compact read as six of six.
      const four = cardLevelSections(
        source(['a', 'b', 'c', 'd', 'e', 'f'], { compact: ['a', 'b'] }),
      );
      expect(four[1].count).toBe(4);
      expect(four[1].max).toBe(6);
      expect(four[1].full).toBeFalse();
    });

    it('says 0 and lists nothing in a view after all its values moved down', () => {
      const card = source(['a', 'b', 'c', 'd', 'e', 'f'], {
        compact: ['a', 'b'],
      });
      const moved = cardLevelMoveAll(card, 'standard');
      const after = source(['a', 'b'], { compact: ['a', 'b'] });
      expect(moved?.standard).toEqual({
        c: false,
        d: false,
        e: false,
        f: false,
      });
      const standard = cardLevelSections(after)[1];
      expect(standard.rows).toEqual([]);
      expect(standard.count).toBe(0);
      expect(standard.full).toBeFalse();
    });

    it('leaves standard its room while compact holds more than its own', () => {
      const card = source(['a', 'b', 'c', 'd', 'e', 'f', 'g'], {
        compact: ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
      });
      const [compact, standard] = cardLevelSections(card);
      expect(compact.full).toBeTrue();
      expect(standard.count).toBe(0);
      expect(standard.max).toBe(6);
      expect(standard.full).toBeFalse();
    });

    it('lets a value into a view only while that view has room', () => {
      const card = source(['a', 'b', 'c', 'd', 'e', 'f', 'g'], {
        compact: ['a'],
      });
      expect(cardLevelAllowed(card, 'h', 'standard')).toBeFalse();
      expect(cardLevelAllowed(card, 'h', 'compact')).toBeTrue();
      expect(cardLevelAllowed(card, 'b', 'compact')).toBeTrue();
      expect(cardLevelAllowed(card, 'a', 'standard')).toBeFalse();
      expect(cardLevelAllowed(card, 'b', 'none')).toBeTrue();
      expect(cardLevelAllowed(card, 'h', 'detailed')).toBeTrue();
      const compact = source(['a', 'b'], { compact: ['a', 'b'] });
      expect(cardLevelAllowed(compact, 'c', 'compact')).toBeFalse();
      expect(cardLevelAllowed(compact, 'c', 'standard')).toBeTrue();
    });
  });

  describe('changes', () => {
    it('writes only the card switch where the views as delivered still fit', () => {
      expect(setCardLevel(source(['a']), 'b', 'standard')).toEqual({
        standard: { b: true },
        view: {},
      });
    });

    it('writes compact when a value goes into it, in the order of the card', () => {
      expect(setCardLevel(source(['a', 'c']), 'c', 'compact')).toEqual({
        standard: {},
        view: { compact: ['a', 'c'] },
      });
      expect(setCardLevel(source([]), 'b', 'compact')).toEqual({
        standard: { b: true },
        view: { compact: ['b'] },
      });
    });

    it('writes an empty compact when its default value leaves it', () => {
      expect(setCardLevel(source(['a']), 'a', 'standard')).toEqual({
        standard: {},
        view: { compact: [] },
      });
    });

    it('writes detailed when a value leaves the card, so it does not fall back into detailed', () => {
      expect(setCardLevel(source(['a', 'b']), 'b', 'none')).toEqual({
        standard: { b: false },
        view: { detailed: ['c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'] },
      });
      expect(setCardLevel(source(['a']), 'c', 'none')?.view).toEqual({
        detailed: ['b', 'd', 'e', 'f', 'g', 'h', 'i', 'j'],
      });
    });

    it('takes the switch off when a value goes from standard to detailed', () => {
      expect(setCardLevel(source(['a', 'b']), 'b', 'detailed')).toEqual({
        standard: { b: false },
        view: {},
      });
    });

    it('changes nothing for the group a value is in or a full view', () => {
      expect(setCardLevel(source(['a']), 'a', 'compact')).toBeUndefined();
      const full = source(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
      expect(setCardLevel(full, 'h', 'standard')).toBeUndefined();
    });

    it('moves all shown values of a group one group down', () => {
      const card = source(['a', 'b', 'c'], { compact: ['a', 'b'] });
      expect(cardLevelMoveAll(card, 'compact')).toEqual({
        standard: {},
        view: { compact: [] },
      });
      expect(cardLevelMoveAll(card, 'standard')).toEqual({
        standard: { c: false },
        view: {},
      });
      expect(
        cardLevelMoveAll(source([], { detailed: ['d', 'e'] }), 'detailed'),
      ).toEqual({ standard: {}, view: { detailed: [] } });
    });

    it('moves a value out of the form with the others when all move down', () => {
      const card = source(['a', 'b', 'c'], undefined, {
        inForm: (key) => key !== 'c',
      });
      expect(cardLevelMoveAll(card, 'standard')).toEqual({
        standard: { b: false, c: false },
        view: {},
      });
      expect(
        cardLevelMoveAll(source([], { detailed: [] }), 'detailed'),
      ).toBeUndefined();
    });

    it('moves all values off the card into detailed, those out of the form too', () => {
      // a, b standard; c, d detailed; the rest off the card, h out of the form.
      const card = source(
        ['a', 'b'],
        { detailed: ['c', 'd'] },
        {
          inForm: (key) => key !== 'h',
        },
      );
      expect(cardLevelMovedAll(card, 'none')).toEqual([
        'e',
        'f',
        'g',
        'h',
        'i',
        'j',
      ]);
      expect(cardLevelMoveAll(card, 'none')).toEqual({
        standard: {},
        view: { detailed: ['c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'] },
      });
      expect(
        cardLevelMoveAll(
          source([], { detailed: [] }, { inForm: () => false }),
          'none',
        )?.view,
      ).toEqual({ detailed: [...KEYS] });
    });

    it('removes all of detailed, those out of the form too', () => {
      const card = source(
        [],
        { detailed: ['c', 'd'] },
        {
          inForm: (key) => key !== 'd',
        },
      );
      expect(cardLevelMovedAll(card, 'detailed')).toEqual(['c', 'd']);
      expect(cardLevelMoveAll(card, 'detailed')).toEqual({
        standard: {},
        view: { detailed: [] },
      });
    });

    it('takes back only the values brought from off the card', () => {
      const before = source(['a'], { detailed: ['b'] });
      const moved = cardLevelMovedAll(before, 'none');
      // After the move b went off the card by hand: it stays there.
      const after = source(['a'], { detailed: moved });
      expect(cardLevelsBack(after, before, moved)).toEqual({
        standard: {},
        view: { detailed: [] },
      });
    });

    it('moves a value among those of its group and keeps the others in place', () => {
      const card = source(['b', 'e'], { detailed: ['c', 'd'] });
      expect(moveCardValue(card, 'e', -1)).toEqual({
        standard: {},
        view: { order: ['a', 'e', 'c', 'd', 'b', 'f', 'g', 'h', 'i', 'j'] },
      });
      expect(moveCardValue(card, 'c', 1)?.view.order?.slice(0, 4)).toEqual([
        'a',
        'b',
        'd',
        'c',
      ]);
    });

    it('keeps stored values the card does not know, of another kind of method or a newer version', () => {
      const unknown = 'zz' as Key;
      expect(
        setCardLevel(
          source(['b', 'c'], { compact: [unknown, 'b'] }),
          'c',
          'compact',
        )?.view,
      ).toEqual({ compact: [unknown, 'b', 'c'] });
      expect(
        moveCardValue(source([], { order: ['b', unknown, 'a'] }), 'a', -1)
          ?.view,
      ).toEqual({
        order: ['a', unknown, 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'],
      });
    });

    it('moves a value several places within its group, the others closing up', () => {
      const card = source(['b', 'c', 'e', 'g']);
      // b, c, e, g are standard (a compact), the others detailed between them.
      expect(moveCardValue(card, 'b', 2)?.view.order).toEqual([
        'a',
        'c',
        'e',
        'd',
        'b',
        'f',
        'g',
        'h',
        'i',
        'j',
      ]);
      expect(moveCardValue(card, 'g', -3)?.view.order?.slice(0, 5)).toEqual([
        'a',
        'g',
        'b',
        'd',
        'c',
      ]);
      expect(moveCardValue(card, 'b', 4)).toBeUndefined();
      expect(moveCardValue(card, 'b', 0)).toBeUndefined();
    });

    it('takes back the values that moved down to their groups of before', () => {
      const before = source(['a', 'b', 'c'], { compact: ['a', 'b'] });
      expect(cardLevelMovedAll(before, 'compact')).toEqual(['a', 'b']);
      const after = source(['a', 'b', 'c'], { compact: [] });
      expect(cardLevelsBack(after, before, ['a', 'b'])).toEqual({
        standard: {},
        view: { compact: ['a', 'b'] },
      });
      expect(cardLevelsBack(before, before, ['a', 'b'])).toBeUndefined();
    });

    it('takes a value back only as far as a view has room now', () => {
      const before = source(['a', 'b', 'c'], { compact: ['a', 'b'] });
      // Compact went down; then c went into compact.
      const meanwhile = source(['a', 'b', 'c'], { compact: ['c'] });
      expect(cardLevelsBack(meanwhile, before, ['a', 'b'])).toEqual({
        standard: {},
        view: { compact: ['a', 'c'] },
      });
    });

    it('takes a value out of the form back only as far as a view has room now', () => {
      const offC = { inForm: (key: Key) => key !== 'c' };
      const before = source(['a', 'b', 'c'], undefined, offC);
      const moved = cardLevelMovedAll(before, 'standard');
      expect(moved).toEqual(['b', 'c']);
      // Meanwhile standard took five values: room for one.
      const meanwhile = source(['a', 'd', 'e', 'f', 'g', 'h'], undefined, offC);
      expect(cardLevelsBack(meanwhile, before, moved)).toEqual({
        standard: { b: true },
        view: {},
      });
    });

    it('takes back a view over its limit as it was', () => {
      const before = source(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
      const moved = cardLevelMovedAll(before, 'standard');
      const after = source(['a']);
      expect(cardLevelsBack(after, before, moved)?.standard).toEqual({
        b: true,
        c: true,
        d: true,
        e: true,
        f: true,
        g: true,
        h: true,
      });
    });

    it('leaves a value changed meanwhile where it is now', () => {
      const before = source(['a', 'b', 'c'], { compact: ['a', 'b'] });
      // Compact went down; then c was taken off the card.
      const meanwhile = source(['a', 'b'], { compact: [], detailed: [] });
      expect(cardLevelsBack(meanwhile, before, ['a', 'b'])).toEqual({
        standard: {},
        view: { compact: ['a', 'b'] },
      });
    });

    it('does not move a value at the end of its group or with a fixed place', () => {
      const card = source(['b', 'e'], undefined, { placed: ['a'] });
      expect(moveCardValue(card, 'b', -1)).toBeUndefined();
      expect(moveCardValue(card, 'e', 1)).toBeUndefined();
      expect(moveCardValue(card, 'a', 1)).toBeUndefined();
    });
  });

  it('names the group all values of a group go to', () => {
    expect(cardLevelAllTo('compact')).toBe('standard');
    expect(cardLevelAllTo('standard')).toBe('detailed');
    expect(cardLevelAllTo('detailed')).toBe('none');
    expect(cardLevelAllTo('none')).toBe('detailed');
  });

  it('reads the chosen view, the first view of the list without a valid one', () => {
    expect(cardLevelOf('compact', 'standard')).toBe('compact');
    expect(cardLevelOf('detailed', 'compact')).toBe('detailed');
    expect(cardLevelOf(null, 'standard')).toBe('standard');
    expect(cardLevelOf('none', 'standard')).toBe('standard');
    expect(cardLevelOf(null, 'compact')).toBe('compact');
  });

  describe('limits in every way', () => {
    /** `card` with `change` stored. */
    function applied(
      card: CardLevelSource<Key>,
      change: CardLevelChange<Key> | undefined,
    ): CardLevelSource<Key> {
      if (!change) {
        return card;
      }
      return {
        ...card,
        standard: (key) => change.standard[key] ?? card.standard(key),
        view: { ...card.view, ...change.view },
      };
    }
    const counts = (card: CardLevelSource<Key>) =>
      cardLevelSections(card).map((section) => section.count);

    const STANDARD = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
    const cases: {
      name: string;
      compact: Key[];
      standard: number;
      off?: Key;
      moved: Key[];
      after: number[];
    }[] = [
      {
        name: 'room for both',
        compact: ['a', 'b'],
        standard: 4,
        moved: ['a', 'b'],
        after: [0, 6, 4, 0],
      },
      {
        name: 'room for one',
        compact: ['a', 'b'],
        standard: 5,
        moved: ['a'],
        after: [1, 6, 3, 0],
      },
      {
        name: 'no room',
        compact: ['a', 'b'],
        standard: 6,
        moved: [],
        after: [2, 6, 2, 0],
      },
      {
        name: 'a value out of the form takes its place',
        compact: ['a', 'b'],
        standard: 5,
        off: 'c',
        moved: ['a'],
        after: [1, 6, 3, 0],
      },
      {
        name: 'compact over its limit, from before the limit',
        compact: ['a', 'b', 'c', 'd', 'e'],
        standard: 1,
        moved: ['a', 'b', 'c', 'd', 'e'],
        after: [0, 6, 4, 0],
      },
      {
        name: 'compact over its limit and standard near its own',
        compact: ['a', 'b', 'c', 'd'],
        standard: 3,
        moved: ['a', 'b', 'c'],
        after: [1, 6, 3, 0],
      },
    ];
    for (const one of cases) {
      it(`moves all of compact down only as far as standard has room: ${one.name}`, () => {
        const on = STANDARD.slice(
          0,
          one.compact.length + one.standard,
        ) as Key[];
        const card = source(
          on,
          { compact: one.compact },
          { inForm: (key) => key !== one.off },
        );
        expect(cardLevelMovedAll(card, 'compact')).toEqual(one.moved);
        const after = applied(card, cardLevelMoveAll(card, 'compact'));
        expect(counts(after)).toEqual(one.after);
        // Undo gives every view its values of before.
        const back = applied(
          after,
          cardLevelsBack(after, card, cardLevelMovedAll(card, 'compact')),
        );
        expect(counts(back)).toEqual(counts(card));
      });
    }

    it('lets nothing into a view over its limit and keeps all its values', () => {
      const card = source(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], {
        compact: [],
      });
      const standard = cardLevelSections(card)[1];
      expect([standard.count, standard.max, standard.full]).toEqual([
        8,
        6,
        true,
      ]);
      expect(setCardLevel(card, 'i', 'standard')).toBeUndefined();
      // One out still leaves it full.
      const one = applied(card, setCardLevel(card, 'h', 'detailed'));
      expect(cardLevelSections(one)[1].full).toBeTrue();
      expect(setCardLevel(one, 'i', 'standard')).toBeUndefined();
    });

    const notes: {
      name: string;
      standard: Key[];
      compact: Key[];
      off?: readonly Key[];
      group: 0 | 1;
      over: CardLevelSection<Key>['over'];
      /** How many a closed card in the view shows. */
      shown: number;
    }[] = [
      {
        name: 'standard over, all shown closed beside an empty compact',
        standard: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'],
        compact: [],
        group: 1,
        over: {
          key: 'CARD_LEVEL_OVER',
          params: { count: 8, max: 6, shown: 8, hidden: 0 },
        },
        shown: 8,
      },
      {
        name: 'standard over beside a full compact',
        standard: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'],
        compact: ['a', 'b'],
        group: 1,
        over: {
          key: 'CARD_LEVEL_OVER_HIDDEN_STANDARD',
          params: { count: 8, max: 6, shown: 8, hidden: 2 },
        },
        shown: 8,
      },
      {
        name: 'values out of the form are not counted as shown',
        standard: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'],
        compact: ['a', 'b'],
        off: ['c', 'd'],
        group: 1,
        over: {
          key: 'CARD_LEVEL_OVER',
          params: { count: 7, max: 6, shown: 7, hidden: 0 },
        },
        shown: 7,
      },
      {
        name: 'compact over',
        standard: ['a', 'b', 'c', 'd'],
        compact: ['a', 'b', 'c', 'd'],
        group: 0,
        over: {
          key: 'CARD_LEVEL_OVER_HIDDEN',
          params: { count: 4, max: 2, shown: 2, hidden: 2 },
        },
        shown: 2,
      },
      {
        name: 'a view at its limit',
        standard: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'],
        compact: ['a', 'b'],
        group: 1,
        over: undefined,
        shown: 8,
      },
    ];
    for (const one of notes) {
      it(`notes a view over its limit with the numbers the card shows: ${one.name}`, () => {
        const card = source(
          one.standard,
          { compact: one.compact },
          { inForm: (key) => !(one.off ?? []).includes(key) },
        );
        expect(cardLevelSections(card)[one.group].over).toEqual(one.over);
        // The closed card shows as many as the note says.
        const level = one.group === 0 ? 'compact' : 'standard';
        const inForm = (key: Key) => !(one.off ?? []).includes(key);
        expect(cardLevelKeys(card, level, inForm).short.length).toBe(one.shown);
      });
    }
  });

  describe('cardLevelHint', () => {
    it('names the values of compact after the head, or the head alone', () => {
      expect(cardLevelHint('compact', ['Rating'], 'en')).toEqual({
        key: 'CARD_LEVEL_COMPACT_HINT',
        params: { values: 'Rating' },
      });
      expect(cardLevelHint('compact', [], 'en')).toEqual({
        key: 'CARD_LEVEL_COMPACT_HINT_HEAD',
        params: {},
      });
    });

    it('counts the values of standard and names the first three', () => {
      expect(cardLevelHint('standard', ['A', 'B', 'C', 'D'], 'de')).toEqual({
        key: 'CARD_LEVEL_STANDARD_HINT_OTHER',
        params: { count: 4, values: 'A, B, C …' },
      });
      expect(cardLevelHint('standard', ['A'], 'de')).toEqual({
        key: 'CARD_LEVEL_STANDARD_HINT_ONE',
        params: { count: 1, values: 'A' },
      });
    });

    it('counts the values of detailed', () => {
      expect(cardLevelHint('detailed', ['A', 'B'], 'en')).toEqual({
        key: 'CARD_LEVEL_DETAILED_HINT_OTHER',
        params: { count: 2 },
      });
    });
  });
});
