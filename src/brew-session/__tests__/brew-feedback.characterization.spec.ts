import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { ISettings } from '../../interfaces/settings/iSettings';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { pressed, weighed } from './brew-in-numbers';
import {
  BrewSessionDriver,
  BrewSetup,
  ENDS_WHEN_DRY,
} from './brew-session-driver';
import { aMeticulous, MeticulousStub, SanremoStub } from './machine-stubs';
import { Move2Stub } from './move2-stub';
import { RecordedPressure, RecordedScale } from './recorded-devices';
import espresso from './recordings/espresso.json';
import filter from './recordings/filter.json';
import gap from './recordings/gap.json';
import stopAtWeight from './recordings/stop-at-weight.json';
import { useBrewSession } from './use-brew-session';

const STARTED = 'TEXT_TO_SPEECH.BREW_STARTED';
const ENDED = 'TEXT_TO_SPEECH.BREW_ENDED';

/** The phone vibrates and speaks at the start and at the end, and says nothing in between. */
const FELT_AND_HEARD: Partial<ISettings> = {
  haptic_feedback_active: true,
  haptic_feedback_brew_started: true,
  haptic_feedback_brew_stopped: true,
  text_to_speech_active: true,
  text_to_speech_brew_start_end: true,
  text_to_speech_weight: false,
  text_to_speech_brew_time: false,
};

