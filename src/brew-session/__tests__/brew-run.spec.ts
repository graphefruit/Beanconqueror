import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { FakeThermometer } from '../../stores/devices/__tests__/fake-devices';
import { advance, useFakeClock } from '../../test-utils/fake-clock';
import { BARISTA_SERIES, STORED_BREW, type BrewMode } from '../brew-modes';
import type { BrewEvent, BrewReading } from '../brew-session';
import { modeOfFormerForm, type FormerForm } from '../former-form';
import type { MachineListener } from '../machines/brew-machine';
import { SanremoBrewMachine } from '../machines/sanremo';
import { DELAY } from './linked-scale';
import { RecordedPressure, RecordedScale, SET_BACK } from './recorded-devices';
import { SessionByHand } from './session-by-hand';

const { GAGGIMATE, SANREMO_YOU, XENIA } = PreparationDeviceType;
/** After that long without a word a device counts as silent. */
const SILENT_MS = 5000;
/** All that a scale can be told as a brew opens. */
const SETS_SCALE_BACK = {
  bluetooth_command_delay: DELAY,
  bluetooth_scale_tare_on_brew: true,
  bluetooth_scale_stop_timer_on_brew: true,
  bluetooth_scale_reset_timer_on_brew: true,
};

/**
 * A session as it opens, is left and ends, and what it is told in between. What a brew does
 * from its start to its stop is in the specs of whole brews.
 */
