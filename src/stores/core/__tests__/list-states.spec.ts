import {
  isStartStates,
  shownStates,
  StateHead,
  stateHeadWords,
  underStateHeads,
  withoutState,
} from '../list-states';

type State = 'open' | 'frozen' | 'archive';

const ORDER: readonly State[] = ['open', 'frozen', 'archive'];
const START: readonly State[] = ['open'];

interface Row {
  readonly key: string;
  readonly head?: StateHead<State>;
}

const rows = (...keys: string[]): Row[] => keys.map((key) => ({ key }));

describe('list-states', () => {
  it('keeps the states ticked that the list offers, in the order of the groups', () => {
    expect(
      shownStates<State>(['archive', 'open'], ORDER, ORDER, START),
    ).toEqual(['open', 'archive']);
    expect(
      shownStates<State>(
        ['archive', 'frozen'],
        ['open', 'frozen'],
        ORDER,
        START,
      ),
    ).toEqual(['frozen']);
  });

  it('shows the start when no state ticked is offered', () => {
    expect(shownStates<State>(['archive'], ['open'], ORDER, START)).toEqual([
      'open',
    ]);
    expect(shownStates<State>([], ORDER, ORDER, START)).toEqual(['open']);
  });

  it('knows the start, also with none ticked', () => {
    expect(isStartStates<State>([], START)).toBeTrue();
    expect(isStartStates<State>(['open'], START)).toBeTrue();
    expect(isStartStates<State>(['archive'], START)).toBeFalse();
    expect(isStartStates<State>(['open', 'archive'], START)).toBeFalse();
  });

  it('takes a state away and falls back to the start after the last', () => {
    expect(withoutState<State>(['open', 'archive'], 'open', START)).toEqual([
      'archive',
    ]);
    expect(withoutState<State>(['archive'], 'archive', START)).toEqual([
      'open',
    ]);
  });

  it('names the head of each state, said with the count it shows', () => {
    expect(
      stateHeadWords<State>(
        [{ key: 'a1', head: { state: 'archive', count: 7 } }, { key: 'a2' }],
        ['open', 'archive'],
        (state) => state.toUpperCase(),
        (count) => `${count} beans`,
      ),
    ).toEqual({
      open: { label: 'OPEN', say: 'OPEN, 0 beans' },
      archive: { label: 'ARCHIVE', say: 'ARCHIVE, 7 beans' },
    } as ReturnType<typeof stateHeadWords<State>>);
  });

  describe('underStateHeads', () => {
    it('heads the first row of each state when several show, counting its rows', () => {
      const shown = underStateHeads(
        { open: rows('o1', 'o2'), frozen: [], archive: rows('a1') },
        ORDER,
      );
      expect(shown.map((row) => [row.key, row.head])).toEqual([
        ['o1', { state: 'open', count: 2 }],
        ['o2', undefined],
        ['a1', { state: 'archive', count: 1 }],
      ]);
    });

    it('keeps the rows of one state as they are, without a head', () => {
      const open = rows('o1', 'o2');
      const shown = underStateHeads({ open, frozen: [], archive: [] }, ORDER);
      expect(shown).toBe(open);
      expect(
        underStateHeads({ open: [], frozen: [], archive: [] }, ORDER),
      ).toEqual([]);
    });
  });
});
