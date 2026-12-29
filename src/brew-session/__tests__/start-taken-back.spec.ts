import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { ISettings } from '../../interfaces/settings/iSettings';
import type { BrewSessionDriver } from './brew-session-driver';
import { aMeticulous, MachineStub, SanremoStub } from './machine-stubs';
import { Move2Stub } from './move2-stub';
import { RecordedScale } from './recorded-devices';
import { useBrewSession } from './use-brew-session';
import { XeniaStub } from './xenia-stub';
import { YoumodStub } from './youmod-stub';

const MACHINES: Readonly<Record<string, () => MachineStub>> = {
  'a Sanremo YOU': () => new SanremoStub(),
  'a Sanremo YOU with YOUmod': () =>
    new YoumodStub({ mode: SanremoYOUMode.SLOT_CONTROLLING, place: 12 }),
  'a Meticulous': () => aMeticulous(),
  'a Xenia': () => new XeniaStub(),
  'a Move 2': () => new Move2Stub(),
};
const DELAY_MS = 5000;
const WHILE: Readonly<Record<string, Partial<ISettings>>> = {
  'the scale is tared': { bluetooth_scale_tare_on_start_timer: true },
  'it counts down': {
    bluetooth_scale_tare_on_start_timer: false,
    brew_timer_start_delay_active: true,
    brew_timer_start_delay_time: DELAY_MS / 1000,
  },
};

/** Whatever has waited for the scale or for the delay by then, no machine hears of such a start. */
describe('The start of a brew that is taken back', () => {
  let driver: BrewSessionDriver;
  let scale: RecordedScale;
  const { test, openEspresso, commands } = useBrewSession(
    (own) => (driver = own),
  );

  /** A tap that the scale or the delay holds up. */
  const startOn = async (
    machine: MachineStub,
    settings: Partial<ISettings>,
  ): Promise<readonly string[]> => {
    // Too slow for its tare to show before somebody takes the start back.
    scale = new RecordedScale('scale', { tareTakes: 2500 });
    scale.put({ vessel: 250 });
    await openEspresso({ machine, scale, settings });
    scale.put({ vessel: 400 });
    await driver.wait(200);
    const told = commands();
    await driver.tap('start');
    await driver.wait(300);
    expect(driver.state().phase).toBe('starting');
    expect(commands()).withContext('before it').toEqual(told);
    return told;
  };
  /** Longer than the tare is waited for, and than the delay. */
  const expectNothingStarts = async (told: readonly string[]) => {
    await driver.wait(DELAY_MS + 3000);
    expect(commands()).toEqual(told);
    expect(driver.events().map(({ kind }) => kind)).not.toContain('started');
  };

  for (const [name, make] of Object.entries(MACHINES)) {
    test(`starts nothing at ${name} where the brew is left while it counts down`, async () => {
      const machine = make();
      await startOn(machine, WHILE['it counts down']);
      await driver.leave();
      const received = () => machine.received.length;
      const told = received();
      await driver.wait(DELAY_MS + 3000);
      expect(received()).toBe(told);
      expect(driver.events().map(({ kind }) => kind)).not.toContain('started');
    });

    if (name === 'a Meticulous') {
      // It weighs the brew itself, so the scale beside it is not tared and its buttons do nothing.
      continue;
    }
    for (const [when, settings] of Object.entries(WHILE)) {
      test(`starts nothing at ${name} where the reset of the scale is confirmed while ${when}`, async () => {
        const told = await startOn(make(), settings);
        scale.pressButton(SCALE_TIMER_COMMAND.RESET);
        await driver.wait(1000);
        expect(driver.state().phase).toBe('before');
        await expectNothingStarts(told);
      });
    }
  }

  it('starts nothing while the form closes, which takes a moment', async () => {
    scale = new RecordedScale();
    await openEspresso({
      machine: new SanremoStub(),
      scale,
      settings: WHILE['it counts down'],
      closingTakes: 4000,
    });
    const told = commands();
    await driver.tap('start');
    await driver.wait(3000);
    await driver.leave();
    await expectNothingStarts(told);
  });
});