describe('A brew session', () => {
  let hand: SessionByHand;
  let scale: RecordedScale;
  let sensor: RecordedPressure;
  let thermometer: FakeThermometer;
  /** The machine reports with it, once the brew listens. */
  let machine: MachineListener | undefined;
  let readings: BrewReading[];

  useFakeClock();

  beforeEach(() => {
    machine = undefined;
    const part = SanremoBrewMachine.prototype;
    spyOn(part, 'listen').and.callFake((listener) => {
      machine = listener;
      return () => (machine = undefined);
    });
    open();
  });

  afterEach(() => hand.run.dispose());

  /** A brew with a scale, a pressure sensor and a thermometer. */
  function open(options: ConstructorParameters<typeof SessionByHand>[0] = {}) {
    hand?.run.dispose();
    hand = new SessionByHand({ settings: SETS_SCALE_BACK, ...options });
    scale = new RecordedScale();
    sensor = new RecordedPressure();
    thermometer = new FakeThermometer();
    hand.connect(scale);
    hand.devices.setPressureDevice(sensor);
    hand.devices.setTemperatureDevice(thermometer);
    readings = [];
    hand.run.readings.changes$.subscribe((reading) => readings.push(reading));
  }

  /** What only the old form does so far, as far as a case needs it. */
  const followedBy = (form: Partial<FormerForm>) =>
    hand.run.follow(form as FormerForm);

  /** It is recorded from now on. */
  function begin(): void {
    const { parts } = hand.run;
    hand.run.progress.begins('button');
    parts.readingPath.hold();
    parts.readingPath.recordScale();
    parts.sensorLinks.start('button');
    hand.run.clock.start();
  }

  describe('as it opens', () => {
    it('sets the scale back and shows its weight, then the sensors begin', async () => {
      scale.put({ vessel: 12 });

      const opened = hand.run.open();
      expect(scale.commands).toEqual(['TARE']);
      expect(sensor.commands).toEqual([]);

      await advance(SET_BACK.length * DELAY);
      expect(await opened).toBeTrue();
      expect(scale.commands).toEqual(SET_BACK);
      expect(sensor.commands).toEqual(['ZERO', 'ENABLE']);

      scale.put({ brew: 3 });
      scale.report();
      expect(hand.run.readings.latest().onScale).toBe(3);
      expect(readings.at(-1).weight).toBe(3);
    });

    it('tells the devices of a stored brew nothing, but shows what they measure', async () => {
      open({ mode: STORED_BREW });

      expect(await hand.run.open()).toBeTrue();
      scale.put({ vessel: 12 });
      scale.report();

      expect(scale.commands).toEqual([]);
      expect(sensor.commands).toEqual([]);
      expect(readings.at(-1).weight).toBe(12);
    });

    it('goes no further where it was left while the scale is still set back', async () => {
      const opened = hand.run.open();
      hand.run.dispose();
      await advance(SET_BACK.length * DELAY);

      expect(await opened).toBeFalse();
      expect(scale.commands).toEqual(['TARE']);
      expect(sensor.commands).toEqual([]);
    });

    it('begins with its sensors where no scale is there', async () => {
      hand.connect(null);

      expect(await hand.run.open()).toBeTrue();

      expect(sensor.commands).toEqual(['ZERO', 'ENABLE']);
    });
  });

  describe('before its start', () => {
    /** A Sanremo YOU whose connection is open: what its driver holds. */
    let holds: { pumpPress: number; tempBoilerCoffe: number } | undefined;

    beforeEach(() => (holds = { pumpPress: 0.3, tempBoilerCoffe: 93.4 }));

    const connectMachine = () =>
      hand.connectMachine({
        type: SANREMO_YOU,
        connected: true,
        driver: {
          hasStatus: () => holds !== undefined,
          getActualShotData: () => holds,
        },
      });

    const sensorsSend = (bar: number, degrees: number) => {
      sensor.put(bar);
      sensor.report();
      thermometer.temperatureChange.emit({
        actual: degrees,
        old: degrees,
        date: new Date(),
      });
    };

    const temperature = () => hand.run.readings.latest().temperature;
    const beginAtScale = () => {
      hand.run.progress.begins('scaleButton');
      hand.run.parts.machineLink.prepareStart('scaleButton');
      hand.run.parts.machineLink.begin();
    };

    it('tells what its sensors measure, and records nothing of it', async () => {
      await Promise.all([hand.run.open(), advance(SET_BACK.length * DELAY)]);

      sensorsSend(0.4, 21.5);

      const { pressure, temperature } = readings.at(-1);
      expect([pressure, temperature]).toEqual([0.4, 21.5]);
      expect(hand.run.hasData()).toBeFalse();
      expect(hand.run.measured().temperature).toBeUndefined();
    });

    it('tells once a second what its machine measures, until that tells it by itself', async () => {
      connectMachine();
      void hand.run.open();
      await advance();
      expect(hand.run.readings.latest()).toEqual(
        jasmine.objectContaining({ pressure: 0.3, temperature: 93.4 }),
      );

      holds = { pumpPress: 0.2, tempBoilerCoffe: 93.5 };
      await advance(1000);
      expect(temperature()).toBe(93.5);

      hand.run.progress.waits('scale');
      holds = { pumpPress: 0.1, tempBoilerCoffe: 93.6 };
      await advance(1000);
      expect(temperature()).toBe(93.6);

      // The brew runs, but no shot shows.
      beginAtScale();
      holds = { pumpPress: 0.1, tempBoilerCoffe: 94 };
      await advance(2000);
      expect(temperature()).toBe(94);
      expect(hand.run.hasData()).toBeFalse();

      machine.frame({ pressure: 9, temperature: 92 });
      await advance(2000);
      expect(temperature()).toBe(92);
      hand.run.progress.stops();
      hand.run.parts.machineLink.leave();
      await advance(2000);
      expect(temperature()).toBe(92);
    });

    it('says of a machine that it is away once it shows nothing any more, but not of the next one', async () => {
      connectMachine();
      void hand.run.open();
      await advance();
      expect(hand.run.sources().pressure).toBe('machine');

      const before = holds;
      holds = undefined;
      await advance(1000);
      expect(temperature()).toBeUndefined();
      expect(hand.run.sources().away).toEqual(['machine']);
      expect(hand.run.sources().pressure).toBe('pressureSensor');

      hand.moments$.next({ kind: 'goes' });
      connectMachine();
      expect(hand.run.sources().away).toEqual([]);
      await advance(1000);
      expect(hand.run.sources().away).toEqual([]);

      holds = before;
      await advance(1000);
      expect(temperature()).toBe(93.4);
    });

    it('tells nothing more of a machine that has gone', async () => {
      connectMachine();
      void hand.run.open();
      await advance();

      hand.connectMachine(undefined);
      await advance(1000);

      const { pressure } = hand.run.readings.latest();
      expect([pressure, temperature()]).toEqual([undefined, undefined]);
    });

    it('tells it again of a machine that was lost between two shots', async () => {
      open({ mode: BARISTA_SERIES });
      connectMachine();
      hand.moments$.next({ kind: 'ready' });
      void hand.run.open();
      await advance(1000);

      const held = holds;
      holds = undefined;
      machine.lost();
      await advance(1000);
      expect(hand.run.readings.latest().temperature).toBeUndefined();
      expect(hand.run.sources().away).toEqual(['machine']);

      holds = held;
      await advance(1000);
      expect(hand.run.readings.latest().temperature).toBe(93.4);
      expect(hand.run.sources().away).toEqual([]);
    });

    it('leaves the devices of a stored brew alone until that is recorded anew', async () => {
      open({ mode: STORED_BREW });
      connectMachine();
      void hand.run.open();
      await advance(1000);
      expect(readings).toEqual([]);

      hand.run.progress.resets();
      await advance(1000);
      expect(readings.at(-1).temperature).toBe(93.4);
    });

    it('tells the old form nothing of all that', async () => {
      open({ mode: modeOfFormerForm({ barista: false, edits: false }) });
      await Promise.all([hand.run.open(), advance(SET_BACK.length * DELAY)]);
      sensorsSend(0.4, 21.5);
      connectMachine();
      await advance(1000);

      expect(readings).toEqual([]);
    });
  });

  describe('whose machine answers no more', () => {
    let ended: string[];

    const goesAway = (mode?: BrewMode) => {
      open({ mode });
      hand.connect(null);
      ended = [];
      hand.connectMachine({
        type: SANREMO_YOU,
        connected: true,
        driver: {
          hasStatus: () => true,
          getShotReference: () => ({ kind: 'unknown' }),
          getActualShotData: () => ({ statusPhase: 0 }),
        },
      });
      hand.run.events$.subscribe((event) => {
        if (event.kind === 'stopped') {
          ended.push(event.shot.stoppedBy);
        }
      });
      hand.run.parts.brewSources.hold();
      begin();
      hand.run.parts.machineLink.prepareStart('button');
      hand.run.parts.machineLink.begin();
      machine.shotStarted({}, 'a shot');
      machine.frame({ pressure: 9 });
      machine.lost();
    };

    it('says that it is away, until it answers', () => {
      goesAway();
      expect(hand.run.sources().away).toEqual(['machine']);
      expect(hand.run.sources().machineMissing).toBeFalse();

      machine.frame({ pressure: 8 });
      expect(hand.run.sources().away).toEqual([]);
    });

    it('is over once it answers that its shot is, and has it for one that is there', () => {
      goesAway();
      machine.shotEnded();
      expect(ended).toEqual(['machineEnded']);
      expect(hand.run.sources().away).toEqual([]);
    });

    it('says nothing of it to the old form', () => {
      goesAway(modeOfFormerForm({ barista: false, edits: false }));
      expect(hand.run.sources().away).toEqual([]);
    });
  });

  it('stops the timer of the scale as it is left, but not beside a stored brew that is as it was', () => {
    const leaves = (mode?: BrewMode, isTouched = false) => {
      open({ mode });
      if (isTouched) {
        hand.run.progress.resets();
      }
      hand.run.leave();
      return scale.commands;
    };

    expect(leaves()).toEqual([SCALE_TIMER_COMMAND.STOP]);
    expect(leaves(STORED_BREW)).toEqual([]);
    expect(leaves(STORED_BREW, true)).toEqual([SCALE_TIMER_COMMAND.STOP]);
  });

  describe('is busy', () => {
    it('while the machine of its method is looked for, but not once it runs', () => {
      expect(hand.run.busy()).toBeNull();

      hand.connectMachine({ type: XENIA });
      expect(hand.run.busy()).toEqual({ why: 'machine' });

      hand.run.progress.begins('scaleButton');
      expect(hand.run.busy()).toBeNull();

      hand.run.progress.resets();
      hand.connectMachine({ type: XENIA, connected: false });
      expect(hand.run.busy()).toBeNull();
    });

    it('not while one is looked for whose shots are only imported', () => {
      hand.connectMachine({ type: GAGGIMATE });
      expect(hand.run.busy()).toBeNull();
    });

    it('while its machine gets ready for the shot, with what to say', () => {
      const said: (string | undefined)[] = [];
      open({
        mode: BARISTA_SERIES,
        coversUntilShot: (key) => said.push(key),
      });
      hand.connectMachine({ type: SANREMO_YOU, connected: true, driver: {} });
      hand.moments$.next({ kind: 'ready' });

      machine.awaitsShot('soon');
      expect(hand.run.busy()).toEqual({ why: 'machine', key: 'soon' });

      hand.moments$.next({ kind: 'goes' });
      expect(hand.run.busy()).toBeNull();
      expect(said).toEqual(['soon', undefined]);
    });

    it('and covers the app no longer than the brew is there', () => {
      const covers: (string | undefined)[] = [];
      open({
        mode: BARISTA_SERIES,
        coversUntilShot: (key) => covers.push(key),
      });
      hand.connectMachine({ type: SANREMO_YOU, connected: true, driver: {} });
      hand.moments$.next({ kind: 'ready' });
      machine.awaitsShot('soon');
      hand.run.dispose();
      expect(covers).toEqual(['soon', undefined]);
    });
  });

  it('names each device that is there and says nothing', async () => {
    hand.set({ pressure_threshold_active: true });
    void hand.run.open();
    await advance(SET_BACK.length * DELAY);
    expect(hand.run.silent()).toEqual({});

    await advance(SILENT_MS);
    expect(hand.run.silent()).toEqual({
      scale: 'DEVICE_SILENCE_HINT.SCALE',
      pressure: 'DEVICE_SILENCE_HINT.PRESSURE',
    });

    scale.report();
    expect(Object.keys(hand.run.silent())).toEqual(['pressure']);
  });

  it('ends when a machine is found that cannot be read in a brew that runs', () => {
    begin();

    hand.moments$.next({ kind: 'comes', type: SANREMO_YOU });
    expect(hand.run.state().phase).toBe('running');

    hand.moments$.next({ kind: 'comes', type: XENIA });
    expect(hand.run.state()).toEqual({
      phase: 'done',
      shot: jasmine.objectContaining({ stoppedBy: 'machineCame' }),
    });
  });

  it('leaves a form alone that is gone, also where another one follows it by then', () => {
    const [first, second]: string[][] = [[], []];
    const heardBy = (told: string[]) =>
      followedBy({ deviceFollowed: ({ device }) => void told.push(device) });
    const pressureGoes = () =>
      hand.deviceChanges$.next({ device: 'pressure', came: false });
    const letGoOfFirst = heardBy(first);
    letGoOfFirst();
    pressureGoes();
    expect(first).toEqual([]);

    const letGoOfSecond = heardBy(second);
    letGoOfFirst();
    pressureGoes();
    expect(second).toEqual(['pressure']);

    letGoOfSecond();
    pressureGoes();
    expect([first, second]).toEqual([[], ['pressure']]);
  });

  it('hands what its machine has to say to the app once nobody shows the brew any more', () => {
    const told: BrewEvent[] = [];
    hand.run.events$.subscribe((event) => told.push(event));
    hand.connectMachine({ type: SANREMO_YOU, connected: true, driver: {} });
    hand.run.parts.machineLink.begin();
    const heard = machine;

    heard.notice('it is said here');
    const notice = { kind: 'notice', key: 'it is said here', tone: 'toast' };
    expect(told).toEqual([notice as BrewEvent]);

    hand.run.dispose();
    // As the answer to its stop, which can be late.
    heard.notice('it brews on');
    expect(told.length).toBe(1);
    expect(hand.happened.at(-1)).toBe('toast it brews on');
  });

  it('listens to the machine of a series between its shots, until that goes', () => {
    open({ mode: BARISTA_SERIES });
    hand.connectMachine({ type: SANREMO_YOU, connected: true, driver: {} });
    expect(machine).toBeUndefined();

    hand.moments$.next({ kind: 'ready' });
    expect(machine).toBeDefined();

    hand.moments$.next({ kind: 'goes' });
    expect(machine).toBeUndefined();
  });

  it('hears a tick of its clock before all others, who find the second told by then', async () => {
    open({ settings: { brew_milliseconds: false } });
    const heard: string[] = [];
    hand.run.clock.ticks$.subscribe(() => heard.push('tick'));
    hand.run.readings.changes$.subscribe(({ seconds }) =>
      heard.push(`second ${seconds}`),
    );
    begin();
    heard.length = 0;

    await advance(2000);

    expect(heard).toEqual(['second 1', 'tick', 'second 2', 'tick']);
  });

  it('tells what a weight has set off once a view has seen that weight', async () => {
    const { progress, events$, readings: weighed } = hand.run;
    const heard: string[] = [];
    weighed.changes$.subscribe(({ counted }) => heard.push(`${counted} g`));
    events$.subscribe(({ kind }) => heard.push(kind));
    spyOn(hand.run.parts.machineLink, 'firstDrip').and.callFake(() =>
      progress.stops(),
    );
    begin();
    // In the first second there is no drip yet.
    await advance(1000);
    heard.length = 0;

    scale.put({ brew: 2 });
    scale.report();

    expect(heard).toEqual(['2 g', 'stopped', 'marked']);
  });

  it('hands out where it stands without a change of what a view sees beside that', () => {
    const { measuredValues } = hand.run.parts;
    begin();
    // A view gets one of these in a second.
    measuredValues.take({ beverage: 10 });
    measuredValues.take({ beverage: 10.4 });

    hand.run.progress.stops();

    expect(hand.run.measured()).toEqual({ beverage: 10 });
    expect(hand.run.state()).toEqual({
      phase: 'done',
      shot: jasmine.objectContaining({
        measured: jasmine.objectContaining({ beverage: 10 }),
      }),
    });
  });

  it('is recorded also where nobody draws it', async () => {
    open({ isDrawn: false });
    const { recorder } = hand.run.parts;
    begin();

    for (const bar of [2, 9]) {
      sensor.put(bar);
      sensor.report();
      await advance(1000);
    }
    recorder.openPause(2);
    recorder.closePause();

    expect(
      recorder.flow.pressureFlow.map(({ actual_pressure }) => actual_pressure),
    ).toEqual([2, 9]);
    expect(hand.run.hasData()).toBeTrue();
    hand.run.parts.replaceRecording();
    expect(hand.run.hasData()).toBeFalse();
  });

  describe('once it is over', () => {
    const suppliers: Record<string, () => unknown> = {
      'its scale': () => {
        scale.put({ brew: 20 });
        scale.report();
      },
      'its pressure sensor': () => {
        sensor.put(9);
        sensor.report();
      },
      'its thermometer': () =>
        thermometer.temperatureChange.emit({
          actual: 92,
          old: 92,
          date: new Date(),
        }),
      'its machine': () => machine?.frame({ pressure: 9 }),
      'its clock': () => advance(2000),
    };

    for (const [supplier, supplies] of Object.entries(suppliers)) {
      it(`hears nothing more of ${supplier}, and tells nobody anything`, async () => {
        if (supplier === 'its machine') {
          hand.connectMachine({
            type: SANREMO_YOU,
            connected: true,
            driver: {},
          });
          hand.run.parts.machineLink.prepareStart('scaleButton');
          hand.run.parts.machineLink.begin();
        }
        begin();
        readings.length = 0;
        await supplies();
        expect(readings.length).toBeGreaterThan(0);

        hand.run.dispose();
        const [told, recorded, sent] = [
          readings.length,
          JSON.stringify(hand.run.parts.recorder.flow),
          [...scale.commands, ...sensor.commands],
        ];
        await supplies();
        await advance(2 * SILENT_MS);

        expect(readings.length).toBe(told);
        expect(JSON.stringify(hand.run.parts.recorder.flow)).toBe(recorded);
        expect([...scale.commands, ...sensor.commands]).toEqual(sent);
      });
    }

    it('makes up no more readings in a browser', async () => {
      open({ hasBluetooth: false });
      begin();
      hand.run.parts.madeUpReadings.start();
      await advance(500);
      const { length } = readings;
      expect(length).toBeGreaterThan(0);

      hand.run.dispose();
      await advance(5000);

      expect(readings.length).toBe(length);
    });

    it('hears nothing more of what becomes of its machine', () => {
      expect(hand.moments$.observed).toBeTrue();
      hand.run.dispose();
      expect(hand.moments$.observed).toBeFalse();
    });

    it('leaves the connection of its machine to the method, which may share it with the page of the machine', () => {
      const disconnectSocket = jasmine.createSpy('disconnectSocket');
      hand.connectMachine({
        type: SANREMO_YOU,
        connected: true,
        driver: { disconnectSocket },
      });

      hand.run.dispose();

      expect(disconnectSocket).not.toHaveBeenCalled();
    });

    it('notes a pressure sensor that refuses to stop sending', async () => {
      spyOn(sensor, 'disableValueTransmission').and.rejectWith(
        new Error('write failed'),
      );
      await Promise.all([hand.run.open(), advance(SET_BACK.length * DELAY)]);

      hand.run.dispose();
      await advance();

      expect(hand.happened).toEqual([
        'Pressure device - disable transmission failed',
      ]);
    });
  });
});
