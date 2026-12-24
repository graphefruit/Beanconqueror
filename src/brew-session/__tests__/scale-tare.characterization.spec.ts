import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { ISettings } from '../../interfaces/settings/iSettings';
import { BleScale, SCALES } from './ble-scales';
import { BlePressureSensor, BleThermometer } from './ble-sensors';
import { BrewSessionDriver } from './brew-session-driver';
import { SanremoStub } from './machine-stubs';
import { RecordedPressure, RecordedScale } from './recorded-devices';
import { useBrewWithDevices } from './use-brew-with-devices';

/** When a scale is tared around the start, how long the app waits for it, and the tare in the bar. */
describe('The tare of a scale', () => {
  let driver: BrewSessionDriver;
  const { openWith, openWithCup, phase, commands, weights } =
    useBrewWithDevices((own) => (driver = own));

  describe('before the start', () => {
    it('takes the cup off, so the brew begins with 0 g', async () => {
      const scale = new BleScale();
      await openWithCup(scale);
      const told = await scale.commandsDuring(() => driver.press('start'));
      await driver.wait(1000);

      expect(told).toEqual(['TARE', 'START']);
      expect(driver.result().waits.length).toBe(1);
      expect(weights()).toEqual(Array<number>(10).fill(0));
    });

    it('is left out when nothing is on it', async () => {
      const scale = new BleScale();
      await openWith({ scale });
      expect(await scale.commandsDuring(() => driver.press('start'))).toEqual([
        'START',
      ]);
      expect(driver.result().waits).toEqual([]);
    });

    it('is sent as well when the scale shows less than nothing', async () => {
      const scale = new BleScale();
      await openWith({ scale });
      scale.put({ vessel: -2 });
      await driver.wait(300);
      expect(await scale.commandsDuring(() => driver.press('start'))).toEqual([
        'TARE',
        'START',
      ]);
    });

    it('is left out while bluetooth_scale_tare_on_start_timer is off', async () => {
      const scale = new BleScale();
      await openWithCup(scale, {
        settings: { bluetooth_scale_tare_on_start_timer: false },
      });
      expect(await scale.commandsDuring(() => driver.press('start'))).toEqual([
        'START',
      ]);
      await driver.wait(1000);
      expect(driver.result().brew.brew_quantity).toBe(250);
    });

    it('is waited for until it shows', async () => {
      const scale = new BleScale(SCALES.eureka, { tareTakes: 800 });
      await openWithCup(scale);
      // With three readings of 0 g.
      expect(await scale.toldDuring(() => driver.press('start'))).toEqual([
        [0, 'TARE'],
        [1000, 'START'],
      ]);
      await driver.wait(1000);
      expect(driver.result().brew.brew_quantity).toBe(0);
    });

    it('is waited for 21 readings when it does not show', async () => {
      const scale = new BleScale(SCALES.eureka, { tareTakes: 5000 });
      await openWithCup(scale);
      expect(await scale.toldDuring(() => driver.press('start'))).toEqual([
        [0, 'TARE'],
        [2100, 'START'],
      ]);
    });

    it('is not waited for where there is none, as with a Blackcoffee', async () => {
      const scale = new BleScale(SCALES.blackcoffee);
      await openWithCup(scale);
      expect(driver.buttons().side).toEqual([]);

      await driver.press('start');
      expect(phase()).toBe('running');
      expect(driver.result().waits).toEqual([]);

      await driver.wait(1000);
      expect(driver.result().brew.brew_quantity).toBe(250);
      expect(scale.commands).toEqual([]);
    });
  });

  describe('that is waited for when the form is left', () => {
    /** What the scale and the machine are told from then on, and what still goes on. */
    const leaveWhileItTares = async ({ silent }: { silent: boolean }) => {
      const scale = new BleScale(SCALES.eureka, { tareTakes: 3000 });
      await openWithCup(scale, {
        style: PREPARATION_STYLE_TYPE.ESPRESSO,
        machine: new SanremoStub(),
      });
      scale.silent = silent;
      await driver.tap('start');
      await driver.wait(200);
      const told = await scale.commandsDuring(async () => {
        await driver.leave();
        await driver.wait(6000);
      });
      return { told, toMachine: commands(), running: driver.running() };
    };
    const NOTHING_STARTS = { told: ['STOP'], toMachine: [], running: [] };

    it('lets nothing start any more', async () => {
      expect(await leaveWhileItTares({ silent: false })).toEqual(
        NOTHING_STARTS,
      );
    });

    it('lets nothing start any more when the scale has fallen silent', async () => {
      expect(await leaveWhileItTares({ silent: true })).toEqual(NOTHING_STARTS);
    });
  });

  describe('before a start that a device gives', () => {
    /** Opens the brew on the scale and lets the device start it, once something lies on it. */
    const byPressure = async (scale: BleScale, put: () => Promise<void>) => {
      const pressure = new BlePressureSensor();
      await openWith(
        { scale, pressure },
        {
          style: PREPARATION_STYLE_TYPE.ESPRESSO,
          settings: { pressure_threshold_active: true },
        },
      );
      await put();
      pressure.put(3);
    };
    const byTemperature = async (scale: BleScale, put: () => Promise<void>) => {
      const thermometer = new BleThermometer();
      await openWith(
        { scale, thermometer },
        { settings: { temperature_threshold_active: true } },
      );
      await put();
      thermometer.put(95);
    };

    for (const [what, start] of [
      ['pressure', byPressure],
      ['temperature', byTemperature],
    ] as const) {
      for (const { grams, commands } of [
        { grams: 250, commands: ['TARE', 'START'] },
        { grams: 0, commands: ['START'] },
        { grams: -1.5, commands: ['TARE', 'START'] },
      ]) {
        it(`is ${commands.length > 1 ? 'sent' : 'left out'} when the ${what} rises while the scale shows ${grams} g`, async () => {
          const scale = new BleScale();
          await start(scale, async () => {
            scale.put({ vessel: grams });
            await driver.wait(300);
          });
          const told = await scale.commandsDuring(() => driver.wait(2000));
          expect(phase()).toBe('running');
          expect(told).toEqual(commands);
        });
      }
    }
  });

  it('is not asked for before such a start either where there is none', async () => {
    const scale = new RecordedScale();
    scale.supportsTaring = false;
    const pressure = new RecordedPressure();
    await driver.open({
      mode: 'form',
      style: PREPARATION_STYLE_TYPE.ESPRESSO,
      scale,
      pressure,
      settings: {
        pressure_threshold_active: true,
        bluetooth_scale_tare_on_brew: false,
      },
    });
    scale.put({ vessel: 250 });
    await driver.wait(300);
    pressure.put(3);
    await driver.wait(1000);

    expect(phase()).toBe('running');
    expect(scale.commands).toEqual(['STOP', 'RESET', 'START']);
  });

  it('may show late with a Varia AKU before the first weight is waited for: the cup starts no brew', async () => {
    const scale = new BleScale(SCALES.variaAku, { tareTakes: 800 });
    await openWithCup(scale, {
      settings: { bluetooth_scale_listening_threshold_active: true },
    });
    await driver.press('waitForScale');
    await driver.wait(2000);
    expect(phase()).toBe('waiting');

    scale.put({ brew: 0.5 });
    await driver.wait(1000);
    expect(phase()).toBe('running');
  });

  describe('in the bar', () => {
    const FELT: Partial<ISettings> = {
      haptic_feedback_active: true,
      haptic_feedback_tare: true,
    };

    it('is sent once for each tap, before, in and after the brew', async () => {
      const scale = new BleScale();
      await openWith({ scale });
      const tare = () => scale.commandsDuring(() => driver.press('tare'));

      expect(await tare()).toEqual(['TARE']);
      await driver.press('start');
      expect(await tare()).toEqual(['TARE']);
      await driver.press('finish');
      expect(await tare()).toEqual(['TARE']);
    });

    it('is felt once, while those of the app are not', async () => {
      const scale = new BleScale();
      await openWithCup(scale, { settings: FELT });
      await driver.press('start');
      expect(scale.commands.filter((name) => name === 'TARE').length).toBe(2);
      expect(driver.result().vibrations).toBe(0);

      await driver.press('tare');
      expect(driver.result().vibrations).toBe(1);
    });

    for (const setting of Object.keys(FELT)) {
      it(`is not felt while ${setting} is off`, async () => {
        await openWith(
          { scale: new BleScale() },
          { settings: { ...FELT, [setting]: false } },
        );
        await driver.press('tare');
        expect(driver.result().vibrations).toBe(0);
      });
    }
  });
});
