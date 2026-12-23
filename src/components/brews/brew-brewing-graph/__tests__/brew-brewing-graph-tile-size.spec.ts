import { signal } from '@angular/core';

import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { recorderWith } from './recorder-with';

interface Devices {
  scale?: boolean;
  pressure?: boolean;
  temperature?: boolean;
  machine?: PreparationDeviceType;
  espresso?: boolean;
}

/**
 * The graph only shows when there is something to draw. The width of the
 * live tiles is a pure rule with its own tests (`liveTileColumns`).
 */
describe('BrewBrewingGraphComponent graph visibility', () => {
  const create = (_devices: Devices): BrewBrewingGraphComponent => {
    const preparation = new Preparation();
    preparation.style_type = _devices.espresso
      ? PREPARATION_STYLE_TYPE.ESPRESSO
      : PREPARATION_STYLE_TYPE.POUR_OVER;
    const data = new Brew();
    spyOn(data, 'getPreparation').and.returnValue(preparation);
    return Object.assign(Object.create(BrewBrewingGraphComponent.prototype), {
      data,
      platform: { is: () => true },
      bleManager: {
        getScale: () => (_devices.scale ? {} : null),
        getPressureDevice: () => (_devices.pressure ? {} : null),
        getTemperatureDevice: () => (_devices.temperature ? {} : null),
      },
      brewComponent: {
        brewBrewingPreparationDeviceEl: {
          preparationDeviceConnected: () => _devices.machine !== undefined,
          getPreparationDeviceType: () => _devices.machine,
        },
      },
    }) as BrewBrewingGraphComponent;
  };

  describe('graph without a device', () => {
    const hiddenFor = (
      _isEdit: boolean,
      _flowProfile: string,
      _raw: BrewFlow,
    ): boolean => {
      const component = create({});
      Object.assign(component, {
        isEdit: _isEdit,
        ...recorderWith(_raw),
        scaleShown: signal(false),
        temperatureShown: signal(false),
        pressureShown: signal(false),
      });
      component.brewComponent = {
        choosenPreparation: undefined,
        brewBrewingPreparationDeviceEl: { preparationDevice: undefined },
      } as never;
      component.data.flow_profile = _flowProfile;
      return component.shallFlowProfileBeHidden();
    };

    it('is hidden while nothing was recorded', () => {
      expect(hiddenFor(false, '', new BrewFlow())).toBeTrue();
    });

    it('shows the saved graph of an edited brew', () => {
      expect(hiddenFor(true, 'flow.json', new BrewFlow())).toBeFalse();
    });

    it('shows once values were recorded', () => {
      const raw = new BrewFlow();
      raw.temperatureFlow.push({} as never);
      expect(hiddenFor(false, '', raw)).toBeFalse();
    });

    it('shows a graph also when its file lacks a series', () => {
      const { temperatureFlow } = new BrewFlow();
      temperatureFlow.push({} as never);
      expect(hiddenFor(false, '', { temperatureFlow } as BrewFlow)).toBeFalse();
    });
  });
});
