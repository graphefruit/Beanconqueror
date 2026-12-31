import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { MeticulousBrewMachine } from '../machines/meticulous';
import { inNumbers, least, rounded } from './brew-in-numbers';
import { BrewSessionDriver } from './brew-session-driver';
import { INTERRUPTED, MeticulousStub } from './machine-stubs';
import { RecordedPressure, RecordedScale } from './recorded-devices';
import { useBrewSession } from './use-brew-session';

const TEXT = 'PREPARATION_DEVICE.TYPE_METICULOUS';
const STARTED = `${TEXT}.SHOT_STARTED`;
const ENDED = `${TEXT}.SHOT_ENDED`;
const OUT_OF_REACH = 'PREPARATION_DEVICE.TYPE_SANREMO_YOU.WE_COULD_NOT_CONNECT';

/**
 * Whole brews with a Meticulous, which ends its shots itself. What one shot
 * leaves in the graph is in brew-session.characterization.spec.ts, and how the
 * requests look in meticulousDevice-wire.spec.ts.
 */
describe('Brew session', () => {
  let driver: BrewSessionDriver;
  const { test, expectUnseen, openEspresso, phase, commands } = useBrewSession(
    (own) => (driver = own),
  );

  describe('a brew with a Meticulous', () => {
    const profiles = { morning: 'Morning', evening: 'Evening' };
    let machine: MeticulousStub;

    /** Opens the form with the machine; `options` and `setup` say what is different. */
    const open = (
      options: Partial<ConstructorParameters<typeof MeticulousStub>[0]> = {},
      setup: Parameters<typeof openEspresso>[0] = {},
    ) => {
      machine = new MeticulousStub({ profiles, chosen: 'evening', ...options });
      // It has a scale of its own.
      return openEspresso({ machine, scale: undefined, ...setup });
    };
    const start = async (...setup: Parameters<typeof open>) => {
      await open(...setup);
      await driver.press('start');
    };
    /** Taps the main button, whatever it offers, and starts the shot at the machine two seconds later. */
    const startAtTheMachine = async () => {
      setTimeout(() => machine.brew(), 2000);
      await driver.press(driver.buttons().main);
      await driver.wait(4000);
    };

    const weights = () =>
      driver.result().flow.weight.map(({ actual_weight }) => actual_weight);

    it('is recorded from its first report of a shot that was started at the machine', async () => {
      await open({ chosen: '' });
      await startAtTheMachine();
      await driver.wait(35_000);

      const { brew, flow, messages } = driver.result();
      expect(commands()).toEqual([]);
      expect(messages.slice(-2)).toEqual([STARTED, ENDED]);
      expect(phase()).toBe('done');
      expect(brew.pressure_profile).toBe('Morning');
      expect(brew.brew_time).toBe(30);
      expect(brew.brew_beverage_quantity).toBe(36);
      expect(inNumbers(flow).weight).toEqual([300, 903006]);
      expect(inNumbers(flow).pressure).toEqual([300, 330770]);
    });

    it('shows the weight of each report at once, and takes it as the amount once a second and at the end', async () => {
      await start();
      // In the middle of a second.
      await driver.wait(12_500);
      const { brew, live } = driver.result();
      const [ofSecond, grams] = [weights().at(-6), weights().at(-1)];
      expect(grams).toBeGreaterThan(ofSecond);
      expect(live.weight).toBe(grams);
      expect(brew.brew_beverage_quantity).toBeCloseTo(ofSecond, 1);

      await driver.press('finish');
      const amount = driver.result().brew.brew_beverage_quantity;
      expect(amount).toBeCloseTo(weights().at(-1), 1);
    });

    it('is recorded from the tap on when somebody has started its shot before', async () => {
      await open({ chosen: '' });
      machine.brew();
      await driver.wait(6000);
      await driver.press(driver.buttons().main);
      await driver.wait(30_000);

      const { brew, messages } = driver.result();
      expect(messages).toEqual(['BREW_BAR.WAITING', STARTED, ENDED]);
      expect(phase()).toBe('done');
      expect(brew.brew_time).toBe(25);
      expect(weights().length).toBe(250);
    });

    for (const flowTold of [0, null] as const) {
      test(`has the flow of its weight where it tells ${flowTold} in place of its own`, async () => {
        await start({ flowTold });
        await driver.wait(15_000);
        const flows = driver
          .result()
          .flow.realtimeFlow.map(({ flow_value }) => rounded(flow_value));
        expect(flows.slice(-5)).toEqual([2, 2, 2, 2, 2]);
      });
    }

    test('is asked for no stop when it has ended its shot itself', async () => {
      const stop = spyOn(
        MeticulousBrewMachine.prototype,
        'stop',
      ).and.callThrough();
      await start();
      await driver.wait(35_000);
      expect(phase()).toBe('done');
      expect(stop).not.toHaveBeenCalled();
    });

    it('is ended by nothing but itself, also beside a scale on which nothing moves', async () => {
      const scale = new RecordedScale();
      await open({}, { scale });
      await driver.press('start');
      scale.put({ brew: 40 });
      await driver.wait(28_000);
      expect(phase()).toBe('running');
      await driver.wait(3000);
      expect(phase()).toBe('done');
      expect(driver.result().brew.brew_time).toBe(30);
    });

    it('is recorded to the end it reports also where its pressure falls before that and the settings end a brew with it', async () => {
      await start(
        {},
        {
          settings: {
            pressure_threshold_stop_shot_active: true,
            pressure_threshold_stop_shot_bar: 2.5,
          },
        },
      );
      await driver.wait(35_000);
      expect(phase()).toBe('done');
      expect(driver.result().brew.brew_time).toBe(30);
      expect(driver.result().messages).toEqual([STARTED, ENDED]);
      expect(weights().length).toBe(300);
    });

    it('is started by nobody when the chosen profile is no longer there', async () => {
      await open({ chosen: 'gone' });
      await startAtTheMachine();
      expect(commands()).toEqual([]);
      expect(driver.result().messages.at(-1)).toBe(STARTED);
    });

    describe('whose chosen profile cannot be loaded', () => {
      beforeEach(async () => {
        await open();
        machine.failing.add('load');
        await driver.press('start');
        await driver.wait(3000);
      });

      it('is not started, and the brew says so', () => {
        expect(commands()).toEqual(['load evening']);
        expect(driver.result().messages).toEqual([
          `${TEXT}.PROFILE_NOT_LOADED`,
        ]);
      });

      it('is recorded all the same once somebody starts it at the machine', async () => {
        machine.brew();
        await driver.wait(35_000);
        const { brew, messages } = driver.result();
        expect(messages.slice(1)).toEqual([STARTED, ENDED]);
        expect(brew.brew_time).toBe(30);
        expect(brew.pressure_profile).toBe('Morning');
        expect(weights().length).toBe(300);
      });

      it('begins the brew with that shot also when it was away before', async () => {
        machine.goAway();
        await driver.wait(4000);
        machine.comeBack();
        await driver.wait(5000);
        machine.brew();
        await driver.wait(5000);
        const { brew, messages } = driver.result();
        expect(messages.slice(1)).toEqual([INTERRUPTED, STARTED]);
        expect(brew.brew_time).toBe(3);
      });
    });

    itKnownWrong(
      'gives the app free again when it does not take the start',
      'a message to wait for the shot covers the app, and nothing says that it did not start',
      async () => {
        await open();
        machine.failing.add('start');
        await expectAsync(driver.press('start')).toBeResolved();
      },
    );

    it('is sent nothing by "Done", which only ends the recording', async () => {
      await start();
      await driver.wait(15_000);
      await driver.press('finish');
      const { length } = weights();
      await driver.wait(20_000);

      expect(commands()).toEqual(['load evening', 'start']);
      expect(driver.result().messages).toEqual([STARTED]);
      expect(weights().length).toBe(length);
      expect(phase()).toBe('done');
    });

    test('is sent nothing by "Resume"', async () => {
      await start();
      await driver.wait(10_000);
      await driver.press('finish');
      await driver.press('resume');
      await driver.wait(3000);
      expect(commands()).toEqual(['load evening', 'start']);
    });

    describe('that goes on after a pause', () => {
      /** Pauses the brew twelve seconds after its start, for so long. */
      const pauseFor = async (ms: number) => {
        await start();
        await driver.wait(12_000);
        await driver.press('finish');
        await driver.wait(ms);
        await driver.press('resume');
      };

      it('is read on, to the end the machine reports', async () => {
        await pauseFor(1000);
        const { length } = weights();
        await driver.wait(3000);
        expect(weights().length).toBe(length + 30);

        await driver.wait(20_000);
        const { brew, messages } = driver.result();
        expect(phase()).toBe('done');
        expect(messages).toEqual([STARTED, ENDED]);
        expect(brew.brew_time).toBe(29);
        expect(brew.brew_beverage_quantity).toBe(36);
        expect(brew.coffee_first_drip_time).toBe(8);
      });

      it('runs until "Done" when its shot was over during the pause', async () => {
        await pauseFor(30_000);
        const { length } = weights();
        await driver.wait(10_000);
        expect(phase()).toBe('running');
        expect(weights().length).toBe(length);
        expect(driver.result().messages).toEqual([STARTED]);
      });

      for (const [where, beside] of [
        ['', () => ({})],
        [
          ' beside a pressure sensor',
          () => ({ pressure: new RecordedPressure() }),
        ],
      ] as const) {
        it(`has the name of its shot also when that begins only then${where}`, async () => {
          await open({ chosen: '' }, beside());
          await driver.press(driver.buttons().main);
          await driver.press('timer');
          await driver.wait(3000);
          await driver.press('finish');
          await driver.press('resume');
          machine.brew();
          await driver.wait(3000);
          expect(driver.result().brew.pressure_profile).toBe('Morning');
        });
      }

      it('takes another shot into its graph, but neither its time nor its name', async () => {
        await pauseFor(30_000);
        const { length } = weights();
        machine.choose('morning');
        machine.brew();
        await driver.wait(5000);
        const { brew, messages } = driver.result();
        expect(weights().length).toBe(length + 40);
        expect(brew.brew_time).toBeGreaterThan(12);
        expect(brew.pressure_profile).toBe('Evening');
        expect(messages).toEqual([STARTED]);
      });
    });

    it('is started and recorded once more in the same connection', async () => {
      await start();
      await driver.wait(35_000);
      const first = inNumbers(driver.result().flow);
      await driver.press('reset');
      await driver.press('start');
      await driver.wait(35_000);

      const { brew, flow, messages } = driver.result();
      expect(machine.connections).toBe(1);
      expect(commands()).toEqual([
        'load evening',
        'start',
        'load evening',
        'start',
      ]);
      expect(messages).toEqual([STARTED, ENDED, STARTED, ENDED]);
      expect(brew.brew_time).toBe(30);
      expect(brew.brew_beverage_quantity).toBe(36);
      const { weight, pressure } = inNumbers(flow);
      expect([weight, pressure]).toEqual([first.weight, first.pressure]);
    });

    describe('that is started once more in the same connection', () => {
      beforeEach(async () => {
        await start();
        await driver.wait(35_000);
        await driver.press('reset');
        await driver.press('start');
        await driver.wait(5000);
        expect(new Set(weights()))
          .withContext('nothing flows yet')
          .toEqual(new Set([0]));
      });

      itKnownWrong(
        'has no flow below zero before the first coffee',
        'its driver smooths the weight on from the shot before',
        () => {
          const { realtimeFlow } = driver.result().flow;
          expect(
            least(realtimeFlow.map(({ flow_value }) => flow_value)),
          ).toBeGreaterThanOrEqual(0);
        },
      );
    });

    describe('whose second shot is started at the machine with another profile', () => {
      beforeEach(async () => {
        await open({ chosen: '' });
        await startAtTheMachine();
        await driver.wait(35_000);
        await driver.press('reset');
        machine.choose('evening');
        await startAtTheMachine();
      });

      test('is recorded once more in the same connection', async () => {
        await driver.wait(35_000);
        const { brew, flow } = driver.result();
        expect(machine.connections).toBe(1);
        expect(commands()).toEqual([]);
        expect(brew.brew_time).toBe(30);
        expect(inNumbers(flow).weight).toEqual([300, 903006]);
      });

      test('gives the brew the name of that profile', () =>
        expect(driver.result().brew.pressure_profile).toBe('Evening'));
    });

    it('gives each brew the name of its own shot, also after another method without a timer', async () => {
      await open({ chosen: '' }, { otherMethod: { hides: ['brew_time'] } });
      await driver.press('waitForMachine');
      machine.brew();
      await driver.wait(1800);
      await driver.press('finish');
      expect(driver.result().brew.pressure_profile).toBe('Morning');
      const time = await driver.shown('time');
      await driver.changeMethod();
      await driver.changeMethod();
      // The brew is still there, though the timer is a new one.
      expect(driver.buttons().side).toContain('resume');
      expect(await driver.shown('time')).toBe(time);

      await driver.press('reset');
      machine.choose('evening');
      await driver.press('waitForMachine');
      machine.brew();
      await driver.wait(3000);
      expect(driver.result().brew.pressure_profile).toBe('Evening');
    });

    describe('whose connection is lost during the shot', () => {
      beforeEach(async () => {
        await start();
        await driver.wait(10_000);
        machine.loseConnection();
      });

      it('is recorded to its end once the connection is back', async () => {
        await driver.wait(3000);
        machine.connectAgain();
        await driver.wait(25_000);
        expect(phase()).toBe('done');
        expect(driver.result().brew.brew_time).toBe(30);
        expect(driver.result().brew.brew_beverage_quantity).toBeGreaterThan(0);
        expect(driver.result().messages).toEqual([STARTED, ENDED]);
        expect(machine.connections).toBe(1);
      });

      test('adds half a second of its last report to the graph, and nothing after that', async () => {
        const { length } = weights();
        await driver.wait(500);
        expect(weights().length).toBe(length + 4);
        await driver.wait(3000);
        expect(weights().length).toBe(length + 4);
      });

      for (const [how, away] of [
        ['nothing comes any more', () => undefined],
        ['it is not found again', () => machine.goAway()],
      ] as const) {
        it(`is said to be away once when ${how}, and the brew runs on`, async () => {
          away();
          await driver.wait(60_000);
          expect(driver.result().messages).toEqual([STARTED, INTERRUPTED]);
          expect(phase()).toBe('running');
        });
      }

      it('is recorded to its end also when the app finds it again only later', async () => {
        machine.goAway();
        await driver.wait(6000);
        machine.comeBack();
        await driver.wait(20_000);
        expect(phase()).toBe('done');
        expect(driver.result().brew.brew_time).toBe(30);
        expect(driver.result().messages).toEqual([STARTED, INTERRUPTED, ENDED]);
      });

      it('begins no shot with its last report when the next brew waits for one', async () => {
        await driver.press('finish');
        await driver.press('reset');
        await driver.tap('start');
        await driver.wait(3000);
        expect(driver.result().messages).toEqual([STARTED]);
        expect(weights()).toEqual([]);
      });
    });

    describe('that is lost before its shot shows', () => {
      beforeEach(async () => {
        await open();
        // It heats up first.
        machine.failing.add('start');
        await driver.tap('start');
        await driver.wait(5000);
        machine.goAway();
        await driver.wait(1000);
      });

      it('no longer covers the app with the message that its shot starts soon', async () => {
        expect(driver.result().messages).toEqual([INTERRUPTED]);
        // The end of the brew would take it away as well.
        await driver.press('bloom');
        expect(phase()).toBe('running');
      });

      it('begins the brew with its shot all the same once it is there again', async () => {
        machine.comeBack();
        await driver.wait(5000);
        machine.brew();
        await driver.wait(5000);
        expect(driver.result().messages).toEqual([INTERRUPTED, STARTED]);
        expect(driver.result().brew.brew_time).toBe(3);
        expect(weights().length).toBe(40);
      });
    });

    it('takes the message that its shot starts soon away with the form', async () => {
      await open();
      // It heats up first.
      machine.failing.add('start');
      await driver.tap('start');
      await driver.wait(1000);
      expect(driver.isCovered()).toBeTrue();

      await driver.leave();
      expect(driver.isCovered()).toBeFalse();
    });

    it('is said to be out of reach when it is away by the time the app starts it', async () => {
      expectUnseen([jasmine.stringContaining('could not connect')]);
      await open();
      machine.goAway();
      await driver.press('start');
      await driver.wait(3000);
      const { brew, messages } = driver.result();
      expect(messages).toEqual([`${TEXT}.PROFILE_NOT_LOADED`, OUT_OF_REACH]);
      expect(commands()).toEqual([]);
      expect(phase()).toBe('running');
      expect(brew.brew_time).toBe(3);
    });

    describe('that the app still looks for when a brew waits for its shot anew', () => {
      beforeEach(async () => {
        expectUnseen([jasmine.stringContaining('could not connect')]);
        await open({ chosen: '' });
        await driver.press('waitForMachine');
        // Nobody answers at the address of one that is switched off.
        machine.connectsAfter = 5000;
        machine.goAway();
        await driver.wait(1000);
        await driver.press('stopWaiting');
        await driver.press('waitForMachine');
      });

      it('is said to be out of reach, and the brew waits no longer', async () => {
        await driver.wait(3000);
        const { brew, messages } = driver.result();
        expect(messages.slice(2)).toEqual(['BREW_BAR.WAITING', OUT_OF_REACH]);
        expect(phase()).toBe('running');
        expect(brew.brew_time).toBe(3);
      });

      test('is recorded into the brew all the same once it was found', async () => {
        machine.comeBack();
        await driver.wait(5000);
        machine.brew();
        await driver.wait(4000);
        expect(weights().length).toBe(30);
        expect(driver.result().brew.brew_time).toBe(9);
      });
    });

    it('is awaited on when a button of the scale beside it is pressed before its shot shows', async () => {
      const scale = new RecordedScale();
      await open({}, { scale });
      machine.failing.add('start');
      await driver.tap('start');
      await driver.wait(2000);
      scale.pressButton(SCALE_TIMER_COMMAND.STOP);
      await driver.wait(1000);
      expect([phase(), driver.isCovered()]).toEqual(['running', true]);

      machine.brew();
      await driver.wait(3000);
      expect(driver.isCovered()).toBeFalse();
      expect(driver.result().brew.brew_time).toBe(1);
    });

    it('is read no more once another method is chosen in the middle of its shot', async () => {
      await open({}, { otherMethod: {} });
      await driver.press('start');
      await driver.wait(10_000);
      await driver.changeMethod();
      const { length } = weights();
      await driver.wait(3000);
      expect(weights().length).toBe(length);
    });

    it('is no machine of the brew when it is away on opening, and the brew says so', async () => {
      await start({ unreachable: true });
      await driver.wait(3000);
      expect(driver.result().messages).toEqual([
        `${TEXT}.ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED`,
      ]);
      expect(driver.result().brew.brew_time).toBe(3);
      expect(commands()).toEqual([]);
    });

    it('is left alone when the form is left before it is connected', async () => {
      await open(
        { connectsAfter: 5000 },
        { dose: undefined, unanswered: true },
      );
      await driver.leave();
      await driver.wait(10_000);
      expect(machine.connected).toBeFalse();
      expect(commands()).toEqual([]);
      expect(driver.result().messages).toEqual([]);
    });

    for (const [how, letGo] of [
      ['the form is left', () => driver.leave()],
      ['another method is chosen', () => driver.changeMethod()],
    ] as const) {
      describe(`when ${how} while its profile loads`, () => {
        /** What is rejected afterwards without anybody handling it. */
        let rejected: string[];

        beforeEach(async () => {
          await open({}, { otherMethod: {} });
          machine.loadsFor = 2000;
          await driver.press('start');
          await letGo();
          await jasmine.spyOnGlobalErrorsAsync(async (uncaught) => {
            await driver.wait(5000);
            rejected = uncaught.calls.allArgs().map(String);
          });
        });

        it('is read no more, and its connection is closed', () => {
          expect(commands()[0]).toBe('load evening');
          expect(machine.connections).toBe(1);
          expect(machine.connected).toBeFalse();
          expect(weights()).toEqual([]);
        });

        it('is not started any more', () =>
          expect(commands()).toEqual(['load evening']));

        it('is asked for nothing once the brew has given it back', () =>
          expect(rejected).toEqual([]));
      });
    }

    test('is left alone when the form is left in the middle of a shot', async () => {
      await start();
      await driver.wait(15_000);
      await driver.leave();
      const left = driver.result();
      await driver.wait(20_000);
      expect(driver.result()).toEqual(left);
      expect(commands()).toEqual(['load evening', 'start']);
      expect(machine.connected).toBeFalse();
      expect(driver.running()).toEqual([]);
    });
  });
});
