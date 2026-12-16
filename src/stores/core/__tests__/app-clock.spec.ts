import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { AppClock } from '../app-clock';

const NOW = new Date(2026, 2, 1, 12, 0, 0).getTime();
const MINUTE = 60_000;

describe('AppClock', () => {
  beforeEach(() => {
    jasmine.clock().install().mockDate(new Date(NOW));
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    jasmine.clock().uninstall();
  });

  it('takes the time once a minute', () => {
    const clock = TestBed.inject(AppClock);
    expect(clock.now()).toBe(NOW);

    jasmine.clock().tick(MINUTE - 1);
    expect(clock.now()).toBe(NOW);

    jasmine.clock().tick(1);
    expect(clock.now()).toBe(NOW + MINUTE);
  });

  it('stops in the background and takes the time when the app resumes', () => {
    const clock = TestBed.inject(AppClock);
    const platform = TestBed.inject(Platform);

    platform.pause.next();
    jasmine.clock().tick(5 * MINUTE + 30_000);
    expect(clock.now()).toBe(NOW);

    platform.resume.next();
    expect(clock.now()).toBe(NOW + 5.5 * MINUTE);

    jasmine.clock().tick(MINUTE);
    expect(clock.now()).toBe(NOW + 6.5 * MINUTE);
  });

  it('keeps a single minute timer when the app resumes twice', () => {
    const tick = spyOn(AppClock.prototype, 'tick').and.callThrough();
    TestBed.inject(AppClock);
    const platform = TestBed.inject(Platform);

    platform.resume.next();
    platform.resume.next();
    tick.calls.reset();
    jasmine.clock().tick(MINUTE);

    expect(tick).toHaveBeenCalledTimes(1);
  });

  it('takes the time on demand', () => {
    const clock = TestBed.inject(AppClock);
    jasmine.clock().tick(1_000);

    clock.tick();

    expect(clock.now()).toBe(NOW + 1_000);
  });

  it('stops its timer with the app', () => {
    const clock = TestBed.inject(AppClock);

    TestBed.resetTestingModule();
    jasmine.clock().tick(5 * MINUTE);

    expect(clock.now()).toBe(NOW);
  });
});
