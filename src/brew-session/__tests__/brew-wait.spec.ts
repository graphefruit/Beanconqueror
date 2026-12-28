import { BrewFlow } from '../../classes/brew/brewFlow';
import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { IBrew } from '../../interfaces/brew/iBrew';
import {
  BrewSessionDriver,
  SAVES_ITSELF,
  TAKES_OVER_LAST,
} from './brew-session-driver';
import {
  aMeticulous,
  MachineStub,
  SanremoStub,
  SHOT_ENDED,
  SHOT_STARTED,
  STOP_P1,
} from './machine-stubs';
import { MOVE2, Move2Stub } from './move2-stub';
import { RecordedScale } from './recorded-devices';
import stopAtWeight from './recordings/stop-at-weight.json';
import { useBrewSession } from './use-brew-session';
import { STOP_SCRIPT, XeniaStub } from './xenia-stub';

/** A machine that tells of a shot someone begins at it. */
interface StartedThere {
  readonly machine: MachineStub;
  readonly begin: () => void;
}

const STARTED_THERE: readonly [
  name: string,
  make: () => StartedThere,
  /** It weighs the coffee itself, so the scale beside it is of no use. */
  weighs: boolean,
][] = [
  [
    'a Sanremo YOU that is only recorded',
    () => {
      const machine = new SanremoStub({ mode: SanremoYOUMode.LISTENING });
      return { machine, begin: () => machine.pressProgram(1) };
    },
    false,
  ],
  [
    'a Meticulous without a profile',
    () => {
      const machine = aMeticulous({ chosen: false });
      return { machine, begin: () => machine.brew() };
    },
    true,
  ],
];

/** The amounts and times of a brew. */
const measured = ({
  brew_time,
  coffee_blooming_time,
  coffee_first_drip_time,
  brew_beverage_quantity,
}: Readonly<IBrew>) => ({
  brew_time,
  coffee_blooming_time,
  coffee_first_drip_time,
  brew_beverage_quantity,
});

