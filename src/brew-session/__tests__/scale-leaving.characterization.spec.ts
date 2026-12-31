import { ISettings } from '../../interfaces/settings/iSettings';
import { STEADY_POUR } from './brew-in-numbers';
import { BrewSessionDriver } from './brew-session-driver';
import { SanremoStub } from './machine-stubs';
import { RecordedPressure, RecordedScale } from './recorded-devices';
import { useBrewSession } from './use-brew-session';

/** The phone says and lets feel all that it can of a brew. */
const HEARD_AND_FELT: Partial<ISettings> = {
  text_to_speech_active: true,
  text_to_speech_weight: true,
  text_to_speech_brew_start_end: true,
  haptic_feedback_active: true,
  haptic_feedback_brew_started: true,
};

/**
 * What the app lets go of with a brew. A scale can come or go just then, and
 * what the brew still waits for there must not reach the next one.
 */
describe('A brew that is left', () => {
  let driver: BrewSessionDriver;
  let scale: RecordedScale;
  const { openBaristaMode, openEspresso, openPourOver } = useBrewSession(
    (own) => (driver = own),
  );

  beforeEach(() => {
    scale = new RecordedScale('scale', { tareTakes: 2000 });
  });

  const open = (setup: Parameters<typeof openPourOver>[0] = {}) =>
    openPourOver({ scale, ...setup });
  const brew = async () => {
    await driver.press('start');
    await driver.play(STEADY_POUR, { to: 3000 });
  };
  const slowly = { bluetooth_command_delay: 500 };

  const moments: Record<string, () => Promise<void>> = {
    'while the scale is set back for it': () =>
      open({ settings: slowly, unanswered: true }),
    'while the scale is set back after a reset': async () => {
      await open({ settings: slowly });
      await brew();
      await driver.press('finish');
      await driver.tap('reset');
      await driver.wait(600);
    },
    'while it waits for the tare before its start': async () => {
      await open();
      scale.put({ vessel: 250 });
      await driver.wait(300);
      await driver.tap('start');
      await driver.wait(300);
    },
    'while the delay before its start counts down': async () => {
      await openEspresso({
        scale,
        pressure: new RecordedPressure(),
        settings: {
          ...HEARD_AND_FELT,
          brew_timer_start_delay_active: true,
          brew_timer_start_delay_time: 3,
        },
      });
      await driver.tap('start');
      await driver.wait(1000);
    },
    'while it waits for the first weight': async () => {
      await open({
        settings: { bluetooth_scale_listening_threshold_active: true },
      });
      await driver.press('waitForScale');
    },
    'while it is recorded': async () => {
      await open();
      await brew();
    },
    'with a shot of the barista mode': async () => {
      const machine = new SanremoStub({ stored: { stopAtWeightP1: 36 } });
      await openBaristaMode({ scale, machine });
      machine.pressProgram(1);
      await driver.play(STEADY_POUR, { to: 3000 });
    },
  };

  const comeBack = () => driver.connectScale(scale.connectedAgain());
  const loses = () => driver.disconnectScale();
  const events: Record<
    string,
    [before: (() => unknown)[], after: (() => unknown)[]]
  > = {
    'the scale stays': [[], []],
    'the scale is lost just before': [[loses], [comeBack]],
    'the scale has just come back': [[loses, comeBack], []],
    'the scale is lost right after': [[], [loses, comeBack]],
  };

  for (const [moment, begin] of Object.entries(moments)) {
    for (const [event, [before, after]] of Object.entries(events)) {
      it(`${moment} listens to nothing and tells nothing more (${event})`, async () => {
        await begin();
        for (const happens of before) {
          await happens();
        }
        await driver.leave();
        const left = driver.result();
        for (const happens of after) {
          await happens();
        }
        scale.put({ vessel: 400 });
        await driver.wait(10_000);

        expect(driver.running()).toEqual([]);
        expect(driver.isCovered()).toBeFalse();
        expect(driver.result()).toEqual(left);
      });
    }
  }
});
