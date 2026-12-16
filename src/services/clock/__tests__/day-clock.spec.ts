import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { Subject } from 'rxjs';

import { DayClock } from '../day-clock';

describe('DayClock', () => {
  let resume: Subject<void>;

  beforeEach(() => {
    jasmine.clock().install();
    // 14 December 2026, 23:50 local time.
    jasmine.clock().mockDate(new Date(2026, 11, 14, 23, 50));
    resume = new Subject<void>();
    TestBed.configureTestingModule({
      providers: [{ provide: Platform, useValue: { resume } }],
    });
  });

  afterEach(() => jasmine.clock().uninstall());

  it('moves on at midnight while the app runs', () => {
    const clock = TestBed.inject(DayClock);
    expect(new Date(clock.now()).getDate()).toBe(14);

    jasmine.clock().tick(9 * 60_000);
    expect(new Date(clock.now()).getDate()).toBe(14);
    jasmine.clock().tick(60_000 + 100);
    expect(new Date(clock.now()).getDate()).toBe(15);
    // And again a day later.
    jasmine.clock().tick(24 * 3_600_000);
    expect(new Date(clock.now()).getDate()).toBe(16);
  });

  it('reads the time again when the app comes back from the background', () => {
    const clock = TestBed.inject(DayClock);
    // A night in the background: timers did not run.
    jasmine.clock().mockDate(new Date(2026, 11, 15, 7, 0));
    expect(new Date(clock.now()).getDate()).toBe(14);
    resume.next();
    expect(new Date(clock.now()).getDate()).toBe(15);
  });
});
