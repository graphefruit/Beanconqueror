import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import {
  entersStatistics,
  StatisticRangeStore,
} from '../statistic-range.store';

describe('StatisticRangeStore', () => {
  it('starts with all time and keeps the period chosen last', () => {
    const store = TestBed.inject(StatisticRangeStore);
    expect(store.range()).toEqual({ mode: 'ALL', start: null, end: null });

    store.set({ mode: 'LAST_MONTH', start: 1, end: 2 });

    expect(store.range()).toEqual({ mode: 'LAST_MONTH', start: 1, end: 2 });
  });

  it('takes today anew with each period and each entering of a page', () => {
    jasmine.clock().install().mockDate(new Date('2026-03-31T12:00:00'));
    try {
      const store = TestBed.inject(StatisticRangeStore);
      const noon = store.now();
      jasmine.clock().tick(2 * 60 * 1000);
      expect(store.now()).toBe(noon);

      store.enter('/home/profile/statistic/brews');
      expect(store.now()).toBe(noon + 120);
      jasmine.clock().tick(60 * 1000);
      store.set({ mode: 'ALL', start: null, end: null });
      expect(store.now()).toBe(noon + 180);
    } finally {
      TestBed.resetTestingModule();
      jasmine.clock().uninstall();
    }
  });

  it('takes today anew when the day changes, also over a return of the app', () => {
    jasmine.clock().install().mockDate(new Date('2026-03-31T23:59:30'));
    try {
      const store = TestBed.inject(StatisticRangeStore);
      const platform = TestBed.inject(Platform);
      expect(store.now()).toBe(Date.parse('2026-03-31T23:59:30') / 1000);

      platform.pause.next();
      jasmine.clock().tick(8 * 60 * 60 * 1000);
      expect(store.now()).toBe(Date.parse('2026-03-31T23:59:30') / 1000);

      platform.resume.next();
      expect(store.now()).toBe(Date.parse('2026-04-01T00:00:00') / 1000);
    } finally {
      TestBed.resetTestingModule();
      jasmine.clock().uninstall();
    }
  });

  it('goes back to all time when the statistics are entered from outside', () => {
    const store = TestBed.inject(StatisticRangeStore);
    store.set({ mode: 'LAST_MONTH', start: 1, end: 2 });

    store.enter('/home/profile/statistic/beans');
    expect(store.range().mode).toBe('LAST_MONTH');

    store.enter('/home/profile');
    expect(store.range()).toEqual({ mode: 'ALL', start: null, end: null });

    store.set({ mode: 'THIS_YEAR', start: 1, end: 2 });
    store.enter('/home/dashboard');
    expect(store.range().mode).toBe('ALL');
  });

  describe('entersStatistics', () => {
    it('is true from the profile, from Home and from any other page', () => {
      expect(entersStatistics('/home/profile')).toBeTrue();
      expect(entersStatistics('/home/dashboard')).toBeTrue();
      expect(entersStatistics('/home/brews')).toBeTrue();
      expect(entersStatistics('/')).toBeTrue();
      expect(entersStatistics('/home/profile/statistics-help')).toBeTrue();
    });

    it('is false between the overview, its pages and their settings', () => {
      expect(entersStatistics('/home/profile/statistic')).toBeFalse();
      expect(entersStatistics('/home/profile/statistic/beans')).toBeFalse();
      expect(
        entersStatistics('/home/dashboard/statistic/brews/customize'),
      ).toBeFalse();
      expect(entersStatistics('/home/profile/statistic?x=1')).toBeFalse();
    });
  });
});