/** What the user feels and hears of a brew, and whether the phone stays awake for it. */
describe('Brew session', () => {
  let driver: BrewSessionDriver;
  const { awaitShot, openEspresso, openPourOver, phase, test } = useBrewSession(
    (own) => (driver = own),
  );

  const vibrations = () => driver.result().vibrations;
  const spoken = () => driver.result().spoken;

  describe('the start of a brew', () => {
    let scale: RecordedScale;

    const starts: readonly {
      by: string;
      setup?: () => Partial<BrewSetup>;
      start: () => Promise<void>;
    }[] = [
      { by: 'a tap', start: () => driver.press('start') },
      {
        by: 'the button of the scale',
        start: () => {
          scale.pressButton(SCALE_TIMER_COMMAND.START);
          return driver.wait(100);
        },
      },
      {
        by: 'the first weight',
        setup: () => ({
          settings: {
            ...FELT_AND_HEARD,
            bluetooth_scale_listening_threshold_active: true,
          },
        }),
        start: async () => {
          await driver.press('waitForScale');
          expect(vibrations()).withContext('while it waits').toBe(0);
          await driver.play(filter, { to: 1000 });
        },
      },
      {
        by: 'the pressure',
        setup: () => ({
          pressure: new RecordedPressure(),
          settings: { ...FELT_AND_HEARD, pressure_threshold_active: true },
        }),
        start: () => driver.play(pressed(2, () => 3)),
      },
    ];
    for (const { by, setup, start } of starts) {
      test(`is felt and said once when it comes by ${by}`, async () => {
        scale = new RecordedScale();
        await openEspresso({ scale, settings: FELT_AND_HEARD, ...setup?.() });
        await start();
        await driver.wait(3000);
        expect(phase()).toBe('running');
        expect(vibrations()).toBe(1);
        expect(spoken()).toEqual([STARTED]);
      });
    }
  });

  describe('the end of a brew', () => {
    let scale: RecordedScale;

    const ends: readonly {
      by: string;
      setup?: () => Partial<BrewSetup>;
      end: () => Promise<void>;
    }[] = [
      {
        by: 'a tap',
        end: async () => {
          await driver.wait(3000);
          await driver.press('finish');
        },
      },
      {
        by: 'the button of the scale',
        end: async () => {
          await driver.wait(3000);
          scale.pressButton(SCALE_TIMER_COMMAND.STOP);
        },
      },
      {
        by: 'coffee that stops flowing',
        setup: () => ({ settings: { ...FELT_AND_HEARD, ...ENDS_WHEN_DRY } }),
        end: () => driver.play(gap),
      },
      {
        by: 'the last drops after the stop of the machine',
        setup: () => ({
          machine: new SanremoStub({ stopAtWeight: 36 }),
          settings: { ...FELT_AND_HEARD, ...ENDS_WHEN_DRY },
        }),
        end: () => driver.play(stopAtWeight),
      },
      {
        by: 'the stop of the machine alone',
        setup: () => ({ machine: new SanremoStub({ stopAtWeight: 36 }) }),
        end: () => driver.play(stopAtWeight),
      },
      {
        by: 'a machine that ends its shot itself',
        setup: () => ({
          machine: new MeticulousStub({
            profiles: { morning: 'Morning' },
            chosen: 'morning',
          }),
          scale: undefined,
        }),
        end: () => driver.wait(35_000),
      },
      {
        by: 'pressure that has fallen',
        setup: () => ({
          pressure: new RecordedPressure(),
          scale: undefined,
          settings: {
            ...FELT_AND_HEARD,
            pressure_threshold_stop_shot_active: true,
            pressure_threshold_stop_shot_bar: 1.5,
          },
        }),
        end: () => driver.play({ pressure: espresso.pressure }),
      },
    ];
    for (const { by, setup, end } of ends) {
      test(`is felt and said once when it comes by ${by}`, async () => {
        scale = new RecordedScale();
        await openEspresso({ scale, settings: FELT_AND_HEARD, ...setup?.() });
        await driver.press('start');
        await end();
        await driver.wait(3000);
        expect(phase()).toBe('done');
        expect(vibrations()).toBe(2);
        expect(spoken()).toEqual([STARTED, ENDED]);
      });
    }

    describe('when the pressure of a machine has fallen', () => {
      beforeEach(async () => {
        const machine = new Move2Stub();
        await openEspresso({
          machine,
          scale: undefined,
          settings: {
            ...FELT_AND_HEARD,
            pressure_threshold_stop_shot_active: true,
          },
        });
        await driver.press('start');
        await driver.wait(15_000);
        expect(vibrations()).withContext('at the start').toBe(1);
        machine.endShot();
        await driver.wait(3000);
        expect(phase()).toBe('done');
      });

      test('is felt once', () => expect(vibrations()).toBe(2));
    });

    test('is felt and said anew for a brew that went on, but its "Resume" is no start', async () => {
      await openPourOver({ settings: FELT_AND_HEARD });
      await driver.press('start');
      await driver.play(filter, { to: 5000 });
      await driver.press('finish');
      await driver.press('resume');
      await driver.play(filter, { from: 5000, to: 10_000 });
      expect(vibrations()).toBe(2);

      await driver.press('finish');
      expect(vibrations()).toBe(3);
      expect(spoken()).toEqual([STARTED, ENDED, ENDED]);
    });
  });

  describe('vibrating', () => {
    /** How often it has vibrated after a tare, a start, an end and a reset. */
    const felt = async (settings: Partial<ISettings>) => {
      await openPourOver({
        settings: { haptic_feedback_active: true, ...settings },
      });
      const counts: number[] = [];
      for (const action of ['tare', 'start', 'finish', 'reset'] as const) {
        await driver.press(action);
        await driver.wait(1000);
        counts.push(vibrations());
      }
      return counts;
    };

    for (const { name, settings, counts } of [
      {
        name: 'the tare',
        settings: { haptic_feedback_tare: true },
        counts: [1, 1, 1, 1],
      },
      {
        name: 'the start',
        settings: { haptic_feedback_brew_started: true },
        counts: [0, 1, 1, 1],
      },
      {
        name: 'the end',
        settings: { haptic_feedback_brew_stopped: true },
        counts: [0, 0, 1, 1],
      },
    ]) {
      test(`tells of ${name} alone where only that is switched on`, async () => {
        expect(await felt(settings)).toEqual(counts);
      });
    }

    test('is left out while it is switched off as a whole', async () => {
      expect(
        await felt({
          haptic_feedback_active: false,
          haptic_feedback_tare: true,
          haptic_feedback_brew_started: true,
          haptic_feedback_brew_stopped: true,
        }),
      ).toEqual([0, 0, 0, 0]);
    });
  });

  describe('speaking', () => {
    /** What is said in eleven seconds with 2 g a second, up to the end. */
    const said = async (settings: Partial<ISettings>) => {
      await openPourOver({
        settings: {
          text_to_speech_active: true,
          text_to_speech_weight: false,
          text_to_speech_brew_time: false,
          text_to_speech_brew_start_end: false,
          text_to_speech_interval_rate: 2000,
          ...settings,
        },
      });
      await driver.press('start');
      await driver.play(weighed(11, (second) => 2 * second));
      await driver.press('finish');
      await driver.wait(3000);
      return spoken();
    };

    for (const { name, settings, texts } of [
      {
        name: 'start and end',
        settings: { text_to_speech_brew_start_end: true },
        texts: [STARTED, ENDED],
      },
      {
        name: 'the time',
        settings: { text_to_speech_brew_time: true },
        texts: ['TEXT_TO_SPEECH.TIME 5', 'TEXT_TO_SPEECH.TIME 10'],
      },
      {
        name: 'the weight',
        settings: { text_to_speech_weight: true },
        texts: ['3.8', '7.8', '11.8', '15.8', '19.8'],
      },
    ]) {
      test(`tells ${name} alone where only that is switched on`, async () => {
        expect(await said(settings)).toEqual(texts);
      });
    }

    test('ends when the brew is left, also in the middle of a text, and what waits is not said', async () => {
      await openPourOver({
        speaksFor: 6000,
        settings: { ...FELT_AND_HEARD, text_to_speech_brew_time: true },
      });
      await driver.press('start');
      await driver.wait(5500);
      expect(driver.result().saying).toBe(STARTED);

      await driver.leave();
      expect(driver.result().saying).toBeUndefined();
      await driver.wait(20_000);
      expect(spoken()).toEqual([STARTED]);
    });

    describe('the weight', () => {
      const WEIGHT_ALONE: Partial<ISettings> = {
        text_to_speech_active: true,
        text_to_speech_weight: true,
        text_to_speech_brew_time: false,
        text_to_speech_brew_start_end: false,
        text_to_speech_interval_rate: 1000,
      };
      let scale: RecordedScale;

      beforeEach(() => {
        scale = new RecordedScale();
      });

      test('begins when a scale connects, rests while it is away and goes on once it is back', async () => {
        await openPourOver({ scale: undefined, settings: WEIGHT_ALONE });
        scale.put({ vessel: 18.3 });
        await driver.connectScale(scale);
        await driver.wait(1000);
        expect(spoken()).toEqual(['18.3']);

        await driver.press('start');
        scale.put({ brew: 20 });
        await driver.wait(1000);
        await driver.disconnectScale();
        await driver.wait(3000);
        expect(spoken()).toEqual(['18.3', '20']);

        scale.put({ brew: 31.5 });
        await driver.connectScale(scale.connectedAgain());
        await driver.wait(1000);
        expect(spoken()).toEqual(['18.3', '20', '31.5']);
      });

      test('is the one that counts for the brew, not that of the scale, once it is ignored', async () => {
        await openPourOver({
          scale,
          settings: {
            ...WEIGHT_ALONE,
            bluetooth_scale_ignore_weight_button_active: true,
          },
        });
        await driver.press('start');
        scale.put({ brew: 36.6 });
        await driver.wait(1000);
        await driver.press('ignore');
        scale.put({ brew: 46.2 });
        await driver.wait(3000);
        expect(spoken().at(-1)).toBe('36.6');

        scale.put({ brew: 37 });
        await driver.press('ignore');
        await driver.wait(1000);
        expect(spoken().slice(-2)).toEqual(['36.6', '37']);
      });

      test('is the one that counts for an espresso where the brew refuses what the scale shows', async () => {
        await openEspresso({ scale, settings: WEIGHT_ALONE });
        await driver.press('start');
        await driver.play(weighed(10, (second) => 2 * second));
        await driver.wait(1000);
        const { length } = spoken();
        scale.put({ brew: 462 });
        await driver.wait(3000);
        expect(driver.result().flow.weight.at(-1).actual_weight).toBe(19.8);
        expect(spoken().slice(length - 1)).toEqual(['19.8']);
      });

      for (const [beside, connected] of [
        ['without a scale', () => undefined],
        ['also with a scale beside it', () => scale],
      ] as const) {
        test(`is that of a Meticulous while its shot runs, ${beside}`, async () => {
          await openEspresso({
            machine: aMeticulous(),
            scale: connected(),
            settings: WEIGHT_ALONE,
          });
          const { length } = spoken();
          await driver.press('start');
          scale.put({ brew: 150 });
          await driver.wait(35_000);
          expect(phase()).toBe('done');

          const said = spoken().slice(length).map(Number);
          expect(said.length).toBeGreaterThan(15);
          expect(said).toEqual([...said].sort((a, b) => a - b));
          expect(said.at(-1)).toBeGreaterThan(33);
          expect(Math.max(...said)).toBeLessThanOrEqual(36);
        });
      }

      test('is none while the shot is still to come, whatever lies on the scale by then', async () => {
        const machine = new SanremoStub({ mode: SanremoYOUMode.LISTENING });
        await awaitShot({ machine, scale, settings: WEIGHT_ALONE });
        const { length } = spoken();
        scale.put({ vessel: 160 });
        await driver.wait(5000);
        expect(phase()).toBe('waiting');
        expect(spoken().slice(length)).toEqual([]);

        machine.pressProgram(1);
        await driver.wait(1000);
        scale.put({ brew: 4.2 });
        await driver.wait(1000);
        expect(phase()).toBe('running');
        expect(spoken().at(-1)).toBe('4.2');
      });

      test('goes on beside a Meticulous whose scale is gone', async () => {
        await openEspresso({
          machine: aMeticulous(),
          scale,
          settings: WEIGHT_ALONE,
        });
        await driver.press('start');
        await driver.wait(12_000);
        await driver.disconnectScale();
        const { length } = spoken();
        await driver.wait(5000);
        expect(spoken().length).toBeGreaterThan(length + 3);
      });

      test('is told also of a brew that the button of the scale has started', async () => {
        await openPourOver({ scale, settings: WEIGHT_ALONE });
        const { length } = spoken();
        scale.pressButton(SCALE_TIMER_COMMAND.START);
        scale.put({ brew: 42 });
        await driver.wait(1000);
        expect(phase()).toBe('running');
        expect(spoken().slice(length)).toEqual(['42']);
      });
    });

    test('tells nothing of a tare', async () => {
      await openPourOver({ settings: FELT_AND_HEARD });
      await driver.press('tare');
      await driver.wait(2000);
      expect(spoken()).toEqual([]);
    });

    test('is left out while it is switched off as a whole', async () => {
      expect(
        await said({
          text_to_speech_active: false,
          text_to_speech_weight: true,
          text_to_speech_brew_time: true,
          text_to_speech_brew_start_end: true,
        }),
      ).toEqual([]);
    });
  });

  describe('the screen', () => {
    const stays = () => driver.result().screenStaysOn;

    for (const { way, leave } of [
      { way: 'left', leave: () => driver.leave() },
      { way: 'saved', leave: () => driver.press('save') },
    ]) {
      it(`stays on from the opened form until that is ${way}`, async () => {
        await openPourOver({ scale: undefined, settings: { wake_lock: true } });
        expect(stays()).withContext('opened').toBeTrue();
        await driver.press('start');
        await driver.wait(3000);
        await driver.press('finish');
        expect(stays()).withContext('done').toBeTrue();

        await leave();
        expect(driver.result().closed).toBeTrue();
        expect(stays()).toBeFalse();
      });
    }

    itKnownWrong(
      'stays on while the timer runs, whatever the setting says',
      'without the setting it goes dark in the middle of the brew',
      async () => {
        await openPourOver({
          scale: undefined,
          settings: { wake_lock: false },
        });
        await driver.press('start');
        await driver.wait(3000);
        expect(stays()).toBeTrue();
      },
    );

    it('may go dark before and after a brew where the setting is off', async () => {
      await openPourOver({ scale: undefined, settings: { wake_lock: false } });
      expect(stays()).withContext('before').toBeFalse();
      await driver.press('start');
      await driver.wait(3000);
      await driver.press('finish');
      expect(stays()).withContext('after').toBeFalse();
    });
  });
});
