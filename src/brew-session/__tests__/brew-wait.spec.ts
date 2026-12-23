import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { Settings } from '../../classes/settings/settings';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { IBrew } from '../../interfaces/brew/iBrew';
import { ISettings } from '../../interfaces/settings/iSettings';
import { BrewSessionDriver, SAVES_ITSELF } from './brew-session-driver';
import { aMeticulous, MachineStub, SanremoStub } from './machine-stubs';
import { RecordedScale } from './recorded-devices';
import { useBrewSession } from './use-brew-session';

/** A machine that tells of a shot someone begins at it. */
interface StartedThere {
  readonly machine: MachineStub;
  readonly begin: () => void;
}

const STARTED_THERE: readonly [name: string, make: () => StartedThere][] = [
  [
    'a Sanremo YOU that is only recorded',
    () => {
      const machine = new SanremoStub({ mode: SanremoYOUMode.LISTENING });
      return { machine, begin: () => machine.pressProgram(1) };
    },
  ],
  [
    'a Meticulous without a profile',
    () => {
      const machine = aMeticulous({ chosen: false });
      return { machine, begin: () => machine.brew() };
    },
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

/** Presetting with the last brew is on. */
const TAKES_OVER: Partial<ISettings> = {
  manage_parameters: Object.assign(new Settings().manage_parameters, {
    set_last_coffee_brew: true,
  }),
};

/** What becomes of a brew that waits for its start, when that comes another way or not at all. */
describe('Waiting for the start of a brew', () => {
  let driver: BrewSessionDriver;
  const { openEspresso, openPourOver, phase } = useBrewSession(
    (own) => (driver = own),
  );

  for (const [name, make] of STARTED_THERE) {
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

      for (const [how, end] of [
        [
          'with the stop button of the scale',
          () => scale.pressButton(SCALE_TIMER_COMMAND.STOP),
        ],
        [
          'with "Done" after the timer was started by hand',
          async () => {
            await driver.press('timer');
            await driver.wait(2050);
            await driver.press('bloom');
            scale.put({ brew: 9 });
            await driver.wait(2000);
            await driver.press('finish');
          },
        ],
      ] as const) {
        it(`leaves a brew alone that ended ${how}, whatever shot begins then`, async () => {
          await open({ settings: SAVES_ITSELF });
          await driver.press('waitForMachine');
          scale.put({ brew: 5 });
          await driver.wait(3000);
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
          expect(brews[0].flow).toEqual(ended.flow);
        });
      }

      for (const [how, start] of [
        [
          'by hand in the wait',
          async () => {
            await driver.press('waitForMachine');
            await driver.wait(2000);
            await driver.press('timer');
          },
        ],
        ['at the scale', () => scale.pressButton(SCALE_TIMER_COMMAND.START)],
      ] as const) {
        it(`leaves the times alone of a timer that was started ${how} when the shot begins later`, async () => {
          await open();
          await start();
          await driver.wait(2000);
          scale.put({ brew: 2 });
          await driver.wait(3000);
          const times = () => {
            const { brew_time, coffee_first_drip_time } = driver.result().brew;
            return [brew_time, coffee_first_drip_time];
          };
          expect(times()).toEqual([5, 2]);

          begin();
          await driver.wait(5000);

          expect(phase()).toBe('running');
          expect(times()).toEqual([10, 2]);
          const { flow } = driver.result();
          const second = ({ brew_time }: { brew_time: string }) =>
            parseInt(brew_time, 10);
          const seconds = flow.weight.map(second);
          expect(seconds)
            .withContext('of one run')
            .toEqual([...seconds].sort((a, b) => a - b));
          expect(second(flow.pressureFlow[0]))
            .withContext('of the first pressure')
            .toBeGreaterThanOrEqual(5);
        });
      }
    });
  }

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
        settings: TAKES_OVER,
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
        settings: TAKES_OVER,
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

    it('takes both weights once the scale ends it, as they are the brew then', async () => {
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
