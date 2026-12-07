import { toggled, without } from '../open-cards';

describe('open cards', () => {
  it('opens a card beside the open ones and closes only the one toggled', () => {
    const open = toggled(toggled(new Set(), 'A'), 'B');
    expect([...open]).toEqual(['A', 'B']);
    expect([...toggled(open, 'A')]).toEqual(['B']);
    expect([...open]).toEqual(['A', 'B']);
  });

  it('drops a card that has left the list and keeps the set otherwise', () => {
    const open = new Set(['A', 'B']);
    expect([...without(open, 'A')]).toEqual(['B']);
    expect(without(open, 'C')).toBe(open);
  });
});
