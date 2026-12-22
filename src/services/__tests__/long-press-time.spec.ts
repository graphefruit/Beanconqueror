import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { Subject } from 'rxjs';

import { drainMicrotasks } from '../../test-utils/fake-clock';
import {
  LONG_PRESS_SOURCE,
  longPressMs,
  LongPressSource,
  LongPressTime,
} from '../long-press-time';

describe('longPressMs', () => {
  it('takes the time Android tells, which its accessibility settings change', () => {
    expect(longPressMs(400)).toBe(400);
    expect(longPressMs(1500)).toBe(1500);
  });

  it('is the standard of iOS, 0.5 s, where no time is told', () => {
    expect(longPressMs(undefined)).toBe(500);
    expect(longPressMs(0)).toBe(500);
    expect(longPressMs(Number.NaN)).toBe(500);
  });
});

describe('LongPressTime', () => {
  let resume: Subject<void>;

  function create(source: LongPressSource | null): LongPressTime {
    resume = new Subject<void>();
    TestBed.configureTestingModule({
      providers: [
        { provide: LONG_PRESS_SOURCE, useValue: source },
        { provide: Platform, useValue: { resume } },
      ],
    });
    return TestBed.inject(LongPressTime);
  }

  it('is 0.5 s on iOS and the web', () => {
    expect(create(null).ms()).toBe(500);
  });

  it('reads the time of Android at start and on every return', async () => {
    const longPressTimeout = jasmine
      .createSpy('longPressTimeout')
      .and.returnValues(
        Promise.resolve({ value: 400 }),
        Promise.resolve({ value: 1000 }),
      );
    const time = create({ longPressTimeout });
    await drainMicrotasks();
    expect(time.ms()).toBe(400);

    resume.next();
    await drainMicrotasks();
    expect(time.ms()).toBe(1000);
  });

  it('keeps the standard when Android cannot tell', async () => {
    const time = create({
      longPressTimeout: () => Promise.reject(new Error('not implemented')),
    });
    await drainMicrotasks();
    expect(time.ms()).toBe(500);
  });
});
