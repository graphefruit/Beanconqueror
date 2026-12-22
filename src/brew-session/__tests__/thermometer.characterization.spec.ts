import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { BleScale } from './ble-scales';
import { BleThermometer } from './ble-sensors';
import { inNumbers, weighed } from './brew-in-numbers';
import { BrewSessionDriver, BrewSetup } from './brew-session-driver';
import { withDriver } from './with-driver';

const { POUR_OVER } = PREPARATION_STYLE_TYPE;

/** "Start by temperature" is on, at the 92 degrees of a new installation. */
const STARTS_WHEN_HOT = { temperature_threshold_active: true };

/** The app only reads a thermometer; what it reads here comes through the driver. */
describe('A thermometer in a brew', () => {
  let driver: BrewSessionDriver;
  withDriver((made) => (driver = made));

  let thermometer: BleThermometer;

  beforeEach(() => {
    thermometer = new BleThermometer();
  });

  const open = (setup: Partial<BrewSetup> = {}) =>
    driver.open({
      mode: 'form',
      style: POUR_OVER,
      devices: { thermometer },
      ...setup,
    });
  const phase = () => driver.buttons().phase;
  const degrees = () =>
    driver
      .result()
      .flow.temperatureFlow.map(({ actual_temperature }) => actual_temperature);

  it('is recorded by a filter brew without another device', async () => {
    await open();
    await driver.press('start');
    // Half a degree cooler every second.
    for (let second = 0; second < 30; second++) {
      thermometer.put(94 - second / 2);
      await driver.wait(1000);
    }

    const { brew, flow } = driver.result();
    expect(phase()).toBe('running');
    expect(brew.brew_time).toBe(30);
    expect([degrees()[0], degrees().at(-1)]).toEqual([94, 79.5]);
    expect(inNumbers(flow)).toEqual({
      temperatureTime: [300, 881932.45],
      temperature: [300, 3804387.5],
    });
  });

  it('is recorded beside the weight of a scale, and only while the brew runs', async () => {
    const scale = new BleScale();
    await open({ devices: { thermometer, scale } });
    thermometer.put(94);
    await driver.wait(1000);
    await driver.press('start');
    await driver.play(weighed(2, (second) => 5 * second));
    await driver.wait(1000);
    const { length } = degrees();
    expect(length).toBeGreaterThan(8);
    expect(driver.result().flow.weight.length).toBe(30);

    await driver.press('finish');
    await driver.wait(1000);
    expect(degrees().length).toBe(length);
  });

  it('is recorded on when it comes back in a brew', async () => {
    await open();
    thermometer.put(94);
    await driver.press('start');
    await driver.wait(2000);
    thermometer.switchOff();
    await driver.wait(3000);
    expect(degrees().length).toBe(20);

    thermometer.switchOn();
    await driver.wait(2000);
    expect(phase()).toBe('running');
    expect(degrees().length).toBe(40);
    expect(driver.result().brew.brew_time).toBe(7);
  });

  describe('that starts the brew', () => {
    it('does so once it is hot enough, with the scale tared before', async () => {
      const scale = new BleScale();
      await open({
        devices: { thermometer, scale },
        settings: STARTS_WHEN_HOT,
      });
      scale.put({ vessel: 250 });
      thermometer.put(91.9);
      await driver.wait(1000);
      expect(phase()).toBe('before');

      const told = await scale.toldDuring(async () => {
        thermometer.put(92);
        await driver.wait(3000);
      });

      expect(phase()).toBe('running');
      expect(told).toEqual([
        [0, 'TARE'],
        [50, 'START'],
      ]);
      expect(driver.result().flow.weight[0].actual_weight).toBe(0);
      expect(driver.result().waits).toEqual([]);
    });

    it('does not unless the settings say so', async () => {
      await open();
      thermometer.put(96);
      await driver.wait(2000);
      expect(phase()).toBe('before');
    });

    itKnownWrong(
      'waits after a reset until it was cooler again',
      'while it is still hot the next brew starts at once, so nobody can reset',
      async () => {
        await open({ settings: STARTS_WHEN_HOT });
        thermometer.put(93);
        await driver.wait(2000);
        await driver.press('finish');
        await driver.press('reset');
        await driver.wait(1000);
        expect(phase()).toBe('before');
      },
    );
  });

  itKnownWrong(
    'starts nothing when a stored brew is edited, however hot it is',
    'the app wants to start that brew and asks to reset its time first',
    async () => {
      await open({ mode: 'edit', settings: STARTS_WHEN_HOT });
      const { messages } = driver.result();
      thermometer.put(95);
      await driver.wait(2000);
      expect(driver.result().messages).toEqual(messages);
    },
  );

  itKnownWrong(
    'leaves the app waiting for the first weight when it connects',
    'the bar offers to wait anew, although the first weight still starts the brew',
    async () => {
      thermometer.switchOff();
      await open({
        devices: { thermometer, scale: new BleScale() },
        settings: { bluetooth_scale_listening_threshold_active: true },
      });
      await driver.press('waitForScale');
      thermometer.switchOn();
      await driver.wait(500);
      expect(phase()).toBe('waiting');
    },
  );
});
