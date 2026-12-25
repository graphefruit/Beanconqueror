import { computed, signal } from '@angular/core';

import { keptView } from '../kept-view';

describe('a view whose parts are kept', () => {
  const dose = signal('18');
  const seconds = signal(0);
  const isCovered = signal(false);

  beforeEach(() => {
    dose.set('18');
    seconds.set(0);
    isCovered.set(false);
  });

  it('tells nobody anything new while it stays the same', () => {
    const view = keptView(() => ({ dose: dose(), isLong: seconds() > 30 }));
    let times = 0;
    const read = computed(() => {
      times++;
      return view().dose;
    });
    read();

    seconds.set(1);
    expect(read()).toBe('18');
    expect(times).toBe(1);

    dose.set('18.5');
    expect(read()).toBe('18.5');
    expect(times).toBe(2);
  });

  it('stands still while it is held, and is asked for nothing', () => {
    let asked = 0;
    const view = keptView(() => {
      asked++;
      return { seconds: seconds() };
    }, isCovered);
    const before = view();

    isCovered.set(true);
    seconds.set(12);
    expect(view()).toBe(before);
    expect(asked).toBe(1);

    isCovered.set(false);
    expect(view()).toEqual({ seconds: 12 });
  });

  it('has something to show also where it is held from the beginning', () => {
    isCovered.set(true);

    expect(keptView(() => dose(), isCovered)()).toBe('18');
  });
});
