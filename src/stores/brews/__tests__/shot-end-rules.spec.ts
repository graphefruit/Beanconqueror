import {
  IBrewPressureFlow,
  IBrewRealtimeWaterFlow,
  IBrewWeightFlow,
} from '../../../classes/brew/brewFlow';
import {
  BrewWithMachine,
  followPressure,
  hasShotEndedByPressure,
  hasShotEndedByWeight,
  heaviestCup,
  isOverWithMachine,
  machineFlow,
  NEVER_WENT_ON,
  NO_WEIGHT,
  PressureCourse,
  ShotEndByWeight,
  shotEndMinimumWeight,
} from '../shot-end-rules';

const weights = (...values: number[]) =>
  values.map((actual_weight) => ({ actual_weight }) as IBrewWeightFlow);
const flows = (...values: number[]) =>
  values.map((flow_value) => ({ flow_value }) as IBrewRealtimeWaterFlow);
const pressures = (...values: number[]) =>
  values.map((actual_pressure) => ({ actual_pressure }) as IBrewPressureFlow);
const repeat = (value: number, count: number) =>
  Array.from({ length: count }, () => value);

describe('shot end rules', () => {
  describe('shotEndMinimumWeight', () => {
    it('takes the dose for a 1:1 ratio', () => {
      expect(shotEndMinimumWeight(18, false, 40)).toBe(18);
    });

    it('takes 5 g without a dose', () => {
      expect(shotEndMinimumWeight(0, false, undefined)).toBe(5);
      expect(shotEndMinimumWeight(undefined, false, undefined)).toBe(5);
    });

    it('takes 90 % of the program weight in barista mode', () => {
      expect(shotEndMinimumWeight(18, true, 40)).toBe(36);
    });

    it('takes 10 g in barista mode without a program weight', () => {
      expect(shotEndMinimumWeight(18, true, undefined)).toBe(10);
    });
  });

  describe('heaviestCup', () => {
    const heaviest = (...values: number[]) =>
      values.reduce(heaviestCup, NO_WEIGHT);

    it('is the most that the cup has held, also once it is lifted', () => {
      expect(heaviest(...repeat(0, 20), 12, 36.2, 36, -84)).toBe(36.2);
    });

    it('skips the first 15 readings, with which some scales still show the cup', () => {
      expect(heaviest(...repeat(36, 15))).toBe(NO_WEIGHT);
      expect(heaviest(...repeat(36, 15), ...repeat(0, 35))).toBe(0);
      expect(heaviest(...repeat(0, 15), 36, ...repeat(0, 34))).toBe(36);
    });

    it('passes over what a damaged file has in place of a weight', () => {
      const damaged = [Number.NaN, undefined, 'none' as unknown as number];
      expect(heaviest(...repeat(0, 15), 12, ...damaged)).toBe(12);
      expect(heaviest(...repeat(0, 15), ...damaged, 36)).toBe(36);
    });
  });

  describe('hasShotEndedByWeight', () => {
    const RULE: ShotEndByWeight = {
      stopOnSteadyWeight: true,
      minFlow: 0.5,
      brewTime: 30,
      wentOn: NEVER_WENT_ON,
      heaviest: 36,
      minimumWeight: 36,
      endsBelowMinimumWeight: () => false,
    };
    const shot = weights(...repeat(0, 20), ...repeat(36, 40));
    const dried = flows(...repeat(2, 59), 0.5);

    it('ends once the cup holds the minimum and the flow dried up', () => {
      expect(hasShotEndedByWeight(shot, dried, RULE)).toBeTrue();
    });

    it('keeps running while the flow is above the minimum flow', () => {
      expect(
        hasShotEndedByWeight(shot, flows(...repeat(2, 60)), RULE),
      ).toBeFalse();
    });

    it('keeps running when stopping on a steady weight is off', () => {
      expect(
        hasShotEndedByWeight(shot, dried, {
          ...RULE,
          stopOnSteadyWeight: false,
        }),
      ).toBeFalse();
    });

    it('waits for 50 readings and 5 s of brew time', () => {
      expect(hasShotEndedByWeight(shot.slice(0, 49), dried, RULE)).toBeFalse();
      expect(
        hasShotEndedByWeight(shot, dried, { ...RULE, brewTime: 5 }),
      ).toBeFalse();
    });

    it('asks whether it may end below the minimum weight', () => {
      const light = { ...RULE, heaviest: 35.9 };
      const endsBelow = jasmine.createSpy('endsBelow').and.returnValue(true);

      expect(
        hasShotEndedByWeight(shot, dried, {
          ...light,
          endsBelowMinimumWeight: endsBelow,
        }),
      ).toBeTrue();
      expect(hasShotEndedByWeight(shot, dried, light)).toBeFalse();
      expect(endsBelow).toHaveBeenCalledTimes(1);
    });

    it('does not ask when the minimum weight was reached', () => {
      const endsBelow = jasmine.createSpy('endsBelow');

      hasShotEndedByWeight(shot, dried, {
        ...RULE,
        endsBelowMinimumWeight: endsBelow,
      });

      expect(endsBelow).not.toHaveBeenCalled();
    });

    it('is not reached before there was a weight that counts, whatever the minimum is', () => {
      const none = { ...RULE, heaviest: NO_WEIGHT, minimumWeight: 0 };

      expect(hasShotEndedByWeight(shot, dried, none)).toBeFalse();
    });

    it('ignores the flow of the first 25 readings', () => {
      expect(
        hasShotEndedByWeight(shot, flows(...repeat(0, 25)), RULE),
      ).toBeFalse();
      expect(
        hasShotEndedByWeight(shot, flows(...repeat(0, 26)), RULE),
      ).toBeTrue();
    });
  });

  describe('followPressure', () => {
    /** Where the pressure stands after these values of a brew. */
    const after = (thresholdBar: number, ...bars: number[]) =>
      bars.reduce<PressureCourse>(
        (course, bar) => followPressure(course, bar, thresholdBar),
        'toRise',
      );

    it('takes only more than the threshold for a rise', () => {
      expect(after(2, 0, 0.99, 1, 2, 0)).toBe('toRise');
      expect(after(2, 1, 2.1)).toBe('risen');
    });

    it('takes 1 bar at least for it, however low the threshold is', () => {
      expect(after(0.1, 0.2, 0.99, 0)).toBe('toRise');
      expect(after(0.1, 1)).toBe('risen');
    });

    it('goes on with the rise while the pressure falls to 1 bar', () => {
      expect(after(2, 9, 2, 1)).toBe('risen');
    });

    it('is gone below 1 bar, until it is above the threshold again', () => {
      expect(after(2, 9, 0.99)).toBe('gone');
      expect(after(2, 9, 0, 1, 2)).toBe('gone');
      expect(after(2, 9, 0, 1, 2.1)).toBe('risen');
    });
  });

  describe('hasShotEndedByPressure', () => {
    const RULE = {
      active: true,
      thresholdBar: 2,
      brewTime: 30,
      course: 'risen',
    } as const;

    it('ends when the pressure fell to the threshold after a shot', () => {
      expect(
        hasShotEndedByPressure(pressures(...repeat(9, 99), 2), RULE),
      ).toBeTrue();
    });

    it('keeps running above the threshold', () => {
      expect(
        hasShotEndedByPressure(pressures(...repeat(9, 99), 2.1), RULE),
      ).toBeFalse();
    });

    it('keeps running until the pressure has risen', () => {
      expect(
        hasShotEndedByPressure(pressures(...repeat(9, 99), 2), {
          ...RULE,
          course: 'toRise',
        }),
      ).toBeFalse();
    });

    it('ends without any pressure, but not with one that rises again after that', () => {
      const [gone, rising] = [0.5, 2].map((bar) =>
        hasShotEndedByPressure(pressures(9, 0, bar), {
          ...RULE,
          course: 'gone',
        }),
      );
      expect([gone, rising]).toEqual([true, false]);
    });

    it('waits for 10 s of brew time, however few readings there are by then', () => {
      const shot = pressures(9, 1);

      expect(
        hasShotEndedByPressure(shot, { ...RULE, brewTime: 10 }),
      ).toBeFalse();
      expect(
        hasShotEndedByPressure(shot, { ...RULE, brewTime: 11 }),
      ).toBeTrue();
      expect(hasShotEndedByPressure([], RULE)).toBeFalse();
    });

    it('waits for 10 s of pressure where that began later than the clock', () => {
      const [first, last] = pressures(9, 1);
      const shot = [{ ...first, brew_time: '30.04' }, last];

      expect(
        hasShotEndedByPressure(shot, { ...RULE, brewTime: 39 }),
      ).toBeFalse();
      expect(
        hasShotEndedByPressure(shot, { ...RULE, brewTime: 40 }),
      ).toBeTrue();
    });

    it('keeps running when stopping by pressure is off', () => {
      expect(
        hasShotEndedByPressure(pressures(...repeat(9, 99), 1), {
          ...RULE,
          active: false,
        }),
      ).toBeFalse();
    });

    it('looks at no pressure but the last one, however long the brew runs', () => {
      const read = jasmine.createSpy('read').and.returnValue(9);
      const before = Object.defineProperty({}, 'actual_pressure', {
        get: read,
      }) as IBrewPressureFlow;
      const long = Array.from({ length: 5000 }, () => before);
      expect(
        hasShotEndedByPressure([...long, ...pressures(2)], RULE),
      ).toBeTrue();
      expect(read).not.toHaveBeenCalled();
    });
  });

  describe('isOverWithMachine', () => {
    const cup = repeat(20, 41);
    const FLOWS = repeat(2, 60);
    /** While coffee still flows into a cup on a scale, but for what is different. */
    const isOver = (
      last: readonly number[],
      different: Partial<BrewWithMachine> = {},
      flowing = FLOWS,
    ) =>
      isOverWithMachine(weights(...last), flows(...flowing), {
        machineIsDone: true,
        running: true,
        weighed: true,
        quietMs: 0,
        minFlow: 0.5,
        brewTime: 30,
        wentOn: NEVER_WENT_ON,
        ...different,
      });

    it('waits until the machine is done, whatever shows by then', () => {
      for (const different of [{}, { weighed: false }, { quietMs: 5000 }]) {
        expect(isOver([], different)).toBeTrue();
        expect(isOver([], { ...different, machineIsDone: false })).toBeFalse();
      }
    });

    it('ends no brew a second time', () => {
      expect(isOver([], { running: false })).toBeFalse();
      expect(isOver(cup, { weighed: false, running: false })).toBeFalse();
    });

    it('ends at once where no scale weighs, or none any more', () => {
      expect(isOver([], { weighed: false })).toBeTrue();
      expect(isOver(cup, { weighed: false })).toBeTrue();
    });

    it('ends without any weight', () => {
      expect(isOver([])).toBeTrue();
    });

    it('ends when the scale was tared', () => {
      expect(isOver([...cup, 0])).toBeTrue();
      expect(isOver([...cup, 0.5])).toBeTrue();
    });

    it('ends when the weight dropped to -2 g', () => {
      expect(isOver([...cup, -2])).toBeTrue();
    });

    it('ends when the scale has said nothing for five seconds', () => {
      expect(isOver(cup, { quietMs: 4999 })).toBeFalse();
      expect(isOver(cup, { quietMs: 5000 })).toBeTrue();
      expect(isOver([20], { quietMs: 5000 })).toBeTrue();
    });

    it('ends when nothing flows any more, however little is in the cup', () => {
      const little = repeat(4, 50);
      const dry = [...FLOWS, 0.5];
      expect(isOver(little, {}, dry)).toBeTrue();
      expect(isOver(little, { minFlow: 0.4 }, dry)).toBeFalse();
      expect(isOver(little, { brewTime: 5 }, dry)).toBeFalse();
      expect(isOver(little.slice(1), {}, dry)).toBeFalse();
    });

    it('keeps running while the cup holds the shot', () => {
      expect(isOver([...cup, 0.6])).toBeFalse();
      expect(isOver([...cup, -1])).toBeFalse();
    });

    it('keeps running with 40 weights or fewer', () => {
      expect(isOver([...repeat(20, 39), 0])).toBeFalse();
    });
  });

  describe('machineFlow', () => {
    it('takes a measured flow', () => {
      expect(machineFlow(3.7)).toBe(3.7);
    });

    it('takes none for 0, null or undefined', () => {
      expect(machineFlow(0)).toBeUndefined();
      expect(machineFlow(null)).toBeUndefined();
      expect(machineFlow(undefined)).toBeUndefined();
    });
  });
});
