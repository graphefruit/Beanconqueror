import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { weighed } from './brew-in-numbers';
import {
  BrewSessionDriver,
  ENDS_WHEN_DRY,
  Recording,
} from './brew-session-driver';
import {
  MachineStub,
  SanremoStub,
  SHOT_ENDED,
  SHOT_STARTED,
  START_P1,
  STOP_P1,
  STOP_P1_OVER_HTTP,
} from './machine-stubs';
import { MOVE2, Move2Stub } from './move2-stub';
import { RecordedScale } from './recorded-devices';
import espresso from './recordings/espresso.json';
import gap from './recordings/gap.json';
import stopAtWeight from './recordings/stop-at-weight.json';
import { useBrewSession } from './use-brew-session';
import { runScript, STOP_SCRIPT, XeniaStub } from './xenia-stub';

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

/** The same up to 19.5 g, and from then on so slowly that a few seconds bring little. */
const slowCoffee = (second: number, flow = 0.4) =>
  coffee(second, 18) + Math.max(0, second - 18) * flow;
/** What the scale weighs from second 24 on comes only at `until`, all at once. */
const heldUp = (
  grams: (second: number) => number = slowCoffee,
  until = 30_000,
): Recording => ({
  readings: weighed(36, grams).readings.map(([ms, shown]) =>
    ms > 24_000 && ms <= until ? [until + ms / 1000, shown] : [ms, shown],
  ),
});

/** It fades out from second 22 on, with 27.4 g in the cup. */
const FADING = weighed(45, (second) =>
  second < 22
    ? coffee(second)
    : 25.5 + 1.9 * (1 - Math.exp((22 - second) / 1.5)),
);

/**
 * An espresso ends once nothing flows into its cup any more. Where that comes
 * before the weight, the app stops the machine as well, unless the weight only
 * looks like it.
 */
