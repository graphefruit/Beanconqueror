import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { itKnownWrong } from '../../test-utils/known-wrong';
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
  STOP_P1,
} from './machine-stubs';
import { RecordedScale } from './recorded-devices';
import stopAtWeight from './recordings/stop-at-weight.json';
import {
  ESCAPE,
  HOLDS_NO_TARGET,
  HOLDS_TARGET,
  teaDoses,
  WEIGHT_STOP,
  YoumodStub,
} from './youmod-stub';

const { LISTENING, SLOT_CONTROLLING } = SanremoYOUMode;
const TEXT = 'PREPARATION_DEVICE.TYPE_SANREMO_YOU';

/** Place 12 of the machine, which counts them from 0. */
const START_PLACE_12 = teaDoses(ESCAPE, 2, 11);
const STOP_ANY = teaDoses(ESCAPE, 3, 1);
/** 35.9 g in the cup: the hundreds of the 359 tenths and the rest, each plus one. */
const CUP_OF_35_9 = teaDoses(ESCAPE, 13, 4, ESCAPE, 14, 60);
const [HOLD] = teaDoses(HOLDS_TARGET);
const [LET_GO] = teaDoses(HOLDS_NO_TARGET);
const [STOP_AT_WEIGHT] = teaDoses(WEIGHT_STOP);
/** What it gets from the stop at 36 g on, with the time of each. */
const STOPPED_AT_36: readonly [ms: number, command: string][] = [
  [33060, STOP_P1],
  // It stands, and the app holds its target until the coffee is dry.
  [34000, HOLD],
  [37648, LET_GO],
  // The firmware takes these only at a distance.
  ...CUP_OF_35_9.map((value, i): [number, string] => [37648 + i * 450, value]),
];

/**
 * Whole brews with a Sanremo YOU that has the firmware YOUmod: what it gets
 * beside the commands of the other firmware, over the dose of its tea button.
 */
