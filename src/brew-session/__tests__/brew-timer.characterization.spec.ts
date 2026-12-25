import { itKnownWrong } from '../../test-utils/known-wrong';
import { pressed } from './brew-in-numbers';
import { BrewSessionDriver } from './brew-session-driver';
import { SanremoStub, START_P1, STOP_P1 } from './machine-stubs';
import { RecordedPressure } from './recorded-devices';
import espresso from './recordings/espresso.json';
import filter from './recordings/filter.json';
import stopAtWeight from './recordings/stop-at-weight.json';
import { useBrewSession } from './use-brew-session';

/** What the time of a brew counts from, and what the phone does to it meanwhile. */
describe('Brew session', () => {
  let driver: BrewSessionDriver;
  const { test, openEspresso, openPourOver, phase, commands } = useBrewSession(
    (own) => (driver = own),
  );

  const seconds = () => driver.result().brew.brew_time;

  describe('a timer without any device', () => {
    beforeEach(() => openPourOver({ scale: undefined }));

    it('counts on from a time that was entered', async () => {
      await driver.enterTime('time', 90);
      expect(await driver.shown('time')).toBe('1:30');

      await driver.press('start');
      await driver.wait(5000);
      expect(seconds()).toBe(95);
      expect(await driver.shown('time')).toBe('1:35');
    });

    it('goes on from a time that is entered while it runs', async () => {
      await driver.press('start');
      await driver.wait(5000);
      await driver.enterTime('time', 60);
      await driver.wait(5000);
      expect(seconds()).toBe(65);
    });

    test('stands still while it pauses, and goes on from there', async () => {
      await driver.press('start');
      await driver.wait(5000);
      await driver.press('finish');
      await driver.wait(10_000);
      expect(seconds()).toBe(5);

      await driver.press('resume');
      await driver.wait(3000);
      expect(seconds()).toBe(8);
      expect(phase()).toBe('running');
    });
  });

  for (const { counts, brew_milliseconds, times } of [
    {
      counts: 'whole seconds',
      brew_milliseconds: false,
      times: [
        [20, 0],
        [25, 0],
      ],
    },
    {
      counts: 'milliseconds',
      brew_milliseconds: true,
      times: [
        [20, 30],
        [25, 60],
      ],
    },
  ]) {
    it(`a brew that stops before the tick of its last second is stored with it, also after a pause (${counts})`, async () => {
      await openPourOver({ settings: { brew_milliseconds } });
      await driver.press('start');
      for (const [i, wait] of [19_950, 4950].entries()) {
        await driver.wait(wait);
        // The phone is held up when the tick is due.
        await driver.sleep(80);
        await driver.press('finish');
        const { brew_time, brew_time_milliseconds } = driver.result().brew;
        expect([brew_time, brew_time_milliseconds]).toEqual(times[i]);
        await driver.press('resume');
      }

      await driver.press('finish');
      await driver.press('save');
      const [{ brew, flow }] = driver.result().brews;
      expect(brew.brew_time).toBe(25);
      expect(flow.pauses.map(({ start }) => Math.round(start))).toEqual([
        20, 25,
      ]);
    });
  }

  describe('the start delay beside a pressure sensor', () => {
    beforeEach(() =>
      openEspresso({
        scale: undefined,
        pressure: new RecordedPressure(),
        settings: {
          brew_timer_start_delay_active: true,
          brew_timer_start_delay_time: 3,
          pressure_threshold_active: true,
        },
      }),
    );

    it('is left out when the pressure starts the brew', async () => {
      await driver.play({ pressure: espresso.pressure }, { to: 8000 });
      expect(phase()).toBe('running');
      expect(driver.result().waits).toEqual([]);
    });

    itKnownWrong(
      'is over at once when the pressure rises while it counts down',
      'the shot already runs, but its time and its graph begin only after the last second',
      async () => {
        await driver.tap('start');
        await driver.play(pressed(1, () => 9));
        expect(phase()).toBe('running');
        // Nobody can leave the form before the message with the seconds goes.
        await driver.wait(3000);
      },
    );
  });

  describe('a brew while the app is held in the background', () => {
    it('shows the time that has gone by once the app is back', async () => {
      await openPourOver({ scale: undefined });
      await driver.press('start');
      await driver.wait(5000);
      await driver.sleep(60_000);
      await driver.wait(1000);
      expect(seconds()).toBe(66);

      await driver.press('finish');
      expect(await driver.shown('time')).toBe('1:06');
    });

    it('is recorded on with what the scale shows by then', async () => {
      await openPourOver();
      await driver.press('start');
      await driver.play(filter, { to: 30_000 });
      await driver.sleep(20_000);
      await driver.play(filter, { from: 50_000, to: 70_000 });
      await driver.press('finish');

      const { brew, flow } = driver.result();
      expect(flow.weight.map((sample) => sample.actual_weight)).toEqual(
        filter.readings
          .filter(([ms]) => ms < 30_000 || (ms >= 50_000 && ms < 70_000))
          .map(([, grams]) => grams),
      );
      expect(brew.brew_time).toBe(70);
      expect(flow.pauses).toBeUndefined();
    });

    it('is stopped at its weight all the same when the app is back in time', async () => {
      await openEspresso({ machine: new SanremoStub({ stopAtWeight: 36 }) });
      await driver.press('start');
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.sleep(3000);
      await driver.play(stopAtWeight, { from: 23_000 });

      const { brew } = driver.result();
      expect(commands()).toEqual([START_P1, STOP_P1]);
      expect(brew.brew_beverage_quantity).toBe(35.9);
      expect(phase()).toBe('done');
    });
  });
});
