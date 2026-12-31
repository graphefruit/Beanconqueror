import { ScaleType } from '../../classes/devices/types';
import { ISettings } from '../../interfaces/settings/iSettings';
import { BaristaSetup, useBaristaMode } from './barista-mode';
import { pressed, STEADY_POUR, weighed } from './brew-in-numbers';
import { BrewSessionDriver, ENDS_WHEN_DRY } from './brew-session-driver';
import { PlugStub } from './machine-stubs';
import { RecordedPressure, RecordedScale, SET_BACK } from './recorded-devices';
import stopAtWeight from './recordings/stop-at-weight.json';
import { useBrewSession } from './use-brew-session';
import {
  HOLDS_NO_TARGET,
  HOLDS_TARGET,
  teaDoses,
  YoumodStub,
} from './youmod-stub';

const HINT = 'DEVICE_SILENCE_HINT.SCALE';
const HINT_ON_CHANGE = 'DEVICE_SILENCE_HINT.SCALE_ON_CHANGE';
const SHOT_ENDED = 'PREPARATION_DEVICE.TYPE_METICULOUS.SHOT_ENDED';

/** The connection breaks and is made anew, but the program of the scale has not survived that. */
async function comeBackSilent(
  driver: BrewSessionDriver,
  scale: RecordedScale,
): Promise<RecordedScale> {
  await driver.disconnectScale();
  const back = scale.connectedAgain();
  back.silent = true;
  await driver.connectScale(back);
  return back;
}

/** It is still connected, but its program hangs. */
describe('A scale that falls silent in the shot', () => {
  let driver: BrewSessionDriver;
  let scale: RecordedScale;
  const { startEspresso, phase } = useBrewSession((own) => (driver = own));
  const hint = () => driver.shows(HINT);
  /** The hints that a screen reader was told. */
  const hints = () =>
    driver
      .result()
      .said.filter((text) => [HINT, HINT_ON_CHANGE].includes(text));

  beforeEach(() => {
    scale = new RecordedScale();
  });

  it('counts as away after five seconds, says so and keeps the amount, until it weighs again', async () => {
    await startEspresso({ scale });
    await driver.play(stopAtWeight, { to: 28_000 });
    const { brew_beverage_quantity: grams } = driver.result().brew;
    scale.silent = true;
    await driver.wait(4800);
    expect([hint(), driver.sources().away]).toEqual([false, []]);
    await driver.wait(1300);
    expect([hint(), driver.sources().away]).toEqual([true, ['scale']]);
    expect(hints()).toEqual([HINT]);
    expect(driver.result().live.weight).toBeUndefined();
    expect(driver.buttons().side).not.toContain('tare');
    expect(phase()).toBe('running');
    const { brew_beverage_quantity: kept } = driver.result().brew;
    expect(kept).toBeGreaterThanOrEqual(grams);
    expect(kept).toBeLessThan(grams + 2);

    scale.silent = false;
    await driver.play(stopAtWeight, { from: 34_100, to: 36_000 });
    expect([hint(), driver.sources().away]).toEqual([false, []]);
    expect(driver.result().live.weight).toBeGreaterThan(35);
    expect(hints()).withContext('once').toEqual([HINT]);
    const flows = driver.result().flow.realtimeFlow.slice(-15);
    expect(Math.max(...flows.map((sample) => sample.flow_value))).toBeLessThan(
      6,
    );
  });

  it('is still there where it only sends what changes', async () => {
    scale = new RecordedScale('scale', {
      type: ScaleType.FUTULA,
      onlyChanges: true,
    });
    await startEspresso({ scale });
    await driver.play(stopAtWeight, { to: 28_000 });
    await driver.wait(20_000);
    expect(driver.sources().away).toEqual([]);
    expect(hints()).toEqual([]);
    expect(driver.shows(HINT_ON_CHANGE)).toBeFalse();
  });

  it('is not taken for silent once the app is back from the background', async () => {
    await startEspresso({ scale });
    await driver.play(stopAtWeight, { to: 20_000 });
    await driver.sleep(60_000);
    await driver.wait(3000);
    expect(driver.sources().away).toEqual([]);
    expect(hints()).toEqual([]);
  });
});

