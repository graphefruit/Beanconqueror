import { itKnownWrong } from '../../test-utils/known-wrong';
import { anEspresso, aPourOver, useBrewDriver } from './brew-cases';
import { weighed } from './brew-in-numbers';
import { BrewSessionDriver, ENDS_WHEN_DRY } from './brew-session-driver';
import { SanremoStub, START_P1, STOP_P1 } from './machine-stubs';
import filter from './recordings/filter.json';
import gap from './recordings/gap.json';
import stopAtWeight from './recordings/stop-at-weight.json';

/** What a brew keeps when it goes on after "Done" or after it ended by itself. */
describe('Brew session', () => {
  let driver: BrewSessionDriver;
  useBrewDriver((own) => (driver = own));

  const phase = () => driver.buttons().phase;

  describe('"Resume"', () => {
    it('goes on with graph, times and amount after a shot has ended, and neither starts nor stops the machine again', async () => {
      await driver.open(
        anEspresso({ machine: new SanremoStub({ stopAtWeight: 36 }) }),
      );
      await driver.press('start');
      await driver.play(stopAtWeight);
      expect(phase()).toBe('done');
      const ended = driver.result();

      await driver.wait(10_000);
      await driver.press('resume');
      await driver.play(weighed(8, (second) => Math.min(48, 38 + 2 * second)));
      const { brew, flow, toMachine } = driver.result();
      expect(flow.weight.slice(0, ended.flow.weight.length)).toEqual([
        ...ended.flow.weight,
      ]);
      expect(brew.coffee_first_drip_time).toBe(
        ended.brew.coffee_first_drip_time,
      );
      expect(brew.brew_beverage_quantity).toBe(48);
      expect(toMachine.map(([, command]) => command)).toEqual([
        START_P1,
        STOP_P1,
      ]);
      expect(phase()).withContext('dry once more').toBe('done');
    });

    it('keeps every pause with the graph', async () => {
      await driver.open(aPourOver());
      await driver.press('start');
      await driver.play(filter, { to: 10_000 });
      await driver.press('finish');
      await driver.wait(4000);
      await driver.press('resume');
      await driver.play(filter, { from: 10_000, to: 20_000 });
      await driver.press('finish');
      await driver.wait(6000);
      await driver.press('resume');
      await driver.play(filter, { from: 20_000, to: 25_000 });

      const { brew, flow } = driver.result();
      expect(flow.pauses).toEqual([
        { start: 9.999, duration: 4 },
        { start: 19.999, duration: 6 },
      ]);
      expect(brew.brew_time).toBe(25);
    });

    it('still takes the bloom time, once', async () => {
      await driver.open(aPourOver());
      await driver.press('start');
      await driver.play(filter, { to: 5000 });
      await driver.press('finish');
      await driver.press('resume');
      await driver.play(filter, { from: 5000, to: 12_000 });
      expect(driver.buttons().side).toEqual(['tare', 'bloom']);
      await driver.press('bloom');

      await driver.press('finish');
      await driver.press('resume');
      expect(driver.buttons().side).toEqual(['tare']);
      expect(driver.result().brew.coffee_blooming_time).toBe(12);
    });

    it('keeps what was entered after "Done"', async () => {
      await driver.open(aPourOver());
      await driver.press('start');
      await driver.play(filter, { to: 10_000 });
      await driver.press('finish');
      await driver.enter('note', 'Stopped too early');
      await driver.press('resume');
      await driver.play(filter, { from: 10_000, to: 15_000 });
      await driver.press('finish');
      expect(driver.result().brew.note).toBe('Stopped too early');
    });

    it('goes on ignoring the weight of the scale', async () => {
      await driver.open(
        aPourOver({
          settings: { bluetooth_scale_ignore_weight_button_active: true },
        }),
      );
      await driver.press('start');
      await driver.play(filter, { to: 20_000 });
      await driver.press('ignore');
      await driver.press('finish');
      const [{ actual_weight }] = driver.result().flow.weight.slice(-1);
      const { length } = driver.result().flow.weight;

      await driver.press('resume');
      await driver.play(filter, { from: 20_000, to: 25_000 });
      const since = driver.result().flow.weight.slice(length);
      expect(since.length).toBeGreaterThan(40);
      expect(new Set(since.map((sample) => sample.actual_weight))).toEqual(
        new Set([actual_weight]),
      );
    });

    itKnownWrong(
      'gives the coffee time to flow again after an espresso has ended by itself',
      'the first reading ends it anew, as the coffee stood still before',
      async () => {
        await driver.open(anEspresso({ settings: ENDS_WHEN_DRY }));
        await driver.press('start');
        await driver.play(gap);
        await driver.press('resume');
        await driver.wait(1000);
        expect(phase()).toBe('running');
      },
    );
  });
});
