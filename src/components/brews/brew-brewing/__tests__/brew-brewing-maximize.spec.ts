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
        session: () => ({}),
        drawnBrew: {},
        brewBrewingGraphEl: { closeMaximized: () => undefined },
      },
    );

    const first = component.maximizeFlowGraph();
    await component.maximizeFlowGraph();
    await new Promise((resolve) => setTimeout(resolve));
    close();
    await first;

    expect(modalController.create).toHaveBeenCalledTimes(1);
    expect(component.maximizeFlowGraphIsShown).toBeFalse();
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
        session: () => ({}),
        drawnBrew: {},
        brewBrewingGraphEl: { closeMaximized },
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
});
