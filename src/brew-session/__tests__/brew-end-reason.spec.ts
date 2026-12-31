import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { ISettings } from '../../interfaces/settings/iSettings';
import type { StopCause } from '../rules/machine-stop-rules';
import {
  BrewSessionDriver,
  BrewSetup,
  ENDS_WHEN_DRY,
} from './brew-session-driver';
import { aMeticulous, MachineStub, SanremoStub } from './machine-stubs';
import { Move2Stub } from './move2-stub';
import { RecordedPressure, RecordedScale } from './recorded-devices';
import gap from './recordings/gap.json';
import stopAtWeight from './recordings/stop-at-weight.json';
import { useBrewSession } from './use-brew-session';
import { XeniaStub } from './xenia-stub';

/** The recording ends with the stop at the weight, as in a new installation. */
const ENDS_AT_ONCE: Partial<ISettings> = {
  bluetooth_scale_espresso_stop_on_no_weight_change: false,
};
const ENDS_WITH_THE_PRESSURE: Partial<ISettings> = {
  pressure_threshold_stop_shot_active: true,
  pressure_threshold_stop_shot_bar: 1,
};

/** What a brew keeps of its end beside the recording, for the form to say later. */
describe('The reason for the end of a brew', () => {
  let driver: BrewSessionDriver;
  const { test, expectUnseen, startEspresso, openEspresso, phase, commands } =
    useBrewSession((own) => (driver = own));

  const reason = () => driver.result().stoppedBy;
  const begin = async (setup: Omit<Partial<BrewSetup>, 'mode' | 'style'>) => {
    await startEspresso(setup);
    expect([phase(), reason()]).toEqual(['running', null]);
  };

  /** Each alone, with what it takes until then. */
  const WAYS: readonly [
    cause: StopCause,
    what: string,
    ends: () => Promise<void>,
  ][] = [
    [
      'button',
      'a tap on "Done"',
      async () => {
        await begin({});
        await driver.play(stopAtWeight, { to: 20_000 });
        await driver.press('finish');
      },
    ],
    [
      'scaleButton',
      'the button of the scale',
      async () => {
        const scale = new RecordedScale();
        await begin({ scale });
        await driver.play(stopAtWeight, { to: 20_000 });
        scale.pressButton(SCALE_TIMER_COMMAND.STOP);
        await driver.wait(100);
      },
    ],
    [
      'weightReached',
      'the weight at which its machine is stopped',
      async () => {
        await begin({
          machine: new SanremoStub({ stopAtWeight: 36 }),
          settings: ENDS_AT_ONCE,
        });
        await driver.play(stopAtWeight, { to: 33_500 });
      },
    ],
    [
      'flowEnded',
      'the coffee that stops flowing',
      async () => {
        await begin({ machine: new SanremoStub({ stopAtWeight: 60 }) });
        await driver.play(gap);
      },
    ],
    [
      'pressureEnded',
      'the pressure that falls',
      async () => {
        const pressure = new RecordedPressure();
        const settings = ENDS_WITH_THE_PRESSURE;
        await begin({ scale: undefined, pressure, settings });
        pressure.put(9);
        await driver.wait(12_000);
        pressure.put(0.5);
        await driver.wait(500);
      },
    ],
    [
      'machineEnded',
      'the machine that reports its end',
      async () => {
        await begin({ machine: aMeticulous(), scale: undefined });
        await driver.wait(35_000);
      },
    ],
    [
      'machineCame',
      'a Xenia that is there only by then, whose scripts would run in it',
      async () => {
        const machine = new XeniaStub();
        machine.answersAfter = 3000;
        const scale = new RecordedScale();
        await openEspresso({ scale, otherMethod: { machine } });
        await driver.changeMethod();
        scale.pressButton(SCALE_TIMER_COMMAND.START);
        await driver.wait(7000);
      },
    ],
  ];
  for (const [cause, what, ends] of WAYS) {
    it(`is ${what}: ${cause}`, async () => {
      await ends();
      expect([phase(), reason()]).toEqual(['done', cause]);
    });
  }

  describe('is the first one of two:', () => {
    const machines: readonly [name: string, make: () => MachineStub][] = [
      ['Sanremo YOU', () => new SanremoStub({ stopAtWeight: 36 })],
      ['Move 2', () => new Move2Stub({ stopAtWeight: 36 })],
      ['Xenia', () => new XeniaStub({ grams: 34, atWeight: 5 })],
    ];
    for (const [name, make] of machines) {
      test(`the weight at which a ${name} is stopped, and not that its coffee is dry seconds later`, async () => {
        await begin({ machine: make() });
        await driver.play(stopAtWeight, { to: 34_000 });
        expect([phase(), reason()]).toEqual(['running', null]);
        const { length } = commands();

        await driver.play(stopAtWeight, { from: 34_000 });
        expect([phase(), reason()]).toEqual(['done', 'weightReached']);
        expect(commands().length).toBe(length);
      });
    }

    test('the weight, and not the tap on "Done" while it still drips', async () => {
      await begin({ machine: new SanremoStub({ stopAtWeight: 36 }) });
      await driver.play(stopAtWeight, { to: 33_500 });
      const told = commands();
      await driver.press('finish');
      await driver.wait(3000);
      expect([phase(), reason()]).toEqual(['done', 'weightReached']);
      expect(commands()).toEqual(told);
    });

    test('the tap on "Done", and not the button of the scale at the same moment', async () => {
      const scale = new RecordedScale();
      const machine = new SanremoStub();
      await begin({ scale, machine });
      await driver.play(stopAtWeight, { to: 20_000 });
      const { length } = commands();
      const tapped = driver.tap('finish');
      scale.pressButton(SCALE_TIMER_COMMAND.STOP);
      await tapped;
      await driver.wait(3000);
      expect(reason()).toBe('button');
      expect(commands().length).toBe(length + 1);
    });
  });

  test('is no weight whose stop the machine has not taken', async () => {
    expectUnseen([jasmine.stringContaining('Stop not confirmed')]);
    const machine = new SanremoStub({ stopAtWeight: 30 });
    machine.ignoresStops = true;
    await begin({ machine });
    // By then it has got the stop twice, and brews on.
    await driver.play(stopAtWeight, { to: 36_400 });
    machine.ignoresStops = false;
    await driver.press('finish');
    expect([phase(), reason()]).toEqual(['done', 'button']);
    await driver.wait(3000);
  });

  test('is forgotten with "Resume", and what ends the brew next counts', async () => {
    await begin({ settings: ENDS_WHEN_DRY });
    await driver.play(stopAtWeight, { to: 20_000 });
    await driver.press('finish');
    await driver.press('resume');
    await driver.play(stopAtWeight, { from: 20_000, to: 25_000 });
    expect([phase(), reason()]).toEqual(['running', null]);
    await driver.play(stopAtWeight, { from: 25_000 });
    expect([phase(), reason()]).toEqual(['done', 'flowEnded']);
  });

  test('is gone with the recording, at the reset', async () => {
    await begin({});
    await driver.play(stopAtWeight, { to: 20_000 });
    await driver.press('finish');
    await driver.press('reset');
    expect([phase(), reason()]).toEqual(['before', null]);
  });

  it('is not stored with the brew, nor with its graph', async () => {
    await begin({ machine: new SanremoStub({ stopAtWeight: 60 }) });
    await driver.play(gap);
    expect(reason()).toBe('flowEnded');
    await driver.press('save');
    const [stored] = driver.result().brews;
    expect(stored.flow.weight.length).toBeGreaterThan(200);
    expect(JSON.stringify(stored)).not.toMatch(/flowEnded|stoppedBy/);
  });
});