/**
 * A scale that comes back into a running brew connected and sends nothing. What
 * it weighed before is no weight of now, so nothing is shown, said or decided by
 * it until there is a new one.
 */
describe('A scale that comes back silent', () => {
  describe('into a brew in the form', () => {
    let driver: BrewSessionDriver;
    let scale: RecordedScale;
    const { test, openEspresso, openPourOver, startEspresso, phase, commands } =
      useBrewSession((own) => (driver = own));

    beforeEach(() => {
      scale = new RecordedScale();
    });

    /** Pours for three seconds, after which the scale comes back silent with 14.5 g on it. */
    const pour = async (settings: Partial<ISettings> = {}) => {
      await openPourOver({
        scale,
        settings: {
          bluetooth_scale_maximize_on_start_timer: false,
          ...settings,
        },
      });
      await driver.press(driver.buttons().main);
      await driver.play(STEADY_POUR, { to: 3000 });
      return comeBackSilent(driver, scale);
    };
    const isHinted = (hint = HINT) => driver.shows(hint);

    it('is said to send nothing after five seconds, and shows no weight from then on until it sends one', async () => {
      const back = await pour();
      await driver.wait(4900);
      expect(isHinted()).toBeFalse();
      expect(driver.result().live.weight).toBe(14.5);

      await driver.wait(100);
      expect(isHinted()).toBeTrue();
      expect(driver.result().said).toEqual([HINT]);
      expect(driver.result().live).toEqual({
        weight: undefined,
        flow: undefined,
      });
      expect(phase()).toBe('running');
      expect(driver.result().brew.brew_quantity).toBe(14.5);

      back.silent = false;
      await driver.play(STEADY_POUR, { from: 8000, to: 10_000 });
      expect(isHinted()).toBeFalse();
      expect(driver.result().live.weight).toBe(49.5);
      expect(driver.result().said).withContext('once').toEqual([HINT]);
    });

    it('is said so no more once it has gone again, neither shown nor aloud', async () => {
      await pour();
      await driver.wait(5000);
      expect(isHinted()).toBeTrue();
      await driver.disconnectScale();
      expect(isHinted()).toBeFalse();

      const back = scale.connectedAgain();
      back.silent = true;
      await driver.connectScale(back);
      await driver.wait(4000);
      const { length } = driver.result().said;
      await driver.disconnectScale();
      await driver.wait(5000);
      expect(isHinted()).toBeFalse();
      expect(driver.result().said.slice(length)).toEqual([]);
    });

    it('has words of its own where it sends only what changes', async () => {
      scale = new RecordedScale('scale', { type: ScaleType.FUTULA });
      await pour();
      await driver.wait(5000);
      expect(isHinted(HINT_ON_CHANGE)).toBeTrue();
      expect(driver.result().said).toEqual([HINT_ON_CHANGE]);
    });

    it('is said so also in a brew that goes on after a pause, but no more once it has sent a weight', async () => {
      const back = await pour();
      for (const [context, said] of [
        ['silent so far', [HINT]],
        ['after a weight', []],
      ] as const) {
        await driver.press('finish');
        const { length } = driver.result().said;
        await driver.press('resume');
        await driver.wait(5000);
        expect(isHinted())
          .withContext(context)
          .toBe(said.length > 0);
        expect(driver.result().said.slice(length)).toEqual([...said]);

        back.silent = false;
        await driver.wait(100);
        back.silent = true;
      }
    });

    it('is as good as away once that brew is reset, and says so in the next one as well', async () => {
      const back = await pour({
        bluetooth_scale_listening_threshold_active: true,
      });
      await driver.press('finish');
      const { length: toScaleBefore } = driver.result().toScale;
      await driver.press('reset');
      expect(driver.buttons()).toEqual({
        phase: 'before',
        side: [],
        main: 'start',
      });
      expect(driver.result().toScale.slice(toScaleBefore)).toEqual(SET_BACK);

      const { length: saidBefore } = driver.result().said;
      await driver.press('start');
      await driver.wait(5000);
      expect(isHinted()).toBeTrue();
      expect(driver.result().said.slice(saidBefore)).toEqual([HINT]);

      await driver.press('finish');
      await driver.press('reset');
      back.silent = false;
      await driver.wait(100);
      expect(driver.buttons()).toEqual({
        phase: 'before',
        side: ['tare'],
        main: 'waitForScale',
      });
    });

    it('keeps away what needs a weight, and the first drip can be taken by hand', async () => {
      await openEspresso({
        scale,
        settings: {
          bluetooth_scale_maximize_on_start_timer: false,
          bluetooth_scale_ignore_weight_button_active: true,
        },
      });
      await driver.press('start');
      const { side } = driver.buttons();
      expect(side).toEqual(['tare', 'ignore', 'bloom']);

      const back = await comeBackSilent(driver, scale);
      await driver.wait(1000);
      expect(driver.buttons().side).toEqual(['bloom', 'drip']);

      back.silent = false;
      await driver.wait(100);
      expect(driver.buttons().side).toEqual(side);
    });

    it('is no weight to say aloud', async () => {
      const back = await pour({
        text_to_speech_active: true,
        text_to_speech_weight: true,
        text_to_speech_brew_time: false,
        text_to_speech_brew_start_end: false,
        text_to_speech_interval_rate: 1000,
      });
      const { length } = driver.result().spoken;
      await driver.wait(4000);
      expect(driver.result().spoken.slice(length)).toEqual([]);

      back.silent = false;
      back.put({ brew: 20 });
      await driver.wait(1000);
      expect(driver.result().spoken.slice(length)).toEqual(['20']);
    });

    it('is no weight to end a brew with that is ended by a double tap', async () => {
      await openPourOver({
        scale,
        voiceOver: true,
        settings: { bluetooth_scale_maximize_on_start_timer: false },
      });
      await driver.press('start');
      await driver.play(STEADY_POUR, { to: 3000 });
      await comeBackSilent(driver, scale);
      await driver.wait(2000);
      await driver.magicTap();
      expect(driver.result().spoken).toEqual(['Stopped at 0:05']);
    });

    test('leaves it to the pressure to end the espresso, as while it was away', async () => {
      await startEspresso({
        scale,
        pressure: new RecordedPressure(),
        settings: { pressure_threshold_stop_shot_active: true },
      });
      await driver.play(pressed(11, () => 9));
      await comeBackSilent(driver, scale);
      await driver.play(pressed(1, () => 9));
      expect(phase()).toBe('running');
      await driver.play(pressed(1, () => 0));
      expect(phase()).toBe('done');
    });

    test('tells a YOUmod neither that the app holds its target nor what is in the cup', async () => {
      await startEspresso({
        scale,
        machine: new YoumodStub({ stopAtWeight: 36 }),
      });
      await driver.play(stopAtWeight, { to: 34_500 });
      expect(commands().at(-1)).toBe(teaDoses(HOLDS_TARGET)[0]);

      await comeBackSilent(driver, scale);
      await driver.wait(1000);
      const told = commands();
      expect(told.at(-1)).toBe(teaDoses(HOLDS_NO_TARGET)[0]);
      expect(phase()).withContext('ended with the machine').toBe('done');
      await driver.wait(5000);
      expect(commands()).toEqual(told);
    });

    describe('teaches the webhook no lag', () => {
      let plug: PlugStub;
      let back: RecordedScale;

      /** The webhook has stopped the shot, whose scale is silent by the time of "Done". */
      beforeEach(async () => {
        plug = new PlugStub(34, { predictiveMode: true });
        plug.install();
        await startEspresso({
          scale,
          settings: { ...ENDS_WHEN_DRY, brew_by_weight_webhook: plug.webhook },
        });
        await driver.play(stopAtWeight, { to: 33_300 });
        expect(plug.calls).toBe(1);

        back = await comeBackSilent(driver, scale);
        await driver.wait(2000);
        await driver.press('finish');
      });

      const expectAsBefore = () =>
        expect(driver.result().settings.brew_by_weight_webhook).toEqual(
          plug.webhook,
        );

      it('while the coffee may still drip', () => {
        expectAsBefore();
      });

      it('also when it weighs again and the brew goes on', async () => {
        back.silent = false;
        await driver.press('resume');
        await driver.play(weighed(5, (second) => 36 + second));
        await driver.press('finish');
        expect(driver.result().brew.brew_beverage_quantity).toBe(40.9);
        expectAsBefore();
      });
    });
  });

  describe('into a shot of the barista mode', () => {
    const open = useBaristaMode();

    it('lets the shot end with its machine, as while it was away', async () => {
      const { driver, machine, scale } = await open();
      machine.pressProgram(1);
      await driver.play(stopAtWeight, { to: 20_000 });
      const last = driver.result().flow.weight.at(-1).actual_weight;
      await comeBackSilent(driver, scale);
      await driver.wait(10_500);
      expect(driver.result().shots).toEqual([]);
      expect(driver.result().said).toContain(HINT);

      machine.endShot();
      await driver.wait(500);
      const { shots, messages } = driver.result();
      expect(shots.map(({ brew }) => brew)).toEqual([
        jasmine.objectContaining({
          brew_time: 30,
          brew_beverage_quantity: last,
        }),
      ]);
      expect(messages.at(-1)).toBe(SHOT_ENDED);
    });

    describe('and is as silent in the next one', () => {
      /** The first shot has ended with its machine, and the page is ready for the next one. */
      const endFirstShot = async (setup?: BaristaSetup) => {
        const barista = await open(setup);
        const { driver, machine, scale } = barista;
        machine.pressProgram(1);
        await driver.play(stopAtWeight, { to: 20_000 });
        await comeBackSilent(driver, scale);
        machine.endShot();
        await driver.wait(3000);
        expect(driver.result().shots.length).toBe(1);
        return barista;
      };

      it('says so there as well and lets it end with its machine', async () => {
        const { driver, machine } = await endFirstShot();
        const { length } = driver.result().said;
        machine.pressProgram(1);
        await driver.wait(5500);
        expect(driver.shows(HINT)).toBeTrue();
        expect(driver.result().said.slice(length)).toEqual([HINT]);

        await driver.wait(5000);
        expect(driver.result().shots.length).toBe(1);
        machine.endShot();
        await driver.wait(500);
        const { shots, messages } = driver.result();
        expect(shots.length).toBe(2);
        expect(shots[1].brew).toEqual(
          jasmine.objectContaining({
            brew_time: 10,
            brew_beverage_quantity: 0,
          }),
        );
        expect(messages.at(-1)).toBe(SHOT_ENDED);
      });

      it('leaves its own limit to a YOUmod, as nobody else would stop that one', async () => {
        const { driver } = await endFirstShot({ youmod: true });
        await driver.wait(10_000);
        expect(driver.result().toMachine.map(([, command]) => command))
          .withContext('only before the first one')
          .toEqual(teaDoses(HOLDS_TARGET));
      });
    });

    it('teaches no lag', async () => {
      const { driver, machine, scale } = await open();
      machine.pressProgram(1);
      await driver.play(stopAtWeight, { to: 33_300 });
      await comeBackSilent(driver, scale);
      await driver.wait(5000);
      expect(driver.result().shots.length).toBe(1);
      expect(driver.result().machine).toEqual({ stopAtWeightP1: 36 });
    });
  });
});