/** What becomes of a brew that waits for its start, when that comes another way or not at all. */
describe('Waiting for the start of a brew', () => {
  let driver: BrewSessionDriver;
  const { test, openEspresso, openPourOver, phase, commands, pressures } =
    useBrewSession((own) => (driver = own));

  for (const [name, make, weighs] of STARTED_THERE) {
    describe(`at ${name}`, () => {
      let machine: MachineStub;
      let begin: () => void;
      let scale: RecordedScale;

      beforeEach(() => {
        ({ machine, begin } = make());
        scale = new RecordedScale();
      });

      const open = (setup: Parameters<typeof openEspresso>[0] = {}) =>
        openEspresso({ machine, scale, settings: {}, ...setup });

      const waitFor3Seconds = async () => {
        await open({ settings: SAVES_ITSELF });
        await driver.press('waitForMachine');
        scale.put({ brew: 5 });
        await driver.wait(3000);
      };
      /** The brew ends, and a shot that begins at the machine then changes nothing of it. */
      const expectLeftAlone = async (end: () => Promise<void> | void) => {
        await end();
        await driver.wait(200);
        const ended = driver.result();
        expect(phase()).toBe('done');
        expect(ended.brew.brew_time).toBeGreaterThan(2);

        begin();
        await driver.wait(3000);
        expect(phase()).withContext('while it counts down').toBe('done');

        await driver.wait(3000);
        const { brews } = driver.result();
        expect(brews.length).toBe(1);
        expect(measured(brews[0].brew)).toEqual(measured(ended.brew));
        // Without a value there is no file for the graph.
        expect(brews[0].flow ?? { ...new BrewFlow() }).toEqual(ended.flow);
      };
      /** The timer runs, and a shot that begins at the machine later joins the brew. */
      const expectOneRun = async () => {
        await driver.wait(2000);
        scale.put({ brew: 2 });
        await driver.wait(3000);
        const times = () => {
          const { brew_time, coffee_first_drip_time } = driver.result().brew;
          return [brew_time, coffee_first_drip_time];
        };
        const drip = weighs ? 0 : 2;
        expect(times()).toEqual([5, drip]);

        begin();
        await driver.wait(5000);

        expect(phase()).toBe('running');
        expect(times()).toEqual([10, drip]);
        const { flow } = driver.result();
        const second = ({ brew_time }: { brew_time: string }) =>
          parseInt(brew_time, 10);
        const seconds = flow.weight.map(second);
        expect(seconds.length).toBeGreaterThan(20);
        expect(seconds)
          .withContext('of one run')
          .toEqual([...seconds].sort((a, b) => a - b));
        expect(second(flow.pressureFlow[0]))
          .withContext('of the first pressure')
          .toBeGreaterThanOrEqual(5);
      };

      it('leaves a brew alone that ended with "Done" after the timer was started by hand, whatever shot begins then', async () => {
        await waitFor3Seconds();
        await expectLeftAlone(async () => {
          await driver.press('timer');
          await driver.wait(2050);
          await driver.press('bloom');
          scale.put({ brew: 9 });
          await driver.wait(2000);
          await driver.press('finish');
        });
      });

      it('leaves the times alone of a timer that was started by hand in the wait when the shot begins later', async () => {
        await open();
        await driver.press('waitForMachine');
        await driver.wait(2000);
        await driver.press('timer');
        await expectOneRun();
      });

      if (weighs) {
        test('goes on whatever button of the scale beside it is pressed', async () => {
          await waitFor3Seconds();
          scale.pressButton(SCALE_TIMER_COMMAND.STOP);
          scale.pressButton(SCALE_TIMER_COMMAND.START);
          await driver.wait(200);
          expect(phase()).toBe('waiting');
          expect(driver.result().brew.brew_time).toBe(3);
        });
        return;
      }

      it('leaves a brew alone that ended with the stop button of the scale, whatever shot begins then', async () => {
        await waitFor3Seconds();
        await expectLeftAlone(() =>
          scale.pressButton(SCALE_TIMER_COMMAND.STOP),
        );
      });

      test('leaves the times alone of a timer that was started at the scale when the shot begins later', async () => {
        await open();
        scale.pressButton(SCALE_TIMER_COMMAND.START);
        await expectOneRun();
      });
    });
  }

  describe('with the button of the scale, beside a machine that the app has not started for it,', () => {
    /** The brew begins at the scale, and three seconds later somebody starts the shot. */
    const beginAtScale = async (
      machine: MachineStub,
      begin: () => void = () => undefined,
    ) => {
      const scale = new RecordedScale();
      await openEspresso({ machine, scale });
      scale.pressButton(SCALE_TIMER_COMMAND.START);
      await driver.play(stopAtWeight, { to: 3000 });
      begin();
    };

    it('takes the shot of a Sanremo YOU into the times it has, and stops that at the weight', async () => {
      const machine = new SanremoStub({ stopAtWeight: 36 });
      await beginAtScale(machine, () => machine.pressProgram(1));
      await driver.play(stopAtWeight, { from: 3000 });

      const { brew, flow, toMachine, messages } = driver.result();
      expect(toMachine).toEqual([[33_060, STOP_P1]]);
      expect(brew.brew_time).toBe(37);
      expect(flow.weight.length).toBe(379);
      expect(Math.max(...pressures())).toBe(9);
      expect(messages).toEqual([SHOT_STARTED, SHOT_ENDED]);
      expect(phase()).toBe('done');
    });

    for (const [name, make, stop] of [
      ['Move 2', () => new Move2Stub({ stopAtWeight: 36 }), MOVE2.STOP],
      [
        'Xenia, which gets none of its scripts',
        () => new XeniaStub({ firstDrip: 4, atWeight: 5, grams: 34 }),
        STOP_SCRIPT,
      ],
    ] as const) {
      test(`stops at the weight what somebody may have started at a ${name}`, async () => {
        await beginAtScale(make());
        const told = commands();
        await driver.play(stopAtWeight, { from: 3000 });
        expect(commands()).toEqual([...told, stop]);
      });
    }
  });

  for (const mode of ['form', 'edit'] as const) {
    it(`takes no "Save" at a machine, whose wait is no brew yet, but does once that is over (${mode})`, async () => {
      const amount = { brew_beverage_quantity: 36 };
      const scale = new RecordedScale();
      await driver.open({
        mode,
        style: PREPARATION_STYLE_TYPE.ESPRESSO,
        machine: new SanremoStub({ mode: SanremoYOUMode.LISTENING }),
        scale,
        before: amount,
        settings: TAKES_OVER_LAST,
      });
      if (mode === 'edit') {
        // Its time has to go before a scale records it anew.
        await driver.press('reset');
      }
      await driver.press('waitForMachine');
      scale.put({ vessel: 150 });
      await driver.wait(3000);
      await expectAsync(driver.tap('save')).toBeRejectedWithError(
        /offers no "save"/,
      );

      await driver.press('stopWaiting');
      await driver.press('save');
      const [{ brew, flow }] = driver.result().brews;
      expect(brew).toEqual(
        jasmine.objectContaining({ ...amount, brew_time: 0 }),
      );
      expect(flow).toBeUndefined();
    });
  }

  describe('at a machine with a filter brew on the two cells of a scale', () => {
    const LAST_BREW = { brew_quantity: 320, brew_beverage_quantity: 280 };
    let scale: RecordedScale;

    beforeEach(async () => {
      scale = new RecordedScale('scale', { twoCells: true });
      await openPourOver({
        machine: new SanremoStub({ mode: SanremoYOUMode.LISTENING }),
        scale,
        before: LAST_BREW,
        settings: TAKES_OVER_LAST,
      });
      await driver.press('waitForMachine');
      scale.put({ vessel: 90, secondCell: 150 });
      await driver.wait(2000);
    });

    const amounts = () => {
      const { brew_quantity, brew_beverage_quantity } = driver.result().brew;
      return { brew_quantity, brew_beverage_quantity };
    };

    it('leaves it both amounts of the last one, whatever is put on the cells', async () => {
      expect(phase()).toBe('waiting');
      expect(amounts()).toEqual(LAST_BREW);

      await driver.press('stopWaiting');
      expect(amounts()).toEqual(LAST_BREW);
    });

    test('takes both weights once the scale ends it, as they are the brew then', async () => {
      scale.pressButton(SCALE_TIMER_COMMAND.STOP);
      await driver.wait(200);

      expect(phase()).toBe('done');
      expect(amounts()).toEqual({
        brew_quantity: 90,
        brew_beverage_quantity: 150,
      });
    });
  });
});
