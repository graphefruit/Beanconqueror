import { DestroyRef } from '@angular/core';

import { Platform } from '@ionic/angular';

import { Subscription } from 'rxjs';

import { dismissOnHardwareBack } from '../dismiss-on-hardware-back';

describe('dismissOnHardwareBack', () => {
  let subscription: Subscription;
  let subscribeWithPriority: jasmine.Spy;
  let onDestroy: () => void;
  let destroyRef: DestroyRef;
  let dismiss: jasmine.Spy;
  let view: HTMLElement;
  let host: HTMLElement;

  beforeEach(() => {
    view = document.createElement('ion-modal');
    host = view.appendChild(document.createElement('brew-flow'));
    document.body.append(view);
    subscription = new Subscription();
    subscribeWithPriority = jasmine
      .createSpy('subscribeWithPriority')
      .and.returnValue(subscription);
    onDestroy = undefined;
    destroyRef = {
      onDestroy: (callback: () => void) => {
        onDestroy = callback;
        return () => undefined;
      },
    } as DestroyRef;
    dismiss = jasmine.createSpy('dismiss');
  });

  afterEach(() => {
    document.querySelectorAll('ion-modal').forEach((modal) => modal.remove());
  });

  function platform(): Platform {
    return { backButton: { subscribeWithPriority } } as unknown as Platform;
  }

  /** Presses back: runs the handler the view registered. */
  function pressBack(): jasmine.Spy {
    const next = jasmine.createSpy('processNextHandler');
    const [, handler] = subscribeWithPriority.calls.mostRecent().args as [
      number,
      (processNextHandler: () => void) => void,
    ];
    handler(next);
    return next;
  }

  it('closes the view on back above every other handler', () => {
    dismissOnHardwareBack(platform(), destroyRef, host, dismiss);

    expect(subscribeWithPriority).toHaveBeenCalledOnceWith(
      9999,
      jasmine.any(Function),
    );
    const next = pressBack();
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(next).not.toHaveBeenCalled();
  });

  it('leaves back to a sheet open above the view', () => {
    dismissOnHardwareBack(platform(), destroyRef, host, dismiss);
    const sheet = document.createElement('ion-modal');
    document.body.append(sheet);

    const next = pressBack();

    expect(dismiss).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);

    sheet.classList.add('overlay-hidden');
    pressBack();
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it('lets go of back when the view goes', () => {
    dismissOnHardwareBack(platform(), destroyRef, host, dismiss);
    onDestroy();

    expect(subscription.closed).toBeTrue();
  });

  it('lets go of back when the view closes itself', () => {
    const release = dismissOnHardwareBack(
      platform(),
      destroyRef,
      host,
      dismiss,
    );
    release();

    expect(subscription.closed).toBeTrue();
  });

  it('does not throw without a back button', () => {
    const release = dismissOnHardwareBack(
      {} as Platform,
      destroyRef,
      host,
      dismiss,
    );

    expect(() => release()).not.toThrow();
    expect(() => onDestroy()).not.toThrow();
  });
});
