import { signal } from '@angular/core';

import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

interface Devices {
  scale?: boolean;
  pressure?: boolean;
  temperature?: boolean;
  machine?: PreparationDeviceType;
  espresso?: boolean;
}

/**
 * The live tiles share one row: the more devices deliver values, the
 * narrower each tile; and the graph only shows when there is something to
 * draw.
 */
describe('BrewBrewingGraphComponent tiles and graph visibility', () => {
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

  describe('width of a tile', () => {
    it('is a third for a Meticulous, whatever else is connected', () => {
      expect(
        create({
          machine: PreparationDeviceType.METICULOUS,
        }).getGraphIonColSize(),
      ).toBe(4);
    });

    it('is a quarter with scale, pressure and temperature at an espresso', () => {
      expect(
        create({
          scale: true,
          pressure: true,
          temperature: true,
          espresso: true,
        }).getGraphIonColSize(),
      ).toBe(3);
    });

    it('is a third with a scale and a thermometer', () => {
      expect(
        create({ scale: true, temperature: true }).getGraphIonColSize(),
      ).toBe(4);
    });

    it('is a half with only a scale', () => {
      expect(create({ scale: true }).getGraphIonColSize()).toBe(6);
    });

    it('leaves out the pressure of a brew that is no espresso', () => {
      expect(
        create({ pressure: true, temperature: true }).getGraphIonColSize(),
      ).toBe(12);
    });

    it('counts a machine as pressure and temperature at an espresso', () => {
      expect(
        create({
          machine: PreparationDeviceType.XENIA,
          espresso: true,
        }).getGraphIonColSize(),
      ).toBe(6);
    });
  });

  describe('graph without a device', () => {
    const hiddenFor = (
      _isEdit: boolean,
      _flowProfile: string,
      _raw: BrewFlow | undefined,
    ): boolean => {
      const component = create({});
      Object.assign(component, {
        isEdit: _isEdit,
        flow_profile_raw: _raw,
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

    it('stays hidden when the recorded values are not readable', () => {
      expect(hiddenFor(false, '', undefined)).toBeTrue();
    });
  });
});
