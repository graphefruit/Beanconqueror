import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { ISettings } from '../../interfaces/settings/iSettings';
import { BleScale, ScaleButton, SCALES } from './ble-scales';
import { STEADY_POUR } from './brew-in-numbers';
import {
  BrewSessionDriver,
  BrewSetup,
  TAKES_OVER_LAST,
} from './brew-session-driver';
import {
  aMeticulous,
  MachineStub,
  SanremoStub,
  START_P1,
  STOP_P1,
} from './machine-stubs';
import { Move2Stub } from './move2-stub';
import { useBrewWithDevices } from './use-brew-with-devices';
import { XeniaStub } from './xenia-stub';

const { ESPRESSO } = PREPARATION_STYLE_TYPE;

/** What the buttons of a scale do to the brew that is open; the scale sends its own bytes. */
describe('A button of the scale', () => {
  let driver: BrewSessionDriver;
  const { openWith, openWithCup, phase, commands, weights } =
    useBrewWithDevices((own) => (driver = own));

  let scale: BleScale;

  const open = (kind: keyof typeof SCALES, setup: Partial<BrewSetup> = {}) => {
    scale = new BleScale(SCALES[kind]);
    return openWith({ scale }, setup);
  };
  /** The app waits for the first weight to start the brew. */
  const waitForScale = async () => {
    await open('lunar', {
      settings: { bluetooth_scale_listening_threshold_active: true },
    });
    await driver.press('waitForScale');
  };
  /** Pours while the clock runs from one second to the other. */
  const pourFrom = (from: number, to: number) =>
    driver.play(STEADY_POUR, { from: from * 1000, to: to * 1000 });

  describe('that starts its timer', () => {
    const kinds: readonly [keyof typeof SCALES, ScaleButton][] = [
      ['lunar', 'start'],
      ['pyxis', 'start'],
      ['difluid', 'start'],
      ['difluidTi', 'start'],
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
        expect(weights().at(-1)).toBe(14.5);
        expect(told).toEqual([]);
      });
    }

    it('starts clock and recording also on the open protocol, where that is chosen for the scale (lunar)', async () => {
      await open('lunarOpen', {
        settings: { bluetooth_scale_acaia_connection_mode: 'V3' },
      });
      const told = await scale.commandsDuring(async () => {
        scale.pressButton('start');
        await pourFrom(0, 3);
      });

      expect(phase()).toBe('running');
      expect(driver.result().brew.brew_time).toBe(3);
      expect(weights().at(-1)).toBe(14.5);
      expect(told).toEqual([]);
    });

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
      expect(weights().length).toBe(40);
      expect(told).toEqual(['START']);
    });

    it('starts at once with what is on the scale, which is not tared for it', async () => {
      scale = new BleScale(SCALES.lunar);
      await openWithCup(scale);
      const told = await scale.commandsDuring(async () => {
        scale.pressButton('start');
        await driver.wait(1000);
      });

      expect(told).toEqual([]);
      expect(weights()).toEqual(Array<number>(10).fill(250));
      expect(driver.result().waits).toEqual([]);
    });

    it('starts nothing a second time while the app still tares for its own start', async () => {
      scale = new BleScale(SCALES.lunar, { tareTakes: 800 });
      await openWithCup(scale);
      const told = await scale.commandsDuring(async () => {
        await driver.tap('start');
        await driver.wait(300);
        scale.pressButton('start');
        await driver.wait(3000);
      });

      expect(told).toEqual(['TARE', 'START']);
      expect(new Set(weights())).toEqual(new Set([0]));
      expect(driver.result().brew.brew_time).toBe(2);
    });

    it('starts clock and recording beside a Sanremo YOU that is only recorded', async () => {
      const machine = new SanremoStub({ mode: SanremoYOUMode.LISTENING });
      await open('lunar', { style: ESPRESSO, machine });
      scale.pressButton('start');
      await driver.wait(1000);

      expect(phase()).toBe('running');
      expect(weights().length).toBe(10);
      expect(commands()).toEqual([]);
    });

    for (const [name, make, what] of [
      ['a Sanremo YOU', () => new SanremoStub(), 'program'],
      ['a Xenia', () => new XeniaStub(), 'script'],
      ['a Move 2', () => new Move2Stub(), 'shot'],
    ] as const) {
      it(`starts clock and recording beside ${name}, but not its ${what}`, async () => {
        await open('lunar', { style: ESPRESSO, machine: make() });
        const told = commands();
        scale.pressButton('start');
        await driver.wait(1000);
        expect([phase(), weights().length, commands()]).toEqual([
          'running',
          10,
          told,
        ]);
      });
    }

    it('ends the waiting for the first weight', async () => {
      await waitForScale();
      scale.pressButton('start');
      await driver.wait(1000);
      await driver.press('finish');
      await driver.press('reset');

      scale.put({ vessel: 250 });
      await driver.wait(1000);
      expect(phase()).toBe('before');
    });
  });

  for (const kind of ['lunar', 'pyxis'] as const) {
    it(`that tares it takes back what was weighed (${kind})`, async () => {
      await open(kind);
      await driver.press('start');
      await pourFrom(0, 3);
      await driver.press('finish');
      await driver.wait(200);
      expect(driver.result().brew.brew_quantity).toBe(14.5);

      const told = await scale.commandsDuring(async () => {
        scale.pressButton('tare');
        await driver.wait(500);
      });

      expect(driver.result().brew.brew_quantity).toBe(0);
      expect(told).toEqual([]);
    });
  }

  it('that tares it leaves the amount of a stored brew that is edited', async () => {
    await open('lunar', { mode: 'edit', style: ESPRESSO });
    scale.pressButton('tare');
    await driver.wait(500);
    expect(driver.result().brew.brew_beverage_quantity).toBe(36);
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
      expect(weights().length).toBe(30);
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
      expect(commands()).toEqual([START_P1, STOP_P1]);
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

  const pairs: readonly [
    kind: keyof typeof SCALES,
    start: ScaleButton,
    stop: ScaleButton,
    toldToStop: readonly string[],
  ][] = [
    ['lunar', 'start', 'stop', ['STOP']],
    ['pyxis', 'start', 'stop', ['STOP']],
    // One button for both, and every command comes twice.
    ['decent', 'timer', 'timer', ['STOP', 'STOP']],
    ['espressi', 'timer', 'timer', ['STOP', 'STOP']],
  ];
  for (const [kind, start, stop, toldToStop] of pairs) {
    it(`pauses the brew and resumes it where it stopped (${kind})`, async () => {
      await open(kind);
      scale.pressButton(start);
      await pourFrom(0, 2);
      expect(phase()).toBe('running');

      const stopping = await scale.commandsDuring(async () => {
        scale.pressButton(stop);
        await driver.wait(1000);
      });
      expect([phase(), weights().length]).toEqual(['done', 20]);
      expect(stopping).toEqual(toldToStop);

      const resuming = await scale.commandsDuring(async () => {
        scale.pressButton(start);
        await pourFrom(2, 4);
      });
      expect(phase()).toBe('running');
      expect(driver.result().brew.brew_time).toBe(4);
      expect([weights().length, weights().at(-1)]).toEqual([40, 19.5]);
      expect(resuming).toEqual([]);
    });
  }

  describe('beside a Meticulous, which weighs the coffee itself,', () => {
    const buttons: readonly ScaleButton[] = ['start', 'stop', 'reset', 'tare'];
    const pressAll = async () => {
      for (const button of buttons) {
        scale.pressButton(button);
        await driver.wait(500);
      }
    };

    for (const chosen of [true, false]) {
      it(`starts nothing (${chosen ? 'with' : 'without'} a chosen profile)`, async () => {
        const machine = aMeticulous({ chosen });
        await open('lunar', { style: ESPRESSO, machine });
        const { brew, messages } = driver.result();
        await pressAll();
        expect([phase(), commands()]).toEqual(['before', []]);
        expect(driver.result()).toEqual(
          jasmine.objectContaining({ brew, messages }),
        );
      });
    }

    it('changes nothing of a brew that runs or is over', async () => {
      await open('lunar', { style: ESPRESSO, machine: aMeticulous() });
      await driver.press('start');
      await driver.wait(14_000);
      const { messages } = driver.result();
      await pressAll();
      expect(phase()).toBe('running');
      await driver.wait(20_000);
      expect(phase()).toBe('done');
      const { brew } = driver.result();
      expect([brew.brew_time, brew.brew_beverage_quantity]).toEqual([30, 36]);

      await pressAll();
      expect(phase()).toBe('done');
      expect(driver.result().brew).toEqual(brew);
      expect(driver.result().messages.slice(messages.length)).toEqual([
        'PREPARATION_DEVICE.TYPE_METICULOUS.SHOT_ENDED',
      ]);
    });
  });

  it('that sets its timer back ends the waiting for the first weight with a yes', async () => {
    await waitForScale();
    scale.pressButton('reset');
    await driver.wait(1000);

    scale.put({ vessel: 250 });
    await driver.wait(1000);
    expect(driver.buttons().main).toBe('waitForScale');
    expect(phase()).toBe('before');
  });

  describe('that tares it', () => {
    const withLastAmount = (machine?: MachineStub) =>
      open('lunar', {
        style: ESPRESSO,
        machine,
        before: { brew_beverage_quantity: 38 },
        settings: TAKES_OVER_LAST,
      });
    const amount = () => driver.result().brew.brew_beverage_quantity;

    it('sets the amount of a brew back, which counts from the next weight on', async () => {
      await withLastAmount();
      await driver.press('start');
      await pourFrom(0, 3);
      expect(amount()).toBe(10);

      scale.pressButton('tare');
      await driver.wait(100);
      expect(amount()).toBe(0);
      await pourFrom(3, 6);
      expect(amount()).toBe(15);
    });

    it('sets it back in a shot of the barista mode as well', async () => {
      const machine = new SanremoStub({ stored: { stopAtWeightP1: 36 } });
      await open('lunar', { mode: 'barista', style: ESPRESSO, machine });
      machine.pressProgram(1);
      await pourFrom(0, 4);
      expect(amount()).toBeGreaterThan(5);

      scale.pressButton('tare');
      await driver.wait(100);
      expect(amount()).toBe(0);
    });

    it('leaves the amount of the last brew to one that waits for the machine', async () => {
      await withLastAmount(new SanremoStub({ mode: SanremoYOUMode.LISTENING }));
      await driver.press('waitForMachine');
      scale.put({ vessel: 150 });
      await driver.wait(1000);

      scale.pressButton('tare');
      await driver.wait(2000);
      expect([phase(), amount()]).toEqual(['waiting', 38]);

      await driver.press('stopWaiting');
      expect([phase(), amount()]).toEqual(['before', 38]);
    });
  });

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
      driver.answerQuestions('no');
      const told = await pressReset();
      await pourFrom(4, 6);

      expect(lastQuestion()).toBe(QUESTION);
      expect(phase()).toBe('running');
      expect(driver.result().brew.brew_time).toBe(6);
      expect(weights().length).toBe(60);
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
      driver.answerQuestions('no');
      const told = await pressReset();

      expect(lastQuestion()).toBe(QUESTION);
      expect(phase()).toBe('done');
      expect(driver.result()).toEqual(jasmine.objectContaining({ brew, flow }));
      expect(told).toEqual([]);
    });
  });
});
