import { signal } from '@angular/core';

import { BrewBrewingComponent } from '../brew-brewing.component';

describe('BrewBrewingComponent maximized graph', () => {
  it('opens the maximized graph only once, also when the timer asks again', async () => {
    let close: () => void = () => undefined;
    const modal = {
      present: jasmine.createSpy('present').and.resolveTo(),
      onWillDismiss: () =>
        new Promise<void>((resolve) => {
          close = resolve;
        }),
    };
    const modalController = jasmine.createSpyObj('ModalController', {
      create: Promise.resolve(modal),
    });
    const component: BrewBrewingComponent = Object.assign(
      Object.create(BrewBrewingComponent.prototype),
      {
        modalController,
        maximizeFlowGraphIsShown: false,
        brewBrewingGraphEl: {},
        brewRatio: signal('1 / ?'),
        data: { getBrewRatio: () => '1 / 2.00' },
      },
    );

    const first = component.maximizeFlowGraph();
    await component.maximizeFlowGraph();
    await new Promise((resolve) => setTimeout(resolve));
    close();
    await first;

    expect(modalController.create).toHaveBeenCalledTimes(1);
    expect(component.maximizeFlowGraphIsShown).toBeFalse();
    // The flow opens with the ratio of the quantities entered so far.
    expect(component.brewRatio()).toBe('1 / 2.00');
  });

  it('publishes the ratio with every change of the scale weight', () => {
    let yieldRatio = '1 / 2.00';
    const component: BrewBrewingComponent = Object.assign(
      Object.create(BrewBrewingComponent.prototype),
      {
        brewRatio: signal('1 / ?'),
        data: { getBrewRatio: () => yieldRatio },
        changeDetectorRef: {
          detectChanges: () => undefined,
          markForCheck: () => undefined,
        },
      },
    );

    component.checkChanges();
    expect(component.brewRatio()).toBe('1 / 2.00');

    yieldRatio = '1 / 2.50';
    component.publishBrewRatio();
    expect(component.brewRatio()).toBe('1 / 2.50');
  });

  it('keeps the ratio while the brew is not loaded yet', () => {
    const component: BrewBrewingComponent = Object.assign(
      Object.create(BrewBrewingComponent.prototype),
      { brewRatio: signal('1 / ?') },
    );

    component.publishBrewRatio();

    expect(component.brewRatio()).toBe('1 / ?');
  });
});
