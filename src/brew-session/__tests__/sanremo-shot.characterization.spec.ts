import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { itKnownWrong, wrongToday } from '../../test-utils/known-wrong';
import { inNumbers } from './brew-in-numbers';
import {
  BrewSessionDriver,
  brewSessionDriver,
  BrewSetup,
  ENDS_WHEN_DRY,
} from './brew-session-driver';
import {
  SanremoStub,
  SHOT_ENDED,
  SHOT_STARTED,
  START_P1,
  startOf,
  STOP_P1,
  STOP_P1_OVER_HTTP,
  stopOf,
} from './machine-stubs';
import { RecordedScale, SET_BACK } from './recorded-devices';
import gap from './recordings/gap.json';
import lateStop from './recordings/late-stop.json';
import stopAtWeight from './recordings/stop-at-weight.json';

const {
  LISTENING,
  PROFILE_P1_CONTROLLING,
  PROFILE_P2_CONTROLLING,
  PROFILE_P3_CONTROLLING,
  MANUAL_CONTROLLING,
} = SanremoYOUMode;
const TEXT = 'PREPARATION_DEVICE.TYPE_SANREMO_YOU';
const NOT_CONFIRMED = `${TEXT}.STOP_NOT_CONFIRMED`;

/**
 * Whole brews with a Sanremo YOU on its own firmware, from the taps in the
 * form to the requests and frames of the network. Those with a weight to
 * stop at are in brew-session.characterization.spec.ts as well.
 */
