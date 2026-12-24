import { ScaleType } from '../../classes/devices/types';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import type { StopProgram } from '../../stores/preparations/stop-weight-rules';
import type { BrewMachine } from '../machines/brew-machine';
import type { WeightStopTarget } from '../rules/weight-stop';
import { WeightStops } from '../weight-stops';
import { ESPRESSO, RecorderByHand, steady } from './recorder-by-hand';

const { SANREMO_YOU, MOVE2, XENIA } = PreparationDeviceType;

/**
 * What a brew holds to end its shot at a weight, and what it works out with each of its
 * weights. Which weight each machine stops at is in the specs of its part, and what follows
 * from a stop in those of whole brews.
 */
describe('The weight that ends a shot', () => {
  let brew: RecorderByHand;
  /** What the machine of the brew says; undefined while there is none. */
  let machine:
    | {
        type: PreparationDeviceType;
        stop: WeightStopTarget | null;
        program?: StopProgram;
      }
    | undefined;
  let barista: boolean;
  let mayStop: boolean;
  let isToCome: boolean;
  let settled: boolean;
  let ignored: boolean;
  let hasScale: boolean;
  /** What the brew was told, in turn. */
  let told: unknown[][];
  let stops: WeightStops;

  beforeEach(() => {
    brew = new RecorderByHand();
    machine = undefined;
    barista = false;
    mayStop = true;
    isToCome = false;
    settled = true;
    ignored = false;
    hasScale = true;
    told = [];
    stops = new WeightStops(
      {
        machine: () => machine && part(),
        barista: () => barista,
        shotIsToCome: () => isToCome,
        mayStopAt: () => mayStop,
        settled: () => settled,
        ignored: () => ignored,
        hasScale: () => hasScale,
        scaleType: () => ScaleType.DECENT,
        recorder: brew.recorder,
      },
      {
        due: (by, grams, weight) => {
          // The machine is stopped once, see MachineLink.
          mayStop = false;
          told.push([by, grams, weight]);
        },
        named: (program) => told.push(['named', program]),
      },
    );
  });

  /** What the stops ask of the machine as it is now. */
  const part = () =>
    ({
      type: machine.type,
      weightStop: () => machine.stop,
      runningShot: () => machine.program && { program: machine.program },
    }) as unknown as BrewMachine;
  /** A machine that is stopped 1 s ahead of a weight. */
  const stoppedAt = (grams: number, type = MOVE2) => ({
    type,
    stop: { grams, lag: 1, ahead: true },
  });
  const name = (program: StopProgram, stop: WeightStopTarget | null) => {
    machine = { type: SANREMO_YOU, program, stop };
    stops.nameShot(part());
  };

  /** 2 g/s from the weight before up to `grams`, on a scale that reports ten times a second. */
  function pourUpTo(grams: number): void {
    const before = brew.recorder.accepted.length;
    for (let i = before; i <= Math.round(grams * 5); i++) {
      brew.at(i * 100);
      weigh(i / 5);
    }
  }
  /** Each weight is worked out before it is recorded. */
  function weigh(grams: number): void {
    stops.follow(grams);
    brew.recorder.weight(steady(grams), ESPRESSO);
  }
  const worked = () => brew.recorder.flow.brewbyweight;

  describe('of the form', () => {
    it('is reached as long before as the coffee runs on, and that is told once', () => {
      machine = stoppedAt(36);
      stops.hold();
      pourUpTo(40);

      // 33.8 g + 2 g/s × (0.1 s until the next reading + 1 s)
      expect(told).toEqual([['machine', 36, 33.8]]);
    });

    it('is reached with that very weight where the machine does not look ahead', () => {
      machine = {
        type: XENIA,
        stop: { grams: 36, lag: 1, ahead: false },
      };
      stops.hold();
      pourUpTo(40);

      expect(told).toEqual([['machine', 36, 36]]);
    });

    it('is worked out with every weight, also after the stop, as the lag is learned from that', () => {
      machine = stoppedAt(36);
      stops.hold();
      pourUpTo(40);

      // All but the first, as no coffee has flowed by then.
      expect(worked().length).toBe(200);
      expect(worked().at(-1)).toEqual(
        jasmine.objectContaining({
          target_weight: 36,
          residual_lag_time: 1,
          actual_scale_weight: 40,
          scaleType: ScaleType.DECENT,
        }),
      );
    });

    it('is not worked out where none is set, nor without a machine', () => {
      stops.hold();
      pourUpTo(20);
      machine = { type: MOVE2, stop: null };
      stops.hold();
      pourUpTo(40);

      expect(told).toEqual([]);
      expect(worked()).toEqual([]);
      expect(stops.machineHasWeight).toBeFalse();
      expect(stops.isStoppedAtWeight()).toBeFalse();
    });

    it('is not worked out while the shot is still to come, nor while the scale shows no coffee yet', () => {
      machine = stoppedAt(36);
      stops.hold();
      isToCome = true;
      pourUpTo(20);
      [isToCome, settled] = [false, false];
      pourUpTo(40);
      expect(worked()).toEqual([]);

      settled = true;
      pourUpTo(41);
      expect(told).toEqual([['machine', 36, 40.2]]);
    });

    it('goes by the last weight of the brew while that ignores its scale', () => {
      machine = stoppedAt(36);
      stops.hold();
      pourUpTo(20);
      ignored = true;
      brew.at(10_100);
      stops.follow(250);
      expect(told).toEqual([]);
      expect(worked().at(-1).actual_scale_weight).toBe(20);

      ignored = false;
      stops.follow(250);
      expect(told).toEqual([['machine', 36, 250]]);
    });

    it('is held for the whole shot: another one counts once the brew goes on or begins anew', () => {
      machine = stoppedAt(36);
      stops.hold();
      machine = stoppedAt(20);
      pourUpTo(30);
      expect(told).toEqual([]);
      expect(stops.isStoppedAtWeight()).toBeTrue();

      stops.hold();
      weigh(30.2);
      expect(told).toEqual([['machine', 20, 30.2]]);
    });

    it('is taken back at once, and set again as well', () => {
      machine = stoppedAt(36);
      stops.hold();
      machine.stop = null;
      pourUpTo(38);
      expect(told).toEqual([]);
      expect(stops.isStoppedAtWeight()).toBeFalse();

      machine = stoppedAt(20);
      weigh(38.2);
      expect(told).toEqual([['machine', 36, 38.2]]);
    });

    it('stops no other machine, as of another method that is chosen in the shot', () => {
      machine = stoppedAt(36, XENIA);
      stops.hold();
      machine = stoppedAt(30, MOVE2);
      pourUpTo(40);
      expect(told).toEqual([]);

      machine = undefined;
      weigh(40.2);
      expect(told).toEqual([]);
    });

    it('comes with a machine that was not there at the start, once the scale is read anew', () => {
      stops.hold();
      machine = stoppedAt(36);
      pourUpTo(20);
      expect(worked()).toEqual([]);

      stops.holdIfNone();
      machine = stoppedAt(30);
      stops.holdIfNone();
      pourUpTo(40);
      expect(told).toEqual([['machine', 36, 33.8]]);
    });

    it('is none any more for a machine without one, though its scale is read anew', () => {
      machine = { type: MOVE2, stop: null };
      stops.hold();
      machine = stoppedAt(36);
      stops.holdIfNone();
      pourUpTo(40);

      expect(told).toEqual([]);
    });

    it('goes with the recording', () => {
      machine = stoppedAt(36);
      stops.hold();
      expect(stops.machineHasWeight).toBeTrue();

      stops.forget();
      expect(stops.machineHasWeight).toBeFalse();
    });

    it('is that of no program', () => {
      machine = stoppedAt(36);
      stops.hold();
      name('P1', { grams: 30, lag: 1, ahead: true });

      expect(told).toEqual([]);
      expect(stops.program).toBeUndefined();
      expect(stops.programWeight).toBeUndefined();
    });
  });

  describe('of the barista mode', () => {
    beforeEach(() => (barista = true));

    it('comes with the program that the machine names, and with its lag', () => {
      machine = stoppedAt(50, SANREMO_YOU);
      stops.hold();
      pourUpTo(10);
      expect(worked()).toEqual([]);
      expect(stops.program).toBeUndefined();
      expect(stops.programWeight).toBeUndefined();

      name('P2', { grams: 36, lag: 2, ahead: true });
      pourUpTo(40);
      // 31.8 g + 2 g/s × (0.1 s + 2 s)
      expect(told).toEqual([
        ['named', 'P2'],
        ['machine', 36, 31.8],
      ]);
      expect(stops.program).toBe('P2');
      expect(stops.programWeight).toBe(36);
    });

    it('stays that of the first program, also with another one and a scale that is read anew', () => {
      name('P1', { grams: 36, lag: 1, ahead: true });
      name('M', { grams: 20, lag: 1, ahead: true });
      stops.hold();
      stops.holdIfNone();
      pourUpTo(40);

      expect(stops.program).toBe('P1');
      expect(told).toEqual([
        ['named', 'P1'],
        ['machine', 36, 33.8],
      ]);
    });

    it('is none for a shot that names no program, as from a place', () => {
      name(undefined, { grams: 36, lag: 1, ahead: true });
      stops.holdIfNone();
      pourUpTo(40);

      expect(told).toEqual([]);
      expect(stops.programWeight).toBeUndefined();
    });

    it('is 0 g for a program that is stopped at none, and unknown without a scale', () => {
      name('P3', null);
      pourUpTo(40);
      expect(told).toEqual([['named', 'P3']]);
      expect(stops.programWeight).toBe(0);

      hasScale = false;
      expect(stops.programWeight).toBeUndefined();
    });

    it('stops the shot whatever is set by then, but only a machine that is there', () => {
      name('P1', { grams: 36, lag: 1, ahead: true });
      machine.stop = null;
      expect(stops.isStoppedAtWeight()).toBeTrue();

      machine = undefined;
      expect(stops.isStoppedAtWeight()).toBeFalse();
    });

    it('goes with the recording, so the next shot has its own', () => {
      name('P1', { grams: 36, lag: 1, ahead: true });
      stops.forget();
      expect(stops.program).toBeUndefined();

      name('P2', { grams: 40, lag: 1, ahead: true });
      expect(stops.program).toBe('P2');
      expect(stops.programWeight).toBe(40);
    });
  });
});
