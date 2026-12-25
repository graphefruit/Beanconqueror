import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { FakeThermometer } from '../../stores/devices/__tests__/fake-devices';
import { advance, useFakeClock } from '../../test-utils/fake-clock';
import { BARISTA_SERIES, STORED_BREW, type BrewMode } from '../brew-modes';
import type { BrewReading } from '../brew-session';
import type { FormerForm } from '../former-form';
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
      followedBy({ busy: (key) => said.push(key) });
      open({ mode: BARISTA_SERIES });
      hand.connectMachine({ type: SANREMO_YOU, connected: true, driver: {} });
      followedBy({ busy: (key) => said.push(key) });
      hand.moments$.next({ kind: 'ready' });

      machine.awaitsShot('soon');
      expect(hand.run.busy()).toEqual({ why: 'machine', key: 'soon' });

      hand.moments$.next({ kind: 'goes' });
      expect(hand.run.busy()).toBeNull();
      expect(said).toEqual(['soon', undefined]);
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
    const ended: string[] = [];
    followedBy({ ends: (cause) => ended.push(cause) });

    hand.moments$.next({ kind: 'comes', type: SANREMO_YOU });
    expect(ended).toEqual([]);

    hand.moments$.next({ kind: 'comes', type: XENIA });
    expect(ended).toEqual(['machineCame']);
  });

  it('leaves a form alone that is gone, but for what the user has to know of the machine', () => {
    open({ mode: BARISTA_SERIES });
    hand.connectMachine({ type: SANREMO_YOU, connected: true, driver: {} });
    const [first, second]: string[][] = [[], []];
    const heardBy = (told: string[]) =>
      followedBy({
        ends: (cause) => told.push(cause),
        busy: (key) => told.push(key),
        notice: (key) => told.push(key),
      });
    const happens = () => {
      hand.moments$.next({ kind: 'comes', type: XENIA });
      machine.awaitsShot('soon');
      // As the answer to its stop, which can be late.
      machine.notice('it brews on');
    };
    const letGoOfFirst = heardBy(first);
    hand.moments$.next({ kind: 'ready' });
    letGoOfFirst();
    happens();
    expect(first).toEqual(['it brews on']);

    const letGoOfSecond = heardBy(second);
    letGoOfFirst();
    happens();
    letGoOfSecond();
    happens();

    expect(first).toEqual(['it brews on']);
    expect(second).toEqual([
      'machineCame',
      'soon',
      'it brews on',
      'it brews on',
    ]);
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
    followedBy({ firstDrip: () => progress.stops() });
    begin();
    // In the first second there is no drip yet.
    await advance(1000);
    heard.length = 0;

    scale.put({ brew: 2 });
    scale.report();

    expect(heard).toEqual(['2 g', 'stopped']);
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
    recorder.clear();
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
      const ended: string[] = [];
      followedBy({ ends: (cause) => ended.push(cause) });

      hand.run.dispose();
      hand.moments$.next({ kind: 'comes', type: XENIA });

      expect(ended).toEqual([]);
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
