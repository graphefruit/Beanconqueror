import { itKnownWrong } from '../../test-utils/known-wrong';
import { BleScale, SCALES } from './ble-scales';
import { BleThermometer } from './ble-sensors';
import { inNumbers, STEADY_POUR } from './brew-in-numbers';
import { BrewSessionDriver } from './brew-session-driver';
import { useBrewWithDevices } from './use-brew-with-devices';

/** "Start by temperature" is on, at the 92 degrees of a new installation. */
const STARTS_WHEN_HOT = { temperature_threshold_active: true };

/** The app only reads a thermometer; what it reads here comes through the driver. */
describe('A thermometer in a brew', () => {
  let driver: BrewSessionDriver;
  const { openWith, openWithCup, phase, weights, temperatures } =
    useBrewWithDevices((own) => (driver = own));

  let thermometer: BleThermometer;

  beforeEach(() => {
    thermometer = new BleThermometer();
  });

  it('is recorded by a filter brew without another device', async () => {
    await openWith({ thermometer });
    await driver.press('start');
    // Half a degree cooler every second.
    for (let second = 0; second < 30; second++) {
      thermometer.put(94 - second / 2);
      await driver.wait(1000);
    }

    const { brew, flow } = driver.result();
    expect(phase()).toBe('running');
    expect(brew.brew_time).toBe(30);
    expect([temperatures()[0], temperatures().at(-1)]).toEqual([94, 79.5]);
    expect(inNumbers(flow)).toEqual({
      temperatureTime: [300, 881932.45],
      temperature: [300, 3804387.5],
    });
  });

  it('is recorded beside the weight of a scale, and only while the brew runs', async () => {
    await openWith({ thermometer, scale: new BleScale() });
    thermometer.put(94);
    await driver.wait(1000);
    await driver.press('start');
    await driver.play(STEADY_POUR, { to: 2000 });
    await driver.wait(1000);
    expect([weights().length, temperatures().length]).toEqual([30, 30]);

    await driver.press('finish');
    await driver.wait(1000);
    expect([weights().length, temperatures().length]).toEqual([30, 30]);
  });

  it('is recorded on when it comes back in a brew', async () => {
    await openWith({ thermometer });
    thermometer.put(94);
    await driver.press('start');
    await driver.wait(2000);
    thermometer.switchOff();
    await driver.wait(3000);
    expect(temperatures().length).toBe(20);
    expect(driver.running()).not.toContain('temperatureChange');

    thermometer.switchOn();
    await driver.wait(2000);
    expect(phase()).toBe('running');
    expect(temperatures().length).toBe(40);
    expect(driver.result().brew.brew_time).toBe(7);
  });

  it('is recorded on where the brew began while the form still set a scale back', async () => {
    await openWith(
      { thermometer, scale: new BleScale() },
      { settings: { bluetooth_command_delay: 1500 }, unanswered: true },
    );
    thermometer.put(94);
    await driver.press('start');
    await driver.wait(5000);
    expect(temperatures().length).toBe(50);
  });

  describe('that starts the brew', () => {
    it('does so once it is hot enough, with the scale tared before', async () => {
      const scale = new BleScale();
      await openWithCup(scale, {
        devices: { thermometer, scale },
        settings: STARTS_WHEN_HOT,
      });
      thermometer.put(91.9);
      await driver.wait(1000);
      expect(phase()).toBe('before');

      const told = await scale.toldDuring(async () => {
        thermometer.put(92);
        await driver.wait(3000);
      });

      expect(phase()).toBe('running');
      // With its next reading, which comes after 100 ms.
      expect(told).toEqual([
        [100, 'TARE'],
        [150, 'START'],
      ]);
      expect(weights()[0]).toBe(0);
      expect(driver.result().waits).toEqual([]);
    });

    it('does not unless the settings say so', async () => {
      await openWith({ thermometer });
      thermometer.put(96);
      await driver.wait(2000);
      expect(phase()).toBe('before');
    });

    it('waits after a reset until it was cooler again', async () => {
      await openWith({ thermometer }, { settings: STARTS_WHEN_HOT });
      thermometer.put(93);
      await driver.wait(2000);
      await driver.press('finish');
      await driver.press('reset');
      await driver.wait(1000);
      expect(phase()).toBe('before');

      thermometer.put(60);
      await driver.wait(1000);
      thermometer.put(93);
      await driver.wait(2000);
      expect(phase()).toBe('running');
      expect(driver.result().brew.brew_time).toBe(1);
    });

    it('starts no other one while the scale sets back the brew that ran', async () => {
      const scale = new BleScale(SCALES.lunar);
      await openWith({ thermometer, scale }, { settings: STARTS_WHEN_HOT });
      await driver.press('start');
      thermometer.put(93);
      await driver.wait(2000);
      scale.pressButton('reset');
      await driver.wait(3000);
      expect(phase()).toBe('before');
      expect(temperatures()).toEqual([]);
    });

    it('does not ask for a reset when it comes back hot once the brew has ended', async () => {
      await openWith({ thermometer }, { settings: STARTS_WHEN_HOT });
      thermometer.put(93);
      await driver.wait(2000);
      await driver.press('finish');
      thermometer.switchOff();
      await driver.wait(1000);
      thermometer.switchOn();
      await driver.wait(1000);
      expect(phase()).toBe('done');
      expect(driver.result().messages.at(-1)).toContain(
        'TEMPERATURE.CONNECTED_SUCCESSFULLY',
      );
    });
  });

  it('starts nothing when a stored brew is edited, however hot it is', async () => {
    await openWith(
      { thermometer },
      { mode: 'edit', settings: STARTS_WHEN_HOT },
    );
    const { messages } = driver.result();
    thermometer.put(95);
    await driver.wait(2000);
    expect(driver.result().messages).toEqual(messages);
    expect(driver.running()).not.toContain('temperatureChange');
  });

  itKnownWrong(
    'leaves the app waiting for the first weight when it connects',
    'the bar offers to wait anew, although the first weight still starts the brew',
    async () => {
      thermometer.switchOff();
      await openWith(
        { thermometer, scale: new BleScale() },
        { settings: { bluetooth_scale_listening_threshold_active: true } },
      );
      await driver.press('waitForScale');
      thermometer.switchOn();
      await driver.wait(500);
      expect(phase()).toBe('waiting');
    },
  );
});
