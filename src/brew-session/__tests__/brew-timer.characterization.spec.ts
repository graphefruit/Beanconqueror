import { itKnownWrong } from '../../test-utils/known-wrong';
import { anEspresso, aPourOver, useBrewDriver } from './brew-cases';
import { pressed } from './brew-in-numbers';
import { BrewSessionDriver } from './brew-session-driver';
import { SanremoStub, START_P1, STOP_P1 } from './machine-stubs';
import { RecordedPressure } from './recorded-devices';
import espresso from './recordings/espresso.json';
import filter from './recordings/filter.json';
import stopAtWeight from './recordings/stop-at-weight.json';

/** What the time of a brew counts from, and what the phone does to it meanwhile. */
describe('Brew session', () => {
  let driver: BrewSessionDriver;
  useBrewDriver((own) => (driver = own));

  const phase = () => driver.buttons().phase;
  const seconds = () => driver.result().brew.brew_time;

  describe('a timer without any device', () => {
    beforeEach(() => driver.open(aPourOver({ scale: undefined })));

    it('counts on from a time that was entered', async () => {
      await driver.enterTime(90);
      expect(await driver.shown('time')).toBe('1:30');

      await driver.press('start');
      await driver.wait(5000);
      expect(seconds()).toBe(95);
      expect(await driver.shown('time')).toBe('1:35');
    });

    it('goes on from a time that is entered while it runs', async () => {
      await driver.press('start');
      await driver.wait(5000);
      await driver.enterTime(60);
      await driver.wait(5000);
      expect(seconds()).toBe(65);
    });

    it('stands still while it pauses, and goes on from there', async () => {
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

  describe('the start delay beside a pressure sensor', () => {
    beforeEach(() =>
      driver.open(
        anEspresso({
          scale: undefined,
          pressure: new RecordedPressure(),
          settings: {
            brew_timer_start_delay_active: true,
            brew_timer_start_delay_time: 3,
            pressure_threshold_active: true,
          },
        }),
      ),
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
      await driver.open(aPourOver({ scale: undefined }));
      await driver.press('start');
      await driver.wait(5000);
      await driver.sleep(60_000);
      await driver.wait(1000);
      expect(seconds()).toBe(66);

      await driver.press('finish');
      expect(await driver.shown('time')).toBe('1:06');
    });

    it('is recorded on with what the scale shows by then', async () => {
      await driver.open(aPourOver());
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
      await driver.open(
        anEspresso({ machine: new SanremoStub({ stopAtWeight: 36 }) }),
      );
      await driver.press('start');
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.sleep(3000);
      await driver.play(stopAtWeight, { from: 23_000 });

      const { brew, toMachine } = driver.result();
      expect(toMachine.map(([, command]) => command)).toEqual([
        START_P1,
        STOP_P1,
      ]);
      expect(brew.brew_beverage_quantity).toBe(35.9);
      expect(phase()).toBe('done');
    });
  });
});
