import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { ISettings } from '../../interfaces/settings/iSettings';
import { itKnownWrong } from '../../test-utils/known-wrong';
import { BleScale, SCALES } from './ble-scales';
import { weighed } from './brew-in-numbers';
import { BrewSessionDriver, BrewSetup } from './brew-session-driver';
import {
  MachineStub,
  MeticulousStub,
  SanremoStub,
  START_P1,
  STOP_P1,
} from './machine-stubs';
import { withDriver } from './with-driver';

const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;

/** 5 g of water a second, which the scale shows ten times a second. */
const pour = weighed(30, (second) => 5 * second);

/** What the buttons of a scale do to the brew that is open; the scale sends its own bytes. */
describe('A button of the scale', () => {
  let driver: BrewSessionDriver;
  withDriver((made) => (driver = made));

  let scale: BleScale;

  const open = async (
    kind: keyof typeof SCALES,
    setup: Partial<BrewSetup> = {},
  ) => {
    scale = new BleScale(SCALES[kind]);
    await driver.open({
      mode: 'form',
      style: POUR_OVER,
      devices: { scale },
      ...setup,
    });
  };
  const phase = () => driver.buttons().phase;
  const recorded = () =>
    driver.result().flow.weight.map(({ actual_weight }) => actual_weight);
  /** Pours while the clock runs from one second to the other. */
  const pourFrom = (from: number, to: number) =>
    driver.play(pour, { from: from * 1000, to: to * 1000 });

  describe('that starts its timer', () => {
    const kinds: readonly [keyof typeof SCALES, 'start' | 'timer'][] = [
      ['lunar', 'start'],
      ['pyxis', 'start'],
      ['difluid', 'start'],
      ['decent', 'timer'],
      ['espressi', 'timer'],
    ];
    for (const [kind, button] of kinds) {
      it(`starts clock and recording, and is told no start itself (${kind})`, async () => {
        await open(kind);
        const told = await scale.commandsDuring(async () => {
          scale.pressButton(button);
          await pourFrom(0, 3);
        });

        expect(phase()).toBe('running');
        expect(driver.result().brew.brew_time).toBe(3);
        expect(recorded().at(-1)).toBe(14.5);
        expect(told).toEqual([]);
      });
    }

    it('starts nothing a second time when a DiFluid only repeats the start of the app', async () => {
      await open('difluid');
      const told = await scale.commandsDuring(async () => {
        await driver.press('start');
        await pourFrom(0, 2);
        scale.pressButton('start');
        await pourFrom(2, 4);
      });

      expect(phase()).toBe('running');
      expect(driver.result().brew.brew_time).toBe(4);
      expect(recorded().length).toBe(40);
      expect(told).toEqual(['START']);
    });

    const machines: readonly [string, () => MachineStub, string][] = [
      ['a Sanremo YOU', () => new SanremoStub(), 'starts its program as well'],
      [
        'a Meticulous',
        () => new MeticulousStub({ profiles: { a: 'Profile' }, chosen: 'a' }),
        'loads the chosen profile and starts it as well',
      ],
    ];
    for (const [name, make, today] of machines) {
      itKnownWrong(
        `leaves the start of ${name} to the app`,
        today,
        async () => {
          await open('lunar', { style: ESPRESSO, machine: make() });
          scale.pressButton('start');
          await driver.wait(1000);
          expect(driver.result().toMachine).toEqual([]);
        },
      );
    }

    itKnownWrong(
      'ends the waiting for the first weight',
      'the app goes on listening, so after the next reset a cup on the scale starts a brew nobody asked for',
      async () => {
        await open('lunar', {
          settings: { bluetooth_scale_listening_threshold_active: true },
        });
        await driver.press('waitForScale');
        scale.pressButton('start');
        await driver.wait(1000);
        await driver.press('finish');
        await driver.press('reset');

        scale.put({ vessel: 250 });
        await driver.wait(1000);
        expect(phase()).toBe('before');
      },
    );
  });

  describe('that stops its timer', () => {
    it('ends the brew as "Done" does', async () => {
      await open('lunar');
      await driver.press('start');
      await pourFrom(0, 3);

      const told = await scale.commandsDuring(async () => {
        scale.pressButton('stop');
        await driver.wait(1000);
      });

      expect(phase()).toBe('done');
      expect(recorded().length).toBe(30);
      expect(told).toEqual(['STOP']);
    });

    /** What the end of a brew would bring, all switched on. */
    const NOTICED: Partial<ISettings> = {
      haptic_feedback_active: true,
      haptic_feedback_brew_stopped: true,
      brew_save_automatic_active: true,
    };

    it('does nothing before the brew', async () => {
      const machine = new SanremoStub();
      await open('lunar', { style: ESPRESSO, machine, settings: NOTICED });

      const told = await scale.commandsDuring(async () => {
        scale.pressButton('stop');
        await driver.wait(1000);
      });

      const { toMachine, messages, vibrations } = driver.result();
      expect(phase()).toBe('before');
      expect({ told, toMachine, vibrations }).toEqual({
        told: [],
        toMachine: [],
        vibrations: 0,
      });
      expect(messages).not.toContain('SAVING_BREW_COUNTDOWN');
    });

    it('does nothing more after "Done"', async () => {
      const machine = new SanremoStub();
      await open('lunar', { style: ESPRESSO, machine, settings: NOTICED });
      await driver.press('start');
      await driver.wait(3000);
      await driver.press('finish');
      await driver.answerSaveCountdown('cancel');
      const { messages, toMachine, vibrations } = driver.result();
      expect(toMachine.map(([, command]) => command)).toEqual([
        START_P1,
        STOP_P1,
      ]);
      expect(vibrations).toBe(1);

      const told = await scale.commandsDuring(async () => {
        scale.pressButton('stop');
        await driver.wait(1000);
      });

      expect(told).toEqual([]);
      expect(driver.result()).toEqual(
        jasmine.objectContaining({ messages, toMachine, vibrations }),
      );
      expect(phase()).toBe('done');
    });
  });

  for (const kind of ['decent', 'espressi'] as const) {
    it(`that is the only one starts, pauses and resumes in turn (${kind})`, async () => {
      await open(kind);
      scale.pressButton('timer');
      await pourFrom(0, 2);
      expect(phase()).toBe('running');

      const pausing = await scale.commandsDuring(async () => {
        scale.pressButton('timer');
        await driver.wait(1000);
      });
      expect([phase(), recorded().length]).toEqual(['done', 20]);
      expect(pausing).toEqual(['STOP', 'STOP']);

      const resuming = await scale.commandsDuring(async () => {
        scale.pressButton('timer');
        await pourFrom(2, 4);
      });
      expect([phase(), recorded().length]).toEqual(['running', 40]);
      expect(driver.result().brew.brew_time).toBe(4);
      expect(resuming).toEqual([]);
    });
  }

  describe('that sets its timer back', () => {
    beforeEach(async () => {
      await open('lunar');
      await driver.press('start');
      await pourFrom(0, 3);
    });

    const pressReset = () =>
      scale.commandsDuring(async () => {
        scale.pressButton('reset');
        await driver.wait(1000);
      });
    const lastQuestion = () => driver.result().messages.at(-1);
    const QUESTION = 'SCALE_RESET_TRIGGERED_DESCRIPTION';

    it('asks in the middle of a brew, which begins anew with a yes', async () => {
      const told = await pressReset();

      const { brew, flow } = driver.result();
      expect(lastQuestion()).toBe(QUESTION);
      expect(phase()).toBe('before');
      expect([brew.brew_time, flow.weight.length]).toEqual([0, 0]);
      expect(told).toEqual(['TARE', 'STOP', 'RESET']);
    });

    it('asks in the middle of a brew, which goes on with a no', async () => {
      driver.refuseNextQuestion();
      const told = await pressReset();
      await pourFrom(4, 6);

      expect(lastQuestion()).toBe(QUESTION);
      expect(phase()).toBe('running');
      expect(driver.result().brew.brew_time).toBe(6);
      expect(recorded().length).toBe(60);
      expect(told).toEqual([]);
    });

    it('asks after a brew, which is gone with a yes', async () => {
      await driver.press('finish');
      await driver.wait(200);
      const told = await pressReset();

      const { brew, flow } = driver.result();
      expect(lastQuestion()).toBe(QUESTION);
      expect(phase()).toBe('before');
      expect([brew.brew_time, flow.weight.length]).toEqual([0, 0]);
      expect(told).toEqual(['TARE', 'STOP', 'RESET']);
    });

    it('asks after a brew, which stays as it was with a no', async () => {
      await driver.press('finish');
      await driver.wait(200);
      const { brew, flow } = driver.result();
      driver.refuseNextQuestion();
      const told = await pressReset();

      expect(lastQuestion()).toBe(QUESTION);
      expect(phase()).toBe('done');
      expect(driver.result()).toEqual(jasmine.objectContaining({ brew, flow }));
      expect(told).toEqual([]);
    });
  });
});
