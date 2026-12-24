import { weighed } from './brew-in-numbers';
import {
  BrewSessionDriver,
  ENDS_WHEN_DRY,
  Recording,
} from './brew-session-driver';
import { MachineStub, SanremoStub } from './machine-stubs';
import { Move2Stub } from './move2-stub';
import { RecordedScale } from './recorded-devices';
import espresso from './recordings/espresso.json';
import { useBrewSession } from './use-brew-session';
import { XeniaStub } from './xenia-stub';

/** Machines whose shots the app starts and stops, with a weight that is never reached here. */
const CONTROLLED: readonly [name: string, make: () => MachineStub][] = [
  ['a Sanremo YOU', () => new SanremoStub({ stopAtWeight: 90 })],
  ['a Move 2', () => new Move2Stub({ stopAtWeight: 90 })],
  ['a Xenia', () => new XeniaStub({ grams: 90 })],
];

/** The first of these seconds the coffee flows evenly, and more than the dose is in the cup by then. */
const DISTURBED = 22;
/** 1.5 g a second after five seconds, and none any more once it `stops`. */
const coffee = (second: number, stops = Infinity) =>
  Math.max(0, Math.min(second, stops) - 5) * 1.5;
/** What the scale shows for two seconds in the middle of the shot, by the coffee in the cup. */
const disturbedBy = (shows: (grams: number) => number): Recording =>
  weighed(32, (second) =>
    second >= DISTURBED && second < DISTURBED + 2
      ? shows(coffee(second))
      : coffee(second),
  );

/**
 * An espresso ends once nothing flows into its cup any more. Where that comes
 * before the weight, the app stops the machine as well, unless the weight only
 * looks like it.
 */
describe('Coffee that stops flowing before the weight', () => {
  let driver: BrewSessionDriver;
  let scale: RecordedScale;
  const { startEspresso, phase, commands } = useBrewSession(
    (own) => (driver = own),
  );

  beforeEach(() => (scale = new RecordedScale()));

  /** What seems to end the coffee while that flows on. */
  const SEEMING_ENDS: readonly [name: string, play: () => Promise<void>][] = [
    ['the cup is lifted', () => driver.play(disturbedBy(() => -250))],
    [
      'the cup is lifted, as a real scale tells it',
      () => driver.play({ readings: espresso.readings }),
    ],
    [
      'something lay on the scale for a moment',
      () => driver.play(disturbedBy((grams) => grams + 30)),
    ],
    [
      'something light lay on it, which counts as coffee',
      () => driver.play(disturbedBy((grams) => grams + 8)),
    ],
    [
      'the scale reports a single wrong weight',
      () =>
        driver.play(
          weighed(32, (second) =>
            second === DISTURBED ? -211 : coffee(second),
          ),
        ),
    ],
    [
      'the scale is tared in the middle of it',
      async () => {
        const shot = weighed(32, coffee);
        await driver.play(shot, { to: DISTURBED * 1000 });
        scale.tareByHand();
        await driver.play(shot, { from: DISTURBED * 1000 });
      },
    ],
    [
      'the scale was away while so much flowed that the brew takes no weight any more',
      async () => {
        const shot = weighed(36, (second) => coffee(second, 30));
        await driver.play(shot, { to: 18_000 });
        await driver.disconnectScale();
        await driver.wait(8000);
        await driver.connectScale(scale.connectedAgain());
        await driver.play(shot, { from: 26_000 });
      },
    ],
    [
      'the scale was ignored for as long',
      async () => {
        const shot = weighed(36, (second) => coffee(second, 30));
        await driver.play(shot, { to: 18_000 });
        await driver.press('ignore');
        await driver.play(shot, { from: 18_000, to: 26_000 });
        await driver.press('ignore');
        await driver.play(shot, { from: 26_000 });
      },
    ],
  ];

  for (const [name, make] of CONTROLLED) {
    for (const [seeming, play] of SEEMING_ENDS) {
      it(`leaves ${name} alone when ${seeming}`, async () => {
        await startEspresso({
          machine: make(),
          scale,
          settings: {
            ...ENDS_WHEN_DRY,
            bluetooth_scale_ignore_weight_button_active: true,
          },
        });
        const told = commands();
        await play();
        await driver.wait(3000);

        expect(phase()).withContext('the recording').toBe('done');
        expect(commands()).toEqual(told);
      });
    }
  }
});
