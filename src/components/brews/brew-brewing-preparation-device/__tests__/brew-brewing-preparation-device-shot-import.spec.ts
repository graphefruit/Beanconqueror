import { signal } from '@angular/core';

import { Brew } from '../../../../classes/brew/brew';
import { GaggimateShotData } from '../../../../classes/preparationDevice/gaggimate/gaggimateShotData';
import { BrewBrewingComponent } from '../../brew-brewing/brew-brewing.component';
import { BrewBrewingPreparationDeviceComponent } from '../brew-brewing-preparation-device.component';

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
  });

  it('leaves the form alone when no shot was chosen', async () => {
    chosen = { data: { dismissed: true } };

    await component.importShotFromGaggimate();

    expect(checkChanges).not.toHaveBeenCalled();
  });
});
