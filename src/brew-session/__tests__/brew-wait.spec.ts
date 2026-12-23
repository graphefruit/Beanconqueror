import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { IBrew } from '../../interfaces/brew/iBrew';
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

/** What becomes of a brew that waits for its start, when that comes another way or not at all. */
describe('Waiting for the start of a brew', () => {
  let driver: BrewSessionDriver;
  const { openEspresso, phase } = useBrewSession((own) => (driver = own));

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
    });
  }
});
