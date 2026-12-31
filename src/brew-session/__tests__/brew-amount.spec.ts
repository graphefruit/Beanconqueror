import { STEADY_POUR, weighed } from './brew-in-numbers';
import { BrewSessionDriver, Recording } from './brew-session-driver';
import { RecordedScale } from './recorded-devices';
import espresso from './recordings/espresso.json';
import { useBrewSession } from './use-brew-session';

/**
 * What a brew keeps as its amount when its weights end, which is nearly always
 * in the middle of a second: with "Done", with a scale that is lost, or as the
 * coffee stops flowing.
 */
describe('The amount of a brew', () => {
  let driver: BrewSessionDriver;
  const { test, openPourOver, startEspresso, phase } = useBrewSession(
    (own) => (driver = own),
  );

  const start = async () => {
    await openPourOver();
    await driver.press('start');
  };
  const amount = () => driver.result().brew.brew_quantity;
  /** Pours until `ms` and taps "Done". */
  const doneAfter = async (ms: number, pour: Recording = STEADY_POUR) => {
    await start();
    await driver.play(pour, { to: ms });
    await driver.press('finish');
    return amount();
  };

  test('is the weight at "Done"', async () => {
    expect(await doneAfter(10_650)).toBe(53);
  });

  test('is the weight at "Done" also within the first second', async () => {
    expect(await doneAfter(650)).toBe(3);
  });

  for (const ms of [15_450, 15_950, 16_250]) {
    test(`stays as it was when the server is lifted before a "Done" after ${ms} ms`, async () => {
      const lifted = weighed(20, (second) =>
        second < 15.4 ? 5 * second : second < 15.5 ? 40 : -300,
      );
      expect(await doneAfter(ms, lifted)).toBe(75);
    });
  }

  for (const grams of [30, 500]) {
    test(`stays as it was when ${grams} g are put on the scale right before "Done"`, async () => {
      const loaded = weighed(20, (second) =>
        second < 15.4 ? 5 * second : 5 * second + grams,
      );
      expect(await doneAfter(15_650, loaded)).toBe(75);
    });
  }

  for (const [doing, ms] of [
    ['presses on', 15_450],
    ['lets go of', 15_550],
  ] as const) {
    test(`stays as it was when a hand ${doing} the scale at "Done"`, async () => {
      const pressure = new Map([
        [15.4, 40],
        [15.5, 20],
      ]);
      const touched = weighed(
        20,
        (second) => 5 * second + (pressure.get(second) ?? 0),
      );
      expect(await doneAfter(ms, touched)).toBe(75);
    });
  }

  test('stays as it was when an espresso ends because its cup is lifted', async () => {
    await startEspresso();
    // The cup is pressed down first, and held 34.3 g.
    await driver.play(espresso);
    expect(phase()).toBe('done');
    expect(driver.result().brew.brew_beverage_quantity).toBe(33.6);
  });

  it('is the last weight of a scale that is lost, unless another one is entered', async () => {
    await start();
    await driver.play(STEADY_POUR, { to: 10_650 });
    await driver.disconnectScale();
    expect(amount()).toBe(53);

    await driver.enter('waterQuantity', '250');
    await driver.press('finish');
    expect(await driver.shown('waterQuantity')).toBe('250');
  });

  it('stays as somebody types it into the brew that runs, until the scale shows another weight', async () => {
    const scale = new RecordedScale();
    await openPourOver({ scale });
    await driver.press('start');
    scale.put({ brew: 50 });
    await driver.wait(3000);
    expect(amount()).toBe(50);

    await driver.enter('waterQuantity', '55');
    await driver.wait(3000);
    expect(await driver.shown('waterQuantity')).toBe('55');

    scale.put({ brew: 60 });
    await driver.wait(2000);
    expect(amount()).toBe(60);
  });

  it('stays as it was corrected when the brew goes on by mistake', async () => {
    await doneAfter(10_650);
    await driver.enter('waterQuantity', '55');
    await driver.press('resume');
    await driver.press('finish');
    expect(await driver.shown('waterQuantity')).toBe('55');
  });
});
