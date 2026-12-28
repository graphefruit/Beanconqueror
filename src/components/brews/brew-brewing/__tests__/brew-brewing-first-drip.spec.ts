import { weighed } from '../../../../brew-session/__tests__/brew-in-numbers';
import {
  TAKES_OVER_LAST,
  type BrewSessionDriver,
} from '../../../../brew-session/__tests__/brew-session-driver';
import { SanremoStub } from '../../../../brew-session/__tests__/machine-stubs';
import { useBrewSession } from '../../../../brew-session/__tests__/use-brew-session';
import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { IBrew } from '../../../../interfaces/brew/iBrew';

/**
 * A first drip that the form took over from the last brew belongs to another shot, and the
 * timer offers no button for it where the scale finds it again.
 */
describe('BrewBrewingComponent with the first drip of the last brew', () => {
  let driver: BrewSessionDriver;
  const { openEspresso, openPourOver, awaitShot } = useBrewSession(
    (own) => (driver = own),
  );
  const LAST = {
    settings: { ...TAKES_OVER_LAST, brew_milliseconds: true },
    before: {
      coffee_first_drip_time: 8,
      coffee_first_drip_time_milliseconds: 300,
    } as Partial<IBrew>,
  };
  const drip = () => {
    const { brew } = driver.result();
    return [
      brew.coffee_first_drip_time,
      brew.coffee_first_drip_time_milliseconds,
    ];
  };

  it('clears it when an espresso starts, until the scale finds the next one', async () => {
    await openEspresso(LAST);
    expect(drip()).toEqual([8, 300]);

    await driver.press('start');
    expect(drip()).toEqual([0, 0]);
    await driver.play(weighed(6, (second) => Math.max(0, second - 3)));
    expect(drip()[0]).toBeGreaterThan(2);
  });

  it('clears it as well when the shot begins at the machine', async () => {
    const machine = new SanremoStub({ mode: SanremoYOUMode.LISTENING });
    await awaitShot({ ...LAST, machine });
    expect(driver.state().phase).toBe('waiting');
    await driver.press('timer');
    expect(drip()).toEqual([0, 0]);
  });

  it('keeps it in a filter brew, where the app finds none itself', async () => {
    await openPourOver(LAST);
    await driver.press('start');
    expect(drip()).toEqual([8, 300]);
  });

  it('keeps it without a scale', async () => {
    await openEspresso({ ...LAST, scale: undefined });
    await driver.press('start');
    expect(drip()).toEqual([8, 300]);
  });
});
