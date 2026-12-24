import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { MeticulousDevice } from '../../classes/preparationDevice/meticulous/meticulousDevice';
import { SanremoShotData } from '../../classes/preparationDevice/sanremo/sanremoShotData';
import { SanremoYOUDevice } from '../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { FlowSeriesBuffer } from '../../components/brews/graph/flow-series-buffer';
import { UplotRenderer } from '../../components/brews/graph/uplot-renderer';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { BrewBarMain } from '../../interfaces/brew/brew-bar';
import { ISettings } from '../../interfaces/settings/iSettings';
import { clockText } from '../../stores/core/clock-text';
import { weighed } from './brew-in-numbers';
import {
  BrewSessionDriver,
  ENDS_WHEN_DRY,
  SHOWS_TDS,
  TAKES_OVER_LAST,
} from './brew-session-driver';
import {
  MachineStub,
  MeticulousStub,
  SanremoStub,
  SHOT_STARTED,
  START_P1,
} from './machine-stubs';
import { MOVE2, MOVE2_STARTED, Move2Stub } from './move2-stub';
import { RecordedPressure, RecordedScale, SET_BACK } from './recorded-devices';
import { importedMachineStub, importShot } from './silent-machine-stubs';
import { useBrewSession } from './use-brew-session';
import { chooseStartScript, runScript, XeniaStub } from './xenia-stub';

const {
  LISTENING,
  MANUAL_CONTROLLING,
  PROFILE_P1_CONTROLLING,
  SLOT_CONTROLLING,
} = SanremoYOUMode;

/** "Start timer automatically?" is on, so the first weight may start a brew. */
const STARTS_BY_WEIGHT: Partial<ISettings> = {
  bluetooth_scale_listening_threshold_active: true,
};

/** The start of a brew is felt, and spoken with its time. */
const FELT_AND_SPOKEN: Partial<ISettings> = {
  haptic_feedback_active: true,
  haptic_feedback_brew_started: true,
  text_to_speech_active: true,
  text_to_speech_brew_start_end: true,
  text_to_speech_weight: false,
  text_to_speech_brew_time: true,
  text_to_speech_brew_time_interval: 1,
};

/** What is spoken of a brew until it has run for these seconds. */
const spokenUpTo = (seconds: number) => [
  'TEXT_TO_SPEECH.BREW_STARTED',
  ...Array.from(
    { length: seconds },
    (_, second) => `TEXT_TO_SPEECH.TIME ${second + 1}`,
  ),
];

const sanremo = (mode: SanremoYOUMode) => new SanremoStub({ mode });
const meticulous = (chosen = '') =>
  new MeticulousStub({ profiles: { evening: 'Evening' }, chosen });

/** A place of a Sanremo YOU with YOUmod. */
const sanremoPlace = () => {
  const machine = sanremo(SLOT_CONTROLLING);
  Object.assign(machine.brewParams, { slot: 12 });
  return machine;
};

/**
 * Who starts a new espresso: a tap, the machine or a device beside it. The bar
 * offers what fits the machine and what is chosen at it.
 */
