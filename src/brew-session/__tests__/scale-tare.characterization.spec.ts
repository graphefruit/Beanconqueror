import { ISettings } from '../../interfaces/settings/iSettings';
import { BleScale, SCALES } from './ble-scales';
import { BrewSessionDriver } from './brew-session-driver';
import { useBrewWithDevices } from './use-brew-with-devices';

/** When a scale is tared around the start, how long the app waits for it, and the tare in the bar. */
describe('The tare of a scale', () => {
  let driver: BrewSessionDriver;
  const { openWith, openWithCup, phase, weights } = useBrewWithDevices(
    (own) => (driver = own),
  );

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
