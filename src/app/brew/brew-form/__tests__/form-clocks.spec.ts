import { computed, signal } from '@angular/core';

import type { ClockPace } from '../../../../brew-session/session-clock';
import {
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { FormClocks } from '../form-clocks';

const SECONDS: ClockPace = { tickMs: 1000, withMilliseconds: false };
const MILLISECONDS: ClockPace = { tickMs: 10, withMilliseconds: true };
const at = (seconds: number, milliseconds = 0) => ({ seconds, milliseconds });

describe('the clocks of the form of a brew', () => {
  const pace = signal(SECONDS);
  let clocks: FormClocks;

  beforeEach(() => {
    installFakeClock();
    pace.set(SECONDS);
    clocks = new FormClocks(pace);
  });

  afterEach(() => {
    clocks.dispose();
    uninstallFakeClock();
  });

  const pass = (ms: number) => jasmine.clock().tick(ms);

  it('tell the time of one that runs, counted on from what stood in its field', () => {
    clocks.press('mill_timer', 'start', at(8));
    pass(4300);

    expect(clocks.running()).toEqual({ mill_timer: at(12) });
  });

  it('tell it with its milliseconds where somebody wants them', () => {
    pace.set(MILLISECONDS);
    const shown = computed(() => clocks.running());
    clocks.press('brew_temperature_time', 'start', at(0));
    expect(shown()).toEqual({ brew_temperature_time: at(0) });
    pass(4000);
    expect(shown()).toEqual({ brew_temperature_time: at(4) });

    pass(300);

    // Between two seconds as well, as a brew has it that is saved or put aside then.
    expect(shown()).toEqual({ brew_temperature_time: at(4, 300) });
  });

  it('tell something new ten times a second at most, as the whole form follows', () => {
    pace.set(MILLISECONDS);
    let news = 0;
    const shown = computed(() => {
      news++;
      return clocks.running();
    });
    clocks.press('mill_timer', 'start', at(0));
    shown();
    news = 0;

    for (let i = 0; i < 100; i++) {
      pass(10);
      shown();
    }

    expect(news).toBeGreaterThan(5);
    expect(news).toBeLessThanOrEqual(10);
  });

  it('stand at the exact time, and tell nothing then', () => {
    pace.set(MILLISECONDS);
    clocks.press('mill_timer', 'start', at(0));
    pass(4370);

    clocks.press('mill_timer', 'pause', at(0));
    pass(5000);

    expect(clocks.now('mill_timer')).toEqual(at(4, 370));
    expect(clocks.running()).toEqual({});
  });

  it('go on with the part of a second that nobody sees', () => {
    clocks.press('mill_timer', 'start', at(0));
    for (let stretch = 0; stretch < 5; stretch++) {
      pass(1900);
      clocks.press('mill_timer', 'pause', at(0));
      pass(1000);
      // What stands in the field by now.
      clocks.press('mill_timer', 'start', clocks.now('mill_timer'));
    }
    clocks.press('mill_timer', 'pause', at(0));

    expect(clocks.now('mill_timer')).toEqual(at(9));
  });

  it('begin at the time that was typed or taken over since', () => {
    clocks.press('mill_timer', 'start', at(0));
    pass(3900);
    clocks.press('mill_timer', 'pause', at(0));

    clocks.press('mill_timer', 'start', at(10));
    pass(1000);

    expect(clocks.running()).toEqual({ mill_timer: at(11) });
  });

  it('count no more once their form is gone', () => {
    clocks.press('mill_timer', 'start', at(0));
    clocks.dispose();
    clocks.press('mill_timer', 'start', at(0));
    pass(3000);

    expect(clocks.now('mill_timer')).toEqual(at(0));
  });
});
