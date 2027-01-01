import { TestBed } from '@angular/core/testing';

import { AppClock } from '../../../../stores/core/app-clock';
import { BrewSaveHarness } from '../../../../test-utils/brew-save-harness';
import { suspendFor } from '../../../../test-utils/fake-clock';

const MINUTE = 60_000;

describe('The time of a new brew in its form', () => {
  let world: BrewSaveHarness;

  beforeEach(async () => {
    world = new BrewSaveHarness();
    await world.start();
  });

  afterEach(() => world.close());

  it('is now, and the start once the timer runs', async () => {
    const openedAt = Date.now();
    await world.openNew();
    /** It is so many minutes after the form was opened, and nothing happened meanwhile. */
    const goTo = (minute: number) =>
      suspendFor(openedAt + minute * MINUTE - Date.now());
    const later = async (minute: number) => {
      goTo(minute);
      TestBed.inject(AppClock).tick();
      return Date.parse(await world.shownTime()) - openedAt;
    };
    expect(await later(3)).toBe(3 * MINUTE);

    goTo(5);
    await world.startTimer();

    expect(await later(7)).toBe(5 * MINUTE);
  });
});
