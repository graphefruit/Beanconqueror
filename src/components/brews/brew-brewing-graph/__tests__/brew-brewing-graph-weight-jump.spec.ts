import { signal } from '@angular/core';

import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { UIHelper } from '../../../../services/uiHelper';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

describe('BrewBrewingGraphComponent espresso weight jumps', () => {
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

  it('never records a jump that holds, a scale may report a wrong weight', () => {
    expect(record([259, 259, 259, 259, 21])).toEqual([20, 20, 20, 20, 21]);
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
});
