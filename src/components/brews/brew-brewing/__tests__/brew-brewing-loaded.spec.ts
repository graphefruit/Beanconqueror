import { EMPTY } from 'rxjs';

import { Brew } from '../../../../classes/brew/brew';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { BrewBrewingComponent } from '../brew-brewing.component';

/**
 * The add and edit forms take their start state, which "changed?" compares
 * with, when the brew form says it has loaded. The fields after the blocks
 * are built a few frames after the form opens, so it says so only once they
 * are all there.
 */
describe('BrewBrewingComponent loaded', () => {
  it('reports loaded only once every field is built', async () => {
    let allBuilt: () => void;
    const loaded = jasmine.createSpy('loaded');
    const component = Object.assign(
      Object.create(BrewBrewingComponent.prototype),
      {
        isEdit: true,
        baristamode: false,
        data: new Brew(),
        settings: new Settings(),
        allFieldsBuilt: new Promise<void>((resolve) => (allBuilt = resolve)),
        loaded: { emit: loaded },
        changeDetectorRef: { markForCheck: () => undefined },
        bleManager: { attachOnEvent: () => EMPTY },
        destroyRef: { onDestroy: () => () => undefined },
        espresso: () => false,
      },
    ) as BrewBrewingComponent;
    spyOn(component, 'setChoosenPreparation').and.stub();
    spyOn(component, 'setChoosenMill').and.stub();
    spyOn(component, 'getPreparation').and.returnValue(new Preparation());
    spyOn(component, 'applyBeanPreset').and.stub();
    spyOn(component, 'refractometerConnected').and.returnValue(false);
    spyOn(component, 'changedRating').and.stub();

    await component.ngAfterViewInit();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(loaded).not.toHaveBeenCalled();

    allBuilt();
    await new Promise((resolve) => setTimeout(resolve));
    expect(loaded).toHaveBeenCalledTimes(1);
  });
});
