import { signal, WritableSignal } from '@angular/core';

import { Subject } from 'rxjs';

import { Brew } from '../../../../classes/brew/brew';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { Vessel } from '../../../../classes/vessel/vessel';
import { BrewBrewingGraphComponent } from '../../brew-brewing-graph/brew-brewing-graph.component';
import { BrewBrewingComponent } from '../brew-brewing.component';

function allOff(switches: object): void {
  for (const [key, value] of Object.entries(switches)) {
    if (typeof value === 'boolean') {
      (switches as Record<string, boolean>)[key] = false;
    }
  }
}

/** What the tests reach of the form beyond its public methods. */
interface VesselView {
  beverageNote: WritableSignal<string>;
  beverageTyped(): void;
  vesselChosen(uuid: string): void;
  __loadBrew(brew: Brew, template: boolean): Promise<void>;
}

/**
 * The vessel in the brew form (V5 T13): the beverage quantity from the scale
 * less the vessel unless the app tared with it on the scale, the vessel a new
 * brew takes for its method, and a vessel chosen by hand.
 */
describe('BrewBrewingComponent vessel', () => {
  let component: BrewBrewingComponent;
  const view = () => component as unknown as VesselView;
  let settings: Settings;
  let preparation: Preparation;
  let scaleWeight: number;
  let taredWithLoad: boolean;
  let announce: jasmine.Spy;
  let methodBrews: unknown[];
  let vessels: { finished: boolean; config: { uuid: string } }[];
  let preparationChanged: Subject<unknown>;
  let nativeInput: HTMLInputElement;

  const brewAt = (vessel: string, at: number) => ({
    vessel,
    config: { unix_timestamp: at },
  });

  beforeEach(() => {
    settings = new Settings();
    preparation = new Preparation();
    for (const holder of [settings, preparation]) {
      allOff(holder.default_last_coffee_parameters);
      allOff(holder.repeat_coffee_parameters);
    }
    preparation.use_custom_parameters = false;
    settings.manage_parameters.set_last_coffee_brew = true;
    settings.manage_parameters.vessel = true;
    preparation.manage_parameters.vessel = true;
    settings.default_last_coffee_parameters.vessel = true;
    settings.repeat_coffee_parameters.vessel = true;
    scaleWeight = 0;
    taredWithLoad = false;
    announce = jasmine.createSpy('announce');
    methodBrews = [];
    vessels = [];
    preparationChanged = new Subject();
    nativeInput = document.createElement('input');

    const data = new Brew();
    data.method_of_preparation = 'v60';
    spyOn(data, 'getPreparation').and.returnValue(preparation);
    component = Object.assign(Object.create(BrewBrewingComponent.prototype), {
      data,
      settings,
      isEdit: false,
      vesselChosenByHand: false,
      choosenPreparation: preparation,
      beverageNote: signal(''),
      measured: new Set(),
      beverageInput: () => ({
        nativeElement: { getInputElement: () => Promise.resolve(nativeInput) },
      }),
      graph: () => ({ scaleTaredWithLoad: taredWithLoad }),
      getActualBluetoothWeight: () => scaleWeight,
      uiHelper: { toFixedIfNecessary: (value: number) => value },
      vesselWords: {
        t: (key: string, params?: { value?: string }) =>
          `${key} ${params?.value ?? ''}`.trim(),
        grams: (value: number) => `${value} g`,
      },
      announcer: { announce },
      brewUsage: {
        storedBrewsOf: (key: string, uuid: string) =>
          key === 'method_of_preparation' && uuid === 'v60' ? methodBrews : [],
      },
      vesselStore: { entries: () => vessels },
      uiBeanStorage: { getByUUID: () => undefined },
      millStore: { entries: () => [] },
      uiPreparationStorage: { getByUUID: () => undefined },
      eventQueue: { on: () => preparationChanged },
    });
    spyOn(component, 'checkChanges').and.stub();
    spyOn(component, 'setChoosenPreparation').and.stub();
    spyOn(component, 'resetPreparationTools').and.stub();
  });

  function withVessel(weight: number): void {
    const vessel = Object.assign(new Vessel(), { name: 'Carafe', weight });
    vessel.config.uuid = 'carafe';
    spyOn(component.data, 'getVessel').and.returnValue(vessel);
    component.data.vessel = 'carafe';
  }

  const note = () => view().beverageNote();

  describe('taking the beverage quantity from the scale', () => {
    it('subtracts the vessel and says so', () => {
      withVessel(238);
      scaleWeight = 459.5;

      component.bluetoothScaleSetBrewBeverageQuantityWeight();

      expect(component.data.brew_beverage_quantity).toBe(221.5);
      expect(note()).toBe('VESSEL.BEV_SUBTRACTED 238 g');
      expect(announce).toHaveBeenCalledOnceWith('VESSEL.BEV_SUBTRACTED 238 g');
      expect(component.measured.has('brew_beverage_quantity')).toBeTrue();
    });

    it('does not subtract the vessel once the app tared the scale with it', () => {
      withVessel(238);
      taredWithLoad = true;
      scaleWeight = 265;

      component.bluetoothScaleSetBrewBeverageQuantityWeight();

      expect(component.data.brew_beverage_quantity).toBe(265);
      expect(note()).toBe('VESSEL.BEV_TARED_START 238 g');
    });

    it('does not subtract the vessel from a tared scale and never goes below 0', () => {
      withVessel(238);
      scaleWeight = 221.4;

      component.bluetoothScaleSetBrewBeverageQuantityWeight();

      expect(component.data.brew_beverage_quantity).toBe(221.4);
      expect(note()).toBe('VESSEL.BEV_TARED 238 g');

      scaleWeight = -2;
      component.bluetoothScaleSetBrewBeverageQuantityWeight();
      expect(component.data.brew_beverage_quantity).toBe(0);
    });

    it('takes the scale as it is without a vessel and clears the note once typed', () => {
      view().beverageNote.set('VESSEL.BEV_TARED 238 g');
      scaleWeight = 36.2;

      component.bluetoothScaleSetBrewBeverageQuantityWeight();

      expect(component.data.brew_beverage_quantity).toBe(36.2);
      expect(note()).toBe('');
      expect(announce).not.toHaveBeenCalled();

      view().beverageNote.set('VESSEL.BEV_TARED 238 g');
      view().beverageTyped();
      expect(note()).toBe('');
    });
  });

  it('links the note to the field while it is shown', async () => {
    withVessel(238);
    scaleWeight = 459.5;

    component.bluetoothScaleSetBrewBeverageQuantityWeight();
    await Promise.resolve();
    await Promise.resolve();
    expect(nativeInput.getAttribute('aria-describedby')).toBe(
      'brew-beverage-note',
    );

    view().beverageTyped();
    await Promise.resolve();
    await Promise.resolve();
    expect(nativeInput.hasAttribute('aria-describedby')).toBeFalse();
  });

  describe('the vessel of a new brew', () => {
    beforeEach(() => {
      vessels = [
        { finished: false, config: { uuid: 'carafe' } },
        { finished: true, config: { uuid: 'old-jug' } },
        { finished: false, config: { uuid: 'mug' } },
      ];
      methodBrews = [
        brewAt('mug', 10),
        brewAt('old-jug', 30),
        brewAt('carafe', 20),
      ];
    });

    it('presets the current vessel used last with the method, not that of the last brew', async () => {
      const last = Object.assign(new Brew(), { vessel: 'mug' });

      await view().__loadBrew(last, false);

      expect(component.data.vessel).toBe('carafe');
    });

    it('presets no vessel when the method has none', async () => {
      methodBrews = [];

      await view().__loadBrew(new Brew(), false);

      expect(component.data.vessel).toBe('');
    });

    it('repeats the vessel of the brew', async () => {
      const repeated = Object.assign(new Brew(), { vessel: 'mug' });

      await view().__loadBrew(repeated, true);

      expect(component.data.vessel).toBe('mug');
    });

    it('takes the vessel of the method chosen next, until one is chosen by hand', () => {
      component.data.vessel = 'mug';

      component.preparationMethodFocused();
      preparationChanged.next(undefined);
      expect(component.data.vessel).toBe('carafe');

      view().vesselChosen('mug');
      component.preparationMethodFocused();
      preparationChanged.next(undefined);
      expect(component.data.vessel).toBe('mug');
    });

    it('leaves the vessel when the method changes without presetting or in an edit', () => {
      component.data.vessel = 'mug';
      settings.default_last_coffee_parameters.vessel = false;

      component.preparationMethodFocused();
      preparationChanged.next(undefined);
      expect(component.data.vessel).toBe('mug');

      settings.default_last_coffee_parameters.vessel = true;
      settings.manage_parameters.set_last_coffee_brew = false;
      component.preparationMethodFocused();
      preparationChanged.next(undefined);
      expect(component.data.vessel).toBe('mug');

      settings.manage_parameters.set_last_coffee_brew = true;
      component.isEdit = true;
      component.preparationMethodFocused();
      preparationChanged.next(undefined);
      expect(component.data.vessel).toBe('mug');
    });

    it('follows a method with its own presetting', () => {
      component.data.vessel = 'mug';
      settings.manage_parameters.set_last_coffee_brew = false;
      preparation.use_custom_parameters = true;
      preparation.manage_parameters.set_last_coffee_brew = true;
      preparation.default_last_coffee_parameters.vessel = true;

      component.preparationMethodFocused();
      preparationChanged.next(undefined);

      expect(component.data.vessel).toBe('carafe');
    });
  });

  describe('taring', () => {
    it('tares through the graph, which notes a loaded scale', async () => {
      const graph = Object.create(
        BrewBrewingGraphComponent.prototype,
      ) as BrewBrewingGraphComponent;
      graph.scaleTaredWithLoad = false;
      const scale = {
        tare: jasmine.createSpy('tare'),
        getWeight: jasmine.createSpy('getWeight'),
      };
      Object.assign(component, {
        graph: () => graph,
        bleManager: { getScale: () => scale },
        beanScaleTakes: {},
      });

      scale.getWeight.and.returnValue(0);
      await component.tareScale(undefined);
      expect(graph.scaleTaredWithLoad).toBeFalse();

      scale.getWeight.and.returnValue(238.4);
      await component.tareScale(undefined);
      expect(graph.scaleTaredWithLoad).toBeTrue();
      expect(scale.tare).toHaveBeenCalledTimes(2);
    });
  });
});
