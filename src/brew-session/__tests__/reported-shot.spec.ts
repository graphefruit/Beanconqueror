import { SCALE_TIMER_COMMAND } from '../../classes/devices/bluetoothDevice';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { advance, useFakeClock } from '../../test-utils/fake-clock';
import { BARISTA_SERIES, BREW_FORM, type BrewMode } from '../brew-modes';
import type { BrewEvent } from '../brew-session';
import type { MachineListener } from '../machines/brew-machine';
import { MeticulousBrewMachine } from '../machines/meticulous';
import { SanremoBrewMachine } from '../machines/sanremo';
import { DELAY } from './linked-scale';
import { RecordedScale } from './recorded-devices';
import { SessionByHand } from './session-by-hand';

const { METICULOUS, SANREMO_YOU } = PreparationDeviceType;

/** What the parts of the machines report is in their specs, whole shots are in those of whole brews. */
describe('A shot that its machine reports', () => {
  let hand: SessionByHand;
  let scale: RecordedScale;
  let machine: MachineListener | undefined;
  let told: BrewEvent[];
  /** Starts that the machine got. */
  let starts: number;

  useFakeClock();

  beforeEach(() => {
    [machine, starts] = [undefined, 0];
    for (const part of [
      SanremoBrewMachine.prototype,
      MeticulousBrewMachine.prototype,
    ]) {
      spyOn(part, 'listen').and.callFake((listener: MachineListener) => {
        machine = listener;
        return () => (machine = undefined);
      });
      spyOn(part, 'start').and.callFake(() => {
        starts++;
        return Promise.resolve();
      });
      spyOn(part, 'stop').and.resolveTo('confirmed');
    }
  });

  afterEach(() => hand.run.dispose());

  function open(mode: BrewMode = BREW_FORM): void {
    hand = new SessionByHand({
      mode,
      settings: {
        bluetooth_command_delay: DELAY,
        bluetooth_scale_tare_on_start_timer: true,
      },
    });
    hand.choose({ wants: { bloom: true, firstDrip: true } });
    scale = new RecordedScale();
    hand.connect(scale);
    told = [];
    hand.run.events$.subscribe((event) => told.push(event));
  }
  const connectSanremo = (selectedMode: SanremoYOUMode) =>
    hand.connectMachine({
      type: SANREMO_YOU,
      connected: true,
      driver: {
        hasStatus: () => true,
        getShotReference: () => ({ kind: 'unknown' }),
        getActualShotData: () => ({ statusPhase: 0 }),
        sendYoumodFinalWeight: () => undefined,
      },
      params: { selectedMode },
    });
  /** It weighs the coffee itself. Without a profile somebody starts it there. */
  const connectMeticulous = (driver: object, params?: object) =>
    hand.connectMachine({
      type: METICULOUS,
      connected: true,
      driver,
      params,
    });
  const kinds = () => told.map(({ kind }) => kind);
  const seconds = () => hand.run.clock.now().seconds;
  const weights = () =>
    hand.run.parts.recorder.flow.weight.map(
      ({ actual_weight }) => actual_weight,
    );
  const weigh = async (grams: number) => {
    scale.put({ brew: grams });
    scale.report();
    await advance(1000);
  };
  const report = () => machine.shotStarted({}, 'a shot');

  describe('after a start of the app', () => {
    beforeEach(async () => {
      open();
      connectSanremo(SanremoYOUMode.PROFILE_P1_CONTROLLING);
      await hand.run.start('button');
      await weigh(1);
      await weigh(2);
      expect(seconds()).toBe(2);
    });

    it('has the brew count from 0 again, whose curve goes on without the times since the tap', () => {
      expect(hand.run.measured().firstDrip).toBeDefined();
      report();
      expect(kinds()).toEqual(['started', 'marked', 'notice', 'countsAnew']);
      expect(hand.run.measured().firstDrip).toBeUndefined();
      expect(seconds()).toBe(0);
      expect(hand.run.clock.status().running).toBeTrue();
      expect(weights()).toEqual([1, 2]);
    });

    it('begins the curve as well where it was still to come, and takes off what lies there', () => {
      machine.awaitsShot('it heats up');
      const before = scale.commands.length;
      report();
      expect(scale.commands.slice(before)).toEqual(['TARE']);
      // The 0 g with which the scale answers that.
      expect(weights()).toEqual([0]);
    });

    it('joins the brew where it is another one', async () => {
      report();
      await advance(3000);
      report();
      expect(seconds()).toBe(3);
      expect(kinds().filter((kind) => kind === 'countsAnew').length).toBe(1);
    });
  });

  describe('that is waited for', () => {
    beforeEach(async () => {
      open();
      connectSanremo(SanremoYOUMode.LISTENING);
      await hand.run.start('button');
      await weigh(2);
      told.length = 0;
      expect(hand.run.state()).toEqual({ phase: 'waiting', for: 'machine' });
    });

    it('begins the brew, of which nothing was before it', () => {
      // A view opens before the clock begins anew, or it lags.
      let shown: number;
      hand.run.events$.subscribe(
        ({ kind }) => kind === 'started' && (shown = seconds()),
      );
      report();
      expect(shown).toBe(1);
      expect(told).toContain({
        kind: 'started',
        by: 'machine',
        waitedFor: 'machine',
      });
      expect(kinds()).not.toContain('countsAnew');
      expect(seconds()).toBe(0);
      expect(scale.commands.at(-1)).toBe('TARE');
      expect(weights()).toEqual([0]);
    });

    it('is begun by hand without it, and joins that brew later', async () => {
      await hand.run.start('startNow');
      expect(told).toEqual([
        { kind: 'started', by: 'startNow', waitedFor: 'machine' },
      ]);
      expect(starts).toBe(0);
      expect(seconds()).toBe(0);

      await advance(4000);
      report();
      expect(seconds()).toBe(4);
      expect(kinds()).not.toContain('countsAnew');
    });

    it('is not begun by another tap', async () => {
      await hand.run.start('button');
      expect(told).toEqual([]);
    });
  });

  describe('of a machine that is out of reach', () => {
    beforeEach(async () => {
      open();
      connectMeticulous({ isConnected: () => false });
      await hand.run.start('button');
      await advance(2000);
      expect(hand.run.state().phase).toBe('waiting');
    });

    it('is waited for no more: the brew counts from the tap, measured by what stands beside it', () => {
      machine.unreachable();
      expect(told).toContain({
        kind: 'started',
        by: 'button',
        waitedFor: 'machine',
      });
      expect(seconds()).toBe(2);
      expect(hand.run.sources().weight).toBe('scale');
    });

    it('takes a cup off that was put on the scale after the tap, but not once coffee was weighed', async () => {
      // The first weights of a brew count whatever they are.
      for (let reading = 0; reading < 5; reading++) {
        scale.report();
      }
      scale.put({ vessel: 250 });
      scale.report();
      machine.unreachable();
      expect(scale.commands.at(-1)).toBe('TARE');

      await weigh(3);
      await weigh(4);
      const before = scale.commands.length;
      machine.unreachable();
      expect(scale.commands.length).toBe(before);
    });
  });

  it('belongs to its machine again that answers after the start, and the scale is out of the brew', async () => {
    open();
    connectMeticulous({ isConnected: () => false }, { chosenProfileId: 'a' });
    await hand.run.start('button');
    machine.unreachable();
    await weigh(3);
    await weigh(4);
    hand.run.press('bloom');
    const { beverage, ...times } = hand.run.measured();
    expect(beverage).toBe(4);
    expect(Object.keys(times)).toEqual(['firstDrip', 'bloom']);

    machine.reachable();
    expect(hand.run.sources().weight).toBe('machine');
    expect(scale.commands.at(-1)).toBe(SCALE_TIMER_COMMAND.STOP);
    expect(weights()).toEqual([]);
    // The clock goes on, and what was timed with it.
    expect(hand.run.measured()).toEqual(times);
    await weigh(5);
    expect(weights()).toEqual([]);
  });

  describe('in a series', () => {
    beforeEach(async () => {
      open(BARISTA_SERIES);
      connectSanremo(SanremoYOUMode.LISTENING_AND_CONTROLLING);
      hand.moments$.next({ kind: 'ready' });
      scale.put({ vessel: 80 });
      scale.report();
      await advance(DELAY);
    });

    it('is a brew of its own each time, from the report on, on a scale that shows 0 g', async () => {
      report();
      expect(scale.commands).toEqual(['TARE', SCALE_TIMER_COMMAND.START]);
      expect(told).toContain({ kind: 'started', by: 'machine' });
      await advance(5000);
      machine.shotEnded();
      await advance(3000);
      expect(kinds().slice(-2)).toEqual(['stopped', 'reset']);

      report();
      expect(kinds().filter((kind) => kind === 'started').length).toBe(2);
      expect(kinds()).not.toContain('countsAnew');
      expect(seconds()).toBe(0);
    });

    it('takes nothing off a scale that shows 0 g', async () => {
      scale.put({ vessel: 0 });
      scale.report();
      report();
      expect(scale.commands).toEqual([SCALE_TIMER_COMMAND.START]);
    });
  });

  describe('that the machine is started for only later', () => {
    /** Whether the machine may start, once that is known. */
    let isReady: boolean | undefined;
    const startLate = async () => {
      isReady = undefined;
      void machine.startsLate().then((is) => (isReady = is));
      await advance();
    };
    const showZero = async () => {
      for (let reading = 0; reading < 5; reading++) {
        await advance(DELAY);
        scale.report();
      }
      await advance();
    };

    beforeEach(async () => {
      open();
      connectSanremo(SanremoYOUMode.PROFILE_P1_CONTROLLING);
      await hand.run.start('button');
      await weigh(2);
      scale.put({ vessel: 250 });
      scale.report();
      told.length = 0;
      await startLate();
    });

    it('begins the brew as after a tap at that moment, once the scale shows 0 g', async () => {
      expect(scale.commands.at(-1)).toBe('TARE');
      expect(hand.run.busy()).toEqual({ why: 'scale' });
      expect(isReady).toBeUndefined();
      expect(kinds()).toEqual([]);

      await showZero();
      expect(isReady).toBeTrue();
      expect(kinds()).toEqual(['countsAnew']);
      expect(seconds()).toBe(0);
      expect(weights().every((grams) => grams === 0)).toBeTrue();
      expect(hand.run.busy()).toBeNull();
    });

    for (const [name, end, last] of [
      ['was stopped', () => hand.run.stop('button'), ['stopped']],
      ['was saved', () => void hand.run.endForSaving(), ['stopped']],
      ['was reset', () => void hand.run.reset(), ['reset']],
      ['is left', () => hand.run.leave(), []],
    ] as const) {
      it(`begins nothing where the brew ${name} by then, and nobody waits any longer`, async () => {
        end();
        expect(hand.run.busy()).toBeNull();
        const time = hand.run.clock.now();
        await advance();
        expect(isReady).toBeFalse();

        await showZero();
        expect(kinds()).toEqual([...last]);
        if (last.length > 0) {
          expect(hand.run.clock.status().running).toBeFalse();
          expect(hand.run.clock.now()).toEqual(time);
        }
      });
    }

    it('leaves the next start alone, which waits for the same scale', async () => {
      // One reading more than the next start gets, so it would be through before that.
      await advance(DELAY);
      scale.report();
      void hand.run.reset();
      scale.put({ vessel: 500 });
      scale.report();
      void hand.run.start('button');
      await advance(DELAY);
      scale.report();
      scale.report();
      await advance();
      expect(hand.run.busy()).toEqual({ why: 'scale' });
      expect(hand.run.state().phase).toBe('starting');

      await showZero();
      expect(hand.run.state().phase).toBe('running');
      expect(hand.run.busy()).toBeNull();
    });
  });
});
