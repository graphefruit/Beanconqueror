import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../enums/preparations/preparationTypes';
import { ScaleSwitch } from '../../services/scale-switch.service';
import { BleScale } from './ble-scales';
import { BlePressureSensor } from './ble-sensors';
import { STEADY_POUR } from './brew-in-numbers';
import { BrewSessionDriver } from './brew-session-driver';
import { RecordedScale } from './recorded-devices';
import { useBrewWithDevices } from './use-brew-with-devices';

/**
 * A scale that comes, falls silent, goes and comes back. The app finds it again
 * by itself: it looks for it for some seconds and connects it a moment later.
 */
describe('The connection of a scale', () => {
  let driver: BrewSessionDriver;
  const { openWith, openWithCup, phase, weights } = useBrewWithDevices(
    (own) => (driver = own),
  );

  let scale: BleScale;

  beforeEach(() => {
    scale = new BleScale();
  });

  const start = async () => {
    await openWith({ scale });
    await driver.press('start');
  };
  const canTare = () => driver.buttons().side.includes('tare');

  it('is looked for by the kind of a method that was stored without its style', async () => {
    const follow = spyOn(ScaleSwitch.prototype, 'follow');
    await driver.open({
      mode: 'form',
      style: undefined,
      method: { type: PREPARATION_TYPES.V60 },
    });
    expect(follow).toHaveBeenCalledOnceWith(
      PREPARATION_STYLE_TYPE.POUR_OVER,
      true,
    );
  });

  describe('that comes late', () => {
    beforeEach(() => scale.switchOff());

    it('joins the open form untouched, and records from the start on', async () => {
      await openWith({ scale });
      expect(canTare()).toBeFalse();
      scale.put({ vessel: 250 });

      const joining = await scale.toldDuring(async () => {
        scale.switchOn();
        await driver.wait(1000);
      });
      expect(joining).toEqual([]);
      expect(canTare()).toBeTrue();

      await driver.press('start');
      await driver.play(STEADY_POUR, { to: 3000 });
      expect(scale.commands).toEqual(['TARE', 'START']);
      expect([weights().length, weights().at(-1)]).toEqual([30, 14.5]);
    });

    it('joins a brew that runs without a device, and records from then on', async () => {
      await start();
      await driver.wait(3000);

      scale.switchOn();
      await driver.play(STEADY_POUR, { to: 3000 });

      expect(phase()).toBe('running');
      expect(driver.result().brew.brew_time).toBe(6);
      expect([weights().length, weights().at(-1)]).toEqual([30, 14.5]);
      expect(scale.commands).toEqual([]);
    });
  });

  it('whose first weight is waited for is waited for on, also in the bar, when another device comes or goes', async () => {
    const sensor = new BlePressureSensor();
    sensor.switchOff();
    await openWith(
      { scale, pressure: sensor },
      { settings: { bluetooth_scale_listening_threshold_active: true } },
    );
    await driver.press('waitForScale');
    const waits = () => {
      const { main, phase: shown, side } = driver.buttons();
      return [driver.state().phase, shown, main, side.includes('stopWaiting')];
    };
    expect(waits()).toEqual(['waiting', 'waiting', 'startNow', true]);

    sensor.switchOn();
    await driver.wait(1000);
    expect(waits()).toEqual(['waiting', 'waiting', 'startNow', true]);
    sensor.switchOff();
    await driver.wait(1000);
    expect(waits()).toEqual(['waiting', 'waiting', 'startNow', true]);

    scale.put({ brew: 5 });
    await driver.wait(1000);
    expect(phase()).toBe('running');
    // The app looks for the sensor for a moment.
    await driver.wait(5000);
  });

  describe('that is lost while the form still opens', () => {
    let recorded: RecordedScale;

    /** The app still sets the scale back when it goes. */
    beforeEach(async () => {
      recorded = new RecordedScale();
      await driver.open({
        mode: 'form',
        style: PREPARATION_STYLE_TYPE.POUR_OVER,
        scale: recorded,
        settings: { bluetooth_command_delay: 1500 },
        unanswered: true,
      });
      expect(recorded.commands).toEqual(['TARE', 'STOP']);
    });

    it('is there with its buttons once it is back', async () => {
      await driver.disconnectScale();
      const back = recorded.connectedAgain();
      await driver.connectScale(back);
      await driver.wait(5000);

      back.pressButton(SCALE_TIMER_COMMAND.START);
      await driver.play(STEADY_POUR, { to: 3000 });

      expect(phase()).toBe('running');
      expect(weights().at(-1)).toBe(14.5);
    });

    it('leaves a brew that was started meanwhile all that it weighed, and weighs on once it is back', async () => {
      await driver.press('start');
      await driver.play(STEADY_POUR, { to: 1500 });
      await driver.disconnectScale();
      expect(driver.result().brew.brew_quantity).toBe(7);

      const back = recorded.connectedAgain();
      await driver.connectScale(back);
      await driver.play(STEADY_POUR, { from: 1500, to: 2500 });
      expect(weights().at(-1)).toBe(12);
    });
  });

  describe('that brings no readings', () => {
    it('holds up the start for three seconds when nothing comes after the tare', async () => {
      await openWithCup(scale);
      scale.silent = true;

      expect(await scale.toldDuring(() => driver.press('start'))).toEqual([
        [0, 'TARE'],
        [3050, 'START'],
      ]);
      expect(phase()).toBe('running');
    });

    it('holds up the start for three seconds more when it falls silent after the tare', async () => {
      await openWithCup(scale);
      const told = await scale.toldDuring(async () => {
        await driver.tap('start');
        await driver.wait(100);
        scale.silent = true;
        await driver.wait(10_000);
      });
      expect(told).toEqual([
        [0, 'TARE'],
        [3100, 'START'],
      ]);
      expect(phase()).toBe('running');
    });

    it('stops neither the clock nor the recording: it goes on with the next one', async () => {
      await start();
      await driver.play(STEADY_POUR, { to: 3000 });
      scale.silent = true;
      await driver.play(STEADY_POUR, { from: 3000, to: 10_000 });
      expect(phase()).toBe('running');
      expect(driver.result().brew.brew_time).toBe(10);
      expect(weights().at(-1)).toBe(14.5);

      scale.silent = false;
      await driver.play(STEADY_POUR, { from: 10_000, to: 12_000 });

      expect([weights().length, weights().at(-1)]).toEqual([50, 59.5]);
      expect(driver.result().messages.length)
        .withContext('only that it is connected')
        .toBe(1);
    });
  });

  describe('that breaks', () => {
    /** Plays the pour on; the scale is away between the two seconds. */
    const playWithGap = async (from: number, to: number) => {
      await driver.play(STEADY_POUR, { to: from * 1000 });
      scale.switchOff();
      await driver.play(STEADY_POUR, { from: from * 1000, to: to * 1000 });
      scale.switchOn();
      await driver.play(STEADY_POUR, { from: to * 1000, to: 20_000 });
    };

    it('leaves the clock running and is made anew by itself', async () => {
      await start();
      const told = await scale.toldDuring(() => playWithGap(5, 7));

      expect(phase()).toBe('running');
      expect(driver.result().brew.brew_time).toBe(20);
      expect(weights().at(-1)).toBe(99.5);
      expect(told).withContext('neither tared nor started anew').toEqual([]);
    });

    it('records each reading once afterwards', async () => {
      await start();
      await playWithGap(5, 7);
      const { length } = weights();
      await driver.play(STEADY_POUR, { from: 20_000, to: 22_000 });
      expect(weights().length).toBe(length + 20);
    });

    it('while the brew is paused does not keep it from going on', async () => {
      await start();
      await driver.play(STEADY_POUR, { to: 5000 });
      await driver.press('finish');
      scale.switchOff();
      await driver.wait(2000);
      scale.switchOn();
      await driver.wait(6000);
      expect(phase()).toBe('done');

      const told = await scale.toldDuring(async () => {
        await driver.press('resume');
        await driver.play(STEADY_POUR, { from: 5000, to: 7000 });
      });

      expect(told).toEqual([[0, 'START']]);
      expect([weights().length, weights().at(-1)]).toEqual([70, 34.5]);
    });

    it('adds nothing to a brew that was stopped by the time it is back', async () => {
      await start();
      await driver.play(STEADY_POUR, { to: 5000 });
      scale.switchOff();
      await driver.wait(1000);
      await driver.press('finish');
      scale.switchOn();
      await driver.play(STEADY_POUR, { from: 6000, to: 15_000 });

      expect(driver.reading().onScale).withContext('it is back').toBe(74.5);
      expect([weights().length, weights().at(-1)]).toEqual([50, 24.5]);
      expect(driver.result().brew.brew_quantity).toBe(24.5);
    });

    it('leaves nothing behind when the brew is left while the app looks for it', async () => {
      await start();
      await driver.play(STEADY_POUR, { to: 3000 });
      scale.switchOff();
      await driver.wait(1500);
      await driver.leave();
      expect(driver.running()).toEqual([]);

      const told = await scale.toldDuring(async () => {
        scale.switchOn();
        await driver.wait(6000);
      });
      expect(told).toEqual([]);
      expect(driver.running()).toEqual([]);
    });
  });
});