describe('Coffee that stops flowing before the weight', () => {
  let driver: BrewSessionDriver;
  let scale: RecordedScale;
  const { test, openEspresso, startEspresso, awaitShot, phase, commands } =
    useBrewSession((own) => (driver = own));

  beforeEach(() => (scale = new RecordedScale()));

  /** What seems to end the coffee while that flows on, and on which scale if it matters. */
  const SEEMING_ENDS: readonly [
    name: string,
    play: () => Promise<void>,
    kind?: { readonly onlyChanges: boolean },
  ][] = [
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
      'the scale was away, and shows the same weight once it is back',
      async () => {
        await driver.play(weighed(24, slowCoffee));
        await driver.disconnectScale();
        await driver.wait(8000);
        await driver.connectScale(scale.connectedAgain());
        await driver.wait(2000);
      },
      { onlyChanges: true },
    ],
    [
      'the scale was held up, and says first what it had weighed before that',
      () => driver.play(heldUp()),
    ],
    [
      'the scale was held up for little more than a second',
      () => driver.play(heldUp((second) => slowCoffee(second, 0.25), 25_300)),
    ],
    [
      'the scale was held up in a shot whose first drip came soon after the start',
      () => driver.play(heldUp((second) => slowCoffee(second + 3.5))),
    ],
    [
      'a scale that sways by 0.2 g while it is empty was held up',
      () =>
        driver.play(
          heldUp((second) =>
            second < 5
              ? [0, 0.2, 0, 0.1][Math.round(second * 10) % 4]
              : slowCoffee(second),
          ),
        ),
    ],
    [
      'a scale that reports only what changes was held up',
      () => driver.play(heldUp()),
      { onlyChanges: true },
    ],
  ];

  /** What each of them gets once its coffee is dry, and what the user is told of it. */
  const STOPPED: readonly [
    name: string,
    make: () => MachineStub,
    stop: string,
    told: { messages: readonly string[]; note?: string },
  ][] = [
    [
      'a Sanremo YOU',
      () => new SanremoStub({ stopAtWeight: 60 }),
      STOP_P1,
      { messages: [SHOT_STARTED, SHOT_ENDED] },
    ],
    [
      'a Move 2',
      () => new Move2Stub({ stopAtWeight: 60 }),
      MOVE2.STOP,
      { messages: ['PREPARATION_DEVICE.TYPE_MOVE2.SHOT_ENDED'] },
    ],
    [
      'a Xenia, without the script for the weight',
      () => new XeniaStub({ grams: 60, atWeight: 5 }),
      STOP_SCRIPT,
      { messages: [], note: '33: Stop script (No more flow) - ' },
    ],
  ];
  for (const [name, make, stop, { messages, note }] of STOPPED) {
    it(`stops ${name} once, and tells so`, async () => {
      await startEspresso({ machine: make() });
      const started = commands();
      await driver.play(gap, { to: 31_000 });
      expect([phase(), commands()])
        .withContext('long after the gap in its weights')
        .toEqual(['running', started]);
      await driver.play(gap, { from: 31_000 });
      await driver.wait(4000);

      expect(phase()).toBe('done');
      expect(commands()).toEqual([...started, stop]);
      const result = driver.result();
      expect(result.messages).toEqual(messages);
      expect(result.brew.brew_beverage_quantity).toBe(36.2);
      if (note) {
        expect(result.machineNotes.at(-1)).toContain(note);
      }
    });

    test(`stops ${name} also where the scale reports only what changes`, async () => {
      scale = new RecordedScale('scale', { onlyChanges: true });
      await startEspresso({ machine: make(), scale });
      const started = commands();
      await driver.play(FADING);
      await driver.wait(4000);

      expect(phase()).toBe('done');
      expect(driver.result().stoppedBy).toBe('flowEnded');
      expect(commands()).toEqual([...started, stop]);
    });

    test(`stops ${name} also when somebody has started its shot there, after the button of the scale`, async () => {
      const machine = make();
      await openEspresso({ machine, scale });
      const before = commands();
      scale.pressButton(SCALE_TIMER_COMMAND.START);
      await driver.wait(500);
      if (machine instanceof SanremoStub) {
        machine.pressProgram(1);
      }
      expect([phase(), commands()]).toEqual(['running', before]);
      await driver.play(gap);
      await driver.wait(4000);

      expect(phase()).toBe('done');
      expect(commands()).toEqual([...before, stop]);
    });

    test(`stops ${name} no second time when it was stopped at the weight before`, async () => {
      const machine = make();
      const params = machine.brewParams as Record<string, unknown>;
      params[
        'scriptAtWeightReachedNumber' in params
          ? 'scriptAtWeightReachedNumber'
          : 'stopAtWeight'
      ] = 34;
      await startEspresso({ machine });
      const started = commands();
      await driver.play(stopAtWeight);
      await driver.wait(4000);

      expect(phase()).toBe('done');
      expect(commands().length).toBe(started.length + 1);
    });
  }

  test('lets the program of a Sanremo YOU run to its end that has no weight, as the form says', async () => {
    await startEspresso({ machine: new SanremoStub() });
    await driver.play(gap);
    await driver.wait(4000);
    expect([phase(), commands()]).toEqual(['done', [START_P1]]);
  });

  test('stops a Xenia also without a weight', async () => {
    await startEspresso({ machine: new XeniaStub() });
    await driver.play(gap);
    expect(commands()).toEqual([runScript(3), STOP_SCRIPT]);
  });

  for (const [name, make, begin] of [
    [
      'a Sanremo YOU that is only recorded',
      () => new SanremoStub({ mode: SanremoYOUMode.LISTENING }),
      (machine: MachineStub) => (machine as SanremoStub).pressProgram(1),
    ],
    [
      'a Xenia whose shot was started at it',
      () => new XeniaStub({ start: 0 }),
      () => undefined,
    ],
  ] as const) {
    test(`leaves ${name} to the user`, async () => {
      const machine = make();
      await awaitShot({ machine });
      begin(machine);
      await driver.play(gap);
      await driver.wait(4000);

      expect(phase()).toBe('done');
      expect(commands()).toEqual([]);
    });
  }

  describe('at a Sanremo YOU, which the command to stop would start once it stands,', () => {
    let machine: SanremoStub;

    beforeEach(async () => {
      machine = new SanremoStub({ stopAtWeight: 60 });
      await startEspresso({ machine });
    });

    test('sends none where the program has ended by itself, though the report of that is held up', async () => {
      await driver.play(gap, { to: 31_000 });
      machine.holdReports();
      machine.endShot();
      await driver.play(gap, { from: 31_000 });
      expect(phase()).toBe('done');
      await driver.wait(500);
      machine.releaseReports();
      await driver.wait(4000);

      expect(commands()).toEqual([START_P1]);
      expect(machine.brews).toBeFalse();
    });

    test('sends none for another shot that somebody starts right after that', async () => {
      await driver.play(gap);
      expect(phase()).toBe('done');
      machine.endShot();
      await driver.wait(300);
      machine.pressProgram(2);
      await driver.wait(4000);

      expect(commands()).toEqual([START_P1]);
      expect(machine.brews).toBeTrue();
    });

    test('sends none for another shot that somebody has started while the coffee of the first one still dripped', async () => {
      await driver.play(gap, { to: 31_000 });
      machine.endShot();
      await driver.wait(400);
      machine.pressProgram(2);
      await driver.play(gap, { from: 31_400 });
      expect(phase()).toBe('done');
      await driver.wait(4000);

      expect(commands()).toEqual([START_P1]);
      expect(machine.brews).toBeTrue();
    });

    test('sends none any more once the brew goes on, but the one of its weight', async () => {
      await driver.play(gap);
      await driver.press('resume');
      await driver.play(weighed(4, (second) => 37 + 2 * second));
      expect([phase(), commands()]).toEqual(['running', [START_P1]]);

      await driver.play(weighed(10, (second) => 45 + 2 * second));
      expect(commands()).toEqual([START_P1, STOP_P1]);
    });

    it('sends it over HTTP while it has no socket, as at the weight', async () => {
      await driver.play(gap, { to: 31_000 });
      machine.dropSocket();
      await driver.play(gap, { from: 31_000 });
      await driver.wait(4000);
      expect(commands()).toEqual([START_P1, STOP_P1_OVER_HTTP]);
      expect(machine.brews).toBeFalse();
      expect(driver.result().messages.at(-1)).toBe(
        'PREPARATION_DEVICE.TYPE_SANREMO_YOU.STOP_SENT',
      );
    });
  });

  /** Whatever flowed meanwhile, the brew takes the weight again, and so sees the end. */
  const WITHOUT_WEIGHT: readonly [
    name: string,
    begins: () => Promise<void>,
    ends: () => Promise<void>,
  ][] = [
    [
      'the scale was away',
      () => driver.disconnectScale(),
      () => driver.connectScale(scale.connectedAgain()),
    ],
    [
      'the scale was ignored',
      () => driver.press('ignore'),
      () => driver.press('ignore'),
    ],
  ];

  for (const [name, make] of CONTROLLED) {
    for (const [what, begins, ends] of WITHOUT_WEIGHT) {
      it(`stops ${name} where more than ten grams flowed while ${what}, but only once the coffee is dry`, async () => {
        scale = new RecordedScale();
        await startEspresso({
          machine: make(),
          scale,
          settings: {
            ...ENDS_WHEN_DRY,
            bluetooth_scale_ignore_weight_button_active: true,
          },
        });
        const told = commands();
        const shot = weighed(36, (second) => coffee(second, 30));
        await driver.play(shot, { to: 18_000 });
        await begins();
        await driver.play(shot, { from: 18_000, to: 26_000 });
        await ends();
        await driver.play(shot, { from: 26_000, to: 30_000 });
        expect(phase()).withContext('while it flows').toBe('running');
        expect(commands()).toEqual(told);

        await driver.play(shot, { from: 30_000 });
        await driver.wait(3000);
        expect(phase()).toBe('done');
        expect(commands().length).toBe(told.length + 1);
        expect(driver.result().flow.weight.at(-1).actual_weight).toBeCloseTo(
          coffee(36, 30),
          1,
        );
      });
    }
  }

  for (const [name, make] of CONTROLLED) {
    for (const [seeming, play, kind] of SEEMING_ENDS) {
      it(`leaves ${name} alone when ${seeming}`, async () => {
        scale = new RecordedScale('scale', kind);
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
