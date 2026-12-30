import { signal } from '@angular/core';

import { ScaleType } from '../../../../classes/devices/types';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { UIHelper } from '../../../../services/uiHelper';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

interface ScaleSample {
  actual: number;
  old: number;
  smoothed: number;
  oldSmoothed: number;
  notMutatedWeight: number;
}

describe('BrewBrewingGraphComponent filter of the scale weights', () => {
  let component: BrewBrewingGraphComponent;
  let scale: jasmine.SpyObj<{
    setOldWeight: (weight: number) => void;
    resetSmoothedValue: () => void;
    getScaleType: () => string;
  }>;

  beforeEach(() => {
    scale = jasmine.createSpyObj('BluetoothScale', [
      'setOldWeight',
      'resetSmoothedValue',
      'getScaleType',
    ]);
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        uiHelper: Object.create(UIHelper.prototype),
        bleManager: { getScale: () => scale },
        baristamode: false,
        flowProfileShown: signal(false),
        flowProfileTempAll: [{ weight: 18 }, { weight: 20 }],
      },
    );
  });

  /** Gives each reading to the filter and records it as the graph does. */
  function record(readings: number[]): number[] {
    return readings.map((actual) => {
      const { actual: weight } = component['mutateWeightAndSeeAnomalys'](
        {
          actual,
          old: 0,
          smoothed: actual,
          oldSmoothed: 0,
          notMutatedWeight: actual,
        },
        scale as never,
        PREPARATION_STYLE_TYPE.ESPRESSO,
      );
      component['flowProfileTempAll'].push({ weight });
      return weight;
    });
  }

  /** Gives one reading to the filter after the given recorded weights. */
  function filter(
    reading: Partial<ScaleSample>,
    before: number[],
    style = PREPARATION_STYLE_TYPE.ESPRESSO,
  ): ScaleSample {
    component['flowProfileTempAll'] = before.map((weight) => ({ weight }));
    const actual = reading.actual ?? 0;
    return component['mutateWeightAndSeeAnomalys'](
      {
        actual,
        old: 0,
        smoothed: actual,
        oldSmoothed: 0,
        notMutatedWeight: actual,
        ...reading,
      },
      scale as never,
      style,
    );
  }

  it('never records a jump that holds, a scale may report a wrong weight', () => {
    expect(record([259, 259, 259, 259, 21])).toEqual([20, 20, 20, 20, 21]);
  });

  describe('after a gap in the connection', () => {
    beforeEach(() => {
      jasmine.clock().install();
      jasmine.clock().mockDate();
    });
    afterEach(() => jasmine.clock().uninstall());

    /** Records a reading every 100 ms. */
    function recordOver(readings: number[]): number[] {
      return readings.flatMap((reading) => {
        jasmine.clock().tick(100);
        return record([reading]);
      });
    }

    it('records the weight again once it ran on steadily for a second', () => {
      recordOver([20.2, 20.4]);
      jasmine.clock().tick(8000);

      const weights = recordOver(Array(12).fill(36.4));

      expect(weights.slice(0, 10)).toEqual(Array(10).fill(20.4));
      expect(weights.slice(10)).toEqual([36.4, 36.4]);
    });

    it('still records no weight that no coffee explains', () => {
      recordOver([20.2, 20.4]);

      expect(new Set(recordOver(Array(600).fill(259)))).toEqual(
        new Set([20.4]),
      );
    });
  });

  it('ignores a single spike', () => {
    expect(record([259, 21, 22])).toEqual([20, 21, 22]);
  });

  it('records a rise within 10 g', () => {
    expect(record([30, 39.5])).toEqual([30, 39.5]);
  });

  it('allows only 5 g in barista mode after its first 6 seconds', () => {
    Object.assign(component, {
      baristamode: true,
      brewComponent: { getTime: () => 10 },
    });

    expect(record([24, 31, 30])).toEqual([24, 24, 24]);
  });

  it('leaves the first 6 seconds of barista mode alone, a new cup goes on', () => {
    Object.assign(component, {
      baristamode: true,
      brewComponent: { getTime: () => 3 },
    });

    expect(record([60])).toEqual([60]);
  });

  it('leaves the first 6 seconds of barista mode alone, counted in whole seconds', () => {
    let second = 6;
    Object.assign(component, {
      baristamode: true,
      brewComponent: { getTime: () => second },
    });
    expect(record([60])).toEqual([60]);

    second = 7;
    expect(record([120])).toEqual([60]);
  });

  it('records a rise of exactly 5 g in barista mode', () => {
    Object.assign(component, {
      baristamode: true,
      brewComponent: { getTime: () => 10 },
    });

    expect(record([24, 29])).toEqual([24, 29]);
  });

  it('never records a rise of more than 10 g', () => {
    expect(record([30, 40.5])).toEqual([30, 30]);
  });

  it('sets the scale back to the weight before a jump', () => {
    const { old } = filter({ actual: 259 }, [18, 20]);

    expect(scale.setOldWeight).toHaveBeenCalledOnceWith(20);
    expect(old).toBe(20);
  });

  it('checks a jump only once two weights are recorded', () => {
    expect(filter({ actual: 259 }, [18]).actual).toBe(259);
  });

  it('rounds the weights to tenths of a gram', () => {
    expect(
      filter(
        {
          actual: 20.04,
          old: 19.94,
          smoothed: 20.06,
          oldSmoothed: 19.96,
          notMutatedWeight: 20.04,
        },
        [18, 20],
      ),
    ).toEqual({
      actual: 20,
      old: 19.9,
      smoothed: 20.1,
      oldSmoothed: 20,
      notMutatedWeight: 20,
    });
  });

  it('starts the smoothing again from 0 at a weight of 0', () => {
    const weight = filter(
      { actual: 0, smoothed: 3.2, oldSmoothed: 4.1 },
      [4, 2, 0],
    );

    expect(weight.smoothed).toBe(0);
    expect(weight.oldSmoothed).toBe(0);
  });

  it('records every weight of a filter brew as the scale sends it', () => {
    const style = PREPARATION_STYLE_TYPE.POUR_OVER;

    expect(filter({ actual: 259 }, [18, 20], style).actual).toBe(259);
    expect(filter({ actual: -5 }, [12, 12, 12], style).actual).toBe(-5);
    expect(
      filter({ actual: -25.9, notMutatedWeight: 0.4 }, [0, 0, 0], style).actual,
    ).toBe(-25.9);
    expect(scale.resetSmoothedValue).not.toHaveBeenCalled();
    expect(scale.setOldWeight).not.toHaveBeenCalled();
  });

  describe('below zero', () => {
    it('records a negative weight while fewer than three weights are recorded', () => {
      expect(filter({ actual: -5 }, [20, 18]).actual).toBe(-5);
    });

    it('keeps the last weight while the weight stood still', () => {
      const weight = filter({ actual: -5 }, [12, 12, 12]);

      expect(weight.actual).toBe(12);
      expect(weight.old).toBe(12);
      expect(scale.setOldWeight).toHaveBeenCalledOnceWith(12);
    });

    it('keeps the last weight when only the last reading fell', () => {
      expect(filter({ actual: -5 }, [10, 12, 8]).actual).toBe(8);
    });

    it('keeps the last weight when the last reading rose again', () => {
      expect(filter({ actual: -5 }, [12, 8, 9]).actual).toBe(9);
    });

    it('takes the unfiltered weight of 0 g when the scale sticks below zero', () => {
      expect(
        filter({ actual: -25.9, notMutatedWeight: 0 }, [12, 8, 4]).actual,
      ).toBe(0);
    });
  });

  describe('of a Lunar', () => {
    beforeEach(() => scale.getScaleType.and.returnValue(ScaleType.LUNAR));

    it('records a weight of 5000 g', () => {
      expect(filter({ actual: 5000 }, [4995, 4999]).actual).toBe(5000);
    });

    it('replaces a weight above 5000 g by the last recorded weight, not the old weight of the scale', () => {
      expect(filter({ actual: 6553.5, old: 7 }, [20, 21]).actual).toBe(21);
    });

    it('replaces a weight above 5000 g by the old weight of the scale while nothing is recorded', () => {
      expect(filter({ actual: 6553.5, old: 7 }, []).actual).toBe(7);
    });

    it('does not take the unfiltered weight when it sticks below zero', () => {
      expect(
        filter({ actual: -25.9, notMutatedWeight: 0.4 }, [10, 11, 12]).actual,
      ).toBe(12);
    });
  });
});
