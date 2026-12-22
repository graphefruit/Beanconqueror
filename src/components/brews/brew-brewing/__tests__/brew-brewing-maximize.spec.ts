import { signal } from '@angular/core';

import { Subject } from 'rxjs';

import { BrewBrewingComponent } from '../brew-brewing.component';

describe('BrewBrewingComponent maximized graph', () => {
  it('opens the maximized graph only once, also when the timer asks again', async () => {
    let close: () => void = () => undefined;
    const modal = {
      present: jasmine.createSpy('present').and.resolveTo(),
      onWillDismiss: () =>
        new Promise((resolve) => {
          close = () => resolve({});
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
        liveOpen: signal(false),
        stopped: new Subject<void>(),
        brewBrewingGraphEl: { closeMaximized: () => undefined },
        brewRatio: signal('1 / ?'),
        language: () => 'de',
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

  it('shows the form graph and tiles as soon as the view starts closing, also when closed by the automatic save', async () => {
    let willDismiss: () => void = () => undefined;
    const modal = {
      present: jasmine.createSpy('present').and.resolveTo(),
      onWillDismiss: () =>
        new Promise((resolve) => {
          willDismiss = () => resolve({});
        }),
    };
    const closeMaximized = jasmine.createSpy('closeMaximized');
    const component: BrewBrewingComponent = Object.assign(
      Object.create(BrewBrewingComponent.prototype),
      {
        modalController: jasmine.createSpyObj('ModalController', {
          create: Promise.resolve(modal),
        }),
        maximizeFlowGraphIsShown: false,
        liveOpen: signal(false),
        stopped: new Subject<void>(),
        brewBrewingGraphEl: { closeMaximized },
        brewRatio: signal('1 / ?'),
        language: () => 'de',
        data: { getBrewRatio: () => '1 / 2.00' },
      },
    );

    const shown = component.maximizeFlowGraph();
    await new Promise((resolve) => setTimeout(resolve));
    expect(closeMaximized).not.toHaveBeenCalled();

    // The automatic save dismisses the modal by its id, past the view's own close.
    willDismiss();
    await shown;

    expect(closeMaximized).toHaveBeenCalledTimes(1);
  });

  it('publishes the ratio with every change of the scale weight', () => {
    let yieldRatio = '1 / 2.00';
    const component: BrewBrewingComponent = Object.assign(
      Object.create(BrewBrewingComponent.prototype),
      {
        brewRatio: signal('1 / ?'),
        language: () => 'de',
        data: {
          getBrewRatio: (language: string) =>
            language === 'de' ? yieldRatio : 'not in the app language',
        },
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
