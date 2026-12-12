import { signal } from '@angular/core';

import { Brew } from '../../../../classes/brew/brew';
import { BrewBrewingComponent } from '../brew-brewing.component';

/**
 * The calculators are sheets of their own: the tap that takes over a value
 * refreshes only the sheet, so without zone.js the form has to show the new
 * value itself.
 */
describe('BrewBrewingComponent calculators', () => {
  let component: BrewBrewingComponent;
  let dismissedWith: unknown;
  let checkChanges: jasmine.Spy;

  beforeEach(() => {
    dismissedWith = undefined;
    const modal = {
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({ data: dismissedWith }),
    };
    component = Object.assign(Object.create(BrewBrewingComponent.prototype), {
      data: new Brew(),
      modalController: { create: () => Promise.resolve(modal) },
      uiHelper: { toFixedIfNecessary: (value: number) => value },
      beverageNote: signal('from the scale'),
    });
    checkChanges = spyOn(component, 'checkChanges').and.stub();
  });

  it('shows the TDS taken over from the Brix calculator', async () => {
    dismissedWith = { tds: 1.38 };
    await component.calculateBrixToTds();

    expect(component.data.tds).toBe(1.38);
    expect(checkChanges).toHaveBeenCalled();
  });

  it('keeps the TDS already entered when the Brix calculator is cancelled', async () => {
    component.data.tds = 1.42;
    dismissedWith = { dismissed: true };
    await component.calculateBrixToTds();

    expect(component.data.tds).toBe(1.42);
    expect(checkChanges).not.toHaveBeenCalled();
  });

  it('replaces the TDS already entered with the one taken over', async () => {
    component.data.tds = 1.42;
    dismissedWith = { tds: 0, dismissed: true };
    await component.calculateBrixToTds();

    expect(component.data.tds).toBe(0);
    expect(checkChanges).toHaveBeenCalled();
  });

  it('shows the beverage quantity taken over from its calculator', async () => {
    dismissedWith = { brew_beverage_quantity: 36.4 };
    await component.calculateBrewBeverageQuantity();

    expect(component.data.brew_beverage_quantity).toBe(36.4);
    // A calculated quantity is no longer the one from the scale.
    expect(
      (component as unknown as { beverageNote: () => string }).beverageNote(),
    ).toBe('');
    expect(checkChanges).toHaveBeenCalled();
  });

  it('leaves the form alone when a calculator is closed without a value', async () => {
    await component.calculateBrixToTds();
    await component.calculateBrewBeverageQuantity();

    expect(checkChanges).not.toHaveBeenCalled();
  });
});