describe('Brew session', () => {
  let driver: BrewSessionDriver;
  /** What goes wrong without a word to the user: nothing, unless the spec is about it. */
  let unseen: (string | jasmine.AsymmetricMatcher<string>)[];

  beforeEach(() => {
    driver = brewSessionDriver();
    unseen = [];
  });

  afterEach(async () => {
    expect(await driver.close())
      .withContext('gone wrong unseen')
      .toEqual(unseen);
  });

  const received = () => driver.result().toMachine;
  const commands = () => received().map(([, command]) => command);

  describe('a brew with a YOUmod', () => {
    /** Opens the form on a scale; `setup` says what is different. */
    const open = (
      machine: SanremoStub,
      setup: Omit<Partial<BrewSetup>, 'mode' | 'style' | 'machine'> = {},
    ) =>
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

    it('is stopped at the weight over its socket, and told the weight of the cup', async () => {
      await start(new YoumodStub({ stopAtWeight: 36 }));
      await driver.play(stopAtWeight);
      await driver.wait(5000);

      expect(received()[0]).toEqual([0, START_P1]);
      expect(received().slice(1)).toEqual(STOPPED_AT_36);
      expect(driver.result().messages).toEqual([SHOT_STARTED, SHOT_ENDED]);
    });

    it('is told the weight of the cup after a "Done" as well', async () => {
      await start(new YoumodStub());
      await driver.play(stopAtWeight, { to: 33_000 });
      await driver.press('finish');
      await driver.wait(5000);
      expect(driver.result().brew.brew_beverage_quantity).toBe(33.5);
      expect(commands()).toEqual([
        START_P1,
        STOP_P1,
        ...teaDoses(ESCAPE, 13, 4, ESCAPE, 14, 36),
      ]);
    });

    it('is told no weight of a revision that does not know it', async () => {
      await start(new YoumodStub({ stopAtWeight: 36, revision: 157 }));
      await driver.play(stopAtWeight);
      await driver.wait(5000);
      expect(commands()).toEqual([START_P1, STOP_P1, HOLD, LET_GO]);
    });

    it('is told no weight when its program ended by itself', async () => {
      const machine = new YoumodStub();
      await start(machine);
      await driver.play(stopAtWeight, { to: 33_000 });
      machine.endShot();
      await driver.play(stopAtWeight, { from: 33_000 });
      await driver.wait(5000);
      expect(commands()).toEqual([START_P1]);
    });

    it('gets the weight stop when it goes on brewing a second later, and nothing more', async () => {
      unseen = [jasmine.stringContaining('Stop not confirmed')];
      const machine = new YoumodStub({ stopAtWeight: 36 });
      machine.ignoresStops = true;
      await start(machine);
      await driver.play(stopAtWeight);
      await driver.wait(5000);

      expect(received().slice(1)).toEqual([
        [33060, STOP_P1],
        [34220, STOP_AT_WEIGHT],
      ]);
      expect(driver.result().messages).toEqual([
        SHOT_STARTED,
        `${TEXT}.STOP_IGNORED_RESENT`,
        `${TEXT}.STOP_NOT_CONFIRMED`,
      ]);
    });

    it('is stopped with a command in a revision that has no stop over the socket', async () => {
      await start(new YoumodStub({ stopAtWeight: 36, revision: 150 }));
      await driver.play(stopAtWeight);
      await driver.wait(5000);
      expect(commands()).toEqual([START_P1, ...STOP_ANY]);
      expect(driver.result().messages).toEqual([SHOT_STARTED, SHOT_ENDED]);
    });

    itKnownWrong(
      'is told before the start that the app stops the shot at a weight',
      'the socket opens with the start, so the app learns too late which revision it talks to',
      async () => {
        await start(new YoumodStub({ stopAtWeight: 36 }));
        await driver.wait(5000);
        expect(commands()).toEqual([HOLD, START_P1]);
      },
    );

    describe('that another screen uses as well', () => {
      it('is told before the start that the app stops the shot at a weight', async () => {
        const machine = new YoumodStub({ stopAtWeight: 36 });
        await open(machine);
        const leaveScreen = driver.shareMachine();
        await driver.wait(2000);
        await driver.press('start');
        await driver.wait(15_000);
        // Nothing during the shot: it keeps what it was told at its start.
        expect(commands()).toEqual([HOLD, START_P1]);
        leaveScreen();
      });

      it('is told nothing without a weight to stop at', async () => {
        const machine = new YoumodStub();
        await open(machine);
        const leaveScreen = driver.shareMachine();
        await driver.wait(2000);
        await driver.press('start');
        await driver.wait(15_000);
        expect(commands()).toEqual([START_P1]);
        leaveScreen();
      });
    });

    it('is told nothing at all when the app only records', async () => {
      const machine = new YoumodStub({ mode: LISTENING, stopAtWeight: 36 });
      await start(machine);
      machine.pressProgram(1);
      await driver.play(stopAtWeight);
      machine.endShot();
      await driver.wait(10_000);
      expect(received()).toEqual([]);
    });

    describe('from one of its places', () => {
      const place = { mode: SLOT_CONTROLLING, place: 12, stopAtWeight: 36 };

      for (const { reports, placeReports } of [
        { reports: 'another program', placeReports: 1 },
        { reports: 'no program', placeReports: 0 },
      ] as const) {
        it(`starts with a command and is stopped at the weight, when it reports ${reports}`, async () => {
          await start(new YoumodStub({ ...place, placeReports }));
          await driver.play(stopAtWeight);
          await driver.wait(5000);

          expect(commands()).toEqual([
            ...START_PLACE_12,
            STOP_P1,
            HOLD,
            LET_GO,
            ...CUP_OF_35_9,
          ]);
          expect(driver.result().messages).toEqual([SHOT_STARTED, SHOT_ENDED]);
        });
      }

      itKnownWrong(
        'is recorded with its pressure when it reports no program',
        'as without a shot, with 0 bar',
        async () => {
          await start(new YoumodStub({ ...place, placeReports: 0 }), {
            scale: undefined,
          });
          await driver.wait(10_000);
          const { pressureFlow } = driver.result().flow;
          expect(pressureFlow.at(-1).actual_pressure).toBeGreaterThan(0);
        },
      );

      it('says that a machine with other firmware does not start one', async () => {
        await start(new SanremoStub(place));
        await driver.wait(3000);
        expect(received()).toEqual([]);
        expect(driver.result().messages).toEqual([
          'PREPARATION_DEVICE.SHOT_START_FAILED',
        ]);
      });
    });
  });

  describe('a shot in the barista mode with a YOUmod', () => {
    let scale: RecordedScale;

    beforeEach(() => {
      scale = new RecordedScale();
    });

    const open = (machine: YoumodStub) =>
      driver.open({
        mode: 'barista',
        style: PREPARATION_STYLE_TYPE.ESPRESSO,
        machine,
        scale,
        settings: ENDS_WHEN_DRY,
      });

    it('is told every eight seconds, and not during the shot, that the app holds a weight', async () => {
      const machine = new YoumodStub({ stored: { stopAtWeightP1: 36 } });
      await open(machine);
      await driver.wait(20_000);
      expect(received()).toEqual([
        [-1000, HOLD],
        [7000, HOLD],
        [15_000, HOLD],
      ]);

      machine.pressProgram(1);
      await driver.play(stopAtWeight);
      await driver.wait(10_000);
      const { length } = STOPPED_AT_36;
      expect(received().slice(3, 3 + length)).toEqual(STOPPED_AT_36);
      // For the next shot, once the weight is told, and eight seconds after the reset.
      expect(received().slice(3 + length)).toEqual([
        [39898, HOLD],
        [46648, HOLD],
      ]);
    });

    it('is told nothing without a weight for any of its programs', async () => {
      const machine = new YoumodStub({ stored: { stopAtWeightP1: 0 } });
      await open(machine);
      await driver.wait(20_000);
      expect(received()).toEqual([]);
    });

    itKnownWrong(
      'is told that the app lets go when the page is left',
      'the connection ends first, so it counts on the app for another twenty seconds',
      async () => {
        const machine = new YoumodStub({ stored: { stopAtWeightP1: 36 } });
        await open(machine);
        await driver.wait(3000);
        await driver.leave();
        await driver.wait(3000);
        expect(commands()).toEqual([HOLD, LET_GO]);
      },
    );
  });
});
