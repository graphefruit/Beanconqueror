import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { BrewSessionDriver } from './brew-session-driver';
import { MeticulousStub, SanremoStub } from './machine-stubs';
import { useBrewSession } from './use-brew-session';

const IN_BROWSER = { inBrowser: true, scale: undefined } as const;

/** Where the app has no Bluetooth it makes readings up, so that a brew can be looked at all the same. */
describe('Brew session in a browser', () => {
  let driver: BrewSessionDriver;
  const { expectUnseen, startEspresso, awaitShot, openPourOver, pressures } =
    useBrewSession((own) => (driver = own));

  const brewFor = async (ms: number) => {
    await driver.wait(ms);
    await driver.press('finish');
  };
  const weights = () =>
    driver.result().flow.weight.map(({ actual_weight }) => actual_weight);
  /** How many weights, pressures and temperatures the graph has. */
  const samples = () => {
    const { weight, pressureFlow, temperatureFlow } = driver.result().flow;
    return [weight, pressureFlow, temperatureFlow].map(({ length }) => length);
  };

  it('is recorded with a weight, a pressure and a temperature ten times a second', async () => {
    await startEspresso(IN_BROWSER);
    await brewFor(5000);

    expect(samples()).toEqual([50, 50, 50]);
    expect(weights().every((grams, i, all) => i === 0 || grams > all[i - 1]))
      .withContext('it only rises')
      .toBeTrue();
    expect(driver.result().brew.brew_beverage_quantity).toBe(weights().at(-1));
  });

  it('has no pressure where it is no espresso', async () => {
    await openPourOver(IN_BROWSER);
    await driver.press('start');
    await brewFor(5000);

    expect(samples()).toEqual([50, 0, 50]);
    expect(driver.result().brew.brew_quantity).toBe(weights().at(-1));
  });

  it('takes from a machine what that measures', async () => {
    const machine = new SanremoStub({ bar: () => 6.5 });
    await startEspresso({ ...IN_BROWSER, machine });
    await brewFor(3000);

    expect(new Set(pressures())).toEqual(new Set([6.5]));
    expect(weights().length).withContext('made up').toBe(30);
  });

  it('takes no weight beside a machine that weighs the coffee', async () => {
    const machine = new MeticulousStub({
      profiles: { morning: 'Morning' },
      chosen: 'morning',
    });
    await startEspresso({ ...IN_BROWSER, machine });
    await brewFor(3000);

    const [weight, pressure] = samples();
    expect(weight).toBe(pressure);
  });

  it('measures nothing any more after "Done"', async () => {
    await startEspresso(IN_BROWSER);
    await brewFor(2000);
    const { flow } = driver.result();
    await driver.wait(2000);

    expect(driver.result().flow).toEqual(flow);
  });

  itKnownWrong(
    'goes on to measure after "Resume"',
    'nothing is made up any more',
    async () => {
      await startEspresso(IN_BROWSER);
      await brewFor(2000);
      await driver.press('resume');
      await driver.wait(2000);

      expect(samples()).toEqual([40, 40, 40]);
    },
  );

  itKnownWrong(
    'shows the weight that it makes up',
    'the tile and the live view say 0 g, as they ask the scale, which is not there',
    async () => {
      await startEspresso(IN_BROWSER);
      await brewFor(2000);

      expect(driver.result().live.weight).toBeGreaterThan(0);
    },
  );

  describe('that nobody goes on with', () => {
    beforeEach(() =>
      expectUnseen(
        jasmine.arrayContaining([jasmine.stringContaining('100 ms')]),
      ),
    );

    itKnownWrong(
      'measures nothing once it is left',
      'it goes on for ever',
      async () => {
        await startEspresso(IN_BROWSER);
        await driver.wait(2000);
        await driver.leave();

        expect(driver.running()).toEqual([]);
      },
    );

    itKnownWrong(
      'measures nothing any more once "Stop waiting" has ended the wait for its machine',
      'it goes on for ever',
      async () => {
        const machine = new SanremoStub({ mode: SanremoYOUMode.LISTENING });
        await awaitShot({ ...IN_BROWSER, machine });
        await driver.wait(2000);
        await driver.press('stopWaiting');
        await driver.wait(2000);

        expect(samples()).toEqual([0, 0, 0]);
      },
    );
  });
});
