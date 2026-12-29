import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { weighed } from './brew-in-numbers';
import { BrewSessionDriver, ENDS_WHEN_DRY } from './brew-session-driver';
import {
  SanremoStub,
  SHOT_ENDED,
  SHOT_STARTED,
  START_P1,
  STOP_P1,
} from './machine-stubs';
import { RecordedScale } from './recorded-devices';
import fastShot from './recordings/fast-shot.json';
import stopAtWeight from './recordings/stop-at-weight.json';
import { twoScales } from './two-scales';
import { useBrewSession } from './use-brew-session';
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
  const {
    test,
    expectUnseen,
    openBaristaMode,
    openEspresso,
    startEspresso,
    awaitShot,
    received,
    commands,
    pressures,
  } = useBrewSession((own) => (driver = own));

  describe('a brew with a YOUmod', () => {
    it('is stopped at the weight over its socket, and told the weight of the cup', async () => {
      await startEspresso({ machine: new YoumodStub({ stopAtWeight: 36 }) });
      await driver.play(stopAtWeight);
      await driver.wait(5000);

      expect(received()[0]).toEqual([0, START_P1]);
      expect(received().slice(1)).toEqual(STOPPED_AT_36);
      expect(driver.result().messages).toEqual([SHOT_STARTED, SHOT_ENDED]);
    });

    test('is told the weight of the cup after a "Done" as well', async () => {
      await startEspresso({ machine: new YoumodStub() });
      await driver.play(stopAtWeight, { to: 33_000 });
      await driver.press('finish');
      await driver.wait(5000);
      expect(driver.result().brew.brew_beverage_quantity).toBe(34.1);
      expect(commands()).toEqual([
        START_P1,
        STOP_P1,
        ...teaDoses(ESCAPE, 13, 4, ESCAPE, 14, 42),
      ]);
    });

    test('is told no weight of a revision that does not know it', async () => {
      await startEspresso({
        machine: new YoumodStub({ stopAtWeight: 36, revision: 157 }),
      });
      await driver.play(stopAtWeight);
      await driver.wait(5000);
      expect(commands()).toEqual([START_P1, STOP_P1, HOLD, LET_GO]);
    });

    test('is told no weight when its program ended by itself', async () => {
      const machine = new YoumodStub();
      await startEspresso({ machine });
      await driver.play(stopAtWeight, { to: 33_000 });
      machine.endShot();
      await driver.play(stopAtWeight, { from: 33_000 });
      await driver.wait(5000);
      expect(commands()).toEqual([START_P1]);
    });

    it('gets the weight stop when it goes on brewing a second later, and nothing more', async () => {
      expectUnseen([jasmine.stringContaining('Stop not confirmed')]);
      const machine = new YoumodStub({ stopAtWeight: 36 });
      machine.ignoresStops = true;
      await startEspresso({ machine });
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
      await startEspresso({
        machine: new YoumodStub({ stopAtWeight: 36, revision: 150 }),
      });
      await driver.play(stopAtWeight);
      await driver.wait(5000);
      expect(commands()).toEqual([START_P1, ...STOP_ANY]);
      expect(driver.result().messages).toEqual([SHOT_STARTED, SHOT_ENDED]);
    });

    itKnownWrong(
      'is told before the start that the app stops the shot at a weight',
      'the socket opens with the start, so the app learns too late which revision it talks to',
      async () => {
        await startEspresso({ machine: new YoumodStub({ stopAtWeight: 36 }) });
        await driver.wait(5000);
        expect(commands()).toEqual([HOLD, START_P1]);
      },
    );

    describe('that another screen uses as well', () => {
      it('is told before the start that the app stops the shot at a weight', async () => {
        const machine = new YoumodStub({ stopAtWeight: 36 });
        await openEspresso({ machine });
        const leaveScreen = driver.shareMachine();
        await driver.wait(2000);
        await driver.press('start');
        await driver.wait(15_000);
        // Nothing during the shot: it keeps what it was told at its start.
        expect(commands()).toEqual([HOLD, START_P1]);
        leaveScreen();
      });

      describe('and that is slow to hear it', () => {
        let leaveScreen: () => void;

        beforeEach(async () => {
          const machine = new YoumodStub({ stopAtWeight: 36 });
          await openEspresso({ machine });
          leaveScreen = driver.shareMachine();
          await driver.wait(2000);
          machine.answersAfter = 1000;
          await driver.press('start');
          await driver.press('finish');
          expect(commands()).toEqual([]);
        });

        afterEach(() => leaveScreen());

        it('is stopped by a "Done" from before its start has gone out', async () => {
          await driver.wait(10_000);
          expect(commands()).toEqual([HOLD, START_P1, STOP_P1, LET_GO]);
        });

        it('is stopped also when the form is left after that "Done"', async () => {
          await driver.leave();
          await driver.wait(10_000);
          expect(commands()).toEqual([HOLD, START_P1, STOP_P1, LET_GO]);
        });
      });

      it('is told nothing of a scale that has sent no weight, and nothing of a cup', async () => {
        const scale = new RecordedScale();
        scale.silent = true;
        const machine = new YoumodStub({ stopAtWeight: 36 });
        await openEspresso({ machine, scale });
        const leaveScreen = driver.shareMachine();
        await driver.wait(2000);
        await driver.enter('beverageQuantity', '36');
        await driver.press('start');
        await driver.wait(15_000);
        await driver.press('finish');
        await driver.wait(5000);
        expect(commands()).toEqual([START_P1, STOP_P1]);
        leaveScreen();
      });

      it('is told nothing without a weight to stop at', async () => {
        const machine = new YoumodStub();
        await openEspresso({ machine });
        const leaveScreen = driver.shareMachine();
        await driver.wait(2000);
        await driver.press('start');
        await driver.wait(15_000);
        expect(commands()).toEqual([START_P1]);
        leaveScreen();
      });
    });

    test('is told that the app lets go when the form is left after the shot', async () => {
      const machine = new YoumodStub({ stopAtWeight: 36 });
      await startEspresso({ machine });
      const coffee = weighed(12, (second) => 2 * second);
      await driver.play(coffee, { to: 10_000 });
      machine.endShot();
      // It still drips.
      await driver.play(coffee, { from: 10_000 });
      expect(commands()).toEqual([START_P1, HOLD]);
      await driver.leave();
      await driver.wait(3000);
      expect(commands()).toEqual([START_P1, HOLD, LET_GO]);
    });

    describe('whose scale is lost while another one connects, which the brew does not read', () => {
      const changeScale = async () => {
        await driver.disconnectScale();
        await driver.connectScale(new RecordedScale('other'));
      };
      const start = (machine: YoumodStub) =>
        startEspresso({
          machine,
          settings: {
            ...ENDS_WHEN_DRY,
            ...twoScales({ espresso: 'scale', filter: 'other' }),
          },
        });

      test('is not told that the app holds a weight', async () => {
        const machine = new YoumodStub({ stopAtWeight: 36 });
        await start(machine);
        await driver.wait(10_000);
        await changeScale();
        machine.endShot();
        await driver.wait(10_000);
        expect(commands()).toEqual([START_P1]);
      });

      test('is told no weight of the cup', async () => {
        await start(new YoumodStub({ stopAtWeight: 36 }));
        await driver.play(stopAtWeight, { to: 34_500 });
        await changeScale();
        await driver.press('finish');
        await driver.wait(5000);
        expect(commands()).toEqual([START_P1, STOP_P1, HOLD, LET_GO]);
      });
    });

    test('is told nothing at all when the app only records', async () => {
      const machine = new YoumodStub({ mode: LISTENING, stopAtWeight: 36 });
      await awaitShot({ machine });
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
          await startEspresso({
            machine: new YoumodStub({ ...place, placeReports }),
          });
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
          await startEspresso({
            machine: new YoumodStub({ ...place, placeReports: 0 }),
            scale: undefined,
          });
          await driver.wait(10_000);
          expect(pressures().at(-1)).toBeGreaterThan(0);
        },
      );

      it('says that a machine with other firmware does not start one', async () => {
        await startEspresso({ machine: new SanremoStub(place) });
        await driver.wait(3000);
        expect(received()).toEqual([]);
        expect(driver.result().messages).toEqual([
          'PREPARATION_DEVICE.SHOT_START_FAILED',
        ]);
      });
    });
  });

  describe('a shot in the barista mode with a YOUmod', () => {
    test('is told every eight seconds, and not during the shot, that the app holds a weight', async () => {
      const machine = new YoumodStub({ stored: { stopAtWeightP1: 36 } });
      await openBaristaMode({ machine });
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
        [46798, HOLD],
      ]);
    });

    describe('keeps the limit of the machine while the scale has sent no weight since it connected', () => {
      const open = async (scale: RecordedScale) => {
        const machine = new YoumodStub({ stored: { stopAtWeightP1: 36 } });
        await openBaristaMode({ machine, scale });
        return machine;
      };
      const holds = () => commands().filter((command) => command === HOLD);
      /** Its next weight is said to the machine with the next check. */
      const expectHeldOnce = async (scale: RecordedScale) => {
        const { length } = holds();
        scale.silent = false;
        await driver.wait(1100);
        expect(commands().at(-1)).toBe(HOLD);
        expect(holds().length).toBe(length + 1);
      };

      test('before the first shot', async () => {
        const scale = new RecordedScale();
        scale.silent = true;
        await open(scale);
        await driver.wait(20_000);
        expect(commands()).toEqual([]);
        await expectHeldOnce(scale);
      });

      test('between two shots', async () => {
        const scale = new RecordedScale();
        const machine = await open(scale);
        machine.pressProgram(1);
        await driver.play(stopAtWeight);
        await driver.wait(10_000);
        expect(commands().at(-1)).toBe(HOLD);
        const { length } = holds();

        await driver.disconnectScale();
        const back = scale.connectedAgain();
        back.silent = true;
        await driver.connectScale(back);
        await driver.wait(20_000);
        expect(commands().at(-1)).toBe(LET_GO);
        expect(holds().length).toBe(length);
        await expectHeldOnce(back);
      });

      test('though its driver answers the tare of a page that opens with 0 g', async () => {
        const scale = new RecordedScale();
        scale.silent = true;
        await open(scale);
        expect(scale.commands).toContain('TARE');
        await driver.wait(9000);
        expect(commands()).toEqual([]);
      });
    });

    it('is stored and shown under no program when it came from a place that reports none', async () => {
      const machine = new YoumodStub({
        stored: { stopAtWeightP1: 36 },
        placeReports: 0,
      });
      const scale = new RecordedScale();
      await openBaristaMode({ machine, scale });
      machine.pressProgram(1);
      await driver.play(fastShot);
      await driver.wait(3000);
      expect(driver.barista.lastShot().program).toBe('P1');
      scale.put({ brew: 0 });
      machine.pressPlace();
      await driver.play(fastShot, { to: 9000 });
      machine.endShot();
      await driver.play(fastShot, { from: 9000 });
      await driver.wait(3000);
      expect(
        driver
          .result()
          .shots.map(({ brew }) => [
            brew.pressure_profile,
            brew.desired_beverage_quantity,
            brew.brew_beverage_quantity,
            brew.stopped_by_weight,
          ]),
      ).toEqual([
        ['P1', 36, 35.7, true],
        ['', 0, 35.7, false],
      ]);
      expect(driver.barista.lastShot()).toEqual(
        jasmine.objectContaining({ program: undefined, grams: 35.7 }),
      );
    });

    test('is told nothing without a weight for any of its programs', async () => {
      const machine = new YoumodStub({ stored: { stopAtWeightP1: 0 } });
      await openBaristaMode({ machine });
      await driver.wait(20_000);
      expect(received()).toEqual([]);
    });

    test('is told that the app lets go when the page is left', async () => {
      const machine = new YoumodStub({ stored: { stopAtWeightP1: 36 } });
      await openBaristaMode({ machine });
      await driver.wait(3000);
      await driver.leave();
      await driver.wait(3000);
      expect(commands()).toEqual([HOLD, LET_GO]);
    });
  });
});
