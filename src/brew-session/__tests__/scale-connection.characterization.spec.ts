import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { BleScale } from './ble-scales';
import { weighed } from './brew-in-numbers';
import { BrewSessionDriver, BrewSetup } from './brew-session-driver';
import { withDriver } from './with-driver';

const { POUR_OVER } = PREPARATION_STYLE_TYPE;

/** 5 g of water a second. */
const pour = weighed(30, (second) => 5 * second);

/**
 * A scale that comes, falls silent, goes and comes back. The app finds it again
 * by itself: it looks for it for some seconds and connects it a moment later.
 */
describe('The connection of a scale', () => {
  let driver: BrewSessionDriver;
  withDriver((made) => (driver = made));

  let scale: BleScale;

  beforeEach(() => {
    scale = new BleScale();
  });

  const open = (setup: Partial<BrewSetup> = {}) =>
    driver.open({
      mode: 'form',
      style: POUR_OVER,
      devices: { scale },
      ...setup,
    });
  const start = async (setup: Partial<BrewSetup> = {}) => {
    await open(setup);
    await driver.press('start');
  };
  const phase = () => driver.buttons().phase;
  const canTare = () => driver.buttons().side.includes('tare');
  const recorded = () =>
    driver.result().flow.weight.map(({ actual_weight }) => actual_weight);

  describe('that comes late', () => {
    beforeEach(() => scale.switchOff());

    it('joins the open form untouched, and records from the start on', async () => {
      await open();
      expect(canTare()).toBeFalse();
      scale.put({ vessel: 250 });

      const joining = await scale.toldDuring(async () => {
        scale.switchOn();
        await driver.wait(1000);
      });
      expect(joining).toEqual([]);
      expect(canTare()).toBeTrue();

      await driver.press('start');
      await driver.play(pour, { to: 3000 });
      expect(scale.commands).toEqual(['TARE', 'START']);
      expect([recorded().length, recorded().at(-1)]).toEqual([30, 14.5]);
    });

    it('joins a brew that runs without a device, and records from then on', async () => {
      await start();
      await driver.wait(3000);

      scale.switchOn();
      await driver.play(pour, { to: 3000 });

      expect(phase()).toBe('running');
      expect(driver.result().brew.brew_time).toBe(6);
      expect([recorded().length, recorded().at(-1)]).toEqual([30, 14.5]);
      expect(scale.commands).toEqual([]);
    });
  });

  describe('that brings no readings', () => {
    /** A brew with a cup on the scale, which is tared at the start. */
    const openWithCup = async () => {
      await open();
      scale.put({ vessel: 250 });
      await driver.wait(300);
    };

    it('holds up the start for three seconds when nothing comes after the tare', async () => {
      await openWithCup();
      scale.silent = true;

      expect(await scale.toldDuring(() => driver.press('start'))).toEqual([
        [0, 'TARE'],
        [3050, 'START'],
      ]);
      expect(phase()).toBe('running');
    });

    itKnownWrong(
      'holds up the start for no more than some seconds when it falls silent after the tare',
      'after a first reading the app waits for the next one without end, and takes no other start',
      async () => {
        await openWithCup();
        await driver.tap('start');
        await driver.wait(100);
        scale.silent = true;
        await driver.wait(10_000);
        expect(phase()).toBe('running');
      },
    );

    it('stops neither the clock nor the recording: it goes on with the next one', async () => {
      await start();
      await driver.play(pour, { to: 3000 });
      scale.silent = true;
      await driver.play(pour, { from: 3000, to: 10_000 });
      expect(phase()).toBe('running');
      expect(driver.result().brew.brew_time).toBe(10);
      expect(recorded().at(-1)).toBe(14.5);

      scale.silent = false;
      await driver.play(pour, { from: 10_000, to: 12_000 });

      expect([recorded().length, recorded().at(-1)]).toEqual([50, 59.5]);
      expect(driver.result().messages.length)
        .withContext('only that it is connected')
        .toBe(1);
    });
  });

  describe('that breaks', () => {
    /** Plays the pour on; the scale is away between the two seconds. */
    const playWithGap = async (from: number, to: number) => {
      await driver.play(pour, { to: from * 1000 });
      scale.switchOff();
      await driver.play(pour, { from: from * 1000, to: to * 1000 });
      scale.switchOn();
      await driver.play(pour, { from: to * 1000, to: 20_000 });
    };

    it('leaves the clock running and is made anew by itself', async () => {
      await start();
      const told = await scale.toldDuring(() => playWithGap(5, 7));

      expect(phase()).toBe('running');
      expect(driver.result().brew.brew_time).toBe(20);
      expect(recorded().at(-1)).toBe(99.5);
      expect(told).withContext('neither tared nor started anew').toEqual([]);
    });

    it('records each reading once afterwards', async () => {
      await start();
      await playWithGap(5, 7);
      const { length } = recorded();
      await driver.play(pour, { from: 20_000, to: 22_000 });
      expect(recorded().length).toBe(length + 20);
    });

    it('while the brew is paused does not keep it from going on', async () => {
      await start();
      await driver.play(pour, { to: 5000 });
      await driver.press('finish');
      scale.switchOff();
      await driver.wait(2000);
      scale.switchOn();
      await driver.wait(6000);
      expect(phase()).toBe('done');

      const told = await scale.toldDuring(async () => {
        await driver.press('resume');
        await driver.play(pour, { from: 5000, to: 7000 });
      });

      expect(told).toEqual([[0, 'START']]);
      expect([recorded().length, recorded().at(-1)]).toEqual([70, 34.5]);
    });

    it('leaves nothing behind when the brew is left while the app looks for it', async () => {
      await start();
      await driver.play(pour, { to: 3000 });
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
