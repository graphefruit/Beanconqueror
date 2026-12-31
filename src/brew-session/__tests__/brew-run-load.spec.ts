import { BrewFlow } from '../../classes/brew/brewFlow';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { FakeThermometer } from '../../stores/devices/__tests__/fake-devices';
import { advance, useFakeClock } from '../../test-utils/fake-clock';
import { BARISTA_SERIES, STORED_BREW } from '../brew-modes';
import type { BrewEvent, LoadedShot, Shot } from '../brew-session';
import { RecordedPressure, RecordedScale } from './recorded-devices';
import { SessionByHand } from './session-by-hand';
import { twoScales } from './two-scales';

/** A shot as a machine whose shots are imported has it: with a curve and no cause of its end. */
function anImport(): LoadedShot {
  const flow = new BrewFlow();
  flow.pressureFlow.push({
    timestamp: '08:00:01.000',
    brew_time: '1.0',
    actual_pressure: 9,
    old_pressure: 8,
  });
  return {
    measured: { time: { seconds: 28, milliseconds: 340 }, beverage: 37.4 },
    flow,
  };
}

/**
 * What a session shows in place of what was brewed in it: a stored or an imported shot, one that
 * was thrown away, or nothing.
 */
describe('A shot that a brew session shows', () => {
  let hand: SessionByHand;
  let scale: RecordedScale;
  let sensor: RecordedPressure;
  let told: BrewEvent[];

  useFakeClock();

  beforeEach(() => open());

  afterEach(() => hand.run.dispose());

  function open(options: ConstructorParameters<typeof SessionByHand>[0] = {}) {
    hand?.run.dispose();
    hand = new SessionByHand(options);
    scale = new RecordedScale();
    sensor = new RecordedPressure();
    hand.connect(scale);
    hand.devices.setPressureDevice(sensor);
    hand.run.parts.readingPath.showScale();
    told = [];
    hand.run.events$.subscribe((event) => told.push(event));
  }

  /** It runs for that long, and `grams` of coffee come with its last second. */
  async function brew(ms: number, grams = 20): Promise<void> {
    hand.run.progress.begins('button');
    hand.run.parts.brewSources.hold();
    hand.run.parts.holdScale();
    hand.run.parts.readingPath.hold();
    hand.run.parts.readingPath.recordScale();
    hand.run.clock.start();
    await advance(ms - 1000);
    scale.put({ brew: grams });
    scale.report();
    await advance(1000);
  }

  /** That of a brew which is over; fails for any other. */
  const shown = (): Shot => {
    const state = hand.run.state();
    expect(state.phase).toBe('done');
    return state.phase === 'done' ? state.shot : undefined;
  };

  describe('of a machine', () => {
    it('is one that is over, of which only the state tells, and the time beside what is measured now', () => {
      const shot = anImport();
      const seconds: number[] = [];
      hand.run.readings.changes$.subscribe((reading) =>
        seconds.push(reading.seconds),
      );

      expect(hand.run.load(shot)).toBeTrue();

      expect(shown()).toEqual({
        ...(shot as Shot),
        averageFlow: 0,
        stoppedBy: null,
        machineNotes: [],
      });
      expect(hand.run.measured()).toEqual(shot.measured);
      expect(hand.run.clock.now()).toEqual(shot.measured.time);
      expect(hand.run.hasData()).toBeTrue();
      expect(hand.chart.length('pressure')).toBe(1);
      expect(told).toEqual([]);
      expect(seconds).toEqual([28]);
    });

    it('teaches nothing about the lag any more, as it has done so when it was brewed', () => {
      const noteAsTaught = spyOn(hand.run.parts.weightStops, 'noteAsTaught');
      hand.run.load(anImport());
      expect(noteAsTaught).toHaveBeenCalledOnceWith(
        hand.run.parts.recorder.flow,
      );
    });

    it('takes the place of what was brewed before, and nothing of that is left', async () => {
      await brew(3000);
      hand.run.stop('button');
      hand.connect(null);

      hand.run.load({ measured: { time: { seconds: 28, milliseconds: 0 } } });

      expect(shown().stoppedBy).toBeNull();
      expect(shown().flow).toEqual(new BrewFlow());
      expect(hand.run.measured().beverage).toBeUndefined();
      expect(hand.run.sources().weight).toBeNull();
      expect(hand.run.clock.beganAt()).toBeUndefined();
    });

    it('can only begin anew, so its time is one that stands there and no pause', () => {
      hand.run.load(anImport());

      expect(hand.run.clock.status()).toEqual(
        jasmine.objectContaining({ started: false, hasTime: true }),
      );
    });

    it('has the scale read again, which the brew before has left: what that told last is none of now', async () => {
      const shows = () => {
        const { weight, onScale } = hand.run.readings.latest();
        return [weight, onScale];
      };
      await brew(3000);
      hand.run.stop('button');
      scale.put({ brew: 0, vessel: 18.3 });
      scale.report();
      expect(shows()).toEqual([20, 18.3]);

      hand.run.load(anImport());
      expect(shows()).toEqual([undefined, 18.3]);
      scale.report();
      expect(shows()).toEqual([18.3, 18.3]);
      expect(hand.run.parts.recorder.flow.weight).toEqual([]);
    });

    it('tells no device anything, and neither does it to take that back: the scale shows on', () => {
      const before = hand.run.shotSoFar();
      expect(before).toBeUndefined();

      hand.run.load(anImport());
      hand.run.load(before);

      expect(hand.run.state()).toEqual({ phase: 'before' });
      expect(hand.run.clock.now()).toEqual({ seconds: 0, milliseconds: 0 });
      expect(hand.run.measured()).toEqual({});
      expect(hand.run.hasData()).toBeFalse();
      expect(hand.chart.length('pressure')).toBe(0);
      expect([scale.commands, sensor.commands]).toEqual([[], []]);
      scale.put({ brew: 12 });
      scale.report();
      expect(hand.run.readings.latest().onScale).toBe(12);
    });
  });

  describe('that was thrown away', () => {
    /** Another one lies there for so long, or none. */
    const bringBack = async (ms: number, inBetween?: LoadedShot) => {
      const shot = hand.run.shotSoFar();
      hand.run.load(inBetween);
      await advance(ms);
      hand.run.load(shot);
    };

    it('goes on from its time, with the pause that it has made since its stop', async () => {
      await brew(12_000);
      const began = hand.run.clock.beganAt();
      hand.run.stop('button');
      const { measured } = shown();

      await bringBack(5000, anImport());
      expect(shown().stoppedBy).toBe('button');
      expect(hand.run.measured()).toEqual(measured);

      hand.run.resume('button');
      await advance(3000);
      hand.run.stop('machineEnded');

      const { flow, beganAt, stoppedBy } = shown();
      expect(hand.run.clock.now().seconds).toBe(15);
      expect(flow.weight.length).toBe(1);
      expect(flow.pauses).toEqual([{ start: 11.999, duration: 5 }]);
      expect(beganAt).toBe(began);
      expect(stoppedBy).toBe('machineEnded');
    });

    it('is measured by what is there now, which it holds like a brew in its pause', async () => {
      await brew(3000);
      hand.run.stop('button');
      const shot = hand.run.shotSoFar();
      hand.run.load(undefined);
      hand.connect(null);

      hand.run.load(shot);

      expect(hand.run.sources().weight).toBeNull();
      hand.devices.setPressureDevice(null);
      expect(hand.run.sources().pressure).toBe('pressureSensor');
    });

    it('goes by the method that is chosen as it comes back, like its devices', async () => {
      hand.choose({ style: PREPARATION_STYLE_TYPE.POUR_OVER });
      await brew(3000, 0);
      hand.run.stop('button');
      hand.choose({});
      await bringBack(1000, anImport());

      hand.run.resume('button');
      await advance(3000);
      scale.put({ brew: 1 });
      scale.report();

      expect(hand.run.sources().kind.espresso).toBeTrue();
      expect(hand.run.measured().firstDrip).toBeDefined();
    });

    it('keeps where it was to end, its program and what its machine was told, of which a line can still change', () => {
      const machineNotes = ['12: Start'];
      hand.run.load({
        measured: {},
        stoppedBy: 'weightReached',
        program: 'P2',
        target: { grams: 36, by: 'machine' },
        machineNotes,
      });

      expect(hand.run.stopsAt()).toEqual({ grams: 36, by: 'machine' });
      expect(hand.run.shotSoFar()).toEqual(
        jasmine.objectContaining({ program: 'P2', stoppedBy: 'weightReached' }),
      );
      machineNotes[0] += ' - failed';
      expect(hand.run.parts.machineLink.notes).toEqual(['12: Start - failed']);
    });

    it('is only a time where nothing but the clock has measured it', async () => {
      hand.connect(null);
      hand.devices.setPressureDevice(null);
      hand.run.progress.begins('button');
      hand.run.clock.start();
      await advance(192_000);
      hand.run.stop('button');

      await bringBack(1000);

      expect(hand.run.clock.now().seconds).toBe(192);
      expect(shown().measured).toEqual({
        time: { seconds: 192, milliseconds: 0 },
      });
      expect(hand.run.hasData()).toBeFalse();
    });
  });

  describe('where two scales are set up, of which another one comes after the stop', () => {
    let other: RecordedScale;
    let shot: Shot;

    beforeEach(async () => {
      open({
        settings: {
          scale_id: 'scale',
          ...twoScales({ espresso: 'scale', filter: 'other' }),
        },
      });
      other = new RecordedScale('other');
      other.put({ brew: 5 });
      await brew(3000);
      hand.run.stop('button');
      shot = hand.run.shotSoFar();
    });

    it('goes on with its own alone, or it would go on from what lies on the other', async () => {
      hand.run.load(anImport());
      hand.connect(other);
      hand.run.load(shot);

      hand.run.resume('button');
      other.report();
      await advance(1000);
      hand.run.stop('button');

      expect(shown().flow.weight.length).toBe(1);
      expect(shown().measured.beverage).toBe(20);
      expect(other.commands).toEqual([]);
    });

    it('is none for any of them where the brew is back before its start', () => {
      hand.run.load(undefined);
      hand.connect(other);
      other.report();

      expect(hand.run.readings.latest()).toEqual({
        seconds: 0,
        weight: 5,
        onScale: 5,
        flow: 0,
        averageFlow: 0,
      });
    });
  });

  it('that is none leaves the start of the next brew to the sensors, once they have cooled down, and tells them nothing', async () => {
    const thermometer = new FakeThermometer('thermometer');
    const pressure = new RecordedPressure();
    hand.devices.setTemperatureDevice(thermometer);
    hand.devices.setPressureDevice(pressure);
    hand.set({
      temperature_threshold_active: true,
      temperature_threshold_temp: 90,
    });
    const report = async (degrees: number) => {
      thermometer.temperatureChange.emit({
        actual: degrees,
        old: 0,
        date: new Date(),
      });
      await advance();
    };
    await hand.run.start('button');
    await report(93);
    hand.run.stop('button');
    await report(80);
    const told = [...pressure.commands];

    hand.run.load(undefined);
    expect(pressure.commands).toEqual(told);
    await report(93);
    expect(hand.run.state().phase).toBe('before');
    await report(80);
    await report(93);
    expect(hand.run.state()).toEqual(
      jasmine.objectContaining({ phase: 'running', startedBy: 'temperature' }),
    );
  });

  it('that is none leaves a pressure alone that has not fallen since the brew before', async () => {
    hand.set({ pressure_threshold_active: true, pressure_threshold_bar: 2 });
    const press = async (bar: number) => {
      sensor.put(bar);
      // It tells no more often than that.
      await advance(200);
      sensor.report();
      await advance();
    };
    await hand.run.start('button');
    await press(9);

    hand.run.stop('button');
    hand.run.load(undefined);
    await press(9);
    expect(hand.run.state().phase).toBe('before');
    await press(1);
    await press(2);
    expect(hand.run.state()).toEqual(
      jasmine.objectContaining({ phase: 'running', startedBy: 'pressure' }),
    );
  });

  it('that a scale has weighed in another session can only be saved or thrown away', () => {
    hand.run.load({
      ...anImport(),
      beganAt: 7,
      stoppedBy: 'button',
      suppliers: { ...hand.run.sources(), weight: 'scale' },
    });

    expect(shown().stoppedBy).toBe('button');
    expect(hand.run.clock.now()).toEqual({ seconds: 28, milliseconds: 340 });
    expect(hand.run.clock.beganAt()).toBe(7);
    expect(hand.run.clock.status().started).toBeFalse();
    hand.run.resume('button');
    expect(hand.run.state().phase).toBe('done');
  });

  it('is none in a series, whose machine can begin the next one at any time', () => {
    open({ mode: BARISTA_SERIES });

    for (const shot of [anImport(), undefined]) {
      expect(hand.run.load(shot)).toBeFalse();
      expect(hand.run.state()).toEqual({ phase: 'before' });
      expect(hand.run.hasData()).toBeFalse();
    }
  });

  it('is none in place of a brew that waits, gets ready or runs', () => {
    const { progress } = hand.run;
    for (const goesOn of [
      () => progress.waits('scale'),
      () => progress.waits('machine'),
      () => progress.starts(),
      () => progress.begins('button'),
    ]) {
      goesOn();
      const state = hand.run.state();

      expect(hand.run.load(anImport())).withContext(state.phase).toBeFalse();
      expect(hand.run.state()).toBe(state);
      expect(hand.run.hasData()).toBeFalse();
    }
  });

  it('leaves a stored brew as it was stored, beside which the devices have no part yet', () => {
    open({ mode: STORED_BREW });
    hand.run.load(anImport());
    expect(hand.run.isAsStored()).toBeTrue();
  });

  it('waits like a new brew until the machine of its method is found, but not where it can go on', () => {
    hand.connectMachine({ type: PreparationDeviceType.XENIA });

    hand.run.load(anImport());
    expect(hand.run.busy()).toEqual({ why: 'machine' });

    hand.run.load({ ...anImport(), stoppedBy: 'button' });
    expect(hand.run.busy()).toBeNull();
  });

  describe('for whoever asks for what there is so far', () => {
    it('is none before the brew and while that waits or gets ready', () => {
      const { progress } = hand.run;
      expect(hand.run.shotSoFar()).toBeUndefined();
      progress.waits('machine');
      expect(hand.run.shotSoFar()).toBeUndefined();
      progress.resets();
      progress.starts();
      expect(hand.run.shotSoFar()).toBeUndefined();
    });

    it('is that of a brew that runs, which nothing has stopped yet', async () => {
      await brew(3000);

      expect(hand.run.shotSoFar()).toEqual(
        jasmine.objectContaining({
          stoppedBy: null,
          measured: jasmine.objectContaining({
            time: { seconds: 3, milliseconds: 0 },
          }),
        }),
      );
      expect(hand.run.shotSoFar().flow.weight.length).toBe(1);
    });

    it('has the time that somebody has entered since', async () => {
      await brew(3000);
      hand.run.stop('button');
      hand.run.enterTime({ seconds: 25, milliseconds: 0 });

      expect(hand.run.shotSoFar().measured.time.seconds).toBe(25);
    });
  });
});
