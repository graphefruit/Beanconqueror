import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { advance, useFakeClock } from '../../test-utils/fake-clock';
import { BARISTA_SERIES } from '../brew-modes';
import type { BrewAction, BrewEvent, BrewState } from '../brew-session';
import { MeticulousBrewMachine } from '../machines/meticulous';
import { RecordedPressure, RecordedScale } from './recorded-devices';
import { SessionByHand } from './session-by-hand';

const { METICULOUS } = PreparationDeviceType;

/** The one way in for all that somebody asks of a brew; what is offered when is in brew-offers.spec. */
describe('What somebody asks of a brew session', () => {
  let hand: SessionByHand;
  let scale: RecordedScale;
  let told: BrewEvent[];

  useFakeClock();

  beforeEach(() => {
    spyOn(MeticulousBrewMachine.prototype, 'listen').and.returnValue(
      () => undefined,
    );
    open();
  });

  afterEach(() => hand.run.dispose());

  function open(options: ConstructorParameters<typeof SessionByHand>[0] = {}) {
    hand?.run.dispose();
    hand = new SessionByHand(options);
    scale = new RecordedScale();
    hand.connect(scale);
    told = [];
    hand.run.events$.subscribe((event) => told.push(event));
  }

  const press = async (action: BrewAction) => {
    hand.run.press(action);
    await advance();
  };
  const offers = (action: BrewAction) => hand.run.offers().has(action);
  const phase = (): BrewState['phase'] => hand.run.state().phase;
  const kinds = () => told.map(({ kind }) => kind);

  it('starts, ends, goes on with and throws away the brew', async () => {
    await press('start');
    expect(phase()).toBe('running');
    await press('finish');
    expect(phase()).toBe('done');
    await press('resume');
    expect(phase()).toBe('running');
    await press('finish');
    await press('reset');
    expect(phase()).toBe('before');
    expect(kinds()).toEqual([
      'started',
      'stopped',
      'resumed',
      'stopped',
      'reset',
    ]);
  });

  it('does nothing where it is not offered', async () => {
    for (const action of [
      'startNow',
      'stopWaiting',
      'finish',
      'resume',
      'ignoreWeight',
      'countWeight',
      'bloom',
      'firstDrip',
      'zeroPressure',
    ] as const) {
      await press(action);
    }
    expect(told).toEqual([]);
    expect(phase()).toBe('before');
  });

  it('waits for the first weight, and starts at once or not at all then', async () => {
    hand.set({ bluetooth_scale_listening_threshold_active: true });
    hand.run.press('waitForScale');
    await advance(1000);
    expect(hand.run.state()).toEqual({ phase: 'waiting', for: 'scale' });

    await press('stopWaiting');
    expect(phase()).toBe('before');
    hand.run.press('waitForScale');
    await advance(1000);
    await press('startNow');
    expect(hand.run.state()).toEqual(
      jasmine.objectContaining({ phase: 'running', startedBy: 'startNow' }),
    );
  });

  describe('with a machine that reports its shot', () => {
    const connect = (connected: boolean | undefined) =>
      hand.connectMachine({
        type: METICULOUS,
        connected,
        driver: connected && { isConnected: () => true },
      });

    it('starts nothing while that is looked for, whoever asks but the button of the scale', async () => {
      hand.set({
        bluetooth_scale_listening_threshold_active: true,
        temperature_threshold_active: true,
      });
      connect(undefined);

      expect(hand.run.busy()).toEqual({ why: 'machine' });
      expect(offers('start')).toBeFalse();
      expect(offers('waitForScale')).toBeFalse();
      expect(Object.values(hand.run.parts.triggers())).not.toContain(true);
      await press('start');
      await press('waitForScale');
      expect(told).toEqual([]);

      scale.pressButton(SCALE_TIMER_COMMAND.START);
      await advance();
      expect(phase()).toBe('running');
    });

    it('starts without it once it was looked for in vain', async () => {
      hand.connectMachine({ type: METICULOUS, connected: false });
      expect(hand.run.busy()).toBeNull();
      await press('start');
      expect(phase()).toBe('running');
    });

    it('waits for its shot, and begins without that report', async () => {
      connect(true);
      expect(offers('start')).toBeFalse();
      await press('waitForMachine');
      expect(hand.run.state()).toEqual({ phase: 'waiting', for: 'machine' });

      await press('startNow');
      expect(hand.run.state()).toEqual(
        jasmine.objectContaining({ phase: 'running', startedBy: 'startNow' }),
      );
    });
  });

  it('begins no shot of a series', async () => {
    open({ mode: BARISTA_SERIES });
    await press('start');
    expect(told).toEqual([]);
  });

  it('tares the scale, and says that it was the app', async () => {
    await press('tare');
    expect(scale.commands).toEqual(['TARE']);
    expect(told).toEqual([{ kind: 'tared', by: 'app' }]);
    expect(hand.run.taredWithLoad()).toBeFalse();

    scale.put({ vessel: 238 });
    scale.report();
    await press('tare');
    expect(hand.run.taredWithLoad()).toBeTrue();
  });

  it('ignores the weight and counts it again, at the latest with the next brew', async () => {
    const isIgnored = () => {
      const state = hand.run.state();
      return state.phase === 'running' && state.weightIgnored;
    };
    await press('start');
    await press('ignoreWeight');
    expect(isIgnored()).toBeTrue();
    expect(offers('ignoreWeight')).toBeFalse();
    await press('countWeight');
    expect(isIgnored()).toBeFalse();

    await press('ignoreWeight');
    await press('reset');
    await advance(1000);
    await press('start');
    expect(isIgnored()).toBeFalse();
  });

  it('takes each time once, and offers it anew with the next brew', async () => {
    hand.choose({ wants: { bloom: true, firstDrip: true } });
    hand.connect(null);
    await press('start');
    await advance(2000);
    expect([offers('bloom'), offers('firstDrip')]).toEqual([true, true]);
    await press('bloom');
    await press('firstDrip');
    await press('bloom');

    expect([offers('bloom'), offers('firstDrip')]).toEqual([false, false]);
    expect(kinds()).toEqual(['started', 'marked', 'marked']);

    await press('reset');
    await press('start');
    expect([offers('bloom'), offers('firstDrip')]).toEqual([true, true]);
  });

  it('sets the pressure to zero where a sensor can', async () => {
    const sensor = new RecordedPressure();
    hand.devices.setPressureDevice(sensor);
    expect(offers('zeroPressure')).toBeTrue();
    await press('zeroPressure');
    expect(sensor.commands).toEqual(['ZERO']);
  });

  it('is done only once all that goes on is through, where a listener asks for it', async () => {
    const happened: string[] = [];
    hand.run.events$.subscribe(({ kind }) => {
      happened.push(`${kind}, clock ${hand.run.clock.status().running}`);
      if (kind === 'started') {
        hand.run.press('finish');
        happened.push('asked');
      }
    });
    await press('start');

    expect(happened).toEqual([
      'started, clock false',
      'asked',
      'stopped, clock false',
    ]);
    // The clock ran by then.
    expect(hand.run.clock.status().started).toBeTrue();
  });

  it('says in the log what has failed, and leaves the brew as it was', async () => {
    spyOn(hand.run.parts.clock, 'start').and.throwError('broken');
    await press('start');
    expect(hand.happened).toContain('Brew - Start failed');
    expect(phase()).toBe('before');
  });

  describe('as the time of the brew', () => {
    const at = (seconds: number) => ({ seconds, milliseconds: 0 });

    it('goes on from there while it runs, and belongs to no shot yet', async () => {
      await press('start');
      await advance(2000);
      hand.run.enterTime(at(25));
      await advance(3000);
      expect(hand.run.clock.now().seconds).toBe(28);
      expect(hand.run.measured().time).toBeUndefined();
    });

    it('is that of the shot which is over, and "Resume" goes on from it', async () => {
      await press('start');
      await advance(2000);
      await press('finish');
      const before = hand.run.shotSoFar();
      told.length = 0;

      hand.run.enterTime(at(25));

      const state = hand.run.state();
      expect(state.phase === 'done' && state.shot).toEqual({
        ...before,
        measured: { ...before.measured, time: at(25) },
      });
      expect(hand.run.measured().time).toEqual(at(25));
      expect(told).toEqual([]);
      expect(before.measured.time).toEqual(at(2));

      await press('resume');
      await advance(2000);
      expect(hand.run.clock.now().seconds).toBe(27);
    });

    it('has to be reset before the start of a brew that a device records', async () => {
      hand.run.enterTime(at(25));
      expect(hand.run.clock.status().hasTime).toBeTrue();
      await press('start');
      expect(told).toEqual([{ kind: 'startRefused', why: 'lockedByDevice' }]);
    });
  });
});
