import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { ISettings } from '../../interfaces/settings/iSettings';
import { weighed } from './brew-in-numbers';
import {
  BrewSessionDriver,
  BrewSetup,
  ENDS_WHEN_DRY,
  SAVES_ITSELF,
} from './brew-session-driver';
import {
  aMeticulous,
  SanremoStub,
  SHOT_STARTED,
  START_P1,
  STOP_P1,
} from './machine-stubs';
import { RecordedScale } from './recorded-devices';
import stopAtWeight from './recordings/stop-at-weight.json';
import { useBrewSession } from './use-brew-session';

/** "Stop when the weight no longer changes", as in a new installation and as many have it. */
const SETTINGS: readonly [name: string, settings: Partial<ISettings>][] = [
  ['off', { bluetooth_scale_espresso_stop_on_no_weight_change: false }],
  ['on', ENDS_WHEN_DRY],
];
const [[, SETTING_OFF]] = SETTINGS;

/**
 * A machine that tells the app that its shot is over, whether that ended by itself or
 * somebody pressed the button. What still drips then belongs to the brew.
 */
describe('The end that a machine reports in the brew form', () => {
  let driver: BrewSessionDriver;
  /** The one of most brews here. A Meticulous weighs its coffee itself, and has specs of its own. */
  let machine: SanremoStub;
  let scale: RecordedScale;
  const {
    test,
    expectUnseen,
    openEspresso,
    startEspresso,
    openPourOver,
    awaitShot,
    phase,
    commands,
    pressures,
  } = useBrewSession((own) => (driver = own));

  beforeEach(() => {
    machine = new SanremoStub({ stopAtWeight: 60 });
    scale = new RecordedScale();
  });

  const reason = () => driver.result().stoppedBy;
  /** Its program is over, and it has shown that. */
  const programEnds = async () => {
    machine.endShot();
    await driver.wait(400);
  };
  const expectEnded = () =>
    expect([phase(), reason()]).toEqual(['done', 'machineEnded']);
  const expectRunning = () =>
    expect([phase(), reason()]).toEqual(['running', null]);

  describe('without a scale', () => {
    for (const [name, settings] of SETTINGS) {
      it(`ends the brew at once, with the end of a dry coffee ${name}`, async () => {
        await startEspresso({ machine, scale: undefined, settings });
        await driver.wait(20_000);
        expectRunning();
        await programEnds();

        expectEnded();
        const { brew, messages } = driver.result();
        expect(brew.brew_time).toBe(19);
        const { length } = pressures();
        await driver.wait(3000);
        expect(pressures().length).withContext('read no more').toBe(length);
        expect(commands()).toEqual([START_P1]);
        expect(messages).toEqual([SHOT_STARTED]);
      });
    }

    it('starts the countdown to an automatic save once', async () => {
      await startEspresso({
        machine,
        scale: undefined,
        settings: SAVES_ITSELF,
      });
      await driver.wait(15_000);
      await programEnds();
      expectEnded();
      const { messages, brews } = driver.result();
      expect(messages).toEqual([SHOT_STARTED, 'SAVING_BREW_COUNTDOWN']);
      expect(brews).toEqual([]);
      await driver.wait(5000);
      expect(driver.result().brews.length).toBe(1);
    });

    test('ends the brew at once as well when the app only records', async () => {
      machine = new SanremoStub({ mode: SanremoYOUMode.LISTENING });
      await awaitShot({ machine, scale: undefined });
      machine.pressProgram(2);
      await driver.wait(20_000);
      expectRunning();
      await programEnds();
      expectEnded();
      expect(commands()).toEqual([]);
    });

    test('ends no brew with a rinse, nor in the wait for the shot', async () => {
      machine = new SanremoStub({ mode: SanremoYOUMode.LISTENING });
      await awaitShot({ machine, scale: undefined });
      machine.pressProgram(5);
      await driver.wait(3000);
      await programEnds();
      expect(phase()).toBe('waiting');

      machine.pressProgram(1);
      await driver.wait(5000);
      expectRunning();
    });

    test('ends the brew as soon as its connection is back, when that was away by then', async () => {
      await startEspresso({ machine, scale: undefined });
      await driver.wait(10_000);
      machine.dropSocket();
      await programEnds();
      await driver.wait(5000);
      expectRunning();
      machine.takeSockets();
      await driver.wait(10_000);
      expectEnded();
    });
  });

  describe('with a scale', () => {
    /** A shot whose program ends after 33 s, with 33.9 g in the cup. */
    const brewToItsEnd = async (
      setup: Omit<Partial<BrewSetup>, 'mode' | 'style'> = {},
    ) => {
      await startEspresso({ machine, scale, ...setup });
      await driver.play(stopAtWeight, { to: 33_000 });
      await programEnds();
    };

    for (const [name, settings] of SETTINGS) {
      test(`lets the brew go on until the coffee is dry, with the end of a dry coffee ${name}`, async () => {
        await startEspresso({ machine, scale, settings });
        await driver.play(stopAtWeight, { to: 33_000 });
        machine.endShot();
        await driver.play(stopAtWeight, { from: 33_000, to: 35_000 });
        expectRunning();

        await driver.play(stopAtWeight, { from: 35_000 });
        await driver.wait(3000);
        expectEnded();
        expect(driver.result().brew.brew_beverage_quantity).toBe(35.9);
        expect(commands()).toEqual([START_P1]);
      });
    }

    test('ends the brew also below the dose, which a dry coffee alone does not', async () => {
      await startEspresso({ machine, scale, settings: ENDS_WHEN_DRY });
      const ristretto = weighed(30, (second) =>
        Math.min(14, Math.max(0, second - 6)),
      );
      await driver.play(ristretto, { to: 24_000 });
      expectRunning();
      machine.endShot();
      await driver.play(ristretto, { from: 24_000 });
      expectEnded();
      expect(driver.result().brew.brew_beverage_quantity).toBe(14);
    });

    test('ends the brew at once when no cup stands on it', async () => {
      await startEspresso({ machine, scale, settings: SETTING_OFF });
      await driver.wait(20_000);
      expectRunning();
      await programEnds();
      expectEnded();
    });

    test('ends the brew at once when the cup is taken away before the coffee is dry', async () => {
      await brewToItsEnd({ settings: SETTING_OFF });
      expectRunning();
      scale.put({ vessel: -200 });
      await driver.wait(500);
      expectEnded();
    });

    it('leaves the coffee in view when it ends the brew with the cup that is taken away', async () => {
      await brewToItsEnd({ settings: SETTING_OFF });
      const { weight, flow, averageFlow } = driver.reading();
      expect(weight).toBeGreaterThan(30);
      scale.put({ vessel: -200 });
      await driver.wait(500);

      expectEnded();
      expect(driver.reading()).toEqual(
        jasmine.objectContaining({ weight, flow, averageFlow }),
      );
      const { brew, live } = driver.result();
      expect(live).toEqual(jasmine.objectContaining({ weight, flow }));
      expect(brew.brew_beverage_quantity).toBe(weight);
    });

    test('ends the brew also where the scale reports only what changes, once that has said nothing for five seconds', async () => {
      await brewToItsEnd({ settings: ENDS_WHEN_DRY });
      await driver.play(stopAtWeight, { from: 33_400, to: 35_000 });
      scale.silent = true;
      await driver.wait(4500);
      expectRunning();
      // The brew looks once a second.
      await driver.wait(1500);
      expectEnded();
    });

    test('ends the brew with a tick of its clock then, and that second begins the pause before "Resume"', async () => {
      await brewToItsEnd({ settings: ENDS_WHEN_DRY });
      scale.silent = true;
      await driver.wait(6000);
      expectEnded();
      await driver.press('resume');

      const { brew, flow } = driver.result();
      expect(flow.pauses.map(({ start }) => Math.ceil(start))).toEqual([
        brew.brew_time,
      ]);
    });

    test('ends the brew so also when the connection of the machine breaks right after its end', async () => {
      await brewToItsEnd({ settings: ENDS_WHEN_DRY });
      machine.dropSocket();
      scale.silent = true;
      await driver.wait(4500);
      expectRunning();
      await driver.wait(1500);
      expectEnded();
    });

    test('lets a brew go on as long, too, that has stood still before', async () => {
      machine = new SanremoStub({ mode: SanremoYOUMode.LISTENING });
      await awaitShot({ machine, scale });
      machine.pressProgram(1);
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.press('finish');
      await driver.wait(10_000);
      await driver.press('resume');
      await driver.play(stopAtWeight, { from: 20_000, to: 33_000 });
      machine.endShot();
      await driver.play(stopAtWeight, { from: 33_000, to: 35_000 });
      expectRunning();
      await driver.play(stopAtWeight, { from: 35_000 });
      await driver.wait(3000);
      expectEnded();
    });

    test('ends the brew at once when the scale is away', async () => {
      await startEspresso({ machine, scale });
      await driver.play(stopAtWeight, { to: 30_000 });
      await driver.disconnectScale();
      await driver.wait(3000);
      expectRunning();
      await programEnds();
      expectEnded();
    });

    it('ends the brew at once when its weight is ignored', async () => {
      await startEspresso({
        machine,
        scale,
        settings: {
          ...ENDS_WHEN_DRY,
          bluetooth_scale_ignore_weight_button_active: true,
        },
      });
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.press('ignore');
      await driver.play(stopAtWeight, { from: 20_000, to: 33_000 });
      expectRunning();
      await programEnds();
      expectEnded();
    });

    test('is no reason beside the weight at which the app has stopped it before', async () => {
      machine = new SanremoStub({ stopAtWeight: 36 });
      await startEspresso({ machine, scale });
      await driver.play(stopAtWeight);
      await driver.wait(3000);
      expect([phase(), reason()]).toEqual(['done', 'weightReached']);
      expect(commands()).toEqual([START_P1, STOP_P1]);
    });

    describe('of a Meticulous, for which the scale weighs as it was away at the start,', () => {
      /** Its shot is over by then, and the coffee still drips. */
      beforeEach(async () => {
        expectUnseen([jasmine.stringContaining('could not connect')]);
        const meticulous = aMeticulous();
        await openEspresso({
          machine: meticulous,
          scale,
          settings: {
            ...ENDS_WHEN_DRY,
            bluetooth_scale_ignore_weight_button_active: true,
          },
        });
        meticulous.goAway();
        await driver.press('start');
        await driver.play(stopAtWeight, { to: 2000 });
        meticulous.brew();
        await driver.play(stopAtWeight, { from: 2000, to: 10_000 });
        meticulous.comeBack();
        meticulous.connectAgain();
        await driver.play(stopAtWeight, { from: 10_000, to: 34_000 });
        expectRunning();
      });

      test('lets the brew go on until the coffee is dry', async () => {
        await driver.play(stopAtWeight, { from: 34_000 });
        await driver.wait(3000);
        expectEnded();
        expect(driver.result().brew.brew_beverage_quantity).toBe(35.9);
      });

      test('ends the brew once the scale has gone', async () => {
        await driver.disconnectScale();
        await driver.wait(1000);
        expectEnded();
      });

      it('ends the brew once its weight is ignored', async () => {
        await driver.press('ignore');
        await driver.wait(1000);
        expectEnded();
      });

      test('ends the brew once a scale that reports only what changes has said nothing for five seconds', async () => {
        scale.silent = true;
        await driver.wait(4500);
        expectRunning();
        await driver.wait(1500);
        expectEnded();
      });
    });

    test('is not waited for once the app has told it to stop and its connection breaks', async () => {
      expectUnseen([jasmine.stringContaining('before the stop was confirmed')]);
      machine = new SanremoStub({ stopAtWeight: 13 });
      await startEspresso({ machine, scale, settings: ENDS_WHEN_DRY });
      const ristretto = weighed(30, (second) =>
        Math.min(14, Math.max(0, second - 6)),
      );
      await driver.play(ristretto, { to: 18_500 });
      expect(commands()).toEqual([START_P1, STOP_P1]);
      machine.dropSocket();
      await driver.play(ristretto, { from: 18_500, to: 20_000 });
      expectRunning();
      await driver.play(ristretto, { from: 20_000 });
      expect([phase(), reason()]).toEqual(['done', 'flowEnded']);
      expect(driver.result().brew.brew_beverage_quantity).toBe(14);
      machine.takeSockets();
      await driver.wait(6000);
      expect(commands()).toEqual([START_P1, STOP_P1]);
    });

    test('lets a brew with another kind of method go on as long, too', async () => {
      await openPourOver({ machine, scale, dose: 18 });
      await driver.press('start');
      await driver.play(stopAtWeight, { to: 33_000 });
      machine.endShot();
      await driver.play(stopAtWeight, { from: 33_000, to: 35_000 });
      expectRunning();
      await driver.play(stopAtWeight, { from: 35_000 });
      await driver.wait(3000);
      expectEnded();
      expect(driver.result().brew.brew_quantity).toBe(35.9);
    });
  });

  describe('counts for that shot alone:', () => {
    test('another one that begins while the coffee still drips is recorded to its own end', async () => {
      const twoShots = weighed(40, (second) =>
        second < 12
          ? Math.max(0, 2 * (second - 2))
          : Math.min(50, 20 + 2 * Math.max(0, second - 16)),
      );
      await startEspresso({ machine, scale, settings: SETTING_OFF });
      await driver.play(twoShots, { to: 12_000 });
      machine.endShot();
      await driver.play(twoShots, { from: 12_000, to: 13_000 });
      machine.pressProgram(2);
      await driver.play(twoShots, { from: 13_000, to: 30_000 });
      expectRunning();
      machine.endShot();
      await driver.play(twoShots, { from: 30_000 });
      expectEnded();
    });

    test('a brew that goes on after it is ended only by the next one', async () => {
      await startEspresso({ machine, scale: undefined });
      await driver.wait(15_000);
      await programEnds();
      expectEnded();

      await driver.press('resume');
      await driver.wait(5000);
      expectRunning();
      machine.pressProgram(1);
      await driver.wait(5000);
      expectRunning();
      await programEnds();
      expectEnded();
    });

    test('the one that "Done" brings about does not end a brew that goes on at once', async () => {
      await startEspresso({ machine, scale: undefined });
      await driver.wait(15_000);
      await driver.press('finish');
      await driver.press('resume');
      await driver.wait(5000);
      expect(machine.brews).toBeFalse();
      expectRunning();
    });

    test('one after a "Done" whose stop was not taken ends the brew that goes on', async () => {
      expectUnseen([jasmine.stringContaining('Stop not confirmed')]);
      machine.ignoresStops = true;
      await startEspresso({ machine, scale: undefined });
      await driver.wait(15_000);
      await driver.press('finish');
      await driver.press('resume');
      await driver.wait(8000);
      expectRunning();
      await programEnds();
      expectEnded();
    });

    test('one after a "Done" that has sent no stop ends the brew that goes on', async () => {
      machine = new SanremoStub({ mode: SanremoYOUMode.LISTENING });
      await awaitShot({ machine, scale: undefined });
      machine.pressProgram(1);
      await driver.wait(10_000);
      await driver.press('finish');
      await driver.press('resume');
      await driver.wait(3000);
      expectRunning();
      await programEnds();
      expectEnded();
    });
  });
});
