import { signal } from '@angular/core';

import { Brew } from '../../../../classes/brew/brew';
import { GaggimateShotData } from '../../../../classes/preparationDevice/gaggimate/gaggimateShotData';
import { BrewBrewingComponent } from '../../brew-brewing/brew-brewing.component';
import { BrewBrewingPreparationDeviceComponent } from '../brew-brewing-preparation-device.component';

/** The rule of the brew form, on a form that is only its fields. */
function keepsBeanParts(this: BrewBrewingComponent, _writer: string): boolean {
  return BrewBrewingComponent.prototype.keepsBeanParts.call(this, _writer);
}

/**
 * A shot is chosen in a modal of its own, which refreshes only itself: without
 * zone.js the brew form has to show the values the import took over.
 */
describe('BrewBrewingPreparationDeviceComponent - importing a shot', () => {
  let component: BrewBrewingPreparationDeviceComponent;
  let brewComponent: BrewBrewingComponent;
  let checkChanges: jasmine.Spy;
  let chosen: unknown;

  beforeEach(() => {
    const shot = new GaggimateShotData();
    shot.id = 7;
    shot.brewFlow = {
      weight: [{ actual_weight: 36, timestamp: '00:00:25.000' }],
    } as GaggimateShotData['brewFlow'];
    shot.notes = { beanType: 'Unknown bean' } as GaggimateShotData['notes'];
    chosen = { data: { choosenData: shot } };
    const modal = {
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve(chosen),
    };
    checkChanges = jasmine.createSpy('checkChanges');
    brewComponent = {
      checkChanges,
      data: new Brew(),
      measured: new Set(),
      keepsBeanParts: () => false,
    } as unknown as BrewBrewingComponent;
    component = Object.assign(
      Object.create(BrewBrewingPreparationDeviceComponent.prototype),
      {
        brewComponent,
        brew: signal(new Brew()),
        device: signal(undefined),
        modalController: { create: () => Promise.resolve(modal) },
        preparation: {
          connectedPreparationDevice: {
            customParams: { confirmBeanAdd: true },
          },
        },
        settings: { manage_parameters: {} },
        uiBeanStorage: { getAllEntries: () => [] },
        // The user does not add the unknown bean: the import stops there.
        uiAlert: { showConfirm: () => Promise.resolve('NO') },
      },
    );
  });

  it('shows the values taken over when the import stops at the bean question', async () => {
    await component.importShotFromGaggimate();

    expect(brewComponent.data.brew_beverage_quantity).toBe(36);
    expect(checkChanges).toHaveBeenCalled();
    // The time of the shot was not taken over.
    expect(brewComponent.measured.has('brew_time')).toBeFalse();
  });

  it('leaves the form alone when no shot was chosen', async () => {
    chosen = { data: { dismissed: true } };

    await component.importShotFromGaggimate();

    expect(checkChanges).not.toHaveBeenCalled();
  });

  it('keeps the beans and their doses of a brew with several beans', async () => {
    const shot = (chosen as { data: { choosenData: GaggimateShotData } }).data
      .choosenData;
    shot.notes = {
      beanType: 'Kenya',
      doseIn: 20,
    } as GaggimateShotData['notes'];
    const data = new Brew();
    data.bean = 'A';
    data.grind_weight = 18;
    data.bean_parts = [
      { bean: 'A', grind_weight: 9 },
      { bean: 'B', grind_weight: 9 },
    ];
    const log = jasmine.createSpy('log');
    component.brewComponent = {
      checkChanges,
      data,
      uiLog: { log },
      keepsBeanParts,
      measured: new Set(),
      brewBrewingGraphEl: { showShot: () => undefined },
    } as unknown as BrewBrewingComponent;
    const formBrew = new Brew();
    formBrew.preparationDeviceBrew.params = {} as never;
    Object.assign(component, {
      brew: signal(formBrew),
      uiBeanStorage: {
        getAllEntries: () => [
          { name: 'Kenya', finished: false, config: { uuid: 'K' } },
        ],
      },
    });

    await component.importShotFromGaggimate();

    expect(data.bean).toBe('A');
    expect(data.grind_weight).toBe(18);
    expect(data.bean_parts.length).toBe(2);
    expect(data.brew_beverage_quantity).toBe(36);
    expect(log).toHaveBeenCalledTimes(2);
  });

  it('takes the dose and the bean of the machine for a single bean', async () => {
    const shot = (chosen as { data: { choosenData: GaggimateShotData } }).data
      .choosenData;
    shot.notes = {
      beanType: 'Kenya',
      doseIn: 20,
    } as GaggimateShotData['notes'];
    component.brewComponent = {
      checkChanges,
      data: new Brew(),
      uiLog: { log: () => undefined },
      keepsBeanParts,
      measured: new Set(),
      brewBrewingGraphEl: { showShot: () => undefined },
    } as unknown as BrewBrewingComponent;
    const formBrew = new Brew();
    formBrew.preparationDeviceBrew.params = {} as never;
    Object.assign(component, {
      brew: signal(formBrew),
      uiBeanStorage: {
        getAllEntries: () => [
          { name: 'Kenya', finished: false, config: { uuid: 'K' } },
        ],
      },
    });

    await component.importShotFromGaggimate();

    expect(component.brewComponent.data.bean).toBe('K');
    expect(component.brewComponent.data.grind_weight).toBe(20);
    // Kept on saving, also when the field "Time" is off.
    expect([...component.brewComponent.measured]).toEqual([
      'brew_beverage_quantity',
      'brew_time',
    ]);
  });
});