describe('Brew session', () => {
  let driver: BrewSessionDriver;
  /** What goes wrong without a word to the user: nothing, unless the spec is about it. */
  let unseen: string[] | jasmine.AsymmetricMatcher<unknown>;

  beforeEach(() => {
    driver = brewSessionDriver();
    unseen = [];
  });

  afterEach(async () => {
    expect(await driver.close())
      .withContext('gone wrong unseen')
      .toEqual(unseen as string[]);
  });

  const phase = () => driver.buttons().phase;
  const received = () => driver.result().toMachine;
  const commands = () => received().map(([, command]) => command);
  const pressures = () =>
    driver
      .result()
      .flow.pressureFlow.map(({ actual_pressure }) => actual_pressure);

  describe('a brew with a Sanremo YOU', () => {
    type Setup = Omit<Partial<BrewSetup>, 'mode' | 'style' | 'machine'>;
    /** Opens the form on a scale; `setup` says what is different. */
    const open = (machine: SanremoStub, setup: Setup = {}) =>
      driver.open({
        mode: 'form',
        style: PREPARATION_STYLE_TYPE.ESPRESSO,
        machine,
        scale: new RecordedScale(),
        settings: ENDS_WHEN_DRY,
        dose: 18,
        ...setup,
      });
    /** Taps the main button, whatever it offers with this machine. */
    const start = async (...setup: Parameters<typeof open>) => {
      await open(...setup);
      await driver.press(driver.buttons().main);
    };

    for (const { mode, button, program } of [
      { mode: PROFILE_P1_CONTROLLING, button: 'p1', program: 1 },
      { mode: PROFILE_P2_CONTROLLING, button: 'p2', program: 2 },
      { mode: PROFILE_P3_CONTROLLING, button: 'p3', program: 3 },
      { mode: MANUAL_CONTROLLING, button: 'man', program: 4 },
    ] as const) {
      it(`starts ${mode} over HTTP and stops it at the weight with its own number`, async () => {
        await start(new SanremoStub({ mode, stopAtWeight: 36 }));
        await driver.play(stopAtWeight);
        expect(received()).toEqual([
          [0, startOf(button)],
          [33060, stopOf(program)],
        ]);
        expect(driver.result().messages).toEqual([SHOT_STARTED, SHOT_ENDED]);
      });
    }

    it('begins its times with the shot, not with the tap', async () => {
      await start(new SanremoStub(), { scale: undefined });
      await driver.wait(3500);
      const { brew, flow, messages } = driver.result();
      expect(brew.brew_time).toBe(2);
      expect(flow.pressureFlow[0].brew_time).toBe('0.0');
      expect(messages).toEqual([SHOT_STARTED]);
    });

    it('is recorded with pressure, temperature and water of each report', async () => {
      await start(new SanremoStub(), { scale: undefined });
      await driver.wait(10_000);
      expect(inNumbers(driver.result().flow)).toEqual({
        pressureTime: [94, 25737.4],
        pressure: [94, 38737.5],
        temperatureTime: [94, 26149.25],
        temperature: [94, 415245],
        water: [94, 44819.5],
        waterPerSecond: [94, 10090.9],
      });
    });

    it('is stopped once with "Done", confirmed without a word, and read no more', async () => {
      await start(new SanremoStub({ stopAtWeight: 36 }));
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.press('finish');
      const { length } = pressures();
      await driver.wait(5000);

      expect(received()).toEqual([
        [0, START_P1],
        [20_000, STOP_P1],
      ]);
      expect(driver.result().messages).toEqual([SHOT_STARTED]);
      expect(pressures().length).toBe(length);
    });

    it('is sent no stop by "Done" once its program has ended, as that would start it', async () => {
      const machine = new SanremoStub();
      await start(machine, { scale: undefined });
      await driver.wait(20_000);
      machine.endShot();
      await driver.wait(1000);
      await driver.press('finish');
      await driver.wait(5000);

      expect(commands()).toEqual([START_P1]);
      expect(driver.result().messages).toEqual([SHOT_STARTED]);
    });

    it('is recorded until the coffee is dry when its program ends by itself, and sent no stop', async () => {
      const machine = new SanremoStub({ stopAtWeight: 60 });
      await start(machine);
      await driver.play(stopAtWeight, { to: 33_000 });
      machine.endShot();
      await driver.play(stopAtWeight, { from: 33_000 });
      await driver.wait(3000);

      expect(phase()).toBe('done');
      expect(driver.result().brew.brew_beverage_quantity).toBe(35.9);
      expect(commands()).toEqual([START_P1]);
      expect(driver.result().messages).toEqual([SHOT_STARTED]);
    });

    itKnownWrong(
      'ends the brew with its program where there is no scale',
      'the time runs on until a tap',
      async () => {
        const machine = new SanremoStub();
        await start(machine, { scale: undefined });
        await driver.wait(20_000);
        machine.endShot();
        await driver.wait(3000);
        expect(phase()).toBe('done');
      },
    );

    itKnownWrong(
      'is stopped when the coffee stops flowing before the target',
      'only the recording ends, and the machine runs on',
      async () => {
        await start(new SanremoStub({ stopAtWeight: 60 }));
        await driver.play(gap);
        await driver.wait(3000);
        expect(phase()).withContext('ended by the scale').toBe('done');
        expect(commands()).toEqual([START_P1, STOP_P1]);
      },
    );

    it('takes a rinse for no shot, but the paddle for one', async () => {
      const machine = new SanremoStub({ mode: LISTENING });
      await start(machine, { scale: undefined });
      machine.pressProgram(5);
      await driver.wait(5000);
      expect(driver.result().messages).not.toContain(SHOT_STARTED);
      expect(pressures()).toEqual([]);

      machine.pressProgram(6);
      await driver.wait(5000);
      expect(driver.result().messages).toContain(SHOT_STARTED);
      expect(pressures().length).toBe(49);
      expect(received()).toEqual([]);
    });

    it('is sent nothing by "Done" when the app only records', async () => {
      const machine = new SanremoStub({ mode: LISTENING });
      await start(machine);
      machine.pressProgram(2);
      await driver.play(stopAtWeight, { to: 20_000 });
      await driver.press('finish');
      await driver.wait(5000);
      expect(received()).toEqual([]);
    });

    itKnownWrong(
      'is read no more after "Done" when the app only records',
      'its pressure, temperature and water go on into the finished brew',
      async () => {
        const machine = new SanremoStub({ mode: LISTENING });
        await start(machine);
        machine.pressProgram(2);
        await driver.play(stopAtWeight, { to: 20_000 });
        await driver.press('finish');
        const { length } = pressures();
        await driver.wait(3000);
        expect(pressures().length).toBe(length);
      },
    );

    it('is sent nothing by "Resume"', async () => {
      await start(new SanremoStub(), { scale: undefined });
      await driver.wait(5000);
      await driver.press('finish');
      await driver.wait(3000);
      await driver.press('resume');
      await driver.wait(3000);
      expect(commands()).toEqual([START_P1, STOP_P1]);
    });

    itKnownWrong(
      'is read on after "Resume"',
      'its pressure, temperature and water are missing from then on',
      async () => {
        await start(new SanremoStub(), { scale: undefined });
        await driver.wait(5000);
        await driver.press('finish');
        const { length } = pressures();
        await driver.press('resume');
        await driver.wait(2000);
        expect(pressures().length).toBeGreaterThan(length);
      },
    );

    it('brews twice over one socket, each time with its program', async () => {
      const machine = new SanremoStub({ stopAtWeight: 36 });
      const scale = new RecordedScale();
      await start(machine, { scale });
      await driver.play(stopAtWeight);
      const first = driver.result();
      await driver.wait(3000);
      scale.put({ brew: 0 });
      await driver.press('reset');
      await driver.press('start');
      await driver.play(stopAtWeight);

      const second = driver.result();
      expect(second.toMachine.slice(-2)).toEqual([
        [0, START_P1],
        [33060, STOP_P1],
      ]);
      expect(commands()).toEqual([START_P1, STOP_P1, START_P1, STOP_P1]);
      expect(inNumbers(second.flow).weight).toEqual(
        inNumbers(first.flow).weight,
      );
      expect(machine.connections).toBe(1);
    });

    it('says when a start does not get through', async () => {
      unseen = [
        'SanremoYOUDevice: /api/action/p1/start failed: UNREACHABLE: Failed to fetch',
      ];
      const machine = new SanremoStub();
      await open(machine);
      machine.unreachable = true;
      await driver.press('start');
      await driver.wait(3000);
      expect(driver.result().messages).toEqual([
        'PREPARATION_DEVICE.SHOT_START_FAILED',
      ]);
      expect(commands()).toEqual([]);
      expect(phase()).toBe('running');
    });

    it('is no machine of the brew when it is away on opening, and the brew says so', async () => {
      unseen = [
        'SanremoYOUDevice: Error in deviceConnected(): TypeError: Failed to fetch',
      ];
      const machine = new SanremoStub();
      machine.unreachable = true;
      await open(machine, { scale: undefined });
      machine.unreachable = false;
      await driver.press('start');
      await driver.wait(3000);

      expect(driver.result().messages).toEqual([
        `${TEXT}.ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED`,
      ]);
      expect(driver.result().brew.brew_time).toBe(3);
      expect(received()).toEqual([]);
      expect(machine.connections).toBe(0);
    });

    describe('whose socket breaks', () => {
      it('is connected again by itself and stopped at the weight all the same', async () => {
        const machine = new SanremoStub({ stopAtWeight: 36 });
        await start(machine);
        await driver.play(stopAtWeight, { to: 10_000 });
        machine.dropSocket();
        await driver.play(stopAtWeight, { from: 10_000, to: 12_000 });
        machine.takeSockets();
        await driver.play(stopAtWeight, { from: 12_000 });

        expect(received()).toEqual([
          [0, START_P1],
          [33060, STOP_P1],
        ]);
        expect(driver.result().messages).toEqual([SHOT_STARTED, SHOT_ENDED]);
        expect(phase()).toBe('done');
      });

      itKnownWrong(
        'adds nothing to the graph meanwhile',
        'its last report counts on as long as the socket is away',
        async () => {
          const machine = new SanremoStub();
          await start(machine, { scale: undefined });
          await driver.wait(5000);
          machine.dropSocket();
          await driver.wait(1000);
          const { length } = pressures();
          await driver.wait(2000);
          expect(pressures().length).toBe(length);
        },
      );

      it('is stopped over HTTP while it has no socket, as the app started it', async () => {
        const machine = new SanremoStub({ stopAtWeight: 36 });
        await start(machine);
        await driver.play(stopAtWeight, { to: 32_000 });
        machine.dropSocket();
        await driver.play(stopAtWeight, { from: 32_000 });
        machine.takeSockets();
        await driver.wait(5000);

        expect(received()).toEqual([
          [0, START_P1],
          [33060, STOP_P1_OVER_HTTP],
        ]);
        // Nothing confirms it, so nothing is said either.
        expect(driver.result().messages).toEqual([SHOT_STARTED]);
      });

      it('leaves a stop unconfirmed when it breaks right after it', async () => {
        unseen = [
          'SanremoYOUDevice: Connection lost before the stop was confirmed',
        ];
        const machine = new SanremoStub({ stopAtWeight: 36 });
        await start(machine);
        await driver.play(stopAtWeight, { to: 33_200 });
        machine.dropSocket();
        await driver.wait(1000);
        machine.takeSockets();
        await driver.wait(5000);

        expect(commands()).toEqual([START_P1, STOP_P1]);
        expect(driver.result().messages).toEqual([SHOT_STARTED, NOT_CONFIRMED]);
      });

      it('is given up with a question after twelve seconds, and tried once more with a yes', async () => {
        const question = `${TEXT}.CONNECTION_LOST_PLEASE_RECONNECT`;
        const machine = new SanremoStub();
        await start(machine, { scale: undefined });
        await driver.wait(5000);
        machine.dropSocket();
        await driver.wait(12_000);
        expect(machine.connections).toBe(11);
        expect(driver.result().messages).not.toContain(question);
        await driver.wait(500);
        expect(driver.result().messages).toContain(question);

        machine.takeSockets();
        await driver.wait(500);
        expect(machine.connected).toBeTrue();
      });

      it('says at the start that there is no connection, and still starts it', async () => {
        unseen = [
          'Brew-Brewing-Graph - SanremoYOU - We could not connect to websocket',
        ];
        const machine = new SanremoStub();
        await open(machine);
        machine.dropSocket();
        await driver.press('start');
        await driver.wait(1000);
        expect(driver.result().messages).toEqual([
          `${TEXT}.WE_COULD_NOT_CONNECT`,
        ]);
        expect(commands()).toEqual([START_P1]);
      });

      itKnownWrong(
        'is read once the socket is there after all',
        'after one try in vain the brew never looks at it again',
        async () => {
          unseen = [
            'Brew-Brewing-Graph - SanremoYOU - We could not connect to websocket',
          ];
          const machine = new SanremoStub();
          await open(machine, { scale: undefined });
          machine.dropSocket();
          await driver.press('start');
          await driver.wait(1000);
          machine.takeSockets();
          await driver.wait(5000);
          expect(machine.connected).withContext('connected').toBeTrue();
          expect(pressures().length).toBeGreaterThan(0);
        },
      );
    });

    describe('that another screen uses as well', () => {
      it('has one socket for both, which stays with the screen', async () => {
        const machine = new SanremoStub({ stopAtWeight: 36 });
        await open(machine);
        expect(machine.connections).toBe(0);
        const leaveScreen = driver.shareMachine();
        await driver.wait(1000);
        expect(machine.connected).toBeTrue();

        await driver.press('start');
        await driver.play(stopAtWeight);
        await driver.wait(3000);
        expect(received()).toEqual([
          [0, START_P1],
          [33060, STOP_P1],
        ]);

        await driver.leave();
        await driver.wait(10_000);
        expect(machine.connected).withContext('for the screen').toBeTrue();
        expect(machine.connections).toBe(1);

        leaveScreen();
        expect(machine.connected).toBeFalse();
        await driver.wait(2000);
        expect(driver.running()).toEqual([]);
      });

      it('leaves its socket to the brew when the screen goes first', async () => {
        const machine = new SanremoStub();
        await open(machine, { scale: undefined });
        const leaveScreen = driver.shareMachine();
        await driver.press('start');
        await driver.wait(3000);
        leaveScreen();
        await driver.wait(3000);
        expect(machine.connected).toBeTrue();
        expect(pressures().length).toBe(54);
        expect(machine.connections).toBe(1);
      });

      itKnownWrong(
        'is read no more by a brew that was left while the socket opened',
        'the reading begins once it is open and never ends',
        async () => {
          unseen = jasmine.arrayContaining([
            jasmine.stringContaining('brew-brewing-graph.component'),
          ]);
          const machine = new SanremoStub();
          await open(machine);
          const leaveScreen = driver.shareMachine();
          await driver.press('start');
          await driver.leave();
          await driver.wait(1000);
          leaveScreen();
          await driver.wait(2000);
          expect(driver.running()).toEqual([]);
        },
      );
    });

    describe('that has not answered yet when the form is left', () => {
      it('is connected to no more', async () => {
        unseen = wrongToday('lets the brew use no other device afterwards');
        const machine = new SanremoStub();
        machine.answersAfter = 5000;
        await open(machine, { unanswered: true, dose: undefined });
        await driver.leave();
        await driver.wait(10_000);
        expect(machine.connections).toBe(0);
        expect(received()).toEqual([]);
      });

      itKnownWrong(
        'lets the brew use no other device afterwards',
        'the scale is set back once the machine has answered, and listened to for ever',
        async () => {
          unseen = jasmine.arrayContaining(['flowChange', 'Bluetooth']);
          const machine = new SanremoStub();
          machine.answersAfter = 5000;
          await open(machine, { unanswered: true, dose: undefined });
          await driver.leave();
          const left = driver.result().toScale;
          await driver.wait(10_000);
          expect(driver.result().toScale).toEqual(left);
        },
      );

      it('is read no more when its socket opens late', async () => {
        const machine = new SanremoStub();
        await open(machine);
        await driver.press('start');
        await driver.leave();
        await driver.wait(5000);
        expect(machine.connected).toBeFalse();
        expect(driver.running()).toEqual([]);
        expect(pressures()).toEqual([]);
      });
    });
  });

  describe('a shot in the barista mode', () => {
    /** Opens the page on a scale; `setup` says what is different. */
    const open = (
      machine: SanremoStub,
      setup: Omit<Partial<BrewSetup>, 'mode' | 'style' | 'machine'> = {},
    ) =>
      driver.open({
        mode: 'barista',
        style: PREPARATION_STYLE_TYPE.ESPRESSO,
        machine,
        scale: new RecordedScale(),
        settings: ENDS_WHEN_DRY,
        ...setup,
      });
    const stored = {
      stopAtWeightP1: 30,
      stopAtWeightP2: 32,
      stopAtWeightP3: 34,
      stopAtWeightM: 36,
    };

    for (const [program, ms] of [
      [1, 29788],
      [2, 30778],
      [3, 32068],
      [4, 33060],
    ] as const) {
      it(`stops program ${program} at its own weight with its own number`, async () => {
        const machine = new SanremoStub({ stored });
        await open(machine);
        machine.pressProgram(program);
        await driver.play(stopAtWeight);
        expect(received()).toEqual([[ms, stopOf(program)]]);
      });
    }

    it('begins neither with a rinse nor with the paddle', async () => {
      const machine = new SanremoStub({ stored });
      await open(machine);
      machine.pressProgram(5);
      await driver.wait(3000);
      machine.pressProgram(6);
      await driver.wait(3000);
      expect(driver.result().messages).toEqual([]);
      expect(driver.result().toScale).toEqual(SET_BACK);
      expect(pressures()).toEqual([]);
    });

    it('waits with its stop for the socket, as it was started at the machine', async () => {
      const machine = new SanremoStub({ stored });
      await open(machine);
      machine.pressProgram(4);
      await driver.play(stopAtWeight, { to: 32_000 });
      machine.dropSocket();
      await driver.play(stopAtWeight, { from: 32_000, to: 35_000 });
      expect(received()).toEqual([]);
      machine.takeSockets();
      await driver.play(stopAtWeight, { from: 35_000 });
      await driver.wait(3000);
      expect(received()).toEqual([[35620, stopOf(4)]]);
      expect(driver.result().messages).toEqual([SHOT_STARTED, SHOT_ENDED]);
    });

    it('is not stopped when the socket stays away for five seconds, and says so', async () => {
      unseen = [
        'SanremoYOUDevice: Stop not sent, no status from the machine within 5000 ms',
      ];
      const machine = new SanremoStub({ stored: { stopAtWeightM: 40 } });
      await open(machine);
      machine.pressProgram(4);
      await driver.play(lateStop, { to: 47_000 });
      machine.dropSocket();
      await driver.play(lateStop, { from: 47_000 });
      await driver.wait(3000);
      expect(received()).toEqual([]);
      expect(driver.result().messages).toEqual([SHOT_STARTED, NOT_CONFIRMED]);
    });

    itKnownWrong(
      'leaves the machine alone when its answer comes after the page was left',
      'opens a socket that nobody closes and reads it for ever',
      async () => {
        unseen = jasmine.arrayContaining([
          jasmine.stringContaining('brew-brewing-graph.component'),
        ]);
        const machine = new SanremoStub({ stored });
        machine.answersAfter = 5000;
        await open(machine, { unanswered: true });
        await driver.leave();
        await driver.wait(10_000);
        expect(machine.connections).toBe(0);
      },
    );
  });
});