describe('Starting a brew', () => {
  let driver: BrewSessionDriver;
  const { expectUnseen, openEspresso, openPourOver, phase, commands } =
    useBrewSession((own) => (driver = own));

  /** Opens the form with nothing beside it, as a scale can start a brew too. */
  const open = (setup: Parameters<typeof openEspresso>[0]) =>
    openEspresso({ scale: undefined, settings: {}, ...setup });
  const main = () => driver.buttons().main;
  /** What a screen reader calls the main button: its key, as no texts are loaded. */
  const mainName = () =>
    document.querySelector('app-brew-bar .main').getAttribute('aria-label');

  const machines: readonly [
    name: string,
    machine: () => MachineStub | undefined,
    offered: BrewBarMain,
    told: readonly string[],
    /** It weighs the coffee itself, so the scale beside it is of no use. */
    weighs?: true,
  ][] = [
    ['no machine', () => undefined, 'waitForScale', []],
    [
      'P1 of a Sanremo YOU',
      () => sanremo(PROFILE_P1_CONTROLLING),
      'start',
      [START_P1],
    ],
    [
      'the manual program of a Sanremo YOU',
      () => sanremo(MANUAL_CONTROLLING),
      'start',
      ['GET /api/action/man/start'],
    ],
    [
      'a Sanremo YOU that is only recorded',
      () => sanremo(LISTENING),
      'waitForMachine',
      [],
    ],
    [
      'a profile of a Meticulous',
      () => meticulous('evening'),
      'start',
      ['load evening', 'start'],
      true,
    ],
    [
      'a Meticulous without a profile',
      () => meticulous(),
      'waitForMachine',
      [],
      true,
    ],
    [
      'the start script of a Xenia',
      () => new XeniaStub({ start: 3 }),
      'start',
      [runScript(3)],
    ],
    [
      'a Xenia without a start script',
      () => new XeniaStub({ start: 0 }),
      'waitForScale',
      [],
    ],
    [
      'a Move 2',
      () => new Move2Stub(),
      'start',
      [MOVE2.OVERWRITE_SHOT_TIME, ...MOVE2_STARTED],
    ],
  ];

  for (const [name, make, offered, told, weighs] of machines) {
    it(`offers "${offered}" for ${name}, where the weight could start it too`, async () => {
      await open({
        machine: make(),
        scale: new RecordedScale(),
        settings: STARTS_BY_WEIGHT,
      });
      expect(driver.buttons()).toEqual({
        phase: 'before',
        side: weighs ? [] : ['tare'],
        main: offered,
      });

      await driver.press(offered);

      expect(commands()).toEqual(told);
    });
  }

  it('offers "start" for a place of a Sanremo YOU', async () => {
    await open({
      machine: sanremoPlace(),
      scale: new RecordedScale(),
      settings: STARTS_BY_WEIGHT,
    });

    expect(main()).toBe('start');
    expect(mainName()).toBe('SANREMO_BREW.START_PLACE_SPOKEN');
  });

  for (const machine of ['GAGGIMATE', 'GAGGIUINO'] as const) {
    it(`waits for the scale beside the import from a ${machine}, and starts with the weight`, async () => {
      const scale = new RecordedScale();
      await open({
        machine: importedMachineStub(machine),
        scale,
        settings: STARTS_BY_WEIGHT,
      });
      expect(driver.buttons()).toEqual({
        phase: 'before',
        side: ['tare', 'waitForScale'],
        main: 'import',
      });

      await driver.press('waitForScale');
      scale.put({ brew: 0.5 });
      await driver.wait(1000);
      expect(phase()).toBe('running');
    });

    it(`starts the timer by hand beside the import from a ${machine} without a scale`, async () => {
      await open({
        machine: importedMachineStub(machine),
        settings: STARTS_BY_WEIGHT,
      });
      expect(driver.buttons().side).toEqual(['timer']);

      await driver.press('timer');
      expect(phase()).toBe('running');
    });
  }

  it('offers what fits the script chosen for a Xenia', async () => {
    await open({
      machine: new XeniaStub({ start: 0 }),
      scale: new RecordedScale(),
      settings: STARTS_BY_WEIGHT,
    });

    await chooseStartScript(driver, 1);
    expect(main()).toBe('start');
    await chooseStartScript(driver, 0);
    expect(main()).toBe('waitForScale');
  });

  describe('the wait for the first weight', () => {
    let scale: RecordedScale;

    beforeEach(() => (scale = new RecordedScale()));

    const waitForIt = async (setup: Parameters<typeof open>[0]) => {
      await open({ scale, settings: STARTS_BY_WEIGHT, ...setup });
      if (setup.unanswered) {
        // The app gives up to look for the machine.
        await driver.wait(15_000);
      }
      await driver.press('waitForScale');
      expect(phase()).toBe('waiting');
    };
    /** The app starts the machine by now: a cup must not. */
    const isOver = async () => {
      const told = commands();
      expect([phase(), main()]).toEqual(['before', 'start']);
      scale.put({ vessel: 150 });
      await driver.wait(1000);
      expect(phase()).toBe('before');
      expect(commands()).toEqual(told);
    };

    it('is over once a Xenia gets a script to start with, also when that is taken back', async () => {
      await waitForIt({ machine: new XeniaStub({ start: 0 }) });

      await chooseStartScript(driver, 1);
      await isOver();

      await chooseStartScript(driver, 0);
      expect([phase(), main()]).toEqual(['before', 'waitForScale']);
      scale.put({ vessel: 300 });
      await driver.wait(1000);
      expect(phase()).toBe('before');
    });

    it('is over once a Move 2 is connected again', async () => {
      const machine = new Move2Stub();
      machine.goAway();
      await waitForIt({ machine, unanswered: true });

      machine.comeBack();
      [...document.querySelectorAll('ion-item')]
        .find(({ textContent }) =>
          textContent.includes('PREPARATION_MACHINE_RECONNECT'),
        )
        .click();
      await driver.wait(2000);
      await isOver();
    });

    it('is over once another method is chosen, whose machine the app starts', async () => {
      await waitForIt({
        otherMethod: { machine: sanremo(PROFILE_P1_CONTROLLING) },
      });

      await driver.changeMethod();
      await isOver();
    });

    it('starts nothing with a weight that comes before the bar has followed', async () => {
      await waitForIt({ machine: new XeniaStub({ start: 0 }) });
      scale.put({ vessel: 150 });

      const chosen = chooseStartScript(driver, 1);
      scale.report();
      await chosen;

      expect([phase(), main()]).toEqual(['before', 'start']);
      expect(commands()).toEqual([]);
    });
  });

  it('names no program of a Sanremo YOU that is out of reach', async () => {
    spyOn(SanremoYOUDevice.prototype, 'deviceConnected').and.rejectWith('away');
    await open({ machine: sanremo(PROFILE_P1_CONTROLLING) });

    expect(main()).toBe('start');
    expect(mainName()).toBe('A11Y.START_TIMER');
  });

  for (const [name, make, { prototype }] of [
    [
      'Sanremo YOU',
      () => sanremo(PROFILE_P1_CONTROLLING),
      SanremoYOUDevice as { prototype: SanremoYOUDevice | MeticulousDevice },
    ],
    ['Meticulous', () => meticulous('evening'), MeticulousDevice],
  ] as const) {
    describe(`a ${name} that connects late`, () => {
      let connected: () => void;
      let reads: jasmine.Spy;

      /** Taps "Start"; the machine answers when the test says so. */
      beforeEach(async () => {
        await open({ machine: make() });
        spyOn(prototype, 'connectToSocket').and.returnValue(
          new Promise((resolve) => (connected = () => resolve(true))),
        );
        reads = spyOn(prototype, 'getActualShotData').and.callThrough();
        await driver.press('start');
      });

      it('is not read for a brew that was left meanwhile', async () => {
        await driver.leave();
        reads.calls.reset();
        const waits = driver.result().waits.length;

        connected();
        await driver.wait(1000);

        expect(reads).not.toHaveBeenCalled();
        expect(driver.result().waits.length).toBe(waits);
      });

      it('is read once for a brew that was started again meanwhile', async () => {
        await driver.press('finish');
        await driver.press('reset');
        await driver.press('start');
        reads.calls.reset();

        connected();
        await driver.wait(1000);

        // Ten times a second, not twice as often.
        expect(reads.calls.count()).toBeLessThan(15);
      });
    });
  }

  it('takes a bloom time back that was taken before a Sanremo YOU reported its shot', async () => {
    await open({
      machine: sanremo(PROFILE_P1_CONTROLLING),
      settings: { brew_milliseconds: true },
    });
    const reads = spyOn(
      SanremoYOUDevice.prototype,
      'getActualShotData',
    ).and.returnValue(new SanremoShotData());
    await driver.press('start');
    await driver.wait(3050);
    await driver.press('bloom');
    expect(driver.result().brew.coffee_blooming_time).toBe(3);
    expect(await driver.shown('bloomTime')).toBe('0:03.050');

    reads.and.callThrough();
    await driver.wait(2000);

    const { brew, messages } = driver.result();
    expect(messages).toEqual([SHOT_STARTED]);
    expect(brew.coffee_blooming_time).toBe(0);
    expect(brew.coffee_blooming_time_milliseconds).toBe(0);
    expect(await driver.shown('bloomTime')).toBe('0:00.000');
  });

  for (const [ended, end] of [
    ['left', () => driver.leave()],
    ['stopped', () => driver.press('finish')],
  ] as const) {
    it(`neither starts nor reads a Meticulous for a brew that was ${ended} while it loaded its profile`, async () => {
      await open({ machine: meticulous('evening') });
      let loaded: () => void;
      spyOn(MeticulousDevice.prototype, 'loadProfileByID').and.returnValue(
        new Promise((resolve) => (loaded = () => resolve(undefined))),
      );
      await driver.press('start');

      await end();
      loaded();
      await driver.wait(1000);

      expect(commands()).toEqual([]);
      expect(driver.result().waits).toEqual([]);
    });
  }

  for (const [name, make, brew, seconds, { prototype }] of [
    [
      'Sanremo YOU',
      () => sanremo(LISTENING),
      (machine: SanremoStub) => machine.pressProgram(1),
      4,
      SanremoYOUDevice as { prototype: SanremoYOUDevice | MeticulousDevice },
    ],
    [
      'Meticulous',
      () => meticulous(),
      // Its shot begins a second after the button.
      (machine: MeticulousStub) => machine.brew(),
      3,
      MeticulousDevice,
    ],
  ] as const) {
    describe(`a shot started at a ${name}`, () => {
      let machine: MachineStub;
      /** Someone starts a shot at the machine. */
      const startThere = () => brew(machine as SanremoStub & MeticulousStub);

      beforeEach(() => (machine = make()));

      const waitForIt = async (
        setup: Parameters<typeof open>[0] = {},
      ): Promise<void> => {
        await open({ machine, ...setup });
        expect(mainName()).toBe('BREW_BAR.WAIT_FOR_MACHINE_SPOKEN');
        await driver.press('waitForMachine');
      };

      it('is waited for after a tap, which says what to do', async () => {
        await open({ machine });
        const { length } = driver.result().waits;
        await driver.press('waitForMachine');
        await driver.wait(5000);

        expect(driver.buttons()).toEqual({
          phase: 'waiting',
          side: ['timer'],
          main: 'stopWaiting',
        });
        expect(driver.result().messages).toEqual(['BREW_BAR.WAITING']);
        expect(driver.result().waits.length)
          .withContext('no message covers the bar')
          .toBe(length);
      });

      it('begins at 0 with the report of the machine', async () => {
        await waitForIt();
        await driver.wait(7000);

        startThere();
        await driver.wait(5000);

        expect(phase()).toBe('running');
        expect(driver.result().brew.brew_time).toBe(seconds);
      });

      it('is stored with the time of that report, not with that of the tap', async () => {
        await waitForIt();
        await driver.wait(60_000);
        const started = Date.now() / 1000;
        startThere();
        await driver.wait(5000);
        await driver.press('finish');
        await driver.press('save');

        const [{ brew: stored }] = driver.result().brews;
        expect(stored.brew_time).toBe(seconds);
        expect(stored.config.unix_timestamp).toBeGreaterThanOrEqual(started);
        expect(stored.config.unix_timestamp).toBeLessThan(started + 2);
      });

      it('is felt and said to begin with that report, not with the tap', async () => {
        await open({ machine, settings: FELT_AND_SPOKEN });
        await driver.press('waitForMachine');
        await driver.wait(3000);
        const waiting = driver.result();
        expect([waiting.vibrations, waiting.spoken]).toEqual([0, []]);

        startThere();
        await driver.wait(5000);

        const { vibrations, spoken } = driver.result();
        expect(vibrations).toBe(1);
        expect(spoken).toEqual(spokenUpTo(seconds));
      });

      it('is not waited for any more after "Stop waiting"', async () => {
        await waitForIt();
        await driver.wait(3000);

        await driver.press('stopWaiting');

        expect(main()).toBe('waitForMachine');
        expect(driver.result().said).toEqual(['BREW_BAR.WAITING_STOPPED']);
        startThere();
        await driver.wait(2000);
        expect(phase()).toBe('before');
        expect(driver.result().brew.brew_time).toBe(0);
      });

      it('leaves a concentration as it was entered, also when a time is entered and reset after "Stop waiting"', async () => {
        await open({ machine, settings: SHOWS_TDS });
        await driver.enter('tds', '9.5');
        await driver.press('waitForMachine');
        await driver.wait(3000);

        await driver.press('stopWaiting');
        expect(await driver.shown('tds')).toBe('9.5');

        await driver.enterTime('time', 28);
        await driver.press('reset');
        expect(await driver.shown('tds')).toBe('9.5');
      });

      it('can be timed by hand when the machine does not report it', async () => {
        await waitForIt();
        await driver.wait(5000);

        await driver.press('timer');
        await driver.wait(2000);

        expect(phase()).toBe('running');
        expect(driver.result().brew.brew_time).toBe(2);
        expect(driver.result().said).toEqual(['BREW_BAR.TIMER_STARTED']);
        expect(document.activeElement).toBe(
          document.querySelector('app-brew-bar .main'),
        );
      });

      it('is timed from the tap on when the machine cannot be reached', async () => {
        expectUnseen([jasmine.stringContaining('could not connect')]);
        await open({ machine, settings: FELT_AND_SPOKEN });
        spyOn(prototype, 'connectToSocket').and.resolveTo(false);
        await driver.press('waitForMachine');
        await driver.wait(2000);

        const { vibrations, spoken } = driver.result();
        expect(vibrations).toBe(1);
        expect(spoken).toEqual(spokenUpTo(2));
        expect(phase()).toBe('running');
        expect(driver.result().brew.brew_time).toBe(2);
        expect(driver.result().messages).toEqual([
          'BREW_BAR.WAITING',
          'PREPARATION_DEVICE.TYPE_SANREMO_YOU.WE_COULD_NOT_CONNECT',
        ]);
      });

      it('is neither ended nor dripping with the cup put on the scale before it', async () => {
        const scale = new RecordedScale();
        await waitForIt({ scale, settings: ENDS_WHEN_DRY });
        scale.put({ vessel: 150 });
        await driver.wait(9000);
        expect(phase()).toBe('waiting');
        expect(driver.result().brew.brew_time).toBe(9);

        // Longer than a brew runs on with a weight that stands still.
        startThere();
        await driver.wait(8000);
        expect(phase()).toBe('running');
        expect(driver.result().brew.coffee_first_drip_time).toBe(0);
        expect(driver.result().said).toEqual([]);
      });

      it('is not ended by a pressure before it', async () => {
        const pressure = new RecordedPressure();
        await waitForIt({
          pressure,
          settings: {
            pressure_threshold_stop_shot_active: true,
            pressure_threshold_stop_shot_bar: 0.5,
          },
        });
        pressure.put(2);
        await driver.wait(2000);
        pressure.put(0);
        await driver.wait(12_000);

        expect(phase()).toBe('waiting');
        expect(driver.result().brew.brew_time).toBe(14);
      });

      it('is not waited for once the form was left', async () => {
        await waitForIt();
        await driver.leave();

        startThere();
        await driver.wait(3000);

        expect(driver.running()).toEqual([]);
      });
    });
  }

  describe('a shot started at a Sanremo YOU beside a scale', () => {
    const waitBeside = async (scale: RecordedScale) => {
      await open({ machine: sanremo(LISTENING), scale });
      await driver.press('waitForMachine');
    };

    it('is not waited for when a button of the scale starts the timer', async () => {
      const scale = new RecordedScale();
      await open({ machine: sanremo(LISTENING), scale });

      scale.pressButton(SCALE_TIMER_COMMAND.START);
      await driver.wait(2000);

      expect(phase()).toBe('running');
      expect(driver.result().messages).toEqual([]);
    });

    it('leaves what was recorded to be saved when the scale stops the timer', async () => {
      const scale = new RecordedScale();
      await waitBeside(scale);
      scale.put({ brew: 5 });
      await driver.wait(3000);

      scale.pressButton(SCALE_TIMER_COMMAND.STOP);
      await driver.wait(100);

      expect(phase()).toBe('done');
      expect(main()).toBe('save');
      expect(driver.result().brew.brew_beverage_quantity).toBe(5);
    });

    it('leaves the amount as it was in the cup when that is lifted and the scale then stops the timer', async () => {
      const scale = new RecordedScale();
      await waitBeside(scale);
      scale.put({ brew: 5 });
      await driver.wait(3500);
      scale.put({ brew: 2 });
      await driver.wait(200);

      scale.pressButton(SCALE_TIMER_COMMAND.STOP);
      await driver.wait(100);

      expect(driver.result().brew.brew_beverage_quantity).toBe(5);
    });
  });

  for (const seconds of [0, 1]) {
    it(`weighs only the coffee of an awaited shot with the cup put on ${seconds} s after the tap`, async () => {
      const machine = sanremo(LISTENING);
      const scale = new RecordedScale();
      await open({ machine, scale, settings: ENDS_WHEN_DRY });
      await driver.press('waitForMachine');
      await driver.wait(seconds * 1000);
      scale.put({ vessel: 150 });
      await driver.wait(7000);

      machine.pressProgram(1);
      await driver.wait(8000);
      await driver.play(weighed(10, (second) => 2 * second));

      const { brew, flow, said } = driver.result();
      expect(phase()).toBe('running');
      expect(brew.coffee_first_drip_time).toBe(7);
      expect(said).toEqual(['LIVE.FIRST_DRIP']);
      expect(brew.brew_time).toBe(17);
      expect(flow.weight.at(-1).actual_weight).toBe(19.8);
      // The graph begins with the shot, not with the tap: ten readings a second.
      expect(flow.weight[0]).toEqual(
        jasmine.objectContaining({ brew_time: '0.0', actual_weight: 0 }),
      );
      expect(flow.weight.length).toBeLessThan(10 * (brew.brew_time + 1) + 2);
      expect(
        flow.waterFlow.filter(({ brew_time }) => brew_time === '0').length,
      ).toBeLessThan(12);
      const [drawn] = (
        UplotRenderer.prototype.attach as jasmine.Spy
      ).calls.mostRecent().args as [FlowSeriesBuffer];
      expect(drawn.length('weight')).toBe(flow.weight.length);
    });
  }

  it('takes the cup for no first drip while the scale still tares it as the awaited shot begins', async () => {
    const machine = sanremo(LISTENING);
    const scale = new RecordedScale('scale', { tareTakes: 400 });
    await open({ machine, scale });
    await driver.press('waitForMachine');
    scale.put({ vessel: 150 });
    await driver.wait(3000);

    machine.pressProgram(1);
    await driver.wait(6000);

    const { brew, flow, said } = driver.result();
    const weights = flow.weight.map(({ actual_weight }) => actual_weight);
    expect(weights.slice(0, 5)).withContext('not yet tared').toContain(150);
    expect(weights.at(-1)).toBe(0);
    expect(brew.coffee_first_drip_time).toBe(0);
    expect(said).toEqual([]);
  });

  it('leaves the cup on the scale to the user where the settings do not tare at the start', async () => {
    const machine = sanremo(LISTENING);
    const scale = new RecordedScale();
    await open({
      machine,
      scale,
      settings: { bluetooth_scale_tare_on_start_timer: false },
    });
    await driver.press('waitForMachine');
    scale.put({ vessel: 150 });
    await driver.wait(3000);

    machine.pressProgram(1);
    await driver.wait(2000);

    const { flow, toScale } = driver.result();
    expect(toScale).toEqual([...SET_BACK, 'START']);
    expect(flow.weight.at(-1).actual_weight).toBe(150);
  });

  describe('a time of this brew', () => {
    const time = () => driver.result().brew.brew_time;
    const enterFor = async (machine: MachineStub) => {
      await open({ machine });
      await driver.enterTime('time', 25);
    };
    /** Taps the main button, which says no more than that `seconds` have to be reset first. */
    const isLocked = async (seconds: number) => {
      const start = main();
      await driver.press(start);
      await driver.wait(5000);
      expect([phase(), time(), commands()]).toEqual(['before', seconds, []]);
      expect(driver.result().messages).toEqual([
        'BREW_CANT_START_BECAUSE_TIMER_NOT_RESETTED_GENERAL_DESCRIPTION',
      ]);
      await driver.press('reset');
      await driver.press(start);
      await driver.wait(4000);
      expect(time()).toBeLessThan(5);
    };

    for (const [name, make, then, told] of [
      [
        'P1 of a Sanremo YOU',
        () => sanremo(PROFILE_P1_CONTROLLING),
        'running',
        [START_P1],
      ],
      [
        'a Sanremo YOU that is only recorded',
        () => sanremo(LISTENING),
        'waiting',
        [],
      ],
      [
        'a profile of a Meticulous',
        () => meticulous('evening'),
        'running',
        ['load evening', 'start'],
      ],
    ] as const) {
      it(`that is entered has to be reset before ${name}, whose report begins it at 0`, async () => {
        await enterFor(make());
        await isLocked(25);
        expect(phase()).toBe(then);
        expect(commands()).toEqual([...told]);
      });
    }

    for (const [name, make] of [
      ['a Sanremo YOU', () => sanremo(LISTENING)],
      ['a Meticulous', () => meticulous()],
    ] as const) {
      it(`that is stored has to be reset before ${name} records the brew anew`, async () => {
        await driver.open({
          mode: 'edit',
          style: PREPARATION_STYLE_TYPE.ESPRESSO,
          machine: make(),
        });
        await isLocked(30);
        expect(phase()).toBe('waiting');
      });
    }

    for (const [name, make] of [
      ['the start script of a Xenia', () => new XeniaStub()],
      ['a Move 2', () => new Move2Stub()],
    ] as const) {
      it(`that is entered counts on beside ${name}, which tells nothing of its shot`, async () => {
        await enterFor(make());
        await driver.press('start');
        await driver.wait(3000);
        expect([phase(), time()]).toEqual(['running', 28]);
        expect(driver.result().messages).toEqual([]);
      });
    }
  });

  describe('the time of the last brew', () => {
    const TIMER_NOT_RESET =
      'BREW_CANT_START_BECAUSE_TIMER_NOT_RESETTED_DESCRIPTION';

    const takeOver = (setup: Parameters<typeof open>[0] = {}) =>
      open({
        before: {
          brew_time: 27,
          brew_beverage_quantity: 38,
          coffee_blooming_time: 8,
          coffee_first_drip_time: 6,
        },
        ...setup,
        settings: { ...TAKES_OVER_LAST, ...setup.settings },
      });
    /** The bloom time and the first drip of the brew, which their fields show. */
    const bloomAndDrip = async () => {
      const { coffee_blooming_time: bloom, coffee_first_drip_time: drip } =
        driver.result().brew;
      expect([await driver.shown('bloomTime'), await driver.shown('firstDrip')])
        .withContext('shown')
        .toEqual([clockText(bloom), clockText(drip)]);
      return [bloom, drip];
    };

    it('makes way for a start with a tap', async () => {
      await takeOver({ scale: new RecordedScale() });
      expect(driver.result().brew.brew_time).toBe(27);

      await driver.press('start');
      await driver.wait(3000);

      expect(driver.result().messages).toEqual([]);
      expect(phase()).toBe('running');
      expect(driver.result().brew.brew_time).toBe(3);
    });

    it('makes way for a start by pressure', async () => {
      const pressure = new RecordedPressure();
      await takeOver({
        pressure,
        settings: { pressure_threshold_active: true },
      });

      pressure.put(2);
      await driver.wait(3000);

      expect(driver.result().messages).toEqual([]);
      expect(phase()).toBe('running');
      expect(driver.result().brew.brew_time).toBeLessThan(4);
    });

    it('does not count on without a device, while the other values stay', async () => {
      await takeOver();

      await driver.press('start');
      await driver.wait(3000);

      const { brew } = driver.result();
      expect(brew.brew_time).toBe(3);
      expect(brew.brew_beverage_quantity).toBe(38);
      expect(await bloomAndDrip()).toEqual([8, 6]);
    });

    it('makes way as well once an imported shot was taken back', async () => {
      const scale = new RecordedScale();
      await takeOver({ machine: importedMachineStub('GAGGIMATE'), scale });
      await importShot(driver, { ms: 31_000, beverageQuantity: 36 });
      scale.pressButton(SCALE_TIMER_COMMAND.START);
      await driver.wait(200);
      expect(driver.result().messages).toEqual([TIMER_NOT_RESET]);
      expect(driver.result().brew.brew_time).toBe(31);
      document.querySelector<HTMLElement>('.import-undo').click();
      await driver.wait(200);
      expect(driver.result().brew.brew_time).toBe(27);

      await driver.press('timer');
      await driver.wait(3000);

      expect(driver.result().messages).toEqual([TIMER_NOT_RESET]);
      expect(phase()).toBe('running');
      expect(driver.result().brew.brew_time).toBe(3);
    });

    it('gives way to one that is entered, which has to be reset first', async () => {
      await takeOver({ scale: new RecordedScale() });
      await driver.enterTime('time', 25);

      await driver.press('start');

      expect(driver.result().messages).toEqual([TIMER_NOT_RESET]);
      expect(phase()).toBe('before');
      expect(driver.result().brew.brew_time).toBe(25);
    });

    it('counts on when it is entered and nothing measures the brew, as a pressure sensor does not for a filter one', async () => {
      await openPourOver({
        scale: undefined,
        pressure: new RecordedPressure(),
      });
      await driver.enterTime('time', 25);

      await driver.press('start');
      await driver.wait(3000);

      expect(driver.result().messages).toEqual([]);
      expect(driver.result().brew.brew_time).toBe(28);
    });

    for (const [name, make, drip] of [
      ['P1 of a Sanremo YOU', () => sanremo(PROFILE_P1_CONTROLLING), 6],
      // It weighs, so the first drip of its shot is found.
      ['a profile of a Meticulous', () => meticulous('evening'), 0],
    ] as const) {
      it(`goes with the report of ${name}, while the other values stay`, async () => {
        await takeOver({ machine: make() });

        await driver.press('start');
        await driver.wait(4000);

        expect(driver.result().brew.brew_time).toBeLessThan(5);
        expect(await bloomAndDrip()).toEqual([8, drip]);
      });
    }

    it('goes with the report, and the first drip too where a scale connected meanwhile', async () => {
      const reads = spyOn(
        SanremoYOUDevice.prototype,
        'getActualShotData',
      ).and.returnValue(new SanremoShotData());
      await takeOver({ machine: sanremo(PROFILE_P1_CONTROLLING) });
      await driver.press('start');
      await driver.connectScale(new RecordedScale());
      await driver.wait(500);
      expect(await bloomAndDrip()).toEqual([8, 6]);

      reads.and.callThrough();
      await driver.wait(2000);

      expect(await bloomAndDrip()).toEqual([8, 0]);
    });

    it('goes with the report of an awaited shot, whose first drip is found anew', async () => {
      const machine = sanremo(LISTENING);
      const scale = new RecordedScale();
      await takeOver({ machine, scale });
      await driver.press('waitForMachine');
      await driver.wait(2000);
      expect(await bloomAndDrip()).toEqual([8, 6]);

      machine.pressProgram(1);
      await driver.wait(4500);
      expect(driver.result().brew.brew_time).toBe(4);
      expect(await bloomAndDrip()).toEqual([8, 0]);

      scale.put({ brew: 2 });
      await driver.wait(1000);
      expect(await bloomAndDrip()).toEqual([8, 4]);
    });

    it('goes with the wait for the scale, while the other values stay until they are measured', async () => {
      const scale = new RecordedScale();
      await takeOver({ scale, settings: STARTS_BY_WEIGHT });

      await driver.press('waitForScale');
      expect(driver.result().brew.brew_time).toBe(0);
      expect(await bloomAndDrip()).toEqual([8, 6]);

      scale.put({ brew: 0.5 });
      await driver.wait(2000);
      expect(phase()).toBe('running');
      expect(await bloomAndDrip()).toEqual([8, 1]);
    });

    it('goes with the wait for the machine, while the other values are there again after it', async () => {
      const machine = sanremo(LISTENING);
      const scale = new RecordedScale();
      await takeOver({ machine, scale });

      await driver.press('waitForMachine');
      scale.put({ vessel: 150 });
      await driver.wait(3000);
      await driver.press('stopWaiting');

      expect(phase()).toBe('before');
      expect(driver.result().brew.brew_time).toBe(0);
      expect(driver.result().brew.brew_beverage_quantity).toBe(38);
      expect(await bloomAndDrip()).toEqual([8, 6]);
    });
  });
});
