import { itKnownWrong } from '../../test-utils/known-wrong';
import { least, rounded, weighed } from './brew-in-numbers';
import {
  BrewSessionDriver,
  ENDS_WHEN_DRY,
  Recording,
} from './brew-session-driver';
import { SanremoStub, START_P1, STOP_P1 } from './machine-stubs';
import { RecordedPressure } from './recorded-devices';
import filter from './recordings/filter.json';
import gap from './recordings/gap.json';
import stopAtWeight from './recordings/stop-at-weight.json';
import { useBrewSession } from './use-brew-session';

/** What a brew keeps when it goes on after "Done" or after it ended by itself. */
describe('Brew session', () => {
  let driver: BrewSessionDriver;
  const { openEspresso, openPourOver, phase, commands } = useBrewSession(
    (own) => (driver = own),
  );

  describe('"Resume"', () => {
    it('goes on with graph, times and amount after a shot has ended, and neither starts nor stops the machine again', async () => {
      await openEspresso({ machine: new SanremoStub({ stopAtWeight: 36 }) });
      await driver.press('start');
      await driver.play(stopAtWeight);
      expect(phase()).toBe('done');
      const ended = driver.result();

      await driver.wait(10_000);
      await driver.press('resume');
      await driver.play(weighed(8, (second) => Math.min(48, 38 + 2 * second)));
      const { brew, flow } = driver.result();
      expect(flow.weight.slice(0, ended.flow.weight.length)).toEqual([
        ...ended.flow.weight,
      ]);
      expect(brew.coffee_first_drip_time).toBe(
        ended.brew.coffee_first_drip_time,
      );
      expect(brew.brew_beverage_quantity).toBe(48);
      expect(commands()).toEqual([START_P1, STOP_P1]);
      expect(phase()).withContext('dry once more').toBe('done');
    });

    it('stops a shot that somebody has started again at the weight that is set by then', async () => {
      const machine = new SanremoStub({ stopAtWeight: 36 });
      await openEspresso({ machine });
      await driver.press('start');
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.press('finish');
      await driver.wait(3000);
      await driver.enter('stopWeightOfSanremo', '30');
      await driver.press('resume');
      machine.pressProgram(1);
      await driver.play(stopAtWeight, { from: 20_000 });
      expect(driver.result().toMachine.slice(2)).toEqual([[29788, STOP_P1]]);
    });

    it('keeps every pause with the graph', async () => {
      await openPourOver();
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
      await openPourOver();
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
      await openPourOver();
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
      await openPourOver({
        settings: { bluetooth_scale_ignore_weight_button_active: true },
      });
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

    it('does not end an espresso that was paused in the middle of a second', async () => {
      // On a scale with five weights a second, whose flow is worked out over
      // four fifths of one. More than the dose is in the cup by then.
      const coffee: Recording = {
        readings: weighed(25, (second) => 1.5 * second).readings.filter(
          (_, tenth) => tenth % 2 === 0,
        ),
      };
      await openEspresso();
      await driver.press('start');
      await driver.play(coffee, { to: 21_900 });
      await driver.press('finish');
      await driver.wait(8000);
      await driver.press('resume');
      await driver.play(coffee, { from: 21_900 });

      expect(phase()).toBe('running');
      const flows = driver
        .result()
        .flow.realtimeFlow.slice(50)
        .map(({ flow_value }) => rounded(flow_value));
      expect(least(flows)).toBeGreaterThan(0.5);
    });

    it('goes on after the pressure has ended an espresso, until that rises and falls once more', async () => {
      const pressure = new RecordedPressure();
      await openEspresso({
        scale: undefined,
        pressure,
        settings: {
          pressure_threshold_stop_shot_active: true,
          pressure_threshold_stop_shot_bar: 1,
        },
      });
      await driver.press('start');
      const press = async (bar: number, ms: number) => {
        pressure.put(bar);
        await driver.wait(ms);
      };
      await press(9, 12_000);
      await press(0.5, 500);
      expect(phase()).withContext('once it fell').toBe('done');

      await driver.press('resume');
      await press(0.5, 3000);
      expect(phase()).toBe('running');
      await press(9, 3000);
      await press(0.5, 500);
      expect(phase()).toBe('done');
    });

    itKnownWrong(
      'gives the coffee time to flow again after an espresso has ended by itself',
      'the first reading ends it anew, as the coffee stood still before',
      async () => {
        await openEspresso({ settings: ENDS_WHEN_DRY });
        await driver.press('start');
        await driver.play(gap);
        await driver.press('resume');
        await driver.wait(1000);
        expect(phase()).toBe('running');
      },
    );
  });
});
