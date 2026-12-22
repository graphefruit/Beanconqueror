import { itKnownWrong } from '../../test-utils/known-wrong';
import { inNumbers } from './brew-in-numbers';
import { BrewSessionDriver } from './brew-session-driver';
import { MeticulousStub } from './machine-stubs';
import { useBrewSession } from './use-brew-session';

const TEXT = 'PREPARATION_DEVICE.TYPE_METICULOUS';
const STARTED = `${TEXT}.SHOT_STARTED`;
const ENDED = `${TEXT}.SHOT_ENDED`;

/**
 * Whole brews with a Meticulous, which ends its shots itself. What one shot
 * leaves in the graph is in brew-session.characterization.spec.ts, and how the
 * requests look in meticulousDevice-wire.spec.ts.
 */
describe('Brew session', () => {
  let driver: BrewSessionDriver;
  const { openEspresso, phase, commands } = useBrewSession(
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

    it('is started by nobody when the chosen profile is no longer there', async () => {
      await open({ chosen: 'gone' });
      await startAtTheMachine();
      expect(commands()).toEqual([]);
      expect(driver.result().messages.at(-1)).toBe(STARTED);
    });

    itKnownWrong(
      'is not started when the chosen profile cannot be loaded',
      'it brews with the profile that was loaded before',
      async () => {
        await open();
        machine.failing.add('load');
        await driver.press('start');
        await driver.wait(3000);
        expect(commands()).toEqual(['load evening']);
      },
    );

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

    it('is sent nothing by "Resume"', async () => {
      await start();
      await driver.wait(10_000);
      await driver.press('finish');
      await driver.press('resume');
      await driver.wait(3000);
      expect(commands()).toEqual(['load evening', 'start']);
    });

    itKnownWrong(
      'is read on after "Resume"',
      'its weight, flow and pressure are missing from then on',
      async () => {
        await start();
        await driver.wait(12_000);
        await driver.press('finish');
        const { length } = weights();
        await driver.press('resume');
        await driver.wait(3000);
        expect(weights().length).toBeGreaterThan(length);
      },
    );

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

    describe('whose second shot is started at the machine with another profile', () => {
      beforeEach(async () => {
        await open({ chosen: '' });
        await startAtTheMachine();
        await driver.wait(35_000);
        await driver.press('reset');
        machine.choose('evening');
        await startAtTheMachine();
      });

      it('is recorded once more in the same connection', async () => {
        await driver.wait(35_000);
        const { brew, flow } = driver.result();
        expect(machine.connections).toBe(1);
        expect(commands()).toEqual([]);
        expect(brew.brew_time).toBe(30);
        expect(inNumbers(flow).weight).toEqual([300, 903006]);
      });

      itKnownWrong(
        'gives the brew the name of that profile',
        'the name stays that of the profile that was loaded when the app connected',
        () => expect(driver.result().brew.pressure_profile).toBe('Evening'),
      );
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

      itKnownWrong(
        'adds nothing to the graph meanwhile',
        'its last report counts on',
        async () => {
          const { length } = weights();
          await driver.wait(3000);
          expect(weights().length).toBe(length);
        },
      );

      itKnownWrong(
        'is told to be lost when it is not found again',
        'the brew runs on with the last report until a tap, and says nothing',
        async () => {
          machine.stayAway();
          await driver.wait(60_000);
          expect(driver.result().messages.length).toBeGreaterThan(1);
        },
      );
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

    describe('when the form is left while its profile loads', () => {
      /** What is rejected afterwards without anybody handling it. */
      let rejected: string[];

      beforeEach(async () => {
        await open();
        machine.loadsFor = 2000;
        await driver.press('start');
        await driver.leave();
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

      itKnownWrong(
        'is not started any more',
        'once the profile is loaded it begins a shot that nobody records',
        () => expect(commands()).toEqual(['load evening']),
      );

      itKnownWrong(
        'is asked for nothing once the brew has given it back',
        'the brew reaches for it after the start and fails unseen',
        () => expect(rejected).toEqual([]),
      );
    });

    it('is left alone when the form is left in the middle of a shot', async () => {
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
