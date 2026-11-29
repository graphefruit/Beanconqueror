import { TestBed } from '@angular/core/testing';

import { StatisticRangeStore } from '../statistic-range.store';

describe('StatisticRangeStore', () => {
  it('starts with all time and keeps the period chosen last', () => {
    const store = TestBed.inject(StatisticRangeStore);
    expect(store.range()).toEqual({ mode: 'ALL', start: null, end: null });

    store.set({ mode: 'LAST_MONTH', start: 1, end: 2 });

    expect(store.range()).toEqual({ mode: 'LAST_MONTH', start: 1, end: 2 });
  });
});
