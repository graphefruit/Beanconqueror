import { signal } from '@angular/core';

import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { ScaleType } from '../../../../classes/devices/types';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIHelper } from '../../../../services/uiHelper';
import { itKnownWrong } from '../../../../test-utils/known-wrong';
import { FlowSeriesBuffer } from '../../graph/flow-series-buffer';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

/**
 * The flow the graph draws and stores from the scale weights: the flow per
 * second and the realtime flow, the automatic first drip of an espresso and
 * the decision when brew by weight stops the shot.
 */
describe('BrewBrewingGraphComponent flow from scale weights', () => {
  const SAMPLE_MS = 100;

  let component: BrewBrewingGraphComponent;
  let settings: Settings;
  let preparation: Preparation;
  let data: Brew;
  let scaleType: ScaleType;
  let start: number;
  let lastWeight: number;
  let brewComponent: {
    timer: { showDripTimer: boolean };
    choosenPreparation: Preparation;
    getTime: () => number;
    firstDripDetected: jasmine.Spy;
  };

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 0, 1, 8, 0, 0));
    start = Date.now();
    lastWeight = 0;
    scaleType = ScaleType.DECENT;

    settings = new Settings();
    preparation = new Preparation();
    preparation.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;
    data = new Brew();
    brewComponent = {
      timer: { showDripTimer: false },
      choosenPreparation: preparation,
      getTime: () => Math.floor((Date.now() - start) / 1000),
      firstDripDetected: jasmine.createSpy('firstDripDetected'),
    };

    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        data,
        settings,
        baristamode: false,
        ignoreScaleWeight: false,
        flow_profile_raw: new BrewFlow(),
        flowProfileShown: signal(false),
        liveBuffer: new FlowSeriesBuffer(),
        flowProfileArr: [],
        flowProfileArrObjs: [],
        flowProfileArrCalculated: [],
        flowProfileTempAll: [],
        flowTime: undefined,
        flowSecondTick: 0,
        flowNCalculation: 0,
        startingFlowTime: start,
        bleManager: { getScale: () => ({ getScaleType: () => scaleType }) },
        uiHelper: Object.create(UIHelper.prototype),
        uiBrewHelper: Object.create(UIBrewHelper.prototype),
        changeDetectorRef: jasmine.createSpyObj('ChangeDetectorRef', [
          'markForCheck',
        ]),
        brewComponent,
      },
    );
    for (const method of [
      '__setScaleWeight',
      'pushFlowProfile',
      'pushBrewByWeight',
    ]) {
      Object.assign(component, { [method]: () => undefined });
    }
    Object.assign(component, { hasEspressoShotEnded: () => false });
  });

  afterEach(() => jasmine.clock().uninstall());

  /** A new brew on the same graph, as after a reset. */
  function startBrew(): void {
    start = Date.now();
    lastWeight = 0;
    Object.assign(component, {
      flow_profile_raw: new BrewFlow(),
      flowProfileArr: [],
      flowProfileArrObjs: [],
      flowProfileArrCalculated: [],
      flowProfileTempAll: [],
      flowTime: undefined,
      flowSecondTick: 0,
      flowNCalculation: 0,
      startingFlowTime: start,
    });
  }

  const raw = () => component['flow_profile_raw'];

  /** One scale reading every 100 ms, as the graph receives them. */
  function weigh(...weights: number[]): void {
    weighEvery(SAMPLE_MS, weights);
  }

  function weighEvery(ms: number, weights: number[]): void {
    for (const weight of weights) {
      jasmine.clock().tick(ms);
      component['__setFlowProfile']({
        actual: weight,
        old: lastWeight,
        smoothed: weight,
        oldSmoothed: lastWeight,
        notMutatedWeight: weight,
      });
      lastWeight = weight;
    }
  }

  const repeat = (value: number, count: number) =>
    Array.from({ length: count }, () => value);
  /** count readings rising by step from the last weight. */
  const rise = (step: number, count: number) =>
    Array.from(
      { length: count },
      (_, i) => Math.round((lastWeight + (i + 1) * step) * 100) / 100,
    );

  /** The flow per second stored for a brew second. */
  function flowOfSecond(second: number): number {
    const values = raw()
      .waterFlow.filter((entry) => entry.brew_time === String(second))
      .map((entry) => entry.value);
    expect(values.length)
      .withContext(`flow of second ${second}`)
      .toBeGreaterThan(0);
    return values[0];
  }

  /**
   * The flow stored for the third second: the brew rises steadily by step per
   * reading in the second before, so only the given readings make a change.
   */
  function flowAfterRise(
    step: number,
    readings: (weight: number) => number[],
  ): number {
    startBrew();
    weigh(...repeat(0, 9));
    weigh(...rise(step, 10));
    weigh(...readings(lastWeight));
    weigh(lastWeight);
    return flowOfSecond(2);
  }
  const steady = (step: number) => (weight: number) =>
    Array.from({ length: 10 }, (_, i) => weight + (i + 1) * step);

  describe('flow per second', () => {
    it('stores the flow of a second with a steady rise', () => {
      expect(flowAfterRise(0.5, steady(0.5))).toBeCloseTo(5, 5);
      expect(flowAfterRise(2, steady(2))).toBeCloseTo(20, 5);
    });

    it('stores 0 for a second without weight', () => {
      weigh(...repeat(0, 9), ...repeat(0, 10), 0);

      expect(flowOfSecond(1)).toBe(0);
    });

    it('stores 0 for a second in which the weight falls', () => {
      expect(
        flowAfterRise(1, (w) => [
          w + 1,
          w + 2,
          w + 3,
          w + 2,
          ...repeat(w + 2, 6),
        ]),
      ).toBe(0);
    });

    it('stores 0 for a second with a negative weight', () => {
      expect(
        flowAfterRise(1, (w) => [
          w + 1,
          w + 2,
          -1,
          ...steady(1)(w + 2).slice(0, 7),
        ]),
      ).toBe(0);
    });

    it('stores 0 for more than 100 g within a second', () => {
      expect(
        flowAfterRise(0.5, (w) => [...steady(0.5)(w).slice(0, 9), w + 106]),
      ).toBe(0);
      expect(
        flowAfterRise(0.5, (w) => [...steady(0.5)(w).slice(0, 9), w + 99]),
      ).toBeGreaterThan(0);
    });

    it('stores 0 for a filter brew whose weight stood still for half a second', () => {
      expect(
        flowAfterRise(1, (w) => [
          w + 1,
          w + 2,
          w + 3,
          w + 4,
          ...repeat(w + 4, 6),
        ]),
      ).toBe(0);
    });

    it('stores 0 for a filter brew gaining less than 0.5 g within a second, but not for an espresso', () => {
      // A scale with 5 readings a second, so the weight never stands still.
      const slowly = () => {
        startBrew();
        weighEvery(200, repeat(0, 4));
        weighEvery(200, [0.1, 0.2, 0.3, 0.4, 0.5]);
        weighEvery(200, [0.6, 0.7, 0.8, 0.9, 1, 1.1]);
        return flowOfSecond(2);
      };
      expect(slowly()).toBe(0);

      preparation.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
      expect(slowly()).toBeGreaterThan(0);
    });

    it('stores 0 for an implausible flow of 70 g/s or more', () => {
      expect(flowAfterRise(8, steady(8))).toBe(0);
      expect(flowAfterRise(7, steady(7))).toBe(0);
      expect(flowAfterRise(6.9, steady(6.9))).toBeCloseTo(69, 5);
      expect(flowAfterRise(6.5, steady(6.5))).toBeCloseTo(65, 5);
    });

    it('stores 0 for a filter brew gaining less than 0.5 g within a second of a scale with two readings a second', () => {
      const twoReadings = (gain: number) => {
        startBrew();
        weighEvery(500, [0, 0]);
        weighEvery(500, [gain, 2 * gain]);
        weighEvery(500, [3 * gain]);
        return flowOfSecond(1);
      };
      expect(twoReadings(0.2)).toBe(0);
      expect(twoReadings(1)).toBeGreaterThan(0);
    });

    it('lets a Lunar jump back by one reading without dropping the flow', () => {
      const jumpBack = (w: number) => [
        ...steady(1)(w).slice(0, 3),
        w + 2.9,
        ...steady(1)(w + 3).slice(0, 6),
      ];
      expect(flowAfterRise(1, jumpBack)).toBe(0);

      scaleType = ScaleType.LUNAR;
      expect(flowAfterRise(1, jumpBack)).toBeGreaterThan(0);
    });

    it('lets a Lunar stay one more reading at the weight it jumped back to', () => {
      scaleType = ScaleType.LUNAR;
      expect(
        flowAfterRise(1, (w) => [
          ...steady(1)(w).slice(0, 3),
          w + 2.9,
          w + 2.9,
          ...steady(1)(w + 3).slice(0, 5),
        ]),
      ).toBeGreaterThan(0);
    });
  });

  describe('realtime flow', () => {
    const realtime = () => raw().realtimeFlow.map((entry) => entry.flow_value);

    it('is the change of the smoothed weight over the last readings per second', () => {
      weigh(...repeat(0, 10), ...rise(0.3, 20));

      expect(realtime().slice(-1)[0]).toBeCloseTo(3, 5);
    });

    it('is 0 while the weight stands still', () => {
      weigh(...repeat(20, 15));

      expect(realtime().every((flow) => flow === 0)).toBeTrue();
    });

    itKnownWrong(
      'gives no endless flow when the weight changes between the first two readings',
      'stores Infinity, as the time between them counts as 0',
      () => {
        weigh(0, 0.5, 1);

        expect(realtime().every((flow) => Number.isFinite(flow))).toBeTrue();
      },
    );

    itKnownWrong(
      'stores no implausible flow of 70 g/s or more from a single wrong reading',
      'stores peaks over 100 g/s',
      () => {
        weigh(...repeat(0, 10), ...rise(0.2, 10), -162, ...rise(0.2, 15));

        expect(Math.max(...realtime())).toBeLessThan(70);
      },
    );
  });

  describe('first drip of an espresso', () => {
    beforeEach(() => {
      preparation.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
      settings.bluetooth_scale_first_drip_threshold = 0.5;
      settings.manage_parameters.coffee_first_drip_time = true;
      brewComponent.timer.showDripTimer = true;
    });

    it('is set when the weight reaches the threshold', () => {
      weigh(0, 0.2, 0.4);
      expect(brewComponent.firstDripDetected).not.toHaveBeenCalled();

      weigh(0.5);
      expect(brewComponent.firstDripDetected).toHaveBeenCalled();
    });

    it('is not set again once there is a first drip time', () => {
      data.coffee_first_drip_time = 4;

      weigh(0.6);

      expect(brewComponent.firstDripDetected).not.toHaveBeenCalled();
    });

    it('is set though the timer offers no first drip button, as the scale finds it', () => {
      brewComponent.timer.showDripTimer = false;

      weigh(0.6);

      expect(brewComponent.firstDripDetected).toHaveBeenCalled();
    });

    it('is not set on the barista page', () => {
      Object.assign(component, { baristamode: true });

      weigh(0.6);

      expect(brewComponent.firstDripDetected).not.toHaveBeenCalled();
    });

    it('is not set when the first drip field is turned off', () => {
      settings.manage_parameters.coffee_first_drip_time = false;

      weigh(0.6);

      expect(brewComponent.firstDripDetected).not.toHaveBeenCalled();
    });

    it('follows the first drip field of a preparation with its own parameters', () => {
      settings.manage_parameters.coffee_first_drip_time = false;
      preparation.use_custom_parameters = true;
      preparation.manage_parameters.coffee_first_drip_time = true;

      weigh(0.6);

      expect(brewComponent.firstDripDetected).toHaveBeenCalled();
    });

    it('is not set for a brew that is not an espresso', () => {
      preparation.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;

      weigh(0.6);

      expect(brewComponent.firstDripDetected).not.toHaveBeenCalled();
    });
  });

  describe('brew by weight', () => {
    const scale = { getScaleType: () => ScaleType.DECENT };

    beforeEach(() => {
      Object.assign(component, { flowNCalculation: 3 });
      raw().realtimeFlow = [{ flow_value: 3 } as never];
      // The last readings rise by 1 g each: 3 readings a second are 3 g/s.
      raw().weight = [
        { actual_weight: 29 },
        { actual_weight: 30 },
        { actual_weight: 31 },
      ] as never;
    });

    /** Whether the shot is stopped at the current weight of 32 g. */
    function stops(
      target: number,
      lag: number,
      predictive: boolean,
      weight = 32,
    ): boolean {
      return component['calculateBrewByWeight'](
        weight,
        lag,
        target,
        predictive,
        scale as never,
      );
    }

    it('stops when weight plus flow times the lag reaches the target', () => {
      // 32 g + 3 g/s × (1/3 s + 0.5 s) = 34.49 g
      expect(stops(34.4, 0.5, true)).toBeTrue();
      expect(stops(34.5, 0.5, true)).toBeFalse();
    });

    it('stops earlier with a longer lag time', () => {
      expect(stops(35, 0.5, true)).toBeFalse();
      expect(stops(35, 1, true)).toBeTrue();
    });

    it('stops at the target weight itself without the prediction', () => {
      expect(stops(32.1, 0.5, false)).toBeFalse();
      expect(stops(32, 0.5, false)).toBeTrue();
    });

    it('takes no jump of the weight for a flow', () => {
      raw().weight = [
        { actual_weight: 12 },
        { actual_weight: 12 },
        { actual_weight: 31 },
      ] as never;

      // 32 g + 3 g/s × (1/3 s + 0.5 s) = 34.49 g
      expect(stops(34.4, 0.5, true)).toBeTrue();
      expect(stops(34.5, 0.5, true)).toBeFalse();
    });

    it('goes by the weight alone right after a jump', () => {
      raw().weight = [{ actual_weight: 12 }, { actual_weight: 12 }] as never;

      expect(stops(32.1, 0.5, true)).toBeFalse();
      expect(stops(32, 0.5, true)).toBeTrue();
    });

    it('does not stop before there is any flow', () => {
      raw().realtimeFlow = [];

      expect(stops(10, 0.5, false)).toBeFalse();
    });

    it('does not stop within the first 6 seconds of barista mode', () => {
      Object.assign(component, { baristamode: true });
      jasmine.clock().tick(6000);
      expect(stops(10, 0.5, false)).toBeFalse();

      jasmine.clock().tick(1000);
      expect(stops(10, 0.5, false)).toBeTrue();
    });

    it('takes the last weight while the scale weight is ignored', () => {
      Object.assign(component, {
        ignoreScaleWeight: true,
        flowProfileTempAll: [{ weight: 30 }],
      });

      expect(stops(32, 0.5, false)).toBeFalse();
      expect(stops(30, 0.5, false)).toBeTrue();
    });
  });

  describe('espresso weights that cannot be right', () => {
    let resetSmoothedValue: jasmine.Spy;
    let setOldWeight: jasmine.Spy;

    beforeEach(() => {
      resetSmoothedValue = jasmine.createSpy('resetSmoothedValue');
      setOldWeight = jasmine.createSpy('setOldWeight');
    });

    function filtered(
      actual: number,
      before: number[],
      notMutatedWeight = actual,
    ) {
      Object.assign(component, {
        flowProfileTempAll: before.map((weight) => ({ weight })),
      });
      return component['mutateWeightAndSeeAnomalys'](
        {
          actual,
          old: before[before.length - 1] ?? 0,
          smoothed: actual,
          oldSmoothed: 0,
          notMutatedWeight,
        },
        { resetSmoothedValue, setOldWeight } as never,
        PREPARATION_STYLE_TYPE.ESPRESSO,
      );
    }

    it('keeps the last weight for a negative weight while the cup was not emptying', () => {
      expect(filtered(-25.9, [10, 11, 12], -25.9).actual).toBe(12);
      expect(setOldWeight).toHaveBeenCalledWith(12);
    });

    it('takes the unfiltered weight when the scale sticks below zero', () => {
      expect(filtered(-25.9, [0, 0, 0], 0.4).actual).toBe(0.4);
    });

    it('records a negative weight while the cup is being emptied', () => {
      expect(filtered(-3, [12, 8, 4], -3).actual).toBe(-3);
    });

    it('resets the smoothing of the scale at a weight of 0 or less', () => {
      const weight = filtered(0, [0, 0]);

      expect(resetSmoothedValue).toHaveBeenCalled();
      expect(weight.smoothed).toBe(0);
      expect(weight.oldSmoothed).toBe(0);
    });

    it('replaces a weight of a Lunar above 5000 g by the last weight', () => {
      scaleType = ScaleType.LUNAR;

      expect(filtered(6553.5, [20, 21]).actual).toBe(21);
    });

    it('replaces a weight of a Lunar above 5000 g at the start by the old weight', () => {
      scaleType = ScaleType.LUNAR;

      expect(filtered(6553.5, []).actual).toBe(0);
    });
  });
});
