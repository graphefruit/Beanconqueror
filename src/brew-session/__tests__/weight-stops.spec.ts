import { signal, type WritableSignal } from '@angular/core';

import { ScaleType } from '../../classes/devices/types';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import type { StopProgram } from '../../stores/preparations/stop-weight-rules';
import { BARISTA_SERIES, BREW_FORM, type BrewMode } from '../brew-modes';
import type { BrewMachine } from '../machines/brew-machine';
import type { MachineChoice } from '../rules/machine-capabilities';
import type { WeightStopTarget } from '../rules/weight-stop';
import { WeightStops, type WeightStopsOptions } from '../weight-stops';
import { ESPRESSO, RecorderByHand, steady } from './recorder-by-hand';

const { SANREMO_YOU, METICULOUS, MOVE2, XENIA } = PreparationDeviceType;

/** One that is on, with an address, as the settings have it at first. */
const WEBHOOK = {
  active: true,
  url: 'https://hooks.example.com/stop',
  defaultTargetWeight: 0,
  predictiveMode: false,
  learnedLagTime: 0.5,
};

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
        choice?: MachineChoice;
      }
    | undefined;
  let webhook: typeof WEBHOOK | undefined;
  let beverage: number;
  let runs: boolean;
  let records: boolean;
  /** That of the old form, until a test makes it another one. */
  let mode: BrewMode;
  let mayStop: boolean;
  /** The settings let the brew end with the stop, without its last drips. */
  let endsWithStop: boolean;
  let isToCome: boolean;
  let ignored: boolean;
  let hasScale: boolean;
  let weighs: boolean;
  /** What the brew was told, in turn. */
  let told: unknown[][];
  let options: WeightStopsOptions;
  let stops: WeightStops;

  beforeEach(() => {
    brew = new RecorderByHand();
    machine = undefined;
    webhook = undefined;
    beverage = 0;
    runs = true;
    records = true;
    mode = { ...BREW_FORM, stopWeight: 'heldAtStart' };
    mayStop = true;
    endsWithStop = false;
    isToCome = false;
    ignored = false;
    hasScale = true;
    weighs = true;
    told = [];
    options = {
      machine: () => machine && part(),
      chosen: () =>
        machine && { type: machine.type, choice: machine.choice ?? {} },
      mode,
      runs: () => runs,
      records: () => records,
      webhook: () => webhook,
      beverage: () => beverage,
      shotIsToCome: () => isToCome,
      mayStopAt: () => mayStop,
      seconds: () => brew.seconds,
      ignored: () => ignored,
      hasScale: () => hasScale,
      weighs: () => weighs,
      scaleType: () => ScaleType.DECENT,
      recorder: brew.recorder,
    };
    stops = stopsOf(options);
  });

  const stopsOf = (asked: WeightStopsOptions) =>
    new WeightStops(asked, {
      due: (by, grams, weight) => {
        told.push([by, grams, weight]);
        if (by === 'machine') {
          // It is stopped once, see MachineLink.
          mayStop = false;
          runs = !endsWithStop;
        }
      },
      named: (program) => told.push(['named', program]),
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
    choice: { stopAtWeight: grams },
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
      stops.start();
      pourUpTo(40);

      // 33.8 g + 2 g/s × (0.1 s until the next reading + 1 s)
      expect(told).toEqual([['machine', 36, 33.8]]);
    });

    it('is reached with that very weight where the machine does not look ahead', () => {
      machine = {
        type: XENIA,
        stop: { grams: 36, lag: 1, ahead: false },
      };
      stops.start();
      pourUpTo(40);

      expect(told).toEqual([['machine', 36, 36]]);
    });

    it('is worked out with every weight, also after the stop, as the lag is learned from that', () => {
      machine = stoppedAt(36);
      stops.start();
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
      stops.start();
      pourUpTo(20);
      machine = { type: MOVE2, stop: null };
      stops.start();
      pourUpTo(40);

      expect(told).toEqual([]);
      expect(worked()).toEqual([]);
      expect(stops.isStoppedAtWeight()).toBeFalse();
    });

    it('is not worked out while the shot is still to come, nor while the scale shows no coffee yet', () => {
      // At 40 g the brew is 20 s old.
      Object.assign(mode, { cup: { ...BREW_FORM.cup, settleSeconds: 20 } });
      machine = stoppedAt(36);
      stops.start();
      isToCome = true;
      pourUpTo(20);
      isToCome = false;
      pourUpTo(41);
      expect(worked()).toEqual([]);

      pourUpTo(43);
      expect(told).toEqual([['machine', 36, 42]]);
    });

    it('goes by the last weight of the brew while that ignores its scale', () => {
      machine = stoppedAt(36);
      stops.start();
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
      stops.start();
      machine = stoppedAt(20);
      pourUpTo(30);
      expect(told).toEqual([]);
      expect(stops.isStoppedAtWeight()).toBeTrue();

      stops.resume();
      weigh(30.2);
      expect(told).toEqual([['machine', 20, 30.2]]);
    });

    it('is taken back at once, and set again as well', () => {
      machine = stoppedAt(36);
      stops.start();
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
      stops.start();
      machine = stoppedAt(30, MOVE2);
      pourUpTo(40);
      expect(told).toEqual([]);

      machine = undefined;
      weigh(40.2);
      expect(told).toEqual([]);
    });

    it('comes with a machine that was not there at the start, once the scale is read anew', () => {
      stops.start();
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
      stops.start();
      machine = stoppedAt(36);
      stops.holdIfNone();
      pourUpTo(40);

      expect(told).toEqual([]);
    });

    it('goes with the recording', () => {
      machine = stoppedAt(36);
      stops.start();
      expect(stops.isStoppedAtWeight()).toBeTrue();

      stops.forget();
      expect(stops.isStoppedAtWeight()).toBeFalse();
    });

    it('is that of no program', () => {
      machine = stoppedAt(36);
      stops.start();
      name('P1', { grams: 30, lag: 1, ahead: true });

      expect(told).toEqual([]);
      expect(stops.program).toBeUndefined();
      expect(stops.programWeight).toBeUndefined();
    });
  });

  describe('of a plan, which has another weight only once its field is left,', () => {
    beforeEach(() => {
      Object.assign(mode, BREW_FORM);
      machine = stoppedAt(36);
      stops.start();
      pourUpTo(20);
    });

    it('is the one that it has by now', () => {
      machine = stoppedAt(30);
      pourUpTo(40);

      expect(told).toEqual([['machine', 30, 27.8]]);
    });

    it('stops the shot at once where the cup is over it already', () => {
      machine = stoppedAt(15);
      weigh(20.2);

      expect(told).toEqual([['machine', 15, 20.2]]);
    });

    it('comes into a shot that has begun without one', () => {
      machine = { type: MOVE2, stop: null };
      stops.start();
      weigh(20.2);
      expect(stops.isStoppedAtWeight()).toBeFalse();

      machine = stoppedAt(30);
      expect(stops.isStoppedAtWeight()).toBeTrue();
      pourUpTo(40);
      expect(told).toEqual([['machine', 30, 27.8]]);
    });

    it('is taken back at once, and another one set again', () => {
      machine.stop = null;
      pourUpTo(38);
      expect(told).toEqual([]);

      machine = stoppedAt(45);
      pourUpTo(50);
      expect(told).toEqual([['machine', 45, 42.8]]);
    });

    it('keeps the lag of the program that brews, whatever is chosen for the next shot', () => {
      machine.stop = { grams: 30, lag: 3, ahead: true };
      pourUpTo(40);

      expect(told).toEqual([['machine', 30, 27.8]]);
    });

    it('is that of the stop once that has gone out, as the lag is learned from what drips after it', () => {
      pourUpTo(34);
      expect(told.length).toBe(1);

      machine = stoppedAt(50);
      pourUpTo(38);
      expect(worked().at(-1).target_weight).toBe(36);

      mayStop = true;
      stops.resume();
      pourUpTo(50);
      expect(told.slice(1)).toEqual([['machine', 50, 47.8]]);
    });

    it('stops no other machine, as of another method that is chosen in the shot', () => {
      machine = stoppedAt(30, XENIA);
      pourUpTo(40);
      expect(told).toEqual([]);

      machine = { type: MOVE2, stop: null };
      stops.start();
      machine = stoppedAt(30, XENIA);
      weigh(40.2);
      expect(told).toEqual([]);
    });

    it('is seen as soon as it is set', () => {
      const at = signal(machine);
      stops = stopsOf({
        ...options,
        machine: () => {
          machine = at();
          return options.machine();
        },
      });
      stops.start();
      expect(stops.stopsAt()).toEqual({ grams: 36, by: 'machine' });

      at.set(stoppedAt(30));
      expect(stops.stopsAt()).toEqual({ grams: 30, by: 'machine' });
    });

    it('leaves nothing to learn for a webhook that was called before it', () => {
      webhook = { ...WEBHOOK, predictiveMode: true };
      beverage = 24;
      machine = { type: MOVE2, stop: null };
      stops.start();
      pourUpTo(26);
      expect(told.map(([by]) => by)).toEqual(['webhook']);

      machine = stoppedAt(40);
      pourUpTo(30);
      expect(stops.takeLesson()).toBeUndefined();
    });
  });

  describe('of the webhook', () => {
    const called = () => told.filter(([by]) => by === 'webhook');

    beforeEach(() => {
      webhook = WEBHOOK;
      beverage = 36;
    });

    it('is the one that was typed before the start, whatever stands in its place by then', () => {
      stops.start();
      beverage = 12;
      pourUpTo(40);

      expect(told).toEqual([['webhook', 36, 36]]);
      expect(stops.webhookWeight).toBe(36);
      // Only a prediction writes something into the graph.
      expect(worked()).toEqual([]);
    });

    it('is that of its settings where none was typed, and none without either', () => {
      beverage = 0;
      stops.start();
      pourUpTo(20);
      expect(stops.webhookWeight).toBe(0);

      webhook = { ...WEBHOOK, defaultTargetWeight: 30 };
      stops.start();
      pourUpTo(40);
      expect(told).toEqual([['webhook', 30, 30]]);
    });

    it('is reached ahead of it by the lag that is set, half a second at first', () => {
      webhook = {
        ...WEBHOOK,
        predictiveMode: true,
        learnedLagTime: undefined,
      };
      stops.start();
      pourUpTo(40);

      // 34.8 g + 2 g/s × (0.1 s + 0.5 s)
      expect(told).toEqual([['webhook', 36, 34.8]]);
      // From there on the lag is learned from what is in the cup.
      expect(worked().at(-1)).toEqual(
        jasmine.objectContaining({
          target_weight: 36,
          residual_lag_time: 0.5,
          actual_scale_weight: 34.8,
        }),
      );
    });

    it('is called once in a brew, also when that goes on, and again in the next one', () => {
      stops.start();
      pourUpTo(40);
      stops.resume();
      pourUpTo(42);
      expect(called().length).toBe(1);

      stops.forget();
      // The graph marks it until the next start.
      expect(stops.webhookWeight).toBe(36);
      stops.start();
      weigh(43);
      expect(called().length).toBe(2);
    });

    it('is not reached while the clock stands', () => {
      stops.start();
      runs = false;
      pourUpTo(40);

      expect(told).toEqual([]);
    });

    it('is none in the barista mode', () => {
      Object.assign(mode, BARISTA_SERIES);
      stops.start();
      pourUpTo(40);

      expect(stops.webhookWeight).toBe(0);
      expect(told).toEqual([]);
    });

    describe('beside a machine', () => {
      it('that the app stops at a weight is none, before the start as well', () => {
        machine = stoppedAt(38);
        records = false;
        expect(stops.webhookAsSet()).toBe(0);

        records = true;
        stops.start();
        pourUpTo(40);
        expect(told).toEqual([['machine', 38, 35.8]]);
      });

      it('that ends its shots itself is none, also when that comes only after the start', () => {
        stops.start();
        machine = { type: METICULOUS, stop: null };
        expect(stops.machineEndsShot()).toBeTrue();
        pourUpTo(40);

        expect(told).toEqual([]);
      });

      it('that runs a script of its own at its weight is the one that ends the shot', () => {
        machine = {
          type: XENIA,
          stop: { grams: 30, lag: 1, ahead: false },
          choice: {
            scriptStartId: 1,
            scriptAtWeightReachedId: 5,
            scriptAtWeightReachedNumber: 30,
          },
        };
        stops.start();
        pourUpTo(40);

        expect(told).toEqual([
          ['machine', 30, 30],
          ['webhook', 36, 36],
        ]);
      });

      it('goes by what is held for the shot: a weight that is set only then stops the next one', () => {
        machine = { type: MOVE2, stop: null };
        stops.start();
        machine = stoppedAt(38);
        expect(stops.machineEndsShot()).toBeFalse();
        pourUpTo(40);
        expect(told).toEqual([['webhook', 36, 36]]);

        // Once the brew is over, the next one counts.
        records = false;
        expect(stops.machineEndsShot()).toBeTrue();
      });

      it('has nothing to end any more where the stop of the machine has ended the brew', () => {
        machine = {
          type: XENIA,
          stop: { grams: 36, lag: 1, ahead: false },
        };
        endsWithStop = true;
        stops.start();
        pourUpTo(40);

        expect(told).toEqual([['machine', 36, 36]]);
      });
    });

    describe('is not reached by a cup', () => {
      /** Before the first drop. */
      const putCupOf = (grams: number) =>
        [1, 2, 3].forEach((_, i) => {
          brew.at(i * 100);
          weigh(grams);
        });

      it('that is put on the scale while the shot is still to come, but by its coffee', () => {
        isToCome = true;
        stops.start();
        putCupOf(250);
        // It is tared, but shows for a moment longer.
        isToCome = false;
        putCupOf(250);
        expect(told).toEqual([]);

        [0, 0, 0, 20, 35.9].forEach((grams) => weigh(grams));
        expect(told).toEqual([]);
        weigh(36.1);
        expect(told).toEqual([['webhook', 36, 36.1]]);
      });

      it('either that nobody has weighed by the time the shot begins', () => {
        isToCome = true;
        stops.start();
        isToCome = false;
        putCupOf(250);

        expect(told).toEqual([]);
      });

      it('but at once by one where the brew has begun with the tap', () => {
        stops.start();
        weigh(250);

        expect(told).toEqual([['webhook', 36, 250]]);
      });
    });
  });

  describe('is shown', () => {
    /** What is set by now, as a view follows it. */
    let set: WritableSignal<{ at?: typeof machine; beverage?: number }>;

    beforeEach(() => {
      set = signal({});
      stops = stopsOf({
        ...options,
        machine: () => {
          machine = set().at;
          return options.machine();
        },
        chosen: () => {
          machine = set().at;
          return options.chosen();
        },
        beverage: () => set().beverage ?? 0,
      });
    });

    it('as it is set before the start, and then as it is held until the recording is thrown away', () => {
      expect(stops.stopsAt()).toBeNull();
      set.set({ at: stoppedAt(36) });
      expect(stops.stopsAt()).toEqual({ grams: 36, by: 'machine' });

      stops.start();
      set.set({ at: stoppedAt(40) });
      expect(stops.stopsAt()).toEqual({ grams: 36, by: 'machine' });
      stops.resume();
      expect(stops.stopsAt()).toEqual({ grams: 40, by: 'machine' });

      set.set({ at: stoppedAt(42) });
      stops.forget();
      expect(stops.stopsAt()).toEqual({ grams: 42, by: 'machine' });
    });

    it('as none once it is taken back in the shot, or its machine is gone', () => {
      set.set({ at: stoppedAt(36) });
      stops.start();
      expect(stops.stopsAt()).not.toBeNull();
      set.set({ at: { type: MOVE2, stop: null } });
      expect(stops.stopsAt()).toBeNull();
      set.set({});
      expect(stops.stopsAt()).toBeNull();
    });

    it('as that of the webhook where no machine ends the shot', () => {
      webhook = WEBHOOK;
      set.set({ beverage: 38 });
      expect(stops.stopsAt()).toEqual({ grams: 38, by: 'webhook' });

      // The live amount takes the place of what was typed.
      stops.start();
      set.set({ beverage: 12.5 });
      expect(stops.stopsAt()).toEqual({ grams: 38, by: 'webhook' });

      set.set({ at: { type: METICULOUS, stop: null } });
      expect(stops.stopsAt()).toBeNull();
    });

    describe('as it was at the stop once the shot is over,', () => {
      const stop = () => {
        runs = false;
        records = false;
        stops.stop();
      };

      it('also where the weight of its machine is cleared or another method chosen for the next one', () => {
        set.set({ at: stoppedAt(36) });
        stops.start();
        stop();
        for (const at of [
          { type: MOVE2, stop: null },
          stoppedAt(40, XENIA),
          undefined,
        ]) {
          set.set({ at });
          expect(stops.stopsAt()).toEqual({ grams: 36, by: 'machine' });
        }
      });

      it('also where a machine that ends the shot is chosen after a stop by the webhook', () => {
        webhook = WEBHOOK;
        set.set({ at: { type: MOVE2, stop: null }, beverage: 38 });
        stops.start();
        stop();
        for (const at of [stoppedAt(40), { type: METICULOUS, stop: null }]) {
          set.set({ at, beverage: 37.6 });
          expect(stops.stopsAt()).toEqual({ grams: 38, by: 'webhook' });
        }
      });

      it('as none where it was taken back in the shot', () => {
        set.set({ at: stoppedAt(36) });
        stops.start();
        set.set({ at: { type: MOVE2, stop: null } });
        stop();
        set.set({ at: stoppedAt(36) });

        expect(stops.stopsAt()).toBeNull();
      });

      it('as that of the stop also where the weight was changed without a signal, as the old form does', () => {
        stops = stopsOf(options);
        machine = stoppedAt(36);
        stops.start();
        expect(stops.stopsAt()).toEqual({ grams: 36, by: 'machine' });
        machine.stop = null;
        expect(stops.stopNow()).toBeNull();
        stop();

        expect(stops.stopsAt()).toBeNull();
      });

      it('until the brew goes on or is thrown away', () => {
        set.set({ at: stoppedAt(36) });
        stops.start();
        stop();
        set.set({ at: stoppedAt(40) });
        stops.resume();
        expect(stops.stopsAt()).toEqual({ grams: 40, by: 'machine' });

        stop();
        set.set({ at: stoppedAt(42) });
        expect(stops.stopsAt()).toEqual({ grams: 40, by: 'machine' });
        stops.forget();
        expect(stops.stopsAt()).toEqual({ grams: 42, by: 'machine' });

        stops.start();
        stop();
        set.set({ at: stoppedAt(44) });
        stops.start();
        expect(stops.stopsAt()).toEqual({ grams: 44, by: 'machine' });
      });
    });

    it('as that of its program for a barista shot, once the machine has named that', () => {
      Object.assign(mode, BARISTA_SERIES);
      webhook = WEBHOOK;
      set.set({ at: { type: SANREMO_YOU, stop: null }, beverage: 38 });
      expect(stops.stopsAt()).toBeNull();

      stops.start();
      name('P2', { grams: 40, lag: 1, ahead: true });
      expect(stops.stopsAt()).toEqual({ grams: 40, by: 'machine' });
    });

    it('as the same object while it is the same weight, so that nothing renders anew', () => {
      set.set({ at: stoppedAt(36) });
      const before = stops.stopsAt();
      set.set({ at: stoppedAt(36), beverage: 30 });
      expect(stops.stopsAt()).toBe(before);
    });
  });

  describe('of the barista mode', () => {
    beforeEach(() => Object.assign(mode, BARISTA_SERIES));

    it('comes with the program that the machine names, and with its lag', () => {
      machine = stoppedAt(50, SANREMO_YOU);
      stops.start();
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
      stops.start();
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

  describe('teach the lag', () => {
    /** 2 g/s up to the target, and what is in the cup in the end. */
    const pourInto = (grams: number) => {
      pourUpTo(36);
      brew.at(10_000);
      weigh(grams);
    };

    describe('of the webhook', () => {
      beforeEach(() => {
        webhook = { ...WEBHOOK, predictiveMode: true, learnedLagTime: 0.5 };
        beverage = 36;
        stops.start();
      });

      it('from what the scale has weighed last, once for each recording', () => {
        pourInto(38);
        const { lag, ...lesson } = stops.takeLesson();
        expect(lesson).toEqual({ used: 0.5, of: 'webhook' });
        // 2 g more than wanted at 2 g/s are a second, and it goes half way.
        expect(lag).toBe(1);
        // It goes on as the same recording.
        stops.resume();
        expect(stops.takeLesson()).toBeUndefined();

        brew.throwAway();
        stops.start();
        pourInto(38);
        expect(stops.takeLesson()?.lag).toBe(1);
      });

      it('also from one that was stopped before, until its weight has stopped it', () => {
        pourUpTo(10);
        expect(stops.takeLesson()).toBeUndefined();
        stops.resume();
        pourInto(38);
        expect(stops.takeLesson()?.lag).toBe(1);
      });

      it('not where the scale was away at its stop, nor after that', () => {
        pourInto(38);
        weighs = false;
        expect(stops.takeLesson()).toBeUndefined();
        weighs = true;
        expect(stops.takeLesson()).toBeUndefined();
      });

      it('not from one that is stored, whose shot has taught it when it was brewed', () => {
        pourInto(38);
        stops.noteAsTaught(brew.recorder.flow);
        expect(stops.takeLesson()).toBeUndefined();
      });

      it('not where it was not called', () => {
        pourUpTo(20);
        expect(stops.takeLesson()).toBeUndefined();
      });

      it('not from one in which the app held a weight for a machine as well', () => {
        machine = {
          type: XENIA,
          stop: { grams: 30, lag: 1, ahead: false },
          choice: {
            scriptStartId: 1,
            scriptAtWeightReachedId: 5,
            scriptAtWeightReachedNumber: 30,
          },
        };
        stops.start();
        pourInto(38);
        expect(told.map(([by]) => by)).toEqual(['machine', 'webhook']);
        expect(stops.takeLesson()).toBeUndefined();
      });

      it('not once it looks ahead no more', () => {
        pourInto(38);
        webhook = { ...webhook, predictiveMode: false };
        expect(stops.takeLesson()).toBeUndefined();
      });

      it('not without a weight in the recording', () => {
        pourInto(38);
        brew.recorder.flow.weight = [];
        expect(stops.takeLesson()).toBeUndefined();
      });
    });

    it('of its program from a barista shot, from the last weight that was worked out', () => {
      Object.assign(mode, BARISTA_SERIES);
      stops.start();
      name('P2', { grams: 36, lag: 1, ahead: true });
      brew.at(7000);
      pourUpTo(33);
      pourInto(38);
      expect(stops.takeLesson()).toEqual(
        jasmine.objectContaining({ of: 'machine', used: 1 }),
      );
      expect(stops.takeLesson()).toBeUndefined();
    });

    it('not from a shot that the app stops in the form, as nobody learns there yet', () => {
      machine = stoppedAt(36);
      stops.start();
      pourInto(38);
      expect(told.map(([by]) => by)).toEqual(['machine']);
      expect(stops.takeLesson()).toBeUndefined();
    });
  });
});
